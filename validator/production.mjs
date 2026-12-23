// Read-only. No keypairs, transaction creation or authority transfer.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash,verify} from "node:crypto";
import {pathToFileURL} from "node:url";
import {Connection,PublicKey} from "@solana/web3.js";
const mainnet="5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const squads=new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const loader=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const excluded=new Set([PublicKey.default.toString(),squads.toString(),loader.toString(),
  "8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn","HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj",
  "EbaUuGRB7esoDxFWj1FWAzeue68izXCTxywJrDMSc4oC","J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp",
  "2vSNSeUiRi43bXtrAcB4twWsD5AeGqfHzktbdXrLQTkX","CQYrURTqHir88aEYYueKvd8iiEyz41nyrdAW6pYrSAi7",
  "4boo1mioUueZ1yaHWn572Kut4YxeozhYDKx9zzgVKVUL","22D8XUjSGnsURUD1Wj5mugfDy4Kw3cYKXJRwoikziiDH",
  "GN75xFXi7LXGDmrGRZziA1TgoD1rp5gGENHaCHUpP9jF"]);
const sha=b=>createHash("sha256").update(b).digest("hex");
const rehearsal=JSON.parse(readFileSync(new URL("../governance/devnet-evidence.json",import.meta.url)));
for(const id of [rehearsal.create,rehearsal.address,rehearsal.vault,...rehearsal.members,
  "3qGo8wjDP4dWeVzCEaUpRHmNiHWMhSGoEKM7SFH2BXup"]) excluded.add(id);
export function inspect(plan,artifacts,now=Date.now()){
  assert.equal(plan.genesis,mainnet);
  assert.ok(Array.isArray(plan.members) && plan.members.length>=3);
  const ids=[plan.program,plan.multisig,...plan.members];
  assert.equal(new Set(ids).size,ids.length,"duplicate identities");
  for(const id of ids){
    assert.ok(typeof id==="string"&&!excluded.has(id),"missing or devnet identity");
    assert.equal(new PublicKey(id).toBase58(),id);
    assert.equal(PublicKey.isOnCurve(id),id!==plan.multisig,"expected wallet keys and Squads PDA");
  }
  assert.ok(Number.isInteger(plan.threshold)&&plan.threshold>plan.members.length/2&&plan.threshold<plan.members.length);
  assert.ok(Number.isSafeInteger(plan.delaySeconds)&&plan.delaySeconds>=86400&&plan.delaySeconds<=4294967295);
  assert.match(plan.commit,/^[a-f0-9]{40}$/);
  assert.ok(Number.isSafeInteger(plan.expiresAt)&&plan.expiresAt>now/1000&&plan.expiresAt<=now/1000+30*86400);
  assert.equal(artifacts.elf.subarray(0,4).toString("hex"),"7f454c46");
  for(const id of excluded) if(id!==PublicKey.default.toString() && id!==loader.toString() && id!==squads.toString())
    assert.ok(!artifacts.elf.includes(new PublicKey(id).toBuffer()),"test identity in build");
  assert.ok(artifacts.elf.includes(new PublicKey(plan.program).toBuffer()),"program ID absent");
  for(const k of ["elf","audit","runbook"]){
    assert.ok(artifacts[k].length);
    assert.equal(plan[k+"Sha256"],sha(artifacts[k]));
  }
  assert.notEqual(plan.auditSha256,plan.runbookSha256);
  const vault=PublicKey.findProgramAddressSync([Buffer.from("multisig"),new PublicKey(plan.multisig).toBuffer(),
    Buffer.from("vault"),Buffer.of(0)],squads)[0];
  return vault;
}
export function consent(raw,plan,signatures){
  assert.deepEqual(JSON.parse(raw),plan);
  const message=Buffer.from("QDAY GOVERNANCE REVIEW v1\n"+sha(raw)+"\n");
  assert.deepEqual(Object.keys(signatures).sort(),[...plan.members].sort());
  for(const id of plan.members){
    const key=Buffer.concat([Buffer.from("302a300506032b6570032100","hex"),new PublicKey(id).toBuffer()]);
    assert.match(signatures[id],/^[a-f0-9]{128}$/);
    assert.ok(verify(null,message,{key,format:"der",type:"spki"},Buffer.from(signatures[id],"hex")),"signer consent failed");
  }
}
export function checkConfig(plan,account){
  assert.ok(account && account.owner.equals(squads) && !account.executable);
  const b=account.data;
  assert.equal(b.subarray(0,8).toString("hex"),sha("account:Multisig").slice(0,16));
  const [id,bump]=PublicKey.findProgramAddressSync([Buffer.from("multisig"),Buffer.from("multisig"),b.subarray(8,40)],squads);
  assert.equal(id.toString(),plan.multisig);
  assert.deepEqual(b.subarray(40,72),Buffer.alloc(32));
  assert.equal(b.readUInt16LE(72),plan.threshold);
  assert.equal(b.readUInt32LE(74),plan.delaySeconds);
  assert.equal(b.readBigUInt64LE(78),0n,"initial ceremony requires an unused multisig");
  assert.equal(b.readBigUInt64LE(86),0n);
  assert.equal(b[94],0);
  assert.equal(b[95],bump);
  assert.equal(b.readUInt32LE(96),plan.members.length);
  const actual=plan.members.map((_,i)=>{
    assert.equal(b[132+33*i],7);
    return new PublicKey(b.subarray(100+33*i,132+33*i)).toString();
  });
  assert.deepEqual(actual.sort(),[...plan.members].sort());
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,elf,audit,runbook,proof]=process.argv.slice(2);
  const raw=readFileSync(file),plan=JSON.parse(raw);
  const vault=inspect(plan,{elf:readFileSync(elf),audit:readFileSync(audit),runbook:readFileSync(runbook)});
  console.log("Vault",vault.toString(),"Review message",JSON.stringify("QDAY GOVERNANCE REVIEW v1\n"+sha(raw)+"\n"));
  assert.ok(proof,"signed review required");
  consent(raw,plan,JSON.parse(readFileSync(proof)));
  const endpoints=[process.env.QDAY_RPC_A,process.env.QDAY_RPC_B].map(s=>new URL(s));
  assert.notEqual(endpoints[0].hostname,endpoints[1].hostname);
  const hashes=[];
  for(const endpoint of endpoints){
    assert.equal(endpoint.protocol,"https:");
    const rpc=new Connection(endpoint.href,"finalized");
    assert.equal(await rpc.getGenesisHash(),mainnet);
    const account=await rpc.getAccountInfo(new PublicKey(plan.multisig));
    checkConfig(plan,account);
    hashes.push(sha(account.data));
  }
  assert.equal(hashes[0],hashes[1]);
  console.log("Config and evidence hashes agree. Independent human review still required.");
}
