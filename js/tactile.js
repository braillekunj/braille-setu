/* Tactile graphics: a picture in, a page that can be felt out.

   Everything runs in the page, like the rest of the site. The picture is read with a canvas,
   cleaned here, redrawn on the embosser's dot grid at a size the fingers can read, and the
   PDF is written here, in millimetres, so it prints at 100% and lands where it should.

   Three physical facts decide everything below, and they are the reason a picture is never
   simply shrunk onto the page:
     - an embossed dot is about 1.6 mm across;
     - two lines closer than about 1.3 mm feel like one line;
     - BANA asks for about 3 mm between separate elements, 12.5 mm for the shortest line
       worth feeling, and nothing smaller than 6 mm square.
   So the drawing is scaled UP until its tightest gap is 3 mm, and parts that cannot reach
   that on one page are taken out and counted, not squeezed in.

   Pure code: no DOM, no canvas, no network. js/app.js reads the file and draws the preview. */
(function (root) {
  "use strict";

  var A4W = 210, A4H = 297;      /* the sheet, in mm */
  var EDGE = 10;                 /* nothing within this of the paper edge */
  var MIN_GAP = 3;               /* mm of clear paper between parts that must read apart */
  var MIN_CENTRES = MIN_GAP + 1.6;  /* the same, dot centre to dot centre */
  var MIN_LINE = 12.5;           /* mm, the shortest line worth feeling */
  var MIN_SIDE = 6;              /* mm, the smallest square worth feeling */
  var DOT_MM = 1.6;              /* mm, the width of an embossed dot */
  var PT = 72 / 25.4;            /* points in a millimetre */

  /* Detail is how much of the picture is kept, not how sharp it looks: a page has room for
     so many parts, and past that they stop reading as separate things. */
  var DETAIL = {
    low: { mul: 1.8, cap: 90 },
    medium: { mul: 1.3, cap: 220 },
    high: { mul: 1.0, cap: 600 }
  };
  var THICK = { thin: 1, medium: 2, thick: 3 };

  function fail(reason, stats) {
    return { ok: false, reason: reason, stats: stats || {} };
  }

  /* ---------- what kind of picture is this ---------- */
  /* A photograph has tones all through the range and grain everywhere; a drawing is mostly
     paper and ink with flat space between. That is the whole test, and it is enough to tell
     a map from a snapshot of a street. */
  function analyse(gray, w, h, colour) {
    var n = w * h, i, v;
    var hist = new Uint32Array(256);
    for (i = 0; i < n; i++) hist[gray[i]]++;

    var mid = 0, tail = 0;
    for (v = 0; v < 256; v++) {
      if (v >= 48 && v <= 207) mid += hist[v];
      else tail += hist[v];
    }
    var midFrac = mid / n;

    /* flatness: the share of pixels whose 3 x 3 neighbourhood is one tone. Paper and ink are
       flat; a photograph is never flat, even where it looks it. */
    var flat = 0, tested = 0;
    var step = Math.max(1, Math.floor(Math.sqrt(n / 250000)));
    for (var y = 1; y < h - 1; y += step) {
      for (var x = 1; x < w - 1; x += step) {
        var lo = 255, hi = 0;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            v = gray[(y + dy) * w + x + dx];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
        tested++;
        if (hi - lo <= 4) flat++;
      }
    }
    var flatFrac = tested ? flat / tested : 0;

    var score = 0.55 * midFrac + 0.45 * (1 - flatFrac);
    /* a picture with colour all over it is a photograph even when it has flat areas: a
       drawing uses a few flat colours, a photo runs through the whole wheel */
    if (typeof colour === "number" && colour > 0.34 && flatFrac < 0.62) score += 0.25;

    return {
      photo: score > 0.55,
      score: score,
      midFrac: midFrac,
      flatFrac: flatFrac
    };
  }

  /* ---------- ink, or nothing ---------- */
  /* A drawing is ink against paper, so the two ends of its own histogram give the level
     between them. A picture with no contrast has no lines to feel. */
  function binarise(gray, w, h) {
    var n = w * h, i;
    var hist = new Uint32Array(256);
    for (i = 0; i < n; i++) hist[gray[i]]++;
    /* the ends of the picture, not of its histogram: a drawing is two tones with nothing
       between them, and a percentile of that lands on the paper */
    var floor = Math.max(1, Math.round(n * 0.002));
    var lo = 0, hi = 255;
    for (i = 0; i < 256; i++) if (hist[i] >= floor) { lo = i; break; }
    for (i = 255; i >= 0; i--) if (hist[i] >= floor) { hi = i; break; }
    if (hi - lo < 26) return null;
    var thr = lo + (hi - lo) * 0.45;
    var ink = new Uint8Array(n);
    var count = 0;
    for (i = 0; i < n; i++) {
      if (gray[i] < thr) { ink[i] = 1; count++; }
    }
    /* white lines on a dark ground read as paper on ink: the larger side is the ground */
    if (count > n * 0.6) {
      count = 0;
      for (i = 0; i < n; i++) { ink[i] = ink[i] ? 0 : 1; if (ink[i]) count++; }
    }
    return { ink: ink, count: count, thr: thr };
  }

  /* a lone speck is not a line: one pass is enough at this stage, the grid cleans the rest */
  function despeckle(ink, w, h) {
    var out = ink.slice();
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var i = y * w + x;
        if (!ink[i]) continue;
        var n = ink[i - w - 1] + ink[i - w] + ink[i - w + 1] +
                ink[i - 1] + ink[i + 1] +
                ink[i + w - 1] + ink[i + w] + ink[i + w + 1];
        if (n <= 1) out[i] = 0;
      }
    }
    return out;
  }

  /* ---------- parts of the picture, in the picture ---------- */
  function labelSource(ink, w, h) {
    var lab = new Int32Array(w * h).fill(-1);
    var list = [];
    var stack = new Int32Array(w * h);
    for (var s = 0; s < w * h; s++) {
      if (!ink[s] || lab[s] >= 0) continue;
      var id = list.length;
      var top = 0;
      stack[top++] = s;
      lab[s] = id;
      var x0 = w, y0 = h, x1 = -1, y1 = -1, area = 0;
      while (top) {
        var i = stack[--top];
        var x = i % w, y = (i - x) / w;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        area++;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            var j = yy * w + xx;
            if (ink[j] && lab[j] < 0) { lab[j] = id; stack[top++] = j; }
          }
        }
      }
      list.push({ id: id, x0: x0, y0: y0, x1: x1, y1: y1, area: area });
    }
    return { lab: lab, list: list };
  }

  /* the smallest part of the picture, so a page of a thousand specks keeps its big shapes */
  function orderBySize(list) {
    return list.slice().sort(function (a, b) {
      var am = Math.max(a.x1 - a.x0, a.y1 - a.y0);
      var bm = Math.max(b.x1 - b.x0, b.y1 - b.y0);
      if (bm !== am) return bm - am;
      return b.area - a.area;
    });
  }

  /* ---------- the sheet the dots go on ---------- */
  function sheet(pitch, topReserve) {
    var usableW = A4W - EDGE * 2, usableH = A4H - EDGE * 2 - (topReserve || 0);
    return {
      pitch: pitch,
      cols: Math.max(1, Math.floor(usableW / pitch)),
      rows: Math.max(1, Math.floor(usableH / pitch)),
      w: usableW,
      h: usableH
    };
  }

  /* ---------- redrawing the picture on the dot grid ---------- */
  /* Every ink pixel is put where it lands once the drawing is scaled, and the cell it lands
     in is marked. A thin line therefore stays one dot wide however far the drawing is
     enlarged, which is what makes it feel like a line and not like a smear. */
  function rasterise(ink, w, h, box, keep, srcLab, scale, page) {
    var cols = page.cols, rows = page.rows, pitch = page.pitch;
    var grid = new Uint8Array(cols * rows);
    var offX = (page.w - (box.x1 - box.x0 + 1) * scale) / 2;
    var offY = (page.h - (box.y1 - box.y0 + 1) * scale) / 2;
    /* a picture enlarged past one dot per pixel needs each pixel to cover its dot and the
       dots beside it, or a line comes out in dashes */
    var reach = Math.max(0, Math.ceil(scale / pitch) - 1);

    function cx(x) { return Math.floor((offX + (x - box.x0 + 0.5) * scale) / pitch); }
    function cy(y) { return Math.floor((offY + (y - box.y0 + 0.5) * scale) / pitch); }
    function mark(c, r) {
      for (var dy = -reach; dy <= reach; dy++) {
        for (var dx = -reach; dx <= reach; dx++) {
          var cc = c + dx, rr = r + dy;
          if (cc >= 0 && cc < cols && rr >= 0 && rr < rows) grid[rr * cols + cc] = 1;
        }
      }
    }
    function on(x, y) {
      var i = y * w + x;
      return ink[i] && (!keep || keep[srcLab[i]]);
    }

    var x, y, c, r;
    /* a run of ink across becomes a run of dots across, with no dot missed between: a line
       that is not continuous on the page is not a line to a finger */
    for (y = box.y0; y <= box.y1; y++) {
      r = cy(y);
      x = box.x0;
      while (x <= box.x1) {
        if (!on(x, y)) { x++; continue; }
        var xs = x;
        while (x <= box.x1 && on(x, y)) x++;
        var c0 = cx(xs), c1 = cx(x - 1);
        if (c0 > c1) { var t = c0; c0 = c1; c1 = t; }
        for (c = c0; c <= c1; c++) mark(c, r);
      }
    }
    /* and the same down the page */
    for (x = box.x0; x <= box.x1; x++) {
      c = cx(x);
      y = box.y0;
      while (y <= box.y1) {
        if (!on(x, y)) { y++; continue; }
        var ys = y;
        while (y <= box.y1 && on(x, y)) y++;
        var r0 = cy(ys), r1 = cy(y - 1);
        if (r0 > r1) { var t2 = r0; r0 = r1; r1 = t2; }
        for (r = r0; r <= r1; r++) mark(c, r);
      }
    }
    return grid;
  }

  /* ---------- parts of the page, on the grid ---------- */
  function labelGrid(grid, cols, rows) {
    var lab = new Int32Array(cols * rows).fill(-1);
    var list = [];
    var stack = new Int32Array(cols * rows);
    for (var s = 0; s < cols * rows; s++) {
      if (!grid[s] || lab[s] >= 0) continue;
      var id = list.length, top = 0;
      stack[top++] = s; lab[s] = id;
      var x0 = cols, y0 = rows, x1 = -1, y1 = -1, area = 0;
      while (top) {
        var i = stack[--top];
        var x = i % cols, y = (i - x) / cols;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        area++;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= cols) continue;
            var j = yy * cols + xx;
            if (grid[j] && lab[j] < 0) { lab[j] = id; stack[top++] = j; }
          }
        }
      }
      list.push({ id: id, x0: x0, y0: y0, x1: x1, y1: y1, area: area });
    }
    return { lab: lab, list: list };
  }

  /* ---------- how far apart two parts really are ---------- */
  /* Each empty cell is handed the nearest part and its distance; where two neighbours were
     handed different parts, the gap between those two is the sum of their two distances.
     The smallest of those is the tightest place on the page. */
  var BIG = 1e9;
  function gaps(grid, cols, rows, lab, count) {
    var n = cols * rows;
    var dist = new Float64Array(n);
    var own = new Int32Array(n);
    var i, x, y;
    for (i = 0; i < n; i++) {
      if (grid[i]) { dist[i] = 0; own[i] = lab[i]; }
      else { dist[i] = BIG; own[i] = -1; }
    }
    var A = 1, B = Math.SQRT2;
    for (y = 0; y < rows; y++) {
      for (x = 0; x < cols; x++) {
        i = y * cols + x;
        if (dist[i] === 0) continue;
        var best = dist[i], who = own[i];
        if (x > 0 && dist[i - 1] + A < best) { best = dist[i - 1] + A; who = own[i - 1]; }
        if (y > 0) {
          if (dist[i - cols] + A < best) { best = dist[i - cols] + A; who = own[i - cols]; }
          if (x > 0 && dist[i - cols - 1] + B < best) { best = dist[i - cols - 1] + B; who = own[i - cols - 1]; }
          if (x < cols - 1 && dist[i - cols + 1] + B < best) { best = dist[i - cols + 1] + B; who = own[i - cols + 1]; }
        }
        dist[i] = best; own[i] = who;
      }
    }
    for (y = rows - 1; y >= 0; y--) {
      for (x = cols - 1; x >= 0; x--) {
        i = y * cols + x;
        if (dist[i] === 0) continue;
        var b2 = dist[i], w2 = own[i];
        if (x < cols - 1 && dist[i + 1] + A < b2) { b2 = dist[i + 1] + A; w2 = own[i + 1]; }
        if (y < rows - 1) {
          if (dist[i + cols] + A < b2) { b2 = dist[i + cols] + A; w2 = own[i + cols]; }
          if (x < cols - 1 && dist[i + cols + 1] + B < b2) { b2 = dist[i + cols + 1] + B; w2 = own[i + cols + 1]; }
          if (x > 0 && dist[i + cols - 1] + B < b2) { b2 = dist[i + cols - 1] + B; w2 = own[i + cols - 1]; }
        }
        dist[i] = b2; own[i] = w2;
      }
    }
    var min = BIG, pairA = -1, pairB = -1;
    for (y = 0; y < rows; y++) {
      for (x = 0; x < cols; x++) {
        i = y * cols + x;
        if (grid[i]) continue;
        if (x < cols - 1 && own[i] >= 0 && own[i + 1] >= 0 && own[i] !== own[i + 1]) {
          var g = dist[i] + dist[i + 1] + 0.5;
          if (g < min) { min = g; pairA = own[i]; pairB = own[i + 1]; }
        }
        if (y < rows - 1 && own[i] >= 0 && own[i + cols] >= 0 && own[i] !== own[i + cols]) {
          var g2 = dist[i] + dist[i + cols] + 0.5;
          if (g2 < min) { min = g2; pairA = own[i]; pairB = own[i + cols]; }
        }
      }
    }
    return { min: min === BIG ? Infinity : min, a: pairA, b: pairB, dist: dist, own: own };
  }

  /* ---------- paper trapped inside the drawing ---------- */
  /* A hole too small to feel is filled in, because a finger reads it as a bump. A drawing
     with many of them is not a drawing with holes: it is a lattice of lines closer than a
     finger can tell apart, and one page cannot carry it however it is scaled. That is the
     one thing this page refuses besides a photograph. */
  function enclosed(grid, cols, rows, dist, pitch) {
    var seen = new Uint8Array(cols * rows);
    var stack = new Int32Array(cols * rows);
    var tight = [];
    for (var s0 = 0; s0 < cols * rows; s0++) {
      if (grid[s0] || seen[s0]) continue;
      var top = 0, cells = [], edge = false;
      stack[top++] = s0; seen[s0] = 1;
      while (top) {
        var i = stack[--top];
        cells.push(i);
        var x = i % cols, y = (i - x) / cols;
        if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) edge = true;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= rows) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= cols) continue;
            var j = yy * cols + xx;
            if (!grid[j] && !seen[j]) { seen[j] = 1; stack[top++] = j; }
          }
        }
      }
      if (edge) continue;
      var widest = 0;
      for (var k = 0; k < cells.length; k++) if (dist[cells[k]] > widest) widest = dist[cells[k]];
      if (widest * 2 * pitch < MIN_GAP) tight.push(cells);
    }
    return tight;
  }

  /* ---------- the parts that are too small to feel ---------- */
  function sizeRule(mul) {
    return function (part, pitch) {
      var bw = (part.x1 - part.x0 + 1) * pitch;
      var bh = (part.y1 - part.y0 + 1) * pitch;
      var long = Math.max(bw, bh), short = Math.min(bw, bh);
      if (long >= MIN_LINE * mul) return true;
      if (short >= MIN_SIDE * mul && long >= MIN_SIDE * mul) return true;
      return false;
    };
  }

  /* ---------- lines the thickness asked for ---------- */
  /* One dot is a line; a thicker line is another row of dots beside it. The row is added to
     one side only, so a line of one dot is 1.6 mm, of two is 3.2 mm, of three is 4.8 mm,
     instead of jumping by a dot on each side. */
  function grow(grid, cols, rows, t) {
    var out = grid;
    for (var step = 0; step < t; step++) {
      var next = out.slice();
      for (var y = 0; y < rows; y++) {
        for (var x = 0; x < cols; x++) {
          var i = y * cols + x;
          if (!out[i]) continue;
          if (x + 1 < cols) next[i + 1] = 1;
          if (y + 1 < rows) next[i + cols] = 1;
        }
      }
      out = next;
    }
    return out;
  }

  /* ---------- the whole job ---------- */
  /* ---------- a photograph made readable by hand ---------- */
  /* A photo is tones and grain, which no finger can follow. This turns one into lines:
     the background at the edges goes, what is left is thinned to its outline, the outline is
     made thick enough to feel, and specks too small to mean anything are dropped. */
  function clean(gray, w, h, opts) {
    opts = opts || {};
    var level = opts.level === 'simple' ? 'simple' : opts.level === 'detailed' ? 'detailed' : 'medium';
    var n = w * h, i, x, y;

    /* the background is whatever tone the four edges agree on */
    var hist = new Uint32Array(256);
    for (x = 0; x < w; x++) { hist[gray[x]]++; hist[gray[(h - 1) * w + x]]++; }
    for (y = 0; y < h; y++) { hist[gray[y * w]]++; hist[gray[y * w + w - 1]]++; }
    var bg = 0, best = -1;
    for (i = 0; i < 256; i++) if (hist[i] > best) { best = hist[i]; bg = i; }

    var thr = level === 'simple' ? 36 : level === 'detailed' ? 22 : 28;
    var mask = new Uint8Array(n);
    for (i = 0; i < n; i++) mask[i] = Math.abs(gray[i] - bg) > thr ? 1 : 0;

    /* specks: anything too small to be felt is dropped */
    var minArea = Math.max(12, Math.round(n * (level === 'simple' ? 0.0018 : level === 'detailed' ? 0.0002 : 0.0006)));
    dropSmall(mask, w, h, minArea);

    /* a hole a finger cannot tell from a speck is not a hole */
    var holes = new Uint8Array(n);
    for (i = 0; i < n; i++) holes[i] = mask[i] ? 0 : 1;
    dropSmall(holes, w, h, minArea * 2);

    /* the outline: what is left after shaving the inside away */
    var r = Math.max(1, Math.round(Math.min(w, h) * (level === 'simple' ? 0.006 : level === 'detailed' ? 0.0015 : 0.003)));
    var inner = erode(mask, w, h, r);
    var line = new Uint8Array(n);
    for (i = 0; i < n; i++) line[i] = mask[i] && !inner[i] ? 1 : 0;

    /* thick enough for a finger: the embosser needs about two millimetres of dots */
    var fat = Math.max(1, Math.round(Math.min(w, h) * (level === 'simple' ? 0.012 : level === 'detailed' ? 0.004 : 0.007)));
    line = dilate(line, w, h, fat);
    line = smooth(line, w, h);

    var out = new Uint8Array(n);
    var shapes = countShapes(line, w, h);
    for (i = 0; i < n; i++) out[i] = line[i] ? 0 : 255;
    return { gray: out, w: w, h: h, shapes: shapes, background: bg };
  }

  function dropSmall(mask, w, h, minArea) {
    var n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n), i;
    for (i = 0; i < n; i++) {
      if (!mask[i] || seen[i]) continue;
      var top = 0, count = 0;
      stack[top++] = i; seen[i] = 1;
      var list = [];
      while (top) {
        var p = stack[--top];
        list.push(p); count++;
        var px = p % w, py = (p - px) / w;
        if (px > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
        if (px < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
        if (py > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
        if (py < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
      }
      if (count < minArea) for (var k = 0; k < list.length; k++) mask[list[k]] = 0;
    }
  }

  function countShapes(mask, w, h) {
    var n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n), i, shapes = 0;
    for (i = 0; i < n; i++) {
      if (!mask[i] || seen[i]) continue;
      shapes++;
      var top = 0;
      stack[top++] = i; seen[i] = 1;
      while (top) {
        var p = stack[--top], px = p % w, py = (p - px) / w;
        if (px > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
        if (px < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
        if (py > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
        if (py < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
      }
    }
    return shapes;
  }

  /* square-shaped erosion and dilation, done as two passes so a big radius stays quick */
  function erode(mask, w, h, r) {
    var tmp = new Uint8Array(w * h), out = new Uint8Array(w * h), x, y, k;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        var keep = 1;
        for (k = -r; k <= r && keep; k++) {
          var xx = x + k;
          if (xx < 0 || xx >= w || !mask[y * w + xx]) keep = 0;
        }
        tmp[y * w + x] = keep;
      }
    }
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        var keep2 = 1;
        for (k = -r; k <= r && keep2; k++) {
          var yy = y + k;
          if (yy < 0 || yy >= h || !tmp[yy * w + x]) keep2 = 0;
        }
        out[y * w + x] = keep2;
      }
    }
    return out;
  }

  function dilate(mask, w, h, r) {
    var tmp = new Uint8Array(w * h), out = new Uint8Array(w * h), x, y, k;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        var on = 0;
        for (k = -r; k <= r && !on; k++) {
          var xx = x + k;
          if (xx >= 0 && xx < w && mask[y * w + xx]) on = 1;
        }
        tmp[y * w + x] = on;
      }
    }
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        var on2 = 0;
        for (k = -r; k <= r && !on2; k++) {
          var yy = y + k;
          if (yy >= 0 && yy < h && tmp[yy * w + x]) on2 = 1;
        }
        out[y * w + x] = on2;
      }
    }
    return out;
  }

  /* one majority vote over the 3 x 3 neighbourhood takes the jaggies off a thick line */
  function smooth(mask, w, h) {
    var out = new Uint8Array(w * h), x, y;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        var sum = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            sum += mask[yy * w + xx];
          }
        }
        out[y * w + x] = sum >= 5 ? 1 : 0;
      }
    }
    return out;
  }

  /* opts: { pitch: 1.6|0.5, detail: low|medium|high, thickness: thin|medium|thick } */
  /* the smallest rectangle that holds every dark pixel: the picture, without the paper
     around it */
  function inkBox(ink, w, h) {
    var x0 = w, y0 = h, x1 = -1, y1 = -1, x, y;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        if (!ink[y * w + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  function cropInk(ink, w, h, box) {
    var width = box.x1 - box.x0 + 1, height = box.y1 - box.y0 + 1;
    var out = new Uint8Array(width * height);
    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        out[y * width + x] = ink[(y + box.y0) * w + (x + box.x0)];
      }
    }
    return { ink: out, w: width, h: height };
  }

  function page(gray, w, h, opts) {
    opts = opts || {};
    var pitch = opts.pitch === 0.5 ? 0.5 : DOT_MM;
    var detail = DETAIL[opts.detail] || DETAIL.medium;
    var thick = THICK[opts.thickness] || THICK.medium;
    var topReserve = Math.max(0, opts.topReserve || 0);
    var sheetUsed = sheet(pitch, topReserve);
    var cols = sheetUsed.cols, rows = sheetUsed.rows;

    var look = analyse(gray, w, h, opts.colour);
    if (look.photo) return fail("photo", look);

    var bin = binarise(gray, w, h);
    if (!bin || bin.count < w * h * 0.0004) return fail("empty", { ink: bin ? bin.count : 0 });
    var ink = despeckle(bin.ink, w, h);
    /* the paper around the drawing is not part of it: a picture with wide white margins is
       cut to the ink before it is measured, so it fills the sheet instead of floating in it */
    var crop = inkBox(ink, w, h);
    if (!crop) return fail("empty", {});
    var cut = cropInk(ink, w, h, crop);
    ink = cut.ink; w = cut.w; h = cut.h;

    var src = labelSource(ink, w, h);
    if (!src.list.length) return fail("empty", {});

    /* the biggest parts first, so what survives a busy picture is what matters */
    var ordered = orderBySize(src.list);
    var alive = new Uint8Array(src.list.length);
    var take = Math.min(ordered.length, detail.cap);
    for (var q = 0; q < take; q++) alive[ordered[q].id] = 1;
    var removed = ordered.length - take;

    /* the box the living parts occupy, and the one scale that fills the sheet with it */
    var box = { x0: w, y0: h, x1: -1, y1: -1 };
    for (var k = 0; k < src.list.length; k++) {
      var p = src.list[k];
      if (!alive[p.id]) continue;
      if (p.x0 < box.x0) box.x0 = p.x0;
      if (p.y0 < box.y0) box.y0 = p.y0;
      if (p.x1 > box.x1) box.x1 = p.x1;
      if (p.y1 > box.y1) box.y1 = p.y1;
    }
    if (box.x1 < 0) return fail("empty", {});

    var bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;
    var scale = Math.min(sheetUsed.w / bw, sheetUsed.h / bh);
    /* a chosen size caps the longest side, so a single object lands inside a hand's span
       instead of filling the sheet */
    var maxMm = opts.maxMm || 0;
    if (maxMm > 0) {
      var longPx = Math.max(bw, bh);
      /* one dot of slack, so the finished drawing really is inside the chosen size */
      var cap = Math.max(0, maxMm - pitch) / longPx;
      if (cap < scale) scale = cap;
    }
    var grid = rasterise(ink, w, h, box, alive, src.lab, scale, sheetUsed);

    /* Two clean-up rules, in the order a finger meets them: a part too small to feel goes,
       and two parts that would read as one are pulled apart by taking the smaller away. The
       drawing was already drawn at the size of the sheet, so nothing is shrunk to fit. */
    var rule = sizeRule(detail.mul);
    var g = null, gm = null, gapMm = 0;
    for (var tries = 0; tries < 90; tries++) {
      g = labelGrid(grid, cols, rows);
      if (!g.list.length) return fail("empty", {});

      var drop = 0;
      for (var a = 0; a < g.list.length; a++) {
        if (!rule(g.list[a], pitch)) {
          for (var z = 0; z < grid.length; z++) if (g.lab[z] === g.list[a].id) grid[z] = 0;
          drop++;
        }
      }
      if (drop) { removed += drop; continue; }

      gm = gaps(grid, cols, rows, g.lab, g.list.length);
      gapMm = gm.min === Infinity ? Infinity : gm.min * pitch;
      /* 3 mm of clear paper is 4.6 mm between dot centres: a dot is 1.6 mm across, and two
         dots 3 mm apart would leave 1.4 mm of paper between them */
      if (g.list.length === 1 || gapMm >= MIN_CENTRES) {
        var holesTight = enclosed(grid, cols, rows, gm.dist, pitch);
        if (holesTight.length > 4) return fail("detail", { holes: holesTight.length });
        if (holesTight.length) {
          /* a pinhole is paper a finger cannot find: it is filled, and the drawing closes */
          for (var h = 0; h < holesTight.length; h++) {
            for (var hc = 0; hc < holesTight[h].length; hc++) grid[holesTight[h][hc]] = 1;
          }
          continue;
        }
        break;
      }

      var partA = g.list[gm.a], partB = g.list[gm.b];
      if (!partA || !partB) break;
      var victim = (partA.area <= partB.area) ? partA : partB;
      if (victim.area > grid.length * 0.5) break;
      for (var z2 = 0; z2 < grid.length; z2++) if (g.lab[z2] === victim.id) grid[z2] = 0;
      removed++;
    }

    /* thickness last, and only as much as the gaps can carry */
    var room = gapMm === Infinity ? 9 : Math.floor((gapMm - MIN_CENTRES) / pitch);
    var t = Math.max(0, Math.min(thick - 1, room));
    var final = grow(grid, cols, rows, t);
    var fin = labelGrid(final, cols, rows);
    if (!fin.list.length) return fail("empty", {});
    var gmF = gaps(final, cols, rows, fin.lab, fin.list.length);

    /* where the dots actually are, in millimetres */
    var x0 = cols, y0 = rows, x1 = -1, y1 = -1, dots = 0;
    for (var yy = 0; yy < rows; yy++) {
      for (var xx = 0; xx < cols; xx++) {
        if (!final[yy * cols + xx]) continue;
        dots++;
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx;
        if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
    }
    return {
      ok: true,
      cols: cols,
      rows: rows,
      pitch: pitch,
      grid: final,
      shapes: fin.list.length,
      removed: removed,
      wmm: (x1 - x0 + 1) * pitch,
      hmm: (y1 - y0 + 1) * pitch,
      gapmm: gmF.min === Infinity ? Infinity
        : Math.max(0, gmF.min * pitch - DOT_MM - t * pitch),
      lineMm: (1 + t) * pitch,
      dots: dots,
      scale: scale,
      topReserve: topReserve,
      extra: opts.extra || []
    };
  }

  /* One picture's dots in millimetres, measured from its own bottom-left corner, so several
     pictures can be placed on the sheet without overlapping. */
  function block(pageOut) {
    var pitch = pageOut.pitch, cols = pageOut.cols, rows = pageOut.rows;
    var minC = cols, maxC = -1, minR = rows, maxR = -1;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (!pageOut.grid[r * cols + c]) continue;
        if (c < minC) minC = c; if (c > maxC) maxC = c;
        if (r < minR) minR = r; if (r > maxR) maxR = r;
      }
    }
    if (maxC < 0) return { spots: [], w: 0, h: 0 };
    var spots = [];
    for (var y = minR; y <= maxR; y++) {
      for (var x = minC; x <= maxC; x++) {
        if (!pageOut.grid[y * cols + x]) continue;
        spots.push({ x: (x - minC + 0.5) * pitch, y: (maxR - y + 0.5) * pitch });
      }
    }
    return { spots: spots, w: (maxC - minC + 1) * pitch, h: (maxR - minR + 1) * pitch };
  }

  /* ---------- where every dot sits on the sheet ---------- */
  /* Millimetres from the bottom left corner, the block of dots centred on A4 and never
     inside the 10 mm margin. The PDF and the on-screen drawing both come from here, so what
     is seen and what is embossed cannot drift apart. */
  function places(pageOut) {
    var pitch = pageOut.pitch, cols = pageOut.cols, rows = pageOut.rows;
    var minC = cols, maxC = -1, minR = rows, maxR = -1;
    for (var rr = 0; rr < rows; rr++) {
      for (var cc = 0; cc < cols; cc++) {
        if (!pageOut.grid[rr * cols + cc]) continue;
        if (cc < minC) minC = cc; if (cc > maxC) maxC = cc;
        if (rr < minR) minR = rr; if (rr > maxR) maxR = rr;
      }
    }
    var out = [];
    var reserve = pageOut.topReserve || 0;
    var extra = pageOut.extra || [];
    for (var e = 0; e < extra.length; e++) out.push(extra[e]);
    if (maxC < 0) return out;
    var usedW = (maxC - minC + 1) * pitch, usedH = (maxR - minR + 1) * pitch;
    var availH = A4H - EDGE * 2 - reserve;
    var left = (A4W - usedW) / 2, top = EDGE + reserve + Math.max(0, (availH - usedH) / 2);
    for (var y = minR; y <= maxR; y++) {
      for (var x = minC; x <= maxC; x++) {
        if (!pageOut.grid[y * cols + x]) continue;
        out.push({ x: left + (x - minC + 0.5) * pitch, y: A4H - top - (y - minR + 0.5) * pitch });
      }
    }
    return out;
  }

  /* ---------- the PDF ---------- */
  /* One page, A4, in millimetres through the page's own units, so a viewer at 100% prints it
     exactly where it was drawn. */
  /* One sheet or many, A4, in millimetres through the page's own units, so a viewer at 100%
     prints each page exactly where it was drawn. */
  function pdf(pagesIn, title) {
    var list = Array.isArray(pagesIn) ? pagesIn : [pagesIn];
    var r = DOT_MM / 2;
    var contents = [];
    for (var q = 0; q < list.length; q++) {
      var spots = places(list[q]);
      if (!spots.length) continue;
      var out = [];
      for (var i = 0; i < spots.length; i++) {
        var px = spots[i].x * PT, py = spots[i].y * PT;
        /* each dot carries its own graphics state: a cm that is not reset would stack, and the
           dots would walk off the page one after another */
        out.push("q 1 0 0 1 " + px.toFixed(2) + " " + py.toFixed(2) + " cm /D Do Q");
      }
      contents.push(out.join("\n") + "\n");
    }
    if (!contents.length) return null;

    /* the dot, drawn once and placed as many times as there are dots */
    var k = r * 0.5522847498;
    var circle = [
      "q", "1 0 0 1 0 0 cm", "0 g",
      r.toFixed(3) + " 0 m",
      [r, k, k, r, 0, r].map(function (v) { return v.toFixed(3); }).join(" ") + " c",
      [-k, r, -r, k, -r, 0].map(function (v) { return v.toFixed(3); }).join(" ") + " c",
      [-r, -k, -k, -r, 0, -r].map(function (v) { return v.toFixed(3); }).join(" ") + " c",
      [k, -r, r, -k, r, 0].map(function (v) { return v.toFixed(3); }).join(" ") + " c",
      "h", "f", "Q"
    ].join("\n") + "\n";

    var mmW = (A4W * PT).toFixed(4), mmH = (A4H * PT).toFixed(4);
    var info = "(" + String(title || "Braille Setu tactile page").replace(/[\\()]/g, "") + ")";
    var np = contents.length;
    var formObj = 3 + 2 * np, infoObj = formObj + 1;
    var kids = [];
    for (var pg = 0; pg < np; pg++) kids.push((3 + 2 * pg) + " 0 R");
    var objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + np + " >>"
    ];
    for (var pg2 = 0; pg2 < np; pg2++) {
      var pageObj = 3 + 2 * pg2, contentObj = 4 + 2 * pg2;
      objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + mmW + " " + mmH + "] /Resources << /XObject << /D " + formObj + " 0 R >> >> /Contents " + contentObj + " 0 R >>");
      objects.push("<< /Length " + contents[pg2].length + " >>\nstream\n" + contents[pg2] + "endstream");
    }
    objects.push("<< /Type /XObject /Subtype /Form /FormType 1 /BBox [" + (-r).toFixed(3) + " " + (-r).toFixed(3) + " " + r.toFixed(3) + " " + r.toFixed(3) + "] /Resources << >> /Length " + circle.length + " >>\nstream\n" + circle + "endstream");
    objects.push("<< /Title " + info + " /Creator (Braille Setu) /Producer (Braille Setu) >>");

    var body = "%PDF-1.4\n";
    var offsets = [];
    for (var o2 = 0; o2 < objects.length; o2++) {
      offsets.push(body.length);
      body += (o2 + 1) + " 0 obj\n" + objects[o2] + "\nendobj\n";
    }
    var startxref = body.length;
    body += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
    for (var o3 = 0; o3 < offsets.length; o3++) {
      body += ("0000000000" + offsets[o3]).slice(-10) + " 00000 n \n";
    }
    body += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R /Info " + infoObj + " 0 R >>\nstartxref\n" + startxref + "\n%%EOF\n";

    var bytes = new Uint8Array(body.length);
    for (var b2 = 0; b2 < body.length; b2++) bytes[b2] = body.charCodeAt(b2) & 0xff;
    return bytes;
  }

  var API = {
    analyse: analyse,
    binarise: binarise,
    page: page,
    pdf: pdf,
    sheet: sheet,
    places: places,
    block: block,
    clean: clean,
    A4: { w: A4W, h: A4H, edge: EDGE, dot: DOT_MM }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.TACTILE = API;
})(typeof window !== "undefined" ? window : globalThis);
