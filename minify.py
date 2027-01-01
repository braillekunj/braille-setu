#!/usr/bin/env python3
"""Write the scripts the site actually serves.

    python3 minify.py

Each file in js/ is copied to js/min/ with its comments gone, its local names shortened and its
dead branches dropped, by terser. The pages load js/min/, so what a visitor downloads is not the
readable source. The readable source stays in js/ for the next change: the two are not the same
file, and editing js/min/ by hand is pointless because the next build overwrites it.

If terser is not installed the build does not fail: the readable file is copied instead, so the
site keeps working and the only thing lost is the minification. Install it once with

    npm install -g terser        (or)        npx --yes terser --version
"""
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "js"
OUT = SRC / "min"
# js/liblouis is the braille engine and its tables: wasm and data, not our code.
SKIP_DIRS = {"liblouis", "min"}


def terser():
    for name in ("terser",):
        found = shutil.which(name)
        if found:
            return [found]
    local = pathlib.Path("/tmp/terser/node_modules/.bin/terser")
    if local.exists():
        return [str(local)]
    return None


def strip_maps(text):
    return re.sub(r"\n?//# sourceMappingURL=\S+\s*$", "", text)


def main():
    tool = terser()
    OUT.mkdir(exist_ok=True)
    written, copied = [], []
    for path in sorted(SRC.glob("*.js")):
        if path.parent.name in SKIP_DIRS:
            continue
        target = OUT / path.name
        if tool:
            proc = subprocess.run(
                tool + [str(path), "--compress", "--mangle", "--comments", "false"],
                capture_output=True, text=True)
            if proc.returncode != 0 or not proc.stdout.strip():
                print("minify.py: terser failed on %s, copying it as it is: %s"
                      % (path.name, proc.stderr.strip()[:200]))
                target.write_text(strip_maps(path.read_text(encoding="utf-8")), encoding="utf-8")
                copied.append(path.name)
                continue
            target.write_text(strip_maps(proc.stdout), encoding="utf-8")
            written.append((path.name, path.stat().st_size, target.stat().st_size))
        else:
            target.write_text(strip_maps(path.read_text(encoding="utf-8")), encoding="utf-8")
            copied.append(path.name)
    for name, before, after in written:
        print("minified %-16s %6d -> %6d bytes" % (name, before, after))
    if copied:
        print("not minified (no terser found): %s" % ", ".join(copied))
        print("install terser and run again for the minified build")
    return 0


if __name__ == "__main__":
    sys.exit(main())
