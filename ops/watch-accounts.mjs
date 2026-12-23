// One-shot finalized account drift check. No signing, automatic rebaselining or paging.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const {Connection,PublicKey,SYSVAR_CLOCK_PUBKEY}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
const hash=b=>createHash("sha256").update(b).digest("hex");
const mainnet="5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const devnet="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export function evaluate(baseline,snapshots,now){
  assert.equal(snapshots.length,2);
  const problems=new Set();
  for(const s of snapshots){
    if(s.genesis!==baseline.genesis) problems.add("cluster");
    if(!Number.isSafeInteger(s.slot)||s.slot<baseline.minSlot) problems.add("slot");
    if(!Number.isSafeInteger(s.utc)||Math.abs(s.utc-now)>90) problems.add("clock");
    for(const [id,expected] of Object.entries(baseline.accounts)){
      if(s.accounts[id]!==expected) problems.add(id);
    }
  }
  if(Math.abs(snapshots[0].slot-snapshots[1].slot)>64) problems.add("provider lag");
  return Array.from(problems);
}
async function sample(endpoint,ids){
  const rpc=new Connection(endpoint,"finalized");
  const genesis=await rpc.getGenesisHash();
  const keys=ids.map(id=>new PublicKey(id));
  const {value,context}=await rpc.getMultipleAccountsInfoAndContext([...keys,SYSVAR_CLOCK_PUBKEY]);
  const clock=value.pop();
  assert.equal(clock.owner.toString(),"Sysvar1111111111111111111111111111111111111");
  assert.equal(Number(clock.data.readBigUInt64LE()),context.slot);
  const accounts=Object.fromEntries(ids.map((id,i)=>{
    const a=value[i];
    return [id,a?hash(Buffer.concat([a.owner.toBuffer(),Buffer.of(Number(a.executable)),a.data])):null];
  }));
  return {genesis,slot:context.slot,utc:Number(clock.data.readBigInt64LE(32)),accounts};
}
async function main(){
  const [mode,file,pin]=process.argv.slice(2);
  assert.ok(["preview","check"].includes(mode));
  const raw=readFileSync(file);
  if(mode==="check") assert.equal(hash(raw),pin);
  const config=JSON.parse(raw);
  assert.ok([mainnet,devnet].includes(config.genesis));
  const ids=mode==="preview"?config.addresses:Object.keys(config.accounts);
  assert.ok(Array.isArray(ids)&&ids.length>0&&ids.length<=50&&new Set(ids).size===ids.length);
  for(const id of ids){
    assert.equal(new PublicKey(id).toString(),id);
    if(mode==="check") assert.match(config.accounts[id],/^[a-f0-9]{64}$/);
  }
  const urls=[process.env.QDAY_RPC_A,process.env.QDAY_RPC_B].map(x=>new URL(x));
  for(const u of urls) assert.equal(u.protocol,"https:");
  assert.notEqual(...urls.map(u=>u.hostname.replace(/\.$/,"")));
  const snapshots=await Promise.all(urls.map(u=>sample(u.href,ids)));
  const baseline=mode==="preview"?{genesis:config.genesis,minSlot:Math.min(...snapshots.map(s=>s.slot)),accounts:snapshots[0].accounts}:config;
  assert.ok(Number.isSafeInteger(baseline.minSlot)&&baseline.minSlot>0);
  const problems=evaluate(baseline,snapshots,Math.floor(Date.now()/1000));
  if(problems.length){
    console.error(JSON.stringify({status:"ALERT",problems}));
    process.exitCode=2;
    return;
  }
  assert.ok(Object.values(baseline.accounts).every(Boolean));
  console.log(JSON.stringify(mode==="preview"?baseline:{status:"MATCH",slots:snapshots.map(s=>s.slot)},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(()=>{console.error("UNVERIFIED: check baseline pin, cluster, providers and account availability");process.exitCode=1;});
