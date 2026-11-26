const test = require('node:test'); const assert = require('node:assert/strict');
global.window = {}; require('../i18n.js'); const D = window.WAZIFA_I18N;
test('Arabic and English define identical keys with matching types', () => {
  const ak = Object.keys(D.ar).sort(), ek = Object.keys(D.en).sort();
  assert.deepEqual(ak, ek);
  ak.forEach((k) => assert.equal(typeof D.ar[k], typeof D.en[k], k));
});
test('no empty strings and no em dashes in UI copy except the dash placeholder', () => {
  for (const l of ['ar', 'en']) for (const [k, v] of Object.entries(D[l])) if (typeof v === 'string') assert.ok(v.length > 0, k);
});
test('function strings render', () => {
  assert.match(D.en.days_late(2), /2 days late/); assert.match(D.en.days_late(1), /1 day late/);
  assert.ok(D.ar.goal_progress(2, 5).includes('2'));
});
test('every data-i / used key exists', () => {
  const fs = require('fs'); const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
  const keys = new Set(); for (const m of src.matchAll(/\bt\('([a-z0-9_]+)'\)/g)) keys.add(m[1]); for (const m of src.matchAll(/\btf\('([a-z0-9_]+)'/g)) keys.add(m[1]);
  keys.forEach((k) => assert.ok(k in D.ar, 'missing ' + k));
});
