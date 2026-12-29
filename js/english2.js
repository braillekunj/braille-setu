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

  function translate(text) {
    if (state.status !== "ready") throw new Error("ग्रेड 2 इंजन तैयार नहीं है।");
    var cells = _raw(String(text));
    if (cells === null) return { cells: [], warnings: ["?"] };
    return { cells: cells, warnings: [] };
  }

  root.English2 = {
    load: load,
    translate: translate,
    _raw: _raw,
    status: function () { return state.status; },
    info: function () { return { status: state.status, error: state.error, ms: state.ms, version: state.version }; }
  };
}(typeof self !== "undefined" ? self : this));
