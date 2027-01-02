/* Read an Excel sheet, without Excel and without a library.

   A .xlsx is a zip of XML, and the page already has a zip reader for Word and ePub files. All
   that is needed is the shared strings table and the first worksheet: a cell is either a number
   written in the sheet, or an index into the shared strings. The reader is deliberately small:
   values only, no formulas, no styles, no pictures, because a braille table needs the values. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Xlsx = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function dep(name) {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    if (typeof global !== 'undefined' && global[name]) return global[name];
    return null;
  }

  function unescapeXml(s) {
    return String(s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCodePoint(parseInt(d, 10)); })
      .replace(/&amp;/g, '&');
  }

  /* the text of every shared string, in order */
  function sharedStrings(xml) {
    var out = [];
    var items = String(xml || '').match(/<si\b[\s\S]*?<\/si>/g) || [];
    for (var i = 0; i < items.length; i++) {
      var parts = items[i].match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      var text = '';
      for (var k = 0; k < parts.length; k++) {
        text += unescapeXml(parts[k].replace(/<[^>]+>/g, ''));
      }
      out.push(text);
    }
    return out;
  }

  /* "B7" is column 2, row 7 */
  function columnOf(ref) {
    var letters = String(ref || '').replace(/[^A-Z]/gi, '').toUpperCase();
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  function sheetRows(xml, shared) {
    var rows = [];
    var rowMatches = String(xml || '').match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
    for (var r = 0; r < rowMatches.length; r++) {
      var cells = rowMatches[r].match(/<c\b[^>]*>[\s\S]*?<\/c>|<c\b[^>]*\/>/g) || [];
      var row = [];
      for (var c = 0; c < cells.length; c++) {
        var tag = cells[c];
        var ref = (tag.match(/\br="([A-Z]+[0-9]+)"/) || [])[1] || '';
        var type = (tag.match(/\bt="([^"]+)"/) || [])[1] || '';
        var value = '';
        if (type === 's') {
          var v = (tag.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          value = shared[parseInt(v, 10)] || '';
        } else if (type === 'inlineStr') {
          var is = (tag.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || '';
          value = unescapeXml(is.replace(/<[^>]+>/g, ''));
        } else {
          var v2 = (tag.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          value = v2 === undefined ? '' : unescapeXml(v2);
        }
        var at = ref ? columnOf(ref) : row.length;
        while (row.length < at) row.push('');
        row[at] = String(value);
      }
      rows.push(row);
    }
    return rows;
  }

  async function extract(file) {
    var lib = dep('Zip');
    if (!lib) throw new Error('no zip reader');
    var buf = await file.arrayBuffer();
    var z = lib.open(buf);
    var names = z.names();
    var sharedName = names.filter(function (n) { return /sharedStrings\.xml$/i.test(n); })[0];
    var sheetName = names.filter(function (n) { return /worksheets\/sheet1\.xml$/i.test(n); })[0]
      || names.filter(function (n) { return /worksheets\/.*\.xml$/i.test(n); }).sort()[0];
    if (!sheetName) throw new Error('no sheet');
    var shared = sharedName ? sharedStrings(await z.text(sharedName)) : [];
    var rows = sheetRows(await z.text(sheetName), shared);
    /* a ragged sheet is padded to its widest row, so every row has the same columns */
    var width = 0, i;
    for (i = 0; i < rows.length; i++) if (rows[i].length > width) width = rows[i].length;
    for (i = 0; i < rows.length; i++) {
      while (rows[i].length < width) rows[i].push('');
    }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
  }

  return { extract: extract, sharedStrings: sharedStrings, sheetRows: sheetRows, columnOf: columnOf };
}));
