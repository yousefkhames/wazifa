const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const T = '2026-11-26';
const mk = (o) => L.makeApp(Object.assign({ company: 'Acme', role: 'Dev' }, o), T);

test('dates: add, diff, week start (Saturday)', () => {
  assert.equal(L.addDays('2026-11-30', 3), '2026-12-03');
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(L.diffDays('2026-11-26', '2026-12-01'), 5);
  assert.equal(L.diffDays('2026-11-26', '2026-11-20'), -6);
  assert.equal(L.weekStart('2026-11-26'), '2026-11-21');
  assert.equal(L.weekStart('2026-11-21'), '2026-11-21');
  assert.equal(L.weekStart('2026-11-27'), '2026-11-21');
  assert.equal(L.weekStart('2026-11-28'), '2026-11-28');
  assert.equal(L.parse('2026-02-30'), null);
  assert.equal(L.parse('nope'), null);
});
test('makeApp validates and sanitises', () => {
  assert.throws(() => L.makeApp({ company: ' ', role: 'x' }, T));
  assert.throws(() => L.makeApp({ company: 'x' }, T));
  const a = mk({ company: '  Acme\u0000  ', priority: 9, url: 'javascript:alert(1)', stage: 'bogus', followUp: '2026-13-01' });
  assert.equal(a.company, 'Acme'); assert.equal(a.priority, 2); assert.equal(a.url, ''); assert.equal(a.stage, 'wishlist'); assert.equal(a.followUp, null);
  assert.equal(a.history.length, 1);
});
test('safeUrl adds https and rejects junk', () => {
  assert.equal(L.safeUrl('example.com/jobs'), 'https://example.com/jobs');
  assert.equal(L.safeUrl('data:text/html,hi'), '');
  assert.equal(L.safeUrl('http://localhost'), '');
  assert.equal(L.safeUrl(''), '');
});
test('moveStage sets appliedOn, history and auto follow-up', () => {
  const a = mk({});
  const b = L.moveStage(a, 'applied', T, { followDays: 5 });
  assert.equal(b.appliedOn, T); assert.equal(b.followUp, '2026-12-01'); assert.equal(b.history.length, 2); assert.equal(a.stage, 'wishlist');
  const c = L.moveStage(b, 'rejected', '2026-11-30', { followDays: 5 });
  assert.equal(c.followUp, null); assert.equal(c.history[2].stage, 'rejected');
  assert.equal(L.moveStage(b, 'applied', T), b);
  const keep = L.moveStage(mk({ followUp: '2026-12-20' }), 'applied', T, { followDays: 5 });
  assert.equal(keep.followUp, '2026-12-20');
});
test('bucket and followUps grouping', () => {
  const list = [mk({ company: 'A', stage: 'applied', followUp: '2026-11-20' }), mk({ company: 'B', stage: 'applied', followUp: T }), mk({ company: 'C', stage: 'applied', followUp: '2026-12-03' }), mk({ company: 'D', stage: 'applied', followUp: '2026-12-04' }), mk({ company: 'E', stage: 'applied', followUp: '2027-01-01' }), mk({ company: 'F', stage: 'rejected', followUp: '2026-11-01' }), mk({ company: 'G' })];
  const f = L.followUps(list, T);
  assert.deepEqual(f.overdue.map((a) => a.company), ['A']);
  assert.deepEqual(f.today.map((a) => a.company), ['B']);
  assert.deepEqual(f.week.map((a) => a.company), ['C']);
  assert.deepEqual(f.later.map((a) => a.company), ['D', 'E']);
});
test('markFollowedUp logs a note; snooze extends', () => {
  const a = mk({ stage: 'applied', followUp: '2026-11-20' });
  const b = L.markFollowedUp(a, T, 0, 'Followed up');
  assert.equal(b.followUp, null); assert.equal(b.notes[0].text, 'Followed up'); assert.equal(a.notes.length, 0);
  assert.equal(L.markFollowedUp(a, T, 7, 'x').followUp, '2026-12-03');
  assert.equal(L.snooze(a, T, 3).followUp, '2026-11-29'); // overdue -> from today
  const fut = mk({ stage: 'applied', followUp: '2026-12-01' });
  assert.equal(L.snooze(fut, T, 7).followUp, '2026-12-08'); // future -> from its date
});
test('filter and sort', () => {
  const list = [mk({ company: 'Zed', role: 'QA', priority: 1 }), mk({ company: 'Alpha', role: 'Frontend', priority: 3, location: 'Cairo' }), mk({ company: 'Mid', role: 'Dev', stage: 'rejected' })];
  assert.equal(L.filterApps(list, { text: 'cairo' }).length, 1);
  assert.equal(L.filterApps(list, { text: 'FRONT' })[0].company, 'Alpha');
  assert.equal(L.filterApps(list, { priority: '3' }).length, 1);
  assert.equal(L.filterApps(list, { hideClosed: true }).length, 2);
  assert.equal(L.filterApps(list, { stage: 'rejected' })[0].company, 'Mid');
  assert.deepEqual(L.sortApps(list, 'company').map((a) => a.company), ['Alpha', 'Mid', 'Zed']);
  assert.equal(L.sortApps(list, 'priority')[0].company, 'Alpha');
  assert.equal(L.sortApps([mk({ company: 'N' }), mk({ company: 'F', followUp: '2026-12-01', stage: 'applied' })], 'followup')[0].company, 'F');
});
test('stats: response rate, avg days, weekly goal', () => {
  const list = [
    mk({ company: 'A', stage: 'interview', appliedOn: '2026-11-10', history: [{ stage: 'applied', at: '2026-11-10' }, { stage: 'screening', at: '2026-11-14' }, { stage: 'interview', at: '2026-11-20' }] }),
    mk({ company: 'B', stage: 'applied', appliedOn: '2026-11-23', history: [{ stage: 'applied', at: '2026-11-23' }] }),
    mk({ company: 'C', stage: 'rejected', appliedOn: '2026-11-22', history: [{ stage: 'applied', at: '2026-11-22' }, { stage: 'rejected', at: '2026-11-25' }] }),
    mk({ company: 'D' }),
  ];
  const s = L.stats(list, T, 3);
  assert.equal(s.total, 4); assert.equal(s.active, 3); assert.equal(s.applied, 3); assert.equal(s.responded, 1);
  assert.equal(s.responseRate, 33); assert.equal(s.avgDaysToResponse, 4);
  assert.equal(s.weeks.length, 8); assert.equal(s.thisWeek, 2); assert.equal(s.goalPct, 67);
  assert.equal(s.weeks[7].start, '2026-11-21'); assert.equal(s.byStage.wishlist, 1);
  assert.equal(L.stats([], T, 0).responseRate, 0);
});
test('CSV quotes, escapes and neutralises formulas', () => {
  const csv = L.toCSV([mk({ company: '=HYPERLINK("x")', role: 'Dev, "Sr"', notes: [{ at: T, text: 'line1\nline2' }] })]);
  assert.ok(csv.startsWith('\ufeffcompany,role'));
  assert.ok(csv.includes("\"'=HYPERLINK(\"\"x\"\")\""));
  assert.ok(csv.includes('"Dev, ""Sr"""'));
  assert.ok(csv.includes('"2026-11-26: line1\nline2"'));
});
test('ICS has CRLF, escapes text, only open follow-ups', () => {
  const ics = L.toICS([mk({ id: 'x1', company: 'A;B', role: 'Dev, Sr', stage: 'applied', followUp: '2026-12-01' }), mk({ id: 'x2', stage: 'rejected' }), mk({ id: 'x3' })], 'Follow up');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n')); assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261201')); assert.ok(ics.includes('DTEND;VALUE=DATE:20261202'));
  assert.ok(ics.includes('A\\;B')); assert.ok(ics.includes('Dev\\, Sr'));
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
});
test('import: validates, skips bad rows, merges by id', () => {
  assert.throws(() => L.parseImport('nope', T), /invalid-json/);
  assert.throws(() => L.parseImport('{"x":1}', T), /invalid-shape/);
  const r = L.parseImport(JSON.stringify({ apps: [{ id: 'a', company: 'A', role: 'R' }, { company: '' }, { company: '<script>', role: 'x', stage: 'offer' }] }), T);
  assert.equal(r.apps.length, 2); assert.equal(r.skipped, 1);
  const merged = L.mergeApps([mk({ id: 'a', company: 'Old' }), mk({ id: 'b', company: 'B' })], r.apps);
  assert.equal(merged.length, 3); assert.equal(merged.find((a) => a.id === 'a').company, 'A');
  assert.equal(L.parseImport('[{"company":"X","role":"Y"}]', T).apps.length, 1);
});
test('round trip export -> import keeps data', () => {
  const a = L.moveStage(mk({ notes: [{ at: T, text: 'hi' }], tasks: [{ text: 't', done: true }] }), 'applied', T, { followDays: 7 });
  const r = L.parseImport(JSON.stringify({ apps: [a] }), T);
  assert.deepEqual(r.apps[0], a);
});
test('upcoming interviews: window, order, closed excluded', () => {
  const list = [mk({ company: 'A', stage: 'interview', interviewOn: '2026-12-02' }), mk({ company: 'B', stage: 'interview', interviewOn: '2026-11-27' }), mk({ company: 'C', stage: 'interview', interviewOn: '2026-11-20' }), mk({ company: 'D', stage: 'interview', interviewOn: '2027-02-01' }), mk({ company: 'E', stage: 'rejected', interviewOn: '2026-11-28' })];
  assert.deepEqual(L.upcomingInterviews(list, T).map((a) => a.company), ['B', 'A']);
  assert.equal(L.upcomingInterviews(list, T, 90).length, 3);
  assert.equal(mk({ interviewOn: '2026-99-99' }).interviewOn, null);
});
test('ICS includes interview events and CSV has interview column', () => {
  const a = mk({ id: 'iv', company: 'Z', stage: 'interview', interviewOn: '2026-12-02' });
  const ics = L.toICS([a], 'Follow up', 'Interview');
  assert.ok(ics.includes('SUMMARY:Interview: Z - Dev')); assert.ok(ics.includes('DTSTART;VALUE=DATE:20261202'));
  assert.ok(L.toCSV([a]).includes('interview_on')); assert.ok(L.toCSV([a]).includes('2026-12-02'));
});
test('duplicateApp copies basics but resets progress', () => {
  const a = L.moveStage(mk({ location: 'Cairo', priority: 3, notes: [{ at: T, text: 'secret' }], interviewOn: '2026-12-02' }), 'interview', T, { followDays: 7 });
  const d = L.duplicateApp(a, T);
  assert.equal(d.stage, 'wishlist'); assert.equal(d.location, 'Cairo'); assert.equal(d.priority, 3); assert.equal(d.notes.length, 0); assert.equal(d.followUp, null); assert.equal(d.interviewOn, null); assert.notEqual(d.id, a.id);
});
test('handles 5000 applications quickly', () => {
  const big = Array.from({ length: 5000 }, (_, i) => mk({ company: 'Co' + i, role: 'R' + (i % 7), stage: L.STAGES[i % 7], followUp: L.addDays(T, (i % 30) - 10), priority: (i % 3) + 1 }));
  const t0 = Date.now();
  L.stats(big, T, 5); L.followUps(big, T); L.sortApps(L.filterApps(big, { text: 'co4' }), 'followup'); L.toCSV(big); L.toICS(big, 'F', 'I');
  assert.ok(Date.now() - t0 < 1500, 'took ' + (Date.now() - t0) + 'ms');
});
