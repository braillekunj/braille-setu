/* Mixed Hindi and English in one document.
   Every run of characters is translated by the table for its own script:
   Devanagari by Bharti Braille 2.1, Latin letters, digits and punctuation by UEB Grade 1.
   A run is never split across two tables, and a space is always one blank cell. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hindi.js'), require('./english.js'));
  else root.MixedBraille = factory(root.HindiBraille, root.EnglishBraille);
}(typeof self !== 'undefined' ? self : this, function (Hindi, English) {
  "use strict";

  var PUNCT = {};
  ".,;:!?'\"()[]{}-/&*+=_@#$%^~|<>…“”‘’–—°".split("").forEach(function (c) { PUNCT[c] = true; });

  function isDevanagari(ch) { return /[\u0900-\u097F]/.test(ch); }
  function isLatin(ch) { return /[A-Za-z0-9]/.test(ch) || PUNCT[ch] === true; }
  function isSpace(ch) { return /\s/.test(ch); }

  /* ₹ has no braille sign in either table, so it is written out. */
  function normalise(text) {
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .replace(/₹/g, "Rs. ")
      .replace(/\u00A0/g, " ");
  }

  function translateLine(line, warnings, tables) {
    var out = [], i = 0, n = line.length;
    while (i < n) {
      var ch = line[i];
      if (isSpace(ch)) { out.push("0"); i++; continue; }
      var kind = isDevanagari(ch) ? "hi" : (isLatin(ch) ? "en" : "other");
      if (kind === "other") { warnings.push(ch); i++; continue; }
      var j = i;
      while (j < n) {
        var c = line[j];
        if (isSpace(c)) break;
        if (kind === "hi" ? !isDevanagari(c) : !isLatin(c)) break;
        j++;
      }
      var run = line.slice(i, j);
      var res = kind === "hi" ? Hindi.translate(run) : English.translate(run);
      (res.warnings || []).forEach(function (w) { warnings.push(w); });
      out = out.concat(res.cells);
      if (tables.indexOf(kind === "hi" ? "hi" : "en") < 0) tables.push(kind === "hi" ? "hi" : "en");
      i = j;
    }
    return out;
  }

  /* Returns one entry per source line, each an array of dot strings. */
  function translate(text) {
    var src = normalise(text);
    var lines = src.split("\n");
    var warnings = [], tables = [], out = [], cells = 0, blankRun = 0;
    for (var i = 0; i < lines.length; i++) {
      var cellsForLine = translateLine(lines[i], warnings, tables);
      if (!cellsForLine.length) {
        /* keep a single blank line between paragraphs, not a column of them */
        blankRun++;
        if (blankRun > 1) continue;
      } else blankRun = 0;
      out.push(cellsForLine);
      cells += cellsForLine.length;
    }
    /* trailing blank line adds nothing */
    while (out.length && out[out.length - 1].length === 0) out.pop();
    return {
      lines: out,
      cells: cells,
      characters: src.replace(/\n/g, "").length,
      warnings: warnings.filter(function (w, k, a) { return a.indexOf(w) === k; }),
      tables: tables
    };
  }

  return { translate: translate, normalise: normalise };
}));
