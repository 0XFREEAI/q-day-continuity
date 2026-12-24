# Q-Day Continuity

[![CI](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml) [![Devnet lab](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml) [![npm version](https://img.shields.io/npm/v/%40qdayguy%2Fq-day-continuity)](https://www.npmjs.com/package/@qdayguy/q-day-continuity) [![Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

A Solana devnet reference implementation for recovery of assets enrolled in a vault before the original wallet becomes unavailable. The SDK includes ML-DSA-44 proof preparation, staged proof uploads, key rotation, guardian fallback, transaction planning, and finalized receipt verification.

**Status:** experimental, devnet only. No independent security audit has been completed. Do not use for mainnet custody or production assets.

- [Interactive receipt and proof lab](https://0xfreeai.github.io/q-day-continuity/)
- [npm package](https://www.npmjs.com/package/@qdayguy/q-day-continuity)
- [Architecture, invariants, and trust boundaries](docs/architecture.md)
- [SDK API and installation notes](docs/sdk.md)
- [Finalized devnet test records](docs/sdk-devnet.md)
- [Security and mainnet review](docs/mainnet-review.md)

## Design

A lost key cannot approve its own replacement. This project tests a recovery path enrolled while the original wallet still works. The owner registers a vault, chooses a recovery key, optionally binds guardian fingerprints, and locks eligible assets. A later recovery claim is authorized by the recovery path and destination wallet. The original wallet does not sign the claim.

The implementation keeps proof staging, vault policy, transaction submission, and receipt verification explicit. Applications must authenticate the program and account state, control signer UX and key storage, and define which assets users may enroll.

## SDK surface

| Entry point | Use |
| --- | --- |
| `@qdayguy/q-day-continuity` | Identity envelopes, message construction, proof preparation, and core protocol helpers |
| `@qdayguy/q-day-continuity/client` | Solana vault account decoding, instruction plans, wallet signing, and workflow submission |
| `@qdayguy/q-day-continuity/devnet` | Devnet transaction receipt verification and browser-compatible proof helpers |

The vault client supports enrollment and locking, resumable staged proofs, recovery, key rotation, veto, delayed guardian replacement, and guardian-approved early exit. `sendPlan` validates signer roles and reports transaction progress. Callers should reconcile reported signatures and on-chain state after ambiguous RPC errors before retrying a multi-transaction workflow.

## Install

Requires Node.js 22 or later. Node.js 26 is recommended for native ML-DSA support.

```sh
npm install @qdayguy/q-day-continuity
```

The package depends on `@solana/web3.js` 1.98.4. npm audit currently reports moderate advisories through its `jayson` dependency. The repository pins patched transitive versions with npm overrides. Overrides in a library’s `package.json` do not apply to downstream consumers. Review your application’s dependency tree and lockfile before adopting the SDK.

## Example

This example assumes the caller has already authenticated the vault frame, derived and checked the recovery proof, and obtained explicit signer approval. `saveCheckpoint` should persist public transaction IDs and blockhash validity data only. Never persist private keys in checkpoints.

```js
import {
  createRecoveryPlan,
  sendPlan,
} from "@qdayguy/q-day-continuity/client";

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

Use [the complete SDK guide](docs/sdk.md) for input formats, proof requirements, signer roles, recovery behavior, and failure reconciliation.

## Devnet evidence

Two disposable-asset recovery workflows finalized on Solana devnet. One exercised rotation, veto, guardian replacement approval, and delayed recovery. The other exercised guardian-approved early exit. Receipt checks verified the SOL payout and the token account’s destination authority and unchanged test-token amount. Transaction links and slots are in [the devnet report](docs/sdk-devnet.md).

These runs validate only the recorded scenarios. They do not demonstrate performance under sustained congestion or prove that arbitrary DeFi positions can be recovered.

## Run locally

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

`node browser.mjs` checks saved transaction records, rejects altered records, exercises the local proof sandbox, and checks responsive layouts. `LIVE=1 node browser.mjs` also requests a live devnet verification.

## Repository map

- `src/` — protocol, proof, Solana helpers, and SDK clients
- `programs/` — Anchor programs and on-chain policy
- `demo/` — public browser lab and regression checks
- `docs/` — SDK references, test evidence, threat and deployment limitations
- `tools/sdk-devnet.mjs` — disposable devnet workflow rehearsal

## Security boundary

This code has not received an independent security audit. The devnet program, upgrade governance, signer custody, guardian independence, RPC data, and application integration are all trust assumptions. ML-DSA-44 signatures do not make Solana or every connected program quantum resistant.

Recovery only covers assets deliberately enrolled in the vault before the original wallet becomes unavailable. It does not recover an arbitrary wallet or automatically migrate every DeFi position. Use disposable devnet assets only.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [the mainnet review](docs/mainnet-review.md) for current production gaps.

## License and authorship

Apache-2.0. Author: **0xFree**.