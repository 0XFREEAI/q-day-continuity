import test from "node:test";
import assert from "node:assert/strict";
import { pqChunks, pqRecoveryMessage, positionRoot, vaultMessage } from "../src/index.js";

test("a vault lock signature cannot authorize a claim", () => {
  const fields={cutoff:42n,destination:Buffer.alloc(32)};
  for(const k of ["program","frame","domain","owner","keyHash","state"]) fields[k]=Buffer.alloc(32,1);
  const claim={...fields,destination:Buffer.alloc(32,2)};
  assert.throws(()=>vaultMessage("lock",claim));
  assert.throws(()=>vaultMessage("recover",fields));
  assert.throws(()=>vaultMessage("unknown",claim));
  const signed=vaultMessage("recover",claim);
  assert.notDeepEqual(signed,vaultMessage("lock",fields));
  assert.notDeepEqual(signed,pqRecoveryMessage(claim));
  for(const key of Object.keys(claim)) {
    const changed=key==="cutoff"?43n:Buffer.alloc(32,3);
    assert.notDeepEqual(signed,vaultMessage("recover",{...claim,[key]:changed}));
  }
});

test("position commitments bind owner, order and account contents", () => {
  const program=Buffer.alloc(32,1);
  const a={address:Buffer.alloc(32,2),program,account:{owner:program,executable:false,data:Buffer.of(9)}};
  const b={...a,address:Buffer.alloc(32,3)};
  assert.notDeepEqual(positionRoot([a,b]),positionRoot([b,a]));
  assert.notDeepEqual(positionRoot([a]),positionRoot([{...a,account:{...a.account,data:Buffer.of(8)}}]));
  assert.throws(()=>positionRoot([a,a]));
  assert.throws(()=>positionRoot([{...a,program:b.address}]));
  assert.throws(()=>positionRoot(Array(5).fill(a)));
});

test("proof chunks preserve key and signature in order", () => {
  const pk = Buffer.alloc(1312,1), sig = Buffer.alloc(2420,2);
  const parts = pqChunks(pk,sig);
  assert.deepEqual(parts.map(p=>p.offset),[0,800,1600,2400,3200]);
  assert.deepEqual(Buffer.concat(parts.map(p=>p.bytes)),Buffer.concat([pk,sig]));
  assert.throws(()=>pqChunks(pk,sig.subarray(1)));
});

test("v3 message binds each field and preserves u64 slots", () => {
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
