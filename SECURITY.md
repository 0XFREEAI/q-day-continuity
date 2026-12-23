# Security Policy

This repository contains experimental custody code deployed on Solana devnet.
Use disposable test keys and assets only. The fixtures discard signing keys.

## Scope

The on-chain vault verifies ML-DSA-44 with prepared keys. The Solana
runtime checks transaction signers. The legacy SDK has caller-provided
verifiers and symbolic plans. Scheme labels alone provide no authorization.
Falcon and XMSS have no on-chain verifier here.

The test upgrade authority can replace program code. A guardian quorum
can select a recovery key after a delay. An attacker who controls the
primary key can veto fallback or recover after cutoff. Use independent
devices and administrative domains for all four keys. Never use the
short fixture delay for real custody.

## Reporting

Do not open public issues for suspected key compromise or exploitable recovery behavior. Contact the maintainers privately through the repository's security reporting mechanism once configured.

Never include seed phrases, private keys, session cookies, access tokens, or recovery secrets in an issue, pull request, log, or test fixture.

## Production gate

Mainnet is disabled. See the [release review](docs/mainnet-review.md).
