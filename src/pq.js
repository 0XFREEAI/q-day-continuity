import { vaultPayload } from "./vault.js";
import { createHash, createPublicKey, verify } from "node:crypto";

function digest(...parts) {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest();
}

export function vaultMessage(action, fields) {
  return digest(vaultPayload(action, fields));
}

// Accept a signature from an external signer. No private key enters this adapter.
export function prepareVaultProof(action, fields, publicKey, signature) {
  const chunks = pqChunks(publicKey,signature);
  const message = vaultMessage(action,fields);
  if (!digest(publicKey).equals(fields.keyHash)) throw new Error("unauthorized recovery key");
  const key = createPublicKey({format:"der",type:"spki",key:Buffer.concat([
    Buffer.from("30820532300b06096086480165030403110382052100","hex"),publicKey
  ])});
  if (key.asymmetricKeyType !== "ml-dsa-44" || !verify(null,message,key,signature))
    throw new Error("invalid vault proof");
  return {message,chunks};
}

// The RPC adapter must authenticate the program owner and PDA before decoding.
export function decodePolicy(bytes) {
  const b=Buffer.from(bytes);
  if(b.length!==276 || !b.subarray(0,8).equals(digest("account:Policy").subarray(0,8)) ||
     b.subarray(272).some(x=>x>1)) throw new TypeError("invalid policy layout");
  const keys=start=>[0,1,2].map(i=>b.subarray(start+32*i,start+32*(i+1)));
  const guardians=keys(8);
  const delay=b.readBigUInt64LE(104);
  if(new Set(guardians.map(g=>g.toString("hex"))).size!==3 ||
     guardians.some(g=>g.every(x=>!x)) || delay<32n || delay>10000000n)
    throw new TypeError("invalid guardian configuration");
  return {guardians,delay,votes:keys(112),proposed:b.subarray(208,240),
    ready:b.readBigUInt64LE(240),counters:[0,1,2].map(i=>b.readBigUInt64LE(248+8*i)),
    exitVotes:Array.from(b.subarray(272,275),Boolean),exit:Boolean(b[275])};
}

export function policyMessage(action, fields, counter = 0n) {
  const names = ["rotate", "guardian", "veto", "accept", "exit-vote", "exit"];
  if (!names.includes(action)) throw new TypeError("invalid policy action");
  const {program,frame,domain,owner,cutoff,keyHash,state,destination}=fields;
  for(const k of [program,frame,domain,owner,keyHash,state,destination])
    if(!(k instanceof Uint8Array) || k.length!==32) throw new TypeError("expected 32 bytes");
  if ((action==="veto") !== destination.every(x=>x===0)) throw new TypeError("invalid policy target");
  const le=n=>{const b=Buffer.alloc(8); b.writeBigUInt64LE(n); return b;};
  const payload=action==="guardian" || action==="exit-vote" ? digest(destination,le(counter)) : destination;
  return digest("qday/"+action+"/v5",program,frame,domain,owner,le(cutoff),keyHash,state,payload);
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
