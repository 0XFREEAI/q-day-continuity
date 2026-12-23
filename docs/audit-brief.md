# Independent review brief

**Release decision — hold.** This is an intake package for an external
review. No independent opinion or audit completion is claimed.

## Baseline and boundaries

The audited candidate must be pinned separately for production. The devnet
reference is commit 32ccbb6bfd95591a7e57dabeec3b5d85d5b333ee, program
8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn and SHA-256
db3b750b449c9bb9bd836a07d0ac26620d298ded96a1d6de94a4ae7bc6592a20.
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
cargo-audit 0.23.0 reported one advisory over 166 workspace dependencies
and one maintenance warning. The separate probe lockfile had no finding.
Both npm workspaces reported zero known vulnerabilities at review time.

- [RUSTSEC-2026-0620](https://rustsec.org/advisories/RUSTSEC-2026-0620.html)
  applies to the AVX-512 backend of curve25519-dalek 4.1.3. Solana host
  dependencies retain the 4.x constraint. The SBPF v3 inverse dependency
  tree was empty. Native x86-64 builds now select serial in .cargo/config.toml.
  Run from the workspace root without overriding Rust flags. This mitigation
  does not clear the advisory. Track compatible upstream upgrades, verify
  the actual compiler flags on each builder and repeat the audit.
- [RUSTSEC-2025-0141](https://rustsec.org/advisories/RUSTSEC-2025-0141.html)
  identifies bincode 1.3.3 as unmaintained. Review transitive use and
  migration with the upstream Solana stack before release.
- Review the local unsigned codec and governance lockfile independently.
  Inspect the solana-ml-dsa overflow-check exception and compiler settings.
  No advisory has been suppressed.

## Reproduction

Use Node 26. Install cargo-audit separately. The workspace audit currently
returns a failing status. Record it even when other checks pass.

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
cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --features vault-devnet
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
