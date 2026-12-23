// Isolated devnet memo only. No hosted secrets or remote transaction bytes.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {restore} from "../validator/restore.mjs";
const {PublicKey,Connection,Transaction,TransactionInstruction,Keypair}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
const rpc=new Connection("https://api.devnet.solana.com","confirmed");
const payer=new PublicKey("J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
const member=new PublicKey("EkVzC9jvAjqEdhWtKsJkAD8htArKRxr726KVyV86n6Kr");
const memo=new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const mode=process.argv[2];
assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const trace=await (await fetch("https://www.cloudflare.com/cdn-cgi/trace",{signal:AbortSignal.timeout(8000)})).text();
const country=trace.match(/^loc=([A-Z]{2})$/m)?.[1];
assert.ok(country&&!["XX","T1"].includes(country));
function build(remote,blockhash,origin,run){
  assert.match(origin,/^[A-Z]{2}$/);
  assert.match(run,/^[1-9][0-9]{5,15}$/);
  assert.ok(PublicKey.isOnCurve(remote)&&!remote.equals(member)&&!remote.equals(payer));
  return new Transaction({feePayer:payer,recentBlockhash:blockhash}).add(new TransactionInstruction({
    programId:memo,keys:[remote,member].map(pubkey=>({pubkey,isSigner:true,isWritable:false})),
    data:Buffer.from("QDAY devnet signing drill "+run+" hosted egress "+origin)
  }));
}
if(mode==="remote"){
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  const run=process.env.GITHUB_RUN_ID;
  const key=Keypair.generate();
  const {blockhash}=await rpc.getLatestBlockhash();
  const tx=build(key.publicKey,blockhash,country,run);
  tx.partialSign(key);
  assert.ok(tx.verifySignatures(false));
  const signature=tx.signatures.find(s=>s.publicKey.equals(key.publicKey)).signature.toString("base64");
  console.log("REGIONAL_PROOF "+JSON.stringify({run,blockhash,country,signature,key:key.publicKey.toString()}));
}else{
  assert.equal(mode,"local");
  const proof=JSON.parse(readFileSync(process.argv[3],"utf8"));
  assert.equal(proof.run,process.argv[4]);
  assert.notEqual(country,proof.country);
  const remote=new PublicKey(proof.key);
  const tx=build(remote,proof.blockhash,proof.country,proof.run);
  tx.addSignature(remote,Buffer.from(proof.signature,"base64"));
  assert.ok(tx.verifySignatures(false));
  assert.ok((await rpc.isBlockhashValid(proof.blockhash,{commitment:"confirmed"})).value);
  const fee=(await rpc.getFeeForMessage(tx.compileMessage())).value;
  assert.ok(fee>0&&fee<=20000);
  const local=restore().members[0];
  const relay=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER))));
  assert.ok(local.publicKey.equals(member)&&relay.publicKey.equals(payer));
  tx.partialSign(local,relay);
  assert.ok(tx.verifySignatures());
  const sig=await rpc.sendRawTransaction(tx.serialize(),{maxRetries:2,preflightCommitment:"confirmed"});
  console.log({sig,local:country,hosted:proof.country,run:proof.run});
  assert.equal((await rpc.confirmTransaction(sig,"finalized")).value.err,null);
  const record=await rpc.getTransaction(sig,{commitment:"finalized",maxSupportedTransactionVersion:0});
  assert.equal(record.meta.err,null);
  assert.equal(record.meta.fee,fee);
  assert.deepEqual(Buffer.from(record.transaction.message.serialize()),tx.serializeMessage());
  const signed=Transaction.populate(record.transaction.message,record.transaction.signatures);
  assert.ok(signed.verifySignatures());
  console.log({slot:record.slot,fee,verified:signed.signatures.length});
}
