// Read-only verification of the two v5 devnet fixtures. No wallet required.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { Connection, PublicKey } from "@solana/web3.js";
import { decodePolicy } from "../src/index.js";

const rpc = new Connection("https://api.devnet.solana.com","finalized");
const program = new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
const [frameId,...ids] = process.argv.slice(2);
const frame = new PublicKey(frameId);
const policy = PublicKey.findProgramAddressSync([Buffer.from("policy"),frame.toBuffer()],program)[0];
const hash = s=>createHash("sha256").update(s).digest().subarray(0,8);
const [f,p] = await rpc.getMultipleAccountsInfo([frame,policy]);
assert.ok(f.owner.equals(program) && p.owner.equals(program));
assert.deepEqual(f.data.subarray(0,8),hash("account:PqFrame"));
const state = decodePolicy(p.data);
const actions=[];
for (const id of ids) {
  await wait(600);
  const tx=await rpc.getTransaction(id,{commitment:"finalized",maxSupportedTransactionVersion:0});
  assert.ok(tx,"missing finalized transaction");
  assert.equal(tx.meta.err,null);
  const m=tx.transaction.message;
  const ix=m.compiledInstructions.find(i=>m.staticAccountKeys[i.programIdIndex].equals(program));
  const data=Buffer.from(ix.data);
  assert.deepEqual(data.subarray(0,8),hash("global:key_action"));
  assert.ok(m.staticAccountKeys[ix.accountKeyIndexes[0]].equals(frame));
  assert.ok(m.staticAccountKeys[ix.accountKeyIndexes[1]].equals(policy));
  const events=tx.meta.logMessages.filter(l=>l.startsWith("Program data: "))
    .map(l=>Buffer.from(l.slice(14),"base64")).filter(b=>b.subarray(0,8).equals(hash("event:KeyActionRecorded")));
  assert.equal(events.length,1);
  const [e]=events;
  assert.equal(e.length,145);
  assert.deepEqual(e.subarray(8,40),frame.toBuffer());
  assert.equal(data[8],e[40]);
  assert.deepEqual(data.subarray(9),e.subarray(73,105));
  actions.push({kind:e[40], signer:e.subarray(41,73), target:e.subarray(73,105),
    ready:e.readBigUInt64LE(105),domain:e.subarray(113),slot:BigInt(tx.slot)});
}
const exit=actions.length===2;
assert.deepEqual(actions.map(x=>x.kind),exit?[4,4]:[0,3,1,1,3]);
const [first,second]=exit?actions:actions.slice(2);
assert.notDeepEqual(first.signer,second.signer);
for(const vote of [first,second]) assert.ok(state.guardians.some(g=>g.equals(vote.signer)));
assert.deepEqual(first.target,second.target);
assert.deepEqual(first.domain,second.domain);
assert.equal(first.ready,0n);
assert.equal(second.ready,second.slot+state.delay);
const recovered=f.data.readBigUInt64LE(176);
assert.ok(recovered>=second.ready);
assert.equal(f.data[208],1);
if(exit){
  assert.ok(recovered<=f.data.readBigUInt64LE(40));
  assert.ok(state.exit);
  assert.deepEqual(createHash("sha256").update(second.target).digest(),f.data.subarray(144,176));
}else{
  const [rotate,accept,,,fallback]=actions;
  assert.deepEqual(rotate.target,accept.signer);
  assert.deepEqual(accept.target,accept.signer);
  assert.notDeepEqual(rotate.signer,accept.signer);
  assert.deepEqual(accept.domain,first.domain);
  assert.ok(fallback.slot>=second.ready && fallback.slot<=recovered);
  assert.deepEqual(fallback.signer,second.target);
  assert.deepEqual(fallback.target,second.target);
  assert.deepEqual(fallback.signer,f.data.subarray(48,80));
  assert.deepEqual(fallback.domain,f.data.subarray(80,112));
}
console.log({frame:frameId,exit,delay:state.delay,quorum:second.slot,ready:second.ready,recovered});
