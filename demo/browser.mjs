import { checkFilm } from "./film-check.mjs";
import { readinessChecks } from "./readiness-check.mjs";
import { checkChallenge } from "./challenge-check.mjs";
import { walletCheck } from "./wallet-check.mjs";
import { cases } from "./cases.js";
import { build } from "esbuild";
import { checkSubscriptions, subscribe } from "../tools/subscription-check.mjs";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const server = createServer(async (req, res) => {
  if (req.url === "/transport-test.html")
    return res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Socket test</title>");
  const path = req.url === "/" ? "/index.html" : req.url;
  if (!/^\/(records\/)?[\w.-]+\.(html|js|css|json|svg|woff2|mp4)$/.test(path))
    return res.writeHead(404).end();
  try {
    const mime = {
      js: "text/javascript",
      css: "text/css",
      html: "text/html",
      json: "application/json",
      svg: "image/svg+xml",
      mp4: "video/mp4",
      woff2: "font/woff2",
    };
    res.setHeader("Content-Type", mime[path.split(".").pop()]);
    res.end(await readFile("dist" + path));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const transport = await browser.newPage();
  try {
    const bundle = await build({
      stdin: {
        contents: 'import {Connection} from "@qdayguy/q-day-continuity/web3"; window.Rpc = Connection; window.checkSlot = url => (' + subscribe.toString() + ')(Connection, url);',
        resolveDir: process.cwd(),
      },
      inject: ["shim.js"], bundle: true, platform: "browser", write: false,
    });
    await transport.goto("http://127.0.0.1:" + server.address().port + "/transport-test.html");
    await transport.addScriptTag({ content: bundle.outputFiles[0].text });
    await checkSubscriptions(url => transport.evaluate(u => window.checkSlot(u), url));
    const signature = cases.find(item => item.id === "phantom-solflare").claim;
    const checkHistory = async live => transport.evaluate(async ({signature, live}) => {
      const rpc = new window.Rpc("https://api.devnet.solana.com", "finalized");
      if (!live) {
        rpc.getSignatureStatus = async (id, options) => {
          if (id !== signature || !options?.searchTransactionHistory) throw Error("Missing history lookup");
          return { context: {slot: 300}, value: {slot: 250, confirmationStatus: "finalized", err: null} };
        };
      }
      rpc.onSignature = () => { throw Error("Unexpected subscription for a finalized receipt"); };
      return rpc.confirmTransaction(signature, "finalized");
    }, {signature, live});
    assert.equal((await checkHistory(false)).context.slot, 300);
    if (process.env.LIVE) assert.equal((await checkHistory(true)).value.err, null);
    console.log("Browser WebSocket subscription verified");
  } finally {
    await transport.close();
  }
  const page = await browser.newPage({
    viewport: { width: 1400, height: 970 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 140));
  });
  await page.goto(
    process.argv[2] || "http://127.0.0.1:" + server.address().port + "/",
  );
  await page.waitForTimeout(400);
  const text = (id) => page.locator("#" + id).innerText();
  const wait = async (label) =>
    page.getByText(label, { exact: true }).first().waitFor({ timeout: 8000 });
  console.log(await text("title"), await text("status"));
  await wait("Record checked");
  await page.screenshot({ path: "node_modules/desktop.png", fullPage: true });
  for (const [id, slot] of [
    ["phantom-solflare", "536,868,411"],
    ["delayed", "536,587,405"],
    ["exit", "536,587,344"],
    ["orca", "536,331,922"],
    ["raydium", "536,332,096"],
    ["token", "536,327,502"],
  ]) {
    await page.selectOption("#asset", id);
    await wait(slot);
    assert.equal(await page.locator(".pass").count(), 4);
    assert.ok(
      (await text("snippet")).includes(
        await page.locator(".row code").last().getAttribute("title"),
      ),
    );
    assert.equal(await page.locator("#fields dd").count(), 6);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await wait("▷ Play");
  await page.locator("#field").press("ArrowRight");
  await page.locator(".steps button").nth(1).click();
  assert.match(await text("stage"), /five chunks/);
  const votes = page.locator(".votes button");
  await votes.nth(0).click();
  await votes.nth(1).click();
  await page.locator("#delay").press("End");
  assert.match(await text("decision"), /acceptance/);
  await votes.nth(0).click();
  assert.equal(await page.inputValue("#delay"), "0");
  await page.selectOption("#proposal", { index: 1 });
  await votes.nth(1).click();
  await votes.nth(2).click();
  await page.locator("#delay").press("End");
  assert.match(await text("decision"), /early exit/);
  await page.click("#veto");
  assert.ok(await page.isDisabled("#delay"));
  if (process.env.LIVE) {
    await page.click("#primary");
    await page.locator("#primary:enabled").waitFor();
    console.log(await text("status"));
    assert.equal(await text("title"), "Recovery verified");
  }
  await page.route("https://api.devnet.solana.com/**", (r) => r.abort());
  await page.click("#primary");
  await page.locator("#primary:enabled").waitFor();
  assert.match(await text("status"), /Live check failed/);
  await page.selectOption("#asset", "custom");
  await page.fill("#lock", "invalid");
  await page.click("#primary");
  await wait("Check failed");
  await page.click("#proof");
  await page.click("#primary");
  await wait("Signature valid");
  await page.click("#primary");
  await wait("Change rejected");
  assert.equal(await page.locator("#fields dd").count(), 4);
  await page.click("#primary");
  await wait("Test a proof");
  await page.click("#replay");
  await page.selectOption("#asset", "token");
  await wait("Record checked");
  for (const width of [320, 390, 540, 768, 781, 810, 960, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    if (width === 390)
      await page.screenshot({
        path: "node_modules/mobile.png",
        fullPage: true,
      });
  }
  await checkFilm(browser, "http://127.0.0.1:" + server.address().port + "/");
  await readinessChecks(browser, "http://127.0.0.1:" + server.address().port + "/");
  await checkChallenge(browser, "http://127.0.0.1:" + server.address().port + "/");
  await walletCheck(browser, "http://127.0.0.1:" + server.address().port + "/");
  assert.deepEqual(errors, []);
  console.log("Browser regression checks passed");
} finally {
  await browser.close();
  server.close();
}
