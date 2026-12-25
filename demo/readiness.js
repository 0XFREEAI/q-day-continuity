import { address, examples, inspectWallet } from "./inventory.js";
const $ = (id) => document.getElementById(id);
const show = (id, value) => ($(id).textContent = value);
const short = (s) => s.slice(0, 6) + "…" + s.slice(-6);
const explorer = (s) =>
  "https://explorer.solana.com/address/" + s + "?cluster=devnet";
const formatSOL = (n) =>
  (BigInt(n) / 1000000000n).toString() +
  ("." + String(BigInt(n) % 1000000000n).padStart(9, "0")).replace(
    /\.?0+$/,
    "",
  );
const stages = [...$("whatIf").children];
let job, report;
for (let i = 0; i < 54; i++) {
  const ring = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "ellipse",
  );
  for (const [key, value] of Object.entries({
    cx: 210,
    cy: 160,
    rx: 165 - 18 * Math.cos(i * 0.23),
    ry: 106,
    transform: "rotate(" + i * 3.333 + " 210 160)",
  }))
    ring.setAttribute(key, value);
  $("orbits").append(ring);
}
function reset() {
  job?.abort();
  job = report = null;
  $("scanResult").hidden = $("reportURL").hidden = true;
  $("readiness").classList.remove("reading");
  $("inspectKey").disabled = false;
  $("inspectKey").textContent = "Check readiness →";
  $("holdings").replaceChildren();
  $("reportURL").value = "";
  show("scanStatus", "");
  show("radarCount", "—");
  show("shareReport", "Copy report link");
}
function forgetLink() {
  if (location.hash.startsWith("#readiness?"))
    history.replaceState(null, "", "#readiness");
}
$("scanKey").oninput = () => {
  forgetLink();
  reset();
};
$("clearReport").onclick = () => {
  forgetLink();
  reset();
  $("scanKey").value = "";
  $("scanKey").focus();
};
function scenario(i) {
  stages.forEach((button, j) =>
    button.setAttribute("aria-pressed", String(i === j)),
  );
  const locked = report.vaults.filter((v) => v.status === "Locked");
  const mapped = locked.filter((v) => v.token);
  const past = mapped.filter(
    (v) => BigInt(report.fromSlot) > BigInt(v.cutoff),
  ).length;
  if (!locked.length) {
    show(
      "outcome",
      [
        "No active locked vault was found for this owner. Q-Day cannot move directly held assets if the original wallet goes offline.",
        "A recovery key only works for assets locked in its vault. Enroll and lock while you can still sign with the original wallet.",
        "There is no locked vault here for a guardian policy to recover. Check your wallet provider’s backup options.",
      ][i],
    );
    return;
  }
  show(
    "outcome",
    [
      "The original wallet can stay offline for an enrolled claim. Direct balances remain outside the vault. Only previously locked assets have a Q-Day recovery path.",
      "Matched token accounts past cutoff: " +
        past +
        " of " +
        locked.length +
        ". For eligible vaults, open the backup with a different funded wallet. The active recovery key authorizes the destination and the new wallet signs. Check the live vault before claiming.",
      "Guardian policies confirmed for " +
        locked.filter((v) => v.guardians).length +
        " of " +
        locked.length +
        " locked vaults. Two matching votes can start a delayed replacement. The new key must prove possession. Without a backup or a configured fallback, funds may be stranded. Guardian availability is unknown.",
    ][i],
  );
}
stages.forEach((b, i) => (b.onclick = () => scenario(i)));
function group(title, rows, empty) {
  const section = document.createElement("section"),
    heading = document.createElement("h4");
  heading.textContent = title;
  section.append(heading);
  for (const [key, label, detail] of rows) {
    const el = document.createElement("div"),
      a = document.createElement("a"),
      name = document.createElement("b"),
      value = document.createElement("span");
    a.href = explorer(key);
    a.target = "_blank";
    a.rel = "noreferrer";
    a.title = key;
    a.textContent = short(key) + " ↗";
    name.textContent = label;
    value.textContent = detail;
    el.append(a, name, value);
    section.append(el);
  }
  if (!rows.length) {
    const note = document.createElement("small");
    note.textContent = empty;
    section.append(note);
  }
  $("holdings").append(section);
}
function render(r) {
  report = r;
  const direct = r.assets.filter((a) => a.custody === "wallet").length;
  show(
    "scanScope",
    "Slots " +
      r.fromSlot.toLocaleString("en-US") +
      " – " +
      r.throughSlot.toLocaleString("en-US") +
      " · Separate finalized reads",
  );
  $("inspected").href = explorer(r.owner);
  show("inspected", short(r.owner) + " ↗");
  show("radarCount", r.vaults.filter((v) => v.status === "Locked").length);
  show("addressSol", formatSOL(r.lamports));
  show("directCount", direct);
  show("vaultCount", r.assets.length - direct);
  show("defiCount", r.positions.length);
  show(
    "visibilityInfo",
    (r.accountExists
      ? "This account is visible on devnet. "
      : "No live base account was found. Token accounts and vaults can still exist. ") +
      "The address, balances and transaction history are public. This cannot tell us who has the keys or whether a future quantum attack will succeed.",
  );
  show("scanWarnings", r.warnings.join(" "));
  group(
    "Vaults registered by this address",
    r.vaults.map((v) => [
      v.frame,
      v.status,
      v.status === "Recovered"
        ? "Claim slot " + v.claimSlot
        : v.status === "Registered"
          ? "No deposit locked · Cutoff " + v.cutoff
          : formatSOL(v.depositFloor) +
            " SOL minimum · Cutoff " +
            v.cutoff +
            (v.token ? " · Asset matched" : " · Asset unchecked") +
            (v.guardians
              ? " · 2 of 3 guardians · " + v.delaySlots + " slots"
              : v.guardians === false
                ? " · No guardian policy"
                : " · Policy unknown"),
    ]),
    "No Q-Day vault registrations found.",
  );
  group(
    "Token accounts",
    r.assets.map((a) => [
      a.account,
      (a.custody === "wallet" ? "Direct" : "Vault") + " · " + a.program,
      a.raw +
        " raw units · Mint " +
        short(a.mint) +
        (a.frozen ? " · Frozen" : ""),
    ]),
    "No positive balances found in the checked accounts.",
  );
  group(
    "Orca & Raydium positions",
    r.positions.map((p) => [
      p.address,
      p.protocol + " · " + (p.custody === "wallet" ? "Direct" : "Vault"),
      "Ticks " + p.lower + " to " + p.upper + " · Liquidity " + p.liquidity,
    ]),
    r.warnings.length
      ? "No verified matches in completed checks."
      : "No supported positions detected. Other DeFi protocols are outside this scan.",
  );
  show(
    "scanNotes",
    r.scope +
      " Positions are linked to token accounts above and are not additional balances.",
  );
  scenario(0);
  $("scanResult").hidden = false;
  show(
    "scanStatus",
    r.warnings.length
      ? "Partial inventory. See coverage notes below."
      : "Devnet inventory loaded ↓",
  );
}
async function scan() {
  reset();
  let key;
  try {
    key = address($("scanKey").value.trim());
  } catch {
    show("scanStatus", "Enter a valid public Solana address. No request sent.");
    return;
  }
  const active = (job = new AbortController());
  $("readiness").classList.add("reading");
  $("inspectKey").disabled = true;
  show("inspectKey", "Reading…");
  show("scanStatus", "Checking finalized accounts on Solana devnet…");
  try {
    const r = await inspectWallet(key, active.signal);
    if (job === active) render(r);
  } catch {
    if (job === active) {
      reset();
      show(
        "scanStatus",
        "Could not verify devnet data. Check the network or retry in a moment.",
      );
    }
  } finally {
    if (job === active) {
      $("readiness").classList.remove("reading");
      $("inspectKey").disabled = false;
      show("inspectKey", "Check readiness →");
    }
  }
}
$("scanForm").onsubmit = (e) => {
  e.preventDefault();
  scan();
};
for (const [id, key] of [
  ["loadVault", "vault"],
  ["loadRecipient", "recipient"],
])
  $(id).onclick = () => {
    forgetLink();
    $("scanKey").value = examples[key];
    scan();
  };
$("saveReport").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  a.download = "Q-Day-readiness-" + report.throughSlot + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
$("shareReport").onclick = async () => {
  const current = report,
    url = new URL("./", location.href);
  url.hash = "readiness?address=" + report.owner;
  try {
    await navigator.clipboard.writeText(url.href);
    if (report === current) show("shareReport", "Link copied ✓");
  } catch {
    if (report === current) {
      $("reportURL").value = url.href;
      $("reportURL").hidden = false;
      $("reportURL").select();
    }
  }
};
function route() {
  if (!location.hash.startsWith("#readiness?")) return;
  reset();
  $("readiness").scrollIntoView();
  const input = new URLSearchParams(location.hash.split("?")[1]).get("address");
  try {
    $("scanKey").value = String(address(input || ""));
    show(
      "scanStatus",
      "Shared address. Select Check readiness to fetch current devnet data.",
    );
  } catch {
    $("scanKey").value = "";
    show("scanStatus", "Invalid report link. No request sent.");
  }
}
window.addEventListener("hashchange", route);
route();
