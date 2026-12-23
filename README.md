# Q-Day Continuity Protocol

[![CI](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

Protocol-neutral reference SDK for Solana post-quantum identity continuity.

Q-Day Continuity is built around one principle:

> Cryptographic migration should not become identity migration.

The SDK models a stable logical identity (`qID`), a slot-anchored Freeze-Frame, deterministic state commitments, and an auditable recovery receipt.

## Project status

**Early reference implementation — not production-ready.**

The current release does not verify Falcon, ML-DSA, XMSS, Solana transaction signatures, or on-chain account proofs. It provides a deterministic policy and commitment model that can be used to design and test the eventual on-chain protocol.

Before production use, the project needs audited signature adapters, Solana account proofs, replay protection, a deployed recovery program, formal state-invariant definitions, and an independent security review.

## Quick start

Requirements: Node.js 20+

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

const receipt = verifyRecovery({
  freezeFrame: frame,
  currentSlot: 1_000_001,
  recovery: {
    qid: identity.qid,
    recoveryKeyId: "pq-recovery-key-1",
    nextScheme: "ml-dsa-44",
    nextIdentity: "pq-wallet-public-key",
    preservedStateCommitment: frame.stateCommitment,
    proof: "implementation-defined"
  },
  verifier: () => true // Replace with an audited PQ verifier.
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

Real PQ signature verification, Solana program code, account proofs, and an
independent security audit are intentionally outside this reference SDK.

## Security

See [SECURITY.md](SECURITY.md). Never place seed phrases, private keys, recovery secrets, cookies, or access tokens in source code, issues, logs, or test fixtures.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Contributions should include deterministic tests and clearly identify whether a claim is a model-level invariant, an implementation property, or an on-chain property.

## License

Apache-2.0 © 2026 0xFree
