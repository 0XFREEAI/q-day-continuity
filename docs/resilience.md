# Devnet recovery and transaction expiry

The [finalized recovery](https://explorer.solana.com/tx/5GLG1Gp2WJebdK9siV2gFYHwLXaLPLtMbJvtShvuw59CnikogA5BFvkq1aXu6iZU5gjVyhDasEKtJ7YbdRUWwprk?cluster=devnet)
paid 1,000,000 lamports and restored authority over 100 raw Token-2022
units. The old wallet was absent. The replacement wallet and a separate
fee payer signed. A test process held the fixture keys in memory.

| Stage | Result |
|---|---|
| Primary rotation | Original primary proposed a replacement which proved possession |
| Simulated loss | Rotated primary and third guardian excluded from further signing |
| Guardian quorum | Two distinct guardians approved at slot 536338592 |
| Delay | Ready at slot 536338732 after 140 slots |
| Partial upload | Two chunks totaling 1600 bytes persisted. Duplicate failed simulation |
| RPC backoff | Injected HTTP 429 then 503 locally on account reads. Retried after 5 and 10 seconds |
| Relay change | New fee payer used its own proof PDA, re-uploaded all five chunks and prepared a fresh cache |
| Recovery | Slot 536338907, 279810 CU, 492 bytes. Last preparation used 1094152 CU |
| Cleanup | Standby returned its remaining test SOL. Original relay later [closed the partial upload](https://explorer.solana.com/tx/5VJLmy2F7y4T2iFCCQXAXpFa8vMRUnAS2Yn9H1ZxB2nzkXyMpFbN41QcMSnNmEMe4tmzn52dELppkHfq57uf7KUL?cluster=devnet) |

The interruption and key unavailability were controlled in one process.
The standby could use the already signed proof. A cold restart without a
saved proof requires access to the authorized key or fresh guardian recovery.
If the original relay never returns its upload rent may remain stranded.

## Transaction expiry

With finalized tip 536338460 the validator rejected a blockhash from
536337960 and a one-unit budget in separate simulations. A fresh
[devnet memo](https://explorer.solana.com/tx/4yFTq8Vrxs611CV8nbEy4Kd5bq1Dvup7tC2sR1ssQPw2m9swAXHHQxxrKBsotJDnNbaGE16N9uvUgeXNYUSi3aMc?cluster=devnet)
finalized using 13806 CU at 1000 micro-lamports per CU. Median sampled
priority fee was zero over 150 samples. The memo and injected errors test
failure handling. Sustained cluster congestion, a physical signer loss and
regional RPC failover remain unverified.

## Read-only reproduction

```sh
npm ci --prefix validator --ignore-scripts
node validator/verify-governance.mjs --wire
node validator/verify-policy.mjs E2XXmdUYDxEzauc4AWSHg7mgFJSxE35VrY9yp8CGCDXi 3jjTn66RQDRZuMP3DrN74y8SUciVSimxLGveTywZfrtN3AVFTAX19KP9bCMnCsSe4CtshvUBn6wpXjoeCUzzFTWh 2N9bm6FXXhvo1jzupN85JPthz2frErVY6P9DbhE7vAW3tfDE61iwAo3KF3yuvDiP7MoxWZXiff9TPeiMv3Zr2b5R 2ZZQWuKSJYmALh9w6yjP16ZjzUp397AVmxTC8uYEwuS4zc3Xsg4uUN1RyiDcqLg941G94BBUsASf82vtBCBDfZuM 4BXeTKep5NLt1WWGBixW1Yv6R3mPNXB59JiPMKkZ7J1KT5sFHx4342nKzCypdRaGMJqyofdVsjqW8KqH8FLM4BY4 4VDVan3vUUjTkzEg7xg4xqKqzRUkReEhe88Jkc8MMscFDmeeRyvANBnkfpFP4yetoWys56uPD1CeHP789ctHt5Ss
node validator/verify-vault.mjs 3uJPhWtWvm3i64zEq6HLeoARk8NB6T2uq3wvXv4y4LGEjRwpe72rgsN1e8WFXjouTjATAKnUnGTExQpEynaPnwvf 5GLG1Gp2WJebdK9siV2gFYHwLXaLPLtMbJvtShvuw59CnikogA5BFvkq1aXu6iZU5gjVyhDasEKtJ7YbdRUWwprk
```

For fresh disposable tests, configure QDAY_DEVNET_PAYER as in the vault
guide. For --disaster also set QDAY_DEVNET_STANDBY to a dedicated empty
test keypair file outside Git. Keep it until the rent return is finalized.
Both commands spend devnet SOL. Run sequentially.

```sh
node validator/expiry.mjs
node validator/pq.mjs --devnet --disaster --extended
```

## Operator recovery

On an ambiguous transaction result, preserve the signature and last valid
block height. Query finalized status and frame state on independent RPCs.
While valid, rebroadcast only identical signed bytes within the configured
retry budget. After expiry, reconcile the frame, epoch, policy, upload
prefix and authority before preparing a replacement. Never assume a timeout
means failure. See [Solana transaction confirmation](https://solana.com/docs/advanced/confirmation).
Stop on different destinations, mismatched prefixes or disagreeing providers.
Never skip the guardian delay. After recovery, reconcile token authority,
balances and account closures at finalized commitment.
