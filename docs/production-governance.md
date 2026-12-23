# Initial production governance ceremony

Status is draft. The example proposes three of five signers and a 48-hour
timelock. Operators must review these choices. No mainnet identity has been
allocated. The current ELF is devnet-only. The preflight reads public data
and cannot deploy, transfer authority or approve an upgrade.
See the [separate devnet rehearsal](custody-rehearsal.md) for the tested
threshold and delay. Its addresses are excluded from production.

## Before collecting signatures

1. Name an incident lead and an independent release reviewer. Choose five
   custodians in separate administrative domains. Document hardware, backup
   custody, recovery contacts and substitute procedures privately. Rehearse
   with an unavailable member. Never share seed phrases.
2. Approve a new program ID, mainnet-bound signing domain, guardian delay,
   supported assets and rollback binary. Reproduce the reviewed ELF on
   two independent builders. Confirm the declared ID and feature set from
   source. The byte scan alone cannot prove these properties.
3. Commission an independent audit and review every unresolved item.
   Freeze a report, a signed-off operations runbook and the reviewed commit.
   Include the incident roster, build provenance, remediation evidence,
   recovery time objectives, alert delivery tests and fallback provider in
   the runbook. Keep sensitive material outside Git.
4. Prepare a new, unused Squads v4 multisig under separate authorization.
   This checker supports vault index zero, full member permissions, no
   external config authority, no rent collector and zero proposal history.
   A majority with at least one spare member and a minimum 24-hour delay
   are draft local policy choices. Verify the Squads deployment and its own
   upgrade governance independently. Never use the test payer or test keys.

## Evidence and signer review

Copy governance/production.example.json outside the repository. Enter the
program, multisig and public member addresses. Set commit to the full Git
hash, expiresAt to a Unix timestamp in seconds within 30 days, and fill the
three lowercase SHA-256 fields using the exact reviewed files. Freeze the
plan bytes including whitespace. After installing validator dependencies,
run the following with the private filenames substituted.

```sh
node validator/production.mjs plan.json vault.so audit.pdf runbook.pdf
```

The first invocation prints a review message and exits unsuccessfully until
the signature file exists. Each member must independently verify the plan
and the three files, recompute the plan hash and check the displayed vault.
Sign the UTF-8 bytes of the displayed JSON string **after JSON decoding**,
including its final newline. This is an off-chain Ed25519 review receipt.
Use a device that can display and sign those bytes. Never export private
keys. Map each member's base58 public key to the 128-character lowercase
hex signature in a JSON object. All members acknowledge the initial roster.
The ongoing voting threshold is separate.

Set QDAY_RPC_A and QDAY_RPC_B privately to HTTPS mainnet endpoints run by
independent providers. The checker verifies different hostnames, genesis,
multisig PDA, account owner, layout and matching finalized configuration.
Provider independence must be checked manually.

```sh
node validator/production.mjs plan.json vault.so audit.pdf runbook.pdf signatures.json
```

Stop on any discrepancy or expiry. Repeat after edits with fresh signatures.
A passing result establishes agreement on file bytes and public keys. It
cannot establish independent custody, audit quality or authorization to
move funds. Recheck immediately before any separately authorized handoff.

## Handoff and incidents

Two operators must decode the proposed loader operation independently.
Compare cluster, program, program-data PDA, authority, buffer owner,
buffer authority and bytes, spill recipient and every writable account.
Rehearse a full threshold vote and delayed execution on a disposable
program first. Reject unknown instructions or signer changes. Verify the
finalized loader authority and binary from two providers before deposits.
Archive approval receipts and transaction IDs.

After the initial transfer and before any multisig transaction, use the
same signed plan, artifacts and two independent HTTPS RPCs as above.

```sh
node ops/handoff.mjs plan.json vault.so audit.pdf runbook.pdf signatures.json
```

Archive the JSON output only on a zero exit. Each provider must return
the expected finalized program, derived ProgramData account and unused
multisig configuration in one snapshot. The loader must identify the
derived vault as upgrade authority. The deployed ELF must match the
reviewed bytes exactly with only zero padding allowed. Compare the
reported deployment slot against the deployment receipt separately.
Different hostnames alone cannot establish provider independence.
This check applies only to the initial handoff and cannot authorize deposits.

For a read-only check of the loader and byte comparison on the existing
devnet vault, run `node ops/check-handoff.mjs --devnet devnet-only.so`.
This fixture uses a different multisig from the 48-hour memo rehearsal
and skips the production plan and initial configuration checks.

Monitor every proposal, config change, loader write, recovery vote and
veto. Page the incident lead immediately on unexpected changes. Suspend
new integrations and deposits at the client layer, preserve finalized
evidence and notify custodians out of band. There is no assumed on-chain
pause or timelock bypass. A rollback requires another governed upgrade,
reviewed for compatibility with all live account layouts. It cannot undo
a payout. If quorum is lost, halt releases and follow the approved custody
recovery process. Never substitute a single emergency signer.

## Detect finalized account changes

Configure two independently operated HTTPS endpoints in QDAY_RPC_A and
QDAY_RPC_B. Prepare a JSON object with the expected cluster genesis hash
in `genesis` and up to 50 public account addresses in `addresses`. Include
the program, ProgramData, multisig, open proposals and recovery frames.
Keep the approved watchlist and pins outside the deployment host.

```sh
node ops/watch-accounts.mjs preview watchlist.json > candidate.json
node ops/watch-accounts.mjs check approved.json "$APPROVED_SHA256"
```

Preview requires agreement across both providers. Have operators match
the candidate against the signed deployment records and decoded accounts
before saving approved.json and pinning its exact file hash separately.
Never replace an approved baseline automatically. Treat exit 2 as a
change or freshness alert, exit 1 as unavailable evidence, and a timeout
or missing check as an outage. Route nonzero results to the incident lead.
Use a trusted synchronized system clock. This first-pass monitor flags
clock skew above 90 seconds and provider lag above 64 slots.

The comparison covers owner, executable status and account data. It does
not track lamport balances, intervening changes, newly created addresses
or missing list entries. Pair with continuous transaction monitoring and
out-of-band paging. This utility is a one-shot check and does not install
an alert service. Test the pager and escalation roster before deposits.
