#!/usr/bin/env bash
# Launch in an isolated two-peer network namespace only.
set -euo pipefail
umask 077
ulimit -n 1048576
export SOLANA_RAYON_THREADS=2 RAYON_NUM_THREADS=2 TOKIO_WORKER_THREADS=2
export RUST_LOG=info
host=10.77.45.1
interfaces=2
faucet=127.0.0.1
case "$1" in
  active) indexes=(2); host=10.77.45.4; interfaces=5; faucet=10.77.45.1;;
  single) indexes=(0);;
  hub) indexes=(0); interfaces=4;;
  peer1) indexes=(1); host=10.77.45.3; faucet=10.77.45.1;;
  peer2) indexes=(2); host=10.77.45.4; faucet=10.77.45.1;;
  primary) indexes=(0 1 2);;
  secondary) host=10.77.45.2; indexes=(3);;
  *) exit 2;;
esac
test -z "$(ip route show default)"
test "$(ip -o link show | wc -l)" -eq "$interfaces"
ip -4 -o addr show qday0 | grep -E "inet ${host//./\\.}(/32| )"
agave-validator --version | grep -F '4.5.2'
declare -A jobs
finish(){
  for p in "${jobs[@]}"; do kill -TERM "$p" 2>/dev/null || true; done
  wait || true
}
trap finish EXIT
if [[ $1 == primary || $1 == hub || $1 == single ]]; then
  solana-faucet --keypair faucet.json > faucet.log 2>&1 &
  jobs[faucet]=$!
fi
launch(){
  local i=$1 p=$((8000+200*$1))
  local extra=()
  if ((i)); then extra+=(--entrypoint 10.77.45.1:8001); fi
  if ((i!=3)); then extra+=(--rpc-faucet-address "$faucet:9900"); fi
  agave-validator --ledger "node$i" --identity "id$i.json" --vote-account "vote$i.json" \
    --bind-address "$host" --gossip-port "$((p+1))" \
    --dynamic-port-range "$p-$((p+150))" --rpc-port "$((18899+i*10))" \
    --rpc-bind-address "$host" --full-rpc-api --no-xdp \
    --allow-private-addr --no-genesis-fetch --no-snapshot-fetch --no-poh-speed-test \
    --no-os-network-limits-test --no-wait-for-vote-to-start-leader --no-port-check \
    --enable-rpc-transaction-history --no-incremental-snapshots --snapshot-interval-slots 500 \
    --log - "${extra[@]}" >> "v$i.log" 2>&1 &
  jobs[$i]=$!
  if [[ $1 == 2 ]]; then echo "${jobs[$i]}" > node2.pid; fi
}
for i in "${indexes[@]}"; do
  launch "$i"
  if ((i==0)); then sleep 1; fi
done
while [[ ! -e stop ]]; do
  for p in "${jobs[@]}"; do
    kill -0 "$p" || { echo "A managed process exited" >&2; exit 1; }
  done
  for i in "${indexes[@]}"; do
    if [[ -f pause$i && -n ${jobs[$i]:-} ]]; then
      kill -TERM "${jobs[$i]}"
      wait "${jobs[$i]}" || true
      unset 'jobs[$i]'
      mv "pause$i" "offline$i"
    fi
    if [[ -f restart$i && -f offline$i && -z ${jobs[$i]:-} ]]; then
      launch "$i"
      mv "restart$i" "rejoining$i"
      mv "offline$i" "previous$i"
    fi
  done
  sleep 0.2
done
