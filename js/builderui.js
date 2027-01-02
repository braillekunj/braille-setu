/* The builder on the drawings page: a list of shapes, added one at a time, read out in full
   after every change, and made into one page.

   It is off until js/config.js says builder: true. Nothing here touches a saved setting or
   the embosser's address: the list lives on the page and is gone when the page is closed. */
(function () {
  "use strict";

  var CFG = window.PORTAL || {};
  if (CFG.builder !== true) return;
  var B = window.Builder;
  var card = document.getElementById('builder');
  if (!B || !card) return;
  card.hidden = false;

  var SHAPES = [];
  var editing = -1;

  var WORDS = {
    en: {
      point: "point", line: "line", triangle: "triangle", square: "square", circle: "circle",
      arc: "arc", polygon: "polygon", angle: "angle",
      shape: "Shape", size: "size", sides: "sides", degrees: "degrees",
      top: "from the top", left: "from the left", turned: "turned", label: "label",
      none: "no label", mm: "mm", deg: "degrees",
      empty: "No shape yet. Fill the size and press Add it.",
      list: "{n} shapes: ",
      listOne: "1 shape: ",
      added: "{n} shapes on the page.",
      up: "Up", down: "Down", edit: "Change", remove: "Remove",
      gone: "Removed. {n} left.",
      goneOne: "Removed. 1 left.",
      editing: "Shape {n} is back in the form. Change it and press Add it.",
      collide: "Shapes {a} and {b} overlap.",
      edge: "Shape {n} runs off the page.",
      ready: "Page ready.",
      built: "Page made: {n} shapes.",
      noengine: "The drawing engine is missing."
    },
    hi: {
      point: "बिंदु", line: "रेखा", triangle: "त्रिभुज", square: "चौकोर", circle: "वृत्त",
      arc: "चाप", polygon: "बहुभुज", angle: "कोण",
      shape: "आकार", size: "नाप", sides: "भुजाएँ", degrees: "डिग्री",
      top: "ऊपर से", left: "बाएँ से", turned: "घुमाव", label: "लेबल",
      none: "लेबल नहीं", mm: "मिमी", deg: "डिग्री",
      empty: "अभी कोई आकार नहीं। नाप भरकर जोड़िए दबाइए।",
      list: "{n} आकार: ",
      listOne: "1 आकार: ",
      added: "पेज पर {n} आकार।",
      up: "ऊपर", down: "नीचे", edit: "बदलिए", remove: "हटाइए",
      gone: "हट गया। {n} बचे।",
      goneOne: "हट गया। 1 बचा।",
      editing: "आकार {n} फ़ॉर्म में आ गया। बदलकर जोड़िए दबाइए।",
      collide: "आकार {a} और {b} एक-दूसरे में घुस रहे हैं।",
      edge: "आकार {n} पेज से बाहर जा रहा है।",
      ready: "पेज तैयार है।",
      built: "पेज बना: {n} आकार।",
      noengine: "चित्र बनाने वाला हिस्सा नहीं मिला।"
    }
  };

  function lang() { return document.documentElement.lang === 'hi' ? 'hi' : 'en'; }
  function W(key) { return (WORDS[lang()] || WORDS.en)[key] || (WORDS.en)[key] || key; }
  function $(id) { return document.getElementById(id); }
  function num(id, fallback) {
    var el = $(id);
    var v = el ? parseFloat(el.value) : NaN;
    return isFinite(v) ? v : fallback;
  }

  function say(text) {
    var el = $('build-status');
    if (el) el.textContent = text || '';
  }

  function describe(s, i) {
    var bits = [];
    bits.push((i + 1) + '. ' + W(s.kind));
    bits.push(W('size') + ' ' + s.size + ' ' + W('mm'));
    if (s.kind === 'polygon') bits.push(W('sides') + ' ' + s.sides);
    if (s.kind === 'angle' || s.kind === 'arc') bits.push(W('degrees') + ' ' + s.degrees);
    bits.push(W('top') + ' ' + s.top + ' ' + W('mm'));
    bits.push(W('left') + ' ' + s.left + ' ' + W('mm'));
    bits.push(W('turned') + ' ' + s.rot + ' ' + W('deg'));
    bits.push(W('label') + ' ' + (s.label ? s.label : W('none')));
    return bits.join(', ');
  }

  function rowButton(label, name, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.setAttribute('aria-label', label + ', ' + name);
    b.addEventListener('click', onClick);
    return b;
  }

  function render(focusIndex) {
    var list = $('build-list');
    if (!list) return;
    list.innerHTML = '';
    for (var i = 0; i < SHAPES.length; i++) {
      (function (i) {
        var s = SHAPES[i];
        var li = document.createElement('li');
        var span = document.createElement('span');
        span.className = 'book-name';
        span.textContent = describe(s, i);
        li.appendChild(span);
        var up = rowButton(W('up'), describe(s, i), function () { move(i, -1); });
        var down = rowButton(W('down'), describe(s, i), function () { move(i, 1); });
        up.disabled = i === 0;
        down.disabled = i === SHAPES.length - 1;
        li.appendChild(up);
        li.appendChild(down);
        li.appendChild(rowButton(W('edit'), describe(s, i), function () { edit(i); }));
        li.appendChild(rowButton(W('remove'), describe(s, i), function () { drop(i); }));
        list.appendChild(li);
        if (focusIndex === i) {
          var btns = li.querySelectorAll('button');
          for (var k = 0; k < btns.length; k++) if (!btns[k].disabled) { btns[k].focus(); return; }
        }
      }(i));
    }
  }

  /* the whole list, read in one breath: a reader who has just changed something should not
     have to walk the list to hear what the page now holds */
  function announce(extra) {
    if (!SHAPES.length) { say(W('empty')); return; }
    var text = (SHAPES.length === 1 ? W('listOne') : W('list').replace('{n}', SHAPES.length));
    for (var i = 0; i < SHAPES.length; i++) text += (i ? '; ' : '') + describe(SHAPES[i], i);
    if (extra) text += ' ' + extra;
    say(text);
  }

  function shapeFromForm() {
    return {
      kind: $('build-kind') ? $('build-kind').value : 'triangle',
      size: Math.max(2, num('build-size', 40)),
      sides: Math.max(3, Math.min(12, num('build-sides', 5))),
      degrees: Math.max(5, Math.min(360, num('build-deg', 90))),
      top: Math.max(0, num('build-top', 20)),
      left: Math.max(0, num('build-left', 20)),
      rot: num('build-rot', 0),
      label: String(($('build-label') && $('build-label').value) || '').trim()
    };
  }

  function move(i, by) {
    var j = i + by;
    if (j < 0 || j >= SHAPES.length) return;
    var moved = SHAPES.splice(i, 1)[0];
    SHAPES.splice(j, 0, moved);
    render(j);
    announce();
  }

  function drop(i) {
    SHAPES.splice(i, 1);
    render(Math.min(i, SHAPES.length - 1));
    say(SHAPES.length === 1 ? W('goneOne') : W('gone').replace('{n}', SHAPES.length));
  }

  function edit(i) {
    var s = SHAPES[i];
    if (!s) return;
    $('build-kind').value = s.kind;
    $('build-size').value = s.size;
    $('build-sides').value = s.sides;
    $('build-deg').value = s.degrees;
    $('build-top').value = s.top;
    $('build-left').value = s.left;
    $('build-rot').value = s.rot;
    $('build-label').value = s.label;
    editing = i;
    toggleRows();
    say(W('editing').replace('{n}', i + 1));
    if ($('build-size')) $('build-size').focus();
  }

  function toggleRows() {
    var kind = $('build-kind') ? $('build-kind').value : '';
    if ($('build-sides-row')) $('build-sides-row').hidden = kind !== 'polygon';
    if ($('build-deg-row')) $('build-deg-row').hidden = (kind !== 'angle' && kind !== 'arc');
  }

  function add() {
    var s = shapeFromForm();
    if (editing >= 0) {
      SHAPES[editing] = s;
      var at = editing;
      editing = -1;
      render(at);
      announce();
      return;
    }
    SHAPES.push(s);
    render(SHAPES.length - 1);
    announce();
  }

  function buildPage() {
    if (!window.Builder) { say(W('noengine')); return; }
    if (!SHAPES.length) { say(W('empty')); return; }
    var n = Math.max(1, num('build-scale', 10));
    var scale = n / 10;                       /* 10 mm to the centimetre is 1:1 */
    var scaleText = n === 10 ? '1 cm = 1 cm' : '1 cm = ' + n + ' mm';
    var built = window.Builder.build(SHAPES, {
      a4: window.TACTILE && window.TACTILE.A4 ? window.TACTILE.A4 : { w: 210, h: 297, edge: 10 },
      scale: scale,
      scaleText: scaleText,
      translate: window.BuildTranslate || null
    });
    if (!built || !built.spots.length) { say(W('noengine')); return; }
    var warn = [];
    for (var i = 0; i < built.problems.length; i++) {
      var p = built.problems[i];
      if (p.kind === 'edge') warn.push(W('edge').replace('{n}', p.index + 1));
      else warn.push(W('collide').replace('{a}', p.other + 1).replace('{b}', p.index + 1));
    }
    if (window.BuiltPage) {
      window.BuiltPage(built, function (check) {
        say(W('built').replace('{n}', SHAPES.length) + (warn.length ? ' ' + warn.join(' ') : '') + (check ? ' ' + check : ''));
      });
    } else {
      say(W('noengine'));
    }
  }

  function wire() {
    if ($('build-kind')) $('build-kind').addEventListener('change', toggleRows);
    if ($('build-add')) $('build-add').addEventListener('click', add);
    if ($('build-page')) $('build-page').addEventListener('click', buildPage);
    toggleRows();
    say(W('empty'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
}());
