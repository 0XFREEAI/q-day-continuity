#!/usr/bin/env bash
# Invoke from the primary ledger directory inside its network namespace.
set -euo pipefail
umask 077
lab=$(cd "$(dirname "$0")" && pwd)
export PRIVATE_GENESIS=$(awk '/^Genesis hash:/{print $3}' genesis.log)
[[ -n "$PRIVATE_GENESIS" && ! -e stop && ! -e pause2 && ! -e offline2 && ! -e restart2 ]]
[[ "$1" =~ ^r[0-9]+$ ]]
if [[ ${LAB_HOST_FAILURE:-0} == 1 ]]; then
  [[ -f "$1.armed" ]]
fi
mkdir "$1"
cd "$1"
timeout 500 node "$lab/traffic.mjs" >load.log 2>&1 &
job=$!
trap 'touch traffic.stop; if [[ -e ../offline2 ]]; then touch ../restart2; fi' EXIT
for i in {1..150}; do
  [[ ! -e traffic.ready ]] || break
  kill -0 "$job"
  sleep 0.5
done
[[ -e traffic.ready ]]
result=0
set -C
timeout 1100 node "$lab/recovery.mjs" >client.log 2>&1 || result=$?
touch traffic.stop
wait "$job"
((result==0))
node "$lab/receipt.mjs"
python3 "$lab/report.py"
