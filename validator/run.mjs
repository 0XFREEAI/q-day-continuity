import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction,
  sendAndConfirmTransaction } from "@solana/web3.js";
import { qidFor, stateCommitment } from "../src/index.js";

const rpc = new Connection("http://127.0.0.1:18899", "confirmed");
const programId = new PublicKey("HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
const hash = data => createHash("sha256").update(data).digest();
const disc = name => hash(name).subarray(0, 8);
const owner = Keypair.generate();
const key = Keypair.generate();
const digest = hash("solana-qid-v1:solana:" + owner.publicKey);
assert.equal(qidFor("solana", owner.publicKey.toBase58()), "qid_" + digest.toString("hex").slice(0,48));
const [frame, bump] = PublicKey.findProgramAddressSync([Buffer.from("qday"), digest], programId);
const state = Buffer.from(stateCommitment({lamports: 17}), "hex");
const meta = (pubkey, isSigner = false, isWritable = false) => ({pubkey,isSigner,isWritable});
const account = () => rpc.getAccountInfo(frame);
const send = (name, keys, args, signers = []) => sendAndConfirmTransaction(rpc,
  new Transaction().add(new TransactionInstruction({programId,keys,
    data: Buffer.concat([disc("global:" + name), ...args])})), [owner,...signers],
  {commitment:"confirmed",preflightCommitment:"confirmed"});
const airdrop = await rpc.requestAirdrop(owner.publicKey, 1_000_000_000);
await rpc.confirmTransaction(airdrop,"confirmed");
const cutoff = await rpc.getSlot() + 12;
function init(keys, slot = cutoff) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(slot));
  return send("initialize_freeze_frame",
    [meta(frame,false,true),meta(owner.publicKey,true,true),meta(SystemProgram.programId)],
    [digest,bytes,state,Buffer.from([keys.length,0,0,0]),...keys.map(k=>k.publicKey.toBuffer())]);
}
const recover = (target, signer = key, commitment = state, scheme = 0) =>
  send("recover_identity",[meta(frame,false,true),meta(signer.publicKey,true)],
    [Buffer.from([scheme]),target,commitment,Buffer.alloc(4)], signer === owner ? [] : [signer]);
await assert.rejects(init([key],0), /InvalidCutoff/);
for (const keys of [[],[owner],[key,key]]) await assert.rejects(init(keys), /InvalidKeySet/);
assert.equal(await account(),null);
await init([key]);
const original = (await account()).data;
assert.equal(original[10],bump);
assert.equal(original[11],0);
assert.deepEqual(original.subarray(12,44),digest);
await assert.rejects(init([key],cutoff+100), /already in use/i);
const targets = [hash("A"),hash("B")];
await assert.rejects(recover(targets[0]), /CutoffNotReached/);
while (await rpc.getSlot() <= cutoff+1) await delay(300);
await assert.rejects(recover(targets[0],owner), /UnknownRecoveryKey/);
await assert.rejects(recover(targets[0],key,hash("wrong")), /StateCommitmentMismatch/);
await assert.rejects(recover(targets[0],key,state,2), /UnsupportedScheme/);
assert.deepEqual((await account()).data,original);
if (process.argv.includes("--locked")) {
  await assert.rejects(recover(targets[0]), /VerifierUnavailable/);
  assert.deepEqual((await account()).data,original);
  console.log("Default SBF rejects classical recovery and preserves the frame");
} else {
  const results = await Promise.allSettled(targets.map(t=>recover(t)));
  const winner = results.findIndex(r=>r.status==="fulfilled");
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1,JSON.stringify(results));
  const final = (await account()).data;
  assert.equal(final[11],1);
  assert.deepEqual(final.subarray(52,84),state);
  assert.ok(final.readBigUInt64LE(121)>BigInt(cutoff));
  assert.deepEqual(final.subarray(132,164),targets[winner]);
  await assert.rejects(recover(hash("retry")), /AlreadyRecovered/);
  assert.deepEqual((await account()).data,final);
  console.log("Local SBF passed initialization, cutoff, signer, commitment, race and replay checks");
}
