import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { PublicKey, Keypair } from "@qdayguy/q-day-continuity/web3";
import {
  createRecoveryPlan,
  createLockPlan,
  decodeVaultFrame,
  deriveVaultAddresses,
  buildAppend,
  buildLock,
  buildRegister,
  buildBindGuardians,
  DEVNET_PROGRAM_ID,
  DEVNET_GENESIS_HASH,
  TOKEN_PROGRAM_ID,
} from "../src/client.js";
const hash = (x) => createHash("sha256").update(x).digest();
const disc = (x) => hash("global:" + x).subarray(0, 8);
const acctDisc = hash("account:PqFrame").subarray(0, 8);
function fixture() {
  const owner = Keypair.generate().publicKey,
    token = Keypair.generate().publicKey,
    relay = Keypair.generate().publicKey;
  const addresses = deriveVaultAddresses({ owner, token, relay });
  const data = Buffer.alloc(209);
  acctDisc.copy(data);
  let i = 8;
  owner.toBuffer().copy(data, i);
  i += 32;
  data.writeBigUInt64LE(1n, i);
  i += 8;
  const keys = [
    Buffer.alloc(32, 4),
    hash(DEVNET_GENESIS_HASH),
    Buffer.alloc(32, 5),
    Buffer.alloc(32),
  ];
  keys.forEach((k) => {
    k.copy(data, i);
    i += 32;
  });
  data.writeBigUInt64LE(0n, i);
  i += 8;
  [0n, 100n, 1n].forEach((n) => {
    data.writeBigUInt64LE(n, i);
    i += 8;
  });
  return { owner, token, relay, addresses, data };
}
test("PDA derivation and Borsh frame decoder match Anchor layout", () => {
  const f = fixture(),
    r = decodeVaultFrame({ owner: DEVNET_PROGRAM_ID, data: f.data });
  assert.equal(r.owner.toBase58(), f.owner.toBase58());
  assert.equal(r.cutoff, 1n);
  assert.equal(r.floors[1], 100n);
  assert.equal(
    deriveVaultAddresses({
      owner: f.owner,
      token: f.token,
      relay: f.relay,
    }).frame.toBase58(),
    f.addresses.frame.toBase58(),
  );
  assert.throws(() =>
    decodeVaultFrame({ owner: SystemProgramId, data: f.data }),
  );
});
const SystemProgramId = new PublicKey("11111111111111111111111111111111");
test("instruction builders bind account order, signer flags and Borsh arguments", () => {
  const f = fixture(),
    mint = Keypair.generate().publicKey,
    cache = Keypair.generate().publicKey;
  const reg = buildRegister({
    owner: f.owner,
    token: f.token,
    mint,
    payer: f.relay,
    cutoff: 12n,
    keyHash: Buffer.alloc(32, 2),
    domain: Buffer.alloc(32, 3),
    deposit: 44n,
  });
  assert.equal(
    reg.instruction.data.subarray(0, 8).toString("hex"),
    disc("register_vault").toString("hex"),
  );
  assert.equal(reg.instruction.keys[1].isSigner, true);
  assert.equal(reg.instruction.data.readBigUInt64LE(8), 12n);
  const lock = buildLock({
    frame: f.addresses.frame,
    owner: f.owner,
    token: f.token,
    tokenProgram: TOKEN_PROGRAM_ID,
    relay: f.relay,
    cache,
  });
  assert.equal(
    lock.data.subarray(0, 8).toString("hex"),
    disc("lock_vault").toString("hex"),
  );
  assert.equal(lock.keys[1].pubkey.toBase58(), f.owner.toBase58());
  assert.equal(lock.keys[1].isSigner, true);
  const bind = buildBindGuardians({
    frame: f.addresses.frame,
    token: f.token,
    owner: f.owner,
    payer: f.relay,
    guardians: [Buffer.alloc(32, 1), Buffer.alloc(32, 2), Buffer.alloc(32, 3)],
    delay: 64n,
  });
  assert.equal(bind.instruction.data.readBigUInt64LE(104), 64n);
  assert.throws(
    () =>
      buildAppend({
        frame: f.addresses.frame,
        relay: f.relay,
        offset: 4000,
        chunk: Buffer.alloc(1),
      }),
    /offset/,
  );
});
function proofFixture() {
  const f = fixture(),
    destination = Keypair.generate().publicKey,
    keys = generateKeyPairSync("ml-dsa-44");
  const pub = keys.publicKey
      .export({ format: "der", type: "spki" })
      .subarray(-1312),
    keyHash = hash(pub);
  keyHash.copy(f.data, 48);
  const tokenData = Buffer.alloc(165);
  tokenData[108] = 1;
  tokenData.writeBigUInt64LE(100n, 64);
  const state = hash(
    Buffer.concat([
      Buffer.from("qday/vault/assets/v4"),
      f.token.toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      tokenData.subarray(0, 32),
      tokenData.subarray(64, 72),
      Buffer.alloc(8),
    ]),
  );
  state.copy(f.data, 112);
  f.addresses.frame.toBuffer().copy(tokenData, 32);
  const rpc = {
    getGenesisHash: async () => DEVNET_GENESIS_HASH,
    getMultipleAccountsInfoAndContext: async () => ({
      context: { slot: 2 },
      value: [
        { owner: DEVNET_PROGRAM_ID, data: f.data },
        { owner: TOKEN_PROGRAM_ID, data: tokenData },
        null,
        null,
      ],
    }),
    getAccountInfo: async () => null,
    getMinimumBalanceForRentExemption: async () => 1000000,
  };
  const msg = hash(
    Buffer.concat([
      Buffer.from("qday/vault/recover/v4"),
      DEVNET_PROGRAM_ID.toBuffer(),
      f.addresses.frame.toBuffer(),
      hash(DEVNET_GENESIS_HASH),
      f.owner.toBuffer(),
      Buffer.from([1, 0, 0, 0, 0, 0, 0, 0]),
      keyHash,
      state,
      destination.toBuffer(),
    ]),
  );
  const sig = sign(null, msg, keys.privateKey);
  const input = {
    connection: rpc,
    frame: f.addresses.frame,
    token: f.token,
    tokenProgram: TOKEN_PROGRAM_ID,
    destination,
    relay: f.relay,
    recoveryPublicKey: pub,
    recoverySignature: sig,
  };
  return { input, rpc, f, keyHash, tokenData, keys };
}
test("recovery plan verifies devnet, frame PDA, token authority and PQ proof", async () => {
  const { input } = proofFixture();
  const plan = await createRecoveryPlan(input);
  assert.equal(plan.transactions.length, 8);
  assert.equal(plan.proof.chunks.length, 5);
  assert.equal(
    plan.transactions
      .at(-1)
      .instructions[1].data.subarray(0, 8)
      .toString("hex"),
    disc("recover_vault").toString("hex"),
  );
  assert.throws(
    () =>
      decodeVaultFrame({ owner: DEVNET_PROGRAM_ID, data: Buffer.alloc(209) }),
    /PqFrame/,
  );
});

import { Transaction, SystemProgram } from "@qdayguy/q-day-continuity/web3";
import { sendPlan } from "../src/client.js";
import { base58 } from "../src/devnet.js";

test("relay retries identical signed bytes and validates all batches before sending", async () => {
  const payer = Keypair.generate(),
    relay = payer.publicKey;
  const toPubkey = Keypair.generate().publicKey;
  const batch = (fromPubkey) => ({
    instructions: [
      SystemProgram.transfer({ fromPubkey, toPubkey, lamports: 1 }),
    ],
  });
  const plan = { relay, signers: [], transactions: [batch(relay)] };
  const events = [],
    sends = [];
  const input = {
    plan,
    wallet: {
      publicKey: relay,
      signTransaction(t) {
        t.partialSign(payer);
        return t;
      },
    },
    onProgress: (e) => events.push(e.status),
    connection: {
      getGenesisHash: async () => DEVNET_GENESIS_HASH,
      getLatestBlockhash: async () => ({
        blockhash: String(toPubkey),
        lastValidBlockHeight: 100,
      }),
      sendRawTransaction: async (raw) => {
        sends.push(Buffer.from(raw));
        if (sends.length === 1) throw new Error("timeout");
        return base58(Transaction.from(raw).signature);
      },
      getSignatureStatuses: async () => ({ value: [null] }),
      confirmTransaction: async () => ({ value: { err: null } }),
    },
  };
  await assert.rejects(
    sendPlan({
      ...input,
      plan: {
        ...plan,
        transactions: [batch(relay), batch(Keypair.generate().publicKey)],
      },
    }),
    /missing co-signer/,
  );
  await assert.rejects(
    sendPlan({ ...input, signal: AbortSignal.abort() }),
    /abort/i,
  );
  assert.equal(sends.length, 0);
  const signatures = await sendPlan(input);
  assert.equal(signatures.length, 1);
  assert.equal(sends.length, 2);
  assert.deepEqual(sends[0], sends[1]);
  assert.deepEqual(events, ["signed", "confirmed"]);
});

test("sponsored lock retains only on request and still requires owner signature", async () => {
  const { input, f, tokenData, keys } = proofFixture();
  f.data.writeBigUInt64LE(90n, 40);
  f.data.writeBigUInt64LE(0n, 200);
  f.owner.toBuffer().copy(tokenData, 32);
  const lock = { ...input, signProof: (m) => sign(null, m, keys.privateKey) };
  const ordinary = await createLockPlan(lock);
  assert.equal(ordinary.retainedCache, undefined);
  assert.equal(ordinary.transactions.at(-1).instructions.length, 3);
  const retained = await createLockPlan({ ...lock, retainCache: true });
  assert(retained.retainedCache.equals(retained.cache));
  const final = retained.transactions.at(-1).instructions;
  assert.equal(final.length, 2);
  assert(final[1].keys.some((k) => k.pubkey.equals(f.owner) && k.isSigner));
  assert(
    final[1].keys.some((k) => k.pubkey.equals(retained.cache) && !k.isWritable),
  );
  await assert.rejects(
    createLockPlan({ ...lock, retainCache: true, relay: f.owner }),
    /non-owner/,
  );
  await assert.rejects(
    createLockPlan({ ...lock, retainCache: "yes" }),
    /retention flag/,
  );
});

function warmFixture() {
  const { input, f, keyHash, rpc } = proofFixture();
  const data = Buffer.alloc(20616);
  Buffer.concat([Buffer.from("QDAYKEY3"), keyHash, f.relay.toBuffer()]).copy(
    data,
  );
  const previous = { owner: DEVNET_PROGRAM_ID, executable: false, data };
  rpc.getAccountInfo = async () => previous;
  return {
    input: { ...input, preparedCache: Keypair.generate().publicKey },
    previous,
  };
}
test("warm recovery skips only prep, keeps the full proof and refunds the relay", async () => {
  const { input } = warmFixture();
  const plan = await createRecoveryPlan(input);
  assert.equal(plan.transactions.length, 7);
  assert.equal(plan.signers.length, 0);
  assert.equal(plan.proof.chunks.length, 5);
  assert(
    Buffer.concat(plan.proof.chunks.map((c) => c.bytes)).equals(
      Buffer.concat([input.recoveryPublicKey, input.recoverySignature]),
    ),
  );
  const [, claim, release] = plan.transactions.at(-1).instructions;
  assert(claim.data.equals(disc("recover_vault")));
  assert(claim.keys[6].pubkey.equals(input.preparedCache));
  assert(release.data.equals(disc("release_cache")));
  assert(release.keys[0].pubkey.equals(input.preparedCache));
  assert(release.keys[1].pubkey.equals(input.relay));
  await assert.rejects(
    createRecoveryPlan({ ...input, destination: Keypair.generate().publicKey }),
    /invalid signature/,
  );
  await assert.rejects(
    createRecoveryPlan({ ...input, cacheSigner: Keypair.generate() }),
    /cache options/,
  );
  await assert.rejects(
    createRecoveryPlan({ ...input, retainCache: true }),
    /non-owner/,
  );
});
test("missing, malformed, rotated or wrong-relay caches fail closed", async () => {
  for (const mutate of [
    (a) => (a.executable = true),
    (a) => (a.owner = Keypair.generate().publicKey),
    (a) => (a.data = a.data.subarray(0, 20615)),
    (a) => (a.data[0] ^= 1),
    (a) => (a.data[8] ^= 1),
    (a) => (a.data[40] ^= 1),
  ]) {
    const { input, previous } = warmFixture();
    mutate(previous);
    await assert.rejects(createRecoveryPlan(input), /wrong cache/);
  }
  const { input } = warmFixture();
  input.connection.getAccountInfo = async () => null;
  await assert.rejects(createRecoveryPlan(input), /cache unavailable/);
  const cold = await createRecoveryPlan({ ...input, preparedCache: undefined });
  assert.equal(cold.transactions.length, 8);
  assert(!cold.cache.equals(input.preparedCache));
});
