/* BRF writer for embossers.
   One braille cell per character position, lines are never padded (a padded line prints
   blank cells), pages are separated by a form feed, and the page number is the last line
   of the page, right aligned, written with the braille number sign. A 25-line page
   therefore carries 25 lines of text plus that number line. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BRF = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var MAP = {
    "0": " ", "1": "A", "12": "B", "14": "C", "145": "D", "15": "E", "124": "F", "1245": "G",
    "125": "H", "24": "I", "245": "J", "13": "K", "123": "L", "134": "M", "1345": "N", "135": "O",
    "1234": "P", "12345": "Q", "1235": "R", "234": "S", "2345": "T", "136": "U", "1236": "V",
    "2456": "W", "1346": "X", "13456": "Y", "1356": "Z", "356": "0", "2": "1", "23": "2", "25": "3",
    "256": "4", "26": "5", "235": "6", "2356": "7", "236": "8", "35": "9", "3": "'", "4": "@",
    "5": "\"", "6": ",", "16": "*", "12356": "(", "23456": ")", "34": "/", "36": "-", "346": "+",
    "45": "^", "46": ".", "56": ";", "156": ":", "246": "[", "1246": "$", "2346": "!", "12346": "&",
    "3456": "#", "1256": "\\", "1456": "?", "12456": "]", "123456": "=", "456": "_", "345": ">", "126": "<",
    "146": "%", "1346": "X"
  };
  var DIGIT = { "1": "a", "2": "b", "3": "c", "4": "d", "5": "e", "6": "f", "7": "g", "8": "h", "9": "i", "0": "j" };

  function charFor(dots) { return dots === "0" ? " " : (MAP[dots] || "?"); }
  function lineText(cells) { var s = ""; for (var i = 0; i < cells.length; i++) s += charFor(cells[i]); return s; }

  /* Greedy word wrap: a word is a run of cells between blank cells. A cell marked in
     `breaks` may start a line even with no blank cell before it, which is how a braille dash
     opens a line and keeps the word after it whole (Bharati Braille rule 11). */
  function wrapLine(cells, cols, breaks, splits) {
    var lines = [], cur = [], word = [], gap = 0;
    function flushWord() {
      if (!word.length) return;
      if (!cur.length) {
        /* blank cells at the head of a line are a paragraph indent, and they stay: a word
           that does not fit after them carries on to the next line without them */
        for (var g = 0; g < gap; g++) cur.push("0");
        if (cur.length + word.length <= cols) {
          cur = cur.concat(word);
        } else {
          var room = Math.max(1, cols - cur.length);
          if (splits) splits.push(lines.length);
          lines.push(cur.concat(word.slice(0, room)));
          word = word.slice(room);
          while (word.length > cols) { if (splits) splits.push(lines.length); lines.push(word.slice(0, cols)); word = word.slice(cols); }
          cur = word.slice();
        }
      } else if (cur.length + gap + word.length <= cols) {
        for (var g = 0; g < gap; g++) cur.push("0");
        cur = cur.concat(word);
      } else {
        lines.push(cur);
        cur = [];
        while (word.length > cols) { if (splits) splits.push(lines.length); lines.push(word.slice(0, cols)); word = word.slice(cols); }
        cur = word.slice();
      }
      word = [];
      gap = 0;
    }
    for (var i = 0; i < cells.length; i++) {
      if (cells[i] === "0") { flushWord(); gap++; continue; }
      if (breaks && breaks[i] && word.length) { flushWord(); gap = 0; }
      word.push(cells[i]);
    }
    flushWord();
    if (cur.length) lines.push(cur);
    if (!lines.length) lines.push([]);
    return lines;
  }

  function pageNumberLine(number, cols) {
    var s = "#" + String(number).split("").map(function (d) { return DIGIT[d] || d; }).join("");
    if (s.length >= cols) return s.slice(-cols);
    return new Array(cols - s.length + 1).join(" ") + s;
  }

  /* blocks: array of cell arrays, one per source line. layout() stops at the pages, so a
     book can put its contents page in front of a chapter and number the whole thing once;
     write() turns finished pages into the file an embosser reads. */
  function layout(blocks, opts, breaks) {
    opts = opts || {};
    var cols = Math.max(10, Math.min(100, opts.cols || 40));
    var rows = Math.max(4, Math.min(60, opts.rows || 25));
    var numbered = opts.pageNumbers !== false;
    var topMargin = Math.max(0, Math.min(rows - 2, parseInt(opts.topMargin, 10) || 0));
    var leftMargin = Math.max(0, Math.min(cols - 5, parseInt(opts.leftMargin, 10) || 0));
    var usable = cols - leftMargin;
    var indent = new Array(leftMargin + 1).join(" ");
    var lines = [], i, k, splits = [];
    for (i = 0; i < blocks.length; i++) {
      var here = [];
      var wrapped = wrapLine(blocks[i] || [], usable, breaks && breaks[i], here);
      var base = lines.length;
      for (k = 0; k < wrapped.length; k++) lines.push(wrapped[k]);
      /* a word that had to be broken is remembered by the line it broke on, so the check
         before printing can name the page without walking the text again */
      for (k = 0; k < here.length; k++) splits.push(base + here[k]);
    }
    if (!lines.length) lines.push([]);

    var textRows = rows - (numbered ? 1 : 0) - topMargin;
    if (textRows < 1) textRows = 1;
    var pages = [], cur = [];
    for (i = 0; i < lines.length; i++) {
      cur.push(lines[i]);
      if (cur.length === textRows) { pages.push(cur); cur = []; }
    }
    if (cur.length) pages.push(cur);
    return {
      pages: pages, lines: lines.length, splits: splits, cols: cols, rows: rows, numbered: numbered,
      topMargin: topMargin, leftMargin: leftMargin, usableCols: usable, textRows: textRows,
      indent: indent
    };
  }

  /* The file itself: one page after another, every page filled to its last line, the number
     on the bottom line, a form feed between pages. startAt numbers the first page. */
  function write(pages, opts, startAt) {
    opts = opts || {};
    var cols = Math.max(10, Math.min(100, opts.cols || 40));
    var rows = Math.max(4, Math.min(60, opts.rows || 25));
    var numbered = opts.pageNumbers !== false;
    var topMargin = Math.max(0, Math.min(rows - 2, parseInt(opts.topMargin, 10) || 0));
    var leftMargin = Math.max(0, Math.min(cols - 5, parseInt(opts.leftMargin, 10) || 0));
    var indent = new Array(leftMargin + 1).join(" ");
    var textRows = rows - (numbered ? 1 : 0) - topMargin;
    if (textRows < 1) textRows = 1;
    var first = parseInt(startAt, 10);
    if (!(first > 0)) first = 1;
    var out = "", i, k;
    for (i = 0; i < pages.length; i++) {
      for (k = 0; k < topMargin; k++) out += "\r\n";
      for (k = 0; k < pages[i].length; k++) out += indent + lineText(pages[i][k]) + "\r\n";
      for (k = pages[i].length; k < textRows; k++) out += "\r\n";
      if (numbered) out += pageNumberLine(first + i, cols) + "\r\n";
      out += "\f";
    }
    return out;
  }

  function build(blocks, opts, breaks) {
    var laid = layout(blocks, opts, breaks);
    return {
      text: write(laid.pages, opts),
      pages: laid.pages, pageCount: laid.pages.length, lines: laid.lines, splits: laid.splits,
      cols: laid.cols, rows: laid.rows, numbered: laid.numbered,
      topMargin: laid.topMargin, leftMargin: laid.leftMargin, usableCols: laid.usableCols
    };
  }

  /* ---------- what a book needs ---------- */
  /* In braille a new paragraph starts two blank cells in. That is the rule, not an option, so
     the two cells are in the .brf itself and therefore on the embossed page. A paragraph
     starts where the text starts one: a new line, a blank line, or a new sentence after a
     full stop inside a long run. Where it is not clear, nothing is indented: a wrong indent
     in the middle of a sentence is worse than a missing one. The book and the single page
     share this, so a chapter and a page of text indent the same way. */
  var SENT_MARK = { "256": 1, "236": 1, "235": 1 };

  function paragraphBlocks(result, opts) {
    var indent = opts.indent || 0;
    var blankBetween = !!opts.blankBetween;
    /* a heading is not a paragraph: it is centred or set at the margin, never two cells in,
       so the lines named here take no indent */
    var noIndent = opts.noIndentLines || null;
    var lines = result.lines || [], brks = result.breaks || [];
    var blocks = [], breaks = [], paraSeen = false;
    lines.forEach(function (line, li) {
      var src = brks[li] || [];
      var cuts = [], i;
      for (i = 0; i < line.length; i++) {
        if (!SENT_MARK[line[i]]) continue;
        var j = i + 1, blanks = 0;
        while (j < line.length && line[j] === "0") { j++; blanks++; }
        if (blanks > 0 && j < line.length) { cuts.push(j); i = j - 1; }
      }
      var from = 0;
      cuts.push(line.length);
      for (var c = 0; c < cuts.length; c++) {
        var to = cuts[c];
        var piece = line.slice(from, to);
        var pbrk = src.slice(from, to);
        from = to;
        if (!piece.length) { blocks.push([]); breaks.push([]); continue; }
        if (blankBetween && paraSeen) { blocks.push([]); breaks.push([]); }
        var head = [];
        if (indent > 0 && !(noIndent && noIndent[li]) && !(piece.length === 1 && piece[0] === "0")) {
          for (var k = 0; k < indent; k++) { head.push("0"); pbrk.unshift(false); }
        }
        blocks.push(head.concat(piece));
        breaks.push(pbrk);
        paraSeen = true;
      }
    });
    return { blocks: blocks, breaks: breaks };
  }

  return {
    build: build, layout: layout, write: write, paragraphBlocks: paragraphBlocks,
    wrapLine: wrapLine, lineText: lineText, charFor: charFor, MAP: MAP
  };
}));
