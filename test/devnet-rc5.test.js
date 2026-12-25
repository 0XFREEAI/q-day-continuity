import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as web3 from "@qdayguy/q-day-continuity/web3";
import { verifyDevnetPair } from "@qdayguy/q-day-continuity/devnet";

for (const ids of [
  {
    mode: "delayed", cutoff: 536885312,
    lock: "2iudJ3t4ebmYVhf3YrDdi5JnmaaSQKCKJYRHpWxNvuQehcCuTgD2xmMvetx9WCGLahxox4gYNNBKVdzpw1uvHxzP",
    claim: "LYU4DomwBbT6sTewQJAKDgbLTehMJSYvf6QcktfwVVuynL87JTRmupKQ8cf1MG7tgn6ZDXr4GohBejdGXKNtcaQ",
    frame: "6mzmSYGgwv2ags8Wwf3Ss7SteMtMBpB31T2LwcYDurd7",
    destination: "P9fgqxzBovC9k7KBrw7zmfqHPQ6RYePS13Pide6nD1f",
  },
  {
    mode: "early", cutoff: 536887443,
    lock: "2MHyTAbg3oydmv5FRkGFAMZMUsKFRbg1M8bVpyqAKq97dBiNsLu3go8C9DNPUFs2JN2KtzZyyNRMjvRwoBou81ib",
    claim: "5ZQskZBNLLAvJVWcdufEpPDfTxLSy7HKHZt2WvVtYXUG2aRA7oeGnyP9toKS7toP5FCC5x8VLyANwXgdDaekLup3",
    frame: "Abm5j4PyhBLvLDS1pdtBLbhD6Ho9iKwrTkzBWtbDqLGb",
    destination: "GwBKLUXD4nJzHNAt7HqKzes78VKrwPHwCgvhqYdmoDRB",
  },
]) {
  test("rc.5 devnet receipt: " + ids.mode, () => {
    const file = new URL("./fixtures/rc5-" + ids.mode + ".json", import.meta.url);
    const r = verifyDevnetPair(web3, ids, JSON.parse(readFileSync(file, "utf8")));
    assert.equal(r.frame, ids.frame);
    assert.equal(r.destination, ids.destination);
    assert.equal(r.lamports, 1000000);
    assert.equal(r.rawAmount, "100");
    assert.ok(r.lockSlot < ids.cutoff);
    assert.ok(ids.mode === "early" ? r.claimSlot < ids.cutoff : r.claimSlot > ids.cutoff);
  });
}
