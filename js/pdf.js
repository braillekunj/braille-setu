/* Read the text out of a .pdf in the page, for the PDFs a computer made.

   A .pdf is a set of objects: each page names the stream that draws it, and that stream is
   mostly text-drawing instructions. The text in those instructions is written in the font's
   own codes, and the font says which letter each code means in a ToUnicode table, which is
   itself a compressed stream. Both streams are inflated with DecompressionStream, so there is
   no library, nothing is fetched and nothing leaves the device.

   What this cannot do is read a page that is only a picture: a scan has no text in it, and
   there is no OCR here. That case is reported as it is, never guessed at. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pdf = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function latin1(bytes) {
    var out = "", step = 8192, i, j;
    for (i = 0; i < bytes.length; i += step) {
      var part = bytes.subarray(i, Math.min(i + step, bytes.length));
      out += String.fromCharCode.apply(null, part);
    }
    return out;
  }

  async function inflate(bytes, raw) {
    if (typeof DecompressionStream === "undefined") throw new Error("no DecompressionStream");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(raw ? "deflate-raw" : "deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function hex(n, width) {
    var s = n.toString(16).toUpperCase();
    while (s.length < width) s = "0" + s;
    return s;
  }

  /* <00480069> is one letter per four hex digits, most significant byte first */
  function utf16(hexText) {
    var out = "", i;
    for (i = 0; i + 4 <= hexText.length; i += 4) {
      out += String.fromCharCode(parseInt(hexText.substr(i, 4), 16));
    }
    return out;
  }

  /* ---------- the objects ---------- */
  /* The file is read as one byte per character, so a position in the string is a byte offset
     and a stream can be cut out of it exactly. */
  function parse(buf) {
    var text = latin1(new Uint8Array(buf));
    var objs = {}, re = /(\d+)\s+(\d+)\s+obj\b/g, m;
    while ((m = re.exec(text))) {
      var num = parseInt(m[1], 10);
      var bodyStart = re.lastIndex;
      var end = text.indexOf("endobj", bodyStart);
      if (end < 0) end = text.length;
      var body = text.slice(bodyStart, end);
      var sAt = body.indexOf("stream");
      var obj = { dict: sAt >= 0 ? body.slice(0, sAt) : body, start: -1, stop: -1 };
      if (sAt >= 0) {
        var d = bodyStart + sAt + 6;
        if (text.charAt(d) === "\r") d++;
        if (text.charAt(d) === "\n") d++;
        var e = text.indexOf("endstream", d);
        if (e < 0) e = end;
        if (text.charAt(e - 1) === "\n") e--;
        if (text.charAt(e - 1) === "\r") e--;
        obj.start = d;
        obj.stop = e;
      }
      if (!objs[num]) objs[num] = obj;
      re.lastIndex = end;
    }
    return { text: text, objs: objs };
  }

  function bytesOf(doc, obj) {
    if (!obj || obj.start < 0) return null;
    var u = new Uint8Array(obj.stop - obj.start), i;
    for (i = 0; i < u.length; i++) u[i] = doc.text.charCodeAt(obj.start + i) & 255;
    return u;
  }

  async function streamText(doc, obj) {
    var u = bytesOf(doc, obj);
    if (!u) return "";
    if (/\/FlateDecode/.test(obj.dict)) {
      try { u = await inflate(u, false); }
      catch (e) {
        try { u = await inflate(u, true); } catch (e2) { return ""; }
      }
    }
    return latin1(u);
  }

  /* a name, a number or a reference: "12 0 R" is object 12 */
  function refOf(dict, key) {
    var m = new RegExp("/" + key + "\\s+(\\d+)\\s+\\d+\\s+R").exec(dict || "");
    return m ? parseInt(m[1], 10) : null;
  }

  function refsOf(dict, key) {
    var m = new RegExp("/" + key + "\\s*(\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R)").exec(dict || "");
    if (!m) return [];
    var out = [], re = /(\d+)\s+\d+\s+R/g, r;
    while ((r = re.exec(m[1]))) out.push(parseInt(r[1], 10));
    return out;
  }

  /* ---------- the font's own table: code to letter ---------- */
  function cmapOf(text) {
    var map = {}, twoByte = false;
    var cs = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(text);
    if (cs) {
      var first = /<([0-9A-Fa-f]+)>/.exec(cs[1]);
      if (first && first[1].length >= 4) twoByte = true;
    }
    var block, re = /beginbfchar([\s\S]*?)endbfchar/g;
    while ((block = re.exec(text))) {
      var pair = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g, m;
      while ((m = pair.exec(block[1]))) map[m[1].toUpperCase()] = utf16(m[2]);
    }
    re = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((block = re.exec(text))) {
      var line = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]*)>|\[([\s\S]*?)\])/g, m2;
      while ((m2 = line.exec(block[1]))) {
        var lo = parseInt(m2[1], 16), hi = parseInt(m2[2], 16);
        var width = m2[1].length, k;
        if (hi < lo) continue;
        if (m2[3] !== undefined) {
          var dst = m2[3], tail = dst.length >= 4 ? dst.slice(dst.length - 4) : dst;
          var base = parseInt(tail, 16);
          if (!(hi - lo < 65536)) continue;
          for (k = lo; k <= hi; k++) {
            map[hex(k, width)] = utf16(dst.slice(0, dst.length - 4) + hex(base + (k - lo), 4));
          }
        } else {
          var arr = (m2[4] || "").match(/<([0-9A-Fa-f]*)>/g) || [];
          for (k = 0; k < arr.length; k++) map[hex(lo + k, width)] = utf16(arr[k].replace(/[<>]/g, ""));
        }
      }
    }
    return { map: map, twoByte: twoByte, any: Object.keys(map).length > 0 };
  }

  /* ---------- the drawing instructions ---------- */
  function unescapePdf(raw) {
    var bytes = [], i, c, nx, k, oct;
    for (i = 0; i < raw.length; i++) {
      c = raw.charAt(i);
      if (c !== "\\") { bytes.push(c.charCodeAt(0) & 255); continue; }
      nx = raw.charAt(++i);
      if (nx === "n") bytes.push(10);
      else if (nx === "r") bytes.push(13);
      else if (nx === "t") bytes.push(9);
      else if (nx === "b") bytes.push(8);
      else if (nx === "f") bytes.push(12);
      else if (nx === "(" || nx === ")" || nx === "\\") bytes.push(nx.charCodeAt(0));
      else if (nx >= "0" && nx <= "7") {
        oct = nx;
        for (k = 0; k < 2 && /[0-7]/.test(raw.charAt(i + 1)); k++) oct += raw.charAt(++i);
        bytes.push(parseInt(oct, 8) & 255);
      } else if (nx === "\n") { /* a line break after the backslash says nothing */ }
      else bytes.push(nx.charCodeAt(0) & 255);
    }
    return bytes;
  }

  var STATS = { unread: 0, read: 0 };

  function decodeBytes(bytes, cm) {
    if (!cm || !cm.any) {
      STATS.unread += bytes.length;
      return latin1(new Uint8Array(bytes));
    }
    var out = "", step = cm.twoByte ? 2 : 1, i, code, key;
    for (i = 0; i < bytes.length; i += step) {
      code = step === 2 ? ((bytes[i] << 8) | (bytes[i + 1] || 0)) : bytes[i];
      key = hex(code, step * 2);
      /* a one-byte font can write its table with four-digit keys, and the other way round */
      if (cm.map[key] === undefined) key = hex(code, 4);
      if (cm.map[key] !== undefined) { out += cm.map[key]; STATS.read++; }
      else if (step === 1) { out += String.fromCharCode(code); STATS.unread++; }
      else STATS.unread++;
    }
    return out;
  }

  function decodeToken(tok, cm) {
    if (tok.charAt(0) === "<") {
      var hexText = tok.slice(1, -1).replace(/[^0-9A-Fa-f]/g, "");
      var bytes = [];
      for (var i = 0; i + 2 <= hexText.length; i += 2) bytes.push(parseInt(hexText.substr(i, 2), 16));
      return decodeBytes(bytes, cm);
    }
    return decodeBytes(unescapePdf(tok.slice(1, -1)), cm);
  }

  /* The lines of one content stream. A new line starts where the text is moved to a new
     height: Td, TD, T*, or a text matrix with a different last number. */
  function linesOf(content, fonts) {
    var lines = [], cur = "", cm = null, lastY = null, inArray = false, fresh = false;
    var nums = [], name = "";
    var re = /\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]*>|\/[A-Za-z0-9#+._-]+|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z*'"]+|\[|\]/g, m;
    function flush() {
      var t = cur.replace(/\s+$/, "");
      if (t.trim()) lines.push(t);
      cur = "";
    }
    while ((m = re.exec(content))) {
      var t = m[0];
      if (t === "[") { inArray = true; nums = []; continue; }
      if (t === "]") { inArray = false; nums = []; continue; }
      if (t.charAt(0) === "(" || t.charAt(0) === "<") { cur += decodeToken(t, cm); continue; }
      if (t.charAt(0) === "/") { name = t.slice(1); nums = []; continue; }
      if (/^[-+]?[\d.]/.test(t)) {
        var v = parseFloat(t);
        /* inside a TJ array a wide negative gap is a space between words */
        if (inArray && v < -100) cur += " ";
        nums.push(v);
        if (nums.length > 8) nums.shift();
        continue;
      }
      if (t === "Tf") {
        cm = fonts[name] || null;
        nums = [];
        continue;
      }
      if (t === "Tm") {
        var y = nums.length >= 6 ? nums[nums.length - 1] : lastY;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 0.5) flush();
        /* a shaped font is drawn one word at a time, each in its own BT block: the same
           height and a new block means the next word, so a space goes between them */
        else if (fresh && cur && !/\s$/.test(cur)) cur += " ";
        if (y !== null) lastY = y;
        fresh = false;
        nums = [];
        continue;
      }
      if (t === "Td" || t === "TD") {
        /* Chrome moves to the next glyph with Td, so a move is not a space: the space is a
           glyph of its own. Only a move to another height starts a line. */
        var dy = nums.length >= 2 ? nums[nums.length - 1] : 0;
        if (dy !== 0) flush();
        nums = [];
        continue;
      }
      if (t === "T*") { flush(); nums = []; continue; }
      if (t === "'" || t === '"') { flush(); nums = []; continue; }
      if (t === "Tj" || t === "TJ") { nums = []; continue; }
      if (t === "BT") { nums = []; fresh = true; continue; }
      if (t === "ET") { nums = []; continue; }
      nums = [];
    }
    flush();
    return lines;
  }

  /* ---------- the pages, in the order they are read ---------- */
  function pageNumbers(doc) {
    var list = [], num, obj;
    for (num in doc.objs) {
      obj = doc.objs[num];
      if (/\/Type\s*\/Page\b/.test(obj.dict) && !/\/Type\s*\/Pages\b/.test(obj.dict)) {
        list.push(parseInt(num, 10));
      }
    }
    list.sort(function (a, b) { return a - b; });
    return list;
  }

  async function fontsOf(doc, pageDict) {
    var fonts = {}, resNum = refOf(pageDict, "Resources");
    var res = resNum !== null && doc.objs[resNum] ? doc.objs[resNum].dict : pageDict;
    var fm = /\/Font\s*(\d+\s+\d+\s+R|<<[\s\S]*?>>)/.exec(res || "");
    if (!fm) return fonts;
    var fontDict = fm[1];
    if (/^\d/.test(fontDict)) {
      var fnum = parseInt(fontDict, 10);
      fontDict = doc.objs[fnum] ? doc.objs[fnum].dict : "";
    }
    var re = /\/([A-Za-z0-9#+._-]+)\s+(\d+)\s+\d+\s+R/g, m;
    while ((m = re.exec(fontDict))) {
      var f = doc.objs[parseInt(m[2], 10)];
      if (!f) continue;
      var tu = refOf(f.dict, "ToUnicode");
      if (tu === null || !doc.objs[tu]) continue;
      var text = await streamText(doc, doc.objs[tu]);
      if (text) fonts[m[1]] = cmapOf(text);
    }
    return fonts;
  }

  async function extract(file) {
    STATS = { unread: 0, read: 0 };
    var buf = await file.arrayBuffer();
    var doc = parse(buf);
    if (!/^%PDF/.test(doc.text.slice(0, 8))) throw new Error("not a pdf");
    var pages = pageNumbers(doc), out = [], i, k;
    for (i = 0; i < pages.length; i++) {
      var obj = doc.objs[pages[i]];
      var fonts = await fontsOf(doc, obj.dict);
      var contents = refsOf(obj.dict, "Contents");
      var pageLines = [];
      for (k = 0; k < contents.length; k++) {
        var cobj = doc.objs[contents[k]];
        if (!cobj) continue;
        var content = await streamText(doc, cobj);
        if (!content) continue;
        pageLines = pageLines.concat(linesOf(content, fonts));
      }
      if (pageLines.length) out.push(pageLines.join("\n"));
    }
    var text = out.join("\n\n")
      .replace(/[\uFEFF\u0000\uFFFD]/g, "")
      .replace(/ {2,}/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return text;
  }

  /* how much of the text could not be read: a font whose table is missing some of its letters
     leaves codes behind, and the page says so rather than passing them off as text */
  function lastStats() { return { unread: STATS.unread, read: STATS.read }; }

  return { extract: extract, linesOf: linesOf, cmapOf: cmapOf, parse: parse, lastStats: lastStats };
}));
