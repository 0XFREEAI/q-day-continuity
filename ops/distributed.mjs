import assert from "node:assert/strict";
import {writeFileSync,existsSync} from "node:fs";
import {setTimeout as wait} from "node:timers/promises";
import {receive} from "./incident.mjs";

export async function exercise({Connection,genesis,packet}){
  const paced=process.argv[3]==="--paced";
  const width=paced?6:18;
  const nodes=[18899,18909,18919,18929].map(port=>new Connection("http://127.0.0.1:"+port,{
    commitment:"confirmed",disableRetryOnRateLimit:true,
    fetch:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(2500)})
  }));
  const identities=await Promise.all(nodes.map(async rpc=>{
    assert.equal(await rpc.getGenesisHash(),genesis);
    const res=await fetch(rpc.rpcEndpoint,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({id:1,jsonrpc:"2.0",method:"getIdentity"}),signal:AbortSignal.timeout(2500)});
    return (await res.json()).result.identity;
  }));
  assert.equal(new Set(identities).size,4);
  const votes=(await nodes[0].getVoteAccounts()).current;
  assert.equal(votes.length,4);
  assert.ok(votes.every(v=>identities.includes(v.nodePubkey)&&v.activatedStake===votes[0].activatedStake&&v.rootSlot>0));
  const startSlot=await nodes[0].getSlot();
  const begin=Date.now(), elapsed=()=>Date.now()-begin;
  const samples=[],receipts=[],signals=[];
  let latest,n=0,route=3,stopped=false,restarted=false,armed=false,errors=0;
  const sample=async()=>{
    const roots=await Promise.all(nodes.map(rpc=>rpc.getSlot("finalized").catch(()=>null)));
    assert.ok(roots.slice(0,3).every(x=>x>0));
    const healthy=roots[3]!==null&&Math.abs(roots[3]-roots[0])<=5;
    const state=receive("inbox","validator-3",healthy?"healthy":"unavailable",Date.now(),8000);
    if(!healthy&&route===3) route=0;
    if(healthy&&restarted&&route===0&&await nodes[3].getGenesisHash()===genesis) route=3;
    const entry={elapsed:elapsed(),roots,route,level:state.active?.level||0};
    if(samples.at(-1)?.level!==entry.level){signals.push(entry);console.log(entry);}
    samples.push(entry);
  };
  for(let batch=0;batch<900&&elapsed()<90000;batch++){
    const tick=Date.now();
    if(!armed&&elapsed()>20000){
      writeFileSync("pause3","stop",{flag:"wx"});
      armed=true;
      while(!existsSync("offline3")&&elapsed()<28000) await wait(50);
      assert.ok(existsSync("offline3"));
      stopped=true;
    }
    if(!restarted&&elapsed()>55000){
      writeFileSync("restart3","restart",{flag:"wx"});
      restarted=true;
    }
    if(batch%15===0||stopped){
      await sample();
      latest=await nodes[route].getLatestBlockhash();
      stopped=false;
    }
    const phase=!armed?"before":!restarted?"outage":"restart";
    const rpc=nodes[route];
    await Promise.all(Array.from({length:width},async()=>{
      const {bytes,id}=packet(n++,latest.blockhash);
      let ack;
      try{ack=await rpc.sendRawTransaction(bytes,{skipPreflight:true,maxRetries:paced?8:0});}
      catch{errors++;}
      if(ack) assert.equal(ack,id);
      receipts.push({id,phase,route});
    }));
    if(batch%100===0) console.log("progress",elapsed(),n,errors);
    await wait(Math.max(0,100-(Date.now()-tick)));
  }
  const duration=elapsed(),endSlot=await nodes[0].getSlot();
  writeFileSync("load-ids.json",JSON.stringify(receipts));
  console.log({duration,startSlot,endSlot,n,errors});
  while(elapsed()<230000){
    await sample();
    if(route===3&&await nodes[0].getBlockHeight("finalized")>latest.lastValidBlockHeight) break;
    await wait(2000);
  }
  const groups={before:{},outage:{},restart:{}},byLeader={};
  const leaders=await nodes[0].getSlotLeaders(startSlot,(await nodes[0].getSlot())-startSlot+1);
  const slots=new Set();
  for(let i=0;i<n;i+=200){
    const chunk=receipts.slice(i,i+200);
    const {value}=await nodes[0].getSignatureStatuses(chunk.map(r=>r.id),{searchTransactionHistory:true});
    value.forEach((s,j)=>{
      const g=groups[chunk[j].phase];
      const status=!s?"unseen":s.err?"failed":s.confirmationStatus;
      g[status]=(g[status]||0)+1;
      if(status==="finalized"){
        const leader=identities.indexOf(leaders[s.slot-startSlot].toString());
        assert.ok(leader>=0);
        byLeader[leader]=(byLeader[leader]||0)+1;
        slots.add(s.slot);
      }
    });
  }
  const lastSlot=Math.max(...slots);
  const hashes=await Promise.all(nodes.map(async rpc=>(await rpc.getBlock(lastSlot,{
    transactionDetails:"none",rewards:false,commitment:"finalized"})).blockhash));
  const finalVotes=(await nodes[0].getVoteAccounts()).current.map(v=>({identity:v.nodePubkey,root:v.rootSlot}));
  const expired=await nodes[0].getBlockHeight("finalized")>latest.lastValidBlockHeight;
  const report={genesis,identities,startSlot,endSlot,duration,n,errors,groups,byLeader,signals,samples,lastSlot,hashes,finalVotes,expired,paced};
  writeFileSync("distributed.json",JSON.stringify(report,null,2));
  console.log({groups,byLeader,lastSlot,hashes,finalVotes,expired});
  assert.equal(new Set(hashes).size,1);
  assert.ok(expired&&finalVotes.length===4&&finalVotes.every(v=>v.root>=lastSlot));
  assert.ok(groups.outage.finalized>0&&Object.keys(byLeader).length===4);
  assert.deepEqual(signals.map(s=>s.level),[0,1,2,0]);
  assert.equal(route,3);
  const outage=samples.filter(s=>s.roots[3]===null);
  assert.ok(outage.at(-1).roots[0]>outage[0].roots[0]);
}
