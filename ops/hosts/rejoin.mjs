// Recheck an already finalized payout. No submission or shutdown path.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
import {isolation,guard,nodes,sha,PublicKey} from "./lab.mjs";
import {receive} from "../incident.mjs";

if(import.meta.main){
  const report=JSON.parse(readFileSync("recovery.json","utf8"));
  assert.equal(report.fault,"secondary-vm");
  report.verificationResumed=Date.now();
  await rejoin(report);
}

export async function rejoin(report){
  // Node omits the disconnected TUN from networkInterfaces during reboot.
  // Wait for the controller before checking the full topology or using RPC.
  if(report.fault==="secondary-vm"){
    const deadline=Date.now()+180000;
    while(true){
      try{isolation();break;}catch(err){
        if(Date.now()>=deadline) throw err;
        await wait(1000);
      }
    }
  }
  assert.equal(report.genesis,isolation());
  assert.ok(!report.resolved&&report.recoverySlot>0);
  const rpc=nodes[0];
  const sig=report.recover_vault.sig;
  const [frame,destination,token]=report.recover_vault.keys;
  const payout=await rpc.getTransaction(sig,{commitment:"finalized",maxSupportedTransactionVersion:0});
  assert.equal(payout.slot,report.recoverySlot);
  assert.equal(payout.meta.err,null);
  const record=()=>writeFileSync("recovery.json",JSON.stringify(report,null,2));
  const alert=state=>receive("inbox",report.fault==="secondary-vm"?"host-3":"validator-2",state);
  const end=Date.now()+900000;
  async function until(check){
    while(Date.now()<end){
      if(await check()) return;
      await wait(2000);
    }
    throw Error("rejoin timeout");
  }
  async function roots(){
    const {current}=await rpc.getVoteAccounts();
    return report.identities.map(k=>current.find(v=>v.nodePubkey===k)?.rootSlot||0);
  }
  await until(async()=>{
    const slots=await roots();
    return Math.min(...slots)>payout.slot&&Math.max(...slots)-Math.min(...slots)<8;
  });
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
}
