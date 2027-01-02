#!/usr/bin/env python3
"""Write the parts of the site that depend on the name and the address.

One edit in one place. js/config.js holds the site name (both languages) and the address the
site lives at; this script writes every place those appear: the head of each page (title,
description, canonical, Open Graph, Twitter card, structured data), the manifest, robots.txt
and sitemap.xml.

    python3 build.py

Run it after changing the name or the address in js/config.js, then commit what it wrote.
Nothing else in the site hardcodes either one.
"""
import datetime
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
CONFIG = ROOT / "js" / "config.js"
HEAD_START, HEAD_END = "<!-- build:head -->", "<!-- /build:head -->"
BODY_START, BODY_END = "<!-- build:body -->", "<!-- /build:body -->"
TODAY = datetime.date.today().isoformat()
# Every build stamps a new version onto the js and css URLs. GitHub Pages serves those files
# with a ten minute cache, so without a new URL a deploy can look absent long after it shipped;
# with one, the browser has never seen the URL and asks for the file.
STAMP = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M%S")

# The home description doubles as the manifest description.
HOME_DESC = ("Turn Hindi text into Bharati Braille 2.1 and English into UEB Grade 1 or Grade 2, "
             "then download a .brf file for your embosser. Free, no account, everything runs in "
             "your browser.")
HOME_DESC_HI = ("हिंदी टेक्स्ट को भारती ब्रेल 2.1 में और अंग्रेज़ी टेक्स्ट को UEB ग्रेड 1 या ग्रेड 2 "
                "में बदलिए, और एम्बॉसर के लिए .brf फ़ाइल डाउनलोड कीजिए। मुफ़्त, बिना खाता, सब कुछ आपके ही "
                "ब्राउज़र में।")

PAGES = [
    dict(
        file="index.html", page="home", shell=False, schema="app",
        title_en="{site} — Hindi and English text to braille, with a .brf for your embosser",
        title_hi="{site} — हिंदी और अंग्रेज़ी टेक्स्ट से ब्रेल, एम्बॉसर के लिए .brf",
        desc_en=HOME_DESC, desc_hi=HOME_DESC_HI,
        og_alt="{site}: Hindi and English text to braille, with a .brf file for your embosser",
        keywords=("braille translator, Hindi braille, Bharati Braille 2.1, UEB Grade 1, UEB Grade 2, "
                  "BRF file, .brf download, braille embosser, braille printing, text to braille, "
                  "Braille Setu, Accessible Tantra, ब्रेल सेतु, हिंदी ब्रेल, ब्रेल ट्रांसलेटर, "
                  "ब्रेल फ़ाइल, एम्बॉसर, नेत्रहीन, दृष्टिबाधित"),
    ),
    dict(
        file="about.html", page="about", shell=True, schema="about",
        title_en="{site} — About: what it is, who it is for, and who makes it",
        title_hi="{site} — परिचय: यह क्या है, किसके लिए है, और इसे कौन बनाता है",
        desc_en=("What {site} is, who it is for, why it was made, what it can do, and who makes it. "
                 "Hindi to Bharati Braille 2.1 and English to UEB, in the browser."),
        desc_hi=("{site} क्या है, किसके लिए है, क्यों बना, क्या कर सकता है, और इसे कौन बनाता है। "
                 "हिंदी से भारती ब्रेल 2.1 और अंग्रेज़ी से UEB, ब्राउज़र में।"),
        og_alt="{site}: about the braille tool and who makes it",
        keywords=("Braille Setu about, who makes Braille Setu, Accessible Tantra, Sumit Mahto, "
                  "free braille tool, ब्रेल सेतु परिचय, ब्रेल टूल"),
    ),
    dict(
        file="file.html", page="file", shell=False, schema="page",
        title_en="{site} — a Word, Excel, CSV, EPUB or text file into braille",
        title_hi="{site} — Word, Excel, CSV, EPUB या टेक्स्ट फ़ाइल से ब्रेल",
        desc_en=("Open a Word, Excel, CSV, EPUB or text file and read it as braille, with a table inside "
                 "a document set as a braille table where it stands."),
        desc_hi=("Word, Excel, CSV, EPUB या टेक्स्ट फ़ाइल खोलिए और ब्रेल में पढ़िए; दस्तावेज़ के अंदर की "
                 "तालिका अपनी जगह ब्रेल तालिका बनती है।"),
        og_alt="{site}: a file into braille",
        keywords=("braille from Word, braille from Excel, braille from CSV, braille from EPUB, Word से ब्रेल"),
    ),
    dict(
        file="brf.html", page="brf", shell=False, schema="page",
        title_en="{site} — a .brf file back into text",
        title_hi="{site} — .brf फ़ाइल से वापस टेक्स्ट",
        desc_en="Read a .brf braille file back as ordinary text, on a phone or a computer, with no braille software.",
        desc_hi=".brf ब्रेल फ़ाइल को वापस सादे टेक्स्ट में पढ़िए, फ़ोन या कंप्यूटर पर, बिना ब्रेल सॉफ़्टवेयर।",
        og_alt="{site}: BRF back to text",
        keywords=("brf to text, read brf file, ब्रेल फ़ाइल पढ़िए, brf से टेक्स्ट"),
    ),
    dict(
        file="tactile.html", page="tactile", shell=False, schema="page",
        title_en="{site} — tactile pages: your own photo, or a ready picture",
        title_hi="{site} — टैक्टाइल पेज: अपनी फोटो, या तैयार चित्र",
        desc_en=("A photo or a drawing turned into a page for the fingers, or a ready picture from the "
                 "shelf: square, triangle, circle, grid, clock, ruler."),
        desc_hi=("फोटो या ड्रॉइंग को उँगलियों के लिए पेज बनाइए, या तैयार चित्रों में से चुनिए: वर्ग, "
                 "त्रिभुज, वृत्त, ग्रिड, घड़ी, रूलर।"),
        og_alt="{site}: tactile pages",
        keywords=("tactile graphics, tactile diagram, braille picture, टैक्टाइल चित्र, ब्रेल चित्र"),
    ),
    dict(
        file="drawings.html", page="drawings", shell=False, schema="page",
        title_en="{site} — drawings for the fingers: maths, geometry and the map",
        title_hi="{site} — उँगलियों के लिए आकृतियाँ: गणित, ज्यामिति और नक़्शा",
        desc_en=("A number line, a bar chart, axes, a pie chart, a histogram, a triangle, an angle, a "
                 "circle, Pythagoras, and the map of India, drawn to size."),
        desc_hi=("संख्या-रेखा, दंड-चित्र, अक्ष, पाई-चार्ट, हिस्टोग्राम, त्रिभुज, कोण, वृत्त, पाइथागोरस "
                 "और भारत का नक़्शा, नाप के साथ।"),
        og_alt="{site}: drawings",
        keywords=("tactile maths, tactile geometry, tactile map India, गणित ब्रेल, ज्यामिति, नक़्शा"),
    ),
    dict(
        file="book.html", page="book", shell=False, schema="page",
        title_en="{site} — a book: chapters, contents and page numbers",
        title_hi="{site} — किताब: अध्याय, विषय-सूची और पेज नंबर",
        desc_en=("Several chapters into one braille file, with a contents page and page numbers that can "
                 "follow the print book's pages."),
        desc_hi=("कई अध्याय एक ब्रेल फ़ाइल में, विषय-सूची के साथ, और पेज नंबर छपाई की किताब के पेजों से मिलते हुए।"),
        og_alt="{site}: a book in braille",
        keywords=("braille book, braille contents page, print page numbers braille, ब्रेल किताब"),
    ),
    dict(
        file="print.html", page="print", shell=False, schema="page",
        title_en="{site} — printing to an embosser",
        title_hi="{site} — एम्बॉसर पर छपाई",
        desc_en="Where the embosser's address is set, what the embosser needs, and how printing works on a phone.",
        desc_hi="एम्बॉसर का पता कहाँ सेट होता है, एम्बॉसर को क्या चाहिए, और फ़ोन पर छपाई कैसे होती है।",
        og_alt="{site}: printing",
        keywords=("braille embosser printing, embosser address, एम्बॉसर छपाई, ब्रेल प्रिंट"),
    ),
    dict(
        file="guide.html", page="guide", shell=True, schema="page",
        title_en="{site} — User guide: every part, step by step",
        title_hi="{site} — यूज़र गाइड: हर हिस्सा, कदम-दर-कदम",
        desc_en=("How to use every part of {site}: text to braille, Word, Excel and EPUB files, "
                 "tactile pages, BRF back to text, tables, maps, pictures, maths, geometry, books "
                 "and the app."),
        desc_hi=("{site} का हर हिस्सा कैसे चलाएँ: टेक्स्ट से ब्रेल, Word, Excel और EPUB फ़ाइलें, "
                 "टैक्टाइल पेज, BRF से टेक्स्ट, तालिका, नक़्शा, चित्र, गणित, ज्यामिति, किताब और ऐप।"),
        og_alt="{site}: the user guide",
        keywords=("Braille Setu guide, how to make braille, braille from Word, tactile graphics "
                  "guide, ब्रेल सेतु गाइड, ब्रेल कैसे बनाएँ"),
    ),
    dict(
        file="shortcuts.html", page="shortcuts", shell=True, schema="page",
        title_en="{site} — Shortcuts: every key in one place",
        title_hi="{site} — शॉर्टकट: हर कुंजी एक जगह",
        desc_en=("Every keyboard shortcut in {site} and in the Windows app, in one place, readable "
                 "from the keyboard."),
        desc_hi=("{site} और Windows ऐप के सारे कीबोर्ड शॉर्टकट एक जगह, कीबोर्ड से पढ़ने लायक।"),
        og_alt="{site}: keyboard shortcuts",
        keywords=("Braille Setu shortcuts, keyboard shortcuts braille, Alt T translate, "
                  "ब्रेल सेतु शॉर्टकट, कीबोर्ड शॉर्टकट"),
    ),
    dict(
        file="privacy.html", page="privacy", shell=True, schema="page",
        title_en="{site} — Privacy",
        title_hi="{site} — प्राइवेसी",
        desc_en=("How {site} handles your text: it stays in your browser, with no account, "
                 "no cookies and no tracking."),
        desc_hi=("आपका टेक्स्ट {site} पर कैसे रहता है: ब्राउज़र में ही, बिना अकाउंट, बिना कुकी, "
                 "बिना tracking।"),
        og_alt="{site}: your text stays in your browser",
        keywords=("Braille Setu privacy, no tracking, no cookies, works offline, text stays in the "
                  "browser, ब्रेल सेतु प्राइवेसी, ब्राउज़र में ही"),
    ),
    dict(
        file="account.html", page="account", shell=True, schema="page", hidden=True,
        title_en="{site} — Account",
        title_hi="{site} — खाता",
        desc_en=("Sign in to {site}, make an account, or reset a password. The account is not "
                 "open yet; the forms are here and will work the day it opens."),
        desc_hi=("{site} में साइन इन कीजिए, नया खाता बनाइए, या पासवर्ड रीसेट कीजिए। खाता अभी "
                 "चालू नहीं हुआ है; फ़ॉर्म यहीं हैं और चालू होते ही काम करेंगे।"),
        og_alt="{site}: account",
        keywords=("Braille Setu account, sign in, ब्रेल सेतु खाता, साइन इन"),
    ),
    dict(
        file="terms.html", page="terms", shell=True, schema="page",
        title_en="{site} — Terms",
        title_hi="{site} — शर्तें",
        desc_en=("The terms for using {site}: free, provided as it is, and checked by you "
                 "before you emboss."),
        desc_hi="{site} के शर्त: मुफ़्त, जैसा है वैसा, और छापने से पहले आपकी अपनी जाँच।",
        og_alt="{site}: terms of use",
        keywords=("Braille Setu terms, free braille tool, provided as is, ब्रेल सेतु शर्तें"),
    ),
]


def read_portal():
    src = CONFIG.read_text(encoding="utf-8")
    m = re.search(r'name:\s*\{\s*hi:\s*"([^"]+)"\s*,\s*en:\s*"([^"]+)"\s*\}', src)
    if not m:
        sys.exit("build.py: no name { hi, en } found in js/config.js")
    name_hi, name_en = m.group(1), m.group(2)
    b = re.search(r'base:\s*"([^"]+)"', src)
    if not b:
        sys.exit("build.py: no base address found in js/config.js")
    base = b.group(1)
    if not base.endswith("/"):
        base += "/"
    t = re.search(r'tagline:\s*\{\s*hi:\s*"([^"]+)"\s*,\s*en:\s*"([^"]+)"\s*\}', src)
    tagline_hi, tagline_en = (t.group(1), t.group(2)) if t else ("", "")
    return name_en, name_hi, base, tagline_en, tagline_hi


def url_for(page, base):
    return base if page["file"] == "index.html" else base + page["file"]


ORG_ID = "https://accesstantra.com/#organization"


def org_node(base):
    return {
        "@type": "Organization",
        "@id": ORG_ID,
        "name": "Accessible Tantra",
        "url": "https://accesstantra.com",
        "logo": {
            "@type": "ImageObject",
            "url": base + "icons/icon-512.png",
            "width": 512,
            "height": 512,
        },
        "founder": {"@type": "Person", "name": "Sumit Mahto"},
        "sameAs": [
            "https://www.youtube.com/@accessibletantra",
            "https://www.instagram.com/accessibletantra/",
        ],
    }


def schema_for(page, name_en, name_hi, base):
    url = url_for(page, base)
    desc = page["desc_en"].replace("{site}", name_en)
    site = {
        "@type": "WebSite",
        "@id": base + "#website",
        "url": base,
        "name": name_en,
        "alternateName": name_hi,
        "inLanguage": ["hi", "en"],
    }
    if page["schema"] == "app":
        app = {
            "@type": "WebApplication",
            "@id": base + "#app",
            "name": name_en,
            "alternateName": name_hi,
            "url": url,
            "description": desc,
            "applicationCategory": "EducationalApplication",
            "operatingSystem": "Any device with a web browser",
            "browserRequirements": "Requires JavaScript",
            "isAccessibleForFree": True,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "INR"},
            "inLanguage": ["hi", "en"],
            "image": base + "icons/og.png",
            "author": {"@type": "Person", "name": "Sumit Mahto"},
            "publisher": {"@id": ORG_ID},
            "isPartOf": {"@id": base + "#website"},
        }
        return {"@context": "https://schema.org", "@graph": [site, org_node(base), app]}
    page_type = "AboutPage" if page["schema"] == "about" else "WebPage"
    node = {
        "@type": page_type,
        "@id": url + "#page",
        "url": url,
        "name": page["title_en"].replace("{site}", name_en),
        "description": desc,
        "inLanguage": ["en", "hi"],
        "isPartOf": {"@id": base + "#website"},
    }
    if page["schema"] == "about":
        node["about"] = {"@id": base + "#app"}
    return {"@context": "https://schema.org", "@graph": [site, org_node(base), node]}


def head_for(page, name_en, name_hi, base):
    url = url_for(page, base)
    title = page["title_en"].replace("{site}", name_en)
    desc = page["desc_en"].replace("{site}", name_en)
    alt = page["og_alt"].replace("{site}", name_en)
    og_image = base + "icons/og.png"
    ld = json.dumps(schema_for(page, name_en, name_hi, base), ensure_ascii=False,
                    separators=(",", ":"))
    lines = [
        HEAD_START,
        "<!-- Written by build.py from js/config.js. Do not edit this block by hand. -->",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>%s</title>" % title,
        '<meta name="description" content="%s">' % desc,
        '<meta name="keywords" content="%s">' % page["keywords"],
        '<link rel="canonical" href="%s">' % url,
        '<link rel="alternate" hreflang="en" href="%s">' % url,
        '<link rel="alternate" hreflang="hi" href="%s?lang=hi">' % url,
        '<link rel="alternate" hreflang="x-default" href="%s">' % url,
        '<link rel="icon" href="icons/favicon.svg" type="image/svg+xml">',
        '<link rel="icon" href="icons/icon-192.png" sizes="192x192" type="image/png">',
        '<link rel="apple-touch-icon" href="icons/icon-192.png">',
        '<link rel="manifest" href="manifest.webmanifest">',
        '<meta name="theme-color" content="#3a2bbd">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="%s">' % name_en,
        '<meta property="og:locale" content="en_IN">',
        '<meta property="og:locale:alternate" content="hi_IN">',
        '<meta property="og:title" content="%s">' % title,
        '<meta property="og:description" content="%s">' % desc,
        '<meta property="og:url" content="%s">' % url,
        '<meta property="og:image" content="%s">' % og_image,
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="%s">' % alt,
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="%s">' % title,
        '<meta name="twitter:description" content="%s">' % desc,
        '<meta name="twitter:image" content="%s">' % og_image,
        '<meta name="twitter:image:alt" content="%s">' % alt,
        '<script type="application/ld+json">%s</script>' % ld,
        '<link rel="stylesheet" href="style.css">',
        HEAD_END,
    ]
    return "\n".join(lines)


def body_for(page):
    if not page["shell"]:
        return "\n".join([BODY_START, '<body data-page="%s">' % page["page"], BODY_END])
    attrs = [
        '<body data-shell="1" data-page="%s"' % page["page"],
        ' data-title-en="%s"' % page["title_en"],
        ' data-title-hi="%s"' % page["title_hi"],
        ' data-desc-en="%s"' % page["desc_en"],
        ' data-desc-hi="%s">' % page["desc_hi"],
    ]
    return "\n".join([BODY_START, "".join(attrs), BODY_END])


def replace_between(text, start, end, new, path):
    pattern = re.compile(r"(?s)%s.*?%s" % (re.escape(start), re.escape(end)))
    if not pattern.search(text):
        sys.exit("build.py: %s has no %s ... %s block" % (path.name, start, end))
    return pattern.sub(lambda m: new, text, count=1)


def stamp_assets(text):
    """Put the build's version on every js and css URL, and point the scripts at js/min/, the
    minified copies minify.py writes. The readable source in js/ is not what a visitor gets."""
    def one(m):
        attr, path = m.group(1), m.group(2)
        if path.startswith("js/") and path.endswith(".js") and not path.startswith("js/min/"):
            path = "js/min/" + path.split("/")[-1]
        return '%s="%s?v=%s"' % (attr, path, STAMP)
    return re.sub(r'(src|href)="((?:js/(?:min/)?[A-Za-z0-9_.-]+\.js)|style\.css)(?:\?v=[^"]*)?"', one, text)


def fill_static(text, name_en, tagline_en):
    """The name and the tagline are still written into the page itself, in English, so the text
    is there before any script runs and for a reader with no JavaScript. js/site.js and
    js/app.js replace them on a language change, from the same source."""
    text = re.sub(r'(<span[^>]*data-site-name[^>]*>)[^<]*(</span>)',
                  lambda m: m.group(1) + name_en + m.group(2), text)
    text = re.sub(r'(<p class="tagline" id="tagline"[^>]*>)[^<]*(</p>)',
                  lambda m: m.group(1) + tagline_en + m.group(2), text)
    return text


KEEP_COMMENTS = ("build:head", "/build:head", "build:body", "/build:body")


def strip_comments(text):
    """Nothing in the shipped page explains how the page works: every HTML comment goes except
    the four build markers, which are how build.py finds the blocks it writes."""
    def keep(m):
        body = m.group(0)
        return body if any(k in body for k in KEEP_COMMENTS) else ""
    text = re.sub(r"<!--.*?-->", keep, text, flags=re.S)
    return re.sub(r"\n{3,}", "\n\n", text)


def strip_css_comments():
    path = ROOT / "style.css"
    css = path.read_text(encoding="utf-8")
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\n{3,}", "\n\n", css)
    path.write_text(css, encoding="utf-8")


def write_pages(name_en, name_hi, base, tagline_en):
    written = []
    for page in PAGES:
        path = ROOT / page["file"]
        text = path.read_text(encoding="utf-8")
        text = replace_between(text, HEAD_START, HEAD_END, head_for(page, name_en, name_hi, base), path)
        text = replace_between(text, BODY_START, BODY_END, body_for(page), path)
        text = fill_static(text, name_en, tagline_en)
        text = stamp_assets(text)
        text = strip_comments(text)
        path.write_text(text, encoding="utf-8")
        written.append(page["file"])
    return written


def write_tool_zip():
    """The Windows tool is one file; the zip is built from it so the download can never be an
    older copy than the source."""
    import zipfile
    src = ROOT / "tool" / "Braille Setu Emboss.cmd"
    out = ROOT / "downloads" / "Braille-Setu-Emboss-Windows.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(src, "Braille Setu Emboss.cmd")
    return ["downloads/Braille-Setu-Emboss-Windows.zip"]


def write_manifest(name_en):
    manifest = {
        "name": name_en,
        "short_name": name_en,
        "description": HOME_DESC,
        "lang": "en",
        "dir": "ltr",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "orientation": "any",
        "background_color": "#fbf8f1",
        "theme_color": "#3a2bbd",
        "categories": ["education", "productivity", "utilities"],
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512-maskable.png", "sizes": "512x512", "type": "image/png",
             "purpose": "maskable"},
        ],
    }
    (ROOT / "manifest.webmanifest").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return "manifest.webmanifest"


def write_robots_and_sitemap(base):
    (ROOT / "robots.txt").write_text(
        "User-agent: *\nAllow: /\n\nSitemap: %ssitemap.xml\n" % base, encoding="utf-8")
    urls = []
    for page in PAGES:
        if page.get("hidden"):
            continue
        priority = "1.0" if page["file"] == "index.html" else "0.6"
        urls.append("  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n"
                    "    <priority>%s</priority>\n  </url>" % (url_for(page, base), TODAY, priority))
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls) + "\n</urlset>\n", encoding="utf-8")
    return ["robots.txt", "sitemap.xml"]


def check_no_stray_name(name_en, name_hi):
    """The name may appear only inside a page's generated head block; in the body it comes from
    data-site-name spans filled by js/site.js. The one exception is the Windows program's own
    name ("<site name> Emboss Settings"), which is a fixed product name, not the site name.
    Report anything else so it can be fixed."""
    stray, tool = [], 0
    for page in PAGES:
        path = ROOT / page["file"]
        body = path.read_text(encoding="utf-8").split(HEAD_END, 1)[-1]
        body = re.sub(r'<span[^>]*data-site-name[^>]*>[^<]*</span>', "", body)
        body = re.sub(r'<p class="tagline" id="tagline"[^>]*>[^<]*</p>', "", body)
        for name in (name_en, name_hi):
            if not name:
                continue
            body, found = re.subn(re.escape(name) + r"\s+Emboss(\s+Settings)?", "", body)
            tool += found
        for name in (name_en, name_hi):
            if name and name in body:
                for line in body.splitlines():
                    if name in line:
                        stray.append("%s: %s" % (path.name, line.strip()[:100]))
    return stray, tool


def main():
    name_en, name_hi, base, tagline_en, tagline_hi = read_portal()
    written = write_pages(name_en, name_hi, base, tagline_en)
    written.append(write_manifest(name_en))
    strip_css_comments()
    written.append("style.css")
    written += write_tool_zip()
    written += write_robots_and_sitemap(base)
    print("name: %s / %s" % (name_en, name_hi))
    print("base: %s" % base)
    print("wrote: %s" % ", ".join(written))
    stray, tool = check_no_stray_name(name_en, name_hi)
    if tool:
        print("the Windows program's own name (%s Emboss Settings) appears %d time(s): fixed, "
              "not the site name" % (name_en, tool))
    if stray:
        print("\nthe name is hardcoded in a page body (use a data-site-name span):")
        for s in stray:
            print("  " + s)
        sys.exit(1)
    print("name appears only in generated head blocks; body uses data-site-name spans")


if __name__ == "__main__":
    main()
