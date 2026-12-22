/*
 * Artikkelin kommentit yhdessä listassa. Vanhat kommentit ovat jo sivulla. Tämä hakee Mastodonin vastaukset
 * instanssin julkisesta API:sta ja sivulta lähetetyt kommentit omasta API:sta, lomittaa ne aikajärjestykseen
 * ja hoitaa lomakkeen. Vastata voi vain sivulta lähetettyihin, Mastodon-kommenteista on linkki viestiin.
 */
(function () {
  'use strict';

  var L = window.MastoLib; // vain kun artikkelilla on Mastodon-postaus
  var T = window.TekstiLib; // vain kun sivun kommentit ovat käytössä
  var root = document.getElementById('keskustelu');
  if (!root) return;

  var api = (root.getAttribute('data-api') || '').replace(/\/+$/, '');
  var path = root.getAttribute('data-path');
  var open = root.hasAttribute('data-open');
  var instance = (root.getAttribute('data-instance') || '').replace(/\/$/, '');
  var statusId = root.getAttribute('data-status');
  var authorId = root.getAttribute('data-author');
  var list = root.querySelector('[data-list]');
  var iconBox = root.querySelector('template[data-icons]');
  var infoEl = root.querySelector('[data-info]');
  var copyBtn = root.querySelector('[data-copy]');
  var postLink = root.querySelector('[data-post-link]');
  var hasMasto = !!(L && instance && statusId);
  var hasApi = !!(T && api && path);
  if (!list || (!hasMasto && !hasApi)) return;

  var dateFormat = new Intl.DateTimeFormat('fi-FI', {
    day: 'numeric', month: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Helsinki'
  });

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function icon(key) {
    var tpl = iconBox && iconBox.content.querySelector('[data-icon="' + key + '"]');
    return tpl ? tpl.firstElementChild.cloneNode(true) : null;
  }

  function sourceMark(key, label) {
    var s = el('span', 'komm-source');
    s.title = label;
    var i = icon(key);
    if (i) s.appendChild(i);
    s.appendChild(el('span', 'sr-only', label + ': '));
    return s;
  }

  function authorMark() {
    var mark = el('span', 'komm-author-mark');
    mark.title = 'Kirjoittaja';
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', 'Kirjoittaja');
    var i = icon('author');
    if (i) mark.appendChild(i);
    return mark;
  }

  function actionContent(node, iconKey, text) {
    var i = icon(iconKey);
    if (i) node.appendChild(i);
    node.appendChild(el('span', null, text));
  }

  // Kapealla näytöllä ketju näytetään suorana listana (ei sisennystä), ja viiva kulkee avatarista avatariin
  var narrowQuery = window.matchMedia ? window.matchMedia('(max-width: 639px)') : null;
  var NARROW = !!(narrowQuery && narrowQuery.matches);
  var MAX_DEPTH = 4;

  function mastoApi(suffix) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timeout = controller ? setTimeout(function () { controller.abort(); }, 8000) : null;
    return fetch(instance + '/api/v1/statuses/' + encodeURIComponent(statusId) + suffix, {
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    }).then(function (r) {
      if (timeout) clearTimeout(timeout);
      return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status));
    });
  }

  var RINGS = ['rosewater', 'flamingo', 'pink', 'red', 'peach', 'yellow', 'green', 'teal', 'sky', 'blue', 'lavender'];

  // Sama tili saa aina saman renkaan avatarin ympärille
  function ringFor(accountId) {
    var n = 0;
    String(accountId || '').split('').forEach(function (ch) { n = (n * 31 + ch.charCodeAt(0)) >>> 0; });
    return RINGS[n % RINGS.length];
  }

  // Luku ja ikoni (ikonit tulevat sivun <template>-pohjasta)
  function stat(key, n, one, many) {
    var s = el('span', 'komm-stat');
    s.title = L.plural(n, one, many);
    var tpl = iconBox && iconBox.content.querySelector('[data-icon="' + key + '"]');
    if (tpl) {
      var icon = tpl.firstElementChild.cloneNode(true);
      s.appendChild(icon);
    }
    s.appendChild(el('span', null, String(n)));
    return s;
  }

  function renderReply(status, children, depth) {
    var li = el('li', 'komm' + (children && children.length ? ' komm-has-children' : ''));
    var art = el('article', 'komm-body');
    var acc = status.account || {};
    var isAuthor = !!(authorId && acc.id === authorId);
    if (isAuthor) art.classList.add('komm-author');
    art.style.setProperty('--ring', 'var(--ctp-' + (isAuthor ? 'mauve' : ringFor(acc.id)) + ')');

    if (L.isHttps(acc.avatar_static || acc.avatar)) {
      var img = el('img', 'komm-avatar');
      img.src = acc.avatar_static || acc.avatar;
      img.alt = '';
      img.width = 40;
      img.height = 40;
      img.loading = 'lazy';
      img.decoding = 'async';
      art.appendChild(img);
    } else {
      art.appendChild(el('span', 'komm-avatar'));
    }

    var head = el('header', 'komm-head');
    head.appendChild(sourceMark('mastodon', 'Kommentti Mastodonista'));
    var who = el('a', 'komm-who');
    who.href = L.isHttp(acc.url) ? acc.url : status.url;
    who.target = '_blank';
    who.rel = 'noopener noreferrer';
    who.appendChild(L.textToNode(acc.display_name || acc.username || acc.acct, acc.emojis, 'span', 'komm-name'));
    head.appendChild(who);
    if (isAuthor) head.appendChild(authorMark());
    head.appendChild(el('span', 'komm-acct', '@' + (acc.acct || '')));
    head.appendChild(el('span', 'komm-dot', '\u00b7'));

    var time = el('time');
    time.dateTime = status.created_at;
    time.textContent = dateFormat.format(new Date(status.created_at));
    var timeLink = el('a', 'komm-time');
    timeLink.href = status.url;
    timeLink.target = '_blank';
    timeLink.rel = 'noopener noreferrer';
    timeLink.appendChild(time);
    head.appendChild(timeLink);
    art.appendChild(head);

    art.appendChild(L.renderBody(status));

    var likes = status.favourites_count || 0;
    var boosts = status.reblogs_count || 0;
    if (likes || boosts) {
      var stats = el('div', 'komm-stats');
      if (boosts) stats.appendChild(stat('boosts', boosts, 'boostaus', 'boostausta'));
      if (likes) stats.appendChild(stat('likes', likes, 'tykkäys', 'tykkäystä'));
      art.appendChild(stats);
    }
    if (L.isHttp(status.url)) {
      var actions = el('div', 'komm-actions');
      var link = el('a', 'komm-action');
      link.href = status.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      actionContent(link, 'reply', 'Vastaa Mastodonissa');
      actions.appendChild(link);
      art.appendChild(actions);
    }
    li.appendChild(art);
    appendChildren(li, children, depth, renderReply);
    return li;
  }

  function appendChildren(li, children, depth, render) {
    if (!children || !children.length) return;
    var ul = el('ul', 'komm-list' + (depth >= MAX_DEPTH ? ' komm-flat' : ''));
    children.forEach(function (c) { ul.appendChild(render(c.data, c.children, depth + 1)); });
    li.appendChild(ul);
  }

  // Sivulta lähetetty kommentti
  function renderOwn(c, children, depth) {
    var li = el('li', 'komm' + (children && children.length ? ' komm-has-children' : ''));
    var art = el('article', 'komm-body' + (c.is_author ? ' komm-author' : ''));
    var name = String(c.nickname || '').replace(T.CONTROL, '');
    art.id = 'kommentti-' + c.id;
    art.style.setProperty('--ring', 'var(--ctp-' + (c.is_author ? 'mauve' : ringFor(name)) + ')');

    var initial = el('span', 'komm-avatar komm-initial', (Array.from(name.replace(/^[@#\s]+/, ''))[0] || '?').toUpperCase());
    initial.setAttribute('aria-hidden', 'true');
    art.appendChild(initial);

    var head = el('header', 'komm-head');
    head.appendChild(sourceMark('sivu', 'Kommentti sivulta'));
    var home = T.safeUrl(c.homepage);
    var who = el(home ? 'a' : 'span', 'komm-who');
    if (home) {
      who.href = home;
      who.rel = 'nofollow ugc noopener';
      who.target = '_blank';
    }
    who.appendChild(el('span', 'komm-name', name));
    head.appendChild(who);
    if (c.is_author) head.appendChild(authorMark());
    head.appendChild(el('span', 'komm-dot', '\u00b7'));
    var date = new Date(c.created_at);
    var time = el('time', null, isNaN(date.getTime()) ? '' : dateFormat.format(date));
    time.dateTime = c.created_at;
    var timeLink = el('a', 'komm-time');
    timeLink.href = '#kommentti-' + c.id;
    timeLink.appendChild(time);
    head.appendChild(timeLink);
    art.appendChild(head);

    var content = el('div', 'masto-content');
    content.appendChild(T.renderRich(c.message, ''));
    art.appendChild(content);

    if (open) {
      var actions = el('div', 'komm-actions');
      var btn = el('button', 'komm-action');
      btn.type = 'button';
      actionContent(btn, 'reply', 'Vastaa');
      btn.setAttribute('aria-label', 'Vastaa kommenttiin, kirjoittaja ' + name);
      btn.addEventListener('click', function () { replyTo(c.id, name, art); });
      actions.appendChild(btn);
      art.appendChild(actions);
    }
    li.appendChild(art);
    appendChildren(li, children, depth, renderOwn);
    return li;
  }

  // Kapea näyttö: juurikommentti ja sen kaikki vastaukset peräkkäin samassa sarakkeessa (järjestys kuten puussa, ylhäältä alas)
  function renderThreadFlat(root, render) {
    var all = [];
    (function walk(node) {
      node.children.forEach(function (c) { all.push(c); walk(c); });
    })(root);
    var li = render(root.data, [], 1);
    if (all.length) {
      li.classList.add('komm-next');
      var ul = el('ul', 'komm-list komm-flat');
      all.forEach(function (c, i) {
        var item = render(c.data, [], 2);
        if (i < all.length - 1) item.classList.add('komm-next');
        ul.appendChild(item);
      });
      li.appendChild(ul);
    }
    return li;
  }

  function buildTree(items, parentOf) {
    var nodes = {};
    items.forEach(function (s) { nodes[s.id] = { data: s, children: [] }; });
    var roots = [];
    items.forEach(function (s) {
      var parent = nodes[parentOf(s)];
      if (parent) parent.children.push(nodes[s.id]);
      else roots.push(nodes[s.id]);
    });
    return roots;
  }

  // Luvut artikkelin tietoriville (vastaukset, boostaukset, tykkäykset)
  function showStats(status, totalReplies) {
    // replies_count on vain suorat vastaukset, joten näytetään koko ketjun vastausten määrä
    var counts = {
      replies: [totalReplies, 'vastaus', 'vastausta'],
      boosts: [status.reblogs_count || 0, 'boostaus', 'boostausta'],
      likes: [status.favourites_count || 0, 'tykkäys', 'tykkäystä']
    };
    document.querySelectorAll('[data-masto-meta]').forEach(function (meta) {
      meta.querySelectorAll('[data-masto-item]').forEach(function (item) {
        var c = counts[item.getAttribute('data-masto-item')];
        if (!c) return;
        item.title = L.plural(c[0], c[1], c[2]);
        item.querySelector('[data-count]').textContent = String(c[0]);
      });
      meta.hidden = false;
    });
    if (postLink && L.isHttp(status.url)) postLink.href = status.url;
    if (copyBtn && L.isHttp(status.url)) copyBtn.setAttribute('data-url', status.url);
  }

  function setInfo(text) {
    if (!infoEl) return;
    infoEl.hidden = !text;
    infoEl.textContent = text || '';
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var url = copyBtn.getAttribute('data-url') || (postLink && postLink.href);
      if (!url || !navigator.clipboard) return;
      navigator.clipboard.writeText(url).then(function () {
        var old = copyBtn.textContent;
        copyBtn.textContent = 'kopioitu!';
        setTimeout(function () { copyBtn.textContent = old; }, 1500);
      });
    });
  }

  // ---------- Yhteinen lista ----------

  var masto = null; // { status, replies }
  var own = null; // sivulta lähetetyt
  var failed = [];
  var pending = (hasMasto ? 1 : 0) + (hasApi ? 1 : 0);
  var totalEl = root.querySelector('[data-total]');

  // Lisää ketjun listaan aloituskommentin ajan mukaiseen kohtaan
  function insert(li, date, source) {
    var at = Date.parse(date) || 0;
    li.setAttribute('data-date', date);
    li.setAttribute('data-source', source);
    var next = Array.prototype.find.call(list.children, function (other) {
      return (Date.parse(other.getAttribute('data-date')) || 0) > at;
    });
    list.insertBefore(li, next || null);
  }

  function draw(source, roots, render, dateOf) {
    list.querySelectorAll(':scope > [data-source="' + source + '"]').forEach(function (li) { li.remove(); });
    roots.forEach(function (n) {
      var li = NARROW ? renderThreadFlat(n, render) : render(n.data, n.children, 1);
      insert(li, dateOf(n.data), source);
    });
  }

  function redraw() {
    // Lomake ei saa kadota piirrettäessä listaa uudelleen
    var replying = formBox && list.contains(formBox) ? parentId : null;
    if (replying) formHome.appendChild(formBox);
    if (masto) draw('mastodon', buildTree(masto.replies, function (s) { return s.in_reply_to_id; }), renderReply, function (s) { return s.created_at; });
    if (own) draw('sivu', buildTree(own, function (c) { return c.parent_id; }), renderOwn, function (c) { return c.created_at; });
    if (replying) {
      var target = document.getElementById('kommentti-' + replying);
      if (target) target.appendChild(formBox);
      else resetReply();
    }
    update();
  }

  function update() {
    var total = list.querySelectorAll('.komm').length;
    if (totalEl) totalEl.textContent = total ? '(' + total + ')' : '';
    if (failed.length) setInfo(failed.join(' '));
    else if (!total && pending) setInfo('Ladataan kommentteja\u2026');
    else if (!total) setInfo(open || hasMasto ? 'Ei vielä kommentteja. Ole ensimmäinen!' : '');
    else setInfo('');
  }

  // Jos näytön leveys ylittää rajan (esim. puhelimen kääntö), ketjut piirretään uudelleen sopivassa asettelussa
  if (narrowQuery && narrowQuery.addEventListener) {
    narrowQuery.addEventListener('change', function (e) {
      NARROW = e.matches;
      redraw();
    });
  }

  // ---------- Lomake ----------

  var form = root.querySelector('[data-form]');
  var formHome = root.querySelector('[data-form-home]');
  var formBox = form;
  var parentId = null;
  var replyTo = function () {};
  var resetReply = function () {};

  if (form && hasApi && open) {
    var statusEl = form.querySelector('[data-status]');
    var submitBtn = form.querySelector('[data-submit]');
    var submitLabel = form.querySelector('[data-submit-label]');
    var countEl = form.querySelector('[data-count]');
    var titleEl = form.querySelector('[data-form-title]');
    var cancelBtn = form.querySelector('[data-cancel]');
    var fieldNames = ['nickname', 'homepage', 'message'];
    var token = null; // { value, readyAt, expiresAt }
    var tokenRequest = null;
    var submitting = false;

    function wait(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    resetReply = function () {
      parentId = null;
      formHome.appendChild(form);
      titleEl.textContent = 'Jätä kommentti';
      cancelBtn.hidden = true;
    };

    replyTo = function (id, name, art) {
      parentId = id;
      art.appendChild(form);
      titleEl.textContent = 'Vastaa: ' + name;
      cancelBtn.hidden = false;
      setStatus('');
      field('message').focus();
    };

    cancelBtn.addEventListener('click', function () {
      var id = parentId;
      resetReply();
      var back = document.querySelector('#kommentti-' + id + ' button.komm-action');
      if (back) back.focus();
    });

    form.hidden = false;

    // "Vastaa blogissa" vie lomakkeelle, myös jos se on siirretty vastaukseksi kommentin alle
    var toForm = root.querySelector('[data-to-form]');
    if (toForm) {
      toForm.hidden = false;
      toForm.addEventListener('click', function (e) {
        e.preventDefault();
        resetReply();
        formHome.scrollIntoView({ block: 'start' });
        field('nickname').focus({ preventScroll: true });
      });
    }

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
      submitLabel.textContent = label || (on ? 'lähetetään…' : 'lähetä kommentti');
    }

    function validate() {
      var errors = {};
      if (!field('nickname').value.trim()) errors.nickname = ['Kirjoita nimimerkki.'];
      if (!field('message').value.trim()) errors.message = ['Kirjoita viesti.'];
      var home = field('homepage').value.trim();
      if (home && !T.safeUrl(home)) errors.homepage = ['Kotisivun pitää olla http- tai https-osoite.'];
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
            path: path,
            parent_id: parentId,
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
            setStatus(data.message || 'Kiitos kommentista! Kommentti julkaistaan hyväksynnän jälkeen.', false);
            fetchToken().catch(function () {});
            return;
          }

          if (res.status === 422) {
            var errs = data.errors || {};
            if (errs.form_token) {
              token = null;
              fetchToken().catch(function () {});
              setError('form_token', ['Lomake ehti vanhentua. Lähetä kommentti uudelleen, tekstisi on tallessa.']);
            }
            if (errs.parent_id || errs.path) {
              setStatus((errs.parent_id || errs.path).join(' '), true);
              return;
            }
            var fieldErrors = {};
            fieldNames.forEach(function (n) { if (errs[n]) fieldErrors[n] = errs[n]; });
            showErrors(fieldErrors);
            setStatus(data.message || 'Tarkista lomakkeen tiedot.', true);
            return;
          }

          if (res.status === 429) {
            var wait429 = retryAfterText(res);
            setStatus(wait429 ? 'Liian monta kommenttia. ' + wait429 : (data.message || 'Liian monta kommenttia. Yritä myöhemmin uudelleen.'), true);
            return;
          }

          token = null;
          fetchToken().catch(function () {});
          setStatus('Kommentin lähetys ei onnistunut. Tekstisi on tallessa, yritä hetken kuluttua uudelleen.', true);
        })
        .catch(function () {
          token = null;
          setStatus('Yhteys palvelimeen ei onnistunut. Tekstisi on tallessa, tarkista verkkoyhteys ja yritä uudelleen.', true);
        })
        .then(function () { setBusy(false); });
    });

    // Tunnus haetaan vasta, kun lomaketta aletaan käyttää
    form.addEventListener('focusin', function () { ensureToken().catch(function () {}); });
  }

  // ---------- Haut ----------

  function showMasto(status, raw) {
    var replies = (raw || []).filter(function (s) {
      return s.visibility === 'public' || s.visibility === 'unlisted';
    });
    masto = { status: status, replies: replies };
    showStats(status, replies.length);
    redraw();
  }

  function done() {
    pending--;
    update();
  }

  if (hasApi) {
    fetch(api + '?path=' + encodeURIComponent(path), { headers: { Accept: 'application/json' }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        own = Array.isArray(data.data) ? data.data : [];
        redraw();
        if (/^#kommentti-\d+$/.test(location.hash)) {
          var target = document.getElementById(location.hash.slice(1));
          if (target) target.scrollIntoView({ block: 'start' });
        }
      })
      .catch(function () { failed.push('Sivun kommentteja ei voitu ladata juuri nyt.'); })
      .then(done);
  }

  if (hasMasto) {
    // Mastodonin välimuisti: tuore tulos (alle 2 min) näytetään sellaisenaan, vanhempi näytetään heti ja päivitetään taustalla.
    // Jos haku epäonnistuu, vanha tulos jää näkyviin. Välimuisti on selaimen localStoragessa, vain tälle viestille.
    var CACHE_KEY = 'mastodon-thread:' + instance + ':' + statusId;
    var FRESH_MS = 2 * 60 * 1000;
    var MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

    var shown = false;
    var cachedAt = 0;
    try {
      var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (cached && cached.status && Array.isArray(cached.descendants) && Date.now() - cached.at < MAX_AGE_MS) {
        showMasto(cached.status, cached.descendants);
        shown = true;
        cachedAt = cached.at;
      }
    } catch (e) { /* ei välimuistia */ }

    if (shown && Date.now() - cachedAt < FRESH_MS) {
      done();
    } else {
      Promise.all([mastoApi(''), mastoApi('/context')]).then(function (res) {
        var status = res[0];
        var descendants = res[1].descendants || [];
        showMasto(status, descendants);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), status: status, descendants: descendants }));
        } catch (e) { /* tila loppu tai estetty */ }
      }).catch(function () {
        if (!shown) failed.push('Mastodonin vastauksia ei voitu ladata juuri nyt.');
      }).then(done);
    }
  }

  update();
})();
