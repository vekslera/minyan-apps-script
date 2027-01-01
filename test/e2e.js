const assert = require('assert');
const { makeEnv } = require('./mock');
const env = makeEnv();
const G = env.ctx;
const noDates = (v, p = 'ret') => {
  if (v instanceof Date || (v && v.constructor && v.constructor.name === 'FakeDate')) throw new Error('Date returned at ' + p);
  if (v && typeof v === 'object') for (const k of Object.keys(v)) noDates(v[k], p + '.' + k);
  return v;
};
const web = (fn, ...a) => { G.__webContext = true; try { return noDates(G[fn](...a)); } finally { G.__webContext = false; } };
const dlg = (fn, ...a) => noDates(G[fn](...a));
const sheet = n => env.ss.getSheetByName(n);
const rows = n => { const s = sheet(n); return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, s.getLastColumn()).getValues() : []; };

G.setup();
console.log('sheets:', env.ss.getSheets().map(s => s.name).join(', '));
const key = env.props.KIOSK_KEY, tok = env.props.ADMIN_TOKEN;
// Settings: open all day for the test, period started 10 days ago.
const st = sheet('הגדרות');
env.userEdit('הגדרות', 'B6', 0); env.userEdit('הגדרות', 'B7', 24);
const today = G.todayKey_('Asia/Jerusalem');
env.userEdit('הגדרות', 'B3', G.keyToDate_(G.addDays_(today, -9), 'Asia/Jerusalem'));
const pin = G.gabbaiPin_();

// doGet
assert(G.doGet({ parameter: { k: key } }).html.includes("var KEY = '" + key + "'"));
assert(G.doGet({ parameter: { k: 'x' } }).html.includes('הקישור אינו תקין'));
assert.throws(() => web('kioskInit', 'bad'));
console.log('init:', JSON.stringify(web('kioskInit', key)));

// Admin functions are refused from the web app without the token; menu functions are refused there entirely.
assert.throws(() => web('adminGetPending', 'nope'));
assert.throws(() => web('menuDraw'));

// Registrations come from a tablet unless a test says otherwise (a computer may only use gabbai mode).
const sub = d => web('kioskSubmit', key, Object.assign({ device: 'tablet' }, d));
let r;
r = sub({ phone: '052-111-1111', first: 'משה', last: 'כהן' }); console.log('1 new w/ phone:', r.status, r.name, JSON.stringify(r.stats)); assert.equal(r.status, 'created');
r = sub({ phone: '0521111111' }); console.log('2 phone only again:', r.status); assert.equal(r.status, 'already');
r = sub({ last: 'לוי', first: 'דוד' }); assert.equal(r.status, 'created');
r = sub({ last: 'פרידמן', first: 'יוסף', phone: '0533333333' }); assert.equal(r.status, 'created');
r = sub({ last: 'כהן', first: 'יצחק', phone: '0544444444' }); console.log('Yitzchak Cohen:', r.status, r.name);
r = sub({ last: '' }); assert.equal(r.ok, false); console.log('no name:', r.message);
r = sub({ phone: '123' }); assert.equal(r.ok, false); console.log('bad phone:', r.message);

// lookups
console.log('lookup phone:', JSON.stringify(web('kioskLookup', key, { phone: '0521111111' })));
console.log('lookup "כה":', JSON.stringify(web('kioskLookup', key, { last: 'כה' }).cands.map(c => c.name + c.hint)));
console.log('lookup "פרידמ":', JSON.stringify(web('kioskLookup', key, { last: 'פרידמ' }).cands.map(c => c.name)));
console.log('lookup "לויי":', JSON.stringify(web('kioskLookup', key, { last: 'לויי' }).cands.map(c => c.name)));

// gabbai, past dates
const sess = web('kioskLogin', key, pin).token;
assert(sess && sess.length > 10);
assert.throws(() => web('kioskLogin', key, '0000'), /שגוי/);
const past = [1,2,3,4].map(n => G.addDays_(today, -n)).filter(d => G.dow_(d) !== 6).slice(0, 3);
const d1 = past[0], d2 = past[1];
past.forEach(d => { r = sub({ phone: '0521111111', session: sess, date: d }); assert.equal(r.status, 'recorded', JSON.stringify(r)); });
r = sub({ personId: 'P002', session: sess, date: past[0] }); assert.equal(r.status, 'recorded');
assert.throws(() => sub({ phone: '0521111111', session: 'not-a-session', date: d1 }), /כניסה מחדש/);
// a Shabbat date
let sat = today; while (G.dow_(sat) !== 6) sat = G.addDays_(sat, -1);
r = sub({ phone: '0521111111', session: sess, date: sat }); assert.equal(r.ok, false); console.log('shabbat:', r.message);
r = sub({ phone: '0521111111', session: sess, date: G.addDays_(today, 1) }); assert.equal(r.ok, false);
// ambiguous: surname only, two Cohens → pending
r = sub({ last: 'כהן' }); console.log('ambiguous כהן:', r.status); assert.equal(r.status, 'pending');
// typo with known first name → auto
r = sub({ last: 'פרידמאן', first: 'יוסף', session: sess, date: d1 }); console.log('typo פרידמאן:', r.status, r.name);
// phone of Moshe but other first name and other surname → pending
r = sub({ phone: '0521111111', last: 'גולד', first: 'אברהם', session: sess, date: d2 }); console.log('phone conflict:', r.status);
// chosen person with a different phone already on file → pending
r = sub({ personId: 'P003', phone: '0509999999', session: sess, date: d2 }); console.log('chip+other phone:', r.status);

// ---------- WhatsApp import ----------
const wa = [
  '[' + d1.split('-').reverse().join('/') + ', 07:45:12] Shmuel: מניין שחרית יום ב\' ' + d1.slice(8,10)+'/'+d1.slice(5,7),
  '1. כהן משה', '2. לוי', '3) הרב פרידמן 🙏', '- גולדשטיין, שניאורסון', 'תודה לכולם!',
  d2.slice(8,10)+'.'+d2.slice(5,7) + ': לוי, רבינוביץ',
  'גולדשטין',
  'אברהם רבינוביץ',
].join('\n');
const parsed = dlg('adminParseImport', tok, wa, '');
console.log('parsed:', parsed.rows.map(x => x.date.slice(5) + ' ' + x.name).join(' | '));
console.log('dateInfo:', JSON.stringify(parsed.dateInfo));
const q = dlg('adminQueueImport', tok, parsed.rows.concat([{ date: sat, name: 'שבתון' }]));
console.log('queued:', JSON.stringify(q)); assert.equal(q.rejected, 1);

let pend = dlg('adminGetPending', tok);
for (const g of pend.groups) console.log(' •', g.raw, '|', g.decision, '| best', g.bestId, '|', g.cands.map(c => c.id + ':' + c.score).join(' '), '|', g.ids.length, 'rows |', g.note);

// Resolve: confirm auto groups, new for unknowns (with phone), choose person for ambiguous כהן.
const decs = pend.groups.map(g => {
  if (g.raw === 'כהן') return { gid: g.gid, ids: g.ids, action: 'person', personId: 'P001' };
  if (g.raw === 'גולד' || g.raw === 'אברהם גולד') return { gid: g.gid, ids: g.ids, action: 'ignore' };
  if (g.decision === 'new' && g.raw === 'גולדשטיין') return { gid: g.gid, ids: g.ids, action: 'new', first: 'אהרן', last: 'גולדשטיין', phone: '0555555555' };
  if (g.decision === 'new') return { gid: g.gid, ids: g.ids, action: 'new', first: g.first, last: g.last, phone: '' };
  if (g.decision === 'later') return null;
  if (g.bestId) return { gid: g.gid, ids: g.ids, action: 'person', personId: g.bestId };
  return null;
}).filter(Boolean);
// try a conflicting phone on one decision
decs.push({ gid: 'x', ids: [pend.groups[0].ids[0]], action: 'new', first: 'א', last: 'ב', phone: '0521111111' });
const res = dlg('adminResolve', tok, decs);
console.log('resolve:', JSON.stringify(res));
pend = dlg('adminGetPending', tok);
for (const g of pend.groups) console.log(' • after save:', g.raw, '|', g.decision, '| best', g.bestId, '|', g.note);
const res2 = dlg('adminResolve', tok, pend.groups.filter(g => g.bestId && g.decision !== 'review').map(g => ({ gid: g.gid, ids: g.ids, action: 'person', personId: g.bestId })));
console.log('resolve 2:', JSON.stringify(res2));
pend = dlg('adminGetPending', tok);
console.log('still pending:', pend.groups.map(g => g.raw + ' (' + g.decision + ' → ' + g.bestId + ')').join(' | '));

console.log('\nPEOPLE:'); rows('אנשים').forEach(r => console.log('  ', r.slice(0, 5).join(' | ')));
console.log('ATT rows:', rows('נוכחות').length);
// duplicate day check
const keys = rows('נוכחות').map(r => G.toKey_(r[0], 'Asia/Jerusalem') + r[1]);
assert.equal(new Set(keys).size, keys.length, 'duplicate attendance rows');

// ---------- Reports ----------
env.ui.nextPrompt = '';
G.menuWeekly();
const wk = env.ss.getSheets().find(s => s.name.startsWith('שבוע עד'));
console.log('\nWEEKLY sheet', wk.name); wk.getRange(1, 1, Math.min(wk.getLastRow(), 12), 8).getValues().forEach(r => console.log('  ', r.map(v => v instanceof Object && v.toISOString ? 'D' : v).join(' | ')));
console.log('WA text:\n' + env.ui.lastDialog.match(/<textarea id="t">([\s\S]*?)<\/textarea>/)[1]);
G.menuFinal();
const fin = sheet('דוח סופי');
fin.getRange(1, 1, Math.min(fin.getLastRow(), 10), 7).getValues().forEach(r => console.log('  ', r.join(' | ')));

// ≥ threshold check: compute eligibility directly
const ctx = G.loadCtx_(env.ss);
const stt = G.computeStats_(ctx, G.addDays_(today, -3), today);
console.log('days', stt.days.length, stt.rows.map(r => r.person.id + ':' + r.count + (r.eligible ? '✓' : '')).join(' '));

env.ui.nextAlert = 'YES';
G.menuDraw();
console.log(env.log.filter(l => l[0] === 'alert').slice(-1)[0]);

G.menuFindDuplicates();
console.log('dups:', JSON.stringify(rows('כפילויות')));
const before = env.log.length;
env.ui.nextPromptButton = 'CANCEL'; G.menuKioskLink(); console.log(env.log.slice(-1)[0]);
assert(!env.log.slice(before).some(l => l[0] === 'dialog') && env.log.slice(before).some(l => l[0] === 'prompt'),
       "Google's reported address is never used: the address is asked for");
env.ui.nextPromptButton = 'OK'; env.props.WEB_URL = 'https://script.google.com/macros/s/ABC/exec';
G.menuKioskLink(); assert(env.ui.lastDialog.includes('/exec?k=' + key)); console.log('link dialog ok');

// ---------- Secrets.gs overrides ----------
{
  const env2 = makeEnv({ secrets: { gabbaiPin: '4321', deploymentId: 'AKfycbTEST', kioskKey: 'fixedkey123', lotteryThreshold: '60' } });   // an older Secrets.gs
  const G2 = env2.ctx;
  G2.setup();
  const s2 = G2.readSettings_(env2.ss, 'Asia/Jerusalem');
  assert.equal(s2.pin, '4321');
  assert.equal(s2.url, 'https://script.google.com/macros/s/AKfycbTEST/exec');
  assert.equal(G2.kioskKey_(), 'fixedkey123');
  assert.equal(s2.threshold, 60);
  // an invalid value falls back to the sheet
  const env3 = makeEnv({ secrets: { lotteryThreshold: 'abc' } }); env3.ctx.setup();
  assert.equal(env3.ctx.readSettings_(env3.ss, 'Asia/Jerusalem').threshold, 75);
  G2.menuKioskLink();
  assert(env2.ui.lastDialog.includes('/AKfycbTEST/exec?k=fixedkey123'));
  // retiring Secrets.gs: setup copied the address and the key to hidden storage, so the link stays the same
  assert(/הקישור לדף הרישום \(הכתובת והמפתח\) נשמר גם במקום מוסתר/.test(env2.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  assert.equal(env2.props.WEB_URL, 'https://script.google.com/macros/s/AKfycbTEST/exec'); assert.equal(env2.props.KIOSK_KEY, 'fixedkey123');
  G2.SECRETS = {};                                                   // Secrets.gs removed
  G2.cacheClear_();
  assert.equal(G2.kioskKey_(), 'fixedkey123', 'same key without Secrets.gs');
  assert.equal(G2.kioskLink_(G2.readSettings_(env2.ss, 'Asia/Jerusalem')), 'https://script.google.com/macros/s/AKfycbTEST/exec?k=fixedkey123');
  assert(!/kioskSubmit/.test(G2.doGet({ parameter: { k: 'other' } }).html) && /kioskSubmit/.test(G2.doGet({ parameter: { k: 'fixedkey123' } }).html), 'the old QR code still opens the page');
  G2.setup();
  assert(!/נשמר גם במקום מוסתר/.test(env2.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'no message once Secrets.gs is gone');
  assert.equal(G2.kioskKey_(), 'fixedkey123');
  assert(G2.doGet({ parameter: { k: 'fixedkey123' } }).html.includes("var KEY = 'fixedkey123'"));
  console.log('secrets override OK');
}

// ---------- Phone numbers ----------
{
  const P = G.normPhone_, V = G.validPhone_, F = G.fmtPhone_;
  const cases = [
    ['052-111-1111', '0521111111', true], ['521111111', '0521111111', true], ['+972 52 111 1111', '0521111111', true],
    ['+972-052-1111111', '0521111111', true], ['00972521111111', '0521111111', true], ['972521111111', '0521111111', true],
    ['03-6123456', '036123456', true], ['36123456', '036123456', true], ['02 6234567', '026234567', true],
    ['+972 3 612 3456', '036123456', true], ['077-4123456', '0774123456', true], ['774123456', '0774123456', true],
    ['(212) 555-1234', '+12125551234', true], ['212.555.1234', '+12125551234', true], ['1-212-555-1234', '+12125551234', true],
    ['+1 646 555 0199', '+16465550199', true], ['001 646 555 0199', '+16465550199', true], ['12125551234', '+12125551234', true],
    ['123', '123', false], ['0501234', '0501234', false], ['+44 20 7946 0958', '+442079460958', false],
    ['(012) 555-1234', '0125551234', false], ['212-155-1234', '+12121551234', false], ['', '', false],
  ];
  for (const [inp, want, ok] of cases) {
    assert.equal(P(inp), want, 'normPhone ' + inp);
    assert.equal(V(P(inp)), ok, 'validPhone ' + inp);
  }
  assert.equal(F('+12125551234'), '+1-212-555-1234'); assert.equal(F('036123456'), '03-6123456'); assert.equal(F('0774123456'), '077-4123456');
  // end to end through the registration page
  const r1 = sub({ phone: '(646) 555-0199', first: 'Yossi', last: 'Klein' });
  assert.equal(r1.status, 'created');
  const r2 = sub({ phone: '+1 646 555 0199' }); assert.equal(r2.status, 'already'); assert.equal(r2.name, 'Yossi Klein');
  const r3 = sub({ phone: '03-6123456', first: 'שלום', last: 'ביטון' }); assert.equal(r3.status, 'created');
  assert.equal(web('kioskLookup', key, { phone: '36123456' }).byPhone.name, 'שלום ביטון');
  assert.equal(sub({ phone: '+44 20 7946 0958', last: 'Smith' }).ok, false);
  const ppl = rows('אנשים').map(r => r[3]);
  assert(ppl.includes('+16465550199') && ppl.includes('036123456'));
  // the pages receive the same functions
  assert(G.doGet({ parameter: { k: key } }).html.includes('function normPhone_('));
  console.log('phones OK');
}

// ---------- Final summary text ----------
{
  G.menuFinal();
  const html = env.ui.lastDialog;
  const text = html.match(/<textarea id="t">([\s\S]*?)<\/textarea>/)[1];
  console.log('FINAL TEXT:\n' + text);
  assert(text.includes('סיכום התקופה') && text.includes('ימי פעילות'));
  assert(/✓ = משתתף בהגרלה \(\d+\)|עדיין אין/.test(text));
  assert(/^1\. .+ — \d+\/\d+( ✓)?$/m.test(text), 'every person with days/minyan-days, like the weekly text');
  const listed = text.split('\n').filter(l => /^\d+\. /.test(l)).length;
  assert.equal(listed, G.computeStats_(G.loadCtx_(env.ss), G.readSettings_(env.ss, 'Asia/Jerusalem').start, G.readSettings_(env.ss, 'Asia/Jerusalem').end).rows.length, 'everyone who came is listed');
  assert.equal(env.log.filter(l => l[0] === 'dialog').slice(-1)[0][1], 'סיכום התקופה — טקסט להדבקה בוואטסאפ');
  G.menuRebbe();
  assert.equal(env.log.filter(l => l[0] === 'dialog').slice(-1)[0][1], 'דוח לרבי — טקסט להדבקה בוואטסאפ');
  assert(/דוח לרבי/.test(env.ui.lastDialog) && !/בגיליון החדש/.test(env.ui.lastDialog), 'no sheet for this one');
  console.log('final text OK');
}

// ---------- Cache safety ----------
{
  const init = web('kioskInit', key);
  assert(init.roster.length > 3 && init.roster.every(p => !('phone' in p)), 'roster must not contain phones');
  // A person row deleted by hand (fires no onEdit) must not come back on the next write.
  const ps = env.ss.getSheetByName('אנשים');
  const before = ps.getRange(2, 1, ps.getLastRow() - 1, 7).getValues();
  const victim = before[before.length - 1][0];
  ps.data.splice(before.length, 1);                       // delete the last person's row directly
  sub({ phone: '0581234567', first: 'בדיקה', last: 'מטמון' });
  const after = ps.getRange(2, 1, ps.getLastRow() - 1, 7).getValues().map(r => r[0]);
  assert(!after.includes(victim), 'deleted row resurrected by a stale cache');
  assert(after.length === before.length, 'one deleted, one added');
  // A manual edit of a name is seen by the next lookup.
  const rowIdx = after.indexOf('P001') + 2;
  env.userEdit('אנשים', 'C' + rowIdx, 'כהנא');
  assert(web('kioskInit', key).roster.find(p => p.id === 'P001').last === 'כהנא');
  console.log('cache safety OK');
}

// ---------- Device detection (server side of it) ----------
{
  assert(G.doGet({ parameter: { k: key, device: 'kiosk' } }).html.includes("var FORCED_DEVICE = 'kiosk'"));
  assert(G.doGet({ parameter: { k: key, device: 'evil<script>' } }).html.includes("var FORCED_DEVICE = ''"));
  const r = sub({ phone: '0599999999', first: 'נייד', last: 'בודק', device: 'mobile' });
  assert.equal(r.status, 'created');
  const att = rows('נוכחות'); assert.equal(att[att.length - 1][3], 'דף רישום · נייד');
  sub({ phone: '0599999998', first: 'גבאי', last: 'בודק', device: 'mobile', session: sess, date: past[0] });
  const att2 = rows('נוכחות'); assert.equal(att2[att2.length - 1][3], 'גבאי');
  console.log('device OK');
}

// ---------- Browser scripts are declarations only ----------
{
  // If scripts/*.js were ever uploaded as server code (wrong .clasp.json), loading them must not throw.
  const vm2 = require('vm'), fs2 = require('fs'), path2 = require('path');
  const box = vm2.createContext({});
  const walk = d => fs2.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path2.join(d, e.name)) : [path2.join(d, e.name)]);
  const files = walk(path2.join(__dirname, '..', 'src', 'scripts')).filter(f => f.endsWith('.js'));
  files.forEach(f => vm2.runInContext(fs2.readFileSync(f, 'utf8'), box, { filename: f }));
  // and every include in the pages resolves
  for (const page of ['KioskPage', 'AdminPage', 'GabbaiPage', 'LinkDialog', 'ReportTextDialog']) {
    const html = G.page_(page);
    assert(!/data-include=/.test(html), page + ' has an unresolved include');
  }
  console.log('client scripts OK (' + files.length + ' files)');
}

// ---------- Personal phone: the number is optional, the surname identifies as usual ----------
{
  const r = sub({ first: 'בלי', last: 'טלפון', device: 'mobile' });
  assert.equal(r.ok, true); assert.equal(r.status, 'created');
  const again = sub({ last: 'טלפון', device: 'mobile' });
  assert.equal(again.ok, true); assert.equal(again.name, 'בלי טלפון');
  console.log('mobile without phone OK');
}

// ---------- Location check (Secrets.gs: shulLat/shulLng/shulRadius) ----------
{
  const SHUL = { lat: 30.1357924, lng: 35.7654321 };
  const envL = makeEnv({ secrets: { shulLat: String(SHUL.lat), shulLng: String(SHUL.lng), shulRadius: 150 } });
  const L = envL.ctx; L.setup();
  envL.userEdit('הגדרות', 'B6', 0); envL.userEdit('הגדרות', 'B7', 24);
  const k = envL.props.KIOSK_KEY, lpin = envL.ctx.gabbaiPin_();
  const lsess = L.kioskLogin(k, lpin).token;
  const wsub = d => { L.__webContext = true; try { return L.kioskSubmit(k, d); } finally { L.__webContext = false; } };
  const north = m => ({ lat: SHUL.lat + m / 111320, lng: SHUL.lng });           // m metres north of the shul
  assert.equal(L.kioskInit(k).locationCheck, true);
  // a computer may not self-register; nor may a page that doesn't say what it runs on
  assert.match(wsub({ last: 'כהן', device: 'desktop', loc: { lat: SHUL.lat, lng: SHUL.lng, acc: 10 } }).message, /טאבלט/);
  assert.equal(wsub({ last: 'כהן', loc: { lat: SHUL.lat, lng: SHUL.lng, acc: 10 } }).ok, false);
  // inside
  let r = wsub({ phone: '0521111111', first: 'משה', last: 'כהן', device: 'mobile', loc: Object.assign(north(20), { acc: 15 }) });
  assert.equal(r.ok, true); assert.equal(r.status, 'created');
  r = wsub({ phone: '0522222222', first: 'דוד', last: 'לוי', device: 'tablet', loc: Object.assign(north(200), { acc: 80 }) });
  assert.equal(r.status, 'created', '200 m away with ±80 m accuracy counts as inside');
  // outside → told so, with a rounded distance; nothing recorded
  const attBefore = envL.ss.getSheetByName('נוכחות').getLastRow();
  r = wsub({ phone: '0523333333', first: 'יוסף', last: 'פרידמן', device: 'mobile', loc: Object.assign(north(847), { acc: 20 }) });
  assert.equal(r.ok, false); assert.equal(r.where, 'outside'); assert.equal(r.distance, 850);
  assert.equal(envL.ss.getSheetByName('נוכחות').getLastRow(), attBefore);
  // … sends it for approval → review list with the distance only
  r = wsub({ phone: '0523333333', first: 'יוסף', last: 'פרידמן', device: 'mobile', loc: Object.assign(north(847), { acc: 20 }), outsideOk: true });
  assert.equal(r.ok, true); assert.equal(r.status, 'pending');
  // no position (permission denied) → told so; then for approval
  r = wsub({ last: 'כהן', personId: 'P001', device: 'mobile', loc: { error: 'denied' } });
  assert.equal(r.where, 'none'); assert(/הרשאת מיקום/.test(r.message));
  r = wsub({ personId: 'P001', device: 'mobile', loc: { error: 'denied' }, outsideOk: true });
  assert.equal(r.status, 'pending');
  const pend = envL.ss.getSheetByName('לבדיקה'); const notes = pend.getRange(2, 1, pend.getLastRow() - 1, 10).getValues();
  assert.equal(notes[0][8], 'מחוץ לבית הכנסת (~850 מ׳)'); assert.equal(notes[1][8], 'ללא מיקום (לא ניתנה הרשאת מיקום)');
  assert.equal(notes[1][6], 'כהן', 'pending row carries the chosen person\'s name');
  // the review screen suggests the person
  const g = L.adminGetPending(envL.props.ADMIN_TOKEN).groups;
  assert(g.some(x => x.bestId === 'P001'));
  // the shul tablet and gabbai mode are not checked
  assert.equal(wsub({ phone: '0524444444', first: 'א', last: 'טאבלט', device: 'kiosk' }).status, 'created');
  assert.equal(wsub({ phone: '0525555555', first: 'ב', last: 'גבאי', session: lsess, device: '' }).status, 'created');
  // no registrant's position anywhere: outside הגדרות nothing looks like a coordinate, and in הגדרות only the shul's own point
  const all = JSON.stringify(envL.ss.getSheets().filter(s => s.name !== 'הגדרות').map(s => s.data));
  assert(!/30\.13|35\.76/.test(all), 'coordinates must never be stored');
  const coords = (JSON.stringify(envL.ss.getSheetByName('הגדרות').data).match(/30\.13\d*|35\.76\d*/g) || []).map(Number);
  assert.deepEqual(coords.sort(), [SHUL.lat, SHUL.lng].sort(), 'the settings hold the shul point only');
  // gabbai location test
  const t = L.kioskCheckLocation(k, lsess, Object.assign(north(60), { acc: 12 }));
  assert.equal(t.inside, true); assert.equal(t.distance, 60); assert.equal(t.radius, 150);
  assert.throws(() => L.kioskCheckLocation(k, 'bad-session', north(0)), /כניסה מחדש/);
  // without Secrets.gs coordinates the check is off
  assert.equal(G.kioskInit(key).locationCheck, false);
  console.log('location OK');
}

// ---------- Gabbai access: lockout, sessions, changing the code ----------
{
  const envA = makeEnv(); const A = envA.ctx; A.setup();
  assert(/^\d{6}$/.test(A.gabbaiPin_()), 'a new installation gets a random 6-digit code');
  A.setPin_('1234');                                               // an old-style short code
  const k = envA.props.KIOSK_KEY, code = A.gabbaiPin_();
  const w = (fn, ...a) => { A.__webContext = true; try { return A[fn](...a); } finally { A.__webContext = false; } };
  assert.throws(() => w('kioskLogin', k, 'wrong1'), /שגוי/);
  assert.throws(() => w('kioskLogin', k, 'wrong2'), /שגוי/);
  assert.throws(() => w('kioskLogin', k, 'wrong3'), /נעולה ל-60/);
  assert.throws(() => w('kioskLogin', k, code), /בעוד \d+ שניות/, 'even the right code waits during the lockout');
  envA.now.offsetMs += 61 * 1000;                                   // a minute later
  const s1 = w('kioskLogin', k, code);
  assert.equal(s1.weakCode, true, 'a 4-digit code is reported as weak');
  // the session works, logout ends it
  assert.equal(w('kioskInit', k, s1.token).session, true);
  w('kioskLogout', k, s1.token);
  assert.equal(w('kioskInit', k, s1.token).session, false);
  // changing the code: the current one is required, rules apply, everyone is logged out
  const s2 = w('kioskLogin', k, code).token, s3 = w('kioskLogin', k, code).token;
  assert.throws(() => w('gabbaiChangePin', k, s2, code, '12 34'), /רווחים/);
  assert.throws(() => w('gabbaiChangePin', k, s2, code, 'abc'), /לפחות 6/);
  assert.throws(() => w('gabbaiChangePin', k, s2, 'nope', 'testcode9'), /שגוי/);
  w('gabbaiChangePin', k, s2, code, 'testcode9');
  assert.equal(w('kioskInit', k, s3).session, false, 'other sessions end when the code changes');
  assert.throws(() => w('kioskLogin', k, code), /שגוי/);
  const s4 = w('kioskLogin', k, 'testcode9'); assert.equal(s4.weakCode, false);
  assert.equal(A.readSettings_(envA.ss, 'Asia/Jerusalem').pin, 'testcode9');
  assert(!JSON.stringify(envA.ss.getSheets().map(x => x.data)).includes('testcode9'), 'the code is never in the Sheet');
  // an expired session (30 minutes without use)
  envA.now.offsetMs += 31 * 60 * 1000;
  console.log('gabbai access OK');
}

// ---------- Gabbai tools page: every Sheet tool through the web, with a session ----------
{
  const envT = makeEnv(); const T = envT.ctx; T.setup();
  const k = envT.props.KIOSK_KEY, code = envT.ctx.gabbaiPin_();
  const W = (fn, ...a) => { T.__webContext = true; try { return noDates(T[fn](...a)); } finally { T.__webContext = false; } };
  const day = T.todayKey_('Asia/Jerusalem');
  envT.userEdit('הגדרות', 'B6', 0); envT.userEdit('הגדרות', 'B7', 24);
  envT.userEdit('הגדרות', 'B3', T.keyToDate_(T.addDays_(day, -9), 'Asia/Jerusalem'));
  envT.props.WEB_URL = 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec';
  // pages: the tools page is complete; the registration page links to it
  const page = W('doGet', { parameter: { k: k, view: 'gabbai' } }).html;
  assert(page.includes("var KEY = '" + k + "'") && page.includes('function startGabbai') && page.includes('function loadReview'));
  assert(!/__[A-Z]+__|data-include/.test(page), 'no placeholders left in the tools page');
  assert(/TOOLS_URL = 'https:\/\/script\.google\.com\/macros\/s\/AKfyc_EXAMPLE\/exec\?k=\w+&view=gabbai'/.test(W('doGet', { parameter: { k: k } }).html));
  assert(W('doGet', { parameter: { k: 'bad', view: 'gabbai' } }).html.includes('הקישור אינו תקין'));
  // without a session nothing works
  assert.equal(W('gabbaiInit', k, '').session, false);
  ['gabbaiGetPending', 'gabbaiDrawInfo', 'gabbaiFindDuplicates', 'gabbaiLink'].forEach(fn => assert.throws(() => W(fn, k, 'nope'), /כניסה מחדש/, fn));
  assert.throws(() => W('gabbaiWeekly', k, 'nope', ''), /כניסה מחדש/);
  const s = W('kioskLogin', k, code).token;
  const home = W('gabbaiInit', k, s);
  assert.equal(home.session, true); assert.equal(home.pending, 0); assert(home.period && home.period.start);
  // data: three regulars
  const sub = d => T.kioskSubmit(k, Object.assign({ device: 'tablet' }, d));
  const days = [1, 2, 3, 4, 5, 6, 7, 8].map(n => T.addDays_(day, -n)).filter(d => T.dow_(d) !== 6);
  sub({ phone: '0521111111', first: 'משה', last: 'כהן' });
  sub({ phone: '0522222222', first: 'דוד', last: 'לוי' });
  days.forEach(d => sub({ phone: '0521111111', session: s, date: d }));
  // import → review → resolve, all through the web functions
  const parsed = W('gabbaiParseImport', k, s, 'כהן משה\nשניאורסון', days[0]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(W('gabbaiQueueImport', k, s, parsed.rows).added, 2);
  assert.equal(W('gabbaiInit', k, s).pending, 2);
  // the same name on another day: one more entry, but still 2 cards — the tile counts as the list does
  assert.equal(W('gabbaiQueueImport', k, s, [{ date: days[1], name: 'שניאורסון' }]).added, 1);
  assert.equal(W('gabbaiGetPending', k, s).groups.length, 2);
  assert.equal(W('gabbaiInit', k, s).pending, 2, 'tile = cards, not entries');
  assert.equal(T.countPending_(envT.ss), 3, 'the reports still count entries');
  const pend = W('gabbaiGetPending', k, s);
  const cohen = pend.groups.find(g => g.raw === 'כהן משה'), sch = pend.groups.find(g => g.raw === 'שניאורסון');
  assert.equal(cohen.bestId, 'P001');
  const res = W('gabbaiResolve', k, s, [{ gid: cohen.gid, ids: cohen.ids, action: 'person', personId: 'P001' },
                                       { gid: sch.gid, ids: sch.ids, action: 'new', first: '', last: 'שניאורסון', phone: '' }]);
  assert.equal(res.saved, 2);
  // reports: written to the sheet, WhatsApp text returned; no Sheet UI is touched from the web
  const wk = W('gabbaiWeekly', k, s, '');
  assert(wk.text.includes('משה כהן') && envT.ss.getSheetByName(wk.sheet));
  assert.throws(() => W('gabbaiWeekly', k, s, 'not a date'), /אינו תקין/);
  envT.userEdit('הגדרות', 'B4', '');
  assert.throws(() => W('gabbaiFinal', k, s), /תחילת וסוף התקופה/);
  assert.throws(() => W('gabbaiDrawInfo', k, s), /תחילת וסוף התקופה/);
  envT.userEdit('הגדרות', 'B4', T.keyToDate_(T.addDays_(day, 30), 'Asia/Jerusalem'));
  const fin = W('gabbaiFinal', k, s);
  assert(fin.text.includes('(עד היום)') && fin.eligible === 1, JSON.stringify(fin));
  assert.equal(W('gabbaiInit', k, s).period.threshold, 75);
  // report to the Rebbe: names at or above 25% (default), alphabetical, as WhatsApp text
  const reb = W('gabbaiRebbe', k, s);
  const rebNames = reb.text.split('\n').filter(l => /^\d+\. /.test(l)).map(l => l.replace(/^\d+\. /, ''));
  const st = T.computeStats_(T.loadCtx_(envT.ss), T.readSettings_(envT.ss, 'Asia/Jerusalem').start, T.readSettings_(envT.ss, 'Asia/Jerusalem').end);
  const expect = st.rows.filter(r => r.count * 100 >= 25 * st.days.length).sort((a, b) => (a.person.last + ' ' + a.person.first).localeCompare(b.person.last + ' ' + b.person.first, 'he')).map(r => T.displayName_(r.person));
  assert.deepEqual(rebNames, expect); assert.equal(reb.names, expect.length); assert.equal(reb.threshold, 25);
  assert(reb.text.startsWith('*דוח לרבי — ') && rebNames.includes('משה כהן'), reb.text);
  assert(st.rows.some(r => r.count * 100 < 25 * st.days.length && !rebNames.includes(T.displayName_(r.person))), 'someone below 25% is left out');
  // lottery
  const info = W('gabbaiDrawInfo', k, s);
  assert.equal(info.eligible.length, 1); assert.equal(info.eligible[0].name, 'משה כהן'); assert.equal(info.last, null);
  const win = W('gabbaiDraw', k, s);
  assert.equal(win.name, 'משה כהן'); assert.equal(win.among, 1);
  assert.equal(W('gabbaiDrawInfo', k, s).last.name, 'משה כהן');
  // duplicates: "דוד לוי" entered again without a phone
  const ctx = T.loadCtx_(envT.ss);
  const dup = T.createPerson_(ctx, { first: 'דוד', last: 'לוי', phone: '' });
  T.record_(ctx, dup, { date: days[1], source: 'דף רישום', raw: 'דוד לוי', loggedAt: new Date() });
  T.flushCtx_(ctx); T.cacheClear_();
  const pairs = W('gabbaiFindDuplicates', k, s);
  const pair = pairs.find(p => [p.a.id, p.b.id].includes(dup.id));
  assert(pair, JSON.stringify(pairs));
  const mr = W('gabbaiMerge', k, s, [{ keep: 'P002', drop: dup.id }]);
  assert.equal(mr.merged, 1);
  assert(!T.loadCtx_(envT.ss).byId[dup.id], 'the duplicate is gone');
  assert.equal(W('gabbaiFindDuplicates', k, s).filter(p => [p.a.id, p.b.id].includes(dup.id)).length, 0);
  // link
  const ln = W('gabbaiLink', k, s);
  assert.equal(ln.link, 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec?k=' + k);
  assert.equal(ln.tools, ln.link + '&view=gabbai');
  // changing the code keeps this gabbai logged in with a fresh session
  const other = W('kioskLogin', k, code).token;
  const ch = W('gabbaiChangePin', k, s, code, 'testcode9');
  assert.equal(W('gabbaiInit', k, ch.token).session, true);
  assert.equal(W('gabbaiInit', k, other).session, false);
  // &debug=1: the page gets the server's build time; the timed calls report their server share
  assert(/var DEBUG_MS = '\d+';/.test(W('doGet', { parameter: { k: k, debug: '1' } }).html));
  assert(/var DEBUG_MS = '';/.test(W('doGet', { parameter: { k: k } }).html), 'off without &debug=1');
  assert(/DEBUG_MS = '\d+'/.test(W('doGet', { parameter: { k: k, view: 'gabbai', debug: '1' } }).html));
  // moving between the pages keeps the flag (but the link for sharing doesn't get it)
  assert(/TOOLS_URL = '[^']+&view=gabbai&debug=1'/.test(W('doGet', { parameter: { k: k, debug: '1' } }).html), 'כלי גבאי keeps &debug=1');
  assert(/HOME_URL = '[^']+\?k=\w+&debug=1'/.test(W('doGet', { parameter: { k: k, view: 'gabbai', debug: '1' } }).html), 'back to registration keeps it');
  assert(!/debug=1/.test(W('doGet', { parameter: { k: k } }).html.match(/TOOLS_URL = '[^']*'/)[0]), 'not added without the flag');
  assert(!/debug/.test(W('gabbaiLink', k, ch.token).link), 'the link for sharing stays clean');
  assert.equal(typeof W('kioskInit', k)._ms, 'number');
  // today's data comes with the page (no second call); safe inside <script>
  const kp = W('doGet', { parameter: { k: k } }).html;
  const initJson = kp.match(/var INIT = (\{.*\});/)[1];
  const init = JSON.parse(initJson);
  assert.equal(init.today, W('kioskInit', k).today); assert(Array.isArray(init.roster) && init.roster.length >= 2);
  assert(!/<\/script/i.test(initJson) && !/0521111111|0522222222/.test(initJson), 'no </script> and no phone numbers in the page'); assert.equal(typeof W('gabbaiInit', k, '')._ms, 'number');
  console.log('gabbai tools OK');
}

// ---------- Shul location in the הגדרות sheet: set by the gabbai; radius; GPS tolerance ----------
{
  const SH0 = { lat: 30.1357924, lng: 35.7654321 };
  const at = (p, m) => ({ lat: p.lat + m / 111320, lng: p.lng });                 // m metres north of p
  const envS = makeEnv(); const S2 = envS.ctx; S2.setup();
  const k = envS.props.KIOSK_KEY, code = S2.gabbaiPin_();
  const W = (fn, ...a) => { S2.__webContext = true; try { return noDates(S2[fn](...a)); } finally { S2.__webContext = false; } };
  const cell = label => { const r = envS.ss.getSheetByName('הגדרות').data.find(x => x[0] === label); return r ? r[1] : undefined; };
  const s = W('kioskLogin', k, code).token;
  assert.throws(() => W('gabbaiShulInfo', k, 'nope'), /כניסה מחדש/);
  let info = W('gabbaiShulInfo', k, s);
  assert.equal(info.configured, false, 'a new installation has no location check');
  assert.equal(W('kioskInit', k).locationCheck, false);
  assert.throws(() => W('gabbaiSetShulRadius', k, s, 60, ''), /קודם קובעים/);
  // a vague reading is refused; a precise one is written to the sheet with a note
  assert.throws(() => W('gabbaiSetShulLocation', k, s, Object.assign({}, SH0, { acc: 80 })), /לא מדויקת/);
  info = W('gabbaiSetShulLocation', k, s, Object.assign({}, SH0, { acc: 9 }));
  assert.equal(info.configured, true); assert.equal(info.radius, 50); assert.equal(info.tolUsed, 25); assert(/נמדד בכלי הגבאי.*±9/.test(info.note));
  assert.equal(cell('מיקום בית הכנסת — קו רוחב'), SH0.lat); assert.equal(cell('רדיוס מותר (מטרים)'), 50);
  assert.equal(W('kioskInit', k).locationCheck, true);
  // radius 40, tolerance empty = half: a house 84 m away with ±30 m is outside; 50 m with ±15 m inside
  assert.throws(() => W('gabbaiSetShulRadius', k, s, 10, ''), /בין 20 ל-1000/);
  assert.throws(() => W('gabbaiSetShulRadius', k, s, 40, -3), /סטיית ה-GPS/);
  info = W('gabbaiSetShulRadius', k, s, 40, '');
  assert.equal(info.radius, 40); assert.equal(info.tol, null); assert.equal(info.tolUsed, 20);
  let c = W('gabbaiCheckLocation', k, s, Object.assign(at(SH0, 84), { acc: 30 }));
  assert.equal(c.inside, false); assert.equal(c.distance, 84); assert.equal(c.tol, 20);
  assert.equal(W('gabbaiCheckLocation', k, s, Object.assign(at(SH0, 50), { acc: 15 })).inside, true);
  // an explicit tolerance
  info = W('gabbaiSetShulRadius', k, s, 40, 50);
  assert.equal(info.tol, 50); assert.equal(cell('סטיית GPS מותרת (מטרים)'), 50);
  assert.equal(W('gabbaiCheckLocation', k, s, Object.assign(at(SH0, 84), { acc: 60 })).inside, true, '84 ≤ 40 + min(60, 50)');
  info = W('gabbaiSetShulRadius', k, s, 40, 0);
  assert.equal(W('gabbaiCheckLocation', k, s, Object.assign(at(SH0, 45), { acc: 30 })).inside, false, 'tolerance 0: the radius only');
  // registrations follow the sheet
  envS.userEdit('הגדרות', 'B6', 0); envS.userEdit('הגדרות', 'B7', 24);
  const r = S2.kioskSubmit(k, { phone: '0521111111', first: 'משה', last: 'כהן', device: 'mobile', loc: Object.assign(at(SH0, 84), { acc: 30 }) });
  assert.equal(r.where, 'outside');
  // a manual edit of the sheet counts too
  envS.userEdit('הגדרות', 'B10', 200);
  assert.equal(W('gabbaiShulInfo', k, s).radius, 200);
  // turning the check off
  info = W('gabbaiClearShulLocation', k, s);
  assert.equal(info.configured, false); assert.equal(cell('מיקום בית הכנסת — קו רוחב'), '');
  assert.equal(W('kioskInit', k).locationCheck, false);
  console.log('shul location OK');
}

// ---------- setup() moves settings from older versions ----------
{
  // An older installation: code and address rows in the sheet, the shul in Secrets.gs, a threshold there too.
  const envM = makeEnv({ secrets: { gabbaiPin: 'oldcode77', shulLat: '30.1357924', shulLng: '35.7654321', shulRadius: 150, lotteryThreshold: '80' } });
  const M = envM.ctx;
  const st = envM.ss.insertSheet('הגדרות');
  const today = M.todayKey_('Asia/Jerusalem');
  [['הגדרה', 'ערך', 'הסבר', '', 'ימים ללא מניין (תאריך אחד בכל תא)'],
   ['שם המניין', 'מניין לדוגמה', 'מוצג בראש דף הרישום', '', M.keyToDate_(M.addDays_(today, 3), 'Asia/Jerusalem')],
   ['תחילת התקופה', M.keyToDate_(today, 'Asia/Jerusalem'), ''], ['סוף התקופה', M.keyToDate_(M.addDays_(today, 20), 'Asia/Jerusalem'), ''],
   ['אחוז נוכחות מינימלי להגרלה', 75, ''], ['רישום עצמי פתוח משעה', 8, ''], ['רישום עצמי פתוח עד שעה', 11, ''],
   ['קוד גבאי', '4567', 'old'], ['כתובת דף הרישום (Web app)', 'https://script.google.com/macros/s/OLD/exec', ''],
   ['הערה שלי', 'משהו', 'שורה שהוספתי']].forEach((row, i) => row.forEach((v, j) => st.set(i + 1, j + 1, v)));
  // before setup: the old places still work
  let s0 = M.readSettings_(envM.ss, 'Asia/Jerusalem');
  assert.equal(s0.pin, 'oldcode77'); assert.equal(M.shulArea_().radius, 150);
  M.setup();
  M.shulArea_.v = undefined;
  const s1 = M.readSettings_(envM.ss, 'Asia/Jerusalem');
  assert.equal(M.gabbaiPin_(), 'oldcode77', 'the code moves (Secrets.gs wins over the old row) and stays the same');
  assert.equal(s1.name, 'מניין לדוגמה'); assert.equal(s1.from, 8); assert.equal(s1.to, 11); assert.equal(s1.threshold, 80);
  assert.equal(s1.start, today); assert.equal(s1.excluded.size, 1, 'no-minyan dates kept');
  const a = M.shulArea_(); assert.equal(a.lat, 30.1357924); assert.equal(a.radius, 150);
  const labels = st.data.map(r => r[0]).filter(Boolean);
  assert(!labels.includes('קוד גבאי') && !labels.includes('כתובת דף הרישום (Web app)'), 'old rows removed');
  assert(labels.includes('הערה שלי'), 'the user\'s own rows are kept');
  assert(!JSON.stringify(st.data).includes('oldcode77') && !JSON.stringify(st.data).includes('4567'), 'no code in the Sheet');
  assert(/Secrets\.gs/.test(envM.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'the closing message says what moved');
  // running setup again changes nothing — not even a threshold the gabbai changed since
  envM.userEdit('הגדרות', 'B5', 70);
  const before = JSON.stringify(st.data);
  M.setup();
  assert.equal(JSON.stringify(st.data), before);
  assert.equal(M.readSettings_(envM.ss, 'Asia/Jerusalem').threshold, 70);
  // the gabbai's own measurement (older version: script properties) wins over Secrets.gs
  const envP = makeEnv({ secrets: { shulLat: '30.1', shulLng: '35.7' } }); const P = envP.ctx;
  envP.props.SHUL_AREA = JSON.stringify({ lat: 30.13579, lng: 35.76543, radius: 45, acc: 6, setAt: '21/10/2026' });
  P.setup(); P.shulArea_.v = undefined;
  assert.equal(P.shulArea_().radius, 45); assert(/21\/10\/2026/.test(P.shulArea_().note));
  assert.equal(envP.props.SHUL_AREA, undefined, 'the old property is removed');
  console.log('settings migration OK');
}

// ---------- "פעילות" instead of "מניין": a Sheet with the old labels works before setup and is relabelled by it ----------
{
  const envR = makeEnv(); const R = envR.ctx; R.setup();
  const st = envR.ss.getSheetByName('הגדרות'), tz = 'Asia/Jerusalem';
  const at = l => st.data.findIndex(x => x[0] === l) + 1;
  const OLD = { 'שם הפעילות': 'שם המניין', 'ימי הפעילות': 'ימי המניין', 'חשבון Google של הפעילות': 'חשבון Google של המניין' };
  const order = () => st.data.map(x => x[0]).filter(Boolean);
  const labels = order();
  // back to how the previous version left it: labels, notes, heading, the protection's name
  Object.keys(OLD).forEach(l => st.set(at(l), 1, OLD[l]));
  st.set(at('שם המניין'), 2, 'מניין שחרית'); st.set(at('ימי המניין'), 2, 'א-ה');
  st.set(at('אחוז נוכחות מינימלי להגרלה'), 3, '75 = משתתפים בהגרלה מי שהגיע ל-75% מימי המניין ומעלה. 0 = ללא הגרלה (כבוי)');
  st.set(at('ימי המניין'), 3, 'הימים בשבוע שבהם יש מניין, באותיות: א ב ג ד ה ו (ראשון עד שישי), או א-ה. מניין גם במוצאי שבת: מוסיפים ש. רק בימים אלה יש רישום והם נספרים');
  st.set(at('שם הגבאי'), 3, 'הערה שלי על המניין');
  st.set(1, 5, 'ימים ללא מניין (תאריך אחד בכל תא)');
  const off = R.addDays_(R.todayKey_(tz), 3); st.set(2, 5, R.keyToDate_(off, tz));
  st.getProtections('RANGE').forEach(p => p.setDescription('חשבון Google של המניין — נרשם אוטומטית'));
  R.cacheClear_();
  const check = when => {
    const s = R.readSettings_(envR.ss, tz);
    assert.equal(s.name, 'מניין שחרית', when); assert.deepEqual(Array.from(s.days), [0, 1, 2, 3, 4], when); assert(s.excluded.has(off), when);
  };
  check('old labels, before setup');
  // saving before setup writes into the old rows, without adding new ones
  const rows = order().length; R.setSettings_({ 'שם הפעילות': 'מניין לדוגמה' });
  assert.equal(order().length, rows); assert.equal(st.data[at('שם המניין') - 1][1], 'מניין לדוגמה');
  R.setSettings_({ 'שם הפעילות': 'מניין שחרית' });
  envR.userEdit('הגדרות', 'B' + at('חשבון Google של המניין'), 'x@example.com');
  assert.equal(st.data[at('חשבון Google של המניין') - 1][1], 'minyan-owner@example.com', 'the account row is guarded under its old label too');
  R.setup();
  check('after setup');
  assert.deepEqual(order(), labels, 'the new labels, in their places, and no row twice');
  assert(/מימי הפעילות/.test(st.data[at('אחוז נוכחות מינימלי להגרלה') - 1][2]));
  assert(!/מניין/.test(st.data[at('ימי הפעילות') - 1][2])); assert.equal(st.data[at('שם הגבאי') - 1][2], 'הערה שלי על המניין', "the user's own note stays");
  assert.equal(st.data[0][4], 'ימים ללא פעילות (תאריך אחד בכל תא)');
  const locks = st.getProtections('RANGE'); assert.equal(locks.length, 1); assert.equal(locks[0].getDescription(), 'חשבון Google של הפעילות — נרשם אוטומטית');
  const was = JSON.stringify(st.data); R.setup(); assert.equal(JSON.stringify(st.data), was, 'again: no change');
  // the word is gone from the interface: only the old labels (Wording.gs), and the WhatsApp words, may keep it
  const fs = require('fs'), path = require('path'), left = [];
  (function walk(d) { fs.readdirSync(d, { withFileTypes: true }).forEach(x => {
    const f = path.join(d, x.name);
    if (x.isDirectory()) return walk(f);
    if (/^(Secrets|Maintainer|Wording)\.gs/.test(x.name)) return;
    fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => { if (/מניין/.test(l) && !/STOPWORDS/.test(l)) left.push(x.name + ':' + (i + 1) + ' ' + l.trim()); });
  }); })(path.join(__dirname, '..', 'src'));
  assert.deepEqual(left, []);
  console.log('activity wording OK');
}

// ---------- Gabbai settings screen: name, hours, period, threshold, no-minyan days ----------
{
  const envG = makeEnv(); const Q = envG.ctx; Q.setup();
  const k = envG.props.KIOSK_KEY;
  const W = (fn, ...a) => { Q.__webContext = true; try { return noDates(Q[fn](...a)); } finally { Q.__webContext = false; } };
  const s = W('kioskLogin', k, Q.gabbaiPin_()).token;
  assert.throws(() => W('gabbaiSettings', k, 'x'), /כניסה מחדש/);
  let g = W('gabbaiSettings', k, s);
  assert.equal(g.from, 5); assert.equal(g.to, 11); assert.equal(g.threshold, 75); assert.equal(g.name, 'פעילות חדשה');
  assert.equal(g.rebbe, 25, 'report to the Rebbe: 25% by default');
  const base = { name: 'מניין לדוגמה', from: 8, to: 11, start: g.start, end: g.end, threshold: 70, rebbe: 30 };
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { rebbe: 101 })), /לדוח לרבי/);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { from: 11, to: 8 })), /שעות הרישום/);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { start: g.end, end: g.start })), /אחרי סופה/);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { threshold: -1 })), /בין 0 \(כבוי\) ל-100/);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { name: ' ' })), /חסר שם/);
  g = W('gabbaiSaveSettings', k, s, base);
  assert.equal(g.from, 8); assert.equal(g.threshold, 70); assert.equal(g.name, 'מניין לדוגמה');
  assert.equal(g.rebbe, 30); assert.equal(Q.readSettings_(envG.ss, 'Asia/Jerusalem').rebbe, 30);
  assert.equal(W('kioskInit', k).name, 'מניין לדוגמה');
  const d1 = Q.addDays_(g.today, 2), d2 = Q.addDays_(g.today, -3);
  g = W('gabbaiSetNoMinyan', k, s, [d1, d2]);
  assert.deepEqual(g.excluded, [d2, d1].sort());
  assert.throws(() => W('gabbaiSetNoMinyan', k, s, ['not a date']), /אינו תקין/);
  g = W('gabbaiSetNoMinyan', k, s, [d1]);
  assert.deepEqual(g.excluded, [d1]);
  assert(Q.loadCtx_(envG.ss).excluded.has(d1));
  // half hours: 8:30–11:00
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { from: 8.25, to: 11 })), /חצי שעה/);
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { from: 8.5, to: 11 }));
  assert.equal(g.from, 8.5); assert.equal(g.to, 11);
  const hourCell = label => envG.ss.getSheetByName('הגדרות').data.find(x => x[0] === label)[1];
  assert.equal(hourCell('רישום עצמי פתוח משעה'), '8:30', 'written as text, as the gabbai would type it');
  assert.equal(hourCell('רישום עצמי פתוח עד שעה'), '11:00');
  // what a gabbai may type into the sheet
  const tz = 'Asia/Jerusalem';
  assert.equal(Q.parseHour_('8:30', null, tz), 8.5); assert.equal(Q.parseHour_('08:30', null, tz), 8.5);
  assert.equal(Q.parseHour_(8.5, null, tz), 8.5); assert.equal(Q.parseHour_('9', null, tz), 9); assert.equal(Q.parseHour_('9.5', null, tz), 9.5);
  assert.equal(Q.parseHour_(new Q.Date('2026-10-25T06:30:00Z'), null, tz), 8.5, 'a time typed into a cell (Sheets makes it a Date)');
  assert.equal(Q.parseHour_('abc', 5, tz), 5); assert.equal(Q.parseHour_('25:00', 5, tz), 5);
  assert.equal(Q.fmtHour_(8.5), '8:30'); assert.equal(Q.fmtHour_(11), '11:00'); assert.equal(Q.fmtHour_(0), '0:00');
  envG.userEdit('הגדרות', 'B6', '9:30');
  assert.equal(Q.readSettings_(envG.ss, tz).from, 9.5);
  // open/closed by the half hour
  const t = Q.Utilities.formatDate(new Q.Date(), tz, 'H:mm').split(':'), nowH = Number(t[0]) + Number(t[1]) / 60;
  const slot = Math.floor(nowH * 2) / 2;
  assert.equal(Q.isOpenHour_({ from: slot, to: slot + 0.5 }, tz), true);
  assert.equal(Q.isOpenHour_({ from: slot + 0.5, to: slot + 1 }, tz), false);
  // the closed message shows the half hour
  envG.userEdit('הגדרות', 'B6', Q.fmtHour_(slot + 0.5)); envG.userEdit('הגדרות', 'B7', Q.fmtHour_(slot + 1));
  const closed = Q.kioskSubmit(k, { first: 'א', last: 'ב', device: 'mobile' });
  assert.equal(closed.ok, false); assert(closed.message.includes(Q.fmtHour_(slot + 0.5)), closed.message);
  assert(/:30|:00/.test(closed.message));
  // ---- 0 = off: lottery and report to the Rebbe ----
  envG.userEdit('הגדרות', 'B6', '0:00'); envG.userEdit('הגדרות', 'B7', '24:00');
  Q.kioskSubmit(k, { phone: '0521111111', first: 'משה', last: 'כהן', device: 'tablet' });
  envG.userEdit('הגדרות', 'B3', Q.keyToDate_(Q.addDays_(g.today, -5), tz));      // registration only within the period
  for (let n = 1; n <= 3; n++) { const d = Q.addDays_(g.today, -n); if (Q.dow_(d) !== 6) Q.kioskSubmit(k, { phone: '0521111111', session: s, date: d }); }
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { start: Q.addDays_(g.today, -5), threshold: 0, rebbe: 0 }));
  assert.equal(g.threshold, 0); assert.equal(g.rebbe, 0);
  let init = W('gabbaiInit', k, s);
  assert.equal(init.lotteryOn, false); assert.equal(init.rebbeOn, false);
  assert.throws(() => W('gabbaiDrawInfo', k, s), /ההגרלה כבויה/);
  assert.throws(() => W('gabbaiDraw', k, s), /ההגרלה כבויה/);
  assert.throws(() => W('gabbaiRebbe', k, s), /הדוח לרבי כבוי/);
  const fin = W('gabbaiFinal', k, s);
  assert(!/✓|בהגרלה|משתתף/.test(fin.text), 'summary without lottery marks:\n' + fin.text);
  assert(/משה כהן — \d+\/\d+$/m.test(fin.text));
  const pst = Q.personStats_(Q.loadCtx_(envG.ss), 'P001');
  assert(pst && pst.count >= 1 && pst.eligible === false, 'no "✓ עומד בתנאי ההגרלה" on the page: ' + JSON.stringify(pst));
  // the Sheet menu: still there, marked; choosing it explains
  Q.onOpen();
  Q.menuDraw(); assert(/ההגרלה כבויה/.test(envG.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  Q.menuRebbe(); assert(/הדוח לרבי כבוי/.test(envG.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  // back on
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { start: Q.addDays_(g.today, -5), threshold: 50, rebbe: 25 }));
  init = W('gabbaiInit', k, s);
  assert.equal(init.lotteryOn, true); assert.equal(init.rebbeOn, true);
  assert(W('gabbaiDrawInfo', k, s).eligible.length >= 1);
  assert(/משה כהן/.test(W('gabbaiRebbe', k, s).text));
  console.log('gabbai settings OK');
}

// ---------- Minyan weekdays (ימי הפעילות): which days count and when registration is open ----------
{
  const envD = makeEnv(); const Q = envD.ctx; Q.setup();
  const k = envD.props.KIOSK_KEY, tz = 'Asia/Jerusalem';
  const W = (fn, ...a) => { Q.__webContext = true; try { return noDates(Q[fn](...a)); } finally { Q.__webContext = false; } };
  const s = W('kioskLogin', k, Q.gabbaiPin_()).token;
  // what a gabbai may write in the sheet
  const P = v => Q.parseDays_(v) && Array.from(Q.parseDays_(v));
  assert.deepEqual(P('א ב ג ד ה'), [0, 1, 2, 3, 4]); assert.deepEqual(P('א-ה'), [0, 1, 2, 3, 4]);
  assert.deepEqual(P('א׳–ה׳'), [0, 1, 2, 3, 4]); assert.deepEqual(P('א,ג, ו'), [0, 2, 5]);
  assert.equal(Q.parseDays_(''), null);
  assert.deepEqual(P('ש'), [6]); assert.deepEqual(P('א-ש'), [0, 1, 2, 3, 4, 5, 6]); assert.deepEqual(P('ה, ו, שבת'), [4, 5, 6]);
  assert.deepEqual(P('ה, מוצאי שבת'), [4, 6]); assert.deepEqual(P('א-ו מוצ״ש'), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(Q.daysLabel_([0, 1, 2, 3, 4, 5, 6]), 'א׳–מוצאי שבת'); assert.equal(Q.daysLabel_([0, 6]), 'א׳, מוצאי שבת');
  assert.equal(Q.daysLabel_([0, 1, 2, 3, 4, 5]), 'א׳–ו׳'); assert.equal(Q.daysLabel_([0, 2]), 'א׳, ג׳');
  // default: Sunday to Friday, written in the sheet
  const sh = envD.ss.getSheetByName('הגדרות');
  const row = sh.data.findIndex(x => x[0] === 'ימי הפעילות') + 1;
  assert(row > 0, 'the setting row exists'); assert.equal(sh.data[row - 1][1], 'א ב ג ד ה ו');
  assert.equal(row, sh.data.findIndex(x => x[0] === 'אחוז נוכחות מינימלי לדוח לרבי') + 2, 'added at the end');
  assert.deepEqual(Array.from(Q.readSettings_(envD.ss, tz).days), [0, 1, 2, 3, 4, 5]);
  Q.setup(); assert.equal(sh.data[row - 1][1], 'א ב ג ד ה ו', 'setup keeps the value');
  envD.userEdit('הגדרות', 'B' + row, 'garbage');
  assert.deepEqual(Array.from(Q.readSettings_(envD.ss, tz).days), [0, 1, 2, 3, 4, 5], 'unreadable → the default');
  // the tools screen
  let g = W('gabbaiSettings', k, s);
  assert.deepEqual(g.days, [0, 1, 2, 3, 4, 5]);
  const base = { name: g.name, from: 0, to: 24, start: Q.addDays_(g.today, -13), end: g.end, threshold: 50, rebbe: 25 };
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { days: [] })), /לפחות יום פעילות אחד/);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { days: [7] })), /לפחות יום פעילות אחד/, 'not a weekday: dropped');
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { days: [4, 0, 1, 2, 3] }));
  assert.deepEqual(g.days, [0, 1, 2, 3, 4]); assert.equal(sh.data[row - 1][1], 'א ב ג ד ה');
  g = W('gabbaiSaveSettings', k, s, base);
  assert.deepEqual(g.days, [0, 1, 2, 3, 4], 'left out → unchanged');
  // a Friday is not counted, and can't be registered or imported
  let fri = ''; for (let n = 1; n <= 7; n++) { const d = Q.addDays_(g.today, -n); if (Q.dow_(d) === 5) fri = d; }
  const st = Q.computeStats_(Q.loadCtx_(envD.ss), base.start, g.today);
  assert(st.days.length >= 8 && st.days.every(d => Q.dow_(d) <= 4), 'only Sunday–Thursday count: ' + st.days.join(','));
  W('kioskSubmit', k, { phone: '0521111111', first: 'משה', last: 'כהן', session: s, date: Q.addDays_(fri, -1) });
  const r = W('kioskSubmit', k, { phone: '0521111111', session: s, date: fri });
  assert.equal(r.ok, false); assert(/ביום זה אין פעילות.*א׳–ה׳/.test(r.message), r.message);
  const imp = W('gabbaiParseImport', k, s, fri.slice(8, 10) + '.' + fri.slice(5, 7) + ': לוי', '');
  assert.equal(imp.dateInfo[fri].offDay, true); assert.deepEqual(imp.days, [0, 1, 2, 3, 4]);
  assert.equal(W('gabbaiQueueImport', k, s, imp.rows).rejected, 1);
  // today: closed when today isn't a minyan day
  const dw = Q.dow_(g.today);
  if (dw !== 6) {
    const others = [0, 1, 2, 3, 4, 5].filter(x => x !== dw);
    W('gabbaiSaveSettings', k, s, Object.assign({}, base, { days: others }));
    const init = W('kioskInit', k, '');
    assert.equal(init.minyanDay, false); assert.deepEqual(init.days, others);
    const self = W('kioskSubmit', k, { first: 'א', last: 'ב', device: 'mobile' });
    assert.equal(self.ok, false); assert(/^היום אין פעילות/.test(self.message), self.message);
    W('gabbaiSaveSettings', k, s, Object.assign({}, base, { days: [dw] }));
    assert.equal(W('kioskInit', k, '').minyanDay, true);
  }
  console.log('minyan weekdays OK');
  // the gabbai's details for the QR sign (and the developer's)
  let ln = W('gabbaiLink', k, s);
  assert.deepEqual(ln.gabbai, { name: '', phone: '' }); assert.equal(ln.dev.name, 'אלכס וקסלר'); assert.equal(ln.name, g.name);
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { gabbaiPhone: '123' })), /טלפון הגבאי אינו תקין/);
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { gabbaiName: ' ישראל  ישראלי ', gabbaiPhone: '0501112233' }));
  assert.equal(g.gabbaiName, 'ישראל ישראלי'); assert.equal(g.gabbaiPhone, '050-1112233');
  const gRow = label => sh.data.find(x => x[0] === label);
  assert.equal(gRow('טלפון הגבאי')[1], '050-1112233', 'kept as text');
  assert(sh.data.findIndex(x => x[0] === 'טלפון הגבאי') > sh.data.findIndex(x => x[0] === 'ימי הפעילות'), 'new rows at the end');
  ln = W('gabbaiLink', k, s);
  assert.deepEqual(ln.gabbai, { name: 'ישראל ישראלי', phone: '050-1112233' });
  g = W('gabbaiSaveSettings', k, s, base);
  assert.equal(g.gabbaiPhone, '050-1112233', 'left out → unchanged');
  envD.userEdit('הגדרות', 'B' + (sh.data.findIndex(x => x[0] === 'טלפון הגבאי') + 1), 501112233);   // Sheets made it a number
  assert.equal(Q.readSettings_(envD.ss, tz).gabbaiPhone, '050-1112233');
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { gabbaiName: '', gabbaiPhone: '' }));
  assert.equal(g.gabbaiName, ''); assert.equal(g.gabbaiPhone, '');
  // the lottery's prize (for the QR sign) and the sign's data
  g = W('gabbaiSaveSettings', k, s, Object.assign({}, base, { prize: ' 770$ לטיסה  לרבי ' }));
  assert.equal(g.prize, '770$ לטיסה לרבי'); assert.equal(gRow('פרס ההגרלה')[1], '770$ לטיסה לרבי', 'kept as text');
  assert(sh.data.findIndex(x => x[0] === 'פרס ההגרלה') > sh.data.findIndex(x => x[0] === 'טלפון הגבאי'), 'a new row at the end');
  assert.throws(() => W('gabbaiSaveSettings', k, s, Object.assign({}, base, { prize: 'x'.repeat(61) })), /ארוך מדי/);
  ln = W('gabbaiLink', k, s);
  assert.equal(ln.prize, '770$ לטיסה לרבי'); assert.equal(ln.threshold, base.threshold); assert.equal(ln.rebbe, base.rebbe);
  assert.equal(ln.from, Q.hebDateLong_(base.start)); assert(/^[א-ת״׳]+ ב[א-ת]/.test(ln.from), ln.from);
  assert.equal(Q.hebDateLong_('2026-10-26'), 'ט״ו בחשוון תשפ״ז'); assert.equal(Q.hebDateLong_('2027-02-25'), 'י״ח באדר א׳ תשפ״ז');
  g = W('gabbaiSaveSettings', k, s, base); assert.equal(g.prize, '770$ לטיסה לרבי', 'left out → unchanged');
  console.log('gabbai details OK');
}

// ---------- A copy made from the template: own key, own gabbai code, address pasted once ----------
{
  // the template: code only, never set up — a copy opens with a pointer to the first step
  const envC = makeEnv(); const Q = envC.ctx;
  Q.onOpen();
  assert(envC.log.some(l => l[0] === 'toast' && /הגדרה ראשונית/.test(l[1])), 'a fresh copy points to setup');
  // what the web-app address may look like when pasted
  assert.equal(Q.parseWebUrl_(' https://script.google.com/macros/s/AKfycbEXAMPLE_example-123/exec?usp=sharing '), 'https://script.google.com/macros/s/AKfycbEXAMPLE_example-123/exec');
  assert.equal(Q.parseWebUrl_('https://script.google.com/a/macros/example.org/s/AKfycbEXAMPLE_example-123/exec'), 'https://script.google.com/a/macros/example.org/s/AKfycbEXAMPLE_example-123/exec');
  assert.equal(Q.parseWebUrl_('AKfycbEXAMPLE_example-123'), 'https://script.google.com/macros/s/AKfycbEXAMPLE_example-123/exec');
  assert.equal(Q.parseWebUrl_('https://docs.google.com/spreadsheets/d/x/edit'), '');
  assert.equal(Q.parseWebUrl_(''), '');
  // setup in the copy, then the address: not known yet → setup says how to publish; the link asks for it
  Q.setup();
  assert(/פריסה חדשה/.test(envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'setup explains how to publish');
  assert(/קוד הגבאי הראשוני: \d{6}/.test(envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'the new code is shown once');
  assert(/כתובת דף הרישום \(הדבקה\)/.test(envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'setup says where to paste');
  envC.ui.nextPromptButton = 'CANCEL'; Q.menuKioskLink();
  assert(!envC.log.some(l => l[0] === 'dialog'), 'cancelled: no link');
  envC.ui.nextPromptButton = 'OK'; envC.ui.nextPrompt = 'not an address'; Q.menuKioskLink();
  assert(/אינה תקינה/.test(envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  envC.ui.nextPrompt = 'https://script.google.com/macros/s/AKfycbCOPY_example_0001/exec';
  Q.menuKioskLink();
  assert(envC.log.some(l => l[0] === 'dialog'), 'the link dialog opens after pasting');
  const key1 = Q.kioskKey_(), pin1 = Q.gabbaiPin_();
  assert.equal(Q.kioskLink_(Q.readSettings_(envC.ss, 'Asia/Jerusalem')), 'https://script.google.com/macros/s/AKfycbCOPY_example_0001/exec?k=' + key1);
  const n = envC.log.length; Q.menuKioskLink();
  assert(!envC.log.slice(n).some(l => l[0] === 'prompt'), 'asked only once');
  envC.ui.nextPrompt = 'https://script.google.com/macros/s/AKfycbCOPY_example_0002/exec'; Q.menuWebUrl();
  assert(/AKfycbCOPY_example_0002\/exec\?k=/.test(envC.ui.lastDialog), 'the address can be replaced');
  envC.ui.nextPrompt = 'https://script.google.com/macros/s/AKfycbCOPY_example_0001/exec'; Q.menuWebUrl();
  Q.setup();
  assert.equal(Q.kioskKey_(), key1, 'setup again: same key'); assert.equal(Q.gabbaiPin_(), pin1, 'same code');
  assert(/קישור לדף הרישום/.test(envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  // this Sheet copied again (hidden values copied along): the copy gets everything new
  envC.ss.id = 'ss-copy';
  Q.setup();
  const last = envC.log.filter(l => l[0] === 'alert').slice(-1)[0][1];
  assert(/זהו עותק/.test(last), last);
  assert.notEqual(Q.kioskKey_(), key1, 'a new page key'); assert.notEqual(Q.gabbaiPin_(), pin1, 'a new gabbai code');
  assert.equal(envC.props.WEB_URL, undefined, "the original's address is not used");
  assert(/פריסה חדשה/.test(last), 'and is told to publish its own page');
  // the original's old link doesn't open the copy's page
  const bad = Q.doGet({ parameter: { k: key1 } }).html;
  assert(!bad.includes('kioskSubmit') && bad === Q.doGet({ parameter: { k: 'x' } }).html, "the original's key opens only the bad-link page");
  console.log('template copies OK');
}

// ---------- Alerts to the maintainer (Notify.gs → an email to his Gmail) ----------
{
  // without Maintainer.gs (the template, its copies before deploy-all): nothing is sent
  const env0 = makeEnv(); env0.ctx.setup();
  assert.equal(env0.ctx.reportError_('x', 'TypeError: boom'), false); env0.ctx.dailyCheck();
  assert.equal(env0.sent.length, 0, 'no channel, no messages');
  assert.equal(env0.triggers.filter(t => t.getHandlerFunction() === 'dailyCheck').length, 1, 'the daily check is set up anyway');

  const envN = makeEnv({ maintainer: { email: 'maintainer@example.com', minyan: 'shulA' } }); const N = envN.ctx;
  N.setup();
  const k = envN.props.KIOSK_KEY, tz = 'Asia/Jerusalem', today = N.todayKey_(tz);
  // setup: one daily trigger, at 22, also when run again
  N.setup();
  const daily = envN.triggers.filter(t => t.getHandlerFunction() === 'dailyCheck');
  assert.equal(daily.length, 1); assert.equal(daily[0].spec.hour, 22); assert.equal(daily[0].spec.days, 1);
  assert(envN.log.some(l => l[0] === 'alert' && /בדיקה יומית/.test(l[1])), 'setup says so (first time)');
  // an unexpected error from a page: sent at once, with the minyan's name; the same one not again within the hour
  assert.equal(N.clientError('wrong-key', { kind: 'page', message: 'x' }), false, 'only with the page key');
  assert.equal(N.clientError(k, { kind: 'call', page: 'kiosk', where: 'kioskSubmit', message: 'TypeError: Cannot read properties of undefined (reading \'id\')' }), true);
  assert.equal(envN.sent.length, 1);
  const m = envN.sent[0];
  assert.equal(m.to, 'maintainer@example.com'); assert.equal(m.name, 'פעילות — התראות');
  assert(/^⚠ shulA · פעילות חדשה$/.test(m.subject), m.subject);
  assert(/\nחשבון: minyan-owner@example\.com\n/.test(m.body), 'which Google account: ' + m.body); assert(/kiosk · kioskSubmit: TypeError/.test(m.body), m.body);
  assert(/הגיליון: https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(m.body), 'a link to the Sheet');
  N.clientError(k, { kind: 'call', page: 'kiosk', where: 'kioskSubmit', message: 'TypeError: Cannot read properties of undefined (reading \'id\')' });
  assert.equal(envN.sent.length, 1, 'once an hour');
  // the app's own Hebrew messages are not errors; a page script error always is (with the admin token too)
  assert.equal(N.clientError(k, { kind: 'call', where: 'kioskLogin', message: 'קוד שגוי' }), false);
  assert.equal(N.clientError(N.adminToken_(), { kind: 'page', page: 'admin', where: 'main.js:12', message: 'ReferenceError: x is not defined' }), true);
  // no personal data: long numbers masked
  N.reportError_('kioskSubmit', 'failed for 052-123-4567 at 30.1357924,35.7654321');
  const last = envN.sent[envN.sent.length - 1].body;
  assert(!/123-4567|9857703|8582831/.test(last), last);
  // the page failing to build
  const real = N.doGet_; N.doGet_ = () => { throw new Error('Exception: Service Spreadsheets failed'); };
  assert.throws(() => N.doGet({ parameter: { k: k } }), /Service Spreadsheets failed/);
  N.doGet_ = real;
  assert(/doGet: Exception: Service Spreadsheets failed/.test(envN.sent[envN.sent.length - 1].body));
  // mail refused (e.g. the daily quota): nothing breaks, and the test alert says why
  envN.mail.fail = 'Exception: Service invoked too many times for one day: email.';
  assert.equal(N.reportError_('x', 'Error: another'), false); assert(/too many times/.test(N.notify_.why), N.notify_.why);
  N.menuTestAlert(); assert(/הסיבה.*too many times/.test(envN.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'the test alert says why');
  envN.mail.fail = '';

  // the daily check: nothing to say → nothing sent
  const sh = envN.ss.getSheetByName('הגדרות');
  const row = label => sh.data.findIndex(x => x[0] === label) + 1;
  const setRow = (label, v) => envN.userEdit('הגדרות', 'B' + row(label), v);
  envN.props.WEB_URL = 'https://script.google.com/macros/s/AKfycbNOTIFY_example/exec';
  setRow('תחילת התקופה', N.keyToDate_(today, tz)); setRow('סוף התקופה', N.keyToDate_(N.addDays_(today, 20), tz));
  let n0 = envN.sent.length;
  N.dailyCheck(); assert.equal(envN.sent.length, n0, 'all well: no message');
  // a second trigger (setup run from another account) the same day does nothing
  delete envN.props.WEB_URL; N.dailyCheck(); assert.equal(envN.sent.length, n0, 'once a day');
  // problems: no address; the period ends in 7 days; nobody registered on the last 3 minyan days
  delete envN.props.DAILY_CHECK;
  setRow('תחילת התקופה', N.keyToDate_(N.addDays_(today, -14), tz)); setRow('סוף התקופה', N.keyToDate_(N.addDays_(today, 7), tz));
  N.dailyCheck();
  const d = envN.sent[envN.sent.length - 1];
  assert.equal(d.subject, 'בדיקה יומית · shulA · פעילות חדשה');
  assert(/כתובת דף הרישום לא הוגדרה/.test(d.body), d.body);
  assert(/התקופה מסתיימת ב-.* \(עוד 7 ימים\)/.test(d.body), d.body);
  assert(/אין אף רישום ב-3 ימי הפעילות האחרונים/.test(d.body), d.body);
  // one registration yesterday-ish (a minyan day) → no "no registrations" line
  let lastDay = N.addDays_(today, -1); while (!N.isMinyanDay_(N.readSettings_(envN.ss, tz), lastDay)) lastDay = N.addDays_(lastDay, -1);
  const sess = N.kioskLogin(k, N.gabbaiPin_()).token;
  N.kioskSubmit(k, { phone: '0521111111', first: 'משה', last: 'כהן', session: sess, date: lastDay });
  assert.deepEqual(N.dailyProblems_(envN.ss, today).filter(x => /אין אף רישום/.test(x)), []);
  // the period ended yesterday → said (for 3 days), then quiet
  setRow('סוף התקופה', N.keyToDate_(N.addDays_(today, -1), tz));
  assert(N.dailyProblems_(envN.ss, today).some(x => /התקופה הסתיימה/.test(x)));
  setRow('סוף התקופה', N.keyToDate_(N.addDays_(today, -10), tz));
  assert(!N.dailyProblems_(envN.ss, today).some(x => /התקופה הסתיימה/.test(x)));
  // the test alert from the menu
  let before = envN.sent.length; N.menuTestAlert();
  assert.equal(envN.sent.length, before + 1); assert(/^בדיקה · shulA/.test(envN.sent[envN.sent.length - 1].subject));
  assert(/נשלחה/.test(envN.log.filter(l => l[0] === 'alert').slice(-1)[0][1]));
  env0.ctx.menuTestAlert(); assert(/אינן מופעלות/.test(env0.log.filter(l => l[0] === 'alert').slice(-1)[0][1]), 'no channel: says so');
  // the minyan's Google account: recorded by setup in its own row, read-only, put back after a manual change
  const acc = row('חשבון Google של הפעילות');
  assert(acc > row('טלפון הגבאי'), 'at the end'); assert.equal(sh.data[acc - 1][1], 'minyan-owner@example.com');
  const locks = sh.getProtections('RANGE').filter(p => p.getDescription() === 'חשבון Google של הפעילות — נרשם אוטומטית');
  assert.equal(locks.length, 1); assert.equal(locks[0].p.row, acc); assert.equal(locks[0].p.col, 2); assert.equal(locks[0].p.warningOnly, true);
  envN.userEdit('הגדרות', 'B' + acc, 'someone@example.com');
  assert.equal(sh.data[acc - 1][1], 'minyan-owner@example.com', 'a manual change is put back');
  envN.userEdit('הגדרות', 'B' + row('שם הגבאי'), 'ישראל'); assert.equal(sh.data[row('שם הגבאי') - 1][1], 'ישראל', 'other rows stay editable');
  N.setup(); assert.equal(sh.getProtections('RANGE').filter(p => p.getDescription() === 'חשבון Google של הפעילות — נרשם אוטומטית').length, 1, 'one protection, also after setup again');
  console.log('notifications OK');
}

// ---------- The Hebrew date in the attendance sheet (last column) ----------
{
  const envH = makeEnv(), H = envH.ctx, tz = 'Asia/Jerusalem';
  const alerts = () => envH.log.filter(l => l[0] === 'alert').slice(-1)[0][1];
  H.setup();
  const sh = envH.ss.getSheetByName('נוכחות'), HC = 6;
  assert.equal(sh.data[0][HC], 'תאריך עברי');
  assert(!/תאריך עברי/.test(alerts()), 'a new sheet: nothing to report');
  assert.equal(H.attHebrew_('2026-10-26', tz), 'ט״ו חשוון תשפ״ז'); assert.equal(H.attHebrew_('', tz), '');
  envH.userEdit('הגדרות', 'B6', 0); envH.userEdit('הגדרות', 'B7', 24);
  const k = envH.props.KIOSK_KEY, sess = H.kioskLogin(k, H.gabbaiPin_()).token;
  envH.userEdit('הגדרות', 'B3', H.keyToDate_(H.addDays_(H.todayKey_(tz), -20), tz));
  let d1 = H.addDays_(H.todayKey_(tz), -3); while (!H.isMinyanDay_(H.readSettings_(envH.ss, tz), d1)) d1 = H.addDays_(d1, -1);
  let d2 = H.addDays_(d1, -1); while (!H.isMinyanDay_(H.readSettings_(envH.ss, tz), d2)) d2 = H.addDays_(d2, -1);
  const reg = (d, date) => H.kioskSubmit(k, Object.assign({ session: sess, date: date }, d));
  reg({ phone: '0521111111', first: 'משה', last: 'כהן' }, d1);
  reg({ first: 'דוד', last: 'לוי' }, d2);
  const heb = () => sh.data.slice(1).filter(r => r[0]).map(r => r[HC]);
  assert.deepEqual(heb(), [H.hebDateStr_(d1), H.hebDateStr_(d2)], 'a new row: the Hebrew date of the attendance day');
  // a sheet from before the column: registration works before setup; setup adds the heading and fills old rows
  sh.data.forEach(r => { r.length = HC; });
  reg({ phone: '0523333333', first: 'יוסף', last: 'מזרחי' }, d1);
  assert.deepEqual(sh.data.slice(1).map(r => r[HC]), [undefined, undefined, H.hebDateStr_(d1)]);
  const before = JSON.stringify(sh.data.map(r => r.slice(0, HC)));
  H.setup();
  assert.equal(sh.data[0][HC], 'תאריך עברי'); assert(/תאריך עברי/.test(alerts()), alerts());
  assert.deepEqual(heb(), [d1, d2, d1].map(x => H.hebDateStr_(x)));
  assert.equal(JSON.stringify(sh.data.map(r => r.slice(0, HC))), before, 'the other columns are untouched');
  H.setup(); assert(!/תאריך עברי/.test(alerts()), 'said once');
  // merging duplicates rewrites the sheet: the column stays right
  const ids = sh.data.slice(1).map(r => r[1]);
  const res = H.mergePeople_(H.loadCtx_(envH.ss), [{ keep: ids[0], drop: ids[1] }]);
  assert.equal(res.merged, 1); assert.deepEqual(heb(), [d1, d2, d1].map(x => H.hebDateStr_(x)));
  console.log('Hebrew date column OK');
}

// ---------- Registration is open only within the period ----------
{
  const envE = makeEnv(), E = envE.ctx, tz = 'Asia/Jerusalem';
  E.setup();
  const sh = envE.ss.getSheetByName('הגדרות'), k = envE.props.KIOSK_KEY;
  const set = (label, v) => envE.userEdit('הגדרות', 'B' + (sh.data.findIndex(x => x[0] === label) + 1), v);
  set('רישום עצמי פתוח משעה', 0); set('רישום עצמי פתוח עד שעה', 24);
  // act on a fixed Wednesday, so that no weekday rule gets in the way
  const wed = '2026-11-11', day = n => E.addDays_(wed, n);
  envE.now.offsetMs = Date.parse(wed + 'T09:00:00Z') - Date.now();
  assert.equal(E.todayKey_(tz), wed);
  const end = n => set('סוף התקופה', n === '' ? '' : E.keyToDate_(day(n), tz));
  set('תחילת התקופה', E.keyToDate_(day(-20), tz));
  const self = (first, x) => E.kioskSubmit(k, Object.assign({ device: 'mobile', first: first, last: 'כהן' }, x));
  const attN = () => envE.ss.getSheetByName('נוכחות').getLastRow(), pendN = () => envE.ss.getSheetByName('לבדיקה').getLastRow();
  end(0);                                                               // the last day itself is open
  assert.equal(E.kioskInit(k, '').ended, ''); assert.equal(self('משה').ok, true);
  end(-1);                                                              // ended yesterday
  assert.equal(E.kioskInit(k, '').ended, '10/11/2026');
  const n0 = attN(), p0 = pendN();
  let x = self('דוד'); assert.equal(x.ok, false); assert(/הסתיימה ב-10\/11\/2026/.test(x.message), x.message);
  x = self('דוד', { outsideOk: true }); assert.equal(x.ok, false, 'not through "send for approval" either');
  assert.equal(attN(), n0); assert.equal(pendN(), p0);
  // gabbai mode: days of the period can still be completed; a day after its end is refused
  const session = E.kioskLogin(k, E.gabbaiPin_()).token;
  x = self('דוד', { session: session, date: wed }); assert.equal(x.ok, false); assert(/הסתיימה/.test(x.message));
  x = self('דוד', { session: session }); assert.equal(x.ok, false, 'no date = today');
  x = self('דוד', { session: session, date: day(-1) }); assert.equal(x.ok, true); assert.equal(attN(), n0 + 1);
  end('');                                                              // no end date → nothing to close
  assert.equal(E.kioskInit(k, '').ended, ''); assert.equal(self('יוסף').ok, true);
  end(30); assert.equal(self('אברהם').ok, true, 'a new end date opens it again');
  // before the first day: closed; on the first day: open
  const start = n => set('תחילת התקופה', n === '' ? '' : E.keyToDate_(day(n), tz));
  start(1);
  assert.equal(E.kioskInit(k, '').opens, '12/11/2026');
  const n1 = attN(), p1 = pendN();
  x = self('נח'); assert.equal(x.ok, false); assert(/ייפתח ב-12\/11\/2026/.test(x.message), x.message);
  assert.equal(self('נח', { outsideOk: true }).ok, false);
  x = self('נח', { session: session, date: day(-1) }); assert.equal(x.ok, false); assert(/לפני תחילת התקופה/.test(x.message));
  assert.equal(attN(), n1); assert.equal(pendN(), p1);
  start(0); assert.equal(E.kioskInit(k, '').opens, ''); assert.equal(self('נח').ok, true);
  assert.equal(self('נח', { session: session, date: day(-1) }).ok, false, 'gabbai mode: a day before the period');
  start(''); assert.equal(E.kioskInit(k, '').opens, ''); assert.equal(self('שם').ok, true, 'no start date: no limit');
  console.log('period start and end OK');
}

// ---------- Motzaei Shabbat: a minyan day only when the gabbai chose it ----------
{
  const envS = makeEnv(), Z = envS.ctx, tz = 'Asia/Jerusalem';
  Z.setup();
  const sh = envS.ss.getSheetByName('הגדרות'), k = envS.props.KIOSK_KEY;
  const cell = label => 'B' + (sh.data.findIndex(x => x[0] === label) + 1), set = (label, v) => envS.userEdit('הגדרות', cell(label), v);
  const sat = '2026-11-14', fri = '2026-11-13';
  envS.now.offsetMs = Date.parse(sat + 'T20:00:00Z') - Date.now();
  assert.equal(Z.todayKey_(tz), sat); assert.equal(Z.dow_(sat), 6);
  set('רישום עצמי פתוח משעה', 0); set('רישום עצמי פתוח עד שעה', 24);
  set('תחילת התקופה', Z.keyToDate_('2026-11-08', tz)); set('סוף התקופה', Z.keyToDate_('2026-11-30', tz));
  const session = Z.kioskLogin(k, Z.gabbaiPin_()).token;
  const self = () => Z.kioskSubmit(k, { device: 'mobile', phone: '0521111111', first: 'משה', last: 'כהן' });
  const posted = '[14/11/2026, 19:45:12] שמואל: 1. לוי';
  const days = () => { const c = Z.loadCtx_(envS.ss); return Array.from(Z.computeStats_(c, '2026-11-08', sat).days); };
  // the default: no Shabbat
  assert.equal(Z.kioskInit(k, '').minyanDay, false);
  let x = self(); assert.equal(x.ok, false); assert(/^היום אין פעילות/.test(x.message), x.message);
  assert.equal(days().length, 6);
  let imp = Z.gabbaiParseImport(k, session, posted, '');
  assert.equal(imp.rows[0].date, fri); assert.equal(imp.rows[0].shifted, true);
  assert.equal(Z.gabbaiQueueImport(k, session, [{ date: sat, name: 'לוי' }]).rejected, 1);
  // chosen on the tools page
  const g = Z.gabbaiSaveSettings(k, session, Object.assign(Z.gabbaiSettings(k, session), { days: [0, 1, 2, 3, 4, 5, 6] }));
  assert.deepEqual(Array.from(g.days), [0, 1, 2, 3, 4, 5, 6]); assert.equal(sh.getRange(cell('ימי הפעילות')).getValue(), 'א ב ג ד ה ו ש');
  assert.equal(Z.kioskInit(k, '').minyanDay, true);
  x = self(); assert.equal(x.ok, true); assert.equal(x.date, sat);
  assert.equal(days().length, 7); assert(days().includes(sat), 'Shabbat counts');
  Z.gabbaiWeekly(k, session, sat);
  assert(envS.ss.getSheets().some(q => q.data.some(r => r.includes('מוצ״ש 14/11'))), 'the weekly report names the day');
  imp = Z.gabbaiParseImport(k, session, posted, '');
  assert.equal(imp.rows[0].date, sat); assert.equal(imp.rows[0].onShabbat, true); assert.equal(imp.rows[0].shifted, undefined);
  assert.equal(Z.gabbaiQueueImport(k, session, imp.rows).added, 1);
  imp = Z.gabbaiParseImport(k, session, 'שבת 14/11\nפרידמן', '');
  assert.deepEqual(Array.from(imp.rows, r => r.date + r.name), [sat + 'פרידמן'], '"שבת" is a day, not a name');
  imp = Z.gabbaiParseImport(k, session, 'מוצאי שבת 14/11 פרידמן\nמוצ״ש 14/11\nלוי', '');
  assert.deepEqual(Array.from(imp.rows, r => r.date + r.name), [sat + 'פרידמן', sat + 'לוי']);
  // still an ordinary day in every other way
  set('ימי הפעילות', 'א-ה, ש'); assert.equal(Z.kioskInit(k, '').minyanDay, true);
  Z.gabbaiSetNoMinyan(k, session, [sat]); assert.equal(self().ok, false); assert(!days().includes(sat));
  Z.setup(); assert.equal(sh.getRange(cell('ימי הפעילות')).getValue(), 'א-ה, ש', 'setup keeps the choice');
  console.log('Motzaei Shabbat as a minyan day OK');
}

// ---------- Closed on Shabbat: from candle lighting until 8.5°, calculated ----------
{
  const envC = makeEnv(), C = envC.ctx, tz = 'Asia/Jerusalem';
  C.setup();
  const sh = envC.ss.getSheetByName('הגדרות'), k = envC.props.KIOSK_KEY;
  const set = (label, v) => envC.userEdit('הגדרות', 'B' + (sh.data.findIndex(x => x[0] === label) + 1), v);
  const at = iso => { envC.now.offsetMs = Date.parse(iso) - Date.now(); }, hm = ms => C.Utilities.formatDate(new C.Date(ms), tz, 'HH:mm');
  const near = (ms, iso, min) => assert(Math.abs(ms - Date.parse(iso)) <= min * 60000, new Date(ms).toISOString() + ' vs ' + iso);
  const jlm = { lat: 31.7683, lng: 35.2137 }, tlv = { lat: 32.0853, lng: 34.7818 };
  const ST = (fri, area) => C.closureOf_(C.addDays_(fri, 1), area);
  // published: chabad.org's candle lighting for Jerusalem (1 Jan 2027, 16:06); timeanddate.com's sunsets
  near(ST('2027-01-01', jlm).start, '2027-01-01T14:06:00Z', 1);
  near(C.sunEvening_('2026-04-01', jlm, 0.833), '2026-04-01T15:58:00Z', 1.5); near(C.sunEvening_('2026-09-11', jlm, 0.833), '2026-09-11T15:50:00Z', 1.5);
  // chabad.org: 8.5° is 36 minutes after sunset in Jerusalem at the equinox
  const gap = (C.sunEvening_('2026-03-20', jlm, 8.5) - C.sunEvening_('2026-03-20', jlm, 0.833)) / 60000; assert(Math.abs(gap - 36) < 1, 'gap ' + gap);
  assert.deepEqual(ST('2027-01-01', null), ST('2027-01-01', jlm), 'no point: Jerusalem');
  const before = p => Math.round((C.sunEvening_('2027-01-01', p, 0.833) - ST('2027-01-01', p).start) / 60000);
  assert(before(tlv) >= 18 && before(tlv) <= 19); assert(before(jlm) >= 40 && before(jlm) <= 41); assert(before({ lat: 32.8, lng: 35 }) >= 30);

  set('רישום עצמי פתוח משעה', '8:00'); set('רישום עצמי פתוח עד שעה', '20:00'); set('ימי הפעילות', 'א-ש');
  set('תחילת התקופה', C.keyToDate_('2026-12-20', tz)); set('סוף התקופה', C.keyToDate_('2027-01-30', tz));
  const t = ST('2027-01-01', null), iso = ms => new Date(ms).toISOString();
  const self = first => C.kioskSubmit(k, { device: 'mobile', first: first, last: 'כהן' });
  at(iso(t.start - 90000));
  assert.equal(C.kioskInit(k, '').closedNow, null); assert.equal(self('משה').ok, true, 'Friday before candle lighting');
  const session = C.kioskLogin(k, C.gabbaiPin_()).token; C.gabbaiSettings(k, session);
  const shut = when => {
    at(when);
    const i = C.kioskInit(k, session); assert.equal(i.closedNow.title, 'שבת שלום'); assert(i.closedNow.text.includes('במוצאי שבת בשעה ' + hm(t.end)), when); assert.equal(i.session, false);
    let x = self('דוד'); assert.equal(x.ok, false); assert(/^שבת שלום/.test(x.message) && x.message.includes(hm(t.end)), x.message);
    x = C.kioskSubmit(k, { session: session, date: '2026-12-31', first: 'דוד', last: 'לוי' }); assert.equal(x.ok, false, 'gabbai mode too');
    assert.throws(() => C.kioskLogin(k, C.gabbaiPin_()), /שבת שלום/); assert.throws(() => C.gabbaiSettings(k, session), /שבת שלום/);
  };
  shut(iso(t.start + 1000)); shut('2027-01-01T21:59:00Z'); shut('2027-01-02T08:00:00Z'); shut(iso(t.end - 30000));
  // Motzaei Shabbat: open until midnight, although the regular hours end at 20:00
  at(iso(t.end + 1000)); assert.equal(C.kioskInit(k, '').open, true); let r = self('יוסף'); assert.equal(r.ok, true); assert.equal(r.date, '2027-01-02');
  at('2027-01-02T21:50:00Z'); assert.equal(self('נח').ok, true, '23:50');
  C.gabbaiSettings(k, C.kioskLogin(k, C.gabbaiPin_()).token);
  at('2027-01-02T22:10:00Z'); assert.equal(self('שם').ok, false, 'after midnight: Sunday, by its own hours');
  // not one of the minyan's days: closed on Motzaei Shabbat too, but the gabbai can work
  set('ימי הפעילות', 'א-ו'); at(iso(t.end + 1000)); assert.equal(self('שם').ok, false); C.kioskLogin(k, C.gabbaiPin_());
  // every week of a year: starts on Friday, ends on Saturday evening
  for (let f = '2027-01-01'; f < '2028-01-01'; f = C.addDays_(f, 7)) {
    if (ST(f, tlv).tov) continue;                                           // joined with Yom Tov: checked below
    const w = ST(f, tlv), len = (w.end - w.start) / 3600000;
    assert(len > 24.8 && len < 25.5, f + ': ' + len); assert(hm(w.start) > '16:00' && hm(w.start) < '19:40' && hm(w.end) > '17:00' && hm(w.end) < '20:45', f + ' ' + hm(w.start) + '–' + hm(w.end));
  }
  console.log('closed on Shabbat OK (1 Jan 2027, Jerusalem: ' + hm(t.start) + '–' + hm(t.end) + ')');
}

// ---------- Yom Tov: closed like Shabbat, joined with it, and never a minyan day ----------
{
  const envY = makeEnv(), Y = envY.ctx, tz = 'Asia/Jerusalem';
  Y.setup();
  const sh = envY.ss.getSheetByName('הגדרות'), k = envY.props.KIOSK_KEY;
  const set = (label, v) => envY.userEdit('הגדרות', 'B' + (sh.data.findIndex(x => x[0] === label) + 1), v);
  const at = iso => { envY.now.offsetMs = Date.parse(iso) - Date.now(); };
  const local = ms => Y.toKey_(new Y.Date(ms), tz) + ' ' + Y.Utilities.formatDate(new Y.Date(ms), tz, 'HH:mm');
  // every Yom Tov in Israel from Tishrei 5787 to Tishrei 5788 (dates as in the printed calendar)
  const found = []; for (let d = '2026-09-01'; d < '2027-10-31'; d = Y.addDays_(d, 1)) if (Y.yomTov_(d)) found.push(d);
  assert.deepEqual(found, ['2026-09-12', '2026-09-13', '2026-09-21', '2026-09-26', '2026-10-03', '2027-04-22', '2027-04-28', '2027-06-11',
                           '2027-10-02', '2027-10-03', '2027-10-11', '2027-10-16', '2027-10-23']);
  // Rosh Hashana on Shabbat and Sunday: one closure, Friday to Sunday evening
  let c = Y.closureOf_('2026-09-12', null);
  assert.equal(local(c.start).slice(0, 10), '2026-09-11'); assert.equal(local(c.end).slice(0, 10), '2026-09-13');
  assert.deepEqual([c.shabbat, c.tov], [true, 'rosh']); assert.deepEqual(Y.closureOf_('2026-09-13', null), c);
  assert.equal(Y.lostToYomTov_('2026-09-12'), true, 'no Motzaei Shabbat'); assert.equal(Y.lostToYomTov_('2026-09-26'), false, 'Sukkot on Shabbat: Motzaei Shabbat as usual');
  // Shavuot on a Friday joins the Shabbat after it
  c = Y.closureOf_('2027-06-12', null); assert.equal(local(c.start).slice(0, 10), '2027-06-10'); assert.equal(local(c.end).slice(0, 10), '2027-06-12');

  set('רישום עצמי פתוח משעה', '0:00'); set('רישום עצמי פתוח עד שעה', '24:00'); set('ימי הפעילות', 'א-ש');
  set('תחילת התקופה', Y.keyToDate_('2026-09-06', tz)); set('סוף התקופה', Y.keyToDate_('2027-12-31', tz));
  const self = first => Y.kioskSubmit(k, { device: 'mobile', first: first, last: 'כהן' });
  const now = () => { const x = Y.kioskInit(k, '').closedNow; return x && x.title + '|' + x.text; };
  at('2026-09-20T10:00:00Z'); assert.equal(now(), null); assert.equal(self('משה').ok, true, 'the eve, at noon');
  const session = Y.kioskLogin(k, Y.gabbaiPin_()).token;
  at('2026-09-20T17:00:00Z'); assert.equal(now(), 'גמר חתימה טובה|אין רישום בחג');
  let x = self('דוד'); assert.equal(x.ok, false); assert(/הדף סגור עד צאת החג \(21\/09 \d\d:\d\d\)/.test(x.message), x.message);
  assert.throws(() => Y.gabbaiSettings(k, session), /סגור עד צאת החג/); assert.throws(() => Y.kioskLogin(k, Y.gabbaiPin_()), /סגור/);
  at('2026-09-21T19:00:00Z'); assert.equal(now(), null);                      // Yom Kippur is over: tools open, still not a minyan day
  const s2 = Y.kioskLogin(k, Y.gabbaiPin_()).token; assert.equal(Y.kioskInit(k, '').noMinyan, true); assert.equal(self('דוד').ok, false);
  x = Y.kioskSubmit(k, { session: s2, date: '2026-09-21', first: 'דוד', last: 'לוי' }); assert.equal(x.message, 'אין רישום ביום טוב');
  at('2026-09-12T10:00:00Z'); assert.equal(now(), 'שבת שלום ושנה טובה|אין רישום בשבת ובחג');
  at('2026-09-26T10:00:00Z'); assert(/^שבת שלום וחג שמח\|הרישום ייפתח במוצאי שבת בשעה \d\d:\d\d$/.test(now()), now());
  at('2026-09-26T19:00:00Z'); assert.equal(self('יוסף').ok, true, 'Motzaei Shabbat, Chol HaMoed');
  // the percentages: 6 Sep – 3 Oct without Rosh Hashana (Shabbat, Sunday) and Yom Kippur; Shabbat Simchat Torah counts by its evening
  at('2026-10-04T10:00:00Z');
  const days = Array.from(Y.computeStats_(Y.loadCtx_(envY.ss), '2026-09-06', '2026-10-03').days);
  assert.equal(days.length, 28 - 3); ['2026-09-12', '2026-09-13', '2026-09-21'].forEach(d => assert(!days.includes(d), d)); assert(days.includes('2026-10-03'));
  console.log('closed on Yom Tov OK');
}

// ---------- One person's attendance calendar (gabbai tools) ----------
{
  const envA = makeEnv(), A = envA.ctx, tz = 'Asia/Jerusalem';
  A.setup();
  const sh = envA.ss.getSheetByName('הגדרות'), att = envA.ss.getSheetByName('נוכחות'), k = envA.props.KIOSK_KEY;
  const set = (label, v) => envA.userEdit('הגדרות', 'B' + (sh.data.findIndex(x => x[0] === label) + 1), v);
  const W = (fn, ...a) => { A.__webContext = true; try { return noDates(A[fn](k, ...a)); } finally { A.__webContext = false; } };
  envA.now.offsetMs = Date.parse('2026-11-18T09:00:00Z') - Date.now();                    // a Wednesday
  set('תחילת התקופה', A.keyToDate_('2026-11-08', tz)); set('סוף התקופה', A.keyToDate_('2026-12-10', tz)); envA.userEdit('הגדרות', 'E2', A.keyToDate_('2026-11-12', tz));
  const s = A.kioskLogin(k, A.gabbaiPin_()).token;
  const reg = (phone, first, last, date) => assert.equal(A.kioskSubmit(k, { session: s, phone: phone, first: first, last: last, date: date }).ok, true);
  ['2026-11-08', '2026-11-09', '2026-11-10'].forEach(d => { reg('0521111111', 'משה', 'כהן', d); reg('0522222222', 'דוד', 'לוי', d); });
  assert.throws(() => W('gabbaiPeople', 'x'), /כניסה מחדש/); assert.throws(() => W('gabbaiPersonDays', 'x', 'P001'), /כניסה מחדש/); assert.throws(() => W('gabbaiSavePersonDays', 'x', 'P001', []), /כניסה מחדש/);
  assert.deepEqual(Array.from(W('gabbaiPeople', s), p => p.name + p.hint), ['משה כהן111', 'דוד לוי222'], 'by surname; not the whole phone');
  let d = W('gabbaiPersonDays', s, 'P001');
  const on = x => Array.from(x.days).filter(q => q.on).map(q => q.k.slice(5)).join(' '), day = (x, q) => x.days.find(z => z.k === q);
  assert.equal(d.name, 'משה כהן'); assert.equal(d.days.length, 33); assert.equal(on(d), '11-08 11-09 11-10');
  assert.equal(day(d, '2026-11-08').heb + ' ' + day(d, '2026-11-08').month, 'כ״ח חשוון');
  const open = q => day(d, q).open;
  assert.deepEqual(['2026-11-11', '2026-11-12', '2026-11-14', '2026-11-17', '2026-11-18', '2026-11-19'].map(open), [true, false, false, true, false, false], 'not: no-minyan date, Shabbat, today, future');
  // tick two, untick one, in one call; the other person's rows stay
  const levi = () => JSON.stringify(att.data.filter(r => r[1] === 'P002')), before = levi(), n = att.getLastRow();
  d = W('gabbaiSavePersonDays', s, 'P001', [{ date: '2026-11-11', on: true }, { date: '2026-11-09', on: false }, { date: '2026-11-13', on: true }]);
  assert.deepEqual([d.added, d.removed], [2, 1]); assert.equal(on(d), '11-08 11-10 11-11 11-13'); assert.equal(on(W('gabbaiPersonDays', s, 'P001')), on(d), 'the same after reading the sheet again');
  assert.equal(att.getLastRow(), n + 1); assert.equal(levi(), before);
  const row = att.data[att.data.length - 1]; assert.equal(row[3], 'גבאי'); assert.equal(row[4], 'סומן בלוח הנוכחות'); assert.equal(row[6], A.hebDateStr_('2026-11-13'));
  // already so: nothing doubled, nothing lost
  d = W('gabbaiSavePersonDays', s, 'P001', [{ date: '2026-11-11', on: true }, { date: '2026-11-09', on: false }]);
  assert.deepEqual([d.added, d.removed], [0, 0]); assert.equal(att.getLastRow(), n + 1);
  // refused as a whole: today, future, no minyan, outside the period, unknown person
  for (const bad of ['2026-11-18', '2026-11-19', '2026-11-12', '2026-11-14', '2026-11-05', 'x']) {
    assert.throws(() => W('gabbaiSavePersonDays', s, 'P001', [{ date: '2026-11-08', on: false }, { date: bad, on: true }]), /אי אפשר לשנות/, bad);
  }
  assert.throws(() => W('gabbaiSavePersonDays', s, 'P999', []), /לא נמצא/); assert.equal(on(W('gabbaiPersonDays', s, 'P001')), '11-08 11-10 11-11 11-13');
  // the reports agree
  assert.equal(A.computeStats_(A.loadCtx_(envA.ss), '2026-11-08', '2026-12-10').rows.find(r => r.person.id === 'P001').count, 4);
  console.log('person calendar OK');
}

// ---------- Children: who registers, the children's tabs, arranging a pasted list ----------
{
  const envC = makeEnv(), C = envC.ctx;
  C.setup();
  const tab = n => envC.ss.getSheetByName(n), k = envC.props.KIOSK_KEY;
  const st = tab('הגדרות'), rowOf = l => st.data.findIndex(x => x[0] === l) + 1;
  const set = (l, v) => envC.userEdit('הגדרות', 'B' + rowOf(l), v), now = () => C.readSettings_(envC.ss, 'Asia/Jerusalem');
  const W = (fn, ...a) => { C.__webContext = true; try { return noDates(C[fn](k, ...a)); } finally { C.__webContext = false; } };
  // the default is an adults-only copy, with nothing new in it but the two rows at the end
  assert.equal(st.data[rowOf('מי נרשם') - 1][1], 'מבוגרים'); assert(rowOf('מי נרשם') > rowOf('פרס ההגרלה')); assert(rowOf('קישור לקבוצת הוואטסאפ') > rowOf('מי נרשם'));
  assert.equal(now().adults, true); assert.equal(now().kids, false); assert.equal(now().waGroup, '');
  ['ילדים', 'נוכחות ילדים', 'ילדים לבדיקה'].forEach(n => assert.equal(tab(n), null, n));
  // values in the sheet
  for (const [v, adults, kids] of [['ילדים', false, true], ['מבוגרים וילדים', true, true], ['ילדים ומבוגרים', true, true], ['', true, false], ['לא ברור', true, false], ['מבוגרים', true, false]]) {
    set('מי נרשם', v); assert.deepEqual([now().adults, now().kids], [adults, kids], v);
  }
  set('קישור לקבוצת הוואטסאפ', 'https://example.com/x'); assert.equal(now().waGroup, '', 'not a WhatsApp group: no button');
  set('קישור לקבוצת הוואטסאפ', ' https://chat.whatsapp.com/TestGroup123?mode=x '); assert.equal(now().waGroup, 'https://chat.whatsapp.com/TestGroup123?mode=x');
  // the tools page: checked, saved, and the tabs are made
  const s = C.kioskLogin(k, C.gabbaiPin_()).token, g = W('gabbaiSettings', s);
  assert.equal(g.who, 'adults');
  const save = d => W('gabbaiSaveSettings', s, Object.assign({}, g, d));
  assert.throws(() => save({ waGroup: 'https://example.com/x' }), /וואטסאפ/); assert.throws(() => save({ who: 'x' }), /מי נרשם/);
  assert.equal(tab('ילדים'), null, 'nothing saved');
  const old = Object.assign({}, g); delete old.who; delete old.waGroup;                                  // a page from before the update
  assert.equal(W('gabbaiSaveSettings', s, old).waGroup, 'https://chat.whatsapp.com/TestGroup123?mode=x', 'left out = unchanged');
  let r = save({ who: 'both', waGroup: '' });
  assert.equal(r.who, 'both'); assert.equal(r.waGroup, ''); assert.equal(st.data[rowOf('מי נרשם') - 1][1], 'מבוגרים וילדים');
  assert.equal(tab('ילדים').data[0].slice(0, 4).join('|'), 'מזהה|שם משפחה|שם הילד|שם ההורה'); assert(tab('נוכחות ילדים') && tab('ילדים לבדיקה'));

  // a pasted list: surname, child, parent
  const kids = tab('ילדים');
  assert.equal(C.arrangeKids_(envC.ss, true).total, 0, 'an empty list');
  const paste = [['ישראלי', ' שמעון ', 'ראובן'], ['ישראלי', 'לוי', 'ראובן'], ['ישראלי', 'שמעון', 'ראובן'], ['לדוגמה', '?', 'יוסף'], ['לדוגמה', 'גד', ''],
                 ['', '', ''], ['לדוגמה', 'אשר  דן', '.'], ['', 'נפתלי', 'יוסף'], ['ישראלי', 'שמעון', 'יעקב']];
  paste.forEach((p, i) => p.forEach((v, j) => kids.set(i + 2, j + 2, v)));
  kids.set(3, 12, 'הערה של המארגן');                                                                    // the organizer's own column
  r = C.arrangeKids_(envC.ss, false);
  assert.deepEqual([r.total, r.added, r.duplicates, r.removed, r.noChild, r.noParent, r.noLast], [7, 6, 1, 0, 1, 2, 1]);
  assert.equal(kids.data[3][0], '', 'a duplicate gets no ID while it waits for the answer');
  r = C.arrangeKids_(envC.ss, true);
  assert.deepEqual([r.total, r.added, r.duplicates, r.removed], [6, 0, 1, 1]);
  const list = () => kids.data.slice(1).filter(x => x[2]).map(x => [x[0], x[1], x[2], x[3]].join(','));
  assert.deepEqual(list(), ['C001,ישראלי,שמעון,ראובן', 'C002,ישראלי,לוי,ראובן', ',לדוגמה,?,יוסף', 'C003,לדוגמה,גד,', 'C004,לדוגמה,אשר דן,.', 'C005,,נפתלי,יוסף', 'C006,ישראלי,שמעון,יעקב']);
  assert.equal(kids.data[2][11], 'הערה של המארגן', 'the row is kept whole');
  assert(kids.data[1][7], 'the date added');
  // again: nothing changes, and an ID is never reused after a row is deleted by hand
  assert.deepEqual([C.arrangeKids_(envC.ss, true).added, list().length], [0, 7]);
  kids.deleteRow(kids.getLastRow()); kids.set(kids.getLastRow() + 1, 3, 'זבולון'); C.arrangeKids_(envC.ss, true);
  assert(list().pop().startsWith('C007,'));
  // of two equal rows the one in use stays, wherever it is; two rows in use are only reported
  const add = (id, phone) => { const n = kids.getLastRow() + 1; [id, 'כפול', 'יששכר', 'דוד', phone].forEach((v, j) => kids.set(n, j + 1, v)); };
  add('', ''); add('C050', '0521111111');
  r = C.arrangeKids_(envC.ss, true); assert.deepEqual([r.removed, list().filter(x => /כפול/.test(x)).join()], [1, 'C050,כפול,יששכר,דוד']);
  add('C051', ''); tab('נוכחות ילדים').set(2, 2, 'C051');
  r = C.arrangeKids_(envC.ss, true); assert.deepEqual([r.removed, r.inUse], [0, 1]); assert.equal(list().filter(x => /כפול/.test(x)).length, 2);
  add('', ''); C.arrangeKids_(envC.ss, true); kids.set(kids.getLastRow() + 1, 3, 'חדש'); C.arrangeKids_(envC.ss, true); assert(list().pop().startsWith('C052,'), 'after the highest ID in the sheet');

  // the menu: asks before removing
  add('', ''); const n = kids.getLastRow(), ui = envC.ctx.SpreadsheetApp.getUi();
  ui.nextAlert = 'NO'; C.menuArrangeKids(); assert.equal(kids.getLastRow(), n);
  ui.nextAlert = 'YES'; C.menuArrangeKids(); assert.equal(kids.getLastRow(), n - 1); ui.nextAlert = '';
  // setup again keeps the settings and the list; the adults' sheets hold no child
  const before = JSON.stringify(kids.data); C.setup(); assert.equal(JSON.stringify(kids.data), before); assert.equal(now().kids, true);
  assert.equal(tab('אנשים').getLastRow(), 1); assert.equal(tab('נוכחות').getLastRow(), 1);
  console.log('children: settings, tabs, pasted list OK');
}

// ---------- Children: a parent registers them on the page ----------
{
  const envP = makeEnv(), P = envP.ctx, tz = 'Asia/Jerusalem'; P.setup();
  const at = t => { envP.now.offsetMs = Date.parse(t) - Date.now(); };
  const k = envP.props.KIOSK_KEY, tab = n => envP.ss.getSheetByName(n), st = tab('הגדרות');
  const set = (l, v) => envP.userEdit('הגדרות', 'B' + (st.data.findIndex(x => x[0] === l) + 1), v);
  const W = (fn, ...a) => { P.__webContext = true; try { return noDates(P[fn](k, ...a)); } finally { P.__webContext = false; } };
  const NIGHT = '2026-12-05T18:00:00Z', NEXT = '2026-12-12T18:00:00Z';                                     // two Motzaei Shabbat, 20:00
  at(NIGHT); set('תחילת התקופה', P.keyToDate_('2026-11-01', tz)); set('סוף התקופה', P.keyToDate_('2027-03-01', tz)); set('ימי הפעילות', 'ש');
  assert.throws(() => W('kidsFind', { phone: '0521111111' }), /לא נרשמים ילדים/); assert.equal(W('kidsSubmit', { phone: '0521111111', tick: ['C001'] }).ok, false);
  set('מי נרשם', 'ילדים'); set('קישור לקבוצת הוואטסאפ', 'https://chat.whatsapp.com/TestGroup123'); P.setup();
  const kids = tab('ילדים'), att = tab('נוכחות ילדים'), pend = tab('ילדים לבדיקה'), people = tab('אנשים');
  const rows = [['ישראלי', 'שמעון', 'ראובן'], ['ישראלי', 'לוי', 'ראובן'], ['ישראלי', 'גד', 'יעקב'], ['לדוגמה', 'אשר', 'יוסף'], ['לדוגמה', 'דן', '']];
  rows.forEach((r, i) => r.forEach((v, j) => kids.set(i + 2, j + 2, v)));                                    // pasted, and the menu was not run
  const A1 = '0521111111', A2 = '0522222222', A3 = '0523333333', me = { first: 'ראובן', last: 'ישראלי' };
  const q = (phone, o) => W('kidsFind', Object.assign({ phone }, o)), ids = r => r.kids.map(x => x.id).join();
  const sub = (phone, o) => W('kidsSubmit', Object.assign({ phone, device: 'mobile' }, o));
  const row = id => kids.data.find(x => x[0] === id), seen = d => att.data.slice(1).filter(r => P.toKey_(r[0], tz) === d).map(r => r[1]).join();

  // the page: nobody's name travels with it when only children register
  assert.equal(W('kioskInit', '').who, 'kids'); assert.equal(W('kioskInit', '').roster.length, 0);
  assert.equal(W('kioskSubmit', { phone: A1, last: 'ישראלי', device: 'mobile' }).ok, false, 'no adult registration');
  // a new phone needs a name; then the children by surname + parent's name, and nobody else's
  assert.equal(q(A1).needName, true); assert.throws(() => q('123'), /אינו תקין/);
  let r = q(A1, me); assert.equal(ids(r), 'C001,C002'); assert.equal(r.known, false); assert.equal(ids(q(A1, { first: 'יעקב', last: 'ישראלי' })), 'C003');
  assert.equal(ids(q(A1, { first: 'ראובן', last: 'לדוגמה' })), ''); assert(!/052/.test(JSON.stringify(r)), 'no phone is sent');
  // nothing ticked; a child of someone else; no name
  assert(/לסמן מי הגיע/.test(sub(A1, me).message)); r = sub(A1, Object.assign({ tick: ['C003'] }, me)); assert.equal(r.ok, false); assert.equal(ids(r.find), 'C001,C002');
  assert.equal(sub(A1, { tick: ['C001'] }).ok, false); assert.equal(att.getLastRow(), 1); assert.equal(people.getLastRow(), 1);
  // the first cousin takes שמעון; the phone is known from now on, without attendance among the adults
  r = sub(A1, Object.assign({ tick: ['C001'] }, me));
  assert.equal(r.status, 'recorded'); assert.deepEqual(r.kids.map(x => [x.name, x.already]), [['שמעון', false]]); assert.equal(r.waGroup, 'https://chat.whatsapp.com/TestGroup123'); assert.equal(r.me, null);
  assert.equal(seen('2026-12-05'), 'C001'); assert.equal(att.data[1][4], 'ראובן ישראלי · 052-1111111'); assert.equal(att.data[1][6], P.hebDateStr_('2026-12-05')); assert.equal(row('C001')[4], A1); assert.equal(row('C002')[4], '');
  assert.deepEqual(people.data[1].slice(1, 4), ['ראובן', 'ישראלי', A1]); assert.equal(tab('נוכחות').getLastRow(), 1);
  r = q(A1); assert.equal(r.known, true); assert.deepEqual(r.kids.map(x => [x.id, x.here]), [['C001', true], ['C002', false]]);
  // the second cousin is not offered שמעון; "לא שלי" is his alone; the first cousin still sees לוי
  assert.equal(ids(q(A2, me)), 'C002'); r = sub(A2, Object.assign({ notMine: ['C002'] }, me)); assert.equal(r.status, 'saved'); assert.equal(ids(q(A2, me)), ''); assert.equal(ids(q(A1)), 'C001,C002');
  assert.equal(people.getLastRow(), 3, 'same name, another phone: another person');
  // twice: counted once, nothing else changes
  r = sub(A1, { tick: ['C001', 'C002'] }); assert.deepEqual(r.kids.map(x => x.already), [true, false]); assert.equal(seen('2026-12-05'), 'C001,C002');
  // the second parent: "is it the same child?" links both phones; once an evening
  r = W('kidsSimilar', { phone: A3, first: 'שימי', last: 'ישראלי' }); assert.deepEqual([r[0].id, r[0].parent], ['C001', 'ראובן']);
  assert.equal(W('kidsSimilar', { phone: A3, first: 'זבולון', last: 'ישראלי' }).length, 0);
  const mom = { first: 'לאה', last: 'ישראלי' };
  assert.equal(sub(A3, Object.assign({ add: [{ first: 'גד', last: 'ישראלי', same: 'C001' }] }, mom)).ok, false, 'a confirmed child must resemble what was typed');
  r = sub(A3, Object.assign({ add: [{ first: 'שמעון', last: 'ישראלי', same: 'C001' }] }, mom)); assert.equal(r.kids[0].already, true); assert.equal(row('C001')[4], A1 + '; ' + A3); assert.equal(ids(q(A3)), 'C001');
  // a new child; the same request again (a lost answer) doesn't make another
  const extra = { add: [{ first: '=נפתלי', last: 'ישראלי', same: '' }] };
  r = sub(A1, extra); assert.equal(r.kids[0].name, 'נפתלי'); sub(A1, extra);
  assert.deepEqual(kids.data.slice(1).filter(x => x[2] === 'נפתלי').map(x => x.slice(0, 5)), [['C006', 'ישראלי', 'נפתלי', 'ראובן', A1]]); assert.equal(seen('2026-12-05'), 'C001,C002,C006');
  assert.equal(sub(A1, { add: [{ first: '?', last: 'ישראלי' }] }).ok, false);
  // a child without a parent's name is found only by "same child?", and gets the name
  r = sub(A2, { add: [{ first: 'דן', last: 'לדוגמה', same: 'C005' }] }); assert.equal(r.ok, true); assert.equal(row('C005')[3], 'ראובן');
  // too big: offered to nobody; attendance stays; a parent who brings the child anyway restores it
  sub(A1, { tooBig: ['C002'] }); assert.equal(row('C002')[6], 'גדול מדי'); assert.equal(ids(q(A1)), 'C001,C006'); assert(/C002/.test(seen('2026-12-05')));
  sub(A1, { add: [{ first: 'לוי', last: 'ישראלי', same: 'C002' }] }); assert.equal(row('C002')[6], ''); assert.equal(ids(q(A1)), 'C001,C002,C006');
  // next week: nobody is registered yet
  at(NEXT); assert(q(A1).kids.every(x => !x.here));
  // from outside: told so; sent for approval, each child waits once; new children are in the list at once
  const LAT = 30.1357924, LNG = 35.7654321, away = { lat: LAT + 0.01, lng: LNG, acc: 10 };
  P.setSettings_({ 'מיקום בית הכנסת — קו רוחב': LAT, 'מיקום בית הכנסת — קו אורך': LNG, 'רדיוס מותר (מטרים)': 50 });
  const n = att.getLastRow(); r = sub(A1, { tick: ['C001'], loc: away }); assert.equal(r.where, 'outside');
  const out = { tick: ['C001'], add: [{ first: 'בנימין', last: 'ישראלי', same: '' }], loc: away, outsideOk: true };
  r = sub(A1, out); assert.equal(r.status, 'pending'); sub(A1, out);
  assert.equal(att.getLastRow(), n); assert.deepEqual(pend.data.slice(1).map(x => [x[0], x[3], x[4], x[7]]), [['W0001', 'C001', 'שמעון ישראלי', 'ממתין'], ['W0002', 'C007', 'בנימין ישראלי', 'ממתין']]);
  assert(/מ׳/.test(pend.data[1][6])); assert(![kids, att, pend, people].some(s => /30\.1|35\.76/.test(JSON.stringify(s.data))), 'no coordinates');
  assert.equal(sub(A1, { notMine: ['C006'] }).status, 'saved', 'marks need no location'); assert.equal(ids(q(A1)), 'C001,C002,C007');
  assert.equal(sub(A1, { tick: ['C001'], loc: { lat: LAT, lng: LNG, acc: 10 } }).status, 'recorded');
  // closed and refused as for adults; a busy moment says so in Hebrew
  P.__lockBusy = true; assert(/לנסות שוב/.test(sub(A1, { tick: ['C002'], loc: { lat: LAT, lng: LNG, acc: 10 } }).message)); P.__lockBusy = false;
  at('2026-12-13T10:00:00Z'); assert(/אין פעילות/.test(sub(A1, { tick: ['C001'] }).message));
  assert.equal(W('kidsSubmit', { phone: A1, tick: ['C002'], session: W('kioskLogin', P.gabbaiPin_()).token, date: '2026-12-12' }).date, '2026-12-12', 'gabbai mode: a past date');
  assert(/C002/.test(seen('2026-12-12')));
  // the daily check counts children's attendance
  set('ימי הפעילות', 'א-ש'); at('2026-12-15T20:00:00Z'); assert(!P.dailyProblems_(envP.ss, '2026-12-15').some(x => /אין אף רישום/.test(x)));
  at('2026-12-17T20:00:00Z'); assert(P.dailyProblems_(envP.ss, '2026-12-17').some(x => /אין אף רישום/.test(x)));

  // adults and children: "אני" by the adults' rules; the children are registered either way
  set('ימי הפעילות', 'ש'); set('מי נרשם', 'מבוגרים וילדים'); P.setSettings_({ 'מיקום בית הכנסת — קו רוחב': '', 'מיקום בית הכנסת — קו אורך': '' }); at('2026-12-19T18:00:00Z');
  r = sub(A1, { me: true, tick: ['C001'] }); assert.equal(r.me.status, 'recorded'); assert(r.me.stats.count === 1); assert.equal(tab('נוכחות').getLastRow(), 2);
  r = sub(A1, { me: true }); assert.equal(r.me.status, 'already'); assert.equal(seen('2026-12-19'), 'C001');
  r = sub('0524444444', Object.assign({ me: true, add: [{ first: 'יהודה', last: 'ישראלי', same: '' }] }, me));
  assert.equal(r.me.status, 'pending', 'a name like another adult\'s'); assert.equal(r.kids[0].already, false); assert.equal(seen('2026-12-19'), 'C001,C008');
  r = W('kioskSubmit', { first: 'יששכר', last: 'לדוגמה', device: 'mobile' }); assert.equal(r.status, 'created', 'an adult without a phone'); assert.equal(r.waGroup, '');
  assert.equal(W('kioskSubmit', { phone: A1, device: 'mobile' }).waGroup, 'https://chat.whatsapp.com/TestGroup123');
  assert(!P.computeStats_(P.loadCtx_(envP.ss), '2026-11-01', '2026-12-19').rows.some(x => /שמעון|יהודה/.test(P.displayName_(x.person))), 'no child in the adults\' figures');
  console.log('children: registration by a parent OK');
}

// ---------- Children: the organizers ----------
{
  const envO = makeEnv(), O = envO.ctx, tz = 'Asia/Jerusalem'; O.setup();
  envO.now.offsetMs = Date.parse('2026-12-12T18:00:00Z') - Date.now();
  const k = envO.props.KIOSK_KEY, tab = n => envO.ss.getSheetByName(n), st = tab('הגדרות');
  const set = (l, v) => envO.userEdit('הגדרות', 'B' + (st.data.findIndex(x => x[0] === l) + 1), v);
  const W = (fn, ...a) => { O.__webContext = true; try { return noDates(O[fn](k, ...a)); } finally { O.__webContext = false; } };
  set('תחילת התקופה', O.keyToDate_('2026-11-01', tz)); set('סוף התקופה', O.keyToDate_('2027-03-01', tz)); set('ימי הפעילות', 'ש');
  const s = W('kioskLogin', O.gabbaiPin_()).token;
  assert.throws(() => W('gabbaiKids', s, ''), /לא נרשמים ילדים/); assert.equal(W('gabbaiInit', s).who, 'adults');
  set('מי נרשם', 'ילדים'); O.setup();
  const kids = tab('ילדים'), att = tab('נוכחות ילדים'), pend = tab('ילדים לבדיקה');
  [['ישראלי', 'שמעון', 'ראובן', '0521111111'], ['ישראלי', 'לוי', 'ראובן', ''], ['לדוגמה', 'אשר', '', '']].forEach((r, i) => r.forEach((v, j) => kids.set(i + 2, j + 2, v)));
  const seen = d => att.data.slice(1).filter(r => O.toKey_(r[0], tz) === d).map(r => r[1]).join(), D = '2026-12-12', PAST = '2026-12-05';
  assert.throws(() => W('gabbaiKids', 'x', ''), /כניסה מחדש/); assert.throws(() => W('gabbaiKidSet', 'x', { id: 'C001' }), /כניסה מחדש/); assert.throws(() => W('gabbaiKidsResolve', 'x', []), /כניסה מחדש/);
  let r = W('gabbaiKids', s, ''); assert.equal(r.date, D); assert.deepEqual(r.kids.map(x => [x.id, x.first, x.parent]), [['C001', 'שמעון', 'ראובן'], ['C002', 'לוי', 'ראובן'], ['C003', 'אשר', '']]); assert(!/0521/.test(JSON.stringify(r)), 'no phones');
  // a tap registers, once; taken back; a past date; a day without an activity
  assert.deepEqual(W('gabbaiKidSet', s, { id: 'C001', date: D, on: true }).here, ['C001']); W('gabbaiKidSet', s, { id: 'C001', date: D, on: true }); assert.equal(seen(D), 'C001'); assert.equal(att.data[1][3], 'גבאי');
  W('gabbaiKidSet', s, { id: 'C002', date: PAST, on: true }); assert.equal(seen(PAST), 'C002'); assert.deepEqual(W('gabbaiKids', s, PAST).here, ['C002']);
  assert.deepEqual(W('gabbaiKidSet', s, { id: 'C001', date: D, on: false }).here, []); assert.equal(seen(D), ''); assert.equal(seen(PAST), 'C002');
  assert(/אין פעילות/.test(W('gabbaiKidSet', s, { id: 'C001', date: '2026-12-09', on: true }).message)); assert.equal(W('gabbaiKidSet', s, { id: 'C999', date: D, on: true }).ok, false);
  // a new child: asks when there is a similar one; the parent's name may be empty; sent twice = one child
  r = W('gabbaiKidNew', s, { first: 'שימי', last: 'ישראלי', parent: '', date: D }); assert.equal(r.similar[0].id, 'C001'); assert.equal(kids.getLastRow(), 4);
  assert.equal(W('gabbaiKidNew', s, { first: '', last: 'ישראלי', date: D }).ok, false);
  const twin = { first: 'שימי', last: 'ישראלי', parent: '', date: D, sure: true }; r = W('gabbaiKidNew', s, twin); assert.equal(r.kid.id, 'C004'); W('gabbaiKidNew', s, twin);
  assert.equal(kids.getLastRow(), 5); assert.equal(seen(D), 'C004');
  r = W('gabbaiKidNew', s, { first: 'נפתלי', last: 'חדשים', parent: 'יוסף', date: D }); assert.equal(r.kid.id, 'C005');
  assert.deepEqual(W('kidsFind', { phone: '0522222222', first: 'יוסף', last: 'חדשים' }).kids.map(x => [x.id, x.here]), [['C005', true]], 'his parent finds him next time');
  // approval: cards per parent; approve, reject; once; a child registered meanwhile isn't counted twice
  const ask = (phone, first, tick, add) => W('kidsSubmit', { phone, first, last: 'ישראלי', tick, add, device: 'mobile', loc: { lat: 30.24, lng: 35.77, acc: 10 }, outsideOk: true });
  O.setSettings_({ 'מיקום בית הכנסת — קו רוחב': 30.1357924, 'מיקום בית הכנסת — קו אורך': 35.7654321, 'רדיוס מותר (מטרים)': 50 });
  ask('0521111111', 'ראובן', ['C001', 'C002'], []); ask('0523333333', 'יעקב', [], [{ first: 'זבולון', last: 'ישראלי', same: '' }]);
  assert.equal(W('gabbaiInit', s).kidsPending, 3); r = W('gabbaiKidRequests', s); assert.equal(r.length, 2); assert.equal(r[0].by, 'ראובן ישראלי · 052-1111111'); assert.equal(r[0].at, '20:00'); assert(/מ׳/.test(r[0].note)); assert.deepEqual(r[0].kids.map(x => x.name), ['שמעון ישראלי', 'לוי ישראלי']);
  const [a, b] = r[0].kids, c = r[1].kids[0], dec = (x, ok) => ({ id: x.id, kid: x.kid, ok });
  r = W('gabbaiKidsResolve', s, [dec(a, true), dec(b, false), { id: c.id, kid: 'C001', ok: true }]); assert.deepEqual([r.approved, r.rejected, r.left.length], [1, 1, 1]);
  assert.equal(seen(D), 'C004,C005,C001'); assert.equal(att.data[att.data.length - 1][4], 'ראובן ישראלי · 052-1111111'); assert.deepEqual(pend.data.slice(1).map(x => x[7]), ['טופל', 'לא נרשם', 'ממתין']);
  assert.equal(W('gabbaiKidsResolve', s, [dec(a, true)]).approved, 0, 'already handled'); assert.equal(seen(D), 'C004,C005,C001');
  W('gabbaiKidSet', s, { id: c.kid, date: D, on: true }); assert.equal(W('gabbaiKidRequests', s).length, 0, 'registered by hand: nothing left to approve');
  // children only: the adults' tools are off, whatever their percentages
  for (const f of ['gabbaiWeekly', 'gabbaiFinal', 'gabbaiRebbe', 'gabbaiDrawInfo', 'gabbaiDraw']) assert.throws(() => W(f, s, ''), /ילדים בלבד/, f);
  O.menuDraw(); O.menuWeekly(); O.menuFinal(); O.menuRebbe(); assert.equal(envO.log.filter(l => l[0] === 'alert' && /ילדים בלבד/.test(l[1])).length, 4);
  r = W('gabbaiInit', s); assert.deepEqual([r.lotteryOn, r.rebbeOn, r.who], [false, false, 'kids']); assert.deepEqual([W('gabbaiLink', s).threshold, W('gabbaiLink', s).rebbe], [0, 0]);
  set('מי נרשם', 'מבוגרים וילדים'); assert.equal(W('gabbaiInit', s).lotteryOn, true); W('gabbaiFinal', s);
  console.log('children: organizers OK');
}

// ---------- Children: editing a child in the gabbai tools ----------
{
  const envE = makeEnv(), E = envE.ctx, tz = 'Asia/Jerusalem'; E.setup();
  envE.now.offsetMs = Date.parse('2026-12-12T18:00:00Z') - Date.now();
  const k = envE.props.KIOSK_KEY, tab = n => envE.ss.getSheetByName(n), st = tab('הגדרות');
  const set = (l, v) => envE.userEdit('הגדרות', 'B' + (st.data.findIndex(x => x[0] === l) + 1), v);
  const W = (fn, ...a) => { E.__webContext = true; try { return noDates(E[fn](k, ...a)); } finally { E.__webContext = false; } };
  set('תחילת התקופה', E.keyToDate_('2026-11-01', tz)); set('סוף התקופה', E.keyToDate_('2027-03-01', tz)); set('ימי הפעילות', 'ש'); set('מי נרשם', 'ילדים'); E.setup();
  const kids = tab('ילדים'), att = tab('נוכחות ילדים'), A1 = '0521111111', A2 = '0522222222', A3 = '0523333333';
  [['ישראלי', 'שימון', 'ראובן'], ['ישראלי', 'לוי', 'ראובן'], ['לדוגמה', 'אשר', '']].forEach((r, i) => r.forEach((v, j) => kids.set(i + 2, j + 2, v)));
  const s = W('kioskLogin', E.gabbaiPin_()).token, row = id => kids.data.find(x => x[0] === id), save = d => W('gabbaiKidSave', s, d);
  const find = (phone, first, last) => W('kidsFind', { phone, first, last }).kids.map(x => x.id).join();
  const sub = (phone, first, d) => W('kidsSubmit', Object.assign({ phone, first, last: 'ישראלי', device: 'mobile' }, d));
  assert.equal(find(A1, 'ראובן', 'ישראלי'), 'C001,C002'); sub(A1, 'ראובן', { tick: ['C001', 'C002'] }); sub(A2, 'ראובן', { add: [{ first: 'לוי', last: 'ישראלי', same: 'C002' }] });
  assert.throws(() => W('gabbaiKidCard', 'x', 'C001'), /כניסה מחדש/); assert.throws(() => W('gabbaiKidSave', 'x', { id: 'C001', first: 'א' }), /כניסה מחדש/); assert.throws(() => W('gabbaiKidCard', s, 'C999'), /לא נמצא/);
  let r = W('gabbaiKidCard', s, 'C001'); assert.deepEqual(r, { id: 'C001', first: 'שימון', last: 'ישראלי', parent: 'ראובן', status: '', phones: [{ phone: A1, text: '052-1111111', name: 'ראובן ישראלי' }], notMine: [], count: 1, lastDay: '2026-12-12' });
  // the name, also beside the past attendance; the rest of the row and the other children stay
  kids.set(2, 9, 'הערה'); const other = JSON.stringify(row('C002'));
  r = save({ id: 'C001', first: ' =שמעון ' }); assert.deepEqual([r.first, r.last, r.same], ['שמעון', 'ישראלי', 0]); assert.equal(row('C001')[4], A1); assert.equal(row('C001')[8], 'הערה'); assert.equal(JSON.stringify(row('C002')), other);
  assert.deepEqual(att.data.slice(1).map(x => x[2]), ['שמעון ישראלי', 'לוי ישראלי']); assert.equal(W('gabbaiKids', s, '').kids[0].first, 'שמעון', 'the search list is fresh');
  assert.throws(() => save({ id: 'C001', first: '?' }), /שם פרטי/); assert.throws(() => save({ id: 'C001', last: '' }), /משפחה/); assert.equal(save({ id: 'C001', parent: '' }).parent, ''); save({ id: 'C001', parent: 'ראובן' });
  // phones: a parent linked one while the screen was open; adding, removing, refusing a wrong one
  assert.throws(() => save({ id: 'C001', addPhones: ['12'] }), /הטלפון/); r = save({ id: 'C002', addPhones: ['052-3333333', A3], dropPhones: [A1] }); assert.equal(row('C002')[4], A2 + '; ' + A3); assert.equal(find(A1), 'C001'); assert.equal(find(A3, 'יעקב', 'אחר'), 'C002');
  assert.throws(() => save({ id: 'C002', addPhones: [1, 2, 3, 4, 5].map(i => '054000000' + i) }), /עד 6/); assert.equal(row('C002')[4], A2 + '; ' + A3, 'nothing was written');
  // "לא שלי" taken back; adding the phone takes it back too
  sub(A2, 'ראובן', { notMine: ['C002'] }); assert.equal(row('C002')[5], A2); r = save({ id: 'C002', allowPhones: [A2] }); assert.equal(row('C002')[5], ''); assert.equal(r.notMine.length, 0);
  sub(A3, 'יעקב', { notMine: ['C002'] }); save({ id: 'C002', addPhones: [A3] }); assert.deepEqual(row('C002').slice(4, 6), [A3, '']);
  // too big, and back; another status is kept unless it is changed
  assert.equal(save({ id: 'C001', big: true }).status, 'גדול מדי'); assert.equal(find(A1), ''); save({ id: 'C001', big: false }); assert.equal(find(A1), 'C001');
  kids.set(4, 7, 'עבר דירה'); assert.equal(save({ id: 'C003', parent: 'יוסף' }).status, 'עבר דירה');
  // exactly like another child: saved, and said
  assert.equal(save({ id: 'C002', first: 'שמעון' }).same, 1);
  // a child waiting for approval is renamed there too
  E.setSettings_({ 'מיקום בית הכנסת — קו רוחב': 32, 'מיקום בית הכנסת — קו אורך': 35, 'רדיוס מותר (מטרים)': 50 }); envE.now.offsetMs += 7 * 864e5;
  const s2 = W('kioskLogin', E.gabbaiPin_()).token;
  sub(A1, 'ראובן', { tick: ['C001'], loc: { lat: 32.1, lng: 35, acc: 10 }, outsideOk: true }); W('gabbaiKidSave', s2, { id: 'C001', last: 'חדשים' }); assert.equal(W('gabbaiKidRequests', s2)[0].kids[0].name, 'שמעון חדשים');
  set('מי נרשם', 'מבוגרים'); assert.throws(() => W('gabbaiKidSave', s2, { id: 'C001', first: 'לוי' }), /לא נרשמים ילדים/);
  console.log('children: editing a child OK');
}

// ---------- No real place in git: every precise coordinate is the invented one, or a city centre ----------
{
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), bad = [];
  const allowed = ['30.1357924', '35.7654321', '30.13579', '35.76543', '30.1359',                  // invented, in the desert
                   '31.7683', '35.2137', '32.794', '34.9896', '32.0853', '34.7818'];               // Jerusalem, Haifa, Tel Aviv
  const walk = f => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).filter(x => x !== 'shots').forEach(x => walk(path.join(f, x)))
    : /\.(js|gs|html|md|json|example|ps1|sh)$/.test(f) && !/(minyanim|maintainer)\.json$|Secrets\.gs$|Maintainer\.gs$/.test(f) &&
      (fs.readFileSync(f, 'utf8').match(/\b(?:29|3[0-5])\.\d{3,}/g) || []).forEach(v => { if (!allowed.includes(v)) bad.push(path.relative(root, f)); }));
  ['src', 'test', 'docs', 'deploy', 'README.md', 'CLAUDE.md'].forEach(f => walk(path.join(root, f)));
  assert.deepEqual(bad, [], 'a precise coordinate that may be a real place');
  console.log('no real coordinates in the project OK');
}

console.log('\nALL OK');
