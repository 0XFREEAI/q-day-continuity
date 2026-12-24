# Q-Day SDK · 0.2.0-rc.1

[Open the public devnet lab](https://0xfreeai.github.io/q-day-continuity/)

Use Node 26 for the complete SDK. The browser-compatible devnet entry point
accepts a Solana web3.js 1.x adapter. The package is a release candidate
for development, pending independent review. Use disposable test assets only.

## Install a local build

From the repository root run `npm pack`. In your consumer project install
the resulting tarball and the optional web3 adapter.

```sh
npm install /path/to/opengrant-q-day-continuity-0.2.0-rc.1.tgz @solana/web3.js@1.98.4
```

## Verify a real recovery

```js
import * as web3 from "@solana/web3.js";
import {verifyDevnetRecovery} from "@opengrant/q-day-continuity/devnet";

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
import {vaultMessage, prepareVaultProof} from "@opengrant/q-day-continuity";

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
