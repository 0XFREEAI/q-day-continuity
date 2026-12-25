# Phantom to Solflare on Solana devnet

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

Use SDK 0.3.0-rc.3 or the public recovery lab for this self-funded claim. The npm 0.3.0-rc.1 verifier assumes a separate fee payer and will reject this receipt.
