# Changelog

## 0.3.0-rc.6

- Add opt-in ML-DSA-44 prepared key reuse for sponsored vaults. Use retainCache at lock and preparedCache at recovery with the same non-owner relay.
- Validate cache ownership, format, key fingerprint and refund relay before reuse. Keep full signature verification and the default immediate release behavior.
- Include matched devnet measurements and regression tests for missing or mismatched caches.

## 0.3.0-rc.5

- Check RPC history before subscribing to a signature that may already be finalized. Preserve execution errors and use live confirmation for pending transactions or unavailable history.
- Keep blockheight and durable nonce validity checks unchanged.

## 0.3.0-rc.4

- Upgrade rpc-websockets to 10.2.3 and adapt Solana subscription notifications in Node and browser builds.
- Test notification delivery, unsubscribe and ordinary JSON-RPC replies.
- Check the bundled Web3.js release against npm and OSV daily in GitHub Actions.

## 0.3.0-rc.3

- Replace the Jayson 4 dependency path with Jayson 5.1.0. Clean installs no longer need consumer overrides.
- Import Solana classes from `@qdayguy/q-day-continuity/web3` to use the included Web3.js 1.98.4 runtime. See [provenance and maintenance](runtime/README.md).
- Add isolated package installation and audit checks to CI.

## 0.3.0-rc.2

- Verify self-funded devnet claims by separating vault payout, network fees and refunds for closed proof accounts.
- Reject missing fees, inconsistent refunds and unrelated balance changes on this path.
- Add the [Phantom to Solflare replay](docs/phantom-solflare.md). Existing relayed receipts remain supported.

## 0.3.0-rc.1

- Add the devnet vault client, TypeScript declarations and wallet signing.
- Support resumable proof uploads, key rotation, veto, guardian fallback and early exit.
- Verify recovery receipts with atomic cache release. Web3.js is now a runtime dependency.
- See the [two finalized devnet runs](docs/sdk-devnet.md).

## 0.2.0-rc.1

- Add browser and Node devnet receipt checks and a public recovery lab.
- Check externally signed vault proofs before upload and pin identity verifiers to their frame.
- Tighten canonical JSON and identity validation. See the [migration notes](docs/sdk.md).

## Unreleased

- Added a separate Squads upgrade probe, Token-2022 extension checks,
  Orca and Raydium position readers and an Orca NFT recovery fixture.

- Added pre-lock guardian enrollment, two-phase ML-DSA recovery key rotation, delayed two-of-three fallback, veto, and jointly authorized emergency exit on devnet.

- Added pre-enrolled v4 token and SOL vaults with separate signed lock and recovery messages, plus a devnet receipt checker.

- Breaking v3 binary message domain, prepared verifier cache, minimum balance checks, optional account data commitments and cooperative changes of token account ownership.

- Added v2 on-chain ML-DSA-44 verification, staged uploads, live SOL and SPL snapshot checks, and validator measurements.

- Added the v1 on-chain specification covering the Freeze-Frame account, PDA seeds, instruction ABI, invariants, errors, and recovery event.

## 0.1.0 — 2026-12-23

- Added stable qID derivation.
- Added deterministic state commitments.
- Added slot-anchored Freeze-Frame recovery model.
- Added state-preservation commitment checks.
- Added public type declarations, protocol documentation, security policy, CI, and contribution guidelines.
