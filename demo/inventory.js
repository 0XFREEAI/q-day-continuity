import { Connection, PublicKey } from "@qdayguy/q-day-continuity/web3";
import {
  DEVNET_PROGRAM_ID as program,
  DEVNET_GENESIS_HASH,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  decodeVaultFrame,
  deriveVaultAddresses,
} from "@qdayguy/q-day-continuity/client";
import { decodePolicy, readDevnetPositions } from "@qdayguy/q-day-continuity";
import { sha256 } from "@noble/hashes/sha2.js";
import { Buffer } from "buffer";

const tokenPrograms = [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID];
const protocols = [
  new PublicKey("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc"),
  new PublicKey("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"),
];
export const examples = {
  vault: "AkzmLWddndEgS2j5LdbVAmZgwMVJUpXJVq2gZoWzJoGd",
  recipient: "8e9F91YyaVgy7szCjPTYhwL2CmXa7AsPiqq7Dxxco8Nh",
};

export function address(value) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value))
    throw Error("Invalid public address");
  const key = new PublicKey(value);
  if (String(key) !== value) throw Error("Invalid public address");
  return key;
}

function client(signal) {
  return new Connection("https://api.devnet.solana.com", {
    commitment: "finalized",
    disableRetryOnRateLimit: true,
    fetch: async (url, opts) => {
      for (let attempt = 0; ; attempt++) {
        const response = await fetch(url, {
          ...opts,
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
        });
        if (response.status !== 429 || attempt >= 2) return response;
        await response.body?.cancel();
        await new Promise((done) => setTimeout(done, 3500 * (attempt + 1)));
        signal.throwIfAborted();
      }
    },
  });
}
function u64(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
}
function match(row, frame, r) {
  const { pubkey, account } = row,
    b = account.data;
  const derived = deriveVaultAddresses({
    owner: r.owner,
    token: pubkey,
    relay: r.owner,
  }).frame;
  if (
    !frame.equals(derived) ||
    b[108] !== 1 ||
    b.readBigUInt64LE(64) < r.floors[1] ||
    ![72, 109, 129].every((i) => b.readUInt32LE(i) === 0)
  )
    return false;
  const digest = sha256(
    Buffer.concat([
      Buffer.from("qday/vault/assets/v4"),
      pubkey.toBuffer(),
      account.owner.toBuffer(),
      b.subarray(0, 32),
      u64(r.floors[1]),
      u64(r.floors[0]),
    ]),
  );
  return r.state.equals(Buffer.from(digest));
}

async function tokens(rpc, owner, slots) {
  const rows = [];
  for (const programId of tokenPrograms) {
    const { context, value } = await rpc.getTokenAccountsByOwner(
      owner,
      { programId },
      "finalized",
    );
    slots.push(context.slot);
    for (const row of value) {
      const { account } = row,
        b = account.data;
      if (
        account.executable ||
        !account.owner.equals(programId) ||
        b.length < 165 ||
        ![1, 2].includes(b[108]) ||
        !b.subarray(32, 64).equals(owner.toBuffer())
      )
        throw Error("Invalid token response");
      if (b.readBigUInt64LE(64) > 0n) rows.push(row);
    }
  }
  return rows;
}
function describe({ pubkey, account }, custody) {
  const b = account.data;
  return {
    account: String(pubkey),
    mint: String(new PublicKey(b.subarray(0, 32))),
    raw: String(b.readBigUInt64LE(64)),
    program: account.owner.equals(TOKEN_PROGRAM_ID) ? "SPL" : "Token-2022",
    frozen: b[108] === 2,
    custody,
  };
}

async function positions(rpc, assets, warnings) {
  const candidates = [
    ...new Set(assets.filter((a) => a.raw === "1").map((a) => a.mint)),
  ];
  if (!candidates.length) return [];
  if (candidates.length > 24)
    warnings.push("Position scan limited to 24 candidate mints.");
  const pdas = candidates.slice(0, 24).flatMap((mint) =>
    protocols.map((pid) => ({
      key: PublicKey.findProgramAddressSync(
        [Buffer.from("position"), new PublicKey(mint).toBuffer()],
        pid,
      )[0],
      mint,
      pid,
    })),
  );
  const results = [];
  try {
    const records = await rpc.getMultipleAccountsInfo(
      pdas.map((p) => p.key),
      "finalized",
    );
    const hits = pdas.filter((p, i) => records[i]?.owner.equals(p.pid));
    if (hits.length > 4)
      warnings.push("Only the first four position accounts were inspected.");
    // The SDK requests confirmed reads by default. Pin every read here to finalized.
    const finalized = {
      getGenesisHash: () => rpc.getGenesisHash(),
      getMultipleAccountsInfo: (keys) =>
        rpc.getMultipleAccountsInfo(keys, "finalized"),
      getMultipleAccountsInfoAndContext: (keys) =>
        rpc.getMultipleAccountsInfoAndContext(keys, "finalized"),
    };
    for (const hit of hits.slice(0, 4)) {
      const {
        slot,
        positions: [p],
      } = await readDevnetPositions(finalized, PublicKey, [hit.key]);
      if (p.mint !== hit.mint) throw Error("Position mint mismatch");
      results.push({
        ...p,
        liquidity: String(p.liquidity),
        slot,
        custody: assets.find((a) => a.mint === p.mint).custody,
      });
    }
  } catch {
    warnings.push(
      "Position checks incomplete. Retry to refresh Orca and Raydium data.",
    );
  }
  return results;
}

export async function inspectWallet(owner, signal, rpc = client(signal)) {
  if ((await rpc.getGenesisHash()) !== DEVNET_GENESIS_HASH)
    throw Error("Wrong network");
  const warnings = [],
    slots = [],
    vaults = [];
  const info = await rpc.getAccountInfoAndContext(owner, "finalized");
  const lamports = info.value?.lamports ?? 0;
  if (!Number.isSafeInteger(lamports) || lamports < 0)
    throw Error("Invalid balance");
  slots.push(info.context.slot);
  const assets = (await tokens(rpc, owner, slots)).map((row) =>
    describe(row, "wallet"),
  );
  const { context, value } = await rpc.getProgramAccounts(program, {
    commitment: "finalized",
    withContext: true,
    filters: [
      { dataSize: 209 },
      { memcmp: { offset: 8, bytes: String(owner) } },
    ],
  });
  slots.push(context.slot);
  const [legacy] = PublicKey.findProgramAddressSync(
    [Buffer.from("pq"), owner.toBuffer()],
    program,
  );
  let inspected = 0;
  for (const { pubkey, account } of value) {
    if (pubkey.equals(legacy)) continue;
    const r = decodeVaultFrame(account);
    if (
      account.executable ||
      !owner.equals(r.owner) ||
      r.floors[2] > 1n ||
      r.migrated !== r.recovered > 0n ||
      r.recovered > BigInt(context.slot) ||
      (r.migrated && !r.floors[2])
    )
      throw Error("Unexpected frame");
    const vault = {
      frame: String(pubkey),
      depositFloor: String(r.floors[0]),
      cutoff: String(r.cutoff),
      status: r.migrated ? "Recovered" : r.floors[2] ? "Locked" : "Registered",
      claimSlot: r.migrated ? String(r.recovered) : null,
    };
    vaults.push(vault);
    if (vault.status !== "Locked") continue;
    if (++inspected > 4) {
      warnings.push("Token checks limited to four locked vaults.");
      continue;
    }
    try {
      const matchRow = (await tokens(rpc, pubkey, slots)).find((row) =>
        match(row, pubkey, r),
      );
      if (!matchRow) throw Error("Unmatched asset");
      const asset = describe(matchRow, vault.frame);
      assets.push(asset);
      vault.token = asset.account;
    } catch {
      warnings.push(
        "A locked vault’s current token custody could not be confirmed.",
      );
    }
  }
  const active = vaults.filter((v) => v.status === "Locked").slice(0, 4);
  if (active.length) {
    try {
      const keys = active.map(
        (v) =>
          PublicKey.findProgramAddressSync(
            [Buffer.from("policy"), new PublicKey(v.frame).toBuffer()],
            program,
          )[0],
      );
      const policies = await rpc.getMultipleAccountsInfoAndContext(
        keys,
        "finalized",
      );
      slots.push(policies.context.slot);
      active.forEach((v, i) => {
        const config = policies.value[i];
        if (config === null) {
          v.guardians = false;
          return;
        }
        if (config.executable || !config.owner.equals(program))
          throw Error("Wrong policy owner");
        v.delaySlots = String(decodePolicy(config.data).delay);
        v.guardians = true;
      });
    } catch {
      warnings.push("Some guardian policies could not be verified.");
    }
  }
  const defi = await positions(rpc, assets, warnings);
  slots.push(...defi.map((p) => p.slot));
  signal.throwIfAborted();
  return {
    network: "Solana devnet",
    commitment: "finalized",
    owner: String(owner),
    accountExists: !!info.value,
    accountProgram: info.value ? String(info.value.owner) : null,
    lamports: String(lamports),
    fromSlot: Math.min(...slots),
    throughSlot: Math.max(...slots),
    vaults,
    assets,
    positions: defi,
    warnings: [...new Set(warnings)],
    scope:
      "Current positive token accounts and Q-Day vaults registered by this address. Orca and Raydium position checks are limited. Recovery key access and claim eligibility are unknown.",
  };
}
