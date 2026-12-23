// A private test harness. Never accept caller-provided RPC destinations.
import assert from "node:assert/strict";
import {networkInterfaces} from "node:os";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
export const localRequire=createRequire(new URL("../../validator/package.json",import.meta.url));
export const {Connection,PublicKey,Transaction,Keypair,TransactionInstruction,ComputeBudgetProgram}=localRequire("@solana/web3.js");
export const sha=data=>createHash("sha256").update(data).digest("hex");
export const program=new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
export const load=new PublicKey("HKNVMQ85RvZbXxZhKoCzrJ7oTJpEsndzrbQCsDX3bmuq");
const routed=process.env.LAB_ROUTED==="1";
export const hosts=["10.77.45.1",routed?"10.77.45.3":"10.77.45.1",routed?"10.77.45.4":"10.77.45.1","10.77.45.2"];
export const endpoints=hosts.map((h,i)=>"http://"+h+":"+(18899+10*i));
export const nodes=endpoints.map(url=>new Connection(url,{commitment:"confirmed",
  disableRetryOnRateLimit:true,fetch:(u,o)=>fetch(u,{...o,signal:AbortSignal.timeout(7000)})}));
export function isolation(){
  const ifaces=networkInterfaces();
  assert.deepEqual(Object.keys(ifaces).sort(),routed&&process.env.LAB_FOUR_HOST!=="1"?["lo","qday0","qday1","qday2"]:["lo","qday0"]);
  assert.ok(ifaces.qday0.some(n=>n.address===hosts[0]));
  assert.equal(execFileSync("ip",["route","show","default"],{encoding:"utf8"}).trim(),"");
  const genesis=process.env.PRIVATE_GENESIS;
  assert.ok(genesis&&!(["EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG","5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d","4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY"].includes(genesis)));
  return genesis;
}
export async function guard(){
  const genesis=isolation();
  const identities=await Promise.all(nodes.map(async rpc=>{
    assert.equal(await rpc.getGenesisHash(),genesis);
    assert.equal((await rpc.getVersion())["solana-core"],"4.5.2");
    const res=await fetch(rpc.rpcEndpoint,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({id:1,jsonrpc:"2.0",method:"getIdentity"}),signal:AbortSignal.timeout(5000)});
    return (await res.json()).result.identity;
  }));
  assert.equal(new Set(identities).size,4);
  const votes=(await nodes[0].getVoteAccounts()).current;
  assert.equal(votes.length,4);
  const tip=await nodes[0].getSlot("finalized");
  assert.equal(new Set(votes.map(v=>v.nodePubkey)).size,4);
  assert.ok(votes.every(v=>identities.includes(v.nodePubkey)&&v.activatedStake>0&&
    v.activatedStake===votes[0].activatedStake&&v.rootSlot>0&&v.rootSlot>=tip-16));
  const [vault,fixture]=await nodes[0].getMultipleAccountsInfo([program,load],"finalized");
  assert.ok(vault.executable&&fixture.executable);
  assert.equal(sha(vault.data),"07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b");
  assert.equal(sha(fixture.data),"35df81bdbca877f8043f1fa45bbe0cf5c465634316682f43a5b493129de3e6f7");
  return {genesis,identities};
}
