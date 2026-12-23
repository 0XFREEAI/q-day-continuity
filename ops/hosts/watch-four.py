"""RPC-only outage detector for the disposable WireGuard lab."""
import json
import os
import time
import urllib.request
from pathlib import Path

genesis = os.environ["PRIVATE_GENESIS"]
urls = ["http://10.77.45.%d:%d" % (host,18899+10*i)
        for i,host in enumerate((1,3,4,2))]


def healthy(i):
    request = urllib.request.Request(urls[i],
        b'{"jsonrpc":"2.0","id":1,"method":"getGenesisHash"}',
        {"Content-Type":"application/json"})
    try:
        with urllib.request.urlopen(request,timeout=1) as response:
            return json.load(response)["result"] == genesis
    except OSError:
        return False


def record(name, **fields):
    tmp = Path(name+".tmp")
    tmp.write_text(json.dumps(dict(genesis=genesis, **fields)))
    tmp.replace(name)


if not all(map(healthy, range(4))):
    raise RuntimeError("cluster not ready")
record("watch.ready")
misses = []
down = False
for _ in range(900):
    if healthy(2):
        if down:
            record("restore.json", restart=time.time_ns()//1000000)
            break
        misses.clear()
    else:
        misses.append(time.time_ns()//1000000)
        if len(misses) == 3 and all(map(healthy, (0,1,3))):
            record("standby.json", detected=time.time_ns()//1000000, misses=misses)
            down = True
    time.sleep(.3)
else:
    raise TimeoutError("missing outage or restoration")
