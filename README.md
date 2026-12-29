# Braille Translator (ब्रेल अनुवादक)

A free, accountless, static page that turns pasted or uploaded text into an embosser-ready
`.brf` file. Everything runs in the browser; nothing is uploaded anywhere.

Developed by Sumit Mahto, accesstantra.com.

## What it does

- Hindi → Bharti Braille 2.1 (NIEPVD, 4 January 2026), hand-written engine.
- English → UEB Grade 1, with the dash fix, or UEB Grade 2 (contracted) when the reader
  picks it. Grade 2 is translated by liblouis 3.40.0 compiled to WebAssembly by us from
  source and shipped in `js/liblouis/`; nothing is fetched from a third party.
- Mixed Hindi and English in one document: each run of characters goes to the table for its
  script (Devanagari to Bharti, Latin letters, digits and punctuation to UEB), a run is never
  split across two tables, and every space is one blank cell.
- Input: paste, `.txt`, or `.docx` (read in the page by unzipping the document XML with
  `DecompressionStream`; no library, no server).
- Output: `.brf` with the chosen cells per line (default 40), lines per page (default 25),
  a form feed between pages, and no trailing spaces. With page numbers on, the number is
  right-aligned on the last line of every page and a short page is filled with genuinely
  empty lines (no spaces, which would emboss blank cells), so the number never floats up
  under the text.
- On screen: every cell is its own element in the accessibility tree, announced with its
  position and either its dot numbers ("डॉट 2 3 4") or its letter; the cells are also drawn
  with their dot numbers underneath for sighted checking.

## What it does not do

- No PDF (a scanned PDF is a picture; it needs OCR first).
- Grade 2 handles contractions, not layout: no paragraph indents, headings, tables or
  page-layout rules. Whatever text you give it is contracted line by line.
- Grade 2 needs its engine to load (about 100 ms, from this folder). If it cannot load, the
  Grade 2 choice is removed and one line says why; Grade 1 English and Hindi still work.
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
js/english2.js  Grade 2: loads the wasm, writes the tables into it, returns cells
js/liblouis/    our liblouis 3.40.0 build: glue, .wasm, and the English Grade 2 tables
js/mixed.js     script-run splitter: one table per run
js/brf.js       BRF writer: wrap, paginate, page numbers, form feed
js/docx.js      .docx text extraction in the page
js/app.js       the interface
```

No build step. Serve the folder as static files.

## Tests run on this build

- Every gate below was run through this page's own code path with the wasm in place.
- 600-word Hindi corpus against native liblouis 3.40.0: 600/600 identical.
- UEB Grade 2 contraction table, 182 entries: 182/182 identical to the published cells.
- Alice in Wonderland, chapter 1, 25 paragraphs: 25/25 identical to native liblouis 3.40.0
  translating the same text with `unicode.dis,en-ueb-g2.ctb`.
- Grade 1 vectors: unchanged from the verified hand-written engine.
- Engine load: 100 ms; the page is interactive at 141 ms, Grade 2 ready at 279 ms on a cold
  load. Translating that chapter in Grade 2 takes about 80 ms.
- BRF from a Grade 2 document: lines at or under 40 cells, page number on the bottom line,
  contracted cells written as contracted (not expanded).
- 600-word Hindi corpus and 37 stored test vectors against native liblouis 3.39
  (`lou_translate hi-in-g1.utb`), through this page's own path: 600/600 and 36/37
  (the one exception is the ₹ row, which this page deliberately writes as "Rs.").
- BRF structure: every line at or under the set width, no trailing spaces, every page
  exactly the set number of lines, one form feed per page.
- Keyboard: full tab order, then arrow keys inside the cell grid.
- Accessibility tree: one node per cell, in reading order, no aria-hidden in the output.
