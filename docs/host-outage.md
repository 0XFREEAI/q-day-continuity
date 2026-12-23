# Recovery through a secondary VM outage

This extends the [four-validator two-host drill](two-host.md). The fault
was a full shutdown of the dedicated Linux VM on the Mac mini, including
its validator, RPC, network namespace and tunnel. The physical Mac and
unrelated Docker VM stayed running. The x86 laptop retained three equal
validators, the load generator, HTTP relay and WebSocket listener. This is
a secondary-host loss experiment. A laptop failure removes 75% of the
test stake and the client. Independent regional survival is unproven.

## Recorded run

On 2026-12-23 UTC the repeat run r2 used private genesis
`DmMGZZReTMNRaiju8PWfEFZK1QuKmEf8aqFVbYdJdamc`. The vault locked at
slot 1269. With the VM confirmed stopped, recovery finalized at slot 1323,
using 279,863 compute units. The three local vote roots reached 1328 while
the remote root remained at 1255. The payout block contained 60 load
transactions and had a total measured cost of 66,354,366. The client never
needed the old wallet to recover. It verified a payout of 1,000,000 test
lamports, 100 token base units, preserved extensions and rejection of a
substituted destination.

The sender submitted 16,200 unique load transactions over 90.001 seconds.
Maximum batch start deviation was 3 ms. All finalized. Of those, 16,182
landed by the sampled end slot 1587 and 18 later. The 180 TPS figure
describes offered load. It does not imply a continuous finalized rate
of 180 TPS or a delivery guarantee. The former two-retry profile was
changed to 15, so the separate effect of fault placement is unknown.

Shutdown request to confirmed RPC loss took 11.505 s, including an RPC
timeout. The client selected its alternate 16 ms later and observed
finality 1.681 s after confirming loss. The test uses an orchestrated
pause and explicitly selected survivor. It cannot measure autonomous
failover of a production wallet previously connected to the lost host.

Rejoining required operator intervention. The previous stream stalled
during VM shutdown. Its dedicated tunnel helper was stopped and a fresh
authenticated link established before relaunching the validator. The
harness now bounds stalled writes, with a pipe regression test. That
change has not been tested through another VM power cycle. During rejoin,
the primary limited incoming repair requests to 800 kbit/s per local
validator with 6 KB bursts, after the workload and payout completed.

An earlier attempt also finalized a payout at slot 152. A mid-run harness
update led to a duplicate client start and replaced client evidence.
That attempt is excluded from the reported sample. The repeat used a fixed
copy, an armed controller, exclusive client markers and no-clobber logging.

## Procedure

Use Agave 4.5.2 and the hashes and isolation checks in the two-host drill.
Use a fresh private ledger, and keep the VM ledger and ARM binary on
persistent private storage across boot. Install a fixed copy of the harness
outside any editable checkout. Never update it during a run. The initial
primary link uses `link.py primary --persist` so the local validator
bindings survive disconnection. The secondary uses `link.py secondary`.
Check the four roots before starting.

1. From the ledger directory outside the network namespace start
   `bash "$LAB/power.sh" r2 ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes "$MAC"`.
   Use a pinned SSH destination and only the isolated qday452 Colima
   profile created for this drill. This controller can stop and start it.
2. Wait for r2.armed. Inside the primary namespace run
   `LAB_HOST_FAILURE=1 LAB_BATCH=18 LAB_CADENCE=steady bash "$LAB/run.sh" r2`.
   Use a new run name each time. The traffic generator uses 900 scheduled
   batches, no payout boost, and up to 15 RPC retries per signature.
3. After an early rejection the client requests shutdown. The controller
   checks Colima status and the client checks the secondary RPC is down.
   HTTP switches from laptop validator 2 to laptop validator 1. The Mac
   does not submit the payout in this scenario. The client checks a
   substituted destination, valid recovery, cache cleanup and replay refusal.
   It observes finality and advancing survivor roots before permitting restart.
4. Wait for r2/vm.started and the old link to exit. From the isolated
   primary namespace use `bash "$LAB/repair.sh" r2 start` for the recorded
   repair bandwidth limits. Reconnect using `link.py primary --resume`
   with a new secondary process. Relaunch secondary nodes.sh from the same
   VM ledger and identity. Do not replace it with a surviving node's ledger.
5. Wait for four advancing roots and matching finalized block and account
   views. Save counters with `bash "$LAB/repair.sh" r2 stop`. If only the
   verification step times out, use `node "$LAB/rejoin.mjs"` from the run
   directory with PRIVATE_GENESIS exported in the primary namespace.
   Never relaunch the payout to refresh verification. After signature
   expiry run receipt.mjs and report.py. Stop the lab and delete the
   dedicated test namespace including its persistent TUN.

The private experiment uses disposable SOL and tokens. There is no public
explorer link. The local report is operator evidence and does not replace
an independent audit or a production deployment rehearsal.
