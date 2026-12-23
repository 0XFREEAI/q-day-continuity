# Four-validator private drill

Use a disposable Linux test environment with network namespace permissions,
Node 26, Python 3, iproute2, curl, tar and bzip2. Run from a clean checkout.
The [Agave 2.3.13 archive](https://github.com/anza-xyz/agave/releases/tag/v2.3.13)
contains the full validator, genesis and faucet tools. This older version is
for isolated testing only. Build the separate workload with cargo-build-sbf
4.5.0 and platform tools v1.57 before switching CLI versions.

```sh
npm ci --prefix validator --ignore-scripts
cargo build-sbf --arch v0 --manifest-path ops/private-load/Cargo.toml --sbf-out-dir target/multi -- --locked
tools=$(mktemp -d)
(
  set -e
  cd "$tools"
  curl -fsSL https://github.com/anza-xyz/agave/releases/download/v2.3.13/solana-release-x86_64-unknown-linux-gnu.tar.bz2 -o release.bz2
  echo "c43539ebdf6942472e8b87635d6ea55f428a51e3d0219f7b6f720fc6b19fade0  release.bz2" | sha256sum -c -
  tar -xjf release.bz2
) && PATH="$tools/solana-release/bin:$PATH" bash ops/multi-run.sh target/multi/private_load.so
```

The wrapper creates a fresh ledger directory and a network namespace with
loopback only. Use the wrapper, never start the faucet on a shared network.
Keep all generated identities, vote keys, stake keys and ledger files private.
The script stops the nodes on exit. It leaves the test directory for review.

Four validators share one genesis with equal stake. The client checks the
genesis and identities, submits synthetic compute transactions through node 3,
stops that process around second 20, and routes through node 0. Around second
55 node 3 restarts from its existing ledger. The client switches back when
finalized roots differ by at most five slots and genesis agrees. The local
receiver flags the outage and resolves after recovery. No authority is moved.
The test does not exercise an in-flight application request during the brief
pause to stop the node. The client resumes submissions on the alternate RPC.

This is process isolation on one host. A full host failure, regional outage,
current-release consensus behavior and multi-validator Q-Day vault recovery
need separate evidence. The workload only invokes the synthetic compute
program. The [single-validator test](private-cluster.md) covers vault recovery.

## Interpret the results

The default profile attempts batches of 18 every 100 ms with RPC retries
disabled. Export `QDAY_LOAD_MODE=--paced` before starting the wrapper
to use batches of six and a maximum of eight RPC retries. Neither profile
creates fresh transaction signatures on timeout. Run the two profiles
separately. The measurement window is 90 seconds, followed by a wait
for expiry and finalized block reconciliation. Client acceptance alone
is insufficient. Inspect unseen and failed counts in distributed.json.
A successful exit checks failover and evidence consistency. It does not
guarantee delivery of every packet.

The high-load run submitted 16,002 transactions. Of these, 11,297
finalized and 4,705 were unseen after expiry. Of the 6,120 submitted
while the primary was stopped, 3,318 finalized. All four validators
were observed leading blocks containing test transactions. The three
survivors advanced their finalized roots from 221 to 275 before restart.
All four agreed on slot 451 and its block signatures after rejoining.
The returning node logged missing epoch information during replay.
All four later reported a common vote root of 574.

The leader logs recorded 7,573,430 scheduler retry events across
190 produced slots. A single packet can generate many events. The
retry counter is distinct from client retransmission or delivery failure.
The local incident opened at 21.092 seconds, escalated at 29.553
and resolved at 71.643. See [local incident handling](local-escalation.md).

On the same cluster the paced run finalized all 5,364 submissions,
including 2,070 while the primary was offline. Eighteen landed after
the cutoff. The nodes agreed on block 898 and reported a common vote
root of 1,051. The incident opened at 20.604 seconds, escalated at
29.038 and resolved at 72.599. Both rate and retry settings changed,
so the result does not isolate the effect of either change. The retry
policy is a test setting and carries no mainnet delivery guarantee.
