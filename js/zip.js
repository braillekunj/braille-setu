/* Read a zip in the page, entry by entry. A .docx and an .epub are both zips, and the
   browser can inflate one with DecompressionStream, so there is no library and nothing
   leaves the device. The central directory is read once; each entry is inflated only when
   it is asked for, so a book's pictures are never touched. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Zip = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function u16(dv, at) { return dv.getUint16(at, true); }
  function u32(dv, at) { return dv.getUint32(at, true); }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("no DecompressionStream");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function open(buf) {
    var dv = new DataView(buf), len = buf.byteLength, i;
    var eocd = -1;
    for (i = len - 22; i >= Math.max(0, len - 65557); i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not a zip");
    var count = u16(dv, eocd + 10), off = u32(dv, eocd + 16), at = off;
    var list = [], byName = {};
    for (i = 0; i < count; i++) {
      if (u32(dv, at) !== 0x02014b50) break;
      var method = u16(dv, at + 10);
      var compSize = u32(dv, at + 20);
      var nameLen = u16(dv, at + 28);
      var extraLen = u16(dv, at + 30);
      var commentLen = u16(dv, at + 32);
      var localOff = u32(dv, at + 42);
      var name = new TextDecoder("utf-8").decode(new Uint8Array(buf, at + 46, nameLen));
      if (!byName[name]) {
        var entry = { name: name, method: method, size: compSize, local: localOff };
        byName[name] = entry;
        list.push(entry);
      }
      at += 46 + nameLen + extraLen + commentLen;
    }
    if (!list.length) throw new Error("no entries");

    function names() { return list.map(function (e) { return e.name; }); }
    function has(name) { return !!byName[name]; }

    async function bytes(name) {
      var e = byName[name];
      if (!e) return null;
      var lNameLen = u16(dv, e.local + 26), lExtraLen = u16(dv, e.local + 28);
      var start = e.local + 30 + lNameLen + lExtraLen;
      var raw = new Uint8Array(buf, start, e.size);
      if (e.method === 0) return raw;
      if (e.method === 8) return await inflateRaw(raw);
      throw new Error("unsupported compression");
    }

    async function text(name) {
      var b = await bytes(name);
      return b === null ? null : new TextDecoder("utf-8").decode(b);
    }

    return { names: names, has: has, bytes: bytes, text: text, count: list.length };
  }

  return { open: open };
}));
