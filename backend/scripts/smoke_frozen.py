"""Smoke-test the frozen ContextViz backend binary.

Usage: python smoke_frozen.py <path-to-binary>

Launches the binary the way the desktop app does (`--print-port --no-browser`),
waits for the `PORT=` handshake, then asserts:
  * /api/health returns 200,
  * tiktoken loaded from the bundled cache (NOT the divisor fallback),
  * the SPA is served at /.

Exits non-zero on any failure so CI fails before a bad binary is released.
"""

import json
import subprocess
import sys
import time
import urllib.request


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: smoke_frozen.py <binary>", file=sys.stderr)
        return 2
    binary = sys.argv[1]

    proc = subprocess.Popen(
        [binary, "--print-port", "--no-browser"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )

    port = None
    try:
        # Read until we see the PORT handshake (or the process dies).
        deadline = time.time() + 30
        while time.time() < deadline:
            line = proc.stdout.readline()
            if not line:
                if proc.poll() is not None:
                    print("binary exited before printing PORT", file=sys.stderr)
                    return 1
                continue
            print("backend:", line.rstrip())
            stripped = line.strip()
            if stripped.startswith("PORT="):
                port = int(stripped[len("PORT="):])
                break
        if port is None:
            print("no PORT handshake within timeout", file=sys.stderr)
            return 1

        base = f"http://127.0.0.1:{port}"

        # Wait for health to come up.
        health = None
        for _ in range(60):
            try:
                with urllib.request.urlopen(f"{base}/api/health", timeout=1) as resp:
                    health = json.load(resp)
                    break
            except Exception:
                time.sleep(0.25)
        if health is None:
            print("health never responded", file=sys.stderr)
            return 1
        print("health:", health)

        if health.get("status") != "ok":
            print("health status not ok", file=sys.stderr)
            return 1
        if health.get("tiktoken") is not True:
            print("tiktoken NOT active — bundled cache/hidden-imports missing", file=sys.stderr)
            return 1

        # SPA served at root.
        with urllib.request.urlopen(f"{base}/", timeout=2) as resp:
            if resp.status != 200:
                print(f"root returned {resp.status}", file=sys.stderr)
                return 1

        print("smoke test passed")
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
