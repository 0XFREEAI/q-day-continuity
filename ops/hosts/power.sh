#!/usr/bin/env bash
# Run outside the namespace from the primary ledger. Arguments are the
# fresh run name and pinned SSH command including its destination.
set -euo pipefail
umask 077
run=$1
shift
[[ "$run" =~ ^r[0-9]+$ && ! -e "$run" && -e node0/genesis.bin ]]
remote(){ "$@" </dev/null; }
remote "$@" 'colima list' | grep -Eq '^qday452[[:space:]]+Running'
touch "$run.armed"
wait_for(){
  for ((i=0;i<$2;i++)); do
    if [[ -f $run/$1 ]]; then return; fi
    sleep 0.2
  done
  return 1
}
wait_for stop.request 900
date -u
remote "$@" 'colima stop --profile qday452 && colima list' > "$run/power.log"
grep -Eq '^qday452[[:space:]]+Stopped' "$run/power.log"
date -u
touch "$run/vm.off"
wait_for restart.request 800
remote "$@" 'colima list' >> "$run/power.log"
[[ $(grep -Ec '^qday452[[:space:]]+Stopped' "$run/power.log") == 2 ]]
date -u
remote "$@" 'colima start --profile qday452 --activate=false && colima ssh -p qday452 -- sudo ip netns add qday452'
date -u
touch "$run/vm.started"
