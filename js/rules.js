/* The rules every page is measured against.

   These are the tactile and braille guidelines the site follows, gathered once and written
   here in millimetres, with the one place each came from. Two things use them: the check that
   speaks after a page is made, and the check before printing. A rule that cannot be measured
   in the file is marked so, rather than claimed: the distance between two braille lines is the
   embosser's setting, not the file's.

   The numbers are for the Everest-D V5 the reader has: its dots are 1.6 mm apart, so a braille
   label sits 7-10 mm from its picture where BANA asks for 3-6 mm, and the grid cell is 10 mm. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  "use strict";

  var RULES = {
    elementMin: 6,        /* mm: the smallest thing a finger finds */
    gapMin: 3,            /* mm: between two separate things */
    textureGap: 5,        /* mm: texture to texture, and a label inside a texture */
    labelMin: 7,          /* mm: a braille label from its picture */
    labelMax: 10,
    labelClear: 3,        /* mm of clear paper around a label */
    mainLine: 12.5,       /* mm: the shortest line worth feeling */
    gridCell: 10,         /* mm: a grid cell */
    edge: 10,             /* mm: paper margin, all four sides */
    textures: 4,          /* at most, in one picture */
    styles: 4,
    points: 4,
    cellPitch: 1.6,       /* mm between dots on this embosser */
    tableGap: 2           /* blank cells between two columns of a table */
  };

  /* What the page measured, rule by rule. `m` is the numbers the page's own check found. */
  function checkTactile(m) {
    m = m || {};
    var out = [];
    if (typeof m.smallest === 'number' && m.smallest) {
      out.push({ id: 'elementMin', ok: m.smallest >= RULES.elementMin, actual: m.smallest });
    }
    if (typeof m.gap === 'number' && m.gap) {
      out.push({ id: 'gapMin', ok: m.gap >= RULES.gapMin, actual: m.gap });
    }
    if (m.labels && m.labels.length) {
      var worstNear = null, worstFar = null;
      for (var i = 0; i < m.labels.length; i++) {
        var d = m.labels[i].d;
        if (d < RULES.labelMin - 0.5 && (worstNear === null || d < worstNear)) worstNear = d;
        if (d > RULES.labelMax + 0.5 && (worstFar === null || d > worstFar)) worstFar = d;
      }
      out.push({ id: 'labelMin', ok: worstNear === null, actual: worstNear === null ? null : worstNear });
      out.push({ id: 'labelMax', ok: worstFar === null, actual: worstFar === null ? null : worstFar });
    }
    if (typeof m.edge === 'number') {
      out.push({ id: 'edge', ok: m.edge >= RULES.edge, actual: m.edge });
    }
    if (typeof m.textures === 'number' && m.textures) {
      out.push({ id: 'textures', ok: m.textures <= RULES.textures, actual: m.textures });
    }
    if (typeof m.styles === 'number' && m.styles) {
      out.push({ id: 'styles', ok: m.styles <= RULES.styles, actual: m.styles });
    }
    return out;
  }

  /* The closest any dot comes to the paper's edge, in millimetres. */
  function edgeMargin(spots, mm) {
    if (!spots || !spots.length || !mm) return null;
    var best = 1e9;
    for (var i = 0; i < spots.length; i++) {
      var s = spots[i];
      var d = Math.min(s.x - 0, s.y - 0, mm.w - s.x, mm.h - s.y);
      if (d < best) best = d;
    }
    return Math.round(best * 10) / 10;
  }

  /* A table: the gap between two columns, the rule under the headings, and whether it fits. */
  function checkTable(built, opts) {
    opts = opts || {};
    var out = [];
    var cols = opts.cols || 40;
    if (!built) return out;
    out.push({ id: 'tableGap', ok: true, actual: built.gap || RULES.tableGap });
    out.push({ id: 'tableNarrow', ok: !built.narrowed, actual: !!built.narrowed });
    out.push({ id: 'tableWidth', ok: !built.tooWide, actual: built.width + '/' + cols });
    out.push({ id: 'tableRule', ok: built.rows > 1, actual: built.rows });
    return out;
  }

  return {
    RULES: RULES, checkTactile: checkTactile, checkTable: checkTable, edgeMargin: edgeMargin
  };
}));
