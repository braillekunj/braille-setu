# Braille Translator (ब्रेल अनुवादक)

A free, accountless, static page that turns pasted or uploaded text into an embosser-ready
`.brf` file. Everything runs in the browser; nothing is uploaded anywhere.

Developed by Sumit Mahto, accesstantra.com.

## What it does

- Hindi → Bharti Braille 2.1 (NIEPVD, 4 January 2026), hand-written engine.
- English → UEB Grade 1, with the dash fix.
- Mixed Hindi and English in one document: each run of characters goes to the table for its
  script (Devanagari to Bharti, Latin letters, digits and punctuation to UEB), a run is never
  split across two tables, and every space is one blank cell.
- Input: paste, `.txt`, or `.docx` (read in the page by unzipping the document XML with
  `DecompressionStream`; no library, no server).
- Output: `.brf` with the chosen cells per line (default 40), lines per page (default 25),
  page numbers, a form feed between pages, and no trailing spaces.
- On screen: every cell is its own element in the accessibility tree, announced with its
  position and either its dot numbers ("डॉट 2 3 4") or its letter; the cells are also drawn
  with their dot numbers underneath for sighted checking.

## What it does not do

- No PDF (a scanned PDF is a picture; it needs OCR first).
- No English Grade 2 (contracted) yet. A wrong contraction teaches a wrong habit.
- Hindi has no contractions in Bharti Braille, so Grade 1 is correct for Hindi.
- `₹` has no braille sign in either table, so the page writes "Rs.".
- No pictures, tables or maths.

## Files

```
index.html      the page
style.css       the styles
js/config.js    name, credit, defaults
js/hindi.js     Bharti Braille 2.1 engine (cells)
js/english.js   UEB Grade 1 engine (cells)
js/mixed.js     script-run splitter: one table per run
js/brf.js       BRF writer: wrap, paginate, page numbers, form feed
js/docx.js      .docx text extraction in the page
js/app.js       the interface
```

No build step. Serve the folder as static files.

## Tests run on this build

- 600-word Hindi corpus and 37 stored test vectors against native liblouis 3.39
  (`lou_translate hi-in-g1.utb`), through this page's own path: 600/600 and 36/37
  (the one exception is the ₹ row, which this page deliberately writes as "Rs.").
- BRF structure: every line at or under the set width, no trailing spaces, every page
  exactly the set number of lines, one form feed per page.
- Keyboard: full tab order, then arrow keys inside the cell grid.
- Accessibility tree: one node per cell, in reading order, no aria-hidden in the output.
