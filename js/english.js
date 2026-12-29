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
  var PUNCT = {
    ".": "256", ",": "2", "?": "26", "!": "235", ";": "23", ":": "25", "'": "3", "-": "36",
    "(": "2356", ")": "2356", "/": "34", "\"": "356", "&": "12346", "*": "35", "+": "346",
    "=": "123456", "_": "456", "@": "4", "$": "4 256", "%": "4 25 1234", "…": "3 3 3",
    "“": "236", "”": "356", "‘": "6 236", "’": "356 3", "–": "6 36", "—": "6 36", "°": "4 356"
  };
  var NUMSIGN = "3456", CAPSIGN = "6", LETSIGN = "56";
  var DIGIT = { "1": "1", "2": "12", "3": "14", "4": "145", "5": "15", "6": "124", "7": "1245", "8": "125", "9": "24", "0": "245" };

  function cells(str) { return str.split(" "); }

  function translate(text) {
    var out = [], warn = [], i = 0, n = text.length, inNumber = false, afterNumber = false;
    var words = text.split(/(\s+)/);
    words.forEach(function (chunk) {
      if (!chunk) return;
      if (/^\s+$/.test(chunk)) { out.push("0"); inNumber = false; afterNumber = false; return; }
      var letters = chunk.replace(/[^A-Za-z]/g, "");
      var allCaps = letters.length > 1 && letters === letters.toUpperCase();
      if (allCaps) out.push(CAPSIGN, CAPSIGN);
      for (var k = 0; k < chunk.length; k++) {
        var c = chunk[k], low = c.toLowerCase(), d;
        if (LETTERS[low]) {
          if (afterNumber) { out.push(LETSIGN); afterNumber = false; }
          if (letters.length === 1 && "aio".indexOf(low) < 0 && chunk.length === 1) out.push(LETSIGN);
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
        d = PUNCT[c];
        if (d) { out = out.concat(cells(d)); inNumber = false; afterNumber = false; continue; }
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
