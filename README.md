<a href="https://0xfreeai.github.io/q-day-continuity/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/media/still.png">
    <img width="100%" src=".github/media/continuity.gif" alt="Q-Day Continuity · Post-quantum vault recovery on Solana devnet. Enroll, lock, recover, verify. Open the interactive lab.">
  </picture>
</a>

<p align="center">
  <a href="https://0xfreeai.github.io/q-day-continuity/"><b>Open recovery lab</b></a> &nbsp; · &nbsp;
  <a href="docs/sdk.md">SDK guide</a> &nbsp; · &nbsp;
  <a href="docs/architecture.md">Architecture</a> &nbsp; · &nbsp;
  <a href="docs/sdk-devnet.md">Transaction records</a> &nbsp; · &nbsp;
  <a href="https://www.npmjs.com/package/@qdayguy/q-day-continuity">npm</a>
</p>

# Q-Day Continuity

[![CI](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/ci.yml) [![Devnet lab](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml/badge.svg)](https://github.com/0XFREEAI/q-day-continuity/actions/workflows/devnet-lab.yml) [![npm version](https://img.shields.io/npm/v/%40qdayguy%2Fq-day-continuity)](https://www.npmjs.com/package/@qdayguy/q-day-continuity) [![Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Q-Day is an Anchor vault and TypeScript SDK for recovering **pre-enrolled SOL and tokens without the original wallet’s signature**. The owner sets up a separate ML-DSA-44 recovery key while the wallet still works. At recovery, that key authorizes a specific destination and the new wallet signs the claim.

> [!IMPORTANT]
> **Solana devnet only · SDK 0.3.0-rc.6 · Unaudited.** Use disposable keys and test assets. [Review the mainnet blockers](docs/mainnet-review.md).

## Phantom → Solflare in 24 seconds

[![Watch the devnet recovery. Prepared key reuse reduced recovery fees from 410,000 to 265,000 lamports in two wallet tests.](.github/media/phantom-solflare.png)](https://0xfreeai.github.io/q-day-continuity/#recovery-film)

**[▶ Watch the video](https://0xfreeai.github.io/q-day-continuity/#recovery-film)** · [Verify the certificate](https://0xfreeai.github.io/q-day-continuity/#certificate?lock=Jjb25V1AqjTCiqP7YzrfygYoDtdpQnZm9mp36qGmzGY41QHhs9TT7RxNS2RoxNnoGQnCpNsNCxdtAY6wae8z7x2&claim=4g7Nzy7wC6P1ejk2ENMMKgWtCpRn3C6eZJb6A9erA5dbuqEESRKFKABfDxnaorx4NpfGq1m2AX29ZqSiJiNbge8n) · [View the claim on Solana Explorer](https://explorer.solana.com/tx/4g7Nzy7wC6P1ejk2ENMMKgWtCpRn3C6eZJb6A9erA5dbuqEESRKFKABfDxnaorx4NpfGq1m2AX29ZqSiJiNbge8n?cluster=devnet) · [Inspect all 17 transactions](docs/phantom-solflare.md#prepared-key-reuse)

Phantom and Solflare co-signed the lock. After Phantom disconnected, Solflare recovered **0.001 devnet SOL** and control of the same **100 SPL units**. Solflare alone signed all seven recovery transactions.

| Recovery path | Transactions | Fees including priority fees |
| --- | ---: | ---: |
| [Standard](docs/phantom-solflare.md#standard-recovery) | 8 | 410,000 lamports |
| [Prepared key reuse](docs/phantom-solflare.md#prepared-key-reuse) | 7 | 265,000 lamports |

Recovery cost **35.37% less** in the second run. This comparison excludes setup, lock and refundable rent. Fees vary with wallet settings.

![Solflare signed seven transactions. It started the upload, appended five proof chunks, then claimed the assets and reclaimed cache rent.](.github/media/recovery-path.svg)

Solflare paid to prepare the ML-DSA-44 key during the lock. Reusing it saved one transaction while retaining full signature verification. The claim at slot **536,943,104** returned **0.0534158 SOL** in cache rent to Solflare. [Try it with two devnet wallets](docs/browser-vault.md#optional-prepared-key-reuse).

## Read-only recovery simulator

[Open the simulator](https://0xfreeai.github.io/q-day-continuity/#readiness) to explore a hypothetical loss of wallet access. Enter a public **devnet** address or try the sample vault. The browser queries Solana devnet directly without requesting signatures. Shared links contain the address and require a fresh scan. JSON downloads preserve the scan’s slot range.

The report separates direct SOL and token balances from registered, locked and recovered vaults. It checks the vault PDA and asset commitment, reads guardian policies and looks for supported Orca and Raydium position NFTs. It inspects up to four locked vaults, 24 single-unit candidate mints and four position matches. These are separate finalized reads. Position liquidity is raw. An inventory cannot establish key possession, future quantum risk or guaranteed recovery.

## Prepared key reuse on devnet

A sponsored lock can retain the ML-DSA-44 prepared key for recovery. In a separate [matched SDK benchmark](docs/sdk.md#matched-devnet-run), recovery used 310,217 CU across seven transactions, down from 1,395,306 CU across eight. Both paths verify the full signature. Retaining the cache ties up rent until the funding relay releases it. The browser and SDK defaults still use fresh preparation.

## Public recovery challenge

[Start the challenge](https://0xfreeai.github.io/q-day-continuity/#challenge) · [Live vault dashboard](https://0xfreeai.github.io/q-day-continuity/#dashboard)

Enroll with one disposable wallet and recover with another. After finalization, select **Verify recovery & get certificate**. Download a PNG or share a link that rechecks the signed lock and claim against devnet. Only public transaction signatures go into the link. They reveal both wallet addresses. A certificate documents a transaction pair and does not identify who shared it.

The dashboard reads current program accounts at finalized commitment, excluding legacy snapshot frames. Counts include test runs. The SOL total sums registered minimum deposits for recovered vaults, not live balances or exact cumulative payouts. For individual payouts use the receipt verifier. If automatic discovery cannot find an older pair, use **Recovery lab → Custom signatures**.

## Create a vault in the browser

[Connect a devnet wallet](https://0xfreeai.github.io/q-day-continuity/#my-vault) · [Read the walkthrough and finalized results](docs/browser-vault.md)

Use two disposable, funded Wallet Standard accounts. Save and reopen an encrypted backup, create a test mint, then lock 0.001–0.01 devnet SOL before the cutoff. After the cutoff, reopen the file with the recipient account to claim. For rotation and delayed fallback, [enroll three guardian fingerprints](docs/browser-vault.md#guardian-enrollment-and-key-rotation) at creation. The active recovery key and destination wallet authorize payout. Losing access to the key without an enrolled quorum can strand the deposit.

## Follow a real recovery

### Standard recovery · Phantom → Solflare without cache reuse

Phantom locked **0.001 SOL** and handed control of a [100-unit SPL token account](https://explorer.solana.com/address/4Ute5FqEWcx2pmLHY13iZ1RwJ6syWtj9H4KcvEhxEkBG?cluster=devnet) to the vault. After the cutoff, Solflare recovered the deposit and took control of that same account. The original address signed **zero of eight** recovery transactions. A temporary verifier account co-signed preparation. Only the destination signed the final claim.

[Replay the signed lock and claim](https://0xfreeai.github.io/q-day-continuity/#lab) · [Inspect the lock](https://explorer.solana.com/tx/4nBu78oNLWKNYyURtHNf72jWhZNLF3AzqGo1szmDZdRP4M1VV7UXCFrDEoXNjHCrxi22CnaTkZ7wo4xsX7vszAKB?cluster=devnet) · [Inspect the claim](https://explorer.solana.com/tx/3UDRbXGjnYBe1b7Y2i8wJzUrBD52LLCx4z5cNXfymozD3QbVCpLdPtzah5iYABtPPaf1CKJovT1NFJezwHiBHXY4?cluster=devnet)

[Review all eight signatures and fees](docs/phantom-solflare.md). The lab checks the lock and claim against RPC metadata using SDK 0.3.0-rc.6. The verifier separates the vault deposit from account rent refunds and network fees. Wallet names describe the browser test. On-chain signatures identify public keys.

### Guardian recovery

At slot **536,586,623**, the owner locked 0.001 devnet SOL and a token account holding 100 raw units. The test exercised a veto, a key rotation and a delayed guardian replacement. At slot **536,587,405**, the new wallet received the SOL and became the authority on the same token account. The balance stayed at 100 raw units.

[Inspect the signed transactions](docs/sdk-devnet.md) or [open the lab](https://0xfreeai.github.io/q-day-continuity/#lab) to check saved records and try changing the destination of a locally signed proof. Neither requires a wallet connection.

[![Claim slots relative to each vault’s cutoff. Guardian early exit occurred 1,263 slots before cutoff. Delayed recovery occurred 481 slots after cutoff.](.github/media/claims.svg)](docs/sdk-devnet.md)

| Devnet run | Lock slot | Cutoff | Claim slot |
| --- | ---: | ---: | ---: |
| Phantom → Solflare | [536863539](https://explorer.solana.com/tx/4nBu78oNLWKNYyURtHNf72jWhZNLF3AzqGo1szmDZdRP4M1VV7UXCFrDEoXNjHCrxi22CnaTkZ7wo4xsX7vszAKB?cluster=devnet) | 536863845 | [536868411](https://explorer.solana.com/tx/3UDRbXGjnYBe1b7Y2i8wJzUrBD52LLCx4z5cNXfymozD3QbVCpLdPtzah5iYABtPPaf1CKJovT1NFJezwHiBHXY4?cluster=devnet) |
| Delayed recovery | [536586623](https://explorer.solana.com/tx/3MkfHeajcR4roZrhy5S8BE7u59YSzzJpcmDQaMLjo8ox7DxVE32wATPUmrdUdJDbssaAUPjH1BzHjFC8UeAweoXu?cluster=devnet) | 536586924 | [536587405](https://explorer.solana.com/tx/52HUoNEa2yj6fyz3QeicxgCn2QjLQ74thWvxNF9FrXQDPAdN7oUiUfWtmZyS4geKRqkuoAvf82XvJUtS83nYupQ8?cluster=devnet) |
| Guardian early exit | [536586969](https://explorer.solana.com/tx/5yGXKRVmiq8WGpqPPrgVAPNJypJzQqREKRoJpKrR6DMvUybCVNA37abYh8TMyKsQH44LpxNA7owMULHRj5DUJmmF?cluster=devnet) | 536588607 | [536587344](https://explorer.solana.com/tx/5xr28rqPVc1nJUYtigpqrYy99DpEfiDTTFRAPB5FHjcStPwYEb5HPUtk8EMtoJHC5Cr5XpRsQbjAHJRB5UYURZ9e?cluster=devnet) |

The graph uses each vault’s own cutoff as zero. The offsets describe policy timing. They do not measure transaction latency. An earlier run stopped after an RPC rate limit and left test assets locked. [Read the incident and reproduction notes](docs/sdk-devnet.md).

## Verify the delayed claim in Node.js

Use Node 22 or later. For the full signing workflow, use Node 26. The SDK includes a [Web3.js compatibility runtime](docs/sdk.md#runtime-dependencies). No consumer overrides are required.

```sh
npm install @qdayguy/q-day-continuity@0.3.0-rc.6
```

Save this as `verify.mjs` and run `node verify.mjs`. It only reads finalized devnet transactions.

```js
import * as web3 from "@qdayguy/q-day-continuity/web3";
import { verifyDevnetRecovery } from "@qdayguy/q-day-continuity/devnet";

const receipt = await verifyDevnetRecovery(web3, {
  lock: "3MkfHeajcR4roZrhy5S8BE7u59YSzzJpcmDQaMLjo8ox7DxVE32wATPUmrdUdJDbssaAUPjH1BzHjFC8UeAweoXu",
  claim: "52HUoNEa2yj6fyz3QeicxgCn2QjLQ74thWvxNF9FrXQDPAdN7oUiUfWtmZyS4geKRqkuoAvf82XvJUtS83nYupQ8",
});

console.table({
  slot: receipt.claimSlot,
  destination: receipt.destination,
  lamports: receipt.lamports,
  rawTokenUnits: receipt.rawAmount,
});
```

Expect slot `536587405`, destination `CMRo…zxY8`, `1000000` lamports and `100` raw token units. The [verifier](src/devnet.js) checks signed transaction bytes, signer roles, the vault address and asset changes. Finality and execution metadata come from RPC. If history expires, use the [saved fixtures](demo/public/records) for offline checks.

## How the vault changes hands

```mermaid
flowchart TD
  A["Owner enrolls a recovery key"] --> B["Lock SOL and token authority in the vault"]
  B --> C{"Claim timing"}
  C -->|After cutoff| D["Active key signs recovery"]
  C -->|At or before cutoff| E["2 of 3 guardians approve the destination"]
  E --> F["Wait for readiness · active key signs exit"]
  D --> G["Destination wallet signs the transaction"]
  F --> G
  G --> H["Program verifies the proof and policy"]
  H --> I["Pay SOL and update token authority"]
  classDef vault fill:#112b31,stroke:#5deac1,color:#d8fff4
  classDef policy fill:#241c40,stroke:#b498ff,color:#f2ecff
  class B,H,I vault
  class C,E,F policy
```

**Key replacement and early exit are separate votes.** Two guardians can nominate the same replacement key. After the delay, the candidate proves possession. The active key can veto a pending replacement. Early exit instead binds votes to the payout address and still needs the active recovery key.

**Proof uploads can resume.** The SDK splits the 1,312-byte public key and 2,420-byte signature into five chunks. On restart it compares the uploaded prefix with the original proof. The final vault action releases the verifier cache in the same transaction. After a timeout, check the transaction ID and frame before rebuilding a plan.

[Policy rules](docs/policy-v5.md) · [Account and signer diagrams](docs/architecture.md) · [Complete devnet client](tools/sdk-devnet.mjs)

## Developer reference

| Build or inspect | Start here |
| --- | --- |
| Identity envelopes, commitments and proof preparation | [SDK exports](src/index.js) · [Logical qID model](docs/protocol.md) |
| Enrollment, recovery plans and wallet signing | [Client types](src/client.d.ts) · [Implementation](src/client.js) |
| Browser receipt verification and proof encoding | [Devnet types](src/devnet.d.ts) · [Lab source](demo/main.js) |
| On-chain accounts, instructions and wire formats | [Anchor program](programs/qday/src/lib.rs) · [Wire crate](crates/wire/src/lib.rs) |
| Token-2022, Orca and Raydium test cases | [Integration reports and limitations](docs/devnet-integrations.md) |
| Upgrade governance and recovery operations | [Signer rehearsal](docs/custody-rehearsal.md) · [RPC drills](docs/public-rpc.md) · [Host outage](docs/host-outage.md) |

<details>
<summary><b>Build the SDK and reproduce the browser checks</b></summary>

From a fresh checkout with Node 26 and Chrome installed, run

```sh
npm ci --ignore-scripts
npm test
npm run check
cd demo
npm ci --ignore-scripts
npm run build
node check.mjs
node browser.mjs
```

The record checks include altered fixtures and browser-to-Node interoperability. The browser suite deliberately disconnects RPC to exercise failure handling. Set `LIVE=1` to request a live check first.

To rebuild the README animation, run `node render-readme.mjs` in `demo/` after the build with FFmpeg on your path. [View a still frame](.github/media/still.png).

</details>

## Security model

- **Custody** covers deposited lamports and one enrolled token account. Assets left in the original wallet remain outside the vault. External protocols must handle their own position state.
- **Recovery** depends on independent key custody. A compromised primary can obstruct fallback. Guardians under common control weaken the quorum.
- **ML-DSA-44** protects the recovery authorization. Solana transaction signing, consensus, upgrade authority and RPC remain separate trust assumptions. The generic qID model does not confer on-chain ownership.

[Report a security issue privately](SECURITY.md) · [Audit scope](docs/audit-brief.md) · [Release history](CHANGELOG.md)

Maintained by **0xFree** · [Apache-2.0](LICENSE)
