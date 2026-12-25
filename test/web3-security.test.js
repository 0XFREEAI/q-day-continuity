import { test } from "node:test";
import assert from "node:assert/strict";
import { monitor } from "../tools/web3-security.mjs";
import source from "../runtime/upstream.json" with { type: "json" };

function feed({ npm = {}, osv = {}, integrity = source.integrity, status = 200 } = {}) {
  return async (url, opts) => {
    const response = !opts.body ? { ...source, dist: { integrity } }
      : url.includes("osv.dev") ? osv : npm;
    return Response.json(response, { status });
  };
}
test("monitor requires matched registry metadata and two clean feeds", async () => {
  assert.match(await monitor(feed()), /no advisories/);
  await assert.rejects(monitor(feed({ integrity: "changed" })), /integrity/);
  await assert.rejects(monitor(feed({ status: 503 })), /503/);
  await assert.rejects(monitor(feed({ osv: { unexpected: true } })), /format/);
  await assert.rejects(monitor(feed({ osv: { vulns: [{id:"OSV-test"}] } })), /OSV-test/);
  await assert.rejects(monitor(feed({ npm: { [source.name]: [{id:123}] } })), /123/);
});
