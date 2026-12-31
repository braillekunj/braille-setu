/* Read the text out of a .epub in the page. An .epub is a zip holding an OPF package file
   that lists the XHTML documents in reading order; the spine gives that order and the
   manifest gives each file's name. Every document is unzipped and stripped of its markup
   here, with DecompressionStream, so there is no library and nothing leaves the device.

   Reading order, not file order: a book's chapters are usually numbered, but nothing
   promises that the spine follows the file names, so the spine is what is followed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Epub = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  function zipLib() {
    if (typeof window !== 'undefined' && window.Zip) return window.Zip;
    if (typeof global !== 'undefined' && global.Zip) return global.Zip;
    return null;
  }

  var NAMED = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: "\u00A0",
    mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", lsquo: "\u2018",
    rsquo: "\u2019", ldquo: "\u201C", rdquo: "\u201D", laquo: "\u00AB",
    raquo: "\u00BB", copy: "\u00A9", reg: "\u00AE", trade: "\u2122",
    deg: "\u00B0", middot: "\u00B7", bull: "\u2022", dagger: "\u2020",
    sect: "\u00A7", para: "\u00B6", pound: "\u00A3", euro: "\u20AC",
    yen: "\u00A5", cent: "\u00A2", times: "\u00D7", divide: "\u00F7",
    frac12: "\u00BD", frac14: "\u00BC", frac34: "\u00BE", shy: "",
    ensp: " ", emsp: " ", thinsp: " ", zwnj: "", zwj: ""
  };

  function decodeEntities(s) {
    return s
      .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCodePoint(parseInt(d, 10)); })
      .replace(/&([a-z][a-z0-9]*);/gi, function (m, name) {
        var v = NAMED[name.toLowerCase()];
        return v === undefined ? m : v;
      });
  }

  /* Markup out, text in: a block element starts and ends a line, a break is a line, and
     everything else is thrown away. Nothing is indented or centred, because a .brf is
     written from the text alone. */
  function htmlToText(html) {
    var s = String(html || "")
      .replace(/<\?xml[^>]*\?>/gi, " ")
      .replace(/<!DOCTYPE[^>]*>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(head|script|style|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<br\b[^>]*\/?>/gi, "\n")
      .replace(/<\/t[dh]\s*>/gi, " ")
      .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article|pre|figure|figcaption|dd|dt|table|ul|ol|header|footer)\s*>/gi, "\n")
      .replace(/<(p|div|h[1-6]|li|tr|blockquote|section|article|pre|figure|figcaption|dd|dt|table|ul|ol|header|footer)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "");
    s = decodeEntities(s);
    var lines = s.split("\n");
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/[ \t\u00A0\u2007\u202F]+/g, " ").replace(/^ | $/g, "");
      if (line) out.push(line);
    }
    return out.join("\n");
  }

  function attr(tag, name) {
    var m = tag.match(new RegExp("\\b" + name + "\\s*=\\s*\"([^\"]*)\"", "i"));
    if (!m) m = tag.match(new RegExp("\\b" + name + "\\s*=\\s*'([^']*)'", "i"));
    return m ? m[1] : "";
  }

  function decodePath(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function resolve(dir, href) {
    var path = decodePath(String(href || "").replace(/^\.\//, ""));
    if (path.charAt(0) === "/") return path.slice(1);
    var parts = (dir + path).split("/");
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === "..") out.pop();
      else if (parts[i] !== "." && parts[i] !== "") out.push(parts[i]);
    }
    return out.join("/");
  }

  async function findOpf(z) {
    var container = await z.text("META-INF/container.xml");
    if (container) {
      var m = container.match(/<rootfile\b[^>]*>/i);
      var p = m ? attr(m[0], "full-path") : "";
      if (p && z.has(decodePath(p))) return decodePath(p);
    }
    var names = z.names();
    for (var i = 0; i < names.length; i++) if (/\.opf$/i.test(names[i])) return names[i];
    return "";
  }

  async function htmlFallback(z) {
    var names = z.names().filter(function (n) { return /\.x?html?$/i.test(n); }).sort();
    var parts = [];
    for (var i = 0; i < names.length; i++) {
      var t = htmlToText(await z.text(names[i]));
      if (t.trim()) parts.push(t);
    }
    return parts.join("\n\n");
  }

  async function extract(file) {
    var lib = zipLib();
    if (!lib) throw new Error("no zip reader");
    var buf = await file.arrayBuffer();
    var z = lib.open(buf);
    var opfPath = await findOpf(z);
    if (!opfPath) return await htmlFallback(z);
    var opf = await z.text(opfPath);
    if (!opf) return await htmlFallback(z);
    var dir = opfPath.replace(/[^\/]*$/, "");

    var manifest = {}, order = [];
    var items = opf.match(/<item\b[^>]*>/gi) || [];
    for (var i = 0; i < items.length; i++) {
      var id = attr(items[i], "id"), href = attr(items[i], "href");
      if (id && href) manifest[id] = { href: href, type: attr(items[i], "media-type") };
    }
    var refs = opf.match(/<itemref\b[^>]*>/gi) || [];
    for (var k = 0; k < refs.length; k++) {
      var idref = attr(refs[k], "idref");
      if (idref && manifest[idref]) order.push(resolve(dir, manifest[idref].href));
    }
    if (!order.length) {
      for (var key in manifest) {
        var m = manifest[key];
        if (/xhtml|html/i.test(m.type || "") || /\.x?html?$/i.test(m.href)) order.push(resolve(dir, m.href));
      }
    }

    var parts = [];
    for (var d = 0; d < order.length; d++) {
      if (!z.has(order[d])) continue;
      var html = await z.text(order[d]);
      var text = htmlToText(html);
      if (text.trim()) parts.push(text);
    }
    if (!parts.length) return await htmlFallback(z);
    return parts.join("\n\n");
  }

  return { extract: extract, htmlToText: htmlToText, resolve: resolve, attr: attr };
}));
