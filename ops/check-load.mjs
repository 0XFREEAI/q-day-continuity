// Reconcile early inclusion independently of the post-expiry status query.
import {networkInterfaces} from "node:os";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const {Connection}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
assert.deepEqual(Object.keys(networkInterfaces()),["lo"]);
const rpc=new Connection("http://127.0.0.1:18899","finalized");
const {submitted,result}=JSON.parse(readFileSync("submitted.json"));
assert.equal(await rpc.getGenesisHash(),result.genesis);
assert.ok(await rpc.getSlot()>result.endSlot);
const pending=new Map(submitted.map(x=>[x.id,x.price]));
assert.equal(pending.size,result.submitted);
const samples=[];
const included={0:0,10000:0};
for(const slot of await rpc.getBlocks(result.startSlot,result.endSlot,"finalized")){
  const block=await rpc.getBlockSignatures(slot,"finalized");
  for(const sig of block.signatures){
    if(!pending.has(sig)) continue;
    const price=pending.get(sig);
    if(!included[price]){
      const tx=await rpc.getTransaction(sig,{maxSupportedTransactionVersion:0});
      assert.equal(tx.meta.err,null);
      assert.equal(tx.slot,slot);
      assert.ok(tx.meta.computeUnitsConsumed>500000);
      samples.push({price,slot,sig,fee:tx.meta.fee,units:tx.meta.computeUnitsConsumed});
    }
    included[price]++;
    pending.delete(sig);
  }
}
assert.equal(samples.length,2);
const evidence={included,remainingAtEnd:pending.size,samples};
writeFileSync("inclusion.json",JSON.stringify(evidence,null,2));
console.log(evidence);
