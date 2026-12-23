import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const layout=require("@solana/buffer-layout-utils");
const codec=createRequire(require.resolve("@solana/buffer-layout-utils"))("bigint-buffer");
for(const width of [1,8,16,24,32]){
  const max=(1n<<BigInt(8*width))-1n;
  for(const n of [0n,1n,max-2n,max]){
    const bytes=codec.toBufferLE(n,width);
    const saved=Buffer.from(bytes);
    assert.equal(codec.toBigIntLE(bytes),n);
    assert.deepEqual(bytes,saved);
    assert.deepEqual(codec.toBufferBE(n,width),saved.reverse());
    assert.equal(codec.toBigIntBE(saved),n);
  }
  assert.throws(()=>codec.toBufferLE(max+1n,width),RangeError);
  assert.throws(()=>codec.toBufferBE(-1n,width),RangeError);
}
const bytes=Buffer.alloc(8);
layout.u64().encode(0xfedcba9876543210n,bytes,0);
assert.equal(bytes.toString("hex"),"1032547698badcfe");
assert.equal(layout.u64().decode(bytes),0xfedcba9876543210n);
