import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createServer } from "node:http";
import { Connection } from "@qdayguy/q-day-continuity/web3";

test("Web3.js distribution files match the reviewed upstream build", () => {
  const read = name => readFileSync(new URL("../runtime/" + name, import.meta.url));
  for (const [name, digest] of Object.entries(JSON.parse(read("checksums.json"))))
    assert.equal(createHash("sha256").update(read(name)).digest("hex"), digest);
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
