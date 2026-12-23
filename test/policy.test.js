import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import { policyMessage, decodePolicy } from "../src/index.js";

test("policy parser rejects malformed layouts and non-distinct guardians",()=>{
  const b=Buffer.alloc(276);
  createHash("sha256").update("account:Policy").digest().copy(b,0,0,8);
  b.writeBigUInt64LE(140n,104);
  assert.throws(()=>decodePolicy(b));
  b[8]=1; b[40]=2; b[72]=3;
  b.writeBigUInt64LE(2n**63n,256);
  const p=decodePolicy(b);
  assert.equal(p.delay,140n);
  assert.equal(p.counters[1],2n**63n);
  assert.throws(()=>decodePolicy(b.subarray(1)));
  b[275]=2;
  assert.throws(()=>decodePolicy(b));
});

test("guardian approval binds action, nonce, domain and replacement key",{skip:parseInt(process.versions.node)<25},()=>{
  const {privateKey,publicKey}=generateKeyPairSync("ml-dsa-44");
  const input={cutoff:100n};
  for(const k of ["program","frame","domain","owner","keyHash","state","destination"]) input[k]=Buffer.alloc(32,1);
  const message=policyMessage("guardian",input,9n);
  const signature=sign(null,message,privateKey);
  assert.ok(verify(null,message,publicKey,signature));
  for(const changed of [policyMessage("exit-vote",input,9n),policyMessage("guardian",input,10n),
    policyMessage("guardian",{...input,domain:Buffer.alloc(32,2)},9n),
    policyMessage("guardian",{...input,destination:Buffer.alloc(32,2)},9n)])
    assert.equal(verify(null,changed,publicKey,signature),false);
  assert.throws(()=>policyMessage("veto",input));
  assert.throws(()=>policyMessage("accept",{...input,destination:Buffer.alloc(32)}));
});
