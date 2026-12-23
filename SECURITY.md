# Security Policy

This repository is an early reference implementation, not a custody system and not production cryptography.

## Scope

The current code provides deterministic identity and state commitments plus a recovery-policy state machine. It does not verify Falcon, ML-DSA, XMSS, Solana transaction signatures, or on-chain account proofs.

## Reporting

Do not open public issues for suspected key compromise or exploitable recovery behavior. Contact the maintainers privately through the repository's security reporting mechanism once configured.

Never include seed phrases, private keys, session cookies, access tokens, or recovery secrets in an issue, pull request, log, or test fixture.

## Production gate

Before production use, the project must add audited signature adapters, Solana account proofs, replay protection, a deployed recovery program, formal state-invariant definitions, and an independent security review.
