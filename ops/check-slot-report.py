from pathlib import Path
from runpy import run_path
from unittest import TestCase

summarize = run_path(str(Path(__file__).with_name("slot-report.py")))["summarize"]
case = TestCase()
report = {"startSlot": 0, "endSlot": 2}
cost = "cost_tracker_stats,is_leader=true bank_slot=1i block_cost=100i"
zero = "banking_stage_scheduler_slot_counts num_retryable=0i other=1i slot=1i"
case.assertRaises(ValueError, summarize, report, [cost], False)
case.assertRaises(ValueError, summarize, report, [cost, zero])
case.assertEqual(summarize(report, [cost, zero], False)["retryEvents"], 0)
print("Missing telemetry and zero retries distinguished")
