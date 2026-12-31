/* Mixed Hindi and English in one document.
   Every run of characters is translated by the table for its own script:
   Devanagari by Bharati Braille 2.1, Latin letters, digits and punctuation by UEB Grade 1,
   or by Grade 2 when the reader has chosen it and the liblouis engine is ready.
   A run is never split across two tables, and a space is always one blank cell. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hindi.js'), require('./english.js'));
  else root.MixedBraille = factory(root.HindiBraille, root.EnglishBraille);
}(typeof self !== 'undefined' ? self : this, function (Hindi, English) {
  "use strict";

  /* A character is neutral punctuation or a symbol when either table carries it. Reading the
     two tables instead of a hand-written list is what stops a symbol the table knows (£, €,
     ±, é …) from being dropped for want of an entry here. */
  function isPunct(ch) {
    return !!(English.PUNCT[ch] || Hindi.ASCII[ch] || Hindi.CELLS[ch]);
  }

  function isDevanagari(ch) { return /[\u0900-\u097F]/.test(ch); }
  function isLatin(ch) { return /[A-Za-z]/.test(ch); }
  function isDigit(ch) { return /[0-9]/.test(ch); }
  function isSpace(ch) { return /\s/.test(ch); }

  /* Punctuation and symbols are neutral: they take the table of the run they sit in, so a
     Hindi sentence gets the Indian punctuation, not the English one. */
  function kindOf(ch, fallback) {
    if (isDevanagari(ch)) return "hi";
    if (isLatin(ch)) return "en";
    /* digits carry no script of their own: they take the table of the text around them, so
       "50%" inside a Hindi sentence gets the Indian percent sign, not the English one */
    if (isDigit(ch)) return fallback || "en";
    if (isPunct(ch)) return fallback || "en";
    return "other";
  }

  /* ₹ has no braille sign in either table, so it is written out. */
  function normalise(text, lang) {
    /* A Hindi teacher writes the rupee as रु., an English one as Rs. */
    var rupee = lang === "hi" ? "\u0930\u0941. " : "Rs. ";
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .replace(/₹/g, rupee)
      .replace(/\u00A0/g, " ")
      .replace(/[\u200B\u200C\u200D\uFEFF]/g, "");
  }

  /* The contracted engine wants whole sentences: a contraction such as "to" or "be" is
     decided by what surrounds it, so a line with no Devanagari in it goes to liblouis in
     one piece, exactly as it went in the tests. Only a genuinely mixed line is split. */
  function englishGrade2() {
    var e2 = typeof English2 !== "undefined" ? English2 : (typeof window !== "undefined" ? window.English2 : null);
    return e2 && e2.status && e2.status() === "ready" ? e2 : null;
  }

  /* The characters that produced each cell, taken from the engine's own mapping. Every cell
     of a contraction carries the whole word it stands for; the page decides which of them
     speaks it, because only there is it known which cells are signs. A cell the engine maps
     to nothing gets nothing, and the page then falls back to what it said before. */
  function sourceFor(line, cells, cellPos) {
    var n = line.length, out = [], k, j, p, e;
    for (k = 0; k < cells.length; k++) {
      p = cellPos ? cellPos[k] : -1;
      if (!(p >= 0 && p < n)) { out.push(""); continue; }
      e = n;
      for (j = k + 1; j < cells.length; j++) { if (cellPos[j] > p) { e = cellPos[j]; break; } }
      out.push(line.slice(p, e));
    }
    return out;
  }

  /* Grade 2 through the engine's mapping, with the plain translation as the fallback. */
  function grade2Run(run, g2) {
    var mapped = null;
    try { mapped = (typeof g2._map === "function") ? g2._map(run) : null; } catch (e) { mapped = null; }
    if (mapped && mapped.cells && mapped.cells.length) {
      return { cells: mapped.cells, src: sourceFor(run, mapped.cells, mapped.cellPos),
        unit: mapped.cellPos, warnings: [] };
    }
    var plain = g2.translate(run);
    return { cells: plain.cells, src: plain.cells.map(function () { return ""; }),
      unit: null, warnings: plain.warnings || [] };
  }

  /* Which cells belong to one unit. Two cells of the same contraction share a unit and only
     the first of them speaks; two identical letters side by side do not, because they are two
     letters and each says itself. The engine's own mapping settles it for Grade 2; for our
     own tables the unit is found by walking the source: a cell starts a new unit when its
     characters are the ones waiting at the pointer. */
  function unitsFor(run, res, lastUnit) {
    var out = [], p = 0, u = lastUnit || 0, prevS = null, ci, sv, seen = {};
    for (ci = 0; ci < res.cells.length; ci++) {
      if (res.cells[ci] === "0") { out.push(-1); continue; }
      sv = (res.src && res.src[ci]) || "";
      if (!sv) { out.push(-1); continue; }
      if (res.unit) {
        /* the engine's position, turned into a number of its own so that two runs on the
           same line can never share one */
        var pos = res.unit[ci];
        if (!(pos >= 0)) { out.push(-1); continue; }
        if (!(pos in seen)) seen[pos] = ++u;
        out.push(seen[pos]);
        continue;
      }
      if (run.slice(p, p + sv.length) === sv) { u++; p += sv.length; }
      else if (sv !== prevS) {
        u++;
        var at = run.indexOf(sv, p);
        if (at >= 0) p = at + sv.length;
      }
      prevS = sv;
      out.push(u);
    }
    return { list: out, last: u };
  }

  /* A line that carries anything neither table can translate is not handed to the contracted
     engine whole: liblouis would turn an emoji into cells, and cells that are not a
     translation of the text must never reach the page. Such a line goes through the run path
     instead, where the character is skipped and reported. */
  function hasUntranslatable(line) {
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (isSpace(c)) continue;
      if (kindOf(c, "en") === "other") return true;
    }
    return false;
  }

  function translateLine(line, warnings, tables, grade, scripts, srcs, units, pageLang) {
    var out = [], breaks = [], i = 0, n = line.length, skipSpace = false;
    var g2 = grade === "g2" ? englishGrade2() : null;
    if (g2 && !/[\u0900-\u097F]/.test(line) && !hasUntranslatable(line)) {
      var whole = grade2Run(line, g2);
      if (tables.indexOf("en2") < 0) tables.push("en2");
      whole.cells.forEach(function (c, ci) {
        scripts.push(c === "0" ? null : "en");
        srcs.push(c === "0" ? "" : (whole.src[ci] || ""));
        units.push(c === "0" ? -1 : ((whole.unit && whole.unit[ci] >= 0) ? whole.unit[ci] : -1));
        breaks.push(false);
      });
      return { cells: whole.cells, breaks: breaks };
    }
    /* a line that is Hindi carries Hindi punctuation, even if it opens with a bracket.
       A line of nothing but digits and marks in a Hindi document is Hindi too. */
    var lastKind, runUnit = 0;
    if (/[\u0900-\u097F]/.test(line)) lastKind = "hi";
    else if (pageLang === "hi" && !/[A-Za-z]/.test(line)) lastKind = "hi";
    else lastKind = "en";
    while (i < n) {
      var ch = line[i];
      if (isSpace(ch)) {
        /* a space right after a Hindi dash is not written: rule 11 */
        if (skipSpace) { skipSpace = false; i++; continue; }
        out.push("0"); scripts.push(null); srcs.push(""); units.push(-1); breaks.push(false); i++; continue;
      }
      var kind = kindOf(ch, lastKind);
      if (kind === "other") {
        /* one whole character, not half of a surrogate pair: the page describes it later */
        var whole = String.fromCodePoint(line.codePointAt(i));
        warnings.push(whole);
        i += whole.length;
        continue;
      }
      var j = i;
      while (j < n) {
        var c = line[j];
        if (isSpace(c)) break;
        if (kindOf(c, kind) !== kind) break;
        j++;
      }
      var run = line.slice(i, j);
      var res;
      if (kind === "hi") res = Hindi.translate(run);
      else if (g2) res = grade2Run(run, g2);
      else res = English.translate(run);
      (res.warnings || []).forEach(function (w) { warnings.push(w); });
      var runUnits = unitsFor(run, res, runUnit);
      runUnit = runUnits.last;
      /* a Hindi dash takes no space on either side: the space already written before it comes
         back out, and the one after it is skipped (rule 11, NIEPVD) */
      if (kind === "hi" && /^[\u2013\u2014]+$/.test(run)) {
        if (out.length && out[out.length - 1] === "0") {
          out.pop(); scripts.pop(); srcs.pop(); units.pop(); breaks.pop();
        }
        skipSpace = true;
      }
      for (var ci = 0; ci < res.cells.length; ci++) {
        scripts.push(res.cells[ci] === "0" ? null : kind);
        srcs.push(res.cells[ci] === "0" ? "" : ((res.src && res.src[ci]) || ""));
        units.push(res.cells[ci] === "0" ? -1 : runUnits.list[ci]);
        breaks.push(res.cells[ci] === "0" ? false : !!((res.breaks && res.breaks[ci])));
      }
      out = out.concat(res.cells);
      var tag = kind === "hi" ? "hi" : (g2 ? "en2" : "en");
      if (tables.indexOf(tag) < 0) tables.push(tag);
      lastKind = kind;
      i = j;
    }
    return { cells: out, breaks: breaks };
  }

  /* Returns one entry per source line, each an array of dot strings. */
  function translate(text, opts) {
    opts = opts || {};
    var grade = opts.grade === "g2" ? "g2" : "g1";
    /* The character count is the length of the text the page was given, with CRLF counted
       as one line break and nothing trimmed: newlines and trailing spaces are characters
       too, so the number on the page matches what the reader pasted. */
    var raw = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
    /* one count per character the reader typed: an emoji is one character, not two */
    var charCount = 0;
    for (var ci = 0; ci < raw.length; ci++) {
      var code = raw.codePointAt(ci);
      if (code > 0xFFFF) ci++;
      charCount++;
    }
    var src = normalise(text, opts.lang);
    var lines = src.split("\n");
    var warnings = [], tables = [], out = [], cells = 0, blankRun = 0, scriptLines = [], srcLines = [], unitLines = [], breakLines = [];
    for (var i = 0; i < lines.length; i++) {
      var lineScripts = [], lineSrcs = [], lineUnits = [];
      var resForLine = translateLine(lines[i], warnings, tables, grade, lineScripts, lineSrcs, lineUnits, opts.lang);
      var cellsForLine = resForLine.cells;
      if (!cellsForLine.length) {
        /* keep a single blank line between paragraphs, not a column of them */
        blankRun++;
        if (blankRun > 1) continue;
      } else blankRun = 0;
      out.push(cellsForLine);
      scriptLines.push(lineScripts);
      srcLines.push(lineSrcs);
      unitLines.push(lineUnits);
      breakLines.push(resForLine.breaks || []);
      cells += cellsForLine.length;
    }
    /* trailing blank line adds nothing */
    while (out.length && out[out.length - 1].length === 0) { out.pop(); scriptLines.pop(); srcLines.pop(); unitLines.pop(); breakLines.pop(); }
    return {
      lines: out,
      scripts: scriptLines,
      srcs: srcLines,
      units: unitLines,
      breaks: breakLines,
      cells: cells,
      characters: charCount,
      warnings: warnings,
      warningChars: warnings.filter(function (w, k, a) { return a.indexOf(w) === k; }),
      tables: tables
    };
  }

  return { translate: translate, normalise: normalise };
}));
