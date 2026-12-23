"""Reproduce SDK manifest patches from checksum-verified Apache-2.0 crates."""
import hashlib
import io
import re
import tarfile
import urllib.request
import json
from pathlib import Path

for pin, digest in json.loads(Path("tools/upstream.json").read_text()).items():
    name = pin.rsplit("-", 1)[0]
    cached = next(Path.home().glob(".cargo/registry/cache/index.crates.io-*/"+pin+".crate"), None)
    data = cached.read_bytes() if cached else urllib.request.urlopen(
        f"https://static.crates.io/crates/{name}/{pin}.crate", timeout=60).read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(pin)
    archive = tarfile.open(fileobj=io.BytesIO(data))
    for member in archive:
        path = Path(member.name).relative_to(pin)
        if not member.isfile() or path.parts[0] not in ("src","Cargo.toml","tests","LICENSE","NOTICE"):
            continue
        if ".." in path.parts:
            raise ValueError(path)
        dst = Path("vendor") / name / path
        dst.parent.mkdir(parents=True, exist_ok=True)
        raw = archive.extractfile(member).read()
        if path.name == "Cargo.toml":
            text = raw.decode()
            if name in ("solana-pubkey","solana-curve25519"):
                text = text.replace('version = "4.1.3"', 'version = "=5.1.0"')
            else:
                text = re.sub(r'\[dependencies.bincode\]\nversion = "[^"]+"',
                    '[dependencies.bincode]\npackage = "qday-wire"\npath = "../../crates/wire"', text)
            raw = ("# Modified by 0xFree. Dependency changes in tools/vendor.py.\n"+text).encode()
        dst.write_bytes(raw)
