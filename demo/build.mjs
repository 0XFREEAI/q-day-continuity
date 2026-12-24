import { build } from "esbuild";
import { cp, copyFile, mkdir } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
for (const [pkg, file, name] of [
  ["@fontsource-variable/manrope", "manrope-latin-wght-normal", "display"],
  ["@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-500-normal", "mono"],
]) {
  await copyFile(
    "node_modules/" + pkg + "/files/" + file + ".woff2",
    "dist/" + name + ".woff2",
  );
  await copyFile(
    "node_modules/" + pkg + "/LICENSE",
    "dist/" + name + "-license.txt",
  );
}
await build({
  entryPoints: ["main.js"],
  alias: { "node:crypto": "./proof-crypto.js" },
  bundle: true,
  inject: ["shim.js"],
  outfile: "dist/app.js",
  define: { "process.env.NODE_ENV": '"production"', global: "globalThis" },
  minify: true,
  legalComments: "eof",
  platform: "browser",
  target: "es2022",
});
