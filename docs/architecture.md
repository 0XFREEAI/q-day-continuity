# Architecture and protocol boundaries

This document describes the current devnet vault and browser SDK. It distinguishes on-chain enforcement from client checks and application responsibilities. The v0.1 logical qID and Freeze-Frame model in [protocol.md](protocol.md) is a separate reference design; it is not the deployed vault ABI.

## Components

```mermaid
flowchart LR
  subgraph App[Integrating application]
    UX[Signer intent and asset eligibility]
    Auth[Authenticate cluster, program, PDA and frame]
    Store[Secure key custody and public checkpoints]
  end
  subgraph Client[Published SDK]
    Plan[Build and inspect transaction plan]
    Stage[Stage and resume proof chunks]
    Submit[Check signer roles, sign and submit]
    Receipt[Decode and verify finalized receipt]
  end
  subgraph Chain[Solana devnet vault]
    Frame[Frame PDA and policy]
    Cache[Prepared ML-DSA verifier cache]
    Asset[Enrolled SOL and SPL token account]
  end
  RPC[Solana RPC]
  UX --> Auth --> Plan
  Store --> Plan
  Plan --> Stage --> Cache
  Plan --> Submit --> RPC --> Frame
  Frame --> Asset
  RPC --> Receipt
  Receipt --> UX
```

The application must independently authenticate the program, cluster, account owner, canonical PDA, domain, and asset state before requesting signatures. The SDK can validate supplied data, derive addresses, assemble instructions, enforce signer-role presence, and inspect transaction records. It cannot establish that the application chose a trustworthy RPC or that the person understood the transaction.

## Recovery lifecycle

```mermaid
sequenceDiagram
  participant O as Original wallet
  participant R as Recovery signer
  participant G as Guardians (optional)
  participant C as SDK client
  participant P as Solana program
  participant N as New wallet
  O->>P: Register vault and bind guardian fingerprints
  O->>P: Lock eligible asset and cutoff
  R->>C: Sign destination-bound recovery message
  C->>P: Stage proof in ordered chunks
  Note over C,P: Resume only when stored prefix matches signed bytes
  C->>P: Prepare verifier cache
  R->>P: Authorize recovery after cutoff
  G->>P: Optional quorum and delay for fallback / early exit
  N->>P: Sign as destination
  P->>P: Verify proof, policy, account constraints, and signer roles
  P->>N: Transfer enrolled SOL; change enrolled token authority
  P-->>C: Finalized transaction record
  C-->>O: Receipt checks for signatures, destination, and asset deltas
```

The actual client sends the workflow as one or more Solana transactions. Each transaction and signer requirement is exposed in the plan. An interrupted upload can be resumed against the same proof bytes. The final vault action releases the prepared cache in the same transaction.

## Policy state

```mermaid
stateDiagram-v2
  [*] --> Registered
  Registered --> Locked: owner locks eligible asset
  Locked --> RotationPending: active recovery key proposes successor
  RotationPending --> Locked: veto clears proposal and votes
  RotationPending --> Locked: successor accepts after proof of possession
  Locked --> FallbackPending: two guardians agree on replacement
  FallbackPending --> Locked: replacement accepts after readiness delay
  Locked --> EarlyExitPending: two guardians agree on destination
  EarlyExitPending --> Recovered: active recovery key authorizes exit
  Locked --> Recovered: active recovery key claims after cutoff
```

This is a policy overview. See [policy-v5.md](policy-v5.md) for instruction inputs, counters, domains, delay rules, and transition details. A primary recovery key can veto guardian fallback. A claim that has already paid out is final.

## Security invariants to check

- **Domain binding.** Proof messages bind the deployed program, frame, owner, cutoff, state commitment, recovery-key fingerprint, and destination. Never reuse a proof for another destination or domain.
- **Signer separation.** A recovery claim requires the active recovery authorization and the new destination wallet. The original wallet is absent from the claim path.
- **Ordered staging.** Uploaded proof bytes are fixed-size and ordered. A resumed prefix must equal the prefix of the signed proof.
- **Policy quorum.** Guardian fallback actions require two matching guardian votes for the same action and target. Readiness is delayed and can reset when quorum changes.
- **Asset scope.** A vault controls the enrolled lamports and token account. It does not move un-enrolled wallet assets or arbitrary external protocol positions.
- **Observable result.** A receipt check examines finalized transaction bytes and RPC execution metadata. RPC metadata and finality remain external inputs. Recheck important results with independent infrastructure.

## Cryptographic boundary

ML-DSA-44 authorizes the recovery message in this implementation. This does not make Solana consensus, RPC transport, wallet software, upgrade authority, token programs, or connected DeFi programs post-quantum secure. Falcon and XMSS are not on-chain vault verifiers here. Algorithm labels in generic envelopes are not proof that an on-chain verifier exists.

## Trust boundaries and known limitations

| Boundary | Current behavior | Remaining trust / limitation |
| --- | --- | --- |
| Program | Devnet program validates vault proof and policy transitions | Upgrade authority is controlled and the deployed program has not received independent audit |
| Client | Validates plan inputs, signer presence, cluster identity, and selected receipt invariants | Application must authenticate RPC, program, PDA, frame, and user intent |
| Recovery key | ML-DSA-44 signer authorizes recovery | Key generation, backup, storage, rotation operation, and compromise response belong to integrator |
| Guardians | Two matching votes enable defined fallback actions | Independence is operational; common control removes that assumption |
| Assets | Enrolled SOL and supported token account | No general DeFi migration; Token-2022 and integration support must be checked against test evidence |
| RPC | Supplies account reads, history, and execution metadata | Rate limits, outages, stale responses, and provider trust require reconciliation |

## Evidence and reproducibility

- [SDK tests and usage](sdk.md)
- [Two finalized recovery workflows](sdk-devnet.md)
- [Token and DeFi integration evidence](devnet-integrations.md)
- [Current mainnet release gate](mainnet-review.md)

The workflow rehearsal spends disposable devnet SOL and creates ephemeral test keys. Never use those fixtures, keys, or the short test delay for production.