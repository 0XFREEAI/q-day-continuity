# Recovery policy v5

[Devnet program](https://explorer.solana.com/address/8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn?cluster=devnet)
was [upgraded at slot 536323496](https://explorer.solana.com/tx/51NGcQFEoASkVh7TUVaKSqotLgU9ZSUzj3hWrLNysTswRKkdLgUT9usYarK1W991RHjVGS5H9hX5rWN6FqAtwhF1?cluster=devnet).
The downloaded 647200 bytes matched the local SBPF build with SHA-256
`ea788a147f84643440e7e755397b189200aaf5d6a07ddfbbfad09b0e1c68f99b`.
The previous v4 report records the earlier deployment. The [devnet vault](devnet-integrations.md)
has since moved to Squads. There is no mainnet release.

## Enrollment and operation

Run register_vault as in [the vault guide](vault-v4.md). Before lock_vault,
the owner calls bind_guardians once with three distinct SHA-256 fingerprints
of raw ML-DSA-44 keys and a delay in slots. The program rejects zero,
duplicate and primary fingerprints. The policy PDA uses ASCII policy and
the frame address. Binding hashes the roster and delay into the signing
domain. Confirm each guardian controls its key independently before locking.
The program does not collect guardian enrollment signatures. An already
locked vault cannot opt in later.

The SDK provides decodePolicy and policyMessage. Authenticate the program
owner and canonical account addresses before decoding. Independently check
the domain and asset commitment. Each action uses a separate staged proof,
with the same byte layout as lock_vault. A signer signs the SHA-256 digest
returned by policyMessage using standard ML-DSA-44 with empty context.
Cached public keys are permissionless to prepare. Consumers check the
authorized fingerprint and the uploaded public key before verifying.

| Action | Required proof | Result |
|---|---|---|
| 0 rotate | Current recovery key | Proposes a new fingerprint and clears previous votes |
| 1 guardian | One enrolled guardian | Records a vote for a replacement fingerprint |
| 2 veto | Current recovery key, zero target | Clears proposal and votes, rotates signing domain |
| 3 accept | Proposed key | Replaces active key after proof of possession and any required delay |
| 4 exit-vote | One enrolled guardian | Records an early exit vote for a raw destination address |

Guardian votes bind the individual counter. A guardian can replace its
vote. Only two matching votes of the same type establish quorum. Losing
quorum clears a delayed proposal. The slot delay starts again when quorum
returns. Normal primary rotation requires a second proof from the candidate.
A primary action advances the domain, invalidating earlier signatures.
A pending replacement leaves the current key active until acceptance.
A veto can invalidate outstanding claims before execution. Successful
payouts are final. A malicious current key can block fallback.

To exit before or at cutoff, two guardians vote for the new address, wait
for readiness, then the active key signs the separate exit message. Include
the policy after the usual recover_vault accounts. The destination must
sign. After cutoff the original recovery rules apply.

## Reproduce

Follow the v4 build and local validator instructions with the current code.
Run each fixture separately with Node 26.

```sh
node validator/pq.mjs --policy
node validator/pq.mjs --exit --token22
```

The local policy fixture also checks duplicate votes, revoked keys, veto
and premature acceptance. The public tests append --devnet with a dedicated
QDAY_DEVNET_PAYER. They generate all test keypairs in one process. They
exercise signatures and quorum logic without simulating independent human
operators. Delay settings of 32 local and 140 devnet slots are test values.
A production minimum and notification process remain open.

The runner discards all test secrets. Failed runs can permanently strand
test assets. If the relayer has a partial upload, use
`node validator/cancel-upload.mjs FRAME_ADDRESS` with the same devnet
payer to cancel it and refund the upload rent. This does not unlock a vault.
One interrupted Token-2022 fixture at
`3tnDNAT8Ax1ePZY8nrWGRNgVXLmqHn677uneQLBhGwb7` retained 100 disposable
tokens and 0.001 test SOL. The upload rent was returned to the payer.
See [release review](mainnet-review.md) for the remaining custody risks.

## Finalized test evidence

| Devnet fixture | Quorum slot | Earliest execution | Payout slot | Claim CU |
|---|---:|---:|---:|---:|
| Rotation and lost-key fallback | 536323977 | 536324117 | 536324278 | 270470 |
| Token-2022 early exit | 536324580 | 536324720 | 536324737 | 278449 |

Each successful fixture changed the authority of 100 raw test tokens and
paid 1,000,000 lamports. The old wallet was absent from both claims.
These read-only commands check finalized program records, guardian identities,
timing and token and SOL outcomes. They require no private keys.

```sh
npm ci --prefix validator --ignore-scripts
node validator/verify-policy.mjs Crtywynk3yoCc8V63GKC6C2dU6oFCLQtZGNJ1di9SLMm 5CAtb9Sdk39hn1rThUTpvnG9axCrP8oMQ51bKBuDPBuphtMBBNh8qdEns82T8PoYDSVh316MAV7Xnr2oD5mNAzfv 3J9RUBTZfrqDQisxXyV2msE7Mc5CL8cQZu6EGHavcNZg5fgdsUtSvB7WbKwLjE1KKFb6U9EHqVA52XcYAMhZnQZ8 3xJbHijNZEqT62w4B8tasrwjNZCgotDTev2CyuSfp1C2vkow1nyjUxojvmSesRq5UvtYUnk8ADu9eaoAvQ7geYsY 4CwqNdoHRcuDbqQi6NWtSocDFqwtKa8PwVst7tAb1eUcTKsHCPTFLjAe8rtdXApSE5Km6yrZp3WUnbBMNtwzq9XL 4TknEZzrsvKzu8VsJErjdKgG9hhdR98AW31WU33h5tETdNyQngdbLz1yM6cVb9GFu1nqJuQ9Esr3Ng37hX2SukhX
node validator/verify-vault.mjs 5EwZFGbQwJzLs5WGYd86T4Ux8xrzoQwRJTKCJXLZ6rdPAkfJLYokPDaATtxLRJHydUFZv7HNVFQQS9ZETSkmqPU 3tz18GLSoiNvxrtejZ5KYgudWjDGWbrUnzwX9LXTRTZ3MDcWVJQLNzgmU8wLWz8PCho78TPfxBQjp6AmvujrYV7D
node validator/verify-policy.mjs BgZkZ7m77CUxCyePE3o1UpDaZyiEhgcthm8hKv5TYwze 3WwLRjP6iZoFEFTR3TVR6sLSeXKE2MJCPJYXovbkoxvT5pLPZ1axGGDYzJxcjjMKHwtabb6QAj8exEiCuCzXRJHA 4K4mUC2aperu1NPtiaDeEgSdFj7BaWLKHjH29hJTghVaN9VdmCsNFwqaWuasJcCe5egUap9sJkeQ9FKoHcGy1bxj
node validator/verify-vault.mjs 2pJ14eqpwsdr1mnX1QcKu5kDjMEPKN2NS88ed6sbaTGevqmqh33G1t9PfcJsrCWkRcdndjDYsSqCHNBciLbv3qhV 5KMcuSEvtRsTkeFc6Ai8g4BAz5u7zefoRVgFn2RgAdpJHwhccBejFdhNvqpZDxEXRrYqrq5PwvRb1udzLiXtTj2n
```
