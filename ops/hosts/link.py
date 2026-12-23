"""Two isolated Linux namespaces sharing one authenticated SSH stdio stream."""
import fcntl
import ipaddress
import os
import select
import socket
import struct
import subprocess
import sys
import time


def configure(index=0):
    dev = "qday" + str(index)
    resume = sys.argv[1:] == ["primary", "--resume"]
    names = {n for _, n in socket.if_nameindex()}
    edge = sys.argv[1:] in (["primary","--mac-edge"],["primary","--vps-edge"])
    if edge:
        if names != {"lo","qday1","qday2"}:
            raise RuntimeError("Expected isolated dual-router edge")
        index = int(sys.argv[-1] == "--vps-edge")
    elif index:
        if names - {"lo", "qday0", "qday1", "qday2"} or dev in names:
            raise RuntimeError("Unexpected router interface")
    elif names != ({"lo", "qday0"} if resume else {"lo"}) and not (
            resume and names == {"lo", "qday0", "qday1", "qday2"}):
        raise RuntimeError("Use a fresh loopback-only network namespace")
    local, remote = ("10.77.45.1", "10.77.45." + str(2+index))
    if sys.argv[1] == "secondary":
        local, remote = remote, local
        dev = "qday0"
        if names != {"lo"}:
            raise RuntimeError("Peer must be isolated")
    elif sys.argv[1] != "primary":
        raise ValueError("Expected primary or secondary")
    fd = os.open("/dev/net/tun", os.O_RDWR)
    fcntl.ioctl(fd, 0x400454CA, struct.pack("16sH", dev.encode(), 0x1001))
    if sys.argv[1:] == ["primary", "--persist"]:
        # Preserve local binding while the secondary VM and SSH stream are down.
        fcntl.ioctl(fd, 0x400454CB, 1)
    for args in (["link", "set", "lo", "up"],
                 ["addr", "add", "10.77.60.1" if edge else local, "peer", remote + "/32", "dev", dev],
                 ["link", "set", dev, "mtu", "1500", "up"]):
        if not resume or args[0] != "addr":
            subprocess.run(["ip", *args], check=True)
    if subprocess.check_output(["ip", "route", "show", "default"]):
        raise RuntimeError("Unexpected external route")
    if sys.argv[1] == "secondary":
        subprocess.run(["ip","route","add","10.77.45.0/29","dev",dev],check=True)
    return fd, ipaddress.ip_address(local).packed, ipaddress.ip_address(remote).packed


def send(fd, data, timeout=15):
    while data:
        # A terminated guest may leave its SSH wrapper blocked on a full pipe.
        if not select.select([], [fd], [], timeout)[1]:
            raise TimeoutError("Private link stopped draining")
        n = os.write(fd, data)
        if n <= 0:
            raise EOFError()
        data = data[n:]


hub = b"\x0a\x4d\x2d\x01"
peers = {hub[:3]+bytes([i]) for i in range(1,5)}


def allowed(packet, src, dst):
    return (20 <= len(packet) <= 1500 and packet[0] >> 4 == 4
            and packet[12:16] in peers and packet[16:20] in peers
            and packet[12:16] != packet[16:20]
            and (src == hub or packet[12:16] == src)
            and (dst == hub or packet[16:20] == dst)
            and packet[9] in (1, 6, 17))


class RepairLimit:
    """Bound the returning node's repair requests before SSH queues them."""
    def __init__(self):
        self.buckets = {}

    def accept(self, packet):
        if packet[9] != 17 or len(packet) < 28 or packet[0] != 0x45:
            return True
        port = int.from_bytes(packet[22:24], "big")
        if port not in (8007, 8207, 8407):
            return True
        now = time.monotonic()
        then, tokens = self.buckets.get(port, (now, 12))
        tokens = min(12, tokens + (now-then)*360)
        accepted = tokens >= 1
        self.buckets[port] = (now, tokens-int(accepted))
        return accepted


def main():
    tun, here, there = configure({"--peer1":1,"--peer2":2}.get(sys.argv[-1],0))
    print("Private link ready", os.getpid(), file=sys.stderr, flush=True)
    residual = b""
    limiter = RepairLimit() if sys.argv[1:] == ["secondary", "--returning"] else None
    while True:
        active, _, _ = select.select([tun, 0], [], [])
        if 0 in active:
            chunk = os.read(0, 65536)
            if not chunk:
                return
            residual += chunk
            while len(residual) >= 2:
                size = int.from_bytes(residual[:2], "big")
                if not 20 <= size <= 1500:
                    raise ValueError("Invalid frame")
                if len(residual) < size + 2:
                    break
                data, residual = residual[2:2+size], residual[2+size:]
                if allowed(data, there, here):
                    send(tun, data)
        if tun in active:
            data = os.read(tun, 65536)
            if allowed(data, here, there) and (not limiter or limiter.accept(data)):
                send(1, len(data).to_bytes(2, "big") + data)


if __name__ == "__main__":
    main()
