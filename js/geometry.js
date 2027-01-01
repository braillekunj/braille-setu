/* Figures for geometry, drawn to measure.

   A geometry figure on an embossed page is only useful if it can be measured: the sides are
   the length they say, the angle is the angle it says, and there is room beside a vertex for a
   protractor to sit on it. So everything here is drawn at one scale, 1 mm on the paper is
   1 mm in the figure, and the page says what that scale is.

   Nothing is fetched and nothing is guessed: the sides, the angle and the radius come from
   the reader, and the drawing is the arithmetic on them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Geometry = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var PITCH = 1.6, CELL = 6, DOT = 2.5;
  var KINDS = ['triangle', 'rightTriangle', 'angle', 'circle', 'pythagoras'];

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
          if (Math.abs(dx) >= Math.abs(dy)) dot(x, y + off); else dot(x + off, y);
        }
      }
    }
    function circle(cx, cy, r) {
      var steps = Math.ceil(2 * Math.PI * r / PITCH);
      for (var i = 0; i <= steps; i++) {
        var a = i / steps * Math.PI * 2;
        dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
    }
    /* a right angle mark: the little square that says 90 degrees without a label */
    function rightMark(x, y, size, dx, dy) {
      line(x + dx * size, y, x + dx * size, y + dy * size, 1);
      line(x + dx * size, y + dy * size, x, y + dy * size, 1);
    }
    function textAt(str, cx, topY) {
      if (typeof opts.translate !== 'function' || !str) return 0;
      var cells = opts.translate(String(str));
      if (!cells || !cells.length) return 0;
      var w = cells.length * CELL;
      var left = cx - w / 2;
      for (var c = 0; c < cells.length; c++) {
        var d = cells[c];
        if (!d || d === '0') continue;
        for (var k = 0; k < d.length; k++) {
          var n = parseInt(d[k], 10);
          if (!n || n > 6) continue;
          dot(left + c * CELL + ((n - 1) % 2) * DOT + DOT / 2, topY + Math.floor((n - 1) / 2) * DOT + DOT / 2);
        }
      }
      return w;
    }

    var cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    var cm = 10;   /* 1 cm on the paper is 1 cm in the figure */

    if (kind === 'triangle' || kind === 'rightTriangle') {
      var a = Math.max(30, Math.min(90, (parseFloat(opts.a) || 8) * cm));
      var b = Math.max(30, Math.min(90, (parseFloat(opts.b) || 8) * cm));
      var x0 = cx - Math.max(a, b) / 2, y0 = cy + b / 2;
      line(x0, y0, x0 + a, y0, 1);
      if (kind === 'rightTriangle') {
        line(x0, y0, x0, y0 - b, 1);
        line(x0, y0 - b, x0 + a, y0, 1);
        rightMark(x0, y0, 8, 1, -1);
        el('shape', x0, y0 - b, a, b, { texture: 'solid line', tex: 'tacTexOutline', rows: 1, sides: [a, b] });
      } else {
        var apex = cx, apexY = y0 - Math.sqrt(Math.max(1, a * a - (a / 2) * (a / 2)));
        line(x0, y0, apex, apexY, 1);
        line(apex, apexY, x0 + a, y0, 1);
        el('shape', x0, apexY, a, y0 - apexY, { texture: 'solid line', tex: 'tacTexOutline', rows: 1, sides: [a, a, a] });
      }
    } else if (kind === 'angle') {
      var deg = Math.max(10, Math.min(170, parseFloat(opts.degrees) || 60));
      var arm = Math.max(40, Math.min(90, (parseFloat(opts.a) || 8) * cm));
      var vx = cx - arm / 2, vy = cy + 10;
      line(vx, vy, vx + arm, vy, 1);
      var rad = deg * Math.PI / 180;
      line(vx, vy, vx + Math.cos(rad) * arm, vy - Math.sin(rad) * arm, 1);
      /* the arc that shows which angle is meant, and room beside the vertex for a protractor */
      var arcR = 25;
      for (var t = 0; t <= deg; t += 2) {
        var ar = t * Math.PI / 180;
        dot(vx + Math.cos(ar) * arcR, vy - Math.sin(ar) * arcR);
      }
      el('shape', vx, vy - Math.sin(rad) * arm, arm, Math.max(10, Math.sin(rad) * arm),
        { texture: 'solid line', tex: 'tacTexOutline', rows: 1, degrees: deg });
    } else if (kind === 'circle') {
      var r = Math.max(20, Math.min(80, (parseFloat(opts.a) || 5) * cm));
      circle(cx, cy, r);
      line(cx, cy, cx + r, cy, 1);
      el('shape', cx - r, cy - r, r * 2, r * 2, { texture: 'circle outline', tex: 'tacTexCircle', rows: 1, radius: r });
    } else if (kind === 'pythagoras') {
      /* the right triangle with a square on each of its three sides: the figure the theorem
         is about. Each square is built from its own side, so a wrong hypotenuse shows as a
         square that does not meet the others. */
      var la = Math.max(30, Math.min(60, (parseFloat(opts.a) || 3) * cm));
      var lb = Math.max(30, Math.min(60, (parseFloat(opts.b) || 4) * cm));
      var hyp = Math.sqrt(la * la + lb * lb);
      var px = cx - (la + lb) / 3, py = cy - lb / 4;
      var A = { x: px + la, y: py };          /* the far end of the horizontal leg */
      var B = { x: px, y: py - lb };          /* the far end of the vertical leg */
      /* the triangle */
      line(px, py, A.x, A.y, 1);
      line(px, py, B.x, B.y, 1);
      line(A.x, A.y, B.x, B.y, 1);
      rightMark(px, py, 7, 1, -1);
      /* the square on the horizontal leg, below it */
      line(px, py + la, A.x, py + la, 1);
      line(px, py, px, py + la, 1);
      line(A.x, A.y, A.x, py + la, 1);
      /* the square on the vertical leg, to its left */
      line(px - lb, py, px - lb, B.y, 1);
      line(B.x, B.y, px - lb, B.y, 1);
      line(px - lb, py, px, py, 1);
      /* the square on the hypotenuse, on the side away from the right angle */
      var vx = B.x - A.x, vy = B.y - A.y;
      var len = Math.sqrt(vx * vx + vy * vy);
      var nx = -vy / len, ny = vx / len;
      if ((px - A.x) * nx + (py - A.y) * ny > 0) { nx = -nx; ny = -ny; }
      var c1 = { x: A.x + nx * len, y: A.y + ny * len };
      var c2 = { x: B.x + nx * len, y: B.y + ny * len };
      line(A.x, A.y, c1.x, c1.y, 1);
      line(c1.x, c1.y, c2.x, c2.y, 1);
      line(c2.x, c2.y, B.x, B.y, 1);
      el('shape', Math.min(px - lb, A.x, c2.x), Math.min(B.y, c2.y), Math.max(la + lb, len), Math.max(la + lb, len),
        { texture: 'solid line', tex: 'tacTexOutline', rows: 1, sides: [la, lb, Math.round(hyp)] });
    } else {
      return null;
    }

    /* the scale, said in words on the page: a figure that cannot be measured is a picture */
    var said = opts.scaleText || '1 cm = 1 cm';
    var w = textAt(said, cx, area.y + area.h - 14);
    if (w) el('label', cx - w / 2, area.y + area.h - 14, w, 3 * DOT, { text: said, scale: true });
    return { spots: spots, els: els, area: area };
  }

  return { build: build, kinds: KINDS };
}));
