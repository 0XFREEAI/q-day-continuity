"""Out-of-band lab supervisor. Polls RPCs, never reads the fault trigger."""
import json
import subprocess
import time
from pathlib import Path
from fabric import addr, counters, edges, paths, routers, switch, restore_primary


def now():
    return time.time_ns() // 1000000


def probe(i, timeout):
    port = [0, 18899, 18929, 18909, 18919][i]
    try:
        body = subprocess.check_output([
            "ip", "netns", "exec", edges[1], "curl", "-sf", "--max-time", str(timeout),
            "-H", "Content-Type: application/json", "--data",
            '{"jsonrpc":"2.0","id":1,"method":"getGenesisHash"}',
            f"http://{addr(i)}:{port}"], timeout=timeout+1)
        return json.loads(body).get("result") == genesis
    except (ValueError, subprocess.SubprocessError):
        return False


def publish(name):
    out = Path(name + ".tmp")
    out.write_text(json.dumps(event, indent=2))
    out.replace(name)


genesis = next(s.split()[-1] for s in Path("../genesis.log").read_text().splitlines()
               if s.startswith("Genesis hash:"))
assert not Path("watch.ready").exists()
assert set(paths().values()) == {"qday1"}
assert all(probe(i, 6) for i in (1, 2, 3, 4))
event = dict(genesis=genesis, armed=now(), initial=paths(), baseline=counters(1))
publish("watch.ready")
misses = []
while now()-event["armed"] < 300000:
    if probe(4, .28):
        misses.clear()
    elif probe(1, .4):
        misses.append(now())
        if len(misses) == 3:
            break
    else:
        misses.clear()
    time.sleep(.12)
else:
    raise TimeoutError("no outage observed")

event.update(misses=misses, detected=misses[-1], prior=counters(0))
switch(1)
event.update(routed=now(), routes=paths())
assert set(event["routes"].values()) == {"qday2"}
publish("standby.json")
for _ in range(10):
    if probe(3, 3) and probe(2, 3):
        break
else:
    raise RuntimeError("standby RPCs did not recover")
event.update(verified=now(), packets=counters(1))
publish("reachable.json")
# Hold down the failed primary. Never start a duplicate identity or fail back.
time.sleep(65)
if probe(4, .5) or subprocess.check_output(["ip","netns","pids",routers[0]]).strip():
    raise RuntimeError("primary still running, refusing a second voter")
event.update(restart=now(), after=counters(1), activeAfter=counters(0))
publish("restore.json")
restore_primary()
with open("restart.log","w") as log:
    command = ["ip","netns","exec",routers[0],"bash",
               str(Path(__file__).with_name("nodes.sh").resolve()),"active"]
    p = subprocess.Popen(command, cwd="..", stdout=log, stderr=subprocess.STDOUT)
    for _ in range(360):
        if p.poll() is not None:
            raise RuntimeError("restart failed")
        if probe(4, .5):
            event.update(online=now(), retained=paths())
            publish("online.json")
            break
        time.sleep(.5)
    else:
        raise TimeoutError("RPC did not rejoin")
    p.wait()
