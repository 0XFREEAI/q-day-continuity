import assert from "node:assert/strict";
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";

const rpc = new Connection("https://api.devnet.solana.com","finalized");
const program = new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
const [lockId,recoveryId,fixture] = process.argv.slice(2);
const expectedAmount=fixture==="orca"?"1":"100";
const hash = data => createHash("sha256").update(data).digest();
async function read(id,name) {
  const tx=await rpc.getTransaction(id,{commitment:"finalized",maxSupportedTransactionVersion:0});
  assert.ok(tx,"finalized transaction unavailable");
  assert.equal(tx.meta.err,null);
  const message=tx.transaction.message;
  const ix=message.compiledInstructions.find(i=>message.staticAccountKeys[i.programIdIndex].equals(program));
  assert.ok(ix);
  assert.deepEqual(Buffer.from(ix.data),hash("global:"+name).subarray(0,8));
  const keys=ix.accountKeyIndexes.map(i=>message.staticAccountKeys[i]);
  return {tx,message,ix,keys};
}
const lock=await read(lockId,"lock_vault");
const claim=await read(recoveryId,"recover_vault");
const [frame,destination,token]=claim.keys;
const old=lock.keys[1];
assert.ok(lock.keys[0].equals(frame) && lock.keys[2].equals(token));
assert.ok(lock.message.isAccountSigner(lock.ix.accountKeyIndexes[1]));
assert.ok(claim.message.isAccountSigner(claim.ix.accountKeyIndexes[1]));
assert.ok(!claim.message.staticAccountKeys.some(k=>k.equals(old)));
assert.ok(PublicKey.findProgramAddressSync([Buffer.from("vault4"),old.toBuffer(),token.toBuffer()],program)[0].equals(frame));
const {meta}=claim.tx;
const [vaultIndex,destIndex,tokenIndex]=claim.ix.accountKeyIndexes;
const before=meta.preTokenBalances.find(b=>b.accountIndex===tokenIndex);
const after=meta.postTokenBalances.find(b=>b.accountIndex===tokenIndex);
assert.equal(before.owner,frame.toBase58());
assert.equal(after.owner,destination.toBase58());
assert.equal(before.mint,after.mint);
assert.equal(before.uiTokenAmount.amount,expectedAmount);
assert.equal(after.uiTokenAmount.amount,expectedAmount);
assert.equal(meta.postBalances[destIndex]-meta.preBalances[destIndex],1000000);
assert.equal(meta.preBalances[vaultIndex]-meta.postBalances[vaultIndex],1000000);
console.log({slot:claim.tx.slot,old:old.toBase58(),destination:destination.toBase58(),
  signers:claim.message.staticAccountKeys.slice(0,claim.message.header.numRequiredSignatures).map(k=>k.toBase58()),
  amount:after.uiTokenAmount.amount,lamports:1000000});
