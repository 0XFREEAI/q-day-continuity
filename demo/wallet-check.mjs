import { Keypair } from "@qdayguy/q-day-continuity/web3";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function walletCheck(browser, url) {
  const p = await browser.newPage({ viewport: { width: 360, height: 820 } });
  const address = Keypair.generate().publicKey;
  await p.addInitScript(
    ({ bytes, address }) => {
      const account = {
        address,
        publicKey: Uint8Array.from(bytes),
        chains: ["solana:devnet"],
        features: ["solana:signTransaction"],
      };
      window.addEventListener("wallet-standard:app-ready", (e) =>
        e.detail.register({
          name: location.hash === "#jupiter-test" ? "Jupiter" : "Fixture",
          chains: account.chains,
          accounts: [account],
          features: {
            "standard:connect": {
              connect: async () => ({ accounts: [account] }),
            },
            "solana:signTransaction": {
              signTransaction: async () => {
                throw Error("User declined signing");
              },
            },
          },
        }),
      );
    },
    { bytes: Array.from(address.toBytes()), address: String(address) },
  );
  let wrong = true;
  const sends = [];
  await p.route("https://api.devnet.solana.com/**", async (route) => {
    const { method, id, params } = route.request().postDataJSON();
    const context = { slot: 101 };
    const result = {
      getGenesisHash: wrong
        ? "wrong"
        : "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
      simulateTransaction: { context, value: { err: null, logs: [] } },
      getBalance: { context, value: 300000000 },
      getMultipleAccounts: { context, value: [null, null] },
      getLatestBlockhash: {
        context,
        value: { blockhash: String(address), lastValidBlockHeight: 250 },
      },
      getMinimumBalanceForRentExemption: 1000000,
    }[method];
    if (method === "sendTransaction") sends.push(params);
    await route.fulfill({ json: { result, id, jsonrpc: "2.0" } });
  });
  await p.goto(url);

  async function until(text) {
    await p
      .locator("#feedback")
      .filter({ hasText: text })
      .waitFor({ timeout: 16000 });
  }
  await p.click("#connect");
  await until("Wrong cluster");
  await p.click("#connect");
  wrong = false;
  await p.click("#connect");
  await until("Connected to");
  await p.locator("#prepare summary").first().click();
  await p.click("#testPreview");
  await until("Nothing submitted");
  assert.equal(sends.length, 0);
  await p.locator("#prepare summary").first().click();
  const pass = randomBytes(28).toString("hex");
  await p.fill("#phrase", pass);
  await p.fill("#amountSol", "0.02");
  await p.click("#make");
  await until("Choose 0.001");
  await p.fill("#amountSol", "0.001");
  const saved = p.waitForEvent("download");
  await p.click("#make");
  const backup = await readFile(await (await saved).path());
  assert.ok(!backup.toString().includes(pass));
  async function open(password, buffer = backup) {
    await p.fill("#phrase", password);
    await p.setInputFiles("#file", {
      name: "backup.json",
      mimeType: "application/json",
      buffer,
    });
  }
  await open(pass + "x");
  await until("Incorrect password");
  await open(pass);
  await until("Devnet state checked");
  assert.equal(await p.inputValue("#phrase"), "");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const [frame, token, primary] = await p
    .locator("#summary dd")
    .allTextContents();
  await p.locator("#roster summary").click();
  await p.fill("#g0", primary);
  await p.click("#execute");
  await until("64-character");
  await p.click("#refreshVault");
  await until("Devnet state checked");
  for (const i of [0, 1, 2]) await p.fill("#g" + i, "12".repeat(32));
  await p.click("#execute");
  await until("distinct guardians");
  await p.click("#refreshVault");
  await until("Devnet state checked");
  for (const i of [0, 1, 2]) await p.fill("#g" + i, "");
  await p.click("#execute");
  await until("User declined signing");
  await p.click("#forget");
  await p.locator("#prepare summary").last().click();
  await p.fill("#refFrame", frame);
  await p.fill("#refToken", token);
  await p.fill("#phrase", pass);
  const keyFile = p.waitForEvent("download");
  await p.click("#makeKey");
  const bytes = await readFile(await (await keyFile).path());
  await open(pass, bytes);
  await until("Independent key ready");
  const [f, t, fp] = await p.locator("#summary dd").allTextContents();
  assert.deepEqual([f, t], [frame, token]);
  assert.notEqual(fp, primary);
  assert.match(fp, /^[0-9a-f]{64}$/);
  assert.ok(await p.isHidden("#execute"));
  assert.equal(sends.length, 0);
  await p.click("#connect");
  assert.equal(await p.innerText("#summary"), "");
  await p.goto(url.split("#")[0] + "#jupiter-test");
  await p.reload();
  await p.click("#connect");
  await until("Jupiter signing is unverified");
  await p.click("#testPreview");
  await until("Nothing submitted");
  await p.click("#make");
  await until("Jupiter signing check failed");
  await open(pass);
  await until("before opening the backup");
  assert.equal(await p.innerText("#summary"), "");
  assert.equal(sends.length, 0);
  await p.close();
  console.log(
    "Wallet checks passed for wrong cluster, limits, backup restore, rejection and disconnect",
  );
}
