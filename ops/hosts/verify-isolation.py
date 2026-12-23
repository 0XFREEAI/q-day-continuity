"""Combine independent laptop and VPS observations after the drill."""
import json
from pathlib import Path
from report import check, summarize, verify_receipt
from topology import assess


def read(name):
    return json.loads(Path(name+".json").read_text())


def verify(r, event, restored, proof, link):
    start, first, last, end, up = link
    check(r["fault"] == "laptop-isolation" and
          event["genesis"] == restored["genesis"] == r["genesis"], "wrong experiment")
    check(end-start >= 65000 and first == last and len(first) == len(up) == 1 and
          all(first[0]["stats64"][direction]["packets"] > 0 for direction in ("rx","tx")) and
          first[0]["ifname"] == up[0]["ifname"] == "qday0" and
          first[0]["ifindex"] == up[0]["ifindex"] and
          first[0]["operstate"] == "DOWN" and "UP" not in first[0]["flags"] and
          "UP" in up[0]["flags"], "tunnel isolation not demonstrated")
    misses = event["misses"]
    check(len(misses) == 3 and misses[0] < misses[1] < misses[2] <= event["detected"]
          and r["down"] == event["detected"] and r["restart"] == restored["restart"],
          "unexpected probe history")
    check(r["substitutionRejected"] is True and
          r["requested"] <= start <= r["down"] <= r["switched"] <= r["recover_vault"]["at"]
          < r["finalizedOffline"] <= proof["time"] < end <= r["restart"] < r["resolved"],
          "payout outside isolation")
    roots = dict(proof["roots"])
    ids = r["identities"]
    check(proof["error"] is None and proof["slot"] == r["recoverySlot"]
          and set(roots) == set(ids) and roots[ids[2]] < proof["slot"]
          < min(roots[ids[i]] for i in (0,1,3)), "wrong offline voter")


if __name__ == "__main__":
    r, t = read("recovery"), read("traffic")
    verify(r,read("standby"),read("restore"),read("offline"),
           [json.loads(line) for line in Path("link.jsonl").read_text().splitlines()])
    layout = read("placement")
    votes = read("votesUp")
    topology = assess(votes["current"]+votes["delinquent"],layout)
    check(set(layout) == set(r["identities"]) and topology["declaredHosts"] == 4
          and not votes["delinquent"], "unexpected validator placement")
    verify_receipt(r,t,read("receipt"),read("traffic-ids"))
    with Path("../v0.log").open() as log:
        check(summarize(t,r,log) == read("summary"), "inconsistent summary")
    print("Verified laptop isolation, payout, stake and reconciliation")
