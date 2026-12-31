/* The shell every page shares: the navigation, the header with the site name, the language
   chips and the footer. The name, the tagline and the credit live in js/config.js and nowhere
   else, so changing the name is one edit in one place and one run of build.py. */
(function () {
  var P = window.PORTAL || {};
  var NAME = P.name || { en: "", hi: "" };
  var TAGLINE = P.tagline || { en: "", hi: "" };
  var CREDIT = P.credit || "";
  var LANG_KEY = 'bp.lang';

  /* The strip holds only what it takes to use the page; every other route is in the footer,
     which is on every page. */
  var TOP = [
    { key: 'home', en: 'Home', hi: 'होम', href: 'index.html' }
  ];
  var FOOT = [
    { key: 'about', en: 'About', hi: 'परिचय', href: 'about.html' },
    { key: 'privacy', en: 'Privacy', hi: 'प्राइवेसी', href: 'privacy.html' },
    { key: 'terms', en: 'Terms', hi: 'शर्तें', href: 'terms.html' },
    { key: 'contact', en: 'Contact', hi: 'संपर्क', href: 'mailto:accesstantra@gmail.com' },
    { key: 'youtube', en: 'YouTube', hi: 'YouTube', href: 'https://www.youtube.com/@accessibletantra' },
    { key: 'instagram', en: 'Instagram', hi: 'Instagram', href: 'https://www.instagram.com/accessibletantra/' }
  ];
  var NAV = TOP.concat(FOOT);

  /* The mark: one braille cell, six dots, the same shape as the favicon and the app icons. */
  var MARK = '<svg class="mark" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">' +
      '<rect width="40" height="40" rx="10" fill="currentColor"></rect>' +
      '<g fill="#fff">' +
        '<circle cx="14" cy="11.5" r="3.1"></circle><circle cx="26" cy="11.5" r="3.1"></circle>' +
        '<circle cx="14" cy="20" r="3.1"></circle><circle cx="26" cy="20" r="3.1"></circle>' +
        '<circle cx="14" cy="28.5" r="3.1"></circle><circle cx="26" cy="28.5" r="3.1"></circle>' +
      '</g></svg>';

  function lang() {
    try { return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en'; } catch (e) { return 'en'; }
  }
  function setLang(l) {
    try { localStorage.setItem(LANG_KEY, l === 'hi' ? 'hi' : 'en'); } catch (e) {}
  }

  function listHTML(items, current) {
    return items.map(function (n) {
      var here = n.key === current ? ' aria-current="page"' : '';
      return '<li><a href="' + n.href + '"' + here + ' data-nav="' + n.key + '">' + n.en + '</a></li>';
    }).join('');
  }

  /* role="list" keeps the list and its items in the accessibility tree even though these rows
     are laid out with flex: without it some browsers drop the list, and a reader moving by
     line gets the whole row as one line. */
  function navHTML(current) {
    return '<ul role="list">' + listHTML(TOP, current) + '</ul>';
  }
  function footHTML(current) {
    return '<ul class="foot-links" role="list">' + listHTML(FOOT, current) + '</ul>';
  }
  function chipsHTML() {
    return '<ul role="list">' +
      '<li><button type="button" class="chip" id="lang-en" aria-pressed="true" lang="en">English</button></li>' +
      '<li><button type="button" class="chip" id="lang-hi" aria-pressed="false" lang="hi">हिंदी</button></li>' +
    '</ul>';
  }

  function headerHTML() {
    return '<div class="top-row">' +
        '<div class="brand-block">' +
          '<p class="brand">' +
            '<a class="brand-link" href="index.html">' + MARK +
              '<span class="wordmark-text" data-site-name></span>' +
            '</a>' +
          '</p>' +
          '<p class="tagline" data-site-tagline></p>' +
        '</div>' +
        '<div class="top-actions">' +
          '<a class="btn" href="index.html#btn-more">Settings</a>' +
        '</div>' +
      '</div>';
  }

  /* index.html carries the app itself, with its own header and its own language switch, so
     there only the navigation strip is built here. */
  function buildSide(l) {
    var side = document.getElementById('side');
    if (!side) return;
    /* the home page writes its own list; only the shell pages build theirs from headings */
    if (!document.getElementById('page-en') && !document.getElementById('page-hi')) return;
    var block = document.getElementById(l === 'hi' ? 'page-hi' : 'page-en');
    var heads = block ? block.querySelectorAll('h2[id]') : [];
    var items = '';
    for (var h = 0; h < heads.length; h++) {
      items += '<li><a href="#' + heads[h].id + '">' + heads[h].textContent + '</a></li>';
    }
    side.innerHTML = '<h2 class="side-title" id="side-title">' +
      (l === 'hi' ? 'इस पेज पर' : 'On this page') + '</h2>' +
      '<ul class="side-list" role="list">' + items + '</ul>';
  }

  function build() {
    var page = document.body.getAttribute('data-page') || '';
    var nav = document.getElementById('site-nav');
    if (nav) nav.innerHTML = navHTML(page);
    var head = document.getElementById('site-header');
    if (head) head.innerHTML = headerHTML();
    var langs = document.getElementById('lang-nav');
    if (langs && !langs.querySelector('button')) langs.innerHTML = chipsHTML();
    buildSide('en');
    var foot = document.getElementById('site-footer');
    if (foot) {
      foot.innerHTML =
        '<p id="credit">' + CREDIT + '</p>' +
        '<p id="copyright">&copy; 2026 Accessible Tantra</p>' +
        '<nav class="foot-nav" aria-label="Footer">' + footHTML(page) + '</nav>';
    }
  }

  function fill(selector, value) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = value;
  }

  function apply(l) {
    var isHi = l === 'hi';
    document.documentElement.lang = isHi ? 'hi' : 'en';
    var name = NAME[isHi ? 'hi' : 'en'] || NAME.en || '';
    fill('[data-site-name]', name);
    fill('[data-site-tagline]', TAGLINE[isHi ? 'hi' : 'en'] || TAGLINE.en || '');
    var navs = document.querySelectorAll('[data-nav]');
    for (var k = 0; k < navs.length; k++) {
      var key = navs[k].getAttribute('data-nav'), item = null;
      for (var n = 0; n < NAV.length; n++) if (NAV[n].key === key) item = NAV[n];
      if (item) navs[k].textContent = isHi ? item.hi : item.en;
    }
    var en = document.getElementById('page-en'), hi = document.getElementById('page-hi');
    if (en && hi) { en.hidden = isHi; hi.hidden = !isHi; }
    buildSide(isHi ? 'hi' : 'en');
    var ben = document.getElementById('lang-en'), bhi = document.getElementById('lang-hi');
    if (ben) ben.setAttribute('aria-pressed', isHi ? 'false' : 'true');
    if (bhi) bhi.setAttribute('aria-pressed', isHi ? 'true' : 'false');
    /* the page's own title and description, with the site name from config.js */
    var titleEn = document.body.getAttribute('data-title-en');
    var titleHi = document.body.getAttribute('data-title-hi');
    if (titleEn || titleHi) document.title = (isHi ? titleHi : titleEn).replace('{site}', name);
    var descEn = document.body.getAttribute('data-desc-en');
    var descHi = document.body.getAttribute('data-desc-hi');
    var meta = document.querySelector('meta[name="description"]');
    if (meta && (descEn || descHi)) meta.setAttribute('content', (isHi ? descHi : descEn).replace('{site}', name));
    setLang(isHi ? 'hi' : 'en');
  }

  function wire() {
    build();
    if (!document.body.hasAttribute('data-shell')) return;
    var ben = document.getElementById('lang-en'), bhi = document.getElementById('lang-hi');
    if (ben) ben.addEventListener('click', function () { apply('en'); });
    if (bhi) bhi.addEventListener('click', function () { apply('hi'); });
    apply(lang());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  window.SiteShell = { apply: apply, name: NAME };
})();
