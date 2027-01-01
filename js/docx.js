/* Read the text out of a .docx in the page. A .docx is a zip; the browser can inflate it
   with DecompressionStream, so there is no library and nothing leaves the device. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Docx = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function u16(dv, at) { return dv.getUint16(at, true); }
  function u32(dv, at) { return dv.getUint32(at, true); }

  function findEntry(buf, name) {
    var dv = new DataView(buf), len = buf.byteLength, i;
    var eocd = -1;
    for (i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not a zip");
    var count = u16(dv, eocd + 10), off = u32(dv, eocd + 16), at = off;
    for (i = 0; i < count; i++) {
      if (u32(dv, at) !== 0x02014b50) break;
      var method = u16(dv, at + 10);
      var compSize = u32(dv, at + 20);
      var nameLen = u16(dv, at + 28);
      var extraLen = u16(dv, at + 30);
      var commentLen = u16(dv, at + 32);
      var localOff = u32(dv, at + 42);
      var entryName = new TextDecoder("utf-8").decode(new Uint8Array(buf, at + 46, nameLen));
      if (entryName === name) {
        var lNameLen = u16(dv, localOff + 26), lExtraLen = u16(dv, localOff + 28);
        var dataStart = localOff + 30 + lNameLen + lExtraLen;
        return { method: method, start: dataStart, size: compSize };
      }
      at += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  }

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

  async function extract(file) {
    var buf = await file.arrayBuffer();
    var entry = findEntry(buf, "word/document.xml");
    if (!entry) throw new Error("no word/document.xml");
    var bytes = new Uint8Array(buf, entry.start, entry.size);
    var raw;
    if (entry.method === 0) raw = bytes;
    else if (entry.method === 8) raw = await inflateRaw(bytes);
    else throw new Error("unsupported compression");
    return xmlToText(new TextDecoder("utf-8").decode(raw));
  }

  /* Every entry in the zip, so the pictures a book carries can be read out too. */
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

  /* The book as it reads: its paragraphs and its pictures, in the order they come on the page. */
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
    var paras = doc.split(/<w:p[\s>]/).slice(1);
    for (var pi = 0; pi < paras.length; pi++) {
      var body = paras[pi].split("</w:p>")[0];
      /* text and pictures in the order they sit inside the paragraph */
      var parts = body.split(/(<w:drawing\b[\s\S]*?<\/w:drawing>|<w:pict\b[\s\S]*?<\/w:pict>|<w:object\b[\s\S]*?<\/w:object>)/);
      for (var q = 0; q < parts.length; q++) {
        var part = parts[q];
        if (!part) continue;
        if (/^<w:(drawing|pict|object)\b/.test(part)) {
          var rid = (part.match(/r:embed="([^"]+)"/) || part.match(/r:id="([^"]+)"/) || [])[1];
          var target = rid ? rels[rid] : "";
          if (!target) continue;
          var name = "word/" + target;
          var entry = map[name];
          if (!entry) continue;
          var ext = (target.match(/\.([a-z0-9]+)$/i) || ["", ""])[1].toLowerCase();
          var mime = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg"
            : ext === "gif" ? "image/gif" : ext === "bmp" ? "image/bmp"
            : ext === "svg" ? "image/svg+xml" : ext === "webp" ? "image/webp" : "image/" + ext;
          /* the picture's own words, if the file carries them, become its label */
          var descr = (part.match(/<wp:docPr\b[^>]*\bdescr="([^"]*)"/) || [])[1]
            || (part.match(/<wp:docPr\b[^>]*\btitle="([^"]*)"/) || [])[1] || "";
          out.push({
            type: "image", bytes: await readEntry(buf, entry), mime: mime,
            name: target.split("/").pop(), label: decodeEntities(descr)
          });
        } else {
          var text = xmlToText(part);
          if (text.trim()) out.push({ type: "text", text: text });
        }
      }
    }
    return out;
  }

  return { extract: extract, xmlToText: xmlToText, blocks: blocks };
}));
