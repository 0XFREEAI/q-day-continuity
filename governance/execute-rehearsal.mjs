// Single disposable devnet proposal. Default mode cannot sign or broadcast.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
import {Connection,Keypair,PublicKey,SYSVAR_CLOCK_PUBKEY} from "@solana/web3.js";
import * as s from "@sqds/multisig";
import {pathToFileURL} from "node:url";
const sha=data=>createHash("sha256").update(data).digest("hex");
const rpc=new Connection("https://api.devnet.solana.com","finalized");
const pub=x=>new PublicKey(x);
const squads=pub("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const multisigPda=pub("K7ohxabTREaDVu13LGobMGpbAQC81r4eWJ3eMbPfTXQ");
const staged=pub("D8jWbhE3tE3CjP3RYuvFwGXPBFykMWYNVkDfzrXeCPqq");
const proposal=pub("FS1pjVWsETk3DDo7osoC4sdgMm7mpjrB8gQRVpQXReY7");
const member=pub("EkVzC9jvAjqEdhWtKsJkAD8htArKRxr726KVyV86n6Kr");
const feePayer=pub("J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
const deadline=Date.parse("2026-12-25T20:41:13Z")/1000;
const expected=[
  "0ed090f8f303ab210559cf36647cffb7912bde5d6207f933535434bffad0309d",
  "cdc2e2197774445c8099274da43d385cc06d8ccf1b88e103450b1faf8ee2ec06",
  "d76f1f8d793a67c8232ea90659a000ec2b04c3a5c9f889c1eb313b610b226d08"
];
export function gate(kind,approvedAt,now){
  assert.ok(Number.isSafeInteger(now)&&Number.isSafeInteger(approvedAt));
  if(kind==="Executed"){
    assert.ok(approvedAt>=deadline&&approvedAt<=now);
    return "done";
  }
  assert.equal(kind,"Approved");
  assert.equal(approvedAt+172800,deadline);
  return now>=deadline?"ready":"locked";
}
async function snapshot(){
  const {value,context}=await rpc.getMultipleAccountsInfoAndContext([multisigPda,staged,proposal,SYSVAR_CLOCK_PUBKEY]);
  const vote=s.accounts.Proposal.fromAccountInfo(value[2])[0];
  assert.ok(vote.multisig.equals(multisigPda));
  assert.equal(vote.transactionIndex.toString(),"1");
  for(let i=0;i<3;i++){
    assert.ok(value[i].owner.equals(squads)&&!value[i].executable);
    if(i!==2||vote.status.__kind!=="Executed") assert.equal(sha(value[i].data),expected[i]);
  }
  const now=Number(value[3].data.readBigInt64LE(32));
  const state=gate(vote.status.__kind,Number(vote.status.timestamp),now);
  console.log({slot:context.slot,chainUTC:new Date(now*1000).toISOString(),state,secondsLeft:Math.max(0,deadline-now)});
  return state;
}
function exact(message){
  const hash=message.recentBlockhash;
  try{
    message.recentBlockhash=PublicKey.default.toString();
    assert.equal(sha(message.serialize()),"92c5164f962583aaec421daff374d8905b30f4750776100912f7ea6bcd71111a");
  }finally{message.recentBlockhash=hash;}
}
export function verifyMemo(logs){
  const memo="Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
  const start=logs.indexOf(memo+" invoke [2]");
  assert.ok(start>=0&&logs.indexOf(memo+" success",start)>start);
}
async function receipt(sig){
  const tx=await rpc.getTransaction(sig,{commitment:"finalized",maxSupportedTransactionVersion:0});
  assert.ok(tx);
  assert.equal(tx.meta.err,null);
  exact(tx.transaction.message);
  verifyMemo(tx.meta.logMessages);
  assert.equal(await snapshot(),"done");
  console.log("Verified finalized memo",sig,tx.slot);
}
async function main(){
  assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
  const state=await snapshot();
  if(state==="done"){
    const entries=await rpc.getSignaturesForAddress(proposal,{limit:20},"finalized");
    const found=entries.find(x=>!x.err&&x.memo?.includes("QDAY devnet governance rehearsal only"));
    if(process.argv[3]||found) return receipt(process.argv[3]||found.signature);
    const last=entries.find(x=>!x.err);
    assert.ok(last);
    return receipt(last.signature);
  }
  const latest=await rpc.getLatestBlockhash("confirmed");
  const tx=await s.transactions.vaultTransactionExecute({connection:rpc,multisigPda,transactionIndex:1n,
    member,feePayer,blockhash:latest.blockhash});
  exact(tx.message);
  const sim=(await rpc.simulateTransaction(tx,{commitment:"confirmed",sigVerify:false})).value;
  if(state==="locked"){
    assert.equal(sim.err?.InstructionError?.[1]?.Custom,6021);
    console.log("Squads enforced the timelock. No keys loaded.");
    if(process.argv[2]==="--execute") process.exitCode=3;
    return;
  }
  assert.equal(sim.err,null);
  verifyMemo(sim.logs);
  if(process.argv[2]!=="--execute") return console.log("Simulation passed. No submission.");
  assert.equal(await snapshot(),"ready");
  const {restore}=await import("../validator/restore.mjs");
  const signer=restore().members[0];
  const fee=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER))));
  assert.ok(fee.publicKey.equals(feePayer)&&signer.publicKey.equals(member));
  const cost=(await rpc.getFeeForMessage(tx.message,"confirmed")).value;
  assert.ok(Number.isInteger(cost)&&cost>0&&cost<=20000);
  tx.sign([fee,signer]);
  const sig=await rpc.sendRawTransaction(tx.serialize(),{maxRetries:3,preflightCommitment:"confirmed"});
  console.log("Submitted devnet memo",sig);
  for(let i=0;i<50;i++){
    await wait(2000);
    const status=(await rpc.getSignatureStatuses([sig],{searchTransactionHistory:true})).value[0];
    if(status) assert.equal(status.err,null);
    if(status?.confirmationStatus==="finalized") return receipt(sig);
  }
  throw Error("Unresolved confirmation. Check finalized proposal and signature before retry.");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await main();
