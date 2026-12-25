import { progress } from "./challenge.js";
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
} from "@qdayguy/q-day-continuity/web3";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  checkPreview,
  withBudget,
  checkedSign,
  eligible,
  incompatibility,
} from "./wallet.js";
import { getWallets } from "@wallet-standard/app";
import * as sdk from "@qdayguy/q-day-continuity/client";
import { seal, unseal, derive, account } from "./backup.js";
const $ = (id) => document.getElementById(id),
  registry = getWallets();
const wait = (n) => new Promise((resolve) => setTimeout(resolve, n));
let nextRequest = 0;
const rpc = new Connection("https://api.devnet.solana.com", {
  commitment: "confirmed",
  disableRetryOnRateLimit: true,
  fetch: async (url, opts) => {
    for (let i = 0; ; i++) {
      const now = Date.now(),
        start = Math.max(now, nextRequest);
      nextRequest = start + 500;
      await wait(start - now);
      const result = await fetch(url, opts);
      if (result.status !== 429 || i >= 4) return result;
      await result.body?.cancel();
      await wait(4000 * (i + 1));
    }
  },
});
const check = (x, m) => {
  if (!x) throw Error(m);
};
async function network() {
  check(
    (await rpc.getGenesisHash()) === sdk.DEVNET_GENESIS_HASH,
    "Wrong cluster. Devnet required.",
  );
}
const url = (kind, id) =>
  "https://explorer.solana.com/" + kind + "/" + id + "?cluster=devnet";
function link(kind, id, text) {
  const a = document.createElement("a");
  a.target = "_blank";
  a.rel = "noreferrer";
  a.href = url(kind, id);
  a.textContent = text;
  return a;
}
function status(s, error = false) {
  $("feedback").textContent = s;
  $("feedback").dataset.error = String(error);
}
let pending = false,
  providers = [],
  session,
  vault,
  action,
  expected,
  off;
const sol = (n) => Number(n) / 1e9 + " SOL";
function history(id, label) {
  $("activity").hidden = false;
  $("history").prepend(link("tx", id, label + " · " + id.slice(0, 10) + " ↗"));
}
// HTTP confirmation avoids opening a second RPC connection and checks blockhash expiry.
async function confirm({ signature, lastValidBlockHeight }, commitment) {
  for (let i = 0; i < 80; i++) {
    const state = (
      await rpc.getSignatureStatuses([signature], {
        searchTransactionHistory: i > 16,
      })
    ).value[0];
    if (
      state?.err ||
      state?.confirmationStatus === "finalized" ||
      (commitment === "confirmed" && state?.confirmationStatus === "confirmed")
    )
      return { value: { err: state.err } };
    if (
      i % 8 === 7 &&
      (await rpc.getBlockHeight("confirmed")) > lastValidBlockHeight &&
      !state
    )
      break;
    await wait(1100);
  }
  throw Error(
    "Confirmation uncertain. Check the transaction in Explorer before retrying.",
  );
}
rpc.confirmTransaction = confirm;
function discover() {
  if (session) return;
  const previous = providers[Number($("provider").value)];
  providers = registry
    .get()
    .filter((w) => w.chains.some((c) => c.startsWith("solana:")));
  const options = providers.map((w, i) => {
    const reason = incompatibility(w);
    const opt = new Option(w.name + (reason ? " - " + reason : ""), i);
    opt.disabled = !!reason;
    return opt;
  });
  $("provider").replaceChildren(
    ...(options.length ? options : [new Option("No devnet wallet found", "")]),
  );
  const active = providers.indexOf(previous);
  $("provider").selectedIndex =
    active >= 0 && !options[active].disabled
      ? active
      : Math.max(
          0,
          options.findIndex((o) => !o.disabled),
        );
}
function walletNotice() {
  $("phantomNote").hidden = session?.w.name !== "Phantom";
  $("jupiterNote").hidden = !/^jupiter( wallet)?$/i.test(session?.w.name || "");
  $("signingCheck").open = !$("jupiterNote").hidden;
  $("preflight").textContent = session
    ? session.w.name +
      " advertises devnet support. Check the wallet network and cancel any flagged request."
    : "";
}
let sponsor, warm;
function retained(v, s) {
  return account(v.seed, "retained/v1/" + s.a.address);
}
function ensurePair(owner, other) {
  guard(owner);
  check(
    sponsor === other &&
      !incompatibility(other.w) &&
      other.w.accounts.some(
        (a) => a.address === other.a.address && eligible(a),
      ),
    "Recovery wallet changed. Select it again.",
  );
}
async function chooseRelay() {
  const owner = session,
    w = providers[Number($("relayWallet").value)];
  check(
    w && w !== owner.w && !incompatibility(w),
    "Select a separate devnet wallet.",
  );
  const { accounts } = await w.features["standard:connect"].connect();
  guard(owner);
  const a = accounts.find(eligible);
  check(
    a &&
      a.address !== owner.a.address &&
      String(new PublicKey(a.publicKey)) === a.address,
    "Select a different devnet account.",
  );
  sponsor = { w, a, publicKey: new PublicKey(a.publicKey) };
  await refresh();
}
function close() {
  sponsor = warm = null;
  progress();
  for (const id of ["g0", "g1", "g2", "candidate"]) $(id).value = "";
  $("livePolicy").hidden = $("roster").hidden = true;
  $("prepare").hidden = false;
  vault?.seed.fill(0);
  vault = null;
  action = null;
  expected = null;
  $("summary").replaceChildren();
  walletNotice();
  $("phrase").value = "";
  $("file").value = "";
  $("commands").hidden = true;
  $("history").replaceChildren();
  $("activity").hidden = true;
}
function clear() {
  off?.();
  off = null;
  session = null;
  close();
  $("connect").textContent = "Connect wallet";
  $("session").hidden = true;
  $("identity").textContent = "Connect a funded Solana devnet account.";
  $("provider").disabled = false;
  discover();
}
function guard(s) {
  check(
    s &&
      session === s &&
      s.w.accounts.some((a) => a.address === s.a.address && eligible(a)),
    "Wallet account changed. Reconnect and reopen the backup.",
  );
}
async function connect() {
  if (session) {
    const w = session.w;
    clear();
    await w.features["standard:disconnect"]?.disconnect();
    return;
  }
  const w = providers[Number($("provider").value)];
  check(
    w && !incompatibility(w),
    "Install a Wallet Standard extension that supports Solana devnet, then reload.",
  );
  const { accounts } = await w.features["standard:connect"]
    .connect()
    .catch(() => {
      throw Error(
        w.name +
          " did not connect. Finish wallet setup, unlock it, enable Solana devnet and approve the connection.",
      );
    });
  const a = accounts.find(eligible);
  check(a, "Select a devnet account with transaction signing enabled.");
  const publicKey = new PublicKey(a.publicKey);
  check(String(publicKey) === a.address, "Wallet address mismatch");
  const s = {
    w,
    a,
    publicKey,
    async signTransaction(tx) {
      return checkedSign({
        tx,
        rpc,
        wallet: w,
        account: a,
        guard: () => guard(s),
        report: (text) => {
          $("preflight").textContent = text;
        },
      });
    },
  };
  session = s;
  walletNotice();
  off = w.features["standard:events"]?.on("change", (event) => {
    if (
      (event.accounts &&
        !event.accounts.some((x) => x.address === a.address && eligible(x))) ||
      (event.chains && !event.chains.includes("solana:devnet"))
    ) {
      clear();
      status("Wallet changed. Connect again and reopen the file.");
    }
  });
  $("connect").textContent = "Disconnect";
  $("provider").disabled = true;
  $("identity").textContent = a.address;
  $("session").hidden = false;
  await balance();
  status(
    $("jupiterNote").hidden
      ? "Connected to Solana devnet."
      : "Devnet balance verified. Jupiter signing is unverified. Test the memo before opening a vault.",
  );
}
async function balance() {
  const s = session;
  await network();
  const amount = await rpc.getBalance(s.publicKey);
  guard(s);
  $("identity").textContent = s.a.address + " · " + sol(amount);
  return amount;
}
async function make(separate = false) {
  const s = session;
  check(
    !s.previewFailed,
    "Jupiter signing check failed. Resolve the wallet warning and retest the memo or switch wallets.",
  );
  const value = separate ? "0.001" : $("amountSol").value.trim();
  check(
    /^0\.\d{1,9}$/.test(value),
    "Use a decimal amount with up to nine places.",
  );
  const deposit = BigInt(value.slice(2).padEnd(9, "0"));
  check(
    deposit >= 1000000n && deposit <= 10000000n,
    "Choose 0.001 to 0.01 SOL.",
  );
  const data = await seal(
    s.publicKey,
    deposit,
    $("phrase").value,
    separate
      ? {
          frame: new PublicKey($("refFrame").value.trim()),
          token: new PublicKey($("refToken").value.trim()),
        }
      : null,
  );
  guard(s);
  close();
  expected = data;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  a.download =
    (separate ? "qday-policy-" : "qday-devnet-") + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  status(
    "Backup generated. Re-enter its password and open the downloaded file before creating the vault.",
  );
}
async function open() {
  const file = $("file").files[0],
    s = session;
  try {
    check(
      !s.previewFailed,
      "Jupiter signing check failed. Retest the memo or switch wallets before opening the backup.",
    );
    if (expected)
      check(
        file.size < 2048 && (await file.text()) === expected,
        "Please open the file you just saved.",
      );
    const v = await unseal(file, $("phrase").value);
    guard(s);
    close();
    vault = v;
    if (!v.separate) {
      v.token = account(v.seed, "token").publicKey;
      v.mint = account(v.seed, "mint").publicKey;
      v.frame = sdk.deriveVaultAddresses({ ...v, relay: s.publicKey }).frame;
    }
    const pq = derive(v.seed, "recovery");
    const keys = ml_dsa44.keygen(pq);
    pq.fill(0);
    v.hash = Buffer.from(sha256(keys.publicKey));
    keys.secretKey.fill(0);
    $("prepare").hidden = true;
    $("commands").hidden = false;
    await refresh();
  } finally {
    $("file").value = "";
    $("phrase").value = "";
  }
}
function base(v, s) {
  return {
    connection: rpc,
    relay: s.publicKey,
    frame: v.frame,
    token: v.token,
    tokenProgram: sdk.TOKEN_PROGRAM_ID,
  };
}
function summary(fields) {
  $("summary").replaceChildren();
  for (const [name, value] of Object.entries(fields)) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = name;
    dd.append(
      value instanceof PublicKey
        ? link("address", value, String(value))
        : String(value),
    );
    $("summary").append(dt, dd);
  }
}
function parseFingerprint(text) {
  check(
    /^[0-9a-f]{64}$/i.test(text),
    "Enter a 64-character public fingerprint.",
  );
  const hash = Buffer.from(text, "hex");
  check(hash.some(Boolean), "Invalid fingerprint.");
  return hash;
}
function roster(v) {
  const raw = [0, 1, 2].map((i) => $("g" + i).value.trim());
  if (!raw.some(Boolean)) return {};
  const guardians = raw.map(parseFingerprint),
    delay = BigInt($("delaySlots").value.trim());
  check(
    new Set(guardians.map((g) => g.toString("hex"))).size === 3 &&
      guardians.every((g) => !g.equals(v.hash)),
    "Use three distinct guardians different from the recovery key.",
  );
  check(
    delay >= 32n && delay <= 10000000n,
    "Delay must be 32 to 10,000,000 slots.",
  );
  return { guardians, delay };
}
function roles(v, r, c, slot, fields) {
  const active = r.keyHash.equals(v.hash),
    i = c.guardians.findIndex((g) => g.equals(v.hash)),
    proposed = c.proposed.some(Boolean);
  const candidate = !c.exit && c.proposed.equals(v.hash);
  fields.Active = r.keyHash.toString("hex");
  fields.Delay = c.delay + " slots";
  fields.Proposed = proposed ? c.proposed.toString("hex") : "None";
  fields.Ready = c.ready > 0n ? String(c.ready) : "—";
  c.guardians.forEach((g, j) => {
    fields["Guardian " + "ABC"[j]] = g.toString("hex");
    if (c.votes[j].some(Boolean))
      fields["Vote " + "ABC"[j]] =
        (c.exitVotes[j] ? "Exit " : "Key ") + c.votes[j].toString("hex");
  });
  $("livePolicy").hidden = false;
  $("role").textContent = active
    ? "Active recovery key"
    : i >= 0
      ? "Guardian " + "ABC"[i]
      : candidate
        ? slot < c.ready
          ? "Wait " + (c.ready - slot) + " slots, then refresh."
          : "Candidate ready. Accept to replace the active key."
        : "Inactive key. Share your fingerprint to request rotation or replacement.";
  $("rotate").hidden = !active;
  $("guardian").hidden = i < 0;
  $("targetLabel").hidden = !active && i < 0;
  $("cancelProposal").hidden =
    !active || !(proposed || c.votes.some((v) => v.some(Boolean)));
  $("accept").hidden = !candidate || slot < c.ready;
}
async function refresh() {
  warm = null;
  $("sponsorship").hidden = $("refundCache").hidden = true;
  progress();
  $("roster").hidden = $("livePolicy").hidden = true;
  action = null;
  $("execute").hidden = true;
  const v = vault,
    s = session;
  const amount = await balance();
  const [frame, token] = await rpc.getMultipleAccountsInfo([v.frame, v.token]);
  guard(s);
  const fields = {
    Vault: v.frame,
    Token: v.token,
    Fingerprint: v.hash.toString("hex"),
  };
  if (!frame && v.separate) {
    summary(fields);
    $("intent").textContent =
      "Share your fingerprint with the owner for enrollment. Retain your encrypted file and password.";
    status("Independent key ready.");
    return;
  }
  if (frame && v.separate) {
    const record = sdk.decodeVaultFrame(frame);
    check(token?.owner.equals(sdk.TOKEN_PROGRAM_ID), "Missing vault token.");
    v.owner = record.owner;
    v.deposit = record.floors[0];
    v.mint = new PublicKey(token.data.subarray(0, 32));
  }
  const own = s.publicKey.equals(v.owner);
  Object.assign(fields, { Owner: v.owner, Deposit: sol(v.deposit) });
  let note;
  if (!frame) {
    check(own, "Connect the original wallet to register this vault.");
    $("roster").hidden = false;
    action = token ? "Register vault" : "Create vault";
    note =
      (token
        ? "Register the existing test accounts."
        : "Create a dedicated mint with 100 test units and register the vault. Two approvals.") +
      " Cutoff is 600 slots after setup. Lock promptly.";
  } else {
    const {
      record: r,
      slot,
      config,
      tokenAccount: t,
      prefix,
    } = await sdk.readVault(base(v, sponsor || s));
    guard(s);
    check(
      (config || !v.separate) &&
        r.owner.equals(v.owner) &&
        (config || r.keyHash.equals(v.hash)) &&
        r.floors[0] === v.deposit &&
        r.floors[1] === 100n &&
        t?.owner.equals(sdk.TOKEN_PROGRAM_ID) &&
        t.data.subarray(0, 32).equals(v.mint.toBuffer()),
      "Unexpected vault or backup mismatch.",
    );
    const locked = r.floors[2] === 1n;
    Object.assign(fields, {
      Slot: slot,
      Cutoff: r.cutoff,
      State: r.migrated ? "Recovered" : locked ? "Locked" : "Registered",
      Proof: (prefix?.length || 0) + " / 3732 bytes",
    });
    if (locked || !own || slot >= r.cutoff) sponsor = null;
    if (!own) {
      const cache = retained(v, s).publicKey;
      const info = await rpc.getAccountInfo(cache);
      guard(s);
      if (
        info &&
        !info.executable &&
        info.owner.equals(sdk.DEVNET_PROGRAM_ID) &&
        info.data.length === 20616 &&
        info.data
          .subarray(0, 72)
          .equals(
            Buffer.concat([
              Buffer.from("QDAYKEY3"),
              v.hash,
              s.publicKey.toBuffer(),
            ]),
          )
      ) {
        warm = cache;
        fields.Cache = cache;
        fields["Rent"] = sol(info.lamports);
        $("refundCache").hidden = false;
      }
    }
    if (config && !r.migrated && locked) roles(v, r, config, slot, fields);
    if (config && !locked) {
      fields.Delay = config.delay + " slots";
      config.guardians.forEach(
        (g, i) => (fields["Guardian " + "ABC"[i]] = g.toString("hex")),
      );
    }
    if (r.migrated) {
      const dest = new PublicKey(t.data.subarray(32, 64));
      check(
        r.destination.equals(Buffer.from(sha256(dest.toBytes()))) &&
          t.data.readBigUInt64LE(64) >= 100n,
        "Token authority or balance mismatch",
      );
      fields.Recipient = dest;
      fields.Claim = r.recovered;
      note =
        "Recovery complete. The frame records the payout and the token account belongs to the recipient.";
    } else if (!r.keyHash.equals(v.hash))
      note = "Only the active key can lock or recover funds.";
    else if (!locked) {
      if (slot >= r.cutoff)
        note =
          "Registration expired before locking. No SOL deposit was made. Create a new backup to start again.";
      else if (!own) note = "Connect the original wallet to lock.";
      else {
        const choices = providers.flatMap((w, i) =>
          w === s.w || incompatibility(w) ? [] : [new Option(w.name, i)],
        );
        $("sponsorship").hidden = !choices.length;
        const selected = $("relayWallet").value;
        $("relayWallet").replaceChildren(...choices);
        if (choices.some((o) => o.value === selected))
          $("relayWallet").value = selected;
        $("relayWallet").hidden = $("chooseRelay").hidden = !!sponsor;
        $("standardLock").hidden = !sponsor;
        if (sponsor) {
          const other = sponsor;
          const cache = retained(v, other).publicKey;
          const [funds, existing, rent] = await Promise.all([
            rpc.getBalance(other.publicKey),
            rpc.getAccountInfo(cache),
            rpc.getMinimumBalanceForRentExemption(20616),
          ]);
          ensurePair(s, other);
          fields.Sponsor = other.publicKey;
          fields.Balance = sol(funds);
          fields.Cache = cache;
          fields["Cache rent"] = sol(existing?.lamports ?? rent);
          note =
            "Keep the prepared key until recovery or manual release by the sponsor. Save the original backup to reclaim rent.";
          if (funds >= (existing ? 30000000 : 210000000))
            action = "Lock " + sol(v.deposit) + " with sponsor";
          else
            note = "Fund the recovery wallet to 0.21 devnet SOL and refresh.";
        } else {
          action = "Lock " + sol(v.deposit);
          note =
            "Lock " +
            sol(v.deposit) +
            " and 100 test units before cutoff. Up to 8 approvals. Temporary proof and verifier rent returns on success.";
        }
      }
    } else if (slot <= r.cutoff)
      note =
        "Locked. Wait " +
        (r.cutoff - slot + 1n) +
        " slots, then refresh. Disconnect and reopen the backup with a different funded wallet to recover.";
    else if (own)
      note =
        "Disconnect and switch to the new funded wallet. Reopen this backup to recover.";
    else {
      action = warm
        ? "Recover with prepared key"
        : "Recover to connected wallet";
      note =
        "Send " +
        sol(v.deposit) +
        " and token authority to " +
        s.a.address +
        (warm
          ? ". Up to 7 approvals. Cache rent returns to this wallet. This claim is final."
          : ". Up to 8 approvals. This claim is final.");
    }
  }
  summary(fields);
  progress(fields.State, v.frame, fields.Claim);
  $("intent").textContent = note;
  $("execute").hidden = !action;
  if (action) {
    $("execute").textContent = action;
    if (
      amount < (warm ? 30000000 : 210000000) &&
      (!frame || (!own && fields.Proof === "0 / 3732 bytes"))
    ) {
      action = null;
      $("execute").hidden = true;
      status(
        warm
          ? "Fund this account to 0.03 devnet SOL for proof upload and fees, then refresh."
          : "Fund this account with at least 0.21 devnet SOL in total, then refresh.",
      );
      return;
    }
  }
  status("Devnet state checked.");
}
async function setup(v, s) {
  const mint = account(v.seed, "mint"),
    token = account(v.seed, "token"),
    programId = sdk.TOKEN_PROGRAM_ID;
  const alloc = async (k, space) =>
    SystemProgram.createAccount({
      fromPubkey: s.publicKey,
      newAccountPubkey: k.publicKey,
      space,
      programId,
      lamports: await rpc.getMinimumBalanceForRentExemption(space),
    });
  const ix = (keys, ...parts) =>
    new TransactionInstruction({
      programId,
      keys: keys.map(([pubkey, isWritable = true, isSigner = false]) => ({
        pubkey,
        isWritable,
        isSigner,
      })),
      data: Buffer.concat(parts),
    });
  const owner = s.publicKey,
    latest = await rpc.getLatestBlockhash();
  const tx = new Transaction({ feePayer: owner, ...latest }).add(
    await alloc(mint, 82),
    ix([[v.mint]], Buffer.from([20, 0]), owner.toBuffer(), Buffer.from([0])),
    await alloc(token, 165),
    ix([[v.token], [v.mint, false]], Buffer.from([18]), owner.toBuffer()),
    ix(
      [[v.mint], [v.token], [owner, false, true]],
      Buffer.from([7, 100, 0, 0, 0, 0, 0, 0, 0]),
    ),
  );
  tx.instructions = withBudget(tx.instructions, 300000, s.w.name);
  tx.partialSign(mint, token);
  const signed = await s.signTransaction(tx);
  const raw = signed.serialize();
  const id = await rpc.sendRawTransaction(raw, {
    maxRetries: 3,
    preflightCommitment: "confirmed",
  });
  history(id, "Create test accounts");
  check(
    !(await confirm({ ...latest, signature: id }, "confirmed")).value.err,
    "Test account creation failed",
  );
}
async function execute() {
  const requested = action,
    s = session,
    v = vault;
  check(requested, "Refresh the vault first.");
  await refresh();
  check(
    action && requested === action,
    "Vault state changed. Review the new action.",
  );
  const other = requested.endsWith("with sponsor") ? sponsor : null;
  const ref = base(v, other || s);
  let plan;
  if (requested.includes("vault")) {
    const options = roster(v);
    if (requested === "Create vault") {
      status("Approve test mint and account creation.");
      await setup(v, s);
    }
    const cutoff = BigInt(await rpc.getSlot()) + 600n;
    plan = await sdk.createEnrollmentPlan({
      ...ref,
      owner: v.owner,
      mint: v.mint,
      deposit: v.deposit,
      keyHash: v.hash,
      ...options,
      cutoff,
    });
  } else {
    const pq = derive(v.seed, "recovery"),
      keys = ml_dsa44.keygen(pq);
    pq.fill(0);
    const lock = s.publicKey.equals(v.owner);
    try {
      const input = {
        ...ref,
        recoveryPublicKey: keys.publicKey,
        signProof: (m) =>
          ml_dsa44.sign(m, keys.secretKey, { extraEntropy: false }),
        ...(other
          ? { retainCache: true, cacheSigner: retained(v, other) }
          : !lock && warm
            ? { preparedCache: warm }
            : { cacheSigner: account(v.seed, "cache/" + s.a.address) }),
      };
      plan = lock
        ? await sdk.createLockPlan(input)
        : await sdk.createRecoveryPlan({ ...input, destination: s.publicKey });
    } finally {
      keys.secretKey.fill(0);
    }
  }
  guard(s);
  await submit(plan, s, requested, other);
}
async function policyAction(action) {
  const s = session,
    v = vault;
  const candidate =
    action === "veto"
      ? undefined
      : action === "accept"
        ? v.hash
        : parseFingerprint($("candidate").value.trim());
  await refresh();
  guard(s);
  check(
    !$("livePolicy").hidden &&
      !$(action === "veto" ? "cancelProposal" : action).hidden,
    "Policy changed. Refresh and check the selected key.",
  );
  const pq = derive(v.seed, "recovery"),
    keys = ml_dsa44.keygen(pq);
  pq.fill(0);
  let plan;
  try {
    plan = await sdk.createVaultPlan({
      ...base(v, s),
      action,
      candidate,
      recoveryPublicKey: keys.publicKey,
      signProof: (m) =>
        ml_dsa44.sign(m, keys.secretKey, { extraEntropy: false }),
      cacheSigner: account(v.seed, "cache/" + s.a.address),
    });
  } finally {
    keys.secretKey.fill(0);
  }
  guard(s);
  await submit(plan, s, action);
  $("candidate").value = "";
}
async function submit(plan, s, requested, other = null) {
  const sign = (who, tx, sponsoredLock) =>
    checkedSign({
      tx,
      rpc,
      wallet: who.w,
      account: who.a,
      guard: () => ensurePair(s, other),
      report: (text) => ($("preflight").textContent = text),
      sponsoredLock,
    });
  const ownerLock =
    other &&
    sdk.buildLock({
      ...base(vault, other),
      owner: s.publicKey,
      cache: plan.retainedCache,
    });
  const steps = plan.transactions.length;
  status("Approve transaction 1 of " + steps + ".");
  await sdk.sendPlan({
    connection: rpc,
    plan: {
      ...plan,
      transactions: plan.transactions.map(({ instructions }) => ({
        instructions: withBudget(instructions, 300000, (other || s).w.name),
      })),
    },
    wallet: other
      ? { publicKey: other.publicKey, signTransaction: (tx) => sign(other, tx) }
      : s,
    signers: other
      ? [
          {
            publicKey: s.publicKey,
            signTransaction: (tx) => sign(s, tx, ownerLock),
          },
        ]
      : [],
    onProgress: (e) => {
      guard(s);
      if (e.status === "signed")
        history(e.signature, requested + " " + (e.index + 1));
      status(
        e.status === "signed"
          ? "Confirming " + (e.index + 1) + " of " + steps + "…"
          : e.index + 1 < steps
            ? "Approve transaction " + (e.index + 2) + " of " + steps + "."
            : "Checking final state…",
      );
    },
  });
  guard(s);
  await refresh();
  status(requested + " confirmed. Check transaction history for finality.");
}
function bind(id, fn, event = "onclick") {
  $(id)[event] = async () => {
    if (pending) return;
    pending = true;
    const buttons = $("controls").querySelectorAll("button,input,select");
    buttons.forEach((b) => (b.disabled = true));
    status("Checking devnet…");
    try {
      await fn();
    } catch (err) {
      action = null;
      $("execute").hidden = true;
      status(
        (err.name === "OperationError"
          ? "Incorrect password or damaged backup."
          : String(err?.message || "Wallet request declined").slice(0, 260)) +
          (err.cause ? " " + String(err.cause.message).slice(0, 180) : "") +
          " Check history and refresh before retrying.",
        true,
      );
    } finally {
      pending = false;
      buttons.forEach((b) => (b.disabled = false));
      $("provider").disabled = !!session;
    }
  };
}
registry.on("register", discover);
registry.on("unregister", discover);
discover();
bind("connect", connect);
bind("chooseRelay", chooseRelay);
bind("standardLock", async () => {
  sponsor = null;
  await refresh();
});
bind("refundCache", async () => {
  const s = session,
    cache = warm;
  await refresh();
  guard(s);
  check(cache && warm?.equals(cache), "Cache changed. Refresh before release.");
  const relay = s.publicKey;
  await submit(
    {
      relay,
      signers: [],
      transactions: [{ instructions: [sdk.buildRelease({ cache, relay })] }],
    },
    s,
    "Release cache rent",
  );
});
bind("testPreview", async () => {
  const s = session;
  const lamports = await balance();
  guard(s);
  if (lamports < 5001) {
    status(
      "Fund the connected devnet account for simulation. The signing check does not submit a transaction.",
      true,
    );
    return;
  }
  status("Review the devnet memo. Cancel if the wallet shows a warning.");
  try {
    await checkPreview(rpc, s);
  } catch (error) {
    if (session === s && !$("jupiterNote").hidden) {
      s.previewFailed = true;
      $("preflight").textContent =
        "Jupiter signature unverified. No transaction was sent. Cancel any wallet warning.";
    }
    if (session === s)
      status(
        "Wallet check stopped. " +
          String(error?.message || "No signature").slice(0, 160) +
          ". Nothing submitted. If the preview failed, check devnet settings or disconnect and select another wallet.",
        true,
      );
    return;
  }
  guard(s);
  s.previewFailed = false;
  status(
    s.w.name +
      " signed the devnet memo. Signature verified locally. Nothing submitted. Vault transactions still require separate checks.",
  );
});
bind("make", () => make());
bind("makeKey", () => make(true));
for (const id of ["rotate", "accept", "guardian", "cancelProposal"])
  bind(id, () => policyAction(id === "cancelProposal" ? "veto" : id));
bind("file", open, "onchange");
$("openFile").onclick = () => $("file").click();
bind("execute", execute);
bind("refreshVault", refresh);
$("forget").onclick = () => {
  close();
  status("Backup closed.");
};
window.addEventListener("pagehide", clear);
