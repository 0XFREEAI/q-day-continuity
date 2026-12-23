// Read-only verification of the initial loader-v3 authority handoff.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {inspect,consent,checkConfig} from "../validator/production.mjs";
const {Connection,PublicKey}=createRequire(new URL("../validator/package.json",import.meta.url))("@solana/web3.js");
export {PublicKey};
const loader=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const digest=b=>createHash("sha256").update(b).digest("hex");
export const dataAddress=id=>PublicKey.findProgramAddressSync([new PublicKey(id).toBuffer()],loader)[0];
export function verifyCode(id,vault,elf,program,code,slot){
  assert.ok(program?.executable&&program.owner.equals(loader));
  assert.ok(code&&!code.executable&&code.owner.equals(loader));
  assert.equal(program.data.readUInt32LE(),2);
  assert.deepEqual(program.data.subarray(4),dataAddress(id).toBuffer());
  const bytes=code.data;
  assert.equal(bytes.readUInt32LE(),3);
  const deployed=bytes.readBigUInt64LE(4);
  assert.ok(deployed>0n&&deployed<=BigInt(slot));
  assert.equal(bytes[12],1);
  assert.deepEqual(bytes.subarray(13,45),new PublicKey(vault).toBuffer());
  assert.ok(elf.length>0&&bytes.subarray(45,45+elf.length).equals(elf),"ELF mismatch");
  assert.ok(!bytes.subarray(45+elf.length).some(Boolean),"unexpected trailing bytes");
  return {deployed:Number(deployed),elf:digest(elf),programData:digest(bytes)};
}
export async function observe(url,genesis,id,vault,elf,plan){
  const rpc=new Connection(url,"finalized");
  assert.equal(await rpc.getGenesisHash(),genesis);
  const keys=[new PublicKey(id),dataAddress(id)];
  if(plan) keys.push(new PublicKey(plan.multisig));
  const {context:{slot},value:[program,code,config]}=await rpc.getMultipleAccountsInfoAndContext(keys);
  const evidence=verifyCode(id,vault,elf,program,code,slot);
  if(plan){
    checkConfig(plan,config);
    evidence.multisig=digest(config.data);
  }
  return {slot,evidence};
}
export function compare(results){
  assert.equal(results.length,2);
  assert.deepEqual(results[0].evidence,results[1].evidence);
  return {slots:results.map(r=>r.slot),...results[0].evidence};
}
async function main(){
  const [file,binary,report,procedure,proof]=process.argv.slice(2);
  const raw=readFileSync(file),plan=JSON.parse(raw);
  const artifacts={elf:readFileSync(binary),audit:readFileSync(report),runbook:readFileSync(procedure)};
  const vault=inspect(plan,artifacts);
  consent(raw,plan,JSON.parse(readFileSync(proof)));
  const urls=[process.env.QDAY_RPC_A,process.env.QDAY_RPC_B].map(v=>new URL(v));
  for(const url of urls) assert.equal(url.protocol,"https:");
  assert.notEqual(...urls.map(u=>u.hostname.replace(/\.$/,"")));
  const results=await Promise.all(urls.map(u=>observe(u.href,plan.genesis,plan.program,vault,artifacts.elf,plan)));
  const proofData=compare(results);
  inspect(plan,artifacts);
  console.log(JSON.stringify({plan:digest(raw),program:plan.program,vault:vault.toString(),...proofData},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(()=>{console.error("Handoff unverified. Check signed plan, artifacts, RPCs and finalized accounts.");process.exitCode=1;});
