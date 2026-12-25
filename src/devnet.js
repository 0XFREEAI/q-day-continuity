export { vaultPayload } from "./vault.js";
/** Browser and Node adapter. Never signs or submits. RPC supplies execution metadata. */
export const DEVNET_PROGRAM = "8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn";
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const endpoint = "https://api.devnet.solana.com";
const tokenPrograms = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA","TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const check = (ok, message) => { if (!ok) throw new Error(message); };
const integer = n => Number.isSafeInteger(n) && n >= 0;

function validateIds({lock,claim}) {
  const valid = s => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s);
  check(valid(lock) && valid(claim) && lock !== claim, "Invalid signature pair");
}

async function rpc(method, params, signal) {
  const response = await fetch(endpoint, {
    method:"POST", redirect:"error", credentials:"omit", referrerPolicy:"no-referrer",
    headers:{"content-type":"application/json"}, signal,
    body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})
  });
  check(response.ok, "Devnet HTTP " + response.status);
  const data = await response.json();
  check(data.id === 1 && data.jsonrpc === "2.0" && !data.error && data.result != null,
    "Devnet record unavailable");
  return data.result;
}

export async function fetchDevnetPair(ids, {signal} = {}) {
  const {lock,claim} = ids;
  validateIds({lock,claim});
  const timeout = AbortSignal.timeout(20000);
  const cancel = signal ? AbortSignal.any([signal,timeout]) : timeout;
  const genesis = await rpc("getGenesisHash", [], cancel);
  check(genesis === DEVNET_GENESIS, "Wrong cluster");
  const read = sig => rpc("getTransaction",[sig,{encoding:"base64",commitment:"finalized",maxSupportedTransactionVersion:0}],cancel);
  return {genesis,lock:await read(lock),claim:await read(claim)};
}

function transaction(web3, entry, id, discriminator) {
  check(entry.version === "legacy" && integer(entry.slot) && entry.slot > 0 &&
    entry.meta?.err === null && entry.transaction?.[1] === "base64", "Invalid transaction status");
  const encoded = entry.transaction[0];
  check(typeof encoded === "string" && encoded.length <= 1644, "Invalid transaction size");
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  check(bytes.length <= 1232, "Oversized transaction");
  const tx = web3.Transaction.from(bytes);
  const msg = tx.compileMessage();
  const wire = tx.serialize({requireAllSignatures:true,verifySignatures:true});
  check(wire.length === bytes.length && wire.every((b,i)=>b===bytes[i]), "Noncanonical wire data");
  const sig = tx.signature;
  check(sig.length === 64 && base58(sig) === id, "Signature mismatch");
  const keys = msg.accountKeys.map(String);
  const instructions = msg.instructions.filter(i=>keys[i.programIdIndex]===DEVNET_PROGRAM);
  const release = instructions.length===2 && instructions[1].data==="gkXf8BJGaXp" &&
     instructions[1].accounts.join(",") === [instructions[0].accounts[6],instructions[0].accounts[5]].join(",");
  if (release) instructions.pop();
  check(instructions.length === 1 && instructions[0].data === discriminator, "Unexpected vault instruction");
  const [vault,signer,token,program] = instructions[0].accounts;
  check([vault,signer,token,program].every(n=>integer(n) && n<keys.length) &&
    new Set([vault,signer,token,program]).size === 4 &&
    msg.isAccountSigner(signer) && !msg.isAccountSigner(vault) &&
    tokenPrograms.includes(keys[program]), "Invalid vault accounts");
  const balance = side => {
    const rows = entry.meta[side+"TokenBalances"].filter(b=>b.accountIndex===token);
    check(rows.length === 1 && rows[0].programId === keys[program], "Token metadata mismatch");
    const b = rows[0];
    check(typeof b.uiTokenAmount.amount === "string" && /^[1-9]\d{0,19}$/.test(b.uiTokenAmount.amount) &&
      BigInt(b.uiTokenAmount.amount) <= 18446744073709551615n &&
      new web3.PublicKey(b.mint).toBase58() === b.mint, "Invalid token balance");
    return b;
  };
  const delta = i => {
    const before = entry.meta.preBalances[i], after = entry.meta.postBalances[i];
    check(integer(before) && integer(after), "Unsafe SOL balance");
    return after-before;
  };
  let payout = delta(signer);
  // In browser claims the recipient also funds and closes proof storage.
  // Reconcile only the signed refund accounts and the actual RPC fee.
  if (signer === 0 && discriminator === "5wCrRVwGYam") {
    const [upload, payer, cache] = instructions[0].accounts.slice(4,7);
    const fee = entry.meta.fee;
    check(release && payer === signer && integer(fee) && fee > 0 &&
      new Set([vault,signer,token,program,upload,cache]).size === 6 &&
      msg.instructions.every(i => keys[i.programIdIndex] === DEVNET_PROGRAM ||
        keys[i.programIdIndex] === "ComputeBudget111111111111111111111111111111"),
      "Unexpected self-funded claim");
    let net = BigInt(payout) + BigInt(fee);
    for (const i of [upload,cache]) {
      check(delta(i) < 0 && entry.meta.postBalances[i] === 0, "Invalid rent refund");
      net += BigInt(delta(i));
    }
    check(keys.every((_,i) => [vault,signer,upload,cache].includes(i) || delta(i) === 0),
      "Unexpected SOL movement");
    payout = Number(net);
    check(Number.isSafeInteger(payout), "Unsafe payout");
  }
  return {keys,frame:keys[vault],wallet:keys[signer],token:keys[token],program:keys[program],
    before:balance("pre"),after:balance("post"),deposit:delta(vault),payout};
}

export function base58(bytes) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n, result = "";
  for (const b of bytes) n = n*256n + BigInt(b);
  while (n) { result = alphabet[Number(n%58n)] + result; n /= 58n; }
  for (const b of bytes) { if (b) break; result = "1"+result; }
  return result;
}

export function verifyDevnetPair(web3, ids, pair) {
  const {lock,claim} = ids;
  validateIds({lock,claim});
  check(pair.genesis === DEVNET_GENESIS, "Wrong cluster");
  const a = transaction(web3,pair.lock,lock,"Fs2bSGantRa");
  const b = transaction(web3,pair.claim,claim,"5wCrRVwGYam");
  const key = value => new web3.PublicKey(value);
  const [frame] = web3.PublicKey.findProgramAddressSync([
    new TextEncoder().encode("vault4"), key(a.wallet).toBytes(), key(a.token).toBytes()
  ],key(DEVNET_PROGRAM));
  check(pair.lock.slot < pair.claim.slot && String(frame) === a.frame &&
    a.frame === b.frame && a.token === b.token && a.program === b.program &&
    !b.keys.includes(a.wallet), "Vault continuity mismatch");
  check(a.before.owner === a.wallet && a.after.owner === a.frame &&
    b.before.owner === a.frame && b.after.owner === b.wallet, "Authority mismatch");
  const amount = a.before.uiTokenAmount.amount;
  check([a.after,b.before,b.after].every(x=>x.mint===a.before.mint &&
    x.uiTokenAmount.amount===amount && x.uiTokenAmount.decimals===a.before.uiTokenAmount.decimals),
    "Token state changed");
  check(a.deposit > 0 && a.deposit === -b.deposit && b.payout === a.deposit, "SOL delta mismatch");
  return Object.freeze({network:"devnet",program:DEVNET_PROGRAM,lock,claim,lockSlot:pair.lock.slot,
    claimSlot:pair.claim.slot,frame:a.frame,original:a.wallet,destination:b.wallet,
    tokenAccount:a.token,tokenProgram:a.program,mint:a.before.mint,rawAmount:amount,lamports:b.payout});
}

export async function verifyDevnetRecovery(web3, ids, options) {
  const signatures = {lock:ids.lock,claim:ids.claim};
  return verifyDevnetPair(web3,signatures,await fetchDevnetPair(signatures,options));
}
