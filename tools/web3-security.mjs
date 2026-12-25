import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { name, version, integrity } = JSON.parse(
  readFileSync(new URL("../runtime/upstream.json", import.meta.url)),
);

export async function monitor(request = fetch) {
  if (name !== "@solana/web3.js" || !/^\d+\.\d+\.\d+$/.test(version))
    throw Error("Invalid Web3.js source metadata");
  async function query(url, payload) {
    const res = await request(url, {
      signal: AbortSignal.timeout(20000), redirect: "error",
      ...(payload && { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(payload) }),
    });
    if (!res.ok) throw Error(new URL(url).hostname + " returned " + res.status);
    const data = await res.json();
    if (!data || typeof data !== "object" || Array.isArray(data) || data.error)
      throw Error("Unexpected security feed response");
    return data;
  }
  const [pkg, npm, osv] = await Promise.all([
    query("https://registry.npmjs.org/@solana%2fweb3.js/" + version),
    query("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", { [name]: [version] }),
    query("https://api.osv.dev/v1/query", { package: { name, ecosystem: "npm" }, version }),
  ]);
  if (pkg.name !== name || pkg.version !== version || pkg.dist?.integrity !== integrity)
    throw Error("Web3.js registry metadata or archive integrity changed");
  if (pkg.deprecated) throw Error("Web3.js upstream version is deprecated");
  if (Object.keys(npm).some(k => k !== name) ||
      Object.keys(osv).some(k => !["vulns", "next_page_token"].includes(k)) ||
      !Array.isArray(npm[name] ?? []) || !Array.isArray(osv.vulns ?? []))
    throw Error("Unexpected advisory format");
  const hits = [...(npm[name] ?? []), ...(osv.vulns ?? [])];
  if (hits.length || osv.next_page_token) {
    const ids = hits.map(hit => String(hit.id).replace(/[^a-z0-9-]/gi, "").slice(0,80));
    throw Error("Review Web3.js advisories " + ids.join(", "));
  }
  return name + "@" + version + " integrity matched; npm and OSV returned no advisories";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await monitor());
