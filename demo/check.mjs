import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as web3 from "@qdayguy/q-day-continuity/web3";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { createHash, randomBytes } from "node:crypto";
import {
  verifyDevnetPair,
  vaultPayload,
} from "@qdayguy/q-day-continuity/devnet";
import { prepareVaultProof } from "@qdayguy/q-day-continuity";
import { cases } from "./cases.js";
let rejected = 0;
for (const item of cases) {
  const pair = JSON.parse(
    await readFile("public/records/" + item.id + ".json"),
  );
  const result = verifyDevnetPair(web3, item, pair);
  assert.equal(result.lamports, 1000000);
  assert.equal(
    result.rawAmount,
    !["orca", "raydium"].includes(item.id) ? "100" : "1",
  );
  for (const change of [
    ...(item.id === "phantom-solflare" ? [
      (p) => p.claim.meta.fee++,
      (p) => p.claim.meta.preBalances[2]++,
      (p) => p.claim.meta.postBalances[3]++,
      (p) => p.claim.meta.postBalances[0]++,
    ] : []),
    (p) => (p.genesis = "wrong"),
    (p) => (p.claim.slot = p.lock.slot),
    (p) => (p.claim.meta.err = {}),
    (p) => p.claim.meta.postBalances.fill(0),
    (p) => (p.claim.meta.postTokenBalances[0].owner = result.original),
    (p) => (p.lock.meta.preTokenBalances[0].uiTokenAmount.amount = "5"),
    (p) => (p.claim.transaction[0] = p.lock.transaction[0]),
    (p) => {
      const b = Buffer.from(p.claim.transaction[0], "base64");
      b[10] ^= 1;
      p.claim.transaction[0] = b.toString("base64");
    },
  ]) {
    const altered = structuredClone(pair);
    change(altered);
    assert.throws(() => verifyDevnetPair(web3, item, altered));
    rejected++;
  }
}
const hash = (b) => createHash("sha256").update(b).digest();
const { publicKey, secretKey } = ml_dsa44.keygen();
const fields = {
  program: randomBytes(32),
  frame: randomBytes(32),
  domain: randomBytes(32),
  owner: randomBytes(32),
  cutoff: 524n,
  keyHash: hash(publicKey),
  state: randomBytes(32),
  destination: randomBytes(32),
};
const message = hash(vaultPayload("recover", fields));
const sig = ml_dsa44.sign(message, secretKey);
assert.deepEqual(
  prepareVaultProof("recover", fields, publicKey, sig).message,
  message,
);
console.log(
  "Verified all records, rejected " +
    rejected +
    " altered cases and checked browser to Node interoperability",
);
