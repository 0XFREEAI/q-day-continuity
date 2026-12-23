# Operator drill

## Preview the 3-of-5 policy

Use Node 26 and install the locked governance and validator dependencies
with npm ci --ignore-scripts in each directory. From the repository root run

```sh
node ops/roster.mjs --rehearse
node governance/ceremony.mjs verify
```

The first command derives the existing test addresses offline. The second
checks the actual devnet configuration. The proposed policy has a 48-hour
delay, five full-permission members and no external configuration authority.
All five rehearsal keys share one disposable backup.

For a future unsigned preview use `node ops/roster.mjs roster.json` outside
CI. Supply a private local JSON file with exactly two fields, `create`
(the creation public key) and `members` (five ordered public keys).
Compare the digest and derived addresses out of band. This preview checks
format and uniqueness and rejects the rehearsal roster. It cannot verify
custody, signer independence, account availability or authorization.
Follow the [production ceremony](production-governance.md) separately.
Never submit the preview as a transaction.

## Removable media on Windows

Use a dedicated empty removable volume and a clean station. The wrapper
only handles fresh disposable fixtures. It creates new folders, never
formats the device and refuses fixed drives. Confirm the intended letter
first. Example with drive E on the first station

```powershell
$id = New-Guid
$id
.\ops\media.ps1 -Mode prepare -MediaDrive E -Drill $id
```

Record the ID. The media folder QdayFixture-&lt;id&gt; holds only
test-only.aes. Transfer the same-named folder from LOCALAPPDATA
(test-only.key, public.json and media.sha256) through a separate trusted
channel into LOCALAPPDATA on a second clean Windows station. Keep the
unlock key off the backup volume and out of source control. Safely eject,
disconnect and reattach the media and confirm the new drive letter.
Set $id to the recorded GUID on the second station and run

```powershell
.\ops\media.ps1 -Mode verify -MediaDrive E -Drill $id
```

Record the two operators, devices, custody transfer, elapsed wall time
including transport, and verification result privately. The script duration
only measures the Node operation. A successful process alone cannot
establish physical separation. Retire disposable media under operator policy.

## Signing and overload evidence

[Hosted job 51436367553](https://github.com/0XFREEAI/q-day-continuity/actions/runs/51436367553)
signed a fixed memo using an ephemeral key. The local process rebuilt the
message, verified that signature and blockhash, and signed with the restored
test member and devnet relay. All three signatures verified on the
[finalized memo](https://explorer.solana.com/tx/4K4bACmg8YQNuHkPpt5L3E3wq79ub3bN5xsjbYq58LGcLwZqcLoaB2AhFor8PgjLqo3YuaB3RfEH11jEjNE7DpuA?cluster=devnet)
at slot 536351970. The fee was 15000 devnet lamports. Cloudflare trace
reported US hosted egress and IN local egress. Physical placement and
independent custody remain unverified. The memo carries no governance vote.

For a repeat, dispatch the devnet-region workflow from reviewed main and
save only the JSON after REGIONAL_PROOF from that run as UTF-8 without BOM.
With the original disposable fixture paths and devnet payer configured,
run `node ops/region.mjs local proof.json RUN_ID` before blockhash expiry.
On an uncertain result, reconcile the signature before repeating.

Run `node validator/continuity.mjs` for five minutes of bounded read demand
and route failover. Run `node ops/pressure.mjs` for three minutes of local
queue saturation. The latter admits 1000 waiting requests per 18-second
window and refuses overflow. Each batch shares a finalized program account
read and samples recent fees. It does not generate a transaction flood or
establish congested validator performance.
