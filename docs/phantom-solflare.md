# Phantom to Solflare on Solana devnet

## Standard recovery

[Replay the lock and claim](https://0xfreeai.github.io/q-day-continuity/#lab) or inspect each finalized transaction below. Wallet names identify the extensions used in the browser test. The signer column comes from the transaction account keys.

- Original signer `4q3PbeMxNF72idDZzgmzTrMzHxRbRnLVBq7pBaRmWF3E`
- Destination `9jMmWBDLDGnEQubo5NjwzD4gMutDLrWna1MdqskCg1Wy`
- Vault `Hg2J8TUcuDbasvxdxuGFVvnfg3aCp9A7YqFiVdLWPcbM`

| Slot | Instruction | Signers | Fee (lamports) |
| --- | --- | --- | ---: |
| [536868234](https://explorer.solana.com/tx/4eBpZpuq1Um4QKDRK7wxNPjHVymnfyaLmkamQuu9oHwepHV3kbDtcbWFo41iNcEpoUg67YaaYozTH16X2b6rXCjW?cluster=devnet) | BeginUpload | Destination | 35000 |
| [536868260](https://explorer.solana.com/tx/jZvD443dt4CpAnVtEjSEYjzb6VCkUj597i4q3cxnDV42bKF7F7r3VqkXKU2KmyuCNto5GB3jR12RhVGAa8K7zNE?cluster=devnet) | Append | Destination | 35000 |
| [536868284](https://explorer.solana.com/tx/CA4yQGgKXHJT3MqPVLBaJzuGWMDwiFXUgFG9z2G7uGkqoXnGc83b6o8xTZYPC3Nx813AoiryX7R1UGhkooEH1m7?cluster=devnet) | Append | Destination | 35000 |
| [536868307](https://explorer.solana.com/tx/3iLPVh6bcXRLAsjn2z87gHUCh2JH1mrWrjALYiUWyEdvoGjwXCZEnwr16mrR8yUFpnFxnPh5f8FPdbQZHjsJAGfL?cluster=devnet) | Append | Destination | 35000 |
| [536868331](https://explorer.solana.com/tx/2aiiwAqt9YVyw657wWLqaqTGYgFPFTzwt5tzzYfb2eiXVxTwnMYwnu4CmjBZZ4F7ELEzEAJ8uHHdJTPWMcbMPL3w?cluster=devnet) | Append | Destination | 35000 |
| [536868355](https://explorer.solana.com/tx/63gVJmDpvD7H673B1dazz4ZwVZCTCQKBR9Mj4bGEVdQ5kWctp9ujaob4Rq1W9knQNPFaKFLS2oMQcoX7dKp7TDcW?cluster=devnet) | Append | Destination | 35000 |
| [536868378](https://explorer.solana.com/tx/4yFCJMxPxT4SCF7DzaDG63aDegio53BjgkVPchP6jUdx2dE8djSiEMMJqfyzUNXy4oZRCdxCYBapsLYinfQzPjSK?cluster=devnet) | Prepare | Destination and verifier cache | 145000 |
| [536868411](https://explorer.solana.com/tx/3UDRbXGjnYBe1b7Y2i8wJzUrBD52LLCx4z5cNXfymozD3QbVCpLdPtzah5iYABtPPaf1CKJovT1NFJezwHiBHXY4?cluster=devnet) | RecoverVault + ReleaseCache | Destination | 55000 |

The claim released 1,000,000 lamports from the vault. It also refunded 9,970,400 and 53,415,800 lamports for temporary accounts. After the 55,000 lamport claim fee, the destination gained 64,331,200 lamports in that transaction. Across all eight transactions the net gain was 590,000 lamports. The same SPL account held 100 units before and after the claim.

Use SDK 0.3.0-rc.6 or the public recovery lab for this self-funded claim. The npm 0.3.0-rc.1 verifier assumes a separate fee payer and will reject this receipt.

## Prepared key reuse

[Verify the sponsored lock and recovery](https://0xfreeai.github.io/q-day-continuity/#certificate?lock=Jjb25V1AqjTCiqP7YzrfygYoDtdpQnZm9mp36qGmzGY41QHhs9TT7RxNS2RoxNnoGQnCpNsNCxdtAY6wae8z7x2&claim=4g7Nzy7wC6P1ejk2ENMMKgWtCpRn3C6eZJb6A9erA5dbuqEESRKFKABfDxnaorx4NpfGq1m2AX29ZqSiJiNbge8n) · [Vault](https://explorer.solana.com/address/8K8diwgNRCwgxa9W6bzKt8Hi4Wn6LM69tEzXzqwGc2A?cluster=devnet)

The same two Chrome extensions signed a second run on the deployed frontend. Phantom registered the vault and co-signed the lock with Solflare before cutoff slot 536,942,859. Solflare funded cache `Fna3jPhcJ4Tz1YdSPkW99phCxYsRQVwFcvXe57x36PUU` at lock time. The lock left 53,415,800 lamports in that account.

After Phantom disconnected, Solflare reopened the encrypted file. All seven recovery transactions have one signer, the destination. The claim transferred 0.001 devnet SOL and authority over the same 100 raw SPL units. It closed the cache and returned its rent to Solflare. Full signature verification still ran.

Recovery took 320,484 CU and cost 265,000 lamports including priority fees. The earlier standard recovery cost 410,000 lamports. Preparation ran once during the sponsored lock. These are observed recovery costs, excluding setup and lock.

| Finalized slot | Phase | Instruction | CU | Fee (lamports) |
| --- | --- | --- | ---: | ---: |
| [536942253](https://explorer.solana.com/tx/58yXzX6qbucxh46DzXXNKapdD6U41nskRuNEE2qFKswvzwHehPqjdffKY76WQDNAbJZQP9FEUVrUqxCXusvrnuTb?cluster=devnet) | Setup | Create mint and token account | 1,155 | 15,001 |
| [536942283](https://explorer.solana.com/tx/4VuMd1EEza6f6hCA64r9Ez9Q5Rj91m339ZpRJ9XgC2wD6sNbQuK7aLPzr1cMDjydxoe95uS5MmchXdgKHjgB28Qg?cluster=devnet) | Setup | RegisterVault | 11,576 | 5,001 |
| [536942422](https://explorer.solana.com/tx/2EJdYtyTUBbzVRtVdfQqC6HSwACoCWtmoKT3h6fTyVTUrUWrdBva5bWyJzHjRZZ1ba1c8YsAagavH1MPxiatvJ8s?cluster=devnet) | Lock | BeginUpload | 11,511 | 35,000 |
| [536942448](https://explorer.solana.com/tx/6cgYnn4XLWRRDCPVhuZmG7CJjvpEQCWN6VvVruTsd7bB3ezcxcaESoJU4Mn29bVwAjRHzCb5MUPT9njbkULWbXQ?cluster=devnet) | Lock | Append | 6,543 | 35,000 |
| [536942474](https://explorer.solana.com/tx/4jGtdvgx3zh3zi4tMXSU9ejQ3SMFQHKKLKszhe2hMz9T231DDpzaC6mKwXZ2MdYZe6NgaeLxUxazDDk2dJnME6Cs?cluster=devnet) | Lock | Append | 6,783 | 35,000 |
| [536942500](https://explorer.solana.com/tx/3PE5VXDfMtxmiXuhhoLRwXLL9H345ZtDjgm8rrt66AXQofdrM5rtVJajH5dSbZBtsDyLvM3U26HuWbeSw5wDK5KG?cluster=devnet) | Lock | Append | 6,783 | 35,000 |
| [536942525](https://explorer.solana.com/tx/jEEpNVFRKx492hUc1b4tReeuUuZ8CDT5NwHJeHNFAzFMdpSzBfWGeern1GGpvNCKAyCrRnaxqBNELatH8JUvEgC?cluster=devnet) | Lock | Append | 6,785 | 35,000 |
| [536942553](https://explorer.solana.com/tx/5QfTFgY697rFEWdE4BX2DrH164K5i4VbU3Efg7sjA5tcmPQjQj88Tg6oxAuPNhT1gsSPgxcn1NJC6zEZcU5BGV76?cluster=devnet) | Lock | Append | 6,794 | 35,000 |
| [536942580](https://explorer.solana.com/tx/38itSt98kJMat75kwHaztX8wkkhyNyHj7zvh3sWSqcHovxnJwXXQhCKay2Zdw8fgXTrcmZcQu1jRR5KBzatEG4X?cluster=devnet) | Lock | Prepare | 1,085,330 | 145,000 |
| [536942625](https://explorer.solana.com/tx/Jjb25V1AqjTCiqP7YzrfygYoDtdpQnZm9mp36qGmzGY41QHhs9TT7RxNS2RoxNnoGQnCpNsNCxdtAY6wae8z7x2?cluster=devnet) | Lock | LockVault | 274,872 | 60,000 |
| [536942949](https://explorer.solana.com/tx/2efg2tDT4NDewQJs3jtYCGAUJiVPLsUfNQeCgEgQqiHZREpnZF47N3BhZvt7LKFMXxCTMDa7YQt8QYi33z9UjRKQ?cluster=devnet) | Recovery | BeginUpload | 11,511 | 35,000 |
| [536942979](https://explorer.solana.com/tx/CunUpcoHrBSYvSxiXmCy39sADECPA96TneiytiCE5zVhCA3GnS6r6myiCNAsVVCcXKPq5hLGESi7UXCjQssQ4J6?cluster=devnet) | Recovery | Append | 6,543 | 35,000 |
| [536942999](https://explorer.solana.com/tx/59mkqSYPc2VCZe6wySishgnqPrrsB5PWUmN6aMnVb5Tw5YkfehVKZDyuJmHdBD7bVek8eHNNkigZ2FWc5CJPKEH7?cluster=devnet) | Recovery | Append | 6,783 | 35,000 |
| [536943024](https://explorer.solana.com/tx/2FnLKYkvgPghTWaur8uDkqUvLFpCe1tHpdm7HsRHSVkxquCva5kZxLsHMZAMY7jXt1MPDGxswgEQBh6d55RxWoW7?cluster=devnet) | Recovery | Append | 6,783 | 35,000 |
| [536943050](https://explorer.solana.com/tx/yWBUu3DiQLpKF2sFwChKqWBWWLsNHQosswsqxZQ22B78MBPP1KnnMRtKfwvcVHozkmFgKgcrwGocp3ehcudu228?cluster=devnet) | Recovery | Append | 6,785 | 35,000 |
| [536943076](https://explorer.solana.com/tx/4WxoSJiLGbphg2WvV7MGgpC8872kntRM6c3Ggronc9y2NJHG9Cef7JFySmWjnSi1KvqT74pSi46QvJk52UJCDyfX?cluster=devnet) | Recovery | Append | 6,794 | 35,000 |
| [536943104](https://explorer.solana.com/tx/4g7Nzy7wC6P1ejk2ENMMKgWtCpRn3C6eZJb6A9erA5dbuqEESRKFKABfDxnaorx4NpfGq1m2AX29ZqSiJiNbge8n?cluster=devnet) | Recovery | RecoverVault+ReleaseCache | 275,285 | 55,000 |
