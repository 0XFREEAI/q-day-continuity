"""One-shot fault in the disposable test namespace only."""
import json
import os
import signal
import time
from pathlib import Path
from fabric import edges, ip, routers

for _ in range(3000):
    if Path("proof.ready").is_file():
        break
    time.sleep(.05)
else:
    raise TimeoutError("no recovery proof")
pid = int(Path("../node2.pid").read_text())
proc = Path("/proc")/str(pid)
assert (proc/"exe").resolve().name == "agave-validator"
assert (proc/"cwd").resolve() == Path("..").resolve()
assert os.stat(proc/"ns/net").st_ino == os.stat("/run/netns/qd-active").st_ino
assert b"node2" in (proc/"cmdline").read_bytes().split(b"\0")
with open("injection.json","x") as f:
    start = time.time_ns()//1000000
    for i in edges:
        ip(routers[0],"link","set","edge"+str(i),"down")
    os.kill(pid, signal.SIGKILL)
    json.dump(dict(start=start, isolated=time.time_ns()//1000000),f)
