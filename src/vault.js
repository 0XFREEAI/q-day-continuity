// Exact v4 preimage shared by Node and browser implementations.
export function vaultPayload(action, fields) {
  if (action !== "lock" && action !== "recover") throw new TypeError("unknown vault action");
  const {program,frame,domain,owner,cutoff,keyHash,state,destination} = fields;
  for (const bytes of [program,frame,domain,owner,keyHash,state,destination])
    if (!(bytes instanceof Uint8Array) || bytes.length !== 32) throw new TypeError("expected 32 bytes");
  if ((action === "lock") !== destination.every(x=>x===0)) throw new TypeError("invalid vault destination");
  if (typeof cutoff !== "bigint" || cutoff < 0n || cutoff > 0xffffffffffffffffn)
    throw new RangeError("expected u64 cutoff");
  const slot = new Uint8Array(8);
  new DataView(slot.buffer).setBigUint64(0,cutoff,true);
  const prefix = new TextEncoder().encode("qday/vault/"+action+"/v4");
  const data = new Uint8Array(prefix.length + 7*32 + 8);
  let offset = 0;
  for (const part of [prefix,program,frame,domain,owner,slot,keyHash,state,destination]) {
    data.set(part,offset);
    offset += part.length;
  }
  return data;
}
