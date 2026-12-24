import { validateFreezeFrame, validateRecoveryRequest } from "./protocol.js";
import { qidFor, stateCommitment } from "./state.js";

export const SUPPORTED_SCHEMES = Object.freeze(["ed25519", "falcon-512", "ml-dsa-44", "xmss"]);

export function createIdentity({ namespace = "solana", identity, scheme = "ed25519", metadata = {} }) {
  if (!SUPPORTED_SCHEMES.includes(scheme)) throw new Error(`Unsupported scheme: ${scheme}`);
  return Object.freeze({
    version: 1,
    qid: qidFor(namespace, identity),
    namespace,
    scheme,
    identity,
    metadata: { ...metadata }
  });
}

export function createFreezeFrame({ qid, cutOffSlot, snapshot, recoveryKeyIds = [] }) {
  if (!Array.isArray(recoveryKeyIds)) throw new TypeError("key list required");
  if (!qid || !Number.isSafeInteger(cutOffSlot) || cutOffSlot < 0) {
    throw new TypeError("qid and a non-negative integer cutOffSlot are required");
  }
  if (!snapshot || typeof snapshot !== "object") throw new TypeError("snapshot is required");
  return Object.freeze(validateFreezeFrame({
    version: 1,
    qid,
    cutOffSlot,
    stateCommitment: stateCommitment(snapshot),
    recoveryKeyIds: Object.freeze([...recoveryKeyIds]),
    status: "frozen"
  }));
}

export function verifyRecovery({ freezeFrame, recovery, currentSlot, verifier }) {
  try { freezeFrame = {...freezeFrame}; validateFreezeFrame(freezeFrame); } catch { return fail("invalid_freeze_frame"); }
  try { recovery = {...recovery}; validateRecoveryRequest(recovery); } catch { return fail("invalid_recovery_request"); }
  if (!recovery || recovery.qid !== freezeFrame.qid) return fail("qid_mismatch");
  if (!Number.isSafeInteger(currentSlot) || currentSlot <= freezeFrame.cutOffSlot) return fail("cutoff_not_reached");
  if (!freezeFrame.recoveryKeyIds.includes(recovery.recoveryKeyId)) return fail("unknown_recovery_key");
  if (!SUPPORTED_SCHEMES.includes(recovery.nextScheme)) return fail("unsupported_next_scheme");
  if (recovery.preservedStateCommitment !== freezeFrame.stateCommitment) return fail("state_commitment_mismatch");
  if (typeof verifier !== "function") return fail("verifier_required");
  try {
    if (verifier(Object.freeze(recovery), freezeFrame) !== true) return fail("invalid_recovery_proof");
  } catch { return fail("invalid_recovery_proof"); }
  return {
    ok: true,
    qid: freezeFrame.qid,
    previousStateCommitment: freezeFrame.stateCommitment,
    nextScheme: recovery.nextScheme,
    nextIdentity: recovery.nextIdentity,
    recoveredAtSlot: currentSlot,
    invariant: "freeze-frame-state-preserved",
    stateCommitment: freezeFrame.stateCommitment
  };
}

function fail(reason) {
  return { ok: false, reason };
}
