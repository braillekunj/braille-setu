/* The shelf of ready pictures.

   A teacher who wants a square, a triangle, a clock face or a hundred-square grid should not
   have to draw one in an editor first. Each picture here is made of dots in millimetres, the
   same way the maths pages are, so the page, the check and the embosser all see one shape.

   Every picture is drawn here, for Braille Setu, from the measurements in the guidelines:
   nothing is copied from a book or a library, so there is no licence to carry and no source
   to guess at. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Library = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var PITCH = 1.6, DOT = 2.5;

  var KINDS = [
    'square', 'triangle', 'rightTriangle', 'circle',
    'fractionCircle', 'grid', 'clock', 'ruler'
  ];

  function build(kind, opts) {
    opts = opts || {};
    var mm = opts.a4 || { w: 210, h: 297, edge: 10 };
    var area = {
      x: mm.edge + 4, y: mm.edge + 4,
      w: mm.w - (mm.edge + 4) * 2, h: mm.h - (mm.edge + 4) * 2
    };
    var spots = [], els = [];
    function dot(x, y) { spots.push({ x: x, y: y }); }
    function el(name, x, y, w, h, extra) {
      var e = { kind: name, x: x, y: y, w: w, h: h };
      if (extra) for (var k in extra) e[k] = extra[k];
      els.push(e);
      return e;
    }
    /* a straight line of dots; rows = 1 is the axis weight, 2 the plotted weight */
    function line(x1, y1, x2, y2, rows, gap) {
      rows = rows || 1;
      var dx = x2 - x1, dy = y2 - y1;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (!len) return;
      var step = gap || PITCH;
      var steps = Math.ceil(len / step);
      for (var i = 0; i <= steps; i++) {
        var t = i / steps;
        var x = x1 + dx * t, y = y1 + dy * t;
        for (var r = 0; r < rows; r++) {
          var off = (r - (rows - 1) / 2) * PITCH;
          if (Math.abs(dx) >= Math.abs(dy)) dot(x, y + off); else dot(x + off, y);
        }
      }
    }
    function circle(cx, cy, r, rows) {
      rows = rows || 1;
      var steps = Math.ceil(2 * Math.PI * r / PITCH);
      for (var i = 0; i <= steps; i++) {
        var a = i / steps * Math.PI * 2;
        for (var k = 0; k < rows; k++) {
          var rr = r - k * PITCH;
          dot(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
      }
    }

    var cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    var side = Math.min(100, area.w - 20);

    if (kind === 'square') {
      var s = side;
      line(cx - s / 2, cy - s / 2, cx + s / 2, cy - s / 2, 1);
      line(cx + s / 2, cy - s / 2, cx + s / 2, cy + s / 2, 1);
      line(cx + s / 2, cy + s / 2, cx - s / 2, cy + s / 2, 1);
      line(cx - s / 2, cy + s / 2, cx - s / 2, cy - s / 2, 1);
      el('shape', cx - s / 2, cy - s / 2, s, s, { texture: 'solid line', tex: 'tacTexOutline', rows: 1 });
    } else if (kind === 'triangle') {
      var t = side;
      var h = t * Math.sqrt(3) / 2;
      var top = cy - h / 2, base = cy + h / 2;
      line(cx, top, cx + t / 2, base, 1);
      line(cx + t / 2, base, cx - t / 2, base, 1);
      line(cx - t / 2, base, cx, top, 1);
      el('shape', cx - t / 2, top, t, h, { texture: 'solid line', tex: 'tacTexOutline', rows: 1 });
    } else if (kind === 'rightTriangle') {
      var a1 = Math.min(100, area.w - 30), b1 = 70;
      var x0 = cx - a1 / 2, y0 = cy + b1 / 2;
      line(x0, y0, x0 + a1, y0, 1);
      line(x0, y0, x0, y0 - b1, 1);
      line(x0, y0 - b1, x0 + a1, y0, 1);
      el('shape', x0, y0 - b1, a1, b1, { texture: 'solid line', tex: 'tacTexOutline', rows: 1 });
    } else if (kind === 'circle') {
      var r = Math.min(50, area.w / 2 - 20);
      circle(cx, cy, r, 1);
      el('shape', cx - r, cy - r, r * 2, r * 2, { texture: 'circle outline', tex: 'tacTexCircle', rows: 1 });
    } else if (kind === 'fractionCircle') {
      var parts = Math.max(2, Math.min(8, parseInt(opts.parts, 10) || 4));
      var rf = Math.min(50, area.w / 2 - 20);
      circle(cx, cy, rf, 1);
      for (var q = 0; q < parts; q++) {
        var ang = Math.PI / 2 - q * (Math.PI * 2 / parts);
        line(cx, cy, cx + Math.cos(ang) * rf, cy - Math.sin(ang) * rf, 1);
      }
      el('shape', cx - rf, cy - rf, rf * 2, rf * 2,
        { texture: 'circle outline', tex: 'tacTexCircle', rows: 1, parts: parts });
    } else if (kind === 'grid') {
      /* a hundred square: cells of 10 mm, the smallest a finger can count, in the weakest
         line there is, so anything drawn on it later stands out */
      var cell = 10, n = 10;
      var gw = cell * n;
      var gx = cx - gw / 2, gy = cy - gw / 2;
      for (var i2 = 0; i2 <= n; i2++) {
        line(gx, gy + i2 * cell, gx + gw, gy + i2 * cell, 1, cell);
        line(gx + i2 * cell, gy, gx + i2 * cell, gy + gw, 1, cell);
      }
      el('shape', gx, gy, gw, gw, { texture: 'broken line', tex: 'tacTexGrid', rows: 1, cells: n });
    } else if (kind === 'clock') {
      var rc = Math.min(50, area.w / 2 - 20);
      circle(cx, cy, rc, 1);
      for (var h2 = 0; h2 < 12; h2++) {
        var a2 = Math.PI / 2 - h2 * Math.PI / 6;
        line(cx + Math.cos(a2) * (rc - 8), cy - Math.sin(a2) * (rc - 8),
          cx + Math.cos(a2) * rc, cy - Math.sin(a2) * rc, 1);
      }
      var hh = parseInt(opts.hour, 10); if (!(hh >= 1 && hh <= 12)) hh = 3;
      var mi = parseInt(opts.minute, 10); if (!(mi >= 0 && mi <= 59)) mi = 0;
      var hourAng = Math.PI / 2 - ((hh % 12) + mi / 60) * Math.PI / 6;
      var minAng = Math.PI / 2 - mi * Math.PI / 30;
      line(cx, cy, cx + Math.cos(hourAng) * rc * 0.5, cy - Math.sin(hourAng) * rc * 0.5, 2);
      line(cx, cy, cx + Math.cos(minAng) * rc * 0.8, cy - Math.sin(minAng) * rc * 0.8, 1);
      el('shape', cx - rc, cy - rc, rc * 2, rc * 2,
        { texture: 'circle outline', tex: 'tacTexCircle', rows: 1, hour: hh, minute: mi });
    } else if (kind === 'ruler') {
      var len = Math.min(150, area.w - 20);
      var ry = cy;
      line(cx - len / 2, ry, cx + len / 2, ry, 1);
      for (var cm = 0; cm <= len / 10; cm++) {
        var xx = cx - len / 2 + cm * 10;
        line(xx, ry - 6, xx, ry + 6, 1);
      }
      el('shape', cx - len / 2, ry - 6, len, 12, { texture: 'solid line', tex: 'tacTexRuler', rows: 1, cm: Math.round(len / 10) });
    } else {
      return null;
    }
    return { spots: spots, els: els, area: area };
  }

  return { build: build, kinds: KINDS };
}));
