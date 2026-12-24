# Q-Day Continuity Protocol

[![CI](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

Protocol-neutral reference SDK for Solana post-quantum identity continuity.

Q-Day Continuity is built around one principle:

> Cryptographic migration should not become identity migration.

The SDK models a stable logical identity (`qID`), a slot-anchored Freeze-Frame, deterministic state commitments, and an auditable recovery receipt.

## Project status

**Devnet release candidate. Mainnet remains disabled pending independent review.**

[Open the interactive recovery lab](https://0xfreeai.github.io/q-day-continuity/) · [SDK installation and examples](docs/sdk.md)

[Download SDK 0.3.0-rc.1](https://github.com/0XFREEAI/q-day-continuity/releases/tag/v0.3.0-rc.1) · [Verify both vault workflows](docs/sdk-devnet.md)

### Devnet integrations

The [integration report](docs/devnet-integrations.md) covers the devnet
vault's 2-of-3 Squads upgrade, Token-2022 recovery and funded Orca and
Raydium tests. All three development signers share a machine.

### Recovery policy on devnet

New vaults can enroll three ML-DSA-44 guardians before locking. The
[v5 policy guide](docs/policy-v5.md) covers rotation, delayed fallback,
veto and early exit. Existing locked v4 vaults keep their original policy.
Read the [mainnet review](docs/mainnet-review.md) before evaluating custody.
The [audit brief](docs/audit-brief.md), [governance ceremony](docs/production-governance.md)
and [recovery drill](docs/resilience.md) document the current evidence and limitations.
See the [public RPC drills](docs/public-rpc.md) for regional checkpoint
handoff, rate limits and secondary payout verification.
The [custody rehearsal](docs/custody-rehearsal.md) covers encrypted test
backup recovery and a separate 3-of-5 devnet multisig.

### Lost-key vault on devnet

The [v4 vault report](docs/vault-v4.md) includes finalized transactions
and a read-only verifier. A user must lock assets before losing the wallet.
Recovery then requires a separate ML-DSA-44 key and the new wallet signature.
The old wallet is absent from the claim. The vault is experimental and
has no early exit or fallback for a lost recovery key.

### Devnet v3

See the [v3 test guide](docs/pq-v3.md) for ML-DSA-44 verification, balance
floors, optional account commitments and cooperative token account migration.
The [devnet program](https://explorer.solana.com/address/HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj?cluster=devnet)
is experimental. Use disposable test assets only. No independent audit has been completed.

### Legacy v1 model

The [Anchor prototype](programs/qday/src/lib.rs) registers a wallet-bound frame.
Default SBF blocks v1 recovery. A local-only feature exercises one-time recovery
with a classical signer. Matching commitments cannot prove balances or DeFi
positions survived. No assets move.

The optional Node 26 ML-DSA-44 adapter verifies signatures off chain. Supply
`mlDsaVerifier(domain, frame, resolveTrustedKey)` as the synchronous verifier.
Use a trusted network/program domain and resolve each key ID to a pre-enrolled
public KeyObject. Sign the bytes from `mlDsaMessage(domain, frame, request)`
and put the base64 signature in request.proof. The program cannot consume
this proof yet. See [local validator instructions](validator/README.md).

Before production use, the project needs audited signature adapters, Solana account proofs, replay protection, a deployed recovery program, formal state-invariant definitions, and an independent security review.

## Quick start

Requirements: Node.js 22+ (26 for ML-DSA)

```bash
npm install
npm test
npm run check
```

Example:

```js
import { createIdentity, createFreezeFrame, verifyRecovery } from "@opengrant/q-day-continuity";

const identity = createIdentity({
  namespace: "solana",
  identity: "classical-wallet-public-key",
  scheme: "ed25519"
});

const frame = createFreezeFrame({
  qid: identity.qid,
  cutOffSlot: 1_000_000,
  snapshot: { lamports: 10_000, tokenAccounts: ["ata-1"] },
  recoveryKeyIds: ["pq-recovery-key-1"]
});

const recoveryInput = {
    qid: identity.qid,
    recoveryKeyId: "pq-recovery-key-1",
    nextScheme: "ml-dsa-44",
    nextIdentity: "pq-wallet-public-key",
    preservedStateCommitment: frame.stateCommitment,
    proof: "implementation-defined"
};
const receipt = verifyRecovery({
  freezeFrame: frame,
  currentSlot: 1_000_001,
  recovery: recoveryInput,
  verifier: () => false // No trusted key configured. Expect rejection.
});
```

Create a deterministic wire envelope and a Solana adapter plan:

```js
import { encodeRecoveryEnvelope, buildRecoveryPlan } from "@opengrant/q-day-continuity";

const envelope = encodeRecoveryEnvelope({ freezeFrame: frame, recovery: recoveryInput });
const plan = buildRecoveryPlan({ programId: "your-program-id", freezeFrame: frame, recovery: recoveryInput });
```

The envelope is versioned canonical JSON. The Solana plan describes instruction,
account, and data intent but does not sign or submit a transaction.

## Architecture

- `src/state.js` — canonical serialization, SHA-256 commitments, and qID derivation.
- `src/continuity.js` — identity, Freeze-Frame, and recovery state machine.
- `src/protocol.js` — versioned recovery envelopes and strict object validation.
- `src/solana.js` — deterministic instruction plans for a future web3/Anchor adapter.
- `src/index.d.ts` — public TypeScript declarations.
- `docs/protocol.md` — protocol object model and threat model.
- `docs/on-chain-spec-v1.md` — proposed Solana account layout, ABI, invariants, and errors.
- `test/` — deterministic behavior tests.

## Roadmap

1. Define the on-chain Freeze-Frame account and versioned recovery ABI.
2. Add Solana account/state adapters and Edgenet fixtures.
3. Integrate audited ML-DSA-44 and Falcon verification adapters.
4. Add SPL Token, ATA, and protocol-specific state invariants.
5. Add adversarial replay, race, and compromised-key tests.
6. Publish a conformance suite and Q-Day readiness GitHub Action.

The abstract plans use symbolic accounts. See validator/run.mjs for actual instruction encoding and signer roles.

## Security

See [SECURITY.md](SECURITY.md). Never place seed phrases, private keys, recovery secrets, cookies, or access tokens in source code, issues, logs, or test fixtures.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Contributions should include deterministic tests and clearly identify whether a claim is a model-level invariant, an implementation property, or an on-chain property.

## License

Apache-2.0 © 2026 0xFree
