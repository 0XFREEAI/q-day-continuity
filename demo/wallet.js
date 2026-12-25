import {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
  TransactionInstruction,
  VersionedTransaction,
} from "@qdayguy/q-day-continuity/web3";

export const chain = "solana:devnet";
const feature = "solana:signTransaction";

export function incompatibility(wallet) {
  if (!wallet.features["standard:connect"]?.connect)
    return "Connect unavailable";
  if (!wallet.chains.includes(chain)) return "No Solana devnet";
  const signer = wallet.features[feature];
  if (!signer?.signTransaction) return "Sign-only requests unavailable";
  if (
    signer.supportedTransactionVersions &&
    !signer.supportedTransactionVersions.includes("legacy")
  )
    return "Legacy transactions unavailable";
  return "";
}

export function eligible(account) {
  return account.chains.includes(chain) && account.features.includes(feature);
}

// Simulate exactly the wire bytes supplied to Wallet Standard. The wallet
// signature is still pending, so verify signatures separately before submission.
export async function checkedSign({
  tx,
  rpc,
  wallet,
  account,
  guard,
  report,
  sponsoredLock,
}) {
  guard();
  if (
    !eligible(account) ||
    incompatibility(wallet) ||
    tx.feePayer?.toBase58() !==
      (sponsoredLock?.keys[5].pubkey.toBase58() ?? account.address)
  )
    throw Error("Wallet, network or fee payer changed. Reconnect on devnet.");
  const raw = tx.serialize({ requireAllSignatures: false });
  const original = Transaction.from(raw);
  if (sponsoredLock) {
    const budget = original.instructions.slice(0, -1);
    const expected = new Transaction({
      feePayer: original.feePayer,
      recentBlockhash: original.recentBlockhash,
    }).add(...budget, sponsoredLock);
    if (
      !budget.every(
        (ix) =>
          ix.programId.equals(ComputeBudgetProgram.programId) &&
          !ix.keys.length,
      ) ||
      original.signatures.length !== 2 ||
      original.signatures[1].publicKey.toBase58() !== account.address ||
      !expected.serializeMessage().equals(original.serializeMessage())
    )
      throw Error("Unexpected sponsored lock. Submission stopped.");
  } else if (
    original.signatures.some(
      ({ publicKey, signature }) =>
        !signature && publicKey.toBase58() !== account.address,
    )
  )
    throw Error("Missing local co-signature. No wallet request sent.");
  report("Checking the unsigned transaction on Solana devnet...");
  const { value, context } = await rpc
    .simulateTransaction(VersionedTransaction.deserialize(raw), {
      commitment: "confirmed",
      sigVerify: false,
      replaceRecentBlockhash: false,
    })
    .catch((cause) => {
      report("Could not simulate on devnet. No signing request sent.");
      throw Error("Devnet RPC unavailable", { cause });
    });
  if (value.err) {
    report(
      "Devnet simulation failed at slot " +
        context.slot +
        ". No signing request sent.",
    );
    throw Error("Devnet simulation failed: " + JSON.stringify(value.err));
  }
  guard();
  report(
    "Devnet simulation passed at slot " +
      context.slot +
      ". Check the wallet preview separately. Cancel if it fails or shows a warning.",
  );
  const [response] = await wallet.features[feature].signTransaction({
    account,
    chain,
    transaction: Uint8Array.from(raw),
  });
  guard();
  const result = Transaction.from(response.signedTransaction);
  if (!original.serializeMessage().equals(result.serializeMessage())) {
    const budget = result.instructions
      .filter((ix) => ix.programId.equals(ComputeBudgetProgram.programId))
      .map(({ data }) => {
        const bytes = Buffer.from(data);
        if (bytes[0] === 3 && bytes.length === 9)
          return bytes.readBigUInt64LE(1) + " micro-lamports/CU";
        if (bytes[0] === 2 && bytes.length === 5)
          return bytes.readUInt32LE(1) + " CU";
        return "other budget";
      });
    throw Error(
      "Wallet modified transaction. Submission stopped. Returned budget: " +
        (budget.join(", ") || "none"),
    );
  }
  // Some providers return only their own signature. Reuse verified local
  // signatures only for the identical message and never replace a bad one.
  for (const { publicKey, signature } of original.signatures) {
    if (
      signature &&
      !result.signatures.find((s) => s.publicKey.equals(publicKey))?.signature
    )
      result.addSignature(publicKey, signature);
  }
  if (
    sponsoredLock
      ? !result.signatures[1].signature ||
        result.signatures[0].signature ||
        !result.verifySignatures(false)
      : !result.verifySignatures()
  )
    throw Error("Incomplete or invalid wallet signature. Submission stopped.");
  return result;
}

// Build the fee policy before simulation and before any local co-signers.
// Match the observed Solflare devnet preview (30k priority lamports for
// 300k CU). Never accept a wallet rewrite, even for a fee-only change.
export function withBudget(instructions, units = 300000, walletName = "") {
  const microLamports = walletName === "Solflare" ? 100000 : 1;
  const has = (tag) =>
    instructions.some(
      (ix) =>
        ix.programId.equals(ComputeBudgetProgram.programId) &&
        ix.data[0] === tag,
    );
  return [
    ...(has(3)
      ? []
      : [ComputeBudgetProgram.setComputeUnitPrice({ microLamports })]),
    ...(has(2) ? [] : [ComputeBudgetProgram.setComputeUnitLimit({ units })]),
    ...instructions,
  ];
}

export async function checkPreview(rpc, session) {
  const { blockhash, lastValidBlockHeight } =
    await rpc.getLatestBlockhash("confirmed");
  const memo = new TransactionInstruction({
    programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
    keys: [],
    data: Buffer.from("Q-Day | Solana devnet | wallet signing check"),
  });
  const tx = new Transaction({
    feePayer: session.publicKey,
    blockhash,
    lastValidBlockHeight,
  }).add(...withBudget([memo], 30000, session.w?.name));
  const signed = await session.signTransaction(tx);
  if (
    !signed.verifySignatures() ||
    !tx.serializeMessage().equals(signed.serializeMessage())
  )
    throw Error("Invalid preview signature");
  // This transaction stays local after signing. Never return its signed bytes.
}

export function lockWaitMessage(slots, owner, prepared) {
  const wait = "Locked. Wait " + slots + (slots === 1n ? " slot" : " slots");
  if (owner)
    return (
      wait + ". Switch to the funded recovery wallet and reopen this backup."
    );
  return (
    wait +
    ", then refresh. " +
    (prepared
      ? "Keep this wallet connected to reuse the prepared key and reclaim cache rent."
      : "Keep this wallet connected if it is your intended recipient.")
  );
}
