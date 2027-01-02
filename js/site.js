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
    { key: 'home', en: 'Home', hi: 'होम', href: 'index.html' },
    { key: 'download', en: 'Download', hi: 'डाउनलोड', href: (P.download || '') }
  ];
  var FOOT = [
    { key: 'download', en: 'Download', hi: 'डाउनलोड', href: (P.download || '') },
    { key: 'about', en: 'About', hi: 'परिचय', href: 'about.html' },
    { key: 'guide', en: 'Guide', hi: 'गाइड', href: 'guide.html' },
    { key: 'shortcuts', en: 'Shortcuts', hi: 'शॉर्टकट', href: 'shortcuts.html' },
    { key: 'help', en: 'Help', hi: 'मदद', href: 'index.html#help' },

    { key: 'privacy', en: 'Privacy', hi: 'प्राइवेसी', href: 'privacy.html' },
    { key: 'terms', en: 'Terms', hi: 'शर्तें', href: 'terms.html' },
    { key: 'contact', en: 'Contact', hi: 'संपर्क', href: 'mailto:accesstantra@gmail.com' },
    { key: 'youtube', en: 'YouTube', hi: 'YouTube', href: 'https://www.youtube.com/@accessibletantra' },
    { key: 'instagram', en: 'Instagram', hi: 'Instagram', href: 'https://www.instagram.com/accessibletantra/' }
  ];
  /* The account page is closed until js/config.js says accounts: true. While it is closed no
     page links to it, and the day it opens this one line puts the link in every footer. */
  if (P.accounts === true) {
    FOOT.splice(1, 0, { key: 'account', en: 'Account', hi: 'खाता', href: 'account.html' });
  }
  var NAV = TOP.concat(FOOT);

  /* The mark: one braille cell, six dots, the same shape as the favicon and the app icons. */
  var MARK = '<svg class="mark" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">' +
      '<rect width="40" height="40" rx="10" fill="currentColor"></rect>' +
      '<g fill="#fff">' +
        '<circle cx="14" cy="11.5" r="3.1"></circle><circle cx="26" cy="11.5" r="3.1"></circle>' +
        '<circle cx="14" cy="20" r="3.1"></circle><circle cx="26" cy="20" r="3.1"></circle>' +
        '<circle cx="14" cy="28.5" r="3.1"></circle><circle cx="26" cy="28.5" r="3.1"></circle>' +
      '</g></svg>';

  /* ?lang=hi or ?lang=en in the address is what a shared link or a search engine asks for, and
     it wins over the remembered choice */
  function asked() {
    try {
      var m = /[?&]lang=(hi|en)(?:&|$)/.exec(location.search);
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }
  function lang() {
    var a = asked();
    if (a) return a;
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
    /* the same three things in the same places as the home page: the name, the one line of
       what it does, and the one button into Settings. The name is a link here because this
       page is not the tool; on the home page it is the heading of the tool itself. */
    return '<div class="top-row">' +
        '<div class="brand-block">' +
          '<p class="brand">' +
            '<a class="brand-link" href="index.html">' + MARK +
              '<span class="wordmark-text" data-site-name></span>' +
            '</a>' +
          '</p>' +
        '</div>' +
        '<p class="what" data-site-tagline></p>' +
        '<div class="top-actions">' +
          '<ul class="langs" id="lang-nav" role="list" aria-label="Language"></ul>' +
          '<a class="btn" href="' + (P.download || '') + '" data-t="dlLabel">Download</a>' +
          '<a class="btn" href="index.html#btn-more" data-settings-link>Menu</a>' +
        '</div>' +
      '</div>';
  }

  /* index.html carries the app itself, with its own header and its own language switch, so
     there only the navigation strip is built here. */

  function build() {
    var page = document.body.getAttribute('data-page') || '';
    var nav = document.getElementById('site-nav');
    if (nav) nav.innerHTML = navHTML(page);
    var head = document.getElementById('site-header');
    if (head) head.innerHTML = headerHTML();
    var langs = document.getElementById('lang-nav');
    if (langs && !langs.querySelector('button')) langs.innerHTML = chipsHTML();
    var staticFoot = document.getElementById('foot-links');
    if (staticFoot && P.accounts === true && !staticFoot.querySelector('[data-nav="account"]')) {
      var li = document.createElement('li');
      var a2 = document.createElement('a');
      a2.href = 'account.html';
      a2.setAttribute('data-nav', 'account');
      a2.textContent = 'Account';
      li.appendChild(a2);
      staticFoot.insertBefore(li, staticFoot.children[1] || null);
    }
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
    fill('[data-settings-link]', isHi ? 'मेन्यू' : 'Menu');
    var navs = document.querySelectorAll('[data-nav]');
    for (var k = 0; k < navs.length; k++) {
      var key = navs[k].getAttribute('data-nav'), item = null;
      for (var n = 0; n < NAV.length; n++) if (NAV[n].key === key) item = NAV[n];
      if (item) navs[k].textContent = isHi ? item.hi : item.en;
    }
    var en = document.getElementById('page-en'), hi = document.getElementById('page-hi');
    if (en && hi) { en.hidden = isHi; hi.hidden = !isHi; }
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

  /* A page opens with its heading spoken: focus lands on the h1 of the language on show, so a
     screen reader says what page this is before anything else. Nothing is moved if the page has
     already put focus somewhere on its own. */
  function focusHeading() {
    if (document.activeElement && document.activeElement !== document.body) return;
    var h = document.querySelector('#page-hi:not([hidden]) h1') ||
            document.querySelector('#page-en:not([hidden]) h1') ||
            document.querySelector('main h1') || document.querySelector('h1');
    if (!h) return;
    if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
    try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); }
  }

  function wire() {
    build();
    focusHeading();
    if (!document.body.hasAttribute('data-shell')) return;
    var ben = document.getElementById('lang-en'), bhi = document.getElementById('lang-hi');
    if (ben) ben.addEventListener('click', function () { apply('en'); });
    if (bhi) bhi.addEventListener('click', function () { apply('hi'); });
    apply(lang());
    focusHeading();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  window.SiteShell = { apply: apply, name: NAME };
})();
