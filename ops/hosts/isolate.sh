#!/usr/bin/env bash
set -euo pipefail
net(){ ip -n qdfour "$@"; }
net -4 addr show qday0 | grep -q 'inet 10.77.45.4/32'
test "$(net -o link show | wc -l)" -eq 2
test -z "$(net route show default)"
restore(){
  net link set qday0 up
  net route replace 10.77.45.0/29 dev qday0
}
for i in {1..900}; do
  if ip netns exec qdfour curl -fs --max-time 1 http://10.77.45.1:19977/cut >/dev/null; then
    trap restore EXIT
    net link set qday0 down
    date +%s%3N
    net -j -s link show qday0
    sleep 65
    net -j -s link show qday0
    date +%s%3N
    restore
    trap - EXIT
    net -j link show qday0
    exit 0
  fi
  sleep .2
done
exit 1
