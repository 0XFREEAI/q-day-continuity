#!/usr/bin/env bash
# From the repo root using the pinned Linux CLI and an already built load fixture.
set -euo pipefail
umask 077
load=$(realpath "${1:?provide private_load.so built for SBPF v0}")
echo "056553a80f2c58a2362aa8a66c4dc882deed16030042d1e681d956dedd49a7cb  $load" | sha256sum -c -
agave-validator --version | grep -F '2.3.13'
root=$PWD
dir=$(mktemp -d)
echo "Private ledger directory $dir"
unshare -n bash -eu -s -- "$dir" "$root" "$load" <<'INNER'
cd "$1"
bash "$2/ops/multi-start.sh" "$3" > run.log 2>&1 &
manager=$!
trap 'touch stop; wait "$manager" || true' EXIT
for attempt in {1..120}; do
  kill -0 "$manager"
  ready=0
  for port in 18899 18909 18919 18929; do
    slot=$(timeout 3 solana -u "http://127.0.0.1:$port" slot --commitment finalized 2>/dev/null || echo 0)
    if [[ "$slot" =~ ^[0-9]+$ ]] && ((slot>10)); then ready=$((ready+1)); fi
  done
  if ((ready==4)); then break; fi
  sleep 1
done
test "$ready" = 4
PRIVATE_GENESIS=$(solana -u http://127.0.0.1:18899 genesis-hash)
export PRIVATE_GENESIS
timeout 300 node "$2/ops/validator-load.mjs" --multi "${QDAY_LOAD_MODE:-}" > measured.log 2>&1
timeout 60 node "$2/ops/reconcile-multi.mjs"
python3 "$2/ops/multi-report.py" .
INNER
