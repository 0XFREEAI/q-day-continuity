// Linux only. No network interface except loopback, no external keys or destinations.
import assert from "node:assert/strict";
import {networkInterfaces} from "node:os";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {setTimeout as wait} from "node:timers/promises";
import {writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {createPrivateKey,sign} from "node:crypto";
const require=createRequire(new URL("../validator/package.json",import.meta.url));
const {Connection,PublicKey,Keypair,Transaction,TransactionInstruction,ComputeBudgetProgram}=require("@solana/web3.js");
const bs58=require("bs58").default??require("bs58");
assert.equal(process.platform,"linux");
assert.deepEqual(Object.keys(networkInterfaces()),["lo"]);
const rpc=new Connection("http://127.0.0.1:18899","confirmed");
const genesis=await rpc.getGenesisHash();
assert.equal(genesis,process.env.PRIVATE_GENESIS);
assert.ok(!["EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG","5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d","4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY"].includes(genesis));
const programId=new PublicKey("HKNVMQ85RvZbXxZhKoCzrJ7oTJpEsndzrbQCsDX3bmuq");
assert.ok((await rpc.getAccountInfo(programId))?.executable);
const keys=Array.from({length:10},()=>Keypair.generate());
const secrets=keys.map(k=>createPrivateKey({format:"der",type:"pkcs8",key:Buffer.concat([
  Buffer.from("302e020100300506032b657004220420","hex"),k.secretKey.subarray(0,32)])}));
function tx(i,blockhash,n,price){
  const data=Buffer.alloc(4);
  data.writeUInt32LE(n);
  return new Transaction({recentBlockhash:blockhash,feePayer:keys[i].publicKey})
    .add(ComputeBudgetProgram.setComputeUnitLimit({units:1400000}),
      ComputeBudgetProgram.setComputeUnitPrice({microLamports:price}),
      new TransactionInstruction({keys:[],programId,data}));
}
async function fund(k){
  const sig=await rpc.requestAirdrop(k.publicKey,1e9);
  assert.equal((await rpc.confirmTransaction(sig,"confirmed")).value.err,null);
}
await fund(keys[0]);
const pilot=await rpc.simulateTransaction(tx(0,(await rpc.getLatestBlockhash()).blockhash,0,0));
console.log({genesis,pilot:pilot.value.unitsConsumed,error:pilot.value.err});
assert.equal(pilot.value.err,null);
assert.ok(pilot.value.unitsConsumed>500000);
if(process.argv[2]==="--multi"){
  for(const k of keys.slice(1)) await fund(k);
  const {exercise}=await import("./distributed.mjs");
  await exercise({Connection,genesis,packet(seq,hash){
    const i=seq%keys.length;
    const msg=tx(i,hash,seq,Math.floor(seq/10)%2?10000:0).serializeMessage();
    const sig=sign(null,msg,secrets[i]);
    return {id:bs58.encode(sig),bytes:Buffer.concat([Buffer.of(1),sig,msg])};
  }});
  process.exit(0);
}
if(process.argv[2]!=="--run") process.exit(0);
for(const k of keys.slice(1)) await fund(k);
const begin=Date.now(),submitted=[],errors=[];
let recovery,latest,n=0;
const startSlot=await rpc.getSlot();
function probe(){
  const path=fileURLToPath(new URL("../validator/pq.mjs",import.meta.url));
  const child=spawn(process.execPath,[path,"--extended"],{stdio:["ignore","inherit","inherit"]});
  const start=Date.now();
  return once(child,"exit").then(([code])=>({code,elapsed:Date.now()-start,start:start-begin}));
}
// 22 transactions per 100ms at most. Stop arrivals at 90 seconds.
for(let batch=0;batch<900&&Date.now()-begin<90000;batch++){
  const tick=Date.now();
  if(!recovery&&tick-begin>10000) recovery=probe();
  if(batch%20===0) latest=await rpc.getLatestBlockhash();
  await Promise.all(Array.from({length:22},async()=>{
    const seq=n++,i=seq%keys.length,price=Math.floor(seq/10)%2?10000:0;
    const msg=tx(i,latest.blockhash,seq,price).serializeMessage();
    const signature=sign(null,msg,secrets[i]);
    const packet=Buffer.concat([Buffer.of(1),signature,msg]);
    let id;
    try{ id=await rpc.sendRawTransaction(packet,{skipPreflight:true,maxRetries:0}); }
    catch(e){errors.push(e.name);return;}
    assert.equal(bs58.encode(signature),id);
    submitted.push({id,price});
  }));
  if(batch%100===0) console.log("progress",Date.now()-begin,submitted.length,errors.length);
  await wait(Math.max(0,100-(Date.now()-tick)));
}
const elapsed=Date.now()-begin,endSlot=await rpc.getSlot();
assert.ok(recovery);
const result={genesis,startSlot,endSlot,elapsed,attempts:n,rpcErrors:errors.length,submitted:submitted.length,
  lastValid:latest.lastValidBlockHeight,recovery:await recovery};
writeFileSync("submitted.json",JSON.stringify({result,submitted}));
console.log(result);
while(await rpc.getBlockHeight("finalized")<=result.lastValid) await wait(2000);
const groups={0:{},10000:{}};
const counts=new Map();
for(let i=0;i<submitted.length;i+=200){
  const chunk=submitted.slice(i,i+200);
  const {value}=await rpc.getSignatureStatuses(chunk.map(x=>x.id),{searchTransactionHistory:true});
  value.forEach((s,j)=>{
    const g=groups[chunk[j].price];
    const status=!s?"unseenAfterExpiry":s.err?"failed":s.confirmationStatus;
    g[status]=(g[status]||0)+1;
    if(status==="finalized") counts.set(s.slot,(counts.get(s.slot)||0)+1);
  });
}
const report={...result,groups,busySlots:counts.size,peakFinalizedPerSlot:Math.max(...counts.values())};
console.log(report);
writeFileSync("report.json",JSON.stringify(report,null,2));
assert.equal(result.recovery.code,0);
assert.ok(counts.size>0&&elapsed>=89000);
assert.equal(Object.values(groups).flatMap(Object.values).reduce((a,b)=>a+b,0),submitted.length);
