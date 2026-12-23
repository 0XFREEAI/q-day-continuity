# Independent audit selection

**First choice — Trail of Bits.** Its public work includes the
[Solana Token-2022 program](https://trailofbits.com/library/token-2022-program/)
and [QRL's Go cryptography library](https://trailofbits.com/library/the-quantum-resistant-ledger-go-qrllib-library/).
Those reviews cover relevant token and ML-DSA experience. Confirm the
assigned team's Rust and SBPF experience before awarding the work.

**Governance specialist — OtterSec.** Its [Squads formal verification
case study](https://osec.io/blog/formally-verifying-solana-programs/)
is particularly relevant to authority changes and proposal invariants.
Ask for conflict disclosures about Squads and a separate estimate for
reviewing our integration. Neither firm's prior work covers Q-Day.

## Draft for [Trail of Bits intake](https://trailofbits.com/contact/)

Subject — Independent pre-mainnet audit request for Q-Day Continuity on Solana

We are seeking an independent assessment of [Q-Day Continuity](https://github.com/0XFREEAI/q-day-continuity).
Please quote an initial assessment plus a remediation retest against a
frozen release commit. The [review brief](audit-brief.md) identifies our
devnet reference and the boundaries of the proposed release.

Please name the engineers covering Rust/SBPF, Anchor account validation,
ML-DSA-44 implementation conformance, Token-2022 authority transitions,
and Squads upgrade governance. Include the SDK, transaction encoding,
vendored dependencies, recovery and guardian flows, supported DeFi
positions and an independent clean build comparison. Identify any gaps
in coverage and proposed exclusions.

Please provide your earliest start, review days per discipline, price,
retest window, conflict disclosures and confidentiality terms. We need
private escalation of urgent issues, a signed report tied to commit
and artifact hashes, and written retest results for each material finding.

Thank you,
0xFree

## Award and release conditions

Record independence and named staffing before award. Compare quotes on
the same scope, including retest and clean build. Keep signing material
out of the handoff. Require signed closure of critical and high findings,
documented disposition of other findings, and review of any later changes.
Track governance and operational approvals separately in the
[release review](mainnet-review.md).
