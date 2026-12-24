import { canonicalize } from "./state.js";
import { verify } from "node:crypto";
import { encodeRecoveryEnvelope } from "./protocol.js";

// The caller supplies a trusted network identifier and program address.
export function mlDsaMessage(domain, freezeFrame, recovery) {
  if (typeof domain !== "string" || !domain.trim()) throw new TypeError("domain required");
  const { proof, ...request } = recovery;
  const envelope = encodeRecoveryEnvelope({ freezeFrame, recovery: request });
  return Buffer.from(JSON.stringify(["qday/ml-dsa-44/v1", domain, envelope]));
}

export function mlDsaVerifier(domain, freezeFrame, resolveTrustedKey) {
  const binding = canonicalize(freezeFrame);
  return (recovery, suppliedFrame = freezeFrame) => {
    try {
      if (canonicalize(suppliedFrame) !== binding || canonicalize(freezeFrame) !== binding) return false;
      const key = resolveTrustedKey(recovery.recoveryKeyId);
      if (key?.type !== "public" || key.asymmetricKeyType !== "ml-dsa-44" ||
          typeof recovery.proof !== "string" || recovery.proof.length !== 3228) return false;
      const signature = Buffer.from(recovery.proof, "base64");
      return signature.length === 2420 && signature.toString("base64") === recovery.proof &&
        verify(null, mlDsaMessage(domain, freezeFrame, recovery), key, signature);
    } catch {
      return false;
    }
  };
}
