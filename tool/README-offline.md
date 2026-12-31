# Offline copy: prepared, not tested

`Braille-Setu-Emboss-Windows-with-offline-UNTESTED.zip` is the Windows tool with the page that
needs no internet added to it. It has not been run on Windows by whoever prepared it. The
self-test has not been run on this build.

## What is different from the shipped tool

Two additions, and nothing else:

- `Braille Setu Emboss/Braille-Setu-Offline.html` — the whole page in one file, built by
  `make-offline.py` from the same sources as the site.
- `Braille Setu Emboss/5 Open the offline copy.cmd` — opens that file.

`1 Set up`, `2 Start`, `3 Stop`, `4 Self test`, the `.vbs` and `braille-setu-emboss.ps1` are
byte-for-byte what shipped (`1 Set up … .cmd` sha256
`c65fa4f8f3b294f59add3c0c4c23e602a4a530b0b211d9fcb700a79e685976d5`).

## One thing still has to change in the tool, or the offline page cannot print through it

The bridge in `braille-setu-emboss.ps1` allows exactly one origin:

    $script:AllowedOrigin = 'https://braillekunj.github.io'

A page opened from the disk has no origin: the browser sends `Origin: null`. Today the bridge
refuses that, so the offline page's Print through the tool will fail even though the request
arrives. Two small changes fix it. Neither has been applied or tested here.

1. Near the top, after `$script:AllowedOrigin = …`, add:

        # The page can also be opened straight from the disk as one file. A file:// page has no
        # usable origin: the browser sends "null". That is the only second origin allowed.
        $script:OfflineOrigin = 'null'

2. Where the request is checked (the line `if ($origin -ne $allowed) {`), allow that second
   origin as well:

        if ($origin -ne $allowed -and $origin -ne $script:OfflineOrigin) {

3. The reply header has to echo the origin that was actually used, not always the site one, or
   the browser throws the reply away and the page reports a failure even though the sheet was
   sent. In the function that builds `Access-Control-Allow-Origin`, use the request's own origin
   when it is the offline one.

Trade-off to accept knowingly: allowing `null` also allows any other page opened from a disk to
post braille to the bridge on this machine. The bridge still listens on loopback only, still
accepts one path, and still takes braille bytes only.

## How to test it

1. Unzip somewhere new, open the folder.
2. Run `4 Self test.cmd`. It must still end with its usual all-pass line (22 of 22). Tell us
   that last line.
3. Run `1 Set up …` once, then `2 Start …`.
4. Run `5 Open the offline copy.cmd`. The page opens from the disk.
5. Type a few words, Translate, Print, Print. If step 3 above has not been applied, this is
   expected to fail with the tool and is not a fault in the page: the Wi-Fi route works from the
   same file (proven), and the tool route needs that origin change.
