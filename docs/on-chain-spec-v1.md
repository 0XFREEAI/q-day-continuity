# Q-Day Continuity — Solana On-Chain Specification v1

Status: design specification. This document is not an implementation or a security audit.

## 1. Scope

The program preserves a logical identity across a signing-scheme migration. It stores a committed pre-migration state, accepts recovery only after a configured cutoff slot, and permits each Freeze-Frame to transition at most once.

The program does not custody user assets and does not infer arbitrary account data. State preservation is represented by a commitment supplied by a trusted state adapter and checked for equality during recovery.

## 2. Program-derived address

The canonical Freeze-Frame PDA is derived from:

```text
["qday", qid_bytes]
```

where `qid_bytes` is the UTF-8 byte representation of the qID. A deployment must reject qIDs longer than 128 bytes. The PDA bump is stored in the account.

## 3. Account layout

All integer fields are unsigned little-endian values in the serialized account.

```text
FreezeFrame
  discriminator:       [u8; 8]
  version:             u16              // 1
  bump:                u8
  status:              u8              // 0=frozen, 1=recovered
  qid_hash:            [u8; 32]
  cutoff_slot:         u64
  state_commitment:    [u8; 32]
  recovery_key_count:  u16
  recovery_keys:       Vec<[u8; 32]>
  recovered_at_slot:   Option<u64>
  next_scheme:         Option<u8>
  next_identity_hash:  Option<[u8; 32]>
  authority:           Pubkey
```

`recovery_keys` is bounded to 16 entries. `next_scheme` uses a versioned enum; v1 values are `0=ed25519`, `1=falcon-512`, `2=ml-dsa-44`, and `3=xmss`. Unknown values must be rejected.

## 4. Instructions

### `initialize_freeze_frame`

Accounts: `freeze_frame` (writable PDA), `payer` (signer and writable), and `system_program`.

Arguments:

```text
qid_hash: [u8; 32]
cutoff_slot: u64
state_commitment: [u8; 32]
recovery_keys: Vec<[u8; 32]>
```

The instruction fails if the cutoff is in the past, the key list is empty or exceeds 16 entries, or the PDA already exists.

### `recover_identity`

Accounts: `freeze_frame` (writable PDA), `recovery_authority` (signer), and `system_program` if account growth is needed.

Arguments:

```text
next_scheme: u8
next_identity_hash: [u8; 32]
preserved_state_commitment: [u8; 32]
proof: Vec<u8>
```

The instruction must verify the proof using the registered scheme adapter before mutating the account. It then records the current slot, next scheme, and next identity hash, and changes status to `recovered`.

### `rotate_recovery_keys`

Optional for v1. It must not be enabled unless the deployment defines an independent authority policy. A recovered Freeze-Frame cannot rotate keys through the old identity.

## 5. Required invariants

The program must enforce atomically:

1. `status == frozen` before recovery.
2. `current_slot > cutoff_slot`.
3. The signer is an allowlisted recovery key.
4. `preserved_state_commitment == state_commitment`.
5. The next scheme is supported by the deployed verifier registry.
6. A Freeze-Frame can emit at most one successful recovery event.
7. Failed recovery attempts do not mutate recovery state.
8. The recovered slot is observed by the program, never client-provided.

## 6. Stable errors

```text
InvalidVersion
InvalidQid
InvalidCutoff
InvalidKeySet
AlreadyInitialized
NotFrozen
CutoffNotReached
UnknownRecoveryKey
UnsupportedScheme
StateCommitmentMismatch
InvalidRecoveryProof
AlreadyRecovered
ProofTooLarge
```

## 7. Recovery event

On success, `IdentityRecovered` contains:

```text
qid_hash: [u8; 32]
previous_state_commitment: [u8; 32]
next_scheme: u8
next_identity_hash: [u8; 32]
recovered_at_slot: u64
recovery_authority: Pubkey
```

Clients should treat the event as an indexable receipt, while treating the account as authoritative current state.

## 8. Explicit non-goals

This v1 design does not define a universal snapshot format, custody of assets, cross-program migration, or production PQ cryptography. Those require separate adapters and security review. The first implementation target should be a minimal program with a verifier trait and a test-only verifier, followed by audited ML-DSA integration.
