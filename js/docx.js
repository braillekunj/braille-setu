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

  return { extract: extract, xmlToText: xmlToText };
}));
