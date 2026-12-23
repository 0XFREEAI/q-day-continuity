"""Check operator-provided failure domains against actual validator stake."""
import json
import sys
from pathlib import Path


def assess(votes, layout):
    if len(layout) != 4 or len(votes) != 4:
        raise ValueError("expected four voting identities")
    weights = {v["nodePubkey"]: v["activatedStake"] for v in votes}
    if (len(weights) != 4 or set(layout) != set(weights) or
            any(type(n) is not int or n <= 0 for n in weights.values())):
        raise ValueError("missing, duplicate or inactive identity")
    if len(set(weights.values())) != 1:
        raise ValueError("unequal stake")
    groups = {}
    for identity, host in layout.items():
        if not isinstance(host, str) or not host.strip():
            raise ValueError("missing host")
        key = host.strip().casefold()
        groups[key] = groups.get(key, 0) + weights[identity]
    total = sum(weights.values())
    return dict(stakePerValidator=next(iter(weights.values())), total=total,
                declaredHosts=len(groups), stakeByHost=groups,
                aboveTwoThirdsAfterLoss={k: 3*(total-v) > 2*total for k, v in groups.items()})


if __name__ == "__main__":
    # Labels must describe independent machines, never guest names or IPs.
    data, mapping = (json.loads(Path(name).read_text()) for name in sys.argv[1:])
    result = assess(data["current"] + data["delinquent"], mapping)
    print(json.dumps(result, indent=2))
    if result["declaredHosts"] != 4:
        sys.exit(2)
