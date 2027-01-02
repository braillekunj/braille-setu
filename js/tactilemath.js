/* The maths pages, as a module the site and the app both load. It knows nothing about the
   page's HTML: hand it the numbers and the names, and it gives back the dots in millimetres
   and the list of elements they make, so the same file serves the site, the app and the check. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TactileMath = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var PITCH = 1.6, CELL = 6, DOT = 2.5;

  function build(kind, values, labels, opts) {
    opts = opts || {};
    var mm = opts.a4 || { w: 210, h: 297, edge: 10 };
    var translate = opts.translate;
    var area = {
      x: mm.edge + 4, y: mm.edge + 4,
      w: mm.w - (mm.edge + 4) * 2, h: mm.h - (mm.edge + 4) * 2
    };
    var spots = [], els = [];
    function dot(x, y) { spots.push({ x: x, y: y }); }
    function el(kindName, x, y, w, h, extra) {
      var e = { kind: kindName, x: x, y: y, w: w, h: h };
      if (extra) for (var k in extra) e[k] = extra[k];
      els.push(e);
      return e;
    }
    function line(x1, y1, x2, y2, rows) {
      rows = rows || 1;
      var dx = x2 - x1, dy = y2 - y1;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (!len) return;
      var steps = Math.ceil(len / PITCH);
      for (var i = 0; i <= steps; i++) {
        var x = x1 + dx * i / steps, y = y1 + dy * i / steps;
        for (var r = 0; r < rows; r++) {
          var off = (r - (rows - 1) / 2) * PITCH;
          if (Math.abs(dx) >= Math.abs(dy)) dot(x, y + off);
          else dot(x + off, y);
        }
      }
    }
    function text(str, cx, topY, dry) {
      if (!translate) return 0;
      var lines = translate(String(str));
      if (!lines || !lines.length) return 0;
      var cells = lines[0];
      var width = cells.length * CELL;
      if (dry) return width;
      var leftX = cx - width / 2;
      for (var c = 0; c < cells.length; c++) {
        var dots = cells[c];
        if (!dots || dots === '0') continue;
        for (var d = 0; d < dots.length; d++) {
          var n = parseInt(dots[d], 10);
          if (!n || n > 6) continue;
          var col = (n - 1) % 2, row = Math.floor((n - 1) / 2);
          spots.push({
            x: leftX + c * CELL + col * DOT + DOT / 2,
            y: topY - (row * DOT + DOT / 2)
          });
        }
      }
      return width;
    }

    if (kind === 'bars') bars();
    else if (kind === 'axes') axes();
    else if (kind === 'pie') pie();
    else if (kind === 'histogram') histogram();
    else numberLine();
    /* the title, and the numbers the chart was made from, written in braille on the page
       itself: a chart a teacher can read by touch should also say what it adds up to */
    if (opts.title) {
      var tw = text(opts.title, area.x + area.w / 2, area.y + 14);
      if (tw) el('label', area.x + area.w / 2 - tw / 2, area.y + 14 - 3 * DOT, tw, 3 * DOT, { text: opts.title, title: true });
    }
    var said = opts.summary || [];
    for (var si = 0; si < said.length; si++) {
      var sy = area.y + area.h - 8 - (said.length - 1 - si) * 10;
      var sw = text(said[si], area.x + area.w / 2, sy);
      if (sw) el('label', area.x + area.w / 2 - sw / 2, sy - 3 * DOT, sw, 3 * DOT, { text: said[si], summary: true });
    }
    return { spots: spots, els: els, area: area };

    function numberLine() {
      var vals = values.slice().sort(function (a, b) { return a - b; });
      var y = mm.h * 0.5;
      var x0 = area.x + 10, x1 = area.x + area.w - 10;
      line(x0, y, x1, y, 1);
      var axisEl = el('axis', x0, y - 6, x1 - x0, 12, { texture: 'solid line', tex: 'tacTexSolidLine', rows: 1 });
      var lo = vals[0], hi = vals[vals.length - 1];
      var span = hi - lo || 1;
      for (var i = 0; i < vals.length; i++) {
        var x = x0 + (vals[i] - lo) / span * (x1 - x0);
        line(x, y - 6, x, y + 6, 1);
        var w = text(String(vals[i]), x, y - 6 - 7);
        el('label', x - w / 2, y - 6 - 7 - 10, w, 10, { near: axisEl, text: String(vals[i]) });
      }
    }

    function bars() {
      var baseY = area.y + 40;
      var topY = area.y + area.h - 20;
      var n = values.length || 1;
      var gap = 10, barW = Math.min(25, Math.max(10, (area.w - gap * (n + 1)) / n));
      var max = 1, i;
      for (i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
      var x = area.x + gap;
      for (var j = 0; j < values.length; j++) {
        var h = (values[j] / max) * (topY - baseY);
        /* a value of nothing is a bar of nothing: it is not drawn, and it is not an element
           too small to feel, because there is nothing there to feel */
        var barEl = null;
        if (h >= 2) {
          for (var yy = baseY; yy <= baseY + h; yy += PITCH) {
            for (var xx = 0; xx < barW; xx += PITCH) dot(x + xx, yy);
          }
          barEl = el('bar', x, baseY, barW, h, { texture: 'solid', tex: 'tacTexSolid', rows: 0, value: values[j] });
        }
        var name = (labels && labels[j]) || String(values[j]);
        var w = text(name, x + barW / 2, baseY - 7);
        el('label', x + barW / 2 - w / 2, baseY - 7 - 10, w, 10,
          { near: barEl || { x: x, y: baseY, w: barW, h: 2 }, text: name });
        x += barW + gap;
      }
      line(area.x + 4, baseY, x - gap / 2, baseY, 1);
      el('axis', area.x + 4, baseY - 1, x - gap / 2 - area.x - 4, 2, { texture: 'solid line', tex: 'tacTexSolidLine', rows: 1 });
    }

    function axes() {
      var x0 = area.x + 20, y0 = area.y + 20;
      var x1 = area.x + area.w - 10, y1 = area.y + area.h - 20;
      line(x0, y0, x1, y0, 1);
      line(x0, y0, x0, y1, 1);
      for (var x = x0; x <= x1; x += 30) line(x, y0 - 6, x, y0 + 6, 1);
      for (var y = y0; y <= y1; y += 30) line(x0 - 6, y, x0 + 6, y, 1);
      el('axis', x0, y0, x1 - x0, y1 - y0, { texture: 'solid lines', tex: 'tacTexSolidLines', rows: 1 });
      text("0", x0, y0 - 6 - 7);
      /* the numbers as points: each pair is one x and one y, drawn as a 4 x 4 block of dots
         (6.4 mm across, the smallest mark a finger finds) with 3 mm of clear paper around it */
      var pts = [];
      for (var pi = 0; pi + 1 < values.length; pi += 2) pts.push([values[pi], values[pi + 1]]);
      var maxV = 10;
      for (var pj = 0; pj < pts.length; pj++) {
        maxV = Math.max(maxV, Math.abs(pts[pj][0]), Math.abs(pts[pj][1]));
      }
      var unit = Math.min((x1 - x0 - 20) / maxV, (y1 - y0 - 20) / maxV);
      for (var pk = 0; pk < pts.length; pk++) {
        var px = x0 + pts[pk][0] * unit, py = y0 + pts[pk][1] * unit;
        if (px > x1 - 4 || py > y1 - 4) continue;
        for (var ax = 0; ax < 4; ax++) {
          for (var ay = 0; ay < 4; ay++) dot(px + ax * PITCH, py - ay * PITCH);
        }
        el('point', px - PITCH / 2, py - 3 * PITCH - PITCH / 2, 4 * PITCH, 4 * PITCH,
          { texture: 'solid dot', tex: 'tacTexPoint', rows: 0, at: pts[pk][0] + ', ' + pts[pk][1] });
      }
      for (var k = 0; k < values.length; k++) {
        var vx = x0 + (k + 1) * 30, vy = y0 + (k + 1) * 30;
        if (vx < x1) {
          var w1 = text(String((k + 1) * 10), vx, y0 - 6 - 7);
          el('label', vx - w1 / 2, y0 - 6 - 7 - 10, w1, 10, { near: { x: vx - 0.8, y: y0 - 6, w: 1.6, h: 12 } });
        }
        if (vy < y1) {
          var w2 = text(String((k + 1) * 10), x0 - 6 - 7 - 4, vy);
          el('label', x0 - 6 - 7 - w2, vy - 5, w2, 10, { near: { x: x0 - 6, y: vy - 0.8, w: 12, h: 1.6 } });
        }
      }
    }

    function pie() {
      var cx = area.x + area.w * 0.42, cy = area.y + area.h * 0.62;
      var r = Math.min(area.w * 0.3, area.h * 0.3);
      var total = 0, i;
      for (i = 0; i < values.length; i++) total += Math.abs(values[i]);
      if (!total) total = 1;
      var circle = el('shape', cx - r, cy - r, r * 2, r * 2, { texture: 'circle outline', tex: 'tacTexCircle', rows: 2 });
      var steps = Math.ceil(2 * Math.PI * r / PITCH);
      for (i = 0; i <= steps; i++) {
        var a = i / steps * Math.PI * 2;
        dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        dot(cx + Math.cos(a) * (r - PITCH), cy + Math.sin(a) * (r - PITCH));
      }
      var from = Math.PI / 2;
      for (i = 0; i < values.length; i++) {
        var sweep = Math.abs(values[i]) / total * Math.PI * 2;
        line(cx, cy, cx + Math.cos(from) * r, cy + Math.sin(from) * r, 1);
        var mid = from - sweep / 2;
        var lx = cx + Math.cos(mid) * (r + 3), ly = cy + Math.sin(mid) * (r + 3);
        var name = (labels && labels[i]) || String(values[i]);
        var w = text(name, 0, 0, true);   /* measure first, then place it */
        var left = Math.max(area.x, Math.min(lx - w / 2, area.x + area.w - w));
        var top = Math.max(area.y + 10, Math.min(ly + 5, area.y + area.h));
        text(name, left + w / 2, top);
        el('label', left, top - 10, w, 10, { near: circle, circle: { cx: cx, cy: cy, r: r }, minGap: 3, maxGap: 6, text: name });
        from -= sweep;
      }
    }

    function histogram() {
      var baseY = area.y + 40;
      var topY = area.y + area.h - 20;
      var n = values.length || 1;
      var barW = Math.min(25, Math.max(10, (area.w - 20) / n));
      var max = 1, i;
      for (i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
      var x = area.x + 10;
      var baseline = el('axis', area.x + 6, baseY - 1, barW * n + 8, 2, { texture: 'solid line', tex: 'tacTexSolidLine', rows: 1 });
      var dist = el('shape', x, baseY, barW * n, topY - baseY, { texture: 'solid, one distribution', tex: 'tacTexDistribution', rows: 0 });
      for (i = 0; i < values.length; i++) {
        var h = (values[i] / max) * (topY - baseY);
        for (var yy = baseY; yy <= baseY + h; yy += PITCH) {
          for (var xx = 0; xx < barW - 0.1; xx += PITCH) dot(x + xx, yy);
        }
        if (labels && labels[i]) {
          var w = text(labels[i], x + barW / 2, baseY - 8);
          el('label', x + barW / 2 - w / 2, baseY - 8 - 10, w, 10, { near: baseline, text: labels[i] });
        }
        x += barW;
      }
      line(area.x + 6, baseY, x + 2, baseY, 1);
    }

  }

  return { build: build, pitch: PITCH, cell: CELL, dot: DOT };
}));
