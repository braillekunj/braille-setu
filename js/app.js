/* Braille portal. Everything runs in the page: no server, no storage on a server, no tracking. */
(function () {
  "use strict";

  var CFG = window.PORTAL || { defaults: { cols: 40, rows: 25, pageNumbers: true } };
  var $ = function (id) { return document.getElementById(id); };
  var STR = window.STRINGS || { en: {}, hi: {} };

  /* one string, in the language the page is showing, with {placeholders} filled */
  /* A listener on a control that is not on this page must never take the rest of the page
     down. One missing element used to stop every line after it, and the page looked alive
     while doing nothing: every listener now goes through on(). */
  function on(id, type, fn) {
    var el = typeof id === 'string' ? $(id) : id;
    if (el && el.addEventListener) el.addEventListener(type, fn);
    return el;
  }

  function S(key, vars) {
    var table = STR[lang] || STR.en || {};
    var text = table[key];
    if (text === undefined) text = (STR.en || {})[key];
    if (text === undefined) return '';
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        text = text.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return text;
  }

  var last = null;              /* { cells, brf, result } */
  var lastFileBase = "";
  /* A Word file can hold tables. Their place in the text is kept here, and the braille table
     is put in that place once the text around it has been translated, so the columns line up
     in cells and not in characters. Typing in the box clears it: the places have moved. */
  var DOC_TABLES = [];
  /* The headings of the same file, with the line each sits on and its level, so a heading reads
     as a heading in braille and not as one more line of text. */
  var DOC_HEADINGS = [];
  var lang = 'en';              /* the page speaks one language at a time: 'en' or 'hi' */
  var lastAttempt = null;       /* the last translation, kept even when it made no cells */
  var lastOutcome = null;       /* what the last Translate did, so a language switch can say it */
  var mode = 'dots';            /* 'dots' or 'letters' */
  var grade = 'g1';             /* 'g1' uncontracted, 'g2' contracted English */
  var pageSize = 'l1';          /* a preset id from config, or 'custom' */
  var inputMode = 'auto';       /* 'auto' follows the script of the text, 'hi' and 'en' pin it */
  var inputLang = 'en';         /* the language the text is read as: punctuation, ₹ */
  var contentLang = 'en';       /* the language of what is in the box, for its lang attribute */
  var flat = [];                /* [{ page, line, index, cells, word }] one entry per cell */
  var brfSource = null;         /* { name, base, parsed } the .brf that was read back */
  var recovered = "";           /* the text taken out of a .brf */
  var focusIndex = 0;

  /* ---------- the settings that stay ---------- */
  /* An embosser is set up once, so the page writes each setting down the moment it changes
     and reads it back when it opens: page size, the four numbers, page numbers, the embosser
     address, the way a cell speaks, the language the page is in, the language the text is
     read as, and the English grade. Reading back is silent by design — a restored value is
     simply the value, and nothing is said about it. */
  var KEEP = {
    lang: 'bp.lang', mode: 'bp.mode', pagesize: 'bp.pagesize',
    cols: 'bp.cols', rows: 'bp.rows', topmargin: 'bp.topmargin',
    leftmargin: 'bp.leftmargin', pagenums: 'bp.pagenums',
    inputlang: 'bp.inputlang', grade: 'bp.grade'
  };
  /* Set once the page has finished reading the settings back: before that, a value written
     down would be the page's own default, not the reader's choice. */
  var settingsReady = false;
  /* the language a link asks for, if it asks: ?lang=hi or ?lang=en */
  function urlLang() {
    try {
      var m = /[?&]lang=(hi|en)(?:&|$)/.exec(location.search);
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }
  function keep(name, value) {
    try { localStorage.setItem(KEEP[name], String(value)); } catch (e) {}
  }
  function kept(name) {
    try { return localStorage.getItem(KEEP[name]); } catch (e) { return null; }
  }

  /* The count a teacher will check against the .brf is the cells the writer actually put
     on the page, so it is read back from the pages, not from the translator (which also
     makes cells for the spaces trimmed at a line end). */
  function writtenCells(brf) {
    if (!brf || !brf.pages) return 0;
    var n = 0;
    for (var i = 0; i < brf.pages.length; i++) {
      for (var k = 0; k < brf.pages[i].length; k++) n += brf.pages[i][k].length;
    }
    return n;
  }

  /* ---------- the words a cell belongs to, for letters mode ---------- */
  var REV_HI = {}, REV_EN = {};
  (function buildReverse() {
    var k, d;
    var HI = (window.HindiBraille && window.HindiBraille.CELLS) || {};
    /* digits share cells with letters in Bharati braille; a letter must win here */
    /* Rare characters share cells with common ones (ऍ with ऐ, the candra matras with the
       ordinary ones). Skipping them keeps the letter a reader hears the ordinary one. */
    var RARE = /[\u090D\u090E\u0911\u0912\u0945\u0946\u094A\u0949\u0950\u0966-\u096F]/;
    for (k in HI) {
      if (RARE.test(k)) continue;
      if (HI[k].indexOf(' ') < 0 && !REV_HI[HI[k]]) REV_HI[HI[k]] = k;
    }
    var EN = (window.EnglishBraille && window.EnglishBraille.LETTERS) || {};
    for (k in EN) REV_EN[EN[k]] = k;
    var P = (window.EnglishBraille && window.EnglishBraille.PUNCT) || {};
    for (k in P) if (P[k].indexOf(' ') < 0) REV_EN[P[k]] = k;
    var DIG = { "1": "1", "12": "2", "14": "3", "145": "4", "15": "5", "124": "6", "1245": "7", "125": "8", "24": "9", "245": "0" };
    for (k in DIG) if (!REV_EN[k]) REV_EN[k] = DIG[k];
  })();

  var MATRA = {
    '\u0905': '', '\u0906': '\u093E', '\u0907': '\u093F', '\u0908': '\u0940', '\u0909': '\u0941',
    '\u090A': '\u0942', '\u090B': '\u0943', '\u090F': '\u0947', '\u0910': '\u0948',
    '\u0913': '\u094B', '\u0914': '\u094C', '\u090D': '\u0945', '\u0911': '\u0949'
  };
  function isConsonantChar(ch) {
    return !!ch && (/[\u0915-\u0939\u0958-\u095F]/.test(ch) || /[A-Za-z]/.test(ch));
  }

  /* Digits and letters share cells in Bharati braille, so the letter a cell stands for
     depends on the document: a Hindi document reads Hindi letters, an English one Latin. */
  var preferHindi = true;

  function letterOf(dots, script) {
    if (dots === '0') return '';
    /* A cell is named in its own script: the script it came from in the source text, so a
       Latin cell stays Latin inside a Hindi document and the other way round. Only when the
       script is unknown does the document's own language decide, and anything still
       unmatched falls back to its dots. */
    if (script === 'hi') return REV_HI[dots] || '';
    if (script === 'en') return REV_EN[dots] || '';
    if (preferHindi) return REV_HI[dots] || '';
    return REV_EN[dots] || '';
  }

  function signName(dots) {
    if (dots === '4') return lang === 'hi' ? 'हलंत' : 'halant';
    if (dots === '5') return lang === 'hi' ? 'नुक़्ता' : 'nukta';
    if (dots === '3456') return lang === 'hi' ? 'संख्या चिह्न' : 'number sign';
    if (dots === '6') return lang === 'hi' ? 'कैपिटल चिह्न' : 'capital sign';
    if (dots === '56') return lang === 'hi' ? 'अक्षर चिह्न' : 'letter sign';
    return '';
  }

  /* ---------- strings ---------- */
  function t(key) {
    if (key === 'modeDots') return S('modeDotsAnnounce');
    if (key === 'modeLetters') return S('modeLettersAnnounce');
    return S(key);
  }

  /* ---------- announcements ---------- */
  /* The result, its cell-by-cell reading control and the way back to the text all belong to a
     result, so they appear with one and leave with one. */
  function setOutputShown(on) {
    if ($('result')) $('result').hidden = !on;
    if ($('backlink')) $('backlink').hidden = !on;
    /* the warning moves with the card: beside the summary when there is one, under the
       status when there is not */
    setWarnings(lastAttempt);
  }

  /* Announcements are heard, not shown: the paragraph is visually hidden and speaks through
     the live region. An error is the exception, because a sighted reader has to see it. */
  function status(text, kind) {
    var el = $('status');
    if (el) {
      el.textContent = text || '';
      el.className = 'status big' + (kind ? ' ' + kind : '') + (kind === 'bad' ? '' : ' sr-only');
    }
    /* the book and the tactile page keep their own result areas. A message about their
       printing must not land in a card that is not on screen, which is silence to the reader
       who pressed the button. */
    if (typeof bookStatus === 'function' && $('book-result') && !$('book-result').hidden &&
        $('result') && $('result').hidden) bookStatus(text, kind);
    if (typeof tacStatus === 'function' && $('tactile-result') && !$('tactile-result').hidden &&
        $('result') && $('result').hidden) tacStatus(text, kind);
  }
  function fileStatus(text) {
    var el = $('file-status');
    if (el) el.textContent = text || '';
  }

  function preset(id) {
    var list = CFG.pageSizes || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function displayPreset(id) {
    var list = CFG.displays || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function settings() {
    var cols, rows;
    var fixed = pageSize === 'custom' ? null : preset(pageSize);
    var disp = displayPreset(pageSize);
    if (fixed) {
      cols = fixed.cols;
      rows = fixed.rows;
    } else if (disp) {
      /* a display: its own cells per line, 25 lines, and no page number line */
      cols = disp.cols;
      rows = CFG.defaults.rows;
    } else {
      cols = parseInt(($('cols') || {}).value, 10);
      rows = parseInt(($('rows') || {}).value, 10);
      if (!(cols >= 10 && cols <= 100)) cols = CFG.defaults.cols;
      if (!(rows >= 4 && rows <= 60)) rows = CFG.defaults.rows;
    }
    var topMargin = parseInt(($('topmargin') || {}).value, 10);
    var leftMargin = parseInt(($('leftmargin') || {}).value, 10);
    if (!(topMargin >= 0 && topMargin <= 20)) topMargin = 0;
    if (!(leftMargin >= 0 && leftMargin <= 20)) leftMargin = 0;
    if (leftMargin > cols - 5) leftMargin = Math.max(0, cols - 5);
    if (topMargin > rows - 2) topMargin = Math.max(0, rows - 2);
    return { cols: cols, rows: rows, pageNumbers: !!($('pagenums') && $('pagenums').checked),
             topMargin: topMargin, leftMargin: leftMargin,
             /* the two-cell paragraph indent is the rule; the blank line between paragraphs
                is a choice, and it is off unless the reader turns it on */
             indent: 2,
             blankBetween: !!($('blankbetween') && $('blankbetween').checked) };
  }

  /* The page-size list: display widths first, labelled by cells only, then the confirmed
     paper formats, then Custom, whose two fields only appear when it is chosen. */
  function buildPageSizes() {
    var sel = $('pagesize');
    if (!sel) return;
    sel.innerHTML = '';
    function addOption(parent, value, text) {
      var o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      parent.appendChild(o);
    }
    var displays = CFG.displays || [];
    if (displays.length) {
      var dg = document.createElement('optgroup');
      dg.label = S('pageSizeGroupDisplay');
      displays.forEach(function (d) { addOption(dg, d.id, S('displayCells', { n: d.cols })); });
      sel.appendChild(dg);
    }
    var pg = document.createElement('optgroup');
    pg.label = S('pageSizeGroupPaper');
    (CFG.pageSizes || []).forEach(function (p) {
      addOption(pg, p.id, lang === 'hi' ? p.hi : p.en);
    });
    sel.appendChild(pg);
    addOption(sel, 'custom', S('pageSizeCustom'));
    sel.value = pageSize;
  }

  /* The display line is only for display widths, and the page-number line only while page
     numbers are on. */
  function updateSettingsNotes() {
    var disp = displayPreset(pageSize);
    var on = !!($('pagenums') && $('pagenums').checked);
  }

  function applyPageSize(id, relayout) {
    pageSize = id;
    var fixed = preset(id), disp = displayPreset(id);
    var box = $('custom-size');
    if (box) box.hidden = !!(fixed || disp);
    if (fixed) {
      if ($('cols')) $('cols').value = fixed.cols;
      if ($('rows')) $('rows').value = fixed.rows;
      /* a paper page goes to an embosser, so it carries page numbers again */
      if ($('pagenums')) $('pagenums').checked = true;
    } else if (disp) {
      if ($('cols')) $('cols').value = disp.cols;
      if ($('rows')) $('rows').value = CFG.defaults.rows;
      if ($('pagenums')) $('pagenums').checked = false;
    }
    if ($('pagesize') && $('pagesize').value !== id) $('pagesize').value = id;
    keep('pagesize', pageSize);
    saveLayoutSettings();
    updateSettingsNotes();
    if (relayout) relayoutResult();
  }

  /* The numbers and the page-number switch, written down together whenever one of them
     changes or a page size moves them. */
  function saveLayoutSettings() {
    if (!settingsReady) return;
    ['cols', 'rows', 'topmargin', 'leftmargin'].forEach(function (id) {
      if ($(id)) keep(id, $(id).value);
    });
    if ($('pagenums')) keep('pagenums', $('pagenums').checked ? 'true' : 'false');
  }

  /* Read once, before the page size is applied, because applying a size writes its own
     numbers down and would otherwise overwrite what the reader left behind. */
  function readLayoutSettings() {
    return { cols: kept('cols'), rows: kept('rows'), topmargin: kept('topmargin'),
             leftmargin: kept('leftmargin'), pagenums: kept('pagenums') };
  }

  /* Put them back after the page size, because a size carries its own numbers and the
     reader's own last choice is the one that wins. A value outside the control's range is
     dropped rather than clamped: it was never set here. */
  function applyLayoutSettings(saved) {
    if (!saved) return;
    var n;
    n = parseInt(saved.cols, 10);
    if ($('cols') && n >= 10 && n <= 100) $('cols').value = String(n);
    n = parseInt(saved.rows, 10);
    if ($('rows') && n >= 4 && n <= 60) $('rows').value = String(n);
    n = parseInt(saved.topmargin, 10);
    if ($('topmargin') && n >= 0 && n <= 20) $('topmargin').value = String(n);
    n = parseInt(saved.leftmargin, 10);
    if ($('leftmargin') && n >= 0 && n <= 20) $('leftmargin').value = String(n);
    if ($('pagenums') && (saved.pagenums === 'true' || saved.pagenums === 'false')) {
      $('pagenums').checked = saved.pagenums === 'true';
    }
  }

  /* Rebuild the pages and the .brf from the current settings, without moving focus. */
  function relayoutResult() {
    if (!last || last.fromFile) return;
    var opts = settings();
    last.brf = buildBrf(last.result, opts);
    last.cells = writtenCells(last.brf);
    if (printStepOpen()) updatePrintInfo();
    renderSummary();
    var keepPage = pageIndex, keepCell = focusIndex;
    findIndex = null; findHits = []; findAt = -1; findQuery = '';
    preparePages();
    renderPage(keepPage, keepCell, false);
    renderText();
    revealResult();
  }

  /* ---------- cell labels ---------- */
  /* What a cell's own text is. In dots mode the dots are separated by a comma and a space
     ("1, 2, 3, 4, 5") because a comma is what makes a screen reader pause between them; a
     bare run ("12345") arrives as one sound and the dots cannot be told apart. The word
     "dots" is not repeated on every cell: with 69 cells on a line it would double the
     reading time, and the gap is the thing that was missing. In letters mode it is what the
     cell stands for, so character by character spells the word. */
  var DIGREV = { "1": "1", "12": "2", "14": "3", "145": "4", "15": "5", "124": "6", "1245": "7", "125": "8", "24": "9", "245": "0" };
  var DIGREV_HI = { "1": "\u0967", "12": "\u0968", "14": "\u0969", "145": "\u096A", "15": "\u096B",
    "124": "\u096C", "1245": "\u096D", "125": "\u096E", "24": "\u096F", "245": "\u0966" };

  /* The dots of a cell in the spoken form: "2, 3, 6". Used both by dot mode and by the
     cells after the first of a unit that takes several cells. */
  function dotsSpoken(dots) { return String(dots).split('').join(', '); }

  function cellText(entry) {
    if (entry.dots === '0') return S('blank');
    if (mode === 'dots') return dotsSpoken(entry.dots);
    if (entry.sign === 'num') return S('signNumber');
    if (entry.sign === 'cap') return S('signCapital');
    if (entry.sign === 'letter') return S('signLetter');
    /* the rest of a unit that took more than one cell: it says its dots, never a letter that
       merely shares them. A percent sign says "%" and then "3, 5, 6"; a Hindi question mark
       says "?" and then "2, 3, 6". */
    if (entry.more) return dotsSpoken(entry.dots);
    /* what the cell stands for: the characters it was translated from. A contraction says
       the word it stands for ("quite"), a conjunct says its letters (क्ष), a plain letter
       says itself. */
    var mapped = String(entry.src || '').replace(/\s+/g, ' ').trim();
    if (mapped && mapped !== entry.dots) return mapped;
    /* a sign the table inserts has no source of its own, so it is named: halant, nukta,
       number sign, capital sign, letter sign */
    var sign = signName(entry.dots);
    if (sign) return sign;
    if (entry.digit) return entry.digit;
    var ch = entry.letter || letterOf(entry.dots, entry.script);
    return ch || entry.dots;
  }

  /* The longer sentence is only for the keyboard live region, where there is no swiping
     and knowing the position helps. */
  function cellLabel(entry) {
    var pos = S('cellPosition', { line: entry.line, index: entry.index, total: entry.lineLen });
    if (entry.dots === '0') return pos + ': ' + S('blank');
    var what;
    if (mode === 'dots') {
      what = S('cellDots', { dots: entry.dots.split('').join(', ') });
    } else {
      var ch = entry.letter || letterOf(entry.dots, entry.script);
      var sign = signName(entry.dots);
      var mapped = String(entry.src || '').replace(/\s+/g, ' ').trim();
      if (entry.more) what = dotsSpoken(entry.dots);
      else if (mapped && mapped !== entry.dots) what = mapped;
      else if (sign) what = sign;
      else what = ch || S('cellDots', { dots: dotsSpoken(entry.dots) });
      if (entry.wordStart && entry.word && entry.word.length > 1) {
        what += S('cellWord', { word: entry.word });
      }
    }
    return pos + ': ' + what;
  }

  /* ---------- the grid: one element per cell, arrow keys move between them ---------- */
  /* The queue holds one script per non-blank cell, in the order the cells were translated;
     the writer keeps that order, so a page line can take its scripts off the front. */
  function scriptQueue(result) {
    var q = [];
    (result.scripts || []).forEach(function (line, li) {
      var cells = result.lines[li] || [];
      line.forEach(function (sc, ci) {
        if (cells[ci] && cells[ci] !== '0' && sc) q.push(sc);
      });
    });
    return q;
  }

  /* The same queue for the characters each cell was translated from, and for the unit each
     cell belongs to. */
  function srcQueue(result, field) {
    var q = [];
    (result[field] || []).forEach(function (line, li) {
      var cells = result.lines[li] || [];
      (line || []).forEach(function (s, ci) {
        if (cells[ci] && cells[ci] !== '0') q.push(field === 'units' ? (s >= 0 ? s : -1) : (s || ''));
      });
    });
    return q;
  }

  /* ---------- what a book needs ---------- */
  /* In braille a new paragraph starts two blank cells in. That is the rule, not an option, so
     the two cells are in the .brf itself and therefore on the embossed page. A paragraph
     starts where the text starts one: a new line, a blank line, or a new sentence after a
     full stop inside a long run. Where it is not clear, nothing is indented: a wrong indent
     in the middle of a sentence is worse than a missing one. */
  /* In braille a new paragraph starts two blank cells in. The rule and the walk over the
     cells live in js/brf.js, because the book needs exactly the same layout as one page. */
  function paragraphBlocks(result, opts) { return window.BRF.paragraphBlocks(result, opts); }

  function buildBrf(result, opts) {
    if (!(opts.indent > 0) && !opts.blankBetween) return window.BRF.build(result.lines, opts, result.breaks);
    var laid = paragraphBlocks(result, opts);
    return window.BRF.build(laid.blocks, opts, laid.breaks);
  }

  /* ---------- the cells of one page ---------- */
  /* A document can run to hundreds of pages and every cell is its own element, so the grid
     holds one page: the page the reader is on. A page is built when it is reached, and the
     pages before it are never made at all. The .brf is complete from the first moment, so the
     download and the print never wait for any of this. */
  var pageIndex = 0;        /* the page in the grid */
  var pageOffsets = [];     /* where in the source queues each page begins */

  /* Where each page starts in the queues the translator filled: one entry per cell that is
     not a blank, which is what the per-page builder consumes. Counting them once is a walk
     over the cells, and it is what lets a page be built on its own. */
  function preparePages() {
    pageOffsets = [];
    var at = 0;
    last.brf.pages.forEach(function (page) {
      pageOffsets.push(at);
      page.forEach(function (lineCells) {
        for (var i = 0; i < lineCells.length; i++) if (lineCells[i] !== '0') at++;
      });
    });
  }

  function buildPageFlat(pi) {
    var out = [];
    var page = last.brf.pages[pi] || [];
    var scripts = last.scripts || [];
    var srcs = last.srcs || [];
    var units = last.units || [];
    var qp = pageOffsets[pi] || 0;
    page.forEach(function (lineCells, li) {
        var word = '', inWord = false;
        for (var i = 0; i < lineCells.length; i++) {
          var d = lineCells[i];
          if (d === '0') { inWord = false; word = ''; }
          else if (!inWord) { inWord = true; }
        }
        /* second pass: the word each run spells, and where a run starts */
        var runs = [], cur = [];
        for (var j = 0; j < lineCells.length; j++) {
          if (lineCells[j] === '0') { if (cur.length) { runs.push(cur); cur = []; } }
          else cur.push(j);
        }
        if (cur.length) runs.push(cur);
        var scriptAt = {}, signAt = {}, digitAt = {}, srcAt = {}, unitAt = {};
        /* one pointer per queue, never shift(): shift reindexes the whole array, and doing it
           once per cell turns a long document into quadratic work */
        for (var si = 0; si < lineCells.length; si++) {
          if (lineCells[si] === '0') continue;
          scriptAt[si] = qp < scripts.length ? scripts[qp] : null;
          srcAt[si] = qp < srcs.length ? srcs[qp] : '';
          unitAt[si] = qp < units.length ? units[qp] : -1;
          qp++;
        }
        /* number sign, capital sign and letter sign are signs, and the cells after a
           number sign are digits, so letters mode can name them for what they are */
        var inNum = false;
        for (var qi = 0; qi < lineCells.length; qi++) {
          var qd = lineCells[qi];
          if (qd === '0') { inNum = false; continue; }
          var qs = scriptAt[qi];
          if (qd === '3456' && (qs === 'hi' || qs === 'en')) {
            var nextDots = lineCells[qi + 1];
            if (qs === 'en' || (nextDots && DIGREV_HI[nextDots])) {
              signAt[qi] = 'num'; inNum = true; continue;
            }
          }
          if (qs === 'en' && qd === '6') { signAt[qi] = 'cap'; inNum = false; continue; }
          if (qs === 'en' && qd === '56') { signAt[qi] = 'letter'; inNum = false; continue; }
          if (inNum && (DIGREV[qd] || DIGREV_HI[qd])) {
            digitAt[qi] = qs === 'hi' ? DIGREV_HI[qd] : DIGREV[qd];
            continue;
          }
          inNum = false;
        }
        var wordAt = {}, startAt = {}, letterAt = {};
        runs.forEach(function (run) {
          var w = '', prev = '';
          run.forEach(function (idx) {
            var ch = letterOf(lineCells[idx], scriptAt[idx]);
            if (MATRA[ch] !== undefined && isConsonantChar(prev)) ch = MATRA[ch];
            letterAt[idx] = ch;
            w += ch;
            prev = ch;
          });
          wordAt[run[0]] = w;
          startAt[run[0]] = true;
        });
        /* Only the first cell of a unit says what the unit means. Every cell after it in
           that same unit says its dots, never a letter that happens to share the cell: a
           percent sign, a Hindi question mark and a contraction of several cells all end in
           dots. Repeating the meaning on every cell would stutter, and naming a letter would
           be false. A sign breaks the run, so the word after a capital sign still speaks. */
        var prevUnit = -1;
        for (var k = 0; k < lineCells.length; k++) {
          var rawSrc = srcAt[k] || '', saidSrc = rawSrc, more = false;
          var u = (typeof unitAt[k] === 'number') ? unitAt[k] : -1;
          if (rawSrc && !signAt[k] && u >= 0 && u === prevUnit) { saidSrc = ''; more = true; }
          prevUnit = (rawSrc && !signAt[k]) ? u : -1;
          out.push({
            page: pi + 1, line: li + 1, index: k + 1, lineLen: lineCells.length,
            dots: lineCells[k], script: scriptAt[k] || null, more: more,
            sign: signAt[k] || null, digit: digitAt[k] || null, src: saidSrc,
            letter: letterAt[k] || letterOf(lineCells[k], scriptAt[k]),
            wordStart: !!startAt[k], word: wordAt[k] || ''
          });
        }
    });
    return out;
  }

  /* Emptying the grid also stops a page-by-page build that is still running, so a stale
     build can never put cells back into a result that has been cleared. */
  function clearGrid() {
    cellEls = [];
    flat = [];
    pageIndex = 0;
    pageOffsets = [];
    findIndex = null; findHits = []; findAt = -1; findQuery = '';
    if ($('cellgrid')) $('cellgrid').innerHTML = '';
    var el = $('build-note');
    if (el) { el.hidden = true; el.textContent = ''; }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var cellEls = [];

  function pageWord() {
    return S('pageOf', { n: pageIndex + 1, total: last.brf.pages.length });
  }

  /* One page, whole, in one go: its title and its rows as a single HTML string, which is far
     faster to put in place than the same cells made one by one. A page is at most a few
     thousand cells, so this is a frame's work even on a slow phone. */
  function renderPage(pi, cursorAt, announce) {
    showLastPrint();
    var grid = $('cellgrid');
    if (!grid || !last) return;
    var pages = last.brf.pages;
    if (!pages.length) { grid.innerHTML = ''; flat = []; cellEls = []; return; }
    pageIndex = Math.max(0, Math.min(pages.length - 1, pi));
    flat = buildPageFlat(pageIndex);
    var page = pages[pageIndex];
    var h = '<div class="cellpage"><p class="cellpage-title">' + esc(t('page') + ' ' + (pageIndex + 1)) + '</p>';
    var at = 0;
    page.forEach(function (lineCells) {
      h += '<div class="cellrow">';
      for (var k = 0; k < lineCells.length; k++) h += cellHtml(flat[at + k], at + k);
      h += '</div>';
      at += lineCells.length;
    });
    h += '</div>';
    grid.innerHTML = h;
    var els = grid.querySelectorAll('.cell');
    cellEls = new Array(els.length);
    for (var i = 0; i < els.length; i++) cellEls[i] = els[i];
    var want = cursorAt === 'last' ? flat.length - 1 : (cursorAt === 'first' || cursorAt == null ? 0 : cursorAt);
    focusIndex = Math.max(0, Math.min(flat.length - 1, want));
    setCursor(focusIndex, !!announce, announce ? pageWord() : '');
  }

  /* The page turns, and the reader hears which page it is before the cell under the cursor. */
  function turnPage(dir, announce) {
    if (!last || !last.brf.pages.length) return;
    var target = pageIndex + dir;
    if (target < 0 || target >= last.brf.pages.length) return;
    renderPage(target, dir > 0 ? 'first' : 'last', false);
    if (announce !== false) {
      var ks = $('key-status');
      if (ks) ks.textContent = pageWord() + ' ' + cellLabel(flat[focusIndex]);
    }
    scrollCursorIntoView();
  }

  /* Each cell is one plain element whose own text is what a screen reader says. The drawn
     dots are empty elements and the dot numbers are drawn by CSS from a data attribute, so
     nothing visual ever reaches the accessibility tree and nothing is aria-hidden that
     carries meaning. */
  function cellHtml(entry, index) {
    var dots = entry.dots;
    var h = '<span class="cell' + (dots === '0' ? ' blank' : '') + '" data-i="' + index + '">' +
      '<span class="vis" aria-hidden="true"><span class="dots">';
    for (var d = 1; d <= 6; d++) {
      h += '<span class="dot' + (dots !== '0' && dots.indexOf(String(d)) >= 0 ? ' on' : '') + '"></span>';
    }
    h += '</span><span class="num">' + (dots === '0' ? '\u00b7' : dots) + '</span></span>' +
      '<span class="sr-only">' + esc(cellText(entry)) + '</span></span>';
    return h;
  }

  /* The keyboard extra: the container has the one tab stop, arrows move a visible cursor
     and the cell under it is announced. The cell elements themselves never change. */
  /* Moving the cursor touches two elements, not the whole grid: on a long document a full
     scan per arrow key is what makes reading feel stuck. */
  function setCursor(i, announce, prefix) {
    var grid = $('cellgrid');
    if (!grid || !flat.length) return;
    if (!cellEls.length) return;
    i = Math.max(0, Math.min(cellEls.length - 1, i));
    var prev = cellEls[focusIndex];
    var el = cellEls[i];
    if (prev && prev !== el) prev.classList.remove('cursor');
    if (el) el.classList.add('cursor');
    focusIndex = i;
    if (announce) {
      var ks = $('key-status');
      if (ks) ks.textContent = (prefix ? prefix + ' ' : '') + cellLabel(flat[i]);
    }
    scrollCursorIntoView();
  }

  /* Reading with the arrow keys must not cost a layout per keystroke: the scroll check is
     asked for once per frame, however many keys arrive in that frame. */
  var scrollPending = 0;
  function scrollCursorIntoView() {
    if (scrollPending) return;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    scrollPending = raf(function () {
      scrollPending = 0;
      var grid = $('cellgrid');
      var el = cellEls[focusIndex];
      if (!grid || !el) return;
      var r = el.getBoundingClientRect();
      var box = grid.getBoundingClientRect();
      if (r.left < box.left || r.right > box.right) {
        grid.scrollLeft += (r.left - box.left) - 8;
      }
    });
  }

  function moveCursor(delta, announce) {
    if (!flat.length) return;
    var next = focusIndex + delta;
    if (next >= 0 && next < flat.length) { setCursor(next, announce !== false); return; }
    if (next < 0) { if (pageIndex > 0) turnPage(-1, announce); return; }
    if (pageIndex + 1 < last.brf.pages.length) turnPage(1, announce);
  }

  function lineStartEnd(end) {
    if (!flat.length) return;
    var cur = focusIndex;
    var line = flat[cur] ? flat[cur].line : 1, page = flat[cur] ? flat[cur].page : 1;
    var i = cur;
    if (end) { while (i + 1 < flat.length && flat[i + 1].line === line && flat[i + 1].page === page) i++; }
    else { while (i - 1 >= 0 && flat[i - 1].line === line && flat[i - 1].page === page) i--; }
    setCursor(i, true);
  }

  function lineJump(dir) {
    if (!flat.length) return;
    var cur = focusIndex;
    var lineLen = flat[cur] ? flat[cur].lineLen : 1;
    var next = cur + dir * lineLen;
    if (next >= 0 && next < flat.length) { setCursor(next, true); return; }
    /* the edge of the page: the line after the last one is the next page's first */
    if (dir > 0) { if (pageIndex + 1 < last.brf.pages.length) turnPage(1, true); }
    else if (pageIndex > 0) turnPage(-1, true);
  }

  function relabel() {
    var grid = $('cellgrid');
    if (!grid || !flat.length) return;
    var cells = grid.querySelectorAll('.cell');
    for (var i = 0; i < cells.length && i < flat.length; i++) {
      var said = cells[i].querySelector('.sr-only');
      if (said) said.textContent = cellText(flat[i]);
    }
  }

  /* ---------- the whole result as text (for copying and for BRF checking) ---------- */
  function renderText() {
    if (last && last.fromFile) return;
    var box = $('outtext-box');
    if (box && !box.open) { $('outtext').textContent = ''; return; }
    var out = $('outtext');
    if (!out || !last) return;
    var lines = [];
    last.brf.pages.forEach(function (page, n) {
      page.forEach(function (lineCells) {
        var s = '';
        for (var i = 0; i < lineCells.length; i++) {
          var d = lineCells[i];
          if (d === '0') { s += '\u2800'; continue; }
          var m = 0;
          for (var k = 0; k < d.length; k++) m |= 1 << (parseInt(d[k], 10) - 1);
          s += String.fromCharCode(0x2800 + m);
        }
        lines.push(s);
      });
      lines.push('');
    });
    out.textContent = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  /* ---------- translate ---------- */
  /* What the result is written in, named from the input language in force rather than from the
     tables the last translation happened to use. With Hindi chosen the answer is Bharati
     Braille 2.1 and never a grade, because Hindi has no contracted form and the grade control
     is not even on the page. Automatic names what the text actually used, which for a mixed
     passage is both tables. */
  function languageLabel(result) {
    var r = result || (last && last.result) || {};
    var tables = r.tables || [];
    var en = grade === 'g2' ? S('tableEn2Name') : S('tableEnName');
    if (inputMode === 'hi') {
      /* Hindi is chosen, so the page is a Hindi page and the grade is never named. If the
         text also carried English, say so: the cells really are English braille, and calling
         them Bharati Braille alone would be false. */
      var hasEnglish = tables.indexOf('en') >= 0 || tables.indexOf('en2') >= 0;
      return hasEnglish ? S('tableHiName') + ' + ' + S('tableEnPlain') : S('tableHiName');
    }
    if (inputMode === 'en') {
      return tables.indexOf('hi') >= 0 ? en + ' + ' + S('tableHiName') : en;
    }
    var parts = tables.map(function (x) {
      if (x === 'hi') return S('tableHiName');
      return x === 'en2' ? S('tableEn2Name') : S('tableEnName');
    });
    return parts.length ? parts.join(' + ') : en;
  }

  /* The paper, in its own line and in his terms: the braille pages, and the sheets they take.
     One side of a sheet carries one page here, so the two numbers are the same number, and
     both are said rather than one being left to be worked out. */
  function paperText(pages) {
    var n = pages || 1;
    if (n === 1) return S('paperOne');
    return S('paperLine', { pages: n, sheets: n });
  }

  /* How long the sheet will take. It is an estimate from the number of cells and the speed
     written in js/config.js, and it says the speed it used, so a wrong machine is visible in
     the sentence rather than hidden behind a number. */
  function timeText(cells) {
    var cps = (CFG && CFG.embossCps) || 100;
    var n = Math.round((cells || 0) / cps / 60 * 10) / 10;
    if (n < 1) return S('paperTimeOne', { cps: cps });
    return S('paperTime', { n: n < 10 ? n.toFixed(1) : String(Math.round(n)), cps: cps });
  }
  function renderSummary() {
    renderProof();
    if (!last || last.fromFile) return;
    var opts = settings();
    if ($('paper-line')) {
      $('paper-line').textContent = paperText(last.brf.pageCount) + '.' +
        (last.cells ? ' ' + timeText(last.cells) : '');
    }
    $('summary').textContent = S('summary', {
      chars: last.result.characters, cells: last.cells,
      cols: opts.cols, rows: opts.rows, tables: languageLabel(last.result)
    });
  }

  /* The confirmation, said rather than shown: the summary is on screen, but a reader who
     cannot see it needs to hear that the translation finished and what came out. */
  function announceReady() {
    if (!last) { status(S('ready'), 'good'); return; }
    var opts = settings();
    var pagesText = last.brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: last.brf.pageCount });
    status(S('readyWith', {
      chars: last.result.characters, cells: last.cells, pages: pagesText, tables: languageLabel(last.result)
    }), 'good');
  }

  /* A settings change brings the result into view without taking focus off the control the
     reader is using, and without pushing that control off the screen: the page scrolls as far
     towards the top of the result as the control's own position allows, and no further. */
  function revealResult() {
    var r = $('result');
    if (!r || r.hidden) return;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var top = r.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
    var target = top;
    var active = document.activeElement;
    if (active && active !== document.body && active.getBoundingClientRect) {
      var box = active.getBoundingClientRect();
      var controlBottom = box.bottom + (window.scrollY || window.pageYOffset || 0);
      /* never scroll so far that the control leaves the bottom of the screen */
      target = Math.min(target, controlBottom - vh + 16);
    }
    var now = window.scrollY || window.pageYOffset || 0;
    target = Math.max(now, target);
    if (Math.abs(target - now) < 2) return;
    window.scrollTo(0, Math.max(0, target));
  }

  function focusResult() {
    var r = $('result');
    if (!r || r.hidden) return;
    if (r.scrollIntoView) r.scrollIntoView({ block: 'start' });
    var title = $('result-title');
    if (!title) return;
    /* the focus stops on the result itself: the reader hears the heading, the page count and
       the summary, and the next Tab is Print, then Download, then Share, in that order */
    try { title.focus({ preventScroll: true }); } catch (e) { title.focus(); }
  }

  function translate(opts) {
    dropStaleRecovered();
    opts = opts || {};
    applyDetection(!opts.quiet);
    var text = ($('text') || {}).value || '';
    if (!text.trim()) {
      lastAttempt = null;
      lastOutcome = { key: 'emptyInput', kind: 'bad' };
      status(S('emptyInput'), 'bad');
      if ($('summary')) $('summary').textContent = '';
      clearGrid();
      setWarnings(null);
      setOutputShown(false);
      setActionsEnabled(false);
      if ($('text')) { $('text').focus(); }
      return;
    }
    if (grade === 'g2' && !(window.English2 && window.English2.status() === 'ready')) {
      /* first Grade 2 use: prepare the engine, then translate this same text */
      ensureGrade2(function () { translate(); });
      return;
    }
    if (text.length > 400) status(S('working'), 'good');
    var result = window.MixedBraille.translate(text, { grade: grade, lang: inputLang });
    lastAttempt = result;
    if (!result.cells) {
      lastOutcome = { key: 'nothing', kind: 'bad' };
      status(S('nothing'), 'bad');
      /* nothing was translated, so nothing stays behind in the result card */
      if ($('summary')) $('summary').textContent = '';
      clearGrid();
      setWarnings(result);
      setOutputShown(false);
      return;
    }
    var opts = settings();
    /* a table typed into the box, with the pipe or with Tab, is set as a braille table where it
       stands: the same rule as a table inside a Word file, without a separate page for it */
    var typedTable = /[|\t]/.test(text);
    if (DOC_TABLES.length || DOC_HEADINGS.length || typedTable) {
      result = docBlocksInto(result, opts, text.split('\n'));
    }
    if (result.headingLines) opts.noIndentLines = result.headingLines;
    var brf = buildBrf(result, opts);
    fileResultView(false);
    last = { cells: writtenCells(brf), brf: brf, result: result, scripts: scriptQueue(result), srcs: srcQueue(result, 'srcs'), units: srcQueue(result, 'units') };
    findIndex = null; findHits = []; findAt = -1; findQuery = '';
    findStatus('');
    setActionsEnabled(true);
    updateOptionsVisibility();
    focusIndex = 0;

    preferHindi = result.tables.indexOf('hi') >= 0;
    renderSummary();
    setWarnings(result);
    preparePages();
    renderPage(0, 0, false);
    renderText();
    setOutputShown(true);

    /* the result is whole the moment the first page is in place: the .brf never waited for
       the grid, and the other pages are made as the reader reaches them */
    announceReady();
    lastOutcome = { key: 'ready', kind: 'good' };
    if (!opts.quiet) focusResult();
  }

  /* What a Word file carries besides plain paragraphs, put in its place in the braille.

     A table becomes a braille table where it stood: each cell is translated on its own and the
     columns are padded in cells, which is the only way they line up, because a padded print line
     is not a padded braille line once a contraction or a matra has taken a cell.

     A heading becomes a heading, by the rules a braille book follows: one blank line above and
     one below, level 1 centred on the line, level 2 and lower at the left margin, and neither
     of them carrying the two-cell paragraph indent.

     Both are done in one walk from the top of the file down, so a line that is inserted above
     does not move the place the next one belongs to. */
  function docBlocksInto(result, opts, srcLines) {
    var lines = result.lines || [], brks = result.breaks || [];
    if (!lines.length) return result;
    var events = [], i;
    for (i = 0; i < DOC_HEADINGS.length; i++) {
      events.push({ at: DOC_HEADINGS[i].line, kind: 'head', level: DOC_HEADINGS[i].level });
    }
    for (i = 0; i < DOC_TABLES.length; i++) events.push({ at: DOC_TABLES[i].line, kind: 'table', rows: DOC_TABLES[i].rows });
    /* the rows typed in the box: a run of lines with a pipe or a Tab in them */
    var src = srcLines || [];
    var k = 0;
    while (k < src.length) {
      if (!/[|\t]/.test(src[k] || '')) { k++; continue; }
      var from = k, raw = [];
      while (k < src.length && /[|\t]/.test(src[k] || '')) { raw.push(src[k]); k++; }
      var rows = typedRows(raw);
      if (rows.length) events.push({ at: from, kind: 'table', rows: rows, span: raw.length });
    }
    events.sort(function (a, b) { return a.at - b.at; });

    var usable = Math.max(10, opts.cols - (opts.leftMargin || 0));
    var shift = 0;
    var headingLines = {};

    function blank() { return []; }
    /* one typed line as cells: Tab if the line has one, otherwise the pipe */
    function typedRows(raw) {
      if (!window.Table) return [];
      var sep = /\t/.test(raw[0]) ? '\t' : '|';
      var out = [];
      for (var r = 0; r < raw.length; r++) {
        var cells = window.Table.parseLine(raw[r], sep).map(function (c) { return String(c).trim(); });
        while (cells.length && !cells[0]) cells.shift();
        while (cells.length && !cells[cells.length - 1]) cells.pop();
        if (cells.length > 1) out.push(cells);
      }
      return out;
    }
    function splice(at, count, blocks) {
      lines.splice.apply(lines, [at, count].concat(blocks));
      brks.splice.apply(brks, [at, count].concat(blocks.map(function () { return []; })));
    }

    for (i = 0; i < events.length; i++) {
      var ev = events[i];
      var at = ev.at + shift;
      if (!(at >= 0 && at <= lines.length)) continue;
      if (ev.kind === 'table') {
        if (!window.Table || !window.MixedBraille) continue;
        var built = null;
        try {
          built = window.Table.build(ev.rows, {
            cols: opts.cols,
            translate: function (text) {
              var one = window.MixedBraille.translate(String(text), { grade: grade, lang: inputLang });
              return (one.lines && one.lines[0]) || [];
            }
          });
        } catch (e) { built = null; }
        if (!built || !built.blocks.length) continue;
        var span = ev.span || 1;
        splice(at, span, built.blocks);
        shift += built.blocks.length - span;
        continue;
      }
      /* a heading: one blank line above, one below, and the line itself set as a heading */
      var cells = lines[at] || [];
      var before = 0, after = 0;
      if (at > 0 && (lines[at - 1] || []).length) before = 1;
      if (at + 1 < lines.length && (lines[at + 1] || []).length) after = 1;
      /* level 1 is centred on the line, level 2 and lower start at the left margin, and
         neither carries the paragraph indent (js/brf.js is told which lines these are) */
      var lead = 0;
      if (ev.level <= 1 && cells.length && cells.length < usable) {
        lead = Math.max(0, Math.floor((usable - cells.length) / 2));
      }
      var headed = [];
      for (var g = 0; g < lead; g++) headed.push('0');
      headed = headed.concat(cells);
      var add = [];
      if (before) add.push(blank());
      add.push(headed);
      if (after) add.push(blank());
      splice(at, 1, add);
      shift += add.length - 1;
      headingLines[at + (before ? 1 : 0)] = true;
    }
    result.headingLines = headingLines;
    return result;
  }

  /* The characters that had no braille, described instead of pasted: the character itself
     often has no glyph on the reader's machine, so the message would show an empty box. A
     character with a name is named, an emoji is called an emoji, and anything else is given
     as its code point. */
  var CHAR_NAMES = {
    "\u20B9": "rupee sign", "\u00A9": "copyright sign", "\u00AE": "registered sign",
    "\u2122": "trade mark sign", "\u00B0": "degree sign", "\u00A7": "section sign",
    "\u00B6": "pilcrow sign", "\u2022": "bullet", "\u2026": "ellipsis",
    "\u2013": "en dash", "\u2014": "em dash", "\u00B1": "plus-minus sign",
    "\u00D7": "multiplication sign", "\u00F7": "division sign", "\u2039": "single left angle quote",
    "\u203A": "single right angle quote", "\u00A3": "pound sign", "\u20AC": "euro sign",
    "\u00A5": "yen sign", "\u2190": "leftwards arrow", "\u2191": "upwards arrow",
    "\u2192": "rightwards arrow", "\u2193": "downwards arrow", "\u2713": "check mark",
    "\u221E": "infinity", "\u221A": "square root"
  };
  function isEmoji(ch) {
    try { return /\p{Extended_Pictographic}/u.test(ch); } catch (e) { return false; }
  }
  function describeChar(ch) {
    var cp = ch.codePointAt(0);
    if (CHAR_NAMES[ch]) return CHAR_NAMES[ch];
    if (isEmoji(ch)) return S('warningEmoji');
    var hex = cp.toString(16).toUpperCase();
    while (hex.length < 4) hex = '0' + hex;
    return 'U+' + hex;
  }
  function describeChars(list) {
    var shown = list.slice(0, 6).map(describeChar);
    var text = shown.join(', ');
    if (list.length > shown.length) text += ' …';
    return text;
  }
  /* The skipped characters, said once and said in the right place. With a result the line sits
     beside the summary; with no result at all it sits under the status, where it is the only
     explanation there is. The count is how many characters were dropped, so two emoji say
     "2 characters"; the names after it are unique. */
  function setWarnings(result) {
    var all = (result && result.warnings) || [];
    var names = (result && result.warningChars) || [];
    var text = '';
    if (all.length) {
      text = all.length === 1
        ? S('resultWarnOne', { list: describeChars(names) })
        : S('resultWarn', { n: all.length, list: describeChars(names) });
    }
    var inResult = $('result-warn'), inText = $('text-warn');
    var withResult = $('result') && !$('result').hidden;
    if (inResult) {
      inResult.textContent = text;
      inResult.hidden = !text || !withResult;
    }
    if (inText) {
      inText.textContent = text;
      inText.hidden = !text || withResult;
    }
  }

  /* ---------- the name the .brf arrives with ---------- */
  /* <base>-<cells>x<lines>-<YYYY-MM-DD-HHMM>.brf, so a folder of them still says what each one
     is and when it was made. The base is the uploaded file's own name, or the first line of the
     text. Devanagari stays Devanagari: the name is read aloud, and a Hindi first line should
     give a Hindi name. Only what Windows refuses comes out. */
  /* ---------- the base name in Latin letters ---------- */
  /* A braille display shows file names in eight-dot computer braille, which is a one-to-one
     map onto ASCII. Devanagari has no computer braille, so a Hindi name cannot be read on the
     device or typed to jump to the file. The name is therefore transliterated: consonants with
     their inherent a (dropped at the end of a word), matras as vowel letters, anusvara and
     chandrabindu as n, visarga as h, the nukta forms as their usual Latin, danda and the rest
     of the punctuation dropped. A name he can read and type is the whole point, so this is a
     plain scheme, not a scholarly one. */
  var DEV_CONSONANT = {
    "\u0915": "k", "\u0916": "kh", "\u0917": "g", "\u0918": "gh", "\u0919": "ng",
    "\u091a": "ch", "\u091b": "chh", "\u091c": "j", "\u091d": "jh", "\u091e": "ny",
    "\u091f": "t", "\u0920": "th", "\u0921": "d", "\u0922": "dh", "\u0923": "n",
    "\u0924": "t", "\u0925": "th", "\u0926": "d", "\u0927": "dh", "\u0928": "n",
    "\u092a": "p", "\u092b": "ph", "\u092c": "b", "\u092d": "bh", "\u092e": "m",
    "\u092f": "y", "\u0930": "r", "\u0932": "l", "\u0935": "v",
    "\u0936": "sh", "\u0937": "sh", "\u0938": "s", "\u0939": "h", "\u0933": "l"
  };
  var DEV_NUKTA = { "\u0915": "q", "\u0916": "kh", "\u0917": "g", "\u091c": "z", "\u0921": "r", "\u0922": "rh", "\u092b": "f", "\u092f": "y" };
  var DEV_VOWEL = {
    "\u0905": "a", "\u0906": "aa", "\u0907": "i", "\u0908": "i", "\u0909": "u", "\u090a": "u",
    "\u090b": "ri", "\u0960": "ri", "\u090c": "li", "\u0961": "li",
    "\u090f": "e", "\u0910": "ai", "\u0913": "o", "\u0914": "au",
    "\u090d": "e", "\u090e": "e", "\u0911": "o", "\u0912": "o", "\u0950": "om"
  };
  var DEV_MATRA = {
    "\u093e": "aa", "\u093f": "i", "\u0940": "i", "\u0941": "u", "\u0942": "u",
    "\u0943": "ri", "\u0944": "ri", "\u0945": "e", "\u0946": "e", "\u0947": "e",
    "\u0948": "ai", "\u0949": "o", "\u094a": "o", "\u094b": "o", "\u094c": "au"
  };
  var DEV_SIGN = { "\u0902": "n", "\u0901": "n", "\u0903": "h" };
  var DEV_DIGIT = { "\u0966": "0", "\u0967": "1", "\u0968": "2", "\u0969": "3", "\u096a": "4", "\u096b": "5", "\u096c": "6", "\u096d": "7", "\u096e": "8", "\u096f": "9" };
  var DEV_DROP = { "\u094d": "", "\u0964": "", "\u0965": "", "\u0970": "", "\u093d": "", "\u093c": "",
    "\u0951": "", "\u0952": "", "\u0953": "", "\u0954": "", "\u200c": "", "\u200d": "" };

  function devLetter(c) {
    return !!(DEV_CONSONANT[c] || DEV_VOWEL[c] || DEV_MATRA[c] || DEV_SIGN[c] || DEV_DIGIT[c] || c === "\u093c" || c === "\u094d");
  }

  function latinise(text) {
    var ch = Array.from(String(text || ""));
    var out = "";
    var i = 0;
    while (i < ch.length) {
      var c = ch[i];
      var hasNukta = DEV_CONSONANT[c] && ch[i + 1] === "\u093c";
      if (DEV_CONSONANT[c]) {
        var lat = hasNukta ? (DEV_NUKTA[c] || DEV_CONSONANT[c]) : DEV_CONSONANT[c];
        var j = i + (hasNukta ? 2 : 1);
        var nx = ch[j];
        if (nx !== undefined && DEV_MATRA[nx] !== undefined) { out += lat + DEV_MATRA[nx]; i = j + 1; continue; }
        if (nx === "\u094d") { out += lat; i = j + 1; continue; }
        /* the inherent a, unless the word ends on this consonant */
        var wordEnds = (nx === undefined) || !devLetter(nx);
        out += lat + (wordEnds ? "" : "a");
        i = j;
        continue;
      }
      if (DEV_VOWEL[c] !== undefined) { out += DEV_VOWEL[c]; i++; continue; }
      if (DEV_MATRA[c] !== undefined) { out += DEV_MATRA[c]; i++; continue; }
      if (DEV_SIGN[c] !== undefined) { out += DEV_SIGN[c]; i++; continue; }
      if (DEV_DIGIT[c] !== undefined) { out += DEV_DIGIT[c]; i++; continue; }
      if (DEV_DROP[c] !== undefined) { i++; continue; }
      if (/\s/.test(c)) { out += " "; i++; continue; }
      if (/[A-Za-z0-9]/.test(c)) { out += c; i++; continue; }
      i++;   /* anything else has no sensible Latin form: drop it */
    }
    return out;
  }

  /* Latin stays exactly as it is: only a name carrying Devanagari is transliterated. */
  function latinBase(s) {
    return /[\u0900-\u097f]/.test(String(s || "")) ? latinise(s) : String(s || "");
  }

  function brfBase() {
    var src = '';
    if (lastFileBase) {
      src = lastFileBase;
    } else {
      var lines = String(($('text') && $('text').value) || '').split(/\r\n|\r|\n/);
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].trim()) { src = lines[i].trim(); break; }
      }
      src = cut30(nameSafe(latinBase(src)));
    }
    var s = nameSafe(latinBase(src));
    return s || 'braille';
  }

  /* A name the filesystem will take: no control characters, none of \ / : * ? " < > |,
     no run of spaces left as spaces, no dot or hyphen left hanging at either end. */
  function nameSafe(s) {
    return String(s || '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/[\\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '-')
      .replace(/^[.\-]+/, '')
      .replace(/[.\-]+$/, '');
  }

  /* About thirty characters, cut at a word boundary rather than through the middle of a word,
     and never left holding a vowel sign without the letter it belongs to. */
  function cut30(s) {
    var cps = Array.from(String(s || ''));
    if (cps.length <= 30) return String(s || '');
    var head = cps.slice(0, 30).join('');
    var at = head.lastIndexOf('-');
    if (at > 0) head = head.slice(0, at);
    while (head && /[\p{M}]/u.test(Array.from(head).pop())) head = Array.from(head).slice(0, -1).join('');
    return head.replace(/[.\-]+$/, '');
  }

  function brfName(cols, rows) {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var stamp = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes());
    return brfBase() + '-' + cols + 'x' + rows + '-' + stamp + '.brf';
  }

  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function download() {
    if (!last) return;
    var name = brfName(last.brf.cols, last.brf.rows);
    saveBlob(new Blob([last.brf.text], { type: 'application/octet-stream' }), name);
    status(S('downloading', {
      name: name,
      pages: last.brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: last.brf.pageCount })
    }), 'good');
  }

  /* ---------- the phone's own share sheet ---------- */
  /* A file made on a phone is no use until it can leave the browser: WhatsApp, Telegram,
     mail, Files. Where the browser has a share sheet for files, the file goes there; where it
     has none, the ordinary download is what the button does instead. Both outputs share:
     the .brf, and the text taken out of a .brf as .txt or .docx. */
  function brfFile() {
    if (!last) return null;
    try {
      return new File([last.brf.text], brfName(last.brf.cols, last.brf.rows), { type: 'application/octet-stream' });
    } catch (e) { return null; }
  }

  function textFile(kind) {
    if (!recovered) return null;
    var base = brfBase() || 'text';
    try {
      if (kind === 'docx') {
        return new File([window.DocxOut.build(recovered)], base + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      }
      return new File(['\uFEFF' + recovered], base + '.txt', { type: 'text/plain' });
    } catch (e) { return null; }
  }

  function canShareFile(f) {
    if (!f) return false;
    try {
      return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [f] }));
    } catch (e) { return false; }
  }

  function shareFile(f, fallback) {
    if (!f) return;
    if (!canShareFile(f)) { fallback(); return; }
    navigator.share({ files: [f], title: f.name }).then(function () {
      status(S('shared', { name: f.name }), 'good');
    }, function (err) {
      /* the reader closed the sheet: nothing happened, and nothing is said */
      if (err && err.name === 'AbortError') return;
      fallback();
      status(S('shareFailed'), 'bad');
    });
  }

  function shareBrf() { shareFile(brfFile(), download); }
  function shareText(kind) { shareFile(textFile(kind), function () { downloadText(kind); }); }

  /* ---------- finding a word in the result ---------- */
  /* A long document can only be walked with arrows, which is no way to reach page 400. So the
     result carries an index of its own: the characters of the source, each pointing at the
     cell it became and the page that cell is on. Built once, when the result changes. */
  var findIndex = null;
  var findHits = [];
  var findAt = -1;
  var findQuery = '';

  function buildFindIndex() {
    findIndex = null;
    if (!last) return null;
    var srcs = last.srcs || [];
    var text = '', pageOf = [], flatOf = [];
    var qp = 0;
    last.brf.pages.forEach(function (page, pi) {
      var flatAt = 0;
      page.forEach(function (lineCells) {
        for (var i = 0; i < lineCells.length; i++) {
          var cell = lineCells[i];
          if (cell === '0') { flatAt++; continue; }
          var s = srcs[qp] || '';
          qp++;
          for (var k = 0; k < s.length; k++) {
            text += s.charAt(k);
            pageOf.push(pi);
            flatOf.push(flatAt);
          }
          flatAt++;
        }
      });
    });
    findIndex = { text: text, lower: text.toLowerCase(), pageOf: pageOf, flatOf: flatOf };
    return findIndex;
  }

  function findMatches(query) {
    if (!findIndex && !buildFindIndex()) return [];
    var q = String(query || '').trim();
    if (!q) return [];
    var hay = findIndex.lower, needle = q.toLowerCase(), out = [];
    var at = hay.indexOf(needle);
    while (at >= 0 && out.length < 5000) {
      out.push(at);
      at = hay.indexOf(needle, at + needle.length);
    }
    return out;
  }

  function findStatus(text) {
    var el = $('find-status');
    if (el) el.textContent = text;
  }

  /* The reader types a word, presses Enter, and lands on it: the page is built, the cursor is
     on the cell, and the count and the place are said out loud. Enter again goes to the next
     one, and round again at the end. */
  function findNext(reset) {
    var box = $('find-text');
    var query = box ? box.value : '';
    if (!String(query).trim()) { findHits = []; findAt = -1; findQuery = ''; findStatus(''); return; }
    if (reset || query !== findQuery) {
      findQuery = query;
      findHits = findMatches(query);
      findAt = -1;
    }
    if (!findHits.length) {
      findAt = -1;
      findStatus(S('findNone', { q: String(query).trim() }));
      return;
    }
    findAt = (findAt + 1) % findHits.length;
    var cell = findHits[findAt];
    var page = findIndex.pageOf[cell];
    var flatAt = findIndex.flatOf[cell];
    renderPage(page, flatAt, false);
    setCursor(flatAt, false);
    var entry = flat[flatAt];
    findStatus(S('findMatch', {
      n: findAt + 1, total: findHits.length, page: page + 1,
      line: entry ? entry.line : 1, cell: entry ? entry.index : 1
    }));
  }

  /* ---------- the text taken out of a .brf ---------- */
  /* The text from a .brf belongs to that file: another file, or Clear, takes it away, so a
     stale text can never be downloaded under a new name. */
  /* the text taken out of a .brf belongs to that file: once the box holds something else, the
     text downloads that belonged to it go with it */
  function dropStaleRecovered() {
    if (!recovered) return;
    if ($('text') && $('text').value === recovered) return;
    clearRecovered();
  }

  function clearRecovered() {
    brfSource = null;
    recovered = '';
    updateTextActions();
    /* a new file is a new book: the chapters of the file before it must not stay behind */
    bookReset();
  }

  function bookReset() {
    BOOK.parts = [];
    BOOK.added = 0;
    BOOK.epubToc = false;
    if ($('book-list')) $('book-list').innerHTML = '';
    bookShow();
  }

  function updateTextActions() {
    var on = !!recovered;
    /* the text actions sit with the other actions on a result, so the row has to be there
       whenever one of them is */
    if (on && $('result-actions')) $('result-actions').hidden = false;
    ['btn-txt', 'btn-docx'].forEach(function (id) {
      var b = $(id);
      if (!b) return;
      b.hidden = !on;
      b.disabled = !on;
    });
    var shares = { 'btn-share-txt': 'txt', 'btn-share-docx': 'docx' };   /* never shown */
    Object.keys(shares).forEach(function (id) {
      var b = $(id);
      if (!b) return;
      var ok = on && canShareFile(textFile(shares[id]));
      b.hidden = !ok;
      b.disabled = !ok;
    });
  }

  function downloadText(kind) {
    var f = textFile(kind);
    if (!f) return;
    saveBlob(f, f.name);
    status(S('textSaved', { name: f.name }), 'good');
  }

  /* ---------- printing ---------- */
  /* A browser cannot put braille bytes on a printer: a print-dialog job is a drawn page, and
     the .brf's own structure is lost before the driver sees it. Two routes reach the embosser,
     and this device says which one it uses.

     With an embosser address set (a phone, or a computer without the tool): Print submits the
     .brf straight to the embosser's own upload endpoint as a real form POST in a new tab, so
     the paper comes out without its page in the way. A page on https may not fetch or frame a
     plain-http address, but a form submission is a navigation, not a subresource: the browser
     lets it through (Safari asks once whether to continue to an insecure form) and the printer
     needs no CORS. The old route stays one Tab away as "Open the embosser's page", for a
     firmware that ignores the endpoint: there the same file is chosen by hand.

     With no address set (a computer running the Braille Setu Emboss tool): Print hands the
     .brf to the tool at 127.0.0.1, which sends the bytes to the embosser unchanged. The tool
     answers only this site's origin, and the browser asks once, the first time, whether the
     page may reach the local network. */
  var ADDRESS_KEY = 'bp.embosser';
  var ID_KEY = 'bp.embosserId';
  var COPY_GAP_MS = 1500;
  var PRINT_ENDPOINT = '/cgi-bin/print/idb';

  function embosserAddress() {
    try {
      return localStorage.getItem(ADDRESS_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  var COPIES_KEY = 'bp.copies';
  /* how many copies the page asks the tool for. One is the normal case, and the number is
     kept between visits so a reader who prints three copies twice does not retype it. */
  function copiesValue() {
    var el = $('copies');
    var row = $('copies-row');
    /* the field is not on screen on the direct route, so its number is not used either */
    if (row && row.hidden) return 1;
    var n = el ? parseInt(String(el.value), 10) : 1;
    if (!(n >= 1)) n = 1;
    if (n > 50) n = 50;
    return n;
  }
  function rememberCopies(n) {
    try { sessionStorage.setItem(COPIES_KEY, String(n)); } catch (e) {}
  }
  /* Copies belongs to every route, so the field is always on the step. The tool takes the
     count as a number; the direct post has no copies field this page can trust, so the sheet is
     sent once per copy; the browser's own dialog has its own copies box. */
  function updateCopiesVisibility() {
    var row = $('copies-row');
    if (row) row.hidden = false;
  }
  /* The step carries the route Settings configures, and only that one. On Wi-Fi the sheet
     goes straight to the embosser, so the Safari warning and the way back to the printer's
     own page both belong on screen; on the local route the step is the tool's and neither is
     shown. The other route is never a second button on this step. */
  /* Edge on an https page will not send a plain-http form post: it shows a warning with no way
     forward for a reader who cannot see it, so nothing leaves the machine. There the embosser's
     own page is the route: a top-level navigation to http://<address>/ is allowed, and the sheet
     is chosen on that page. Chrome on the desktop still sends the form, so it keeps that route.
     The choice follows the browser, not a setting. */
  function edgeNeedsPageRoute() {
    var ua = (navigator.userAgent || '');
    if (!/Edg\//.test(ua)) return false;
    if (location.protocol !== 'https:') return false;
    return !!embosserAddress();
  }

  function updatePrintRoute() {
    var local = localAvailable(), wifi = wifiAvailable();
    var primaryLocal = primaryIsLocal();
    var both = local && wifi;
    var direct = wifi && !primaryLocal;
    updateCopiesVisibility();
    /* one button, one outcome: the note that explained which way it would go is gone */
    if ($('btn-open-page')) $('btn-open-page').hidden = !wifi;
    /* the chosen route is the main button; the other route is offered beside it only when it
       works too, so a route that works is never hidden and one that cannot work never appears */
    /* One print button, and it is the one that works on this computer: the tool when it
       answers, the saved address when it does not. The second route and the embosser's own
       page are machinery, not choices: they are never on screen. */
    /* The button is always there and the press always tries: the page never decides from the
       user agent that printing cannot work. The one line and the one file appear only after an
       attempt has actually failed. */
    var canPrint = true;
    if ($('btn-send')) $('btn-send').hidden = !canPrint;
    if ($('btn-send-alt')) $('btn-send-alt').hidden = true;
    if ($('btn-open-page')) $('btn-open-page').hidden = true;
    if ($('btn-to-settings')) $('btn-to-settings').hidden = true;
    /* nothing can print here: the step says what is missing and offers the one thing that
       fixes it, in the same place the button would have been */
    if ($('print-tool')) $('print-tool').hidden = false;
    /* Print itself opens the Menu when there is no address, so the step needs no second
       control that does the same thing */
    if ($('btn-to-settings')) $('btn-to-settings').hidden = true;
    /* The way to get the tool, offered only where the tool is not answering: on the
       computer it runs on it is already there, so the offer would be noise. */
    if ($('print-tool')) $('print-tool').hidden = canPrint;
    applyPrintLabels();
    updateAddrLine();
  }
  /* A reader who only hears the button must hear which way it prints: the label names the
     route, and on the local route the button says so in its own words. */
  function applyPrintLabels() {
    var btn = $('btn-send');
    var alt = $('btn-send-alt');
    var primaryLocal = primaryIsLocal();
    var both = localAvailable() && wifiAvailable();
    if (btn) {
      /* the step's own button says what it does, so it never shares a word with the Print that
         opened the step */
      btn.textContent = S('printBtn');
      btn.setAttribute('aria-label', S('printSendAria'));
    }
    /* the second route, when both work: its own words, so the two buttons are told apart */
    if (alt) {
      alt.textContent = primaryLocal ? S('printViaWifiBtn') : S('printViaToolBtn');
      alt.setAttribute('aria-label', primaryLocal ? S('printOverWifiAria', { name: embosserLabel() })
        : S('printViaToolAria'));
      alt.hidden = true;
    }
  }

  /* The printer is remembered by the name it reports about itself, because the address is
     whatever the router handed out this week. The address is only the fast first try. */
  function embosserId() {
    try { return localStorage.getItem(ID_KEY) || ''; } catch (e) { return ''; }
  }
  function setEmbosserId(name) {
    try {
      if (name) localStorage.setItem(ID_KEY, String(name));
      else localStorage.removeItem(ID_KEY);
    } catch (e) {}
  }
  function setEmbosserAddress(value) {
    var a = String(value || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
    try {
      if (a) localStorage.setItem(ADDRESS_KEY, a);
      else localStorage.removeItem(ADDRESS_KEY);
    } catch (e) {}
    return a;
  }

  function openEmbosserPage(address) {
    try {
      /* no 'noopener' in the features: with it, window.open returns null and there is no way
         to tell a blocked popup from an opened tab. The opener is cut afterwards instead. */
      var w = window.open('http://' + address + '/', '_blank');
      if (w) {
        try { w.opener = null; } catch (e) {}
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  function sendToTool() {
    var tool = CFG.embossTool || {};
    if (!tool.url || typeof fetch !== 'function') { status(S('printNoTool'), 'bad'); return; }
    var name = brfName(last.brf.cols, last.brf.rows);
    var bytes;
    try {
      bytes = new TextEncoder().encode(selectedText());
    } catch (e) {
      status(S('notSent'), 'bad');
      return;
    }
    status(S('printing'), 'good');
    notePrint(S('lastPrintComputer'), 'sent');
    var ctl = null;
    var timer = null;
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        timer = setTimeout(function () { ctl.abort(); }, tool.timeoutMs || 20000);
      }
    } catch (e) {
      ctl = null;
    }
    var copies = copiesValue();
    rememberCopies(copies);
    /* the address travels with the print: the tool makes the request over the network, so a
       computer with no printer driver prints exactly as one with it, in any browser */
    var toolUrl = tool.url + '?name=' + encodeURIComponent(name) + '&copies=' + copies;
    if (embosserAddress()) toolUrl += '&addr=' + encodeURIComponent(embosserAddress());
    fetch(toolUrl, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain' },
      body: bytes,
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      if (lastPrintTo) notePrint(lastPrintTo, 'replied');
      return r.json();
    }).then(function (j) {
      if (timer) clearTimeout(timer);
      if (j && j.ok) {
        var pages = j.pages === 1 ? S('onePage') : S('manyPages', { n: j.pages });
        var made = (j.copies && j.copies > 1) ? j.copies : copies;
        status(made > 1 ? S('printedCopies', { copies: made, pages: pages, name: embosserLabel() }) : S('printed', { pages: pages, name: embosserLabel() }), 'good');
      } else {
        status(S('notSent'), 'bad');
      }
    }).catch(function () {
      if (timer) clearTimeout(timer);
      if (lastPrintTo) notePrint(lastPrintTo, 'noreply');
      /* the tool is not there. That is a tool problem, not an address problem: say what is
         wrong and leave the address field alone. */
      status(S('printNoTool'), 'bad');
    });
  }

  /* One press, one route: the sheet goes straight from this page to the embosser. The tool is
     only the fallback, and only for a browser that cannot put the file into the form. */
  /* ---------- the browser's own print dialog ---------- */
  /* A phone cannot open a socket to a printer, and a page cannot see one cabled to the
     computer. Both print the same way: the sheet goes into the page as plain text and the
     browser's own dialog opens, where the installed embosser or AirPrint is chosen. It is the
     one route every device has, so it is also where a direct send hands over. */
  function isPhone() {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) return true;
    /* an iPad reports a desktop Safari string; the touch screen is what gives it away */
    return (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
  }
  /* A home-screen app on an iPhone cannot open a print dialog: window.print() returns and
     nothing appears (iOS 27.0 to 27.2). There the buttons are replaced by one short line, so
     nothing on the page pretends to print when it cannot. */
  function printDialogPossible() {
    try { return navigator.standalone !== true; } catch (e) { return true; }
  }

  /* A browser that will not open a print dialog says nothing when asked. The beforeprint event
     is the only sign that a dialog really opened, so a press that produces no such sign is
     treated as a browser that cannot print: the buttons give way to the Files route. */
  function watchPrintOpened() {
    var opened = false;
    var mark = function () { opened = true; };
    window.addEventListener('beforeprint', mark);
    setTimeout(function () {
      window.removeEventListener('beforeprint', mark);
      if (opened) return;
      if ($('btn-print-dialog')) $('btn-print-dialog').hidden = true;
      if ($('btn-tactile-print')) $('btn-tactile-print').hidden = true;
      if ($('print-here-line')) $('print-here-line').hidden = false;
      if ($('tactile-print-line')) $('tactile-print-line').hidden = false;
      if ($('tactile-status') && $('tactile-result') && !$('tactile-result').hidden) {
        tacStatus(S('printUseFiles'), 'bad');
      } else {
        status(S('printUseFiles'), 'bad');
      }
    }, 900);
  }

  function applyPrintAvailability() {
    /* AirPrint hands the embosser a PDF, and the embosser does not print a PDF: on a phone the
       dialog route is a dead end, so the phone is never offered it. */
    /* The browser's own dialog works for a text page on any device, a phone included, and it
       worked that way before the tactile page arrived. It is only the tactile page that cannot
       use it, because AirPrint hands the embosser a PDF it will not print. */
    var can = printDialogPossible();
    var tactileCan = can && !isPhone();
    if ($('tactile-phone-line')) $('tactile-phone-line').hidden = !isPhone();
    if ($('btn-print-dialog')) $('btn-print-dialog').hidden = !can;
    if ($('btn-tactile-print')) $('btn-tactile-print').hidden = !tactileCan;
    /* one line at most, and on a phone it is the phone's own line */
    if ($('print-here-line')) $('print-here-line').hidden = can || isPhone();
    if ($('tactile-print-line')) $('tactile-print-line').hidden = can || isPhone();
    if ($('tactile-phone-line')) $('tactile-phone-line').hidden = !isPhone();
  }

  /* The braille sheet is filled when the result is made, and the press does nothing but put it
     on the page and call print() in the same tick: no await, no address, nothing that Safari
     could take the gesture away for. This is the same shape as the tactile page's Print. */
  function preparePrintSheet() {
    var pre = $('print-sheet-pre');
    if (!pre || !last || !last.brf) return;
    var text = selectedText();
    if (pre.textContent !== text) pre.textContent = text;
  }

  /* When the direct route gives up and the browser's own dialog takes over, the reason must
     ride along with the dialog's own line: a reader who hears only "printed from the dialog"
     has not been told that the embosser never answered. */
  var printNote = '';

  function printWithBrowser() {
    var pre = $('print-sheet-pre');
    if (!pre) { status(S('notSent'), 'bad'); return; }
    preparePrintSheet();
    document.body.classList.add('printing-sheet');
    /* reading a layout value forces the print styles to apply before the dialog opens */
    void document.body.offsetHeight;
    status((printNote ? printNote + ' ' : '') + S('printBrowserSent'), printNote ? 'bad' : 'good');
    printNote = '';
    watchPrintOpened();
    window.addEventListener('afterprint', printSheetClosed);
    try {
      window.print();
    } catch (e) {
      document.body.classList.remove('printing-sheet');
      window.removeEventListener('afterprint', printSheetClosed);
      status(S('printNoDialog'), 'bad');
      return;
    }
    setTimeout(function () { if (document.body.classList.contains('printing-sheet')) printSheetClosed(); }, 1500);
  }

  function printSheetClosed() {
    document.body.classList.remove('printing-sheet');
    window.removeEventListener('afterprint', printSheetClosed);
  }
  /* No address saved: the tool is asked for the printer rather than making him type one. */
  function findThenPrint() {
    var tool = CFG.embossTool || {};
    if (!tool.url || typeof fetch !== 'function') { printWithBrowser(); return; }
    var url = String(tool.url).replace(/\/emboss$/, '/find');
    status(S('printLooking'), 'good');
    fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var list = (j && j.found) ? j.found : [];
        if (list.length === 1 && list[0].address) {
          var a = setEmbosserAddress(list[0].address);
          if ($('embosser-addr')) $('embosser-addr').value = a;
          applyRoute();
          updatePrintRoute();
          sendDirectToPrinter(a, 'found');
          return;
        }
        if (list.length > 1) {
          showFound(list, function (address) { sendDirectToPrinter(address, 'found'); });
          status(S('printChoose'), 'bad');
          return;
        }
        printWithBrowser();
      })
      .catch(function () {
        printNote = S('printNoAnswerCheck', { addr: oldAddr });
        printWithBrowser();
      });
  }

  function printResult() {
    if (!last) return;
    if (!pagesOk()) { status(S('pagesBad'), 'bad'); return; }
    var address = embosserAddress();
    /* A saved address works on a phone too: the sheet leaves as a top-level form navigation,
       which no browser stops from an https page. Only a phone with no address saved falls back
       to its own print dialog, because a phone cannot go looking for a printer. */
    /* The tool on this computer is the route when it answers, exactly as it was before the
       embosser step was rebuilt: it can reach the printer in ways a page cannot, and on his
       computer it is what printed. The page's own post is the route when the tool is not there,
       and on a phone it is the only route. */
    if (address) {
      if (localAvailable() && !isPhone()) { sendToTool(); return; }
      sendDirectToPrinter(address);
      return;
    }
    if (localAvailable() && !isPhone()) { sendToTool(); return; }
    /* no address and no tool: the browser's own dialog is the route, as it was before the
       embosser step existed, and on a phone it is the only route there is */
    if (isPhone()) { printWithBrowser(); return; }
    findThenPrint();
  }
  /* the second button on the step, when both routes are on offer */
  function printResultAlt() {
    if (!last) return;
    if (!pagesOk()) { status(S('pagesBad'), 'bad'); return; }
    if (primaryIsLocal()) { var address = embosserAddress(); if (address) sendDirectToPrinter(address); return; }
    sendToTool();
  }

  /* The .brf goes into the form's file field, named the same way a download is named. A
     browser that will not take a file this way says so by leaving the field empty, and that
     is the one case the reader hears about: the sheet is not sent half-built. */
  function attachSheet(input, text, name) {
    if (typeof window.DataTransfer !== 'function' || typeof window.File !== 'function') return false;
    try {
      var sheet = new File([text], name, { type: 'text/plain' });
      var box = new DataTransfer();
      box.items.add(sheet);
      input.files = box.files;
      return !!(input.files && input.files.length === 1);
    } catch (e) {
      return false;
    }
  }

  /* ---------- can this computer see the embosser at all ---------- */
  /* One press asks the saved address for its front page and nothing else. A request that
     answers is the whole test; a request that does not is not a claim about the embosser,
     so the line says what was asked, how long it waited, and what to check. */
  var CHECK_WAIT_MS = 6000;
  var checkState = null;   /* { kind: 'none' | 'checking' | 'yes' | 'no', to: '', ms: 0 } */

  function secondsText(ms) {
    var s = ms / 1000;
    if (s < 1) return (Math.round(s * 10) / 10).toFixed(1);
    if (s < 10) return String(Math.round(s * 10) / 10);
    return String(Math.round(s));
  }

  function renderCheckLine() {
    var line = $('check-addr-line');
    if (!line) return;
    if (!checkState) { line.hidden = true; line.textContent = ''; return; }
    var text;
    if (checkState.kind === 'none') text = S('checkAddrNoAddress');
    else if (checkState.kind === 'checking') text = S('checkAddrChecking', { to: checkState.to });
    else if (checkState.kind === 'yes') text = S('checkAddrYes', { to: checkState.to, t: secondsText(checkState.ms) });
    else if (checkState.ms < 300) text = S('checkAddrNoFast', { to: checkState.to });
    else text = S('checkAddrNo', { to: checkState.to, n: secondsText(checkState.ms) });
    line.textContent = text;
    line.hidden = false;
  }

  /* ---------- finding the embosser ---------- */
  /* A page cannot look around a network; the tool on this computer can. One press asks it, and
     what it answers is saved here as the address, so nothing has to be typed or read off a
     printer's screen. The scan takes a few seconds, so the line says it is looking. */
  var FIND_WAIT_MS = 90000;
  function findLine(text) {
    var line = $('find-embosser-line');
    if (!line) return;
    line.textContent = text || '';
  }
  /* What the scan found, one device per line: the way a Wi-Fi list is read, each line its own
     button, so Down Arrow walks them one at a time and Enter takes the one he is on. */
  function clearFound() {
    var box = $('find-list'), ul = $('find-list-ul');
    if (ul) ul.innerHTML = '';
    if (box) box.hidden = true;
  }
  function chooseFound(address) {
    var a = setEmbosserAddress(address);
    if ($('embosser-addr')) $('embosser-addr').value = a;
    applyRoute();
    updatePrintRoute();
    clearFound();
    findLine(S('addrSaved', { addr: a }));
    if ($('btn-find-embosser')) $('btn-find-embosser').focus();
  }
  /* The devices a search returns go into the combo box, embossers only. */
  function showFound(list, onPick) {
    fillEmbosserSelect(list || []);
    if (onPick) pendingPick = onPick;
    if (printStepOpen()) showPrintStep(0);
  }
  var pendingPick = null;


  function findEmbosser() {
    var tool = CFG.embossTool || {};
    var btn = $('btn-find-embosser');
    if (!tool.url || typeof fetch !== 'function') { findLine(S('findNoTool')); return; }
    var url = String(tool.url).replace(/\/emboss$/, '/find');
    var done = function (text) { findLine(text); if (btn) btn.disabled = false; };
    clearFound();
    findLine(S('finding'));
    if (btn) btn.disabled = true;
    var ctl = null, timer = null;
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        timer = setTimeout(function () { ctl.abort(); }, FIND_WAIT_MS);
      }
    } catch (e) { ctl = null; }
    fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (timer) clearTimeout(timer);
        var list = (j && j.found) ? j.found : [];
        if (j && j.ok && list.length > 1) {
          done(S('foundMany', { n: list.length }));
          showFound(list);
        } else if (j && j.ok && j.address) {
          var a = setEmbosserAddress(j.address);
          if ($('embosser-addr')) $('embosser-addr').value = a;
          applyRoute();
          updatePrintRoute();
          done(S('foundAt', { addr: a }));
        } else {
          done(S('findNone'));
        }
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        done(S('findNoTool'));
      });
  }

  function checkEmbosser() {
    var address = embosserAddress();
    var button = $('btn-check-addr');
    if (!address) {
      checkState = { kind: 'none' };
      renderCheckLine();
      return;
    }
    if (button) button.disabled = true;
    checkState = { kind: 'checking', to: address };
    renderCheckLine();
    var started = Date.now();
    var settled = false;
    var finish = function (answered, ms) {
      if (settled) return;
      settled = true;
      checkState = { kind: answered ? 'yes' : 'no', to: address, ms: ms };
      renderCheckLine();
      if (button) button.disabled = false;
    };
    var ctl = null, timer = null;
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        timer = setTimeout(function () { ctl.abort(); }, CHECK_WAIT_MS);
      }
    } catch (e) { ctl = null; }
    fetch('http://' + address + '/', { mode: 'no-cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function () { if (timer) clearTimeout(timer); finish(true, Date.now() - started); })
      .catch(function () { if (timer) clearTimeout(timer); finish(false, Math.min(CHECK_WAIT_MS, Date.now() - started)); });
  }

  /* ---------- what happened last time ---------- */
  /* One line, kept until the next print, for the reader who is not in the room with the
     embosser. It says "sent" for the moment the request left, and "replied" only when a reply
     actually came back; nothing is called printed that has not answered. */
  var LAST_KEY = 'bp.lastPrint';
  var lastPrintTo = '';

  /* how it stands: 'sent' while nothing has come back yet, then 'replied' or 'noreply'.
     Only a reply earns the word replied, and nothing here is ever called printed. */
  function notePrint(to, how) {
    var n = (last && last.brf && last.brf.pageCount) ? last.brf.pageCount : 0;
    var rec = { t: Date.now(), pages: n, sheets: n, to: to, how: how || 'sent' };
    lastPrintTo = to;
    try { localStorage.setItem(LAST_KEY, JSON.stringify(rec)); } catch (e) {}
    showLastPrint(rec);
  }

  function showLastPrint(rec) {
    var line = $('print-last');
    if (!line) return;
    if (!rec) {
      try { rec = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch (e) { rec = null; }
    }
    if (!rec || !rec.t) { line.hidden = true; return; }
    var d = new Date(rec.t);
    var time;
    try {
      time = d.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
    } catch (e) {
      time = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }
    var key = rec.how === 'replied' ? 'lastPrintReplied'
      : rec.how === 'noreply' ? 'lastPrintNoReply'
      : rec.how === 'unseen' ? 'lastPrintUnseen' : 'lastPrintSent';
    var paper = (rec.pages === 1 && rec.sheets === 1) ? S('paperOne') : S('paperLine', { pages: rec.pages, sheets: rec.sheets });
    line.textContent = S(key, { time: time, paper: paper, to: rec.to });
    line.hidden = false;
  }

  /* ---------- straight to the embosser ---------- */
  /* The sheet goes to the embosser's own upload endpoint as a real form post. A top-level form
     navigation is not mixed content, so an https page can send it where fetch and XHR cannot:
     this is the route that works from the site, from the offline copy and from a phone, with
     nothing installed. The .brf goes into the form's file field through DataTransfer; a browser
     that will not take a file that way is given the embosser's own page instead. */
  var REPLY_WAIT_MS = 8000;
  var PRINT_WAIT_MS = 6000;
  var QUICK_FAIL_MS = 1500;
  var frameToken = 0;
  var pickedThisTime = false;
  function canAttachSheet() {
    return typeof window.DataTransfer === 'function' && typeof window.File === 'function';
  }

  /* The sheet goes into a frame the page keeps, so the page he is on never moves and he never
     lands on a blank tab. Three outcomes are said in one line: it went through, the printer did
     not answer, or the address is not reachable. The reachability check is skipped on an https
     page, where the browser would block the check itself rather than the printer. */
  function sendDirectToPrinter(address, moved) {
    if (!last || !last.brf) { status(S('notSent'), 'bad'); return; }
    var form = $('print-form'), input = $('print-file');
    if (!form || !input) { printWithBrowser(); return; }
    var name = brfName(last.brf.cols, last.brf.rows);
    if (!canAttachSheet() || !attachSheet(input, selectedText(), name)) {
      /* a browser that cannot put the file into the form still prints, through its own dialog,
         and the page stays where it is */
      printWithBrowser();
      return;
    }
    /* the sheet is only noted as sent once a post really goes: an address that never answers
       must not leave "last sent" behind it */
    status(S('printing'), 'good');
    if (location.protocol === 'https:') { postViaFrame(address, moved, true); return; }
    probePrinter(address,
      function () { postViaFrame(address, moved); },
      function (elapsed) {
        markNotAnswering(address);
        if (elapsed < QUICK_FAIL_MS) { status(S('addrNotReachable'), 'bad'); return; }
        status(S('printNoAnswerCheck', { addr: address }), 'bad');
        recoverPrint(address);
      });
  }

  /* An address that did not answer is not kept: the next visit must not try it again. The name
     the embosser reports is kept, so the scan can find it wherever it is now. */
  /* An address that did not answer stays where he can see it, marked as not answering: a box
     that empties itself hides what changed. Only Remove address takes it away. */
  var embosserDown = '';

  function markNotAnswering(address) {
    if (!address) return;
    embosserDown = address;
    if ($('embosser-addr')) $('embosser-addr').value = address;
    if ($('printer-addr')) $('printer-addr').value = address;
    refreshEmbosserLabels();
  }

  function refreshEmbosserLabels() {
    var sel = $('embosser-select');
    if (!sel) return;
    for (var i = 0; i < sel.options.length; i++) {
      var o = sel.options[i];
      if (!o.getAttribute('data-label')) o.setAttribute('data-label', o.textContent);
      var base = o.getAttribute('data-label');
      o.textContent = (embosserDown && o.value === embosserDown) ? base + ' ' + S('notAnswering') : base;
    }
  }

  /* Is anything at that address at all? A request that comes back at once with an error means
     nothing is there; one that hangs means something is there and is not answering. */
  function probePrinter(address, onOk, onFail) {
    var started = Date.now();
    var settled = false;
    var ctl = null, timer = null;
    function finish(ok) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (ok) onOk(); else onFail(Date.now() - started);
    }
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} finish(false); }, PRINT_WAIT_MS);
      }
      fetch('http://' + address + '/', { mode: 'no-cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
        .then(function () { finish(true); })
        .catch(function () { finish(false); });
    } catch (e) { finish(false); }
  }

  /* The https route: the sheet goes to its own window, because only a top-level navigation is
     allowed to reach a plain http address from an https page. The page he is on keeps its place;
     the reply, or the browser's error, is in the other tab. */
  function postViaWindow(address, moved) {
    var form = $('print-form');
    if (!form) { status(S('notSent'), 'bad'); return; }
    var count = copiesValue();
    rememberCopies(count);
    var win = null;
    try {
      win = window.open('', 'brailleSetuReply');
      if (win && (win.closed || win.location.href !== 'about:blank')) win = null;
    } catch (e) { win = null; }
    /* A blocked window means the sheet has nowhere to go: a post into a tab the browser
       refused is dropped without a word, so the page would say "sent" while nothing was sent.
       The file is downloaded instead, and he is told what happened and what to do. */
    if (!win) {
      try { download(); } catch (e) {}
      status(S('printWindowBlocked'), 'bad');
      return;
    }
    form.target = 'brailleSetuReply';
    form.action = 'http://' + address + PRINT_ENDPOINT;
    notePrint(address, 'unseen');
    var sent = 0;
    var posting = function () {
      sent++;
      try { form.submit(); } catch (e) { status(S('notSent'), 'bad'); return; }
      if (sent < count) setTimeout(posting, COPY_GAP_MS);
    };
    posting();
    status(S('printSentWindow'), 'good');
  }

  /* The post itself, into the frame. A frame that stays on about:blank did not reach the
     printer: the browser refused it, or nothing answered. A frame that moved is another
     origin answering, and the page cannot read more than that, so it says the sheet was sent
     and nothing else. */
  function postViaFrame(address, moved, unverified) {
    var form = $('print-form'), frame = $('print-frame');
    if (!form || !frame) { status(S('notSent'), 'bad'); return; }
    /* A frame is a subresource: on an https page the browser blocks its navigation to a plain
       http embosser as mixed content, and the sheet never leaves. A top-level navigation is not
       blocked, so on https the post goes to its own window, exactly as it did before the frame
       was introduced. On http the frame works and the page stays where it is. */
    if (location.protocol === 'https:') { postViaWindow(address, moved); return; }
    var count = copiesValue();
    rememberCopies(count);
    var token = ++frameToken;
    var settled = false;
    var guard = null;
    function settle(ok) {
      if (settled) return;
      settled = true;
      if (guard) clearTimeout(guard);
      frame.removeEventListener('load', onLoad);
      if (!ok) {
        markNotAnswering(address);
        status(S('printNoAnswerCheck', { addr: address }), 'bad');
        recoverPrint(address);
        return;
      }
      if (unverified) { status(S('printSentCheck'), 'good'); return; }
      var line = moved === 'found' ? S('printFoundSent', { addr: address })
        : moved ? S('printMovedSent', { addr: address })
        : (count > 1 ? S('printSentCopies', { copies: count, name: embosserLabel() })
        : S('printSent', { name: embosserLabel() }));
      status(line, 'good');
    }
    function onLoad() {
      if (token !== frameToken) return;
      var moved2 = false;
      try { moved2 = !!(frame.contentWindow && frame.contentWindow.location.href !== 'about:blank'); } catch (e) { moved2 = true; }
      settle(moved2);
    }
    frame.addEventListener('load', onLoad);
    form.target = frame.getAttribute('name') || 'brailleSetuFrame';
    form.action = 'http://' + address + PRINT_ENDPOINT;
    notePrint(address, 'unseen');
    /* the embosser's own form has no copies field this page can trust, so the sheet is sent
       once per copy, each post finishing before the next starts */
    var sent = 0;
    var posting = function () {
      sent++;
      try { form.submit(); } catch (e) { status(S('notSent'), 'bad'); return; }
      if (sent < count) setTimeout(posting, COPY_GAP_MS);
    };
    posting();
    guard = setTimeout(function () { settle(false); }, PRINT_WAIT_MS);
  }

  /* The reply tab is the embosser's own answer, and it stays open so it can be read: the page
     cannot read another origin's reply, so that tab is the only place the answer is. What the
     page can see is whether the tab ever left the blank page it was opened on. A tab that stays
     blank means no answer came: the browser refused the post, or the embosser is not there.
     That is said plainly, and nothing else is claimed. */
  function watchReply(win, address, moved, count) {
    var started = Date.now();
    var tick = setInterval(function () {
      var left = false;
      try {
        if (win.closed) { clearInterval(tick); return; }
        left = (win.location.href !== 'about:blank');
      } catch (e) {
        left = true;   /* another origin: something answered */
      }
      if (left) {
        clearInterval(tick);
        var line = moved === 'found' ? S('printFoundSent', { addr: address })
          : moved ? S('printMovedSent', { addr: address })
          : (count > 1 ? S('printSentCopies', { copies: count, name: embosserLabel() })
          : S('printSent', { name: embosserLabel() }));
        status(line, 'good');
        return;
      }
      if (Date.now() - started > REPLY_WAIT_MS) {
        clearInterval(tick);
        /* nothing came back: the printer may have been given a new address by the router, so
           the tool is asked to look for it before the page says anything failed */
        recoverPrint(address);
      }
    }, 300);
  }

  /* The saved address did not answer. The printer may simply have moved to another address on
     the same network, so the tool is asked to look: one device is printed to and saved without
     a word from him, several are offered as a list, none is the plain failure. */
  function recoverPrint(oldAddr) {
    var tool = CFG.embossTool || {};
    if (!tool.url || typeof fetch !== 'function') { status(S('printNoAnswer', { addr: oldAddr }), 'bad'); return; }
    var url = String(tool.url).replace(/\/emboss$/, '/find');
    status(S('printLooking'), 'good');
    var want = embosserId();
    fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var list = (j && j.found) ? j.found : [];
        /* the printer he chose is looked for by name, not by address: the address it answers
           on now is whatever the router gave it, and that is written down only after it has
           answered on it */
        if (want) {
          var hit = null;
          for (var i = 0; i < list.length; i++) {
            if (list[i].title === want) { hit = list[i]; break; }
          }
          if (hit) {
            var a2 = setEmbosserAddress(hit.address);
            if ($('embosser-addr')) $('embosser-addr').value = a2;
            applyRoute();
            updatePrintRoute();
            sendDirectToPrinter(a2, 'moved');
            return;
          }
          /* the named printer is gone. Another one is never printed to without saying so. */
          if (list.length) {
            showFound(list, function (address, name) { pickPrinter(address, name); sendDirectToPrinter(address, true); });
            status(S('printerGone', { name: want }), 'bad');
            return;
          }
          status(S('printNoAnswerCheck', { addr: oldAddr }), 'bad');
          return;
        }
        if (list.length === 1 && list[0].address) {
          var a = setEmbosserAddress(list[0].address);
          if (list[0].title) setEmbosserId(list[0].title);
          if ($('embosser-addr')) $('embosser-addr').value = a;
          applyRoute();
          updatePrintRoute();
          sendDirectToPrinter(a, 'moved');
          return;
        }
        if (list.length > 1) {
          showFound(list, function (address, name) { pickPrinter(address, name); sendDirectToPrinter(address, true); });
          status(S('printChoose'), 'bad');
          return;
        }
        printWithBrowser();
      })
      .catch(function () {
        /* neither the embosser nor the tool answered: the browser's own dialog is the way out,
           and it says why it was needed */
        printNote = S('printNoAnswerCheck', { addr: oldAddr });
        printWithBrowser();
      });
  }


  /* The file cannot be put into the form here, so the embosser's own page is the route: it is a
     plain navigation, and the file is chosen on that page. */
  function printWithPrinterPage(address) {
    if (openEmbosserPage(address)) status(S('printOpensPage'), 'bad');
    else status(S('printBlocked'), 'bad');
  }

  function openPrinterPage() {
    var address = embosserAddress();
    if (!address) { status(S('printNoAddress'), 'bad'); return; }
    if (openEmbosserPage(address)) status(S('printOpensPage'), 'good');
    else status(S('printBlocked'), 'bad');
  }

  function clearAll() {
    var had = !!($('text') && $('text').value.trim()) || !!last;
    $('text').value = '';
    applyDetection(false);
    setOutputShown(false);
    last = null; flat = []; lastFileBase = ''; focusIndex = 0;
    fileResultView(false);
    clearRecovered();
    lastAttempt = null; lastOutcome = null;
    clearGrid();
    setActionsEnabled(false);
    closeMore(false);
    setFileName('');
    fileStatus('');
    setWarnings(null);
    if ($('summary')) $('summary').textContent = '';
    status(had ? S('cleared') : '');
    $('text').focus();
  }

  /* ---------- files ---------- */
  /* A file that could not be read is said once: the status line speaks, the control carries
     the invalid state, the red ring shows it, and the control takes focus. Nothing repeats
     the sentence on the way in. */
  function fileFail(inputId, why) {
    fileStatus('');
    status(why, 'bad');
    var lab = document.querySelector('label[for="' + inputId + '"]');
    if (lab) lab.classList.add('bad');
    var input = $(inputId);
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  }

  function clearFileError() {
    if ($('file-one')) $('file-one').removeAttribute('aria-invalid');
    document.querySelectorAll('.btn.file').forEach(function (el) { el.classList.remove('bad'); });
  }

  /* The name of the chosen file, as ordinary text beside the button: it is not inside the
     button, so a screen reader says the button's name and the file's name separately. */
  function setFileName(name) {
    var el = $('file-name');
    if (el) el.textContent = name || '';
  }

  function loadTxt(file) {
    bookReset();
    clearRecovered();
    var reader = new FileReader();
    reader.onload = function () {
      $('text').value = String(reader.result || '');
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      settleLanguage($('text').value);
      translate();
    };
    reader.onerror = function () {
      fileFail('file-one', S('fileError'));
    };
    reader.readAsText(file, 'utf-8');
  }

  async function loadDocx(file) {
    clearRecovered();
    fileStatus(S('docxOpening', { name: file.name }));
    try {
      /* the document as it sits on the page: paragraphs, tables and pictures in order */
      var list = window.Docx.blocks ? await window.Docx.blocks(file) : null;
      var text, tables = [], headings = [], pictures = 0, rows = 0, i;
      if (list && list.length) {
        var made = window.Docx.textWithTables(list);
        text = made.text;
        tables = made.tables;
        headings = made.headings || [];
        for (i = 0; i < list.length; i++) {
          if (list[i].type === 'image') pictures++;
          else if (list[i].type === 'table') rows += list[i].rows.length;
        }
      } else {
        text = await window.Docx.extract(file);
      }
      if (!String(text || '').trim()) {
        fileFail('file-one', S('docxEmpty'));
        return;
      }
      DOC_TABLES = tables;
      DOC_HEADINGS = headings;
      fileChapters(text, headings);
      $('text').value = text;
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      settleLanguage(text);
      translate();
      /* what the file held, said beside it: a table that came out as a braille table is worth
         knowing about, and so is a picture that a text page cannot carry */
      if (tables.length || pictures) {
        fileStatus([tables.length ? S('docxTables', { n: tables.length, rows: rows }) : '',
                    pictures ? S('docxPictures', { n: pictures }) : ''].filter(Boolean).join(' '));
      }
    } catch (e) {
      fileFail('file-one', (e && e.message === 'no DecompressionStream') ? S('docxNoStream') : S('docxBad'));
    }
  }


  /* A Word file that carries headings is a book already: a level-1 heading starts a chapter,
     and the text under it belongs to that chapter. The chapters are filled in here, on the file
     page, so nothing is added by hand and no second page is needed for it. A file without
     headings stays one continuous document and this card never appears. */
  function fileChapters(text, headings) {
    var card = $('book');
    if (!card) return;
    BOOK.parts = [];
    var lines = String(text || '').split('\n');
    var starts = [], i;
    if (headings && headings.length) {
      for (i = 0; i < headings.length; i++) {
        if (headings[i].level === 1 || !starts.length) starts.push(headings[i].line);
      }
    }
    if (starts.length > 1) {
      for (i = 0; i < starts.length; i++) {
        var from = starts[i], to = (i + 1 < starts.length) ? starts[i + 1] : lines.length;
        var title = String(lines[from] || '').trim() || (S('bookChapter') + ' ' + (i + 1));
        var body = lines.slice(from + 1, to).join('\n').replace(/^\s+|\s+$/g, '');
        if (!body) continue;
        BOOK.parts.push({ name: title, text: body });
      }
    }
    BOOK.added = 0;
    BOOK.epubToc = false;
    bookShow();
  }

  /* The card is for a book, not for one document: it comes when there is more than one
     chapter, when an .epub brought its own table of contents, or when a second file was
     added by hand. */
  function bookShow() {
    var card = $('book');
    if (!card) return;
    renderBookList();
    var many = BOOK.parts.length > 1 || BOOK.added > 0 || BOOK.epubToc;
    card.hidden = !many;
    if (!many) {
      bookStatus('', 'good');
      if ($('book-result')) $('book-result').hidden = true;
      return;
    }
    bookStatus(S('bookFound', { n: BOOK.parts.length }), 'good');
  }

  /* An .epub says which documents are chapters and what they are called. Its own table of
     contents is read for the names, so a book arrives as a book. */
  function epubChapters(chapters) {
    BOOK.parts = [];
    BOOK.added = 0;
    BOOK.epubToc = false;
    var i;
    for (i = 0; chapters && i < chapters.length; i++) {
      var c = chapters[i];
      if (!c || !String(c.text || '').trim()) continue;
      BOOK.parts.push({ name: String(c.title || '').trim() || (S('bookChapter') + ' ' + (BOOK.parts.length + 1)), text: String(c.text) });
    }
    BOOK.epubToc = BOOK.parts.length > 1;
    bookShow();
  }

  /* A PDF is read for its text. A scan has none, and that is said plainly: nothing is made
     from a page that is only a picture. */
  async function loadPdf(file) {
    bookReset();
    clearRecovered();
    fileStatus(S('pdfOpening', { name: file.name }));
    try {
      if (!window.Pdf) { fileFail('file-one', S('pdfBad')); return; }
      var text = await window.Pdf.extract(file);
      if (!String(text || '').trim()) { fileFail('file-one', S('pdfNoText')); return; }
      $('text').value = text;
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      settleLanguage(text);
      translate();
      var stats = window.Pdf.lastStats ? window.Pdf.lastStats() : null;
      if (stats && stats.read + stats.unread > 40 && stats.unread / (stats.read + stats.unread) > 0.12) {
        fileStatus(S('pdfPartial'));
      }
    } catch (e) {
      fileFail('file-one', (e && e.message === 'no DecompressionStream') ? S('docxNoStream') : S('pdfBad'));
    }
  }

  /* A sheet is a table, so it is read as rows and put into the box, where the pipe rule sets it
     as a braille table. A .csv is text; an .xlsx is a zip read cell by cell. */
  async function loadSheet(file) {
    bookReset();
    clearRecovered();
    var name = String(file.name || '');
    var ext = (name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
    fileStatus(S('tactileWorking'));
    try {
      var rows = null;
      if ((ext === 'xlsx' || ext === 'xlsm') && window.Xlsx) {
        rows = await window.Xlsx.extract(file);
      } else {
        var text = await file.text();
        rows = window.Table ? window.Table.parse(text, true) : [];
      }
      if (!rows || !rows.length) { fileFail('file-one', S('tableEmpty')); return; }
      var tsv = rows.map(function (r) { return r.join('\t'); }).join('\n');
      $('text').value = tsv;
      lastFileBase = name.replace(/\.[^.]+$/, '');
      DOC_TABLES = [];
      DOC_HEADINGS = [];
      settleLanguage(tsv);
      translate();
    } catch (e) {
      fileFail('file-one', S('tactileBadType'));
    }
  }

  async function loadEpub(file) {
    bookReset();
    clearRecovered();
    fileStatus(S('epubOpening', { name: file.name }));
    try {
      var text = await window.Epub.extract(file);
      if (!text.trim()) {
        fileFail('file-one', S('epubEmpty'));
        return;
      }
      $('text').value = text;
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      settleLanguage(text);
      translate();
      if (window.Epub.chapters) {
        try { epubChapters(await window.Epub.chapters(file)); } catch (e2) { epubChapters([]); }
      }
    } catch (e) {
      fileFail('file-one', S('epubBad'));
    }
  }

  /* A .brf is read back into the box, where it can be listened to, edited and translated
     again. The result card is cleared: the braille on it belongs to the text that was there
     before, and a stale .brf must never be offered for download. */
  async function loadBrf(file, ctl, nameId) {
    bookReset();
    var field = ctl || 'file-one';
    var nameOut = nameId || 'file-name';
    fileStatus(S('brfOpening', { name: file.name }));
    try {
      var raw = await file.text();
      var parsed = window.BrfRead.parse(raw);
      if (!parsed.lines.length || !parsed.cells) {
        fileFail(field, S('brfEmpty'));
        return;
      }
      brfSource = { name: file.name, base: (file.name || '').replace(/\.[^.]+$/, ''), parsed: parsed };
      /* A .brf carries no language of its own, so the file settles it the way every other
         file does: the page reads the cells, sets Input language to match, and says which one
         it picked. The choice above still overrides it, and re-reads the file. */
      var found = window.BrfRead.guess(parsed);
      inputMode = found;
      if ($('input-lang')) $('input-lang').value = found;
      setTranslationLang(found);
      setBoxLang(found);
      last = null;
      recovered = '';
      if ($(nameOut)) $(nameOut).textContent = file.name;
      clearGrid();
      setOutputShown(false);
      setActionsEnabled(false);
      if ($('summary')) $('summary').textContent = '';
      await showBrfText();
      /* the file itself is the result: its own braille, its own page count, and its own text.
         Nothing is translated again, and the card appears with the text downloads beside it. */
      fileResult(file, raw, parsed);
    } catch (e) {
      fileFail(field, S('brfBad'));
    }
  }

  /* A .brf that was read is a result with nothing to translate: the file already is the
     braille. The card shows what came back, the text downloads sit beside it, and Print and
     the .brf download work off the file itself. The braille grid and the per-cell reading
     belong to a translation, so they stay out of this one. */
  function fileResult(file, raw, parsed) {
    var pages = parsed.pages || 1;
    var opts = settings();
    last = {
      fromFile: true,
      brf: { text: String(raw || ''), pages: [], pageCount: pages, cols: parsed.cols || opts.cols, rows: opts.rows },
      cells: parsed.cells || 0,
      result: null
    };
    findIndex = null; findHits = []; findAt = -1; findQuery = '';
    findStatus('');
    setActionsEnabled(true);
    if ($('paper-line')) $('paper-line').textContent = paperText(pages) + '.';
    if ($('summary')) {
      $('summary').textContent = S('brfRead', {
        name: file.name, chars: recovered.length,
        pages: pages === 1 ? S('onePage') : S('manyPages', { n: pages })
      });
    }
    fileResultView(true);
    setOutputShown(true);
  }
  /* what the card holds for a read file: no grid, no per-cell reading, no find */
  function fileResultView(on) {
    ['cellgrid', 'outtext-box', 'find-text', 'btn-find', 'find-status', 'mode'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.hidden = !!on;
    });
    document.querySelectorAll('.find-row, .setting.mode').forEach(function (el) {
      el.hidden = !!on;
    });
  }

  /* The language of a .brf is not written in it: cells are the same in Hindi and in English.
     The reader's own choice settles it, and under Automatic the page tries the English
     reading first and takes Hindi when the cells hold what only Hindi can say. Either way it
     says which one it read, and the choice above re-reads the file. */
  function brfLang() {
    if (inputMode === 'hi' || inputMode === 'en') return inputMode;
    return window.BrfRead.guess(brfSource.parsed);
  }

  async function showBrfText() {
    if (!brfSource) return;
    var parsed = brfSource.parsed;
    var wanted = brfLang();
    var contracted = wanted === 'en' && window.BrfRead.looksContracted(parsed);
    var out = null, engineDown = false;

    if (contracted) {
      /* contracted cells cannot be read one by one: liblouis translates them back with the
         same table it translates them forward with */
      if (window.English2 && window.English2.status() !== 'ready') {
        fileStatus(S('gradePreparing'));
        try { await window.English2.load(); } catch (e) {}
      }
      if (window.English2 && window.English2.status() === 'ready' && window.English2.back) {
        out = window.BrfRead.fromEngine(parsed, function (u) { return window.English2.back(u); });
      } else {
        engineDown = true;
      }
    }
    if (!out) out = window.BrfRead.read(parsed, wanted);

    recovered = out.text;
    $('text').value = recovered;
    lastFileBase = brfSource.base || '';
    setFileName(brfSource.name);
    settleLanguage(recovered);
    updateTextActions();

    var pages = parsed.pages === 1 ? S('onePage') : S('manyPages', { n: parsed.pages });
    var msg = S('brfRead', { name: brfSource.name, chars: recovered.length, pages: pages });
    if (contracted) msg += ' ' + S(engineDown ? 'brfEngineDown' : 'brfContracted');
    if (out.unknown) msg += ' ' + S('brfUnknownCells', { n: out.unknown });
    status(msg, 'good');
    if ($('text')) $('text').focus();
  }

  /* ---------- language and reading mode ---------- */
  /* Every piece of text on the page comes from js/strings.js in the chosen language:
     one language at a time, never a bilingual pair. */
  function applyLang() {
    document.documentElement.lang = lang;
    var siteName = (CFG.name && (CFG.name[lang] || CFG.name.en)) || '';
    document.title = S('title').replace('{site}', siteName);
    var tagline = $('tagline');
    if (tagline && CFG.tagline) tagline.textContent = CFG.tagline[lang] || CFG.tagline.en;
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', S('description'));
    var wm = $('wordmark');
    if (wm && CFG.name) wm.textContent = CFG.name[lang] || CFG.name.en;
    /* a string that a stale file does not have yet must not blank what the page already
       says: the field's example is in the HTML for exactly that case */
    var nodes = document.querySelectorAll('[data-t]');
    for (var i = 0; i < nodes.length; i++) {
      /* a key with no string leaves the node as it is: a label that is written in the
         page must never be wiped blank by a missing translation */
      var label = S(nodes[i].getAttribute('data-t'));
      if (label) nodes[i].textContent = label;
    }
    if (typeof paperSay === 'function') paperSay();
    var aria = document.querySelectorAll('[data-t-aria]');
    for (var k = 0; k < aria.length; k++) aria[k].setAttribute('aria-label', S(aria[k].getAttribute('data-t-aria')));
    /* a chart's summary is written in the language on show, not in the one it was read in */
    if (MATH && MATH.values && MATH.values.length && typeof mathShowSummary === 'function') {
      mathShowSummary($('math-kind') ? $('math-kind').value : 'bars');
    }
    /* the Print button's name depends on which route it takes, not only on the language */
    applyPrintLabels();
    updateAddrLine();
    renderCheckLine();
    var grid = $('cellgrid');
    if (grid) grid.setAttribute('aria-label', S('cellGridLabel'));

    /* the navigation strip and the footer are built by js/site.js, which does not know the
       app's language: hand it the one that is now on screen, so a Hindi reader does not get
       an English nav */
    if (window.SiteShell && window.SiteShell.apply) window.SiteShell.apply(lang);
    var hi = $('lang-hi'), en = $('lang-en');
    if (hi) hi.setAttribute('aria-pressed', lang === 'hi' ? 'true' : 'false');
    if (en) en.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
  }

  function setLang(next, announce) {
    lang = next === 'hi' ? 'hi' : 'en';
    buildPageSizes();
    keep('lang', lang);
    applyLang();
    updateGradeVisibility();
    renderSummary();
    setWarnings(lastAttempt);
    /* the cell names are in the page's language, so the page on screen is rebuilt; the
       reader stays on the cell they were on */
    if (last) renderPage(pageIndex, focusIndex, false);
    renderText();
    tacRender();
    /* the print step's own line is not a data-t node, so it is rebuilt here: a language switch
       with the step open used to leave the page count in the language it was opened in */
    updatePrintInfo();
    renderAddrSaved();
    if (lastOutcome && lastOutcome.key === 'ready') announceReady();
    else if (lastOutcome) status(S(lastOutcome.key), lastOutcome.kind);
  }

  /* ---------- the language of the text, not of the page ---------- */
  /* Devanagari present means Hindi; Latin letters alone mean English; a text with no letters
     keeps whatever was there. This reads the script, not the language: it cannot tell Hindi
     from Marathi, and it does not try. */
  function detectLang(text) {
    var dev = (String(text).match(/[\u0900-\u097F]/g) || []).length;
    var lat = (String(text).match(/[A-Za-z]/g) || []).length;
    if (dev > 0) return 'hi';
    if (lat > 0) return 'en';
    return null;
  }

  /* The lang attribute belongs to the text in the box, so it always follows the script that
     is actually there, whether or not the reader has pinned a language. */
  function setBoxLang(l) {
    contentLang = l;
    if ($('text')) $('text').setAttribute('lang', l);
  }

  function setTranslationLang(l) {
    inputLang = l === 'hi' ? 'hi' : 'en';
  }

  /* A file arrives with no language on it, so the page settles the question instead of
     leaving it on Automatic: it reads the script, sets Input language to match, and says
     plainly which one it picked, on screen and out loud, so the reader can change it if the
     guess is wrong. Nothing is blocked and nothing waits for an answer. */
  /* Which language the document is mostly in. A Hindi page with a few English words is
     Hindi; an English page with one Hindi word is English. */
  function dominantLang(text) {
    var dev = (String(text).match(/[\u0900-\u097F]/g) || []).length;
    var lat = (String(text).match(/[A-Za-z]/g) || []).length;
    if (!dev && !lat) return null;
    return dev >= lat ? 'hi' : 'en';
  }

  function settleLanguage(text) {
    var found = dominantLang(text);
    if (!found) return;
    inputMode = found;
    keep('inputlang', inputMode);
    if ($('input-lang')) $('input-lang').value = inputMode;
    setBoxLang(found);
    setTranslationLang(found);
    updateGradeVisibility();
    /* said where the file is named, on screen and out loud, so the reader hears the pick
       without leaving the file row: the status under the buttons carries the translation. */
    fileStatus(S('fileLangPicked', { lang: S(found === 'hi' ? 'inputLangHi' : 'inputLangEn') }));
  }

  /* Called when text arrives: typing, paste, a file, the sample. */
  function applyDetection(announce) {
    var raw = $('text') ? $('text').value : '';
    var found = detectLang(raw);
    /* An empty box is English under Automatic. Without this, clearing a Hindi page would
       take the grade away and leave a page that looks different from a fresh one. */
    if (!found && inputMode === 'auto') {
      setBoxLang('en');
      setTranslationLang('en');
      updateGradeVisibility();
      return;
    }
    if (found && found !== contentLang) setBoxLang(found);
    var want = inputMode === 'auto' ? (found || inputLang) : inputMode;
    if (want !== inputLang) setTranslationLang(want);
    updateGradeVisibility();
  }

  function setMode(next) {
    mode = next === 'letters' ? 'letters' : 'dots';
    keep('mode', mode);
    var sel = $('mode');
    if (sel && sel.value !== mode) sel.value = mode;
    /* the cells change their text; focus stays on the control and nothing else speaks */
    relabel();
  }

  /* ---------- English grade, and the contracted engine ---------- */
  function gradeOption(value) {
    var sel = $('grade');
    if (!sel) return null;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === value) return sel.options[i];
    return null;
  }

  /* Hindi has no contracted form, so the grade cannot mean anything there: the control is
     hidden when the input language is Hindi and shown for Automatic and English. The grade
     itself is kept as it was, so switching back restores it. */
  /* The two choices belong to a translation, so they are there when there is one to make:
     as soon as the box has text, or while it has the focus. On an empty page they are not on
     screen at all, and nothing moves while someone types. */
  function updateOptionsVisibility() {
    var ta = $('text');
    var typed = !!ta && String(ta.value || '').trim() !== '';
    var live = !!ta && (document.activeElement === ta || typed);
    /* Clear belongs to text that is there, so it appears with the text and goes with it */
    if ($('btn-clear')) $('btn-clear').hidden = !typed;
    var langRow = $('input-lang') ? $('input-lang').closest('.setting') : null;
    if (langRow) langRow.hidden = !live;
    if (!live && $('grade-row')) $('grade-row').hidden = true;
    else updateGradeVisibility();
  }

  function updateGradeVisibility() {
    var row = $('grade-row');
    if (!row) return;
    /* The language that will actually be translated: a pinned one, or what the text is in
       when the choice is Automatic. The grade is for English only, so for Hindi the row is
       simply not there. */
    var effective = inputMode;
    if (effective === 'auto') effective = detectLang($('text') ? $('text').value : '') || 'en';
    var hindi = effective === 'hi';
    if (!hindi && row.contains(document.activeElement)) return;
    row.hidden = hindi;
  }

  function setGrade(next, announce) {
    var opt = gradeOption(next);
    if (!opt) return;
    grade = next === 'g2' ? 'g2' : 'g1';
    keep('grade', grade);
    if ($('grade')) $('grade').value = grade;
    if (grade === 'g2') {
      if (window.English2 && window.English2.status() === 'ready') {
        if (announce) status(S('gradeAnnounceG2'), 'good');
      } else {
        /* nothing is fetched until the reader actually asks for Grade 2 */
        ensureGrade2(function () {
          if (announce) status(S('gradeReady'), 'good');
        }, true);
      }
      return;
    }
    if (announce) status(S('gradeAnnounceG1'), 'good');
  }

  /* A saved Grade 2 is put back as it was, and the engine is fetched quietly for it: a
     reader who chose Grade 2 last time does not have to choose again. This is the one case
     where the engine loads without being asked for, and it says nothing on the way in. If it
     cannot load, Grade 1 takes its place without a word — the reader meets the sentence
     about it only when they ask for Grade 2 themselves. */
  function restoreGrade(saved) {
    if (saved !== 'g2') return;
    if (!window.English2) return;
    if (window.English2.status() === 'failed') return;
    grade = 'g2';
    if ($('grade')) $('grade').value = 'g2';
    ensureGrade2(null, true, true);
  }

  /* The Grade 2 engine is our own liblouis 3.40.0 wasm, shipped in js/liblouis/. Nothing is
     fetched until the reader asks for Grade 2 for the first time; Hindi and Grade 1 never
     wait for it. If it cannot load, Grade 2 goes away and one line says why. */
  var grade2Callbacks = [];

  function ensureGrade2(afterReady, quiet, quietFailure) {
    if (!window.English2) {
      gradeFailed(S('gradeMissing'), quietFailure);
      return;
    }
    if (window.English2.status() === 'ready') { if (afterReady) afterReady(); return; }
    if (window.English2.status() === 'failed') { gradeFailed(window.English2.info().error, quietFailure); return; }
    if (afterReady) grade2Callbacks.push(afterReady);
    if (window.English2.status() === 'loading') return;

    if (!quiet) status(S('gradePreparing'), 'good');

    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    window.English2.load().then(function (st) {
      var ms = Math.round(((window.performance && performance.now) ? performance.now() : Date.now()) - t0);
      var cbs = grade2Callbacks.slice();
      grade2Callbacks = [];
      if (st.status === 'ready') {
        var opt = gradeOption('g2');
        if (opt) opt.textContent = S('gradeG2');
        cbs.forEach(function (fn) { try { fn(); } catch (e) {} });
      } else {
        gradeFailed(st.error, quietFailure);
      }
    }, function (err) { gradeFailed(err && err.message ? err.message : String(err), quietFailure); });
  }

  function gradeFailed(reason, quiet) {
    var sel = $('grade'), opt = gradeOption('g2');
    if (opt) opt.remove();
    if (sel) sel.value = 'g1';
    var wasG2 = grade === 'g2';
    grade = 'g1';
    keep('grade', grade);
    /* No note line: the status carries the whole message. Nothing is said when the failure
       is the quiet restore of a saved Grade 2 at startup: a fresh page must open silently. */
    if (!quiet) status(S('gradeFailedStatus'), 'bad');
    var cbs = grade2Callbacks.slice();
    grade2Callbacks = [];
    if (wasG2) cbs.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function gotoText() {
    var ta = $('text');
    if (!ta) return;
    if (ta.scrollIntoView) ta.scrollIntoView({ block: 'center' });
    ta.focus();
  }

  /* ---------- the Windows tool, downloaded on purpose ----------
     The line used to start the download the moment it was pressed, with nothing on screen
     while it ran. Now the line opens a small panel with its own Download button, and that
     button shows a real progress bar: the bytes are read here as they arrive, so the bar moves
     with them, and the browser is handed the file only once it is whole. */
  function fmtSize(n) {
    if (typeof n !== 'number' || isNaN(n)) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /* Every open download block, so the menu and Escape can close it from outside. */
  var dlClosers = [];
  function closeDownloadPanels(focusOpener) {
    var closed = false;
    for (var i = 0; i < dlClosers.length; i++) {
      if (dlClosers[i](focusOpener)) closed = true;
    }
    return closed;
  }

  function wireDownloads() {
    var blocks = document.querySelectorAll('[data-dl]');
    Array.prototype.forEach.call(blocks, function (block) {

      var start = block.querySelector('[data-dl-start]');
      var bar = block.querySelector('.dl-bar');
      var fill = block.querySelector('.dl-fill');
      var line = block.querySelector('.dl-line');
      var href = block.getAttribute('data-file') || '';
      var name = block.getAttribute('data-name') || href.split('/').pop();
      if (!start || !bar || !fill || !line || !href) return;
      var busy = false, lastPct = -10;

      function setBar(pct) {
        bar.hidden = false;
        fill.style.width = pct + '%';
        bar.setAttribute('aria-valuenow', String(pct));
        bar.setAttribute('aria-valuetext', pct + '%');
      }

      function fail() {
        busy = false;
        start.removeAttribute('aria-disabled');
        start.removeAttribute('aria-busy');
        line.textContent = S('dlFailed');
      }

      function save(blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.style.display = 'none';
        a.tabIndex = -1;
        /* the save click must not reach the page's outside-click handler, or Settings would
           close under the reader's hand and take the bar with it */
        a.addEventListener('click', function (ev) { ev.stopPropagation(); });
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          if (a.parentNode) a.parentNode.removeChild(a);
          URL.revokeObjectURL(url);
        }, 20000);
      }

      start.addEventListener('click', function () {
        if (busy) return;
        busy = true;
        lastPct = -10;
        start.setAttribute('aria-disabled', 'true');
        start.setAttribute('aria-busy', 'true');
        setBar(0);
        line.textContent = S('dlWorking', { pct: 0 });
        var xhr = new XMLHttpRequest();
        xhr.open('GET', href, true);
        xhr.responseType = 'blob';
        xhr.onprogress = function (e) {
          if (!e.lengthComputable) return;
          var pct = Math.max(0, Math.min(100, Math.round((e.loaded / e.total) * 100)));
          setBar(pct);
          /* the bar moves with every byte; the spoken line moves in tens, so it is news and
             not noise */
          if (pct - lastPct >= 10 && pct < 100) {
            lastPct = pct;
            line.textContent = S('dlWorking', { pct: pct });
          }
        };
        xhr.onload = function () {
          if (xhr.status < 200 || xhr.status >= 300) { fail(); return; }
          setBar(100);
          busy = false;
          start.removeAttribute('aria-disabled');
          start.removeAttribute('aria-busy');
          save(xhr.response);
          line.textContent = S('dlSaved', { name: name, size: fmtSize(xhr.response.size) });
        };
        xhr.onerror = fail;
        xhr.ontimeout = fail;
        xhr.send();
      });
    });
  }

  /* ---------- More: the download and the print, out of the middle of the page ---------- */
  /* A disclosure, not a menu widget: one button that says whether it is open, and two plain
     buttons and one line of text under it. Enter or Space opens it and puts focus on the
     first item, Escape closes it and puts focus back on More, and tabbing past the last
     item closes it and carries on into the page instead of trapping focus. */
  function moreParts() { return { wrap: $('more-wrap'), btn: $('btn-more'), menu: $('more-menu') }; }
  function moreOpen() { var m = moreParts(); return !!(m.menu && !m.menu.hidden); }
  function moreFirst() {
    var list = menuFocusables();
    return list.length ? list[0] : null;
  }
  /* While the menu is open the rest of the page is inert: out of the reading order and out of
     the Tab order, so a screen reader hears the menu's own items and nothing else. Closing it
     puts the page back exactly as it was. */
  /* Everything the page keeps outside the menu. The language chips are not here: they live
     inside the menu, and making their nav inert would take them out of the Tab order while the
     menu is open, which is the only time they are on screen. */
  var INERT_IDS = ['main', 'brand', 'skip', 'foot'];
  function setPageInert(on) {
    INERT_IDS.forEach(function (id) {
      var el = $(id) || document.querySelector('.' + id);
      if (!el) return;
      if (on) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    });
  }
  function menuFocusables() {
    var m = moreParts();
    if (!m.wrap) return [];
    /* whichever panel is on screen: the menu, or one of the two that take its place */
    var open = openPanelCfg();
    var root = open ? $(open.panel) : m.menu;
    if (!root) return [];
    var list = root.querySelectorAll('button,input,select,textarea,a[href]');
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.disabled || el.closest('[hidden]')) continue;
      out.push(el);
    }
    return out;
  }
  /* set when the menu was opened from the print step: Done then puts the reader back on Print
     rather than on Menu, which is where they were before */
  var menuReturnsToPrint = false;
  function openMore() {
    var m = moreParts();
    if (!m.btn || !m.menu) return;
    /* one step on screen at a time: the print step closes, and Done brings it back */
    menuReturnsToPrint = printStepOpen();
    closePrintStep();
    m.menu.hidden = false;
    m.btn.setAttribute('aria-expanded', 'true');
    setPageInert(true);
    /* what the panel says about the routes is read when it opens, not when the page loaded */
    probeTool();
    applyRoute();
    updateOptionsVisibility();
    var first = moreFirst();
    if (first) first.focus();
  }
  function closeMore(returnFocus) {
    var m = moreParts();
    if (!m.btn || !m.menu) return;
    if (m.menu.hidden && !openPanelCfg()) return;
    m.menu.hidden = true;
    for (var i = 0; i < PANELS.length; i++) {
      var p = $(PANELS[i].panel);
      if (p) p.hidden = true;
      var b = $(PANELS[i].btn);
      if (b) b.setAttribute('aria-expanded', 'false');
    }
    m.btn.setAttribute('aria-expanded', 'false');
    closeDownloadPanels(false);
    setPageInert(false);
    closePrintStep();
    if (returnFocus) {
      if (menuReturnsToPrint && $('btn-print') && !$('btn-print').hidden) $('btn-print').focus();
      else m.btn.focus();
    }
    menuReturnsToPrint = false;
  }
  /* The menu holds two items that each open a panel of their own. A panel takes the menu's
     place, keeps its own Back control, and Escape does the same thing. Nothing inside a
     panel opens anything else, and a hidden panel is out of the Tab order. */
  /* There is one panel now, and it is the menu itself: Settings opens it, and the address,
     the name and the page settings are all inside it. Nothing opens anything else. */
  var PANELS = [];
  function openPanel(cfg) {
    var menu = $('more-menu'), panel = $(cfg.panel), btn = $(cfg.btn);
    if (!menu || !panel) return;
    menu.hidden = true;
    panel.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if ($(cfg.head)) $(cfg.head).focus();
  }
  function closePanel(cfg, returnFocus) {
    var menu = $('more-menu'), panel = $(cfg.panel), btn = $(cfg.btn);
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    if (menu) menu.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (returnFocus && btn) btn.focus();
  }
  function openPanelCfg() {
    for (var i = 0; i < PANELS.length; i++) {
      var p = $(PANELS[i].panel);
      if (p && !p.hidden) return PANELS[i];
    }
    return null;
  }

  /* The print flow is four steps in his order: the printer, the copies, the pages, then
     Print. Each step is the only one on screen, Escape goes back one step at a time, and the
     focus lands on what the step just showed. */
  var PRINT_STEPS = ['step-printer', 'step-copies', 'step-pages', 'step-send'];
  var printStepIndex = 0;

  function focusPrintStep() {
    if (printStepIndex === 1 && $('copies')) { $('copies').focus(); return; }
    if (printStepIndex === 2 && $('page-range')) { $('page-range').focus(); return; }
    var head = $(PRINT_STEPS[printStepIndex] + '-head');
    if (head) head.focus();
  }

  function showPrintStep(i) {
    if (i < 0) i = 0;
    if (i > PRINT_STEPS.length - 1) i = PRINT_STEPS.length - 1;
    printStepIndex = i;
    for (var k = 0; k < PRINT_STEPS.length; k++) {
      var panel = $(PRINT_STEPS[k]);
      if (panel) panel.hidden = (k !== i);
    }
    if (i === 3) updatePrintInfo();
    var head = $(PRINT_STEPS[i] + '-head');
    var live = $('print-live');
    if (live && head) live.textContent = head.textContent;
    if (i === 0) loadPrinters();
    focusPrintStep();
  }

  function printerLine(text) {
    var el = $('printer-line');
    if (el) el.textContent = text || '';
  }

  /* A printer he picks, or an address he types, is the printer from here on: it is saved the
     same way the Menu saves it, so the step and the Menu never disagree. */
  function pickPrinter(address, name) {
    if (!address) return;
    if (name) setEmbosserId(name);
    pickedThisTime = true;
    if (embosserDown && embosserDown !== address) embosserDown = '';
    var a = setEmbosserAddress(address);
    if ($('printer-addr')) $('printer-addr').value = a;
    if ($('embosser-addr')) $('embosser-addr').value = a;
    applyRoute();
    updatePrintRoute();
    showPrintStep(1);
  }

  /* Only braille embossers belong in this list. An ink or laser printer cannot emboss, so it is
     not offered at all: the names below are the embossers in use, and any device that calls
     itself an embosser or a braille device is kept whatever its make. */
  /* Every braille embosser brand, not one vendor: the device's own name and model are what is
     read, and an ordinary ink or laser printer is never in the list. */
  var EMBOSSER_WORDS = ['braille', 'emboss', 'index', 'everest', 'basic-d', 'basicd', 'braille box',
    '4wave', 'braillo', 'viewplus', 'tiger', 'emprint', 'columbia', 'enabling', 'romeo', 'juliet',
    'thomas', 'marathon', 'phoenix', 'harpo', 'mountbatten', 'kgs', 'nippon', 'telesoft', 'elita',
    'piaf', 'ember', 'maxl', 'max-l'];
  var EMBOSSER_SHORT = ['dot', 'spot'];

  function isEmbosser(d) {
    var text = ((d.title || '') + ' ' + (d.model || '') + ' ' + (d.address || '')).toLowerCase();
    for (var i = 0; i < EMBOSSER_WORDS.length; i++) {
      if (text.indexOf(EMBOSSER_WORDS[i]) >= 0) return true;
    }
    for (var k = 0; k < EMBOSSER_SHORT.length; k++) {
      if (new RegExp('\\b' + EMBOSSER_SHORT[k] + '\\b').test(text)) return true;
    }
    return false;
  }

  /* The step is one combo box: the embossers that are there, and a last entry for typing an
     address when the one he wants is not listed. */
  function fillEmbosserSelect(list) {
    var sel = $('embosser-select');
    if (!sel) return;
    sel.innerHTML = '';
    var found = [];
    for (var i = 0; i < list.length; i++) { if (isEmbosser(list[i])) found.push(list[i]); }
    if (!found.length) {
      var none = document.createElement('option');
      none.value = '';
      none.textContent = S('printersNone');
      none.disabled = true;
      none.selected = true;
      sel.appendChild(none);
      printerLine(S('printersNone'));
    } else {
      for (var k = 0; k < found.length; k++) {
        var o = document.createElement('option');
        o.value = found[k].address;
        o.setAttribute('data-name', found[k].title || '');
        o.textContent = (found[k].title && found[k].title !== found[k].address ? found[k].title + ' — ' : '') + found[k].address;
        sel.appendChild(o);
      }
      printerLine(found.length === 1 ? S('printersOne') : S('printersFound', { n: found.length }));
      /* the one he chose last leads the list and is the selected entry */
      var want = embosserId();
      var saved = embosserAddress();
      for (var m = 0; m < sel.options.length; m++) {
        if (want && sel.options[m].getAttribute('data-name') === want) { sel.selectedIndex = m; break; }
        if (!want && saved && sel.options[m].value === saved) { sel.selectedIndex = m; }
      }
    }
    var manual = document.createElement('option');
    manual.value = '__manual';
    manual.textContent = S('manualEntry');
    sel.appendChild(manual);
    refreshEmbosserLabels();
  }

  function loadPrinters() {
    var sel = $('embosser-select');
    if (!sel) return;
    sel.innerHTML = '';
    if ($('printer-addr-row')) $('printer-addr-row').hidden = true;
    var tool = CFG.embossTool || {};
    if (!tool.url || typeof fetch !== 'function') { fillEmbosserSelect([]); return; }
    /* the box is never empty while the search runs: it says what it knows at once */
    fillEmbosserSelect([]);
    printerLine(S('printersLooking'));
    var url = String(tool.url).replace(/\/emboss$/, '/find');
    fetch(url, { method: 'GET', mode: 'cors', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) { fillEmbosserSelect((j && j.found) ? j.found : []); })
      .catch(function () { fillEmbosserSelect([]); });
  }

  /* The page count the step announces. It is written when the step opens and again whenever
     the pages are rebuilt, so a page size changed while the step is open cannot leave a stale
     count beside the Print button. */
  /* The pages the press will actually send: all of them, or the range he typed. A range is
     read as numbers and dashes, and anything unreadable falls back to all of them, so the count
     and the sheet always agree. */
  /* Pages: a range like 4-8, a list like 1,4,8, or both like 1,4-6. Blank means every page.
     Anything else is refused before a sheet is built, so nothing half-chosen is ever sent. */
  function parsePages(text, total) {
    var out = [];
    var parts = String(text || '').split(',');
    for (var k = 0; k < parts.length; k++) {
      var piece = parts[k].trim();
      if (!piece) continue;
      var m = piece.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
      if (!m) return null;
      var from = parseInt(m[1], 10);
      var to = m[2] ? parseInt(m[2], 10) : from;
      if (from > to) { var swap = from; from = to; to = swap; }
      if (from < 1 || to > total) return null;
      for (var n = from; n <= to; n++) { if (out.indexOf(n) < 0) out.push(n); }
    }
    if (!out.length) { for (var i = 1; i <= total; i++) out.push(i); }
    out.sort(function (x, y) { return x - y; });
    return out;
  }
  function pageTotal() {
    return (last && last.brf && last.brf.pageCount) ? last.brf.pageCount : 1;
  }
  function pagesOk() {
    var field = $('page-range');
    return !!parsePages(field ? field.value : '', pageTotal());
  }
  function selectedPages() {
    var total = pageTotal();
    var field = $('page-range');
    var picked = parsePages(field ? field.value : '', total);
    if (picked) return picked;
    var all = [];
    for (var i = 1; i <= total; i++) all.push(i);
    return all;
  }
  /* the text of just those pages: the sheet is built from this, never from the whole document */
  function selectedText() {
    if (!last || !last.brf) return '';
    var all = String(last.brf.text || '').split('\f');
    var want = selectedPages();
    if (want.length === all.length) return String(last.brf.text || '');
    var out = [];
    for (var i = 0; i < want.length; i++) {
      var page = all[want[i] - 1];
      if (page !== undefined) out.push(page);
    }
    return out.join('\f');
  }

  /* The address the sheet will go to, on the step itself: a stale address is then visible
     without opening the Menu, which is where it is corrected. */
  function updatePrintAddr() {
    var line = $('print-addr');
    if (!line) return;
    var addr = embosserAddress();
    line.textContent = addr ? S('printAddrLine', { addr: addr }) : '';
    line.hidden = !addr;
  }

  /* ---------- the check before printing ---------- */
  /* The sheet is read once, when it is made: a word the line had to break, a page with one
     line on it, an empty page, a Latin word in a Hindi sentence. The finding is spoken on the
     result and again when the print step opens, which is the moment it can still be acted on.
     Nothing is refused: the reader decides. */
  var lastProof = [];

  function proofWords(item) {
    if (item.kind === 'longWord') return S('proofLongWord', { n: item.page });
    if (item.kind === 'shortPage') return S('proofShortPage', { n: item.page, lines: item.lines });
    if (item.kind === 'blankPage') return S('proofBlankPage', { n: item.page });
    if (item.kind === 'wideLine') return S('proofWideLine', { n: item.page });
    if (item.kind === 'splitWord') return S('proofSplitWord', { n: item.page });
    if (item.kind === 'latin') {
      return item.n === 1 ? S('proofLatinOne', { words: item.words })
        : S('proofLatin', { n: item.n, words: item.words });
    }
    return '';
  }

  function proofText(list, most) {
    var parts = [];
    for (var i = 0; i < list.length && i < (most || 3); i++) {
      var said = proofWords(list[i]);
      if (said) parts.push(said);
    }
    return parts.length ? S('proofLine', { list: parts.join(', ') }) : '';
  }

  function renderProof() {
    var line = $('proof-line');
    lastProof = [];
    if (!line) return;
    if (!last || !last.brf || !window.Proof) { line.hidden = true; line.textContent = ''; return; }
    var found = [];
    try {
      found = window.Proof.check(last.brf.pages, {
        cols: last.brf.cols, usableCols: last.brf.usableCols || last.brf.cols,
        splits: last.brf.splits || [],
        textRows: last.brf.rows - (last.brf.numbered ? 1 : 0) - (last.brf.topMargin || 0)
      }) || [];
    } catch (e) { found = []; }
    /* a Latin word inside Hindi is read with the Hindi table and comes out as the wrong word */
    if (!last.fromFile && $('text')) {
      try {
        var words = window.Proof.scriptWords($('text').value);
        if (words.length) found.push({ kind: 'latin', n: words.length, words: words.slice(0, 4).join(', ') });
      } catch (e2) {}
    }
    lastProof = found;
    line.textContent = found.length ? proofText(found, 3) : S('proofOk');
    line.hidden = false;
  }

  function updatePrintInfo() {
    updatePrintAddr();
    if (!last || !$('print-info')) return;
    var pages = selectedPages().length;
    var copies = copiesValue();
    var sheets = pages * copies;
    var pagesPart = pages === 1 ? S('onePage') : S('manyPages', { n: pages });
    var sheetsPart = sheets === 1 ? S('oneSheet') : S('manySheets', { n: sheets });
    var text = pagesPart + ', ' + sheetsPart;
    $('print-info').textContent = text;
    /* both fields stay on the step: pages and copies belong to every route */
    if ($('pages-row')) $('pages-row').hidden = false;
    if ($('page-range')) $('page-range').hidden = false;
  }
  /* Emboss is the only way in: the step opens on the printer, and nothing about printing is
     on screen before he presses it. */
  function openPrintStep() {
    if (!last) return;
    var step = $('print-step');
    if (!step) return;
    probeTool();
    updatePrintInfo();
    /* the check is said once more here: this is the last moment before the paper */
    if (lastProof && lastProof.length) {
      var said = proofText(lastProof, 3);
      if (said) status(said, 'bad');
    }
    step.hidden = false;
    if ($('btn-print')) $('btn-print').hidden = true;
    hideForFlow();
    pickedThisTime = false;
    var saved = embosserAddress();
    if ($('printer-addr') && saved) $('printer-addr').value = saved;
    showPrintStep(0);
    updatePrintRoute();
  }
  /* While a step is open nothing else on the page shows: the step, its field and its own
     buttons are the whole page until the flow closes, and then the page comes back as it was. */
  var flowHidden = [];
  function hideForFlow() {
    var node = $('print-step');
    while (node && node !== document.body) {
      var walk = node.parentNode ? node.parentNode.firstElementChild : null;
      while (walk) {
        if (walk !== node && !walk.hidden) { walk.hidden = true; flowHidden.push(walk); }
        walk = walk.nextElementSibling;
      }
      node = node.parentNode;
    }
  }
  function showAfterFlow() {
    for (var i = flowHidden.length - 1; i >= 0; i--) flowHidden[i].hidden = false;
    flowHidden = [];
  }
  function closePrintStep() {
    var step = $('print-step');
    if (step) step.hidden = true;
    showAfterFlow();
    /* a book or a table that was standing in as the print target gives the page its own result
       back the moment the step closes */
    if (printTargetSaved) { last = printTargetSaved; printTargetSaved = null; }
    if ($('btn-print') && last) $('btn-print').hidden = false;
  }
  function printStepOpen() {
    var step = $('print-step');
    return !!(step && !step.hidden);
  }
  /* Nothing to download or print until there is a result, so the two items are not in the
     menu at all until then: a greyed button that does nothing is no use to anyone. They come
     back the moment a translation exists, without a reload. */
  function setActionsEnabled(on) {
    /* the three actions on a result are on the page beside it, and are not there at all
       before there is a result: no dead buttons to Tab through */
    if ($('result-actions')) $('result-actions').hidden = !on;
    ['btn-brf', 'btn-print'].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = !on;
    });
    /* Share is on the page only where the device can hand a file to another app: a button
       that cannot work is not shown at all. It sits last, after Print and Download. */
    if ($('btn-share')) {
      var canShare = on && canShareFile(brfFile());
      $('btn-share').hidden = !canShare;
      $('btn-share').disabled = !canShare;
    }
    if ($('btn-share-txt')) $('btn-share-txt').hidden = true;
    if ($('btn-share-docx')) $('btn-share-docx').hidden = true;
    if ($('btn-send')) $('btn-send').disabled = !on;
    if ($('btn-open-page')) $('btn-open-page').disabled = !on;
    if ($('copies')) $('copies').disabled = !on;
    if (on) preparePrintSheet();
    applyPrintAvailability();
  }

  /* The address and the name are embosser settings, so they live in Settings with the
     rest; the menu carries one short line that says which embosser the sheet will go to, by
     name, and never the address. The browser cannot read the printer's name, so the name is
     typed once. An empty name falls back to the plain word. */
  var NAME_KEY = 'bp.embosserName';

  /* Which routes this device can actually use. The local one exists only where the Emboss
     tool is running, so the page asks it directly: the same loopback address it prints to, a
     GET that carries no sheet. A refused connection means the tool is not there, which is
     what a phone, a tablet or a laptop without the tool looks like. The Wi-Fi route exists
     wherever an address is saved, on any device on the same network. */
  var toolReady = null;   /* null = not asked yet, true = answered, false = refused */
  function localAvailable() { return toolReady === true; }
  function wifiAvailable() { return !!embosserAddress(); }
  /* the route the step acts on first: the sheet goes over Wi-Fi when an address is saved, and
     the tool is the second button when it answers as well. With no address the tool is the
     only route there is. No setting decides this. */
  function primaryIsLocal() {
    /* no address means the Windows printer on this computer is the route; an address means the
       sheet goes over Wi-Fi, whichever of the two ways carries it */
    return localAvailable() && !wifiAvailable();
  }
  function probeTool() {
    var tool = CFG.embossTool || {};
    if (!tool.url || typeof fetch !== 'function') { toolReady = false; applyRoutes(); return; }
    var ctl = null, timer = null;
    try {
      if (typeof AbortController === 'function') {
        ctl = new AbortController();
        timer = setTimeout(function () { ctl.abort(); }, 2500);
      }
    } catch (e) { ctl = null; }
    fetch(tool.url, { method: 'GET', mode: 'no-cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function () { toolReady = true; })
      .catch(function () { toolReady = false; })
      .then(function () { if (timer) clearTimeout(timer); applyRoutes(); });
  }
  /* everything on screen that depends on which routes exist */
  function applyRoutes() {
    updatePrintRoute();
  }
  /* the panel is the Wi-Fi route's own: with no address saved there is nothing to remove */
  function applyRoute() {
    var saved = !!embosserAddress();
    /* the field stays, always: only removing an address needs one to exist. The field also
       shows the saved address, so a wrong one is corrected in place instead of retyped. */
    if ($('embosser-addr') && document.activeElement !== $('embosser-addr')) {
      $('embosser-addr').value = embosserAddress();
    }
    if ($('wifi-remove')) $('wifi-remove').hidden = !saved;
    updatePrintRoute();
  }

  /* The Save button's own line: what the press did, said in the language on screen. Kept in a
     variable so a language switch repeats it in the new language instead of leaving the old one. */
  var savedAddrNote = null;   /* null: nothing to say; '': saved with nothing in it; else the address */
  function renderAddrSaved() {
    var line = $('addr-saved-line');
    if (!line) return;
    /* the line is a live region that is always in the tree: text that arrives in a hidden
       element is not reliably spoken, so only its words change here */
    if (savedAddrNote === null) { line.textContent = ''; return; }
    line.textContent = savedAddrNote ? S('addrSaved', { addr: savedAddrNote }) : S('addrSavedNone');
  }

  function storedName() {
    try { return localStorage.getItem(NAME_KEY); } catch (e) { return null; }
  }
  /* what the field holds: the saved name, and nothing at all for a reader who has not set one */
  function nameFieldValue() {
    var v = storedName();
    return v === null ? '' : v;
  }
  function embosserName() {
    return String(storedName() === null ? '' : storedName()).trim();
  }
  /* the name as it is spoken: the plain word when nothing is set, so a sentence still reads */
  function embosserLabel() {
    return embosserName() || S('embosserWord');
  }
  function setEmbosserName(value) {
    var v = String(value == null ? '' : value).trim();
    try { localStorage.setItem(NAME_KEY, v); } catch (e) {}
    return v;
  }
  /* set once the page has asked Windows for the tool and nothing answered: from then on the
     line says the tool is not installed, and stays that way through the next probe */
  var toolAskedMissing = false;
  function updateAddrLine() {
    var line = $('addr-line');
    if (!line) return;
    /* The page prints straight to the embosser, so the address is the route. The tool is the
       fallback for a browser that cannot put the file into the form, and it is offered only
       there: on every other browser it would be a second way to do the same thing. */
    if ($('tool-start-row')) $('tool-start-row').hidden = localAvailable();
    if ($('btn-get-tool')) $('btn-get-tool').hidden = !toolAskedMissing;
    if (!wifiAvailable()) { line.textContent = S('addrNoRoute'); return; }
    if (embosserName()) line.textContent = S('addrReadyLine', { name: embosserName() });
    else line.textContent = S('addrReadyPlain');
  }

  function wire() {
    /* the paper page says what is set, and can put a test page on the paper */
    if ($('btn-test-page')) on('btn-test-page', 'click', printTestPage);
    if ($('paper-now')) paperSay();
    on('btn-translate', 'click', translate);
    if ($('btn-goto-text')) on('btn-goto-text', 'click', gotoText);
    if ($('btn-back-text')) on('btn-back-text', 'click', function (ev) {
      ev.preventDefault();
      gotoText();
    });
    on('btn-clear', 'click', clearAll);
    /* close first, put focus back on More, then do the work: the item that was used is off
       the screen by the time the download takes over */
    if ($('btn-brf')) on('btn-brf', 'click', function () { download(); });
    if ($('btn-share')) on('btn-share', 'click', function () { shareBrf(); });
    if ($('btn-txt')) on('btn-txt', 'click', function () { downloadText('txt'); });
    if ($('btn-docx')) on('btn-docx', 'click', function () { downloadText('docx'); });
    if ($('btn-share-txt')) on('btn-share-txt', 'click', function () { shareText('txt'); });
    if ($('btn-share-docx')) on('btn-share-docx', 'click', function () { shareText('docx'); });
    if ($('embosser-addr')) {
      var addr = $('embosser-addr');
      addr.value = embosserAddress();
      var addrDirty = false;
      addr.addEventListener('input', function () { addrDirty = true; });
      var saveAddr = function () {
        /* the field saves only what he typed here: a stale value left in it from an earlier
           visit must never overwrite the embosser he picked in the print flow */
        if (!addrDirty) { addr.value = embosserAddress(); return; }
        addrDirty = false;
        addr.value = setEmbosserAddress(addr.value);
        /* saving an address is also what makes "Remove the address" appear: the panel's own
           controls are set from the same place as the route */
        applyRoute();
        updatePrintRoute();
      };
      addr.addEventListener('change', saveAddr);
      addr.addEventListener('blur', saveAddr);
      /* the field also saves when it loses focus, but a silent save tells a reader nothing: the
         Save button is the control that saves on purpose and then says so, right under the field */
      if ($('btn-save-addr')) on('btn-save-addr', 'click', function () {
        saveAddr();
        savedAddrNote = embosserAddress();
        renderAddrSaved();
      });
      /* typing again makes the old confirmation stale, so it goes with the first keypress */
      addr.addEventListener('input', function () {
        if (savedAddrNote === null) return;
        savedAddrNote = null;
        renderAddrSaved();
      });
    }
    if ($('btn-find-embosser')) on('btn-find-embosser', 'click', findEmbosser);
    /* removal is its own control: the field edits, this deletes. The control goes with the
       field it clears, so focus lands on the field, where an address would be typed again. */
    if ($('btn-remove-addr')) on('btn-remove-addr', 'click', function () {
      setEmbosserAddress('');
      if ($('embosser-addr')) $('embosser-addr').value = '';
      applyRoute();
      /* the address field goes with the address, so focus goes to the panel's own heading:
         still inside the panel, and it says what this panel is */
      if ($('settings-heading')) $('settings-heading').focus();
    });
    applyRoute();
    /* whether the Emboss tool answers here decides the tool button, so ask once the page is
       wired; the panels and the print step ask again when they open */
    probeTool();
    if ($('embosser-name')) {
      var nameField = $('embosser-name');
      nameField.value = nameFieldValue();
      var saveName = function () {
        setEmbosserName(nameField.value);
        nameField.value = nameFieldValue();
        updatePrintRoute();
      };
      nameField.addEventListener('change', saveName);
      nameField.addEventListener('blur', saveName);
    }
    if ($('copies')) {
      var savedCopies = 1;
      try { savedCopies = parseInt(sessionStorage.getItem(COPIES_KEY) || '1', 10) || 1; } catch (e) {}
      $('copies').value = String(savedCopies > 0 && savedCopies <= 50 ? savedCopies : 1);
      on('copies', 'input', function () { updatePrintInfo(); });
      on('copies', 'change', function () {
        var n = copiesValue();
        $('copies').value = String(n);
        rememberCopies(n);
      });
    }
    updatePrintRoute();
    if ($('btn-more')) {
      var moreWrap = $('more-wrap');
      on('btn-more', 'click', function () { if (moreOpen()) closeMore(true); else openMore(); });
      on('btn-more', 'keydown', function (ev) {
        if ((ev.key === 'ArrowDown' || ev.key === 'Down') && !moreOpen()) { ev.preventDefault(); openMore(); }
      });
      if (moreWrap) {
        /* focus leaving the disclosure closes it, so Tab from the last item just moves on */
        moreWrap.addEventListener('focusout', function (ev) {
          if (!moreWrap.contains(ev.relatedTarget)) closeMore(false);
        });
        document.addEventListener('click', function (ev) {
          if ((moreOpen() || !!openPanelCfg()) && !moreWrap.contains(ev.target)) closeMore(false);
        });
      }
      /* one opener and one Back per panel, and each Back puts focus on the button that
         opened it */
      for (var pi = 0; pi < PANELS.length; pi++) {
        (function (cfg) {
          if ($(cfg.btn)) $(cfg.btn).addEventListener('click', function () { openPanel(cfg); if (cfg.panel === 'settings-panel') probeTool(); });
          if ($(cfg.btn + '-back')) $(cfg.btn + '-back').addEventListener('click', function () { closePanel(cfg, true); });
        })(PANELS[pi]);
      }
      /* the Done that closes the menu sits in the group whose values it closes: page size,
         margins, page numbers and blank lines are the settings a reader changes and finishes */
      if ($('btn-setup-done')) on('btn-setup-done', 'click', function () { closeMore(true); });
      if ($('btn-print')) on('btn-print', 'click', function () { openPrintStep(); });
      if ($('btn-print-dialog')) on('btn-print-dialog', 'click', function () { printWithBrowser(); });
      /* One press asks Windows for the tool by the name it registered. Nothing on the page can
         start a program by itself, so this is the one route there is; if the tool does not
         answer within a few seconds it was never installed, and the file is offered instead. */
      if ($('btn-start-tool')) on('btn-start-tool', 'click', function () {
        if ($('btn-get-tool')) $('btn-get-tool').hidden = true;
        var tries = 0;
        var timer = setInterval(function () {
          tries += 1;
          probeTool();
          if (toolReady === true) {
            clearInterval(timer);
            if ($('addr-line')) $('addr-line').textContent = S('toolStarted');
            if ($('tool-start-row')) $('tool-start-row').hidden = true;
            return;
          }
          if (tries >= 6) {
            clearInterval(timer);
            toolAskedMissing = true;
            updateAddrLine();
          }
        }, 1500);
      });
      if ($('btn-print-back')) on('btn-print-back', 'click', function () {
        closePrintStep();
        if ($('btn-print')) $('btn-print').focus();
      });
      if ($('btn-send')) on('btn-send', 'click', function () { printResult(); });

      if ($('btn-send-alt')) on('btn-send-alt', 'click', function () { printResultAlt(); });
      if ($('btn-printer-next')) on('btn-printer-next', 'click', function () {
        var typed = $('printer-addr') ? String($('printer-addr').value || '').trim() : '';
        /* on a phone a remembered address is only a suggestion: he picks or types, and only
           then does anything leave the phone */
        if (!typed && isPhone() && !pickedThisTime) {
          printerLine(S('pickPrinterFirst'));
          if ($('printer-addr')) $('printer-addr').focus();
          return;
        }
        if (!typed) typed = embosserAddress();
        if (!typed) { printerLine(S('pickPrinterFirst')); if ($('printer-addr')) $('printer-addr').focus(); return; }
        pickPrinter(typed);
      });
      if ($('btn-printer-back')) on('btn-printer-back', 'click', function () {
        closePrintStep();
        if ($('btn-print')) $('btn-print').focus();
      });
      if ($('btn-copies-next')) on('btn-copies-next', 'click', function () { showPrintStep(2); });
      if ($('btn-copies-back')) on('btn-copies-back', 'click', function () { showPrintStep(0); });
      if ($('btn-pages-next')) on('btn-pages-next', 'click', function () {
        if (!pagesOk()) { status(S('pagesBad'), 'bad'); if ($('page-range')) $('page-range').focus(); return; }
        showPrintStep(3);
      });
      if ($('btn-pages-back')) on('btn-pages-back', 'click', function () { showPrintStep(1); });
      if ($('btn-send-back')) on('btn-send-back', 'click', function () { showPrintStep(2); });
      if ($('embosser-select')) on('embosser-select', 'change', function () {
        var sel = $('embosser-select');
        var opt = sel.options[sel.selectedIndex];
        if (!opt) return;
        if (opt.value === '__manual') {
          if ($('printer-addr-row')) $('printer-addr-row').hidden = false;
          if ($('printer-addr')) $('printer-addr').focus();
          return;
        }
        if (!opt.value) return;
        pickPrinter(opt.value, opt.getAttribute('data-name') || '');
        if (pendingPick) { var f = pendingPick; pendingPick = null; f(opt.value, opt.getAttribute('data-name') || ''); }
      });
      if ($('btn-to-settings')) on('btn-to-settings', 'click', function (ev) {
        /* the click that opens the menu must not also be the click that closes it: the
           document's outside-click handler would see a press outside the menu */
        ev.stopPropagation();
        closePrintStep();
        openMore();
      });
      if ($('btn-open-page')) on('btn-open-page', 'click', function () { openPrinterPage(); });
      document.addEventListener('keydown', function (ev) {
        if (!moreOpen() && !openPanelCfg() && !printStepOpen()) return;
        if (ev.key === 'Tab') {
          /* focus stays inside the menu or the open panel; the print step, which lives beside
             the result, does not trap Tab */
          if (!moreOpen() && !openPanelCfg()) return;
          var list = menuFocusables();
          if (!list.length) return;
          var first = list[0], lastEl = list[list.length - 1];
          if (!moreWrap.contains(document.activeElement)) { ev.preventDefault(); first.focus(); return; }
          if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); lastEl.focus(); }
          else if (!ev.shiftKey && document.activeElement === lastEl) { ev.preventDefault(); first.focus(); }
          return;
        }
        if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
        ev.preventDefault();
        /* Escape closes one level at a time: the print step, then the setup panel, then the
           menu — on both print routes. The level the focus is in goes first; after that the
           deepest open level goes. The Print button counts as inside the step, because with
           an embosser address saved the copies field is not shown and focus has no field to
           land in. Nothing is ever hidden with the focus still inside it: when the level
           closes, focus moves to the control that owns it. */
        /* One level at a time: Embosser setup back to the menu, then the print step, then the
           menu itself. */
        if (closeDownloadPanels(true)) return;
        var open = openPanelCfg();
        if (open) { closePanel(open, true); return; }
        if (printStepOpen()) {
          if (printStepIndex > 0) { showPrintStep(printStepIndex - 1); return; }
          closePrintStep();
          if ($('btn-print')) $('btn-print').focus();
          return;
        }
        closeMore(true);
      });
    }

    on('lang-hi', 'click', function () { setLang('hi', true); });
    on('lang-en', 'click', function () { setLang('en', true); });
    if ($('grade')) on('grade', 'change', function () { setGrade(this.value, true); });
    if ($('mode')) on('mode', 'change', function () { setMode(this.value); });
    if ($('outtext-box')) on('outtext-box', 'toggle', function () { if (this.open) renderText(); });

    /* finding a word: Enter in the field, or the button, and Enter again for the next one */
    if ($('btn-find')) on('btn-find', 'click', function () { findNext(); });
    if ($('find-text')) on('find-text', 'keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); findNext(); }
    });

    /* one picker for both kinds: the file's own extension decides how it is read, exactly as
       the two buttons did before. A cancelled picker fires nothing, so the page stays as it
       was. */
    if ($('file-one')) on('file-one', 'change', function () {
      clearFileError();
      var file = this.files && this.files[0];
      if (!file) return;
      setFileName(file.name);
      var name = String(file.name || '');
      if (/\.docx$/i.test(name)) loadDocx(file);
      else if (/\.(csv|xlsx|xlsm)$/i.test(name)) loadSheet(file);
      else if (CFG && CFG.pdf === true && /\.pdf$/i.test(name)) loadPdf(file);
      else if (/\.epub$/i.test(name)) loadEpub(file);
      else if (/\.txt$/i.test(name)) loadTxt(file);
      else {
        setFileName('');
        /* the rejected file leaves the control: otherwise the input still carries its name
           and a screen reader says "Choose a file, demo-bad.csv" beside the error */
        if ($('file-one')) $('file-one').value = '';
        fileFail('file-one', S('fileBadType'));
      }
    });

    /* The picker itself is visually hidden, so the button beside it is the only thing a
       sighted keyboard user can see: it has to look focused when the picker is. The CSS rule
       alone did not fire in Chrome, so the class is set here. */
    ['file-one', 'file-brf'].forEach(function (id) {
      var input = $(id);
      if (!input) return;
      var label = document.querySelector('label[for="' + id + '"]');
      if (!label) return;
      input.addEventListener('focus', function () { label.classList.add('focused'); });
      input.addEventListener('blur', function () { label.classList.remove('focused'); });
    });

    /* the .brf picker is its own: it takes a .brf and nothing else, and it says so on the
       control it belongs to */
    if ($('file-brf')) on('file-brf', 'change', function () {
      clearFileError();
      var file = this.files && this.files[0];
      if (!file) return;
      if (!/\.brf$/i.test(String(file.name || ''))) {
        if ($('brf-name')) $('brf-name').textContent = '';
        this.value = '';
        fileFail('file-brf', S('brfBadType'));
        return;
      }
      if ($('brf-name')) $('brf-name').textContent = file.name;
      loadBrf(file, 'file-brf', 'brf-name');
    });

    if ($('input-lang')) on('input-lang', 'change', function () {
      inputMode = this.value === 'hi' || this.value === 'en' ? this.value : 'auto';
      keep('inputlang', inputMode);
      if (inputMode !== 'auto') setTranslationLang(inputMode);
      else applyDetection(false);
      updateGradeVisibility();
      if (brfSource && recovered) showBrfText();
      else if (last) translate({ quiet: true });
    });
    if ($('text')) {
      on('text', 'input', function () {
        /* the text is no longer the file's, so the places a table held are gone */
        if (DOC_TABLES.length) DOC_TABLES = [];
        if (DOC_HEADINGS.length) DOC_HEADINGS = [];
        applyDetection(true); updateOptionsVisibility();
      });
      on('text', 'focus', updateOptionsVisibility);
      on('text', 'blur', updateOptionsVisibility);
    }

    ['cols', 'rows', 'topmargin', 'leftmargin'].forEach(function (id) {
      on(id, 'change', function () {
        saveLayoutSettings();
        status('');
        relayoutResult();
      });
    });
    if ($('pagesize')) on('pagesize', 'change', function () {
      var disp = displayPreset(this.value);
      applyPageSize(this.value, true);
      /* the display sentence is only true while a display width is chosen, so a paper size
         clears it rather than leaving a stale line behind */
      status(disp ? S('displayChanged', { cols: disp.cols, rows: CFG.defaults.rows }) : '', disp ? 'good' : '');
    });

    /* the grid: arrows move one cell at a time in reading order */
    on('cellgrid', 'keydown', function (ev) {
      var k = ev.key;
      if (k === 'ArrowRight') { ev.preventDefault(); moveCursor(1); }
      else if (k === 'ArrowLeft') { ev.preventDefault(); moveCursor(-1); }
      else if (k === 'ArrowDown') { ev.preventDefault(); lineJump(1); }
      else if (k === 'ArrowUp') { ev.preventDefault(); lineJump(-1); }
      else if (k === 'Home') { ev.preventDefault(); lineStartEnd(false); }
      else if (k === 'End') { ev.preventDefault(); lineStartEnd(true); }
      else if (k === 'PageDown') { ev.preventDefault(); lineJump(1); lineJump(1); lineJump(1); }
      else if (k === 'PageUp') { ev.preventDefault(); lineJump(-1); lineJump(-1); lineJump(-1); }
      else if (k === 'Escape') { ev.preventDefault(); $('result-title').focus(); }
    });
    on('cellgrid', 'focus', function () { setCursor(focusIndex, true); });

    /* Alt+T translates from anywhere on the page — in the text box, on a cell, on a button —
       the way a shortcut is expected to work. The Menu owns the keyboard while it is open, so
       the shortcut stays out of its way: it does nothing while the menu is open or while the
       focus is anywhere inside it. */
    /* Alt+T translates from anywhere on the page. Alt+P, Alt+B and Alt+S do exactly what the
       three buttons beside the result do, from anywhere on the page too, and only when there
       is a result to act on: with nothing translated they do nothing at all, the same as the
       buttons, which are not on the page until then. None of them fires while a panel is open
       or while the focus is in a field where a letter is being typed. */
    document.addEventListener('keydown', function (ev) {
      if (!ev.altKey || ev.ctrlKey || ev.metaKey) return;
      var key = ev.key || '';
      var isT = (key === 't' || key === 'T' || ev.code === 'KeyT');
      var isP = (key === 'p' || key === 'P' || ev.code === 'KeyP');
      var isB = (key === 'b' || key === 'B' || ev.code === 'KeyB');
      var isS = (key === 's' || key === 'S' || ev.code === 'KeyS');
      if (!isT && !isP && !isB && !isS) return;
      var menu = $('more-menu');
      if (moreOpen() || openPanelCfg()) return;
      if (menu && menu.contains(document.activeElement)) return;
      var el = document.activeElement;
      var typing = !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' || el.isContentEditable));
      if (isT) { ev.preventDefault(); translate(); return; }
      if (typing) return;
      ev.preventDefault();
      if (!last) return;
      if (isP) { openPrintStep(); return; }
      if (isB) { download(); return; }
      if (isS && $('btn-share') && !$('btn-share').hidden) shareBrf();
    });

    /* ?lang=hi on the address is the Hindi page for a search engine and for a shared link:
       it wins over the remembered choice, and is remembered in turn */
    var askedLang = urlLang();
    var savedLang = askedLang || kept('lang'), savedMode = kept('mode');
    setLang(savedLang === 'hi' ? 'hi' : 'en', false);
    setMode(savedMode === 'letters' ? 'letters' : 'dots');

    /* Nothing of the Grade 2 engine is fetched here: it loads the first time a reader
       chooses Grade 2 or translates with it. Hindi and Grade 1 never wait for it. */
    var savedSize = kept('pagesize');
    var savedLayout = readLayoutSettings();
    pageSize = (savedSize === 'custom' || preset(savedSize) || displayPreset(savedSize)) ? savedSize : (CFG.pageSizes[0] || {}).id || 'custom';
    buildPageSizes();
    applyPageSize(pageSize, false);
    applyLayoutSettings(savedLayout);
    settingsReady = true;

    /* Input language and English grade stay as they were left, and neither says a word
       about it: the control simply holds the value it held last time. */
    var savedInput = kept('inputlang');
    if (savedInput === 'hi' || savedInput === 'en' || savedInput === 'auto') inputMode = savedInput;
    if ($('input-lang')) $('input-lang').value = inputMode;
    setTranslationLang(inputMode === 'auto' ? 'en' : inputMode, false);
    updateGradeVisibility();

    restoreGrade(kept('grade'));

    wireDownloads();
    wireBook();

    /* the page opens with what belongs on an empty box: the two choices wait until there is
       text or the box has the focus, and Clear waits for text */
    updateOptionsVisibility();

    /* About, Privacy and Terms link here with #btn-more, so a Settings button on those pages
       does what it says: it lands on this page with Settings open and the focus inside it. */
    if (location.hash === '#btn-more') openMore();
  }


  /* ---------- tactile graphics ---------- */
  /* The picture is read here, cleaned and redrawn by js/tactile.js, and comes back as a page
     of dots on A4. The page is said in words first, because it is meant for fingers; the
     drawing beside those words is for anyone watching. A photograph has nothing to feel, so
     it is refused rather than turned into a page of noise. */
  var TAC = { items: [], out: null, pages: [], bytes: null, printUrl: '', more: 0, pageCount: 1, note: '', model: [] };
  var TAC_SIDE = 1400;          /* a bigger picture is read at this, not at its full size */
  var TAC_PT = 72 / 25.4;

  function tacStatus(text, kind) {
    var el = $('tactile-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  /* A refusal is said once, on the status line, and the control that caused it takes the
     focus and the invalid state. The file leaves the control, so the next attempt starts
     clean and the screen reader does not read a rejected name beside the refusal. */
  function tacRefuse(text) {
    tacStatus(text, 'bad');
    if ($('tactile-name')) $('tactile-name').textContent = '';
    TAC.out = null; TAC.bytes = null;
    if ($('tactile-result')) $('tactile-result').hidden = true;
    var lab = document.querySelector('label[for="file-tactile"]');
    if (lab) lab.classList.add('bad');
    var input = $('file-tactile');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.value = '';
      input.focus();
    }
  }

  function tacClear() {
    var lab = document.querySelector('label[for="file-tactile"]');
    if (lab) lab.classList.remove('bad');
    var input = $('file-tactile');
    if (input) input.removeAttribute('aria-invalid');
  }

  function tacRemovedText(out) {
    if (!out.removed) return S('tacNothingRemoved');
    return out.removed === 1 ? S('tacPartOne') : S('tacRemoved', { n: out.removed });
  }

  function tacWasFitted(out) {
    return !!(out && typeof out.scale === 'number' && out.scale < 0.999);
  }

  /* What is left of the page he is on, said plainly so he can decide before adding more. */
  function tacCapacity() {
    var pages = TAC.pageCount || 1;
    if (TAC.more > 0) {
      return TAC.more === 1 ? S('tacRoomOne', { page: pages }) : S('tacRoom', { n: TAC.more, page: pages });
    }
    return pages === 1 ? S('tacFullOne') : S('tacFull', { page: pages, pages: pages });
  }

  function tacWords(pagesIn) {
    var list = Array.isArray(pagesIn) ? pagesIn : [pagesIn];
    var parts = [];
    var label = tacLabelText();
    if (label) parts.push(S('tacLabelSaid', { text: label }));
    var multi = list.length > 1;
    if (multi) parts.push(list.length === 1 ? S('tacPagesOne') : S('tacPages', { n: list.length }));
    for (var p = 0; p < list.length; p++) {
      var out = list[p];
      var count = out.placed ? out.placed.length : 0;
      if (multi) {
        parts.push(count === 1 ? S('tacPageOne', { n: p + 1 }) : S('tacPageMany', { n: p + 1, c: count }));
      }
      if (count && (count > 1 || multi)) {
        for (var i = 0; i < count; i++) {
          var pl = out.placed[i];
          var place = i === 0 ? S('tacPlace1') : (i === 1 ? S('tacPlace2')
            : (i === 2 ? S('tacPlace3') : S('tacPlaceNum', { n: i + 1 })));
          var key = pl.pos ? (pl.label ? 'tacWhereLab' : 'tacWhere') : (pl.label ? 'tacWhereLabNoPos' : 'tacWhereNoPos');
          parts.push(S(key, {
            place: place,
            pos: pl.pos || '',
            label: pl.label || '',
            w: Math.round(pl.w),
            h: Math.round(pl.h)
          }));
        }
      } else if (count) {
        var only = out.placed[0];
        parts.push(out.shapes === 1 ? S('tacShapeOne') : S('tacShapes', { n: out.shapes }));
        parts.push(S('tacSize', { w: Math.round(only.w), h: Math.round(only.h) }));
        if (only.label) parts.push(S('tacLabelSaid', { text: only.label }));
      }
    }
    var anyCut = false;
    for (var q = 0; q < list.length; q++) if (list[q].labelsCut) anyCut = true;
    if (anyCut) parts.push(String(S('tacLabelCut')).replace(/\.$/, ''));
    parts.push(tacRemovedText(list[0]));
    return parts.join('. ') + '.';
  }

  /* The same three lines the page shows, in the language on screen: a language switch
     rebuilds them, like every other word on the page. */
  function tacRender() {
    if (!TAC.out) return;
    var out = TAC.out;
    var count = TAC.pages ? TAC.pages.length : 1;
    if (TAC.book) {
      if ($('tactile-shapes')) $('tactile-shapes').textContent = '';
      if ($('tactile-size-line')) $('tactile-size-line').textContent = '';
      if ($('tactile-removed')) $('tactile-removed').textContent = '';
      if ($('tactile-fit')) { $('tactile-fit').hidden = true; $('tactile-fit').textContent = ''; }
      if ($('tactile-label-cut')) { $('tactile-label-cut').hidden = true; $('tactile-label-cut').textContent = ''; }
    }
    if ($('tactile-pages-line')) {
      $('tactile-pages-line').hidden = count < 2;
      $('tactile-pages-line').textContent = count < 2 ? ''
        : (count === 1 ? S('tacPagesOne') : S('tacPages', { n: count }));
    }
    /* a model page - a maths template or a shelf picture - has no shapes read off a photo and
       no size measured from one: those three lines would only say nothing */
    if (!TAC.book) {
      if ($('tactile-shapes')) $('tactile-shapes').textContent = out.shapes === 1 ? S('tacShapeOne') : S('tacShapes', { n: out.shapes });
      if ($('tactile-size-line')) $('tactile-size-line').textContent = S('tacSize', { w: Math.round(out.wmm), h: Math.round(out.hmm) });
      if ($('tactile-removed')) $('tactile-removed').textContent = tacRemovedText(out);
    }
    /* the line appears only when the picture really was too big for the sheet */
    if ($('tactile-label-cut')) {
      $('tactile-label-cut').hidden = !out.labelsCut;
      $('tactile-label-cut').textContent = out.labelsCut ? S('tacLabelCut') : '';
    }
    if ($('tactile-fit')) {
      $('tactile-fit').hidden = !tacWasFitted(out);
      $('tactile-fit').textContent = tacWasFitted(out) ? S('tacFit') : '';
    }
  }

  /* the dot page, drawn at the sheet's own proportions: what the sighted reader sees is
     exactly the dots the PDF carries, from the same list of places */
  /* The label goes on the sheet as real braille cells above the drawing, at the pitch a
     braille cell has: 2.5 mm between dots, 6 mm per cell, 10 mm per line. The drawing is laid
     out below it, so the two can never overlap. */
  var BRAILLE_CELL_MM = 6, BRAILLE_LINE_MM = 10, BRAILLE_DOT_MM = 2.5;

  /* The size he chooses caps the longest side of the drawing, in millimetres. Full page is
     the old behaviour: as large as the sheet allows. */
  var TAC_SIZES = { '10': 100, '15': 150, '20': 200, full: 0 };

  /* Where a picture goes: the nine places a sheet has, or automatic. Two pictures may not share
     a place, and nothing is drawn until that is settled. */
  var TAC_POSITIONS = [
    ['auto', 'posAuto'], ['top', 'posTop'], ['bottom', 'posBottom'], ['left', 'posLeft'],
    ['right', 'posRight'], ['centre', 'posCentre'], ['topLeft', 'posTopLeft'],
    ['topRight', 'posTopRight'], ['bottomLeft', 'posBottomLeft'], ['bottomRight', 'posBottomRight']
  ];
  var TAC_CELLS = {
    topLeft: [0, 0], top: [0, 1], topRight: [0, 2],
    left: [1, 0], centre: [1, 1], right: [1, 2],
    bottomLeft: [2, 0], bottom: [2, 1], bottomRight: [2, 2]
  };
  var TAC_AUTO_ORDER = ['top', 'bottom', 'centre', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'left', 'right'];

  function tacItemPos(i) {
    var sel = $('tactile-pos-' + i);
    return sel ? String(sel.value || 'auto') : 'auto';
  }

  function tacPosWord(key) {
    for (var i = 0; i < TAC_POSITIONS.length; i++) {
      if (TAC_POSITIONS[i][0] === key) return S(TAC_POSITIONS[i][1]);
    }
    return '';
  }

  /* One row of controls per picture: its number and its position. */
  function tacRenderItems() {
    var box = $('tactile-items');
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < TAC.items.length; i++) {
      (function (n) {
        var row = document.createElement('p');
        row.className = 'setting';
        var lab = document.createElement('label');
        lab.setAttribute('for', 'tactile-pos-' + n);
        lab.textContent = S('tacPictureN', { n: n + 1 });
        var sel = document.createElement('select');
        sel.id = 'tactile-pos-' + n;
        for (var k = 0; k < TAC_POSITIONS.length; k++) {
          var o = document.createElement('option');
          o.value = TAC_POSITIONS[k][0];
          o.textContent = S(TAC_POSITIONS[k][1]);
          sel.appendChild(o);
        }
        sel.value = (TAC.items[n].pos || 'auto');
        sel.addEventListener('change', function () {
          TAC.items[n].pos = sel.value;
          tacBuild(false);
        });
        row.appendChild(lab);
        row.appendChild(sel);
        box.appendChild(row);

        /* its own label, brailled under the picture in the same place */
        var lrow = document.createElement('p');
        lrow.className = 'setting';
        var llab = document.createElement('label');
        llab.setAttribute('for', 'tactile-lab-' + n);
        llab.textContent = S('labelLabel');
        var linput = document.createElement('input');
        linput.type = 'text';
        linput.id = 'tactile-lab-' + n;
        linput.autocomplete = 'off';
        linput.spellcheck = false;
        linput.value = TAC.items[n].label || '';
        linput.addEventListener('change', function () {
          TAC.items[n].label = String(linput.value || '');
          tacBuild(false);
        });
        lrow.appendChild(llab);
        lrow.appendChild(linput);
        box.appendChild(lrow);

        /* aids for a sighted helper: the same page, nudged, resized or turned, and every
           change is said in words so nothing happens behind his back */
        var det = document.createElement('details');
        det.className = 'tactile-helper';
        var sum = document.createElement('summary');
        sum.textContent = S('tacAids');
        det.appendChild(sum);
        var arow = document.createElement('p');
        arow.className = 'setting tactile-aids';
        var aids = [
          ['left', S('tacAidLeft'), function () { TAC.items[n].dx -= 5; TAC.note = S('tacMoved', { mm: 5, dir: S('tacAidLeft') }); tacBuild(false); }],
          ['right', S('tacAidRight'), function () { TAC.items[n].dx += 5; TAC.note = S('tacMoved', { mm: 5, dir: S('tacAidRight') }); tacBuild(false); }],
          ['up', S('tacAidUp'), function () { TAC.items[n].dy += 5; TAC.note = S('tacMoved', { mm: 5, dir: S('tacAidUp') }); tacBuild(false); }],
          ['down', S('tacAidDown'), function () { TAC.items[n].dy -= 5; TAC.note = S('tacMoved', { mm: 5, dir: S('tacAidDown') }); tacBuild(false); }],
          ['bigger', S('tacAidBigger'), function () {
            var cur = TAC.items[n].cap || tacSizeMm() || 150;
            TAC.items[n].cap = Math.min(200, cur + 10);
            TAC.note = S('tacNowMm', { mm: Math.round(TAC.items[n].cap) });
            tacBuild(false);
          }],
          ['smaller', S('tacAidSmaller'), function () {
            var cur2 = TAC.items[n].cap || tacSizeMm() || 150;
            TAC.items[n].cap = Math.max(20, cur2 - 10);
            TAC.note = S('tacNowMm', { mm: Math.round(TAC.items[n].cap) });
            tacBuild(false);
          }],
          ['rotate', S('tacAidRotate'), function () {
            tacRotateItem(TAC.items[n]);
            TAC.note = S('tacRotated');
            tacBuild(false);
          }]
        ];
        for (var a = 0; a < aids.length; a++) {
          (function (id, text, fn) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn small';
            b.id = 'tactile-' + id + '-' + n;
            b.textContent = text;
            b.addEventListener('click', fn);
            arow.appendChild(b);
          })(aids[a][0], aids[a][1], aids[a][2]);
        }
        det.appendChild(arow);
        box.appendChild(det);
      })(i);
    }
  }

  /* One picture's own label: braille cells under that picture, no wider than the place the
     picture has. A label that will not fit in two lines is cut, and the page says so once. */
  function tacPicLabelSpots(text, maxW) {
    var none = { spots: [], height: 0, width: 0, cut: false };
    text = String(text || '').trim();
    if (!text || !window.MixedBraille || !TACTILE) return none;
    var lines = [];
    try {
      var r = window.MixedBraille.translate(text, { grade: 'g1', lang: 'auto' });
      lines = (r && r.lines) ? r.lines : [];
    } catch (e) { lines = []; }
    if (!lines.length) return none;
    var perLine = Math.max(1, Math.floor(maxW / BRAILLE_CELL_MM));
    var keep = [], cut = false;
    for (var i = 0; i < lines.length; i++) {
      var line = (lines[i] || []).slice();
      if (line.length > perLine) { line = line.slice(0, perLine); cut = true; }
      if (keep.length < 2) keep.push(line);
      else cut = true;
    }
    var spots = [], used = 0, widest = 0;
    for (var l = 0; l < keep.length; l++) {
      var cells = keep[l];
      if (cells.length > widest) widest = cells.length;
      for (var c = 0; c < cells.length; c++) {
        var dots = cells[c];
        if (!dots || dots === '0') continue;
        for (var d = 0; d < dots.length; d++) {
          var dn = parseInt(dots[d], 10);
          if (!dn || dn > 6) continue;
          var col = (dn - 1) % 2, row = Math.floor((dn - 1) / 2);
          spots.push({
            x: c * BRAILLE_CELL_MM + col * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2,
            y: used + row * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2
          });
        }
      }
      used += BRAILLE_LINE_MM;
    }
    return { spots: spots, height: used ? used + LABEL_GAP_MM : 0, width: widest * BRAILLE_CELL_MM, cut: cut };
  }

  /* A sighted helper may turn a picture in quarter steps; the braille follows the picture. */
  function tacRotateItem(it) {
    var w = it.w, h = it.h, src = it.gray;
    var out = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        out[x * h + (h - 1 - y)] = src[y * w + x];
      }
    }
    it.gray = out;
    it.w = h;
    it.h = w;
  }

  function tacSizeMm() {
    var sel = $('tactile-size');
    var key = sel ? String(sel.value || '15') : '15';
    return TAC_SIZES[key] === undefined ? 150 : TAC_SIZES[key];
  }

  function tacLabelText() {
    var field = $('tactile-label');
    return field ? String(field.value || '').trim() : '';
  }

  function tacLabelSpots() {
    var text = tacLabelText();
    if (!text || !window.MixedBraille || !TACTILE) return { spots: [], height: 0 };
    var lines = [];
    try {
      var r = window.MixedBraille.translate(text, { grade: 'g1', lang: 'auto' });
      lines = (r && r.lines) ? r.lines : [];
    } catch (e) { lines = []; }
    if (!lines.length) return { spots: [], height: 0 };
    var mm = TACTILE.A4;
    var perLine = Math.max(1, Math.floor((mm.w - mm.edge * 2) / BRAILLE_CELL_MM));
    var spots = [];
    var used = 0;
    for (var i = 0; i < lines.length && i < 3; i++) {
      var cells = (lines[i] || []).slice(0, perLine);
      for (var c = 0; c < cells.length; c++) {
        var dots = cells[c];
        if (!dots || dots === '0') continue;
        var x0 = mm.edge + c * BRAILLE_CELL_MM;
        var y0 = mm.edge + used;
        for (var d = 0; d < dots.length; d++) {
          var n = parseInt(dots[d], 10);
          if (!n || n > 6) continue;
          var col = (n - 1) % 2, row = Math.floor((n - 1) / 2);
          spots.push({
            x: x0 + col * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2,
            y: mm.h - (y0 + row * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2)
          });
        }
      }
      used += BRAILLE_LINE_MM;
    }
    return { spots: spots, height: used ? used + 4 : 0 };
  }

  function tacDraw() {
    var cv = $('tactile-canvas');
    if (!cv || !TAC.pages || !TAC.pages.length || !window.TACTILE) return;
    var mm = TACTILE.A4;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.round(595 * dpr), h = Math.round(842 * dpr);
    var box = $('tactile-extra-pages');
    if (box) box.innerHTML = '';
    for (var p = 0; p < TAC.pages.length; p++) {
      var target = cv;
      if (p > 0) {
        if (!box) break;
        var holder = document.createElement('div');
        holder.className = 'tactile-page';
        target = document.createElement('canvas');
        target.width = 595; target.height = 842;
        target.setAttribute('aria-hidden', 'true');
        holder.appendChild(target);
        box.appendChild(holder);
      }
      target.width = w; target.height = h;
      var ctx = target.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1b1a26';
      var sx = w / (mm.w * TAC_PT), sy = h / (mm.h * TAC_PT);
      var rad = (mm.dot / 2) * TAC_PT * Math.min(sx, sy);
      var spots = TACTILE.places(TAC.pages[p]);
      for (var i = 0; i < spots.length; i++) {
        ctx.beginPath();
        ctx.arc(spots[i].x * TAC_PT * sx, h - spots[i].y * TAC_PT * sy, rad, 0, 6.283185307);
        ctx.fill();
      }
    }
    tacPreparePrint();
  }

  /* The print image is made now, while he is still reading the preview, and not when he presses
     Print: iOS Safari only opens its print dialog when window.print() runs straight from the
     press, so the press itself must do nothing but hand over a picture that is already there. */
  function tacPreparePrint() {
    var cv = $('tactile-canvas'), img = $('print-tactile-img');
    if (!cv || !img) return;
    try {
      TAC.printUrl = cv.toDataURL('image/png');
      img.src = TAC.printUrl;
      /* every page goes to the printer, one after another */
      var host = img.parentNode;
      var old = host.querySelectorAll('img.print-more');
      for (var o = 0; o < old.length; o++) host.removeChild(old[o]);
      var cvs = [cv];
      var box = $('tactile-extra-pages');
      if (box) {
        var more = box.querySelectorAll('canvas');
        for (var m = 0; m < more.length; m++) cvs.push(more[m]);
      }
      for (var p = 1; p < cvs.length; p++) {
        var extra = document.createElement('img');
        extra.className = 'print-more';
        extra.alt = '';
        extra.src = cvs[p].toDataURL('image/png');
        host.appendChild(extra);
      }
    } catch (e) {
      TAC.printUrl = '';
    }
  }

  function tacBuild(fresh) {
    if (!TAC.items.length) return;
    if (!window.TACTILE) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    var base = {
      pitch: parseFloat((($('tactile-pitch') || {}).value) || '1.6'),
      detail: (($('tactile-detail') || {}).value) || 'medium',
      thickness: (($('tactile-thickness') || {}).value) || 'medium'
    };
    var lab = tacLabelSpots();
    TAC.model = [];
    var mm = TACTILE.A4;
    var n = TAC.items.length;
    var want = tacSizeMm();

    /* how many pictures a page takes is worked out from the size he chose, the labels and the
       room left after the margins, so nothing has to be refused for want of space */
    var area = {
      x: mm.edge,
      y: mm.edge,
      w: mm.w - mm.edge * 2,
      h: mm.h - mm.edge * 2 - lab.height
    };

    /* every picture is measured once, at the size he chose, before anything is placed */
    var blocks = [];
    var anyLabelCut = false;
    var totalCleanShapes = 0, cleanedAny = false, cleanedEmpty = false;
    for (var b1 = 0; b1 < n; b1++) {
      var itB = TAC.items[b1];
      var picLab = tacPicLabelSpots(itB.label, area.w);
      if (picLab.cut) anyLabelCut = true;
      var capB = itB.cap ? itB.cap : (want || area.w);
      /* a photograph is turned into lines before it is measured, at the level he chose */
      var srcG = itB.gray, srcW = itB.w, srcH = itB.h;
      var level = $('tactile-clean') ? String($('tactile-clean').value || 'off') : 'off';
      if (itB.look && itB.look.photo && level !== 'off' && TACTILE.clean) {
        var cleaned = TACTILE.clean(itB.gray, itB.w, itB.h, { level: level });
        if (cleaned && cleaned.gray) {
          srcG = cleaned.gray; srcW = cleaned.w; srcH = cleaned.h;
          totalCleanShapes += cleaned.shapes;
          cleanedAny = true;
          if (!cleaned.shapes) cleanedEmpty = true;
        }
      }
      var optsB = {
        pitch: base.pitch, detail: base.detail, thickness: base.thickness,
        colour: itB.colour, maxMm: Math.min(capB, area.w)
      };
      var outB = null;
      try { outB = TACTILE.page(srcG, srcW, srcH, optsB); } catch (e) { outB = null; }
      if (!outB) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
      if (!outB.ok) {
        TAC.out = null; TAC.pages = []; TAC.bytes = null;
        if ($('tactile-result')) $('tactile-result').hidden = true;
        tacRefuse(outB.reason === 'photo' ? S('tactileRefusedPhoto')
          : outB.reason === 'detail' ? S('tactileRefusedDetail') : S('tactileRefusedEmpty'));
        return;
      }
      var blkB = TACTILE.block(outB);
      blocks.push({
        out: outB, blk: blkB, lab: picLab, item: itB,
        w: Math.max(blkB.w, picLab.width || 0),
        h: blkB.h + (picLab.height || 0)
      });
    }

    function apart(a, b, gap) {
      gap = gap || 0;
      return a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x ||
             a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;
    }
    function free(page, r, gap) {
      for (var i = 0; i < page.rects.length; i++) {
        if (!apart(page.rects[i], r, gap || 2)) return false;
      }
      return true;
    }
    function spotIn(rects, bl) {
      var step = 2;
      for (var y = area.y + area.h - bl.h; y >= area.y; y -= step) {
        for (var x = area.x; x <= area.x + area.w - bl.w; x += step) {
          var r = { x: x, y: y, w: bl.w, h: bl.h };
          var ok = true;
          for (var i = 0; i < rects.length; i++) {
            if (!apart(rects[i], r, 2)) { ok = false; break; }
          }
          if (ok) return r;
        }
      }
      return null;
    }
    function spot(page, bl) {
      var step = 2;
      for (var y = area.y + area.h - bl.h; y >= area.y; y -= step) {
        for (var x = area.x; x <= area.x + area.w - bl.w; x += step) {
          var r = { x: x, y: y, w: bl.w, h: bl.h };
          if (free(page, r, 2)) return r;
        }
      }
      return null;
    }
    function pinned(key, bl) {
      var ah = key === 'left' || key === 'topLeft' || key === 'bottomLeft' ? 'left'
        : key === 'right' || key === 'topRight' || key === 'bottomRight' ? 'right' : 'centre';
      var av = key === 'top' || key === 'topLeft' || key === 'topRight' ? 'top'
        : key === 'bottom' || key === 'bottomLeft' || key === 'bottomRight' ? 'bottom' : 'centre';
      return {
        x: ah === 'left' ? area.x : ah === 'right' ? area.x + area.w - bl.w : area.x + (area.w - bl.w) / 2,
        y: av === 'top' ? area.y + area.h - bl.h : av === 'bottom' ? area.y : area.y + (area.h - bl.h) / 2,
        w: bl.w, h: bl.h
      };
    }

    var pages = [{ rects: [], placed: [], keys: {} }];
    for (var pi = 0; pi < n; pi++) {
      var bl = blocks[pi];
      var key = bl.item.pos && bl.item.pos !== 'auto' ? bl.item.pos : '';
      var page = pages.length - 1;
      var placedOk = false;
      if (key) {
        /* a named place keeps the picture at that edge or corner of its page */
        for (var pp = page; pp < pages.length + 1 && !placedOk; pp++) {
          if (pp >= pages.length) pages.push({ rects: [], placed: [], keys: {} });
          var pgP = pages[pp];
          if (pgP.keys[key]) continue;
          var rP = pinned(key, bl);
          if (!free(pgP, rP, 2)) continue;
          pgP.keys[key] = true;
          pgP.rects.push(rP);
          pgP.placed.push({ bl: bl, rect: rP, key: key });
          placedOk = true;
        }
        if (!placedOk) {
          TAC.out = null; TAC.pages = []; TAC.bytes = null;
          if ($('tactile-result')) $('tactile-result').hidden = true;
          tacRefuse(S('tacPosTaken'));
          return;
        }
      } else {
        for (var pa = page; pa < pages.length + 2 && !placedOk; pa++) {
          if (pa >= pages.length) pages.push({ rects: [], placed: [], keys: {} });
          var rA = spot(pages[pa], bl);
          if (!rA) continue;
          pages[pa].rects.push(rA);
          pages[pa].placed.push({ bl: bl, rect: rA, key: '' });
          placedOk = true;
        }
        if (!placedOk) {
          TAC.out = null; TAC.pages = []; TAC.bytes = null;
          if ($('tactile-result')) $('tactile-result').hidden = true;
          tacRefuse(S('tacPosTaken'));
          return;
        }
      }
    }

    /* how much room is left on the page he is on, in pictures of the size he last used */
    var lastRects = pages[pages.length - 1].rects;
    var unit = blocks[blocks.length - 1];
    var more = 0;
    var probe = lastRects.slice();
    for (var e = 0; e < 9; e++) {
      var rE = spotIn(probe, unit);
      if (!rE) break;
      probe.push(rE);
      more++;
    }
    TAC.more = more;
    TAC.pageCount = pages.length;

    /* the dots, page by page: each picture at its place, its own label above it */
    var pageOuts = [];
    var totalShapes = 0, totalRemoved = 0, widest = 0, tallest = 0, anyFitted = false;
    for (var q2 = 0; q2 < pages.length; q2++) {
      var pgO = pages[q2];
      var spots = q2 === 0 ? lab.spots.slice() : [];
      var placed = [];
      for (var qi = 0; qi < pgO.placed.length; qi++) {
        var pl = pgO.placed[qi];
        var blk = pl.bl.blk, r = pl.rect;
        var itN = pl.bl.item;
        if (itN.dx || itN.dy) {
          var moved = { x: r.x + (itN.dx || 0), y: r.y + (itN.dy || 0), w: r.w, h: r.h };
          var fits = moved.x >= area.x - 0.01 && moved.y >= area.y - 0.01 &&
                     moved.x + moved.w <= area.x + area.w + 0.01 &&
                     moved.y + moved.h <= area.y + area.h + 0.01;
          if (fits) {
            for (var ri = 0; ri < pgO.rects.length; ri++) {
              if (pgO.rects[ri] === r) continue;
              if (!apart(pgO.rects[ri], moved, 2)) { fits = false; break; }
            }
          }
          if (fits) r = moved;
          else if (!TAC.note) TAC.note = S('tacNoRoom');
        }
        var dx = r.x + (r.w - blk.w) / 2;
        var dy = r.y;
        for (var s2 = 0; s2 < blk.spots.length; s2++) {
          spots.push({ x: blk.spots[s2].x + dx, y: blk.spots[s2].y + dy });
        }
        if (pl.bl.lab.height) {
          var labX = dx + (blk.w - (pl.bl.lab.width || 0)) / 2;
          for (var s3 = 0; s3 < pl.bl.lab.spots.length; s3++) {
            spots.push({ x: pl.bl.lab.spots[s3].x + labX, y: dy + blk.h + pl.bl.lab.height - pl.bl.lab.spots[s3].y });
          }
        }
        totalShapes += pl.bl.out.shapes;
        totalRemoved += pl.bl.out.removed;
        if (blk.w > widest) widest = blk.w;
        if (blk.h > tallest) tallest = blk.h;
        if (pl.bl.out.scale < 0.999) anyFitted = true;
        placed.push({
          w: blk.w, h: blk.h,
          pos: pl.key ? tacPosWord(pl.key) : '',
          label: String(pl.bl.item.label || '').trim(),
          cut: !!(pl.bl.lab && pl.bl.lab.cut),
          picBox: { x: dx, y: dy, w: blk.w, h: blk.h },
          labBox: pl.bl.lab.height ? {
            x: dx + (blk.w - (pl.bl.lab.width || 0)) / 2,
            y: dy + blk.h + LABEL_GAP_MM,
            w: pl.bl.lab.width || 0,
            h: pl.bl.lab.height - LABEL_GAP_MM
          } : null
        });
      }
      /* the page as a list of elements: the same model the check, the editor and the
         catalogue will all read */
      for (var mi = 0; mi < placed.length; mi++) {
        TAC.model.push({
          page: q2 + 1,
          kind: 'image',
          x: Math.round(placed[mi].picBox.x * 10) / 10,
          y: Math.round(placed[mi].picBox.y * 10) / 10,
          w: Math.round(placed[mi].picBox.w * 10) / 10,
          h: Math.round(placed[mi].picBox.h * 10) / 10,
          texture: 'picture',
          place: placed[mi].pos || '',
          label: placed[mi].label || '',
          labelBox: placed[mi].labBox ? {
            x: Math.round(placed[mi].labBox.x * 10) / 10,
            y: Math.round(placed[mi].labBox.y * 10) / 10,
            w: Math.round(placed[mi].labBox.w * 10) / 10,
            h: Math.round(placed[mi].labBox.h * 10) / 10
          } : null
        });
      }
      pageOuts.push({
        ok: true,
        pageLabelBox: (q2 === 0 && lab.height) ? {
          x: mm.edge, y: mm.h - mm.edge - lab.height, w: mm.w - mm.edge * 2, h: lab.height
        } : null,
        pitch: base.pitch,
        cols: 0, rows: 0,
        grid: new Uint8Array(0),
        extra: spots,
        shapes: 0, removed: 0,
        wmm: widest, hmm: tallest,
        scale: anyFitted ? 0.5 : 1,
        placed: placed,
        labelsCut: anyLabelCut,
        topReserve: 0
      });
    }
    pageOuts.forEach(function (po) {
      po.shapes = totalShapes; po.removed = totalRemoved;
      po.wmm = widest; po.hmm = tallest;
    });
    TAC.pages = pageOuts;
    TAC.out = pageOuts[0];
    TAC.bytes = TACTILE.pdf(pageOuts, 'Braille Setu tactile page');
    if (!TAC.bytes) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    tacClear();
    if ($('tactile-result')) $('tactile-result').hidden = false;
    tacRender();
    tacDraw();
    var note = TAC.note || '';
    TAC.note = '';
    var capWords = tacCapacity();
    var checkWords = '';
    TAC.pageOuts = pageOuts;
    try { checkWords = tacCheckWords(pageOuts); } catch (e) { checkWords = ''; }
    if ($('tactile-check')) {
      $('tactile-check').hidden = !checkWords;
      $('tactile-check').textContent = checkWords;
    }
    if (cleanedAny && TAC.items.length && TAC.items[0].look && TAC.items[0].look.photo) {
      note = (note ? note + ' ' : '') + S('cleanWasPhoto');
    }
    if (cleanedEmpty) note = (note ? note + ' ' : '') + S('cleanNothing');
    else if (cleanedAny) {
      note = (note ? note + ' ' : '') + (totalCleanShapes === 1
        ? S('cleanShapesOne') : S('cleanShapes', { n: totalCleanShapes }));
      if (totalCleanShapes > 8) note += ' ' + S('cleanHard');
    }
    if ($('tactile-capacity')) {
      $('tactile-capacity').hidden = false;
      $('tactile-capacity').textContent = capWords;
    }
    tacStatus((note ? note + ' ' : '') + S('tactileReady') + ' ' + tacWords(pageOuts) + ' ' + capWords +
      (checkWords ? ' ' + checkWords : ''), 'good');
    applyPrintAvailability();
    if (fresh && $('tactile-preview-head')) {
      try { $('tactile-preview-head').focus(); } catch (e) {}
    }
  }

  /* A book from a Word file: its text and its pictures in the order they come, on pages that
     hold whole pictures, never one cut in two, and text above and below each picture. */
  var BOOK_LINE_MM = 10, BOOK_GAP_MM = 6;
  var LABEL_GAP_MM = 7;          /* a braille label sits 7-10 mm from its picture on an Everest */
  var MIN_ELEMENT_MM = 6;        /* nothing smaller can be told apart by a finger */
  var MIN_GAP_MM = 3;            /* two different things stay this far apart */
  var MIN_LABEL_GAP_MM = 7, MAX_LABEL_GAP_MM = 10;

  function tacBookLines(text, perLine) {
    var out = [];
    if (!window.MixedBraille) return out;
    var lines = [];
    try {
      var r = window.MixedBraille.translate(text, { grade: 'g1', lang: 'auto' });
      lines = (r && r.lines) ? r.lines : [];
    } catch (e) { lines = []; }
    for (var i = 0; i < lines.length; i++) {
      var cells = (lines[i] || []).slice();
      while (cells.length > perLine) { out.push(cells.slice(0, perLine)); cells = cells.slice(perLine); }
      out.push(cells);
    }
    return out;
  }

  function tacLineDots(cells, leftX, topY) {
    var spots = [];
    for (var c = 0; c < cells.length; c++) {
      var dots = cells[c];
      if (!dots || dots === '0') continue;
      for (var d = 0; d < dots.length; d++) {
        var n = parseInt(dots[d], 10);
        if (!n || n > 6) continue;
        var col = (n - 1) % 2, row = Math.floor((n - 1) / 2);
        spots.push({
          x: leftX + c * BRAILLE_CELL_MM + col * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2,
          y: topY - (row * BRAILLE_DOT_MM + BRAILLE_DOT_MM / 2)
        });
      }
    }
    return spots;
  }

  async function tacBuildBook(blocks) {
    if (!window.TACTILE) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    TAC.model = [];
    var mm = TACTILE.A4;
    var base = {
      pitch: parseFloat((($('tactile-pitch') || {}).value) || '1.6'),
      detail: (($('tactile-detail') || {}).value) || 'medium',
      thickness: (($('tactile-thickness') || {}).value) || 'medium'
    };
    var want = tacSizeMm() || 150;
    var area = { x: mm.edge, y: mm.edge, w: mm.w - mm.edge * 2, h: mm.h - mm.edge * 2 };
    var topY = area.y + area.h;
    var perLine = Math.max(1, Math.floor(area.w / BRAILLE_CELL_MM));

    var pages = [];
    var wideTables = 0;
    function newPage() {
      pages.push({ spots: [], used: 0, lines: 0, pictures: 0, placed: [] });
    }
    newPage();
    var cur = function () { return pages[pages.length - 1]; };

    for (var b = 0; b < blocks.length; b++) {
      var blk = blocks[b];
      if (blk.type === 'text') {
        var lines = tacBookLines(blk.text, perLine);
        /* a heading is set apart: a blank line above it and below it, and level 1 in the middle
           of the line, the way a braille book sets a heading */
        if (blk.heading && cur().used > 0) cur().used += BOOK_LINE_MM;
        for (var L = 0; L < lines.length; L++) {
          if (cur().used + BOOK_LINE_MM > area.h) newPage();
          var page = cur();
          var hx = area.x;
          if (blk.heading && blk.heading <= 1 && lines[L].length && lines[L].length < perLine) {
            hx = area.x + Math.max(0, Math.floor((perLine - lines[L].length) / 2)) * BRAILLE_CELL_MM;
          }
          var dots = tacLineDots(lines[L], hx, topY - page.used - BOOK_LINE_MM + BOOK_LINE_MM);
          for (var d = 0; d < dots.length; d++) page.spots.push(dots[d]);
          if (!page.textBox) {
            page.textBox = { x: area.x, y: topY - page.used - BOOK_LINE_MM, w: area.w, h: 0, page: pages.length };
          }
          page.textBox.h = (topY - page.used - BOOK_LINE_MM) - page.textBox.y + BOOK_LINE_MM;
          page.used += BOOK_LINE_MM;
          page.lines++;
        }
        if (blk.heading) cur().used += BOOK_LINE_MM;
        continue;
      }
      /* A table inside the document, set as a braille table where it stands. The columns are
         padded in cells, so they line up on the paper; the table starts a page of its own
         rather than break across two when it fits on one, and a blank line above and below
         keeps it from being read as part of the sentence around it. */
      if (blk.type === 'table') {
        var tbl = null;
        try {
          tbl = window.Table ? window.Table.build(blk.rows, {
            cols: perLine,
            translate: function (text) { return tacBookLines(text, 40)[0] || []; }
          }) : null;
        } catch (e) { tbl = null; }
        if (!tbl || !tbl.blocks.length) continue;
        if (tbl.tooWide) {
          /* a table wider than the page cannot be lined up, so it is read as lines and said
             out loud as such rather than printed running off the paper */
          wideTables++;
          for (var wr = 0; wr < blk.rows.length; wr++) {
            var rowLines = tacBookLines(blk.rows[wr].join(' | '), perLine);
            for (var wl = 0; wl < rowLines.length; wl++) {
              if (cur().used + BOOK_LINE_MM > area.h) newPage();
              var wp = cur();
              var wd = tacLineDots(rowLines[wl], area.x, topY - wp.used);
              for (var wq = 0; wq < wd.length; wq++) wp.spots.push(wd[wq]);
              wp.used += BOOK_LINE_MM;
              wp.lines++;
            }
          }
          continue;
        }
        var need = tbl.blocks.length * BOOK_LINE_MM;
        if (cur().used > 0 && cur().used + need + BOOK_LINE_MM > area.h && need + BOOK_LINE_MM <= area.h) newPage();
        if (cur().used > 0) cur().used += BOOK_LINE_MM;
        for (var tb = 0; tb < tbl.blocks.length; tb++) {
          if (cur().used + BOOK_LINE_MM > area.h) newPage();
          var tpg = cur();
          var tdots = tacLineDots(tbl.blocks[tb], area.x, topY - tpg.used);
          for (var td = 0; td < tdots.length; td++) tpg.spots.push(tdots[td]);
          if (!tpg.textBox) {
            tpg.textBox = { x: area.x, y: topY - tpg.used - BOOK_LINE_MM, w: area.w, h: 0, page: pages.length };
          }
          tpg.textBox.h = (topY - tpg.used - BOOK_LINE_MM) - tpg.textBox.y + BOOK_LINE_MM;
          tpg.used += BOOK_LINE_MM;
          tpg.lines++;
        }
        cur().used += BOOK_LINE_MM;
        continue;
      }
      if (blk.type === 'image') {
        var url = URL.createObjectURL(new Blob([blk.bytes], { type: blk.mime || 'image/png' }));
        var img = new Image();
        var okImg = await new Promise(function (res) {
          img.onload = function () { res(true); };
          img.onerror = function () { res(false); };
          img.src = url;
        });
        try { URL.revokeObjectURL(url); } catch (e) {}
        if (!okImg) continue;
        var ow = img.naturalWidth || img.width, oh = img.naturalHeight || img.height;
        var k = Math.min(1, 1200 / Math.max(ow, oh));
        var cw = Math.max(1, Math.round(ow * k)), ch = Math.max(1, Math.round(oh * k));
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, cw, ch);
        cx.drawImage(img, 0, 0, cw, ch);
        var data;
        try { data = cx.getImageData(0, 0, cw, ch).data; } catch (e) { continue; }
        var gray = new Uint8Array(cw * ch), sat = 0;
        for (var i = 0, p = 0; i < gray.length; i++, p += 4) {
          gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000 | 0;
        }
        var opts = { pitch: base.pitch, detail: base.detail, thickness: base.thickness, maxMm: Math.min(want, area.w) };
        var out = null;
        try { out = TACTILE.page(gray, cw, ch, opts); } catch (e) { out = null; }
        if (!out || !out.ok) continue;
        var pb = TACTILE.block(out);
        var labSpots = tacPicLabelSpots(blk.label || '', area.w);
        var need = pb.h + BOOK_GAP_MM + (labSpots.height || 0);
        /* a picture taller than the page is made smaller, not run off the paper */
        if (need > area.h && pb.h > area.h - (labSpots.height || 0) - BOOK_GAP_MM) {
          var room = area.h - (labSpots.height || 0) - BOOK_GAP_MM;
          var smaller = Math.max(30, Math.floor((opts.maxMm || 150) * room / pb.h));
          var out2 = null;
          try {
            out2 = TACTILE.page(gray, cw, ch, {
              pitch: base.pitch, detail: base.detail, thickness: base.thickness, maxMm: smaller
            });
          } catch (e) { out2 = null; }
          if (out2 && out2.ok) {
            var pb2 = TACTILE.block(out2);
            if (pb2.h < pb.h) { pb = pb2; need = pb.h + BOOK_GAP_MM + (labSpots.height || 0); }
          }
        }
        if (cur().used + need > area.h && cur().used > 0) newPage();
        var pg = cur();
        var left = area.x + (area.w - pb.w) / 2;
        var bottom = topY - pg.used - need + labSpots.height;
        if (labSpots.height) {
          var labX2 = left + (pb.w - (labSpots.width || 0)) / 2;
          for (var s3 = 0; s3 < labSpots.spots.length; s3++) {
            pg.spots.push({ x: labSpots.spots[s3].x + labX2, y: bottom + pb.h + labSpots.height - labSpots.spots[s3].y });
          }
        }
        for (var s2 = 0; s2 < pb.spots.length; s2++) {
          pg.spots.push({ x: pb.spots[s2].x + left, y: pb.spots[s2].y + bottom });
        }
        pg.used += need;
        pg.pictures++;
        pg.placed.push({ w: pb.w, h: pb.h, pos: '', label: String(blk.label || ''), cut: !!labSpots.cut });
        TAC.model.push({
          page: pages.length,
          kind: 'image',
          x: Math.round(left * 10) / 10,
          y: Math.round(bottom * 10) / 10,
          w: Math.round(pb.w * 10) / 10,
          h: Math.round(pb.h * 10) / 10,
          texture: 'picture',
          place: '',
          label: String(blk.label || ''),
          labelBox: labSpots.height ? {
            x: Math.round((left + (pb.w - (labSpots.width || 0)) / 2) * 10) / 10,
            y: Math.round((bottom + pb.h + LABEL_GAP_MM) * 10) / 10,
            w: Math.round((labSpots.width || 0) * 10) / 10,
            h: Math.round((labSpots.height - LABEL_GAP_MM) * 10) / 10
          } : null
        });
      }
    }

    for (var tq = 0; tq < pages.length; tq++) {
      if (pages[tq].textBox) {
        TAC.model.push({
          page: tq + 1,
          kind: 'text',
          x: Math.round(pages[tq].textBox.x * 10) / 10,
          y: Math.round(pages[tq].textBox.y * 10) / 10,
          w: Math.round(pages[tq].textBox.w * 10) / 10,
          h: Math.round(pages[tq].textBox.h * 10) / 10,
          texture: 'braille text',
          place: '',
          label: ''
        });
      }
    }
    var pageOuts = [];
    for (var q = 0; q < pages.length; q++) {
      pageOuts.push({
        ok: true, pitch: base.pitch, cols: 0, rows: 0, grid: new Uint8Array(0),
        extra: pages[q].spots, shapes: 0, removed: 0,
        wmm: 0, hmm: 0, scale: 1, placed: pages[q].placed,
        labelsCut: false, topReserve: 0,
        bookLines: pages[q].lines, bookPictures: pages[q].pictures
      });
    }
    TAC.pages = pageOuts;
    TAC.out = pageOuts[0];
    TAC.items = [];
    TAC.book = true;
    TAC.pageCount = pageOuts.length;
    var last = pages[pages.length - 1];
    TAC.more = Math.max(0, Math.floor((area.h - last.used) / BOOK_LINE_MM));
    TAC.bytes = TACTILE.pdf(pageOuts, 'Braille Setu book');
    if (!TAC.bytes) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    if ($('tactile-result')) $('tactile-result').hidden = false;
    tacRender();
    tacDraw();
    var words = tacBookWords(pageOuts);
    var cap = tacBookRoom();
    if ($('tactile-capacity')) {
      $('tactile-capacity').hidden = false;
      $('tactile-capacity').textContent = cap;
    }
    tacStatus(S('tactileReady') + ' ' + words + ' ' + cap +
      (wideTables ? ' ' + S('docTableWide', { n: wideTables }) : ''), 'good');
    applyPrintAvailability();
  }

  /* One page of a model - a maths template or a picture from the shelf - drawn, checked and
     put on screen the same way, so the two cannot drift apart. */
  /* The builder on the drawings page makes the same kind of page as the presets, so it hands
     its result to the same preview, checks and actions. Nothing else is shared. */
  window.BuiltPage = function (built, done) { showModelPage(built, done); };
  window.BuildTranslate = function (text) { return tacBookLines(String(text || ''), 40)[0] || []; };

  function showModelPage(built, announce) {
    var page = {
      ok: true, pitch: 1.6, cols: 0, rows: 0, grid: new Uint8Array(0),
      extra: built.spots, shapes: 0, removed: 0, wmm: 0, hmm: 0, scale: 1,
      placed: [], labelsCut: false, topReserve: 0, pageLabelBox: null,
      modelOnly: true, mathEls: built.els, regions: !!built.regions
    };
    TAC.pages = [page];
    TAC.out = page;
    TAC.items = [];
    TAC.book = true;
    TAC.math = true;
    TAC.model = [];
    TAC.pageCount = 1;
    TAC.more = 0;
    TAC.bytes = TACTILE.pdf([page], 'Braille Setu');
    if (!TAC.bytes) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    if ($('tactile-result')) $('tactile-result').hidden = false;
    tacRender();
    tacDraw();
    var check = '';
    TAC.pageOuts = [page];
    try { check = tacCheckWords([page]); } catch (e) { check = ''; }
    if ($('tactile-check')) { $('tactile-check').hidden = !check; $('tactile-check').textContent = check; }
    if (typeof announce === 'function') announce(check);
    /* the page lands on the result, the way Translate does: a reader who pressed Make page
       should not have to go looking for what it made */
    if ($('tactile-preview-head')) $('tactile-preview-head').focus();
  }

  /* ---------- maths templates ---------- */
  /* The builder itself lives in js/tactilemath.js, a module with no page in it, so the app can
     load the very same file. Here it is only wired to the page. */
  /* A chart made from a sheet: the file is read here, a column is picked, and the numbers,
     the names, the title and the summary all come from it. Nothing is typed by hand.
     A sheet that already holds a chart is read from the chart itself: its type, its title, its
     categories and its numbers, so the chart the sighted reader sees is the chart drawn here. */
  var MATH = { rows: [], headers: [], col: -1, labelCol: -1, values: [], labels: [],
               summary: [], title: '', charts: [], chart: -1 };

  function mathRound(n) { return Math.round(n * 100) / 100; }

  function mathSummary(kind) {
    var values = MATH.values, names = MATH.labels;
    if (!values.length) return [];
    var total = 0, max = values[0], min = values[0], maxAt = 0, minAt = 0;
    for (var k = 0; k < values.length; k++) {
      total += values[k];
      if (values[k] > max) { max = values[k]; maxAt = k; }
      if (values[k] < min) { min = values[k]; minAt = k; }
    }
    var lines = [];
    lines.push(S('mathSum', { total: mathRound(total) }));
    lines.push(S('mathMax', { value: mathRound(max), name: names[maxAt] || mathRound(max) }));
    lines.push(S('mathMin', { value: mathRound(min), name: names[minAt] || mathRound(min) }));
    lines.push(S('mathRows', { n: values.length }));
    if (kind === 'pie' || kind === 'doughnut') {
      var shares = [];
      for (var j = 0; j < values.length; j++) {
        var pct = total ? Math.round(values[j] / total * 1000) / 10 : 0;
        shares.push((names[j] || mathRound(values[j])) + ' ' + pct + '%');
      }
      lines.push(S('mathShare', { list: shares.join(', ') }));
    }
    return lines;
  }

  function mathShowSummary(kind) {
    MATH.summary = mathSummary(kind);
    var line = $('math-summary');
    if (line) {
      line.hidden = !MATH.summary.length;
      line.textContent = MATH.summary.join(' · ');
    }
  }

  /* the column a chart is most likely to be made of: the first one with numbers in it */
  function mathNumericColumn() {
    for (var c = 0; c < MATH.headers.length; c++) {
      var n = 0;
      for (var r = 0; r < MATH.rows.length; r++) if (!isNaN(parseFloat(MATH.rows[r][c]))) n++;
      if (n >= 2) return c;
    }
    return -1;
  }

  function mathFillColumns() {
    var col = $('math-col'), lab = $('math-labelcol');
    if (!col) return;
    col.innerHTML = '';
    if (lab) lab.innerHTML = '';
    var none = document.createElement('option');
    none.value = '-1';
    none.textContent = S('mathNoLabelColumn');
    if (lab) lab.appendChild(none);
    for (var i = 0; i < MATH.headers.length; i++) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = MATH.headers[i] || ('#' + (i + 1));
      col.appendChild(o);
      if (lab) lab.appendChild(o.cloneNode(true));
    }
    if ($('math-col-row')) $('math-col-row').hidden = !MATH.headers.length;
    if ($('math-label-row')) $('math-label-row').hidden = !MATH.headers.length;
  }

  function mathUseSheet() {
    var col = $('math-col') ? parseInt($('math-col').value, 10) : -1;
    var lab = $('math-labelcol') ? parseInt($('math-labelcol').value, 10) : -1;
    MATH.col = isFinite(col) ? col : -1;
    MATH.labelCol = isFinite(lab) ? lab : -1;
    MATH.chart = -1;
    if (MATH.col < 0) return;
    var values = [], names = [];
    for (var i = 0; i < MATH.rows.length; i++) {
      var v = parseFloat(MATH.rows[i][MATH.col]);
      if (isNaN(v)) continue;
      values.push(v);
      if (MATH.labelCol >= 0) names.push(String(MATH.rows[i][MATH.labelCol] || ''));
    }
    MATH.values = values;
    MATH.labels = names;
    MATH.title = MATH.headers[MATH.col] || '';
    if ($('math-values')) $('math-values').value = values.join(', ');
    if ($('math-labels')) $('math-labels').value = names.join(', ');
    mathShowSummary($('math-kind') ? $('math-kind').value : 'bars');
  }

  var MATH_KIND = { barChart: 'bars', pieChart: 'pie', doughnutChart: 'pie',
                    lineChart: 'axes', areaChart: 'bars', scatterChart: 'axes' };

  function mathUseChart(index) {
    var c = MATH.charts[index];
    if (!c) return;
    MATH.chart = index;
    MATH.values = c.values.slice();
    MATH.labels = (c.categories || []).slice();
    MATH.title = c.title || '';
    if ($('math-kind') && MATH_KIND[c.kind]) $('math-kind').value = MATH_KIND[c.kind];
    if ($('math-values')) $('math-values').value = MATH.values.join(', ');
    if ($('math-labels')) $('math-labels').value = MATH.labels.join(', ');
    mathShowSummary($('math-kind') ? $('math-kind').value : 'bars');
  }

  function mathFillCharts() {
    var sel = $('math-chart');
    if (!sel) return;
    sel.innerHTML = '';
    for (var i = 0; i < MATH.charts.length; i++) {
      var c = MATH.charts[i];
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = c.title + (c.ok ? '' : ' (' + S('mathChartUnreadable') + ')');
      sel.appendChild(o);
    }
    if ($('math-chart-row')) $('math-chart-row').hidden = !MATH.charts.length;
  }

  function mathReadSheet(file) {
    if (!file) return;
    var name = String(file.name || '');
    var ext = (name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
    mathStatus(S('tactileWorking'), 'good');
    MATH.charts = [];
    MATH.chart = -1;
    MATH.values = [];
    MATH.labels = [];
    function take(rows) {
      rows = (rows || []).filter(function (r) { return r && r.length && r.join('').trim(); });
      if (!rows.length) { mathStatus(S('tableEmpty'), 'bad'); return; }
      MATH.rows = rows.slice(1);
      MATH.headers = rows[0].map(function (h) { return String(h || '').trim(); });
      mathFillColumns();
      var auto = mathNumericColumn();
      if ($('math-col') && auto >= 0) $('math-col').value = String(auto);
      if ($('math-labelcol') && MATH.headers.length > 1) {
        for (var c = 0; c < MATH.headers.length; c++) {
          if (c === auto) continue;
          var text = 0;
          for (var r = 0; r < MATH.rows.length; r++) if (String(MATH.rows[r][c] || '').trim() && isNaN(parseFloat(MATH.rows[r][c]))) text++;
          if (text >= 2) { $('math-labelcol').value = String(c); break; }
        }
      }
      mathUseSheet();
      mathFillCharts();
      if (MATH.charts.length && MATH.charts[0].ok) mathUseChart(0);
      mathStatus(S('mathSheet', { name: name, n: MATH.rows.length,
        col: MATH.chart >= 0 ? MATH.charts[MATH.chart].title : MATH.title }), 'good');
    }
    function withCharts(rows) {
      if (!((ext === 'xlsx' || ext === 'xlsm') && window.Xlsx && window.Xlsx.charts)) { take(rows); return; }
      window.Xlsx.charts(file).then(function (list) {
        MATH.charts = list || [];
        take(rows);
      }).catch(function () { MATH.charts = []; take(rows); });
    }
    if ((ext === 'xlsx' || ext === 'xlsm') && window.Xlsx) {
      window.Xlsx.extract(file).then(withCharts).catch(function () { mathStatus(S('tactileBadType'), 'bad'); });
      return;
    }
    if (ext === 'csv' || /^text\//.test(file.type || '')) {
      file.text().then(function (text) {
        var rows = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); })
          .map(function (l) { return l.split(/[,\t]/); });
        withCharts(rows);
      }).catch(function () { mathStatus(S('tactileBadType'), 'bad'); });
      return;
    }
    mathStatus(S('tactileBadType'), 'bad');
  }

  function mathMake() {
    if (!window.TACTILE) { tacStatus(S('tactileNoEngine'), 'bad'); return; }
    if (!window.TactileMath) { tacStatus(S('mathNoEngine'), 'bad'); return; }
    var kind = $('math-kind') ? $('math-kind').value : 'numberline';
    var raw = $('math-values') ? String($('math-values').value || '') : '';
    var names = $('math-labels') ? String($('math-labels').value || '').split(',') : [];
    var values = MATH.values.slice();
    if (!values.length) {
      var parts = raw.split(/[,;\s]+/);
      for (var i = 0; i < parts.length; i++) {
        var v = parseFloat(parts[i]);
        if (!isNaN(v)) values.push(v);
      }
    }
    for (var nm = 0; nm < names.length; nm++) names[nm] = String(names[nm] || '').trim();
    if (!values.length) { mathStatus(S('mathNoNumbers'), 'bad'); return; }
    if (MATH.values.length) mathShowSummary(kind);
    var built = TactileMath.build(kind, values, names, {
      a4: TACTILE.A4,
      title: MATH.values.length ? MATH.title : '',
      summary: MATH.summary,
      translate: function (text) { return tacBookLines(text, 40)[0] || []; }
    });
    showModelPage(built, function (check) {
      mathStatus(S('mathReady') + ' ' + check, 'good');
    });
  }

  function mathStatus(text, kind) {
    var el = $('math-status');
    if (el) el.textContent = text || '';
  }

  /* ---------- paper and emboss ---------- */
  /* The page says what is set, in words, and can print a test page: a border, one line of
     braille, the paper and the margins it was made for. A page that cannot be measured is a
     page that cannot be trusted before a real document goes on the paper. */
  var PAPER_KEY = { pagesize: 'bp.pagesize', topmargin: 'bp.topmargin', leftmargin: 'bp.leftmargin' };

  function paperPreset() {
    var id = null;
    try { id = localStorage.getItem(PAPER_KEY.pagesize); } catch (e) { id = null; }
    var list = CFG.pageSizes || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || null;
  }

  function paperWords() {
    var p = paperPreset();
    if (!p) return '';
    return document.documentElement.lang === 'hi' ? (p.hi || p.en) : (p.en || p.hi);
  }

  function storedNumber(key, fallback) {
    var v = null;
    try { v = localStorage.getItem(key); } catch (e) { v = null; }
    var n = parseInt(v, 10);
    return (n >= 0 && n <= 20) ? n : fallback;
  }

  function paperSay() {
    var el = $('paper-now');
    if (!el) return;
    var paper = paperWords();
    if (!paper) { el.textContent = ''; return; }
    el.textContent = S('paperNow', { paper: paper,
      top: storedNumber(PAPER_KEY.topmargin, 0), left: storedNumber(PAPER_KEY.leftmargin, 0) });
  }

  function testStatus(text, kind) {
    var el = $('test-status');
    if (el) el.textContent = text || '';
  }

  /* the test page itself: a border round the whole sheet, then the words that say what the
     page was made for, so the top margin and the left margin can be measured on the paper */
  function testPageSheet() {
    var cols = CFG.defaults.cols, rows = CFG.defaults.rows;
    var p = paperPreset();
    if (p && p.cols) { cols = p.cols; rows = p.rows || rows; }
    var brf = window.BRF || window.Brf || null;
    var full = brf && brf.charFor ? brf.charFor('123456') : '=';
    var blank = ' ';
    function pad(s) {
      while (s.length < cols - 2) s += blank;
      return full + s.slice(0, cols - 2) + full;
    }
    function say(text) {
      var cells = tacBookLines(String(text || ''), cols - 4)[0] || [];
      return pad(' ' + (brf && brf.lineText ? brf.lineText(cells) : ''));
    }
    var paper = paperWords();
    var top = storedNumber(PAPER_KEY.topmargin, 0), left = storedNumber(PAPER_KEY.leftmargin, 0);
    var body = [];
    body.push(say('Braille Setu test page'));
    body.push(say(paper));
    body.push(say('Top margin ' + top + ' mm'));
    body.push(say('Left margin ' + left + ' mm'));
    body.push(say('abcdefghij 1234567890'));
    var out = [];
    out.push(pad(''));
    for (var i = 0; i < body.length; i++) { out.push(body[i]); out.push(pad('')); }
    while (out.length < rows - 1) out.push(pad(''));
    out.push(new Array(cols + 1).join(full));
    return { text: out.join('\n'), cols: cols, rows: rows };
  }

  function printTestPage() {
    var tool = CFG.embossTool || {};
    var addr = embosserAddress();
    if (!addr) { testStatus(S('testPageNoAddr'), 'bad'); return; }
    if (!tool.url || typeof fetch !== 'function') { testStatus(S('printNoTool'), 'bad'); return; }
    var sheet = testPageSheet();
    testStatus(S('testPageBuilding'), 'good');
    var url = tool.url + '?name=' + encodeURIComponent('braille-setu-test.brf') + '&copies=1&addr=' + encodeURIComponent(addr);
    var bytes;
    try { bytes = new TextEncoder().encode(sheet.text); } catch (e) { testStatus(S('notSent'), 'bad'); return; }
    fetch(url, { method: 'POST', mode: 'cors', headers: { 'Content-Type': 'text/plain' }, body: bytes })
      .then(function (r) { return r.json(); })
      .then(function () { testStatus(S('testPageSent', { addr: addr }), 'good'); })
      .catch(function () { testStatus(S('notSent'), 'bad'); });
  }

  /* ---------- geometry ---------- */
  /* js/geometry.js draws at one millimetre to one millimetre, so the page can be measured
     with a ruler and a protractor. The scale is written on the page itself. */
  function geoStatus(text, kind) {
    var el = $('geo-status');
    if (el) el.textContent = text || '';
  }

  function geoMake() {
    if (!window.TACTILE) { geoStatus(S('tactileNoEngine'), 'bad'); return; }
    if (!window.Geometry) { geoStatus(S('geoNoEngine'), 'bad'); return; }
    var kind = $('geo-kind') ? $('geo-kind').value : 'triangle';
    var built = null;
    try {
      built = window.Geometry.build(kind, {
        a4: TACTILE.A4,
        a: $('geo-a') ? $('geo-a').value : 8,
        b: $('geo-a') ? $('geo-a').value : 8,
        degrees: $('geo-degrees') ? $('geo-degrees').value : 60,
        scaleText: S('geoScale'),
        translate: function (text) { return tacBookLines(text, 40)[0] || []; }
      });
    } catch (e) { built = null; }
    if (!built || !built.spots.length) { geoStatus(S('geoNoEngine'), 'bad'); return; }
    showModelPage(built, function (check) {
      geoStatus(S('geoReady') + (check ? ' ' + check : ''), 'good');
    });
  }

  /* ---------- a table from a CSV ---------- */
  /* js/table.js lines the columns up; here the file is read and the sheet is handed to the
     same Emboss and Download BRF buttons a book uses. */
  var TABLE = { rows: [], name: 'table' };

  function tableStatus(text, kind) {
    var el = $('table-status');
    if (el) el.textContent = text || '';
  }

  function tableRead(file, done) {
    if (!file) { done(); return; }
    var ext = (String(file.name || '').match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
    tableStatus(S('tactileWorking'), 'good');
    /* a sheet is a zip, not text: it is read cell by cell and lands in the same box, so a
       wrong cell is corrected here and the table is made again */
    if ((ext === 'xlsx' || ext === 'xlsm') && window.Xlsx) {
      window.Xlsx.extract(file).then(function (rows) {
        if (!rows || !rows.length) { tableStatus(S('tableEmpty'), 'bad'); done(); return; }
        if ($('table-text')) {
          $('table-text').value = rows.map(function (r) { return r.join('\t'); }).join('\n');
        }
        TABLE.rows = rows;
        TABLE.name = String(file.name || 'table').replace(/\.[^.]+$/, '');
        if ($('table-name')) $('table-name').textContent = file.name || '';
        tableMake();
        done();
      }).catch(function () { tableStatus(S('tactileBadType'), 'bad'); done(); });
      return;
    }
    file.text().then(function (text) {
      /* the file lands in the box he can edit, so a wrong row is corrected here and not by
         editing the file and uploading it again */
      if ($('table-text')) $('table-text').value = text;
      TABLE.rows = window.Table ? window.Table.parse(text, true) : [];
      TABLE.name = String(file.name || 'table').replace(/\.[^.]+$/, '');
      if ($('table-name')) $('table-name').textContent = file.name || '';
      if (!TABLE.rows.length) { tableStatus(S('tableEmpty'), 'bad'); done(); return; }
      tableMake();
      done();
    }).catch(function () { tableStatus(S('tactileBadType'), 'bad'); done(); });
  }

  /* The box on the page is the way in on a phone, where there is no file to upload and no Tab
     key: the rows are typed with commas, semicolons or pipes between the columns. */
  function tableFromBox() {
    var box = $('table-text');
    var text = box ? String(box.value || '') : '';
    if (!text.trim()) {
      if (TABLE.rows.length) { tableMake(); return; }
      tableStatus(S('tableEmpty'), 'bad');
      return;
    }
    TABLE.rows = window.Table ? window.Table.parse(text) : [];
    TABLE.name = 'table';
    tableMake();
  }

  function tableMake() {
    if (!window.Table) { tableStatus(S('tableNoEngine'), 'bad'); return; }
    var opts = settings();
    var built = null;
    try {
      built = window.Table.build(TABLE.rows, {
        cols: opts.cols,
        translate: function (text) { return tacBookLines(text, 40)[0] || []; }
      });
    } catch (e) { built = null; }
    if (!built || !built.blocks.length) { tableStatus(S('tableEmpty'), 'bad'); return; }
    var brf = window.BRF.build(built.blocks, opts, built.breaks);
    SHEET = { text: brf.text, name: (TABLE.name || 'table') + '.brf', brf: brf };
    if ($('table-line')) {
      $('table-line').textContent = S('tableReady', { rows: built.rows, cols: built.columns }) +
        (built.tooWide ? ' ' + S('tableWide') : '');
    }
    if ($('table-result')) $('table-result').hidden = false;
    if ($('table-line')) $('table-line').focus();
    var measured = '';
    if (window.Rules) {
      var checks = window.Rules.checkTable(built, opts), said = [];
      for (var q = 0; q < checks.length; q++) {
        if (checks[q].id === 'tableGap') said.push(S('tableRuleLine', { gap: checks[q].actual, w: built.width, cols: opts.cols }));
        else if (checks[q].id === 'tableNarrow' && checks[q].actual) said.push(S('tableNarrowed'));
      }
      measured = said.join(' ');
    }
    tableStatus((built.tooWide ? S('tableWide') : S('tableReady', { rows: built.rows, cols: built.columns })) +
      (measured ? ' ' + measured : ''), built.tooWide ? 'bad' : 'good');
  }

  /* Inside the app the page is the same page, but the App card and every link that only works
     in a browser make no sense there. One line in js/config.js turns them off, and nothing else
     changes: the code is not copied, and what is hidden is out of the reading order too. */
  function applyStandaloneSwitch() {
    if (!CFG || CFG.standalone !== false) return;
    var gone = [], i;
    var card = document.getElementById('app');
    if (card) gone.push(card);
    var marked = document.querySelectorAll('[data-web-only]');
    for (i = 0; i < marked.length; i++) gone.push(marked[i]);
    for (i = 0; i < gone.length; i++) {
      gone[i].hidden = true;
      gone[i].setAttribute('data-hidden-by', 'standalone');
    }
  }

  /* The App card's way into the account page appears only when the account is open: one line
     in js/config.js is the whole switch. */
  function applyAccountSwitch() {
    if (!CFG || CFG.accounts !== true) return;
    if ($('app-account')) return;
    var note = document.getElementById('app-note') || null;
    var p = document.createElement('p');
    var a = document.createElement('a');
    a.className = 'btn';
    a.id = 'app-account';
    a.href = 'account.html';
    a.textContent = S('appAccount') || 'Account';
    p.appendChild(a);
    var card = document.getElementById('app');
    if (card && note && note.parentNode === card) card.insertBefore(p, note);
    else if (card) card.appendChild(p);
  }

  function wireTable() {
    on('file-table', 'change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      tableRead(file, function () {});
    });
    on('geo-make', 'click', geoMake);
    if ($('math-file')) on('math-file', 'change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      mathReadSheet(f);
    });
    if ($('math-col')) on('math-col', 'change', mathUseSheet);
    if ($('math-labelcol')) on('math-labelcol', 'change', mathUseSheet);
    if ($('math-kind')) on('math-kind', 'change', function () {
      if (MATH.chart >= 0) mathShowSummary(this.value); else mathUseSheet();
    });
    if ($('math-chart')) on('math-chart', 'change', function () {
      var i = parseInt(this.value, 10);
      if (isFinite(i) && MATH.charts[i] && MATH.charts[i].ok) mathUseChart(i);
      else mathStatus(S('mathChartUnreadable'), 'bad');
    });
    on('table-make', 'click', tableFromBox);
    on('btn-table-emboss', 'click', sheetEmboss);
    on('btn-table-brf', 'click', sheetDownload);
  }

  /* ---------- the map ---------- */
  /* The boundaries are Natural Earth's, public domain, and live in js/india.js; js/map.js
     turns them into dots. North is up and the country is not stretched sideways. */
  function mapStatus(text, kind) {
    var el = $('map-status');
    if (el) el.textContent = text || '';
  }

  function mapMake() {
    if (!window.TACTILE) { mapStatus(S('tactileNoEngine'), 'bad'); return; }
    if (!window.MapPage || !window.India) { mapStatus(S('picNoEngine'), 'bad'); return; }
    var built = null;
    try {
      built = window.MapPage.build({
        data: window.India, a4: TACTILE.A4, title: S('mapTitle'),
        translate: function (text) { return tacBookLines(text, 40)[0] || []; }
      });
    } catch (e) { built = null; }
    if (!built || !built.spots.length) { mapStatus(S('picNoEngine'), 'bad'); return; }
    showModelPage(built, function (check) {
      var small = built.skipped ? ' ' + S('mapSmall', { n: built.skipped }) : '';
      mapStatus(S('mapReady') + small + (check ? ' ' + check : ''), 'good');
    });
  }

  /* ---------- the shelf of ready pictures ---------- */
  /* Each picture is made by js/library.js, which knows nothing about this page: the same file
     serves the app. A picture is a model page, so it is drawn and checked like a maths page. */
  function picStatus(text, kind) {
    var el = $('pic-status');
    if (el) el.textContent = text || '';
  }

  function picMake() {
    if (!window.TACTILE) { picStatus(S('tactileNoEngine'), 'bad'); return; }
    if (!window.Library) { picStatus(S('picNoEngine'), 'bad'); return; }
    var kind = $('pic-kind') ? $('pic-kind').value : 'square';
    var built = null;
    try { built = window.Library.build(kind, { a4: TACTILE.A4 }); } catch (e) { built = null; }
    if (!built || !built.spots.length) { picStatus(S('picNoEngine'), 'bad'); return; }
    showModelPage(built, function (check) {
      picStatus(S('picReady') + (check ? ' ' + check : ''), 'good');
    });
  }

  /* ---------- the page checked against the tactile rules ---------- */
  /* Every picture is measured after it is drawn: what the dots really are, how far apart they
     sit, how far each label is from its picture, and which rule, if any, is broken. It is said
     out loud, because he cannot look at the page. */
  function tacElements(pageOut) {
    var all = window.TACTILE ? TACTILE.places(pageOut) : [];
    if (!all.length) return [];
    var boxes = [];
    for (var q = 0; q < (pageOut.placed || []).length; q++) {
      if (pageOut.placed[q].labBox) boxes.push(pageOut.placed[q].labBox);
    }
    if (pageOut.pageLabelBox) boxes.push(pageOut.pageLabelBox);
    var spots = [];
    for (var w0 = 0; w0 < all.length; w0++) {
      var inLab = false;
      for (var b0 = 0; b0 < boxes.length; b0++) {
        var bx = boxes[b0];
        if (all[w0].x >= bx.x - 1 && all[w0].x <= bx.x + bx.w + 1 &&
            all[w0].y >= bx.y - 1 && all[w0].y <= bx.y + bx.h + 1) { inLab = true; break; }
      }
      if (!inLab) spots.push(all[w0]);
    }
    if (!spots.length) return [];
    var step = 1.6, cell = {};
    var i;
    for (i = 0; i < spots.length; i++) {
      var cx = Math.floor(spots[i].x / step), cy = Math.floor(spots[i].y / step);
      cell[cx + ":" + cy] = 1;
    }
    var keys = Object.keys(cell), seen = {}, list = [];
    for (i = 0; i < keys.length; i++) {
      if (seen[keys[i]]) continue;
      var stack = [keys[i]], box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, dots: 0 };
      seen[keys[i]] = 1;
      while (stack.length) {
        var k = stack.pop();
        var p = k.split(":"), x = +p[0], y = +p[1];
        box.dots++;
        if (x < box.x0) box.x0 = x;
        if (x > box.x1) box.x1 = x;
        if (y < box.y0) box.y0 = y;
        if (y > box.y1) box.y1 = y;
        for (var dx = -1; dx <= 1; dx++) {
          for (var dy = -1; dy <= 1; dy++) {
            if (!dx && !dy) continue;
            var kk = (x + dx) + ":" + (y + dy);
            if (cell[kk] && !seen[kk]) { seen[kk] = 1; stack.push(kk); }
          }
        }
      }
      list.push({
        x: box.x0 * step, y: box.y0 * step,
        w: (box.x1 - box.x0 + 1) * step, h: (box.y1 - box.y0 + 1) * step,
        dots: box.dots
      });
    }
    return list;
  }

  function tacGap(a, b) {
    var gx = Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
    var gy = Math.max(0, Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));
    return Math.round(Math.sqrt(gx * gx + gy * gy) * 10) / 10;
  }

  function tacCheckPage(pageOut, pageNo) {
    /* an element is a thing the finger can tell apart, so the dots decide it; the model
       says which picture each one belongs to */
    var els = (pageOut.modelOnly && pageOut.mathEls) ? pageOut.mathEls.slice() : tacElements(pageOut);
    if (!pageOut.modelOnly && TAC.model && TAC.model.length && els.length) {
      for (var m0 = 0; m0 < els.length; m0++) {
        for (var m2 = 0; m2 < TAC.model.length; m2++) {
          var em0 = TAC.model[m2];
          if (em0.page !== (pageNo + 1)) continue;
          if (els[m0].x >= em0.x - 1 && els[m0].y >= em0.y - 1 &&
              els[m0].x + els[m0].w <= em0.x + em0.w + 1 &&
              els[m0].y + els[m0].h <= em0.y + em0.h + 1) {
            els[m0].kind = em0.kind;
            els[m0].texture = em0.texture;
            els[m0].of = m2 + 1;
            break;
          }
        }
      }
    }
    var out = { elements: els.length, smallest: 0, gap: 0, gapPair: '', labels: [], breaks: [], where: '' };
    if (!els.length) return out;
    var i, j, small = 1e9, smallAt = 0;
    for (i = 0; i < els.length; i++) {
      if (els[i].kind === 'axis' || els[i].kind === 'line') continue;
      var m = Math.min(els[i].w, els[i].h);
      if (m < small) { small = m; smallAt = i; }
    }
    if (small === 1e9) small = 0;
    out.smallest = Math.round(small);
    var best = 1e9, bi = -1, bj = -1;
    /* two regions that share a border touch by design: on a map the gap rule would report
       every neighbour as a fault */
    var checkGaps = !pageOut.regions;
    for (i = 0; checkGaps && i < els.length; i++) {
      /* a label's distance is its own rule, and an axis is a reference line things touch */
      if (els[i].kind === 'axis' || els[i].kind === 'label') continue;
      for (j = i + 1; j < els.length; j++) {
        if (els[j].kind === 'axis' || els[j].kind === 'label') continue;
        var g = tacGap(els[i], els[j]);
        if (g < best) { best = g; bi = i; bj = j; }
      }
    }
    if (bi >= 0) {
      out.gap = Math.round(best * 10) / 10;
      out.gapPair = S('tacBetween', { a: bi + 1, b: bj + 1 });
    }
    if (pageOut.modelOnly && pageOut.mathEls) {
      for (i = 0; i < pageOut.mathEls.length; i++) {
        var le = pageOut.mathEls[i];
        if (le.kind !== 'label' || !le.near) continue;
        var dl = le.circle
          ? Math.max(0, Math.sqrt(Math.pow((le.x + le.w / 2) - le.circle.cx, 2) + Math.pow((le.y + le.h / 2) - le.circle.cy, 2)) - le.circle.r)
          : tacGap(le, le.near);
        var lo = typeof le.minGap === 'number' ? le.minGap : MIN_LABEL_GAP_MM;
        var hi = typeof le.maxGap === 'number' ? le.maxGap : MAX_LABEL_GAP_MM;
        out.labels.push({ n: out.labels.length + 1, d: Math.round(dl * 10) / 10, math: true });
        if (dl < lo - 0.5) out.breaks.push(S('ruleLabelNear', { n: out.labels.length, d: Math.round(dl) }));
        if (dl > hi + 0.5) out.breaks.push(S('ruleLabelFar', { n: out.labels.length, d: Math.round(dl) }));
      }
    }
    var placed = pageOut.placed || [];
    for (i = 0; i < placed.length; i++) {
      if (!placed[i].labBox || !placed[i].picBox) continue;
      var d = tacGap(placed[i].labBox, placed[i].picBox);
      if (TAC.model && TAC.model.length) {
        for (var m1 = 0; m1 < TAC.model.length; m1++) {
          var em = TAC.model[m1];
          if (em.page === (pageNo + 1) && em.kind === 'image' && em.labelBox) {
            d = tacGap(em.labelBox, { x: em.x, y: em.y, w: em.w, h: em.h });
            break;
          }
        }
      }
      out.labels.push({ n: i + 1, d: Math.round(d * 10) / 10 });
      if (d < MIN_LABEL_GAP_MM - 0.5) out.breaks.push(S('ruleLabelNear', { n: i + 1, d: Math.round(d) }));
      if (d > MAX_LABEL_GAP_MM + 0.5) out.breaks.push(S('ruleLabelFar', { n: i + 1, d: Math.round(d) }));
    }
    if (small < MIN_ELEMENT_MM) {
      out.breaks.push(S('ruleSmall', { n: smallAt + 1, mm: Math.round(small) }));
    }
    if (bi >= 0 && best < MIN_GAP_MM - 0.05) {
      out.breaks.push(S('ruleGap', { a: bi + 1, b: bj + 1, mm: Math.round(best * 10) / 10 }));
    }
    /* where to start reading, and what the biggest thing is */
    var leftTop = 0;
    for (i = 1; i < els.length; i++) {
      if (els[i].y + els[i].h > els[leftTop].y + els[leftTop].h ||
        (els[i].y + els[i].h === els[leftTop].y + els[leftTop].h && els[i].x < els[leftTop].x)) leftTop = i;
    }
    out.where = S('tacStartAt', { n: leftTop + 1 });
    return out;
  }

  function tacCheckWords(pageOuts) {
    var parts = [], allBreaks = [], anyEls = 0, smallest = 0, gap = 0, gapPair = '', labels = [], where = '';
    for (var p = 0; p < pageOuts.length; p++) {
      var r = tacCheckPage(pageOuts[p], p);
      anyEls += r.elements;
      if (r.elements) {
        if (!smallest || r.smallest < smallest) smallest = r.smallest;
        if (!gap || (r.gap && r.gap < gap)) { gap = r.gap; gapPair = r.gapPair; }
        where = r.where;
      }
      for (var k = 0; k < r.labels.length; k++) labels.push(r.labels[k]);
      for (var b = 0; b < r.breaks.length; b++) allBreaks.push(r.breaks[b]);
    }
    parts.push(anyEls === 1 ? S('checkOne') : S('checkMany', { n: anyEls }));
    if (smallest) parts.push(S('checkSmallest', { mm: smallest }));
    if (gap) parts.push(S('checkGap', { mm: gap, pair: gapPair }));
    for (var l = 0; l < labels.length; l++) {
      parts.push(labels[l].math ? S('checkMathLabel', { n: labels[l].n, mm: labels[l].d })
        : S('checkLabel', { n: labels[l].n, mm: labels[l].d }));
    }
    if (where) parts.push(where);
    /* the paper margin, measured on the dots themselves */
    if (window.Rules && window.TACTILE && window.TACTILE.A4) {
      var spotsAll = [], p3;
      for (p3 = 0; p3 < pageOuts.length; p3++) {
        if (pageOuts[p3] && pageOuts[p3].extra) spotsAll = spotsAll.concat(pageOuts[p3].extra);
      }
      if (spotsAll.length) {
        var edge = window.Rules.edgeMargin(spotsAll, window.TACTILE.A4);
        if (edge !== null) parts.push(S('checkEdge', { mm: edge }));
      }
    }
    /* The guidelines ask for at most four textures and four line styles in one picture, and
       for the levels to be told apart: the axis the weakest line, the data the strongest.
       What each texture shows is said in words, because the reader cannot look at the page. */
    var texSeen = {}, texList = [], rowSeen = {}, rowN = 0, thick = null, thickRows = -1;
    var axisEl = null, dataEl = null;
    for (var p2 = 0; p2 < pageOuts.length; p2++) {
      var ml = pageOuts[p2].mathEls || [];
      for (var q2 = 0; q2 < ml.length; q2++) {
        var e2 = ml[q2];
        if (e2.texture && !texSeen[e2.texture]) { texSeen[e2.texture] = 1; texList.push(e2); }
        if (typeof e2.rows === 'number') {
          if (!rowSeen[e2.rows]) { rowSeen[e2.rows] = 1; rowN++; }
          /* a solid fill is the strongest level there is, stronger than any number of rows */
          var strength = e2.rows === 0 ? 2 : e2.rows;
          if (strength > thickRows) { thickRows = strength; thick = e2; }
          if (e2.rows === 1 && e2.kind === 'axis' && !axisEl) axisEl = e2;
          if (e2.rows === 0 && !dataEl) dataEl = e2;
        }
      }
    }
    if (texList.length) {
      parts.push(texList.length === 1 ? S('checkTexOne') : S('checkTex', { n: texList.length }));
      if (rowN) parts.push(rowN === 1 ? S('checkStyleOne') : S('checkStyle', { n: rowN }));
      for (var t2 = 0; t2 < texList.length && t2 < 4; t2++) {
        var said = texList[t2].tex ? S(texList[t2].tex) : '';
        if (said && said !== texList[t2].tex) parts.push(said);
      }
      if (texList.length > 4) allBreaks.push(S('ruleKinds', { n: texList.length, kind: S('texWord') }));
    }
    if (thick && thick.tex) {
      var thickWord = S(thick.tex);
      if (thickWord && thickWord !== thick.tex) parts.push(S('checkThick', { what: thickWord }));
    }
    if (axisEl && dataEl) parts.push(S('checkLevels', { ratio: 2 }));
    for (var q = 0; q < allBreaks.length; q++) parts.push(S('ruleBroken', { what: allBreaks[q] }));
    if (!allBreaks.length) parts.push(S('checkClean'));
    return parts.join(' ');
  }

  function tacBookWords(pagesIn) {
    var list = pagesIn || [];
    var parts = [];
    parts.push(list.length === 1 ? S('tacPagesOne') : S('tacPages', { n: list.length }));
    for (var p = 0; p < list.length; p++) {
      var o = list[p];
      var linesWord = (o.bookLines === 1) ? S('tacLinesOne') : S('tacLines', { n: o.bookLines || 0 });
      var picsWord = (o.bookPictures === 1) ? S('tacPicsOne') : S('tacPics', { n: o.bookPictures || 0 });
      var what = linesWord + ', ' + picsWord;
      var labs = [];
      for (var k = 0; k < (o.placed || []).length; k++) {
        if (o.placed[k].label) labs.push(o.placed[k].label);
      }
      if (labs.length) what += ', ' + S('tacLabelled', { label: labs.join(', ') });
      parts.push(S('tacBookPage', { n: p + 1, what: what }));
    }
    return parts.join('. ') + '.';
  }

  function tacBookRoom() {
    var pages = TAC.pageCount || 1;
    return TAC.more === 1 ? S('tacRoomLinesOne', { page: pages }) : S('tacRoomLines', { n: TAC.more, page: pages });
  }

  /* ---------- the book: several chapters in one braille file ---------- */
  /* A chapter is a file: Word, plain text or ePub. The list on the page is the order the
     chapters will print in, and three buttons on each row change that order, so nothing has
     to be renamed or uploaded again to move a chapter. The braille itself is made by
     js/book.js, which lays each chapter on its own pages and numbers the whole book once. */
  var BOOK = { parts: [], result: null, added: 0, epubToc: false };
  /* The sheet the Emboss and Download BRF buttons act on. A book and a table are both "a
     sheet I made", so both hand it to the same two buttons instead of growing their own. */
  var SHEET = null;

  function bookStatus(text, kind) {
    var line = $('book-status');
    if (!line) return;
    line.textContent = text || '';
    line.className = 'status' + (kind ? ' ' + kind : '');
  }

  function bookTitle(part) {
    /* a file name is not a title: "chapter-one" reads as "chapter one" on the contents page,
       and the reader can rename the file if the chapter has a better name */
    var clean = String((part && part.name) || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean || S('bookHeading');
  }

  function bookPagesText(n) {
    return n === 1 ? S('onePage') : S('manyPages', { n: n });
  }

  function bookRowButton(label, name, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.setAttribute('aria-label', label + ', ' + name);
    b.addEventListener('click', onClick);
    return b;
  }

  function bookFocusRow(i) {
    var list = $('book-list');
    if (!list || !list.children[i]) return;
    var btns = list.children[i].querySelectorAll('button');
    for (var k = 0; k < btns.length; k++) {
      if (!btns[k].disabled) { btns[k].focus(); return; }
    }
  }

  function renderBookList() {
    var list = $('book-list');
    if (!list) return;
    list.innerHTML = '';
    for (var i = 0; i < BOOK.parts.length; i++) {
      (function (i) {
        var part = BOOK.parts[i];
        var name = bookTitle(part);
        var li = document.createElement('li');
        var span = document.createElement('span');
        span.className = 'book-name';
        span.textContent = name;
        li.appendChild(span);
        /* the page the print book gives this chapter, so the braille page carries the same
           number and "open page 47" means the same page to the teacher and the student */
        var pp = document.createElement('input');
        pp.type = 'number';
        pp.min = '1';
        pp.step = '1';
        pp.inputMode = 'numeric';
        pp.className = 'book-print-page';
        pp.placeholder = S('bookPrintPageHint');
        pp.value = part.printPage ? String(part.printPage) : '';
        pp.setAttribute('aria-label', S('bookPrintPageFor', { name: name }));
        pp.addEventListener('change', function () {
          var n = parseInt(pp.value, 10);
          part.printPage = n > 0 ? n : 0;
          pp.value = part.printPage ? String(part.printPage) : '';
          bookStatus(part.printPage
            ? S('bookPrintPageSet', { name: name, n: part.printPage })
            : S('bookPrintPageClear', { name: name }), 'good');
        });
        li.appendChild(pp);
        var up = bookRowButton(S('bookUp'), name, function () { bookMove(i, -1); });
        if (i === 0) up.disabled = true;
        var down = bookRowButton(S('bookDown'), name, function () { bookMove(i, 1); });
        if (i === BOOK.parts.length - 1) down.disabled = true;
        var rm = bookRowButton(S('bookRemove'), name, function () { bookRemove(i); });
        li.appendChild(up);
        li.appendChild(down);
        li.appendChild(rm);
        list.appendChild(li);
      }(i));
    }
    if ($('book-make')) $('book-make').hidden = !BOOK.parts.length;
  }

  function bookMove(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= BOOK.parts.length) return;
    var moved = BOOK.parts.splice(i, 1)[0];
    BOOK.parts.splice(j, 0, moved);
    renderBookList();
    bookFocusRow(j);
    bookStatus(S('bookMoved', { name: bookTitle(moved), n: j + 1 }), 'good');
  }

  function bookRemove(i) {
    var gone = BOOK.parts.splice(i, 1)[0];
    renderBookList();
    if (BOOK.parts.length) bookFocusRow(Math.min(i, BOOK.parts.length - 1));
    else if ($('file-book-parts')) $('file-book-parts').focus();
    bookStatus(S('bookRemoved', { name: bookTitle(gone) }), 'good');
  }

  function bookReadOne(file, done) {
    var name = String(file.name || '');
    var ext = (name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
    function take(text) {
      if (!String(text || '').trim()) { bookStatus(S('bookNoText', { name: name }), 'bad'); done(); return; }
      BOOK.parts.push({ name: name, text: String(text) });
      done();
    }
    function failed(type) {
      bookStatus(S('tactileTypeFail', { type: type }), 'bad');
      done();
    }
    if ((ext === 'xlsx' || ext === 'xlsm') && window.Xlsx) {
      window.Xlsx.extract(file).then(function (rows) {
        if (!rows || !rows.length) { bookStatus(S('tableEmpty'), 'bad'); done(); return; }
        var tsv = rows.map(function (r) { return r.join('\t'); }).join('\n');
        if ($('table-text')) $('table-text').value = tsv;
        TABLE.rows = rows;
        TABLE.name = String(file.name || 'table').replace(/\.[^.]+$/, '');
        if ($('table-name')) $('table-name').textContent = file.name || '';
        tableMake();
        done();
      }).catch(function () { bookStatus(S('tactileBadType'), 'bad'); done(); });
      return;
    }
    if (ext === 'pdf' && window.Pdf && CFG && CFG.pdf === true) {
      window.Pdf.extract(file).then(function (text) {
        if (!String(text || '').trim()) { bookStatus(S('pdfNoText'), 'bad'); done(); return; }
        take(text);
      }).catch(function () { failed('PDF'); });
      return;
    }
    if (ext === 'docx' && window.Docx && window.Docx.extract) {
      window.Docx.extract(file).then(take).catch(function () { failed('Word'); });
      return;
    }
    if (ext === 'epub' && window.Epub && window.Epub.extract) {
      window.Epub.extract(file).then(take).catch(function () { failed('ePub'); });
      return;
    }
    if (ext === 'txt' || /^text\//.test(file.type || '')) {
      file.text().then(take).catch(function () { failed('text'); });
      return;
    }
    bookStatus(S('tactileBadType'), 'bad');
    done();
  }

  /* One file at a time, in the order they were picked, so a big chapter does not freeze the
     page and the list fills as each one lands. */
  function bookAddFiles(list) {
    var files = [], i;
    for (i = 0; i < list.length; i++) files.push(list[i]);
    if (!files.length) return;
    var at = 0;
    function next() {
      if (at >= files.length) {
        renderBookList();
        bookStatus(BOOK.parts.length === 1 ? S('bookAddedOne') : S('bookAdded', { n: BOOK.parts.length }), 'good');
        return;
      }
      var f = files[at++];
      bookStatus(S('bookReading', { name: f.name }), 'good');
      bookReadOne(f, next);
    }
    next();
  }

  /* ---------- the description beside the page ---------- */
  /* A tactile page is made for one reader, and the person teaching with it often cannot see
     it either. The description that the page already speaks is saved beside the .pdf as a
     plain text file, so it can be read on a phone or a display without the page in hand. */
  function tactileDescriptionText() {
    var lines = [];
    lines.push(S('tacDescTitle'));
    var pages = (TAC && TAC.pageCount) ? TAC.pageCount : 1;
    lines.push(S('tacDescPages', { n: pages }));
    var label = tacLabelText();
    if (label) lines.push(S('tacLabelSaid', { text: label }));
    if (MATH.summary && MATH.summary.length) for (var mi = 0; mi < MATH.summary.length; mi++) lines.push(MATH.summary[mi]);
    var outs = (TAC && TAC.pageOuts) ? TAC.pageOuts : [];
    if (outs.length) {
      try {
        var said = tacCheckWords(outs);
        if (said) lines.push(said);
      } catch (e) {}
      for (var i = 0; i < outs.length; i++) {
        if (typeof outs[i].shapes !== 'number') continue;
        var what = (outs[i].shapes === 1 ? S('tacShapeOne') : S('tacShapes', { n: outs[i].shapes || 0 }));
        var size = outs[i].w && outs[i].h ? ' ' + S('tacSize', { w: Math.round(outs[i].w), h: Math.round(outs[i].h) }) : '';
        lines.push(S('tacDescEach', { n: i + 1, what: what + size }));
      }
    }
    return lines.join('\n') + '\n';
  }

  function tactileDescription() {
    var text = tactileDescriptionText();
    var name = 'tactile-description.txt';
    saveBlob(new Blob([text], { type: 'text/plain' }), name);
    tacStatus(S('tacDescSaved', { name: name }), 'good');
  }

  /* The print routes read the result that is on the page. A book is a result too, so its .brf
     stands in for the length of one press and the page's own result comes back afterwards:
     the routes themselves are untouched, and nothing is copied. */
  /* the page's own result, put back when a book's or a table's print step closes */
  var printTargetSaved = null;

  function withPrintTarget(brf, run) {
    var saved = last;
    last = { brf: brf };
    try { run(); } finally { last = saved; }
  }

  function makeBook() {
    if (!BOOK.parts.length) { bookStatus(S('bookEmpty'), 'bad'); return; }
    if (!window.Book) { bookStatus(S('bookFail'), 'bad'); return; }
    var opts = settings();
    bookStatus(S('bookBusy'), 'good');
    var chapters = BOOK.parts.map(function (p) {
      return { title: bookTitle(p), text: p.text, printPage: p.printPage || 0 };
    });
    var built = null;
    try {
      built = window.Book.build(chapters, {
        translate: function (text) {
          return window.MixedBraille.translate(text, { grade: grade, lang: inputLang });
        },
        cols: opts.cols, rows: opts.rows,
        topMargin: opts.topMargin, leftMargin: opts.leftMargin,
        indent: opts.indent, blankBetween: opts.blankBetween,
        pageNumbers: true, tocTitle: S('tocTitle')
      });
    } catch (e) { built = null; }
    if (!built || !built.text) { bookStatus(S('bookFail'), 'bad'); return; }
    BOOK.result = built;
    SHEET = { text: built.text, name: bookFileName(), brf: {
      text: built.text, cols: built.cols, rows: built.rows,
      pages: built.pages, pageCount: built.pageCount, numbered: true,
      topMargin: 0, leftMargin: 0
    } };
    if ($('book-line')) {
      $('book-line').textContent = built.chapters.length === 1
        ? S('bookMadeOne', { pages: bookPagesText(built.pageCount) })
        : S('bookMade', { n: built.chapters.length, pages: bookPagesText(built.pageCount) });
    }
    if ($('book-toc-line')) {
      var parts = [];
      for (var i = 0; i < built.toc.length; i++) {
        parts.push(S('bookTocEntry', { title: built.toc[i].title, n: built.toc[i].page }));
      }
      $('book-toc-line').textContent = parts.length ? S('bookToc', { list: parts.join(', ') }) : '';
    }
    if ($('book-result')) $('book-result').hidden = false;
    if ($('book-line')) $('book-line').focus();
    if ($('btn-book-share')) $('btn-book-share').hidden = typeof navigator.share !== 'function';
    bookStatus(built.outOfOrder ? S('bookPrintOrder') : S('bookReady'), built.outOfOrder ? 'bad' : 'good');
  }

  function bookFileName() {
    var first = BOOK.parts.length ? bookTitle(BOOK.parts[0]) : 'book';
    var safe = first.replace(/[^\w\u0900-\u097F-]+/g, '-').replace(/^-+|-+$/g, '') || 'book';
    return safe + '-book.brf';
  }

  function sheetDownload() {
    if (!SHEET) return;
    saveBlob(new Blob([SHEET.text], { type: 'application/octet-stream' }), SHEET.name);
    bookStatus(S('textSaved', { name: SHEET.name }), 'good');
  }

  function sheetShare() {
    if (!SHEET) return;
    var file = new File([SHEET.text], SHEET.name, { type: 'application/octet-stream' });
    shareFile(file, sheetDownload);
  }

  function sheetEmboss() {
    if (!SHEET || !SHEET.brf) return;
    /* the sheet stands in for the page's result for as long as the print step is open, so the
       step's own Send button prints the book and not whatever was last translated */
    if (!printTargetSaved) printTargetSaved = last;
    last = { brf: SHEET.brf };
    openPrintStep();
  }

  function wireBook() {
    if ($('file-book-parts')) {
      on('file-book-parts', 'change', function () {
        /* the list is copied before the field is cleared: clearing it empties the FileList
           the copy would otherwise still be pointing at */
        var files = [], i;
        for (i = 0; i < this.files.length; i++) files.push(this.files[i]);
        this.value = '';
        if (!files.length) return;
        /* a document already open on the page is the first chapter: three text files picked
           one after another make a three-chapter book, not a two-chapter one */
        if (!BOOK.parts.length && $('text') && $('text').value.trim()) {
          BOOK.parts.push({ name: lastFileBase || (S('bookChapter') + ' 1'), text: $('text').value });
        }
        BOOK.added += files.length;
        bookAddFiles(files);
      });
    }
    if ($('book-make')) on('book-make', 'click', makeBook);
    on('btn-book-brf', 'click', sheetDownload);
    on('btn-book-share', 'click', sheetShare);
    on('btn-book-emboss', 'click', sheetEmboss);
    on('btn-tactile-desc', 'click', tactileDescription);
  }

  /* Every picture he hands over, read one after another so a big one does not freeze the page. */
  function tacReadFiles(list) {
    tacClear();
    var files = [];
    for (var i = 0; i < list.length; i++) files.push(list[i]);
    if ($('tactile-clean-row')) $('tactile-clean-row').hidden = true;
    if (!files.length) return;
    TAC.items = [];
    tacStatus(S('tactileWorking'), 'good');
    var idx = 0;
    function next() {
      if (idx >= files.length) { tacRenderItems(); tacBuild(true); return; }
      tacReadOne(files[idx++], next);
    }
    next();
  }

  /* The picture is drawn on a canvas at a size the page can work with, then read back as
     tones. Nothing is uploaded: the file never leaves the browser. */
  function tacReadOne(file, done) {
    if (!file) { done(); return; }
    var name = String(file.name || '');
    var ext = (name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
    var known = /^(png|jpe?g|gif|webp|bmp|avif|svg|heic|heif)$/.test(ext);
    if (!known && !/^image\//.test(file.type || '')) {
      tacRefuse(S('tactileBadType'));
      return;
    }
    /* a big picture takes a few seconds, and silence is not an answer */
    tacStatus(S('tactileWorking'), 'good');
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var ow = img.naturalWidth || img.width, oh = img.naturalHeight || img.height;
      var k = Math.min(1, TAC_SIDE / Math.max(ow, oh));
      var cw = Math.max(1, Math.round(ow * k)), ch = Math.max(1, Math.round(oh * k));
      var cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      var ctx = cv.getContext('2d');
      /* white paper first: an SVG or a PNG with a see-through background would otherwise read
         as one solid black block */
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      try { URL.revokeObjectURL(url); } catch (e) {}
      var data;
      try { data = ctx.getImageData(0, 0, cw, ch).data; } catch (e) { tacRefuse(S('tactileNoRead')); return; }
      var gray = new Uint8Array(cw * ch);
      var sat = 0, i, p, r, g, b, mx, mn;
      for (i = 0, p = 0; i < gray.length; i++, p += 4) {
        r = data[p]; g = data[p + 1]; b = data[p + 2];
        gray[i] = (r * 299 + g * 587 + b * 114) / 1000 | 0;
        mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
        mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
        if (mx > 0) sat += (mx - mn) / mx;
      }
      var look = window.TACTILE ? TACTILE.analyse(gray, cw, ch, sat / gray.length) : { photo: false };
      TAC.items.push({
        gray: gray, w: cw, h: ch, colour: sat / gray.length, name: name, label: '',
        cap: 0, dx: 0, dy: 0, look: look
      });
      if (look.photo && $('tactile-clean-row')) {
        $('tactile-clean-row').hidden = false;
        if ($('tactile-clean') && $('tactile-clean').value === 'off') {
          tacStatus(S('cleanLooksPhoto'), 'good');
        }
      }
      if ($('tactile-name')) $('tactile-name').textContent = TAC.items.map(function (it) { return it.name; }).join(', ');
      done();
    };
    img.onerror = function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      /* the type is named, so he knows which file failed rather than only that one did */
      var label = ext ? ext.toUpperCase() : (file.type || '');
      tacRefuse(label ? S('tactileTypeFail', { type: label }) : S('tactileNoRead'));
    };
    img.src = url;
  }

  function tacPdfName() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var stamp = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes());
    var base = nameSafe(latinBase(TAC.base || ''));
    if (!base) base = 'tactile';
    var pitch = (TAC.out && TAC.out.pitch) || 1.6;
    return base + '-tactile-' + String(pitch).replace('.', '-') + 'mm-' + stamp + '.pdf';
  }

  /* Print opens the browser's own dialog with the tactile page ready: AirPrint on a phone, with
     its paper and copies choices, and the system dialog on a computer. Everything the dialog
     needs was prepared when the page was made, so this handler only swaps the picture in and
     calls print() in the same tick: no await, no timeout, no promise before it. */
  function tacPrint() {
    var img = $('print-tactile-img');
    if (!img || !TAC.printUrl) { tacStatus(S('printNoDialog'), 'bad'); return; }
    if (img.getAttribute('src') !== TAC.printUrl) img.src = TAC.printUrl;
    document.body.classList.add('printing-tactile');
    /* reading a layout value forces the print styles to apply before the dialog opens */
    void document.body.offsetHeight;
    tacStatus(S('printDialogOpened'), 'good');
    window.addEventListener('afterprint', tacPrintClosed);
    watchPrintOpened();
    try {
      window.print();
    } catch (e) {
      document.body.classList.remove('printing-tactile');
      window.removeEventListener('afterprint', tacPrintClosed);
      tacStatus(S('printNoDialog'), 'bad');
      return;
    }
    /* a browser that never sends afterprint still must not leave the page in print mode */
    setTimeout(function () { if (document.body.classList.contains('printing-tactile')) tacPrintClosed(); }, 1500);
  }

  function tacPrintClosed() {
    document.body.classList.remove('printing-tactile');
    window.removeEventListener('afterprint', tacPrintClosed);
    tacStatus(S('printDialogClosed'), 'good');
  }

  function tacSavePdf() {
    if (!TAC.bytes) return;
    var name = tacPdfName();
    saveBlob(new Blob([TAC.bytes], { type: 'application/pdf' }), name);
    tacStatus(S('pdfSaved', { name: name }), 'good');
  }

  /* A control that changes says what it now is, and when a page is already there it says
     what the page now holds, so the change is heard without going back to the preview. */
  function tacChanged(which) {
    if (TAC.items.length) { tacStatus(S('tactileWorking'), 'good'); tacBuild(false); return; }
    var el = $(which);
    var names = { 'tactile-thickness': 'thicknessLabel', 'tactile-detail': 'detailLabel', 'tactile-pitch': 'pitchLabel' };
    if (!el) return;
    var text = el.options && el.options[el.selectedIndex] ? el.options[el.selectedIndex].textContent : el.value;
    tacStatus(S('tactileChanged', { field: S(names[which] || ''), value: text }));
  }

  function initTactile() {
    /* a page may carry only one of these tools, so the wiring runs when any of them is here */
    if (!$('file-tactile') && !$('pic-make') && !$('math-make') && !$('geo-make') &&
        !$('map-make') && !$('table-make') && !$('file-book') && !$('book-make')) return;
    on('file-tactile', 'change', function () {
      var files = this.files;
      if (files && files.length) tacReadFiles(files);
    });
    if ($('file-book')) {
      on('file-book', 'change', function () {
        var f = this.files && this.files[0];
        if (!f) return;
        if ($('book-name')) $('book-name').textContent = f.name || '';
        tacStatus(S('docxOpening', { name: f.name || '' }), 'good');
        if (!window.Docx || !window.Docx.blocks) { tacStatus(S('docxBad'), 'bad'); return; }
        window.Docx.blocks(f).then(function (blocks) {
          if (!blocks || !blocks.length) { tacStatus(S('docxEmpty'), 'bad'); return; }
          return tacBuildBook(blocks);
        }).catch(function (e) {
          tacStatus((e && e.message === 'no DecompressionStream') ? S('docxNoStream') : S('docxBad'), 'bad');
        });
      });
    }
    if ($('tactile-label')) on('tactile-label', 'change', function () { tacChanged('tactile-label'); });
    ['tactile-thickness', 'tactile-detail', 'tactile-pitch', 'tactile-size', 'tactile-clean'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', function () {
        if (id === 'tactile-clean') { tacBuild(false); return; }
        tacChanged(id);
      });
    });
    if ($('math-make')) on('math-make', 'click', mathMake);
    on('pic-make', 'click', picMake);
    on('map-make', 'click', mapMake);
    wireTable();
    applyAccountSwitch();
    applyStandaloneSwitch();
    if ($('btn-tactile-pdf')) on('btn-tactile-pdf', 'click', tacSavePdf);
    if ($('btn-tactile-print')) on('btn-tactile-print', 'click', tacPrint);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initTactile(); applyPrintAvailability(); });
  else { initTactile(); applyPrintAvailability(); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  /* Both choices are spoken as they change, so the step can be filled in without sight. */
  (function () {
    function announce() {
      var live = $('print-live');
      if (!live) return;
      var field = $('page-range');
      var text = field ? String(field.value || '').trim() : '';
      var picked = parsePages(text, pageTotal());
      var parts = [];
      if (!picked) parts.push(S('pagesBad'));
      else if (!text) parts.push(S('pagesAllChosen'));
      else parts.push(picked.length === 1 ? S('onePage') : S('pagesChosen', { n: picked.length }));
      var n = copiesValue();
      parts.push(n === 1 ? S('oneCopy') : S('copiesChosen', { n: n }));
      live.textContent = parts.join(' ');
      if (last && last.brf) updatePrintInfo();
    }
    if ($('page-range')) on('page-range', 'input', announce);
    if ($('copies')) on('copies', 'input', announce);
  })();
})();

/* The page keeps working with no network. One service worker holds the whole app — the page,
   the styles, every script, the Grade 2 engine and all of its tables — so a translation and a
   .brf still happen on a phone with no signal. Registering it says nothing and shows nothing. */
