# Vault verification for SDK 0.3.0-rc.4

Both tests ran on Solana devnet using disposable wallets, ML-DSA proofs and classic SPL tokens.
Each interrupted a proof upload, resumed it and locked 1,000,000 lamports and 100 raw token units.
The new wallet signed the claim without the original wallet. The checks confirmed the SOL payout,
token account authority, unchanged token amount, cleared upload and rejection of a second recovery plan.

| Workflow | Lock slot | Cutoff | Claim slot |
| --- | ---: | ---: | ---: |
| Delayed recovery | [536586623](https://explorer.solana.com/tx/3MkfHeajcR4roZrhy5S8BE7u59YSzzJpcmDQaMLjo8ox7DxVE32wATPUmrdUdJDbssaAUPjH1BzHjFC8UeAweoXu?cluster=devnet) | 536586924 | [536587405](https://explorer.solana.com/tx/52HUoNEa2yj6fyz3QeicxgCn2QjLQ74thWvxNF9FrXQDPAdN7oUiUfWtmZyS4geKRqkuoAvf82XvJUtS83nYupQ8?cluster=devnet) |
| Guardian early exit | [536586969](https://explorer.solana.com/tx/5yGXKRVmiq8WGpqPPrgVAPNJypJzQqREKRoJpKrR6DMvUybCVNA37abYh8TMyKsQH44LpxNA7owMULHRj5DUJmmF?cluster=devnet) | 536588607 | [536587344](https://explorer.solana.com/tx/5xr28rqPVc1nJUYtigpqrYy99DpEfiDTTFRAPB5FHjcStPwYEb5HPUtk8EMtoJHC5Cr5XpRsQbjAHJRB5UYURZ9e?cluster=devnet) |

The delayed path proposed and vetoed a rotation, accepted the next rotation, then replaced
the recovery key after two guardian votes and a delay. Early exit used two votes for the destination.
Both receipts passed finalized verification. The early exit needed a read retry after HTTP 429.

An earlier attempt stopped after veto due to rate limiting. Its disposable assets remain locked in
[the test frame](https://explorer.solana.com/address/9tD2kcJrmHF485kdVzhVQRM3y9Xg2Bz7j3abCUTvHEHX?cluster=devnet).
The upload balance was zero and the last transaction included cache release.

## Reproduce

Use Node 26 and run `npm ci --ignore-scripts` from the repository root. Set
`QDAY_DEVNET_PAYER` to the local path of a dedicated disposable devnet payer JSON file and
`QDAY_DEVNET_PAYER_ADDRESS` to its matching public address. Run
`node tools/sdk-devnet.mjs` and then `node tools/sdk-devnet.mjs --exit` separately.
The test spends devnet SOL and discards its ephemeral keys. Save the printed lock and claim IDs
to repeat receipt verification without funding another test. Devnet history may expire.

These runs do not cover Token-2022, DeFi positions, high-load behavior or mainnet custody.
