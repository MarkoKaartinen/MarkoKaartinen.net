/*
 * Vieraskirja: viestien listaus, sivutus ja lomake. Kaikki tehdään selaimessa API:n kautta
 * (osoite tulee data-api-attribuutista, ei kovakoodattuna). Käyttäjän tekstit asetetaan aina textContentilla.
 */
(function () {
  'use strict';

  var root = document.getElementById('vieraskirja');
  if (!root) return;

  var api = root.getAttribute('data-api').replace(/\/+$/, '');
  var form = root.querySelector('[data-form]');
  var statusEl = root.querySelector('[data-status]');
  var submitBtn = root.querySelector('[data-submit]');
  var submitLabel = root.querySelector('[data-submit-label]');
  var countEl = root.querySelector('[data-count]');
  var listEl = root.querySelector('[data-list]');
  var listStatus = root.querySelector('[data-list-status]');
  var listError = root.querySelector('[data-list-error]');
  var pager = root.querySelector('[data-pager]');
  var prevLink = root.querySelector('[data-prev]');
  var nextLink = root.querySelector('[data-next]');
  var pageEl = root.querySelector('[data-page]');
  var totalEl = root.querySelector('[data-total]');

  var fieldNames = ['nickname', 'homepage', 'message'];
  var token = null; // { value, readyAt, expiresAt }
  var tokenRequest = null;
  var submitting = false;
  var listRequest = 0;

  var dateFormat;
  try {
    dateFormat = new Intl.DateTimeFormat('fi-FI', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Helsinki' });
  } catch (e) {
    dateFormat = null;
  }

  var T = window.TekstiLib;
  if (!T) return;
  var el = T.el;
  var safeUrl = T.safeUrl;
  var renderRich = T.renderRich;
  var CONTROL = T.CONTROL;

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    if (!dateFormat) return d.toLocaleString('fi-FI');
    return dateFormat.format(d).replace(',', ' klo');
  }

  // ---------- Viestilista ----------

  // Kirjoittajan merkki (Lucide coffee), sama kuin kommenteissa
  function authorBadge() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'size-4 text-mauve');
    svg.setAttribute('aria-hidden', 'true');
    ['M10 2v2', 'M14 2v2', 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1', 'M6 2v2'].forEach(function (d) {
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    });
    return svg;
  }

  function messageNode(m) {
    var li = el('li');
    var card = el('article', 'scroll-mt-24 rounded-lg border border-surface0 bg-mantle p-4 sm:p-5');
    card.id = 'viesti-' + m.id;

    var head = el('header', 'flex flex-wrap items-baseline gap-x-3 gap-y-1');
    var name = el('span', 'font-mono font-bold text-text', String(m.nickname || '').replace(CONTROL, ''));
    head.appendChild(name);
    var home = safeUrl(m.homepage);
    if (home) {
      var a = el('a', 'tap font-mono text-xs text-blue hover:text-sapphire', home.replace(/^https?:\/\//, '').replace(/\/$/, ''));
      a.href = home;
      a.rel = 'nofollow ugc noopener';
      head.appendChild(a);
    }
    var time = el('time', 'font-mono text-xs text-meta', formatDate(m.created_at));
    time.dateTime = m.created_at;
    head.appendChild(time);
    card.appendChild(head);

    card.appendChild(renderRich(m.message, 'mt-3'));

    if (m.reply) {
      var reply = el('div', 'scroll-mt-24 mt-4 rounded-md border border-l-2 border-surface0 border-l-mauve bg-base p-3');
      reply.id = 'vastaus-' + m.id;
      var rhead = el('p', 'flex flex-wrap items-center gap-x-2 font-mono text-xs text-meta');
      rhead.appendChild(authorBadge());
      rhead.appendChild(el('span', 'font-bold text-mauve', 'Marko vastasi'));
      if (m.replied_at) {
        var rt = el('time', 'ml-auto', formatDate(m.replied_at));
        rt.dateTime = m.replied_at;
        rhead.appendChild(rt);
      }
      reply.appendChild(rhead);
      reply.appendChild(renderRich(m.reply, 'mt-2'));
      card.appendChild(reply);
    }

    li.appendChild(card);
    return li;
  }

  function currentPage() {
    var p = parseInt(new URLSearchParams(location.search).get('sivu'), 10);
    return p > 0 ? p : 1;
  }

  function pageHref(n) {
    return n <= 1 ? location.pathname : location.pathname + '?sivu=' + n;
  }

  function setLoading(on) {
    listStatus.hidden = !on;
    if (on) listStatus.textContent = 'Ladataan viestejä…';
    root.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  function loadList(page, opts) {
    opts = opts || {};
    var id = ++listRequest;
    listError.hidden = true;
    setLoading(true);

    return fetch(api + '?page=' + encodeURIComponent(page), {
      headers: { Accept: 'application/json' },
      credentials: 'omit'
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        if (id !== listRequest) return;
        var items = Array.isArray(data.data) ? data.data : [];
        var meta = data.meta || {};
        var last = parseInt(meta.last_page, 10) || 1;

        // Liian suuri sivunumero: siirrytään viimeiselle sivulle
        if (!items.length && page > last && last >= 1) {
          history.replaceState(null, '', pageHref(last));
          return loadList(last, opts);
        }

        listEl.textContent = '';
        items.forEach(function (m) { listEl.appendChild(messageNode(m)); });
        setLoading(false);

        var total = parseInt(meta.total, 10);
        totalEl.textContent = isFinite(total) && total > 0 ? '(' + total + ')' : '';

        if (!items.length) {
          listStatus.hidden = false;
          listStatus.textContent = 'Ei vielä viestejä. Ole ensimmäinen!';
        }

        var cur = parseInt(meta.current_page, 10) || page;
        if (last > 1) {
          pager.hidden = false;
          pageEl.textContent = 'sivu ' + cur + ' / ' + last;
          setLink(prevLink, cur > 1 ? cur - 1 : null);
          setLink(nextLink, cur < last ? cur + 1 : null);
        } else {
          pager.hidden = true;
        }

        if (opts.scroll) {
          root.querySelector('#vk-viestit-otsikko').scrollIntoView({ block: 'start' });
        } else if (location.hash && /^#(?:viesti|vastaus)-\d+$/.test(location.hash)) {
          var target = document.getElementById(location.hash.slice(1));
          if (target) target.scrollIntoView({ block: 'start' });
        }
      })
      .catch(function () {
        if (id !== listRequest) return;
        setLoading(false);
        listEl.textContent = '';
        pager.hidden = true;
        listError.hidden = false;
      });
  }

  function setLink(a, n) {
    if (n === null) {
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
      a.classList.add('pointer-events-none', 'opacity-40');
      a.removeAttribute('data-n');
    } else {
      a.href = pageHref(n);
      a.removeAttribute('aria-disabled');
      a.classList.remove('pointer-events-none', 'opacity-40');
      a.setAttribute('data-n', String(n));
    }
  }

  [prevLink, nextLink].forEach(function (a) {
    a.addEventListener('click', function (e) {
      var n = parseInt(a.getAttribute('data-n'), 10);
      if (!n) { e.preventDefault(); return; }
      e.preventDefault();
      history.pushState(null, '', pageHref(n));
      loadList(n, { scroll: true });
    });
  });

  window.addEventListener('popstate', function () { loadList(currentPage()); });

  root.querySelector('[data-retry]').addEventListener('click', function () { loadList(currentPage()); });

  // ---------- Lomaketunnus ----------

  function fetchToken() {
    if (tokenRequest) return tokenRequest;
    tokenRequest = fetch(api + '/form-token', {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store'
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        if (!data || !data.form_token) return Promise.reject(new Error('token'));
        var now = Date.now();
        token = {
          value: data.form_token,
          readyAt: now + (parseInt(data.min_seconds, 10) || 3) * 1000,
          // Uusitaan hieman ennen vanhenemista
          expiresAt: now + ((parseInt(data.expires_in, 10) || 7200) - 60) * 1000
        };
        return token;
      })
      .then(function (t) { tokenRequest = null; return t; }, function (err) { tokenRequest = null; token = null; throw err; });
    return tokenRequest;
  }

  function ensureToken() {
    if (token && Date.now() < token.expiresAt) return Promise.resolve(token);
    return fetchToken();
  }

  // ---------- Lomake ----------

  function field(name) { return form.elements[name]; }
  function errorEl(name) { return form.querySelector('[data-error="' + name + '"]'); }

  function setError(name, messages) {
    var p = errorEl(name);
    var input = fieldNames.indexOf(name) >= 0 ? field(name) : null;
    if (!p) return;
    if (messages && messages.length) {
      p.textContent = messages.join(' ');
      p.hidden = false;
      if (input) input.setAttribute('aria-invalid', 'true');
    } else {
      p.textContent = '';
      p.hidden = true;
      if (input) input.removeAttribute('aria-invalid');
    }
  }

  function clearErrors() {
    fieldNames.concat(['form_token']).forEach(function (n) { setError(n, null); });
  }

  function setStatus(text, isError) {
    statusEl.textContent = text || '';
    statusEl.classList.toggle('text-red', !!isError);
    statusEl.classList.toggle('text-subtext1', !isError);
  }

  function setBusy(on, label) {
    submitting = on;
    submitBtn.disabled = on;
    submitBtn.setAttribute('aria-disabled', on ? 'true' : 'false');
    submitLabel.textContent = label || (on ? 'lähetetään…' : 'lähetä viesti');
  }

  function validate() {
    var errors = {};
    if (!field('nickname').value.trim()) errors.nickname = ['Kirjoita nimimerkki.'];
    if (!field('message').value.trim()) errors.message = ['Kirjoita viesti.'];
    var home = field('homepage').value.trim();
    if (home && !safeUrl(home)) errors.homepage = ['Kotisivun pitää olla http- tai https-osoite.'];
    return errors;
  }

  function showErrors(errors) {
    var first = null;
    Object.keys(errors).forEach(function (name) {
      setError(name, errors[name]);
      if (!first && fieldNames.indexOf(name) >= 0) first = field(name);
    });
    if (first) first.focus();
  }

  field('message').addEventListener('input', function () {
    countEl.textContent = field('message').value.length + ' / 5000';
  });

  function retryAfterText(res) {
    var s = parseInt(res.headers.get('Retry-After'), 10);
    if (!isFinite(s) || s <= 0) return '';
    if (s < 90) return 'Yritä uudelleen noin ' + s + ' sekunnin kuluttua.';
    return 'Yritä uudelleen noin ' + Math.ceil(s / 60) + ' minuutin kuluttua.';
  }

  function send() {
    return ensureToken().then(function (t) {
      var remaining = t.readyAt - Date.now();
      if (remaining > 0) {
        setBusy(true, 'odota hetki…');
        return wait(remaining + 100).then(function () { return t; });
      }
      return t;
    }).then(function (t) {
      setBusy(true);
      return fetch(api, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          nickname: field('nickname').value.trim(),
          homepage: field('homepage').value.trim() || null,
          message: field('message').value,
          website: field('website').value,
          form_token: t.value
        })
      });
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submitting) return;
    clearErrors();
    setStatus('');

    var errors = validate();
    if (Object.keys(errors).length) {
      showErrors(errors);
      setStatus('Tarkista lomakkeen tiedot.', true);
      return;
    }

    setBusy(true);
    send()
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { res: res, data: data }; });
      })
      .then(function (out) {
        var res = out.res;
        var data = out.data || {};

        if (res.status === 202 || res.status === 201 || res.status === 200) {
          form.reset();
          countEl.textContent = '0 / 5000';
          token = null;
          setStatus(data.message || 'Kiitos viestistäsi! Viesti julkaistaan hyväksynnän jälkeen.', false);
          fetchToken().catch(function () {});
          return;
        }

        if (res.status === 422) {
          var errs = data.errors || {};
          if (errs.form_token) {
            token = null;
            fetchToken().catch(function () {});
            setError('form_token', ['Lomake ehti vanhentua. Lähetä viesti uudelleen, tekstisi on tallessa.']);
          }
          var fieldErrors = {};
          fieldNames.forEach(function (n) { if (errs[n]) fieldErrors[n] = errs[n]; });
          showErrors(fieldErrors);
          setStatus(data.message || 'Tarkista lomakkeen tiedot.', true);
          return;
        }

        if (res.status === 429) {
          var wait429 = retryAfterText(res);
          setStatus(wait429 ? 'Liian monta viestiä. ' + wait429 : (data.message || 'Liian monta viestiä. Yritä myöhemmin uudelleen.'), true);
          return;
        }

        token = null;
        fetchToken().catch(function () {});
        setStatus('Viestin lähetys ei onnistunut. Tekstisi on tallessa, yritä hetken kuluttua uudelleen.', true);
      })
      .catch(function () {
        token = null;
        setStatus('Yhteys palvelimeen ei onnistunut. Tekstisi on tallessa, tarkista verkkoyhteys ja yritä uudelleen.', true);
      })
      .then(function () { setBusy(false); });
  });

  // ---------- Käynnistys ----------

  fetchToken().catch(function () { /* haetaan uudelleen lähetettäessä */ });
  loadList(currentPage());
})();
