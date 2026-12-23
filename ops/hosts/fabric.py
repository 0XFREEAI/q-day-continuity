"""Private lab only. Two independent kernel routing tables and three edges."""
import json
import subprocess
import sys

edges = {1: "qday452", 2: "qd-mac", 3: "qd-vps"}
routers = ["qd-active", "qd-standby"]


def ip(ns, *args):
    return subprocess.check_output(["ip", "-n", ns, *args], text=True)


def addr(i):
    return "10.77.45." + str(i)


def setup():
    for ns in [*edges.values(), *routers]:
        subprocess.run(["ip", "netns", "add", ns], check=True)
        ip(ns, "link", "set", "lo", "up")
        if ns != edges[1]:
            subprocess.run(["ip", "netns", "exec", ns, "sysctl", "-qw",
                            "net.ipv4.ip_forward=1", "net.ipv4.conf.all.rp_filter=0",
                            "net.ipv4.conf.default.rp_filter=0"], check=True)
    for ns, n in [(edges[1], 1), (routers[0], 4)]:
        ip(ns, "link", "add", "qday0", "type", "dummy")
        ip(ns, "addr", "add", addr(n)+"/32", "dev", "qday0")
        ip(ns, "link", "set", "qday0", "up")
    for r, router in enumerate(routers):
        for n, edge in edges.items():
            dev, port = "qday"+str(r+1), "edge"+str(n)
            ip(router, "link", "add", port, "type", "veth", "peer", "name", dev, "netns", edge)
            for ns, name, offset in [(router,port,1),(edge,dev,2)]:
                ip(ns, "addr", "add", f"10.77.{50+r}.{4*n+offset}/30", "dev", name)
                ip(ns, "link", "set", name, "up")
            ip(router, "route", "add", addr(n), "via", f"10.77.{50+r}.{4*n+2}",
               *(["src", addr(4)] if r == 0 else []))
    switch(0)


def switch(r):
    for n, edge in edges.items():
        if ip(edge, "route", "show", "default"):
            raise RuntimeError("external route")
        for dest in range(1,5):
            if dest == n or (dest == 4 and r == 1):
                continue
            ip(edge, "route", "replace", addr(dest), "via", f"10.77.{50+r}.{4*n+1}",
               "dev", f"qday{r+1}", *(["src", addr(1)] if n == 1 else []))


def restore_primary():
    for n in edges:
        ip(routers[0], "link", "set", "edge"+str(n), "up")
        # Linux removes static routes when their device goes down.
        ip(routers[0], "route", "replace", addr(n), "via", f"10.77.50.{4*n+2}", "src", addr(4))


def paths():
    return {f"{n}-{dest}": json.loads(ip(edge, "-j", "route", "get", addr(dest)))[0]["dev"]
            for n, edge in edges.items() for dest in edges if n != dest}


def counters(r):
    return {i["ifname"]: i["stats64"]["rx"]["packets"] for i in
            json.loads(ip(routers[r], "-j", "-s", "link")) if i["ifname"].startswith("edge")}


if __name__ == "__main__":
    if sys.argv[1:] != ["setup"]:
        sys.exit("expected setup")
    setup()
    print(paths())
