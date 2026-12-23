import assert from "node:assert/strict";
import {existsSync,writeFileSync,readFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {fileURLToPath} from "node:url";
import http from "node:http";
import net from "node:net";
import {setTimeout as wait} from "node:timers/promises";
import {guard,nodes,endpoints,hosts,Transaction,program,sha} from "./lab.mjs";
import {rejoin} from "./rejoin.mjs";
import {receive} from "../incident.mjs";

async function until(check,ms=120000){
  const end=Date.now()+ms;
  let error;
  while(Date.now()<end){
    try{if(await check()) return;}catch(e){error=e;}
    await wait(500);
  }
  throw error||Error("deadline exceeded");
}
const report=await guard();
const signal=file=>writeFileSync(file,"",{flag:"wx"});
assert.ok(!existsSync("recovery.json")&&!existsSync("traffic.stop"));
signal("client.started");
const record=()=>writeFileSync("recovery.json",JSON.stringify(report,null,2));
const host=process.env.LAB_HOST_FAILURE==="1";
const hub=process.env.LAB_HUB_FAILURE==="1";
const readEvent=name=>JSON.parse(readFileSync(name,"utf8"));
if(hub) assert.ok(host&&readEvent("watch.ready").genesis===report.genesis);
const backup=host?1:3;
const alert=state=>receive("inbox",host&&!hub?"host-3":"validator-2",state,Date.now(),8000);
let target=2,failed,timer;
let pending;
async function cut(){
  assert.equal(target,2);
  assert.ok(report.lock_vault);
  report.before=await nodes[2].getSlot();
  if(hub){
    report.fault=process.env.LAB_FOUR_HOST==="1"?"laptop-isolation":"active-hub";
    report.requested=Date.now();
    signal("proof.ready");
    await until(()=>existsSync("standby.json"),15000);
    assert.equal(readEvent("standby.json").genesis,report.genesis);
  }else if(host){
    report.fault="secondary-vm";
    report.requested=Date.now();
    signal("stop.request");
    await until(()=>existsSync("vm.off"),60000);
    await assert.rejects(nodes[3].getVersion());
  }else{
    signal("../pause2");
    await until(()=>existsSync("../offline2"),15000);
    await assert.rejects(nodes[2].getVersion(),e=>e.cause?.code==="ECONNREFUSED");
  }
  report.down=hub?readEvent("standby.json").detected:Date.now();
  alert("unavailable");
  timer=setInterval(()=>alert("unavailable"),2000);
  assert.equal(await nodes[backup].getGenesisHash(),report.genesis);
  await until(async()=>await nodes[backup].getSlot()>=report.before,20000);
  target=backup;
  report.switched=Date.now();
  record();
}
const relay=http.createServer(async(req,res)=>{
  try{
    let body="";
    for await(const chunk of req) body+=chunk;
    const msg=JSON.parse(body),node=target;
    // The websocket may observe confirmation ahead of the remote simulation bank.
    if(process.env.LAB_FOUR_HOST==="1" && pending &&
       ["sendTransaction","simulateTransaction","getAccountInfo","getLatestBlockhash"].includes(msg.method)){
      const previous=pending;
      await until(async()=>["confirmed","finalized"].includes(
        (await nodes[node].getSignatureStatus(previous)).value?.confirmationStatus),15000);
      if(pending===previous) pending=undefined;
    }
    if(msg.method==="sendTransaction"&&node===3&&report.substitutionRejected&&!report.recover_vault&&
      process.env.LAB_CADENCE==="dense"&&!existsSync("payout.ready")) signal("payout.ready");
    const reply=await fetch(endpoints[node],{method:"POST",headers:{"content-type":"application/json"},body,signal:AbortSignal.timeout(12000)});
    const data=await reply.text();
    if(msg.method==="sendTransaction"){
      const tx=Transaction.from(Buffer.from(msg.params[0],"base64"));
      const ix=tx.instructions.find(i=>i.programId.equals(program));
      const result=JSON.parse(data);
      if(result.result) pending=result.result;
      for(const name of ["lock_vault","recover_vault"]){
        if(!ix||ix.data.subarray(0,8).toString("hex")!==sha("global:"+name).slice(0,16)) continue;
        if(result.result){
          report[name]={node,sig:result.result,keys:ix.keys.map(k=>String(k.pubkey)),at:Date.now()};
          record();
        }else if(data.includes("CutoffNotReached")) await cut();
        else if(node===backup&&data.includes("InvalidRecoveryProof")) report.substitutionRejected=true;
      }
    }
    res.writeHead(reply.status,{"content-type":"application/json"}).end(data);
  }catch(e){failed=e;console.error(e);res.writeHead(502).end();}
});
const ws=net.createServer(client=>{
  const upstream=process.env.LAB_ROUTED==="1"?net.connect(18900,hosts[0]):net.connect(18910,hosts[1]);
  for(const socket of [client,upstream]){
    socket.on("error",()=>socket.destroy());
    socket.on("close",()=>{client.destroy();upstream.destroy();});
  }
  client.pipe(upstream).pipe(client);
});
await Promise.all([relay,ws].map(async(s,i)=>{s.listen(18899+i,"127.0.0.1");await once(s,"listening");}));
try{
  const file=fileURLToPath(new URL("../../validator/pq.mjs",import.meta.url));
  const child=spawn(process.execPath,[file,"--extended"],{stdio:"inherit",timeout:150000});
  const [code]=await once(child,"exit");
  if(failed) throw failed;
  assert.equal(code,0);
  assert.equal(report.lock_vault.node,2);
  assert.equal(report.recover_vault.node,backup);
  assert.ok(existsSync(hub?"standby.json":host?"vm.off":"../offline2"));
  report.paidSlot=await nodes[backup].getSlot();
  if(host){
    await until(async()=>!!await nodes[0].getTransaction(report.recover_vault.sig,
      {commitment:"finalized",maxSupportedTransactionVersion:0}));
    report.finalizedOffline=Date.now();
    const payout=await nodes[0].getTransaction(report.recover_vault.sig,
      {commitment:"finalized",maxSupportedTransactionVersion:0});
    assert.equal(payout.meta.err,null);
    await until(async()=>{
      const votes=await nodes[0].getVoteAccounts();
      const roots=votes.current.concat(votes.delinquent).map(v=>[v.nodePubkey,v.rootSlot]);
      if(roots.filter(([,s])=>s>payout.slot).length!==3) return false;
      writeFileSync("offline.json",JSON.stringify({time:Date.now(),slot:payout.slot,
        error:payout.meta.err,units:payout.meta.computeUnitsConsumed,roots}),{flag:"wx"});
      return true;
    },15000);
    record();
    if(hub){
      assert.ok(!existsSync("restore.json"));
      await assert.rejects(nodes[2].getVersion());
      report.offlineThrough=await nodes[0].getSlot("finalized");
      assert.ok(!existsSync("restore.json"));
      await until(()=>existsSync("restore.json"));
    }else{
      await until(()=>existsSync("traffic-window.json"));
      await assert.rejects(nodes[3].getVersion());
      signal("restart.request");
    }
  }
  report.restart=hub?readEvent("restore.json").restart:Date.now();
  record();
}finally{
  if(existsSync("../offline2")) signal("../restart2");
  signal("traffic.stop");
  relay.close();ws.close();
  clearInterval(timer);
}
const {keys:[frame,destination,token],sig}=report.recover_vault;
const lock=report.lock_vault;
assert.equal(frame,lock.keys[0]);
assert.equal(token,lock.keys[2]);
const rpc=nodes[0];
const read=signature=>rpc.getTransaction(signature,{commitment:"finalized",maxSupportedTransactionVersion:0});
await until(async()=>!!await read(sig));
const payout=await read(sig),locked=await read(lock.sig);
assert.equal(payout.meta.err,null);
assert.equal(locked.meta.err,null);
assert.ok(locked.slot<=report.before&&report.before<payout.slot);
const keys=payout.transaction.message.staticAccountKeys.map(String);
assert.ok(!keys.includes(lock.keys[1])&&keys.includes(String(program)));
assert.ok(keys.slice(0,payout.transaction.message.header.numRequiredSignatures).includes(destination));
assert.equal(payout.meta.postBalances[keys.indexOf(destination)]-payout.meta.preBalances[keys.indexOf(destination)],1000000);
report.lockSlot=locked.slot;
report.recoverySlot=payout.slot;
report.computeUnits=payout.meta.computeUnitsConsumed;
record();
await rejoin(report);
