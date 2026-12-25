import test from "node:test";
import assert from "node:assert/strict";
import { Connection } from "@qdayguy/q-day-continuity/web3";
import { cases } from "../demo/cases.js";

const signature = cases.find(c => c.id === "phantom-solflare").claim;
const connection = () => new Connection("http://127.0.0.1:8899", "finalized");
const context = { slot: 200 };
const record = { confirmationStatus: "finalized", slot: 100, err: null };

test("archived confirmations search history and preserve execution errors without a subscription", async () => {
  for (const err of [null, { InstructionError: [1, "InvalidArgument"] }]) {
    const rpc = connection();
    rpc.confirmTransactionUsingLegacyTimeoutStrategy = () => assert.fail("unexpected subscription");
    rpc.getSignatureStatus = async (sig, config) => {
      assert.equal(sig, signature);
      assert.deepEqual(config, { searchTransactionHistory: true });
      return { context, value: { ...record, err } };
    };
    assert.deepEqual(await rpc.confirmTransaction(signature), { context, value: { err } });
  }
});

test("missing, pending, inconsistent or unavailable history continues on the live path", async () => {
  for (const value of [null, { ...record, confirmationStatus: "confirmed" },
    { ...record, slot: 201 }, { ...record, err: undefined }, new Error("no history")]) {
    const rpc = connection();
    rpc.getSignatureStatus = async () => {
      if (value instanceof Error) throw value;
      return { context, value };
    };
    rpc.confirmTransactionUsingLegacyTimeoutStrategy = async opts => opts;
    assert.deepEqual(await rpc.confirmTransaction(signature), { signature, commitment: "finalized" });
  }
});

test("a stalled history lookup cannot block subscription fallback", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const rpc = connection();
  rpc.getSignatureStatus = () => new Promise(() => {});
  rpc.confirmTransactionUsingLegacyTimeoutStrategy = async () => "live";
  const result = rpc.confirmTransaction(signature);
  t.mock.timers.tick(4000);
  assert.equal(await result, "live");
});

test("blockheight and nonce strategies keep their own validity checks", async () => {
  const rpc = connection();
  let reads = 0;
  rpc.getSignatureStatus = async () => { reads++; };
  rpc.confirmTransactionUsingBlockHeightExceedanceStrategy = async () => "height";
  rpc.confirmTransactionUsingDurableNonceStrategy = async () => "nonce";
  assert.equal(await rpc.confirmTransaction({ signature, lastValidBlockHeight: 8 }), "height");
  assert.equal(await rpc.confirmTransaction({ signature, nonceValue: "nonce" }), "nonce");
  assert.equal(reads, 0);
});
