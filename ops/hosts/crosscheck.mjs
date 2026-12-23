// Follow up only missing load IDs on the remaining private validators.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {guard,nodes} from "./lab.mjs";

const traffic=JSON.parse(readFileSync("traffic.json"));
assert.deepEqual(await guard(),{genesis:traffic.genesis,identities:traffic.identities});
assert.ok(await nodes[0].getBlockHeight("finalized")>traffic.lastValid);
let missing=JSON.parse(readFileSync("traffic-ids.json"));
assert.equal(new Set(missing).size,traffic.count);
const votes=Array(4).fill(0);
for(const i of [0,2,1,3]){
  const rest=[];
  for(let k=0;k<missing.length;k+=200){
    const batch=missing.slice(k,k+200);
    const {value}=await nodes[i].getSignatureStatuses(batch,{searchTransactionHistory:true});
    assert.equal(value.length,batch.length);
    value.forEach((v,j)=>{
      if(!v) rest.push(batch[j]);
      else {
        assert.equal(v.err,null);
        assert.equal(v.confirmationStatus,"finalized");
        votes[i]++;
      }
    });
  }
  missing=rest;
}
assert.equal(votes[0],traffic.stats.finalized);
assert.equal(missing.length,traffic.stats.unseen||0);
writeFileSync("crosscheck.json",JSON.stringify({votes,missing}));
console.log("Still unseen on all four validators",missing.length);
