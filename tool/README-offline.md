# The offline copy, inside the tool

`downloads/Braille-Setu-Emboss-Windows.zip` is the tool with the page that needs no internet
added to it. Run "4 Self test.cmd" once on Windows before handing it to anyone: it has not been
run on this build.

## What is in the zip

- The four numbered `.cmd` files, the `.vbs` and `braille-setu-emboss.ps1`, with `1`-`4` and the
  `.vbs` byte-identical to the build that shipped before this one.
- `Braille-Setu-Offline.html` — the whole page in one file, built by `make-offline.py` from the
  same sources as the site.
- `5 Open the offline copy.cmd` — opens that file.

## The bridge change, in plain words

The bridge used to accept exactly one origin, `https://braillekunj.github.io`, and refuse
everything else. A page opened from the disk has no origin at all: the browser sends `null`.
So the bridge now accepts `null` as a second origin, and the reply echoes the origin the request
actually used, so the browser keeps the answer instead of throwing it away.

What that costs: any page opened from a disk can now post braille to the bridge on this machine.
The bridge still listens on loopback only, still takes one path, and still accepts braille bytes
only.

## How to test

1. Unzip somewhere new, open the folder.
2. Run `4 Self test.cmd`. It must still end with its usual all-pass line (22 of 22). That line is
   the thing to tell us.
3. Run `1 Set up …` once, then `2 Start …`.
4. Run `5 Open the offline copy.cmd`. Type a few words, Translate, Print, Print. With the tool
   running, that prints through the bridge; with the tool stopped, the same page still prints
   over Wi-Fi when an embosser address is saved.
