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

  /* one line of CSV: commas, with "quoted, commas" allowed and "" for a quote inside one */
  function parseLine(line) {
    var out = [], cur = '', inQuotes = false, i;
    for (i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',' || ch === '\t') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function parse(text) {
    var raw = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var rows = [];
    for (var i = 0; i < raw.length; i++) {
      if (!raw[i].trim()) continue;
      rows.push(parseLine(raw[i]).map(function (c) { return String(c).trim(); }));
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

  return { build: build, parse: parse, parseLine: parseLine };
}));
