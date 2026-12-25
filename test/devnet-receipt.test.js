import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as web3 from "@qdayguy/q-day-continuity/web3";
import { verifyDevnetPair } from "@qdayguy/q-day-continuity/devnet";
import { cases } from "../demo/cases.js";

function receipt(id) {
  const ids = cases.find(item => item.id === id);
  const file = new URL("../demo/public/records/" + id + ".json", import.meta.url);
  const pair = JSON.parse(readFileSync(file, "utf8"));
  return { pair, verify: () => verifyDevnetPair(web3, ids, pair) };
}

test("recipient-paid recovery excludes fees and both closed accounts", () => {
  const { pair, verify } = receipt("phantom-solflare");
  const { preBalances, postBalances } = pair.claim.meta;
  assert.equal(postBalances[0] - preBalances[0], 64331200);
  const result = verify();
  assert.equal(result.lamports, 1000000);
  assert.equal(result.rawAmount, "100");
  assert.equal(result.destination, "9jMmWBDLDGnEQubo5NjwzD4gMutDLrWna1MdqskCg1Wy");
});

test("reject inconsistent self-funded claim metadata", () => {
  for (const change of [
    m => delete m.fee,
    m => m.fee++,
    m => m.fee = Number.MAX_SAFE_INTEGER + 1,
    m => m.postBalances[0]--,
    m => m.preBalances[2]++,
    m => m.postBalances[3]++,
    m => m.postBalances[1]++,
  ]) {
    const { pair, verify } = receipt("phantom-solflare");
    change(pair.claim.meta);
    assert.throws(verify, /self-funded|SOL|rent refund/);
  }
});

test("relayed claims still verify without a saved fee field", () => {
  const { pair, verify } = receipt("token");
  delete pair.claim.meta.fee;
  assert.equal(verify().lamports, 1000000);
});
