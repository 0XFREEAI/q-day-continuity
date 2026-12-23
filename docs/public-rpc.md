# Public devnet RPC drills

All checks used disposable devnet accounts or public read-only data.
The [official endpoint](https://solana.com/docs/references/clusters),
[Tatum](https://docs.tatum.io/reference/rpc-solana) and
[OnFinality](https://www.onfinality.io/en/networks/solana-devnet)
returned the devnet genesis hash. Endpoints can change availability or
throttle anonymous clients.

## Workload and failover

Run `node validator/continuity.mjs` for five minutes. The harness
generates batches of five local read demands every 100 ms, caps the
pending queue at 500 and shares each finalized account snapshot across
the pending batch. Counters describe local demand. Upstream traffic
normally consists of one read every 3.5 seconds. The monitor checks a
previously recovered frame, account owner, data hash, genesis and
monotonically nondecreasing finalized slot. The primary is locally
withheld from second 75 through second 210. HTTP 429 triggers a cooldown
of at least 60 seconds. A digest mismatch stops the drill.

The initial 303.4-second run served 13755 of 13910 local reads with
155 pending at shutdown, five switches, two actual HTTP 429 responses
and a 6.791-second maximum gap. The first remote run failed its delivery
target because arrivals continued during the final sleep. The monitor now
stops arrivals and explicitly drains that last batch.

Under concurrent recovery traffic, a second five-minute run encountered
three actual 429 responses. It dropped 575 of 13840 local demands and
exceeded the 20-second maximum gap target at 23.564 seconds. The first
two endpoints were cooling down together. The monitor now permits the
third provider from the start and spaces Tatum reads by at least 17 seconds.
The 92-second `--overlap` regression locally withheld both routes together
for 50 seconds. All 4225 demands completed with a 6.357-second maximum
gap, two switches and no pending requests.

The corrected 302.978-second run on the proposal 3 deployment served
13885 of 13885 local demands through 90 upstream calls. It completed
87 snapshot cycles and 17 route switches, with no dropped or pending
requests, zero failed reads and a maximum gap of 5.742 seconds. The
public providers saw 50, 9 and 31 calls respectively in endpoint order.
The final sample was slot 536346048. The queue models demand using
counters, not thousands of individual network clients.

## Regional continuity

The primary observed slot 536342027 through an OnFinality endpoint
reporting AP. The [separate hosted runner](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51429046941)
started with that minimum slot and received NA responses from slot
536342324 through 536342583. It served 3140 local reads in 63 seconds.
The return run used 536342583 as its minimum and observed AP from
536342885 through 536343127. It served 2765 local reads in 61 seconds.
Both runs drained the queue with zero drops and no stale state.

To repeat, dispatch Devnet checkpoint with the last finalized slot,
then pass the resulting slot as QDAY_MIN_SLOT to
`node validator/continuity.mjs --resume` on the original host.
The hosted workflow needs no signer. The AP and NA labels come from
OnFinality's x-continent header. They identify reported routing only.
The two routes can share backend infrastructure. This was a manual
checkpoint handoff with overlapping observers, not a regional outage,
a migration of private keys or an automatic cross-region signing service.

## Payout path

A [secondary payout](https://explorer.solana.com/tx/3yQ9bkaH4Dcf7LZLGvYw4DJstpqgjo1dfC8hder9aAcHSo98JcSoWt9xnRerKeHB5qZN5Y7RJBehR4Uj5N1oBzFi?cluster=devnet)
finalized at slot 536342263 on the proposal 2 vault. Tatum supplied the
blockhash and accepted the signed transaction. The primary independently
returned the same finalized slot and serialized message. The replacement
wallet received 100 raw Token-2022 units and 1000000 lamports without
the old wallet signing recovery.

```sh
node validator/verify-vault.mjs 2W3Lm55ZsopoKAKMn6VH7LnrPf2idwWx2LtF1nfCzCQjQvfdQf8ofV7vGKuZrqD7Yqv1Ut4ebsnNpJp6mxug4Hf9 3yQ9bkaH4Dcf7LZLGvYw4DJstpqgjo1dfC8hder9aAcHSo98JcSoWt9xnRerKeHB5qZN5Y7RJBehR4Uj5N1oBzFi
```

Use `node validator/pq.mjs --devnet --extended --failover` with the
dedicated test payer for a fresh payout. The current writer uses OnFinality
with 1.5 seconds between requests and checks confirmation via the primary.
Adding --disaster requires a dedicated empty standby keypair as documented
in [resilience](resilience.md). It rotates the
key, exercises guardian recovery and replaces the fee payer after a
partial upload. A timed-out broadcast must be reconciled before retrying.
Never run these disposable fixtures with real assets. Run
`node validator/check-submit.mjs` offline to check unavailable providers,
unknown outcomes, signature mismatches, wrong genesis and expired submissions.
An ambiguous broadcast may retry the identical signed bytes only.

## Incident notes

Two combined test fixtures stopped before payout. The first required the
original fee payer after relay replacement. The second hit Tatum's anonymous
five-request-per-minute quota before obtaining a signature. Each fixture
funded a temporary relay with 0.09 devnet SOL and locked 0.001 devnet SOL
and 100 disposable token units. The in-memory fixture signers are gone.
The original relay reclaimed the two partial upload deposits. Do not
count the remaining standby funds or their prepared caches as recoverable.
The harness now checks the original sponsor and standby roles separately
and requires the operator to retain an empty devnet-only standby keypair.
Fixture wallet and ML-DSA keys are still disposable.

A third disposable fixture encountered HTTP 429 while fetching a
blockhash, before signing. Its retained relay allowed [return of 89957432
lamports](https://explorer.solana.com/tx/2vTycxgVEC6sYfieEfJW5DedpyYZ16BSszh3dbRb7Q9APksMoBVdHtwSTj5EAgw2tMrHccNgULaSghuXAjjqv6Ws?cluster=devnet)
including cache and upload rent. This fixture's 0.001 devnet SOL and
100 test units also remain locked. The updated client falls back before
signing on transport errors and fails closed on a different genesis.
Across all three failed runs, there are three unrecovered frames, two
unavailable standbys and no user assets involved.

## Final combined run

The [proposal 3 recovery](https://explorer.solana.com/tx/5JJ42xrdCyb8DzfGY1LfAe6SCcTWxrXn6vMKsRtKDrjGpTcduf495dB2aqxqLGKE4Fap5P3LeRgWuvDZQemrxV1r?cluster=devnet)
used the retained standby after a 1600-byte interruption and local
429/503 injection. The guardian quorum formed at 536345951. The candidate
became eligible at 536346091. OnFinality submitted the transaction and
the primary verified its message at finalized slot 536346293. Only the
standby and replacement wallet signed. The new owner controlled 100 raw
Token-2022 units and received 1000000 lamports. The test released the
cache, returned remaining standby funds and closed the partial upload.

Verify with the following commands after installing validator dependencies.

```sh
node validator/verify-governance.mjs --wire
node validator/verify-policy.mjs 9cmdS7mgpZNs5b9VTNSJMvXQTepatsfR74AsaqUZGxzG 2iEt5kWW9KEA8CCQdv1cdMRHYJozTJDCTUjQ1bsAGY77VX2rjpseA86nGE8q1Xik3QNG2oUk9P3wDpbinYgPiVje 5BBjLCdAEGqcFBR5ogGXAP6tXrpuJUBJmzGRxRxqoTLvLZKHds6p6zGJCwdyY532WCJfmeMKQ5exU9epkjHAWhZJ 2QHoQ7AhvqAxWFEfr2mE6kueK9ADs2BX2834phTBX276BX8aKnDfrJfvcNc1reiHfBNLzCCpkDWAfLDnLuEebprK 3d3QsntAgbPVNvBzmMx1WM3qswz2mBEivUdGij2ypF452vgTLKeN525B5YbmgrR34ZyY1vDztJoVviGW5xcwXy7V 2p5rKDxUPDh5pZ1hrH3dv4CmDF55GE3hQm52C4TrjJbpBiZbcaPoVFaqchSYvCV5N2Gv5afpqbPGdDxwSM8sBYYR
node validator/verify-vault.mjs hxCEykbckBC4h1hTaPgDgeZ5nb3EuGZLcxv9Z7RWgRTuu12v6ABZLqbDky9ruukSsekoaa8Z8Y7yBkFwaYCa7HY 5JJ42xrdCyb8DzfGY1LfAe6SCcTWxrXn6vMKsRtKDrjGpTcduf495dB2aqxqLGKE4Fap5P3LeRgWuvDZQemrxV1r
```

## Limits

No deliberate traffic flood or attempt to saturate shared infrastructure
was made. The drills measure client backpressure, rate limits, multi-RPC
continuity and selected live transactions. They cannot establish validator
capacity, priority-fee behavior in a saturated cluster, production recovery
time, physically independent custody or disaster-site availability.
