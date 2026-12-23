// Ten shared finalized observations under sustained local overload.
// Never forward the local backlog to the cluster.
import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
import {createRequire} from "node:module";
const {Connection,PublicKey}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
const rpc=new Connection("https://api.devnet.solana.com","finalized");
assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const program=new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
const start=performance.now(),limit=1000;
let received=0,served=0,rejected=0,slot=0,worst=0;
const queue=[];
const timer=setInterval(()=>{
  received+=20;
  for(let i=0;i<20;i++){
    if(queue.length<limit) queue.push(performance.now());
    else rejected++;
  }
},100);
try{
  for(let i=1;i<=10;i++){
    await wait(Math.max(0,start+i*18000-performance.now()));
    if(i===10) clearInterval(timer);
    const account=await rpc.getAccountInfoAndContext(program,{minContextSlot:slot});
    assert.ok(account.context.slot>slot&&account.value?.executable);
    assert.equal(account.value.owner.toString(),"BPFLoaderUpgradeab1e11111111111111111111111");
    slot=account.context.slot;
    const fees=await rpc.getRecentPrioritizationFees();
    assert.ok(fees.length>0);
    const age=Math.round(performance.now()-queue[0]);
    worst=Math.max(worst,age);
    served+=queue.length;
    queue.length=0;
    console.log(JSON.stringify({i,slot,age,received,served,rejected,feeSamples:fees.length,
      peakMicroLamportsPerCU:Math.max(...fees.map(f=>f.prioritizationFee))}));
  }
}finally{clearInterval(timer);}
assert.equal(received,served+rejected);
assert.equal(served,limit*10);
assert.ok(rejected>0&&worst<30000);
console.log(JSON.stringify({elapsedMs:Math.round(performance.now()-start),worst,served,rejected,received}));
