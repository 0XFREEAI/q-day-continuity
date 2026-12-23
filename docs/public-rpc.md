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
dedicated test payer for a fresh payout. Adding --disaster rotates the
key, exercises guardian recovery and replaces the fee payer after a
partial upload. A timed-out broadcast must be reconciled before retrying.
Never run these disposable fixtures with real assets.

## Limits

No deliberate traffic flood or attempt to saturate shared infrastructure
was made. The drills measure client backpressure, rate limits, multi-RPC
continuity and selected live transactions. They cannot establish validator
capacity, priority-fee behavior in a saturated cluster, production recovery
time, physically independent custody or disaster-site availability.
