"""Offline check of recovery, finalized load and local validator telemetry."""
import json
import re
from pathlib import Path


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def summarize(traffic, recovery, lines):
    t, r = traffic, recovery
    check(t["genesis"] == r["genesis"] and t["identities"] == r["identities"]
          and len(set(t["identities"])) == 4, "different cluster")
    check(t["elapsed"] >= 90000 and sum(t["stats"].values()) == t["count"]
          and sum(t["slots"].values()) == t["stats"]["finalized"], "traffic accounting")
    slot = r["recoverySlot"]
    check(t["startSlot"] <= r["lockSlot"] <= r["before"] < slot
          <= r["paidSlot"] <= t["endSlot"], "outside traffic or outage")
    host = r.get("fault") == "secondary-vm"
    if host:
        check(t["cadence"] == "steady" and t["batchSize"] == 18 and len(t["starts"]) == 900
              and t["count"] == 16200 and not t["errors"] and max(abs(v-i*100) for i, v in enumerate(t["starts"])) < 100
              and t["start"] < r["requested"] <= r["down"] < r["finalizedOffline"]
              < t["start"] + 90000 <= r["restart"], "missed steady load or VM outage")
    check(r["lock_vault"]["node"] == 2 and r["recover_vault"]["node"] == (1 if host else 3)
          and r["down"] <= r["switched"] <= r["recover_vault"]["at"]
          <= r["restart"] < r["resolved"], "invalid failover sequence")
    check(len(r["views"]) == 4 and all(v == r["views"][0] for v in r["views"])
          and len(r["roots"]) == len(r["advanced"]) == 4
          and all(y > x > slot for x, y in zip(r["roots"], r["advanced"])), "divergent state")
    costs, retries = {}, {}
    for line in lines:
        if "cost_tracker_stats,is_leader=" in line:
            match = re.search(r"bank_slot=(\d+)i block_cost=(\d+)i", line)
            if match:
                number, cost = map(int, match.groups())
                if t["startSlot"] <= number <= t["endSlot"]:
                    costs[number] = cost
        elif "banking_stage_scheduler_slot_counts " in line:
            match = re.search(r"num_retryable=(\d+)i .*? slot=(\d+)i", line)
            if match:
                count, number = map(int, match.groups())
                if t["startSlot"] <= number <= t["endSlot"]:
                    retries[number] = count
    lower = r["before"]
    if host:
        # Only count slots at or after the payout proven finalized during VM shutdown.
        lower = slot - 1
    upper = t["endSlot"] if host else r["paidSlot"]
    offline = [s for s in costs if lower < s <= upper and t["slots"].get(str(s), 0)]
    heavy = [s for s in offline if costs[s] >= 90000000]
    check(heavy and slot in costs, "no high-cost blocks with finalized traffic during outage")
    result = dict(genesis=r["genesis"], signature=r["recover_vault"]["sig"], payoutSlot=slot,
                payoutBlockCost=costs[slot], payoutBlockLoad=t["slots"].get(str(slot), 0),
                peakBlockCost=max(costs.values()), blocksAbove90M=sum(v >= 90000000 for v in costs.values()),
                loadedOutageBlocks=len(offline), highCostOutageSlots=sorted(heavy),
                validatorZeroRetryableAttempts=sum(retries.values()),
                switchMs=r["switched"]-r["down"], reconcileMs=r["resolved"]-r["down"],
                traffic=t["stats"])
    if host:
        result.update(
            submitted=t["count"], durationMs=t["elapsed"],
            maxBatchOffsetMs=max(abs(v-i*100) for i, v in enumerate(t["starts"])),
            landedAfterEndSlot=sum(v for s, v in t["slots"].items() if int(s)>t["endSlot"]),
            shutdownRequestToConfirmationMs=r["down"]-r["requested"],
            confirmationToFinalizedObservationMs=r["finalizedOffline"]-r["down"],
            restartRequestToReconciliationMs=r["resolved"]-r["restart"])
    return result


def verify_receipt(r, t, receipt, signatures):
    check(receipt["slot"] == r["recoverySlot"] and receipt["blockhash"] == r["views"][0]["block"]
          and receipt["units"] == r["computeUnits"], "receipt mismatch")
    block = receipt["signatures"]
    check(len(block) == len(set(block)) and r["recover_vault"]["sig"] in block, "missing payout")
    ids = set(signatures)
    check(len(ids) == len(signatures) == t["count"], "duplicate or missing submissions")
    check([s for s in block if s in ids] == receipt["loads"]
          and len(receipt["loads"]) == t["slots"].get(str(receipt["slot"]), 0), "load mismatch")


if __name__ == "__main__":
    def read(name):
        return json.loads(Path(name + ".json").read_text())
    traffic, recovery = read("traffic"), read("recovery")
    if recovery.get("fault") == "secondary-vm":
        proof = read("offline")
        roots = dict(proof["roots"])
        ids = recovery["identities"]
        check(proof["slot"] == recovery["recoverySlot"] and proof["error"] is None
              and recovery["down"] < proof["time"] < recovery["restart"]
              and roots[ids[3]] < proof["slot"] < min(roots[k] for k in ids[:3])
              and len(re.findall(r"^qday452\s+Stopped\b", Path("power.log").read_text(), re.M)) == 2,
              "missing host shutdown evidence")
    verify_receipt(recovery, traffic, read("receipt"), read("traffic-ids"))
    with Path("../v0.log").open(errors="replace") as log:
        result = summarize(traffic, recovery, log)
    output = json.dumps(result, indent=2)
    Path("summary.json").write_text(output+"\n")
    print(output)
