/* Write a .docx in the page, so the text taken out of a .brf can be handed on in a format
   every office suite opens. A .docx is a zip; this one is written with no compression at
   all, which every reader of the format accepts, and with the three parts Word insists on:
   the content types, the package relationship, and the document. No library. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocxOut = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8(s) { return new TextEncoder().encode(s); }

  /* Stored (method 0) zip: local header, data, then the central directory and its end
     record. Sizes and offsets are 32-bit, which is ample for a document of text. */
  function zipStore(files) {
    var parts = [], central = [], offset = 0;
    function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
    function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
    for (var i = 0; i < files.length; i++) {
      var name = utf8(files[i].name), data = files[i].data, crc = crc32(data);
      var local = [].concat(
        u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0)
      );
      parts.push(new Uint8Array(local), name, data);
      central.push({ name: name, crc: crc, size: data.length, offset: offset });
      offset += local.length + name.length + data.length;
    }
    var cd = [], cdStart = offset, cdLen = 0;
    for (var k = 0; k < central.length; k++) {
      var e = central[k];
      var head = [].concat(
        u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0),
        u32(e.crc), u32(e.size), u32(e.size), u16(e.name.length), u16(0), u16(0),
        u16(0), u16(0), u32(0), u32(e.offset)
      );
      cd.push(new Uint8Array(head), e.name);
      cdLen += head.length + e.name.length;
    }
    var end = [].concat(
      u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length),
      u32(cdLen), u32(cdStart), u16(0)
    );
    var all = parts.concat(cd, [new Uint8Array(end)]);
    var total = 0;
    for (var j = 0; j < all.length; j++) total += all[j].length;
    var out = new Uint8Array(total), at = 0;
    for (var m = 0; m < all.length; m++) { out.set(all[m], at); at += all[m].length; }
    return out;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  function documentXml(text) {
    var lines = String(text == null ? "" : text).replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    var body = "";
    for (var i = 0; i < lines.length; i++) {
      body += '<w:p><w:r><w:t xml:space="preserve">' + esc(lines[i]) + '</w:t></w:r></w:p>';
    }
    return HEAD +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' + body + '<w:sectPr/></w:body></w:document>';
  }

  function contentTypes() {
    return HEAD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>';
  }

  function rels() {
    return HEAD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';
  }

  function build(text) {
    return zipStore([
      { name: "[Content_Types].xml", data: utf8(contentTypes()) },
      { name: "_rels/.rels", data: utf8(rels()) },
      { name: "word/document.xml", data: utf8(documentXml(text)) }
    ]);
  }

  return { build: build, crc32: crc32, documentXml: documentXml };
}));
