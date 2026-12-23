"""Verify the payout from the CI validator's own finalized history."""
import json
import hashlib
import time
import urllib.request


def rpc(method, *params):
    request = urllib.request.Request("http://10.77.45.3:18909",
        json.dumps(dict(jsonrpc="2.0",id=1,method=method,params=params)).encode(),
        {"Content-Type":"application/json"})
    with urllib.request.urlopen(request,timeout=5) as response:
        return json.load(response)["result"]


identity = rpc("getIdentity")["identity"]
genesis = rpc("getGenesisHash")
print("Local voter",identity,"genesis",genesis,flush=True)
for _ in range(240):
    try:
        with urllib.request.urlopen("http://10.77.45.1:19977/result.json",timeout=3) as response:
            report = json.load(response)
        break
    except OSError:
        time.sleep(5)
else:
    raise TimeoutError("missing integration result")
assert report["genesis"] == genesis and report["identities"][1] == identity
sig = report["recover_vault"]["sig"]
tx = rpc("getTransaction",sig,{"commitment":"finalized","maxSupportedTransactionVersion":0})
assert tx["meta"]["err"] is None and tx["slot"] == report["recoverySlot"]
keys = tx["transaction"]["message"]["accountKeys"]
assert report["lock_vault"]["keys"][1] not in keys
assert "8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn" in keys
i = keys.index(report["recover_vault"]["keys"][1])
assert i < tx["transaction"]["message"]["header"]["numRequiredSignatures"]
assert tx["meta"]["postBalances"][i]-tx["meta"]["preBalances"][i] == 1000000
# History can omit program logs. Check the actual Anchor instruction.
program = keys.index("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn")
ix, = [item for item in tx["transaction"]["message"]["instructions"]
       if item["programIdIndex"] == program]
assert [keys[k] for k in ix["accounts"]] == report["recover_vault"]["keys"]
alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
value = int.from_bytes(hashlib.sha256(b"global:recover_vault").digest()[:8], "big")
encoded = ""
while value:
    value, digit = divmod(value,58)
    encoded = alphabet[digit]+encoded
assert ix["data"] == encoded and tx["transaction"]["signatures"][0] == sig
assert len(report["views"]) == 4
print("Verified private payout at slot",tx["slot"],sig)
