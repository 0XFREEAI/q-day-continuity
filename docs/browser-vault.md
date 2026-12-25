# Browser vault on Solana devnet

[Open the wallet panel](https://0xfreeai.github.io/q-day-continuity/#my-vault) · [Program](https://explorer.solana.com/address/8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn?cluster=devnet) · [SDK](sdk.md)

The live panel submits transactions. Replay, proof sandbox and guardian simulation remain separate. This experimental flow has no independent audit. Use disposable accounts only.

## Before you start

Use a browser wallet that advertises Wallet Standard `solana:signTransaction` on `solana:devnet`, preserves partial signatures and accepts legacy transactions. Select devnet in the extension. The standard flow connects one account at a time. The app uses the first eligible account returned and displays its full address.

Fund two different accounts with at least 0.21 devnet SOL each using the [faucet](https://faucet.solana.com/). This is a conservative starting balance for proof storage, verifier rent, fees and deposit. The standard flow returns temporary rent on successful lock and recovery. Mint, token and frame accounts remain allocated.

## Walkthrough

1. Connect the owner. Enter 0.001 to 0.01 SOL and a unique password of at least 16 characters. Never enter a wallet recovery phrase. Save the encrypted JSON and keep the password separately.
2. Re-enter the password and open that file. Confirm the owner, frame and deposit. **Create vault** requests two approvals. The first creates a dedicated classic SPL mint and token account holding 100 raw units. The program requires a positive token balance alongside SOL. The second registers the frame.
3. **Lock promptly.** The cutoff is the sampled registration slot plus 600. Lock must land strictly before it. Allow up to eight approvals for proof storage, five chunks, verifier preparation and lock. The deposit moves only in the last transaction. Check the frame and transaction history.
4. Disconnect. Select the funded recipient in the wallet, reconnect, enter the password and open the same backup. After the cutoff, use **Refresh state**. Check the displayed recipient carefully. Approve **Recover to connected wallet** and up to eight transactions. A successful claim is final.
5. Inspect the recipient and recovery slot. The app compares the SHA-256 hash of the token authority with the destination commitment in the frame. The UI reports confirmed transactions. Use Explorer for finality.

## Optional prepared key reuse

After registration, select a second Wallet Standard provider under **Reuse the prepared ML-DSA-44 key**. Choose **Connect recovery wallet** and verify the sponsor address, cache address and rent. **Use standard lock** cancels the selection before signing.

- The sponsor pays for proof storage, cache rent and transaction fees. The owner still supplies the deposit and co-signs the final lock. Expect eight sponsor approvals and one owner approval for a fresh lock.
- Disconnect the owner. Connect the sponsor as the active wallet and reopen the same encrypted backup. After cutoff, **Recover with prepared key** takes seven transactions from a fresh upload. The app requires 0.03 devnet SOL available for that upload and fees. Check the displayed recipient before approving.
- The SDK validates the program account, key fingerprint and relay again before signing. Only key preparation is skipped. The claim still requires a fresh ML-DSA-44 proof. The final transaction returns cache rent to the sponsor.
- Sponsoring does not reserve the payout. Another recipient can use the standard flow with the active backup. If you switch recipients, rotate keys or abandon the lock, reconnect the original sponsor with the original backup and choose **Release cache rent without recovering**. This closes the cache and leaves the vault untouched. A later recovery will require preparation again.

### Browser proof on devnet

Two disposable Wallet Standard signers completed this run in Chrome. The [preparation](https://explorer.solana.com/tx/7zwGFBWtHxC3kF8qgRVkZi4owY81Jzhhd1NMLSKHteqNSd2bh1pNhwAxRDaB9uP6tYyg3DpUyTPxwqDcdinnQu8?cluster=devnet) consumed 1,083,813 CU once. The [lock](https://explorer.solana.com/tx/5144D8cA6ZTNH296CUuvavQytiCyWmkCh4UJGEwktCtJFVsSaHe1M3yBSzcZFf2K6xNAeAMJ3NUvUYuKLSFZ1bH?cluster=devnet) retained the cache at slot 536,934,604. The [claim and release](https://explorer.solana.com/tx/YJffr3TxSpq7WdtGwsSgx3vXE4TJ6JM9ypSdwyJQa8zPgomJTwoqQUtfMpXQutaKZpoZPjQ4UwkaUSe3Vtgkmph?cluster=devnet) closed that same cache at slot 536,935,184, refunding 0.0534158 SOL in cache rent. Only the recipient signed the seven recovery transactions. Together they consumed 310,406 CU and cost 35,007 lamports. Fees vary by wallet and priority settings.

[Verify the 0.001 SOL payout and continuity of 100 raw SPL units](https://0xfreeai.github.io/q-day-continuity/#certificate?lock=5144D8cA6ZTNH296CUuvavQytiCyWmkCh4UJGEwktCtJFVsSaHe1M3yBSzcZFf2K6xNAeAMJ3NUvUYuKLSFZ1bH&claim=YJffr3TxSpq7WdtGwsSgx3vXE4TJ6JM9ypSdwyJQa8zPgomJTwoqQUtfMpXQutaKZpoZPjQ4UwkaUSe3Vtgkmph)

## Guardian enrollment and key rotation

The live controls appear in **Your vault**. The **Guardian quorum** section lower on the page is a standalone simulation.

1. The owner generates and reopens a new backup. Before selecting **Create vault**, share only the displayed public vault and token addresses with each guardian. Confirm both over a trusted channel.
2. Each guardian connects independently, sets their own unique password, expands **Generate a guardian or replacement key**, enters both public addresses and saves their own file. Enter the password again, reopen the file and return only the 64-character fingerprint to the owner. This independent file is bound to that frame and token account.
3. The owner expands **Enable guardian recovery at enrollment**, enters three different fingerprints, verifies each guardian controls the corresponding key, and sets a delay in slots. Leaving all three blank skips enrollment. Confirm the registered fingerprints and delay before locking. These test delays are unsuitable for production.
4. To rotate, generate a separate replacement file using the same public addresses. Open the current active file, paste the replacement fingerprint and select **Propose rotation**. Close the session and open the replacement file. Select **Accept with new key** to prove possession. Confirm the active fingerprint changed before retiring the previous backup.
5. If the active file is lost, two enrolled guardians open their own files and independently **Vote for replacement** using the same verified new fingerprint. Compare the proposal and ready slot. Reopen the candidate file and refresh after readiness to accept. The active key can veto outstanding votes or a proposal. A veto clears votes and changes the signing domain.
6. Recovery after cutoff requires the **currently active** file, its password and a different funded destination account. Votes alone never pay out. Early exit remains outside this live UI.

Every policy action uses the connected wallet as the devnet fee payer and stages a separate ML-DSA-44 proof. A prior partial upload can block the next action for that payer. Resume the identical operation with the original inputs first. Public addresses and fingerprints are safe to compare. Never share an encrypted backup, password or wallet seed with another participant.

## Extension compatibility

The selector lists Solana Wallet Standard providers and disables incompatible options with a reason. The session needs a devnet account that can sign legacy transactions. Registration alone cannot establish which cluster the wallet uses to estimate balance changes.

For Phantom, enable [Testnet Mode](https://help.phantom.com/articles/5997313271699) and select **Solana Devnet** before connecting. This setting also affects other apps in the extension. A connected account can advertise devnet while the wallet preview still uses another network. The demo specifies compute limits and a priority price of one micro-lamport per compute unit before collecting signatures, preserving the SDK verifier limits. Any subsequent message change still stops submission.

Use **Check wallet signing** after connecting a funded disposable account to isolate preview problems before opening a backup. This requests a single legacy devnet transaction with one Memo instruction. The app verifies the signature locally and never sends the signed memo to RPC. A memo test does not certify the mint, lock or recovery instructions. If the wallet rejects the preview, cancel and check which network the extension uses. If it offers no devnet option, choose a different wallet. Never import your seed into the demo.

Before each prompt the app simulates the same serialized transaction on the devnet RPC, keeping the original blockhash. The wallet has yet to sign, so the simulation omits signature verification. The app verifies the returned message and signatures before submitting. It can restore a missing local signature only for an unchanged message. A successful simulation does not guarantee execution.

If the wallet flags the transaction or its own simulation fails, cancel. Check its selected network, the account and the app's devnet simulation status. Never disable wallet protections. The dapp cannot inspect the extension's private simulation service. A Jupiter connection reached the first mint request but its preview failed and the request was cancelled. A second diagnostic used only the Memo program with no mint, transfers, co-signers or vault instructions. The live app simulated it successfully at devnet slot 536858883. Jupiter still reported a failed simulation and a safety warning. Both requests were cancelled before signing. The underlying reason for the wallet warning remains unknown. Do not treat RPC simulation as permission to disregard wallet warnings.


**Jupiter Wallet 1.21.1** connected to an account with 0.21 devnet SOL. After unlock, the app simulated a memo successfully at slot 536870533. The extension showed a failed simulation and a malicious-transaction warning. The request was cancelled. No transaction was submitted. The settings screen exposed no network selector. The cause remains unconfirmed. After a failed Jupiter memo check, the app stops backup creation and opening in that session until the memo succeeds or the wallet is switched. Do not proceed through a warning.

**Phantom and Solflare** completed a [live cross-wallet recovery](phantom-solflare.md). Separately, in fresh Chrome for Testing profiles, Phantom 26.49.0 and Solflare 2.46.1 both registered their Solana devnet signing interfaces. Both reached onboarding and the app handled the unsuccessful connection without activating a session. This automated check covers discovery and connection failure only.

To reproduce this limited check after building the demo, use Playwright's Chromium channel, set `PHANTOM_EXTENSION` and `SOLFLARE_EXTENSION` to unpacked extension code directories and run `node extensions.mjs` from `demo/`. The script creates a temporary browser profile. Never point it at wallet data.

## Handling interruptions

Stop after an ambiguous signature and reconcile its status in Explorer. Keep the tab open to retain public transaction links. Refresh state before retrying. For a partial proof use the same backup, wallet and destination. The SDK compares the stored prefix before appending. Rate limits can delay RPC reads. If a registration expires before locking, start with a fresh backup. Partial uploads or prepared caches may retain rent. [Manual cleanup instructions](policy-v5.md) use the original fee payer. The UI has no rent cleanup tool.

The backup contains an encrypted random seed, owner and deposit. It uses PBKDF2-HMAC-SHA-256 with 600,000 iterations and AES-GCM. HKDF separates recovery, test account and cache seeds. The app signs locally and derives repeatable proof bytes for resume. It keeps decrypted material in the page session. Close the session when done. Anyone with both file and password can claim after cutoff with a new wallet. A guardian quorum can replace a lost key only if a policy was enrolled before lock. Older vaults without this policy cannot use the new controls.

## Recorded browser run

Chrome used a Wallet Standard test adapter with two separately funded disposable accounts against public devnet. The test reopened the backup in a fresh session before recovery. Individual retail wallet extensions have not been certified.

| Transaction | Finalized slot | Vault SOL change | Token authority |
| --- | ---: | ---: | --- |
| [Register](https://explorer.solana.com/tx/2yHxKXr8SMNSjJx2pqxNVVbn8QY44q8Cb5TH6d4n28rKp33byHBsaXTCn9kHBiU6ioNRakNTFmy4gqx7xpKgBRhX?cluster=devnet) | 536624872 | Frame rent | Owner |
| [Lock](https://explorer.solana.com/tx/KJND2GZtiBN2m3Ms1RKBpYu3BEDSL53AZ7a3EaQGXxA4qLBKm8bQpja2QGTCCavYsE7zFpNQ11f1gMty57ikXbE?cluster=devnet) | 536625072 | +0.001 | Vault |
| [Claim](https://explorer.solana.com/tx/488CRbkJZxYSq6BuWhwyCRXn6GAWNxRU1epbuQ2ZfTuX3aBqepKtrw76jFb2XUZX6NfFKuRdaJKxgSBRRk1LJW2e?cluster=devnet) | 536625606 | −0.001 | Recipient |

The [vault](https://explorer.solana.com/address/FitfZVxy9kAAW92tKeaJCX2g5casUoxo7tQW243dCV7A?cluster=devnet) cutoff was 536625465. The same token account retained 100 raw units. The connected wallet pays fees and receives rent refunds. Its net balance change includes these amounts. SDK 0.3.0-rc.2 accounts for both closed proof accounts and the claim fee when the recipient pays for recovery.

## Browser policy run

[Vault on Solana devnet](https://explorer.solana.com/address/4ZoCNRbjWyC5gSCscFveMauJHd6fURkupHmHudEAgdDH?cluster=devnet) · 0.001 SOL · 100 classic SPL units · cutoff 536628119

Chrome drove the live interface with disposable Wallet Standard signers. Six encrypted files represented the original key, three guardians and two successors. The keys shared a test machine and the guardian actions shared a fee payer. This run checks protocol behavior only. It does not establish independent guardian custody or retail wallet signing compatibility.

| Action | Finalized slot |
| --- | ---: |
| Register with three guardians | [536627532](https://explorer.solana.com/tx/4EoxeXBSFnHGQxZwG7D1etxrTZNjR5mjDTUW9PCkDXb7RLp9HsXs5bEix3piCFedV2Uue5tVJRznbyXBTAkciUee?cluster=devnet) |
| Lock | [536627664](https://explorer.solana.com/tx/2SCC76cgkAkqUEEXh37Lc2oYwDD172bdGJFFhBzP32QFkFUd2mbiHD7swU3Kwty24GbxHgFPHfCJUbNcQKFg6N1R?cluster=devnet) |
| Propose rotation | [536627788](https://explorer.solana.com/tx/5BUkEwiGDvsiXETU2WB9WAsW674x5zNMrQWGeV127KKUobKVkZ3MYpqKEPkJe3y1Xu5vTbRYWKZwRZdAavcBLvsD?cluster=devnet) |
| Accept rotation | [536627921](https://explorer.solana.com/tx/5JpDa3ih1fZbdZTGUJyAA616BgpGz97g7NzQx6XWiR7LoomdeJwPmnycA1BgkFWAdAupLVwhmmnWZXvzP2hKFFip?cluster=devnet) |
| Guardian A votes | [536628052](https://explorer.solana.com/tx/3Yeeo46fpjsxQrv9ciZyx9aJudrTuFoThFk3LvBoWv7YSAmkWgd2JXGA7u5DTXWcweMTyM5MaL1tjxdFWZYNKkP8?cluster=devnet) |
| Guardian B votes | [536628188](https://explorer.solana.com/tx/Gj7J8EJbvroQM21kiZ3VCb4MhTNwcJd1NpCpScbqykq5m1vCwwVr7jQ8cEtfCdh5RMpwagWyHDnP4nV1UtoQCsM?cluster=devnet) |
| Accept guardian replacement | [536628347](https://explorer.solana.com/tx/zgRJnTPRaUYxtbMxgjwL9oE7XwgwM3gEmMMHBHsVF2uyPHhq1ePhaj6TRUmPmK26hG4357WQUASRvuESXjxtUW5?cluster=devnet) |
| Recover after cutoff | [536628504](https://explorer.solana.com/tx/4PsRVVKqH7rzBGj8qr649A3ujes7cZMFtqDL6q43gJwTW2snMLgkoo5Ka8g6Vw7TqgLZfED1DSjgEMbXJpA7wyVZ?cluster=devnet) |

The second vote set a 40-slot delay. The candidate screen showed 16 slots left on first open. Acceptance landed 159 slots after quorum. The final active fingerprint matched the fallback key. The vault paid out 1,000,000 lamports and the recipient became the authority on the account holding 100 units. The original wallet was absent from the claim. This run did not exercise veto or early exit.
