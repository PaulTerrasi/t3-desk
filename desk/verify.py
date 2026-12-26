#!/usr/bin/env python3
"""Offline T3 Desk release verification. Never executes or selects the frontend."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import stat
import subprocess
import tempfile

PIN = "SHA256:FkRrMtlBy6svL3kNntluK6B+3H6oH1S4H2zip3I3C18"
VERSION = r"[0-9]+\.[0-9]+\.[0-9]+-nightly\.[0-9]{8}\.[0-9]+"
APP = Path("/Applications/T3 Code (Nightly).app")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def installed(app):
    with (app / "Contents/Info.plist").open("rb") as f:
        info = plistlib.load(f)
    require(info["CFBundleIdentifier"] == "com.t3tools.t3code", "Wrong application")
    version = info["CFBundleShortVersionString"]
    require(re.fullmatch(VERSION, version), "Nightly required")
    return version


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate manifest field")
    return obj


def digest(path):
    with path.open("rb") as f:
        h = hashlib.sha256()
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
        return h.hexdigest()


def regular(p):
    st = p.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, "Expected a regular unlinked file")


def inventory(root):
    require(stat.S_ISDIR(root.lstat().st_mode), "Expected directory")
    files = {}
    seen = set()

    def walk(folder):
        entries = list(folder.iterdir())
        require(entries, "Empty directory")
        for p in entries:
            rel = p.relative_to(root).as_posix()
            require(re.fullmatch(r"[a-zA-Z0-9_.-]+", p.name), "Unsafe filename")
            require(rel.lower() not in seen, "Ambiguous path")
            seen.add(rel.lower())
            if stat.S_ISDIR(p.lstat().st_mode):
                walk(p)
            else:
                regular(p)
                require(not rel.lower().endswith(".map"), "Source map found")
                files[rel] = digest(p)

    walk(root)
    require({"index.html", ".vite/manifest.json"} <= files.keys(), "Missing entry point")
    return files


def verify(root, version, source, key=Path(__file__).with_name("release.pub")):
    require(re.fullmatch(VERSION, version), "Invalid Nightly version")
    require(re.fullmatch("[0-9a-f]{40}", source), "Supply the reviewed source commit")
    require(stat.S_ISDIR(root.lstat().st_mode), "Unexpected release directory")
    require({p.name for p in root.iterdir()} == {"manifest.json", "manifest.json.sig", "web"},
            "Unexpected release contents")
    manifest, sig = root / "manifest.json", root / "manifest.json.sig"
    regular(manifest)
    regular(sig)
    require(manifest.stat().st_size <= 8_000_000 and sig.stat().st_size < 4096, "Oversized metadata")
    data = manifest.read_bytes()
    ssh = "/usr/bin/ssh-keygen"
    with tempfile.TemporaryDirectory() as tmp:
        allowed = Path(tmp) / "allowed"
        pub = key.read_text("ascii").split()
        require(pub[0] == "ssh-ed25519", "Unexpected signing algorithm")
        line = " ".join(pub[:2])
        local_key = Path(tmp) / "pin.pub"
        local_key.write_text(line + "\n")
        fingerprint = subprocess.check_output([ssh, "-lf", local_key, "-E", "sha256"], text=True)
        require(fingerprint.split()[1] == PIN, "Untrusted signing key")
        allowed.write_text("desk " + line + "\n")
        subprocess.run([ssh, "-Y", "verify", "-f", allowed, "-I", "desk",
                        "-n", "t3-desk-release", "-s", sig], input=data,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, check=True)
    doc = json.loads(data, object_pairs_hook=unique)
    require(doc["schema"] == 1 and doc["channel"] == "nightly", "Unsupported channel or format")
    require(doc["tag"] == "v" + version and doc["version"] == version, "Wrong desktop release")
    require(doc["source"] == source, "Unexpected source commit")
    require(doc["files"] == inventory(root / "web"), "Asset set or digest mismatch")
    return hashlib.sha256(data).hexdigest()


def recover(candidates, version, failed):
    """Newest first. Supply only independently approved (directory, commit) pairs."""
    for root, commit in candidates:
        try:
            release = verify(root, version, commit)
        except (ValueError, OSError, KeyError, IndexError, TypeError, subprocess.SubprocessError):
            continue
        if release not in failed:
            return root / "web"
    return None  # Use the bundled frontend.


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path)
    parser.add_argument("--source", required=True, help="independently approved 40-digit commit")
    parser.add_argument("--app", type=Path, default=APP)
    args = parser.parse_args()
    try:
        version = installed(args.app)
        release_id = verify(args.release, version, args.source)
        print("Verified", version, release_id)
    except (ValueError, OSError, KeyError, TypeError, IndexError, subprocess.SubprocessError) as error:
        raise SystemExit(f"Rejected ({type(error).__name__}). Keep the bundled frontend.")
