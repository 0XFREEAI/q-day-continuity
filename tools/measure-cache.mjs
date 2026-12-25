import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import * as web3 from "@qdayguy/q-day-continuity/web3";
import {
  DEVNET_GENESIS,
  DEVNET_PROGRAM,
  verifyDevnetRecovery,
} from "@qdayguy/q-day-continuity/devnet";
const rpc = new web3.Connection("https://api.devnet.solana.com", "finalized");
assert.equal(await rpc.getGenesisHash(), DEVNET_GENESIS);
const runs = readFileSync(process.argv[2], "utf8")
  .split(/\r?\n/)
  .filter((l) => l.startsWith("RESULT "))
  .map((l) => JSON.parse(l.slice(7)));
assert.deepEqual(
  runs.map((r) => r.retained),
  [false, true],
);
let payer, referenceKey;
async function measure(run, phase) {
  const claim = phase === "claim";
  const ids = run[phase];
  const expected = ["BeginUpload", ...Array(5).fill("Append")];
  if (!claim || !run.retained) expected.push("Prepare");
  expected.push(claim ? "RecoverVault" : "LockVault");
  if (claim || !run.retained) expected[expected.length - 1] += "+ReleaseCache";
  assert.equal(ids.length, expected.length);
  let cache = claim && run.retained ? run.lockCache : null;
  let cu = 0,
    fee = 0;
  const transactions = [],
    chunks = [];
  for (const [i, id] of ids.entries()) {
    await wait(1100);
    const tx = await rpc.getTransaction(id, {
      commitment: "finalized",
      maxSupportedTransactionVersion: 0,
    });
    assert(tx && tx.meta.err === null);
    const { meta, slot } = tx,
      msg = tx.transaction.message;
    const keys = msg.accountKeys.map(String);
    assert(keys.includes(run.receipt.frame));
    payer ??= keys[0];
    assert.equal(keys[0], payer);
    if (claim) assert(!keys.includes(run.receipt.original));
    const calls = msg.instructions.filter(
      (ix) => keys[ix.programIdIndex] === DEVNET_PROGRAM,
    );
    const name = meta.logMessages
      .filter((l) => l.startsWith("Program log: Instruction: "))
      .map((l) => l.split(": ").at(-1))
      .join("+");
    assert.equal(name, expected[i]);
    if (name === "Append") {
      const ix = web3.Transaction.populate(msg).instructions.find(
        (ix) => String(ix.programId) === DEVNET_PROGRAM,
      );
      assert.equal(ix.data.readUInt16LE(8), 800 * (i - 1));
      assert.equal(ix.data.readUInt32LE(10), ix.data.length - 14);
      chunks.push(ix.data.subarray(14));
    }
    if (name === "Prepare") {
      const index = calls[0].accounts[3];
      cache = keys[index];
      assert.equal(meta.postBalances[index], run.cacheRent);
    }
    if (i === ids.length - 1) {
      const ci = calls[0].accounts[6];
      assert.equal(keys[ci], cache);
      assert.equal(meta.preBalances[ci], run.cacheRent);
      assert.equal(
        meta.postBalances[ci],
        claim || !run.retained ? 0 : run.cacheRent,
      );
    }
    assert(
      Number.isSafeInteger(meta.computeUnitsConsumed) &&
        Number.isSafeInteger(meta.fee),
    );
    cu += meta.computeUnitsConsumed;
    fee += meta.fee;
    transactions.push({
      name,
      slot,
      cu: meta.computeUnitsConsumed,
      fee: meta.fee,
      signature: id,
    });
  }
  const bytes = Buffer.concat(chunks);
  assert.equal(bytes.length, 3732);
  referenceKey ??= bytes.subarray(0, 1312);
  assert(referenceKey.equals(bytes.subarray(0, 1312)));
  if (!claim) run.lockCache = cache;
  return { cu, fee, cache, transactions };
}
const results = [];
for (const run of runs) {
  const receipt = await verifyDevnetRecovery(web3, {
    lock: run.lock.at(-1),
    claim: run.claim.at(-1),
  });
  assert.deepEqual(receipt, run.receipt);
  const lock = await measure(run, "lock");
  const claim = await measure(run, "claim");
  results.push({
    retained: run.retained,
    cacheRent: run.cacheRent,
    receipt,
    lock,
    claim,
  });
}
console.log(JSON.stringify(results, null, 2));
