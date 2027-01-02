/* A table, set in braille.

   Columns have to line up: a table whose second column starts in a different place on every
   row is not a table. So every cell is translated first, the widest cell in each column sets
   that column's width, and the rows are padded to it. The header row is followed by a rule of
   dots 3-6, which is how a braille table draws a line under its headings.

   The engine knows nothing about the page: hand it rows of text and a translator, and it
   gives back the lines of cells. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Table = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var GAP = 2;          /* blank cells between two columns */
  var RULE = "36";      /* dots 3-6: the line under the headings */

  /* One line of a table. A column ends at the separator, and a separator inside "quotes" is
     part of the text, not a new column; "" inside a quoted field is one quote. */
  function parseLine(line, sep) {
    var cut = sep || ',';
    var out = [], cur = '', inQuotes = false, i;
    for (i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === cut) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /* Which character separates the columns here. A table from a spreadsheet is copied with
     tabs; a table typed on a phone has no Tab key, so a comma, a semicolon or a pipe all do
     the same job. The first line with something on it decides for the whole table, so every
     row is cut the same way. */
  function separatorOf(lines, allowComma) {
    for (var i = 0; i < lines.length; i++) {
      var l = String(lines[i] || '');
      if (!l.trim()) continue;
      if (l.indexOf('\t') >= 0) return '\t';
      if (l.indexOf('|') >= 0) return '|';
      /* a comma is a comma in ordinary writing, so it only separates columns in a file that
         is a .csv by name; a typed table uses Tab or the pipe */
      if (allowComma && l.indexOf(',') >= 0) return ',';
      return '\t';
    }
    return '\t';
  }

  function parse(text, allowComma) {
    var raw = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var sep = separatorOf(raw, allowComma);
    var rows = [];
    for (var i = 0; i < raw.length; i++) {
      if (!raw[i].trim()) continue;
      rows.push(parseLine(raw[i], sep).map(function (c) { return String(c).trim(); }));
    }
    return rows;
  }

  /* rows: [[text, text, ...], ...]; opts.translate(text) -> cells for one cell of the table.

     A table wider than the line is not thrown away: the blank cells between the columns go
     first, then the widest column is narrowed a cell at a time, and a cell that no longer fits
     its column carries on below itself, in its own column. That is how a braille table keeps
     its columns under a narrow page, and it is what lets a table inside a Word file sit where
     it was written instead of being read out as lines of words. */
  function build(rows, opts) {
    opts = opts || {};
    var cols = opts.cols || 40;
    var translate = typeof opts.translate === 'function' ? opts.translate : null;
    var list = rows || [];
    if (!list.length || !translate) return { blocks: [], width: 0, tooWide: false, cols: cols };

    var cells = [], i, j, n = 0;
    for (i = 0; i < list.length; i++) {
      var row = [];
      for (j = 0; j < list[i].length; j++) {
        var c = translate(String(list[i][j] || ''));
        if (!c || !c.length) c = ['0'];
        row.push(c);
        if (j + 1 > n) n = j + 1;
      }
      cells.push(row);
    }
    for (i = 0; i < cells.length; i++) while (cells[i].length < n) cells[i].push(['0']);
    if (!n) return { blocks: [], width: 0, tooWide: false, cols: cols };

    var widths = [], gap = opts.gap != null ? opts.gap : GAP, j2;
    for (j = 0; j < n; j++) {
      widths[j] = 1;
      for (i = 0; i < cells.length; i++) if (cells[i][j].length > widths[j]) widths[j] = cells[i][j].length;
    }
    function total() {
      var w = gap * (n - 1);
      for (var k = 0; k < n; k++) w += widths[k];
      return w;
    }
    /* the longest word in each column: a column is not narrowed past it, so a word is not cut
       in half while there is room anywhere else to give */
    var wordMax = [];
    for (j = 0; j < n; j++) {
      wordMax[j] = 1;
      for (i = 0; i < cells.length; i++) {
        var run = 0;
        for (var k = 0; k < cells[i][j].length; k++) {
          if (cells[i][j][k] === '0') { if (run > wordMax[j]) wordMax[j] = run; run = 0; }
          else run++;
        }
        if (run > wordMax[j]) wordMax[j] = run;
      }
    }
    var narrowed = false;
    if (total() > cols && gap > 1) { gap = 1; narrowed = true; }
    function shrink(floorOf) {
      while (total() > cols) {
        var worst = -1, worstW = 0;
        for (j2 = 0; j2 < n; j2++) {
          if (widths[j2] <= floorOf(j2)) continue;
          if (widths[j2] > worstW) { worstW = widths[j2]; worst = j2; }
        }
        if (worst < 0) return false;
        widths[worst]--;
        narrowed = true;
      }
      return true;
    }
    /* first down to the longest word, then, only if there is no other way, past it */
    if (!shrink(function (j3) { return Math.max(4, wordMax[j3]); })) {
      shrink(function () { return 4; });
    }
    var width = total();
    var tooWide = width > cols;

    /* one cell of a table, wrapped inside its own column on the blank cells between words */
    function wrapCell(cell, w) {
      var lines = [], cur = [], word = [], i3, c3;
      function place() {
        if (!word.length) return;
        if (cur.length) {
          if (cur.length + 1 + word.length <= w) { cur.push('0'); cur = cur.concat(word); word = []; return; }
          lines.push(cur);
          cur = [];
        }
        while (word.length > w) { lines.push(word.slice(0, w)); word = word.slice(w); }
        cur = word.slice();
        word = [];
      }
      for (i3 = 0; i3 < cell.length; i3++) {
        c3 = cell[i3];
        if (c3 === '0') { place(); continue; }
        word.push(c3);
      }
      place();
      if (cur.length) lines.push(cur);
      return lines.length ? lines : [[]];
    }

    var blocks = [], breaks = [], k3;
    for (i = 0; i < cells.length; i++) {
      var parts = [], height = 1;
      for (j = 0; j < n; j++) {
        var wrapped = wrapCell(cells[i][j], widths[j]);
        parts.push(wrapped);
        if (wrapped.length > height) height = wrapped.length;
      }
      for (var L = 0; L < height; L++) {
        var line = [];
        for (j = 0; j < n; j++) {
          if (j) for (var g = 0; g < gap; g++) line.push('0');
          var seg = parts[j][L] || [];
          for (k3 = 0; k3 < seg.length; k3++) line.push(seg[k3]);
          for (k3 = seg.length; k3 < widths[j]; k3++) line.push('0');
        }
        blocks.push(line);
        breaks.push([]);
        /* the rule under the first row, when there is more than one row to set */
        if (i === 0 && cells.length > 1 && opts.headerRule !== false && L === height - 1) {
          var rule = [];
          for (k3 = 0; k3 < width; k3++) rule.push(RULE);
          blocks.push(rule);
          breaks.push([]);
        }
      }
    }
    return {
      blocks: blocks, breaks: breaks, width: width, tooWide: tooWide, cols: cols,
      rows: cells.length, columns: n, gap: gap, narrowed: narrowed
    };
  }

  return { build: build, parse: parse, parseLine: parseLine, separatorOf: separatorOf };
}));
