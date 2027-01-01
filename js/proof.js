/* Reading the sheet before it is printed.

   A page of braille cannot be skimmed: a word that did not fit, a page that came out almost
   empty, an empty page between two chapters, a Latin word sitting in a Hindi sentence - none
   of these are visible to the reader who cannot see the paper, and all of them are cheap to
   find before the embosser runs. This module looks at the finished pages and says what it
   found, in the words the page already uses.

   It reports; it never changes the sheet. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Proof = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function nonBlank(line) {
    for (var i = 0; i < line.length; i++) if (line[i] && line[i] !== "0") return true;
    return false;
  }

  /* the longest run of cells with no blank in it: a word the line had to break */
  function longestRun(line) {
    var best = 0, run = 0, i;
    for (i = 0; i < line.length; i++) {
      if (line[i] && line[i] !== "0") { run++; if (run > best) best = run; }
      else run = 0;
    }
    return best;
  }

  function check(pages, opts) {
    opts = opts || {};
    var cols = opts.cols || 40;
    var usable = opts.usableCols || cols;
    var found = [];
    var list = pages || [];
    for (var p = 0; p < list.length; p++) {
      var page = list[p] || [];
      var filled = 0, longest = 0, at = 0;
      for (var l = 0; l < page.length; l++) {
        if (!nonBlank(page[l])) continue;
        filled++;
        var run = longestRun(page[l]);
        if (run > longest) { longest = run; at = l; }
      }
      if (!filled) {
        found.push({ kind: 'blankPage', page: p + 1 });
        continue;
      }
      /* a word wider than the line had to be cut in two, which reads as two broken words */
      if (longest > usable) found.push({ kind: 'longWord', page: p + 1, line: at + 1, mm: longest });
      /* a page with one or two lines on it is a page the reader turns for almost nothing */
      if (filled <= 2 && p < list.length - 1) found.push({ kind: 'shortPage', page: p + 1, lines: filled });
      /* a line that runs past the right edge would print in the margin, or be lost */
      for (var l2 = 0; l2 < page.length; l2++) {
        if ((page[l2] || []).length > cols) { found.push({ kind: 'wideLine', page: p + 1, line: l2 + 1 }); break; }
      }
    }
    /* the writer records the lines where a word had to be broken; the page is where that
       line landed */
    var rows = opts.textRows || 0;
    if (rows > 0 && opts.splits && opts.splits.length) {
      var seen = {};
      for (var s2 = 0; s2 < opts.splits.length; s2++) {
        var idx = opts.splits[s2];
        var pg = Math.floor(idx / rows) + 1;
        if (seen[pg]) continue;
        seen[pg] = 1;
        found.push({ kind: 'splitWord', page: pg });
      }
    }
    return found;
  }

  /* A Hindi sentence with an English word in it is the commonest thing a reader hears as a
     wrong word, because the two scripts are read with different tables. */
  var LATIN = /[A-Za-z]{2,}/g;
  var DEVANAGARI = /[\u0900-\u097F]/;

  function scriptWords(text) {
    var t = String(text || '');
    if (!DEVANAGARI.test(t)) return [];
    var out = [], m;
    LATIN.lastIndex = 0;
    while ((m = LATIN.exec(t))) {
      if (out.indexOf(m[0]) < 0) out.push(m[0]);
      if (out.length >= 20) break;
    }
    return out;
  }

  return { check: check, scriptWords: scriptWords, longestRun: longestRun };
}));
