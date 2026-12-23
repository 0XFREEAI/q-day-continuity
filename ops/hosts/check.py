"""Small deterministic regression checks. No network or keys."""
from copy import deepcopy
import os
from link import send
from report import summarize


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
