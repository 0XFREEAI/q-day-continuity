// Verify inclusion directly from finalized blocks. Only run inside the test namespace.
import assert from "node:assert/strict";
import {networkInterfaces} from "node:os";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
assert.deepEqual(Object.keys(networkInterfaces()),["lo"]);
const {Connection}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
const report=JSON.parse(readFileSync("distributed.json"));
const ids=JSON.parse(readFileSync("load-ids.json"));
const pending=new Map(ids.map(r=>[r.id,r.phase]));
assert.equal(pending.size,report.n);
const nodes=[18899,18909,18919,18929].map(p=>new Connection("http://127.0.0.1:"+p,"finalized"));
for(const rpc of nodes) assert.equal(await rpc.getGenesisHash(),report.genesis);
const slots=await nodes[0].getBlocks(report.startSlot,report.lastSlot,"finalized");
const phaseCounts={before:0,outage:0,restart:0};
let afterCutoff=0;
for(const slot of slots){
  const block=await nodes[0].getBlockSignatures(slot,"finalized");
  for(const sig of block.signatures){
    if(!pending.has(sig)) continue;
    phaseCounts[pending.get(sig)]++;
    pending.delete(sig);
    if(slot>report.endSlot) afterCutoff++;
  }
}
// Compare a block produced after recovery on every validator. A returning
// node may have pruned some earlier transaction history during replay.
const blocks=await Promise.all(nodes.map(n=>n.getBlockSignatures(report.lastSlot,"finalized")));
for(const block of blocks) assert.deepEqual(block,blocks[0]);
assert.equal(blocks[0].blockhash,report.hashes[0]);
for(const [phase,count] of Object.entries(phaseCounts)) assert.equal(count,report.groups[phase].finalized);
const evidence={phaseCounts,afterCutoff,unseen:pending.size,comparedSlot:report.lastSlot,commonHash:blocks[0].blockhash};
console.log(evidence);
writeFileSync("reconciled.json",JSON.stringify(evidence,null,2));
