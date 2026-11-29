/* [2026-11-29] b450 — pagina de confirmare a adresei. Confirma DOAR la apasare. */
(function () {
    'use strict';
    var match = /[#&]t=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
    var token = match ? match[1] : '';
    // cheia nu ramane in bara de adresa / istoric
    if (token) window.history.replaceState(null, '', window.location.pathname);
    var btn = document.getElementById('confirmBtn');
    var msg = document.getElementById('msg');
    function say(text, kind) { msg.textContent = text; msg.className = 'msg ' + kind; }
    if (!token) {
        btn.style.display = 'none';
        say('This link is incomplete. Open the newest email from Zeus Terminal and tap the link again.', 'bad');
        return;
    }
    btn.addEventListener('click', function () {
        btn.disabled = true;
        say('Confirming…', '');
        fetch('/auth/confirm-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' },
            body: JSON.stringify({ token: token })
        }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
                if (res.ok) { btn.style.display = 'none'; say(res.d.message, 'good'); }
                else { btn.disabled = false; say(res.d.error || 'Something went wrong. Please try again.', 'bad'); }
            })
            .catch(function () { btn.disabled = false; say('Connection error. Please try again.', 'bad'); });
    });
})();
