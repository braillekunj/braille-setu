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
    "\u2032": "2356", "\u2033": "2356 2356", "\u00b7": "4 16",
    "£": "4 123",
    "€": "4 15",
    "¥": "4 13456",
    "±": "456 235",
    "µ": "46 134",
    "¼": "3456 1 34 145",
    "½": "3456 1 34 12",
    "¾": "3456 14 34 145",
    "≤": "456 4 126",
    "≥": "456 4 345",
    "≠": "5 2356 4 156",
    "∞": "3456 123456",
    "√": "5 146",
    "∑": "6 46 234",
    "→": "56 1256 135",
    "←": "56 1256 246",
    "↑": "56 1256 346",
    "↓": "56 1256 146",
    "✓": "4 146",
    "œ": "135 45 235 15",
    "é": "45 34 15",
    "ü": "45 25 136",
    "ñ": "45 12456 1345",
    "ç": "45 12346 14",
    "ß": "46 2346",
    "Æ": "6 1 6 45 235 15",
    "Ø": "6 4 16 135",
    "Å": "6 45 1246 1",
    "á": "45 34 1",
    "à": "45 16 1",
    "â": "45 146 1",
    "ä": "45 25 1",
    "å": "45 1246 1",
    "è": "45 16 15",
    "ê": "45 146 15",
    "ë": "45 25 15",
    "í": "45 34 24",
    "î": "45 146 24",
    "ï": "45 25 24",
    "ó": "45 34 135",
    "ô": "45 146 135",
    "ö": "45 25 135",
    "ú": "45 34 136",
    "ù": "45 16 136",
    "û": "45 146 136",
    "ý": "45 34 13456",
    "ÿ": "45 25 13456",
    "Ç": "6 45 12346 14",
    "É": "6 45 34 15",
    "Ñ": "6 45 12456 1345",
    "Ö": "6 45 25 135",
    "Ü": "6 45 25 136",
    "Ā": "6 4 36 1",
    "ā": "4 36 1",
    "Š": "6 45 346 234",
    "š": "45 346 234",
    "Ž": "6 45 346 1356",
    "ž": "45 346 1356",
    "Ł": "6 4 16 123",
    "ł": "4 16 123",
    "Œ": "6 135 6 45 235 15",
    "Ÿ": "6 45 25 13456",
    "¡": "45 56 235",
    "¿": "45 56 236",
    "¤": "1246",
    "¦": "46 1256",
    "¨": "45 25",
    "¬": "4 1456",
    "¯": "4 36",
    "²": "56 35 3456 12",
    "³": "56 35 3456 14",
    "´": "45 34",
    "¸": "45 12346",
    "»": "456 356",
    "Ã": "6 45 12456 1",
    "Õ": "6 45 12456 135",
    "Ð": "6 3456 1246",
    "ð": "3456 1246",
    "Þ": "6 3456 2346",
    "þ": "3456 2346",
  };
  var NUMSIGN = "3456", CAPSIGN = "6", LETSIGN = "56";
  var DIGIT = { "1": "1", "2": "12", "3": "14", "4": "145", "5": "15", "6": "124", "7": "1245", "8": "125", "9": "24", "0": "245" };

  function cells(str) { return str.split(" "); }
  function isLetter(ch) { return !!ch && /[A-Za-z]/.test(ch); }
  function isDigit(ch) { return !!ch && /[0-9]/.test(ch); }

  /* UEB grade 1 letter signs (ICE B rules 5.2, 5.6, 7.1):
     - between two letters, a mark that is also a groupsign takes a letter sign
       (a,a → a ⠰⠂ a; a!a → a ⠰⠖ a; a?b → a ⠰⠦ b);
     - a letter following a number takes one when it could be read as another digit,
       which is the letters a-j only (1a → ⠼⠁⠰⠁, but 1x → ⠼⠁⠭);
     - a question mark standing alone takes one (⠰⠦), except at the end of a word,
       where it is plain punctuation (a? → ⠁⠦).
     A letter standing alone needs no sign in grade 1: with no contractions in the table
     there is nothing for it to be misread as. Grade 2, which goes through liblouis, does
     apply that rule (b → ⠰⠃). */
  var MARKSIGN = { ",": 1, ";": 1, ":": 1, "!": 1, "?": 1 };

  function translate(text) {
    var out = [], src = [], warn = [], i = 0, n = text.length;
    /* Every cell carries the source characters that produced it, so letters mode can say
       what the cell stands for rather than which letter it looks like. A sign that the
       table inserts (number sign, capital sign, letter sign) comes from no character, so it
       carries nothing and the reader hears the sign's own name. */
    function add(cell, s) { out.push(cell); src.push(s || ""); }
    function addAll(list, s) { for (var q = 0; q < list.length; q++) add(list[q], s); }
    var inNumber = false, afterNumber = false, opening = true, allCapsWord = false;
    while (i < n) {
      var c = text[i], prev = text[i - 1] || "", next = text[i + 1] || "";
      if (/\s/.test(c)) {
        add("0", c);
        inNumber = false; afterNumber = false; opening = true; allCapsWord = false;
        i++;
        continue;
      }
      var low = c.toLowerCase();
      if (LETTERS[low]) {
        if (!isLetter(prev)) {
          var j = i, w = "";
          while (j < n && isLetter(text[j])) { w += text[j]; j++; }
          allCapsWord = w.length > 1 && w === w.toUpperCase();
          if (allCapsWord) { add(CAPSIGN, ""); add(CAPSIGN, ""); }
        }
        if (afterNumber && c === low && c >= "a" && c <= "j") add(LETSIGN, "");
        if (c !== low && !allCapsWord) add(CAPSIGN, "");
        add(LETTERS[low], c);
        inNumber = false; afterNumber = false; opening = false;
        i++;
        continue;
      }
      if (isDigit(c)) {
        if (!inNumber) { add(NUMSIGN, ""); inNumber = true; }
        add(DIGIT[c], c);
        afterNumber = true; opening = false;
        i++;
        continue;
      }
      /* a decimal point or a thousands comma stays inside the number. A sign of operation
         does not: UEB repeats the numeric indicator after × and ÷, as the table does. */
      if (inNumber && (c === "." || c === ",")) {
        addAll(cells(PUNCT[c]), c);
        afterNumber = true; opening = false;
        i++;
        continue;
      }
      /* a decimal point before the first digit still needs the numeric indicator: .5 → ⠼⠲⠑ */
      if (c === "." && isDigit(next) && !isDigit(prev)) {
        add(NUMSIGN, "");
        addAll(cells(PUNCT["."]), c);
        inNumber = true; afterNumber = true; opening = false;
        i++;
        continue;
      }
      /* quotation marks: opening next to a word, closing after one, and the plain form when
         the mark touches a word on both sides or on neither (liblouis en-ueb-g1.ctb) */
      if (c === "\"") {
        var pw = !!prev && !/\s/.test(prev), nw = !!next && !/\s/.test(next);
        addAll(cells(nw && !pw ? "236" : (pw && !nw ? "356" : "6 2356")), c);
        inNumber = false; afterNumber = false; opening = false;
        i++;
        continue;
      }
      /* a right single quote is an apostrophe after a letter and a closing quote elsewhere */
      if (c === "\u2019") {
        addAll(cells((isLetter(prev) || isDigit(prev)) ? "3" : "6 356"), c);
        inNumber = false; afterNumber = false; opening = false;
        i++;
        continue;
      }
      var d = PUNCT[c];
      if (d) {
        var sign = false;
        if (c === "?") sign = !((isLetter(prev) || isDigit(prev)) && !isLetter(next));
        else if (MARKSIGN[c]) sign = isLetter(prev) && isLetter(next);
        if (sign) add(LETSIGN, "");
        addAll(cells(d), c);
        inNumber = false; afterNumber = false; opening = false;
        i++;
        continue;
      }
      warn.push(c);
      inNumber = false; afterNumber = false; opening = false; allCapsWord = false;
      i++;
    }
    return { cells: out, src: src, warnings: warn };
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
