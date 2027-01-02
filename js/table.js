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

  /* rows: [[text, text, ...], ...]; opts.translate(text) -> cells for one cell of the table */
  function build(rows, opts) {
    opts = opts || {};
    var cols = opts.cols || 40;
    var translate = typeof opts.translate === 'function' ? opts.translate : null;
    var list = rows || [];
    if (!list.length || !translate) return { blocks: [], width: 0, tooWide: false, cols: cols };

    var cells = [], widths = [], i, j;
    for (i = 0; i < list.length; i++) {
      var row = [];
      for (j = 0; j < list[i].length; j++) {
        var c = translate(String(list[i][j] || ''));
        if (!c) c = ['0'];
        row.push(c);
        if (!widths[j] || c.length > widths[j]) widths[j] = c.length;
      }
      cells.push(row);
    }
    var width = 0;
    for (j = 0; j < widths.length; j++) width += widths[j] + (j ? GAP : 0);
    var tooWide = width > cols;

    function lineOf(row) {
      var out = [];
      for (var k = 0; k < widths.length; k++) {
        if (k) for (var g = 0; g < GAP; g++) out.push('0');
        var cell = row[k] || [];
        for (var q = 0; q < cell.length; q++) out.push(cell[q]);
        for (var p = cell.length; p < widths[k]; p++) out.push('0');
      }
      return out;
    }

    var blocks = [], breaks = [];
    for (i = 0; i < cells.length; i++) {
      blocks.push(lineOf(cells[i]));
      breaks.push([]);
      /* the rule under the first row, when there is more than one row to set */
      if (i === 0 && cells.length > 1 && opts.headerRule !== false) {
        var rule = [];
        for (var r = 0; r < width; r++) rule.push(RULE);
        blocks.push(rule);
        breaks.push([]);
      }
    }
    return { blocks: blocks, breaks: breaks, width: width, tooWide: tooWide, cols: cols, rows: cells.length, columns: widths.length };
  }

  return { build: build, parse: parse, parseLine: parseLine, separatorOf: separatorOf };
}));
