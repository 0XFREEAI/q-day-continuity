import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Connection, PublicKey, Keypair, SystemProgram, Transaction, TransactionInstruction,
  ComputeBudgetProgram, sendAndConfirmTransaction } from "@solana/web3.js";
import { pqChunks, pqRecoveryMessage } from "../src/pq.js";

const devnet=process.argv.includes("--devnet");
let nextRequest=0;
const rpc = new Connection(devnet?"https://api.devnet.solana.com":"http://127.0.0.1:18899",{
  commitment:"confirmed",
  fetchMiddleware: (url,options,run)=>{
    if(!devnet) return run(url,options);
    const start=Math.max(Date.now(),nextRequest);
    nextRequest=start+500;
    setTimeout(()=>run(url,options),start-Date.now());
  }
});
if(devnet) assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const programId = new PublicKey("HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
const relay = devnet ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse((await import("node:fs")).readFileSync(process.env.QDAY_DEVNET_PAYER,"utf8")))) : Keypair.generate();
const wallet=Keypair.generate(), next=Keypair.generate(), cache=Keypair.generate();
const owner = wallet.publicKey, payer = relay.publicKey;
const pda = (tag,...keys) => PublicKey.findProgramAddressSync([Buffer.from(tag),...keys.map(k=>k.toBuffer())],programId)[0];
const frame = pda("pq",owner), upload = pda("proof",frame,payer);
const hash = input => createHash("sha256").update(input).digest();
const meta = (pubkey,isWritable=false,isSigner=false) => ({pubkey,isWritable,isSigner});
const num = (n,len) => {const b=Buffer.alloc(len); b.writeUIntLE(n,0,len); return b;};
const u64 = n => {const b=Buffer.alloc(8); b.writeBigUInt64LE(n); return b;};
const info = key => rpc.getAccountInfo(key);
const rows = [];
async function send(name,keys,...args) {
  const tx = new Transaction();
  if (name==="finalize") tx.add(ComputeBudgetProgram.setComputeUnitLimit({units:400000}));
  if(name==="prepare") tx.add(ComputeBudgetProgram.setComputeUnitLimit({units:1350000}),
    SystemProgram.createAccount({fromPubkey:payer,newAccountPubkey:cache.publicKey,space:20616,programId,
      lamports:await rpc.getMinimumBalanceForRentExemption(20616)}));
  tx.add(new TransactionInstruction({programId,keys,data:Buffer.concat([hash("global:"+name).subarray(0,8),...args])}));
  const sig = await sendAndConfirmTransaction(rpc,tx,({prepare:[relay,cache],migrate:[relay,wallet,next],enroll:[relay,wallet]})[name]??[relay],
    {commitment:"confirmed",preflightCommitment:"confirmed"});
  const bytes = tx.serialize().length;
  assert.ok(bytes<=1232);
  if(devnet) console.log(name,sig);
  let result;
  for(let i=0;i<8&&!result;i++){
    result=await rpc.getTransaction(sig,{commitment:"confirmed",maxSupportedTransactionVersion:0});
    if(!result) await wait(500);
  }
  assert.equal(result.meta.err,null);
  rows.push({name,bytes,units:result.meta.computeUnitsConsumed});
}
if(!devnet) await rpc.confirmTransaction(await rpc.requestAirdrop(payer,1e9),"confirmed");
const deposit=lamports=>sendAndConfirmTransaction(rpc,new Transaction().add(SystemProgram.transfer({fromPubkey:payer,toPubkey:owner,lamports})),[relay],{commitment:"confirmed"});
await deposit(2000000);
// Legacy Token instructions InitializeMint2, InitializeAccount3, MintTo and Burn.
const tokenProgram = new PublicKey(process.argv.includes("--token22")?"TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb":"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
function tokenIx(keys,...bytes) {
  return new TransactionInstruction({programId:tokenProgram,keys,data:Buffer.concat(bytes)});
}
async function allocate(space,initialize) {
  const account=Keypair.generate();
  const tx=new Transaction().add(SystemProgram.createAccount({
    fromPubkey:payer,newAccountPubkey:account.publicKey,space,programId:tokenProgram,
    lamports:await rpc.getMinimumBalanceForRentExemption(space)
  }),initialize(account.publicKey));
  await sendAndConfirmTransaction(rpc,tx,[relay,account],{commitment:"confirmed"});
  return account.publicKey;
}
const mint=await allocate(82,k=>tokenIx([meta(k,true)],Buffer.of(20,0),payer.toBuffer(),Buffer.of(0)));
const token=await allocate(165,k=>tokenIx([meta(k,true),meta(mint)],Buffer.of(18),owner.toBuffer()));
async function adjust(amount) {
  const issue=amount>0;
  const keys=issue?[meta(mint,true),meta(token,true),signer]:[meta(token,true),meta(mint,true),meta(owner,false,true)];
  const tx=new Transaction().add(tokenIx(keys,Buffer.of(issue?7:8),u64(BigInt(Math.abs(amount)))));
  await sendAndConfirmTransaction(rpc,tx,issue?[relay]:[relay,wallet],{commitment:"confirmed"});
}
const signer=meta(payer,true,true), system=meta(SystemProgram.programId);
await adjust(100);
const {publicKey,privateKey}=generateKeyPairSync("ml-dsa-44");
const pk=publicKey.export({format:"der",type:"spki"}).subarray(-1312);
const keyHash=hash(pk), domain=hash(await rpc.getGenesisHash());
// A second mint exercises generic account binding without a live DeFi dependency.
const position=await allocate(82,k=>tokenIx([meta(k,true)],Buffer.of(20,0),payer.toBuffer(),Buffer.of(0)));
const positionInfo=await info(position);
const root=hash(Buffer.concat([Buffer.alloc(32),position.toBuffer(),positionInfo.owner.toBuffer(),positionInfo.data]));
const cutoff=BigInt(await rpc.getSlot()+(devnet?25:6));
await send("enroll",[meta(frame,true),meta(owner,false,true),meta(token),signer,system,meta(position)],u64(cutoff),keyHash,domain);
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
const finalize=(target,extra=position)=>send("finalize",[meta(frame,true),meta(upload,true),signer,meta(owner),meta(token),meta(cache.publicKey),meta(extra)],target);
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
const migrate=()=>send("migrate",[meta(frame,true),meta(owner,false,true),meta(next.publicKey,false,true),meta(token,true),meta(tokenProgram),meta(position)]);
await migrate();
const migrated=(await info(token)).data;
assert.deepEqual(migrated.subarray(32,64),next.publicKey.toBuffer());
assert.equal(migrated.readBigUInt64LE(64),101n);
await assert.rejects(migrate(),/InvalidIdentity/);
await send("release_cache",[meta(cache.publicKey,true),signer]);
assert.equal(await info(cache.publicKey),null);
console.table(rows);
console.log({frame:frame.toBase58(),token:token.toBase58(),newOwner:next.publicKey.toBase58()});
