"""Small deterministic regression checks. No network or keys."""
from copy import deepcopy
from pathlib import Path
import runpy
import os
from link import send, allowed, RepairLimit
from unittest.mock import patch
from report import summarize, verify_hub
from topology import assess

votes = [dict(nodePubkey=i, activatedStake=100) for i in "abcd"]
assert all(assess(votes, dict(zip("abcd", "abcd")))["aboveTwoThirdsAfterLoss"].values())
split = assess(votes, dict(a="laptop", b="Laptop", c="laptop ", d="mini"))
assert split["declaredHosts"] == 2
assert split["aboveTwoThirdsAfterLoss"] == {"laptop": False, "mini": True}
for weight in [0, 99, True, -1]:
    try:
        assess(votes[:3]+[dict(nodePubkey="d", activatedStake=weight)], dict(zip("abcd", "abcd")))
    except ValueError:
        continue
    raise AssertionError("bad stake accepted")


def stalled_link():
    reader, writer = os.pipe()
    try:
        os.set_blocking(writer, False)
        try:
            while True:
                os.write(writer, bytes(4096))
        except BlockingIOError:
            pass
        try:
            send(writer, b"x", timeout=0.01)
        except TimeoutError:
            return
        raise AssertionError("undrained transport did not time out")
    finally:
        os.close(reader)
        os.close(writer)


stalled_link()

names = ["edge1", "edge2", "edge3"]
paths = ["1-2", "1-3", "2-1", "2-3", "3-1", "3-2"]
route = dict.fromkeys(paths, "qday2")
counts = dict.fromkeys(names, 9)
detector = dict(genesis="local", misses=[2, 3, 4], detected=4, routed=5,
                verified=6, restart=12, online=13, initial=dict.fromkeys(paths,"qday1"),
                routes=route, retained=route, prior=counts, activeAfter=counts,
                baseline=counts, packets=dict.fromkeys(names,10), after=dict.fromkeys(names,20))
paid = dict(genesis="local", identities=list("abcd"), recoverySlot=100,
            recover_vault=dict(at=7), down=4, finalizedOffline=8, restart=12, resolved=14)
proof = dict(time=10, roots=list(zip("abcd",[101,101,95,101])), slot=100, error=None)
incident = dict(start=1, isolated=2)
verify_hub(paid, detector, proof, incident)
for invalid in (dict(misses=[2,4]),dict(activeAfter=dict.fromkeys(names,20)),
                dict(after=counts),dict(retained=detector["initial"]),dict(restart=7)):
    try:
        verify_hub(paid, dict(detector, **invalid), proof, incident)
    except ValueError:
        continue
    raise AssertionError(invalid)

def packet(a,b,port):
    def addr(n):
        return bytes([10,77,45,n])
    return (b"\x45"+bytes(8)+b"\x11"+bytes(2)+addr(a)+addr(b)
            +bytes(2)+port.to_bytes(2,"big")+bytes(4))

sample=packet(2,3,8207)
source, target = sample[12:16], sample[16:20]
router = bytes([10,77,45,1])
assert allowed(sample,source,router)
assert allowed(sample,router,target)
assert not allowed(packet(4,3,8207),source,router)
assert not allowed(packet(2,7,8207),source,router)
assert not allowed(packet(2,2,8207),source,router)
limit=RepairLimit()
with patch("link.time.monotonic", return_value=1):
    assert sum(limit.accept(sample) for _ in range(20))==12
    assert limit.accept(packet(2,3,8007))
    assert limit.accept(packet(2,3,18909))
with patch("link.time.monotonic", return_value=2):
    assert limit.accept(sample)

cluster = dict(genesis="fixture", identities=list("abcd"))
traffic = dict(**cluster, startSlot=1, endSlot=80, elapsed=90000, count=1,
               stats=dict(finalized=1), slots={"6": 1})
record = dict(**cluster, lockSlot=2, before=3, recoverySlot=6, paidSlot=7,
              lock_vault=dict(node=2), recover_vault=dict(node=3, at=11, sig="x"),
              down=8, switched=10, restart=12, resolved=18, views=["ok"]*4,
              roots=[10]*4, advanced=[11]*4)
lines = ["cost_tracker_stats,is_leader=false bank_slot=6i block_cost=92000000i",
         "banking_stage_scheduler_slot_counts num_retryable=2i num_finished=88i slot=6i"]
assert summarize(traffic, record, lines)["validatorZeroRetryableAttempts"] == 2
for change in (dict(genesis="other"), dict(before=7), dict(advanced=[10]*4),
               dict(views=["fork"]+["ok"]*3), dict(restart=10), dict(paidSlot=99),
               dict(recover_vault=dict(node=2, at=11, sig="x"))):
    sample = deepcopy(record)
    sample.update(change)
    try:
        summarize(traffic, sample, lines)
    except ValueError:
        continue
    raise AssertionError(change)
try:
    summarize(traffic, record, [])
except ValueError:
    pass
else:
    raise AssertionError("missing telemetry accepted")

steady = dict(traffic, cadence="steady", starts=list(range(0, 90000, 100)), batchSize=18,
              start=1, count=16200, errors=0, stats=dict(finalized=16200), slots={"6": 16200})
host = dict(record, fault="secondary-vm", requested=5, finalizedOffline=15,
            restart=91000, resolved=120000, recover_vault=dict(node=1, at=11, sig="x"))
assert summarize(steady, host, lines)["payoutSlot"] == 6
for case in (dict(errors=1), dict(starts=[0]*900), dict(batchSize=20), dict(cadence="burst")):
    try:
        summarize(dict(steady, **case), host, lines)
    except ValueError:
        continue
    raise AssertionError("invalid steady traffic accepted")

verify = runpy.run_path(str(Path(__file__).with_name("verify-isolation.py")))["verify"]
isolated = dict(host, fault="laptop-isolation", substitutionRejected=True)
event = dict(genesis="fixture", detected=8, misses=[6,7,8])
restored = dict(genesis="fixture", restart=91000)
proof = dict(time=18, error=None, slot=6, roots=list(zip("abcd", [7,7,3,7])))
down = dict(ifname="qday0", ifindex=3, flags=[], operstate="DOWN",
            stats64=dict(rx=dict(packets=1), tx=dict(packets=1)))
link = [6, [down], [deepcopy(down)], 65006, [dict(down,flags=["UP"])]]
verify(isolated,event,restored,proof,link)
changed = deepcopy(link)
changed[2][0]["stats64"]["rx"]["packets"] += 1
for history, offline in [(changed, proof), (link,dict(proof,time=66000)),
                         (link,dict(proof,roots=list(zip("abcd",[7,3,7,7]))))]:
    try:
        verify(isolated,event,restored,offline,history)
    except ValueError:
        continue
    raise AssertionError("unproven laptop isolation accepted")
