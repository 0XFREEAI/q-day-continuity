import { createHash, createPublicKey, verify } from "node:crypto";
import {
  ComputeBudgetProgram,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  Keypair,
  PublicKey,
} from "@qdayguy/q-day-continuity/web3";
import { decodePolicy, policyMessage, pqChunks, vaultMessage } from "./pq.js";
export const DEVNET_PROGRAM_ID = new PublicKey(
  "8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn",
);
export const DEVNET_GENESIS_HASH =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
export const TOKEN_2022_PROGRAM_ID = new PublicKey(
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
);
const CACHE_SIZE = 20616,
  sha = (...v) => {
    const h = createHash("sha256");
    v.forEach((x) => h.update(x));
    return h.digest();
  };
const disc = (n) => sha("global:" + n).subarray(0, 8),
  meta = (pubkey, isSigner = false, isWritable = false) => ({
    pubkey,
    isSigner,
    isWritable,
  });
const check = (v, m) => {
  if (!v) throw new Error(m);
};
const pda = (p, ...s) => PublicKey.findProgramAddressSync(s, p)[0];
function u16(n) {
  check(Number.isInteger(n) && n >= 0 && n <= 65535, "invalid u16");
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}
function u32(n) {
  check(Number.isInteger(n) && n > 0 && n <= 800, "chunk must be 1..800 bytes");
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}
function u64(n) {
  check(
    typeof n === "bigint" && n >= 0n && n <= 0xffffffffffffffffn,
    "invalid u64",
  );
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}
function ix(p, n, keys, args = []) {
  return new TransactionInstruction({
    programId: p,
    keys,
    data: Buffer.concat([disc(n), ...args]),
  });
}
export function deriveVaultAddresses({
  owner,
  token,
  relay,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    o = new PublicKey(owner),
    t = new PublicKey(token),
    r = new PublicKey(relay),
    frame = pda(p, Buffer.from("vault4"), o.toBuffer(), t.toBuffer());
  return Object.freeze({
    frame,
    policy: pda(p, Buffer.from("policy"), frame.toBuffer()),
    upload: pda(p, Buffer.from("proof"), frame.toBuffer(), r.toBuffer()),
  });
}
export function decodeVaultFrame(account, programId = DEVNET_PROGRAM_ID) {
  check(
    account && new PublicKey(account.owner).equals(new PublicKey(programId)),
    "wrong program owner",
  );
  const b = Buffer.from(account.data);
  check(
    b.length === 209 &&
      b.subarray(0, 8).equals(sha("account:PqFrame").subarray(0, 8)),
    "invalid PqFrame",
  );
  let i = 8;
  const owner = new PublicKey(b.subarray(i, i + 32));
  i += 32;
  const cutoff = b.readBigUInt64LE(i);
  i += 8;
  const keyHash = Buffer.from(b.subarray(i, (i += 32))),
    domain = Buffer.from(b.subarray(i, (i += 32))),
    state = Buffer.from(b.subarray(i, (i += 32))),
    destination = Buffer.from(b.subarray(i, (i += 32)));
  const recovered = b.readBigUInt64LE(i);
  i += 8;
  const floors = Array.from({ length: 3 }, () => {
    const n = b.readBigUInt64LE(i);
    i += 8;
    return n;
  });
  check(b[i] === 0 || b[i] === 1, "invalid frame boolean");
  return Object.freeze({
    owner,
    cutoff,
    keyHash,
    domain,
    state,
    destination,
    recovered,
    floors: Object.freeze(floors),
    migrated: !!b[i],
  });
}
export function buildBeginUpload({
  frame,
  relay,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    r = new PublicKey(relay),
    upload = pda(p, Buffer.from("proof"), f.toBuffer(), r.toBuffer());
  return {
    upload,
    instruction: ix(p, "begin_upload", [
      meta(f),
      meta(upload, false, true),
      meta(r, true, true),
      meta(SystemProgram.programId),
    ]),
  };
}
export function buildAppend({
  frame,
  relay,
  offset,
  chunk,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    r = new PublicKey(relay),
    b = Buffer.from(chunk),
    upload = pda(p, Buffer.from("proof"), f.toBuffer(), r.toBuffer());
  check(
    b.length > 0 &&
      b.length <= 800 &&
      Number.isInteger(offset) &&
      offset >= 0 &&
      offset + b.length <= 3732,
    "invalid chunk or offset",
  );
  return ix(
    p,
    "append",
    [meta(f), meta(upload, false, true), meta(r, true)],
    [u16(offset), u32(b.length), b],
  );
}
export function buildPrepare({
  frame,
  relay,
  cache,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    r = new PublicKey(relay),
    c = new PublicKey(cache),
    upload = pda(p, Buffer.from("proof"), f.toBuffer(), r.toBuffer());
  return ix(p, "prepare", [
    meta(f),
    meta(upload),
    meta(r, true),
    meta(c, true, true),
  ]);
}
export function buildLock({
  frame,
  owner,
  token,
  tokenProgram,
  relay,
  cache,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    o = new PublicKey(owner),
    t = new PublicKey(token),
    tp = new PublicKey(tokenProgram),
    r = new PublicKey(relay),
    c = new PublicKey(cache),
    upload = pda(p, Buffer.from("proof"), f.toBuffer(), r.toBuffer());
  check(
    tp.equals(TOKEN_PROGRAM_ID) || tp.equals(TOKEN_2022_PROGRAM_ID),
    "unsupported token program",
  );
  return ix(p, "lock_vault", [
    meta(f, false, true),
    meta(o, true, true),
    meta(t, false, true),
    meta(tp),
    meta(upload, false, true),
    meta(r, true, true),
    meta(c),
    meta(SystemProgram.programId),
  ]);
}
export function buildRecover({
  frame,
  token,
  tokenProgram,
  destination,
  relay,
  cache,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    t = new PublicKey(token),
    tp = new PublicKey(tokenProgram),
    d = new PublicKey(destination),
    r = new PublicKey(relay),
    c = new PublicKey(cache),
    upload = pda(p, Buffer.from("proof"), f.toBuffer(), r.toBuffer());
  check(
    tp.equals(TOKEN_PROGRAM_ID) || tp.equals(TOKEN_2022_PROGRAM_ID),
    "unsupported token program",
  );
  return ix(p, "recover_vault", [
    meta(f, false, true),
    meta(d, true, true),
    meta(t, false, true),
    meta(tp),
    meta(upload, false, true),
    meta(r, true, true),
    meta(c),
  ]);
}
export function buildRegister({
  owner,
  token,
  mint,
  payer,
  cutoff,
  keyHash,
  domain,
  deposit = 0n,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    o = new PublicKey(owner),
    t = new PublicKey(token),
    m = new PublicKey(mint),
    r = new PublicKey(payer),
    frame = pda(p, Buffer.from("vault4"), o.toBuffer(), t.toBuffer()),
    k = Buffer.from(keyHash),
    d = Buffer.from(domain);
  check(
    k.length === 32 &&
      d.length === 32 &&
      !k.equals(Buffer.alloc(32)) &&
      !d.equals(Buffer.alloc(32)),
    "invalid registration hashes",
  );
  return {
    frame,
    instruction: ix(
      p,
      "register_vault",
      [
        meta(frame, false, true),
        meta(o, true),
        meta(t),
        meta(m),
        meta(r, true, true),
        meta(SystemProgram.programId),
      ],
      [u64(cutoff), k, d, u64(deposit)],
    ),
  };
}
export function buildBindGuardians({
  frame,
  token,
  owner,
  payer,
  guardians,
  delay,
  programId = DEVNET_PROGRAM_ID,
}) {
  const p = new PublicKey(programId),
    f = new PublicKey(frame),
    t = new PublicKey(token),
    o = new PublicKey(owner),
    r = new PublicKey(payer),
    g = guardians?.map((x) => Buffer.from(x));
  check(
    g?.length === 3 && g.every((x) => x.length === 32),
    "three 32-byte guardian fingerprints required",
  );
  check(
    delay >= 32n && delay <= 10000000n && g.every((k) => k.some(Boolean)),
    "invalid guardian configuration",
  );
  check(
    new Set(g.map((x) => x.toString("hex"))).size === 3,
    "guardian fingerprints must be unique",
  );
  const policy = pda(p, Buffer.from("policy"), f.toBuffer());
  return {
    policy,
    instruction: ix(
      p,
      "bind_guardians",
      [
        meta(f, false, true),
        meta(t),
        meta(o, true),
        meta(policy, false, true),
        meta(r, true, true),
        meta(SystemProgram.programId),
      ],
      [...g, u64(delay)],
    ),
  };
}
const actions = ["rotate", "guardian", "veto", "accept", "exit-vote"];
const zero = Buffer.alloc(32);
const pk = (x) => new PublicKey(x);
const budget = (units) => ComputeBudgetProgram.setComputeUnitLimit({ units });
const tx = (...instructions) => new Transaction().add(...instructions);
const program = new PublicKey(DEVNET_PROGRAM_ID.toBytes());
async function network(connection) {
  check(
    (await connection.getGenesisHash()) === DEVNET_GENESIS_HASH,
    "devnet required",
  );
}
export async function readVault({
  connection,
  frame,
  token,
  relay,
  programId = program,
}) {
  check(pk(programId).equals(program), "unexpected program");
  await network(connection);
  const f = pk(frame),
    t = pk(token),
    r = pk(relay);
  const policy = pda(program, Buffer.from("policy"), f.toBuffer());
  const upload = buildBeginUpload({ frame: f, relay: r }).upload;
  const {
    context,
    value: [fa, ta, pa, ua],
  } = await connection.getMultipleAccountsInfoAndContext(
    [f, t, policy, upload],
    "confirmed",
  );
  const record = decodeVaultFrame(fa);
  check(
    !fa.executable &&
      deriveVaultAddresses({
        owner: record.owner,
        token: t,
        relay: r,
      }).frame.equals(f),
    "frame PDA mismatch",
  );
  check(
    record.floors[2] <= 1n && record.migrated === record.recovered > 0n,
    "inconsistent frame",
  );
  if (pa)
    check(!pa.executable && pa.owner.equals(program), "wrong policy owner");
  const config = pa ? decodePolicy(pa.data) : null;
  let prefix = null;
  if (ua) {
    const b = Buffer.from(ua.data);
    check(
      !ua.executable &&
        ua.owner.equals(program) &&
        b.length === 3744 &&
        b.subarray(0, 8).equals(sha("account:Upload").subarray(0, 8)) &&
        b.readUInt32LE(8) <= 3732,
      "invalid upload",
    );
    prefix = b.subarray(12, 12 + b.readUInt32LE(8));
  }
  return {
    record,
    config,
    frame: f,
    policy,
    upload,
    prefix,
    token: t,
    tokenAccount: ta,
    relay: r,
    slot: BigInt(context.slot),
  };
}
export function buildCancel({ frame, relay }) {
  const { upload } = buildBeginUpload({ frame, relay });
  return ix(program, "cancel_upload", [
    meta(pk(frame)),
    meta(upload, false, true),
    meta(pk(relay), true, true),
  ]);
}
export async function createEnrollmentPlan(input) {
  const {
    connection,
    owner,
    token,
    mint,
    relay,
    cutoff,
    keyHash,
    deposit = 0n,
    guardians,
    delay,
    position,
  } = input;
  const r = pk(relay),
    o = pk(owner),
    t = pk(token),
    m = pk(mint);
  await network(connection);
  const { frame, instruction } = buildRegister({
    owner: o,
    token: t,
    mint: m,
    payer: r,
    cutoff,
    keyHash,
    domain: sha(DEVNET_GENESIS_HASH),
    deposit,
  });
  const {
    context,
    value: [existing, account, mintInfo],
  } = await connection.getMultipleAccountsInfoAndContext(
    [frame, t, m],
    "confirmed",
  );
  check(
    !existing && BigInt(context.slot) < cutoff,
    "existing vault or expired cutoff",
  );
  check(
    account &&
      mintInfo &&
      account.owner.equals(mintInfo.owner) &&
      [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((x) =>
        x.equals(account.owner),
      ),
    "token program mismatch",
  );
  const b = account.data;
  check(
    b.length >= 165 &&
      b[108] === 1 &&
      b.subarray(0, 32).equals(m.toBuffer()) &&
      b.subarray(32, 64).equals(o.toBuffer()) &&
      b.readBigUInt64LE(64) > 0n,
    "invalid token",
  );
  if (position) instruction.keys.push(meta(pk(position)));
  const batch = tx(instruction);
  if (guardians) {
    check(
      guardians.every((g) => !Buffer.from(g).equals(keyHash)),
      "guardian matches primary",
    );
    batch.add(
      buildBindGuardians({
        frame,
        owner: o,
        token: t,
        payer: r,
        guardians,
        delay,
      }).instruction,
    );
  } else check(delay === undefined, "guardian list required");
  return { frame, relay: r, transactions: [batch], signers: [] };
}
export async function createVaultPlan(input) {
  const {
    connection,
    action,
    recoveryPublicKey,
    signProof,
    recoverySignature,
  } = input;
  const publicKey = Buffer.from(recoveryPublicKey);
  check(publicKey.length === 1312, "invalid public key");
  const signer = sha(publicKey);
  const {
    frame,
    relay,
    token,
    record,
    config,
    policy,
    upload,
    prefix,
    tokenAccount,
    slot,
  } = await readVault(input);
  const lock = action === "lock",
    exit = action === "exit",
    claim = exit || action === "recover";
  const retain = input.retainCache === true;
  const reuse = input.preparedCache !== undefined;
  check(
    input.retainCache === undefined || typeof input.retainCache === "boolean",
    "invalid retention flag",
  );
  // Only a non-owner relay can reclaim the rent as part of recovery.
  check(
    !retain || (lock && !record.owner.equals(relay)),
    "retention needs a non-owner lock relay",
  );
  check(
    !reuse || (action === "recover" && input.cacheSigner === undefined),
    "invalid cache options",
  );
  const id = actions.indexOf(action);
  check(lock || claim || id >= 0, "invalid action");
  check(
    record.recovered === 0n && record.floors[2] === (lock ? 0n : 1n),
    "invalid vault phase",
  );
  const destination = claim ? pk(input.destination) : null;
  const target = claim
    ? destination.toBuffer()
    : lock || id === 2
      ? zero
      : Buffer.from(input.candidate);
  check(target.length === 32, "invalid target");
  if (lock) check(slot < record.cutoff, "lock cutoff passed");
  if (claim) {
    check(
      !record.owner.equals(destination) &&
        !frame.equals(destination) &&
        !record.owner.equals(relay) &&
        PublicKey.isOnCurve(target),
      "invalid destination or relay",
    );
    if (exit)
      check(
        slot <= record.cutoff &&
          config?.exit &&
          config.ready > 0n &&
          slot >= config.ready &&
          config.proposed.equals(target),
        "exit not ready",
      );
    else check(slot > record.cutoff, "recovery cutoff not passed");
  }
  let expected = record.keyHash,
    counter = 0n;
  if (id >= 0) {
    check(config, "guardian policy required");
    if (id !== 2)
      check(
        !target.equals(zero) &&
          !target.equals(record.keyHash) &&
          !config.guardians.some((g) => g.equals(target)),
        "invalid candidate",
      );
    if (id === 1 || id === 4) {
      const i = config.guardians.findIndex((g) => g.equals(signer));
      check(i >= 0, "unknown guardian");
      check(
        !config.votes[i].equals(target) || config.exitVotes[i] !== (id === 4),
        "duplicate vote",
      );
      counter = config.counters[i];
      expected = config.guardians[i];
    }
    if (id === 3) {
      check(
        !config.exit && config.proposed.equals(target) && slot >= config.ready,
        "replacement not ready",
      );
      expected = target;
    }
  }
  check(signer.equals(expected), "unauthorized recovery key");
  if (lock || claim) {
    const a = tokenAccount,
      b = a?.data;
    check(
      b?.length >= 165 &&
        b[108] === 1 &&
        [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((x) =>
          x.equals(a.owner),
        ) &&
        (!input.tokenProgram || a.owner.equals(pk(input.tokenProgram))) &&
        [72, 109, 129].every((i) => b.readUInt32LE(i) === 0),
      "invalid token account",
    );
    check(
      b.subarray(32, 64).equals((lock ? record.owner : frame).toBuffer()) &&
        b.readBigUInt64LE(64) >= record.floors[1],
      "asset drift",
    );
    check(
      sha(
        "qday/vault/assets/v4",
        token.toBuffer(),
        a.owner.toBuffer(),
        b.subarray(0, 32),
        u64(record.floors[1]),
        u64(record.floors[0]),
      ).equals(record.state),
      "asset commitment mismatch",
    );
  }
  const fields = {
    program: program.toBuffer(),
    frame: frame.toBuffer(),
    owner: record.owner.toBuffer(),
    domain: record.domain,
    cutoff: record.cutoff,
    keyHash: record.keyHash,
    state: record.state,
    destination: target,
  };
  const message =
    id >= 0 || exit
      ? policyMessage(action, fields, counter)
      : vaultMessage(action, fields);
  const signature = Buffer.from(
    signProof ? await signProof(Buffer.from(message)) : recoverySignature,
  );
  const chunks = pqChunks(publicKey, signature);
  const key = createPublicKey({
    format: "der",
    type: "spki",
    key: Buffer.concat([
      Buffer.from("30820532300b06096086480165030403110382052100", "hex"),
      publicKey,
    ]),
  });
  check(verify(null, message, key, signature), "invalid signature");
  const bytes = Buffer.concat([publicKey, signature]),
    transactions = [];
  if (prefix === null)
    transactions.push(tx(buildBeginUpload({ frame, relay }).instruction));
  else
    check(
      prefix.equals(bytes.subarray(0, prefix.length)),
      "different proof in upload, cancel or resume with original signature",
    );
  for (let offset = prefix?.length ?? 0; offset < bytes.length; offset += 800)
    transactions.push(
      tx(
        buildAppend({
          frame,
          relay,
          offset,
          chunk: bytes.subarray(offset, offset + 800),
        }),
      ),
    );
  // Never substitute an untrusted address for a new account signer.
  const cache = reuse ? null : (input.cacheSigner ?? Keypair.generate());
  const c = reuse ? pk(input.preparedCache) : cache.publicKey;
  const previous = await connection.getAccountInfo(c, "confirmed");
  check(!reuse || previous, "prepared cache unavailable");
  if (previous) {
    check(
      !previous.executable &&
        previous.owner.equals(program) &&
        previous.data.length === CACHE_SIZE &&
        previous.data
          .subarray(0, 72)
          .equals(
            Buffer.concat([Buffer.from("QDAYKEY3"), signer, relay.toBuffer()]),
          ),
      "wrong cache",
    );
  } else {
    const rent = await connection.getMinimumBalanceForRentExemption(CACHE_SIZE);
    transactions.push(
      tx(
        budget(1350000),
        SystemProgram.createAccount({
          fromPubkey: relay,
          newAccountPubkey: c,
          lamports: rent,
          space: CACHE_SIZE,
          programId: program,
        }),
        buildPrepare({ frame, relay, cache: c }),
      ),
    );
  }
  const common = {
    frame,
    token,
    tokenProgram: tokenAccount?.owner,
    relay,
    cache: c,
  };
  const final = lock
    ? buildLock({ ...common, owner: record.owner })
    : claim
      ? buildRecover({ ...common, destination })
      : ix(
          program,
          "key_action",
          [
            meta(frame, false, true),
            meta(policy, false, true),
            meta(upload, false, true),
            meta(relay, true, true),
            meta(c),
          ],
          [Buffer.of(id), target],
        );
  if (exit) final.keys.push(meta(policy));
  transactions.push(
    retain
      ? tx(budget(500000), final)
      : tx(budget(500000), final, buildRelease({ cache: c, relay })),
  );
  return {
    frame,
    relay,
    upload,
    cache: c,
    ...(retain ? { retainedCache: c } : {}),
    transactions,
    signers: previous ? [] : [cache],
    proof: { message, chunks },
  };
}
export function buildRelease({ cache, relay }) {
  return ix(program, "release_cache", [
    meta(pk(cache), false, true),
    meta(pk(relay), true, true),
  ]);
}
export const createRecoveryPlan = (input) =>
  createVaultPlan({ ...input, action: "recover" });
export const createLockPlan = (input) =>
  createVaultPlan({ ...input, action: "lock" });

export async function sendPlan({
  connection,
  wallet,
  plan,
  signers = [],
  signal,
  onProgress,
  commitment = "confirmed",
}) {
  check(
    wallet?.publicKey?.equals(plan.relay) &&
      typeof wallet.signTransaction === "function",
    "relay wallet required",
  );
  check(["confirmed", "finalized"].includes(commitment), "invalid commitment");
  await network(connection);
  const signatures = [];
  const available = [...plan.signers, ...signers];
  const batches = plan.transactions.map((source) => {
    check(
      source.instructions.every((i) =>
        [program, SystemProgram.programId, ComputeBudgetProgram.programId].some(
          (p) => p.equals(i.programId),
        ),
      ),
      "unexpected program",
    );
    const required = source.instructions.flatMap((i) =>
      i.keys.filter((k) => k.isSigner).map((k) => String(k.pubkey)),
    );
    const extra = [...new Set(required)]
      .filter((k) => k !== String(plan.relay))
      .map((k) => available.find((s) => String(s.publicKey) === k));
    check(extra.every(Boolean), "missing co-signer");
    return { instructions: source.instructions, extra };
  });
  for (const { instructions, extra } of batches) {
    signal?.throwIfAborted();
    const latest = await connection.getLatestBlockhash(commitment);
    let transaction = new Transaction({ feePayer: plan.relay, ...latest }).add(
      ...instructions,
    );
    const original = transaction.serializeMessage();
    for (const signer of [...extra, wallet]) {
      if (signer.signTransaction)
        transaction = await signer.signTransaction(transaction);
      else transaction.partialSign(signer);
      check(
        original.equals(transaction.serializeMessage()),
        "signer changed transaction",
      );
    }
    const raw = transaction.serialize();
    const signature = base58(transaction.signature);
    const detail = { index: signatures.length, signature, ...latest };
    await onProgress?.({ ...detail, status: "signed" });
    signal?.throwIfAborted();
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const sent = await connection.sendRawTransaction(raw, {
            preflightCommitment: commitment,
            maxRetries: 4,
          });
          check(sent === signature, "unexpected signature");
          break;
        } catch (err) {
          if (attempt || err.logs) throw err;
          if ((await connection.getSignatureStatuses([signature])).value[0])
            break;
        }
      }
      const result = await connection.confirmTransaction(
        { ...latest, signature },
        commitment,
      );
      check(
        !result.value.err,
        "transaction failure " + JSON.stringify(result.value.err),
      );
    } catch (cause) {
      throw Object.assign(
        new Error("Reconcile " + signature + " before rebuilding", { cause }),
        { ...detail, confirmed: signatures },
      );
    }
    signatures.push(signature);
    await onProgress?.({ ...detail, status: commitment });
  }
  return Object.freeze(signatures);
}
async function execute(input, plan) {
  const signatures = await sendPlan({ ...input, plan });
  return {
    frame: String(plan.frame),
    ...(plan.retainedCache
      ? { retainedCache: String(plan.retainedCache) }
      : {}),
    signatures,
    signature: signatures.at(-1),
  };
}
export const enrollVault = async (input) =>
  execute(input, await createEnrollmentPlan(input));
export const lockVault = async (input) =>
  execute(input, await createLockPlan(input));
export const recoverVault = async (input) =>
  execute(input, await createRecoveryPlan(input));
export const applyPolicy = async (input) => {
  check(
    actions.includes(input.action) || input.action === "exit",
    "policy action required",
  );
  return execute(input, await createVaultPlan(input));
};
import { base58 } from "./devnet.js";
