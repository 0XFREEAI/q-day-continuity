# Account monitoring and local incidents

This integration delivers JSON incidents to a local directory. It never
sends mail, posts to a webhook, signs transactions or changes authority.
No production service or remote paging destination is configured.

## Operate

Install the validator lockfile dependencies. Follow the [operator review](production-governance.md)
to obtain a separately approved baseline file, its SHA-256 pin and two
independent HTTPS RPCs in QDAY_RPC_A and QDAY_RPC_B. Use an access-controlled
local directory supporting hard links and atomic renames. Keep it outside
the repository. Use exactly one polling process and one watchdog per inbox.

```sh
node ops/incident.mjs once "$INBOX" approved.json "$APPROVED_SHA256"
node ops/incident.mjs watch "$INBOX" approved.json "$APPROVED_SHA256"
```

The first command checks once. The second runs a check every 60 seconds
after the previous check finishes. A check has a 20-second timeout.
Run the following separately every minute under an independent supervisor.

```sh
node ops/incident.mjs watchdog "$INBOX"
```

Exit 2 from either one-shot command means an active incident. Treat process
errors, missing receipts and disk errors as loss of coverage. The watchdog
opens a separate incident when the last check is missing or at least
180 seconds old. It escalates after a further 60 seconds. Local supervision
cannot detect loss of the entire host from outside it.

Each poll also atomically replaces a local `.prom` textfile at the inbox
root. A textfile collector with read access can observe incident level
(0, 1 or 2), incident start time and last check time in Unix seconds.
Only the service name appears in metric labels. Flag stale or absent
metrics independently. This does not start a network listener.

```promql
qday_incident_level{service="accounts"} > 0
time() - qday_monitor_last_check_seconds{service="accounts"} > 180
absent(qday_monitor_last_check_seconds{service="accounts"})
```

## Respond

- Level 1 opens when evidence is unavailable. Inspect clock, connectivity,
  provider health, approved file and pin before retrying. Repeated failures
  keep the same incident ID.
- Level 2 fires immediately for a drift result from the account checker,
  including cross-provider or freshness discrepancies. Unavailability
  escalates after five minutes. Pause deposits at the client layer and
  follow the incident runbook. Inspect the direct checker output privately
  to identify affected accounts. Never approve a new baseline automatically.
- Each service has a state.json heartbeat and one immutable-by-convention
  file per incident ID and transition. A healthy check writes a resolve
  event. It does not close an investigation or authorize resuming deposits.
  Copy evidence to independent audit storage before rotation.
- The private drill shortens the escalation timer to eight seconds.
  Use `node ops/check-incident.mjs` for deterministic checks. Exercise
  the real destination separately before any production launch.
