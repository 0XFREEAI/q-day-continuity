# Q-Day v3 devnet test report

Program `HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj` is upgradeable.
At slot 536317882 the downloaded 557632-byte program matched the local
default SBPF v3 build with SHA-256
`2b74801b2a2f6a1c264940dbd3046efe0192aeaf0d2c89cf3df3018df24c3dff`.

## Finalized devnet transactions

- [Deployment](https://explorer.solana.com/tx/4GBczjj3btq56btDjuhdpppVExzXsa3BTMaXc5Lnz4kZLpMFtByyLFt3mLvhW1c2Nv5zB6cXWVTazkDfaBkWnKSU?cluster=devnet)
- [SPL finalize](https://explorer.solana.com/tx/3qB7CPiYnxcuPEEPSqX6GC9JX6VEU5ssVghY4t1RcX9JG9CgFnPSyFNE9FBv8iUebtBHNja9yJHpnpt1mCXdnB93?cluster=devnet)
- [SPL migration](https://explorer.solana.com/tx/QoeuocTvYcEVvQpDm4ANBtzsLpeFSnKLvsZg1qU1jGNPrmpfnGwTuALvormGgtfjm3BU6vJszftxHS496vruFxF?cluster=devnet)
- [SPL cache refund](https://explorer.solana.com/tx/5qPsppr1jaFTpj4u5RN2VfwpUY4DaZqUktG9B3B6zZDnG2MvyM3AZ6YtLKds9njZASVPb59mSwRW6b6WPowvAMw7?cluster=devnet)
- [Token-2022 finalize](https://explorer.solana.com/tx/mFCeXrQjwDiw1kpVUc7ijmn32sPttkCUUPQL3ELXtuNH7yj556b13xDSdFxG4opxcjwAGbgBrnwVwR4Y8oHBqfX?cluster=devnet)
- [Token-2022 migration](https://explorer.solana.com/tx/detB7uzrgtx1qd5RP5o83aN4KQWyVjFesRs47WMu3cX1u8CKf93aM7guT37PY8ig9CkMgnY9edUQ6P3HgvsjKTH?cluster=devnet)
- [Token-2022 cache refund](https://explorer.solana.com/tx/XrGrySkpLuDRsURGnpwsdtA4561jXrvremvZE8RiaQRAzyyEHSnRRhQZr8CHfbhzNxpZ95GBffKh7VDG7SLsxCt?cluster=devnet)

| Test | Prepare CU | Finalize CU | Migrate CU |
|---|---:|---:|---:|
| Legacy SPL | 1,091,006 | 271,605 | 6,972 |
| Token-2022 base | 1,092,637 | 274,432 | 9,385 |

Preparation moves work out of finalization. Total work for a single recovery
is slightly higher. The largest signed transaction was 1,051 bytes.
Both disposable accounts retained 101 units under the new signer.
Neither test used mainnet assets.

## Reproduction

Use Node 26, cargo-build-sbf 4.5.0 and platform tools v1.57.

```sh
npm ci --prefix validator --ignore-scripts
cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --sbf-out-dir target/pq
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger "$(mktemp -d)" --bpf-program HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj target/pq/qday.so
```

Run `node validator/pq.mjs` and `node validator/pq.mjs --token22` separately.
For public devnet append `--devnet` and set QDAY_DEVNET_PAYER to a dedicated
test keypair file outside the repo. The runner verifies the genesis hash.
It spends test SOL, creates disposable wallets, mints, token accounts and
frames, and discards fixture signing keys. Fixture rent and balances may be
unrecoverable. Failed runs may leave a cache or upload funded.

## What the program enforces

The frame stores minimum wallet lamports, token account lamports and raw
token amount at enrollment. The v3 snapshot hashes ASCII qday/assets/v3,
wallet, wallet floor, token address, token program, rent floor, the 165-byte
token data with amount replaced by its floor, and the position root.
Floors use u64 little endian. Deposits are accepted. A lower observed balance
fails. Intermediate withdrawals followed by replenishment are undetectable.

Up to four additional read-only accounts are bound in order. Start with
32 zero bytes and SHA-256 each previous root, address, program ID and data.
The SDK helper positionRoot checks expected program IDs. The test uses a
second mint and rejects account substitution. This generic commitment does
not interpret lending health, liquidity, derivatives or protocol authority.
Live DeFi adapters need protocol-specific validation and fixtures.

Use the v3 pqRecoveryMessage helper. Its domain is qday/pq/v3 and the
destination is SHA-256 of the new signer public key. The signed fields
otherwise follow the archived v2 guide. Never reuse v2 signatures or frames.
The client must check the enrollment domain and key fingerprint.
A relay uploads the key and signature, then allocates a 20,616-byte
program-owned signer account and calls prepare in the same transaction.
The cache binds the prepared ML-DSA-44 key and refund signer. Finalize
checks the signature after cutoff and closes the upload. Release the cache
separately. The frame and relay seeds are shown in validator/pq.mjs.

Migration rechecks the snapshot and uses SPL SetAuthority with both wallet
signatures. Only plain initialized 165-byte token accounts without delegates,
native wrapping or separate close authority qualify. No SOL, mint authority
or protocol position moves. The source key can still move assets before
migration. Lost-key rescue, extended Token-2022 accounts, associated account
remapping, proof of possession at enrollment, upgrade governance, worst-case
compute testing and independent audits remain open. Do not use real funds.
