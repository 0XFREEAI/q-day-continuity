# Q-Day SDK · 0.3.0-rc.6

[Open the public devnet lab](https://0xfreeai.github.io/q-day-continuity/)

Use Node 26 for the complete SDK. The browser-compatible devnet entry point
accepts the included Web3.js adapter. The package is a release candidate
for development, pending independent review. Use disposable test assets only.

## Runtime dependencies

Install the SDK alone. Import the compatible Solana classes from `@qdayguy/q-day-continuity/web3`. The SDK includes the MIT-licensed Web3.js 1.98.4 Node and browser builds and their declarations. The runtime uses Jayson 5.1.0 for JSON-RPC. Its dependencies are installed by npm and remain visible to npm audit. See [runtime provenance](../runtime/README.md).

Earlier releases pulled in Jayson 4 through Web3.js. If you added overrides only for this SDK, remove them and run `npm ls jayson uuid stream-json` and `npm audit`. Other dependencies, including a separate Web3.js 1.x installation, can still bring the old versions into your application.

## Install a local build

Run `npm pack` in the repository root and install the resulting tarball in your consumer project.

```sh
npm install /path/to/qdayguy-q-day-continuity-0.3.0-rc.6.tgz
```

## Verify a real recovery

For a known signature, `connection.confirmTransaction(signature, "finalized")` checks archived status first. Check `result.value.err` before treating the transaction as successful. An RPC that has pruned the transaction may still time out. For new submissions, keep the original blockhash and last valid block height so expiry checks apply.

```js
import * as web3 from "@qdayguy/q-day-continuity/web3";
import {verifyDevnetRecovery} from "@qdayguy/q-day-continuity/devnet";

const receipt = await verifyDevnetRecovery(web3, {
  lock: "b9CYojfZvRnBWNArXsynLzYxdQX6p4MkwsUx8GPKVt3rauV9kqt4GywJpv3s8ucAMTg6gbAEEamVVxrXYnisChf",
  claim: "4KsHtVYVf5mq8V3euP6Tv14KcSZoCAFKEYBDaE8vuv9FNDDSrrWUGyYyESm8Fj8CNmRoLWRVNNoPQjvd1JmEE5ka"
});
console.log(receipt.destination, receipt.rawAmount, receipt.lamports);
```

The client pins devnet genesis and program ID, requests finalized transactions,
checks the signed wire bytes, derives the vault PDA, checks signer roles,
and compares token authorities, mint, amount and lamport deltas. It accepts
legacy lock and recovery pairs with the same amount, a positive payout,
different slots and an unshared destination and fee payer. Requests have a
20-second total timeout. Pass an optional third argument `{signal}` for cancellation.
The API throws on failure. An unavailable RPC cannot establish a negative result.

For archived pairs, use `fetchDevnetPair(ids)` followed by
`verifyDevnetPair(web3, ids, pair)`. Treat archived data as untrusted.
Solana transaction signatures cover instructions. The RPC supplies execution
metadata and finality. Recheck using independent infrastructure before relying
on any result. Position labels refer to known fixtures. See the
[DeFi report](devnet-integrations.md) for separate withdrawal and closure checks.

## Prepare an externally signed vault proof

```js
import {vaultMessage, prepareVaultProof} from "@qdayguy/q-day-continuity";

export async function prepareClaim(fields, publicKey, signExternally) {
  const digest = vaultMessage("recover", fields);
  const signature = await signExternally(digest);
  return prepareVaultProof("recover", fields, publicKey, signature);
}
```

Authenticate the program, account owner, PDA, slot, domain, asset state and
authorized fingerprint independently before asking for a signature. Use
32-byte fields and a bigint u64 cutoff. Provide the raw 1,312-byte ML-DSA-44
public key and 2,420-byte signature with empty context. The SDK checks the
fingerprint and signature before returning the message and five upload chunks.
These helpers do not store keys, pay fees or submit transactions. The browser
subpath exports `vaultPayload`, the preimage to hash once with SHA-256.
The generic identity envelope uses a separate message format.

## Reproduce the demo

Run `npm ci --ignore-scripts`, `node check.mjs`, `npm run build` and
`node browser.mjs` inside `demo/` with Chrome installed. The browser
regression deliberately disconnects the devnet RPC after checking the saved
records. Set LIVE=1 for a prior live check. Use `npm run refresh` to replace
saved records from finalized RPC history only after reviewing the fixtures.

## Compatibility

The root package requires Node 22 or later. Use Node 26 for native ML-DSA.
Version 0.2 rejects noncanonical envelopes, invalid JSON snapshot values,
duplicate key IDs, unpaired surrogate identity strings and colons in namespaces.
Represent large token amounts as decimal strings. Preserve the canonical
encoding from the original signer. Review legacy inputs before upgrading.

## Execute a vault workflow on devnet

Use the Node 26 client with a trusted devnet Connection, an independent
relay wallet with signTransaction, and the owner or destination wallet
as a co-signer. The complete [disposable rehearsal](../tools/sdk-devnet.mjs)
uses a dedicated test payer and creates a mint and token account.
Keep all production material outside the rehearsal.

```js
import * as sdk from "@qdayguy/q-day-continuity/client";
import {createHash} from "node:crypto";

export async function protect({connection,wallet,ownerWallet,token,mint,
  cutoff,deposit,guardians,recoveryPublicKey,signProof}) {
  const relay=wallet.publicKey, owner=ownerWallet.publicKey;
  const keyHash=createHash("sha256").update(recoveryPublicKey).digest();
  const base={connection,wallet,relay,owner,token,signers:[ownerWallet]};
  const {frame}=await sdk.enrollVault({...base,mint,cutoff,deposit,keyHash,
    guardians,delay:140n});
  return sdk.lockVault({...base,frame,recoveryPublicKey,signProof});
}

export async function restore({connection,wallet,frame,token,newWallet,
  recoveryPublicKey,signProof}) {
  return sdk.recoverVault({connection,wallet,relay:wallet.publicKey,
    frame,token,destination:newWallet.publicKey,signers:[newWallet],
    recoveryPublicKey,signProof});
}
```

Use bigint lamports and slot numbers. The example delay is for testing.
Supply three distinct guardian fingerprints and verify control independently.
Enrollment registers the token and optional policy in one transaction.
Lock before cutoff. If locking fails, retain the registration address and
inspect readVault before proceeding. After cutoff, a normal recovery needs
the current ML-DSA key and destination wallet. The application must
authenticate the user's intended mint, asset amount, deposit, policy and
destination before authorizing the digest. The SDK uses the domain stored
in the current frame, including changes made by policy actions.

Use applyPolicy with rotate, veto, guardian, accept, exit-vote or exit.
Candidates are 32-byte fingerprints for key changes and raw destination
bytes for exit votes. Acceptance requires the replacement key. An early
exit requires a matching delayed quorum plus the current primary key.
The slot clock can advance while an upload is in progress.

### Interruptions and fees

Inspect createEnrollmentPlan, createLockPlan, createRecoveryPlan or
createVaultPlan before submission. Use trusted plans only. A relay funds
rent for proof storage and a 20,616-byte verifier cache. By default the last transaction
releases the cache atomically with the vault action. Securely retain the
original signature and cache signer for a resumable session. Rebuild with
the same recoverySignature and cacheSigner after checking chain state.
An existing upload must match the signed bytes exactly. Fresh randomized
signatures can differ even on the same message. buildCancel and buildRelease
return explicit refund instructions for abandoned uploads and prepared caches.

sendPlan checks all required signer roles before submission. Use onProgress
to persist each signed transaction ID and validity window. The client may
rebroadcast identical bytes once after a transport failure. On ambiguous
confirmation reconcile the ID against finalized history and check the frame,
upload and cache before retrying. Never blindly restart a multi-step action.
The default confirmation is confirmed. Request finalized for stronger
confirmation, allowing more time before cutoff. A caller's AbortSignal stops
further submissions and cannot undo transactions already sent.

The package targets the deployed devnet vault. It does not support mainnet
custody. The SDK delegates key generation, backup, protection and signing to
the caller. No production security audit has been completed.


### Reuse a prepared ML-DSA-44 key on devnet

This opt-in SDK path requires a sponsored lock with
a relay different from the original owner. The same relay must submit recovery
to reclaim the cache rent. The owner signs the lock. The destination signs
the claim. The relay cannot authorize recovery with the cache alone.

```js
const locked = await sdk.lockVault({ ...lockInput, retainCache: true });
// Save this public address alongside the vault address.
const preparedCache = locked.retainedCache;
if (!preparedCache) throw Error("Missing retained cache");
// After cutoff, use a new signature for the destination-specific message.
const recovered = await sdk.recoverVault({ ...claimInput, preparedCache });
```

When using the plan builders, persist the lock plan's cache address before
sending any transactions. The lock does the usual preparation and leaves the
20,616-byte program account open. Recovery still uploads all 3,732 bytes.
The SDK checks program ownership, layout, recovery key fingerprint and refund
relay. The program verifies the fresh signature and releases the cache in
the claim transaction. Only one claim can consume that cache.

The relay fronts rent until the claim or a separate release. Use
`buildRelease({cache, relay})` signed by the original funding relay for an
abandoned cache, including after key rotation. A missing, mismatched or
closed cache fails explicitly. Reconcile any pending signatures, then
omit `preparedCache` for the normal fresh preparation path, using the
active key and a valid relay. Reuse the original proof bytes for an
existing partial upload. Never mix `preparedCache` and `cacheSigner`.
Losing the funding relay can strand its rent but does not disable ordinary recovery.

### Reproduce the matched comparison

`node tools/bench-cache.mjs > bench.log` uses the existing
`QDAY_DEVNET_PAYER` file and `QDAY_DEVNET_PAYER_ADDRESS` check. Run with a
dedicated devnet payer only. It creates two disposable vaults with the same
test ML-DSA key. Each lock and claim signs a distinct message. The fee payer
also serves as the recipient. Test accounts leave rent on devnet. Do not use
this ephemeral setup with valuable assets. An interrupted run can strand test
deposits and account rent.

`node tools/measure-cache.mjs bench.log` reads finalized transactions,
compares the uploaded public keys, verifies the claims and reports the lock
and recovery totals separately in CU and lamports. It does not sign or submit.

#### Matched devnet run

| Phase | [Fresh cache](https://explorer.solana.com/tx/2PSk1CsSZcEDsTUL9i3ok53aro3HCZe9MP9FH3N5dyDajqDohehKyXYEoizhqPnzPkwdMZN2haqLeSKhZJ1qoP3A?cluster=devnet) | [Retained cache](https://explorer.solana.com/tx/d7jdLePcrTMMZ5AqQ47bRdhHLSQrxgXGLu1eyMucUYaAmrYsShVUumTtn1FJKbZbxJP9pSctBmU1g2BmZE9jzHv?cluster=devnet) |
| --- | ---: | ---: |
| Lock CU including preparation | 1,396,587 | 1,393,922 |
| Recovery preparation transaction CU | 1,083,865 | Skipped |
| Recovery CU including all proof uploads | 1,395,306 | 310,217 |
| Recovery fees in lamports | 45,009 | 35,007 |
| Lock plus recovery CU | 2,791,893 | 1,704,139 |

Both locks spent 1,083,865 CU on the initial preparation transaction.
Retaining the account tied up 53,415,800 lamports until recovery.
The comparison excludes setup, enrollment and cleanup. Results are for
one pair of devnet vaults at 1 micro-lamport per CU. They are not guaranteed
for other keys, vaults or fee settings. [Finalized transaction records](https://github.com/0XFREEAI/q-day-continuity/blob/main/test/fixtures/devnet-prepared-cache.json).
