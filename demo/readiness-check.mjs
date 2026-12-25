import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PublicKey } from "@qdayguy/q-day-continuity/web3";
import {
  DEVNET_GENESIS_HASH,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@qdayguy/q-day-continuity/client";
import { address, inspectWallet, examples } from "./inventory.js";
const digest = (s) => createHash("sha256").update(s).digest();
const key = (s) => new PublicKey(digest(s));
const owner = address(examples.vault);
const context = { slot: 500 };
const signal = new AbortController().signal;

async function positionCheck(ray) {
  const program = address(
    ray
      ? "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
      : "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  );
  const tokenProgram = ray ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const mint = key("mint"),
    pool = key("pool");
  const [position, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), mint.toBuffer()],
    program,
  );
  function record(owner, n, type) {
    const data = Buffer.alloc(n);
    if (type) digest("account:" + type).copy(data, 0, 0, 8);
    return { data, owner, executable: false };
  }
  const token = record(tokenProgram, 165);
  mint.toBuffer().copy(token.data);
  owner.toBuffer().copy(token.data, 32);
  token.data.writeBigUInt64LE(1n, 64);
  token.data[108] = 1;
  const nft = record(tokenProgram, 82);
  nft.data[45] = 1;
  nft.data.writeBigUInt64LE(1n, 36);
  const pos = record(
    program,
    ray ? 281 : 216,
    ray ? "PersonalPositionState" : "Position",
  );
  if (ray) pos.data[8] = bump;
  mint.toBuffer().copy(pos.data, ray ? 9 : 40);
  pool.toBuffer().copy(pos.data, ray ? 41 : 8);
  pos.data.writeInt32LE(-25, ray ? 73 : 88);
  pos.data.writeInt32LE(25, ray ? 77 : 92);
  pos.data.writeBigUInt64LE(123n, ray ? 81 : 72);
  const accounts = new Map([
    [String(mint), nft],
    [
      String(pool),
      record(program, ray ? 1544 : 653, ray ? "PoolState" : "Whirlpool"),
    ],
    [String(position), pos],
  ]);
  const rpc = {
    getGenesisHash: async () => DEVNET_GENESIS_HASH,
    getTokenAccountsByOwner: async (_, filter) => ({
      context,
      value: filter.programId.equals(tokenProgram)
        ? [{ pubkey: key("token"), account: token }]
        : [],
    }),
    getAccountInfoAndContext: async () => ({ context, value: null }),
    getProgramAccounts: async () => ({ context, value: [] }),
    getMultipleAccountsInfo: async (keys, c) => {
      assert.equal(c, "finalized");
      return keys.map((k) => accounts.get(String(k)) || null);
    },
    getMultipleAccountsInfoAndContext: async (keys, c) => ({
      context,
      value: await rpc.getMultipleAccountsInfo(keys, c),
    }),
  };
  const result = await inspectWallet(owner, signal, rpc);
  assert.equal(result.positions[0].protocol, ray ? "Raydium" : "Orca");
  assert.equal(result.positions[0].liquidity, "123");
  nft.data[45] = 0;
  const partial = await inspectWallet(owner, signal, rpc);
  assert.equal(partial.positions.length, 0);
  assert.equal(partial.warnings.length, 1);
}
export async function readinessChecks(browser, base) {
  await positionCheck(false);
  await positionCheck(true);
  await assert.rejects(
    inspectWallet(owner, signal, { getGenesisHash: async () => "wrong" }),
    /Wrong network/,
  );
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const methods = [];
  try {
    await p.route("https://api.devnet.solana.com/**", async (route) => {
      const { method, id } = route.request().postDataJSON();
      methods.push(method);
      const result = {
        getGenesisHash: DEVNET_GENESIS_HASH,
        getAccountInfo: { context, value: null },
        getTokenAccountsByOwner: { context, value: [] },
        getProgramAccounts: { context, value: [] },
      }[method];
      assert.ok(result, method);
      await route.fulfill({ json: { id, jsonrpc: "2.0", result } });
    });
    await p.goto(base + "#readiness?address=" + owner);
    await p.waitForFunction(
      () => document.getElementById("scanKey").value.length > 30,
    );
    assert.equal(await p.isVisible("#scanResult"), false);
    await p.fill("#scanKey", "invalid");
    await p.click("#inspectKey");
    assert.match(await p.innerText("#scanStatus"), /Invalid|valid public/);
    assert(!methods.includes("getTokenAccountsByOwner"));
    await p.click("#loadVault");
    await p.waitForSelector("#scanResult:visible");
    assert.equal(await p.innerText("#radarCount"), "0");
    await p.locator("#whatIf button").nth(2).click();
    assert.match(await p.innerText("#outcome"), /no locked vault/);
    await p.click("#clearReport");
    assert.equal(await p.isVisible("#scanResult"), false);
    assert.equal(await p.inputValue("#scanKey"), "");
    console.log(
      "Readiness scenarios, public address input and Orca/Raydium inventory fixtures passed",
    );
  } finally {
    await p.close();
  }
}
