import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import {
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
const original = Keypair.generate(),
  next = Keypair.generate(),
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
    lamports: 2000000,
  }),
  await allocate(mint, 82),
  instruction([[mint, true]], Buffer.of(20, 0), relay.toBuffer(), Buffer.of(0)),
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
console.log(
  "setup",
  await sendAndConfirmTransaction(connection, setup, [fee, mintKey, tokenKey], {
    commitment: "confirmed",
  }),
);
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
const primary = key(),
  candidate = key(),
  replacement = key(),
  guards = [key(), key(), key()];
const { frame } = sdk.deriveVaultAddresses({ owner, token, relay });
const base = { connection, wallet, relay, frame, token, tokenProgram };
const early = process.argv.includes("--exit");
const cutoff = BigInt(await connection.getSlot()) + (early ? 1800n : 400n);
console.log("frame", String(frame), "cutoff", String(cutoff));
console.log(
  "register",
  (
    await sdk.enrollVault({
      ...base,
      owner,
      mint,
      signers: [original],
      cutoff,
      keyHash: primary.keyHash,
      deposit: 1000000n,
      guardians: guards.map((k) => k.keyHash),
      delay: 32n,
    })
  ).signature,
);
const initial = await sdk.createLockPlan({ ...base, ...primary });
await sdk.sendPlan({
  ...base,
  plan: { ...initial, transactions: initial.transactions.slice(0, 3) },
});
assert.equal((await sdk.readVault(base)).prefix.length, 1600);
await assert.rejects(
  sdk.createLockPlan({ ...base, ...primary }),
  /different proof/,
);
const recoverySignature = Buffer.concat(
  initial.proof.chunks.map((c) => c.bytes),
).subarray(1312);
const lock = (
  await sdk.lockVault({
    ...base,
    recoveryPublicKey: primary.recoveryPublicKey,
    recoverySignature,
    signers: [original],
  })
).signature;
console.log("resumed lock", lock);
const act = async (action, k, target) => {
  const result = await sdk.applyPolicy({
    ...base,
    ...k,
    action,
    candidate: target?.keyHash,
  });
  console.log(action, result.signature);
};
const destination = next.publicKey;
if (early) {
  for (const guard of guards.slice(0, 2))
    await act("exit-vote", guard, { keyHash: destination.toBuffer() });
  const { config } = await sdk.readVault(base);
  assert.ok(config.exit && config.ready > 0n);
  while (BigInt(await connection.getSlot()) < config.ready) await wait(1500);
} else {
  await act("rotate", primary, candidate);
  await act("veto", primary);
  await act("rotate", primary, candidate);
  await act("accept", candidate, candidate);
  await act("guardian", guards[0], replacement);
  await act("guardian", guards[1], replacement);
  const { config } = await sdk.readVault(base);
  assert.ok(config.ready > 0n);
  while (BigInt(await connection.getSlot()) < config.ready) await wait(900);
  await act("accept", replacement, replacement);

  while (BigInt(await connection.getSlot()) <= cutoff) await wait(1000);
}
const claimInput = {
  ...base,
  ...(early ? primary : replacement),
  destination,
  signers: [next],
};
const claim = (
  early
    ? await sdk.applyPolicy({ ...claimInput, action: "exit" })
    : await sdk.recoverVault(claimInput)
).signature;
console.log("claim", claim);
const after = await sdk.readVault(base);
assert.ok(
  after.record.migrated &&
    (early
      ? after.record.recovered <= cutoff
      : after.record.recovered > cutoff) &&
    after.prefix === null,
);
assert.equal(await connection.getBalance(destination), 1000000);
await assert.rejects(sdk.createRecoveryPlan(claimInput), /phase/);
for (let i = 0; i < 60; i++) {
  if (
    (await connection.getSignatureStatuses([claim])).value[0]
      ?.confirmationStatus === "finalized"
  )
    break;
  await wait(1000);
}
// Only retry reads. Replaying the workflow would create another vault.
let receipt;
for (let attempt = 0; ; attempt++) {
  try {
    receipt = await verifyDevnetRecovery(web3, { lock, claim });
    break;
  } catch (error) {
    if (attempt >= 3 || error.message !== "Devnet HTTP 429") throw error;
    await wait(5000 * (attempt + 1));
  }
}
assert.equal(receipt.rawAmount, "100");
assert.equal(receipt.lamports, 1000000);
assert.equal(receipt.original, String(owner));
assert.equal(receipt.destination, String(destination));
for (const id of [lock, claim]) {
  const result = await connection.confirmTransaction(id, "finalized");
  assert.equal(result.value.err, null);
}
console.log(JSON.stringify(receipt));
