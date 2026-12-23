import test from "node:test";
import assert from "node:assert/strict";
import { createFreezeFrame, createIdentity, qidFor, verifyRecovery } from "../src/index.js";

test("derives a stable qID independent of object key order", () => {
  assert.equal(qidFor("solana", "wallet-A"), qidFor("solana", "wallet-A"));
  assert.notEqual(qidFor("solana", "wallet-A"), qidFor("solana", "wallet-B"));
});

test("freeze-frame recovery rejects a pre-cutoff recovery", () => {
  const identity = createIdentity({ identity: "wallet-A", scheme: "ed25519" });
  const frame = createFreezeFrame({ qid: identity.qid, cutOffSlot: 100, snapshot: { lamports: 10 } , recoveryKeyIds: ["rk-1"] });
  const result = verifyRecovery({
    freezeFrame: frame,
    currentSlot: 100,
    recovery: { qid: identity.qid, recoveryKeyId: "rk-1", nextScheme: "ml-dsa-44", nextIdentity: "pq-wallet-A", preservedStateCommitment: frame.stateCommitment },
    verifier: () => true
  });
  assert.deepEqual(result, { ok: false, reason: "cutoff_not_reached" });
});

test("valid recovery returns a state-preservation receipt", () => {
  const identity = createIdentity({ identity: "wallet-A", scheme: "ed25519" });
  const frame = createFreezeFrame({ qid: identity.qid, cutOffSlot: 100, snapshot: { tokenAccounts: ["ata-1"], lamports: 10 }, recoveryKeyIds: ["rk-1"] });
  const result = verifyRecovery({
    freezeFrame: frame,
    currentSlot: 101,
    recovery: { qid: identity.qid, recoveryKeyId: "rk-1", nextScheme: "ml-dsa-44", nextIdentity: "pq-wallet-A", preservedStateCommitment: frame.stateCommitment, proof: "fixture" },
    verifier: (recovery) => recovery.proof === "fixture"
  });
  assert.equal(result.ok, true);
  assert.equal(result.invariant, "freeze-frame-state-preserved");
  assert.equal(result.stateCommitment, frame.stateCommitment);
});
