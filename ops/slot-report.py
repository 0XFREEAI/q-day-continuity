"""Reduce Agave telemetry for a completed private run without publishing its ledger."""
import json
import re
import statistics
import sys
from pathlib import Path


def summarize(report, lines, require_retries=True):
    costs, retries = {}, {}
    for line in lines:
        if "cost_tracker_stats,is_leader=true " in line:
            match = re.search(r"bank_slot=(\d+)i block_cost=(\d+)i", line)
            if match:
                costs[int(match[1])] = int(match[2])
        if "banking_stage_scheduler_slot_counts " in line:
            match = re.search(r"num_retryable=(\d+)i .*?slot=(\d+)i", line)
            if match:
                retries[int(match[2])] = int(match[1])
    slots = range(report["startSlot"] + 1, report["endSlot"])
    rows = [[slot, costs[slot], retries.get(slot)] for slot in slots if slot in costs]
    if not rows or not any(row[2] is not None for row in rows):
        raise ValueError("Missing leader cost or scheduler telemetry")
    if require_retries and not any(row[2] for row in rows):
        raise ValueError("No scheduler retry evidence during the load window")
    return dict(measuredSlots=len(rows), missingCostSlots=len(slots)-len(rows),
                missingSchedulerSlots=sum(row[2] is None for row in rows),
                medianBlockCost=statistics.median(row[1] for row in rows),
                peakBlockCost=max(row[1] for row in rows),
                slotsWithRetries=sum(bool(row[2]) for row in rows),
                retryEvents=sum(row[2] or 0 for row in rows),
                columns=["slot", "blockCost", "retryEvents"], rows=rows)


if __name__ == "__main__":
    report = json.loads(Path(sys.argv[1]).read_text())
    with open(sys.argv[2], encoding="utf8", errors="replace") as log:
        summary = summarize(report, log)
    Path(sys.argv[3]).write_text(json.dumps(summary, indent=2) + "\n")
    print({k: v for k, v in summary.items() if k != "rows"})
