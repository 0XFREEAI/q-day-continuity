import { createHash } from "node:crypto";

/**
 * Convert a JSON-compatible value into a deterministic representation.
 * Object keys are sorted recursively; arrays retain their order.
 */
export function canonicalize(value) {
  const seen = new Set();
  let remaining = 100000;
  function encode(v, depth) {
    if (depth > 64 || --remaining < 0) throw new RangeError("snapshot too large");
    if (v === null || typeof v === "boolean" || typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number" && Number.isFinite(v) &&
        (!Number.isInteger(v) || Number.isSafeInteger(v))) return JSON.stringify(v);
    if (typeof v !== "object" || seen.has(v)) throw new TypeError("invalid JSON value or cycle");
    const array = Array.isArray(v);
    if (!array && ![Object.prototype,null].includes(Object.getPrototypeOf(v)))
      throw new TypeError("plain JSON objects required");
    const keys = Object.keys(v);
    if (Reflect.ownKeys(v).length !== keys.length + Number(array) ||
        (array && (keys.length !== v.length || keys.some((k,i)=>String(i)!==k))))
      throw new TypeError("invalid JSON keys");
    seen.add(v);
    const parts = (array ? keys : keys.sort()).map(k=>{
      const property = Object.getOwnPropertyDescriptor(v,k);
      if (!property || !Object.hasOwn(property,"value")) throw new TypeError("accessors not allowed");
      return (array ? "" : JSON.stringify(k)+":") + encode(property.value,depth+1);
    });
    seen.delete(v);
    return (array ? "[" : "{") + parts.join(",") + (array ? "]" : "}");
  }
  return encode(value,0);
}

export function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function stateCommitment(snapshot) {
  return sha256Hex(`solana-qday-state-v1:${canonicalize(snapshot)}`);
}

export function qidFor(namespace, identity) {
  if (typeof namespace !== "string" || !namespace.trim() || namespace.includes(":") ||
      typeof identity !== "string" || !identity.trim() ||
      [namespace,identity].some(x=>Buffer.from(x).toString()!==x)) throw new TypeError("namespace and identity are required");
  return `qid_${sha256Hex(`solana-qid-v1:${namespace}:${identity}`).slice(0, 48)}`;
}
