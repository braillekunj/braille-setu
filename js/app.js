/* Braille portal. Everything runs in the page: no server, no storage on a server, no tracking. */
(function () {
  "use strict";

  var CFG = window.PORTAL || { defaults: { cols: 40, rows: 25, pageNumbers: true } };
  var $ = function (id) { return document.getElementById(id); };
  var STR = window.STRINGS || { en: {}, hi: {} };

  /* one string, in the language the page is showing, with {placeholders} filled */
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
  var lang = 'en';              /* the page speaks one language at a time: 'en' or 'hi' */
  var mode = 'dots';            /* 'dots' or 'letters' */
  var grade = 'g1';             /* 'g1' uncontracted, 'g2' contracted English */
  var fitLine = false;          /* "Fit a line on screen": shrink cells so one line fits */
  var pageSize = 'l1';          /* a preset id from config, or 'custom' */
  var inputMode = 'auto';       /* 'auto' follows the script of the text, 'hi' and 'en' pin it */
  var inputLang = 'en';         /* the language the text is read as: punctuation, ₹ */
  var contentLang = 'en';       /* the language of what is in the box, for its lang attribute */
  var flat = [];                /* [{ page, line, index, cells, word }] one entry per cell */
  var focusIndex = 0;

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
  function status(text, kind) {
    var el = $('status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'status big' + (kind ? ' ' + kind : '');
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
    return { cols: cols, rows: rows, pageNumbers: !!($('pagenums') && $('pagenums').checked) };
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
    try { sessionStorage.setItem('bp.pagesize', pageSize); } catch (e) {}
    if (relayout) relayoutResult();
  }

  /* Rebuild the pages and the .brf from the current settings, without moving focus. */
  function relayoutResult() {
    if (!last) return;
    var opts = settings();
    last.brf = window.BRF.build(last.result.lines, opts);
    last.cells = writtenCells(last.brf);
    renderSummary();
    renderGrid();
    renderText();
    revealResult();
    status(S('settingsChanged', {
      cols: opts.cols, rows: opts.rows,
      pages: last.brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: last.brf.pageCount })
    }), 'good');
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

  function buildFlat(brf, queue, srcq, unitq) {
    var out = [];
    var scripts = queue ? queue.slice() : [];
    var srcs = srcq ? srcq.slice() : [];
    var units = unitq ? unitq.slice() : [];
    brf.pages.forEach(function (page, pi) {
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
        for (var si = 0; si < lineCells.length; si++) {
          if (lineCells[si] === '0') continue;
          scriptAt[si] = scripts.length ? scripts.shift() : null;
          srcAt[si] = srcs.length ? srcs.shift() : '';
          unitAt[si] = units.length ? units.shift() : -1;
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
    });
    return out;
  }

  function renderGrid() {
    var grid = $('cellgrid');
    if (!grid || !last) return;
    flat = buildFlat(last.brf, last.scripts, last.srcs, last.units);
    grid.innerHTML = '';
    var pages = last.brf.pages;
    var at = 0;
    pages.forEach(function (page, pi) {
      var pageBox = document.createElement('div');
      pageBox.className = 'cellpage';
      var h = document.createElement('p');
      h.className = 'cellpage-title';
      h.textContent = t('page') + ' ' + (pi + 1);
      pageBox.appendChild(h);
      page.forEach(function (lineCells) {
        var row = document.createElement('div');
        row.className = 'cellrow';
        for (var i = 0; i < lineCells.length; i++) {
          row.appendChild(cellEl(flat[at]));
          at++;
        }
        pageBox.appendChild(row);
      });
      grid.appendChild(pageBox);
    });
    setCursor(Math.min(focusIndex, flat.length - 1), false);
    fitWidths();
  }

  /* "Fit a line on screen". The cells shrink until one line of the set cells-per-line fits
     the width of the grid, the dots shrink with them, and the dot numbers shrink only as far
     as they stay readable: below that they are left out, and the help line says why. If even
     the smallest readable cell cannot fit, nothing shrinks and the line still scrolls. */
  var NUM_FLOOR = 10;      /* px: the smallest a dot number may be and still be read */
  var CELL_FLOOR = 18;     /* px: the dot pattern itself needs this much width */
  var CELL_FULL = 40;      /* px: the full-size cell */

  function fitWidths() {
    var grid = $('cellgrid');
    if (!grid) return;
    grid.classList.remove('fit-nonum');
    grid.style.removeProperty('--cell-w');
    grid.style.removeProperty('--dots-w');
    grid.style.removeProperty('--dots-h');
    grid.style.removeProperty('--dot');
    grid.style.removeProperty('--num-size');
    var note = $('fit-note');
    if (!fitLine || !last) { if (note) note.textContent = ''; return; }
    if (grid.clientWidth < 60) return;
    var opts = settings();
    var avail = grid.clientWidth - 22;          /* 10px padding each side and a 1px border */
    /* the 1-2px gap between cells counts too, or the line comes out a few cells too wide */
    var row = grid.querySelector('.cellrow');
    var gap = 2;
    if (row) {
      var rg = getComputedStyle(row).columnGap;
      if (rg && rg !== 'normal') gap = parseFloat(rg);
      if (!isFinite(gap)) gap = 2;
    }
    /* the widest line in this result, never more than the cells-per-line setting: a page of
       short lines gets bigger cells than the setting alone would allow */
    var rows = grid.querySelectorAll('.cellrow'), longest = 0;
    for (var r = 0; r < rows.length; r++) longest = Math.max(longest, rows[r].children.length);
    var across = Math.min(opts.cols, longest || opts.cols);
    var want = Math.floor((avail - (across - 1) * gap) / across);
    if (want >= CELL_FULL) { if (note) note.textContent = ''; return; }
    if (want < CELL_FLOOR) { if (note) note.textContent = S('fitNoteNoRoom', { cols: opts.cols }); return; }
    var nums = grid.querySelectorAll('.num');
    var widest = 0;
    for (var i = 0; i < nums.length; i++) widest = Math.max(widest, nums[i].getBoundingClientRect().width);
    if (!widest) widest = 28;
    grid.style.setProperty('--cell-w', want + 'px');
    var dotsW = Math.min(16, want - 2);
    grid.style.setProperty('--dots-w', dotsW + 'px');
    grid.style.setProperty('--dots-h', Math.round(dotsW * 1.5) + 'px');
    grid.style.setProperty('--dot', Math.max(4, Math.round(dotsW * 0.44)) + 'px');
    var size = 11.52 * (want - 6) / widest;     /* the label shrinks with the cell */
    if (size >= NUM_FLOOR) {
      grid.style.setProperty('--num-size', size.toFixed(2) + 'px');
      if (note) note.textContent = '';
    } else {
      grid.classList.add('fit-nonum');
      if (note) note.textContent = S('fitNoteNumbers');
    }
  }

  /* Each cell is one plain element whose own text is what a screen reader says. The drawn
     dots are empty elements and the dot numbers are drawn by CSS from a data attribute, so
     nothing visual ever reaches the accessibility tree and nothing is aria-hidden. */
  function cellEl(entry) {
    var cell = document.createElement('span');
    cell.className = 'cell' + (entry.dots === '0' ? ' blank' : '');
    cell.dataset.i = String(flat.indexOf(entry));
    /* the drawing and the number strip are one presentational block, hidden from the
       accessibility tree at the smallest possible scope, so the cell exposes exactly
       one sentence and nothing else */
    var vis = document.createElement('span');
    vis.className = 'vis';
    vis.setAttribute('aria-hidden', 'true');
    var box = document.createElement('span');
    box.className = 'dots';
    for (var d = 1; d <= 6; d++) {
      var dot = document.createElement('span');
      dot.className = 'dot' + (entry.dots !== '0' && entry.dots.indexOf(String(d)) >= 0 ? ' on' : '');
      box.appendChild(dot);
    }
    var num = document.createElement('span');
    num.className = 'num';
    /* digits only: with hyphens a four-dot cell wraps inside a 20px column and the strip
       falls out of line with the drawing. The spoken name is separate: "1, 3, 4, 6". */
    num.textContent = entry.dots === '0' ? '\u00b7' : entry.dots;
    vis.appendChild(box);
    vis.appendChild(num);
    var said = document.createElement('span');
    said.className = 'sr-only';
    said.textContent = cellText(entry);
    cell.appendChild(vis);
    cell.appendChild(said);
    return cell;
  }

  /* The keyboard extra: the container has the one tab stop, arrows move a visible cursor
     and the cell under it is announced. The cell elements themselves never change. */
  function setCursor(i, announce) {
    var grid = $('cellgrid');
    if (!grid || !flat.length) return;
    var cells = grid.querySelectorAll('.cell');
    if (!cells.length) return;
    i = Math.max(0, Math.min(cells.length - 1, i));
    for (var k = 0; k < cells.length; k++) {
      if (k === i) cells[k].classList.add('cursor'); else cells[k].classList.remove('cursor');
    }
    focusIndex = i;
    if (announce) {
      var el = $('key-status');
      var said = { textContent: cellLabel(flat[i]) };
      if (el) el.textContent = said ? said.textContent : cells[i].textContent;
    }
    var r = cells[i].getBoundingClientRect();
    var box = grid.getBoundingClientRect();
    if (r.left < box.left || r.right > box.right) {
      grid.scrollLeft += (r.left - box.left) - 8;
    }
  }

  function moveCursor(delta, announce) {
    if (!flat.length) return;
    setCursor(focusIndex + delta, announce !== false);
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
    setCursor(cur + dir * lineLen, true);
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
    var box = $('outtext-box');
    if (box && !box.open) { $('outtext').textContent = ''; return; }
    var out = $('outtext');
    if (!out || !last) return;
    var lines = [];
    last.brf.pages.forEach(function (page, n) {
      lines.push('— ' + t('page') + ' ' + (n + 1) + ' —');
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
  function renderSummary() {
    if (!last) return;
    var opts = settings();
    var pagesText = last.brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: last.brf.pageCount });
    var tables = last.result.tables.map(function (x) {
      if (x === 'hi') return S('tableHiName');
      return x === 'en2' ? S('tableEn2Name') : S('tableEnName');
    });
    $('summary').textContent = S('summary', {
      chars: last.result.characters, cells: last.cells, pages: pagesText,
      cols: opts.cols, rows: opts.rows, tables: tables.join(' + ')
    });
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
    try { title.focus({ preventScroll: true }); } catch (e) { title.focus(); }
  }

  function translate(opts) {
    opts = opts || {};
    applyDetection(!opts.quiet);
    var text = ($('text') || {}).value || '';
    if (!text.trim()) {
      status(S('emptyInput'), 'bad');
      $('result').hidden = true;
      setActionsEnabled(false);
      if ($('text')) { $('text').focus(); }
      return;
    }
    if (grade === 'g2' && !(window.English2 && window.English2.status() === 'ready')) {
      /* first Grade 2 use: prepare the engine, then translate this same text */
      ensureGrade2(function () { translate(); });
      return;
    }
    var result = window.MixedBraille.translate(text, { grade: grade, lang: inputLang });
    if (!result.cells) {
      status(S('nothing'), 'bad');
      $('result').hidden = true;
      return;
    }
    var opts = settings();
    var brf = window.BRF.build(result.lines, opts);
    last = { cells: writtenCells(brf), brf: brf, result: result, scripts: scriptQueue(result), srcs: srcQueue(result, 'srcs'), units: srcQueue(result, 'units') };
    setActionsEnabled(true);
    focusIndex = 0;

    preferHindi = result.tables.indexOf('hi') >= 0;
    var tables = result.tables.map(function (x) {
      if (x === 'hi') return S('tableHiName');
      return x === 'en2' ? S('tableEn2Name') : S('tableEnName');
    });
    renderSummary();
    renderGrid();
    renderText();
    $('result').hidden = false;
    /* the grid only has a width once the result is on screen, so the fit is applied here,
       not inside renderGrid, or a result made while "Fit a line" is already on comes out
       at full size */
    fitWidths();

    /* one sentence, and focus goes to the result heading so the next thing heard is the
       result itself, not the rest of the form */
    var pagesWord = brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: brf.pageCount });
    status(S('ready', { chars: result.characters, cells: last.cells, pages: pagesWord }) +
      (result.warnings.length
        ? (result.warnings.length === 1
            ? S('readyWarnOne', { chars: warningNames(result) })
            : S('readyWarn', { n: result.warnings.length, chars: warningNames(result) }))
        : '') +
      tables.join(' + ') + '.', 'good');
    if (!opts.quiet) focusResult();
  }

  /* the characters that had no braille, named, so the reader knows which one it was */
  function warningNames(result) {
    var list = (result.warningChars || []).slice(0, 6);
    var text = list.join(' ');
    if ((result.warningChars || []).length > list.length) text += ' …';
    return text;
  }

  /* ---------- print ---------- */
  /* What goes to the printer is the .brf itself: ASCII braille, one character per cell, the
     same bytes the download carries, because the embosser translates ASCII to braille and
     knows nothing about the Unicode cells drawn on screen. Each page is laid out at the
     chosen paper size, one printed line per braille line, and the page number stays on the
     last line of the page where the .brf puts it. */
  var MARGIN_IN = 0.25;          /* the smallest margin a desktop printer will usually take */

  function paper() {
    var fixed = pageSize === 'custom' ? null : preset(pageSize);
    if (fixed && fixed.w && fixed.h) return { w: fixed.w, h: fixed.h };
    var first = (CFG.pageSizes || [])[0];
    return first && first.w ? { w: first.w, h: first.h } : { w: 11.5, h: 11 };
  }

  function buildPrintArea() {
    var area = $('print-area');
    if (!area || !last) return;
    var opts = settings();
    var p = paper();
    area.innerHTML = '';

    var pageW = (p.w - 2 * MARGIN_IN) * 72;                 /* printable width, points */
    var pageH = (p.h - 2 * MARGIN_IN) * 72;
    var cell = pageW / opts.cols;                           /* one braille cell, points */
    /* a hair under the exact division: an exact fit rounds up by a fraction of a point and
       pushes the last line of every page onto a page of its own */
    var line = (pageH / opts.rows) * 0.985;                 /* one braille line, points */
    /* a monospaced character is 0.6 em wide, so this makes `cols` of them fill the page */
    var size = cell / 0.6;
    if (size > line * 0.92) size = line * 0.92;             /* never taller than its line */

    area.style.setProperty('--print-size', size.toFixed(2) + 'pt');
    area.style.setProperty('--print-line', line.toFixed(2) + 'pt');
    area.style.setProperty('--print-width', pageW.toFixed(2) + 'pt');
    var sheet = document.getElementById('print-sheet-rule');
    if (sheet) sheet.textContent = '@page{size:' + p.w + 'in ' + p.h + 'in;margin:' + MARGIN_IN + 'in}';

    var pages = String(last.brf.text).split('\f');
    pages.forEach(function (chunk, n) {
      if (!chunk.length) return;
      var page = document.createElement('div');
      page.className = 'print-page';
      var rows = chunk.split('\r\n');
      while (rows.length && rows[rows.length - 1] === '') rows.pop();
      rows.forEach(function (text) {
        var l = document.createElement('div');
        l.className = 'print-line';
        l.textContent = text;
        page.appendChild(l);
      });
      area.appendChild(page);
    });
  }

  function printResult() {
    if (!last) return;
    buildPrintArea();
    window.print();
  }

  function download() {
    if (!last) return;
    var blob = new Blob([last.brf.text], { type: 'application/octet-stream' });
    var a = document.createElement('a');
    var name = (lastFileBase || CFG.filePrefix) + '-' + last.brf.cols + 'x' + last.brf.rows + '.brf';
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    status(S('downloading', {
      name: name,
      pages: last.brf.pageCount === 1 ? S('onePage') : S('manyPages', { n: last.brf.pageCount })
    }), 'good');
  }

  function clearAll() {
    $('text').value = '';
    $('result').hidden = true;
    last = null; flat = []; lastFileBase = ''; focusIndex = 0;
    setActionsEnabled(false);
    closeMore(false);
    fileStatus('');
    status(S('cleared'));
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
    if ($('file-txt')) $('file-txt').removeAttribute('aria-invalid');
    if ($('file-docx')) $('file-docx').removeAttribute('aria-invalid');
  }

  function loadTxt(file) {
    var reader = new FileReader();
    reader.onload = function () {
      $('text').value = String(reader.result || '');
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      translate();
    };
    reader.onerror = function () {
      fileFail('file-txt', S('fileError'));
    };
    reader.readAsText(file, 'utf-8');
  }

  async function loadDocx(file) {
    fileStatus(S('docxOpening', { name: file.name }));
    try {
      var text = await window.Docx.extract(file);
      if (!text.trim()) {
        fileFail('file-docx', S('docxEmpty'));
        return;
      }
      $('text').value = text;
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      translate();
    } catch (e) {
      fileFail('file-docx', (e && e.message === 'no DecompressionStream') ? S('docxNoStream') : S('docxBad'));
    }
  }

  /* ---------- language and reading mode ---------- */
  /* Every piece of text on the page comes from js/strings.js in the chosen language:
     one language at a time, never a bilingual pair. */
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = S('title');
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', S('description'));
    var wm = $('wordmark');
    if (wm && CFG.name) wm.textContent = CFG.name[lang] || CFG.name.en;
    var nodes = document.querySelectorAll('[data-t]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = S(nodes[i].getAttribute('data-t'));
    var aria = document.querySelectorAll('[data-t-aria]');
    for (var k = 0; k < aria.length; k++) aria[k].setAttribute('aria-label', S(aria[k].getAttribute('data-t-aria')));
    var grid = $('cellgrid');
    if (grid) grid.setAttribute('aria-label', S('cellGridLabel'));
    var out = $('outtext');
    if (out) out.setAttribute('aria-label', S('outtextLabel'));
    var hi = $('lang-hi'), en = $('lang-en');
    if (hi) hi.setAttribute('aria-pressed', lang === 'hi' ? 'true' : 'false');
    if (en) en.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
  }

  function setLang(next, announce) {
    lang = next === 'hi' ? 'hi' : 'en';
    buildPageSizes();
    try { sessionStorage.setItem('bp.lang', lang); } catch (e) {}
    applyLang();
    renderSummary();
    renderGrid();
    renderText();
    if (announce) status(S('langAnnounce'), 'good');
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

  function setTranslationLang(l, announce) {
    inputLang = l === 'hi' ? 'hi' : 'en';
    if (announce) {
      var el = $('input-lang-status');
      if (el) el.textContent = S(inputLang === 'hi' ? 'inputLangSayHi' : 'inputLangSayEn');
    }
  }

  /* Called when text arrives: typing, paste, a file, the sample. */
  function applyDetection(announce) {
    var found = detectLang($('text') ? $('text').value : '');
    if (found && found !== contentLang) setBoxLang(found);
    var want = inputMode === 'auto' ? (found || inputLang) : inputMode;
    if (want !== inputLang) setTranslationLang(want, !!announce && inputMode === 'auto');
  }

  function setMode(next) {
    mode = next === 'letters' ? 'letters' : 'dots';
    try { sessionStorage.setItem('bp.mode', mode); } catch (e) {}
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

  function setGrade(next, announce) {
    var opt = gradeOption(next);
    if (!opt) return;
    grade = next === 'g2' ? 'g2' : 'g1';
    try { sessionStorage.setItem('bp.grade', grade); } catch (e) {}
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

  /* The Grade 2 engine is our own liblouis 3.40.0 wasm, shipped in js/liblouis/. Nothing is
     fetched until the reader asks for Grade 2 for the first time; Hindi and Grade 1 never
     wait for it. If it cannot load, Grade 2 goes away and one line says why. */
  var grade2Callbacks = [];

  function ensureGrade2(afterReady, quiet) {
    if (!window.English2) {
      gradeFailed(S('gradeMissing'));
      return;
    }
    if (window.English2.status() === 'ready') { if (afterReady) afterReady(); return; }
    if (window.English2.status() === 'failed') { gradeFailed(window.English2.info().error); return; }
    if (afterReady) grade2Callbacks.push(afterReady);
    if (window.English2.status() === 'loading') return;

    if (!quiet) status(S('gradePreparing'), 'good');
    gradeNote(S('gradeNotePreparing'));

    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    window.English2.load().then(function (st) {
      var ms = Math.round(((window.performance && performance.now) ? performance.now() : Date.now()) - t0);
      var cbs = grade2Callbacks.slice();
      grade2Callbacks = [];
      if (st.status === 'ready') {
        var opt = gradeOption('g2');
        if (opt) opt.textContent = S('gradeG2');
        gradeNote(S('gradeNoteReady', { version: st.version, ms: ms }));
        cbs.forEach(function (fn) { try { fn(); } catch (e) {} });
      } else {
        gradeFailed(st.error);
      }
    }, function (err) { gradeFailed(err && err.message ? err.message : String(err)); });
  }

  function gradeNote(text) {
    var n = $('grade-note');
    if (n) n.textContent = text;
  }

  function gradeFailed(reason) {
    var sel = $('grade'), opt = gradeOption('g2');
    if (opt) opt.remove();
    if (sel) sel.value = 'g1';
    var wasG2 = grade === 'g2';
    grade = 'g1';
    gradeNote(S('gradeFailedNote', { reason: reason }));
    status(S('gradeFailedStatus'), 'bad');
    var cbs = grade2Callbacks.slice();
    grade2Callbacks = [];
    if (wasG2) cbs.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  /* ---------- the front door: one press, a real result ---------- */
  var SAMPLE = 'नमस्ते! ब्रेल पढ़ना सीखना आसान है।\nThe child reads braille every day.';

  function trySample() {
    var ta = $('text');
    if (!ta) return;
    ta.value = SAMPLE;
    translate();
  }

  function gotoText() {
    var ta = $('text');
    if (!ta) return;
    if (ta.scrollIntoView) ta.scrollIntoView({ block: 'center' });
    ta.focus();
  }

  /* ---------- More: the download and the print, out of the middle of the page ---------- */
  /* A disclosure, not a menu widget: one button that says whether it is open, and two plain
     buttons under it. Enter or Space opens it and puts focus on the first item, Tab moves
     between the items, Escape closes it and puts focus back on More, and tabbing past the
     last item closes it and carries on into the page instead of trapping focus. */
  function moreParts() { return { wrap: $('more-wrap'), btn: $('btn-more'), menu: $('more-menu') }; }
  function moreOpen() { var m = moreParts(); return !!(m.menu && !m.menu.hidden); }
  function moreFirst() {
    var m = moreParts();
    if (!m.menu) return null;
    var items = m.menu.querySelectorAll('button');
    for (var i = 0; i < items.length; i++) if (!items[i].disabled) return items[i];
    return items[0] || null;
  }
  function openMore() {
    var m = moreParts();
    if (!m.btn || !m.menu) return;
    m.menu.hidden = false;
    m.btn.setAttribute('aria-expanded', 'true');
    var first = moreFirst();
    if (first) first.focus();
  }
  function closeMore(returnFocus) {
    var m = moreParts();
    if (!m.btn || !m.menu || m.menu.hidden) return;
    m.menu.hidden = true;
    m.btn.setAttribute('aria-expanded', 'false');
    if (returnFocus) m.btn.focus();
  }
  /* Nothing to download or print until there is a result, so the items stay disabled until
     there is one rather than sitting there doing nothing. */
  function setActionsEnabled(on) {
    ['btn-brf', 'btn-print'].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = !on;
    });
  }

  function wire() {
    $('btn-translate').addEventListener('click', translate);
    if ($('btn-sample')) $('btn-sample').addEventListener('click', trySample);
    if ($('btn-goto-text')) $('btn-goto-text').addEventListener('click', gotoText);
    if ($('btn-back-text')) $('btn-back-text').addEventListener('click', function (ev) {
      ev.preventDefault();
      gotoText();
    });
    $('btn-clear').addEventListener('click', clearAll);
    /* close first, put focus back on More, then do the work: the item that was used is off
       the screen by the time the download or the print dialog takes over */
    if ($('btn-brf')) $('btn-brf').addEventListener('click', function () { closeMore(true); download(); });
    if ($('btn-print')) $('btn-print').addEventListener('click', function () { closeMore(true); printResult(); });
    if ($('btn-more')) {
      var moreWrap = $('more-wrap');
      $('btn-more').addEventListener('click', function () { if (moreOpen()) closeMore(true); else openMore(); });
      $('btn-more').addEventListener('keydown', function (ev) {
        if ((ev.key === 'ArrowDown' || ev.key === 'Down') && !moreOpen()) { ev.preventDefault(); openMore(); }
      });
      if (moreWrap) {
        /* focus leaving the disclosure closes it, so Tab from the last item just moves on */
        moreWrap.addEventListener('focusout', function (ev) {
          if (!moreWrap.contains(ev.relatedTarget)) closeMore(false);
        });
        document.addEventListener('click', function (ev) {
          if (moreOpen() && !moreWrap.contains(ev.target)) closeMore(false);
        });
      }
      document.addEventListener('keydown', function (ev) {
        if ((ev.key === 'Escape' || ev.key === 'Esc') && moreOpen()) { ev.preventDefault(); closeMore(true); }
      });
    }

    $('lang-hi').addEventListener('click', function () { setLang('hi', true); });
    $('lang-en').addEventListener('click', function () { setLang('en', true); });
    if ($('grade')) $('grade').addEventListener('change', function () { setGrade(this.value, true); });
    if ($('mode')) $('mode').addEventListener('change', function () { setMode(this.value); });
    if ($('outtext-box')) $('outtext-box').addEventListener('toggle', function () { if (this.open) renderText(); });

    $('file-txt').addEventListener('change', function () {
      document.querySelectorAll('.btn.file').forEach(function (el) { el.classList.remove('bad'); });
      clearFileError();
      if (this.files && this.files[0]) loadTxt(this.files[0]);
    });
    $('file-docx').addEventListener('change', function () {
      document.querySelectorAll('.btn.file').forEach(function (el) { el.classList.remove('bad'); });
      clearFileError();
      if (this.files && this.files[0]) loadDocx(this.files[0]);
    });

    if ($('input-lang')) $('input-lang').addEventListener('change', function () {
      inputMode = this.value === 'hi' || this.value === 'en' ? this.value : 'auto';
      try { sessionStorage.setItem('bp.inputmode', inputMode); } catch (e) {}
      var said = $('input-lang-status');
      if (said) said.textContent = '';
      if (inputMode !== 'auto') setTranslationLang(inputMode, false);
      else applyDetection(false);
      if (last) translate({ quiet: true });
    });
    if ($('text')) $('text').addEventListener('input', function () { applyDetection(true); });

    if ($('fitline')) $('fitline').addEventListener('change', function () {
      fitLine = !!this.checked;
      try { sessionStorage.setItem('bp.fit', fitLine ? '1' : '0'); } catch (e) {}
      fitWidths();
    });
    var fitTimer = null;
    window.addEventListener('resize', function () {
      if (fitTimer) clearTimeout(fitTimer);
      fitTimer = setTimeout(fitWidths, 150);
    });

    ['cols', 'rows', 'pagenums'].forEach(function (id) {
      $(id).addEventListener('change', function () { relayoutResult(); });
    });
    if ($('pagesize')) $('pagesize').addEventListener('change', function () {
      applyPageSize(this.value, true);
    });

    /* the grid: arrows move one cell at a time in reading order */
    $('cellgrid').addEventListener('keydown', function (ev) {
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
    $('cellgrid').addEventListener('focus', function () { setCursor(focusIndex, true); });

    $('text').addEventListener('keydown', function (ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); translate(); }
    });

    var savedLang = null, savedMode = null;
    try { savedLang = sessionStorage.getItem('bp.lang'); savedMode = sessionStorage.getItem('bp.mode'); } catch (e) {}
    setLang(savedLang === 'hi' ? 'hi' : 'en', false);
    setMode(savedMode === 'letters' ? 'letters' : 'dots');

    /* Nothing of the Grade 2 engine is fetched here: it loads the first time a reader
       chooses Grade 2 or translates with it. Hindi and Grade 1 never wait for it. */
    var savedSize = null;
    try { savedSize = sessionStorage.getItem('bp.pagesize'); } catch (e) {}
    pageSize = (savedSize === 'custom' || preset(savedSize) || displayPreset(savedSize)) ? savedSize : (CFG.pageSizes[0] || {}).id || 'custom';
    buildPageSizes();
    applyPageSize(pageSize, false);

    var savedInput = null;
    try { savedInput = sessionStorage.getItem('bp.inputmode'); } catch (e) {}
    if (savedInput === 'hi' || savedInput === 'en' || savedInput === 'auto') inputMode = savedInput;
    if ($('input-lang')) $('input-lang').value = inputMode;
    setTranslationLang(inputMode === 'auto' ? 'en' : inputMode, false);

    var savedFit = null;
    try { savedFit = sessionStorage.getItem('bp.fit'); } catch (e) {}
    fitLine = savedFit === '1';
    if ($('fitline')) $('fitline').checked = fitLine;

    var savedGrade = null;
    try { savedGrade = sessionStorage.getItem('bp.grade'); } catch (e) {}
    if (savedGrade === 'g2' && window.English2 && window.English2.status() === 'ready') setGrade('g2', false);
  }

  function ensurePrintArea() {
    if ($('print-area')) return;
    var area = document.createElement('div');
    area.id = 'print-area';
    area.setAttribute('aria-hidden', 'true');
    document.body.appendChild(area);
    var style = document.createElement('style');
    style.id = 'print-sheet-rule';
    document.head.appendChild(style);
  }
  ensurePrintArea();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
