#!/usr/bin/env bash
# From the repository root, after installing dependencies and building the two SBF files.
set -euo pipefail
umask 077
vault=$(realpath "${1:?expected devnet vault ELF path}")
load=$(realpath "${2:?expected local compute fixture path}")
printf '%s  %s\n' 07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b "$vault" | sha256sum -c -
printf '%s  %s\n' 35df81bdbca877f8043f1fa45bbe0cf5c465634316682f43a5b493129de3e6f7 "$load" | sha256sum -c -
root=$PWD
work=$(mktemp -d)
echo "Private run directory $work"
# Only the inner process enters the new network namespace.
unshare --net bash -euo pipefail -s -- "$root" "$work" "$vault" "$load" <<'INNER'
root=$1
cd "$2"
ip link set lo up
test "$(ip -o link show | wc -l)" -eq 1
solana-test-validator --bind-address 127.0.0.1 --rpc-port 18899 --ledger measured \
  --bpf-program HKNVMQ85RvZbXxZhKoCzrJ7oTJpEsndzrbQCsDX3bmuq "$4" \
  --bpf-program 8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn "$3" >startup.log 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for i in {1..60}; do
  kill -0 "$pid"
  if solana -u http://127.0.0.1:18899 genesis-hash >genesis.txt 2>/dev/null; then break; fi
  sleep 1
done
test -s genesis.txt
export PRIVATE_GENESIS="$(cat genesis.txt)"
cd "$root"
{ time timeout 150 node validator/pq.mjs --extended; } >"$2/control.log" 2>&1
cd "$2"
timeout 360 node "$root/ops/validator-load.mjs" --run >pressure.log 2>&1
timeout 90 node "$root/ops/check-load.mjs"
python3 "$root/ops/slot-report.py" report.json measured/validator.log slots.json
INNER
