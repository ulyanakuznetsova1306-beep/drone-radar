(function () {
  'use strict';

  var REGION = { cn: 'Китай', me: 'Ближний Восток', world: 'Мир', ru: 'Россия' };
  var FOREIGN = ['cn', 'me', 'world'];
  var CAT = { air: 'Воздушные', ground: 'Наземные', rail: 'Рельсовые', marine: 'Морские и подводные', medical: 'Медицинские', space: 'Космические', industrial: 'Промышленные и сервисные', defense: 'Оборонные' };
  var EV = { launch: 'Запуск', funding: 'Инвестиции', contract: 'Контракт', regulation: 'Регулирование', tech: 'Технология', incident: 'Инцидент', import: 'Пришло в РФ' };
  var SRC = { news: 'СМИ', forum: 'Форумы', social: 'Соцсети и видео', crowdfunding: 'Краудфандинг', research: 'Наука и патенты', telegram: 'Telegram' };
  var RU = {
    'нет': { label: 'В РФ нет', cls: 'opp' },
    'аналог': { label: 'Есть аналог', cls: 'ana' },
    'есть': { label: 'Уже в РФ', cls: 'yes' },
    'неясно': { label: 'Неясно', cls: 'unk' }
  };
  var RU_ORDER = ['нет', 'аналог', 'есть', 'неясно'];
  var MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  var VIEWS = ['overview', 'build', 'gap', 'wild', 'ru', 'all'];

  // Простые иконки сегментов (24×24, обводка)
  var ICON = {
    air: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 8l2.5 2.5M16 8l-2.5 2.5M8 16l2.5-2.5M16 16l-2.5-2.5"/><rect x="10" y="10" width="4" height="4" rx="1"/>',
    ground: '<path d="M4 15l1.5-5A2 2 0 017.4 8.5h9.2a2 2 0 011.9 1.5L20 15"/><rect x="3" y="15" width="18" height="4" rx="1.5"/><circle cx="7.5" cy="19.5" r="1.5"/><circle cx="16.5" cy="19.5" r="1.5"/><path d="M12 4v2M9 5l1 1.5M15 5l-1 1.5"/>',
    rail: '<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M9 20l-2 2M15 20l2 2M9 13h.01M15 13h.01"/>',
    marine: '<path d="M3 17c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0"/><path d="M5 14l1.5-5h11L19 14"/><path d="M12 9V4l4 3"/>',
    medical: '<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-35 12 12)"/><path d="M9.5 8.5l5 7"/>',
    space: '<path d="M12 3c3 2.5 4.5 6 4 10l-4 4-4-4c-.5-4 1-7.5 4-10z"/><circle cx="12" cy="9.5" r="1.6"/><path d="M8 13l-3 2 1 3 3-1M16 13l3 2-1 3-3-1"/>',
    industrial: '<path d="M4 20h7"/><path d="M6 20v-5l5-5 3 3"/><circle cx="11" cy="10" r="1.6"/><path d="M14 13l4-4"/><path d="M17 6l3 3-2 2-3-3z"/>',
    defense: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>'
  };
  function icon(cat) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[cat] || ICON.air) + '</svg>'; }

  var state = { items: [], history: [], byId: {}, f: { region: '', category: '', ru: '', src: '', wild: false, q: '' } };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ruDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] : (s || ''); }
  function shortDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '.' + m[2] : s; }
  function plural(n, a, b, c) { var m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c); }
  function isForeign(r) { return r.region !== 'ru'; }
  function imp(r) { return Number(r.importance) || 1; }
  function byImportance(a, b) { return (imp(b) - imp(a)) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }
  function byDateDesc(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : imp(b) - imp(a); }
  function ru(r) { return RU[r.ru_status] || RU['неясно']; }
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
  function safeUrl(u) { u = String(u || ''); return /^https?:\/\//i.test(u) ? u : ''; }

  /* Ключ находки не зависит от недели: считается по ссылке на источник */
  function keyOf(r) { return Math.round(hash(String(r.url || r.title_ru || r.name || '')) * 4294967295).toString(36); }
  var seen = null, seenNow = {};
  try { var raw = window.localStorage.getItem('radar.seen'); if (raw) { seen = {}; JSON.parse(raw).forEach(function (k) { seen[k] = 1; }); } } catch (e) { seen = null; }
  function isNew(r) { return !!seen && !seen[keyOf(r)]; }
  function saveSeen() { try { var all = Object.keys(seenNow); if (seen) Object.keys(seen).forEach(function (k) { if (!seenNow[k]) all.push(k); }); window.localStorage.setItem('radar.seen', JSON.stringify(all.slice(-3000))); } catch (e) {} }
  window.addEventListener('pagehide', saveSeen);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveSeen(); });
  function newTag() { return el('span', 'tag-new', 'новое'); }

  function load(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url + ': ' + r.status); return r.json(); }); }

  Promise.all([load('data/news.json'), load('data/history.json').catch(function () { return []; }), load('data/construction.json').catch(function () { return null; })])
    .then(function (res) {
      var doc = res[0];
      state.items = Array.isArray(doc) ? doc : (doc.items || []);
      state.items.forEach(function (r, i) { if (!r.id) r.id = 'i' + i; state.byId[r.id] = r; });
      state.history = res[1] || [];
      renderAll(doc);
      try { renderBuild(res[2]); } catch (e) { if (window.console) console.error(e); }
      state.items.forEach(function (r) { seenNow[keyOf(r)] = 1; }); build.news.forEach(function (r) { seenNow[keyOf(r)] = 1; });
      try { renderTop(); } catch (e) { if (window.console) console.error(e); }
      route();
      openFromHash();
    })
    .catch(function () { $('lede').textContent = 'Не удалось загрузить данные. Обновите страницу через минуту.'; });

  /* ---------- Routing ---------- */
  function route() {
    var v = (location.hash || '').replace('#', '').split('?')[0];
    if (VIEWS.indexOf(v) < 0) v = 'overview';
    document.querySelectorAll('.view').forEach(function (s) { s.hidden = s.getAttribute('data-view') !== v; });
    document.querySelectorAll('.tabs a').forEach(function (a) { if (a.getAttribute('data-view') === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (v === 'overview') renderTrend();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', function () { route(); openFromHash(); });
  function currentView() { var v = (location.hash || '').replace('#', '').split('?')[0]; return VIEWS.indexOf(v) < 0 ? 'overview' : v; }
  function openFromHash() {
    var m = /[?&]i=([a-z0-9]+)/.exec(location.hash || ''); if (!m) return;
    var k = m[1], r = null;
    build.news.some(function (x) { if (keyOf(x) === k) { r = x; return true; } });
    if (r) { openBuildNews(r); return; }
    state.items.some(function (x) { if (keyOf(x) === k) { r = x; return true; } });
    if (r) openDrawer(r);
  }
  function setItemHash(r) { try { history.replaceState(null, '', '#' + currentView() + (r ? '?i=' + keyOf(r) : '')); } catch (e) {} }
  function addShare(body, r) {
    var box = el('div', 'd-actions'); var a = body.querySelector('a.btn'); if (a) box.append(a);
    var sh = el('button', 'btn ghost', 'Скопировать ссылку'); sh.type = 'button';
    sh.addEventListener('click', function () {
      var link = location.origin + location.pathname + '#' + currentView() + '?i=' + keyOf(r);
      var done = function () { sh.textContent = 'Ссылка скопирована'; setTimeout(function () { sh.textContent = 'Скопировать ссылку'; }, 2200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { window.prompt('Скопируйте ссылку:', link); });
      else window.prompt('Скопируйте ссылку:', link);
    });
    box.append(sh); body.append(box); setItemHash(r);
  }

  /* Главное за минуту: две новости по строительным роботам и одна по беспилотным системам */
  function renderTop() {
    var box = $('top3'); if (!box) return; box.textContent = '';
    var rank = function (a, c) { return (imp(c) - imp(a)) || ((c.focus === 'finishing') - (a.focus === 'finishing')) || (a.date < c.date ? 1 : a.date > c.date ? -1 : 0); };
    var usedCo = {}, top = [];
    var maxD = build.news.map(function (r) { return r.date || ''; }).sort().pop() || '';
    var cut = maxD ? new Date(new Date(maxD).getTime() - 14 * 864e5).toISOString().slice(0, 10) : '';
    var fresh = build.news.filter(function (r) { return r.date >= cut; });
    fresh.slice().sort(rank).concat(build.news.slice().sort(rank)).forEach(function (r) { var co = String(r.company || '').split(/[\/;,]/)[0].trim(); if (top.length < 2 && !usedCo[co]) { usedCo[co] = 1; top.push({ r: r, kind: 'build' }); } });
    var radar = state.items.filter(isForeign).sort(function (a, c) { return (imp(c) - imp(a)) || ((c.ru_status === 'нет') - (a.ru_status === 'нет')) || (a.date < c.date ? 1 : -1); }).slice(0, 3 - top.length);
    radar.forEach(function (r) { top.push({ r: r, kind: 'radar' }); });
    top.forEach(function (t) {
      var r = t.r, bt = el('button', 'top3-i'); bt.type = 'button';
      var m = el('span', 'top3-m'); if (isNew(r)) m.append(newTag());
      m.append(el('span', 'pill ' + (t.kind === 'build' ? 'opp' : 'ana'), t.kind === 'build' ? 'Стройроботы' : 'Беспилотные системы'), el('span', null, [r.country, ruDate(r.date)].filter(Boolean).join(' · ')));
      bt.append(m, el('h3', null, r.title_ru || ''), el('p', null, (t.kind === 'build' && r.why_ru) || r.summary_ru || ''));
      bt.addEventListener('click', function () { if (t.kind === 'build') openBuildNews(r); else openDrawer(r); });
      box.append(bt);
    });
    var n = state.items.filter(isNew).length + build.news.filter(isNew).length;
    $('top-new').textContent = n ? 'С прошлого визита: ' + n + ' ' + plural(n, 'новая находка', 'новые находки', 'новых находок') : '';
  }

  /* ---------- Render ---------- */
  function renderAll(doc) {
    var items = state.items, foreign = items.filter(isForeign), rus = items.filter(function (r) { return !isForeign(r); });
    var gap = foreign.filter(function (r) { return r.ru_status === 'нет'; });
    var wild = items.filter(function (r) { return r.wild; });
    var community = items.filter(function (r) { return r.source_type && r.source_type !== 'news'; });
    var fd = foreign.map(function (r) { return r.date; }).filter(Boolean).sort();

    $('nav-gap').textContent = gap.length; $('nav-wild').textContent = wild.length; $('nav-ru').textContent = rus.length; $('nav-all').textContent = items.length;
    if (doc.generated_at) $('stamp').textContent = 'Обновлено ' + ruDate(doc.generated_at.slice(0, 10));
    if (fd.length) $('week-label').textContent = 'Разведка · ' + ruDate(fd[0]) + ' — ' + ruDate(fd[fd.length - 1]);

    $('hero-num').textContent = String(gap.length);
    $('hero-title').textContent = plural(gap.length, 'новинка, которой', 'новинки, которых', 'новинок, которых') + ' в России пока нет';
    var lede = $('lede'); lede.textContent = '';
    lede.append('Всего за неделю найдено ', b(foreign.length + ' ' + plural(foreign.length, 'зарубежная новинка', 'зарубежные новинки', 'зарубежных новинок')),
      '. ', b(String(community.length)), ' ' + plural(community.length, 'находка пришла', 'находки пришли', 'находок пришли') + ' не из СМИ, а с форумов, из соцсетей и научных публикаций.');

    renderKpis(foreign, rus);
    renderRadar(foreign);
    renderRows($('ov-gap'), gap.slice().sort(byImportance).slice(0, 5), 'Все новинки недели в РФ уже есть или имеют аналоги.');
    renderSpotlight(wild.slice().sort(byImportance));
    renderDonut(foreign);
    renderHBars($('ov-cats'), Object.keys(CAT).map(function (k) { return { k: k, label: CAT[k], n: foreign.filter(function (r) { return r.category === k; }).length, icon: icon(k) }; }).sort(function (a, c) { return c.n - a.n; }), 'var(--brand)');
    renderHBars($('ov-src'), Object.keys(SRC).map(function (k) { return { k: k, label: SRC[k], n: items.filter(function (r) { return r.source_type === k; }).length }; }), 'var(--yes)');
    renderHeat(foreign);
    renderRows($('ov-ru'), rus.slice().sort(byDateDesc).slice(0, 5), 'За неделю ничего нового в РФ не пришло.');
    renderGapGroups(gap);
    renderWildCards(wild.slice().sort(byImportance));
    renderTimeline(rus.slice().sort(byDateDesc));
    bindFilters();
    renderFeed();
    window.addEventListener('resize', debounce(function () { if (!$('overview').hidden) renderTrend(); }, 150));
  }

  function b(t) { return el('b', null, t); }

  function renderKpis(foreign, rus) {
    var prev = state.history.length > 1 ? state.history[state.history.length - 2] : null;
    var box = $('kpis'); box.textContent = '';
    var defs = FOREIGN.map(function (k) { return { k: k, label: REGION[k], n: foreign.filter(function (r) { return r.region === k; }).length, color: 'var(--' + k + ')' }; });
    defs.push({ k: 'ru', label: 'Пришло в РФ', n: rus.length, color: 'var(--ru)' });
    defs.forEach(function (d) {
      var a = el('div', 'kpi');
      var l = el('span', 'l'); var i = el('i'); i.style.background = d.color; l.append(i, d.label);
      a.append(el('span', 'v', String(d.n)), l);
      if (prev && prev[d.k] != null) { var diff = d.n - prev[d.k]; a.append(el('span', 'd', (diff > 0 ? '+' : diff < 0 ? '−' : '±') + Math.abs(diff) + ' за неделю')); }
      box.append(a);
    });
  }

  /* Radar: three sectors (regions), distance from centre = importance */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }

  function renderRadar(foreign) {
    var box = $('radar'); box.textContent = '';
    var S = 400, C = S / 2, R = 172;
    var svg = s('svg', { viewBox: '-70 -20 ' + (S + 140) + ' ' + (S + 40), role: 'img', 'aria-label': 'Радар новинок по регионам: ' + foreign.length + ' точек' });
    var defs = s('defs', {});
    var grad = s('linearGradient', { id: 'sw', x1: '0', y1: '0', x2: '1', y2: '0' });
    grad.append(s('stop', { offset: '0', 'stop-color': '#22e3ff', 'stop-opacity': '0' }), s('stop', { offset: '1', 'stop-color': '#22e3ff', 'stop-opacity': '.34' }));
    defs.append(grad); svg.append(defs);
    [0.33, 0.62, 0.9, 1].forEach(function (f) { svg.append(s('circle', { class: f === 1 ? 'ring outer' : 'ring', cx: C, cy: C, r: R * f })); });
    for (var d = 0; d < 360; d += 5) {
      var ta = d * Math.PI / 180, big = d % 30 === 0, r1 = R + 2, r2 = R + (big ? 9 : 5);
      svg.append(s('line', { class: 'tick', x1: C + r1 * Math.cos(ta), y1: C + r1 * Math.sin(ta), x2: C + r2 * Math.cos(ta), y2: C + r2 * Math.sin(ta), 'stroke-width': big ? 1.4 : 0.8 }));
    }
    [[0.33, 'КРУПНЫЕ'], [0.62, 'ЗАМЕТНЫЕ'], [0.9, 'ФОНОВЫЕ']].forEach(function (rl) {
      var t = s('text', { class: 'rlbl', x: C + 4, y: C - R * rl[0] + 10 }); t.textContent = rl[1]; svg.append(t);
    });
    var sweep = s('g', { class: 'sweep' });
    var a0 = -Math.PI / 2, a1 = a0 + Math.PI / 5;
    sweep.append(s('path', { d: 'M' + C + ' ' + C + ' L' + (C + R * Math.cos(a0)) + ' ' + (C + R * Math.sin(a0)) + ' A' + R + ' ' + R + ' 0 0 1 ' + (C + R * Math.cos(a1)) + ' ' + (C + R * Math.sin(a1)) + ' Z', fill: 'url(#sw)' }));
    svg.append(sweep);
    FOREIGN.forEach(function (rg, i) {
      var ang = -Math.PI / 2 + i * 2 * Math.PI / 3;
      svg.append(s('line', { class: 'spoke', x1: C, y1: C, x2: C + R * Math.cos(ang), y2: C + R * Math.sin(ang) }));
      var mid = ang + Math.PI / 3, lr = R + 16;
      var t = s('text', { class: 'lbl', x: C + lr * Math.cos(mid), y: C + lr * Math.sin(mid) + 4, 'text-anchor': Math.cos(mid) > 0.3 ? 'start' : Math.cos(mid) < -0.3 ? 'end' : 'middle' });
      t.textContent = REGION[rg] + ' · ' + foreign.filter(function (r) { return r.region === rg; }).length;
      svg.append(t);
    });
    var bands = { 3: [0.08, 0.33], 2: [0.36, 0.62], 1: [0.65, 0.92] };
    var colors = { 'нет': 'var(--opp)', 'аналог': 'var(--ana)', 'есть': 'var(--yes)', 'неясно': 'var(--unk)' };
    var tip = $('tip');
    foreign.forEach(function (r) {
      var i = FOREIGN.indexOf(r.region); if (i < 0) return;
      var h1 = hash(r.id + 'a'), h2 = hash(r.id + 'r');
      var ang = -Math.PI / 2 + i * 2 * Math.PI / 3 + 0.12 + h1 * (2 * Math.PI / 3 - 0.24);
      var band = bands[imp(r)] || bands[1];
      var rr = R * (band[0] + h2 * (band[1] - band[0]));
      var cx = C + rr * Math.cos(ang), cy = C + rr * Math.sin(ang);
      if (r.wild) svg.append(s('circle', { cx: cx, cy: cy, r: 10, fill: 'none', stroke: colors[r.ru_status] || colors['неясно'], 'stroke-opacity': '.5' }));
      var pc = colors[r.ru_status] || colors['неясно'];
      var p = s('circle', { class: 'pt', cx: cx, cy: cy, r: imp(r) === 3 ? 6.5 : 5, fill: pc, style: 'color:' + pc, tabindex: '0', role: 'button', 'aria-label': r.title_ru });
      p.addEventListener('pointerenter', function (ev) { showTip(ev, r); });
      p.addEventListener('pointermove', function (ev) { moveTip(ev); });
      p.addEventListener('pointerleave', function () { tip.hidden = true; });
      p.addEventListener('click', function () { tip.hidden = true; openDrawer(r); });
      p.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDrawer(r); } });
      svg.append(p);
    });
    svg.append(s('circle', { cx: C, cy: C, r: 3, fill: '#22e3ff' }));
    box.append(svg);
  }

  function showTip(ev, r) {
    var tip = $('tip'); tip.textContent = '';
    tip.append(b(r.title_ru || ''), el('span', null, (r.country || REGION[r.region]) + ' · ' + ru(r).label));
    tip.hidden = false; moveTip(ev);
  }
  function moveTip(ev) {
    var tip = $('tip');
    var left = ev.pageX + 14; if (left + tip.offsetWidth > document.documentElement.clientWidth - 8) left = ev.pageX - tip.offsetWidth - 14;
    tip.style.left = Math.max(8, left) + 'px'; tip.style.top = (ev.pageY + 14) + 'px';
  }

  function rowEl(r, table) {
    var btn = el('button', 'row'); btn.type = 'button';
    var ic = el('span', 'ico'); ic.innerHTML = icon(r.category);
    var mid = el('span');
    var meta = el('span', 'row-m', [r.country || REGION[r.region], r.company, table ? (SRC[r.source_type] || '') : ruDate(r.date)].filter(Boolean).join(' · ')); if (isNew(r)) meta.prepend(newTag());
    mid.append(el('span', 'row-t', r.title_ru || ''), meta);
    mid.style.minWidth = '0'; mid.style.display = 'flex'; mid.style.flexDirection = 'column';
    var st = ru(r);
    var pill = isForeign(r) ? el('span', 'pill ' + st.cls, st.label) : el('span', 'pill yes', EV[r.event] || 'В РФ');
    btn.append(ic, mid, pill);
    if (table) btn.append(el('span', 'date', ruDate(r.date)));
    btn.addEventListener('click', function () { openDrawer(r); });
    return btn;
  }

  function renderRows(box, rows, empty, table) {
    box.textContent = '';
    if (!rows.length) { box.append(el('p', 'empty', empty)); return; }
    rows.forEach(function (r) { box.append(rowEl(r, table)); });
  }

  function renderSpotlight(wild) {
    var box = $('ov-wild'); box.textContent = '';
    if (!wild.length) { box.append(el('p', 'empty', 'На этой неделе ничего безумного не нашлось.')); return; }
    var r = wild[0];
    var sp = el('button', 'spot'); sp.type = 'button';
    var meta = el('div', 'spot-meta'); var st = ru(r);
    meta.append(el('span', 'pill ' + st.cls, st.label), el('span', null, (r.country || REGION[r.region]) + ' · ' + (CAT[r.category] || '')));
    sp.append(meta, el('h3', null, r.title_ru || ''), el('p', null, r.summary_ru || ''));
    sp.addEventListener('click', function () { openDrawer(r); });
    box.append(sp);
    var more = el('div', 'spot-more');
    wild.slice(1, 3).forEach(function (w) { more.append(rowEl(w)); });
    box.append(more);
  }

  function renderDonut(foreign) {
    var box = $('ov-donut'); box.textContent = '';
    var total = foreign.length || 1, R = 60, W = 18, C = 75, circ = 2 * Math.PI * R, off = 0;
    var svg = s('svg', { viewBox: '0 0 150 150', role: 'img', 'aria-label': 'Статус зарубежных новинок в России' });
    svg.append(s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'var(--grid)', 'stroke-width': W }));
    var colors = { 'нет': 'var(--opp)', 'аналог': 'var(--ana)', 'есть': 'var(--yes)', 'неясно': 'var(--unk)' };
    var list = el('div', 'dl');
    RU_ORDER.forEach(function (k) {
      var n = foreign.filter(function (r) { return (r.ru_status || 'неясно') === k; }).length;
      if (n) {
        var len = n / total * circ;
        svg.append(s('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: colors[k], 'stroke-width': W, 'stroke-dasharray': Math.max(0, len - 2) + ' ' + (circ - Math.max(0, len - 2)), 'stroke-dashoffset': -off, transform: 'rotate(-90 ' + C + ' ' + C + ')' }));
        off += len;
      }
      var row = el('div', 'dl-r'); var i = el('i'); i.style.background = colors[k];
      row.append(i, el('span', null, RU[k].label), b(n + ' · ' + Math.round(n / total * 100) + '%'));
      list.append(row);
    });
    var t1 = s('text', { x: C, y: C + 4, 'text-anchor': 'middle', class: 'donut-c' }); t1.textContent = String(foreign.length);
    var t2 = s('text', { x: C, y: C + 22, 'text-anchor': 'middle', class: 'donut-s' }); t2.textContent = 'новинок';
    svg.append(t1, t2);
    box.append(svg, list);
  }

  function renderHBars(box, rows, color) {
    box.textContent = '';
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat([1]));
    rows.forEach(function (r) {
      var row = el('div', 'hb');
      var ic = el('span'); if (r.icon) ic.innerHTML = r.icon;
      var tr = el('div', 'tr'); var f = el('div', 'f'); f.style.width = (r.n / max * 100) + '%'; f.style.background = color; tr.append(f);
      row.append(ic, el('span', 't', r.label), tr, el('span', 'n', String(r.n)));
      box.append(row);
    });
  }

  function renderHeat(items) {
    var box = $('ov-heat'); box.textContent = '';
    var cats = Object.keys(CAT), max = 1, m = {};
    FOREIGN.forEach(function (rg) { cats.forEach(function (c) { var n = items.filter(function (r) { return r.region === rg && r.category === c; }).length; m[rg + c] = n; if (n > max) max = n; }); });
    var t = el('table', 'heat'); var hr = t.createTHead().insertRow(); hr.append(el('th'));
    FOREIGN.forEach(function (rg) { hr.append(el('th', null, REGION[rg])); });
    var tb = t.createTBody();
    cats.forEach(function (c) {
      var tr = tb.insertRow(); tr.append(el('th', null, CAT[c]));
      FOREIGN.forEach(function (rg) {
        var n = m[rg + c], td = tr.insertCell(), pct = n ? Math.round(14 + 72 * n / max) : 0;
        td.textContent = n ? String(n) : '·';
        td.style.background = n ? 'color-mix(in srgb, var(--heat) ' + pct + '%, transparent)' : 'var(--surface-2)';
        td.style.color = n ? '#fff' : 'var(--muted)';
        td.title = REGION[rg] + ', ' + CAT[c].toLowerCase() + ': ' + n;
      });
    });
    box.append(t);
  }

  function renderTrend() {
    var box = $('trend-chart'); var h = state.history;
    if (!box) return; box.textContent = '';
    if (!h.length) { box.append(el('p', 'empty', 'Данных пока нет.')); return; }
    if (h.length < 2) $('trend-sub').textContent = 'Пока одна неделя данных. Линии появятся после следующего обновления.';
    var keys = ['cn', 'me', 'world', 'ru'];
    var W = Math.max(300, box.clientWidth || 600), H = 200, m = { t: 12, r: 16, b: 28, l: 34 };
    var max = Math.max.apply(null, h.map(function (w) { return Math.max.apply(null, keys.map(function (k) { return w[k] || 0; })); }).concat([1]));
    max = Math.ceil(max / 5) * 5;
    var x = function (i) { return h.length === 1 ? (m.l + W - m.r) / 2 : m.l + i * (W - m.l - m.r) / (h.length - 1); };
    var y = function (v) { return H - m.b - v / max * (H - m.t - m.b); };
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Число находок по регионам по неделям' });
    for (var i = 0; i <= 4; i++) {
      var v = max * i / 4, yy = y(v);
      svg.append(s('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, stroke: 'var(--grid)' }));
      var lt = s('text', { x: m.l - 8, y: yy + 4, 'text-anchor': 'end' }); lt.textContent = String(Math.round(v)); svg.append(lt);
    }
    var step = Math.max(1, Math.ceil(h.length / Math.floor((W - m.l) / 60)));
    h.forEach(function (w, i) { if (i % step) return; var t = s('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }); t.textContent = shortDate(w.week); svg.append(t); });
    keys.forEach(function (k) {
      var col = 'var(--' + k + ')';
      if (h.length > 1) svg.append(s('polyline', { points: h.map(function (w, i) { return x(i) + ',' + y(w[k] || 0); }).join(' '), fill: 'none', stroke: col, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));
      h.forEach(function (w, i) { svg.append(s('circle', { cx: x(i), cy: y(w[k] || 0), r: i === h.length - 1 ? 4.5 : 3, fill: col })); });
    });
    var hit = s('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent' }); svg.append(hit);
    var tip = $('tip');
    hit.addEventListener('pointermove', function (ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width, idx = 0, best = Infinity;
      h.forEach(function (w, i) { var d = Math.abs(x(i) - px); if (d < best) { best = d; idx = i; } });
      var w = h[idx]; tip.textContent = '';
      tip.append(b('Неделя до ' + ruDate(w.week)), el('span', null, keys.map(function (k) { return (k === 'ru' ? 'В РФ' : REGION[k]) + ' ' + (w[k] || 0); }).join(' · ')));
      tip.hidden = false; moveTip(ev);
    });
    hit.addEventListener('pointerleave', function () { tip.hidden = true; });
    box.append(svg);
    var lg = el('div', 'legend');
    keys.forEach(function (k) { var sp = el('span'); var sw = el('i'); sw.style.background = 'var(--' + k + ')'; sp.append(sw, k === 'ru' ? 'Пришло в РФ' : REGION[k]); lg.append(sp); });
    box.append(lg);
  }

  function renderGapGroups(gap) {
    var box = $('gap-groups'); box.textContent = '';
    if (!gap.length) { box.append(el('p', 'empty', 'Все новинки недели в РФ уже есть или имеют аналоги.')); return; }
    Object.keys(CAT).forEach(function (c) {
      var rows = gap.filter(function (r) { return r.category === c; }).sort(byImportance);
      if (!rows.length) return;
      var g = el('section', 'group');
      var h = el('div', 'group-h'); var ic = el('span', 'ico'); ic.innerHTML = icon(c);
      h.append(ic, el('h2', null, CAT[c]), el('span', 'n', rows.length + ' ' + plural(rows.length, 'новинка', 'новинки', 'новинок')));
      var list = el('div', 'rows'); rows.forEach(function (r) { list.append(rowEl(r)); });
      g.append(h, list); box.append(g);
    });
  }

  function renderWildCards(wild) {
    var box = $('wild-cards'); box.textContent = '';
    if (!wild.length) { box.append(el('p', 'empty', 'На этой неделе ничего безумного не нашлось.')); return; }
    wild.forEach(function (r) {
      var c = el('button', 'card'); c.type = 'button';
      var top = el('div', 'card-top'); var ic = el('span', 'ico'); ic.innerHTML = icon(r.category);
      var st = ru(r); top.append(ic, isForeign(r) ? el('span', 'pill ' + st.cls, st.label) : el('span', 'pill yes', 'В РФ'));
      c.append(top, el('h3', null, r.title_ru || ''), el('p', null, r.summary_ru || ''), el('span', 'meta', [r.country || REGION[r.region], CAT[r.category], SRC[r.source_type], ruDate(r.date)].filter(Boolean).join(' · ')));
      c.addEventListener('click', function () { openDrawer(r); });
      box.append(c);
    });
  }

  function renderTimeline(rows) {
    var box = $('ru-timeline'); box.textContent = '';
    if (!rows.length) { box.append(el('p', 'empty', 'За неделю ничего нового в РФ не пришло.')); return; }
    rows.forEach(function (r) {
      var t = el('button', 'tl'); t.type = 'button';
      t.append(el('span', 'd', ruDate(r.date) + (r.company ? ' · ' + r.company : '') + ' · ' + (CAT[r.category] || '')), el('h3', null, r.title_ru || ''), el('p', null, r.summary_ru || ''));
      t.addEventListener('click', function () { openDrawer(r); });
      box.append(t);
    });
  }

  /* ---------- Feed ---------- */
  function filtered() {
    var f = state.f, q = f.q.trim().toLowerCase();
    return state.items.filter(function (r) {
      if (f.region && r.region !== f.region) return false;
      if (f.category && r.category !== f.category) return false;
      if (f.ru && r.ru_status !== f.ru) return false;
      if (f.src && r.source_type !== f.src) return false;
      if (f.wild && !r.wild) return false;
      if (q && [r.title_ru, r.summary_ru, r.company, r.country, r.source_name, r.ru_note].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(byDateDesc);
  }
  function renderFeed() {
    var rows = filtered(), total = state.items.length;
    $('feed-count').textContent = rows.length === total ? total + ' ' + plural(total, 'находка', 'находки', 'находок') + ' за неделю. Нажмите на строку, чтобы открыть подробности.' : 'Показано ' + rows.length + ' из ' + total + '.';
    renderRows($('feed-list'), rows, 'Под эти фильтры ничего нет. Попробуйте снять часть фильтров.', true);
  }
  function bindFilters() {
    document.querySelectorAll('#region-chips button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.f.region = btn.getAttribute('data-region') || '';
        document.querySelectorAll('#region-chips button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === btn)); });
        renderFeed();
      });
    });
    $('f-cat').addEventListener('change', function (e) { state.f.category = e.target.value; renderFeed(); });
    $('f-ru').addEventListener('change', function (e) { state.f.ru = e.target.value; renderFeed(); });
    $('f-src').addEventListener('change', function (e) { state.f.src = e.target.value; renderFeed(); });
    $('f-wild').addEventListener('change', function (e) { state.f.wild = e.target.checked; renderFeed(); });
    $('f-q').addEventListener('input', debounce(function (e) { state.f.q = e.target.value; renderFeed(); }, 120));
  }


  /* ---------- Строительные роботы ---------- */
  var BREG = { cn: 'Китай', me: 'Ближний Восток', ru: 'Россия', eu: 'Европа', us: 'США', world: 'Другие страны' };
  var BREG_ORDER = ['cn', 'me', 'ru', 'eu', 'us', 'world'];
  var BREG_COLOR = { cn: 'var(--cn)', me: 'var(--me)', ru: 'var(--ru)', eu: 'var(--eu)', us: 'var(--us)', world: 'var(--unk)' };
  var FOCUS = { finishing: 'Отделка', facade: 'Фасады', layout: 'Разметка', drilling: 'Сверление', masonry: 'Кладка', rebar: 'Арматура', printing3d: '3D-печать зданий', inspection: 'Контроль стройки', humanoid: 'Гуманоиды', other: 'Другое' };
  var BEV = { product: 'Новый продукт', deployment: 'Внедрение', funding: 'Инвестиции', partnership: 'Партнёрство', regulation: 'Регулирование', research: 'Исследование', export: 'Выход на рынок', other: 'Событие' };
  var MODEL = { contractor: 'Сам выполняет работы', raas: 'Робот как услуга', sells: 'Продаёт роботов', mixed: 'Смешанная модель', user: 'Застройщик, применяет у себя', unknown: 'Модель неясна' };
  var WATCH = { contact: 'На связи', known: 'Игроки рынка' };
  var BSRC = { news: 'СМИ', forum: 'Форумы', social: 'Соцсети и видео', research: 'Наука и патенты', telegram: 'Telegram' };
  var BICON = {
    finishing: '<rect x="4" y="4" width="13" height="6" rx="2"/><path d="M17 7h3v5h-8v3"/><rect x="10.5" y="15" width="3" height="6" rx="1"/>',
    other: ICON.industrial
  };
  function bicon(f) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (BICON[f] || BICON.other) + '</svg>'; }
  var build = { news: [], companies: [], byId: {}, f: { region: '', focus: '', event: '', q: '' } };

  function renderBuild(doc) {
    if (!doc) { $('build-lede').textContent = 'Данные по строительным роботам пока не загружены.'; return; }
    build.news = (doc.news || []).slice(); build.companies = (doc.companies || []).slice();
    build.news.forEach(function (r, i) { if (!r.id) r.id = 'b' + i; build.byId[r.id] = r; });
    $('nav-build').textContent = build.news.length;
    var dates = build.news.map(function (r) { return r.date; }).filter(Boolean).sort();
    if (dates.length) $('build-period').textContent = 'Наша ниша · ' + ruDate(dates[0]) + ' — ' + ruDate(dates[dates.length - 1]);
    var fin = build.news.filter(function (r) { return r.focus === 'finishing'; }).length;
    var lede = $('build-lede'); lede.textContent = '';
    lede.append('За период найдено ', b(build.news.length + ' ' + plural(build.news.length, 'новость', 'новости', 'новостей')), ', из них ', b(String(fin)), ' про отделку: окраску, шпаклевание, шлифование. Под наблюдением ', b(build.companies.length + ' ' + plural(build.companies.length, 'компания', 'компании', 'компаний')), '.');

    var kp = $('build-kpis'); kp.textContent = '';
    BREG_ORDER.forEach(function (k) {
      var n = build.news.filter(function (r) { return r.region === k; }).length, c = build.companies.filter(function (r) { return r.region === k; }).length;
      if (!n && !c) return;
      var a = el('div', 'kpi'); var l = el('span', 'l'); var i = el('i'); i.style.background = BREG_COLOR[k]; l.append(i, BREG[k]);
      a.append(el('span', 'v', String(n)), l, el('span', 'd', c + ' ' + plural(c, 'компания', 'компании', 'компаний')));
      kp.append(a);
    });

    var ins = $('build-insights'); ins.textContent = '';
    (doc.insights || []).forEach(function (x) {
      var c = el('div', 'ins'); c.append(el('h3', null, x.title_ru || ''), el('p', null, x.text_ru || ''));
      if (x.so_what_ru) { var so = el('p', 'so'); so.append(b('Что это значит для нас'), x.so_what_ru); c.append(so); }
      var refs = el('div', 'ins-refs');
      (x.refs || []).forEach(function (id) { var r = build.byId[id]; if (!r) return; var bt = el('button', null, r.title_ru || r.company); bt.type = 'button'; bt.title = r.title_ru || ''; bt.addEventListener('click', function () { openBuildNews(r); }); refs.append(bt); });
      if (refs.childNodes.length) c.append(refs);
      ins.append(c);
    });
    if (!(doc.insights || []).length) ins.append(el('p', 'empty', 'Выводы появятся после первого обновления.'));
    $('build-ins-tag').textContent = doc.insights_period_ru || '';

    var chips = $('build-regions'); chips.textContent = '';
    [''].concat(BREG_ORDER.filter(function (k) { return build.news.some(function (r) { return r.region === k; }) || build.companies.some(function (r) { return r.region === k; }); })).forEach(function (k) {
      var bt = el('button', null, k ? BREG[k] : 'Все'); bt.type = 'button'; bt.setAttribute('aria-pressed', String(k === ''));
      bt.addEventListener('click', function () { build.f.region = k; chips.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === bt)); }); renderBuildLists(); });
      chips.append(bt);
    });
    fillSelect($('bf-focus'), FOCUS, function (k) { return build.news.some(function (r) { return r.focus === k; }) || build.companies.some(function (r) { return r.focus === k; }); });
    fillSelect($('bf-event'), BEV, function (k) { return build.news.some(function (r) { return r.event === k; }); });
    $('bf-focus').addEventListener('change', function (e) { build.f.focus = e.target.value; renderBuildLists(); });
    $('bf-event').addEventListener('change', function (e) { build.f.event = e.target.value; renderBuildLists(); });
    $('bf-q').addEventListener('input', debounce(function (e) { build.f.q = e.target.value; renderBuildLists(); }, 120));

    renderCompare();
    renderBuildHeat();
    var order = ['contractor', 'raas', 'mixed', 'sells', 'user', 'unknown'];
    renderHBars($('build-models'), order.map(function (k) { return { label: MODEL[k], n: build.companies.filter(function (r) { return (r.model || 'unknown') === k; }).length }; }).filter(function (r) { return r.n; }), 'var(--brand)');
    renderBuildLists();
  }

  function fillSelect(sel, dict, has) { Object.keys(dict).forEach(function (k) { if (!has(k)) return; var o = el('option', null, dict[k]); o.value = k; sel.append(o); }); }

  function buildMatch(r, isCo) {
    var f = build.f, q = f.q.trim().toLowerCase();
    if (f.region && r.region !== f.region) return false;
    if (f.focus && r.focus !== f.focus) return false;
    if (!isCo && f.event && r.event !== f.event) return false;
    if (q && [r.title_ru, r.summary_ru, r.company, r.name, r.name_local, r.country, r.products_ru, r.operations_ru, r.note_ru, r.why_ru].join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  }

  function renderBuildLists() {
    var news = build.news.filter(function (r) { return buildMatch(r, false); }).sort(byDateDesc);
    var box = $('build-news'); box.textContent = '';
    $('build-news-n').textContent = news.length === build.news.length ? String(news.length) : news.length + ' из ' + build.news.length;
    if (!news.length) box.append(el('p', 'empty', 'Под эти фильтры новостей нет.'));
    news.forEach(function (r) {
      var btn = el('button', 'row'); btn.type = 'button';
      var ic = el('span', 'ico' + (r.focus === 'finishing' ? ' ours' : '')); ic.innerHTML = bicon(r.focus);
      var mid = el('span'); mid.style.minWidth = '0'; mid.style.display = 'flex'; mid.style.flexDirection = 'column';
      var meta = el('span', 'row-m', [ruDate(r.date), r.country || BREG[r.region], r.company, FOCUS[r.focus]].filter(Boolean).join(' · ')); if (isNew(r)) meta.prepend(newTag());
      mid.append(el('span', 'row-t', r.title_ru || ''), meta);
      btn.append(ic, mid, el('span', 'pill ' + (imp(r) === 3 ? 'opp' : 'ev'), BEV[r.event] || 'Событие'));
      btn.addEventListener('click', function () { openBuildNews(r); });
      box.append(btn);
    });

    var cos = build.companies.filter(function (r) { return buildMatch(r, true); });
    var cb = $('build-companies'); cb.textContent = '';
    $('build-co-n').textContent = cos.length === build.companies.length ? String(cos.length) : cos.length + ' из ' + build.companies.length;
    var contacts = cos.filter(function (r) { return r.watch === 'contact'; });
    var g0 = el('div', 'co-group'); var h0 = el('div', 'co-h'); var d0 = el('i'); d0.style.background = 'var(--opp)'; h0.append(d0, WATCH.contact, el('span', 'n', String(contacts.length)));
    g0.append(h0);
    if (contacts.length) { var l0 = el('div', 'rows'); contacts.forEach(function (r) { l0.append(coRow(r)); }); g0.append(l0); }
    else if (!build.f.region && !build.f.focus && !build.f.q) g0.append(el('p', 'co-empty', 'Здесь будут компании, с которыми вы уже работаете или ведёте переговоры. Список пока не передан.'));
    if (contacts.length || (!build.f.region && !build.f.focus && !build.f.q)) cb.append(g0);
    BREG_ORDER.forEach(function (k) {
      var rows = cos.filter(function (r) { return r.watch !== 'contact' && r.region === k; });
      if (!rows.length) return;
      rows.sort(function (a, c) { return (a.focus === 'finishing' ? 0 : 1) - (c.focus === 'finishing' ? 0 : 1) || String(a.name).localeCompare(String(c.name)); });
      var g = el('div', 'co-group'); var h = el('div', 'co-h'); var d = el('i'); d.style.background = BREG_COLOR[k]; h.append(d, BREG[k], el('span', 'n', String(rows.length)));
      var list = el('div', 'rows'); rows.forEach(function (r) { list.append(coRow(r)); });
      g.append(h, list); cb.append(g);
    });
    if (!cos.length) cb.append(el('p', 'empty', 'Под эти фильтры компаний нет.'));
  }

  function coRow(r) {
    var btn = el('button', 'row co'); btn.type = 'button';
    var mid = el('span'); mid.style.minWidth = '0'; mid.style.display = 'flex'; mid.style.flexDirection = 'column';
    mid.append(el('span', 'row-t', r.name || ''), el('span', 'row-m', [r.country, FOCUS[r.focus], r.operations_ru].filter(Boolean).join(' · ')));
    var m = r.model || 'unknown';
    btn.append(mid, el('span', 'pill ' + (m === 'contractor' || m === 'raas' ? 'opp' : 'ev'), MODEL[m] || MODEL.unknown));
    btn.addEventListener('click', function () { openBuildCompany(r); });
    return btn;
  }

  function renderCompare() {
    var box = $('build-compare'); if (!box) return; box.textContent = '';
    var rows = build.companies.filter(function (c) { return c.focus === 'finishing'; });
    rows.sort(function (a, c) { return (!!c.speed_ru - !!a.speed_ru) || (!!c.ru_presence_ru - !!a.ru_presence_ru) || (BREG_ORDER.indexOf(a.region) - BREG_ORDER.indexOf(c.region)) || String(a.name).localeCompare(String(c.name)); });
    $('build-cmp-n').textContent = rows.length + ' ' + plural(rows.length, 'компания', 'компании', 'компаний');
    var t = el('table', 'cmp'); var hr = t.createTHead().insertRow();
    ['Компания', 'Что делает робот', 'Заявленная скорость', 'Как зарабатывает', 'В России'].forEach(function (h) { hr.append(el('th', null, h)); });
    var tb = t.createTBody();
    rows.forEach(function (c) {
      var tr = tb.insertRow(); tr.tabIndex = 0; tr.setAttribute('role', 'button');
      var c1 = tr.insertCell(); c1.append(el('span', 'cmp-n', c.name || ''), el('span', 'cmp-c', c.country || BREG[c.region] || ''));
      tr.insertCell().textContent = c.operations_ru || '';
      var sp = tr.insertCell(); sp.textContent = c.speed_ru || 'нет данных'; sp.className = c.speed_ru ? 'speed' : 'none';
      tr.insertCell().textContent = MODEL[c.model || 'unknown'];
      var pr = tr.insertCell(); pr.textContent = c.ru_presence_ru || 'нет данных'; if (!c.ru_presence_ru) pr.className = 'none';
      tr.addEventListener('click', function () { openBuildCompany(c); });
      tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openBuildCompany(c); } });
    });
    box.append(t);
  }

  function renderBuildHeat() {
    var box = $('build-heat'); box.textContent = '';
    var regs = BREG_ORDER.filter(function (k) { return build.news.some(function (r) { return r.region === k; }); });
    var foc = Object.keys(FOCUS).filter(function (k) { return build.news.some(function (r) { return r.focus === k; }); });
    if (!regs.length) { box.append(el('p', 'empty', 'Данных пока нет.')); return; }
    var max = 1, m = {};
    regs.forEach(function (rg) { foc.forEach(function (c) { var n = build.news.filter(function (r) { return r.region === rg && r.focus === c; }).length; m[rg + c] = n; if (n > max) max = n; }); });
    var t = el('table', 'heat'); var hr = t.createTHead().insertRow(); hr.append(el('th'));
    regs.forEach(function (rg) { hr.append(el('th', null, BREG[rg])); });
    var tb = t.createTBody();
    foc.forEach(function (c) {
      var tr = tb.insertRow(); tr.append(el('th', null, FOCUS[c]));
      regs.forEach(function (rg) {
        var n = m[rg + c], td = tr.insertCell(), pct = n ? Math.round(14 + 72 * n / max) : 0;
        td.textContent = n ? String(n) : '·';
        td.style.background = n ? 'color-mix(in srgb, var(--heat) ' + pct + '%, transparent)' : 'var(--surface-2)';
        td.style.color = n ? '#fff' : 'var(--muted)';
        td.title = BREG[rg] + ', ' + FOCUS[c].toLowerCase() + ': ' + n;
      });
    });
    box.append(t);
  }

  function showDrawer(fill) {
    lastFocus = document.activeElement;
    var body = $('drawer-body'); body.textContent = ''; fill(body);
    $('drawer').hidden = false; $('drawer-bg').hidden = false; document.body.style.overflow = 'hidden'; $('drawer-x').focus();
  }
  function srcBtn(body, u, text) { var url = safeUrl(u); if (!url) return; var a = el('a', 'btn', text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; body.append(a); }
  function grid(body, pairs) { var dl = el('dl', 'd-grid'); pairs.forEach(function (p) { if (!p[1]) return; dl.append(el('dt', null, p[0]), el('dd', null, p[1])); }); body.append(dl); }

  function openBuildNews(r) {
    showDrawer(function (body) {
      var meta = el('div', 'd-meta'); var ic = el('span', 'ico' + (r.focus === 'finishing' ? ' ours' : '')); ic.innerHTML = bicon(r.focus);
      meta.append(ic, el('span', null, [FOCUS[r.focus], r.country || BREG[r.region], ruDate(r.date) + (r.date_approx ? ' (примерно)' : '')].filter(Boolean).join(' · ')));
      body.append(meta, el('h2', 'd-title', r.title_ru || ''), el('p', 'd-sum', r.summary_ru || ''));
      if (r.why_ru) { var w = el('div', 'd-why'); w.append(b('Почему это важно для нас'), el('span', null, r.why_ru)); body.append(w); }
      if (r.region !== 'ru' && (r.ru_note || r.ru_status)) {
        var key = r.ru_status === 'уже в РФ' ? 'есть' : r.ru_status; var st = RU[key] || RU['неясно'];
        var box = el('div', 'd-ru ' + st.cls); box.append(b(st.label), el('span', null, r.ru_note || '')); body.append(box);
      }
      grid(body, [['Компания', r.company], ['Событие', BEV[r.event]], ['Источник', (BSRC[r.source_type] ? BSRC[r.source_type] + ' · ' : '') + (r.source_name || '')], ['Важность', ['', 'фоновая', 'заметная', 'крупная'][imp(r)]]]);
      srcBtn(body, r.url, 'Открыть источник ↗');
      addShare(body, r);
    });
  }
  function openBuildCompany(r) {
    showDrawer(function (body) {
      var meta = el('div', 'd-meta'); var ic = el('span', 'ico' + (r.focus === 'finishing' ? ' ours' : '')); ic.innerHTML = bicon(r.focus);
      meta.append(ic, el('span', null, [r.country || BREG[r.region], FOCUS[r.focus], WATCH[r.watch] || WATCH.known].filter(Boolean).join(' · ')));
      body.append(meta, el('h2', 'd-title', r.name + (r.name_local ? ' · ' + r.name_local : '')), el('p', 'd-sum', r.note_ru || ''));
      grid(body, [['Что делает робот', r.operations_ru], ['Продукты', r.products_ru], ['Заявленная скорость', r.speed_ru], ['Как зарабатывает', MODEL[r.model || 'unknown']], ['В России', r.ru_presence_ru], ['Стадия', r.stage_ru]]);
      var related = build.news.filter(function (n) { return n.company && r.name && (n.company.toLowerCase().indexOf(r.name.toLowerCase()) >= 0 || r.name.toLowerCase().indexOf(n.company.toLowerCase()) >= 0); }).sort(byDateDesc);
      if (related.length) {
        body.append(el('h3', null, 'Новости компании'));
        var list = el('div', 'rows'); list.style.marginBottom = '22px';
        related.forEach(function (n) { var bt = el('button', 'row co'); bt.type = 'button'; var mid = el('span'); mid.style.minWidth = '0'; mid.style.display = 'flex'; mid.style.flexDirection = 'column'; mid.append(el('span', 'row-t', n.title_ru || ''), el('span', 'row-m', ruDate(n.date))); bt.append(mid, el('span', 'pill ev', BEV[n.event] || '')); bt.addEventListener('click', function () { openBuildNews(n); }); list.append(bt); });
        body.append(list);
      }
      srcBtn(body, r.url, 'Сайт или источник ↗');
    });
  }

  /* ---------- Drawer ---------- */
  var lastFocus = null;
  function openDrawer(r) {
    lastFocus = document.activeElement;
    var body = $('drawer-body'); body.textContent = '';
    var meta = el('div', 'd-meta'); var ic = el('span', 'ico'); ic.innerHTML = icon(r.category);
    meta.append(ic, el('span', null, [CAT[r.category], r.country || REGION[r.region], ruDate(r.date) + (r.date_approx ? ' (примерно)' : '')].filter(Boolean).join(' · ')));
    body.append(meta, el('h2', 'd-title', r.title_ru || ''), el('p', 'd-sum', r.summary_ru || ''));
    var st = isForeign(r) ? ru(r) : RU['есть'];
    var box = el('div', 'd-ru ' + st.cls); box.append(b(isForeign(r) ? st.label : 'Уже в России'), el('span', null, r.ru_note || ''));
    body.append(box);
    var dl = el('dl', 'd-grid');
    [['Компания', r.company], ['Событие', EV[r.event]], ['Источник', (SRC[r.source_type] ? SRC[r.source_type] + ' · ' : '') + (r.source_name || '')], ['Важность', ['', 'фоновая', 'заметная', 'крупная'][imp(r)]], ['Безумная идея', r.wild ? 'да' : '']]
      .forEach(function (p) { if (!p[1]) return; dl.append(el('dt', null, p[0]), el('dd', null, p[1])); });
    body.append(dl);
    var url = safeUrl(r.url);
    if (url) { var a = el('a', 'btn', 'Открыть источник ↗'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; body.append(a); }
    addShare(body, r);
    $('drawer').hidden = false; $('drawer-bg').hidden = false;
    document.body.style.overflow = 'hidden';
    $('drawer-x').focus();
  }
  function closeDrawer() {
    $('drawer').hidden = true; $('drawer-bg').hidden = true; document.body.style.overflow = ''; setItemHash(null);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $('drawer-x').addEventListener('click', closeDrawer);
  $('drawer-bg').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('drawer').hidden) closeDrawer(); });

  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
})();
