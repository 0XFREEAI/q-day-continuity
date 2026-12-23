import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { createFreezeFrame, mlDsaMessage, mlDsaVerifier, verifyRecovery } from "../src/index.js";

const freezeFrame = createFreezeFrame({qid:"fixture",cutOffSlot:1,snapshot:{x:1},recoveryKeyIds:["k"]});
const recovery = {qid:"fixture",recoveryKeyId:"k",nextIdentity:"new",nextScheme:"ml-dsa-44",
  preservedStateCommitment:freezeFrame.stateCommitment};
const input = {freezeFrame,recovery,currentSlot:2};

test("rejects a Promise returned by a synchronous verifier", () => {
  assert.equal(verifyRecovery({...input,verifier:async()=>false}).ok,false);
});

test("ML-DSA-44 binds the domain, frame and destination", {skip:parseInt(process.versions.node)<25}, () => {
  const {publicKey,privateKey} = generateKeyPairSync("ml-dsa-44");
  const proof = sign(null,mlDsaMessage("local/program",freezeFrame,recovery),privateKey).toString("base64");
  const signed = {...recovery,proof};
  const verifier = mlDsaVerifier("local/program",freezeFrame,()=>publicKey);
  assert.equal(verifyRecovery({...input,recovery:signed,verifier}).ok,true);
  assert.equal(verifier({...signed,nextIdentity:"other"}),false);
  assert.equal(mlDsaVerifier("other",freezeFrame,()=>publicKey)(signed),false);
  assert.equal(mlDsaVerifier("local/program",{...freezeFrame,cutOffSlot:0},()=>publicKey)(signed),false);
  assert.equal(verifier({...signed,proof:"invalid"}),false);
});
