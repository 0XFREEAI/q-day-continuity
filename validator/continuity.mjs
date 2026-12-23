// Public finalized account monitor. No keys, private endpoints or writes.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {setTimeout as wait} from "node:timers/promises";
const genesis="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const frame="E2XXmdUYDxEzauc4AWSHg7mgFJSxE35VrY9yp8CGCDXi";
const digest="31275dcc312f9d44726b5ca05fab0a3606e952ea50abe05c0ead048729538980";
const endpoints=["https://api.devnet.solana.com","https://solana-devnet.gateway.tatum.io","https://solana-devnet.api.onfinality.io/public"];
const resume=process.argv.includes("--resume");
const overlap=process.argv.includes("--overlap");
assert.ok(!resume || !overlap);
let slot=Number(process.env.QDAY_MIN_SLOT||536338907);
assert.ok(Number.isSafeInteger(slot)&&slot>=536338907);
const headers={},calls=[0,0,0],verified=new Set();
const stats={requested:0,served:0,dropped:0,cycles:0,failed:0,switches:0};
let last=Date.now(),maxGap=0,previous=-1;
const blocked=[0,0,0];
async function request(i,method,params=[]){
  // Leave headroom for the genesis read under Tatum's anonymous 5/min quota.
  if(i===1 && method==="getAccountInfo") blocked[i]=Date.now()+17000;
  calls[i]++;
  const res=await fetch(endpoints[i],{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(4500)});
  const hint=res.headers.get("x-continent")||res.headers.get("x-rpc-node");
  if(hint) headers[i]=hint;
  if(res.status===429){
    const retry=res.headers.get("retry-after");
    blocked[i]=Math.max(Date.now()+60000,Date.parse(retry)||0,
      Date.now()+1000*(Number(retry)||0));
  }
  if(!res.ok) throw Error("HTTP "+res.status);
  const body=await res.json();
  if(body.error) throw Error("RPC "+body.error.code);
  return body.result;
}
async function read(i){
  if(!verified.has(i)){
    assert.equal(await request(i,"getGenesisHash"),genesis);
    verified.add(i);
    await wait(1300);
  }
  const {context,value}=await request(i,"getAccountInfo",[frame,{encoding:"base64",commitment:"finalized",minContextSlot:slot}]);
  assert.equal(value.owner,"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
  assert.ok(!value.executable&&context.slot>=slot);
  assert.equal(createHash("sha256").update(Buffer.from(value.data[0],"base64")).digest("hex"),digest);
  slot=context.slot;
  const now=Date.now();
  maxGap=Math.max(maxGap,now-last);
  last=now;
  if(previous!==i){
    if(previous>=0) stats.switches++;
    previous=i;
    console.log(JSON.stringify({slot,source:i,hint:headers[i],utc:new Date().toISOString()}));
  }
}
const start=Date.now(),duration=resume?60000:overlap?90000:300000;
// 50 local read requests/sec. A bounded queue shares one finalized snapshot.
// No client requests are forwarded individually to public providers.
let pending=0;
const timer=setInterval(()=>{
  stats.requested+=5;
  stats.dropped+=Math.max(0,pending+5-500);
  pending=Math.min(500,pending+5);
},100);
try{
  while(Date.now()-start<duration){
    const t=Date.now(),elapsed=t-start;
    // Withhold the primary route locally from second 75 to 210.
    const routes=resume?[2,0,1]:overlap||elapsed<75000?[0,1,2]:elapsed<210000?[1,2]:[0,2,1];
    if(overlap && elapsed>=15000 && elapsed<65000){
      // Replay simultaneous provider cooldown without generating rate-limit traffic.
      blocked[0]=Math.max(blocked[0],start+65000);
      blocked[1]=Math.max(blocked[1],start+65000);
    }
    for(const i of routes){
      if(blocked[i]>Date.now()) continue;
      try{await read(i);}
      catch(e){
        if(e.code==="ERR_ASSERTION") throw e;
        stats.failed++;
        console.log("read unavailable",i,e.message);
        continue;
      }
      stats.cycles++;
      stats.served+=pending;
      pending=0;
      break;
    }
    await wait(Math.max(1500,3500-(Date.now()-t)));
  }
}finally{clearInterval(timer);}
// Stop arrivals before draining the last group against a fresh snapshot.
if(pending && previous>=0){
  for(const i of new Set([previous,2,0,1])){
    if(blocked[i]>Date.now()) continue;
    try{await read(i);}
    catch(e){
      if(e.code==="ERR_ASSERTION") throw e;
      stats.failed++;
      continue;
    }
    stats.served+=pending;
    stats.cycles++;
    pending=0;
    break;
  }
}
console.log(JSON.stringify({elapsedMs:Date.now()-start,slot,maxGap,calls,headers,pending,...stats}));
assert.equal(stats.served+pending+stats.dropped,stats.requested);
assert.equal(pending,0);
assert.ok(stats.served>stats.requested*0.95 && maxGap<20000);
if(!resume) assert.ok(stats.switches>=2 && previous===0 && calls[overlap?2:1]>2);
