/* The account page.

   The page is closed until js/config.js says accounts: true. While it is closed nothing here
   works and nothing on the site links to it; the page says one short line instead of showing
   forms that would do nothing. The day the switch is turned on, the forms appear and this is
   where the calls to the server go. */
(function () {
  "use strict";

  var EN = "The account is not open yet. Nothing was sent, and nothing was saved.";
  var HI = "खाता अभी चालू नहीं हुआ है। कुछ भेजा नहीं गया और कुछ सेव नहीं हुआ।";

  function open() {
    var P = window.PORTAL || {};
    return P.accounts === true;
  }

  function say(id, text) {
    var line = document.getElementById(id);
    if (!line) return;
    line.textContent = text;
    line.setAttribute('tabindex', '-1');
    try { line.focus(); } catch (e) {}
  }

  function wire(formId, statusId, text) {
    var form = document.getElementById(formId);
    if (!form) return;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      say(statusId, text);
    });
  }

  function start() {
    var on = open();
    var note = document.getElementById('acct-note');
    var noteHi = document.getElementById('acct-note-hi');
    var forms = document.querySelectorAll('form.acct');
    for (var i = 0; i < forms.length; i++) forms[i].hidden = !on;
    if (note) note.hidden = on;
    if (noteHi) noteHi.hidden = on;
    if (!on) return;
    wire('form-in', 'acct-status', EN);
    wire('form-new', 'acct-status', EN);
    wire('form-reset', 'acct-status', EN);
    wire('form-in-hi', 'acct-status-hi', HI);
    wire('form-new-hi', 'acct-status-hi', HI);
    wire('form-reset-hi', 'acct-status-hi', HI);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());
