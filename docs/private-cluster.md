# Private validator congestion rehearsal

## Reproduce on Linux

Use a dedicated test machine with Linux network namespace permissions,
Agave 4.4.2, cargo-build-sbf 4.5.0, platform tools v1.57, Node 26.1.0,
Python 3 and iproute2. Build and install dependencies before isolation.
Work from a fresh checkout. No wallets or external RPC configuration
are needed. The runner pins both test binaries and uses fresh faucet keys.

```sh
npm ci --prefix validator --ignore-scripts
CARGO_PROFILE_RELEASE_OPT_LEVEL=s cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --features vault-devnet --sbf-out-dir target/private-vault -- --locked
cargo build-sbf --arch v3 --manifest-path ops/private-load/Cargo.toml --sbf-out-dir target/private-load -- --locked
bash ops/private-cluster.sh target/private-vault/qday.so target/private-load/private_load.so
```

The script starts a new validator with only loopback connectivity.
It writes to a fresh temporary directory and stops the validator on exit.
Keep the ledger and generated keys private. Never deploy the synthetic
workload on a shared cluster. The workload is a separate Cargo workspace
and is excluded from the vault build.

## Measurements

The first run on Agave 4.4.2 covered slots 106 through 320 on a fresh
single-node ledger. All 19,756 synthetic submissions finalized. Of these,
19,254 appeared through slot 320, leaving 502 to land after the cutoff.
The zero-price group landed 9,424 of 9,880 through the cutoff. The
10,000 micro-lamport group landed 9,830 of 9,876. This one comparison
does not establish a recommended fee. Both sampled transactions used
1,100,308 CU. Agave counted 48,689 retry events across 211 of 213 interior
slots. Median block cost was 99,124,785 and peak block cost was 99,404,530.

The control completed in 21.516 seconds and the overlapping recovery in
21.608 seconds. Both validated the new authority, 100 raw token units,
preserved extension bytes, 1,000,000 lamports, duplicate rejection and
temporary account cleanup. The fixture uses local keys and local funds.

A second fresh ledger finalized all 19,778 submissions. At the cutoff
524 were still pending. Agave recorded 47,869 retry events in 211 of
213 interior slots. Control and loaded recovery took 21.848 and 21.620
seconds respectively. The two runs are insufficient for a latency SLA.
The second run required an explicit TERM after data collection. The
runner now sends TERM on exit, including failed control runs.

Two clean local builds and a [separate hosted runner](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51438657886)
reproduced both ELF files. The SHA-256 values are

- Default test profile `ed8bdc3a4f8e4a3b154a022ee9a414bac927597e3ba0912f0f70369f212f0c74`
- Devnet vault profile `07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b`

## How the load test works

The isolated validator runs a control recovery before ten disposable fee
payers submit batches of 22 signed transactions every 100 ms for 90 seconds.
Half of each complete group of 20 targets a price of 10,000 micro-lamports
per CU and half targets zero. Each transaction requests 1.4 million CU.
The child process starts a second full Token-2022 recovery after ten seconds.
Check its exit code, timing and postconditions even if signatures finalize.

The status collector waits for the last blockhash to expire at finalized
commitment. The inclusion checker separately matches signatures in finalized
blocks through the observed end slot. Retry events count scheduling attempts,
including repeats for the same transaction. Block cost is Agave's metric,
distinct from actual execution CU. Slot summaries exclude boundary slots.

## Release limits

This tests one validator and one recovery per condition. It does not estimate
a latency percentile, reproduce a distributed fee market or measure regional
failover. The default ID is still a test ID. A new production identity,
independent builder verification and audit remain required. Never promote
either test binary to production.
