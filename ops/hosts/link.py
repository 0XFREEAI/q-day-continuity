"""Two isolated Linux namespaces sharing one authenticated SSH stdio stream."""
import fcntl
import ipaddress
import os
import select
import socket
import struct
import subprocess
import sys


def configure():
    resume = sys.argv[1:] == ["primary", "--resume"]
    if [n for _, n in socket.if_nameindex()] != (["lo", "qday0"] if resume else ["lo"]):
        raise RuntimeError("Use a fresh loopback-only network namespace")
    local, remote = ("10.77.45.1", "10.77.45.2")
    if sys.argv[1] == "secondary":
        local, remote = remote, local
    elif sys.argv[1] != "primary":
        raise ValueError("Expected primary or secondary")
    fd = os.open("/dev/net/tun", os.O_RDWR)
    fcntl.ioctl(fd, 0x400454CA, struct.pack("16sH", b"qday0", 0x1001))
    if sys.argv[1:] == ["primary", "--persist"]:
        # Preserve local binding while the secondary VM and SSH stream are down.
        fcntl.ioctl(fd, 0x400454CB, 1)
    for args in (["link", "set", "lo", "up"],
                 ["addr", "add", local, "peer", remote + "/32", "dev", "qday0"],
                 ["link", "set", "qday0", "mtu", "1500", "up"]):
        if not resume or args[0] != "addr":
            subprocess.run(["ip", *args], check=True)
    if subprocess.check_output(["ip", "route", "show", "default"]):
        raise RuntimeError("Unexpected external route")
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


def allowed(packet, src, dst):
    return (20 <= len(packet) <= 1500 and packet[0] >> 4 == 4
            and packet[12:20] == src + dst and packet[9] in (1, 6, 17))


def main():
    tun, here, there = configure()
    print("Private link ready", os.getpid(), file=sys.stderr, flush=True)
    residual = b""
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
            if allowed(data, here, there):
                send(1, len(data).to_bytes(2, "big") + data)


if __name__ == "__main__":
    main()
