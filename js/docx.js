/* Read a .docx in the page. A .docx is a zip; the browser can inflate it with
   DecompressionStream, so there is no library and nothing leaves the device.

   Two readings are offered. extract() gives the plain text of the whole file, which is what the
   text box takes. blocks() gives the document as it sits on the page: its paragraphs in order,
   each table whole and where it was written, and each picture where it stands. A braille page
   needs the second reading, because a table whose cells fall out as loose lines is no table. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Docx = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function u16(dv, at) { return dv.getUint16(at, true); }
  function u32(dv, at) { return dv.getUint32(at, true); }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("no DecompressionStream");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    var buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  function decodeEntities(s) {
    return s
      .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCodePoint(parseInt(d, 10)); })
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  }

  function xmlToText(xml) {
    var s = xml
      .replace(/<w:tab\b[^>]*\/?>/g, "\t")
      .replace(/<w:(br|cr)\b[^>]*\/?>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:noBreakHyphen\b[^>]*\/?>/g, "-")
      .replace(/<[^>]+>/g, "");
    s = decodeEntities(s);
    s = s.replace(/\n{2,}/g, "\n").replace(/^\n+/, "").replace(/\n+$/, "");
    return s;
  }

  /* Every entry in the zip, so the document and its pictures are both reachable. */
  function entries(buf) {
    var dv = new DataView(buf), len = buf.byteLength, i;
    var eocd = -1;
    for (i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not a zip");
    var count = u16(dv, eocd + 10), at = u32(dv, eocd + 16);
    var map = {};
    for (i = 0; i < count; i++) {
      if (u32(dv, at) !== 0x02014b50) break;
      var method = u16(dv, at + 10);
      var compSize = u32(dv, at + 20);
      var nameLen = u16(dv, at + 28);
      var extraLen = u16(dv, at + 30);
      var commentLen = u16(dv, at + 32);
      var localOff = u32(dv, at + 42);
      var name = new TextDecoder("utf-8").decode(new Uint8Array(buf, at + 46, nameLen));
      var lNameLen = u16(dv, localOff + 26), lExtraLen = u16(dv, localOff + 28);
      map[name] = { method: method, start: localOff + 30 + lNameLen + lExtraLen, size: compSize };
      at += 46 + nameLen + extraLen + commentLen;
    }
    return map;
  }

  async function readEntry(buf, entry) {
    var bytes = new Uint8Array(buf, entry.start, entry.size);
    if (entry.method === 0) return bytes;
    if (entry.method === 8) return await inflateRaw(bytes);
    throw new Error("unsupported compression");
  }

  async function extract(file) {
    var buf = await file.arrayBuffer();
    var map = entries(buf);
    if (!map["word/document.xml"]) throw new Error("no word/document.xml");
    var doc = new TextDecoder("utf-8").decode(await readEntry(buf, map["word/document.xml"]));
    return xmlToText(doc);
  }

  /* ---------- the document as it sits on the page ---------- */
  /* Word writes a document as a run of paragraphs and tables, and a table holds paragraphs of
     its own. Reading the body one top-level element at a time is what puts a table back where
     it was written, instead of letting its cells fall out as loose lines. An element is
     matched by counting its own opening and closing tags, so a table inside a table or a
     paragraph inside a text box does not end the one around it. */
  function emptyTag(text) { return /\/>$/.test(text); }

  function findEnd(src, tag, afterOpen) {
    var re = new RegExp("<(/?)w:" + tag + "\\b[^>]*>", "g");
    re.lastIndex = afterOpen;
    var depth = 1, m;
    while ((m = re.exec(src))) {
      if (emptyTag(m[0])) continue;                      /* an empty element opens nothing */
      if (m[1] === "/") { depth--; if (!depth) return re.lastIndex; }
      else depth++;
    }
    return src.length;
  }

  function topItems(doc) {
    var from = 0;
    var body = doc.indexOf("<w:body");
    if (body >= 0) { var gt = doc.indexOf(">", body); from = gt < 0 ? 0 : gt + 1; }
    var items = [], re = /<(\/?)w:(p|tbl)\b[^>]*>/g, m;
    re.lastIndex = from;
    while ((m = re.exec(doc))) {
      if (m[1] === "/") continue;
      var tag = m[2], start = m.index;
      var end = emptyTag(m[0]) ? re.lastIndex : findEnd(doc, tag, re.lastIndex);
      items.push({ tag: tag, xml: doc.slice(start, end) });
      re.lastIndex = end;
    }
    return items;
  }

  /* A heading is a paragraph with a heading style or an outline level. Its level is kept so a
     page can give it the room a heading takes, and 0 means it is ordinary text. */
  function headingLevel(pxml) {
    var m = pxml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
    var name = m ? m[1] : "";
    var h = /^heading\s*([1-9])$/i.exec(name) || /^heading([1-9])$/i.exec(name);
    if (h) return Math.min(6, parseInt(h[1], 10));
    if (/^(title|subtitle)$/i.test(name)) return 1;
    var o = pxml.match(/<w:outlineLvl\b[^>]*w:val="([0-9])"/);
    if (o) return Math.min(6, parseInt(o[1], 10) + 1);
    return 0;
  }

  /* The rows of one table, every cell a string. A cell is made of paragraphs, so its words are
     joined into one cell; a merged cell is one cell here, which is what a braille row needs. */
  function tableRows(txml) {
    var rows = [], trRe = /<(\/?)w:tr\b[^>]*>/g, m;
    while ((m = trRe.exec(txml))) {
      if (m[1] === "/") continue;
      var start = m.index;
      var end = emptyTag(m[0]) ? trRe.lastIndex : findEnd(txml, "tr", trRe.lastIndex);
      var rowXml = txml.slice(start, end);
      var cells = [], tcRe = /<(\/?)w:tc\b[^>]*>/g, c;
      while ((c = tcRe.exec(rowXml))) {
        if (c[1] === "/") continue;
        var cs = c.index;
        var ce = emptyTag(c[0]) ? tcRe.lastIndex : findEnd(rowXml, "tc", tcRe.lastIndex);
        var cellXml = rowXml.slice(cs, ce);
        var parts = cellXml.split(/<\/w:p>/), texts = [];
        for (var k = 0; k < parts.length; k++) {
          var t = xmlToText(parts[k]);
          if (t.trim()) texts.push(t.replace(/\s*\n\s*/g, " ").trim());
        }
        cells.push(texts.join(" "));
        tcRe.lastIndex = ce;
      }
      rows.push(cells);
      trRe.lastIndex = end;
    }
    return rows.filter(function (r) {
      return r.some(function (c) { return String(c).trim(); });
    });
  }

  function imageBlock(part, rels) {
    var rid = (part.match(/r:embed="([^"]+)"/) || part.match(/r:id="([^"]+)"/) || [])[1];
    var target = rid ? rels[rid] : "";
    if (!target) return null;
    var ext = (target.match(/\.([a-z0-9]+)$/i) || ["", ""])[1].toLowerCase();
    var mime = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg"
      : ext === "gif" ? "image/gif" : ext === "bmp" ? "image/bmp"
      : ext === "svg" ? "image/svg+xml" : ext === "webp" ? "image/webp" : "image/" + ext;
    /* the picture's own words, if the file carries them, become its label */
    var descr = (part.match(/<wp:docPr\b[^>]*\bdescr="([^"]*)"/) || [])[1]
      || (part.match(/<wp:docPr\b[^>]*\btitle="([^"]*)"/) || [])[1] || "";
    return {
      type: "image", entry: "word/" + target, mime: mime,
      name: target.split("/").pop(), label: decodeEntities(descr)
    };
  }

  async function blocks(file) {
    var buf = await file.arrayBuffer();
    var map = entries(buf);
    if (!map["word/document.xml"]) throw new Error("no word/document.xml");
    var doc = new TextDecoder("utf-8").decode(await readEntry(buf, map["word/document.xml"]));
    var rels = {};
    if (map["word/_rels/document.xml.rels"]) {
      var relXml = new TextDecoder("utf-8").decode(await readEntry(buf, map["word/_rels/document.xml.rels"]));
      var re = /<Relationship\b[^>]*>/g, m;
      while ((m = re.exec(relXml))) {
        var id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
        var target = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
        if (id && target) rels[id] = target.replace(/^\.\.\//, "").replace(/^\//, "");
      }
    }
    var out = [];
    var items = topItems(doc);
    for (var it = 0; it < items.length; it++) {
      var item = items[it];
      if (item.tag === "tbl") {
        var rows = tableRows(item.xml);
        if (rows.length) out.push({ type: "table", rows: rows });
        continue;
      }
      var level = headingLevel(item.xml);
      /* text and pictures in the order they sit inside the paragraph */
      var parts = item.xml.split(/(<w:drawing\b[\s\S]*?<\/w:drawing>|<w:pict\b[\s\S]*?<\/w:pict>|<w:object\b[\s\S]*?<\/w:object>)/);
      var seen = false;
      for (var q = 0; q < parts.length; q++) {
        var part = parts[q];
        if (!part) continue;
        if (/^<w:(drawing|pict|object)\b/.test(part)) {
          var pic = imageBlock(part, rels);
          if (!pic || !map[pic.entry]) continue;
          pic.bytes = await readEntry(buf, map[pic.entry]);
          delete pic.entry;
          out.push(pic);
          continue;
        }
        var text = xmlToText(part);
        if (!text.trim()) continue;
        out.push({ type: "text", text: text, heading: seen ? 0 : level });
        seen = true;
      }
    }
    return out;
  }

  /* The blocks as plain text, with each table left as one blank line, and the place that
     blank line holds, so the caller can put a braille table there afterwards. */
  function textWithTables(list) {
    var lines = [], tables = [], headings = [];
    for (var i = 0; i < (list || []).length; i++) {
      var blk = list[i];
      if (blk.type === "table") {
        tables.push({ line: lines.length, rows: blk.rows });
        lines.push("");
      } else if (blk.type === "text") {
        /* the level is kept with the line, so a page can give a heading the room a heading
           takes; the text itself stays ordinary text */
        if (blk.heading) headings.push({ line: lines.length, level: blk.heading });
        var parts = String(blk.text || "").split("\n");
        for (var k = 0; k < parts.length; k++) lines.push(parts[k]);
      }
    }
    return { text: lines.join("\n"), tables: tables, headings: headings };
  }

  return { extract: extract, xmlToText: xmlToText, blocks: blocks, textWithTables: textWithTables, tableRows: tableRows };
}));
