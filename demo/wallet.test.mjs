import { buildLock, TOKEN_PROGRAM_ID } from "@qdayguy/q-day-continuity/client";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ComputeBudgetProgram,
  Keypair,
  SystemProgram,
  Transaction,
} from "@qdayguy/q-day-continuity/web3";
import {
  withBudget,
  lockWaitMessage,
  checkPreview,
  checkedSign,
  chain,
  incompatibility,
} from "./wallet.js";

function fixture() {
  const owner = Keypair.generate(),
    extra = Keypair.generate();
  const account = {
    address: String(owner.publicKey),
    chains: [chain],
    features: ["solana:signTransaction"],
  };
  const tx = new Transaction({
    feePayer: owner.publicKey,
    recentBlockhash: String(Keypair.generate().publicKey),
  }).add(
    SystemProgram.createAccount({
      fromPubkey: owner.publicKey,
      newAccountPubkey: extra.publicKey,
      programId: SystemProgram.programId,
      space: 0,
      lamports: 1000000,
    }),
  );
  tx.partialSign(extra);
  const state = { requests: 0, err: null, modify: () => {}, active: true };
  const signer = {
    supportedTransactionVersions: ["legacy", 0],
    async signTransaction(input) {
      state.requests++;
      assert.equal(input.chain, chain);
      assert.deepEqual(Buffer.from(input.transaction), state.simulated);
      const result = Transaction.from(input.transaction);
      result.partialSign(owner);
      state.modify(result);
      return [
        {
          signedTransaction: result.serialize({
            requireAllSignatures: false,
            verifySignatures: false,
          }),
        },
      ];
    },
  };
  const wallet = {
    chains: [chain],
    features: {
      "standard:connect": { connect() {} },
      "solana:signTransaction": signer,
    },
  };
  const rpc = {
    async simulateTransaction(v, options) {
      assert.equal(options.replaceRecentBlockhash, false);
      state.simulated = Buffer.from(v.serialize());
      return { context: { slot: 1 }, value: { err: state.err } };
    },
  };
  const sign = () =>
    checkedSign({
      tx,
      rpc,
      account,
      wallet,
      guard() {
        assert.ok(state.active, "Session changed");
      },
      report() {},
    });
  return { sign, state, signer, wallet, tx, owner, account, rpc };
}

test("version and network capability checks", async () => {
  const { sign, wallet, signer, state } = fixture();
  signer.supportedTransactionVersions = [0];
  assert.match(incompatibility(wallet), /Legacy/);
  await assert.rejects(sign);
  signer.supportedTransactionVersions = ["legacy"];
  wallet.chains = ["solana:mainnet"];
  await assert.rejects(sign);
  assert.equal(state.requests, 0);
});
test("failed simulation stops before wallet approval", async () => {
  const { state, sign } = fixture();
  state.err = "BlockhashNotFound";
  await assert.rejects(sign, /BlockhashNotFound/);
  assert.equal(state.requests, 0);
});
test("wallet-only signature can be combined with an unchanged signed message", async () => {
  const { state, sign } = fixture();
  state.modify = (t) => {
    t.signatures[1].signature = null;
  };
  assert.ok((await sign()).verifySignatures());
});
test("reject missing wallet signature, invalid co-signature, modified message or switched session", async () => {
  for (const change of [
    (t) => {
      t.signatures[0].signature = null;
    },
    (t) => {
      t.signatures[1].signature[0] ^= 1;
    },
    (t) => {
      t.recentBlockhash = String(Keypair.generate().publicKey);
    },
    (_, state) => {
      state.active = false;
    },
  ]) {
    const { state, sign } = fixture();
    state.modify = (t) => change(t, state);
    await assert.rejects(
      sign,
      /invalid wallet signature|modified transaction|Session changed/,
    );
    assert.equal(state.requests, 1);
  }
});

test("memo check uses one signer and no transfers or broadcasts", async () => {
  const signer = Keypair.generate();
  const rpc = {
    getLatestBlockhash: async () => ({
      blockhash: String(Keypair.generate().publicKey),
      lastValidBlockHeight: 123,
    }),
  };
  const session = {
    publicKey: signer.publicKey,
    async signTransaction(tx) {
      assert.equal(tx.instructions.length, 3);
      assert.equal(tx.instructions[0].data.readBigUInt64LE(1), 1n);
      assert.equal(tx.instructions[1].data.readUInt32LE(1), 30000);
      for (const ix of tx.instructions.slice(0, 2))
        assert.ok(ix.programId.equals(ComputeBudgetProgram.programId));
      assert.equal(
        String(tx.instructions[2].programId),
        "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
      );
      assert.equal(tx.instructions[2].keys.length, 0);
      tx.partialSign(signer);
      return tx;
    },
  };
  assert.equal(await checkPreview(rpc, session), undefined);
});

test("fee policy is idempotent and preserves verifier compute limits", () => {
  const limit = ComputeBudgetProgram.setComputeUnitLimit({ units: 1350000 });
  const budget = withBudget([limit]);
  assert.equal(budget.length, 2);
  assert.equal(budget[1], limit);
  assert.deepEqual(withBudget(budget), budget);
});

test("Solflare devnet budget is explicit before signing and preserves limits", () => {
  const limit = ComputeBudgetProgram.setComputeUnitLimit({ units: 1350000 });
  const budget = withBudget([limit], 300000, "Solflare");
  assert.equal(budget[0].data.readBigUInt64LE(1), 100000n);
  assert.equal(budget[1], limit);
  assert.deepEqual(withBudget(budget, 300000, "Solflare"), budget);
  assert.equal(
    withBudget([], 300000, "Phantom")[0].data.readBigUInt64LE(1),
    1n,
  );
});

test("rejects even a wallet-added priority fee and reports its value", async () => {
  const { state, sign } = fixture();
  state.modify = (tx) =>
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100001 }));
  await assert.rejects(sign, /Submission stopped.*100001 micro-lamports/);
});

test("owner signs only the expected sponsored lock, with the relay still unsigned", async () => {
  const { owner, wallet, rpc, account, state } = fixture();
  const key = () => Keypair.generate().publicKey;
  const relay = Keypair.generate();
  const sponsoredLock = buildLock({
    owner: owner.publicKey,
    relay: relay.publicKey,
    frame: key(),
    token: key(),
    tokenProgram: TOKEN_PROGRAM_ID,
    cache: key(),
  });
  const tx = new Transaction({
    feePayer: relay.publicKey,
    recentBlockhash: String(key()),
  }).add(...withBudget([sponsoredLock]));
  const input = { wallet, rpc, account, guard() {}, report() {}, tx };
  await assert.rejects(checkedSign(input), /fee payer/);
  const sign = () => checkedSign({ ...input, sponsoredLock });
  const signed = await sign();
  assert.equal(signed.signature, null);
  signed.partialSign(relay);
  assert.ok(signed.verifySignatures());
  state.modify = (t) => {
    t.signatures[1].signature = null;
  };
  await assert.rejects(sign(), /invalid wallet signature/);
  tx.add(
    SystemProgram.transfer({
      fromPubkey: owner.publicKey,
      toPubkey: relay.publicKey,
      lamports: 1,
    }),
  );
  await assert.rejects(sign(), /Unexpected sponsored lock/);
  assert.equal(state.requests, 2);
});

test("only the vault owner needs to switch wallets while waiting for cutoff", () => {
  assert.match(
    lockWaitMessage(2n, true, false),
    /Switch to the funded recovery wallet/,
  );
  for (const prepared of [true, false]) {
    const note = lockWaitMessage(1n, false, prepared);
    assert.match(note, /1 slot, then refresh.*Keep this wallet connected/);
    assert.doesNotMatch(note, /disconnect|switch/i);
    assert.equal(note.includes("reuse the prepared key"), prepared);
  }
});
