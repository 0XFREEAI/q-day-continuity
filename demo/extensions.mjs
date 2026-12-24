// Run after building the demo. Supply the unpacked extension directories only.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:http";

const ext = [process.env.PHANTOM_EXTENSION, process.env.SOLFLARE_EXTENSION];
for (const entry of ext) {
  assert(
    entry && !entry.includes(","),
    "Set PHANTOM_EXTENSION and SOLFLARE_EXTENSION to extension code directories",
  );
  const manifest = JSON.parse(
    await readFile(resolve(entry, "manifest.json"), "utf8"),
  );
  console.log(manifest.name, manifest.version);
}
const paths = ext.map((entry) => resolve(entry)).join(",");
const server = createServer(async (req, res) => {
  const file = req.url === "/" ? "/index.html" : req.url;
  if (!/^\/(records\/)?[\w.-]+\.(html|js|css|json|svg|woff2)$/.test(file))
    return res.writeHead(404).end();
  try {
    res.setHeader(
      "Content-Type",
      {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        svg: "image/svg+xml",
        json: "application/json",
        woff2: "font/woff2",
      }[file.split(".").pop()],
    );
    res.end(await readFile("dist" + file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let context;
try {
  context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + paths, "--load-extension=" + paths],
  });
  for (const name of ["Phantom", "Solflare"]) {
    const p = await context.newPage();
    await p.goto("http://127.0.0.1:" + server.address().port + "/");
    const option = p.locator("#provider option").filter({ hasText: name });
    await option.waitFor({ state: "attached", timeout: 12000 });
    await p.selectOption("#provider", { label: name });
    await p.click("#connect");
    await p
      .locator("#feedback")
      .filter({ hasText: name + " did not connect" })
      .waitFor({ timeout: 20000 });
    assert.equal(await p.isVisible("#session"), false);
    assert.equal(await p.isEnabled("#connect"), true);
    console.log(
      name,
      "detected, unauthenticated connection handled. No signing attempted.",
    );
    await p.close();
  }
} finally {
  await context?.close();
  server.close();
}
