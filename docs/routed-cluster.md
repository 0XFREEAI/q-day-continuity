# Routed private cluster and secondary VM recovery

This runbook extends [the host outage test](host-outage.md). Use only
disposable development ledgers and pinned SSH destinations. The machines
must be authorized for a validator workload. No validator needs a public
listener, an inbound firewall change, access to production assets or a
default route in its lab namespace.

| Role | Address | RPC | Recorded machine |
|---|---|---:|---|
| hub | 10.77.45.1 | 18899 | Laptop |
| peer1 | 10.77.45.3 | 18909 | VPS |
| peer2 | 10.77.45.4 | 18919 | Laptop, separate namespace |
| secondary | 10.77.45.2 | 18929 | Mac mini, dedicated Linux guest |

All four vote identities have equal active stake. The host distribution
is 50/25/25. For four independent machines place peer2 on a separate
Linux machine. Verify the physical failure domains with the operators.
Unique IPs, guest names, SSH aliases and validator identities cannot
prove independent placement. This routed test still depends on the hub
for traffic between peers, so moving peer2 alone cannot make it survive
a hub outage.

## Deployment

1. Follow the pinned build and private genesis instructions in
   [the two-host runbook](two-host.md). Place only the appropriate
   node directory, disposable identity and vote key on each peer.
   Keep the faucet on the hub. Store a fixed copy of the harness and
   its Node dependencies outside any editable working tree.
2. Create a fresh, loopback-only network namespace per validator.
   On the laptop use qday452 for the hub. In that namespace only,
   enable IPv4 forwarding between TUN interfaces. Do not enable
   forwarding on the underlying machine.
3. Connect link.py stdin/stdout over full duplex pinned SSH, using a
   separate FIFO per connection. Start primary --persist to secondary
   first. Add primary --peer1 to secondary --peer1 and primary --peer2
   to secondary --peer2. Local rehearsal peers may use pipes instead of
   SSH. Each remote process runs inside its own isolated namespace.
   The hub ends of the three links are qday0, qday1 and qday2 respectively.
4. Start nodes.sh with the role from the table in each ledger directory.
   Use private directories and resource limits on shared machines. In
   this test the VPS had a transient 180% CPU quota, 5 GiB memory ceiling,
   nice level 8 and 30-minute service lifetime. Copy just the initial
   Agave socket binding line for each remote repair server to the
   corresponding v1.log or v2.log in the hub ledger for repair.sh.
5. The automatic power controller targets the disposable qday452 Colima
   profile only. It expects /var/tmp/qday on the guest, the same g-number
   ledger basename, hosts/link.py, hosts/nodes.sh, the ARM validator and
   SHA256SUMS. Check the ARM digest against the build before launch.
   The original link must use the persistent TUN and exit on guest loss.
6. From the hub ledger outside the namespace start the controller.
   Use a new run number and an existing SSH alias with a verified host key.

```bash
LAB_ROUTED=1 bash "$LAB/auto.sh" r1 ssh -C -T -o BatchMode=yes \
  -o StrictHostKeyChecking=yes "$MAC" >controller.log 2>&1 &
```

7. Wait for r1.armed and four advancing roots. Inside the hub network
   namespace from the same ledger run the following once.

```bash
LAB_ROUTED=1 LAB_HOST_FAILURE=1 LAB_BATCH=18 LAB_CADENCE=steady \
  bash "$LAB/run.sh" r1
```

The client submits the lock through peer2 and the recovery through peer1.
WebSocket confirmations use the hub. The controller stops the entire
secondary test guest on request and checks its state twice. Restart waits
for payout finality and the end of the traffic window. The controller
verifies the ledger and binary, reattaches the TUN, launches the same
validator and waits for a reconciled summary. Repair requests from the
returning guest are limited before SSH and again at the hub. Look for
auto.complete plus the receipt, report, VM status and local incident
records. The controller remains running to supervise the remote command
until the operator stops the lab. A resumed controller is assisted recovery
and must be reported separately. Never replay a payout to collect evidence.

## Placement and shutdown

Run `python3 topology.py votes.json placement.json` with finalized
getVoteAccounts result arrays and an operator-confirmed mapping from
validator identity to physical machine label. Exit 2 flags shared placement.
The stake calculation cannot prove delivery, consensus or regional resilience.
Do not accept this private cluster as a production availability test.

Stop all managers with their individual stop files. Check processes have
exited before closing the SSH streams and deleting only the test namespaces.
Remove the temporary VPS ledger, keys, and binary. Stop the dedicated VM.
Keep raw keys, complete logs, SSH configurations and addresses out of
shared evidence.
