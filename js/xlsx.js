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


  /* A sheet can carry charts of its own. The chart is not a picture to be traced: its type, its
     title, its categories and its numbers are all written in the file, and they are read here so
     the same chart can be drawn for the fingers from the numbers that made it. */
  function rangeOf(ref) {
    var m = String(ref || '').match(/(?:\[[^\]]*\])?[^!]*!?\$?([A-Z]+)\$?(\d+)?(?::\$?([A-Z]+)\$?(\d+))?/i);
    if (!m) return null;
    var c1 = columnOf(m[1]);
    var c2 = m[3] ? columnOf(m[3]) : c1;
    var r1 = m[2] ? parseInt(m[2], 10) - 1 : 0;
    var r2 = m[4] ? parseInt(m[4], 10) - 1 : r1;
    if (c1 < 0 || c2 < 0) return null;
    return { c1: c1, c2: c2, r1: r1, r2: r2 };
  }

  function pick(xml, tag) {
    var m = String(xml || '').match(new RegExp('<' + tag + '\\b[\\s\\S]*?</' + tag + '>', 'i'));
    return m ? m[0] : '';
  }

  async function charts(file) {
    var lib = dep('Zip');
    if (!lib) throw new Error('no zip reader');
    var buf = await file.arrayBuffer();
    var z = lib.open(buf);
    var names = z.names();
    var chartNames = names.filter(function (n) { return /(^|\/)charts\/[^\/]+\.xml$/i.test(n); }).sort();
    if (!chartNames.length) return [];
    var sheetName = names.filter(function (n) { return /worksheets\/sheet1\.xml$/i.test(n); })[0]
      || names.filter(function (n) { return /worksheets\/.*\.xml$/i.test(n); }).sort()[0];
    if (!sheetName) return [];
    var sharedName = names.filter(function (n) { return /sharedStrings\.xml$/i.test(n); })[0];
    var shared = sharedName ? sharedStrings(await z.text(sharedName)) : [];
    var rows = sheetRows(await z.text(sheetName), shared);
    var out = [];
    for (var i = 0; i < chartNames.length; i++) {
      var xml = await z.text(chartNames[i]);
      if (!xml) continue;
      var kind = '';
      var kinds = ['barChart', 'pieChart', 'doughnutChart', 'lineChart', 'areaChart', 'scatterChart'];
      for (var k = 0; k < kinds.length; k++) {
        /* the chart part may write its elements with the c: prefix or without it */
        if (xml.indexOf('<' + kinds[k]) >= 0 || xml.indexOf('<c:' + kinds[k]) >= 0) { kind = kinds[k]; break; }
      }
      if (!kind) continue;
      var titleTag = pick(xml, 'c:title') || pick(xml, 'title');
      var title = (titleTag.match(/<a:t>([\s\S]*?)<\/a:t>/i) || [])[1] || '';
      var ser = pick(xml, 'c:ser') || pick(xml, 'ser');
      var catRef = (pick(ser, 'c:cat').match(/<c:f>([\s\S]*?)<\/c:f>/i) || [])[1] || '';
      var valRef = (pick(ser, 'c:val').match(/<c:f>([\s\S]*?)<\/c:f>/i) || [])[1] || '';
      var catR = rangeOf(catRef), valR = rangeOf(valRef);
      if (!valR) { out.push({ title: title || ('Chart ' + (i + 1)), kind: kind, ok: false }); continue; }
      var cats = [], vals = [];
      for (var r = valR.r1; r <= valR.r2; r++) {
        var row = rows[r] || [];
        var v = parseFloat(row[valR.c1]);
        if (isNaN(v)) continue;
        vals.push(v);
        cats.push(catR ? String((rows[r] || [])[catR.c1] || '') : String(v));
      }
      out.push({ title: title || ('Chart ' + (i + 1)), kind: kind, ok: vals.length > 0, categories: cats, values: vals });
    }
    return out;
  }

  return { extract: extract, charts: charts, sharedStrings: sharedStrings, sheetRows: sheetRows, columnOf: columnOf };
}));
