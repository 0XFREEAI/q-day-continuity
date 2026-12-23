# Independent review brief

**Release decision — hold.** This is an intake package for an external
review. No independent opinion or audit completion is claimed.

## Baseline and boundaries

The audited candidate must be pinned separately for production. The devnet
reference is commit 4fa4969a6b44431135b54f0f3f027e5bfb332b57, program
8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn and SHA-256
07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b.
The attached source includes later operational checks and tests. The vault
binary reproduced locally with cargo-build-sbf 4.5.0, platform-tools
v1.57 and SBPF v3. Verify again from an independent clean builder.

The vault changes authority on one enrolled token account and disburses
the deposited SOL. The ML-DSA proof, Solana transaction signatures,
upgrade governance and DeFi protocol controls are separate trust boundaries.
The upgrade path remains classical. Do not describe the system as end-to-end
quantum resistant. Legacy enrollment, v3 migration and local-classical
fixtures must be distinguished from the vault entrypoints. Review all
entrypoints included in any release ELF.

## Review assignments

| Reviewer | Source | Acceptance evidence |
|---|---|---|
| Custody | programs/qday/src/lib.rs register_vault, lock_vault, recover_vault, vault_asset | Frame seeds, mint binding, signer set, cutoff, rent floor, atomic payout, replay rejection and unchanged amount |
| Recovery policy | bind_guardians, key_action and src/pq.js | Independent enrollment, quorum uniqueness, fresh candidate proof, veto semantics, early exit, epoch and counter agreement |
| Cryptography | verify_as, prepare, release_cache, Cargo.lock and release profile | ML-DSA-44 standard vectors, SHAKE implementation provenance, prepared key linkage, parser limits, overflow review, peak compute |
| Token and CLMM | supported_layout, raydium_position, src/positions.js | Extension combinations, freeze and delegate behavior, owner change, liquidity, external protocol effects and unsupported assets |
| Availability | begin_upload, append, cancel_upload, validator/pq.mjs | Relay replacement, rent cleanup, interrupted submission, timeout reconciliation and signer restoration |
| Governance | governance/drill.mjs, validator/production.mjs, build inputs | Exact binary, approvals, independent custody, timelock, operator continuity, deployment chain and rollback compatibility |

## Dependency findings

At RustSec database revision 6c06395c4661f1b5e775137d274fe4a5b7bab578,
cargo-audit 0.23.0 reported zero vulnerabilities and zero warnings across
173 workspace dependencies. The separate probe lockfile had no finding.
Both npm workspaces reported zero known vulnerabilities at review time.

- [RUSTSEC-2026-0620](https://rustsec.org/advisories/RUSTSEC-2026-0620.html)
  was resolved by upgrading both host dependency paths to 5.1.0.
  The serial workaround was removed. The SBPF v3 inverse tree is empty.
- [RUSTSEC-2025-0141](https://rustsec.org/advisories/RUSTSEC-2025-0141.html)
  was resolved by removing bincode 1.3.3 from the graph. The four SDK
  operations now use qday-wire and grovedb-bincode 2.1.0 with legacy
  encoding. Test coverage includes system transfers, loader headers,
  truncation, invalid options, trailing bytes and fixed-width lengths.
  Independently review format compatibility, input limits and allocation.
- Five Apache-2.0 dependency manifests required local changes. CI
  regenerates vendor sources from the original crate SHA-256 pins in
  tools/upstream.json and checks the diff. Cargo audit cannot establish
  the correctness of path dependencies. Review the generator, source
  provenance and dependency changes when refreshing upstream versions.
- Review the local unsigned codec and governance lockfile independently.
  Inspect the solana-ml-dsa overflow-check exception and compiler settings.
  No advisory has been suppressed.

## Reproduction

Use Node 26. Install cargo-audit separately and keep the database revision.

```sh
npm test
npm run check
npm ci --prefix validator --ignore-scripts
npm ci --prefix governance --ignore-scripts
npm audit --prefix validator
npm audit --prefix governance
node governance/check-codec.mjs
node validator/check-production.mjs
cargo fmt --all -- --check
cargo test --workspace --locked
cargo test --workspace --locked --features local-classical
cargo test --workspace --locked --features vault-devnet
CARGO_PROFILE_RELEASE_OPT_LEVEL=s cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --features vault-devnet
cargo +1.95.0-sbpf-solana-v1.57 tree --locked --target sbpfv3-solana-solana --features vault-devnet -i curve25519-dalek
cargo audit -f governance/probe/Cargo.lock
cargo audit
```

Review [integration evidence](devnet-integrations.md), [resilience evidence](resilience.md),
[governance preparation](production-governance.md) and the [open release gates](mainnet-review.md).
Deliver a signed report with commit, binary hash, toolchains, reviewer
names, scope exclusions, finding severity, affected assets, remediation
commit, regression tests and independent retest result. Keep sensitive
reports private. Require a fresh review of production-only changes.
