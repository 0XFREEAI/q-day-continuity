#!/usr/bin/env bash
# From a fresh primary ledger on the dedicated Linux test host.
set -euo pipefail
umask 077
lab=$(cd "$(dirname "$0")" && pwd)
[[ "$1" =~ ^r[0-9]+$ && ! -e stop && -f ../www/fixture.tar.gz && ! -e ../www/cut ]]
export PRIVATE_GENESIS=$(awk '/^Genesis hash:/{print $3}' genesis.log)
export LAB_ROUTED=1 LAB_HOST_FAILURE=1 LAB_HUB_FAILURE=1 LAB_CADENCE=steady LAB_BATCH=18
export LAB_FOUR_HOST=1 LAB_RETRY_90=1
mkdir "$1"
cd "$1"
run(){ node "$lab/$1.mjs"; }
python3 -B "$lab/watch-four.py" >watch.log 2>&1 &
watch=$!
for _ in {1..200}; do
  [[ ! -f watch.ready ]] || break
  kill -0 "$watch"
  sleep 0.2
done
test -f watch.ready
(for _ in {1..900}; do if [[ -f proof.ready ]]; then touch ../../www/cut; exit 0; fi; sleep 0.2; done; exit 1) &
fault=$!
run traffic >load.log 2>&1 &
load=$!
for _ in {1..400}; do
  [[ ! -f traffic.ready ]] || break
  kill -0 "$load"
  sleep 0.2
done
test -f traffic.ready
run recovery >client.log 2>&1
wait "$fault"
wait "$load"
wait "$watch"
run receipt
python3 "$lab/report.py"
touch verified
