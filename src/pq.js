import { createHash } from "node:crypto";

function digest(...parts) {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest();
}

export function vaultMessage(action, fields) {
  if (!["lock","recover"].includes(action)) throw new TypeError("unknown vault action");
  const {program,frame,domain,owner,cutoff,keyHash,state,destination}=fields;
  for(const k of [program,frame,domain,owner,keyHash,state,destination])
    if(!(k instanceof Uint8Array) || k.length!==32) throw new TypeError("expected 32 bytes");
  if ((action==="lock") !== destination.every(x=>x===0)) throw new TypeError("invalid vault destination");
  const slot=Buffer.alloc(8);
  slot.writeBigUInt64LE(cutoff);
  return digest("qday/vault/"+action+"/v4",program,frame,domain,owner,slot,keyHash,state,destination);
}

export function pqRecoveryMessage({program,frame,domain,owner,cutoff,keyHash,state,destination}) {
  for (const field of [program,frame,domain,owner,keyHash,state,destination]) {
    if (!(field instanceof Uint8Array) || field.length !== 32) throw new TypeError("expected 32 bytes");
  }
  const slot = Buffer.alloc(8);
  slot.writeBigUInt64LE(cutoff);
  return digest("qday/pq/v3", program, frame, domain, owner, slot, keyHash, state, Buffer.of(2), destination);
}

// Each adapter supplies the expected account and its trusted program.
export function positionRoot(positions) {
  if (!Array.isArray(positions) || positions.length > 4) throw new RangeError("up to four positions");
  let root = Buffer.alloc(32);
  const seen = new Set();
  for (const {address, program, account} of positions) {
    if (![address, program, account.owner].every(k => k instanceof Uint8Array && k.length === 32) ||
        !Buffer.from(program).equals(account.owner) || account.executable ||
        !(account.data instanceof Uint8Array) || !account.data.length || account.data.length > 8192)
      throw new TypeError("invalid position account");
    const id = Buffer.from(address).toString("hex");
    if (seen.has(id)) throw new Error("duplicate position");
    seen.add(id);
    root = digest(root,address,program,account.data);
  }
  return root;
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
