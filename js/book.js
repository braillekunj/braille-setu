/* The book: several chapters in one braille file.

   A teacher's chapter, a worksheet and a set of notes are separate files everywhere else.
   On an embosser they have to be one sheet after another, with a contents page that says
   which braille page each chapter starts on, and page numbers that run through the whole
   book instead of starting again at every file.

   This module does only that: it takes chapters that are already translated into cells, lays
   each one out on its own pages (so a chapter always starts a new page), builds the contents
   page from the page numbers it just worked out, and writes the whole thing as one .brf.
   Nothing here knows about the page's HTML, so the site, the app and the check all use it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Book = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function dep(name) {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    if (typeof global !== 'undefined' && global[name]) return global[name];
    return null;
  }

  /* a page number in braille: the number sign, then a to j for the digits */
  var DIGIT = {
    "0": "356", "1": "2", "2": "23", "3": "25", "4": "256",
    "5": "26", "6": "235", "7": "2356", "8": "236", "9": "35"
  };
  var NUMBER_SIGN = "3456";
  var LEADER = "3";          /* dot 3 carried across the gap, the braille contents leader */

  function numberCells(n) {
    var s = String(n), out = [NUMBER_SIGN], i;
    for (i = 0; i < s.length; i++) out.push(DIGIT[s[i]] || "0");
    return out;
  }

  /* One contents line: the title, dot leaders, then the page number at the right edge. */
  function tocCells(titleCells, pageNo, cols) {
    var num = numberCells(pageNo);
    var room = Math.max(4, cols - num.length - 1);
    var cells = (titleCells || []).slice(0, room);
    while (cells.length < room) cells.push(LEADER);
    cells.push("0");
    return cells.concat(num);
  }

  /* the cells of a short piece of text (a title), all on one line */
  function flatCells(result) {
    var out = [], lines = (result && result.lines) || [], i, k;
    for (i = 0; i < lines.length; i++) {
      if (i) out.push("0");
      for (k = 0; k < lines[i].length; k++) out.push(lines[i][k]);
    }
    return out;
  }

  /* chapters: [{ title: 'Chapter 1', text: '...' }]
     opts: { translate(text) -> {lines, breaks}, cols, rows, topMargin, leftMargin,
             indent, blankBetween, pageNumbers, tocTitle, blankAfterToc } */
  function build(chapters, opts) {
    opts = opts || {};
    var BRF = dep('BRF');
    if (!BRF) return null;
    var translate = typeof opts.translate === 'function' ? opts.translate : null;
    var cols = opts.cols || 40, rows = opts.rows || 25;
    var numbered = opts.pageNumbers !== false;
    var layoutOpts = {
      cols: cols, rows: rows, pageNumbers: numbered,
      topMargin: opts.topMargin || 0, leftMargin: opts.leftMargin || 0
    };
    var blockOpts = { indent: opts.indent || 0, blankBetween: !!opts.blankBetween };
    var list = chapters || [], made = [], i;

    for (i = 0; i < list.length; i++) {
      var ch = list[i] || {};
      var res = translate ? translate(String(ch.text || '')) : { lines: [], breaks: [] };
      /* the chapter's own title is its first line, so a reader who turns to the page the
         contents names finds the chapter named there too */
      var body = (blockOpts.indent || blockOpts.blankBetween)
        ? BRF.paragraphBlocks(res, blockOpts)
        : { blocks: res.lines, breaks: res.breaks };
      var titleCells = translate ? flatCells(translate(String(ch.title || ''))) : [];
      var blocks = body.blocks, brks = body.breaks;
      if (titleCells.length) {
        blocks = [titleCells, []].concat(blocks);
        brks = [[], []].concat(brks);
      }
      var laid = BRF.layout(blocks, layoutOpts, brks);
      made.push({ title: String(ch.title || ''), titleCells: titleCells, pages: laid.pages });
    }

    /* The contents page needs the page numbers, and the page numbers need the length of the
       contents page. Two guesses settle it: the second pass uses the length the first one
       produced, and a third is only needed if the contents itself grew to another page.

       A chapter can also carry the page number the print book gives it: the teacher says "this
       chapter starts on print page 47", and the braille page says 47. A chapter without one
       carries on counting from the chapter before, so the pages in between are filled in by
       counting. */
    function numberChapters(tocPageCount) {
      var out = [], next = 1 + tocPageCount, k;
      for (k = 0; k < made.length; k++) {
        var want = parseInt((list[k] || {}).printPage, 10);
        if (want > 0) next = want;
        out.push(next);
        next += made[k].pages.length;
      }
      return out;
    }
    function makeToc(starts) {
      var head = translate ? flatCells(translate(String(opts.tocTitle || 'Contents'))) : [];
      var blocks = [head, []];
      for (var k = 0; k < made.length; k++) {
        blocks.push(tocCells(made[k].titleCells, starts[k], cols));
      }
      return BRF.layout(blocks, layoutOpts, null).pages;
    }

    var tocPages = 1, starts = numberChapters(tocPages), tocPagesMade = makeToc(starts), pass;
    for (pass = 0; pass < 6; pass++) {
      if (tocPagesMade.length === tocPages) break;
      tocPages = tocPagesMade.length;
      starts = numberChapters(tocPages);
      tocPagesMade = makeToc(starts);
    }

    /* written chapter by chapter, so each chapter starts at the number it was given */
    var pages = (tocPagesMade || []).slice();
    var text = BRF.write(tocPagesMade || [], layoutOpts, 1);
    var chapterPages = [], toc = [];
    for (i = 0; i < made.length; i++) {
      chapterPages.push({ title: made[i].title, start: starts[i], pages: made[i].pages.length });
      toc.push({ title: made[i].title, page: starts[i] });
      pages = pages.concat(made[i].pages);
      text += BRF.write(made[i].pages, layoutOpts, starts[i]);
    }
    /* a number that walks backwards would print two pages with one number */
    var outOfOrder = false;
    for (i = 1; i < starts.length; i++) {
      if (starts[i] <= starts[i - 1] + made[i - 1].pages.length - 1) outOfOrder = true;
    }
    return {
      text: text, pages: pages, pageCount: pages.length, toc: toc,
      chapters: chapterPages, tocPages: (tocPagesMade || []).length,
      cols: cols, rows: rows, outOfOrder: outOfOrder
    };
  }

  return { build: build, tocCells: tocCells, numberCells: numberCells };
}));
