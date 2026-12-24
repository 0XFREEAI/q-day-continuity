import { canonicalize } from "./state.js";

export const PROTOCOL_VERSION = 1;
export const ENVELOPE_KIND = "q-day-continuity/recovery";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredString(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

export function validateFreezeFrame(frame) {
  if (!isRecord(frame) || frame.version !== PROTOCOL_VERSION || frame.status !== "frozen") {
    throw new TypeError("invalid freeze frame version or status");
  }
  requiredString(frame.qid, "freezeFrame.qid");
  if (!Number.isSafeInteger(frame.cutOffSlot) || frame.cutOffSlot < 0) {
    throw new TypeError("freezeFrame.cutOffSlot must be a non-negative safe integer");
  }
  if (typeof frame.stateCommitment !== "string" || !/^[a-f0-9]{64}$/.test(frame.stateCommitment)) {
    throw new TypeError("freezeFrame.stateCommitment must be a SHA-256 hex digest");
  }
  if (!Array.isArray(frame.recoveryKeyIds) || new Set(frame.recoveryKeyIds).size !== frame.recoveryKeyIds.length ||
      Array.from(frame.recoveryKeyIds).some(id => typeof id !== "string" || !id.trim())) {
    throw new TypeError("freezeFrame.recoveryKeyIds must be an array of non-empty strings");
  }
  return frame;
}

export function validateRecoveryRequest(recovery) {
  if (!isRecord(recovery)) throw new TypeError("recovery must be an object");
  requiredString(recovery.qid, "recovery.qid");
  requiredString(recovery.recoveryKeyId, "recovery.recoveryKeyId");
  requiredString(recovery.nextScheme, "recovery.nextScheme");
  requiredString(recovery.nextIdentity, "recovery.nextIdentity");
  if (typeof recovery.preservedStateCommitment !== "string" || !/^[a-f0-9]{64}$/.test(recovery.preservedStateCommitment)) {
    throw new TypeError("recovery.preservedStateCommitment must be a SHA-256 hex digest");
  }
  return recovery;
}

export function encodeRecoveryEnvelope({ freezeFrame, recovery }) {
  validateFreezeFrame(freezeFrame);
  validateRecoveryRequest(recovery);
  if (recovery.qid !== freezeFrame.qid) throw new TypeError("freeze frame and recovery qID must match");
  return canonicalize({
    kind: ENVELOPE_KIND,
    version: PROTOCOL_VERSION,
    freezeFrame,
    recovery
  });
}

export function decodeRecoveryEnvelope(encoded) {
  if (typeof encoded !== "string" || encoded.length === 0) throw new TypeError("encoded envelope is required");
  let envelope;
  try {
    envelope = JSON.parse(encoded);
  } catch {
    throw new TypeError("encoded envelope must be valid JSON");
  }
  if (!isRecord(envelope) || envelope.kind !== ENVELOPE_KIND || envelope.version !== PROTOCOL_VERSION) {
    throw new TypeError("unsupported recovery envelope");
  }
  validateFreezeFrame(envelope.freezeFrame);
  validateRecoveryRequest(envelope.recovery);
  if (envelope.recovery.qid !== envelope.freezeFrame.qid) throw new TypeError("freeze frame and recovery qID must match");
  if (canonicalize(envelope) !== encoded) throw new TypeError("noncanonical envelope");
  return envelope;
}
