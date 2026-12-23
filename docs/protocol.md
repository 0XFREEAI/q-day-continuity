# Q-Day Continuity Protocol — v0.1

## Goal

Allow a logical Solana identity to change signing authorities after a cryptographic break while preserving a committed pre-cutoff state.

## Core objects

### qID

`qID = H("solana-qid-v1" || namespace || identity)`

The qID is a logical identity handle. It is not a Solana public key and must not be treated as one until a deployed program defines the account-resolution rules.

### Freeze-Frame

A Freeze-Frame binds a qID to:

- a cut-off slot;
- a deterministic state commitment;
- an allowlist of recovery-key identifiers.

After the cut-off, a recovery request must prove possession of an allowlisted recovery key and carry the same state commitment.

### Recovery receipt

A valid receipt records the qID, the previous state commitment, the next signing scheme, the new identity and the recovery slot. The receipt is evidence of the state-machine decision; it is not yet an on-chain proof.

## Threat model

The model assumes the classical signing key may be compromised after the Freeze-Frame is finalized. It does not assume that a compromised key can be trusted to authorize recovery. Recovery authorization must be verified by an independent, audited PQ adapter.

## Versioned recovery envelope

`encodeRecoveryEnvelope` serializes `{ kind, version, freezeFrame, recovery }`
using canonical JSON ordering. `decodeRecoveryEnvelope` validates the protocol
version, qID relationship, slot, allowlist, and SHA-256 commitment shape before
returning the object. This makes the envelope suitable for hashing, signing,
fixtures, and cross-language conformance tests.

## Solana adapter boundary

`buildFreezeFramePlan` and `buildRecoveryPlan` return deterministic instruction
plans with explicit account signer/writable intent. They do not sign transactions,
contact RPC, or claim that an on-chain account exists. A future Solana package can
compile these plans into `@solana/web3.js` or Anchor instructions.

## Solana implementation plan

1. Define an on-chain Freeze-Frame account and versioned instruction ABI.
2. Bind recovery to a named slot and account-state commitment.
3. Add ML-DSA-44 and Falcon verification through audited adapters.
4. Add SPL Token, ATA and protocol-specific state adapters.
5. Test on Edgenet with adversarial replay and race scenarios.
6. Publish a conformance suite before any mainnet deployment.
