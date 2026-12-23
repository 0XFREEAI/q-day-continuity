// Disposable Squads creation only. No program authority or treasury is transferred.
import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
import {readFileSync} from "node:fs";
import * as s from "@sqds/multisig";
import {Connection,Keypair,PublicKey,Transaction,TransactionInstruction,TransactionMessage,
  sendAndConfirmTransaction} from "@solana/web3.js";

const genesis="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const payer=new PublicKey("J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
const memo=new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const mode=process.argv[2];
const evidence=JSON.parse(readFileSync(new URL("./devnet-evidence.json",import.meta.url)));
const connection=new Connection("https://api.devnet.solana.com",mode==="verify"?"finalized":"confirmed");
assert.equal(await connection.getGenesisHash(),genesis);
const rpcHint=async()=>{
  const r=await fetch("https://solana-devnet.api.onfinality.io/public",{method:"POST",
    headers:{"content-type":"application/json"},signal:AbortSignal.timeout(6000),
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getGenesisHash"})});
  assert.equal((await r.json()).result,genesis);
  return r.headers.get("x-continent")||"unknown";
};
const members=(mode==="verify"?evidence.members:process.env.QDAY_ROSTER.split(",")).map(x=>new PublicKey(x));
assert.equal(new Set(members.map(k=>k.toString())).size,5);
assert.equal(members.length,5);
assert.ok(members.every(k=>PublicKey.isOnCurve(k)&&!payer.equals(k)));
const config=await s.accounts.ProgramConfig.fromAccountAddress(connection,s.getProgramConfigPda({})[0]);
assert.equal(config.multisigCreationFee.toString(),"0");
const local=async()=>{
  const {restore}=await import("../validator/restore.mjs");
  const keys=restore().members.map(k=>Keypair.fromSecretKey(k.secretKey));
  assert.deepEqual(keys.map(k=>k.publicKey.toString()),members.map(k=>k.toString()));
  const fee=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER))));
  assert.ok(fee.publicKey.equals(payer));
  return {keys,fee};
};
function build(createKey,blockhash){
  const [multisigPda]=s.getMultisigPda({createKey});
  const create=s.instructions.multisigCreateV2({creator:payer,createKey,multisigPda,treasury:config.treasury,
    threshold:3,timeLock:172800,configAuthority:null,rentCollector:null,
    members:members.map(key=>({key,permissions:s.types.Permissions.all()}))});
  const proof=new TransactionInstruction({programId:memo,keys:[{pubkey:members[0],isWritable:false,isSigner:true}],
    data:Buffer.from("QDAY DEVNET ONLY | restore | 3/5 | 172800 | "+multisigPda.toString())});
  return {multisigPda,tx:new Transaction({feePayer:payer,recentBlockhash:blockhash}).add(create,proof)};
}
if(mode==="remote"){
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  const region=await rpcHint();
  const create=Keypair.generate();
  const {blockhash}=await connection.getLatestBlockhash("confirmed");
  const {multisigPda,tx}=build(create.publicKey,blockhash);
  tx.partialSign(create);
  assert.ok(tx.verifySignatures(false));
  const signature=tx.signatures.find(k=>k.publicKey.equals(create.publicKey)).signature.toString("base64");
  console.log("QDAY_RECEIPT "+JSON.stringify({region,create:create.publicKey.toString(),blockhash,
    address:multisigPda.toString(),signature}));
}else if(mode==="create"){
  const {keys,fee}=await local();
  const {region,create,blockhash,address,signature}=JSON.parse(readFileSync(process.argv[3],"utf8"));
  const remote=new PublicKey(create);
  assert.ok(!members.some(k=>k.equals(remote))&&!remote.equals(payer));
  const {multisigPda,tx}=build(remote,blockhash);
  assert.equal(multisigPda.toString(),address);
  tx.addSignature(remote,Buffer.from(signature,"base64"));
  assert.ok(tx.verifySignatures(false));
  assert.equal((await connection.isBlockhashValid(blockhash,{commitment:"confirmed"})).value,true);
  tx.partialSign(keys[0],fee);
  assert.ok(tx.verifySignatures());
  const sig=await connection.sendRawTransaction(tx.serialize(),{maxRetries:3,preflightCommitment:"confirmed"});
  console.log("create",address,sig,"remote hint",region);
  assert.equal((await connection.confirmTransaction(sig,"finalized")).value.err,null);
  console.log("local hint",await rpcHint());
}else{
  assert.ok(["vote","verify"].includes(mode));
  const multisigPda=new PublicKey(mode==="verify"?evidence.address:process.argv[3]);
  const cfg=await s.accounts.Multisig.fromAccountAddress(connection,multisigPda);
  assert.equal(cfg.threshold,3);
  assert.equal(cfg.timeLock,172800);
  assert.ok(cfg.configAuthority.equals(PublicKey.default)&&!cfg.rentCollector);
  assert.equal(cfg.members.length,5);
  for(const key of members) assert.ok(cfg.members.some(m=>m.key.equals(key)&&m.permissions.mask===7));
  const transactionIndex=1n;
  const [vault]=s.getVaultPda({multisigPda,index:0});
  if(mode==="verify"){
    assert.equal(vault.toString(),evidence.vault);
    const record=await connection.getTransaction(evidence.tx,{commitment:"finalized",maxSupportedTransactionVersion:0});
    assert.equal(record.meta.err,null);
    const actual=Transaction.populate(record.transaction.message,record.transaction.signatures);
    const remote=new PublicKey(evidence.create);
    const expected=build(remote,evidence.blockhash);
    assert.ok(expected.multisigPda.equals(multisigPda));
    assert.deepEqual(actual.serializeMessage(),expected.tx.serializeMessage());
    assert.ok(actual.verifySignatures());
    assert.equal(actual.signatures.length,3);
    assert.equal(actual.signatures.find(x=>x.publicKey.equals(remote)).signature.toString("base64"),evidence.signature);
    const frame=await connection.getAccountInfo(new PublicKey(evidence.frame));
    assert.equal(frame.owner.toString(),"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
    assert.equal(frame.data.subarray(48,80).toString("hex"),evidence.pq);
    assert.equal(frame.data[208],1);
    console.log("Creation and recovery slots",record.slot,frame.data.readBigUInt64LE(176));
  }
  const [proposal]=s.getProposalPda({multisigPda,transactionIndex});
  const [staged]=s.getTransactionPda({multisigPda,index:transactionIndex});
  const state=()=>s.accounts.Proposal.fromAccountAddress(connection,proposal);
  const data=Buffer.from("QDAY devnet governance rehearsal only");
  async function check(){
    const saved=await s.accounts.VaultTransaction.fromAccountAddress(connection,staged);
    const msg=saved.message;
    assert.equal(saved.vaultIndex,0);
    assert.equal(saved.ephemeralSignerBumps.length,0);
    assert.equal(msg.addressTableLookups.length,0);
    assert.equal(msg.instructions.length,1);
    const [ix]=msg.instructions;
    assert.ok(msg.accountKeys[ix.programIdIndex].equals(memo));
    assert.deepEqual(Buffer.from(ix.data),data);
    assert.equal(ix.accountIndexes.length,1);
    assert.ok(msg.accountKeys[ix.accountIndexes[0]].equals(vault));
  }
  if(mode==="vote"){
    const {keys,fee}=await local();
    const creator=keys[0].publicKey;
    const args={multisigPda,transactionIndex,creator,rentPayer:payer};
    const send=(k,...ixs)=>sendAndConfirmTransaction(connection,new Transaction().add(...ixs),
      [fee,k],{commitment:"confirmed",preflightCommitment:"confirmed"});
    if(cfg.transactionIndex.toString()==="0"){
      const transactionMessage=new TransactionMessage({payerKey:vault,recentBlockhash:(await connection.getLatestBlockhash()).blockhash,
        instructions:[new TransactionInstruction({programId:memo,keys:[{pubkey:vault,isWritable:false,isSigner:true}],data})]});
      console.log("stage",await send(keys[0],s.instructions.vaultTransactionCreate({...args,transactionMessage,
        vaultIndex:0,ephemeralSigners:0}),s.instructions.proposalCreate(args)));
    }
    await check();
    for(const key of keys.slice(0,3)){
      if((await state()).approved.some(k=>k.equals(key.publicKey))) continue;
      console.log("approve",await send(key,s.instructions.proposalApprove({multisigPda,transactionIndex,member:key.publicKey})));
      const count=(await state()).approved.length;
      const tx=await s.transactions.vaultTransactionExecute({connection,multisigPda,transactionIndex,member:creator,
        feePayer:payer,blockhash:(await connection.getLatestBlockhash()).blockhash});
      const result=await connection.simulateTransaction(tx);
      assert.equal(result.value.err?.InstructionError?.[1]?.Custom,count<3?6008:6021);
      console.log("execution rejected",count,JSON.stringify(result.value.err));
      await wait(600);
    }
  }
  await check();
  const vote=await state();
  const executed=mode==="verify"&&vote.status.__kind==="Executed";
  if(executed) assert.ok(Number(vote.status.timestamp)>=Date.parse("2026-12-25T20:41:13Z")/1000);
  else assert.equal(vote.status.__kind,"Approved");
  assert.deepEqual(vote.approved.map(k=>k.toString()).sort(),members.slice(0,3).map(k=>k.toString()).sort());
  console.log(executed?"Executed":"Earliest execution by chain clock",
    new Date((Number(vote.status.timestamp)+(executed?0:cfg.timeLock))*1000).toISOString());
  console.log({multisig:multisigPda.toString(),vault:vault.toString(),proposal:proposal.toString(),
    approved:vote.approved.length,timeLock:cfg.timeLock,status:vote.status.__kind});
}
