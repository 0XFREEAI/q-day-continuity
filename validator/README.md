# Local SBF checks

For the default ML-DSA-44 program follow [the v3 guide](../docs/pq-v3.md).
The checks below cover the legacy classical path.

Run from the repository root with Node 26 and the Solana CLI. Use a fresh ledger each time.

```sh
npm ci --prefix validator --ignore-scripts
cargo build-sbf --manifest-path programs/qday/Cargo.toml --sbf-out-dir target/locked
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger "$(mktemp -d)" --bpf-program HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj target/locked/qday.so
```

Run `node validator/run.mjs --locked` in another terminal. Stop the validator
and wait for exit. Then exercise the local-only transaction signer path.

```sh
cargo build-sbf --manifest-path programs/qday/Cargo.toml --features local-classical --sbf-out-dir target/classical
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger "$(mktemp -d)" --bpf-program HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj target/classical/qday.so
```

Run `node validator/run.mjs` separately. The test uses ephemeral wallets,
local faucet funds and synthetic state. Stop the validator after testing.
Never deploy the local-classical binary to a public network.
