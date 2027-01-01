# Moving Braille Setu to another account or another host

The site's address is written in one place: `base` in `js/config.js`.
`build.py` and `make-offline.py` read it from there and write it into the pages, the canonical
links, the Open Graph and Twitter tags, the hreflang links, the structured data, `sitemap.xml`,
`robots.txt`, and the offline single-file page.

## What to do

1. Open `js/config.js` and change one line:

       base: "https://braillekunj.github.io/braille-setu/",

   to the new address, with the slash at the end, for example
   `https://braillesetu.example.org/` or `https://example.org/braille-setu/`.

2. Run the two build scripts from the repo folder:

       python3 build.py
       python3 make-offline.py

3. Commit and push to the new repository. If the new host serves the folder as it is (GitHub
   Pages, Netlify, Cloudflare Pages, any static host), nothing else needs changing: every
   stylesheet, script, icon, image and download inside the pages is a relative path.

4. If the repository name changes, nothing in the code changes either: the repository name only
   matters through the address in step 1.

5. After the move, submit the new `sitemap.xml` in Google Search Console and Bing Webmaster
   Tools, and add the new address to the old site as a redirect if the old one stays up. Search
   engines and old links do not follow by themselves.

## What is not in the repo

- The domain, if one is bought: that lives at the registrar.
- The search console accounts and any analytics: they are tied to the address.
- The embosser and the Windows tool do not care where the page is served from.

## Check after the move

    python3 - <<'PY'
    import re, pathlib
    for f in ("index.html", "about.html", "privacy.html", "terms.html", "sitemap.xml", "robots.txt"):
        s = pathlib.Path(f).read_text(encoding="utf-8")
        old = [m for m in re.findall(r"https?://[^\s\"'<>]+", s) if "braillekunj.github.io" in m]
        print(f, "old address left:", len(old))
    PY

Every line should print `0`.
