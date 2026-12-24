// Strict adapter for the pinned SDK's SHA-256 and ML-DSA-44 SPKI calls.
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
export function createHash(name) {
  if (name !== "sha256") throw Error("Unsupported digest");
  const state = sha256.create();
  return {
    update(x) {
      state.update(typeof x === "string" ? new TextEncoder().encode(x) : x);
      return this;
    },
    digest() {
      return Buffer.from(state.digest());
    },
  };
}
export function createPublicKey({ format, type, key }) {
  const header = Buffer.from(
    "30820532300b06096086480165030403110382052100",
    "hex",
  );
  if (
    format !== "der" ||
    type !== "spki" ||
    key.length !== header.length + 1312 ||
    !header.equals(key.subarray(0, header.length))
  )
    throw Error("Unsupported public key");
  return { asymmetricKeyType: "ml-dsa-44", bytes: key.subarray(header.length) };
}
export function verify(algorithm, message, key, signature) {
  return (
    algorithm === null &&
    key.asymmetricKeyType === "ml-dsa-44" &&
    ml_dsa44.verify(signature, message, key.bytes)
  );
}
