/* A line map of India, for the embosser.

   The boundaries come from js/india.js, which is Natural Earth 1:50m state data, public
   domain, simplified to a tenth of a degree. Nothing is drawn from memory: every line here is
   a coordinate from that file.

   North is up, the scale is the same across the page (a degree of longitude is narrowed by
   the cosine of the latitude, so the country is not stretched sideways), and a state's name
   is written in braille inside the state when there is room for it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MapPage = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var PITCH = 1.6, CELL = 6, DOT = 2.5;

  function dep(name) {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    if (typeof global !== 'undefined' && global[name]) return global[name];
    return null;
  }

  function build(opts) {
    opts = opts || {};
    var data = opts.data || dep('India');
    var mm = opts.a4 || { w: 210, h: 297, edge: 10 };
    var area = {
      x: mm.edge + 4, y: mm.edge + 4,
      w: mm.w - (mm.edge + 4) * 2, h: mm.h - (mm.edge + 4) * 2
    };
    var spots = [], els = [];
    if (!data || !data.states || !data.states.length) return { spots: spots, els: els, area: area };

    function dot(x, y) { spots.push({ x: x, y: y }); }
    function el(name, x, y, w, h, extra) {
      var e = { kind: name, x: x, y: y, w: w, h: h };
      if (extra) for (var k in extra) e[k] = extra[k];
      els.push(e);
      return e;
    }

    /* the box the country lives in */
    var lo = { x: 1e9, y: 1e9 }, hi = { x: -1e9, y: -1e9 };
    var s, r, p;
    for (s = 0; s < data.states.length; s++) {
      var rings = data.states[s].r || [];
      for (r = 0; r < rings.length; r++) {
        for (p = 0; p < rings[r].length; p++) {
          var c = rings[r][p];
          if (c[0] < lo.x) lo.x = c[0];
          if (c[0] > hi.x) hi.x = c[0];
          if (c[1] < lo.y) lo.y = c[1];
          if (c[1] > hi.y) hi.y = c[1];
        }
      }
    }
    if (!(hi.x > lo.x) || !(hi.y > lo.y)) return { spots: spots, els: els, area: area };

    var midLat = (lo.y + hi.y) / 2;
    var kx = Math.cos(midLat * Math.PI / 180);
    var spanX = (hi.x - lo.x) * kx, spanY = (hi.y - lo.y);
    var scale = Math.min(area.w / spanX, area.h / spanY);
    var offX = area.x + (area.w - spanX * scale) / 2;
    var offY = area.y + (area.h - spanY * scale) / 2;
    function px(lon) { return offX + (lon - lo.x) * kx * scale; }
    function py(lat) { return offY + (hi.y - lat) * scale; }

    function line(a, b) {
      var x1 = px(a[0]), y1 = py(a[1]), x2 = px(b[0]), y2 = py(b[1]);
      var dx = x2 - x1, dy = y2 - y1;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (!len) return;
      var steps = Math.ceil(len / PITCH);
      for (var i = 0; i <= steps; i++) dot(x1 + dx * i / steps, y1 + dy * i / steps);
    }

    /* every state outline, in the same one-row line: the borders are what the reader follows.
       A state too small to feel at this scale is left out rather than drawn as a speck, and
       counted, so the page can say what it did not draw. */
    var skipped = 0;
    for (s = 0; s < data.states.length; s++) {
      var st = data.states[s];
      var bx = { x: 1e9, y: 1e9 }, bh = { x: -1e9, y: -1e9 };
      for (r = 0; r < (st.r || []).length; r++) {
        var ring = st.r[r];
        for (p = 0; p < ring.length; p++) {
          var q = ring[p];
          if (q[0] < bx.x) bx.x = q[0];
          if (q[0] > bh.x) bh.x = q[0];
          if (q[1] < bx.y) bx.y = q[1];
          if (q[1] > bh.y) bh.y = q[1];
        }
      }
      var wmm = px(bh.x) - px(bx.x), hmm = py(bx.y) - py(bh.y);
      if (wmm < 6 || hmm < 6) { skipped++; continue; }
      for (r = 0; r < (st.r || []).length; r++) {
        var ring2 = st.r[r];
        for (p = 0; p < ring2.length; p++) line(ring2[p], ring2[(p + 1) % ring2.length]);
      }
      el('shape', px(bx.x), py(bh.y), wmm, hmm,
        { texture: 'solid line', tex: 'tacTexBorder', rows: 1, state: st.n });
    }

    /* a state's name inside the state, when the state has room for it */
    if (opts.labels !== false && typeof opts.translate === 'function') {
      for (s = 0; s < data.states.length; s++) {
        var one = data.states[s];
        var big = (one.r || [])[0];
        if (!big) continue;
        var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (p = 0; p < big.length; p++) {
          if (big[p][0] < x0) x0 = big[p][0];
          if (big[p][0] > x1) x1 = big[p][0];
          if (big[p][1] < y0) y0 = big[p][1];
          if (big[p][1] > y1) y1 = big[p][1];
        }
        var w = px(x1) - px(x0), h = py(y0) - py(y1);
        if (w < 14 || h < 8) continue;          /* no room: the name would cross the border */
        var cells = opts.translate(String(one.n || ''));
        if (!cells || !cells.length) continue;
        var labW = cells.length * CELL;
        if (labW > w - 4) continue;
        var cx = px((x0 + x1) / 2), cy = py((y0 + y1) / 2);
        var left = cx - labW / 2, top = cy - DOT;
        for (var ci = 0; ci < cells.length; ci++) {
          var dots = cells[ci];
          if (!dots || dots === '0') continue;
          for (var di = 0; di < dots.length; di++) {
            var n = parseInt(dots[di], 10);
            if (!n || n > 6) continue;
            var col = (n - 1) % 2, row = Math.floor((n - 1) / 2);
            dot(left + ci * CELL + col * DOT + DOT / 2, top + row * DOT + DOT / 2);
          }
        }
        el('label', left, top, labW, 3 * DOT, { text: String(one.n || ''), near: null });
      }
    }
    /* the title, at the top of the sheet, in the reader's own language */
    if (typeof opts.translate === 'function' && opts.title) {
      var tc = opts.translate(String(opts.title));
      if (tc && tc.length) {
        var tw = tc.length * CELL;
        var tx = area.x + (area.w - tw) / 2, ty = area.y + 2;
        for (var tci = 0; tci < tc.length; tci++) {
          var td = tc[tci];
          if (!td || td === '0') continue;
          for (var tdi = 0; tdi < td.length; tdi++) {
            var tn = parseInt(td[tdi], 10);
            if (!tn || tn > 6) continue;
            dot(tx + tci * CELL + ((tn - 1) % 2) * DOT + DOT / 2, ty + Math.floor((tn - 1) / 2) * DOT + DOT / 2);
          }
        }
        el('label', tx, ty, tw, 3 * DOT, { text: String(opts.title), title: true });
      }
    }
    /* regions that share a border touch by design: the page says so, and the gap rule is
       not applied between them */
    return { spots: spots, els: els, area: area, source: data.source, skipped: skipped, regions: true };
  }

  return { build: build };
}));
