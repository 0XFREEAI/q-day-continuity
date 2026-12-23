# Two-host vault recovery under load

On 2026-12-23 UTC, a private development cluster ran four voting validators
built from [Agave v4.5.2](https://github.com/anza-xyz/agave/releases/tag/v4.5.2).
Three ran in Linux on an x86 laptop and one in a separate 4 CPU, 6 GiB Linux
VM on an ARM Mac mini. Each held 25% of disposable stake. A read-only
mainnet node sample showed 99 nodes reporting this version. The cluster
used development features, sleep PoH, a private faucet and a preloaded
program. These settings do not reproduce the mainnet feature set, fee market,
WAN topology or upgradeable deployment.

## Observations

| Measurement | r2 repeated bursts | r3 dense bursts |
|---|---:|---:|
| Submission duration | 90.487 s | 90.899 s |
| Finalized fixture transactions / submitted | 6,504 / 6,504 | 12,120 / 12,120 |
| Last observed primary slot before shutdown | 625 | 935 |
| Lock / recovery slots | 616 / 652 | 926 / 964 |
| Block cost at recovery | 2,484,020 | 97,182,705 |
| Fixture signatures in recovery block | 2 | 88 |
| Recovery compute units | 278,421 | 274,938 |
| Cost ≥ 90M during outage window, blocks with finalized load | 5 | 12 |
| Node 0 scheduler retryable attempts across run | 484 | 2,237 |
| Confirmed refusal to backup selection | 318 ms | 314 ms |
| Confirmed refusal to four-node reconciliation | 35.779 s | 32.373 s |

Node 0 produced slot 964 and logged six retryable scheduling attempts for
that slot. Attempts can count the same transaction more than once.
The 90M threshold is a reporting convention. Block cost and execution
compute units are distinct. The window starts after the last observed
primary slot and ends at the confirmed slot sampled before restart.
The timing excludes shutdown, failure detection and any production backoff.

The unchanged `validator/pq.mjs --extended` client enrolled and locked a
vault, discarded the old signer, uploaded a recovery proof and received the
expected early rejection. The harness stopped validator 2, verified a refused
connection and switched HTTP reads and submissions to validator 3 on the Mac.
WebSocket confirmations stayed on validator 1. The backup rejected a substituted
destination. Recovery with the relay and new destination paid 1,000,000 test
lamports and changed Token-2022 authority while preserving 100 base units and
extension bytes. The client checked replay rejection and cleanup. After restart
all four vote roots advanced and all four RPCs agreed on the finalized payout
block hash, frame, destination and token state. The local receiver opened,
escalated after eight seconds and resolved both incidents. No external pages.

The load generator used ten disposable payers, a separate compute-heavy
fixture and at most two RPC retries. Each burst sent six batches of 24.
The denser run added a bounded burst on payout submission. Signature
accounting ran after blockhash expiry. The receipt check verified the
signed recovery instruction and intersected the block signatures with the
load IDs. These are two samples. No availability or latency SLO follows.

**Failed trials matter.** The first uncompressed link had severe packet
loss before all nodes could vote. A compressed SSH transport and coordinated
restart established voting. On the new ledger a steady 180 submissions/s
trial (r1) saw remote vote-root lag and 127 unseen signatures out of 16,200.
Its stop marker went to the wrong directory, so it did not test failover.
The corrected harness addresses the parent ledger and rejects stale roots.
The passing burst profiles do not establish recovery at steady 180/s.
Losing the laptop removes 75% of stake. This topology cannot demonstrate
whole-host or regional fault tolerance. See [release review](mainnet-review.md).

## Reproduction

Use disposable private Linux environments with TUN, iproute2, OpenSSH,
Python 3, Rust 1.99.1 and Node 26. Install the frozen validator dependencies.
Build the locked release at `cc3309b573fc46ea7e5beece3bcfb2b455cf3599`
with release LTO disabled. Include solana-genesis and solana-faucet on
the primary. The lab used solana-keygen 4.4.2. See the
[ARM build](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51444140115).
The ledger script checks both SBF digests before generating any identities.
Never use existing wallets or expose the faucet.

1. From an empty owner-only ledger directory on the primary run
   `unshare -n bash "$LAB/genesis.sh" "$PROGRAMS" "$VAULT" "$LOAD"`.
   LAB points to ops/hosts and PROGRAMS to Agave program-binaries/src/programs.
   Copy only node3, id3.json and vote3.json over authenticated SSH to an
   empty private directory on the secondary. Stage harness code separately.
2. Create a fresh named network namespace on each host. Run link.py primary
   in the first and link.py secondary in the second, connecting stdin and
   stdout bidirectionally over pinned SSH with compression, no PTY and no
   agent forwarding. Use a private FIFO for the return path. Only loopback
   and the point-to-point TUN should exist. Neither namespace needs a gateway.
3. From the corresponding ledger directories within these namespaces start
   `bash "$LAB/nodes.sh" primary` and `bash "$LAB/nodes.sh" secondary`
   together. Check four advancing roots. From the primary namespace run
   `LAB_BATCH=24 LAB_CADENCE=burst bash "$LAB/run.sh" r2`, then use
   `LAB_CADENCE=dense` and a fresh r3 directory name. The wrapper combines
   the client, generator, receipt and offline analysis used for the drill.
4. On interruption inspect pause2, offline2 and restart2. To end the lab,
   create a stop file in each ledger directory, verify validator and faucet
   exit, close the link and remove the disposable namespaces. Stop the VM.
   Keep keys, raw ledgers and SSH configuration out of exports.

Private genesis `A9L1hJE3LwcaUDBCNL1G1uaas4zqrnnr8z6amzvizzbE`.
For the evidence bundle, run `sha256sum -c SHA256SUMS` at its root
before regenerating either summary with `python3 ../report.py` from
r2 or r3. Local evidence is operator-generated and requires independent
reproduction before any production decision.
