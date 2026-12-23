import assert from "node:assert/strict";
import {createPrivateKey,sign} from "node:crypto";
import {writeFileSync,existsSync} from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
import {guard,nodes,localRequire,Transaction,Keypair,TransactionInstruction,ComputeBudgetProgram,load} from "./lab.mjs";
const {genesis,identities}=await guard();
const bs58=localRequire("bs58");
const rpc=nodes[0], workers=[];
for(let i=0;i<10;i++){
  const key=Keypair.generate();
  const sig=await rpc.requestAirdrop(key.publicKey,1e9);
  assert.equal((await rpc.confirmTransaction(sig,"confirmed")).value.err,null);
  workers.push({feePayer:key.publicKey,secret:createPrivateKey({format:"der",type:"pkcs8",
    key:Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),key.secretKey.subarray(0,32)])})});
}
const startSlot=await rpc.getSlot(), start=Date.now(), ids=[];
let latest,errors=0,count=0,boost=0,boosted=false;
const batchSize=Number(process.env.LAB_BATCH||14);
const cadence=process.env.LAB_CADENCE||"burst";
const sustained=process.env.LAB_HOST_FAILURE==="1";
const maxRetries=sustained?(process.env.LAB_HUB_FAILURE==="1"&&process.env.LAB_RETRY_90==="1"?90:15):2;
if(sustained) assert.ok(batchSize===18&&cadence==="steady");
const starts=[];
assert.ok(["burst","dense","steady"].includes(cadence));
assert.ok(Number.isInteger(batchSize)&&batchSize>0&&batchSize<=24);
for(let batch=0;batch<1500&&Date.now()-start<150000;batch++){
  if(sustained){
    if(batch===900) break;
    await wait(Math.max(0,start+batch*100-Date.now()));
    starts.push(Date.now()-start);
  }
  const tick=Date.now();
  if(batch%20===0) latest=await rpc.getLatestBlockhash();
  await Promise.all(Array.from({length:batchSize},async()=>{
    const seq=count++,{feePayer,secret}=workers[seq%workers.length];
    const data=Buffer.alloc(4);
    data.writeUInt32LE(seq);
    const message=new Transaction({feePayer,recentBlockhash:latest.blockhash}).add(
      ComputeBudgetProgram.setComputeUnitLimit({units:1400000}),
      new TransactionInstruction({programId:load,keys:[],data})).serializeMessage();
    const sig=sign(null,message,secret);
    const id=bs58.encode(sig);
    ids.push(id);
    let ack;
    try{ack=await rpc.sendRawTransaction(Buffer.concat([Buffer.of(1),sig,message]),{skipPreflight:true,maxRetries});}
    catch{errors++;return;}
    assert.equal(ack,id);
  }));
  if(batch%100===0) console.log("submitted",count,errors);
  if(batch===10) writeFileSync("traffic.ready",String(startSlot),{flag:"wx"});
  if(sustained) continue;
  if(existsSync("traffic.stop")&&tick-start>=90000) break;
  // Bursts compete for the same slot without keeping the WAN saturated.
  const interval=cadence==="steady"?100:batch%6===5?(cadence==="dense"?950:1850):30;
  if(cadence==="dense"&&!boosted){
    while(Date.now()-tick<interval&&!existsSync("payout.ready")) await wait(10);
    if(existsSync("payout.ready")){boosted=true;boost=12;}
  }else{
    await wait(Math.max(0,(boost>0?38:interval)-(Date.now()-tick)));
    if(boost>0) boost--;
  }
}
if(sustained) await wait(Math.max(0,start+90000-Date.now()));
const endSlot=await rpc.getSlot();
const report={genesis,identities,startSlot,endSlot,batchSize,cadence,boosted,elapsed:Date.now()-start,count,errors,lastValid:latest.lastValidBlockHeight};
if(sustained) Object.assign(report,{starts,start,maxRetries});
writeFileSync("traffic-window.json",JSON.stringify(report,null,2));
writeFileSync("traffic-ids.json",JSON.stringify(ids));
console.log(report);
const deadline=Date.now()+240000;
while(await rpc.getBlockHeight("finalized")<=report.lastValid){
  assert.ok(Date.now()<deadline,"blockhash expiry timeout");
  await wait(2000);
}
const stats={},slots={};
for(let i=0;i<ids.length;i+=200){
  const {value}=await rpc.getSignatureStatuses(ids.slice(i,i+200),{searchTransactionHistory:true});
  for(const v of value){
    const result=!v?"unseen":v.err?"failure":v.confirmationStatus;
    stats[result]=(stats[result]||0)+1;
    if(result==="finalized") slots[v.slot]=(slots[v.slot]||0)+1;
  }
}
assert.equal(Object.values(stats).reduce((a,b)=>a+b,0),count);
assert.ok(stats.finalized>0);
writeFileSync("traffic.json",JSON.stringify({...report,stats,slots},null,2));
console.log(stats);
