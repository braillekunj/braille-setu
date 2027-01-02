/* A page built shape by shape.

   The presets in js/geometry.js draw one figure from one number. This draws a page: a list of
   shapes, each with its own size, its place on the paper, its rotation and its label, and the
   whole list laid out on one page. Everything is still millimetre to millimetre, so a figure
   on the paper can be measured with a ruler and a protractor.

   Nothing here touches the page: it takes a list and returns dots and the elements they make,
   so the same list can be drawn, spoken and checked. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Builder = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var PITCH = 1.6, CELL = 6, DOT = 2.5;

  /* the shapes a page can be made of; the name is the key the page's own words use */
  var KINDS = ['point', 'line', 'triangle', 'square', 'circle', 'arc', 'polygon', 'angle'];

  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : fallback;
  }

  /* One shape, measured in millimetres, sitting at (left, top) from the corner of the drawing
     area. `rot` turns it about its own centre, because a turned shape is what a geometry page
     is usually about. */
  function shapeBox(s) {
    var w = 0, h = 0;
    var size = num(s.size, 30);
    if (s.kind === 'point') { w = h = 0; }
    else if (s.kind === 'line') { w = size; h = 0; }
    else if (s.kind === 'triangle') { w = size; h = size * Math.sqrt(3) / 2; }
    else if (s.kind === 'square') { w = h = size; }
    else if (s.kind === 'circle') { w = h = size * 2; }
    else if (s.kind === 'arc') { w = h = size * 2; }
    else if (s.kind === 'polygon') { w = h = size * 2; }
    else if (s.kind === 'angle') { w = size; h = size; }
    return { w: w, h: h };
  }

  /* the dots of one shape, in page millimetres */
  function drawShape(s, push) {
    var size = num(s.size, 30);
    var left = num(s.left, 20), top = num(s.top, 20);
    var rot = num(s.rot, 0) * Math.PI / 180;
    var box = shapeBox(s);
    var cx = left + box.w / 2, cy = top + box.h / 2;
    function turn(x, y) {
      if (!rot) return { x: x, y: y };
      var dx = x - cx, dy = y - cy;
      return { x: cx + dx * Math.cos(rot) - dy * Math.sin(rot),
               y: cy + dx * Math.sin(rot) + dy * Math.cos(rot) };
    }
    function dot(x, y) { var p = turn(x, y); push(p.x, p.y); }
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
    function ring(cx0, cy0, r, fromDeg, toDeg) {
      var span = (toDeg - fromDeg) * Math.PI / 180;
      var steps = Math.max(8, Math.ceil(Math.abs(span) * r / PITCH));
      for (var i = 0; i <= steps; i++) {
        var a = fromDeg * Math.PI / 180 + span * i / steps;
        dot(cx0 + Math.cos(a) * r, cy0 + Math.sin(a) * r);
      }
    }

    if (s.kind === 'point') {
      dot(cx, cy);
    } else if (s.kind === 'line') {
      line(left, cy, left + size, cy, 1);
    } else if (s.kind === 'triangle') {
      var h = box.h;
      line(left, top + h, left + size, top + h, 1);
      line(left, top + h, left + size / 2, top, 1);
      line(left + size / 2, top, left + size, top + h, 1);
    } else if (s.kind === 'square') {
      line(left, top, left + size, top, 1);
      line(left + size, top, left + size, top + size, 1);
      line(left + size, top + size, left, top + size, 1);
      line(left, top + size, left, top, 1);
    } else if (s.kind === 'circle') {
      ring(cx, cy, size, 0, 360);
    } else if (s.kind === 'arc') {
      ring(cx, cy, size, 0, num(s.degrees, 90));
    } else if (s.kind === 'polygon') {
      var n = Math.max(3, Math.min(12, Math.round(num(s.sides, 5))));
      var pts = [], i2;
      for (i2 = 0; i2 < n; i2++) {
        var a2 = -Math.PI / 2 + i2 * 2 * Math.PI / n;
        pts.push({ x: cx + Math.cos(a2) * size, y: cy + Math.sin(a2) * size });
      }
      for (i2 = 0; i2 < n; i2++) {
        var p1 = pts[i2], p2 = pts[(i2 + 1) % n];
        line(p1.x, p1.y, p2.x, p2.y, 1);
      }
    } else if (s.kind === 'angle') {
      var deg = Math.max(5, Math.min(175, num(s.degrees, 60)));
      var vx = left, vy = top + size;
      line(vx, vy, vx + size, vy, 1);
      var rad = deg * Math.PI / 180;
      line(vx, vy, vx + Math.cos(rad) * size, vy - Math.sin(rad) * size, 1);
      ring(vx, vy, Math.min(25, size / 2), 0, deg);
    }
  }

  /* the label, written in braille cells where it stands: a letter a teacher can read by touch
     beside the shape it names */
  function labelCells(text, translate) {
    if (!text) return [];
    var cells = translate ? translate(String(text)) : null;
    if (cells && cells.length) return cells;
    /* no translator: a plain letter still has a braille cell of its own through the alphabet */
    var out = [];
    var map = { A: '1', B: '12', C: '14', D: '145', E: '15', F: '124', G: '1245', H: '125',
                I: '24', J: '245', K: '13', L: '123', M: '134', N: '1345', O: '135',
                P: '1234', Q: '12345', R: '1235', S: '234', T: '2345', U: '136',
                V: '1236', W: '2456', X: '1346', Y: '13456', Z: '1356' };
    for (var i = 0; i < String(text).length; i++) {
      var ch = String(text).charAt(i).toUpperCase();
      out.push(map[ch] || '');
    }
    return out;
  }

  function textWidth(text, translate) {
    return labelCells(text, translate).length * CELL;
  }

  /* Where each shape ends up, and what it says about itself. The elements are what the page
     speaks from, so the words are kept with the numbers that made them. */
  function build(shapes, opts) {
    opts = opts || {};
    var a4 = opts.a4 || { w: 210, h: 297, edge: 10 };
    var area = { x: a4.edge + 4, y: a4.edge + 4,
                 w: a4.w - (a4.edge + 4) * 2, h: a4.h - (a4.edge + 4) * 2 };
    var scale = num(opts.scale, 1);   /* 1 mm on the paper is scale mm in the figure */
    var spots = [], els = [], problems = [];
    var list = shapes || [];

    function toPage(x, y) { return { x: area.x + x * scale, y: area.y + y * scale }; }

    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || KINDS.indexOf(s.kind) < 0) continue;
      var box = shapeBox(s);
      var left = num(s.left, 0), top = num(s.top, 0);
      /* the shape is drawn at its own size, then scaled once onto the page */
      var drawn = { kind: s.kind, size: num(s.size, 30) * scale, left: 0, top: 0,
                    rot: num(s.rot, 0), degrees: s.degrees, sides: s.sides };
      var before = spots.length;
      drawShape(drawn, function (x, y) {
        var p = toPage(left + x, top + y);
        spots.push({ x: p.x, y: p.y });
      });
      var count = spots.length - before;

      var w = box.w * scale, h = box.h * scale;
      var px = area.x + left * scale, py = area.y + top * scale;
      if (px < area.x - 0.5 || py < area.y - 0.5 ||
          px + w > area.x + area.w + 0.5 || py + h > area.y + area.h + 0.5) {
        problems.push({ kind: 'edge', index: i });
      }
      for (var j = 0; j < i; j++) {
        var o = list[j];
        if (!o || KINDS.indexOf(o.kind) < 0) continue;
        var ob = shapeBox(o);
        var ox = area.x + num(o.left, 0) * scale, oy = area.y + num(o.top, 0) * scale;
        var ow = ob.w * scale, oh = ob.h * scale;
        if (px < ox + ow && ox < px + w && py < oy + oh && oy < py + h) {
          /* one shape inside another is the whole point of a page like a circle in a
             triangle, so a box that sits wholly inside the other is not a collision */
          var inside = px >= ox && py >= oy && px + w <= ox + ow && py + h <= oy + oh;
          var holds = ox >= px && oy >= py && ox + ow <= px + w && oy + oh <= py + h;
          if (!inside && !holds) problems.push({ kind: 'collide', index: i, other: j });
        }
      }

      var el = { kind: 'shape', shape: s.kind, index: i, x: px, y: py, w: w, h: h,
                 texture: s.kind === 'circle' ? 'circle outline' : 'solid line',
                 tex: s.kind === 'circle' ? 'tacTexCircle' : 'tacTexOutline', rows: 1,
                 size: num(s.size, 30), rot: num(s.rot, 0), degrees: num(s.degrees, 0),
                 sides: num(s.sides, 0), label: String(s.label || ''), dots: count };
      els.push(el);

      var cells = labelCells(s.label, opts.translate);
      if (cells.length) {
        var lx = px + w / 2 - cells.length * CELL / 2;
        var ly = py - 8;
        for (var c = 0; c < cells.length; c++) {
          var d = cells[c];
          if (!d || d === '0') continue;
          for (var k = 0; k < d.length; k++) {
            var n = parseInt(d[k], 10);
            if (!n || n > 6) continue;
            spots.push({ x: lx + c * CELL + ((n - 1) % 2) * DOT + DOT / 2,
                         y: ly + Math.floor((n - 1) / 2) * DOT + DOT / 2 });
          }
        }
        els.push({ kind: 'label', index: i, x: lx, y: ly, w: cells.length * CELL, h: 3 * DOT,
                   text: String(s.label) });
      }
    }

    /* the scale, said on the page itself: a figure that cannot be measured is a picture */
    var said = opts.scaleText || (scale === 1 ? '1 cm = 1 cm' : '1 cm = ' + scale + ' mm');
    var cells2 = labelCells(said, opts.translate);
    if (cells2.length) {
      var sw = cells2.length * CELL, sx = area.x + area.w / 2 - sw / 2, sy = area.y + area.h - 14;
      for (var c2 = 0; c2 < cells2.length; c2++) {
        var dd = cells2[c2];
        if (!dd || dd === '0') continue;
        for (var k2 = 0; k2 < dd.length; k2++) {
          var n2 = parseInt(dd[k2], 10);
          if (!n2 || n2 > 6) continue;
          spots.push({ x: sx + c2 * CELL + ((n2 - 1) % 2) * DOT + DOT / 2,
                       y: sy + Math.floor((n2 - 1) / 2) * DOT + DOT / 2 });
        }
      }
      els.push({ kind: 'label', scale: true, x: sx, y: sy, w: sw, h: 3 * DOT, text: said });
    }

    return { spots: spots, els: els, area: area, problems: problems, scale: scale };
  }

  return { build: build, kinds: KINDS, shapeBox: shapeBox, labelCells: labelCells };
}));
