# Devnet integration report

These transactions reached finalized commitment on Solana devnet.

| Test | Slot | Receipt |
|---|---:|---|
| Squads upgrade | 536326521 | [Explorer](https://explorer.solana.com/tx/3fBKmVVgACLrn5mRz792fqhW67cCD5Ky43AWPTRuncUTWx8yo6h4u54YDnuHBW8hD7obSu6HSbR6H7Cj6vzqM78R?cluster=devnet) |
| Extended vault deployment | 536327116 | [Explorer](https://explorer.solana.com/tx/4V6SJUWGM4xMHDM72BGkfHezjYMWbarxabpgPEdZn6PcVPDG2qmuRzm4mfAouhKR4DLEuU6HoYpRPfqoTZtMPQ6a?cluster=devnet) |
| Token-2022 recovery | 536327502 | [Explorer](https://explorer.solana.com/tx/4KsHtVYVf5mq8V3euP6Tv14KcSZoCAFKEYBDaE8vuv9FNDDSrrWUGyYyESm8Fj8CNmRoLWRVNNoPQjvd1JmEE5ka?cluster=devnet) |
| Position-bound finalization | 536327688 | [Explorer](https://explorer.solana.com/tx/28rx9p1gUtFiWzRN6AwAoxLMN4FEgnnEa6nvuAuMyPR2mE9TftphAEi627yLhrAVCcTYGCAtvoSPDwor1R25YhWQ?cluster=devnet) |
| Cooperative test token migration | 536327703 | [Explorer](https://explorer.solana.com/tx/617nXx33PL9AD6aAd9SvddNCHPvWghSrKAuSKmoBXs9VbwXtF9tLmccpNn9UpbWrezBMqp3o2P9M2V5MJSyYRJAp?cluster=devnet) |
| Orca position NFT recovery | 536328498 | [Explorer](https://explorer.solana.com/tx/3QrdyAP8xRh44bS5EngdQSi6o8ACUYUd35M6TKM9w9DaQfX5zGT7Po85hL46jD4R7gffXHV562TCmmWKR79kbKP3?cluster=devnet) |
| New owner closes empty Orca position | 536328528 | [Explorer](https://explorer.solana.com/tx/3nRqX7jxCKXqGaHcbJDrFnWUvR5N6ea4Agjo17ttYT5bn1rekaFjGNmAjqudbvTCn83ovrbySq6jPpWh6Pvk2Rar?cluster=devnet) |

## Verify without a wallet

Run from the repository root with Node 26. The scripts read finalized
accounts and transactions and do not submit instructions.

```sh
npm ci --prefix validator --ignore-scripts
node validator/verify-governance.mjs
node validator/verify-governance.mjs --wire
node validator/verify-vault.mjs b9CYojfZvRnBWNArXsynLzYxdQX6p4MkwsUx8GPKVt3rauV9kqt4GywJpv3s8ucAMTg6gbAEEamVVxrXYnisChf 4KsHtVYVf5mq8V3euP6Tv14KcSZoCAFKEYBDaE8vuv9FNDDSrrWUGyYyESm8Fj8CNmRoLWRVNNoPQjvd1JmEE5ka
node validator/verify-vault.mjs 3j2f1LqUDqacjKyrtqz4dAReba4Qr2qYr3vizHY5draV8ap6xJjy6Eni2P9QjFuR5mDWny2rB9nRfn3QHqAuiQRS 3QrdyAP8xRh44bS5EngdQSi6o8ACUYUd35M6TKM9w9DaQfX5zGT7Po85hL46jD4R7gffXHV562TCmmWKR79kbKP3 orca
```

## Upgrade drill

The disposable probe EbaUuGRB7esoDxFWj1FWAzeue68izXCTxywJrDMSc4oC
was deployed with revision one. Its program and upgrade buffer were
[handed to Squads](https://explorer.solana.com/tx/N7xHS7RXFTgVMmka5uqdSczg8NUVqiisiiXjqnMJz8pzdkZzoYn3nFN6JFTL7ovSTNkovMF79Ppp6xEf1Kuh2Ew?cluster=devnet)
at vault index zero. The multisig is 2vSNSeUiRi43bXtrAcB4twWsD5AeGqfHzktbdXrLQTkX.
Proposal 1 is DeBR36RDQBgWS6dvfL1xS9rc1EuiR7sjZXQtJ5e7nVFE.
Three local development keys have full permissions and no separate config
authority. The threshold is two. Simulations rejected one approval with
6008 and early execution with 6021. After a 20-second test delay, the
upgrade executed and the loader program data matched revision two.

| Build | SHA-256 |
|---|---|
| Probe v1 | 272dd5d90510f56e0e34150ddadb736b3168abb4078e005b9676b0fc2de47b1b |
| Probe v2 | edebf5009d18087afbc02275312147a5198c9032d69cb992bf35ae348ff78822 |
| Extended vault | a344a0834f6fc088a41f658df7364edaf09dd3d74d3dfa50706192b3f89fb424 |

Build the probe in governance/probe with cargo build-sbf, adding
--features revision-two for the second binary. The drill is pinned to
these fixture addresses and test keys. Never supply production keys.
The four high npm findings shared one transitive
[bigint-buffer advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg).
The governance workspace now substitutes a local unsigned integer codec
for the native package. In governance, run `npm ci --ignore-scripts`,
`npm ls bigint-buffer`, `node check-codec.mjs` and `npm audit`.
The dependency tree should resolve to @qday/unsigned-codec. The SDK
and read-only verifiers do not use this override.

## Vault handoff

The [devnet handoff](https://explorer.solana.com/tx/3H96sLoPPXZ7rrpREDAPEZd8Kati1b2zv6i2mXYC3NzMzJhFjskEbS7NpwkHo8geGg89MxZCxASsntKmSH3w6mkr?cluster=devnet)
set the upgrade authority to CQYrURTqHir88aEYYueKvd8iiEyz41nyrdAW6pYrSAi7.
Proposal 2 H1DHzwNWzsw7rACSRiDSR3qPj5xp4N77vJVGM9ByeE3y
[upgraded the vault](https://explorer.solana.com/tx/QrRB8K44e8XPAhiFgmrndW3okjL2jpZs8Jxx6GjuwGtUUVhHD2DaxB2rwbtq34sDXd6cuHQdKEnQDA1P72K4FiN?cluster=devnet)
at slot 536331144 after the same two simulated rejections.
For the historical proposal 2 source at 32ccbb6, using cargo-build-sbf 4.5.0 and platform-tools v1.57, run
`cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --features vault-devnet`.
The 650624-byte binary has SHA-256
`db3b750b449c9bb9bd836a07d0ac26620d298ded96a1d6de94a4ae7bc6592a20`.
All three development keys share one machine. A production handoff requires
reviewed independent signer addresses, permissions, a threshold and a
delay. Confirm each signer can access the intended network. Pin the target
program, loader, program-data address and buffer digest. Independently
decode the proposal before approval, verify the authority and bytes after
execution and retain a tested rollback build.

## Dependency upgrade

[Proposal 3](https://explorer.solana.com/tx/smyeV34w8i5UeWWgFaJC4fShQzJxqhjPeoHQdbpLfrK5gNGAvDcfYYaey2qFYE3HFAWctHxZdWU46vaeCMM2vG5?cluster=devnet)
executed at slot 536343229. Both approval and delay checks were repeated.
The 593184-byte size-optimized vault uses the dependency changes and
build command in the [audit brief](audit-brief.md). Use --wire to check
the active proposal. The --vault verifier pins the prior build.

## Token-2022

The vault upgrade at slot 536327116 supersedes the v5 deployment hash.
The test mint carries MetadataPointer and TransferFeeConfig. Its token
account carries TransferFeeAmount and MemoTransfer. The claim changed the
account owner, preserved 100 units and the account extension bytes, and
paid 1,000,000 lamports. No fee-bearing token transfer occurred. Metadata
pointer support does not imply embedded TokenMetadata support. Unknown,
duplicate, malformed, immutable-owner, permanent delegate, hook and
confidential layouts fail closed. No freeze authority is accepted at
vault registration. The older cooperative snapshot path checks account
layout only and does not inspect mint extensions.

## Concentrated liquidity

readDevnetPositions accepts a web3.js connection, PublicKey constructor
and one to four position addresses. It reads position, pool and mint at
one RPC context, validates program, discriminator, position PDA, mint and
tick range, returns raw bigint liquidity and commits the ordered position
account bytes. The root does not prove user ownership, pool value or
continuity between observations. An intervening position update may
prevent finalization. Supported layouts follow the
[Orca Position](https://github.com/orca-so/whirlpools/blob/main/programs/whirlpool/src/state/position.rs)
and [Raydium PersonalPositionState](https://github.com/raydium-io/raydium-clmm/blob/master/programs/amm/src/states/personal_position.rs).

At slot 536327565 the devnet test included Raydium position
13GYRNALMAMGdiWSnYzhUmGo1iA1VtCwYE5xjPTtg14 and Orca position
11guxcz7FR8rnZcVp5AQATbEReTZPZZooAyUxbnYqcT. Both were read-only.
The program verified their commitments during migration of a separate
disposable token account. Later funded tests are described below.

Separately, the runner [opened a fresh Orca position](https://explorer.solana.com/tx/5pfnKo217ccjPMYcp6UE64p8VFodjNeMhDATFMCEMAfTVkB3gx6ZykyMi7njkRkTsS2JDUDSTdaosQC2pP51sUuV?cluster=devnet)
with zero liquidity, locked its NFT, recovered the account under the new
signer and verified identical position bytes before closing through Orca.
This does not test accrued fees, funded liquidity or rewards.

## Funded devnet positions

Each fresh pool used two six-decimal test mints and 10,000,000 units of
liquidity. Both position accounts were byte-identical across recovery.
The replacement signer withdrew all liquidity and closed the NFT position.
Amounts below are raw units per side. One unit per side remained in each
pool after withdrawal. Each recovery also paid 0.001 devnet SOL.

| Protocol | Deposited | Received | Finalized recovery slot | Receipts |
|---|---:|---:|---:|---|
| Orca | 314919 | 314918 | 536331922 | [Fund](https://explorer.solana.com/tx/5B9KkQXtEaA3kWQbJhwspmDafPLR2P8p7EUoTogyFoMELWZmr93PRYXNrLhEHdh5aw3S5zH53avHKnk8U5GBm37A?cluster=devnet) · [Lock](https://explorer.solana.com/tx/3QP8RXD9Ei6nK4W2kEm1eaH2BfTnXnDoD62XZ8i9af9dNGJE7wPoqDD2KtamFqUUUXi1s9K5PWw1D3KfhVHbVgJt?cluster=devnet) · [Recover](https://explorer.solana.com/tx/2R1QDVkVRdMui7rgBkx4NDseFPhscsdQhswjEApa5gy63wUaXaRyBTKv1pS8QN61DGofjKG67FzSGmBr27cPdqwt?cluster=devnet) · [Withdraw](https://explorer.solana.com/tx/5uQFW3wgY3yYp4PgiKWUnqUBonW5Rwr5z93RCP5m7hPEEouYLrzwn2EYE4H41krdS1EdjiYcX1pezCCKaUFZpCYS?cluster=devnet) · [Close](https://explorer.solana.com/tx/QSjoaLQGgTC2v8FVgx1DUkyF2wZ1ZXuvSp5pCiVHevfAdcya7149MUQi187nE8e3nXHt6c46eD7UEmeBQi7RTg9?cluster=devnet) |
| Raydium | 295531 | 295530 | 536332096 | [Fund](https://explorer.solana.com/tx/5nG7jhBqU6zCf7oyXHGsRMxLRuxZ9XPzX9hxK6FJqMftxpF44tXg9vcmgHpdydo4j3migBBuqf1bzdV4bqtmsGeR?cluster=devnet) · [Lock](https://explorer.solana.com/tx/5Kpt54vAQN16m6m1oFuSY8DwDGFxsjx84xv8AWi9KbmZNwp8jWrhhoxVYwrZ4SnyYWm2j4dywvgnmiFK9wbwKrPy?cluster=devnet) · [Recover](https://explorer.solana.com/tx/3478stUeGBkwSUEqFAUMg1DFqr6dcz4cZdvwpXzxAnZifWVZpg6QitTuWQPywh24ysuQjpqrbuGhAWndzhe5G7z7?cluster=devnet) · [Withdraw](https://explorer.solana.com/tx/3xPnm7WicNToHeDNfmHonMve9syZXK7aJRDA2mR2Ev9tQSTqsHeLmabAZpeHGcE8R9KFEZj8HYjknThLHaMnD7tn?cluster=devnet) · [Close](https://explorer.solana.com/tx/vsDXpa6URUgB7SJHhNaHHYeRUU1RuktvD9BnXmhMSYNqkGuiHEjiP3ojDtkWsKdoQJjfgBgzTrAjD41yhZgsqPC?cluster=devnet) |

The Raydium exception is compiled only for vault-devnet. At registration,
supply the canonical personal position PDA as the sole remaining account.
The program checks the CLMM owner, discriminator, bump, mint, nonzero
liquidity and pool against the legacy NFT's freeze authority. Both missing
and incorrect accounts failed simulation. The pool retains freeze power.
Frozen accounts can prevent recovery. These tests exclude trading, accrued
fees, rewards, concentrated positions outside the current price range and
production assets. Position state equality is a test assertion, not an
on-chain guarantee of future value.

Verify finalized receipts without keys, using the fixture amounts above.

```sh
node validator/verify-vault.mjs 3QP8RXD9Ei6nK4W2kEm1eaH2BfTnXnDoD62XZ8i9af9dNGJE7wPoqDD2KtamFqUUUXi1s9K5PWw1D3KfhVHbVgJt 2R1QDVkVRdMui7rgBkx4NDseFPhscsdQhswjEApa5gy63wUaXaRyBTKv1pS8QN61DGofjKG67FzSGmBr27cPdqwt orca 5uQFW3wgY3yYp4PgiKWUnqUBonW5Rwr5z93RCP5m7hPEEouYLrzwn2EYE4H41krdS1EdjiYcX1pezCCKaUFZpCYS QSjoaLQGgTC2v8FVgx1DUkyF2wZ1ZXuvSp5pCiVHevfAdcya7149MUQi187nE8e3nXHt6c46eD7UEmeBQi7RTg9
node validator/verify-vault.mjs 5Kpt54vAQN16m6m1oFuSY8DwDGFxsjx84xv8AWi9KbmZNwp8jWrhhoxVYwrZ4SnyYWm2j4dywvgnmiFK9wbwKrPy 3478stUeGBkwSUEqFAUMg1DFqr6dcz4cZdvwpXzxAnZifWVZpg6QitTuWQPywh24ysuQjpqrbuGhAWndzhe5G7z7 raydium 3xPnm7WicNToHeDNfmHonMve9syZXK7aJRDA2mR2Ev9tQSTqsHeLmabAZpeHGcE8R9KFEZj8HYjknThLHaMnD7tn vsDXpa6URUgB7SJHhNaHHYeRUU1RuktvD9BnXmhMSYNqkGuiHEjiP3ojDtkWsKdoQJjfgBgzTrAjD41yhZgsqPC
```

## Fresh disposable tests

Use the devnet test payer setup in the v4 guide. These commands spend
test SOL and discard fixture keys. Run sequentially. Do not use real funds.

```sh
node validator/pq.mjs --devnet --extended
node validator/pq.mjs --devnet --defi
node validator/pq.mjs --devnet --orca
node validator/pq.mjs --devnet --orca --funded
node validator/pq.mjs --devnet --raydium --funded
```
