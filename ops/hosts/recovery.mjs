import assert from "node:assert/strict";
import {existsSync,writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {fileURLToPath} from "node:url";
import http from "node:http";
import net from "node:net";
import {setTimeout as wait} from "node:timers/promises";
import {guard,nodes,endpoints,hosts,Transaction,program,sha,PublicKey} from "./lab.mjs";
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
const record=()=>writeFileSync("recovery.json",JSON.stringify(report,null,2));
const alert=state=>receive("inbox","validator-2",state,Date.now(),8000);
let target=2,failed,timer;
async function cut(){
  assert.equal(target,2);
  assert.ok(report.lock_vault);
  report.before=await nodes[2].getSlot();
  signal("../pause2");
  await until(()=>existsSync("../offline2"),15000);
  await assert.rejects(nodes[2].getVersion(),e=>e.cause?.code==="ECONNREFUSED");
  report.down=Date.now();
  alert("unavailable");
  timer=setInterval(()=>alert("unavailable"),2000);
  assert.equal(await nodes[3].getGenesisHash(),report.genesis);
  await until(async()=>await nodes[3].getSlot()>=report.before,20000);
  target=3;
  report.switched=Date.now();
  record();
}
const relay=http.createServer(async(req,res)=>{
  try{
    let body="";
    for await(const chunk of req) body+=chunk;
    const msg=JSON.parse(body),node=target;
    if(msg.method==="sendTransaction"&&node===3&&report.substitutionRejected&&!report.recover_vault&&
      process.env.LAB_CADENCE==="dense"&&!existsSync("payout.ready")) signal("payout.ready");
    const reply=await fetch(endpoints[node],{method:"POST",headers:{"content-type":"application/json"},body,signal:AbortSignal.timeout(12000)});
    const data=await reply.text();
    if(msg.method==="sendTransaction"){
      const tx=Transaction.from(Buffer.from(msg.params[0],"base64"));
      const ix=tx.instructions.find(i=>i.programId.equals(program));
      const result=JSON.parse(data);
      for(const name of ["lock_vault","recover_vault"]){
        if(!ix||ix.data.subarray(0,8).toString("hex")!==sha("global:"+name).slice(0,16)) continue;
        if(result.result){
          report[name]={node,sig:result.result,keys:ix.keys.map(k=>String(k.pubkey)),at:Date.now()};
          record();
        }else if(data.includes("CutoffNotReached")) await cut();
        else if(node===3&&data.includes("InvalidRecoveryProof")) report.substitutionRejected=true;
      }
    }
    res.writeHead(reply.status,{"content-type":"application/json"}).end(data);
  }catch(e){failed=e;console.error(e);res.writeHead(502).end();}
});
const ws=net.createServer(client=>{
  const upstream=net.connect(18910,hosts[1]);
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
  assert.equal(report.recover_vault.node,3);
  assert.ok(existsSync("../offline2"));
  report.paidSlot=await nodes[3].getSlot();
  report.restart=Date.now();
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
async function roots(){
  const {current}=await rpc.getVoteAccounts();
  return report.identities.map(k=>current.find(v=>v.nodePubkey===k)?.rootSlot||0);
}
await until(async()=>Math.min(...await roots())>payout.slot);
report.roots=await roots();
await until(async()=>(await roots()).every((r,i)=>r>report.roots[i]));
report.advanced=await roots();
assert.deepEqual(await guard(),{genesis:report.genesis,identities:report.identities});
report.views=await Promise.all(nodes.map(async n=>{
  const block=await n.getBlock(payout.slot,{commitment:"finalized",transactionDetails:"none",rewards:false});
  const accounts=await n.getMultipleAccountsInfo([frame,destination,token].map(k=>new PublicKey(k)),"finalized");
  assert.equal(accounts[1].lamports,1000000);
  assert.equal(accounts[2].data.readBigUInt64LE(64),100n);
  assert.equal(String(new PublicKey(accounts[2].data.subarray(32,64))),destination);
  return {block:block.blockhash,state:accounts.map(a=>[sha(a.data),a.lamports,String(a.owner)])};
}));
for(const view of report.views) assert.deepEqual(view,report.views[0]);
alert("healthy");
report.resolved=Date.now();
record();
console.log("Finalized and reconciled",sig,payout.slot);
