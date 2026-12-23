#!/usr/bin/env bash
# Build a disposable Agave 4.5.2 ledger offline. No live wallets or remote RPCs.
set -euo pipefail
umask 077
test ! -e node0
test "$(ip -o link show | wc -l)" -eq 1
test -d /sys/class/net/lo
programs=$(realpath "$1")
vault=$(realpath "$2")
load=$(realpath "$3")
echo "07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b  $vault" | sha256sum -c -
echo "35df81bdbca877f8043f1fa45bbe0cf5c465634316682f43a5b493129de3e6f7  $load" | sha256sum -c -
args=()
for i in {0..3}; do
  for k in id vote stake; do
    solana-keygen new --silent --no-bip39-passphrase -o "$k$i.json"
  done
  args+=(--bootstrap-validator "id$i.json" "vote$i.json" "stake$i.json"
         --bootstrap-validator-bls-pubkey "$(solana-keygen bls-pubkey "id$i.json")")
done
solana-keygen new --silent --no-bip39-passphrase -o faucet.json
add(){
  args+=(--upgradeable-program "$1" BPFLoaderUpgradeab1e11111111111111111111111 "$programs/$2.so" none)
}
add AddressLookupTab1e1111111111111111111111111 core_bpf_address_lookup_table-3.0.0
add Config1111111111111111111111111111111111111 core_bpf_config-3.0.0
add Feature111111111111111111111111111111111111 core_bpf_feature_gate-0.0.1
add Stake11111111111111111111111111111111111111 core_bpf_stake-5.1.0
add TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb spl_token_2022-10.0.0
add TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA spl_p_token-1.0.0
solana-genesis --ledger node0 --cluster-type development --hashes-per-tick sleep \
  --slots-per-epoch 8192 --bootstrap-validator-stake-lamports 1000000000000 \
  --bootstrap-validator-lamports 100000000000 --faucet-pubkey faucet.json \
  --faucet-lamports 10000000000000 "${args[@]}" \
  --bpf-program HKNVMQ85RvZbXxZhKoCzrJ7oTJpEsndzrbQCsDX3bmuq BPFLoader2111111111111111111111111111111111 "$load" \
  --bpf-program 8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn BPFLoader2111111111111111111111111111111111 "$vault" > genesis.log
for i in {1..3}; do cp -a node0 "node$i"; done
sha256sum node0/genesis.bin
