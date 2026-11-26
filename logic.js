/* Wazifa core logic: pure functions, no DOM. Works in browser (window.WazifaLogic) and Node (module.exports). */
(function (root) {
  'use strict';
  const STAGES = ['wishlist', 'applied', 'screening', 'interview', 'offer', 'accepted', 'rejected'];
  const CLOSED = ['accepted', 'rejected'];
  const RESPONDED = ['screening', 'interview', 'offer', 'accepted'];

  const pad = (n) => String(n).padStart(2, '0');
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
  }
  function addDays(s, n) { const d = parse(s); if (!d) return null; d.setDate(d.getDate() + n); return iso(d); }
  function diffDays(a, b) { // b - a in whole days
    const x = parse(a), y = parse(b); if (!x || !y) return null;
    return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86400000);
  }
  // Week starts on Saturday (Egypt). Returns ISO of the week start for a date.
  function weekStart(s) { const d = parse(s); if (!d) return null; const back = (d.getDay() + 1) % 7; return addDays(s, -back); }

  let seq = 0;
  function uid() { seq++; return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + seq.toString(36); }

  function clean(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max); }
  function safeUrl(u) {
    u = clean(u, 500); if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : ''; } catch (e) { return ''; }
  }

  function makeApp(input, today) {
    input = input || {};
    const stage = STAGES.includes(input.stage) ? input.stage : 'wishlist';
    const company = clean(input.company, 80), role = clean(input.role, 100);
    if (!company || !role) throw new Error('company and role are required');
    const fu = parse(input.followUp) ? input.followUp : null;
    const ap = parse(input.appliedOn) ? input.appliedOn : null;
    const priority = [1, 2, 3].includes(Number(input.priority)) ? Number(input.priority) : 2;
    const base = {
      id: clean(input.id, 40) || uid(), company, role,
      location: clean(input.location, 80), url: safeUrl(input.url), salary: clean(input.salary, 60),
      source: clean(input.source, 60), stage, priority,
      appliedOn: ap, interviewOn: parse(input.interviewOn) ? input.interviewOn : null, followUp: CLOSED.includes(stage) ? null : fu,
      contactName: clean(input.contactName, 80), contactEmail: clean(input.contactEmail, 120),
      notes: Array.isArray(input.notes) ? input.notes.slice(0, 200).map((n) => ({ id: clean(n.id, 40) || uid(), at: parse(n.at) ? n.at : today, text: clean(n.text, 2000) })).filter((n) => n.text) : [],
      tasks: Array.isArray(input.tasks) ? input.tasks.slice(0, 100).map((t) => ({ id: clean(t.id, 40) || uid(), text: clean(t.text, 200), done: !!t.done })).filter((t) => t.text) : [],
      history: Array.isArray(input.history) ? input.history.filter((h) => STAGES.includes(h.stage) && parse(h.at)).slice(0, 50).map((h) => ({ stage: h.stage, at: h.at })) : [],
      createdAt: parse(input.createdAt) ? input.createdAt : today,
    };
    if (!base.history.length) base.history.push({ stage, at: ap && stage !== 'wishlist' ? ap : today });
    return base;
  }

  // Move to a new stage. Returns a new app object. settings.followDays gives the auto follow-up delay.
  function moveStage(app, stage, today, settings) {
    if (!STAGES.includes(stage) || stage === app.stage) return app;
    const a = JSON.parse(JSON.stringify(app));
    a.stage = stage;
    a.history.push({ stage, at: today });
    if (stage === 'applied' && !a.appliedOn) a.appliedOn = today;
    if (CLOSED.includes(stage)) a.followUp = null;
    else if (stage !== 'wishlist' && !a.followUp) {
      const n = settings && settings.followDays > 0 ? settings.followDays : 7;
      a.followUp = addDays(today, n);
    }
    return a;
  }

  function bucket(app, today) {
    if (!app.followUp || CLOSED.includes(app.stage)) return 'none';
    const d = diffDays(today, app.followUp);
    if (d < 0) return 'overdue';
    if (d === 0) return 'today';
    if (d <= 7) return 'week';
    return 'later';
  }

  function followUps(apps, today) {
    const out = { overdue: [], today: [], week: [], later: [] };
    apps.forEach((a) => { const b = bucket(a, today); if (out[b]) out[b].push(a); });
    Object.keys(out).forEach((k) => out[k].sort((x, y) => x.followUp.localeCompare(y.followUp) || y.priority - x.priority));
    return out;
  }

  function markFollowedUp(app, today, nextDays, noteText) {
    const a = JSON.parse(JSON.stringify(app));
    a.notes.unshift({ id: uid(), at: today, text: noteText });
    a.followUp = nextDays > 0 ? addDays(today, nextDays) : null;
    return a;
  }
  function snooze(app, today, days) {
    const a = JSON.parse(JSON.stringify(app));
    const from = a.followUp && diffDays(today, a.followUp) > 0 ? a.followUp : today;
    a.followUp = addDays(from, days);
    return a;
  }

  function upcomingInterviews(apps, today, days) {
    const lim = days == null ? 14 : days;
    return apps.filter((a) => a.interviewOn && !L_CLOSED(a) && diffDays(today, a.interviewOn) >= 0 && diffDays(today, a.interviewOn) <= lim).sort((x, y) => x.interviewOn.localeCompare(y.interviewOn));
  }
  function L_CLOSED(a) { return CLOSED.includes(a.stage); }
  function duplicateApp(app, today) {
    return makeApp({ company: app.company, role: app.role, location: app.location, url: app.url, salary: app.salary, source: app.source, priority: app.priority, contactName: app.contactName, contactEmail: app.contactEmail, stage: 'wishlist' }, today);
  }

  function filterApps(apps, q) {
    q = q || {};
    const text = clean(q.text, 100).toLowerCase();
    return apps.filter((a) => {
      if (q.stage && q.stage !== 'all' && a.stage !== q.stage) return false;
      if (q.priority && q.priority !== 'all' && String(a.priority) !== String(q.priority)) return false;
      if (q.hideClosed && CLOSED.includes(a.stage)) return false;
      if (text) {
        const hay = [a.company, a.role, a.location, a.source, a.contactName, a.salary].join(' ').toLowerCase();
        if (!hay.includes(text)) return false;
      }
      return true;
    });
  }
  function sortApps(apps, key) {
    const arr = apps.slice();
    const by = {
      recent: (x, y) => y.history[y.history.length - 1].at.localeCompare(x.history[x.history.length - 1].at) || x.company.localeCompare(y.company),
      company: (x, y) => x.company.localeCompare(y.company),
      priority: (x, y) => y.priority - x.priority || x.company.localeCompare(y.company),
      followup: (x, y) => (x.followUp || '9999').localeCompare(y.followUp || '9999'),
    };
    arr.sort(by[key] || by.recent);
    return arr;
  }

  function stats(apps, today, goal) {
    const byStage = {}; STAGES.forEach((s) => (byStage[s] = 0));
    let applied = 0, responded = 0, daySum = 0, dayN = 0;
    apps.forEach((a) => {
      byStage[a.stage]++;
      const hs = a.history.map((h) => h.stage);
      const everApplied = a.stage !== 'wishlist' || hs.includes('applied');
      if (everApplied) applied++;
      const firstResp = a.history.find((h) => RESPONDED.includes(h.stage));
      if (firstResp) {
        responded++;
        const ap = a.history.find((h) => h.stage === 'applied');
        const start = a.appliedOn || (ap && ap.at);
        if (start) { const d = diffDays(start, firstResp.at); if (d != null && d >= 0) { daySum += d; dayN++; } }
      }
    });
    const weeks = [];
    const cur = weekStart(today);
    for (let i = 7; i >= 0; i--) weeks.push({ start: addDays(cur, -7 * i), count: 0 });
    apps.forEach((a) => { if (a.appliedOn) { const w = weeks.find((x) => x.start === weekStart(a.appliedOn)); if (w) w.count++; } });
    const thisWeek = weeks[weeks.length - 1].count;
    return {
      total: apps.length, active: apps.filter((a) => !CLOSED.includes(a.stage)).length, byStage, applied, responded,
      responseRate: applied ? Math.round((responded / applied) * 100) : 0,
      avgDaysToResponse: dayN ? Math.round((daySum / dayN) * 10) / 10 : null,
      weeks, thisWeek, goal: goal || 0, goalPct: goal ? Math.min(100, Math.round((thisWeek / goal) * 100)) : 0,
    };
  }

  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formulas
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(apps) {
    const head = ['company', 'role', 'stage', 'priority', 'location', 'salary', 'source', 'url', 'applied_on', 'interview_on', 'follow_up', 'contact', 'contact_email', 'notes'];
    const rows = apps.map((a) => [a.company, a.role, a.stage, a.priority, a.location, a.salary, a.source, a.url, a.appliedOn || '', a.interviewOn || '', a.followUp || '', a.contactName, a.contactEmail, a.notes.map((n) => n.at + ': ' + n.text).join(' | ')]);
    return '\ufeff' + [head].concat(rows).map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line) { const out = []; while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); } out.push(line); return out.join('\r\n'); }
  function toICS(apps, label, interviewLabel) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wazifa//Follow-ups//EN', 'CALSCALE:GREGORIAN'];
    apps.filter((a) => a.followUp && !CLOSED.includes(a.stage)).forEach((a) => {
      const d = a.followUp.replace(/-/g, ''), e = addDays(a.followUp, 1).replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + a.id + '-followup@wazifa', 'DTSTAMP:' + d + 'T080000Z', 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + e,
        fold('SUMMARY:' + icsEscape((label || 'Follow up') + ': ' + a.company + ' - ' + a.role)),
        fold('DESCRIPTION:' + icsEscape([a.stage, a.contactName, a.contactEmail, a.url].filter(Boolean).join(' | '))), 'END:VEVENT');
    });
    apps.filter((a) => a.interviewOn && !CLOSED.includes(a.stage)).forEach((a) => {
      const d = a.interviewOn.replace(/-/g, ''), e = addDays(a.interviewOn, 1).replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + a.id + '-interview@wazifa', 'DTSTAMP:' + d + 'T080000Z', 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + e,
        fold('SUMMARY:' + icsEscape((interviewLabel || 'Interview') + ': ' + a.company + ' - ' + a.role)), 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  // Validate and sanitise an imported JSON document. Throws on bad shape.
  function parseImport(text, today) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('invalid-json'); }
    const list = Array.isArray(data) ? data : data && Array.isArray(data.apps) ? data.apps : null;
    if (!list) throw new Error('invalid-shape');
    const apps = []; let skipped = 0;
    list.slice(0, 2000).forEach((x) => { try { apps.push(makeApp(x, today)); } catch (e) { skipped++; } });
    return { apps, skipped, settings: data && !Array.isArray(data) && data.settings && typeof data.settings === 'object' ? data.settings : null };
  }
  function mergeApps(existing, incoming) {
    const map = new Map(existing.map((a) => [a.id, a]));
    incoming.forEach((a) => map.set(a.id, a));
    return Array.from(map.values());
  }

  const api = { STAGES, CLOSED, iso, parse, addDays, diffDays, weekStart, uid, makeApp, moveStage, upcomingInterviews, duplicateApp, bucket, followUps, markFollowedUp, snooze, filterApps, sortApps, stats, toCSV, toICS, parseImport, mergeApps, safeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WazifaLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
