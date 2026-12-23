# Pre-enrolled lost-key recovery on Solana devnet

**Experimental custody code. Keep real assets out.** The vault takes control
of one token account and holds an explicit SOL deposit until recovery. It
cannot recover a wallet that never enrolled or return the old private key.
The signing key for ML-DSA-44 must remain accessible independently.

## Deployment and verification

The separate [vault program](https://explorer.solana.com/address/8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn?cluster=devnet)
was [deployed at slot 536320806](https://explorer.solana.com/tx/3s15ShTV5zejZQmvMyua8yCuJ4md2RXDkwXs6eJGFoeTbQA3F1o31fmpeZyf4at4mD2wgf2hTHjVc4vxVH6P3z1z?cluster=devnet).
Its downloaded 606544 bytes matched the local build with SHA-256
`be1017637acdb5a2d28a1de4a7321cd348b4f5d479e130840e5eaa1392eb8ec6`.
The [subsequent devnet upgrade](devnet-integrations.md) moved the vault to Squads. The v3 deployment is unchanged.

| Fixture | Enrollment | Recovery | Finalized recovery slot | Recovery CU |
|---|---|---|---:|---:|
| Legacy SPL | [Lock](https://explorer.solana.com/tx/5JP2JNckECWMjSY71FTdbGnW1PzU6qwYMxDTrAz1LZRZCmd3hfeKe1sKzzLz3HDuRcNqSFx5iRCiG2zX2V33qVb9?cluster=devnet) | [Claim](https://explorer.solana.com/tx/6346NZFBkamACS5VquhvSqiHMe6RP52FNTBxjpazisnEEpfCQaamsgsCdviUKkjGTHhMvUKEJ5VZoXUkZ8StMcnt?cluster=devnet) | 536321069 | 275089 |
| Base Token-2022 | [Lock](https://explorer.solana.com/tx/66rUonVSTAqKBUevT2EMfJD3C9az3BtdLDKTcLf2pDPxxPHwEY5Xy23Mfv3J9aurWBDV6JZWdErwx4FjAUUPfYQ9?cluster=devnet) | [Claim](https://explorer.solana.com/tx/HqcX54sniYpNbV94QbMqfk17L8pMR9FAni3r6W5SsoTxh28Sr46iQ9ZcmzBye3avWAVoCFW2HBdG4CGjdJukzBp?cluster=devnet) | 536321262 | 272915 |

The read-only checks below need no wallet or funds. They pair each lock and
claim, derive the vault, check signers, and verify the transfer of authority
over 100 raw token units plus a 1,000,000 lamport payout. They rely on RPC
history availability. The only claim signers were the new wallet and fee payer.

```sh
npm ci --prefix validator --ignore-scripts
node validator/verify-vault.mjs 5JP2JNckECWMjSY71FTdbGnW1PzU6qwYMxDTrAz1LZRZCmd3hfeKe1sKzzLz3HDuRcNqSFx5iRCiG2zX2V33qVb9 6346NZFBkamACS5VquhvSqiHMe6RP52FNTBxjpazisnEEpfCQaamsgsCdviUKkjGTHhMvUKEJ5VZoXUkZ8StMcnt
node validator/verify-vault.mjs 66rUonVSTAqKBUevT2EMfJD3C9az3BtdLDKTcLf2pDPxxPHwEY5Xy23Mfv3J9aurWBDV6JZWdErwx4FjAUUPfYQ9 HqcX54sniYpNbV94QbMqfk17L8pMR9FAni3r6W5SsoTxh28Sr46iQ9ZcmzBye3avWAVoCFW2HBdG4CGjdJukzBp
```

## Lifecycle

1. Register with the original system wallet. The PDA uses ASCII vault4,
   owner and token account addresses. The frame commits to the recovery
   public key hash, domain, cutoff, mint, token program, token account,
   token amount and SOL deposit. Registration alone gives no protection.
2. Before cutoff, sign the lock message with the separate ML-DSA-44 key.
   Stage its public key and signature and prepare the verification cache.
   The old wallet signs lock_vault. SOL funding and SPL SetAuthority run
   atomically. Confirm the token owner is the PDA before relying on recovery.
3. After cutoff, stage a fresh recovery signature bound to the raw new
   wallet address. The destination signs recover_vault with a relayer.
   The program checks the proof, uses PDA signing to change token ownership,
   pays the lamports above rent to the destination and marks the frame spent.
   The old wallet is absent. No further recovery is allowed for this frame.
4. Close the prepared cache with its paying signer. A replacement relay can
   rebuild a cache from public material. Both local fixtures exercised this
   path after dropping the old wallet reference. Devnet reused the cache.

The SDK vaultMessage helper returns SHA-256 of the action label
(qday/vault/lock/v4 or qday/vault/recover/v4), program ID, frame, domain,
original owner, cutoff u64 LE, key hash, state and destination. The lock
destination is 32 zero bytes. Sign the digest using standard ML-DSA-44
with empty context. The runner independently constructs the asset digest.
The shared frame floors array holds deposited lamports, minimum raw tokens
and the lock flag for vault4. Legacy frames have separate PDA seeds.

## Reproduce with disposable accounts

Use Node 26 and cargo-build-sbf 4.5.0 with platform tools v1.57.

```sh
cargo build-sbf --arch v3 --features vault-devnet --manifest-path programs/qday/Cargo.toml --sbf-out-dir target/vault
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger "$(mktemp -d)" --bpf-program 8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn target/vault/qday.so
```

In another terminal run `node validator/pq.mjs --vault` and
`node validator/pq.mjs --vault --token22`. To create fresh public fixtures
append `--devnet` and point QDAY_DEVNET_PAYER at a dedicated test keypair.
The runner discards fixture keys. Interrupted runs may strand test assets.
Production wallets must never use this runner.

## Mainnet gates

- The vault locks spending until the cutoff. There is no early exit, recovery
  key rotation, guardian override or second recovery. Loss of the independent
  key can permanently strand funds. Registration cannot be repeated for the
  same owner and token account, even if the lock window expires.
- Only plain 165-byte accounts with an 82-byte mint are accepted. Frozen,
  delegated, wrapped SOL, separate close authority, mint freeze authority
  and extension-bearing accounts are excluded. No DeFi positions move.
  An address derived for the previous wallet stays at its original address.
- The payout covers escrowed SOL and surplus above rent only. Never send
  funds after recovery. Destination control is classical after release.
- A production release requires governance and signer selection by the
  operator, an independent custody and cryptography audit, reviewed key
  backup and rotation policies, protocol-specific adapters and stress tests.
  No mainnet address or deployment is configured.
