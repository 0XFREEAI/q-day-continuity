import {
  Connection,
  PublicKey,
  Transaction,
} from "@qdayguy/q-day-continuity/web3";
import { decodeVaultFrame } from "@qdayguy/q-day-continuity/client";
import {
  DEVNET_PROGRAM,
  DEVNET_GENESIS,
  verifyDevnetRecovery,
} from "@qdayguy/q-day-continuity/devnet";
import { cases } from "./cases.js";
import { drawAward } from "./award.js";

const $ = (id) => document.getElementById(id);
const program = new PublicKey(DEVNET_PROGRAM);
const rpc = new Connection("https://api.devnet.solana.com", {
  commitment: "finalized",
  disableRetryOnRateLimit: true,
  fetch: (url, opts) =>
    fetch(url, { ...opts, signal: AbortSignal.timeout(15000) }),
});
const explorer = (type, key) =>
  "https://explorer.solana.com/" + type + "/" + key + "?cluster=devnet";
const short = (s) => s.slice(0, 6) + "…" + s.slice(-6);
const number = (n) => n.toLocaleString("en-US");
const sol = (n) =>
  (n / 1000000000n).toString() +
  ("." + String(n % 1000000000n).padStart(9, "0")).replace(/\.?0+$/, "");
const modal = $("certificate");
$("programLink").href = explorer("address", program);
let lastSlot = 0,
  visible = false,
  lastAttempt = 0;

async function refreshBoard() {
  if ($("reloadBoard").disabled) return;
  $("reloadBoard").disabled = true;
  lastAttempt = Date.now();
  $("boardStatus").textContent = "Reading finalized vault accounts…";
  try {
    if ((await rpc.getGenesisHash()) !== DEVNET_GENESIS)
      throw Error("Wrong network");
    const { context, value } = await rpc.getProgramAccounts(program, {
      commitment: "finalized",
      withContext: true,
      filters: [{ dataSize: 209 }],
    });
    if (!Number.isSafeInteger(context.slot) || context.slot < lastSlot)
      throw Error("Stale response");
    const records = [];
    for (const { pubkey, account } of value) {
      const r = decodeVaultFrame(account);
      // The legacy snapshot instruction uses the same Anchor account type.
      const [legacy] = PublicKey.findProgramAddressSync(
        [new TextEncoder().encode("pq"), r.owner.toBytes()],
        program,
      );
      if (legacy.equals(pubkey)) continue;
      if (
        r.floors[2] > 1n ||
        r.migrated !== r.recovered > 0n ||
        r.recovered > BigInt(context.slot) ||
        (r.migrated && !r.floors[2])
      )
        throw Error("Unexpected frame");
      records.push({
        frame: pubkey,
        slot: Number(r.recovered),
        floor: r.floors[0],
        locked: !!r.floors[2] && !r.migrated,
      });
    }
    const done = records.filter((r) => r.slot).sort((a, b) => b.slot - a.slot);
    const locked = records.filter((r) => r.locked).length;
    $("totalVaults").textContent = number(records.length);
    $("lockedVaults").textContent = number(locked);
    $("recoveredVaults").textContent = number(done.length);
    $("floorSOL").textContent = sol(done.reduce((sum, r) => sum + r.floor, 0n));
    $("distribution").hidden = !records.length;
    [done.length, locked].forEach((n, i) => {
      $("distribution").children[i].style.width =
        (100 * n) / Math.max(records.length, 1) + "%";
    });
    $("recent").replaceChildren();
    for (const { frame, slot } of done.slice(0, 4)) {
      const row = document.createElement("div");
      const link = document.createElement("a");
      link.textContent = short(String(frame));
      link.href = explorer("address", frame);
      link.target = "_blank";
      link.rel = "noreferrer";
      const time = document.createElement("span");
      time.textContent = "Slot " + number(slot);
      const view = document.createElement("button");
      view.textContent = "Verify ↗";
      view.onclick = () => certificate({ frame, slot });
      row.append(link, time, view);
      $("recent").append(row);
    }
    if (!done.length) $("recent").textContent = "No recoveries at this slot.";
    lastSlot = context.slot;
    $("boardStatus").textContent =
      "Finalized at slot " +
      number(lastSlot) +
      "  ·  " +
      new Date().toISOString().slice(11, 19) +
      " UTC";
  } catch {
    $("boardStatus").textContent =
      "Devnet unavailable. " +
      (lastSlot
        ? "Showing previous snapshot at slot " + number(lastSlot) + "."
        : "Refresh to retry.");
  } finally {
    $("reloadBoard").disabled = false;
  }
}
$("reloadBoard").onclick = refreshBoard;
function poll() {
  if (
    visible &&
    !document.hidden &&
    !modal.open &&
    Date.now() - lastAttempt >= 60000
  )
    refreshBoard();
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  poll();
}).observe($("dashboard"));
setInterval(poll, 5000);
document.addEventListener("visibilitychange", poll);

let sessionFrame;
export function progress(state, frame, claim) {
  sessionFrame = frame && String(frame);
  const n = ["Registered", "Locked", "Recovered"].indexOf(state) + 1;
  $("progressLabel").textContent = n
    ? n + " / 4   ·   " + state
    : "Challenge guide";
  [...$("journey").children].forEach((el, i) => {
    el.classList.toggle("passed", i < n);
    el.classList.toggle("current", i === n);
  });
  for (const id of ["finish", "getCert"]) {
    $(id).hidden = n !== 3;
    $(id).onclick =
      n === 3 ? () => certificate({ frame, slot: Number(claim) }) : null;
  }
}
progress();

// Discovery is only a hint. The SDK must independently verify both signed wires.
async function discover(frame, slot, signal) {
  const list = (
    await rpc.getSignaturesForAddress(frame, { limit: 64 }, "finalized")
  ).filter((r) => !r.err);
  const candidates = list.filter((r) => r.slot < slot);
  // Try seven staging transactions (standard) or six (prepared key) first.
  if (candidates.length >= 7)
    candidates.unshift(...candidates.splice(6, 2).reverse());
  for (const entry of candidates.slice(0, 16)) {
    signal.throwIfAborted();
    const tx = await rpc.getParsedTransaction(entry.signature, {
      commitment: "finalized",
      maxSupportedTransactionVersion: 0,
    });
    if (
      !tx?.transaction.message.instructions.some(
        (ix) =>
          ix.programId.equals(program) &&
          ix.data === "Fs2bSGantRa" &&
          ix.accounts.some((key) => key.equals(frame)),
      )
    )
      continue;
    for (const hit of list.filter((r) => r.slot === slot).slice(0, 4)) {
      signal.throwIfAborted();
      const proof = await verifyDevnetRecovery(
        { PublicKey, Transaction },
        { lock: entry.signature, claim: hit.signature },
        { signal },
      );
      if (proof.frame === String(frame) && proof.claimSlot === slot)
        return proof;
    }
  }
  throw Error("No matching pair");
}
let active;
function stop() {
  active?.abort();
  active = null;
}
function clearCertificate() {
  stop();
  $("certBody").hidden = $("retryCert").hidden = $("publicUrl").hidden = true;
  $("copyCert").textContent = "Copy proof link";
}
// The native close event is queued. Clean up synchronously so a late event
// cannot erase a proof URL opened immediately after dismissal.
function dismiss() {
  modal.close();
  clearCertificate();
  poll();
  if (location.hash.startsWith("#certificate?"))
    history.replaceState(null, "", location.pathname + location.search);
}
$("dismiss").onclick = dismiss;
modal.oncancel = (event) => {
  event.preventDefault();
  dismiss();
};
export async function certificate(input) {
  clearCertificate();
  const job = (active = new AbortController());
  $("certStatus").textContent =
    "Checking the finalized lock and claim on Solana devnet…";
  if (!modal.open) modal.showModal();
  try {
    const r = input.slot
      ? await discover(input.frame, input.slot, job.signal)
      : await verifyDevnetRecovery({ PublicKey, Transaction }, input, {
          signal: job.signal,
        });
    await document.fonts.ready;
    if (job !== active) return;
    const url = new URL("./", location.href);
    url.hash =
      "certificate?" + new URLSearchParams({ lock: r.lock, claim: r.claim });
    const amount = sol(BigInt(r.lamports));
    drawAward($("award"), r, amount);
    $("award").setAttribute(
      "aria-label",
      "Verified recovery of " +
        amount +
        " devnet SOL at slot " +
        r.claimSlot +
        ". Original wallet absent from claim.",
    );
    $("certStatus").textContent =
      "Verified on devnet · Claim slot " + number(r.claimSlot);
    $("lockTx").href = explorer("tx", r.lock);
    $("claimTx").href = explorer("tx", r.claim);
    $("frameLink").href = explorer("address", r.frame);
    $("publicUrl").value = url.href;
    $("copyCert").onclick = async () => {
      try {
        await navigator.clipboard.writeText(url.href);
        if (active === job) $("copyCert").textContent = "Link copied ✓";
      } catch {
        if (active === job) {
          $("publicUrl").hidden = false;
          $("publicUrl").select();
        }
      }
    };
    $("tweetCert").href =
      "https://twitter.com/intent/tweet?" +
      new URLSearchParams({
        text:
          "A Q-Day vault recovered " +
          amount +
          " SOL on Solana devnet. The original wallet didn’t sign the claim. Verify both transactions ↓",
        url: url.href,
      });
    $("saveCert").onclick = () => {
      const a = document.createElement("a");
      a.href = $("award").toDataURL("image/png");
      a.download = "Q-Day-devnet-" + r.claimSlot + ".png";
      a.click();
    };
    $("certBody").hidden = false;
    if (sessionFrame === r.frame) {
      $("progressLabel").textContent = "4 / 4   ·   Recovery verified";
      $("journey").lastElementChild.className = "passed";
      lastAttempt = 0;
    }
  } catch {
    if (active !== job) return;
    $("certStatus").textContent =
      "Unverified. Check both signatures or retry after finalization. For older vaults, enter the lock and claim in Recovery lab.";
    $("retryCert").hidden = false;
    $("retryCert").onclick = () => certificate(input);
  }
}
$("sample").onclick = () =>
  certificate(cases.find((c) => c.id === "phantom-solflare"));
function route() {
  if (location.hash.startsWith("#certificate?")) {
    const query = new URLSearchParams(location.hash.slice(13));
    certificate({ lock: query.get("lock"), claim: query.get("claim") });
  } else if (modal.open) dismiss();
}
window.addEventListener("hashchange", route);
route();
