# Mainnet release review

**Decision — keep mainnet disabled.** The evidence covers development
fixtures. No independent cryptographic or custody audit has been supplied.

The [custody rehearsal](custody-rehearsal.md) verified encrypted fixture
restoration, two signing hosts and an isolated 3-of-5 policy. Physical
media recovery, independent custody, verified regional signer placement
and execution after the full production-length delay remain open.

See the [auditor shortlist](auditor-selection.md), [audit brief](audit-brief.md),
[initial governance ceremony](production-governance.md)
and [devnet recovery results](resilience.md). The proposed 3-of-5 policy
and 48-hour delay have not been approved or provisioned.

## Scope and trust

- The vault controls deposited lamports and one pre-enrolled token account.
  No after-the-fact access to other wallet assets exists. Unlocking changes
  token account authority and leaves the address unchanged.
- Support is limited to initialized accounts without delegates, wrapping
  or separate close authority and mints without freeze authority, except
  for the devnet-only Raydium CLMM position enrollment check.
  See [tested extensions and positions](devnet-integrations.md) for the allowlist.
  The v3 position root checks exact account bytes and cannot authorize a
  position migration. Price updates or interest accrual can change those bytes.
- The fee payer is replaceable. A prepared cache is trusted only when program
  owned, correctly tagged, and bound to the uploaded and authorized key.
  Uploaded proof bytes, key fingerprints and authority changes are public.
- Squads proposal 3 upgraded the devnet vault. A single machine holds
  all three test keys. Production operators must select independent
  custodians, confirm signer access and choose a delay and emergency process.
  The 20-second devnet delay is for testing only.
- The clock is slot-based. A delay gives operators an opportunity to respond
  only if they monitor the policy and retain the current key. Guardians cannot
  override a malicious primary that continually vetoes them. A compromised
  primary may recover immediately after cutoff. A quorum of dishonest
  guardians may replace a lost primary after the delay.
- Veto advances the signing domain. It cannot reverse a finalized payout.
  Pending approvals need no off-chain service to execute once signed. A stale
  unsubmitted vote can remain valid until its counter or domain changes.
  The guardian roster is fixed. Key shares and private keys are never split
  or backed up by this program.

The [private validator run](private-cluster.md) exercised scheduler
contention during Token-2022 recovery. The [four-validator drill](multi-validator.md)
tests synthetic traffic and RPC failover. The [two-host Agave drill](two-host.md)
verified actual vault recovery through the remote validator after stopping
one of four voting processes. [Local escalation](local-escalation.md)
recorded both outages. A [secondary VM shutdown](host-outage.md) tested
recovery at 180 submitted TPS with 75% of the private stake surviving on
one laptop. A subsequent [three-machine run](routed-cluster.md) verified
automatic secondary VM restart and ledger reconciliation. The
[dual-router test](hub-failure.md) verified probe-based detection,
standby forwarding and a real payout before the primary recovered.
In that run the laptop hosted both routing namespaces and half the stake.
The [four-host drill](four-host.md) uses one voter per host and a shared VPS gateway.
Independent physical paths, regional signing,
release builds, external paging, load delivery targets and production
failure detection still require evidence.

## Evidence required for release

| Area | Blocking evidence or decision |
|---|---|
| Deployment | New mainnet program ID, cluster-bound configuration and reproducible default build excluding local-classical and devnet IDs |
| Governance | Operator-selected multisig, independent signers, threshold, change delay, emergency process, tested handoff and verified upgrade authority |
| User protection | Independent guardian enrollment checks, recovery key backup drills, monitoring and a deployment-specific minimum delay |
| Custody | Independent review of PDA authority, CPI, prepared caches, guardian voting and domain replay, rent lifecycle and cutoffs |
| Cryptography | Independent review of pinned ML-DSA and SHAKE dependencies, upstream release overflow setting, test vectors, worst-case compute and dependency provenance |
| Operations | Key restoration from cold storage, expired registration, cluster saturation, independent regional signing infrastructure and incident response rehearsal. See the [public RPC drills](public-rpc.md). |
| Dependencies | Independently review the new codec, SDK manifest changes and binary reproducibility. Both previous RustSec findings cleared. |
| Asset scope | Approved program IDs, supported extension combinations and protocol-specific invariants for any additional assets |

Before any release, reproduce each devnet flow from clean dependencies and
compare the program dump and build hash. Record reviewed commit, toolchain,
independent audit findings and resolutions. Verify the final authority on
chain. Never reuse test payer keys, test guardians or discarded fixture keys.

## Operator response

For an unexpected vote, fetch the policy and frame at finalized commitment.
Check the program ID, canonical PDA, domain, candidate, vote counters and
ready slot using a second RPC provider. With a trusted primary, submit a veto
and verify the domain changed and votes cleared. Notify the other guardians
through an independently verified channel. If a primary is lost, coordinate
two guardians to approve the same fresh fingerprint. Confirm the waiting
period and acceptance on chain before retiring old backups. An early exit
requires the current primary as well as two guardians and the destination.
Avoid promises of guaranteed recovery when either quorum or monitoring fails.
