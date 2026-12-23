import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFreezeFramePlan,
  buildRecoveryPlan,
  createFreezeFrame,
  createIdentity,
  decodeRecoveryEnvelope,
  encodeRecoveryEnvelope
} from "../src/index.js";

function fixture() {
  const identity = createIdentity({ identity: "wallet-A" });
  const freezeFrame = createFreezeFrame({ qid: identity.qid, cutOffSlot: 42, snapshot: { lamports: 10 }, recoveryKeyIds: ["rk-1"] });
  const recovery = { qid: identity.qid, recoveryKeyId: "rk-1", nextScheme: "ml-dsa-44", nextIdentity: "pq-wallet-A", preservedStateCommitment: freezeFrame.stateCommitment };
  return { identity, freezeFrame, recovery };
}

test("recovery envelopes are deterministic and round-trip", () => {
  const { freezeFrame, recovery } = fixture();
  const encoded = encodeRecoveryEnvelope({ freezeFrame, recovery });
  assert.equal(encoded, encodeRecoveryEnvelope({ recovery, freezeFrame }));
  assert.deepEqual(decodeRecoveryEnvelope(encoded).recovery, recovery);
});

test("envelopes reject tampered commitments", () => {
  const { freezeFrame, recovery } = fixture();
  assert.throws(() => encodeRecoveryEnvelope({ freezeFrame, recovery: { ...recovery, preservedStateCommitment: "bad" } }), /SHA-256/);
});

test("Solana plans expose stable instruction and account intent", () => {
  const { freezeFrame, recovery } = fixture();
  const freezePlan = buildFreezeFramePlan({ programId: "QDay111111111111111111111111111111111111111", qid: freezeFrame.qid, cutOffSlot: freezeFrame.cutOffSlot, stateCommitment: freezeFrame.stateCommitment, recoveryKeyIds: freezeFrame.recoveryKeyIds });
  const recoveryPlan = buildRecoveryPlan({ programId: freezePlan.programId, freezeFrame, recovery });
  assert.equal(freezePlan.instruction, "freeze_frame");
  assert.equal(recoveryPlan.instruction, "recover_identity");
  assert.equal(recoveryPlan.accounts.recoveryAuthority.pubkey, "rk-1");
  assert.equal(recoveryPlan.accounts.recoveryAuthority.isSigner, true);
});
