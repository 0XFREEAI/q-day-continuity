// Unsigned fixed-width integers for buffer-layout-utils. No native bindings.
function decode(bytes, little) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("expected bytes");
  const copy = Buffer.from(bytes);
  if (little) copy.reverse();
  return copy.length ? BigInt("0x" + copy.toString("hex")) : 0n;
}
function encode(n, width, little) {
  if (typeof n !== "bigint" || n < 0n || !Number.isSafeInteger(width) || width < 1 || width > 1024)
    throw new RangeError("invalid unsigned integer or width");
  const hex = n.toString(16);
  if (hex.length > width * 2) throw new RangeError("integer overflow");
  const bytes = Buffer.from(hex.padStart(width * 2, "0"), "hex");
  return little ? bytes.reverse() : bytes;
}
exports.toBigIntLE = b => decode(b, true);
exports.toBigIntBE = b => decode(b, false);
exports.toBufferLE = (n,w) => encode(n,w,true);
exports.toBufferBE = (n,w) => encode(n,w,false);
