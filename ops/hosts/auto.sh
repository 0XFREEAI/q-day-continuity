#!/usr/bin/env bash
# Disposable qday452 VM only. Run in the primary ledger outside its netns.
set -euo pipefail
umask 077
lab=$(cd "$(dirname "$0")" && pwd)
run=$1
shift
[[ "$run" =~ ^r[0-9]+$ ]]
if [[ ${RESUME_AFTER_BOOT:-0} == 1 ]]; then
  [[ -f "$run/vm.started" && -f "$run/restart.request" && ! -f "$run/auto.complete" ]]
else
  [[ ! -e "$run" && ! -e "$run.armed" ]]
fi
ledger=$(basename "$PWD")
[[ "$ledger" =~ ^g[0-9]+$ ]]
ns(){ ip netns exec qday452 "$@"; }
ns ip -4 -o addr show qday0 | grep -F '10.77.45.1 peer 10.77.45.2/32'
genesis=$(sha256sum node0/genesis.bin | cut -d' ' -f1)
[[ "$genesis" =~ ^[a-f0-9]{64}$ ]]
vm="colima ssh -p qday452 -- sudo"
root=/var/tmp/qday
verify="cd $root && sha256sum -c SHA256SUMS && cd $ledger && echo '$genesis  node3/genesis.bin' | sha256sum -c -"
"$@" "$vm bash -c \"$verify\"" </dev/null
if [[ ${RESUME_AFTER_BOOT:-0} != 1 ]]; then bash "$lab/power.sh" "$run" "$@"; fi
echo "Guest restarted $(date -u +%s)"
ns bash "$lab/repair.sh" "$run" start
for attempt in 1 2 3; do
  stream="$run/stream$attempt"
  mkfifo "$stream"
  # The link holds an exclusive TUN descriptor. A failed attempt never
  # detaches a live peer. Use a fresh FIFO after each SSH disconnect.
  ns python3 "$lab/link.py" primary --resume <"$stream" 2>"$stream.local" |
    "$@" "$vm ip netns exec qday452 python3 $root/hosts/link.py secondary --returning" >"$stream" 2>"$stream.remote" &
  connection=$!
  for i in {1..60}; do
    if grep -q '^Private link ready' "$stream.local" 2>/dev/null &&
       grep -q '^Private link ready' "$stream.remote" 2>/dev/null; then
      echo "Tunnel restored $(date -u +%s) attempt $attempt"
      "$@" "$vm bash -c \"$verify && export PATH=$root:/usr/sbin:/usr/bin:/bin && ip netns exec qday452 bash hosts/nodes.sh secondary >peer.log 2>&1\"" </dev/null &
      manager=$!
      for j in {1..900}; do
        kill -0 "$manager" && kill -0 "$connection" || exit 1
        if [[ -s "$run/summary.json" ]]; then
          ns bash "$lab/repair.sh" "$run" stop
          date -u +%s > "$run/auto.complete"
          echo "Cluster reconciled $(date -u +%s)"
          wait "$manager"
          exit
        fi
        sleep 1
      done
      exit 1
    fi
    if ! kill -0 "$connection" 2>/dev/null; then break; fi
    sleep 0.5
  done
  kill "$connection" 2>/dev/null || true
  wait "$connection" || true
  sleep 2
done
exit 1
