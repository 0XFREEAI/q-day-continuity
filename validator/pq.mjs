import assert from "node:assert/strict";
import {submitOnce} from "./submit.mjs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Connection, PublicKey, Keypair, SystemProgram, Transaction, TransactionInstruction,
  ComputeBudgetProgram, sendAndConfirmTransaction } from "@solana/web3.js";
import { pqChunks, pqRecoveryMessage, vaultMessage, policyMessage } from "../src/pq.js";

const devnet=process.argv.includes("--devnet");
const restored=process.argv.includes("--restored");
if(restored) assert.ok(devnet&&process.argv.includes("--extended")&&
  !["--policy","--exit","--disaster"].some(x=>process.argv.includes(x)));
const failover=process.argv.includes("--failover");
if(failover) assert.ok(devnet&&process.argv.includes("--extended"));
const disaster=process.argv.includes("--disaster");
const faults=[];
let standby,original,abandoned;
let nextRequest=0;
const rpc = new Connection(devnet?"https://api.devnet.solana.com":"http://127.0.0.1:18899",{
  commitment:"confirmed",
  fetch:async(url,options)=>{
    for(let attempt=0;;attempt++){
      const status=faults.length && JSON.parse(options.body).method==="getAccountInfo" ? faults.shift() : null;
      if(status) console.log("Injected read failure",status);
      const response=status?new Response(null,{status}):await fetch(url,options);
      if((response.status!==429 && !(response.status===503 && JSON.parse(options.body).method==="getAccountInfo")) || attempt>=4) return response;
      await response.body?.cancel();
      await wait(Math.max(5000*2**attempt,1000*Number(response.headers.get("retry-after")||0)));
    }
  },
  fetchMiddleware: (url,options,run)=>{
    if(!devnet) return run(url,options);
    const start=Math.max(Date.now(),nextRequest);
    nextRequest=start+500;
    setTimeout(()=>run(url,options),Math.max(0,start-Date.now()));
  }
});
if(devnet) assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const early=process.argv.includes("--exit");
const policyMode=early || disaster || process.argv.includes("--policy");
if(disaster) assert.ok(devnet&&!early);
const extended=process.argv.includes("--extended");
const ray=process.argv.includes("--raydium");
const funded=process.argv.includes("--funded");
const orca=process.argv.includes("--orca");
assert.ok(!ray || (funded&&!orca));
assert.ok(!funded || (devnet&&(orca||ray)&&!extended&&!policyMode&&!process.argv.includes("--token22")));
const positionMode=ray||orca;
if(orca) assert.ok(devnet&&!extended&&!policyMode&&!process.argv.includes("--token22"));
const vault=positionMode || extended || policyMode || process.argv.includes("--vault");
const defi=process.argv.includes("--defi");
if(defi) assert.ok(devnet&&!vault);
const programId = new PublicKey(vault||defi?"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn":"HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
let relay = devnet ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse((await import("node:fs")).readFileSync(process.env.QDAY_DEVNET_PAYER,"utf8")))) : Keypair.generate();
let wallet=Keypair.generate();
const next=Keypair.generate(), owner=wallet.publicKey;
let cache=Keypair.generate(), payer=relay.publicKey;
if(disaster){
  assert.equal(payer.toBase58(),"J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
  original=relay;
  const path=process.env.QDAY_DEVNET_STANDBY;
  assert.ok(path,"Provide a separate, empty devnet standby keypair outside the repository");
  standby=Keypair.fromSecretKey(Uint8Array.from(JSON.parse((await import("node:fs")).readFileSync(path,"utf8"))));
  assert.ok(!standby.publicKey.equals(payer));
  assert.equal(await rpc.getBalance(standby.publicKey,"finalized"),0,"Standby must be an empty dedicated fixture");
  console.log("standby",standby.publicKey.toBase58(),await sendAndConfirmTransaction(rpc,
    new Transaction().add(SystemProgram.transfer({fromPubkey:payer,toPubkey:standby.publicKey,lamports:90000000})),[relay],{commitment:"confirmed"}));
}
const pda = (tag,...keys) => PublicKey.findProgramAddressSync([Buffer.from(tag),...keys.map(k=>k.toBuffer())],programId)[0];
const hash = input => createHash("sha256").update(input).digest();
const meta = (pubkey,isWritable=false,isSigner=false) => ({pubkey,isWritable,isSigner});
const num = (n,len) => {const b=Buffer.alloc(len); b.writeUIntLE(n,0,len); return b;};
const u64 = n => {const b=Buffer.alloc(8); b.writeBigUInt64LE(n); return b;};
const info = key => rpc.getAccountInfo(key);
const rows = [];
// Withhold the primary for the payout, then reconcile the signature on it.
// Only signed bytes are sent to the secondary. Never re-sign on timeout.
async function alternatePayout(tx,signers){
  assert.equal((original??relay).publicKey.toBase58(),"J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
  if(disaster) assert.ok(relay===standby && payer.equals(standby.publicKey));
  assert.ok(signers[0]===relay && signers[1]===next && !wallet);
  const backup=new Connection("https://solana-devnet.api.onfinality.io/public",{
    commitment:"confirmed",disableRetryOnRateLimit:true,
    fetch:async(url,options)=>{
      await wait(1500);
      return fetch(url,{...options,signal:AbortSignal.timeout(10000)});
    }
  });
  const signature=await submitOnce({rpc,backup,tx,signers,payer});
  for(let attempt=0;attempt<30;attempt++){
    await wait(1500);
    const [status]=(await rpc.getSignatureStatuses([signature])).value;
    if(!status) continue;
    assert.equal(status.err,null);
    if(status.confirmationStatus!=="finalized") continue;
    const confirmed=await rpc.getTransaction(signature,{commitment:"finalized",maxSupportedTransactionVersion:0});
    if(!confirmed) continue;
    assert.equal(confirmed.meta.err,null);
    assert.equal(confirmed.slot,status.slot);
    assert.deepEqual(Buffer.from(confirmed.transaction.message.serialize()),tx.serializeMessage());
    console.log("primary reconciled",confirmed.slot);
    return signature;
  }
  throw Error("Unresolved payout. Check finalized status before any new action.");
}
async function send(name,keys,...args) {
  const tx = new Transaction();
  if(disaster && relay===standby) tx.add(ComputeBudgetProgram.setComputeUnitPrice({microLamports:1000}));
  if (["finalize","lock_vault","recover_vault","key_action"].includes(name)) tx.add(ComputeBudgetProgram.setComputeUnitLimit({units:400000}));
  if(name==="prepare") tx.add(ComputeBudgetProgram.setComputeUnitLimit({units:1350000}),
    SystemProgram.createAccount({fromPubkey:payer,newAccountPubkey:cache.publicKey,space:20616,programId,
      lamports:await rpc.getMinimumBalanceForRentExemption(20616)}));
  tx.add(new TransactionInstruction({programId,keys,data:Buffer.concat([hash("global:"+name).subarray(0,8),...args])}));
  const signers=({prepare:[relay,cache],migrate:[relay,wallet,next],enroll:[relay,wallet],
    register_vault:[relay,wallet],bind_guardians:[relay,wallet],lock_vault:[relay,wallet],recover_vault:[relay,next]})[name]??[relay];
  if(!wallet) assert.ok(keys.every(k=>!k.pubkey.equals(owner)) && signers.every(k=>!k.publicKey.equals(owner)));
  const sig = failover && name==="recover_vault" && keys[1].pubkey.equals(next.publicKey)
    ? await alternatePayout(tx,signers) : await sendAndConfirmTransaction(rpc,tx,signers,
    {commitment:"confirmed",preflightCommitment:"confirmed"});
  const bytes = tx.serialize().length;
  assert.ok(bytes<=1232);
  if(devnet) console.log(name,name==="key_action"?args[0][0]:"",sig);
  if(devnet && ["begin_upload","append","release_cache"].includes(name)) return;
  let result;
  for(let i=0;i<8&&!result;i++){
    result=await rpc.getTransaction(sig,{commitment:"confirmed",maxSupportedTransactionVersion:0});
    if(!result) await wait(500);
  }
  assert.equal(result.meta.err,null);
  if(!wallet) assert.ok(result.transaction.message.accountKeys.every(k=>!k.equals(owner)));
  rows.push({name,bytes,units:result.meta.computeUnitsConsumed});
}
if(!devnet) await rpc.confirmTransaction(await rpc.requestAirdrop(payer,1e9),"confirmed");
const deposit=lamports=>sendAndConfirmTransaction(rpc,new Transaction().add(SystemProgram.transfer({fromPubkey:payer,toPubkey:owner,lamports})),[relay],{commitment:"confirmed"});
await deposit(2000000);
// Legacy Token instructions InitializeMint2, InitializeAccount3, MintTo and Burn.
const tokenProgram = new PublicKey(extended||process.argv.includes("--token22")?"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb":"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
function tokenIx(keys,...bytes) {
  return new TransactionInstruction({programId:tokenProgram,keys,data:Buffer.concat(bytes)});
}
async function allocate(space,initialize) {
  const account=Keypair.generate();
  const tx=new Transaction().add(SystemProgram.createAccount({
    fromPubkey:payer,newAccountPubkey:account.publicKey,space,programId:tokenProgram,
    lamports:await rpc.getMinimumBalanceForRentExemption(space)
  }),...[initialize(account.publicKey)].flat());
  await sendAndConfirmTransaction(rpc,tx,[relay,account],{commitment:"confirmed"});
  return account.publicKey;
}
const whirlpoolProgram=new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
const ataProgram=new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const probeMint=Keypair.generate();
const mint=positionMode?probeMint.publicKey:await allocate(extended?346:82,k=>[
  ...(extended?[
    tokenIx([meta(k,true)],Buffer.of(39,0),payer.toBuffer(),k.toBuffer()),
    tokenIx([meta(k,true)],Buffer.of(26,0,1),payer.toBuffer(),Buffer.of(1),payer.toBuffer(),num(50,2),u64(10n))
  ]:[]),
  tokenIx([meta(k,true)],Buffer.of(20,0),payer.toBuffer(),Buffer.of(0))
]);
const token=positionMode?PublicKey.findProgramAddressSync([owner.toBuffer(),tokenProgram.toBuffer(),mint.toBuffer()],ataProgram)[0]:
  await allocate(extended?183:165,k=>tokenIx([meta(k,true),meta(mint)],Buffer.of(18),owner.toBuffer()));
const protocolProgram=ray?new PublicKey("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"):whirlpoolProgram;
const [nftPosition,bump]=PublicKey.findProgramAddressSync([Buffer.from("position"),mint.toBuffer()],protocolProgram);
const orcaCall=(name,keys,tail,signer)=>sendAndConfirmTransaction(rpc,new Transaction().add(
  new TransactionInstruction({programId:whirlpoolProgram,keys,data:Buffer.concat([hash("global:"+name).subarray(0,8),tail])})
),[relay,signer],{commitment:"confirmed",preflightCommitment:"confirmed"});
if(extended) await sendAndConfirmTransaction(rpc,new Transaction().add(
  tokenIx([meta(token,true),meta(owner,false,true)],Buffer.of(30,0))),[relay,wallet],{commitment:"confirmed"});
async function adjust(amount) {
  const issue=amount>0;
  const keys=issue?[meta(mint,true),meta(token,true),signer]:[meta(token,true),meta(mint,true),meta(owner,false,true)];
  const tx=new Transaction().add(tokenIx(keys,Buffer.of(issue?7:8),u64(BigInt(Math.abs(amount)))));
  await sendAndConfirmTransaction(rpc,tx,issue?[relay]:[relay,wallet],{commitment:"confirmed"});
}
let signer=meta(payer,true,true);
const system=meta(SystemProgram.programId);
let positionBytes,withdraw;
if(funded){
  const {openFunded}=await import("./funded.mjs");
  withdraw=await openFunded({ray,rpc,relay,wallet,owner,probeMint,token,nftPosition,program:protocolProgram,
    tokenProgram,ataProgram,system,allocate,tokenIx,meta,hash,u64,num});
  positionBytes=(await info(nftPosition)).data;
}else if(orca){
  const pool=new PublicKey("8drsu66VVXSCAoSi1Cg3qn364UMV21JLcpBoYHzpFokK");
  console.log("open",await orcaCall("open_position",[signer,meta(owner),meta(nftPosition,true),
    meta(mint,true,true),meta(token,true),meta(pool),meta(tokenProgram),system,
    meta(new PublicKey("SysvarRent111111111111111111111111111111111")),meta(ataProgram)],
    Buffer.concat([Buffer.of(bump),num(65024,4),num(67072,4)]),probeMint));
  positionBytes=(await info(nftPosition)).data;
  const {readDevnetPositions}=await import("../src/positions.js");
  const snapshot=await readDevnetPositions(rpc,PublicKey,[nftPosition.toBase58()]);
  assert.equal(snapshot.positions[0].mint,mint.toBase58());
  assert.equal(snapshot.positions[0].liquidity,0n);
}else await adjust(100);
const extensions=extended?(await info(token)).data.subarray(165):null;
const {publicKey,privateKey}=restored?(await import("./restore.mjs")).restore():generateKeyPairSync("ml-dsa-44");
const pk=publicKey.export({format:"der",type:"spki"}).subarray(-1312);
const keyHash=hash(pk), domain=hash(await rpc.getGenesisHash());
const frame=vault?pda("vault4",owner,token):pda("pq",owner);
let upload=pda("proof",frame,payer);
if(vault) {
  const cutoff=BigInt(await rpc.getSlot()+(early?2000:devnet?300:40));
  const policy=pda("policy",frame);
  const pair=()=>{
    const keys=generateKeyPairSync("ml-dsa-44");
    const pk=keys.publicKey.export({format:"der",type:"spki"}).subarray(-1312);
    return {pk,privateKey:keys.privateKey,id:hash(pk)};
  };
  const guardians=[pair(),pair(),pair()];
  let current={pk,privateKey,id:keyHash};
  const delay=devnet?140n:32n;
  const amount=1000000n;
  const state=hash(Buffer.concat([Buffer.from("qday/vault/assets/v4"),token.toBuffer(),
    tokenProgram.toBuffer(),mint.toBuffer(),u64(positionMode?1n:100n),u64(amount)]));
  const fields={program:programId.toBuffer(),frame:frame.toBuffer(),domain,owner:owner.toBuffer(),cutoff,keyHash,state};
  const accounts=()=>[meta(frame),meta(upload,true),signer];
  const proof=()=>[meta(token,true),meta(tokenProgram),meta(upload,true),signer,meta(cache.publicKey)];
  async function stage(action,destination,key=current,counter=0n){
    const message=["lock","recover"].includes(action)?vaultMessage(action,{...fields,destination}):policyMessage(action,{...fields,destination},counter);
    await send("begin_upload",[...accounts(),system]);
    const chunks=[...pqChunks(key.pk,sign(null,message,key.privateKey))];
    const append=({offset,bytes})=>send("append",accounts(),num(offset,2),num(bytes.length,4),bytes);
    if(disaster && action==="recover"){
      for(const chunk of chunks.slice(0,2)) await append(chunk);
      abandoned=upload;
      faults.push(429,503);
      const partial=await info(abandoned);
      assert.equal(faults.length,0);
      assert.ok(partial.owner.equals(programId));
      assert.equal(partial.data.readUInt32LE(8),chunks[2].offset);
      assert.deepEqual(partial.data.subarray(12,12+chunks[2].offset),Buffer.concat(chunks.slice(0,2).map(c=>c.bytes)));
      await assert.rejects(append(chunks[1]),/InvalidChunk/);
      console.log("Interrupted",abandoned.toBase58(),chunks[2].offset,"duplicate rejected");
      relay=standby;
      payer=relay.publicKey;
      signer=meta(payer,true,true);
      upload=pda("proof",frame,payer);
      assert.equal(await info(upload),null);
      await send("begin_upload",[...accounts(),system]);
    }
    for(const chunk of chunks) await append(chunk);
  }
  const register=extra=>send("register_vault",[meta(frame,true),meta(owner,false,true),meta(token),meta(mint),signer,system,...extra],u64(cutoff),keyHash,domain,u64(amount));
  if(ray){
    await assert.rejects(register([]),/InvalidAsset/);
    await assert.rejects(register([meta(mint)]),/InvalidAsset/);
  }
  await register(ray?[meta(nftPosition)]:[]);
  const registered=await info(frame);
  if(policyMode){
    const bind=keys=>send("bind_guardians",[meta(frame,true),meta(token),meta(owner,false,true),meta(policy,true),signer,system],
      ...keys.map(g=>g.id),u64(delay));
    await assert.rejects(bind([guardians[0],guardians[0],guardians[2]]),/InvalidKeySet/);
    await bind(guardians);
    fields.domain=hash(Buffer.concat([Buffer.from("qday/policy/v5"),domain,...guardians.map(g=>g.id),u64(delay)]));
    assert.deepEqual((await info(frame)).data.subarray(80,112),fields.domain);
  }
  assert.deepEqual(registered.data.subarray(112,144),state);
  await stage("lock",Buffer.alloc(32));
  await send("prepare",[...accounts(),meta(cache.publicKey,true,true)]);
  await send("lock_vault",[meta(frame,true),meta(owner,true,true),...proof(),system]);
  assert.deepEqual((await info(token)).data.subarray(32,64),frame.toBuffer());
  assert.equal((await info(frame)).lamports,registered.lamports+Number(amount));
  console.log("Locked",frame.toBase58(),"old owner",owner.toBase58());
  wallet=null;
  if(policyMode){
    const release=()=>send("release_cache",[meta(cache.publicKey,true),signer]);
    const prepare=async()=>{
      cache=Keypair.generate();
      await send("prepare",[...accounts(),meta(cache.publicKey,true,true)]);
    };
    const actions=["rotate","guardian","veto","accept","exit-vote"];
    const act=(id,target)=>send("key_action",[meta(frame,true),meta(policy,true),meta(upload,true),signer,meta(cache.publicKey)],Buffer.of(id),target);
    const execute=async(id,key,target,waitUntil=0n)=>{
      await stage(actions[id],target,key);
      await prepare();
      if(waitUntil){
        if(BigInt(await rpc.getSlot())+5n<waitUntil) await assert.rejects(act(id,target),/DelayActive/);
        while(BigInt(await rpc.getSlot())<waitUntil+1n) await wait(devnet?1800:300);
      }
      await act(id,target);
      if(id!==1 && id!==4){
        fields.domain=hash(Buffer.concat([Buffer.from("qday/epoch/v5"),fields.domain,Buffer.of(id),target]));
        if(id===3) fields.keyHash=target;
        const updated=(await info(frame)).data;
        assert.deepEqual(updated.subarray(80,112),fields.domain);
        assert.deepEqual(updated.subarray(48,80),fields.keyHash);
      }
      await release();
    };
    await release();
    if(!early){
      const rotated=pair();
      await execute(0,current,rotated.id);
      await execute(3,rotated,rotated.id);
      if(!devnet){
        await stage("rotate",pair().id,current);
        await prepare();
        await assert.rejects(act(0,pair().id),/UnknownRecoveryKey/);
        await send("cancel_upload",accounts());
        await release();
      }
      current=rotated;
      if(disaster){
        current=null;
        guardians[2]=null;
        console.log("Primary and third guardian unavailable");
      }
    }
    const replacement=pair(), target=early?next.publicKey.toBuffer():replacement.id;
    const id=early?4:1;
    await execute(id,guardians[0],target);
    assert.deepEqual((await info(policy)).data.subarray(208,240),Buffer.alloc(32));
    if(!devnet && !early){
      await stage("guardian",target,guardians[0]);
      await prepare();
      await assert.rejects(act(id,target),/DuplicateVote/);
      await send("cancel_upload",accounts());
      await release();
      await execute(1,guardians[1],target);
      await execute(2,current,Buffer.alloc(32));
      assert.deepEqual((await info(policy)).data.subarray(208,240),Buffer.alloc(32));
      await execute(1,guardians[0],target);
    }
    await execute(id,guardians[1],target);
    const approved=(await info(policy)).data;
    assert.deepEqual(approved.subarray(208,240),target);
    const ready=approved.readBigUInt64LE(240);
    assert.ok(ready>0n);
    if(!early){
      await execute(3,replacement,target,ready);
      current=replacement;
    }
    await stage(early?"exit":"recover",next.publicKey.toBuffer());
    await prepare();
    if(early) while(BigInt(await rpc.getSlot())<=ready) await wait(devnet?1800:300);
  } else if(!devnet){
    await send("release_cache",[meta(cache.publicKey,true),signer]);
    assert.equal(await info(cache.publicKey),null);
    cache=Keypair.generate();
    relay=Keypair.generate();
    payer=relay.publicKey;
    signer=meta(payer,true,true);
    upload=pda("proof",frame,payer);
    await rpc.confirmTransaction(await rpc.requestAirdrop(payer,1e9),"confirmed");
  }
  if(!policyMode){
    if(restored){
      const recovered=(await import("./restore.mjs")).restore();
      const restoredPk=recovered.publicKey.export({format:"der",type:"spki"}).subarray(-1312);
      assert.deepEqual(hash(restoredPk),keyHash);
      current={privateKey:recovered.privateKey,pk:restoredPk,id:keyHash};
      console.log("Reopened recovery fingerprint",keyHash.toString("hex"));
    }
    await stage("recover",next.publicKey.toBuffer());
    if(!devnet) await send("prepare",[...accounts(),meta(cache.publicKey,true,true)]);
  }
  const recover=dest=>send("recover_vault",[meta(frame,true),meta(dest,true,true),...proof(),...(early?[meta(policy)]:[])]);
  if(!devnet&&!policyMode) await assert.rejects(recover(next.publicKey),/CutoffNotReached/);
  if(!early) while(BigInt(await rpc.getSlot())<=cutoff+1n) await wait(devnet?1800:250);
  // Substitute the paying relay as destination while retaining a valid signer.
  await assert.rejects(send("recover_vault",[meta(frame,true),meta(payer,true,true),...proof(),...(early?[meta(policy)]:[]),meta(next.publicKey,false,true)]),early?/NoProposal/:/InvalidRecoveryProof/);
  assert.deepEqual((await info(token)).data.subarray(32,64),frame.toBuffer());
  await recover(next.publicKey);
  const migrated=(await info(token)).data;
  assert.deepEqual(migrated.subarray(32,64),next.publicKey.toBuffer());
  assert.equal(migrated.readBigUInt64LE(64),positionMode?1n:100n);
  if(extended) assert.deepEqual(migrated.subarray(165),extensions);
  assert.equal(await rpc.getBalance(next.publicKey),Number(amount));
  assert.equal((await info(frame)).lamports,registered.lamports);
  assert.equal(await info(upload),null);
  await assert.rejects(send("begin_upload",[...accounts(),system]),/AlreadyRecovered/);
  await send("release_cache",[meta(cache.publicKey,true),signer]);
  assert.equal(await info(cache.publicKey),null);
  if(disaster){
    assert.ok(await info(abandoned));
    console.log("return standby rent",await sendAndConfirmTransaction(rpc,new Transaction().add(
      SystemProgram.transfer({fromPubkey:payer,toPubkey:original.publicKey,lamports:await rpc.getBalance(payer)-5000})
    ),[standby],{commitment:"confirmed"}));
    relay=original;
    payer=relay.publicKey;
    signer=meta(payer,true,true);
    upload=abandoned;
    await send("cancel_upload",accounts());
    assert.equal(await info(abandoned),null);
    console.log("Disaster drill completed");
  }
  if(funded){
    assert.deepEqual((await info(nftPosition)).data,positionBytes);
    await withdraw(next);
  }else if(orca){
    assert.deepEqual((await info(nftPosition)).data,positionBytes);
    console.log("close",await orcaCall("close_position",[meta(next.publicKey,false,true),meta(payer,true),
      meta(nftPosition,true),meta(mint,true),meta(token,true),meta(tokenProgram)],Buffer.alloc(0),next));
    assert.equal(await info(nftPosition),null);
  }
  console.log({token:token.toBase58(),newOwner:next.publicKey.toBase58(),lamports:Number(amount)});
  console.table(rows);
} else {
// A second mint exercises generic account binding without a live DeFi dependency.
let positions,root;
if(defi){
  const {readDevnetPositions}=await import("../src/positions.js");
  const result=await readDevnetPositions(rpc,PublicKey,["13GYRNALMAMGdiWSnYzhUmGo1iA1VtCwYE5xjPTtg14","11guxcz7FR8rnZcVp5AQATbEReTZPZZooAyUxbnYqcT"]);
  console.log(result);
  positions=result.positions.map(p=>meta(new PublicKey(p.address)));
  root=result.root;
}else{
  const position=await allocate(82,k=>tokenIx([meta(k,true)],Buffer.of(20,0),payer.toBuffer(),Buffer.of(0)));
  const positionInfo=await info(position);
  root=hash(Buffer.concat([Buffer.alloc(32),position.toBuffer(),positionInfo.owner.toBuffer(),positionInfo.data]));
  positions=[meta(position)];
}
const cutoff=BigInt(await rpc.getSlot()+(devnet?25:6));
await send("enroll",[meta(frame,true),meta(owner,false,true),meta(token),signer,system,...positions],u64(cutoff),keyHash,domain);
const initial=(await info(frame)).data;
const asset=await info(token);
const state=hash(Buffer.concat([Buffer.from("qday/assets/v3"),owner.toBuffer(),u64(BigInt(await rpc.getBalance(owner))),
  token.toBuffer(),asset.owner.toBuffer(),u64(BigInt(asset.lamports)),asset.data,root]));
assert.deepEqual(initial.subarray(112,144),state);
const destination=hash(next.publicKey.toBuffer());
const msg=pqRecoveryMessage({program:programId.toBuffer(),frame:frame.toBuffer(),domain,owner:owner.toBuffer(),
  cutoff,keyHash,state,destination});
const chunks=pqChunks(pk,sign(null,msg,privateKey));
const accounts=[meta(frame),meta(upload,true),signer];
const begin=()=>send("begin_upload",[...accounts,system]);
const append=({offset,bytes})=>send("append",accounts,num(offset,2),num(bytes.length,4),bytes);
const finalize=(target,extra)=>send("finalize",[meta(frame,true),meta(upload,true),signer,meta(owner),meta(token),meta(cache.publicKey),...(extra?[meta(extra)]:positions)],target);
await begin();
await assert.rejects(append(chunks[1]),/InvalidChunk/);
await send("cancel_upload",accounts);
assert.equal(await info(upload),null);
await begin();
for(const chunk of chunks) await append(chunk);
await send("prepare",[...accounts,meta(cache.publicKey,true,true)]);
while(BigInt(await rpc.getSlot())<=cutoff+1n) await wait(250);
await adjust(-1);
await assert.rejects(finalize(destination),/StateCommitmentMismatch/);
await adjust(2);
await deposit(1);
await assert.rejects(finalize(destination,mint),/StateCommitmentMismatch/);
await assert.rejects(finalize(hash("wrong destination")),/InvalidRecoveryProof/);
assert.deepEqual((await info(frame)).data,initial);
await finalize(destination);
assert.equal(await info(upload),null);
const final=(await info(frame)).data;
assert.deepEqual(final.subarray(144,176),destination);
assert.ok(final.readBigUInt64LE(176)>cutoff);
await assert.rejects(begin(),/AlreadyRecovered/);
const migrate=()=>send("migrate",[meta(frame,true),meta(owner,false,true),meta(next.publicKey,false,true),meta(token,true),meta(tokenProgram),...positions]);
await migrate();
const migrated=(await info(token)).data;
assert.deepEqual(migrated.subarray(32,64),next.publicKey.toBuffer());
assert.equal(migrated.readBigUInt64LE(64),101n);
await assert.rejects(migrate(),/InvalidIdentity/);
await send("release_cache",[meta(cache.publicKey,true),signer]);
assert.equal(await info(cache.publicKey),null);
console.table(rows);
console.log({frame:frame.toBase58(),token:token.toBase58(),newOwner:next.publicKey.toBase58()});
}
