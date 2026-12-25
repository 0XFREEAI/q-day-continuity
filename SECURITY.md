# Security Policy

This repository contains experimental custody code deployed on Solana devnet.
Use disposable test keys and assets only. The fixtures discard signing keys.

## Web3.js monitoring

The [GitHub Actions monitor](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/web3-security.yml) runs daily at 06:23 UTC, on relevant pushes to main and on manual dispatch. It checks the embedded version against npm and OSV, checks the upstream archive integrity and deprecation metadata, verifies local files and audits installed dependencies. Run `node tools/web3-security.mjs` from a checkout to check the feeds.

A failed check appears in GitHub Actions. Notifications follow GitHub account settings. Review the advisory identifiers or feed error in the failed run. Verify any proposed upstream update and run the compatibility tests before release. The workflow has read-only repository permissions and never installs an update automatically.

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
