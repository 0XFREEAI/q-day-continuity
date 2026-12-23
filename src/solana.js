import { validateFreezeFrame, validateRecoveryRequest, PROTOCOL_VERSION } from "./protocol.js";

function requiredString(value, field) {
  if (typeof value !== "string" || value.length === 0) throw new TypeError(`${field} must be a non-empty string`);
  return value;
}

function account(pubkey, isSigner = false, isWritable = false) {
  return Object.freeze({ pubkey, isSigner, isWritable });
}

/**
 * Build a chain-agnostic description that a Solana web3/Anchor adapter can compile.
 * This intentionally does not import @solana/web3.js or claim to submit a transaction.
 */
export function buildFreezeFramePlan({ programId, qid, cutOffSlot, stateCommitment, recoveryKeyIds = [] }) {
  requiredString(programId, "programId");
  requiredString(qid, "qid");
  if (!Number.isSafeInteger(cutOffSlot) || cutOffSlot < 0) throw new TypeError("cutOffSlot must be a non-negative safe integer");
  if (!/^[a-f0-9]{64}$/.test(stateCommitment)) throw new TypeError("stateCommitment must be a SHA-256 hex digest");
  if (!Array.isArray(recoveryKeyIds) || recoveryKeyIds.some((key) => typeof key !== "string" || !key)) throw new TypeError("recoveryKeyIds must be non-empty strings");
  return Object.freeze({
    protocolVersion: PROTOCOL_VERSION,
    programId,
    instruction: "freeze_frame",
    accounts: Object.freeze({ freezeFrame: account(`${qid}:freeze-frame`, false, true) }),
    data: Object.freeze({ qid, cutOffSlot, stateCommitment, recoveryKeyIds: [...recoveryKeyIds] })
  });
}

export function buildRecoveryPlan({ programId, freezeFrame, recovery }) {
  requiredString(programId, "programId");
  validateFreezeFrame(freezeFrame);
  validateRecoveryRequest(recovery);
  if (recovery.qid !== freezeFrame.qid) throw new TypeError("freeze frame and recovery qID must match");
  return Object.freeze({
    protocolVersion: PROTOCOL_VERSION,
    programId,
    instruction: "recover_identity",
    accounts: Object.freeze({
      freezeFrame: account(`${freezeFrame.qid}:freeze-frame`, false, false),
      recoveryAuthority: account(recovery.recoveryKeyId, true, false)
    }),
    data: Object.freeze({
      qid: recovery.qid,
      nextScheme: recovery.nextScheme,
      nextIdentity: recovery.nextIdentity,
      preservedStateCommitment: recovery.preservedStateCommitment,
      proof: recovery.proof ?? null
    })
  });
}
