#!/usr/bin/env bash
# Run in the primary's isolated network namespace after VM shutdown only.
set -euo pipefail
umask 077
[[ "$1" =~ ^r[0-9]+$ && -f "$1/vm.off" && -f "$1/offline.json" ]]
expected=2
if [[ ${LAB_ROUTED:-0} == 1 ]]; then expected=4; fi
[[ -z "$(ip route show default)" && $(ip -o link show | wc -l) == "$expected" ]]
ip -4 -o addr show qday0 | grep -F 'inet 10.77.45.1 peer 10.77.45.2/32'
case "$2" in
  start)
    for i in 0 1 2; do
      addr=1
      if [[ ${LAB_ROUTED:-0} == 1 && $i != 0 ]]; then addr=$((i+2)); fi
      grep -Fq "serve_repair: UdpSocket { addr: 10.77.45.$addr:$((8007+i*200))," "v$i.log"
    done
    tc qdisc add dev qday0 ingress
    touch "$1/repair.active"
    for p in 8007 8207 8407; do
      tc filter add dev qday0 parent ffff: protocol ip pref "$p" u32 \
        match ip protocol 17 0xff match ip dport "$p" 0xffff \
        police rate 800kbit burst 6k drop flowid :1
    done
    ;;
  stop)
    [[ -f "$1/repair.active" ]]
    tc -s filter show dev qday0 parent ffff: > "$1/repair.txt"
    tc qdisc del dev qday0 ingress
    mv "$1/repair.active" "$1/repair.closed"
    ;;
  *) exit 2;;
esac
