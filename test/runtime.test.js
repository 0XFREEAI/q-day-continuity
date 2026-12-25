import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createServer } from "node:http";
import { Connection } from "@qdayguy/q-day-continuity/web3";
import { checkSubscriptions, subscribe } from "../tools/subscription-check.mjs";
import codec from "../runtime/notifications.cjs";

test("slot notification and unsubscribe over a local WebSocket", () =>
  checkSubscriptions(url => subscribe(Connection, url)));

test("Solana notifications stay separate from ordinary replies and lifecycle events", () => {
  const decode = msg => codec.decode(codec.encode(msg));
  const params = { subscription: 0, result: null };
  for (const name of ["slot", "account", "program", "logs", "signature", "slotsUpdates", "root"]) {
    const method = name + "Notification";
    assert.deepEqual(decode({ jsonrpc: "2.0", method, params }), { notification: method, params });
  }
  const reply = { jsonrpc: "2.0", id: 3, result: 42 };
  assert.deepEqual(decode(reply), reply);
  for (const invalid of [{method:"close"}, {id:1}, {notification:"open"}, {params:[]}])
    assert.equal(decode({jsonrpc:"2.0", method:"slotNotification", params, ...invalid}), null);
});

test("Web3.js distribution files match the reviewed upstream build", () => {
  const read = name => readFileSync(new URL("../runtime/" + name, import.meta.url));
  for (const [name, digest] of Object.entries(JSON.parse(read("checksums.json")))) {
    let source = read(name).toString();
    if (name === "browser.js" || name === "index.cjs") {
      const arg = name === "browser.js" ? "notifications" : "require('./notifications.cjs')";
      const lookup = name === "browser.js" ? "finalizedHistory" : "require('./history.cjs')";
      const patch = "      const archived = await " + lookup + "(this, rawSignature);\n      if (archived) return archived;\n";
      assert.ok(source.includes(patch));
      source = source.replace(patch, "").replace("import finalizedHistory from './history.cjs';\n", "");
      const call = "super(webSocketFactory, address, options, generate_request_id";
      assert.ok(source.includes(call + ", " + arg + ");"));
      source = source.replace(call + ", " + arg + ");", call + ");")
        .replace("import notifications from './notifications.cjs';\n", "");
    }
    assert.equal(createHash("sha256").update(source).digest("hex"), digest);
  }
});

test("Web3.js and Jayson handle JSON-RPC results and errors", async t => {
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { id, method } = JSON.parse(body);
    const response = method === "getSlot"
      ? { result: 123 }
      : { error: { code: -32000, message: "test refusal" } };
    res.end(JSON.stringify({ jsonrpc: "2.0", id, ...response }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const rpc = new Connection("http://127.0.0.1:" + server.address().port);
  assert.equal(await rpc.getSlot(), 123);
  await assert.rejects(rpc.getBlockHeight(), /test refusal/);
});
