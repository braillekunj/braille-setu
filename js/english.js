/* English braille, UEB Grade 1 (uncontracted). The translator is Grade 1 only; the Grade 2
   contractions are taught in the lessons (js/lessons-en-g2.js) and are not applied here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EnglishBraille = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";
  var LETTERS = {
    a: "1", b: "12", c: "14", d: "145", e: "15", f: "124", g: "1245", h: "125", i: "24", j: "245",
    k: "13", l: "123", m: "134", n: "1345", o: "135", p: "1234", q: "12345", r: "1235", s: "234",
    t: "2345", u: "136", v: "1236", w: "2456", x: "1346", y: "13456", z: "1356"
  };
  /* UEB Grade 1 punctuation and symbols, read off liblouis 3.40.0 en-ueb-g1.ctb. */
  var PUNCT = {
    ".": "256", ",": "2", "?": "236", "!": "235", ";": "23", ":": "25", "'": "3", "-": "36",
    "(": "5 126", ")": "5 345", "/": "456 34", "\"": "6 2356", "&": "4 12346", "*": "5 35",
    "+": "5 235", "=": "5 2356", "_": "46 36", "@": "4 1", "$": "4 234", "%": "46 356",
    "#": "456 1456", "<": "4 126", ">": "4 345", "|": "456 1256", "~": "4 35", "^": "4 26",
    "[": "46 126", "]": "46 345", "`": "46 16", "{": "456 126", "}": "456 345",
    "\u2026": "256 256 256", "\\": "456 16", "\u201c": "236", "\u201d": "356", "\u2018": "6 236", "\u2019": "3",
    "\u2013": "6 36", "\u2014": "6 36", "\u00b0": "45 245",
    "\u00d7": "5 236", "\u00f7": "5 34", "\u00a9": "45 14", "\u00ae": "45 1235",
    "\u2122": "45 2345", "\u00a7": "45 234", "\u00b6": "45 1234", "\u2022": "456 256",
    "\u2032": "2356", "\u2033": "2356 2356", "\u00b7": "4 16"
  };
  var NUMSIGN = "3456", CAPSIGN = "6", LETSIGN = "56";
  var DIGIT = { "1": "1", "2": "12", "3": "14", "4": "145", "5": "15", "6": "124", "7": "1245", "8": "125", "9": "24", "0": "245" };

  function cells(str) { return str.split(" "); }

  function translate(text) {
    var out = [], warn = [], i = 0, n = text.length, inNumber = false, afterNumber = false;
    /* true when the next quotation mark would open: at the start of the text or after a space */
    var opening = true;
    var words = text.split(/(\s+)/);
    words.forEach(function (chunk) {
      if (!chunk) return;
      if (/^\s+$/.test(chunk)) { out.push("0"); inNumber = false; afterNumber = false; opening = true; return; }
      var letters = chunk.replace(/[^A-Za-z]/g, "");
      var allCaps = letters.length > 1 && letters === letters.toUpperCase();
      if (allCaps) out.push(CAPSIGN, CAPSIGN);
      for (var k = 0; k < chunk.length; k++) {
        var c = chunk[k], low = c.toLowerCase(), d;
        if (LETTERS[low]) {
          if (afterNumber) { out.push(LETSIGN); afterNumber = false; }
          if (c !== low && !allCaps) out.push(CAPSIGN);
          out.push(LETTERS[low]);
          inNumber = false;
          continue;
        }
        if (DIGIT[c]) {
          if (!inNumber) { out.push(NUMSIGN); inNumber = true; }
          out.push(DIGIT[c]);
          afterNumber = true;
          continue;
        }
        /* a decimal point or a thousands comma stays inside the number. A sign of operation
           does not: UEB repeats the numeric indicator after × and ÷, as the table does. */
        if (inNumber && (c === "." || c === ",")) {
          out = out.concat(cells(PUNCT[c]));
          afterNumber = true;
          continue;
        }
        /* a quotation mark opens or closes, so a reader can hear which end it is */
        if (c === "\"") {
          out = out.concat(cells(opening ? "236" : "356"));
          inNumber = false; afterNumber = false; opening = false;
          continue;
        }
        d = PUNCT[c];
        if (d) { out = out.concat(cells(d)); inNumber = false; afterNumber = false; opening = false; continue; }
        warn.push(c);
        inNumber = false;
      }
      inNumber = false;
    });
    return { cells: out, warnings: warn };
  }

  function toUnicode(cs) {
    return cs.map(function (c) {
      if (c === "0") return "\u2800";
      var m = 0;
      for (var i = 0; i < c.length; i++) m |= 1 << (parseInt(c[i], 10) - 1);
      return String.fromCharCode(0x2800 + m);
    }).join("");
  }

  return { translate: translate, toUnicode: toUnicode, LETTERS: LETTERS, PUNCT: PUNCT };
}));
