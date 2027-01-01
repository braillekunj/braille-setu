# Braille Setu (ब्रेल सेतु)

A free, accountless, static page that turns pasted or uploaded text into an embosser-ready
`.brf` file. Everything runs in the browser; nothing is uploaded anywhere.

Developed by Sumit Mahto, accesstantra.com.

## The front of the page

The page is English-first: it opens in English, and the switch in the header moves the
whole page to Hindi, and remembers that choice for next time. One language at a time, never
a bilingual pair; every string lives in `js/strings.js`. The page title, the meta description, the document `lang`
attribute and the wordmark follow the chosen language.

A landing section above the tool: one line on what this is and who it is for, and one
button that fills a Hindi and an English sentence and translates at once, so a first-time
visitor sees braille within one press. The name is set in `js/config.js` (`PORTAL.name`,
both languages) and used only in the wordmark and the page title.

## What it does

- Hindi → Bharati Braille 2.1 (NIEPVD, 4 January 2026), hand-written engine.
- English → UEB Grade 1, with the dash fix, or UEB Grade 2 (contracted) when the reader
  picks it. Grade 2 is translated by liblouis 3.40.0 compiled to WebAssembly by us from
  source and shipped in `js/liblouis/`; nothing is fetched from a third party.
- Mixed Hindi and English in one document: each run of characters goes to the table for its
  script (Devanagari to Bharati, Latin letters, digits and punctuation to UEB), a run is never
  split across two tables, and every space is one blank cell.
- Input: paste, `.txt`, `.docx` or `.epub`. Both archives are opened in the page by
  unzipping them with `DecompressionStream`; no library, no server. An `.epub` is read in its
  own reading order: the package file's spine says which XHTML documents come in which
  order, each is stripped of its markup, and the text goes to the translator as it is.
- Reading a `.brf` back: choose a `.brf` and the page writes its text into the box, where it
  can be listened to, edited and translated again, and hands it on as `.txt` or `.docx`
  (the `.docx` is written in the page as well, with no library). The page number line, the
  filler lines, the form feeds, the top margin and the left margin are all taken out first.
  - Hindi (Bharati) and English Grade 1 come back character for character, from the same
    tables the page translates with, read backwards.
  - Contracted English Grade 2 cannot be read a cell at a time: ⠮ is "the", not three
    letters. That is left to the liblouis engine, translating the other way with the same
    table, and the page says plainly that the words are a best guess: a letter standing just
    before a full stop can come back wrong ("D.C." comes back as "D.Can."). It is close, not
    certain, and it says so.
  - A wrapped line is put back with the rule that broke it: a line is joined to the next
    when the next word would not have fitted on it. So a paragraph comes back as one line,
    and a real line break comes back as a line break — except where a real break falls
    exactly where a wrap would have, and a blank line that lands on the last line of a page,
    which the file cannot tell from the page's own filler.
  - The language is not in the file: cells are the same in Hindi and in English. The
    reader's own Input language settles it. Under Automatic, a capital sign means English
    (Bharati Braille has no capitals, and its dot 6 is a visarga inside a word), and a cell
    the English reader cannot read at all means Hindi. The page says which one it read, and
    changing the choice reads the file again.
- Tactile graphics: an image becomes a page that is felt. Upload a line drawing, a map
  outline, a chart or a diagram; the page reads it, cleans it for touch and redraws it on the
  embosser's dot grid at the size of the sheet, never shrunk onto it. Lines are a dot wide
  (or two or three, from the Line thickness control), separate parts are kept at least 3 mm
  apart, anything smaller than 6 mm square or shorter than 12.5 mm is taken out and counted,
  and a part that crowds another is dropped rather than merged into it. The detail control
  decides how much survives, and the page says how many parts went.
  - A photograph is refused outright, and so is an image with no contrast: one short line,
    and no page. That is a refusal, not a warning, because a page of noise cannot be felt.
  - The preview is words first: how many separate shapes, the overall size in millimetres,
    and whether anything was removed. Beside it, the same dots are drawn for anyone watching.
  - The result is a PDF, A4, in millimetres through the page's own units, nothing inside the
    10 mm margin, dots on a 1.6 mm grid (0.5 mm for fine work). Print it at 100% through the
    Index printer driver with graphics on. The direct emboss route carries a .brf, which is
    text at the embosser's own line pitch and cannot carry a dot grid, so this page has no
    Print button: the PDF is the route.
  - The engine is `js/tactile.js`, plain code with no DOM and no library: it takes tones in
    and gives a dot grid and the PDF bytes out, which is why it can be tested outside a
    browser.
- Share: both outputs go to the phone's own share sheet, where the browser has one — the
  `.brf`, and the text taken out of a `.brf` as `.txt` or `.docx` — so WhatsApp, Telegram,
  mail and Files are all in the list. Where there is no share sheet the same item downloads
  the file instead, and where the browser cannot share a file at all the share item is not
  shown and the download is there.
- Output: `.brf` with the chosen cells per line (default 40), lines per page (default 25),
  a form feed between pages, and no trailing spaces. The file is named
  `<base>-<cells>x<lines>-<YYYY-MM-DD-HHMM>.brf`, where the base is the uploaded file's name
  without its extension, or the first line of the text cut at about 30 characters, cleaned of
  what Windows refuses and with runs of spaces turned into hyphens; Devanagari is kept as it
  is, and `braille` stands in when nothing usable is left. The cell count shown with the result is
  read back from the pages the writer produced, so it matches the `.brf` exactly. With page numbers on, the number is
  right-aligned on the last line of every page and a short page is filled with genuinely
  empty lines (no spaces, which would emboss blank cells), so the number never floats up
  under the text.
- On screen: every cell is its own element in the accessibility tree, announced with its
  position and either its dot numbers ("डॉट 2 3 4") or its letter; the cells are also drawn
  with their dot numbers underneath for sighted checking.
- The language and the grade are settled before Translate, in that order: language first
  (Automatic, Hindi, English), then English grade. For Hindi the grade row is not there
  at all; under Automatic it follows the script of the text, so it is never present and
  ignored.
- Print asks how many copies. The tool prints that many of the same file and says which
  copy it is on. The copies field is not shown when an embosser address is saved: on that
  route the sheet goes straight to the printer with its own settings, one copy, so copies
  are chosen on the embosser's page if that page is used instead.
- With an embosser address saved, Print sends the `.brf` straight to the printer's own
  upload endpoint as a real form POST in a new tab (`http://<address>/cgi-bin/print/idb`,
  multipart, fields `file0` and `additionalParameters0`), so the paper comes out without the
  printer's page in the way. A form submission is a navigation, not a subresource, so the
  https page may still send it and the printer needs no CORS; Safari asks once whether to
  continue to an insecure form. Two more items sit on the same step: "Print on this
  computer" sends the same file through the Braille Setu Emboss tool, and "Open the
  embosser's page" is for a firmware that ignores the endpoint. With no address saved the
  step keeps only Print (the tool's) and the copies field.
- The embosser address and the embosser's name are settings, so they live in Settings
  with the page size and the margins, never on the home page. The menu carries one short line
  instead: "Embosser ready: <name>" when an address is saved (never the address), or a line
  saying no address is set yet and where to set it. The name is typed once, empty for a new reader, because a browser cannot read a printer's name; an empty name falls
  back to the plain word. The panel holds the two labelled fields and nothing else.
- A file settles its own language. On upload the page reads the script, sets Input language
  to Hindi or English to match, and says which one it picked, on screen and out loud, so it
  can be changed if the guess is wrong. It never waits on an answer.
- A Hindi dash takes no space on either side, as NIEPVD's Standard Bharati Braille Codes
  (4 January 2025, rule 11) says: an em dash or en dash is written as dots 36, 36 with the
  space cells around it dropped, and it may open a braille line so the word after it stays
  whole. English runs keep print spacing, which is what UEB rule 7.2.1 asks for.
- A finished translation is said, not only shown: "Translated. 2929 characters, 2831 cells,
  5 pages, Bharati Braille 2.1."
- Find in the result: a word or phrase, and the page, line and cell where it appears, with
  the count of matches said out loud ("Match 1 of 600. Page 1, line 1, cell 2."). Enter again
  goes to the next one. The index it walks is the source characters, each pointing at the cell
  it became and the page that cell is on, so a match on page 400 is one jump away.
- A paragraph starts two blank cells in, in the .brf and therefore on the embossed page: a
  paragraph is where the text starts one — a new line, a blank line, or a new sentence after
  a full stop inside a long run — and the indent is carried as blank cells by the writer, so
  a word that will not fit after them carries on to the next line without them. This changes
  the .brf of a document with paragraphs, and it is meant to: it is the braille rule, not a
  switch. A blank line between paragraphs is an option in Settings, off by default.
- The grid holds one page: the page the reader is on. A page is built when it is reached, and
  the pages before it are never made, so a five-hundred-page document is as responsive as a
  one-page one — the browser holds about a thousand cells, not half a million. Arrow keys walk
  a page and carry on into the next one, and the reader hears "Page 4 of 475" before the cell.
  The `.brf` is the whole document from the first moment it is offered, so the download never
  waits for the grid.
- Settings stay. Page size, cells per line, lines per page, top margin, left margin, page
  numbers, the embosser address, the "each cell speaks" choice, the page's own language, the
  input language and the English grade are written down the moment they are set and read
  back when the page opens, so an embosser is set up once and never again, and a Grade 2
  reader does not choose Grade 2 again on every visit. Reading back is silent: a restored
  value is simply the value, and nothing is said about it.
- Works with no network. After the first visit a service worker holds the whole app — the
  page, the styles, every script, the Grade 2 engine and all of its tables — so Hindi, Grade
  1 and Grade 2 still translate and the `.brf` still downloads with the network off. That file
  is the offline route.

  The hosted site has no service worker: every visit fetches the live build, so a deploy is
  there on the next ordinary reload. `js/fresh.js` unregisters any worker an older visit left
  behind and deletes its caches, so a browser that still has one is cleaned the first time it
  comes back.

## The front of the page

The page is English-first: it opens in English, and the switch in the header moves the
whole page to Hindi, and remembers that choice for next time. One language at a time, never
a bilingual pair; every string lives in `js/strings.js`. The page title, the meta description, the document `lang`
attribute and the wordmark follow the chosen language.

A landing section above the tool: one line on what this is and who it is for, and one
button that fills a Hindi and an English sentence and translates at once, so a first-time
visitor sees braille within one press. The name is set in `js/config.js` (`PORTAL.name`,
both languages) and used only in the wordmark and the page title.

## What it does not do

- No PDF (a scanned PDF is a picture; it needs OCR first).
- A `.brf` does not give back the layout it was embossed with: indents, centred lines and
  tabs are not in the text, only the characters. Hindi digits come back as Devanagari
  digits, a full stop in Hindi as the danda, and a curly quote as the plain one, because the
  table gives those one cell between them.
- Grade 2 handles contractions, not layout: no paragraph indents, headings, tables or
  page-layout rules. Whatever text you give it is contracted line by line.
- Grade 2 needs its engine to load (about 100–150 ms, from this folder). Nothing of it is
  fetched until a reader chooses Grade 2 or translates with it, so a Hindi-only visitor
  transfers about 84 KB and never touches it. If it cannot load, the Grade 2 choice is
  removed and one line says why; Grade 1 English and Hindi still work.
- Hindi has no contractions in Bharati Braille, so Grade 1 is correct for Hindi.
- `₹` has no braille sign in either table, so the page writes "Rs.".
- No tables or maths in the text translator.
- Tactile graphics are for line drawings, maps, charts and diagrams: a photograph, a painting or
  a picture with no clear lines is refused. Text inside a picture is not read; it is too small
  to feel and is taken out with the other small parts.

## Files

```
index.html      the page
style.css       the styles
js/config.js    name (both languages), credit, defaults
js/strings.js   every word the page says, in English and in Hindi
js/hindi.js     Bharati Braille 2.1 engine (cells)
js/english.js   UEB Grade 1 engine (cells)
js/english2.js  Grade 2: loads the wasm, writes the tables into it, returns cells
js/liblouis/    our liblouis 3.40.0 build: glue, .wasm, and the English Grade 2 tables
js/mixed.js     script-run splitter: one table per run
js/brf.js       BRF writer: wrap, paginate, page numbers, form feed
js/docx.js      .docx text extraction in the page
js/tactile.js   tactile graphics: image to dot grid to PDF, no DOM, no library
js/app.js       the interface, and the settings that stay
js/fresh.js     unregisters any old service worker and clears its caches
manifest.webmanifest  name, colours and icons for installing it as an app
icons/          the app icons (192, 512, and a maskable 512)
```

No build step. Serve the folder as static files.

## Tests run on this build

- A `.brf` read back: Hindi and English Grade 1 round trip character for character through
  the page's own writer and reader at 40 × 25 and 20 × 25, with page numbers on and off, and
  with a top and a left margin; 10 of 10 documents identical.
- Grade 2 read back through the engine: 7 of 9 sentences identical, including a 55-word
  paragraph, numbers, capitals, quotes and parentheses; the two that differ are "…" for
  "..." and a letter before a full stop ("D.C." → "D.Can.", "a.m." → "a.more.").
- An `.epub` (Alice in Wonderland, Project Gutenberg, 24 files) read in 40 ms: 161,700
  characters in reading order, and back through the braille writer and reader unchanged
  except where a real line break falls exactly where a wrap would have.
- The `.docx` written by the page opens in LibreOffice with its Devanagari and its quotes
  intact.
- The grid on a 475-page document: one page in the document, about a thousand cells, and a
  page turn is a single string put in place. Measured in a real browser with the CPU
  throttled — see the note at the end of this file.
- Every gate below was run through this page's own code path with the wasm in place.
- 600-word Hindi corpus against native liblouis 3.40.0: 600/600 identical.
- UEB Grade 2 contraction table, 182 entries: 182/182 identical to the published cells.
- Alice in Wonderland, chapter 1, 25 paragraphs: 25/25 identical to native liblouis 3.40.0
  translating the same text with `unicode.dis,en-ueb-g2.ctb`.
- Grade 1 vectors: unchanged from the verified hand-written engine.
- Cold load: 10 requests, about 84 KB, no liblouis files. Choosing Grade 2 fetches 13 files
  (about 483 KB) once, in 100–150 ms; after that it is cached.
- Cell count checked against the `.brf` for an English paragraph: Grade 1 claimed 136, the
  file held 136; Grade 2 claimed 79, the file held 79.
- The `.brf` characters are North American Braille ASCII, compared character for character
  against liblouis 3.40.0 writing the same text through `en-us-brf.dis`: English with digits,
  a percent sign and punctuation 176/176 identical; Hindi with digits and the long-u vowel
  sign 58/58 identical, at 20 cells and at 40 x 25. All 63 six-dot patterns are in the table
  and each maps to its own printable ASCII character.
- Character count equals the length of the text in the box, newlines and trailing spaces
  included: single word 7/7, line ending in a newline 8/8, trailing space 8/8, two lines
  25/25, mixed paragraph 67/67, the sample 69/69.
- BRF from a Grade 2 document: lines at or under 40 cells, page number on the bottom line,
  contracted cells written as contracted (not expanded).
- 600-word Hindi corpus and 37 stored test vectors against native liblouis 3.39
  (`lou_translate hi-in-g1.utb`), through this page's own path: 600/600 and 36/37
  (the one exception is the ₹ row, which this page deliberately writes as "Rs.").
- BRF structure: every line at or under the set width, no trailing spaces, every page
  exactly the set number of lines, one form feed per page.
- Keyboard: full tab order, then arrow keys inside the cell grid.
- Accessibility tree: one node per cell, in reading order, no aria-hidden in the output.
- Every control's accessible name is short and single-language: Text / टेक्स्ट, Cells per line,
  Lines per page, English grade, Page numbers, Translate, Clear, and so on. Explanations
  live in visible paragraphs above the controls, never inside a name and never in
  `aria-describedby`.
- After Translate (or the sample, or a file upload) focus moves to the result heading in
  about 33 ms and the result is scrolled into view.
- Reading order on a phone: text box, Translate, Clear, status, result heading, the "each
  cell speaks" choice, then the cells. Settings come after the result, and "Back to the
  text" comes last so another translation is one press away.
- Each cell's own text is the cell: the dot numbers run together ("234") in dot mode, the
  letter ("s") in letters mode, so character-by-character navigation gives one dot or one
  letter at a time and word navigation gives the whole cell. The mode control sits directly
  under the result heading; changing it keeps focus on the control and re-renders nothing
  else.

## What was measured in the browser

The grid was measured in Chrome with the CPU throttled, on a document of 800 pages, because a
grid that builds every cell at once takes about half a minute on a fast machine and would
crawl or die on a phone:

- the result appears as soon as the first page is built, and the `.brf` is downloadable
  before that;
- arrow keys and page turns stay responsive while the reader moves through the document;
- the browser holds one page of cells, whatever the length of the document.

## Building

Two things live in one place, in `js/config.js`: the site name (both languages) and the address
the site is served from (`PORTAL.base`).

    python3 build.py

writes every place those appear: the head of each page (title, description, canonical, Open
Graph, Twitter card, structured data), the manifest, `robots.txt` and `sitemap.xml`. Change the
name or move the site, run that, and commit what it wrote. Nothing else hardcodes either one,
and every link inside the site is relative, so the app itself does not care where it is served
from.

`build.py` fails if the name is typed into a page body: use a `<span data-site-name></span>`
there, which `js/site.js` fills from the same source.
