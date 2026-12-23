"""Join each leader's Agave counters to a private failover run."""
import json
import sys
from pathlib import Path
from runpy import run_path

folder = Path(sys.argv[1])
report = json.loads((folder / "distributed.json").read_text())
summarize = run_path(str(Path(__file__).with_name("slot-report.py")))["summarize"]
metrics = []
for i in range(4):
    with (folder / f"v{i}.log").open(errors="replace") as log:
        entry = summarize(report, log, require_retries=False)
        entry["node"] = i
        metrics.append(entry)
rows = [r for m in metrics for r in m["rows"]]
if not report.get("paced") and not any(row[2] for row in rows):
    raise ValueError("No scheduler retry evidence in the high-load run")
covered = {r[0] for r in rows}
groups = report["groups"]
if sum(sum(g.values()) for g in groups.values()) != report["n"]:
    raise ValueError("Missing receipt status")
if sum(report["byLeader"].values()) != sum(g.get("finalized", 0) for g in groups.values()):
    raise ValueError("Leader counts disagree")
# Only produced slots appear in a node's cost tracker. Other leaders' slots
# and skipped slots are intentionally absent from that file.
for entry in metrics:
    entry.pop("missingCostSlots")
summary = dict(leaderSlotRecords=len(rows), distinctSlots=len(covered),
               slotsWithRetries=len({r[0] for r in rows if r[2]}),
               peakBlockCost=max(r[1] for r in rows),
               retries=sum(r[2] or 0 for r in rows))
print(summary)
(folder / "leader-metrics.json").write_text(json.dumps(dict(summary=summary, nodes=metrics), indent=2))
