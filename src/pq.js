import { createHash } from "node:crypto";

function digest(...parts) {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest();
}

export function pqRecoveryMessage({program,frame,domain,owner,cutoff,keyHash,state,destination}) {
  for (const field of [program,frame,domain,owner,keyHash,state,destination]) {
    if (!(field instanceof Uint8Array) || field.length !== 32) throw new TypeError("expected 32 bytes");
  }
  const slot = Buffer.alloc(8);
  slot.writeBigUInt64LE(cutoff);
  return digest("qday/pq/v2", program, frame, domain, owner, slot, keyHash, state, Buffer.of(2), destination);
}

export function pqChunks(publicKey, signature) {
  if (!(publicKey instanceof Uint8Array) || publicKey.length !== 1312 ||
      !(signature instanceof Uint8Array) || signature.length !== 2420) throw new TypeError("invalid ML-DSA-44 lengths");
  const data = Buffer.concat([publicKey, signature]);
  const chunks = [];
  for (let offset=0; offset<data.length; offset+=800) {
    chunks.push({offset, bytes:data.subarray(offset,offset+800)});
  }
  return chunks;
}
