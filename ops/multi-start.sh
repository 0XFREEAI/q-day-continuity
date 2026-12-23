#!/usr/bin/env bash
# Run only in a fresh Linux network namespace with a private empty working directory.
set -euo pipefail
umask 077
test "$(ip -o link show | wc -l)" -eq 1
test -e /sys/class/net/lo
ip link set lo up
test ! -e node0
ulimit -n 1048576
export SOLANA_RAYON_THREADS=2 RAYON_NUM_THREADS=2 TOKIO_WORKER_THREADS=2
export RUST_LOG=info
load=$(realpath "$1")
args=()
for i in {0..3}; do
  for k in id vote stake; do
    solana-keygen new --silent --no-bip39-passphrase -o "$k$i.json"
  done
  args+=(--bootstrap-validator "id$i.json" "vote$i.json" "stake$i.json")
done
solana-keygen new --silent --no-bip39-passphrase -o faucet.json
solana-genesis --ledger node0 --cluster-type development --hashes-per-tick sleep \
  --slots-per-epoch 8192 --bootstrap-validator-stake-lamports 1000000000000 \
  --bootstrap-validator-lamports 100000000000 --faucet-pubkey faucet.json \
  --faucet-lamports 10000000000000 "${args[@]}" \
  --bpf-program HKNVMQ85RvZbXxZhKoCzrJ7oTJpEsndzrbQCsDX3bmuq BPFLoader2111111111111111111111111111111111 "$load" >genesis.log
for i in {1..3}; do cp -a node0 "node$i"; done
pids=()
cleanup(){
  for p in "${pids[@]}"; do kill -TERM "$p" 2>/dev/null || true; done
  wait || true
}
trap cleanup EXIT
echo $$ > manager
solana-faucet --keypair faucet.json > faucet.log 2>&1 &
pids+=($!)
launch(){
  local i=$1
  local port=$((8000+200*i))
  local extra=()
  if ((i)); then extra+=(--entrypoint 127.0.0.1:8001); fi
  agave-validator --ledger "node$i" --identity "id$i.json" --vote-account "vote$i.json" \
    --bind-address 127.0.0.1 --gossip-host 127.0.0.1 --gossip-port "$((port+1))" \
    --dynamic-port-range "$port-$((port+150))" --rpc-port "$((18899+i*10))" \
    --rpc-bind-address 127.0.0.1 --rpc-faucet-address 127.0.0.1:9900 --full-rpc-api \
    --allow-private-addr --no-genesis-fetch --no-snapshot-fetch --no-poh-speed-test \
    --no-os-network-limits-test --no-wait-for-vote-to-start-leader --no-port-check \
    --enable-rpc-transaction-history --no-incremental-snapshots --snapshot-interval-slots 500 \
    --log - "${extra[@]}" >> "v$i.log" 2>&1 &
  pids+=($!)
  echo $! > "pid$i"
}
launch 0
sleep 2
for i in {1..3}; do launch "$i"; done
while [[ ! -e stop ]]; do
  if [[ -f pause3 ]]; then
    kill -TERM "${pids[4]}"
    wait "${pids[4]}" || true
    unset 'pids[4]'
    mv pause3 offline3
  fi
  if [[ -f restart3 && -f offline3 ]]; then
    launch 3
    mv restart3 rejoining3
  fi
  sleep 0.25
done
