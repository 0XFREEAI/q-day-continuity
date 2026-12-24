<div align="center">

# Q-DAY CONTINUITY

### Recovery should be designed before the key is lost.

An experimental Solana devnet SDK for pre-enrolled wallet recovery, guardian fallback, and verifiable asset handoff.

[**Open the interactive lab ↗**](https://0xfreeai.github.io/q-day-continuity/) · [SDK guide](docs/sdk.md) · [Devnet evidence](docs/sdk-devnet.md) · [Download v0.3.0-rc.1](https://github.com/0XFREEAI/q-day-continuity/releases/tag/v0.3.0-rc.1)

[![CI](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml)
[![Devnet lab](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml)
[![Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-57ebbd.svg)](LICENSE)

</div>

---

## The problem

A lost signing key cannot approve its own replacement. Q-Day Continuity explores a recovery path that is enrolled while the original wallet still works: commit a vault to a recovery key, optionally bind guardians, and lock eligible assets. A later claim can move those assets to a new wallet without the original wallet signing the claim.

The project treats identity, authorization, and asset state as separate things to verify. A successful signature alone does not establish that the right vault or assets changed hands.

## Try the demo

The public lab loads saved, signed devnet transaction records. You can inspect the lock and recovery receipts, verify a custom pair against devnet, or use the local proof sandbox to see a destination-bound ML-DSA-44 signature fail after the destination changes. The sandbox creates a disposable key in the browser and submits no transaction.

**[Launch Q-Day Recovery Lab →](https://0xfreeai.github.io/q-day-continuity/)**

## What the SDK covers

- Solana vault address derivation, account decoding, and instruction planning.
- Resumable staged uploads with checks that resumed proof bytes match.
- ML-DSA-44 recovery proof preparation and verification.
- Recovery key rotation, veto, delayed guardian fallback, and guardian-approved early exit.
- Wallet and co-signer checks, transaction progress callbacks, and identical-byte rebroadcast after transport errors.
- Finalized devnet receipt checks for transaction signatures, vault state, destination, SOL movement, token mint, authority, and amount.

The SDK exposes transaction plans for inspection. Your application remains responsible for authenticating the account state and domain, securely preparing and holding key material, and presenting signer intent to people.

## Verify the devnet runs

Two disposable-asset workflows finalized on Solana devnet. The delayed path exercised a veto, recovery-key rotation, and two-guardian replacement approval. The second path exercised guardian-approved early exit. Both receipt checks confirmed the SOL payout and preserved test-token amount under the destination authority.

**[Read the transaction links, slots, and reproduction steps](docs/sdk-devnet.md).** The runs do not establish mainnet readiness or performance under sustained congestion.

## Install and inspect

**Node.js 22+ is required. Node 26 is recommended for native ML-DSA support.** Version `0.3.0-rc.1` is available as a GitHub release tarball. npm registry publication is not available yet.

```sh
# Download the .tgz asset from the GitHub release page, then:
npm install ./opengrant-q-day-continuity-0.3.0-rc.1.tgz
```

For clean consumer installs, the root project's documented npm overrides are required to address moderate advisories in transitive `jayson` dependencies. See [installation and compatibility notes](docs/sdk.md) before adding the package to another project.

```js
import {
  createRecoveryPlan,
  sendPlan,
} from "@opengrant/q-day-continuity/client";

const plan = await createRecoveryPlan({
  connection,
  frame,
  token,
  tokenProgram,
  destination,
  relay: relayWallet.publicKey,
  wallet: destinationWallet,
  recoveryKey,
  recoverySignature,
});

const signatures = await sendPlan({
  connection,
  plan,
  wallet: relayWallet,
  signers: [destinationWallet, recoveryKey],
  onProgress: saveCheckpoint,
});
```

The example assumes your application has already authenticated the frame and produced the recovery proof. Keep private keys out of logs, source control, and checkpoints. Review the [complete SDK guide](docs/sdk.md) and TypeScript declarations for exact inputs and limitations.

## Run checks locally

```sh
npm ci --ignore-scripts
npm test
npm run check
cd demo
npm ci --ignore-scripts
npm run build
node check.mjs
node browser.mjs
```

The browser regression checks saved receipts, tampered records, the local proof flow, and responsive layouts. `LIVE=1 node browser.mjs` also performs a live RPC check and requires devnet access.

## Scope and security status

**This is experimental devnet software. It has not completed an independent security audit and is not ready for mainnet custody. Use disposable test assets only.**

Recovery covers assets deliberately enrolled in the vault before the original wallet is lost. It does not recover an arbitrary wallet, automatically migrate every DeFi position, or make Solana as a whole quantum-resistant. Program upgrade authority, RPC data, signer custody, guardian independence, and application integration remain material trust assumptions.

Start with the [mainnet review](docs/mainnet-review.md), [recovery policy](docs/policy-v5.md), and [known devnet integrations](docs/devnet-integrations.md). Review the individual reports before relying on older prototypes or historical test results.

## Contributing

Issues and review feedback are welcome. For security-sensitive reports, follow [SECURITY.md](SECURITY.md) and avoid posting an exploitable vulnerability publicly before coordinating disclosure.

**Author: 0xFree** · Apache-2.0