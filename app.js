/* Wazifa UI. All user text is inserted with textContent, never innerHTML. */
(function () {
  'use strict';
  const L = window.WazifaLogic, I18N = window.WAZIFA_I18N;
  const KEY = 'wazifa.v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const params = new URLSearchParams(location.search);
  const today = () => (L.parse(params.get('today')) ? params.get('today') : L.iso(new Date()));

  const state = { apps: [], settings: { lang: 'ar', theme: 'auto', followDays: 7, goal: 5, view: 'board', sort: 'recent', hideClosed: false }, tab: 'pipeline', q: { text: '', priority: 'all' }, modal: null, lastDeleted: null };

  function load() {
    try {
      const raw = localStorage.getItem(KEY); if (!raw) return;
      const d = JSON.parse(raw);
      if (d && Array.isArray(d.apps)) state.apps = d.apps.map((a) => { try { return L.makeApp(a, today()); } catch (e) { return null; } }).filter(Boolean);
      if (d && d.settings) Object.assign(state.settings, d.settings);
    } catch (e) { /* corrupted storage: start clean */ }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ apps: state.apps, settings: state.settings })); } catch (e) { toast('Storage full or blocked'); } }

  const lang = () => state.settings.lang;
  function t(k) { const v = I18N[lang()][k]; return v === undefined ? k : v; }
  function tf(k, ...a) { const v = I18N[lang()][k]; return typeof v === 'function' ? v(...a) : String(v); }
  const locale = () => (lang() === 'ar' ? 'ar-EG' : 'en-GB');
  const num = (n) => Number(n).toLocaleString(locale());
  function fmtDate(s) { const d = L.parse(s); return d ? d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : ''; }
  function fmtDateFull(s) { const d = L.parse(s); return d ? d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return el;
  }

  const ICONS = {
    pipeline: '<path d="M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v12h-4z"/>',
    follow: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    insights: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '22'); svg.setAttribute('height', '22'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ic');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = ICONS[name]; // static markup defined above, no user data
    return svg;
  }

  function applyChrome() {
    const s = state.settings;
    document.documentElement.lang = s.lang; document.documentElement.dir = s.lang === 'ar' ? 'rtl' : 'ltr';
    const dark = s.theme === 'dark' || (s.theme === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('#langBtn').textContent = s.lang === 'ar' ? 'EN' : 'ع';
    $('#langBtn').setAttribute('aria-label', s.lang === 'ar' ? 'Switch to English' : 'التحويل إلى العربية');
    $('#appname').textContent = t('app'); $('#tagline').textContent = t('tagline');
    $('.skip').textContent = t('skip'); $('#fabLabel').textContent = t('add'); $('#fab').setAttribute('aria-label', t('add'));
    $('#foot').textContent = t('footer');
    document.title = (s.lang === 'ar' ? 'وظيفة · Wazifa' : 'Wazifa · وظيفة') + ' — ' + t('tagline');
    const tabs = $('#tabs'); tabs.textContent = '';
    ['pipeline', 'follow', 'insights', 'settings'].forEach((id) => {
      const od = L.followUps(state.apps, today()).overdue.length;
      tabs.append(h('button', { role: 'tab', id: 'tab-' + id, 'aria-selected': String(state.tab === id), class: 'tab' + (state.tab === id ? ' on' : ''), onclick: () => { state.tab = id; render(); } },
        icon(id), h('span', null, t('tab_' + id)), id === 'follow' && od ? h('i', { class: 'dot', text: num(od) }) : null));
    });
    const od = L.followUps(state.apps, today()).overdue.length, b = $('#badge');
    b.hidden = !od; b.textContent = od ? tf('overdue_badge', num(od)) : ''; b.onclick = () => { state.tab = 'follow'; render(); };
  }

  function toast(msg, action) {
    const el = $('#toast'); el.textContent = ''; el.hidden = false; el.append(h('span', { text: msg }));
    if (action) el.append(h('button', { class: 'linkbtn', text: action.label, onclick: () => { action.fn(); el.hidden = true; } }));
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, action ? 6000 : 2600);
  }

  /* ---------- shared bits ---------- */
  function stageName(s) { return t('stage_' + s); }
  function nextStage(s) { const flow = ['wishlist', 'applied', 'screening', 'interview', 'offer', 'accepted']; const i = flow.indexOf(s); return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null; }
  function fuChip(a) {
    const b = L.bucket(a, today()); if (b === 'none') return null;
    const d = L.diffDays(today(), a.followUp);
    const label = b === 'overdue' ? tf('days_late', num(-d)) : b === 'today' ? t('due_today') : fmtDate(a.followUp);
    return h('span', { class: 'chip fu-' + b, title: t('follow_up') + ': ' + fmtDateFull(a.followUp) }, h('span', { 'aria-hidden': 'true', text: '◷ ' }), label);
  }
  function ivChip(a) {
    if (!a.interviewOn || L.CLOSED.includes(a.stage)) return null; const d = L.diffDays(today(), a.interviewOn); if (d < 0) return null;
    return h('span', { class: 'chip iv', title: t('interview_on') + ': ' + fmtDateFull(a.interviewOn) }, h('span', { 'aria-hidden': 'true', text: '★ ' }), d === 0 ? t('due_today') : fmtDate(a.interviewOn));
  }
  function prio(a) { return h('span', { class: 'prio p' + a.priority, title: t('p' + a.priority), 'aria-label': t('p' + a.priority) }, '★'.repeat(a.priority)); }
  function commit(next, msg) {
    state.apps = state.apps.map((a) => (a.id === next.id ? next : a)); save(); render(); if (msg) toast(msg);
  }
  function moveApp(id, stage) {
    const a = state.apps.find((x) => x.id === id); if (!a || a.stage === stage) return;
    commit(L.moveStage(a, stage, today(), state.settings), tf('stage_changed', stageName(stage)));
  }

  /* ---------- pipeline ---------- */
  function card(a) {
    const nx = nextStage(a.stage);
    const el = h('article', { class: 'card st-' + a.stage, draggable: 'true', 'data-id': a.id, tabindex: '0', role: 'button', 'aria-label': a.company + ' — ' + a.role,
      onclick: (e) => { if (!e.target.closest('button')) openEditor(a.id); },
      onkeydown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); openEditor(a.id); } },
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', a.id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('drag'); },
      ondragend: () => el.classList.remove('drag') },
      h('div', { class: 'card-top' }, h('strong', { class: 'co', dir: 'auto', text: a.company }), prio(a)),
      h('div', { class: 'role', dir: 'auto', text: a.role }),
      h('div', { class: 'meta' }, a.location ? h('span', { class: 'loc', dir: 'auto', text: a.location }) : null, ivChip(a), fuChip(a)),
      nx ? h('button', { class: 'adv', onclick: () => moveApp(a.id, nx), 'aria-label': t('next_stage') + ': ' + stageName(nx) }, h('span', { 'aria-hidden': 'true', text: state.settings.lang === 'ar' ? '←' : '→' }), ' ' + stageName(nx)) : null);
    return el;
  }
  function visibleApps() {
    const f = L.filterApps(state.apps, { text: state.q.text, priority: state.q.priority, hideClosed: state.settings.hideClosed });
    return L.sortApps(f, state.settings.sort);
  }
  function toolbar() {
    const s = state.settings;
    const search = h('input', { type: 'search', id: 'q', class: 'search', placeholder: t('search'), 'aria-label': t('search'), value: state.q.text,
      oninput: (e) => { state.q.text = e.target.value; renderBody(); } });
    const pr = h('select', { id: 'qp', 'aria-label': t('priority'), onchange: (e) => { state.q.priority = e.target.value; renderBody(); } },
      h('option', { value: 'all', text: t('priority') + ': ' + t('all') }), [3, 2, 1].map((p) => h('option', { value: String(p), selected: String(state.q.priority) === String(p), text: '★'.repeat(p) + ' ' + t('p' + p) })));
    const so = h('select', { id: 'qs', 'aria-label': t('sort'), onchange: (e) => { s.sort = e.target.value; save(); renderBody(); } },
      ['recent', 'company', 'priority', 'followup'].map((k) => h('option', { value: k, selected: s.sort === k, text: t('sort') + ': ' + t('sort_' + k) })));
    const vt = h('div', { class: 'seg', role: 'group' }, ['board', 'list'].map((v) => h('button', { id: 'view-' + v, class: s.view === v ? 'on' : '', 'aria-pressed': String(s.view === v), onclick: () => { s.view = v; save(); render(); }, text: t(v) })));
    const hc = h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'hideClosed', checked: s.hideClosed, onchange: (e) => { s.hideClosed = e.target.checked; save(); renderBody(); } }), ' ' + t('hide_closed'));
    return h('div', { class: 'toolbar' }, search, h('div', { class: 'tb-row' }, pr, so, vt, hc));
  }
  function board(apps) {
    const wrap = h('div', { class: 'board', id: 'board' });
    const stages = L.STAGES.filter((s) => !(state.settings.hideClosed && L.CLOSED.includes(s)));
    stages.forEach((s) => {
      const items = apps.filter((a) => a.stage === s);
      const col = h('section', { class: 'col st-' + s, 'data-stage': s, 'aria-label': stageName(s),
        ondragover: (e) => { e.preventDefault(); col.classList.add('over'); }, ondragleave: () => col.classList.remove('over'),
        ondrop: (e) => { e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); if (id) moveApp(id, s); } },
        h('header', null, h('span', { class: 'swatch' }), h('h3', { text: stageName(s) }), h('b', { class: 'count', text: num(items.length) })),
        h('div', { class: 'stack' }, items.length ? items.map(card) : h('p', { class: 'empty-col', text: t('empty_col') })));
      wrap.append(col);
    });
    const nav = h('div', { class: 'stagenav', id: 'stagenav' }, stages.map((s) => h('button', { 'data-stage': s, class: 'sn st-' + s, onclick: () => { const c = wrap.querySelector('.col[data-stage="' + s + '"]'); if (c) c.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } },
      h('span', { class: 'swatch' }), stageName(s), ' ', h('b', { text: num(apps.filter((a) => a.stage === s).length) }))));
    return h('div', null, nav, wrap, h('p', { class: 'hint', text: t('drag_hint') }));
  }
  function list(apps) {
    return h('div', { class: 'rows', id: 'rows' }, apps.map((a) => h('article', { class: 'row st-' + a.stage, 'data-id': a.id },
      h('button', { class: 'row-main', onclick: () => openEditor(a.id) }, h('strong', { dir: 'auto', text: a.company }), h('span', { class: 'role', dir: 'auto', text: a.role }), h('span', { class: 'meta' }, prio(a), fuChip(a))),
      h('select', { class: 'stage-sel', 'aria-label': t('move_to') + ' · ' + a.company, onchange: (e) => moveApp(a.id, e.target.value) },
        L.STAGES.map((s) => h('option', { value: s, selected: s === a.stage, text: stageName(s) }))))));
  }
  function empty() {
    return h('div', { class: 'empty' }, h('img', { src: 'assets/logo.svg', alt: '', width: 72, height: 72 }), h('h2', { text: t('no_apps') }), h('p', { text: t('no_apps_hint') }),
      h('div', { class: 'btn-row' }, h('button', { class: 'primary', id: 'emptyAdd', onclick: () => openEditor(null), text: t('add') }), h('button', { id: 'loadDemo', onclick: loadDemo, text: t('load_demo') })));
  }
  function renderBody() {
    const host = $('#body'); if (!host) return;
    host.textContent = '';
    const apps = visibleApps();
    if (!apps.length) host.append(h('p', { class: 'noresult', text: t('no_results') }));
    else host.append(state.settings.view === 'board' ? board(apps) : list(apps));
  }
  function pipeline(main) {
    if (!state.apps.length) { main.append(empty()); return; }
    main.append(toolbar(), h('div', { id: 'body' })); renderBody();
  }

  /* ---------- follow-ups ---------- */
  function followView(main) {
    const fu = L.followUps(state.apps, today());
    const ivs = L.upcomingInterviews(state.apps, today());
    const total = fu.overdue.length + fu.today.length + fu.week.length + fu.later.length + ivs.length;
    if (!total) { main.append(h('div', { class: 'empty' }, h('div', { class: 'big', 'aria-hidden': 'true', text: '✓' }), h('h2', { text: t('fu_none') }))); return; }
    [['overdue', 'fu_overdue'], ['today', 'fu_today'], ['week', 'fu_week'], ['later', 'fu_later']].forEach(([k, label]) => {
      if (!fu[k].length) return;
      main.append(h('section', { class: 'fu-group g-' + k, 'data-group': k }, h('h2', null, t(label), ' ', h('b', { class: 'count', text: num(fu[k].length) })),
        fu[k].map((a) => h('article', { class: 'fu-item st-' + a.stage, 'data-id': a.id },
          h('button', { class: 'fu-main', onclick: () => openEditor(a.id) }, h('strong', { dir: 'auto', text: a.company }), h('span', { class: 'role', dir: 'auto', text: a.role }), h('span', { class: 'meta' }, h('span', { class: 'stg', text: stageName(a.stage) }), fuChip(a))),
          h('div', { class: 'fu-actions' },
            h('button', { class: 'ok', 'data-act': 'done', onclick: () => { commit(L.markFollowedUp(a, today(), 0, t('fu_note')), t('fu_logged')); } }, '✓ ' + t('fu_done')),
            h('button', { 'data-act': 's3', onclick: () => commit(L.snooze(a, today(), 3)), text: t('fu_snooze3') }),
            h('button', { 'data-act': 's7', onclick: () => commit(L.snooze(a, today(), 7)), text: t('fu_snooze7') }))))));
    });
    if (ivs.length) main.append(h('section', { class: 'fu-group g-iv', id: 'ivGroup' }, h('h2', null, t('fu_interviews'), ' ', h('b', { class: 'count', text: num(ivs.length) })),
      ivs.map((a) => h('article', { class: 'fu-item st-' + a.stage, 'data-id': a.id }, h('button', { class: 'fu-main', onclick: () => openEditor(a.id) }, h('strong', { dir: 'auto', text: a.company }), h('span', { class: 'role', dir: 'auto', text: a.role }), h('span', { class: 'meta' }, ivChip(a)))))));
  }

  /* ---------- insights ---------- */
  function insights(main) {
    const st = L.stats(state.apps, today(), Number(state.settings.goal) || 0);
    const kpi = (label, val, id) => h('div', { class: 'kpi' }, h('b', { id, text: val }), h('span', { text: label }));
    main.append(h('div', { class: 'kpis' }, kpi(t('ins_total'), num(st.total), 'k-total'), kpi(t('ins_active'), num(st.active), 'k-active'), kpi(t('ins_rate'), num(st.responseRate) + '%', 'k-rate'),
      kpi(t('ins_avg'), st.avgDaysToResponse == null ? t('na') : num(st.avgDaysToResponse) + ' ' + t('days_unit'), 'k-avg')));
    // goal
    main.append(h('section', { class: 'panel' }, h('h2', { text: t('ins_goal') }),
      st.goal ? h('div', null, h('div', { class: 'bar' }, h('i', { style: 'width:' + st.goalPct + '%' })), h('p', { class: 'sub', id: 'goalText', text: tf('goal_progress', num(st.thisWeek), num(st.goal)) })) : h('p', { class: 'sub', text: t('no_goal') })));
    // funnel
    const max = Math.max(1, ...L.STAGES.map((s) => st.byStage[s]));
    main.append(h('section', { class: 'panel' }, h('h2', { text: t('ins_funnel') }), h('div', { class: 'funnel', id: 'funnel' }, L.STAGES.map((s) =>
      h('div', { class: 'f-row st-' + s }, h('span', { class: 'f-label', text: stageName(s) }), h('div', { class: 'f-track' }, h('i', { style: 'width:' + (st.byStage[s] / max) * 100 + '%' })), h('b', { text: num(st.byStage[s]) }))))));
    // weekly svg chart
    const wk = lang() === 'ar' ? st.weeks.slice().reverse() : st.weeks; const wmax = Math.max(1, ...st.weeks.map((w) => w.count)), W = 320, H = 130, bw = 26, gap = (W - bw * st.weeks.length) / (st.weeks.length + 1);
    const svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 22}`); svg.setAttribute('role', 'img'); svg.setAttribute('id', 'weekly');
    svg.setAttribute('aria-label', t('ins_weekly') + ': ' + st.weeks.map((w) => w.count).join(', '));
    wk.forEach((w, i) => {
      const bh = Math.round((w.count / wmax) * (H - 22)), x = gap + i * (bw + gap), y = H - bh;
      const r = document.createElementNS(svgNS, 'rect'); r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', bw); r.setAttribute('height', Math.max(bh, 2)); r.setAttribute('rx', 5);
      r.setAttribute('class', w === st.weeks[st.weeks.length - 1] ? 'bar-now' : 'bar-past'); svg.append(r);
      const c = document.createElementNS(svgNS, 'text'); c.setAttribute('x', x + bw / 2); c.setAttribute('y', y - 5); c.setAttribute('text-anchor', 'middle'); c.setAttribute('class', 'bar-n'); c.textContent = w.count ? num(w.count) : ''; svg.append(c);
      const d = document.createElementNS(svgNS, 'text'); d.setAttribute('x', x + bw / 2); d.setAttribute('y', H + 16); d.setAttribute('text-anchor', 'middle'); d.setAttribute('class', 'bar-d'); d.textContent = fmtDate(w.start); svg.append(d);
    });
    main.append(h('section', { class: 'panel' }, h('h2', { text: t('ins_weekly') }), svg));
  }

  /* ---------- settings ---------- */
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type })); const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function settingsView(main) {
    const s = state.settings;
    const seg = (id, opts, cur, fn) => h('div', { class: 'seg', role: 'group', id }, opts.map(([v, l]) => h('button', { 'data-v': v, class: cur === v ? 'on' : '', 'aria-pressed': String(cur === v), onclick: () => fn(v), text: l })));
    main.append(h('section', { class: 'panel' },
      h('div', { class: 'set' }, h('span', { text: t('set_lang') }), seg('setLang', [['ar', 'العربية'], ['en', 'English']], s.lang, (v) => { s.lang = v; save(); render(); })),
      h('div', { class: 'set' }, h('span', { text: t('set_theme') }), seg('setTheme', [['auto', t('theme_auto')], ['light', t('theme_light')], ['dark', t('theme_dark')]], s.theme, (v) => { s.theme = v; save(); render(); })),
      h('label', { class: 'set' }, h('span', { text: t('set_follow') }), h('input', { type: 'number', id: 'setFollow', min: 1, max: 60, value: s.followDays, onchange: (e) => { s.followDays = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 7)); save(); } })),
      h('label', { class: 'set' }, h('span', { text: t('set_goal') }), h('input', { type: 'number', id: 'setGoal', min: 0, max: 100, value: s.goal, onchange: (e) => { s.goal = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)); save(); } }))));
    const file = h('input', { type: 'file', id: 'importFile', accept: 'application/json,.json', hidden: true, onchange: (e) => {
      const f = e.target.files[0]; if (!f) return; const r = new FileReader();
      r.onload = () => { try { const res = L.parseImport(String(r.result), today()); state.apps = L.mergeApps(state.apps, res.apps); save(); render(); toast(tf('import_ok', num(res.apps.length), res.skipped ? num(res.skipped) : 0)); } catch (err) { toast(t('import_bad')); } };
      r.readAsText(f); e.target.value = ''; } });
    main.append(h('section', { class: 'panel' }, h('h2', { text: t('data') }), h('p', { class: 'sub', text: t('data_note') }),
      h('div', { class: 'btn-col' },
        h('button', { id: 'expJson', onclick: () => download('wazifa-backup-' + today() + '.json', JSON.stringify({ app: 'wazifa', version: 1, exportedAt: today(), settings: state.settings, apps: state.apps }, null, 2), 'application/json'), text: t('export_json') }),
        h('button', { id: 'expCsv', onclick: () => download('wazifa-' + today() + '.csv', L.toCSV(state.apps), 'text/csv;charset=utf-8'), text: t('export_csv') }),
        h('button', { id: 'expIcs', onclick: () => download('wazifa-followups.ics', L.toICS(state.apps, t('follow_up'), t('ev_interview')), 'text/calendar;charset=utf-8'), text: t('export_ics') }),
        h('button', { id: 'impBtn', onclick: () => file.click(), text: t('import') }), file,
        h('button', { id: 'printBtn', onclick: () => window.print(), text: t('print') }),
        h('button', { id: 'loadDemo2', onclick: loadDemo, text: t('load_demo') }),
        h('button', { class: 'danger', id: 'wipe', onclick: () => { if (confirm(t('wipe_confirm'))) { state.apps = []; save(); render(); toast(t('wiped')); } }, text: t('wipe') }))));
  }

  /* ---------- editor ---------- */
  function openEditor(id) {
    const existing = id ? state.apps.find((a) => a.id === id) : null;
    state.opener = document.activeElement;
    state.modal = { isNew: !existing, draft: existing ? JSON.parse(JSON.stringify(existing)) : { stage: 'wishlist', priority: 2, notes: [], tasks: [], history: [] } };
    renderModal(); const f = $('#f-company'); if (f && !existing) f.focus();
  }
  function closeModal() { state.modal = null; $('#modalRoot').textContent = ''; document.body.classList.remove('lock'); const o = state.opener; state.opener = null; if (o && o.isConnected && o.focus) o.focus(); }
  function syncDraft() {
    const m = state.modal; if (!m) return; const d = m.draft, v = (i) => { const el = $('#f-' + i); return el ? el.value : d[i]; };
    ['company', 'role', 'location', 'url', 'salary', 'source', 'contactName', 'contactEmail'].forEach((k) => { d[k] = v(k); });
    d.appliedOn = v('appliedOn') || null; d.interviewOn = v('interviewOn') || null; d.followUp = v('followUp') || null; d.priority = Number(v('priority')) || 2;
  }
  function renderModal() {
    const m = state.modal; if (!m) return; const d = m.draft; const root = $('#modalRoot'); root.textContent = ''; document.body.classList.add('lock');
    const field = (key, label, attrs) => h('label', { class: 'fld' }, h('span', { text: label }), h('input', Object.assign({ id: 'f-' + key, value: d[key] || '', dir: 'auto' }, attrs || {})));
    const err = h('p', { class: 'err', id: 'formErr', role: 'alert', hidden: true, text: t('required') });
    const form = h('form', { id: 'appForm', novalidate: true, onsubmit: (e) => { e.preventDefault(); saveEditor(); } },
      h('div', { class: 'grid2' }, field('company', t('company'), { required: true, maxlength: 80, autocomplete: 'off' }), field('role', t('role'), { required: true, maxlength: 100, autocomplete: 'off' })),
      h('div', { class: 'stage-pick', id: 'stagePick', role: 'group', 'aria-label': t('stage') }, L.STAGES.map((s) => h('button', { type: 'button', 'data-stage': s, class: 'sp st-' + s + (d.stage === s ? ' on' : ''), 'aria-pressed': String(d.stage === s),
        onclick: () => { syncDraft(); if (m.isNew) d.stage = s; else m.draft = L.moveStage(d, s, today(), state.settings); renderModal(); }, text: stageName(s) }))),
      h('div', { class: 'grid2' }, field('location', t('location'), { maxlength: 80 }), field('salary', t('salary'), { maxlength: 60 })),
      field('url', t('url'), { type: 'text', inputmode: 'url', dir: 'ltr', maxlength: 500, placeholder: 'https://…' }),
      h('div', { class: 'grid2' }, field('source', t('source'), { maxlength: 60 }),
        h('label', { class: 'fld' }, h('span', { text: t('priority') }), h('select', { id: 'f-priority' }, [1, 2, 3].map((p) => h('option', { value: String(p), selected: d.priority === p, text: '★'.repeat(p) + ' ' + t('p' + p) }))))),
      h('div', { class: 'grid2' }, field('appliedOn', t('applied_on'), { type: 'date' }), field('interviewOn', t('interview_on'), { type: 'date' })),
      h('div', { class: 'grid2' }, field('followUp', t('follow_up'), { type: 'date', disabled: L.CLOSED.includes(d.stage) })),
      h('div', { class: 'grid2' }, field('contactName', t('contact'), { maxlength: 80 }), field('contactEmail', t('contact_email'), { type: 'email', dir: 'ltr', maxlength: 120 })),
      err);
    const extras = [];
    if (!m.isNew) {
      const noteIn = h('input', { id: 'noteIn', placeholder: t('add_note'), maxlength: 2000, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addNote(); } } });
      const addNote = () => { const v = noteIn.value.trim(); if (!v) return; syncDraft(); d.notes.unshift({ id: L.uid(), at: today(), text: v.slice(0, 2000) }); renderModal(); const n = $('#noteIn'); if (n) n.focus(); };
      const taskIn = h('input', { id: 'taskIn', placeholder: t('add_task'), maxlength: 200, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addTask(); } } });
      const addTask = () => { const v = taskIn.value.trim(); if (!v) return; syncDraft(); d.tasks.push({ id: L.uid(), text: v.slice(0, 200), done: false }); renderModal(); const n = $('#taskIn'); if (n) n.focus(); };
      extras.push(
        h('section', { class: 'sub-sec' }, h('h3', { text: t('checklist') }), h('ul', { class: 'tasks', id: 'taskList' }, d.tasks.map((k) => h('li', null,
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: k.done, onchange: (e) => { k.done = e.target.checked; renderTasksOnly(); } }), h('span', { class: k.done ? 'done' : '', dir: 'auto', text: ' ' + k.text })),
          h('button', { type: 'button', class: 'x', 'aria-label': t('delete'), onclick: () => { syncDraft(); d.tasks = d.tasks.filter((z) => z.id !== k.id); renderModal(); }, text: '×' })))),
          h('div', { class: 'add-line' }, taskIn, h('button', { type: 'button', id: 'taskAdd', onclick: addTask, text: t('add_note_btn') }))),
        h('section', { class: 'sub-sec' }, h('h3', { text: t('notes') }), h('div', { class: 'add-line' }, noteIn, h('button', { type: 'button', id: 'noteAdd', onclick: addNote, text: t('add_note_btn') })),
          h('ul', { class: 'notes', id: 'noteList' }, d.notes.map((n) => h('li', null, h('time', { text: fmtDateFull(n.at) }), h('p', { dir: 'auto', text: n.text }), h('button', { type: 'button', class: 'x', 'aria-label': t('delete'), onclick: () => { syncDraft(); d.notes = d.notes.filter((z) => z.id !== n.id); renderModal(); }, text: '×' }))))),
        h('section', { class: 'sub-sec' }, h('h3', { text: t('history') }), h('ol', { class: 'timeline', id: 'timeline' }, d.history.map((x) => h('li', { class: 'st-' + x.stage }, h('b', { text: stageName(x.stage) }), h('time', { text: fmtDateFull(x.at) }))))));
    }
    const links = [];
    if (d.url && L.safeUrl(d.url)) links.push(h('a', { class: 'btnlink', href: L.safeUrl(d.url), target: '_blank', rel: 'noopener noreferrer', text: t('open_link') + ' ↗' }));
    if (d.contactEmail && /^[^\s@]+@[^\s@]+$/.test(d.contactEmail)) links.push(h('a', { class: 'btnlink', href: 'mailto:' + encodeURIComponent(d.contactEmail).replace('%40', '@'), text: t('mail') }));
    const dlg = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mTitle' },
      h('header', null, h('h2', { id: 'mTitle', text: m.isNew ? t('new_app') : t('details') }), h('button', { class: 'x big', id: 'mClose', 'aria-label': t('close'), onclick: closeModal, text: '×' })),
      h('div', { class: 'sheet-body' }, form, links.length ? h('div', { class: 'links' }, links) : null, extras),
      h('footer', null, !m.isNew ? h('div', { class: 'btn-row' }, h('button', { class: 'danger', id: 'delBtn', type: 'button', onclick: () => { if (confirm(t('confirm_delete'))) deleteApp(d.id); }, text: t('delete') }),
        h('button', { id: 'dupBtn', type: 'button', onclick: () => { const c = L.duplicateApp(d, today()); state.apps.unshift(c); save(); closeModal(); render(); openEditor(c.id); }, text: t('duplicate') })) : h('span'),
        h('div', { class: 'btn-row' }, h('button', { type: 'button', id: 'cancelBtn', onclick: closeModal, text: t('cancel') }), h('button', { class: 'primary', id: 'saveBtn', type: 'button', onclick: saveEditor, text: t('save') }))));
    const scrim = h('div', { class: 'scrim', onmousedown: (e) => { if (e.target === scrim) closeModal(); } }, dlg);
    root.append(scrim);
    function renderTasksOnly() { syncDraft(); renderModal(); }
  }
  function saveEditor() {
    const m = state.modal; if (!m) return; syncDraft(); const d = m.draft;
    if (!String(d.company || '').trim() || !String(d.role || '').trim()) { const e = $('#formErr'); e.hidden = false; const f = !String(d.company || '').trim() ? $('#f-company') : $('#f-role'); f.setAttribute('aria-invalid', 'true'); f.focus(); return; }
    try {
      if (m.isNew) {
        const a = L.makeApp(Object.assign({}, d, { history: [] }), today());
        if (a.stage === 'applied' && !a.appliedOn) a.appliedOn = today();
        if (a.stage !== 'wishlist' && !L.CLOSED.includes(a.stage) && !a.followUp) a.followUp = L.addDays(today(), state.settings.followDays || 7);
        a.history = [{ stage: a.stage, at: today() }];
        state.apps.unshift(a);
      } else {
        const next = L.makeApp(d, today()); next.createdAt = d.createdAt;
        state.apps = state.apps.map((a) => (a.id === next.id ? next : a));
      }
      save(); closeModal(); render(); toast(t('saved'));
    } catch (e) { toast(t('required')); }
  }
  function deleteApp(id) {
    const a = state.apps.find((x) => x.id === id); if (!a) return;
    state.lastDeleted = a; state.apps = state.apps.filter((x) => x.id !== id); save(); closeModal(); render();
    toast(t('deleted'), { label: t('undo'), fn: () => { if (state.lastDeleted) { state.apps.unshift(state.lastDeleted); state.lastDeleted = null; save(); render(); } } });
  }

  /* ---------- demo data ---------- */
  function loadDemo() {
    const T = today(), a = (n) => L.addDays(T, n);
    const mk = (o) => L.makeApp(o, T);
    const demo = [
      mk({ company: 'Nile Pay', role: 'Frontend Developer', location: 'Cairo · Hybrid', salary: '25–32k EGP', source: 'LinkedIn', stage: 'interview', priority: 3, appliedOn: a(-16), interviewOn: a(2), followUp: a(1), contactName: 'Mariam S.', contactEmail: 'talent@example.com', url: 'https://example.com/jobs/frontend',
        history: [{ stage: 'wishlist', at: a(-18) }, { stage: 'applied', at: a(-16) }, { stage: 'screening', at: a(-10) }, { stage: 'interview', at: a(-3) }],
        notes: [{ at: a(-3), text: 'Technical round with the team lead. Asked about React state and accessibility.' }, { at: a(-10), text: 'Phone screen went well, 20 minutes.' }], tasks: [{ text: 'Review system design notes', done: true }, { text: 'Prepare questions about the team', done: false }] }),
      mk({ company: 'Delta Soft', role: 'Junior Backend Engineer', location: 'Alexandria', source: 'Friend referral', stage: 'applied', priority: 2, appliedOn: a(-9), followUp: a(-2), history: [{ stage: 'applied', at: a(-9) }], notes: [{ at: a(-9), text: 'Referred by Omar. Sent CV to HR.' }] }),
      mk({ company: 'Karnak Labs', role: 'ML Intern', location: 'Remote', stage: 'screening', priority: 3, appliedOn: a(-6), followUp: a(0), history: [{ stage: 'applied', at: a(-6) }, { stage: 'screening', at: a(-1) }], notes: [{ at: a(-1), text: 'HR asked for availability this week.' }] }),
      mk({ company: 'Sphinx Studio', role: 'UI Engineer', location: 'Giza', source: 'Company site', stage: 'wishlist', priority: 2, history: [{ stage: 'wishlist', at: a(-2) }] }),
      mk({ company: 'Red Sea Data', role: 'Data Analyst', location: 'Cairo', stage: 'offer', priority: 3, appliedOn: a(-30), followUp: a(3), salary: '30k EGP', history: [{ stage: 'applied', at: a(-30) }, { stage: 'screening', at: a(-24) }, { stage: 'interview', at: a(-14) }, { stage: 'offer', at: a(-2) }], notes: [{ at: a(-2), text: 'Offer received. Asked for 3 days to decide.' }] }),
      mk({ company: 'Pharos Cloud', role: 'DevOps Trainee', location: 'Remote', stage: 'rejected', priority: 1, appliedOn: a(-25), history: [{ stage: 'applied', at: a(-25) }, { stage: 'rejected', at: a(-8) }], notes: [{ at: a(-8), text: 'Rejected after the first round. Ask for feedback next time.' }] }),
      mk({ company: 'Oasis Apps', role: 'Flutter Developer', location: 'Cairo', stage: 'applied', priority: 1, appliedOn: a(-1), followUp: a(6), history: [{ stage: 'applied', at: a(-1) }] }),
      mk({ company: 'Aswan Logistics', role: 'QA Engineer', location: 'Alexandria', stage: 'applied', priority: 2, appliedOn: a(-13), followUp: a(-5), history: [{ stage: 'applied', at: a(-13) }] }),
    ];
    const have = new Set(state.apps.map((x) => (x.company + '|' + x.role).toLowerCase()));
    const fresh = demo.filter((x) => !have.has((x.company + '|' + x.role).toLowerCase()));
    state.apps = L.mergeApps(state.apps, fresh); save(); render(); toast(t('demo_loaded'));
  }

  function render() {
    applyChrome();
    const main = $('#main'); main.textContent = '';
    main.setAttribute('role', 'tabpanel'); main.setAttribute('aria-labelledby', 'tab-' + state.tab);
    if (state.tab === 'pipeline') pipeline(main); else if (state.tab === 'follow') followView(main); else if (state.tab === 'insights') insights(main); else settingsView(main);
    $('#fab').hidden = state.tab === 'settings';
  }

  document.addEventListener('keydown', (e) => {
    if (!state.modal) return;
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.key === 'Tab') { // keep focus inside the dialog
      const f = [...document.querySelectorAll('.sheet button:not([disabled]),.sheet input:not([disabled]),.sheet select,.sheet a[href]')].filter((x) => x.offsetParent !== null);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (!document.querySelector('.sheet').contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $('#langBtn').addEventListener('click', () => { state.settings.lang = state.settings.lang === 'ar' ? 'en' : 'ar'; save(); render(); if (state.modal) renderModal(); });
  $('#fab').addEventListener('click', () => openEditor(null));
  load(); render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__wazifa = { state, today };
})();
