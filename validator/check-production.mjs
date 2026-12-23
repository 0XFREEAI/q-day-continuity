import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {PublicKey} from "@solana/web3.js";
import {readFileSync} from "node:fs";
import {inspect,consent,checkConfig} from "./production.mjs";
const template=JSON.parse(readFileSync(new URL("../governance/production.example.json",import.meta.url)));
const sha=b=>createHash("sha256").update(b).digest("hex");
const pair=()=>{
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  return {id:new PublicKey(publicKey.export({type:"spki",format:"der"}).subarray(-32)),privateKey};
};
const program=pair().id, members=Array.from({length:5},pair);
const owner=new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const seed=pair().id.toBuffer();
const [multi,bump]=PublicKey.findProgramAddressSync([Buffer.from("multisig"),Buffer.from("multisig"),seed],owner);
const artifacts={elf:Buffer.concat([Buffer.from("7f454c46","hex"),program.toBuffer()]),audit:Buffer.from("test"),runbook:Buffer.from("fixture")};
const plan={...template,program:program.toString(),members:members.map(k=>k.id.toString()),multisig:multi.toString(),
  commit:"a".repeat(40),expiresAt:Math.floor(Date.now()/1000)+3600,elfSha256:sha(artifacts.elf),
  auditSha256:sha(artifacts.audit),runbookSha256:sha(artifacts.runbook)};
inspect(plan,artifacts);
const rehearsal=JSON.parse(readFileSync(new URL("../governance/devnet-evidence.json",import.meta.url)));
assert.throws(()=>inspect({...plan,members:rehearsal.members},artifacts),/devnet identity/);
assert.throws(()=>inspect(template,artifacts));
for(const patch of [{members:Array(5).fill(plan.members[0])},{threshold:2},{delaySeconds:20},{expiresAt:0},
  {program:"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn"},{genesis:"devnet"},{elfSha256:""}])
  assert.throws(()=>inspect({...plan,...patch},artifacts));
const raw=Buffer.from(JSON.stringify(plan));
const message=Buffer.from("QDAY GOVERNANCE REVIEW v1\n"+sha(raw)+"\n");
const signatures=Object.fromEntries(members.map(k=>[k.id.toString(),sign(null,message,k.privateKey).toString("hex")]));
consent(raw,plan,signatures);
assert.throws(()=>consent(Buffer.concat([raw,Buffer.from(" ")]),plan,signatures));
assert.throws(()=>consent(raw,plan,{}));
const data=Buffer.alloc(100+33*5);
Buffer.from(sha("account:Multisig"),"hex").copy(data,0,0,8);
seed.copy(data,8);
data.writeUInt16LE(3,72);
data.writeUInt32LE(172800,74);
data[95]=bump;
data.writeUInt32LE(5,96);
members.forEach(({id},i)=>{id.toBuffer().copy(data,100+i*33);data[132+i*33]=7;});
checkConfig(plan,{owner,data});
for(const i of [0,8,40,72,74,78,86,94,95,96,100,132]){
  const changed=Buffer.from(data);
  changed[i]^=1;
  assert.throws(()=>checkConfig(plan,{owner,data:changed}));
}
console.log("Production preflight fixture passed");
