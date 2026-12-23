# ML-DSA-44 recovery on local Solana

Historical guide for commit 3fbeeb3. The current incompatible ABI and
signing domain are documented in [v3](pq-v3.md).

This experimental path uses a separate PqFrame account. Legacy v1 frames
cannot be upgraded by a relay. No instruction moves funds or changes token
authority. Recovery records the signed destination digest in the frame.

## Reproduce

Use Node 26, cargo-build-sbf 4.5.0 with platform tools v1.57 and a local
Solana CLI 4.4.2 validator. Run from the repository root.

```sh
npm ci --prefix validator --ignore-scripts
cargo build-sbf --arch v3 --manifest-path programs/qday/Cargo.toml --sbf-out-dir target/pq
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger "$(mktemp -d)" --bpf-program HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj target/pq/qday.so
```

In a second terminal run `node validator/pq.mjs` and `node validator/run.mjs --locked`.
The first script uses fresh local keys, mints 100 tokens, checks a failed
out-of-order write and upload cancellation, changes the token balance,
checks rejection, restores the balance, checks a changed destination,
then finalizes and checks cleanup and replay rejection. The second checks
the legacy default path. Stop the validator when done.

## Wire contract

1. The system wallet signs enroll with a separate payer. Derive the frame
   PDA with seeds ASCII pq and raw owner address. Store a future cutoff,
   SHA-256 of the raw ML-DSA-44 public key, a 32-byte application domain
   and a snapshot computed by the program. The example hashes the genesis
   hash's base58 text. Clients must verify that domain independently.
2. The snapshot is SHA-256 over concatenated ASCII qday/assets/v2, owner
   address, owner lamports, token address, token program address, token
   lamports and all 165 account bytes. Amounts are u64 little endian.
   Only an initialized legacy SPL account owned by that wallet is accepted.
3. Sign the 32 bytes returned by pqRecoveryMessage with standard ML-DSA-44
   and empty context. The SHA-256 input concatenates ASCII qday/pq/v2,
   program ID, frame PDA, domain, owner, cutoff (u64 LE), key hash, snapshot,
   byte 2 and destination digest. All other binary fields are 32 bytes.
   The v1 JSON signing API uses a separate message format.
4. A relay funds begin_upload at seeds ASCII proof, frame and relay.
   Append the raw 1,312-byte key and 2,420-byte signature in order. Each
   append carries a u16 LE offset and a Borsh byte vector. The SDK uses
   five chunks. The same signer may cancel and reclaim rent.
5. Finalize after cutoff with a 1,400,000 CU budget. The program recomputes
   state and checks the key hash and signature. Success writes the slot and
   destination once, emits PqRecovered and closes the upload to its relay.
   A losing relay can still cancel.

## Measurements and limits

Two successful local runs with different keys used 1,337,765 and 1,336,021
CU to finalize. The signed final transaction was 382 bytes. Full append
transactions used 1,051 bytes and the last used 783. Enrollment used 446.
These are samples. Worst-case compute and public-cluster compatibility
remain unverified.

The verifier is [solana-ml-dsa 0.1.0](https://crates.io/crates/solana-ml-dsa/0.1.0)
with standard SHAKE. Its release overflow setting follows upstream because
enabling checks exceeded SBF branch range. Application checks stay enabled.
No independent audit has been performed here.

Enrollment assumes a trusted wallet and correct key hash. Lost keys or
incorrect enrollment can strand a frame. Exact equality at two points
allows intervening changes and makes unsolicited deposits a denial-of-service
risk. The snapshot is taken at enrollment, not at the cutoff. Other token
accounts, Token-2022, NFTs and DeFi positions are outside this check.
Destination possession, key rotation, asset transfer and public deployment
remain separate work.
