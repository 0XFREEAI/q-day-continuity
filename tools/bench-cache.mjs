import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@qdayguy/q-day-continuity/web3";
import * as sdk from "@qdayguy/q-day-continuity/client";
import { verifyDevnetRecovery } from "@qdayguy/q-day-continuity/devnet";
import * as web3 from "@qdayguy/q-day-continuity/web3";

let nextRead = 0;
const connection = new Connection("https://api.devnet.solana.com", {
  commitment: "confirmed",
  disableRetryOnRateLimit: true,
  fetch: async (url, options) => {
    for (let i = 0; ; i++) {
      const start = Math.max(Date.now(), nextRead);
      nextRead = start + 440;
      await wait(start - Date.now());
      const result = await fetch(url, options);
      if (result.status !== 429 || i >= 5) return result;
      await result.body?.cancel();
      await wait(5000 * (i + 1));
    }
  },
});
assert.equal(await connection.getGenesisHash(), sdk.DEVNET_GENESIS_HASH);
const fee = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER, "utf8")),
  ),
);
const relay = fee.publicKey;
assert.equal(String(relay), process.env.QDAY_DEVNET_PAYER_ADDRESS);
assert.ok((await connection.getBalance(relay)) > 300000000);
const wallet = {
  publicKey: relay,
  async signTransaction(t) {
    t.partialSign(fee);
    return t;
  },
};
function key() {
  const k = generateKeyPairSync("ml-dsa-44");
  const recoveryPublicKey = k.publicKey
    .export({ format: "der", type: "spki" })
    .subarray(-1312);
  return {
    recoveryPublicKey,
    keyHash: createHash("sha256").update(recoveryPublicKey).digest(),
    signProof: (m) => sign(null, m, k.privateKey),
  };
}

const primary = key();
const cacheRent = await connection.getMinimumBalanceForRentExemption(20616);
const runs = [];
// Match the browser fee schedule. Both arms use the same ML-DSA key and
// sponsored lock relay, with distinct vault PDAs and signed messages.
async function send(plan, signers = []) {
  for (const t of plan.transactions) {
    const hasLimit = t.instructions.some(
      (ix) =>
        ix.programId.equals(ComputeBudgetProgram.programId) && ix.data[0] === 2,
    );
    if (!hasLimit)
      t.instructions.unshift(
        ComputeBudgetProgram.setComputeUnitLimit({ units: 300000 }),
      );
    t.instructions.unshift(
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }),
    );
  }
  return sdk.sendPlan({
    connection,
    wallet,
    plan,
    signers,
    onProgress: (e) => {
      if (e.status === "confirmed") console.log("confirmed", e.signature);
    },
  });
}
async function enroll(retainCache) {
  const original = Keypair.generate(),
    owner = original.publicKey;
  const tokenProgram = sdk.TOKEN_PROGRAM_ID;
  const mintKey = Keypair.generate(),
    tokenKey = Keypair.generate(),
    mint = mintKey.publicKey,
    token = tokenKey.publicKey;
  const allocate = async (key, space) =>
    SystemProgram.createAccount({
      fromPubkey: relay,
      newAccountPubkey: key,
      space,
      programId: tokenProgram,
      lamports: await connection.getMinimumBalanceForRentExemption(space),
    });
  const instruction = (keys, ...data) =>
    new TransactionInstruction({
      programId: tokenProgram,
      keys: keys.map(([pubkey, isWritable = false, isSigner = false]) => ({
        pubkey,
        isWritable,
        isSigner,
      })),
      data: Buffer.concat(data),
    });
  const setup = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: relay,
      toPubkey: owner,
      lamports:
        1000000 + (await connection.getMinimumBalanceForRentExemption(0)),
    }),
    await allocate(mint, 82),
    instruction(
      [[mint, true]],
      Buffer.of(20, 0),
      relay.toBuffer(),
      Buffer.of(0),
    ),
    await allocate(token, 165),
    instruction([[token, true], [mint]], Buffer.of(18), owner.toBuffer()),
    instruction(
      [
        [mint, true],
        [token, true],
        [relay, false, true],
      ],
      Buffer.of(7, 100, 0, 0, 0, 0, 0, 0, 0),
    ),
  );

  const setupId = await sendAndConfirmTransaction(
    connection,
    setup,
    [fee, mintKey, tokenKey],
    { commitment: "confirmed" },
  );
  const { frame } = sdk.deriveVaultAddresses({ owner, token, relay });
  const base = { connection, wallet, frame, token, relay, tokenProgram };
  const cutoff = BigInt(await connection.getSlot()) + 270n;
  const registration = await sdk.enrollVault({
    ...base,
    owner,
    mint,
    signers: [original],
    cutoff,
    keyHash: primary.keyHash,
    deposit: 1000000n,
  });
  const plan = await sdk.createLockPlan({ ...base, ...primary, retainCache });
  console.log(
    "lock",
    String(frame),
    "cache",
    String(plan.cache),
    "retained",
    retainCache,
  );
  const lock = await send(plan, [original]);
  assert.equal(
    await connection.getBalance(plan.cache),
    retainCache ? cacheRent : 0,
  );
  // Return the disposable owner's unused rent before the recovery window.
  const remainder = await connection.getBalance(owner);
  if (remainder)
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: owner,
          toPubkey: relay,
          lamports: remainder,
        }),
      ),
      [fee, original],
      { commitment: "confirmed" },
    );
  return {
    base,
    owner,
    setupId,
    register: registration.signature,
    cutoff,
    lock,
    preparedCache: plan.retainedCache,
  };
}
async function recover(run) {
  while (BigInt(await connection.getSlot()) <= run.cutoff) await wait(1000);
  const input = {
    ...run.base,
    ...primary,
    destination: relay,
    preparedCache: run.preparedCache,
  };
  const plan = await sdk.createRecoveryPlan(input);
  assert.equal(plan.transactions.length, run.preparedCache ? 7 : 8);
  if (run.preparedCache) assert(plan.cache.equals(run.preparedCache));
  run.claim = await send(plan);
  assert.equal(await connection.getBalance(plan.cache), 0);
  const after = await sdk.readVault(run.base);
  assert(
    after.record.migrated &&
      after.record.recovered > run.cutoff &&
      after.prefix === null,
  );
  await assert.rejects(sdk.createRecoveryPlan(input), /phase/);
}
for (const warm of [false, true]) runs.push(await enroll(warm));
for (const run of runs) await recover(run);
for (const run of runs) {
  const ids = { lock: run.lock.at(-1), claim: run.claim.at(-1) };
  for (let i = 0; i < 60; i++) {
    if (
      (await connection.getSignatureStatuses([ids.claim])).value[0]
        ?.confirmationStatus === "finalized"
    )
      break;
    await wait(1000);
  }
  const receipt = await verifyDevnetRecovery(web3, ids);
  assert.equal(receipt.lamports, 1000000);
  assert.equal(receipt.rawAmount, "100");
  assert.equal(receipt.original, String(run.owner));
  assert.equal(receipt.destination, String(relay));
  console.log(
    "RESULT",
    JSON.stringify({
      receipt,
      cacheRent,
      retained: !!run.preparedCache,
      lock: run.lock,
      claim: run.claim,
    }),
  );
}
