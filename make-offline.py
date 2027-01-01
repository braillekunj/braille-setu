#!/usr/bin/env python3
"""Write one self-contained HTML file that runs from the local disk with no network at all.

    python3 make-offline.py

Everything the page needs is inside it: the stylesheet, every script, the braille engine's wasm
and its tables, base64 where they are binary. Nothing is fetched, no font, no CDN, no image.
The only request the page can still make is the POST to the embosser on the local network,
which is the point.
"""
import base64
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "downloads" / "Braille-Setu-Offline.html"
CONFIG = ROOT / "js" / "config.js"


def site_base():
    """The one address the site lives at, read from js/config.js like build.py does."""
    m = re.search(r'base:\s*"([^"]+)"', CONFIG.read_text(encoding="utf-8"))
    if not m:
        sys.exit("make-offline.py: no base address found in js/config.js")
    base = m.group(1)
    return base if base.endswith("/") else base + "/"

# Everything the page loads at run time, besides the scripts and the stylesheet.
ASSETS = [
    "js/liblouis/liblouis-3.40.wasm",
    "js/liblouis/tables/braille-patterns.cti",
    "js/liblouis/tables/en-ueb-chardefs.uti",
    "js/liblouis/tables/en-ueb-g1.ctb",
    "js/liblouis/tables/en-ueb-g2.ctb",
    "js/liblouis/tables/en-ueb-math.ctb",
    "js/liblouis/tables/en-us-brf.dis",
    "js/liblouis/tables/latinLetterDef6Dots.uti",
    "js/liblouis/tables/latinUppercaseComp6.uti",
    "js/liblouis/tables/spaces.uti",
    "js/liblouis/tables/text_nabcc.dis",
    "js/liblouis/tables/unicode.dis",
]

SHIM = """/* Everything this page needs is inside this file. A relative request is answered from the
   table below, so nothing goes out to the network. A request to an address (the embosser, or
   the tool on 127.0.0.1) is passed through untouched: that is the only traffic there is. */
(function () {
  var FILES = __FILES__;
  var names = Object.keys(FILES);
  function match(url) {
    var u = String(url).split('?')[0].split('#')[0];
    if (/^[a-z]+:\\/\\//i.test(u)) return null;
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      if (u.length >= n.length && u.slice(-n.length) === n) return n;
    }
    return null;
  }
  function bytes(b64) {
    var bin = atob(b64), n = bin.length, a = new Uint8Array(n);
    for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  var realFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var name = match(url);
    if (!name) return realFetch.apply(window, arguments);
    var raw = bytes(FILES[name]);
    var type = /\\.wasm$/.test(name) ? 'application/wasm' : 'text/plain; charset=utf-8';
    return Promise.resolve(new Response(raw, { status: 200, headers: { 'Content-Type': type } }));
  };
})();
"""


def main():
    BASE = site_base()
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")

    scripts = re.findall(r'<script src="([^"]+)"></script>', html)
    if not scripts:
        sys.exit("make-offline.py: no scripts found in index.html")

    files = {}
    for name in ASSETS:
        path = ROOT / name
        if not path.exists():
            sys.exit("make-offline.py: missing %s" % name)
        files[name] = base64.b64encode(path.read_bytes()).decode("ascii")

    shim = SHIM.replace("__FILES__", json.dumps(files, separators=(",", ":")))

    # the stylesheet, inline
    html = html.replace('<link rel="stylesheet" href="style.css">',
                        "<style>\n%s\n</style>" % css, 1)
    # nothing here points at another file
    html = re.sub(r'\n<link rel="manifest"[^>]*>', "", html)
    html = re.sub(r'\n<link rel="canonical"[^>]*>', "", html)
    # a file on a disk has no address to be found at: the search-engine tags describe the
    # online page, so they are not carried into this one
    html = re.sub(r'\n<link rel="alternate"[^>]*>', "", html)
    html = re.sub(r'\n<meta (?:property|name)="(?:og|twitter):[^"]*"[^>]*>', "", html)
    html = re.sub(r'\n<script type="application/ld\+json">.*?</script>', "", html, flags=re.S)
    html = re.sub(r'\n<meta name="keywords"[^>]*>', "", html)
    favicon = base64.b64encode((ROOT / "icons" / "favicon.svg").read_bytes()).decode("ascii")
    html = re.sub(r'\n<link rel="icon"[^>]*>', "", html)
    html = re.sub(r'\n<link rel="apple-touch-icon"[^>]*>', "", html)
    html = html.replace("</title>",
        '</title>\n<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,%s">' % favicon, 1)

    # a single file has no other pages beside it: the navigation strip goes, and the footer
    # names the address instead of linking to pages that are not here
    html = re.sub(r'<nav class="site-nav" id="site-nav"[^>]*></nav>\n*', "", html)
    html = re.sub(r'<ul class="foot-links" id="foot-links">.*?</ul>',
        '<p id="foot-note">About, Privacy and Terms are at '
        '<span class="offline-address">%s</span></p>' % BASE.replace("https://", "").rstrip("/"), html, flags=re.S)
    # the tool's zip lives on the site; here the address is the honest pointer
    html = html.replace('href="downloads/Braille-Setu-Emboss-Windows.zip"',
                        'href="%sdownloads/Braille-Setu-Emboss-Windows.zip"' % BASE)
    # the tool's own download reads its address from data-file, so the one-file page asks the
    # site for it by its full address too
    html = html.replace('data-file="downloads/Braille-Setu-Emboss-Windows.zip"',
                        'data-file="%sdownloads/Braille-Setu-Emboss-Windows.zip"' % BASE)

    # every script inline, in the same order, with the shim first
    def inline(m):
        # the build stamps ?v= on every script URL; the file on disk has no query
        name = m.group(1).split("?")[0]
        body = (ROOT / name).read_text(encoding="utf-8")
        return "<script>\n%s\n</script>" % body
    html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    html = html.replace("<script>\n", "<script>\n" + shim + "\n", 1)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    size = OUT.stat().st_size
    print("wrote %s (%.2f MB)" % (OUT.relative_to(ROOT), size / 1048576.0))
    print("inlined %d scripts and %d engine files" % (len(scripts), len(files)))
    left = re.findall(r'(?:src|href)="(?!#|mailto:|data:)([^"]+)"', html)
    if left:
        print("still pointing at a file: %s" % ", ".join(sorted(set(left))))


if __name__ == "__main__":
    main()
