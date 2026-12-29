/* Braille portal. Everything runs in the page: no server, no storage on a server, no tracking. */
(function () {
  "use strict";

  var CFG = window.PORTAL || { defaults: { cols: 40, rows: 25, pageNumbers: true } };
  var $ = function (id) { return document.getElementById(id); };

  var last = null;              /* { cells, brf, result } */
  var lastFileBase = "";
  var lang = 'hi';              /* how the output speaks */
  var mode = 'dots';            /* 'dots' or 'letters' */
  var grade = 'g1';             /* 'g1' uncontracted, 'g2' contracted English */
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
    for (k in HI) {
      if (/[\u0966-\u096F]/.test(k)) continue;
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

  function letterOf(dots) {
    if (dots === '0') return '';
    if (REV_HI[dots]) return REV_HI[dots];
    if (REV_EN[dots]) return REV_EN[dots];
    return '';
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
  function t(key, a, b) {
    var hi = lang === 'hi';
    var S = {
      dot: hi ? 'डॉट' : 'dot',
      dots: hi ? 'डॉट' : 'dots',
      blank: hi ? 'ख़ाली सेल' : 'blank cell',
      line: hi ? 'पंक्ति' : 'line',
      cell: hi ? 'सेल' : 'cell',
      of: hi ? '/' : 'of',
      word: hi ? 'शब्द' : 'word',
      page: hi ? 'पृष्ठ' : 'page',
      modeDots: hi ? 'पढ़ने का तरीका: डॉट' : 'Reading mode: dots',
      modeLetters: hi ? 'पढ़ने का तरीका: अक्षर' : 'Reading mode: letters',
      langHi: hi ? 'अब हिंदी में सुनाई देगा' : 'Now speaking in Hindi',
      langEn: hi ? 'Now speaking in English' : 'Now speaking in English'
    };
    return S[key];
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

  function settings() {
    var cols = parseInt(($('cols') || {}).value, 10);
    var rows = parseInt(($('rows') || {}).value, 10);
    if (!(cols >= 10 && cols <= 100)) cols = CFG.defaults.cols;
    if (!(rows >= 4 && rows <= 60)) rows = CFG.defaults.rows;
    return { cols: cols, rows: rows, pageNumbers: !!($('pagenums') && $('pagenums').checked) };
  }

  /* ---------- cell labels ---------- */
  function cellLabel(entry) {
    var hi = lang === 'hi';
    var pos = t('line') + ' ' + entry.line + ', ' + t('cell') + ' ' + entry.index + ' ' + t('of') + ' ' + entry.lineLen;
    if (entry.dots === '0') return pos + ': ' + t('blank');
    var what;
    if (mode === 'dots') {
      what = t('dots') + ' ' + entry.dots.split('').join(' ');
    } else {
      var ch = entry.letter || letterOf(entry.dots);
      var sign = signName(entry.dots);
      what = ch ? (hi ? ch : ch) : (sign || (t('dots') + ' ' + entry.dots.split('').join(' ')));
      if (entry.wordStart && entry.word && entry.word.length > 1) {
        what += ', ' + t('word') + ' ' + entry.word;
      }
    }
    return pos + ': ' + what;
  }

  /* ---------- the grid: one element per cell, arrow keys move between them ---------- */
  function buildFlat(brf) {
    var out = [];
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
        var wordAt = {}, startAt = {}, letterAt = {};
        runs.forEach(function (run) {
          var w = '', prev = '';
          run.forEach(function (idx) {
            var ch = letterOf(lineCells[idx]);
            if (MATRA[ch] !== undefined && isConsonantChar(prev)) ch = MATRA[ch];
            letterAt[idx] = ch;
            w += ch;
            prev = ch;
          });
          wordAt[run[0]] = w;
          startAt[run[0]] = true;
        });
        for (var k = 0; k < lineCells.length; k++) {
          out.push({
            page: pi + 1, line: li + 1, index: k + 1, lineLen: lineCells.length,
            dots: lineCells[k], letter: letterAt[k] || letterOf(lineCells[k]),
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
    flat = buildFlat(last.brf);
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
       falls out of line with the drawing. The spoken name still says "डॉट 1 3 4 6". */
    num.textContent = entry.dots === '0' ? '\u00b7' : entry.dots;
    vis.appendChild(box);
    vis.appendChild(num);
    var said = document.createElement('span');
    said.className = 'sr-only';
    said.textContent = cellLabel(entry);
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
      var said = cells[i].querySelector('.sr-only');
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
      if (said) said.textContent = cellLabel(flat[i]);
    }
  }

  /* ---------- the whole result as text (for copying and for BRF checking) ---------- */
  function renderText() {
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
  function translate() {
    var text = ($('text') || {}).value || '';
    if (!text.trim()) {
      status('पहले पाठ डालिए, फिर अनुवाद दबाइए। · Put some text in first.', 'bad');
      $('result').hidden = true;
      return;
    }
    if (grade === 'g2' && !(window.English2 && window.English2.status() === 'ready')) {
      /* first Grade 2 use: prepare the engine, then translate this same text */
      ensureGrade2(function () { translate(); });
      return;
    }
    var result = window.MixedBraille.translate(text, { grade: grade });
    if (!result.cells) {
      status('इस पाठ में ऐसा कुछ नहीं मिला जिसका ब्रेल बन सके। · Nothing here could be turned into braille.', 'bad');
      $('result').hidden = true;
      return;
    }
    var opts = settings();
    var brf = window.BRF.build(result.lines, opts);
    last = { cells: writtenCells(brf), brf: brf, result: result };
    focusIndex = 0;

    var tables = result.tables.map(function (x) {
      if (x === 'hi') return 'भारती ब्रेल 2.1';
      return x === 'en2' ? 'UEB ग्रेड 2' : 'UEB ग्रेड 1';
    });
    $('summary').textContent = result.characters + ' अक्षर · ' + last.cells + ' सेल · ' + brf.pageCount + ' पृष्ठ · ' +
      opts.cols + ' × ' + opts.rows + ' · ' + tables.join(' + ');
    renderGrid();
    renderText();
    $('result').hidden = false;

    var said = 'अनुवाद तैयार। ' + result.characters + ' अक्षर, ' + last.cells + ' सेल, ' + brf.pageCount + ' पृष्ठ। ' +
      (result.warnings.length ? result.warnings.length + ' अक्षर ऐसे थे जिनका ब्रेल नहीं बना। ' : '') +
      'सेल दर सेल पढ़ने के लिए नतीजे के अंदर तीर कुंजियों से चलिए।';
    status(said, 'good');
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
    status('.brf फ़ाइल डाउनलोड हो रही है: ' + name + ' (' + last.brf.pageCount + ' पृष्ठ)। · Downloading ' + name, 'good');
  }

  function clearAll() {
    $('text').value = '';
    $('result').hidden = true;
    last = null; flat = []; lastFileBase = ''; focusIndex = 0;
    fileStatus('');
    status('साफ़ हो गया। · Cleared.');
    $('text').focus();
  }

  /* ---------- files ---------- */
  function loadTxt(file) {
    var reader = new FileReader();
    reader.onload = function () {
      $('text').value = String(reader.result || '');
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      fileStatus(file.name + ' पढ़ ली गई · loaded (' + $('text').value.length + ' अक्षर)');
      status(file.name + ' पढ़ ली गई। अब अनुवाद दबाइए। · Loaded. Now press Translate.');
    };
    reader.onerror = function () {
      fileStatus('');
      status('फ़ाइल नहीं पढ़ी जा सकी। · The file could not be read.', 'bad');
    };
    reader.readAsText(file, 'utf-8');
  }

  async function loadDocx(file) {
    fileStatus(file.name + ' खोली जा रही है…');
    try {
      var text = await window.Docx.extract(file);
      if (!text.trim()) {
        fileStatus('');
        status('इस .docx में पाठ नहीं मिला। · No text found in this .docx.', 'bad');
        return;
      }
      $('text').value = text;
      lastFileBase = (file.name || '').replace(/\.[^.]+$/, '');
      fileStatus(file.name + ' पढ़ ली गई · loaded (' + text.length + ' अक्षर)');
      status(file.name + ' से ' + text.length + ' अक्षर मिले। अब अनुवाद दबाइए। · Loaded. Now press Translate.');
    } catch (e) {
      fileStatus('');
      var why = (e && e.message === 'no DecompressionStream')
        ? 'यह ब्राउज़र .docx नहीं खोल सकता। पाठ कॉपी करके बॉक्स में चिपका दीजिए।'
        : 'यह फ़ाइल .docx नहीं लगती, या वह ख़राब है। पाठ कॉपी करके बॉक्स में चिपका दीजिए।';
      status(why + ' · This browser could not open the .docx; paste the text instead.', 'bad');
    }
  }

  /* ---------- language and reading mode ---------- */
  function setLang(next, announce) {
    lang = next === 'en' ? 'en' : 'hi';
    try { sessionStorage.setItem('bp.lang', lang); } catch (e) {}
    document.documentElement.lang = lang;
    var hi = $('lang-hi'), en = $('lang-en');
    if (hi) hi.setAttribute('aria-pressed', lang === 'hi' ? 'true' : 'false');
    if (en) en.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
    var d = $('mode-dots'), l = $('mode-letters');
    if (d) d.nextElementSibling.textContent = lang === 'hi' ? 'डॉट (2 3 4)' : 'dots (2 3 4)';
    if (l) l.nextElementSibling.textContent = lang === 'hi' ? 'अक्षर (स, म, त)' : 'letters (s, m, t)';
    var grid = $('cellgrid');
    if (grid) grid.setAttribute('aria-label', lang === 'hi' ? 'ब्रेल नतीजा, सेल दर सेल' : 'Braille result, cell by cell');
    relabel();
    renderText();
    if (announce) status(lang === 'hi' ? 'अब हिंदी में सुनाई देगा। · Now speaking in Hindi' : 'Now speaking in English.', 'good');
  }

  function setMode(next, announce) {
    mode = next === 'letters' ? 'letters' : 'dots';
    try { sessionStorage.setItem('bp.mode', mode); } catch (e) {}
    var d = $('mode-dots'), l = $('mode-letters');
    if (d) d.checked = mode === 'dots';
    if (l) l.checked = mode === 'letters';
    relabel();
    if (announce) status(mode === 'dots' ? t('modeDots') : t('modeLetters'), 'good');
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
        if (announce) status('अंग्रेज़ी अब ग्रेड 2 में लिखी जाएगी, संक्षिप्त रूपों के साथ। हिंदी ग्रेड 1 ही रहेगी। · English will be Grade 2 (contracted).', 'good');
      } else {
        /* nothing is fetched until the reader actually asks for Grade 2 */
        ensureGrade2(function () {
          if (announce) status('ग्रेड 2 तैयार है। अंग्रेज़ी अब संक्षिप्त रूपों के साथ लिखी जाएगी। · Grade 2 is ready.', 'good');
        }, true);
      }
      return;
    }
    if (announce) status('अंग्रेज़ी अब ग्रेड 1 में लिखी जाएगी, हर अक्षर पूरा। · English will be Grade 1 (uncontracted).', 'good');
  }

  /* The Grade 2 engine is our own liblouis 3.40.0 wasm, shipped in js/liblouis/. Nothing is
     fetched until the reader asks for Grade 2 for the first time; Hindi and Grade 1 never
     wait for it. If it cannot load, Grade 2 goes away and one line says why. */
  var grade2Callbacks = [];

  function ensureGrade2(afterReady, quiet) {
    if (!window.English2) {
      gradeFailed('इंजन की फ़ाइल नहीं मिली');
      return;
    }
    if (window.English2.status() === 'ready') { if (afterReady) afterReady(); return; }
    if (window.English2.status() === 'failed') { gradeFailed(window.English2.info().error); return; }
    if (afterReady) grade2Callbacks.push(afterReady);
    if (window.English2.status() === 'loading') return;

    if (!quiet) status('ग्रेड 2 का इंजन तैयार हो रहा है… पहली बार एक सेकंड लगता है, फिर हमेशा तैयार। · Preparing the Grade 2 engine (first time only).', 'good');
    var note = $('grade-note');
    if (note) note.textContent = 'इंजन तैयार हो रहा है… · Preparing the Grade 2 engine…';

    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    window.English2.load().then(function (st) {
      var ms = Math.round(((window.performance && performance.now) ? performance.now() : Date.now()) - t0);
      var cbs = grade2Callbacks.slice();
      grade2Callbacks = [];
      if (st.status === 'ready') {
        var opt = gradeOption('g2');
        if (opt) opt.textContent = 'ग्रेड 2 — संक्षिप्त (contracted)';
        gradeNote('हिंदी हमेशा ग्रेड 1 ही रहती है: भारती ब्रेल में संक्षिप्त रूप होते ही नहीं। ग्रेड 2 सिर्फ़ अंग्रेज़ी पर लगता है। (liblouis ' + st.version + ', ' + ms + ' मिलीसेकंड में तैयार)');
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
    gradeNote('ग्रेड 2 इस समय उपलब्ध नहीं है (' + reason + ')। अंग्रेज़ी ग्रेड 1 और हिंदी पहले की तरह काम करते हैं। · Grade 2 is unavailable right now; Grade 1 English and Hindi work as before.');
    status('ग्रेड 2 लोड नहीं हो सका, इसलिए वह विकल्प हटा दिया गया है। बाक़ी सब चलता है। · Grade 2 could not load, so it has been removed. Everything else still works.', 'bad');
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
    var r = $('result');
    if (r && !r.hidden) {
      if (r.scrollIntoView) r.scrollIntoView({ block: 'start' });
      var title = $('result-title');
      if (title) { title.setAttribute('tabindex', '-1'); title.focus(); }
    }
  }

  function gotoText() {
    var ta = $('text');
    if (!ta) return;
    if (ta.scrollIntoView) ta.scrollIntoView({ block: 'center' });
    ta.focus();
  }

  function wire() {
    $('btn-translate').addEventListener('click', translate);
    if ($('btn-sample')) $('btn-sample').addEventListener('click', trySample);
    if ($('btn-goto-text')) $('btn-goto-text').addEventListener('click', gotoText);
    $('btn-clear').addEventListener('click', clearAll);
    $('btn-brf').addEventListener('click', download);

    $('lang-hi').addEventListener('click', function () { setLang('hi', true); });
    $('lang-en').addEventListener('click', function () { setLang('en', true); });
    if ($('grade')) $('grade').addEventListener('change', function () { setGrade(this.value, true); });
    $('mode-dots').addEventListener('change', function () { setMode('dots', true); });
    $('mode-letters').addEventListener('change', function () { setMode('letters', true); });

    $('file-txt').addEventListener('change', function () { if (this.files && this.files[0]) loadTxt(this.files[0]); });
    $('file-docx').addEventListener('change', function () { if (this.files && this.files[0]) loadDocx(this.files[0]); });

    ['cols', 'rows', 'pagenums'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        if (!last) return;
        var opts = settings();
        last.brf = window.BRF.build(last.result.lines, opts);
        last.cells = writtenCells(last.brf);
        $('summary').textContent = last.result.characters + ' अक्षर · ' + last.cells + ' सेल · ' +
          last.brf.pageCount + ' पृष्ठ · ' + opts.cols + ' × ' + opts.rows;
        renderGrid();
        renderText();
        status('सेटिंग बदली: ' + opts.cols + ' × ' + opts.rows + ', ' + last.brf.pageCount + ' पृष्ठ। · Settings changed.', 'good');
      });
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
    setLang(savedLang || 'hi', false);
    setMode(savedMode || 'dots', false);

    /* Nothing of the Grade 2 engine is fetched here: it loads the first time a reader
       chooses Grade 2 or translates with it. Hindi and Grade 1 never wait for it. */
    var savedGrade = null;
    try { savedGrade = sessionStorage.getItem('bp.grade'); } catch (e) {}
    if (savedGrade === 'g2' && window.English2 && window.English2.status() === 'ready') setGrade('g2', false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
