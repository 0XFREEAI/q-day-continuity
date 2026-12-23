# Devnet custody rehearsal

See the [operator drill](operator-drill.md) for roster preparation,
removable media handling, hosted signing and local queue saturation.

The exercise used disposable test assets and the isolated Squads address
`K7ohxabTREaDVu13LGobMGpbAQC81r4eWJ3eMbPfTXQ`. No mainnet accounts were
created. The active devnet program retains the original 2-of-3 authority.
No production authority or treasury was assigned to the rehearsal.

## Recovery

A standalone Node process generated one ML-DSA-44 test key and five test
member keys. It encrypted the fixture with AES-256-GCM and a random
256-bit key, stored public identifiers separately and exited. A second
process rejected both a corrupted backup and a wrong key, matched all
public identifiers and verified a new signature. Another process used
the restored key to lock the Token-2022 fixture and reopened the encrypted
file after locking to sign recovery.

[Recovery at slot 536347717](https://explorer.solana.com/tx/2hqn66fxAoX3qTNNXr3g6NQUHzeh4MGiF6cPfSSdtwinr2UajruSCoBnpfv2AZujsEwS4YUVZKNVCUBGkZAiAXpR?cluster=devnet)
restored control of 100 raw token units and paid 1000000 lamports. Only
the relay and new wallet signed recovery. The frame fingerprint matched
the original public manifest.

Both local directories were on the same fixed volume. The process that
locked the fixture still had its initial restored key in memory. This
does not demonstrate loss of the host or successful physical recovery.
For a removable-media drill, use fresh disposable keys on a clean test
station. Set QDAY_DRILL_DIR to an empty private directory and
QDAY_BACKUP_DIR to an empty directory on the approved removable device.
Run `node validator/restore.mjs prepare`. Safely eject, disconnect and
reattach the device. Restore its encrypted file on a second host with the
test unlock key and trusted public manifest delivered separately. Run
`node validator/restore.mjs verify`, then use the dedicated test payer
with `node validator/pq.mjs --devnet --extended --restored`. Record
device custody, operator, recovery time and finalized receipts. Do not
copy production keys into this fixture or combine real custodians' keys.

## Two signing hosts

The [hosted job](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51433216214)
generated a one-use creation key. It returned a signature over a fixed
Squads creation instruction and a test memo. The local client rebuilt the
message from the public roster and pinned policy, checked the remote
signature and blockhash, then signed with a restored member and the fee
payer. All three signatures were checked again against the finalized
[creation transaction at slot 536347815](https://explorer.solana.com/tx/DeKD3uQBzX3eigMHHFcqYVzMUKjxoSK3hdUa1MUr9prcdmTsxVKKZKB2W7BXYvptQJygK5i4YS2Uip3b9EiTWYq?cluster=devnet).

OnFinality returned NA to the hosted runner and AP to the local client.
These are routing hints. They do not attest the physical location of
signing devices. The hosted creation key has no voting privileges. All
five test members came from one local backup. None are independently
held production keys.

## Threshold and delay

The [proposal](https://explorer.solana.com/address/FS1pjVWsETk3DDo7osoC4sdgMm7mpjrB8gQRVpQXReY7?cluster=devnet)
contains a single memo. Simulations returned 6008 with one and two votes.
After three separate member approvals, simulation returned 6021 during
the 172800-second delay. Status at verification was Approved. Earliest
execution by chain clock is 2026-12-25 20:41:13 UTC. Finalization is pending.

Run `node governance/execute-rehearsal.mjs` for a read-only check. Only the
designated devnet operator uses `--execute` with the disposable restore
directories and QDAY_DEVNET_PAYER. The script pins the devnet genesis,
account bytes and execution message, checks finalized chain time and
simulates before signing. Early execution exits 3. Fees are capped at
20,000 devnet lamports. After submission save the signature and slot.
If confirmation is interrupted, check the signature and rerun read-only
with `--verify SIGNATURE` after finalization. Resolve any unknown outcome
before retrying. This memo cannot change the vault upgrade authority.

## Public verification

Run these commands from the repository root with Node 26. No private
material or transaction submission is needed.

```sh
npm ci --prefix governance --ignore-scripts
npm ci --prefix validator --ignore-scripts
node governance/ceremony.mjs verify
node validator/verify-governance.mjs --wire
node validator/verify-vault.mjs EQbdiZmqwFfFvgaSrVAF6BwZ84L1cDU1u1zM6pUSrjLXyNhjTL6yn68FYb8fmBCVkh5ziufgBLy1ogGVeCzCkML 2hqn66fxAoX3qTNNXr3g6NQUHzeh4MGiF6cPfSSdtwinr2UajruSCoBnpfv2AZujsEwS4YUVZKNVCUBGkZAiAXpR
```

The signed receipt, creation blockhash and public identifiers are in
governance/devnet-evidence.json. The mainnet preflight explicitly excludes
these addresses. A clean reproduction of the test is a separate ceremony
using fresh disposable accounts.
