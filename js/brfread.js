/* Read a .brf back into text.

   A .brf is a fixed-layout page: cells in North American Braille ASCII, wrapped at a set
   number of cells per line, pages separated by a form feed, with a left margin, a top
   margin, filler blank lines and a page number on the last line. All of that furniture is
   removed before one character is read: the page number line, the blank lines that only
   fill a page, the form feeds and the margin.

   What can and cannot be undone:
   - Hindi (Bharati) and English Grade 1 reverse cell by cell, because every cell comes from
     a character. The tables here are the same tables the page translates with, read
     backwards, so the two directions cannot drift apart.
   - Contracted English Grade 2 cannot be read cell by cell at all: ⠮ is "the", not three
     letters. That is left to liblouis, which translates the other way with the same table
     (lw_back); its answer is a best guess where a letter stands before a full stop.
   - A line break inside a paragraph is not the reader's own break. The page joins a line
     to the next when the next word would not have fitted on it, which is the rule the
     writer used to break it, so the paragraphs come back as they went in. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BrfRead = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function dep(name) {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    if (typeof global !== 'undefined' && global[name]) return global[name];
    return null;
  }

  /* ---------- cells: braille ASCII back to dot numbers ---------- */
  var REV = null;
  function dotsOf(ch) {
    if (!REV) {
      REV = {};
      var B = dep('BRF');
      var MAP = (B && B.MAP) || {};
      for (var k in MAP) if (REV[MAP[k]] === undefined) REV[MAP[k]] = k;
    }
    var d = REV[ch];
    return d === undefined ? null : d;
  }

  function uniOf(ch) {
    var d = dotsOf(ch);
    if (!d) return ch;
    var m = 0;
    for (var i = 0; i < d.length; i++) m |= 1 << (parseInt(d[i], 10) - 1);
    return String.fromCharCode(0x2800 + m);
  }

  function uniDots(d) {
    if (d === "0") return "\u2800";
    var m = 0;
    for (var i = 0; i < d.length; i++) m |= 1 << (parseInt(d[i], 10) - 1);
    return String.fromCharCode(0x2800 + m);
  }

  /* ---------- the page: furniture out, lines in reading order ---------- */
  function parse(src) {
    var text = String(src == null ? "" : src).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var chunks = text.split("\f");
    while (chunks.length && !/[^ \t\n]/.test(chunks[chunks.length - 1])) chunks.pop();

    var pages = [], cols = 0, numbered = 0, topMargin = 0;
    for (var p = 0; p < chunks.length; p++) {
      var lines = chunks[p].split("\n").map(function (l) { return l.replace(/[ \t]+$/, ""); });
      /* every page ends with a line break before its form feed */
      if (lines.length && lines[lines.length - 1] === "") lines.pop();
      /* The top margin is blank lines at the head of every page, and it is the same number
         on each of them: the first page measures it, and later pages lose only that many,
         so a real blank line a page happens to start with is not thrown away. */
      var lead = 0;
      while (lead < lines.length && !lines[lead].trim()) lead++;
      if (p === 0) topMargin = lead;
      lines = lines.slice(p === 0 ? lead : Math.min(lead, topMargin));
      var number = 0;
      if (lines.length) {
        var last = lines[lines.length - 1];
        /* the page number: the number sign and the digit letters, right aligned */
        if (/^ *#[a-j]+$/.test(last)) {
          number = parseInt(last.replace(/^ *#/, "").split("").map(function (c) {
            return String("abcdefghij".indexOf(c));
          }).join(""), 10);
          cols = Math.max(cols, last.length);
          numbered++;
          lines.pop();
          /* the blank lines under the text are the page's filler, never the reader's */
          while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        }
      }
      pages.push({ number: number, lines: lines });
    }

    /* the left margin is the indent every text line carries */
    var indent = 0, seen = false;
    pages.forEach(function (pg) {
      pg.lines.forEach(function (l) {
        if (!l.trim()) return;
        var n = l.match(/^ */)[0].length;
        if (!seen) { indent = n; seen = true; } else if (n < indent) indent = n;
      });
    });

    var widest = 0;
    pages.forEach(function (pg) {
      pg.lines.forEach(function (l) { if (l.length - indent > widest) widest = l.length - indent; });
    });
    /* a page number line is exactly as wide as the page, so it gives the cells per line
       even when no line of text reaches the edge */
    var usable = cols ? Math.max(1, cols - indent) : Math.max(1, widest);

    var out = [], cells = 0;
    pages.forEach(function (pg) {
      pg.lines.forEach(function (l) {
        var line = l.length > indent ? l.slice(indent) : "";
        var join = false, space = true;
        if (line && out.length) {
          var prev = out[out.length - 1];
          if (prev.cells) {
            var k = 0;
            while (k < line.length && line[k] === " ") k++;
            var word = 0;
            while (k < line.length && line[k] !== " ") { k++; word++; }
            /* a Hindi dash opens a line and takes no space on either side */
            var dash = /^--/.test(line);
            join = dash || prev.cells.length + 1 + word > usable || prev.cells.length >= usable;
            space = !dash;
          }
        }
        if (line) cells += line.length;
        out.push({ cells: line, join: join, space: space });
      });
    });

    return { lines: out, cols: cols, usable: usable, pages: pages.length, numbered: numbered, indent: indent, cells: cells };
  }

  /* ---------- putting the lines back together ---------- */
  function assemble(parsed, texts) {
    var s = "", i;
    for (i = 0; i < parsed.lines.length; i++) {
      var t = texts[i] == null ? "" : String(texts[i]);
      if (i === 0) { s = t; continue; }
      var line = parsed.lines[i];
      if (!line.cells) { s += "\n"; continue; }
      var joins = line.join && parsed.lines[i - 1].cells;
      s += (joins ? (line.space ? " " : "") : "\n") + t;
    }
    return s
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s+|\s+$/g, "");
  }

  function unicodeLines(parsed) {
    return parsed.lines.map(function (l) {
      var s = "";
      for (var i = 0; i < l.cells.length; i++) {
        var d = dotsOf(l.cells[i]);
        s += d === null ? "\u2800" : uniDots(d);
      }
      return s;
    });
  }

  /* ---------- Hindi (Bharati Braille 2.1), cell by cell ---------- */
  var HI = null;
  function hiTables() {
    if (HI) return HI;
    var H = dep('HindiBraille') || {};
    var CELLS = H.CELLS || {}, ASCII = H.ASCII || {};

    /* the consonants, then the letters the table keeps as their own character: ऩ ऱ ऴ and
       the seven with a nukta built in (क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़) */
    var CONS_ORDER = ("क ख ग घ ङ च छ ज झ ञ ट ठ ड ढ ण त थ द ध न प फ ब भ म य र ल व श ष स ह " +
      "\u0929 \u0931 \u0934 \u0958 \u0959 \u095A \u095B \u095C \u095D \u095E \u095F").split(" ");
    var NUKTA_LETTER = /^[\u0929\u0931\u0934\u0958-\u095F]$/;
    var VOWEL_ORDER = ["अ", "आ", "इ", "ई", "उ", "ऊ", "ए", "ऐ", "ओ", "औ", "ऋ", "ॐ", "ऍ", "ऎ", "ऑ", "ऒ", "ऌ", "ॠ", "ॡ"];
    var MATRA_ORDER = ["ा", "ि", "ी", "ु", "ू", "े", "ै", "ो", "ौ", "ं", "ँ", "ः", "ृ", "ॄ", "ॅ", "ॉ", "ॆ", "ॊ", "ॢ", "ॣ", "ऽ"];
    var DIGIT_ORDER = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];

    var cons = {}, vowel = {}, matra = {}, digit = {}, nukta = {}, latin = {};
    var seq = {};   /* dots key -> { ch, kind } */

    function put(map, dots, ch) { if (map[dots] === undefined) map[dots] = ch; }

    CONS_ORDER.forEach(function (c) { if (CELLS[c]) put(cons, CELLS[c], c); });
    /* two conjuncts are one cell each and have no entry of their own in the table */
    put(cons, "12345", "\u0915\u094D\u0937");     /* क्ष */
    put(cons, "156", "\u091C\u094D\u091E");       /* ज्ञ */
    VOWEL_ORDER.forEach(function (c) { if (CELLS[c]) put(vowel, CELLS[c], c); });
    MATRA_ORDER.forEach(function (c) { if (CELLS[c]) put(matra, CELLS[c], c); });
    DIGIT_ORDER.forEach(function (c) { if (CELLS[c]) put(digit, CELLS[c], c); });
    Object.keys(CELLS).forEach(function (c) {
      if (!NUKTA_LETTER.test(c)) return;            /* a letter the nukta is built into */
      if (CELLS[c].indexOf(" ") >= 0) put(nukta, CELLS[c], c);
      else put(cons, CELLS[c], c);
    });
    for (var a in ASCII) {
      if (a.length === 1 && /[a-z]/.test(a) && ASCII[a].indexOf(" ") < 0) put(latin, ASCII[a], a);
    }

    /* punctuation: the mark in contact with a word, the mark standing alone (dot 4), and
       the forms the Indian table gives to quotes and brackets. */
    var PUNCT = [
      ["4 256", "."], ["4 235", "!"], ["4 2", ","], ["4 23", ";"], ["4 25", ":"],
      ["4 236", "\""], ["4 3", "'"], ["4 2356", "("], ["4 2356 3", "]"], ["4 2356 23", "}"],
      ["4 6 2356", "["], ["4 56 2356", "{"],
      ["256", "।"], ["235", "!"], ["2", ","], ["23", ";"], ["25", ":"],
      ["236", "\""], ["356", "\""], ["356 3", "'"], ["6 236", "'"],
      ["2356", "("], ["2356 3", "]"], ["6 2356", "["], ["56 2356", "{"], ["2356 23", "}"],
      ["36 36", "\u2014"], ["46", "."]
    ];
    /* symbols that live in the Indian table as symbols, never as letters */
    var SYM = {};
    Object.keys(ASCII).forEach(function (c) {
      if (/^[A-Za-z]$/.test(c)) return;
      if (c === "0" || /^[1-9]$/.test(c)) return;
      SYM[c] = ASCII[c];
    });

    function key(dots) { return dots; }
    function addSeq(dots, ch, kind) {
      if (!dots) return;
      if (seq[key(dots)] === undefined) seq[key(dots)] = { ch: ch, kind: kind };
    }
    /* longest first: a nukta letter or a bracketed form must win over its first cell */
    Object.keys(SYM).forEach(function (c) { if (SYM[c].indexOf(" ") >= 0) addSeq(SYM[c], c, "punct"); });
    PUNCT.forEach(function (p) { if (p[0].indexOf(" ") >= 0) addSeq(p[0], p[1], "punct"); });
    Object.keys(nukta).forEach(function (d) { if (d.indexOf(" ") >= 0) addSeq(d, nukta[d], "cons"); });
    Object.keys(cons).forEach(function (d) { if (d.indexOf(" ") >= 0) addSeq(d, cons[d], "cons"); });
    Object.keys(vowel).forEach(function (d) { if (d.indexOf(" ") >= 0) addSeq(d, vowel[d], "vowel"); });
    Object.keys(matra).forEach(function (d) { if (d.indexOf(" ") >= 0) addSeq(d, matra[d], "matra"); });
    /* one cell at a time: a letter first, because a cell that the Indian table gives to
       both a letter and a symbol is a letter in Hindi text (ड and ¤ share one cell) */
    Object.keys(cons).forEach(function (d) { if (d.indexOf(" ") < 0) addSeq(d, cons[d], "cons"); });
    Object.keys(vowel).forEach(function (d) { if (d.indexOf(" ") < 0) addSeq(d, vowel[d], "vowel"); });
    Object.keys(matra).forEach(function (d) { if (d.indexOf(" ") < 0) addSeq(d, matra[d], "matra"); });
    PUNCT.forEach(function (p) { if (p[0].indexOf(" ") < 0) addSeq(p[0], p[1], "punct"); });
    Object.keys(SYM).forEach(function (c) { if (SYM[c].indexOf(" ") < 0) addSeq(SYM[c], c, "punct"); });

    /* One cell is both the comma and the avagraha, and the matra pass above claimed it. In
       Hindi prose a mark after a word is a comma far more often than an avagraha, and a .brf
       the page itself wrote has to read back as the text that went in, so the comma takes the
       cell here. The forward table still writes ऽ into it. */
    if (seq["2"]) seq["2"] = { ch: ",", kind: "punct" };

    HI = {
      cons: cons, vowel: vowel, matra: matra, digit: digit, nukta: nukta, latin: latin, seq: seq,
      /* the marks that may sit inside a number without a second number sign */
      num: { "46": ".", "2": ",", "25": ":", "34": "/", "36": "-", "45": "^" },
      numsym: { "4 16": "*" }
    };
    return HI;
  }

  function hiAt(cells, i, len) {
    var T = hiTables(), parts = [];
    for (var k = 0; k < len; k++) {
      var d = dotsOf(cells[i + k]);
      if (d === null) return null;
      parts.push(d);
    }
    var hit = T.seq[parts.join(" ")];
    return hit ? { ch: hit.ch, kind: hit.kind, len: len } : null;
  }

  function hiLine(cells) {
    var T = hiTables();
    var i = 0, n = cells.length, out = "", unknown = 0;
    var inNum = false, latinRun = false, last = "none", round = 0;

    function bracket(ch) {
      if (ch === "(" || ch === ")") {
        if (round > 0) { round--; return ")"; }
        round++;
        return "(";
      }
      return ch;
    }

    while (i < n) {
      var ch = cells[i];
      if (ch === " ") { out += " "; last = "none"; inNum = false; latinRun = false; i++; continue; }
      var d = dotsOf(ch);
      if (d === null) { out += uniOf(ch); unknown++; i++; continue; }

      if (d === "3456") { inNum = true; last = "none"; i++; continue; }

      if (inNum) {
        if (T.digit[d]) { out += T.digit[d]; last = "digit"; i++; continue; }
        if (T.num[d]) { out += T.num[d]; last = "digit"; i++; continue; }
        if (d === "4" && i + 1 < n && dotsOf(cells[i + 1]) === "16") {
          out += "*"; last = "digit"; i += 2; continue;
        }
        inNum = false;
      }

      if (latinRun) {
        if (T.latin[d]) { out += T.latin[d]; i++; continue; }
        latinRun = false;
      }

      /* dot 6 is the visarga inside a Devanagari word and the capital sign before Latin */
      if (d === "6") {
        var s6 = hiAt(cells, i, 3) || hiAt(cells, i, 2);
        if (s6) { out += bracket(s6.ch); last = s6.kind; i += s6.len; continue; }
        if (last === "cons" || last === "matra" || last === "vowel" || last === "sign") {
          out += "\u0903"; last = "sign"; i++; continue;
        }
        latinRun = true; i++; continue;
      }

      /* dot 4 is the halant written before its letter, or the dot-4 form of a mark */
      if (d === "4") {
        var nx = i + 1 < n ? dotsOf(cells[i + 1]) : null;
        var nc = nx === null ? null : T.cons[nx];
        if (nc) { out += nc + "\u094D"; last = "cons"; i += 2; continue; }
        var p3 = hiAt(cells, i, 3), p2 = hiAt(cells, i, 2);
        var pm = (p3 && p3.kind === "punct") ? p3 : (p2 && p2.kind === "punct") ? p2 : null;
        if (pm) { out += bracket(pm.ch); last = "punct"; i += pm.len; continue; }
        out += uniOf(ch); unknown++; i++; continue;
      }

      /* dot 5 is the nukta written before its letter, or a letter of its own */
      if (d === "5") {
        var q2 = hiAt(cells, i, 2), q3 = hiAt(cells, i, 3);
        var qm = (q3 && q3.kind !== "punct") ? q3 : q2;
        if (qm) { out += qm.ch; last = qm.kind; i += qm.len; continue; }
        var nx2 = i + 1 < n ? dotsOf(cells[i + 1]) : null;
        if (nx2 !== null && T.nukta["5 " + nx2]) { out += T.nukta["5 " + nx2]; last = "cons"; i += 2; continue; }
        if (nx2 !== null && T.cons[nx2]) { out += T.cons[nx2] + "\u093C"; last = "cons"; i += 2; continue; }
        out += uniOf(ch); unknown++; i++; continue;
      }

      /* the dot-1 separator before an independent vowel that follows a consonant */
      if (d === "1" && i + 1 < n) {
        var nxd = dotsOf(cells[i + 1]);
        if (nxd !== null && T.vowel[nxd] && T.matra[nxd] === undefined) {
          last = "sep"; i++; continue;
        }
      }

      var m = hiAt(cells, i, 3) || hiAt(cells, i, 2) || hiAt(cells, i, 1);
      if (!m) { out += uniOf(ch); unknown++; last = "none"; i++; continue; }

      if (m.kind === "vowel") {
        /* a dependent sign after a consonant, an independent vowel elsewhere */
        var asMatra = T.matra[d];
        if (last === "cons" && asMatra) { out += asMatra; last = "matra"; }
        else { out += m.ch; last = "vowel"; }
        i += m.len;
        continue;
      }
      var got = m.ch;
      if (got === "?" || got === "\"") {
        /* one cell carries both the question mark and the opening quote */
        var beforeH = out.slice(-1), afterH = i + 1 < n ? dotsOf(cells[i + 1]) : null;
        if (afterH === "6" && i + 2 < n) afterH = dotsOf(cells[i + 2]);
        var wordH = afterH !== null && !!(T.cons[afterH] || T.vowel[afterH]);
        got = (!/[\u0900-\u097F]/.test(beforeH) && wordH) ? "\"" : "?";
      }
      out += bracket(got);
      last = m.kind;
      i += m.len;
    }
    return { text: out, unknown: unknown };
  }

  /* ---------- English Grade 1, cell by cell ---------- */
  var EN = null;
  function enTables() {
    if (EN) return EN;
    var E = dep('EnglishBraille') || {};
    var LETTERS = E.LETTERS || {}, PUNCT = E.PUNCT || {};
    var DIGIT = { "1": "1", "2": "12", "3": "14", "4": "145", "5": "15", "6": "124", "7": "1245", "8": "125", "9": "24", "0": "245" };
    var digit = {}, letter = {}, punct = {}, repertoire = {};
    for (var k in DIGIT) { digit[DIGIT[k]] = k; repertoire[k] = 1; }
    for (var l in LETTERS) { letter[LETTERS[l]] = l; repertoire[LETTERS[l]] = 1; }
    for (var p in PUNCT) {
      punct[PUNCT[p]] = p;
      PUNCT[p].split(" ").forEach(function (x) { repertoire[x] = 1; });
    }
    /* one cell, one character: the table gives a cell to both the straight quote and the
       curly one, so the plain form is what a recovered text gets */
    punct["356"] = "\""; punct["6 2356"] = "\"";
    punct["6 236"] = "'"; punct["3"] = "'"; punct["6 36"] = "\u2013";
    repertoire["6"] = 1; repertoire["56"] = 1; repertoire["3456"] = 1; repertoire["0"] = 1;
    EN = { letter: letter, digit: digit, punct: punct, repertoire: repertoire };
    return EN;
  }

  function enAt(cells, i, len) {
    var T = enTables(), parts = [];
    for (var k = 0; k < len; k++) {
      var d = dotsOf(cells[i + k]);
      if (d === null) return null;
      parts.push(d);
    }
    var hit = T.punct[parts.join(" ")];
    return hit === undefined ? null : { ch: hit, len: len };
  }

  function enLine(cells, openPassage) {
    var T = enTables();
    var i = 0, n = cells.length, out = "", unknown = 0;
    var inNum = false, caps = false, passage = !!openPassage, allCaps = !!openPassage;

    while (i < n) {
      var ch = cells[i];
      if (ch === " ") {
        out += " "; inNum = false; caps = false;
        if (!passage) allCaps = false;
        i++;
        continue;
      }
      var d = dotsOf(ch);
      if (d === null) { out += uniOf(ch); unknown++; i++; continue; }

      if (inNum) {
        if (T.digit[d]) { out += T.digit[d]; i++; continue; }
        if (d === "256") { out += "."; i++; continue; }
        if (d === "2") { out += ","; i++; continue; }
        inNum = false;
      }

      var ind = (d === "6" || d === "56" || d === "3456");
      if (ind) {
        var m = enAt(cells, i, 3) || enAt(cells, i, 2);
        if (m) { out += m.ch; caps = false; if (!passage) allCaps = false; i += m.len; continue; }
      }

      if (d === "3456") { inNum = true; i++; continue; }
      if (d === "56") { i++; continue; }                 /* letter sign: no character */
      if (d === "6") {
        var nx = i + 1 < n ? dotsOf(cells[i + 1]) : null;
        if (nx === "6") {
          /* three capital signs open a passage, two mark one word: our own page writes the
             word form, other tools write the passage, and both are read here */
          var nx2 = i + 2 < n ? dotsOf(cells[i + 2]) : null;
          if (nx2 === "6") { passage = true; allCaps = true; i += 3; continue; }
          allCaps = true; i += 2; continue;
        }
        if (passage && nx === "3") { passage = false; allCaps = false; i += 2; continue; }
        caps = true; i++; continue;
      }

      var p = enAt(cells, i, 1);
      if (!p) p = enAt(cells, i, 2) || enAt(cells, i, 3);
      if (p) {
        /* ⠦ is both the question mark and an opening quote: a quote when it opens a word
           and no word stands before it, a question mark everywhere else */
        var got = p.ch;
        if (d === "236") {
          var before = out.slice(-1), after = i + 1 < n ? dotsOf(cells[i + 1]) : null;
          /* a capital sign sits between the quote and the word it opens */
          if (after === "6" && i + 2 < n) after = dotsOf(cells[i + 2]);
          var word = after !== null && !!T.letter[after];
          got = (!/[A-Za-z0-9]/.test(before) && word) ? "\"" : "?";
        }
        out += got; caps = false; if (!passage) allCaps = false; i += p.len; continue;
      }

      var letter = T.letter[d];
      if (letter) {
        out += (caps || allCaps) ? letter.toUpperCase() : letter;
        caps = false;
        i++;
        continue;
      }
      out += uniOf(ch); unknown++; i++;
    }
    return { text: out, unknown: unknown, open: passage };
  }

  /* ---------- what the file is, when nobody said ---------- */
  /* Cells are the same in Hindi and in English, so a .brf does not carry its language. Two
     things tell them apart, and neither guesses at words: a capital sign is English (Bharati
     Braille has no capitals, and its dot 6 is a visarga inside a word, never at a word's
     start), and a cell the English reader cannot read at all means the file is not plain
     English Grade 1. */
  function enUnknown(parsed) {
    var n = 0;
    parsed.lines.forEach(function (l) { n += enLine(l.cells).unknown; });
    return n;
  }

  function capsLike(parsed) {
    var n = 0;
    parsed.lines.forEach(function (l) {
      for (var i = 0; i < l.cells.length; i++) {
        if (dotsOf(l.cells[i]) !== "6") continue;
        var prev = i > 0 ? dotsOf(l.cells[i - 1]) : "0";
        var next = i + 1 < l.cells.length ? dotsOf(l.cells[i + 1]) : null;
        if ((prev === "0" || prev === "6") && next !== null && next !== "6") n++;
      }
    });
    return n;
  }

  /* Contracted English is the case where a cell the Grade 1 table cannot read is a whole
     word or a group of letters: the page sends those to the engine instead. */
  function looksContracted(parsed) {
    return enUnknown(parsed) > 0;
  }

  function guess(parsed) {
    if (capsLike(parsed) > 0) return "en";
    return enUnknown(parsed) > 0 ? "hi" : "en";
  }

  /* ---------- the three ways in ---------- */
  function read(parsed, lang) {
    var conv = lang === "hi" ? hiLine : enLine;
    var texts = [], unknown = 0, open = false;
    parsed.lines.forEach(function (l) {
      var r = conv(l.cells, open);
      texts.push(r.text);
      unknown += r.unknown;
      open = r.open;
    });
    return { text: assemble(parsed, texts), unknown: unknown, lang: lang };
  }

  /* the same lines, ready for the liblouis back-translation */
  /* A capital passage opened on one line and closed on another is lost when each line goes
     to the engine on its own, so the state is carried across: an open passage is opened
     again at the head of the next line. */
  function passageOpen(line) {
    var open = false, i = 0, n = line.length;
    while (i < n) {
      var d = dotsOf(line[i]);
      var d1 = i + 1 < n ? dotsOf(line[i + 1]) : null;
      var d2 = i + 2 < n ? dotsOf(line[i + 2]) : null;
      if (d === "6" && d1 === "6" && d2 === "6") { open = true; i += 3; continue; }
      if (d === "6" && d1 === "3" && open) { open = false; i += 2; continue; }
      i++;
    }
    return open;
  }

  function fromEngine(parsed, back) {
    var lines = unicodeLines(parsed);
    var texts = [], open = false;
    for (var i = 0; i < lines.length; i++) {
      var u = lines[i];
      if (!u.trim()) { texts.push(""); continue; }
      if (open) u = "\u2820\u2820\u2820" + u;
      texts.push(back(u));
      open = passageOpen(lines[i]);
    }
    return { text: assemble(parsed, texts), unknown: 0, lang: "en", engine: true };
  }

  return {
    parse: parse, read: read, assemble: assemble, unicodeLines: unicodeLines,
    looksContracted: looksContracted, guess: guess, fromEngine: fromEngine,
    dotsOf: dotsOf, uniDots: uniDots
  };
}));
