import "./field.js";
import { PublicKey, Transaction } from "@solana/web3.js";
import { ml_dsa44 as dsa } from "@noble/post-quantum/ml-dsa.js";
import {
  verifyDevnetPair,
  verifyDevnetRecovery,
  vaultPayload,
  DEVNET_GENESIS,
  DEVNET_PROGRAM,
} from "../src/devnet.js";
import { cases } from "./cases.js";

const web3 = { PublicKey, Transaction };
const $ = (id) => document.getElementById(id);
const show = (id, text) => ($(id).textContent = text);
const short = (s) => s.slice(0, 4) + "…" + s.slice(-4);
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (bytes) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
const random = () => crypto.getRandomValues(new Uint8Array(32));
const key = (bytes) => new PublicKey(bytes).toBase58();

for (let i = 0; i < 58; i++) {
  const path = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "ellipse",
  );
  for (const [attr, v] of Object.entries({
    cx: 360,
    cy: 149,
    rx: 205 - 1.9 * i,
    ry: 38 + i * 0.92,
    transform: "rotate(" + (i - 28.5) * 1.16 + " 360 149)",
    "stroke-width": 1.1,
  }))
    path.setAttribute(attr, v);
  $("weave").append(path);
}
for (const c of cases) $("asset").add(new Option(c.name, c.id));
const custom = new Option("Custom signatures", "custom");
$("asset").add(custom);
let run, mode, current, receipt, from, example;
function inspect(title, fields) {
  $("inspect").hidden = false;
  show("inspectTitle", title);
  $("fields").replaceChildren(
    ...Object.entries(fields).flatMap(([label, value]) => {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}
const fresh = () => {
  $("inspect").hidden = true;
  delete $("primary").dataset.reset;
  run?.abort();
  run = new AbortController();
  $("primary").disabled = false;
  $("secondary").hidden = true;
  $("download").disabled = true;
  receipt = example = null;
  $("rows").replaceChildren();
  for (const id of ["owner", "vault", "new", "amount", "paid", "slot"])
    show(id, "—");
  return run;
};
function checks(labels, count = 0, last = false) {
  $("checks").replaceChildren(
    ...labels.map((label, i) => {
      const li = document.createElement("li"),
        mark = document.createElement("span");
      if (i < count)
        li.className = last && i === labels.length - 1 ? "reject" : "pass";
      mark.textContent = i < count ? "✓" : String(i + 1);
      li.append(mark, label);
      return li;
    }),
  );
}
function primary(label) {
  const arrow = document.createElement("span");
  arrow.textContent = "→";
  $("primary").replaceChildren(label, arrow);
}
function row(label, sig, slot) {
  const div = document.createElement("div"),
    id = document.createElement("code"),
    link = document.createElement("a");
  div.className = "row";
  id.textContent = sig.slice(0, 9) + "…" + sig.slice(-8);
  id.title = sig;
  link.href = "https://explorer.solana.com/tx/" + sig + "?cluster=devnet";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Explorer ↗";
  link.setAttribute("aria-label", label + " on Solana Explorer");
  div.append(label + " · " + slot.toLocaleString("en-US"), id, link);
  $("rows").append(div);
}
const chain = [
  "Both transaction signatures",
  "Vault address and owner change",
  "Original wallet absent from claim",
  "Token amount and SOL payout",
];
const local = [
  "Create disposable recovery key",
  "Sign the vault message",
  "Verify the original destination",
  "Reject a changed destination",
];
function display(r, live) {
  inspect("Inspect vault accounts", {
    "Original wallet": r.original,
    "Vault frame": r.frame,
    "New authority": r.destination,
    "Token account": r.tokenAccount,
    Mint: r.mint,
    Program: r.program,
  });
  receipt = r;
  snippet({ ...r, name: current?.name || "Custom claim" });
  from = live ? "live-rpc" : "saved-record";
  show("owner", short(r.original));
  show("vault", short(r.frame));
  show("new", short(r.destination));
  show(
    "amount",
    r.rawAmount === "1" && ["orca", "raydium"].includes(current?.id)
      ? "1 position NFT"
      : r.rawAmount + " raw",
  );
  show("paid", r.lamports / 1e9 + " SOL");
  show("slot", r.claimSlot.toLocaleString("en-US"));
  show("source", live ? "Finalized · Live RPC" : "Saved devnet record");
  show("title", live ? "Recovery verified" : "Record checked");
  show(
    "description",
    current?.id === "phantom-solflare"
      ? "Solflare recovered 0.001 SOL and control of 100 SPL units without Phantom signing the claim. Wallet names come from the browser test. Signatures identify addresses."
      : "The new wallet signed the recovery. The original wallet was absent from the claim.",
  );
  checks(chain, 4);
  $("rows").replaceChildren();
  row("Lock", r.lock, r.lockSlot);
  row("Recovery", r.claim, r.claimSlot);
  $("download").disabled = false;
  primary(live ? "Check again" : "Verify on devnet");
  show(
    "status",
    live
      ? "Both transactions were read from Solana devnet at " +
          new Date().toISOString().slice(11, 19) +
          " UTC."
      : "Checked locally against saved records. Run a live check to refresh from devnet.",
  );
}
function modeUI(proof) {
  document
    .querySelector(".scene")
    .setAttribute("aria-label", proof ? "Local proof" : "Vault transfer");
  document
    .querySelector(".scene svg")
    .setAttribute(
      "aria-label",
      proof
        ? "Key, signed message and destination"
        : "Original wallet, vault and destination",
    );
  mode = proof ? "proof" : "replay";
  for (const id of ["proof", "replay"])
    $(id).setAttribute("aria-pressed", String(id === mode));
  $("choice").hidden = $("receipt").hidden = proof;
  $("learn").hidden = !proof;
  $("custom").hidden = proof || $("asset").value !== "custom";
  const labels = proof
    ? [
        "Local experiment",
        "Signing key",
        "Vault message",
        "Destination",
        "Public key",
        "Signature",
        "Digest",
      ]
    : [
        "Vault transfer",
        "Original wallet",
        "Q-Day vault",
        "New wallet",
        "Token balance",
        "SOL returned",
        "Recovery slot",
      ];
  ["diagramLabel", "left", "middle", "right", "m1", "m2", "m3"].forEach(
    (id, i) => show(id, labels[i]),
  );
}
async function replay() {
  const task = fresh();
  modeUI(false);
  checks(chain);
  primary("Verify on devnet");
  show("title", "Verify a recovery");
  show(
    "description",
    "Check ownership and balances across a lock and recovery transaction.",
  );
  current = cases.find((c) => c.id === $("asset").value);
  snippet(current || { ...cases.find((c) => c.id === "token"), name: "Sample Token-2022" });
  if (!current) {
    show("source", "Custom · Devnet");
    show(
      "status",
      "Use two public transaction signatures. Never paste a private key.",
    );
    return;
  }
  show("source", "Saved devnet record");
  show("status", "Checking signed records…");
  $("primary").disabled = true;
  try {
    const data = await (
      await fetch("./records/" + current.id + ".json", { signal: task.signal })
    ).json();
    if (run === task) display(verifyDevnetPair(web3, current, data), false);
  } catch {
    if (run === task)
      show("status", "Saved record unavailable or invalid. Try a live check.");
  } finally {
    if (run === task) $("primary").disabled = false;
  }
}
async function live() {
  const ids = current ?? {
    lock: $("lock").value.trim(),
    claim: $("claim").value.trim(),
  };
  if (!current) {
    fresh();
    modeUI(false);
  }
  const active = run;
  $("primary").disabled = true;
  show("status", "Checking finalized records on devnet…");
  try {
    const r = await verifyDevnetRecovery(web3, ids, { signal: active.signal });
    if (run === active) display(r, true);
  } catch (err) {
    if (run !== active) return;
    if (receipt) {
      show(
        "source",
        from === "live-rpc" ? "Previous RPC result" : "Saved devnet record",
      );
      show("title", "Live check failed");
      show(
        "status",
        "Live check failed. Showing the previous record only. Retry or inspect Explorer.",
      );
    } else {
      show("title", "Check failed");
      checks(chain);
      show(
        "status",
        "Unable to verify this pair. Check the signatures and devnet availability.",
      );
    }
  } finally {
    if (run === active) $("primary").disabled = false;
  }
}
function sandbox() {
  fresh();
  modeUI(true);
  show("source", "Browser only · No funds");
  show("title", "Test a proof");
  show(
    "description",
    "Sign a sample recovery with ML-DSA-44, then change the destination to see why the proof fails.",
  );
  show("status", "Keys stay in this tab. No wallet or RPC is involved.");
  primary("Generate & sign");
  checks(local);
}
async function sign() {
  const task = run;
  $("primary").disabled = true;
  const { publicKey, secretKey } = dsa.keygen();
  try {
    const fields = {
      program: new PublicKey(DEVNET_PROGRAM).toBytes(),
      frame: random(),
      owner: random(),
      state: random(),
      keyHash: await sha(publicKey),
      domain: await sha(new TextEncoder().encode(DEVNET_GENESIS)),
      cutoff: 500n,
      destination: random(),
    };
    const msg = await sha(vaultPayload("recover", fields));
    const signature = dsa.sign(msg, secretKey);
    if (run !== task) return;
    if (!dsa.verify(signature, msg, publicKey)) throw Error("Proof rejected");
    example = { signature, publicKey, fields, msg };
    inspect("Inspect signed proof", {
      "Key fingerprint": hex(fields.keyHash),
      "Signed digest": hex(msg),
      "Signed destination": key(fields.destination),
    });
    show("owner", short(hex(fields.keyHash)));
    show("vault", short(hex(msg)));
    show("new", short(key(fields.destination)));
    show("amount", publicKey.length + " B");
    show("paid", signature.length + " B");
    show("slot", "SHA-256");
    checks(local, 3);
    show("title", "Signature valid");
    primary("Change destination");
    show(
      "description",
      "The proof binds this destination to the vault message. Try replacing it while keeping the same signature.",
    );
    show(
      "status",
      "The disposable signing key has been cleared from the demo buffer.",
    );
    $("secondary").hidden = false;
    show("secondary", "Reset sandbox");
  } finally {
    secretKey.fill(0);
    if (run === task) $("primary").disabled = false;
  }
}
async function change() {
  const task = run;
  const { fields, signature, publicKey } = example;
  const destination = random();
  const msg = await sha(vaultPayload("recover", { ...fields, destination }));
  if (run !== task) return;
  if (dsa.verify(signature, msg, publicKey))
    throw Error("Unexpected acceptance");
  inspect("Compare proof digests", {
    "Signed digest": hex(example.msg),
    "Changed digest": hex(msg),
    "Signed destination": key(fields.destination),
    "Changed destination": key(destination),
  });
  show("new", short(key(destination)));
  show("vault", short(hex(msg)));
  checks(local, 4, true);
  show("title", "Change rejected");
  show(
    "description",
    "The destination changed, so the signed message no longer matches. The original signature failed verification.",
  );
  show("status", "Local proof experiment complete. No on-chain state changed.");
  primary("Start over");
  example = null;
  $("secondary").hidden = true;
  $("primary").dataset.reset = "yes";
}
$("primary").onclick = async () => {
  if (mode === "replay") return live();
  try {
    if ($("primary").dataset.reset === "yes") {
      sandbox();
      return;
    }
    if (example) await change();
    else await sign();
  } catch {
    sandbox();
    show(
      "status",
      "Proof check failed. Use a current browser over HTTPS and retry.",
    );
  }
};
$("download").onclick = () => {
  if (!receipt) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ source: from, receipt }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "qday-devnet-" + receipt.claimSlot + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("asset").onchange = $("replay").onclick = replay;
$("proof").onclick = $("secondary").onclick = sandbox;
for (const id of ["lock", "claim"])
  $(id).oninput = () => {
    if (!current) replay();
  };

function snippet(item) {
  const local = item.id === "phantom-solflare" || current?.id === "phantom-solflare";
  show("install", local
    ? "git clone https://github.com/0XFREEAI/q-day-continuity.git\ncd q-day-continuity\nnpm ci --ignore-scripts"
    : "npm install @qdayguy/q-day-continuity@0.3.0-rc.1 @solana/web3.js@1.98.4");
  show("snippetName", item.name + " / verify.mjs");
  show(
    "snippet",
    `import * as web3 from "@solana/web3.js";
import { verifyDevnetRecovery }
  from "${local ? "./src/devnet.js" : "@qdayguy/q-day-continuity/devnet"}";

const receipt = await verifyDevnetRecovery(web3, {
  lock: "${item.lock}",
  claim: "${item.claim}"
});
console.table(receipt);`,
  );
}
for (const [button, source] of [
  ["copyInstall", "install"],
  ["copyCode", "snippet"],
]) {
  $(button).onclick = async () => {
    try {
      await navigator.clipboard.writeText($(source).textContent);
      show(
        "copyStatus",
        source === "install" ? "Install command copied" : "Example copied",
      );
    } catch {
      const range = document.createRange();
      range.selectNodeContents($(source));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      show("copyStatus", "Text selected. Use your device’s copy command.");
    }
  };
}
const votes = [...document.querySelectorAll(".votes button")];
function policy() {
  const count = votes.filter((v) => v.ariaPressed === "true").length,
    exit = $("proposal").selectedIndex === 1;
  $("delay").disabled = count < 2;
  if (count < 2) $("delay").value = 0;
  const left = 140 - Number($("delay").value);
  show("elapsed", $("delay").value + " / 140");
  show(
    "decision",
    count < 2
      ? count + " of 3 votes. Two matching votes start the delay."
      : left
        ? count +
          " of 3 votes. Advance " +
          left +
          " more slots to reach readiness."
        : exit
          ? "Ready for early exit. The active key must authorize the exit and the destination wallet must sign."
          : "Ready for acceptance. The proposed key must prove possession.",
  );
  $("veto").disabled = count === 0;
}
votes.forEach(
  (v) =>
    (v.onclick = () => {
      v.ariaPressed = String(v.ariaPressed !== "true");
      policy();
    }),
);
function reset() {
  votes.forEach((v) => (v.ariaPressed = "false"));
  policy();
}
$("delay").oninput = policy;
$("proposal").onchange = $("reset").onclick = reset;
$("veto").onclick = () => {
  reset();
  show("decision", "Veto applied. Votes cleared and the waiting period reset.");
};
policy();
replay();
import "./vault.js";
