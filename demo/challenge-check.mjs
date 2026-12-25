import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { PublicKey } from "@qdayguy/q-day-continuity/web3";
import { DEVNET_PROGRAM } from "@qdayguy/q-day-continuity/devnet";
import { cases } from "./cases.js";

export async function checkChallenge(browser, base) {
  const item = cases.find((c) => c.id === "phantom-solflare");
  const pair = JSON.parse(
    await readFile("public/records/phantom-solflare.json"),
  );
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const owner = PublicKey.default;
  const [legacy] = PublicKey.findProgramAddressSync(
    [Buffer.from("pq"), owner.toBuffer()],
    new PublicKey(DEVNET_PROGRAM),
  );
  function frame(pubkey, slot, locked) {
    const data = Buffer.alloc(209);
    createHash("sha256").update("account:PqFrame").digest().copy(data, 0, 0, 8);
    data.writeBigUInt64LE(BigInt(slot), 176);
    data.writeBigUInt64LE(1000000n, 184);
    data.writeBigUInt64LE(BigInt(locked), 200);
    data[208] = Number(!!slot);
    return {
      pubkey: String(pubkey),
      account: {
        data: [data.toString("base64"), "base64"],
        owner: DEVNET_PROGRAM,
        executable: false,
        lamports: 1,
        rentEpoch: 0,
      },
    };
  }
  let stale = false,
    altered = false;
  await p.route("https://api.devnet.solana.com/**", async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    let result;
    if (method === "getGenesisHash") result = pair.genesis;
    else if (method === "getProgramAccounts") {
      assert.equal(params[1].commitment, "finalized");
      result = {
        context: { slot: stale ? 1 : 100 },
        value: stale
          ? []
          : [
              frame(legacy, 0, 0),
              frame(owner, 98, 1),
              frame(DEVNET_PROGRAM, 0, 1),
            ],
      };
    } else if (method === "getTransaction") {
      assert.equal(params[1].commitment, "finalized");
      result = structuredClone(
        params[0] === item.lock ? pair.lock : pair.claim,
      );
      if (altered)
        result.meta.err = { InstructionError: [0, "InvalidArgument"] };
    } else throw Error("Unexpected RPC " + method);
    await route.fulfill({ json: { jsonrpc: "2.0", id, result } });
  });
  try {
    await p.goto(base + "#dashboard");
    await p.waitForSelector("#recent button");
    for (const [id, value] of Object.entries({
      totalVaults: "2",
      lockedVaults: "1",
      recoveredVaults: "1",
      floorSOL: "0.001",
    }))
      assert.equal(await p.innerText("#" + id), value);
    stale = true;
    await p.click("#reloadBoard");
    await p.getByText(/previous snapshot/).waitFor();
    assert.equal(await p.innerText("#totalVaults"), "2");
    await p.click("#sample");
    await p.waitForSelector("#certBody:visible");
    const link = await p.inputValue("#publicUrl");
    assert.equal(
      link,
      base + "#certificate?lock=" + item.lock + "&claim=" + item.claim,
    );
    assert.equal(
      new URL(await p.getAttribute("#tweetCert", "href")).searchParams.get(
        "url",
      ),
      link,
    );
    assert.equal(
      await p.evaluate(
        () =>
          document.querySelector("#certificate").scrollWidth <=
          document.querySelector("#certificate").clientWidth,
      ),
      true,
    );
    const download = p.waitForEvent("download");
    await p.click("#saveCert");
    const png = await readFile(await (await download).path());
    assert.equal(png.readUInt32BE(16), 1600);
    assert.equal(png.readUInt32BE(20), 900);
    // Trigger both actions in one task to exercise queued dialog events.
    await p.evaluate((url) => {
      document.querySelector("#dismiss").click();
      location.href = url;
    }, link);
    await p.waitForSelector("#certBody:visible");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#certificate", {state: "hidden"});
    assert.equal(p.url(),base);
    await p.goto(link.replace(item.claim, "invalid"));
    await p.waitForSelector("#retryCert:visible");
    assert.equal(await p.isVisible("#certBody"), false);
    await p.click("#dismiss");
    altered = true;
    await p.goto(link);
    await p.waitForFunction(() =>
      document.querySelector("#certStatus").textContent.includes("Unverified"),
    );
    assert.equal(await p.isVisible("#certBody"), false);
    assert.deepEqual(errors, []);
    console.log(
      "Challenge, finalized dashboard, PNG, link replay and invalid receipts checked",
    );
  } finally {
    await p.close();
  }
}
