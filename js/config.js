/* One place for the name, the credit and the defaults. */
window.PORTAL = {
  /* The address the site is served from, with the slash at the end. This is the one place the
     address is written: build.py and make-offline.py read it from here and write the canonical
     links, the hreflang links, the Open Graph and Twitter tags, the structured data, sitemap.xml,
     robots.txt and the offline page from it. Everything the pages load is a relative path, so
     moving the repo or the domain means editing this line and running the two build scripts:
     see MOVE.md. */
  base: "https://braillekunj.github.io/braille-setu/",
  name: { hi: "ब्रेल सेतु", en: "Braille Setu" },
  tagline: {
    en: "Text into braille for printing or saving, and braille files back into text.",
    hi: "टेक्स्ट से ब्रेल — छापने या सेव करने के लिए, और ब्रेल फ़ाइल से वापस टेक्स्ट।"
  },
  /* The installer, on the project's own domain. This is the one place the address is
     written: the menu and the footer on every page read it from here. */
  download: "https://kakshakunj.accesstantra.com/dl/braille-setu/Braille-Setu-Setup-1.0.9.exe",
  credit: "by Sumit Mahto · accesstantra.com",

  /* The account page, and the link to it, are closed until this one line says true. Nothing
     else needs changing: the page stays in the site, unreachable from every menu and button,
     and the day it opens it opens from here. */
  accounts: false,

  /* Whether this copy is the standalone web site. The app carries this same page inside its own
     window, and there an app download makes no sense, and neither does a link that only works in
     a browser. The app's copy sets this to false, and then the App card and every element marked
     data-web-only leave the page: one line, no second copy of the code. */
  standalone: true,

  /* Reading a PDF. It is built and it stays here, but it is off: an English PDF that a computer
     made reads well, and a Hindi one loses its joined letters, so it is not ready to be offered.
     The day it is trusted, this one line says true and the file picker and the book's chapters
     take a .pdf again. */
  pdf: false,

  /* The page builder on the drawings page: shapes added one at a time, read back in full,
     and made into one page. It is on now that the whole flow works. */
  builder: true,
  creditUrl: "https://accesstantra.com",
  filePrefix: "braille-setu",
  defaults: { cols: 40, rows: 25, pageNumbers: true },
  /* The embosser's speed, in cells a second, for the time estimate on the result. An Everest-D
     V5 is quoted at 100; change this one number if the machine here is faster or slower. */
  embossCps: 100,
  /* Page formats, labelled by paper size only: no model name is claimed, because the same
     numbers come from two places. The 40 × 25 default and 40 × 28 are Duxbury's defaults for
     the 11.5 × 11 and 11.5 × 12 forms on an Index V5; 41 × 29, 30 × 26 and 30 × 28 are Index's
     factory layouts for 11 × 12, Letter and A4. No 12 inch wide entry: Index sells that paper
     but publishes no cells and lines for it. No A3 or Tabloid: the factory numbers there are a
     folded newspaper format, not a full sheet. */
  /* Display widths, labelled by cells only: a .brf is a fixed layout, so whether a 40-cell
     file reads well on a 20-cell display depends on the reader. Most readers reflow; the
     Braille Me does not, and the Monarch does not today. A display entry keeps 25 lines and
     turns page numbers off, because a reader with no room for the number does not need it. */
  displays: [
    { id: "d18", cols: 18 },
    { id: "d20", cols: 20 },
    { id: "d32", cols: 32 },
    { id: "d40", cols: 40 }
  ],
  /* The page cannot print by itself: it hands the .brf to the Braille Setu Emboss tool on
     the same computer, which sends the bytes to the embosser. Loopback only. */
  embossTool: { url: 'http://127.0.0.1:8741/emboss', timeoutMs: 20000 },
  pageSizes: [
    { id: "p40x25", cols: 40, rows: 25, w: 11.5, h: 11, en: "11.5 × 11 inch — 40 × 25", hi: "11.5 × 11 इंच — 40 × 25" },
    { id: "p41x29", cols: 41, rows: 29, w: 11, h: 12, en: "11 × 12 inch — 41 × 29", hi: "11 × 12 इंच — 41 × 29" },
    { id: "p40x28", cols: 40, rows: 28, w: 11.5, h: 12, en: "11.5 × 12 inch — 40 × 28", hi: "11.5 × 12 इंच — 40 × 28" },
    { id: "p30x26", cols: 30, rows: 26, w: 8.5, h: 11, en: "8.5 × 11 inch — 30 × 26", hi: "8.5 × 11 इंच — 30 × 26" },
    { id: "p30x28", cols: 30, rows: 28, w: 8.27, h: 11.69, en: "A4 — 30 × 28", hi: "A4 — 30 × 28" }
  ]
};
