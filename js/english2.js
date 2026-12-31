/* English braille Grade 2 (contracted UEB), translated by liblouis 3.40.0 compiled to
   WebAssembly and shipped with this page. Nothing is fetched from a third party: the
   glue, the binary and every table the Grade 2 table includes live in js/liblouis/.

   The module is loaded only when it is needed, and its state is honest: until it is
   ready, or if it fails, English2.status says so and the page offers Grade 1 only. */
(function (root) {
  "use strict";

  var BASE = "js/liblouis/";
  var TABLES = [
    "en-ueb-g2.ctb", "en-ueb-g1.ctb", "en-ueb-chardefs.uti", "en-ueb-math.ctb",
    "text_nabcc.dis", "unicode.dis", "en-us-brf.dis", "spaces.uti",
    "latinLetterDef6Dots.uti", "latinUppercaseComp6.uti", "braille-patterns.cti"
  ];
  /* Grade 2 with the Unicode display table: the output comes back as U+2800..U+28FF,
     one character per cell, so the cell value is read straight off the character. */
  var TABLE_LIST = "/tables/unicode.dis,/tables/en-ueb-g2.ctb";

  var state = { status: "idle", error: "", ms: 0, module: null, version: "" };

  function dotOf(ch) {
    var n = ch.codePointAt(0) - 0x2800;
    if (!(n >= 0 && n <= 255)) return null;
    if (n === 0) return "0";
    var out = "";
    for (var d = 1; d <= 8; d++) if (n & (1 << (d - 1))) out += d;
    return out;
  }

  function script(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error("ग्रेड 2 इंजन की फ़ाइल नहीं खुली: " + src)); };
      document.head.appendChild(s);
    });
  }

  function fetchTable(name) {
    return fetch(BASE + "tables/" + name, { cache: "force-cache" }).then(function (r) {
      if (!r.ok) throw new Error("तालिका नहीं मिली: " + name);
      return r.arrayBuffer().then(function (buf) { return { name: name, bytes: new Uint8Array(buf) }; });
    });
  }

  function load() {
    if (state.status === "ready") return Promise.resolve(state);
    if (state.status === "loading") return state.promise;
    state.status = "loading";
    var t0 = (root.performance && performance.now) ? performance.now() : Date.now();

    state.promise = script(BASE + "liblouis.js")
      .then(function () {
        if (typeof root.createLiblouis !== "function") throw new Error("ग्रेड 2 इंजन लोड नहीं हुआ।");
        return root.createLiblouis({
          locateFile: function (p) { return BASE + p; },
          print: function () {}, printErr: function () {}
        });
      })
      .then(function (M) {
        state.module = M;
        try { M.FS.mkdir("/tables"); } catch (e) { /* already there */ }
        return Promise.all(TABLES.map(fetchTable));
      })
      .then(function (tables) {
        tables.forEach(function (t) { state.module.FS.writeFile("/tables/" + t.name, t.bytes); });
        /* prove it really translates before calling the engine ready */
        var probe = root.English2._raw("the");
        if (!probe) throw new Error("इंजन चालू हुआ पर अनुवाद ख़ाली लौटा।");
        state.version = state.module.ccall("lw_version", "string", [], []);
        state.status = "ready";
        state.ms = Math.round(((root.performance && performance.now) ? performance.now() : Date.now()) - t0);
        return state;
      })
      .catch(function (err) {
        state.status = "failed";
        state.error = (err && err.message) ? err.message : String(err);
        state.ms = Math.round(((root.performance && performance.now) ? performance.now() : Date.now()) - t0);
        return state;
      });

    return state.promise;
  }

  /* raw liblouis translation of one string, as dot strings */
  function _raw(text) {
    if (!state.module) return null;
    var out = state.module.ccall("lw_translate", "string", ["string", "string"], [TABLE_LIST, text]);
    if (out === null || out === undefined) return null;
    var cells = [];
    for (var i = 0; i < out.length; i++) {
      var d = dotOf(out[i]);
      if (d === null) continue;
      cells.push(d);
    }
    return cells;
  }

  /* The mapping form of the same translation: liblouis fills inputPos, which says for each
     output cell where in the input it came from. That is what lets a cell say the word it
     stands for ("quick" for the q contraction) instead of its letter. Returns null when the
     engine cannot give the mapping, so the caller can fall back rather than guess. */
  function _map(text) {
    if (!state.module) return null;
    var M = state.module;
    if (!M.HEAPU8 || !M._malloc || !M._free) return null;
    var src = String(text == null ? "" : text);
    var n = src.length;
    if (!n) return { cells: [], cellPos: [], charCell: [], outLen: 0 };
    var i, code;
    for (i = 0; i < n; i++) {
      code = src.charCodeAt(i);
      if (code > 0xFFFF) return null;   /* one widechar cannot carry it */
    }
    var heap = M.HEAPU8;
    var H16 = new Uint16Array(heap.buffer), H32 = new Uint32Array(heap.buffer), I32 = new Int32Array(heap.buffer);
    var maxOut = n * 8 + 64;
    var pIn = M._malloc(n * 2), pOut = M._malloc(maxOut * 2),
        pInLen = M._malloc(4), pOutLen = M._malloc(4),
        pInPos = M._malloc(maxOut * 4), pOutPos = M._malloc(maxOut * 4);
    var ok = 0, outLen = 0, cells = [], cellPos = [], charCell = [];
    try {
      if (!pIn || !pOut || !pInLen || !pOutLen || !pInPos || !pOutPos) return null;
      for (i = 0; i < n; i++) H16[(pIn >> 1) + i] = src.charCodeAt(i);
      H32[pInLen >> 2] = n;
      H32[pOutLen >> 2] = maxOut;
      for (i = 0; i < maxOut; i++) { I32[(pInPos >> 2) + i] = -1; I32[(pOutPos >> 2) + i] = -1; }
      ok = M.ccall("lou_translate", "number",
        ["string", "number", "number", "number", "number", "number", "number", "number", "number", "number"],
        [TABLE_LIST, pIn, pInLen, pOut, pOutLen, 0, 0, pInPos, pOutPos, 0]);
      if (!ok) return null;
      outLen = H32[pOutLen >> 2];
      if (!(outLen > 0 && outLen <= maxOut)) return null;
      for (i = 0; i < outLen; i++) {
        var d = dotOf(String.fromCharCode(H16[(pOut >> 1) + i]));
        if (d === null) return null;
        cells.push(d);
        /* the engine writes the per-cell input positions at the pointer that sits in the
           outputPos slot of this build's signature, and the per-character cell positions at
           the inputPos slot. Checked against known words: "the cat" gives 0, 3, 4, 5, 6 for
           its five cells, and "together" gives 0, 0, 0. */
        cellPos.push(I32[(pOutPos >> 2) + i]);
      }
      for (i = 0; i < n; i++) charCell.push(I32[(pInPos >> 2) + i]);
    } finally {
      if (pIn) M._free(pIn); if (pOut) M._free(pOut);
      if (pInLen) M._free(pInLen); if (pOutLen) M._free(pOutLen);
      if (pInPos) M._free(pInPos); if (pOutPos) M._free(pOutPos);
    }
    return { cells: cells, cellPos: cellPos, charCell: charCell, outLen: outLen };
  }

  /* The other direction, with the same table: liblouis reads contracted braille back to
     text. It is a best guess rather than a certainty — a letter standing before a full stop
     can be read as a contraction — so the page says so wherever it uses it. */
  function back(braille) {
    if (state.status !== "ready") return "";
    var out = state.module.ccall("lw_back", "string", ["string", "string"], [TABLE_LIST, String(braille)]);
    return out === null || out === undefined ? "" : String(out);
  }

  function translate(text) {
    if (state.status !== "ready") throw new Error("ग्रेड 2 इंजन तैयार नहीं है।");
    var cells = _raw(String(text));
    if (cells === null) return { cells: [], warnings: ["?"] };
    return { cells: cells, warnings: [] };
  }

  root.English2 = {
    load: load,
    translate: translate,
    back: back,
    _map: _map,
    _raw: _raw,
    status: function () { return state.status; },
    info: function () { return { status: state.status, error: state.error, ms: state.ms, version: state.version }; }
  };
}(typeof self !== "undefined" ? self : this));
