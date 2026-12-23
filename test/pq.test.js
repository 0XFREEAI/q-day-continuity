import test from "node:test";
import assert from "node:assert/strict";
import { pqChunks, pqRecoveryMessage } from "../src/index.js";

test("proof chunks preserve key and signature in order", () => {
  const pk = Buffer.alloc(1312,1), sig = Buffer.alloc(2420,2);
  const parts = pqChunks(pk,sig);
  assert.deepEqual(parts.map(p=>p.offset),[0,800,1600,2400,3200]);
  assert.deepEqual(Buffer.concat(parts.map(p=>p.bytes)),Buffer.concat([pk,sig]));
  assert.throws(()=>pqChunks(pk,sig.subarray(1)));
});

test("v2 message binds each field and preserves u64 slots", () => {
  const input = {cutoff:2n**63n};
  const fields = ["program","frame","domain","owner","keyHash","state","destination"];
  for(const k of fields) input[k]=Buffer.alloc(32);
  const message = pqRecoveryMessage(input);
  for(const k of fields) {
    assert.notDeepEqual(message,pqRecoveryMessage({...input,[k]:Buffer.alloc(32,1)}));
  }
  assert.notDeepEqual(message,pqRecoveryMessage({...input,cutoff:input.cutoff+1n}));
  assert.throws(()=>pqRecoveryMessage({...input,state:Buffer.alloc(31)}));
});
