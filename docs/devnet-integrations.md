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
The governance-only development tree includes a transitive
[bigint-buffer advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg).
npm reports four high findings through this chain. The test used
--ignore-scripts and the JavaScript fallback. No governance dependency is
required by the SDK or read-only verifier. Do not promote this test signer
environment to production.

**The Q-Day vault itself is still single-authority.** A real handoff requires
reviewed independent signer addresses, permissions, a threshold and a
delay. Confirm each signer can access the intended network. Pin the target
program, loader, program-data address and buffer digest. Independently
decode the proposal before approval, verify the authority and bytes after
execution and retain a tested rollback build.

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
disposable token account. Raydium position custody is unsupported.
Its position mint may retain freeze authority.

Separately, the runner [opened a fresh Orca position](https://explorer.solana.com/tx/5pfnKo217ccjPMYcp6UE64p8VFodjNeMhDATFMCEMAfTVkB3gx6ZykyMi7njkRkTsS2JDUDSTdaosQC2pP51sUuV?cluster=devnet)
with zero liquidity, locked its NFT, recovered the account under the new
signer and verified identical position bytes before closing through Orca.
This does not test accrued fees, funded liquidity or rewards.

## Fresh disposable tests

Use the devnet test payer setup in the v4 guide. These commands spend
test SOL and discard fixture keys. Run sequentially. Do not use real funds.

```sh
node validator/pq.mjs --devnet --extended
node validator/pq.mjs --devnet --defi
node validator/pq.mjs --devnet --orca
```
