# Contributing

Thanks for helping build safer post-quantum infrastructure for Solana.

## Development workflow

1. Create a focused branch from `master`.
2. Keep protocol changes separate from cryptographic implementation changes.
3. Add deterministic tests for every behavior change.
4. Run `npm test` and `npm run check` before opening a pull request.
5. Explain security assumptions and limitations in the pull request description.

## Engineering standards

- Do not invent cryptographic primitives or claim security from an unverified fixture.
- Keep canonical encodings versioned and deterministic.
- Never log private key material, recovery secrets, cookies, or access tokens.
- Treat on-chain state proofs and local model commitments as different trust domains.
- Prefer small, reviewable commits.

## Pull requests

Pull requests should include:

- a concise problem statement;
- the threat model or invariant affected;
- tests and expected failure behavior;
- benchmark data when changing serialization or verification paths;
- explicit notes where production integration is still missing.
