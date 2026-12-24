# Browser vault on Solana devnet

[Open the wallet panel](https://0xfreeai.github.io/q-day-continuity/#my-vault) · [Program](https://explorer.solana.com/address/8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn?cluster=devnet) · [SDK](sdk.md)

The live panel submits transactions. Replay, proof sandbox and guardian simulation remain separate. This experimental flow has no independent audit. Use disposable accounts only.

## Before you start

Use a browser wallet that advertises Wallet Standard `solana:signTransaction` on `solana:devnet`, preserves partial signatures and accepts legacy transactions. Select devnet in the extension. Connect one account at a time. The app uses the first eligible account returned and displays its full address.

Fund two different accounts with at least 0.21 devnet SOL each using the [faucet](https://faucet.solana.com/). This is a conservative starting balance for proof storage, verifier rent, fees and deposit. The app returns temporary rent on successful lock and recovery. Mint, token and frame accounts remain allocated.

## Walkthrough

1. Connect the owner. Enter 0.001 to 0.01 SOL and a unique password of at least 16 characters. Never enter a wallet recovery phrase. Save the encrypted JSON and keep the password separately.
2. Re-enter the password and open that file. Confirm the owner, frame and deposit. **Create vault** requests two approvals. The first creates a dedicated classic SPL mint and token account holding 100 raw units. The program requires a positive token balance alongside SOL. The second registers the frame.
3. **Lock promptly.** The cutoff is the sampled registration slot plus 600. Lock must land strictly before it. Allow up to eight approvals for proof storage, five chunks, verifier preparation and lock. The deposit moves only in the last transaction. Check the frame and transaction history.
4. Disconnect. Select the funded recipient in the wallet, reconnect, enter the password and open the same backup. After the cutoff, use **Refresh state**. Check the displayed recipient carefully. Approve **Recover to connected wallet** and up to eight transactions. A successful claim is final.
5. Inspect the recipient and recovery slot. The app compares the SHA-256 hash of the token authority with the destination commitment in the frame. The UI reports confirmed transactions. Use Explorer for finality.

## Handling interruptions

Stop after an ambiguous signature and reconcile its status in Explorer. Keep the tab open to retain public transaction links. Refresh state before retrying. For a partial proof use the same backup, wallet and destination. The SDK compares the stored prefix before appending. Rate limits can delay RPC reads. If a registration expires before locking, start with a fresh backup. Partial uploads or prepared caches may retain rent. [Manual cleanup instructions](policy-v5.md) use the original fee payer. The UI has no rent cleanup tool.

The backup contains an encrypted random seed, owner and deposit. It uses PBKDF2-HMAC-SHA-256 with 600,000 iterations and AES-GCM. HKDF separates recovery, test account and cache seeds. The app signs locally and derives repeatable proof bytes for resume. It keeps decrypted material in the page session. Close the session when done. Anyone with both file and password can claim after cutoff with a new wallet. There is no guardian fallback for this browser flow.

## Recorded browser run

Chrome used a Wallet Standard test adapter with two separately funded disposable accounts against public devnet. The test reopened the backup in a fresh session before recovery. Individual retail wallet extensions have not been certified.

| Transaction | Finalized slot | Vault SOL change | Token authority |
| --- | ---: | ---: | --- |
| [Register](https://explorer.solana.com/tx/2yHxKXr8SMNSjJx2pqxNVVbn8QY44q8Cb5TH6d4n28rKp33byHBsaXTCn9kHBiU6ioNRakNTFmy4gqx7xpKgBRhX?cluster=devnet) | 536624872 | Frame rent | Owner |
| [Lock](https://explorer.solana.com/tx/KJND2GZtiBN2m3Ms1RKBpYu3BEDSL53AZ7a3EaQGXxA4qLBKm8bQpja2QGTCCavYsE7zFpNQ11f1gMty57ikXbE?cluster=devnet) | 536625072 | +0.001 | Vault |
| [Claim](https://explorer.solana.com/tx/488CRbkJZxYSq6BuWhwyCRXn6GAWNxRU1epbuQ2ZfTuX3aBqepKtrw76jFb2XUZX6NfFKuRdaJKxgSBRRk1LJW2e?cluster=devnet) | 536625606 | −0.001 | Recipient |

The [vault](https://explorer.solana.com/address/FitfZVxy9kAAW92tKeaJCX2g5casUoxo7tQW243dCV7A?cluster=devnet) cutoff was 536625465. The same token account retained 100 raw units. The connected wallet pays fees and receives rent refunds. Its net balance change includes these amounts. The separate replay verifier in SDK 0.3.0-rc.1 expects a distinct relay and cannot validate this combined payout. Inspect these transactions via Explorer.
