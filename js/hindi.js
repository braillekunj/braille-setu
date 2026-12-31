
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HindiBraille = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";
  // Bharati Braille 2.1, Hindi (Devanagari). Cells are dot strings, e.g. "13" = dots 1 and 3.
  var CELLS = {"अ":"1","आ":"345","इ":"24","ई":"35","उ":"136","ऊ":"1256","ऋ":"5 1235","ऌ":"5 123","ॠ":"6 1235","ॡ":"6 123","ऍ":"34","ऎ":"26","ए":"15","ऐ":"34","ऑ":"1346","ऒ":"1346","ओ":"135","औ":"246","ॐ":"5 1256","॑":"1356","॒":"12356","ॢ":"5 123","ॣ":"6 123","ा":"345","ि":"24","ी":"35","ु":"136","ू":"1256","ृ":"5 1235","ॄ":"6 1235","ॅ":"1346","ॆ":"26","े":"15","ै":"34","ॉ":"1346","ॊ":"1346","ो":"135","ौ":"246","ँ":"3","ं":"56","ः":"6","ऽ":"2","्":"4","क":"13","ख":"46","ग":"1245","घ":"126","ङ":"346","च":"14","छ":"16","ज":"245","झ":"356","ञ":"25","ट":"23456","ठ":"2456","ड":"1246","ढ":"123456","ण":"3456","त":"2345","थ":"1456","द":"145","ध":"2346","न":"1345","ऩ":"5 1345","प":"1234","फ":"124","ब":"12","भ":"45","म":"134","य":"13456","र":"1235","ऱ":"5 1235","ल":"123","ळ":"456","ऴ":"5 12356","व":"1236","श":"146","ष":"12346","स":"234","ह":"125","क़":"5 13","ख़":"5 46","ग़":"5 1245","ज़":"5 245","ड़":"12456","ढ़":"5 12456","फ़":"5 124","य़":"5 13456","०":"245","१":"1","२":"12","३":"14","४":"145","५":"15","६":"124","७":"1245","८":"125","९":"24","।":"256","॥":"256 256","॰":"256"};
  /* Punctuation and symbols in the Indian table: every one of these is the NIEPVD value,
     read off liblouis 3.40.0 hi-in-g1.utb, which is the table this page names. */
  var ASCII = {"!":"4 235","\"":"4 236","#":"3456","$":"4 256","%":"4 25 1234","&":"4 12346","'":"4 3","(":"4 2356",")":"4 2356","*":"35 35","+":"4 346",",":"2","-":"36",".":"46","/":"456 34","0":"245","1":"1","2":"12","3":"14","4":"145","5":"15","6":"124","7":"1245","8":"125","9":"24",":":"4 25",";":"4 23","<":"5 13","=":"46 13",">":"46 2","?":"4 236","@":"4 1","A":"6 1","B":"6 12","C":"6 14","D":"6 145","E":"6 15","F":"6 124","G":"6 1245","H":"6 125","I":"6 24","J":"6 245","K":"6 13","L":"6 123","M":"6 134","N":"6 1345","O":"6 135","P":"6 1234","Q":"6 12345","R":"6 1235","S":"6 234","T":"6 2345","U":"6 136","V":"6 1236","W":"6 2456","X":"6 1346","Y":"6 13456","Z":"6 1356","[":"4 6 2356","\\":"","]":"4 2356 3","^":"456 126","_":"456","a":"1","b":"12","c":"14","d":"145","e":"15","f":"124","g":"1245","h":"125","i":"24","j":"245","k":"13","l":"123","m":"134","n":"1345","o":"135","p":"1234","q":"12345","r":"1235","s":"234","t":"2345","u":"136","v":"1236","w":"2456","x":"1346","y":"13456","z":"1356","{":"4 56 2356","|":"456 1256","}":"4 2356 23","~":"4 156",
    "\u00d7":"16","\u00f7":"4 34","\u00a9":"45 14","\u00ae":"45 1235","\u2122":"45 2345","\u00a7":"4 234","\u2014":"36 36","\u2013":"36 36","\u2022":"456 256","\u00b7":"4 16","€":"4 15","¥":"4 13456","±":"346 36","µ":"46 134","¼":"1456 2 34 256 3456","½":"1456 2 34 23 3456","¾":"1456 25 34 256 3456","é":"4 15","ü":"4 136","ñ":"4 1345","ç":"4 14","ß":"4 234","Æ":"6 4 1","Ø":"6 4 135","Å":"6 4 1","á":"4 1","à":"4 1","â":"4 1","ä":"4 1","å":"4 1","è":"4 15","ê":"4 15","ë":"4 15","í":"4 24","î":"4 24","ï":"4 24","ó":"4 135","ô":"4 135","ö":"4 135","ú":"4 136","ù":"4 136","û":"4 136","ý":"4 13456","ÿ":"4 13456","Ç":"6 4 14","É":"6 4 15","Ñ":"6 4 1345","Ö":"6 4 135","Ü":"6 4 136","¡":"235","¿":"236","¤":"1246","¦":"456 1256","Ã":"6 4 1","Ð":"6 4 15","ð":"4 15","Þ":"6 4 2345","þ":"4 2345","\u2019":"356 3","\u2018":"6 236","\u201c":"236","\u201d":"356"};
  /* Most marks exist twice in the Indian table: a form for a mark that follows a word
     (no dot 4 in front) and a form for a mark that stands alone (dot 4 in front). Opening
     marks take the no-dot-4 form when something follows them on the same word; quotes open
     and close with different cells so a reader can hear where a quotation begins.
     Read off liblouis 3.40.0 hi-in-g1.utb. */
  var POS = {
    "?": { post: "236", word: "4 236" },
    "!": { post: "235", word: "4 235" },
    ";": { post: "23", word: "4 23" },
    ":": { post: "25", word: "4 25" },
    ".": { post: "256", word: "4 256" },
    ",": { post: "2", word: "4 2" },
    "(": { pre: "2356", word: "4 2356", open: true },
    ")": { post: "2356", word: "4 2356", close: true },
    "[": { pre: "6 2356", word: "4 6 2356", open: true },
    "]": { post: "2356 3", word: "4 2356 3", close: true },
    "{": { pre: "56 2356", word: "4 56 2356", open: true },
    "}": { post: "2356 23", word: "4 2356 23", close: true },
    "`": { pre: "6 236", word: "4", nextOnly: true },
    "\"": { pre: "236", post: "356", word: "4 236", quote: true },
    "'": { pre: "6 236", post: "356 3", word: "4 3", quote: true }
  };
  var NUKTA = "\u093C", HALANT = "\u094D", ZWJ = "\u200D", ZWNJ = "\u200C";
  var NUMPREFIX = "3456";
  function isDigit(c){ return c >= "0" && c <= "9" || (c >= "\u0966" && c <= "\u096F"); }
  function isConsonant(c){ var d = CELLS[c]; return !!d && /^[\u0915-\u0939\u0958-\u095F\u0929\u0931\u0934]$/.test(c); }
  function isVowel(c){ return /^[\u0904-\u0914\u0960-\u0961\u0972-\u0977]$/.test(c); }
  function cells(str){ return str.indexOf(" ") < 0 ? [str] : str.split(" "); }
  function translate(text) {
    var out = [], src = [], brk = [], i = 0, n = text.length, prev = "", inNumber = false, warn = [];
    /* Every cell carries the characters it came from: a conjunct carries all its letters, a
       halant or nukta or number sign carries nothing and is named by the page instead.
       brk[i] true means a braille line may start at cell i: the dash may begin a line, so a
       word after a dash is never split to fill one. */
    function add(cell, s) { out.push(cell); src.push(s || ""); brk.push(false); }
    function addAll(list, s) { for (var q = 0; q < list.length; q++) add(list[q], s); }
    while (i < n) {
      var c = text[i], nx = text[i+1], nx2 = text[i+2];
      if (c === ZWJ || c === ZWNJ) { i++; continue; }
      // 1. special conjuncts that collapse to one cell
      if (text.substr(i,3) === "\u0915\u094D\u0937") {           // क्ष
        if (text[i+3] === HALANT) { add("4",""); add("12345", text.substr(i,3)); i += 4; }
        else { add("12345", text.substr(i,3)); i += 3; }
        prev = "\u0937"; inNumber = false; continue;
      }
      if (text.substr(i,3) === "\u091C\u094D\u091E") {           // ज्ञ
        if (text[i+3] === HALANT) { add("4",""); add("156", text.substr(i,3)); i += 4; }
        else { add("156", text.substr(i,3)); i += 3; }
        prev = "\u091E"; inNumber = false; continue;
      }
      // 1b. dda/rha with nukta are distinct letters, not a dot-5 prefix
      if (c === "\u0921" && nx === NUKTA) {              // ड + ़
        if (nx2 === HALANT) { add("4",""); add("12456", text.substr(i,2)); i += 3; } else { add("12456", text.substr(i,2)); i += 2; }
        prev = c; inNumber = false; continue;
      }
      if (c === "\u0922" && nx === NUKTA) {              // ढ + ़
        if (nx2 === HALANT) { add("4",""); add("5",""); add("12456", text.substr(i,2)); i += 3; } else { add("5",""); add("12456", text.substr(i,2)); i += 2; }
        prev = c; inNumber = false; continue;
      }
      // 2. consonants, with nukta and halant written BEFORE the consonant
      if (isConsonant(c)) {
        var base = cells(CELLS[c]);
        if (nx === NUKTA) {
          if (nx2 === HALANT) { add("4",""); add("5",""); addAll(base, text.substr(i,3)); i += 3; }
          else { add("5",""); addAll(base, text.substr(i,2)); i += 2; }
        } else if (nx === HALANT) {
          add("4",""); addAll(base, text.substr(i,2)); i += 2;
        } else {
          addAll(base, c); i += 1;
        }
        prev = c; inNumber = false; continue;
      }
      // 3. independent vowel after a consonant takes a dot 1
      if (isVowel(c)) {
        if (isConsonant(prev)) add("1","");
        addAll(cells(CELLS[c] || ""), c);
        prev = c; inNumber = false; i++; continue;
      }
      // 4. digits take the number sign once per run
      if (isDigit(c)) {
        if (!inNumber) { add(NUMPREFIX, ""); inNumber = true; }
        addAll(cells(CELLS[c] || ASCII[c] || ""), c);
        prev = c; i++; continue;
      }
      // 4b. a decimal point, a thousands comma, a colon or a slash stays inside the number:
      // the number sign is not repeated across it ("12:30", "10/12/2026")
      if (inNumber && (c === "." || c === ",")) {
        addAll(cells(ASCII[c]), c);
        prev = c; i++; continue;
      }
      if (inNumber && (c === ":" || c === "/")) {
        addAll(cells(c === ":" ? "25" : "34"), c);
        prev = c; i++; continue;
      }
      /* midnum forms from the Indian table: - 36, ^ 45, * 4-16 */
      if (inNumber && (c === "-" || c === "^" || c === "*")) {
        addAll(cells(c === "-" ? "36" : (c === "^" ? "45" : "4 16")), c);
        prev = c; i++; continue;
      }
      /* NIEPVD, Standard Bharati Braille Codes (4 January 2025), rule 11: the dash is dots
         36, 36 with no space before or after it, and it may begin a braille line. So it is
         written as two cells that open a new unit, and the word after it travels with it. */
      if (c === "\u2014" || c === "\u2013") {
        add("36", c);
        brk[brk.length - 1] = true;
        add("36", c);
        prev = c; inNumber = false; i++; continue;
      }
      // 5. everything else
      inNumber = false;
      if (c === " " || c === "\n" || c === "\t") { add("0", c); prev = " "; i++; continue; }
      var pos = POS[c];
      if (pos) {
        /* A mark in contact with a word takes the no-dot-4 form, whichever side the word is
           on; only a mark with space (or nothing) on both sides takes dot 4. */
        var prevWord = i > 0 && !/\s/.test(text[i - 1]);
        var nextWord = i + 1 < n && !/\s/.test(text[i + 1]);
        var form;
        if (pos.quote) form = nextWord ? pos.pre : (prevWord ? pos.post : pos.word);
        else if (pos.nextOnly) form = nextWord ? pos.pre : pos.word;
        else if (pos.open) form = (nextWord || prevWord) ? pos.pre : pos.word;
        else if (pos.close) form = (prevWord || nextWord) ? pos.post : pos.word;
        else form = prevWord ? (pos.post || pos.word) : pos.word;
        addAll(cells(form), c);
        prev = c; i++; continue;
      }
      var d = CELLS[c] || ASCII[c] || ASCII[c.toUpperCase()];
      if (d) {
        if (c >= "A" && c <= "Z") add("6","");
        addAll(cells(d), c);
      } else {
        warn.push(c);
      }
      prev = c; i++;
    }
    return { cells: out, src: src, breaks: brk, warnings: warn };
  }
  var UNI = function(dots){ var m = 0; for (var k=0;k<dots.length;k++) m |= 1 << (parseInt(dots[k],10)-1); return String.fromCharCode(0x2800 + m); };
  var BRF = {"0":" ","1":"A","2":"1","12":"B","3":"'","13":"K","23":"2","123":"L","4":"@","14":"C","24":"I","124":"F","34":"/","134":"M","234":"S","1234":"P","5":"\"","15":"E","25":"3","125":"H","35":"9","135":"O","235":"6","1235":"R","45":"^","145":"D","245":"J","1245":"G","345":">","1345":"N","2345":"T","12345":"Q","6":",","16":"*","26":"5","126":"<","36":"-","136":"U","236":"8","1236":"V","46":".","146":"%","246":"[","1246":"$","346":"+","1346":"X","2346":"!","12346":"&","56":";","156":":","256":"4","1256":"\\","356":"0","1356":"Z","2356":"7","12356":"(","456":"_","1456":"?","2456":"W","12456":"]","3456":"#","13456":"Y","23456":")","123456":"="};
  function toUnicode(cs){ return cs.map(function(c){ return c === "0" ? "\u2800" : UNI(c); }).join(""); }
  function toBrf(cs){ return cs.map(function(c){ return c === "0" ? " " : (BRF[c] || "?"); }).join(""); }
  return { translate: translate, toUnicode: toUnicode, toBrf: toBrf, CELLS: CELLS, ASCII: ASCII };
}));
