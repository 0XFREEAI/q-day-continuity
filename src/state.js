import { createHash } from "node:crypto";

/**
 * Convert a JSON-compatible value into a deterministic representation.
 * Object keys are sorted recursively; arrays retain their order.
 */
export function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
}

export function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function stateCommitment(snapshot) {
  return sha256Hex(`solana-qday-state-v1:${canonicalize(snapshot)}`);
}

export function qidFor(namespace, identity) {
  if (!namespace || !identity) throw new TypeError("namespace and identity are required");
  return `qid_${sha256Hex(`solana-qid-v1:${namespace}:${identity}`).slice(0, 48)}`;
}
