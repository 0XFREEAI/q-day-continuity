# Active router and validator loss

The lab uses two independent Linux routing tables on the same laptop.
The active router also hosts validator 2. A separate network namespace
hosts validator 0 and the recovery client. The VPS and Mac mini each run
one validator and reach the routers through separate SSH tunnel endpoints.
The [placement check](routed-cluster.md) still flags the laptop as a
single point of failure. Both routing paths and 50% of stake would disappear
if the laptop lost power. This experiment does not demonstrate physical
host or regional redundancy.

## What the test verifies

An independent supervisor polls validator 2 for the expected genesis.
Three consecutive misses with a healthy local RPC cause all six directed
routes between the survivor edges to switch to standby. The detector
does not read a fault flag or stop request. A separate test process waits
for the early proof rejection to bound the experiment, checks its target
against the private ledger and namespace, drops the three active links
and abruptly terminates only that test validator. The client waits for
the routing event before using the VPS. This is a controlled interruption
with an unsignaled failure from the detector's perspective.

The supervisor checks both remote RPCs over the new routes. After a
65-second hold it verifies the old namespace has no processes before
restarting the original identity from its ledger. It restores kernel
routes removed by link shutdown. Survivor traffic stays on standby.
The controller is a one-shot lab supervisor. A failed RPC can also
indicate a service outage or partition. It cannot independently diagnose
a physical crash, transfer production authority or fence a remote signer.

## Measurements and exclusions

On 2026-12-23 UTC, r3 used Agave 4.5.2, four equal voters and the
existing vault binary on a private development genesis. Each synthetic
load signature had up to 15 RPC retries. At 180 scheduled submissions
per second, 15,134 of 16,200 eventually finalized, including 3,121 after
the measured end slot. The remaining 1,066 were absent from all four
validators after expiry. The payout finalized at slot 516 while validator
2 remained at root 475. The other roots reached 528. It shared a block
with 87 load signatures. The detector took 1.158 s from fault onset,
route changes took 22 ms, and the client observed finality 28.355 s
after fault onset. Agave reported a consensus standstill starting at
slot 475 and ending at 480. Network failover alone did not immediately
restore finality.

The earlier r1 trial missed the offline-finality evidence deadline
during a shorter 22-second hold. It also exposed missing kernel routes
after restoration. The harness now reinstalls those routes. Trial r2
stopped at the vote freshness check. Neither trial counts as a pass.
All traffic and signatures are private development fixtures. The client
tests the pre-enrolled Token-2022 vault, including old-key loss,
destination substitution, balance and extension preservation and replay
rejection. It does not test a mainnet deployment.

## Retry experiment

The second complete trial (r4) increased the private generator's retry
limit from 15 to 90. It used the same signed bytes for retransmission,
with no change to the production client. Both trials used 900 scheduled
batches of 18 unique fixture transactions. Results count unique signatures.

| Measurement | r3 | r4 |
|---|---:|---:|
| Submission window | 90.001 s | 90.003 s |
| Landed by the sampled end slot | 12,013 | 15,046 |
| Landed later | 3,121 | 1,154 |
| Unseen after expiry | 1,066 | 0 |
| Fault onset to detection | 1.158 s | 1.151 s |
| Route changes | 22 ms | 27 ms |
| Fault onset to observed payout finality | 28.355 s | 22.772 s |
| Restart request to reconciled state | 24.660 s | 24.970 s |
| Recovery slot | 516 | 1054 |
| Payout block cost | 96,083,297 | 99,388,182 |
| Competing load signatures in payout block | 87 | 90 |

Trial r4 finalized while the failed validator was at root 1018 and the
survivors reached 1058. All four later reported root 1323. Standby packet
counters rose on all three links while active ingress counters were flat.
All six directed paths stayed on standby after rejoin. Agave reported a
standstill from slot 1018 to 1020. These samples do not establish continuous
180 finalized TPS, causal improvement from retries, or a production retry
recommendation. Detection starts at fault injection. Route timing covers
the route changes after detection. Payout timing includes the recovery cutoff and client checks.

Private genesis `8nWaUD8MVeKg4o4nfXLDtuVmBdKks39zYSaS8X38mkXD`.
Trial r4 payout `4ANMQFmHMXGsn64bPVHdsQ28dbbRrgW1UWoZpTHRR1EhEd8GacScXBXs3eCNQQ6HpXtSBpMsyb4z2kB6xUTPHWjE`.

## Reproduce on disposable machines

Use the pinned dependencies, fixture hashes and offline genesis instructions
in [the two-host drill](two-host.md). Use a fixed copy of the scripts.
Run fabric.py setup on a clean Linux test coordinator. It creates qday452,
qd-mac, qd-vps, qd-active and qd-standby with no default routes. Verify no
existing namespaces use those names. As in [the routed runbook](routed-cluster.md),
carry each link over a dedicated authenticated SSH stream.

| Local namespace | Local link.py arguments | Remote link.py arguments |
|---|---|---|
| qd-mac | primary --mac-edge | secondary |
| qd-vps | primary --vps-edge | secondary --peer1 |

Start nodes.sh hub inside qday452 and nodes.sh active inside qd-active
from the same primary ledger. Start peer1 on the VPS and secondary in
the Mac guest. Confirm the four roots advance. With the pinned validator
binaries on PATH, run `bash "$LAB/hub-run.sh" r3` from the primary ledger
outside the namespaces. The harness needs permission to manage only its
private namespaces and test processes. Never point it at a live validator.

Wait for the verified marker. The supervisor remains attached to the
restarted manager until the operator creates stop in each ledger. Verify
all managers exited before closing tunnels and removing test namespaces.
For offline review, check SHA256SUMS and run `python3 ../report.py`
from the evidence run directory. To repeat the higher retry profile
set LAB_RETRY_90=1 before launching hub-run.sh. Cross-check missing
load IDs with crosscheck.mjs inside qday452 with LAB_ROUTED=1 and the
exact PRIVATE_GENESIS exported. Vote placement uses operator-confirmed
machine labels. The evidence is operator-generated and needs independent
reproduction before a release decision.
