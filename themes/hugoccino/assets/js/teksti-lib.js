/*
 * Käyttäjien tekstien näyttäminen (vieraskirja ja kommentit): turvallinen Markdown-osajoukko ja
 * koodilohkojen väritys. Kaikki rakennetaan DOM-elementeistä, teksti asetetaan aina textContentilla.
 */
(function () {
  'use strict';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  // Siistii rivinvaihdot: Windows-rivinvaihdot yhdeksi, alku- ja loppuvälit pois ja enintään yksi tyhjä rivi peräkkäin
  var CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

  function cleanText(value) {
    return String(value || '').replace(CONTROL, '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function safeUrl(value) {
    if (!value) return null;
    try {
      var u = new URL(String(value));
      if (u.username || u.password) return null;
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  // ---------- Turvallinen Markdown-osajoukko ----------
  // Tuetaan: **lihavointi**, *kursiivi*, _kursiivi_, `koodi`, [teksti](https://osoite), paljaat http(s)- ja www-osoitteet,
  // listat (- kohta, 1. kohta), lainaus (> teksti), koodilohko (``` rivit ```, kielimerkinnällä väritetty), kappaleet ja rivinvaihdot. Ei kuvia, otsikoita eikä HTML:ää: kaikki rakennetaan DOM-elementeistä
  // ja teksti asetetaan textContentilla, joten käyttäjän syöte ei voi tuottaa HTML:ää.

  var LINK_CLASS = 'text-blue underline underline-offset-2 hover:text-sapphire';
  var INLINE = new RegExp([
    '`([^`\\n]+)`',                              // 1 koodi
    '(!?)\\[([^\\]\\n]+)\\]\\(([^\\s)]+)\\)',    // 2 kuvamerkki, 3 teksti, 4 osoite
    '\\*\\*([^\\n]+?)\\*\\*',                    // 5 lihavointi
    '__([^\\n]+?)__',                            // 6 lihavointi
    '\\*([^\\s*][^*\\n]*?)\\*',                  // 7 kursiivi
    '_([^\\s_][^_\\n]*?)_',                      // 8 kursiivi
    '(https?:\\/\\/[^\\s<]+|www\\.[^\\s<]+)'     // 9 paljas osoite
  ].join('|'), 'g');

  function isWordChar(ch) {
    return !!ch && /[0-9A-Za-zÀ-ÿ]/.test(ch);
  }

  function addLink(parent, href, label) {
    var a = el('a', LINK_CLASS);
    a.href = href;
    a.rel = 'nofollow ugc noopener';
    renderInline(a, label, true);
    parent.appendChild(a);
  }

  function renderInline(parent, text, noLink) {
    var re = new RegExp(INLINE.source, 'g');
    var pos = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      var start = m.index;
      var end = re.lastIndex;
      var handled = false;

      if (m[1] !== undefined) {
        if (start > pos) parent.appendChild(document.createTextNode(text.slice(pos, start)));
        parent.appendChild(el('code', 'rounded bg-surface0 px-1 font-mono text-[0.9em]', m[1]));
        handled = true;
      } else if (m[3] !== undefined) {
        var href = safeUrl(m[4]);
        if (m[2] === '!') {
          // Kuvat näytetään sellaisenaan tekstinä (ei kuvaa, ei linkkiä)
          re.lastIndex = end;
          continue;
        }
        if (!href || noLink) {
          // Virheelliset linkit näytetään tekstinä
          re.lastIndex = start + 1;
          continue;
        }
        if (start > pos) parent.appendChild(document.createTextNode(text.slice(pos, start)));
        addLink(parent, href, m[3]);
        handled = true;
      } else if (m[5] !== undefined || m[6] !== undefined) {
        if (start > pos) parent.appendChild(document.createTextNode(text.slice(pos, start)));
        var strong = el('strong', 'font-bold');
        renderInline(strong, m[5] !== undefined ? m[5] : m[6], noLink);
        parent.appendChild(strong);
        handled = true;
      } else if (m[7] !== undefined || m[8] !== undefined) {
        // Alaviiva-kursiivi vain sanarajoilla (snake_case ei muutu)
        if (m[8] !== undefined && (isWordChar(text.charAt(start - 1)) || isWordChar(text.charAt(end)))) {
          re.lastIndex = start + 1;
          continue;
        }
        if (start > pos) parent.appendChild(document.createTextNode(text.slice(pos, start)));
        var em = el('em', 'italic');
        renderInline(em, m[7] !== undefined ? m[7] : m[8], noLink);
        parent.appendChild(em);
        handled = true;
      } else if (m[9] !== undefined) {
        if (noLink) {
          re.lastIndex = start + 1;
          continue;
        }
        var url = m[9];
        // Loppumerkit eivät kuulu osoitteeseen
        var trailing = url.match(/[.,;:!?'"]+$/);
        if (trailing) url = url.slice(0, -trailing[0].length);
        while (/\)$/.test(url) && url.split('(').length < url.split(')').length) url = url.slice(0, -1);
        while (/\]$/.test(url) && url.split('[').length < url.split(']').length) url = url.slice(0, -1);
        var target = safeUrl(/^www\./i.test(url) ? 'https://' + url : url);
        if (!target) {
          re.lastIndex = start + 1;
          continue;
        }
        if (start > pos) parent.appendChild(document.createTextNode(text.slice(pos, start)));
        addLink(parent, target, url);
        end = start + url.length;
        re.lastIndex = end;
        handled = true;
      }

      if (handled) pos = end;
    }
    if (pos < text.length) parent.appendChild(document.createTextNode(text.slice(pos)));
  }

  function renderRich(text, topClass, depth) {
    depth = depth || 0;
    var wrap = el('div', 'space-y-2 leading-normal wrap-break-word [overflow-wrap:anywhere] ' + (topClass || ''));
    var lines = cleanText(text).split('\n');
    var i = 0;
    var bullet = /^\s{0,3}[-*+]\s+(.*)$/;
    var numbered = /^\s{0,3}\d{1,3}[.)]\s+(.*)$/;
    var quote = /^\s{0,3}>\s?(.*)$/;
    var fence = /^\s{0,3}```/;

    // Sisäkkäisiä lainauksia ei tueta: sisemmällä tasolla > on tavallista tekstiä
    function startsBlock(line) {
      return bullet.test(line) || numbered.test(line) || (depth === 0 && (quote.test(line) || fence.test(line)));
    }

    while (i < lines.length) {
      if (!lines[i].trim()) { i++; continue; }

      if (depth === 0 && fence.test(lines[i])) {
        // Koodilohko: sisältö sellaisenaan tekstinä (ei muotoilua). Kielimerkintä avausrivillä ohitetaan.
        var lang = lines[i].replace(/^\s{0,3}```/, '').trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9+#-]/g, '');
        var code = [];
        i++;
        while (i < lines.length && !fence.test(lines[i])) {
          code.push(lines[i]);
          i++;
        }
        i++; // sulkeva rivi
        var pre = el('pre', 'chroma overflow-x-auto rounded-md border border-surface0 bg-crust p-3 font-mono text-sm leading-relaxed');
        var codeEl = el('code');
        highlightInto(codeEl, code.join('\n'), lang);
        pre.appendChild(codeEl);
        wrap.appendChild(pre);
        continue;
      }

      if (depth === 0 && quote.test(lines[i])) {
        var inner = [];
        while (i < lines.length && quote.test(lines[i])) {
          inner.push(lines[i].match(quote)[1]);
          i++;
        }
        var bq = el('blockquote', 'border-l-2 border-overlay0 pl-4 text-subtext0');
        bq.appendChild(renderRich(inner.join('\n'), '', depth + 1));
        wrap.appendChild(bq);
        continue;
      }

      var isBullet = bullet.test(lines[i]);
      var isNumbered = !isBullet && numbered.test(lines[i]);

      if (isBullet || isNumbered) {
        var list = el(isBullet ? 'ul' : 'ol', (isBullet ? 'list-disc' : 'list-decimal') + ' space-y-1 pl-6 marker:text-meta');
        var re = isBullet ? bullet : numbered;
        while (i < lines.length && re.test(lines[i])) {
          var li = el('li');
          renderInline(li, lines[i].match(re)[1], false);
          list.appendChild(li);
          i++;
        }
        wrap.appendChild(list);
        continue;
      }

      var p = el('p');
      var first = true;
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
        if (!first) p.appendChild(document.createElement('br'));
        renderInline(p, lines[i].trim(), false);
        first = false;
        i++;
      }
      wrap.appendChild(p);
    }
    return wrap;
  }

  // ---------- Kevyt syntaksiväritys koodilohkoille ----------
  // Oma pieni tokenisoija, joka tuottaa DOM-elementit (ei innerHTML:ää) ja käyttää samoja luokkanimiä (.chroma .k, .s, .c1 jne.)
  // kuin artikkelien koodilohkot, joten värit tulevat Catppuccin-teemasta. Tunnistaa kommentit, merkkijonot, luvut,
  // avainsanat, vakiot, funktiokutsut ja muuttujat. Tuntematon tai puuttuva kieli näytetään värittämättä.

  function words(list) {
    var o = {};
    list.split(' ').forEach(function (w) { o[w] = true; });
    return o;
  }

  var CONSTS = words('true false null nil none undefined NaN Infinity True False None TRUE FALSE NULL');
  var KW_JS = 'break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return super switch this throw try typeof var void while with yield async await static get set from as';
  var KW_CLIKE = 'abstract break case catch class const continue default do else enum extends final finally for if implements import interface namespace new package private protected public return static struct switch this throw throws try typeof using virtual void volatile while';
  var LANGS = {
    js: { line: ['//'], block: ['/*', '*/'], quotes: '"\'`', kw: words(KW_JS) },
    ts: { line: ['//'], block: ['/*', '*/'], quotes: '"\'`', kw: words(KW_JS + ' interface type enum implements public private protected readonly namespace declare abstract') },
    php: { line: ['//', '#'], block: ['/*', '*/'], quotes: '"\'', vars: true, kw: words('abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty extends final finally fn for foreach function global if implements include include_once instanceof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield') },
    python: { line: ['#'], quotes: '"\'', kw: words('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield') },
    bash: { line: ['#'], quotes: '"\'`', vars: true, kw: words('if then else elif fi for while do done case esac in function select until return exit export local readonly declare alias unset source') },
    go: { line: ['//'], block: ['/*', '*/'], quotes: '"\'`', kw: words('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var') },
    rust: { line: ['//'], block: ['/*', '*/'], quotes: '"', kw: words('as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while') },
    clike: { line: ['//'], block: ['/*', '*/'], quotes: '"\'', kw: words(KW_CLIKE) },
    ruby: { line: ['#'], quotes: '"\'', kw: words('def end class module if elsif else unless while until for in do begin rescue ensure return yield self then and or not require include') },
    sql: { line: ['--'], block: ['/*', '*/'], quotes: '"\'`', nocase: true, kw: words('select from where join left right inner outer on group by order having insert into values update set delete create table alter drop index and or not as distinct limit offset union case when then else end primary key foreign references') },
    css: { block: ['/*', '*/'], quotes: '"\'', at: true, kw: {} },
    markup: { quotes: '"\'', markup: true, kw: {} },
    data: { line: ['#'], quotes: '"\'', kw: {} }
  };
  var ALIASES = {
    js: 'js', javascript: 'js', jsx: 'js', mjs: 'js', node: 'js',
    ts: 'ts', typescript: 'ts', tsx: 'ts',
    php: 'php', py: 'python', python: 'python',
    sh: 'bash', bash: 'bash', shell: 'bash', zsh: 'bash', console: 'bash',
    go: 'go', golang: 'go', rs: 'rust', rust: 'rust',
    java: 'clike', c: 'clike', cpp: 'clike', 'c++': 'clike', cs: 'clike', csharp: 'clike', kotlin: 'clike',
    rb: 'ruby', ruby: 'ruby', sql: 'sql', mysql: 'sql', postgresql: 'sql',
    css: 'css', scss: 'css', html: 'markup', xml: 'markup', svg: 'markup',
    json: 'data', yaml: 'data', yml: 'data', toml: 'data', ini: 'data'
  };

  function highlightInto(parent, text, lang) {
    var key = ALIASES[lang];
    if (lang === 'diff' || lang === 'patch') {
      text.split('\n').forEach(function (ln, idx) {
        if (idx) parent.appendChild(document.createTextNode('\n'));
        var cls = /^\+(?!\+\+)/.test(ln) ? 'gi' : /^-(?!--)/.test(ln) ? 'gd' : /^@@/.test(ln) ? 'cp' : '';
        if (cls) parent.appendChild(el('span', cls, ln));
        else parent.appendChild(document.createTextNode(ln));
      });
      return;
    }
    var cfg = key && LANGS[key];
    if (!cfg) {
      parent.textContent = text;
      return;
    }

    var buf = '';
    function flush() {
      if (buf) { parent.appendChild(document.createTextNode(buf)); buf = ''; }
    }
    function emit(cls, t) {
      flush();
      parent.appendChild(el('span', cls, t));
    }

    var i = 0;
    var n = text.length;
    while (i < n) {
      var ch = text.charAt(i);
      var m;

      if (cfg.markup) {
        if (text.substr(i, 4) === '<!--') {
          var ce = text.indexOf('-->', i + 4);
          ce = ce < 0 ? n : ce + 3;
          emit('c', text.slice(i, ce));
          i = ce;
          continue;
        }
        m = /^<\/?[A-Za-z][\w:.-]*/.exec(text.substr(i, 80));
        if (m) { emit('nt', m[0]); i += m[0].length; continue; }
      }

      if (cfg.block && text.substr(i, cfg.block[0].length) === cfg.block[0]) {
        var be = text.indexOf(cfg.block[1], i + cfg.block[0].length);
        be = be < 0 ? n : be + cfg.block[1].length;
        emit('cm', text.slice(i, be));
        i = be;
        continue;
      }

      var lineComment = false;
      if (cfg.line) {
        for (var k = 0; k < cfg.line.length; k++) {
          var pre = cfg.line[k];
          if (text.substr(i, pre.length) === pre && !(pre === '#' && text.charAt(i - 1) === '$')) { lineComment = true; break; }
        }
      }
      if (lineComment) {
        var le = text.indexOf('\n', i);
        le = le < 0 ? n : le;
        emit('c1', text.slice(i, le));
        i = le;
        continue;
      }

      if (cfg.quotes.indexOf(ch) >= 0) {
        var j = i + 1;
        while (j < n) {
          var c = text.charAt(j);
          if (c === '\\') { j += 2; continue; }
          if (c === ch) { j++; break; }
          if (c === '\n' && ch !== '`') break;
          j++;
        }
        j = Math.min(j, n);
        emit('s', text.slice(i, j));
        i = j;
        continue;
      }

      if (/[0-9]/.test(ch) && !isWordChar(text.charAt(i - 1))) {
        m = /^(?:0x[0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.substr(i, 40));
        if (m) { emit('m', m[0]); i += m[0].length; continue; }
      }

      if (cfg.at && ch === '@') {
        m = /^@[\w-]+/.exec(text.substr(i, 40));
        if (m) { emit('k', m[0]); i += m[0].length; continue; }
      }

      if (cfg.vars && ch === '$') {
        m = /^\$\{?[A-Za-z_]\w*\}?/.exec(text.substr(i, 60));
        if (m) { emit('nv', m[0]); i += m[0].length; continue; }
      }

      if (/[A-Za-z_]/.test(ch) && !isWordChar(text.charAt(i - 1))) {
        m = /^[A-Za-z_]\w*/.exec(text.substr(i, 80));
        var word = m[0];
        var lookup = cfg.nocase ? word.toLowerCase() : word;
        var after = text.charAt(i + word.length);
        if (cfg.kw[lookup]) emit('k', word);
        else if (CONSTS[word]) emit('kc', word);
        else if (after === '(') emit('nf', word);
        else buf += word;
        i += word.length;
        continue;
      }

      buf += ch;
      i++;
    }
    flush();
  }

  window.TekstiLib = { el: el, safeUrl: safeUrl, cleanText: cleanText, renderRich: renderRich, CONTROL: CONTROL };
})();
