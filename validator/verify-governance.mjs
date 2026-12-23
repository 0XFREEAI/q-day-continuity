// Fixed-format read-only attestation for the disposable Squads v4 fixture.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {Connection,PublicKey} from "@solana/web3.js";
const rpc=new Connection("https://api.devnet.solana.com","finalized");
const squads=new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf");
const multi=new PublicKey("2vSNSeUiRi43bXtrAcB4twWsD5AeGqfHzktbdXrLQTkX");
assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const wire=process.argv.includes("--wire");
const live=wire||process.argv.includes("--vault");
const program=new PublicKey(live?"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn":"EbaUuGRB7esoDxFWj1FWAzeue68izXCTxywJrDMSc4oC");
const loader=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const pda=(...seeds)=>PublicKey.findProgramAddressSync([Buffer.from("multisig"),multi.toBuffer(),...seeds],squads)[0];
const vault=pda(Buffer.from("vault"),Buffer.of(0));
const index=wire?3:live?2:1;
const proposal=pda(Buffer.from("transaction"),Buffer.of(index,0,0,0,0,0,0,0),Buffer.from("proposal"));
const [data]=PublicKey.findProgramAddressSync([program.toBuffer()],loader);
const [config,vote,code,probe]=await rpc.getMultipleAccountsInfo([multi,proposal,data,program]);
assert.ok(config.owner.equals(squads)&&vote.owner.equals(squads));
assert.ok(probe.executable&&probe.owner.equals(loader)&&code.owner.equals(loader));
assert.deepEqual(probe.data.subarray(4),data.toBuffer());
const c=config.data,v=vote.data;
assert.deepEqual(c.subarray(40,72),Buffer.alloc(32));
assert.equal(c.readUInt16LE(72),2);
assert.equal(c.readUInt32LE(74),20);
assert.equal(c[94],0);
assert.equal(c.readUInt32LE(96),3);
const members=new Set([0,1,2].map(i=>{
  assert.equal(c[132+i*33],7);
  return c.subarray(100+i*33,132+i*33).toString("hex");
}));
assert.equal(members.size,3);
for(const expected of ["4boo1mioUueZ1yaHWn572Kut4YxeozhYDKx9zzgVKVUL",
  "22D8XUjSGnsURUD1Wj5mugfDy4Kw3cYKXJRwoikziiDH","GN75xFXi7LXGDmrGRZziA1TgoD1rp5gGENHaCHUpP9jF"])
  assert.ok(members.has(new PublicKey(expected).toBuffer().toString("hex")));
assert.deepEqual(v.subarray(8,40),multi.toBuffer());
assert.equal(v.readBigUInt64LE(40),BigInt(index));
assert.equal(v[48],5); // Executed
assert.equal(v.readUInt32LE(58),2);
const approvals=new Set([v.subarray(62,94).toString("hex"),v.subarray(94,126).toString("hex")]);
assert.equal(approvals.size,2);
for(const key of approvals) assert.ok(members.has(key));
assert.equal(code.data[12],1);
assert.deepEqual(code.data.subarray(13,45),vault.toBuffer());
const bytes=code.data.subarray(45);
const length=wire?593184:650624;
if(live) assert.ok(!bytes.subarray(length).some(Boolean));
const digest=createHash("sha256").update(live?bytes.subarray(0,length):bytes).digest("hex");
assert.equal(digest,wire?"07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b":live?"db3b750b449c9bb9bd836a07d0ac26620d298ded96a1d6de94a4ae7bc6592a20":"edebf5009d18087afbc02275312147a5198c9032d69cb992bf35ae348ff78822");
console.log({vault:vault.toBase58(),proposal:proposal.toBase58(),approvals:approvals.size,delaySeconds:20,digest});
