import test from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {canonicalize,qidFor,createFreezeFrame,mlDsaMessage,mlDsaVerifier,
  verifyRecovery,prepareVaultProof,vaultMessage,decodeRecoveryEnvelope,encodeRecoveryEnvelope} from "../src/index.js";
import {fetchDevnetPair} from "../src/devnet.js";

test("snapshot encoder rejects ambiguous data and cycles",()=>{
  const cycle={};cycle.self=cycle;
  for(const value of [NaN,Infinity,undefined,2**54,new Date(),[,,],{x:undefined},cycle,
    {get x(){return 1;}},Buffer.alloc(1),new Map()])assert.throws(()=>canonicalize(value));
  assert.equal(canonicalize({b:2,a:[1,null]}),'{"a":[1,null],"b":2}');
  assert.throws(()=>qidFor("ab:c","d"));
  assert.throws(()=>qidFor("ab","\ud800"));
});
const frame=createFreezeFrame({qid:"demo",snapshot:{n:1},cutOffSlot:12,recoveryKeyIds:["key"]});
const request={qid:"demo",recoveryKeyId:"key",nextIdentity:"next",nextScheme:"ml-dsa-44",
  preservedStateCommitment:frame.stateCommitment};
const input={freezeFrame:frame,recovery:request,currentSlot:14};
test("immutable key lists, strict JSON envelopes and fail closed verifier",()=>{
  assert.throws(()=>frame.recoveryKeyIds.push("other"));
  assert.throws(()=>createFreezeFrame({...frame,snapshot:{},recoveryKeyIds:["key","key"]}));
  assert.throws(()=>decodeRecoveryEnvelope(" "+encodeRecoveryEnvelope(input)));
  assert.equal(verifyRecovery({...input,verifier:()=>{throw Error("offline");}}).ok,false);
  assert.equal(verifyRecovery({...input,verifier:()=>true,recovery:{...request,nextIdentity:""}}).ok,false);
});
test("reject invalid signature IDs before accessing RPC",async()=>{
  await assert.rejects(fetchDevnetPair({lock:"abc",claim:"abc"}),/signature pair/);
});
test("domain verifier rejects a differently timed frame",{skip:parseInt(process.versions.node)<25},()=>{
  const {privateKey,publicKey}=generateKeyPairSync("ml-dsa-44");
  const proof=sign(null,mlDsaMessage("dev",frame,request),privateKey).toString("base64");
  const verifier=mlDsaVerifier("dev",frame,()=>publicKey);
  assert.equal(verifyRecovery({...input,freezeFrame:{...frame,cutOffSlot:1},
    verifier,recovery:{...request,proof}}).ok,false);
});
test("external ML-DSA signature is verified before staging",{skip:parseInt(process.versions.node)<25},()=>{
  const {privateKey,publicKey}=generateKeyPairSync("ml-dsa-44");
  const pk=publicKey.export({type:"spki",format:"der"}).subarray(-1312);
  const bytes=Buffer.alloc(32,1),keyHash=createHash("sha256").update(pk).digest();
  const fields={program:bytes,frame:bytes,domain:bytes,owner:bytes,cutoff:1n,keyHash,state:bytes,destination:bytes};
  const msg=vaultMessage("recover",fields),sig=sign(null,msg,privateKey);
  const proof=prepareVaultProof("recover",fields,pk,sig);
  assert.deepEqual(proof.chunks.map(c=>c.offset),[0,800,1600,2400,3200]);
  assert.throws(()=>prepareVaultProof("recover",{...fields,cutoff:2n},pk,sig));
  assert.throws(()=>prepareVaultProof("recover",{...fields,keyHash:bytes},pk,sig));
  assert.throws(()=>vaultMessage("recover",{...fields,cutoff:2n**64n}));
});
