# Four-host laptop isolation drill

On 23 December 2026 UTC, four Agave 4.5.2 validators each held
999,997,717,120 stake lamports on a disposable private genesis.

| Voter | Host | Role |
| --- | --- | --- |
| 0 | VPS | WireGuard gateway, websocket, client, disposable signer, load, detector |
| 1 | GitHub Actions hosted runner | Fallback HTTP RPC and independent receipt check |
| 2 | Windows laptop under WSL | Initial HTTP RPC, isolated voter |
| 3 | Mac mini under Colima | Surviving voter |

The other three machines never needed the laptop for forwarding. Each
spoke had a separate authenticated connection to the VPS. WSL's 1280-byte
underlay dropped larger encapsulated packets, so a local Windows UDP
relay forwarded its encrypted datagrams. This relay served only voter 2.
The VPS remained a common dependency. Host labels describe placement,
without proving rack, power, ISP or region independence.

## Procedure

1. Use fresh test identities and one private ledger per voter. Keep RPC
   and the fixture server inside the tunnel. The CI job pins the validator
   binary and the one-use fixture archive by SHA-256. Its secret contains
   only the endpoint, gateway public key, temporary peer key and digest.
2. After the four-node genesis, binary, stake and root checks, run
   `ops/hosts/four-run.sh` in the gateway namespace. Start
   `ops/hosts/isolate.sh` on WSL before recovery. The load generator
   offers 18 unique transactions per 100 ms for 90 seconds with up to
   90 RPC retries per transaction.
3. After the vault lock and early rejection, the laptop lowers its
   only non-loopback test interface for 65 seconds. Its timer restores
   the interface and route. The VPS detector reads only RPC health.
   Three missed probes and successful survivor checks trigger failover.
4. Verify the finalized payout, old owner absence, destination signature,
   1,000,000 lamport increase, and transfer of authority over the account
   holding 100 raw Token-2022 units. Require four matching block and
   account views and advancing roots after the laptop catches up.
5. Check all load IDs after blockhash expiry. Count late inclusions
   separately. The local evidence bundle contains the signed payout,
   filtered cost telemetry, tunnel samples and evidence for each run.
   Run `python3 -B ../verify-isolation.py` from a run directory to
   verify consistency. This offline check trusts the captured RPC data
   and the two hosts' clocks.

## Observations

| Metric | First completed drill | Fresh genesis repeat |
| --- | ---: | ---: |
| Tunnel down (ms) | 65,013 | 65,010 |
| Detection to RPC switch (ms) | 1,375 | 1,081 |
| Detection to observed finality (ms) | 6,749 | 6,736 |
| Payout slot | 466 | 415 |
| Laptop root at observation | 445 | 392 |
| Each survivor root | 476 | 421 |
| Payout block cost | 59,745,645 | 99,385,158 |
| Recovery compute units | 278,270 | 275,015 |
| Load submitted | 16,200 | 16,200 |
| Submission window (ms) | 90,006 | 90,002 |
| Max batch timing offset (ms) | 11 | 52 |
| Eventually finalized | 16,200 | 16,200 |
| Included after window end slot | 1,391 | 650 |
| Load in payout block | 54 | 90 |
| RPC restoration to reconciliation (ms) | 23,913 | 23,889 |

The requested 180 TPS describes offered load. A synthetic compute
fixture generated traffic alongside real vault instructions.
By the end slot, 14,809 and 15,550 load transactions had landed
respectively, about 164.5 and 172.8 TPS over the submission windows.
Each drill exercises one actual lost-key recovery.

A setup attempt stopped before injection when a Token-2022 simulation
ran ahead of a remote bank. The relay now waits for the serving RPC to
observe the previous confirmation before another dependent operation.
The first completed drill passed local verification. Its
[runner check](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51458815177)
failed on missing optional transaction logs after checking balances.
The revised check inspects the instruction discriminator and account
order directly. One replacement runner never connected and was canceled.
The [fresh ledger repeat](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51460153069)
passed the revised check. Its payout block reached the highest observed
cost of that run. Both runs produced local open, escalate and resolve events.

A laptop power cut, gateway failure, shared uplink loss and physical
backup recovery remain outside this drill. Keep mainnet disabled under
the [release review](mainnet-review.md).
