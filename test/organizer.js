// The organizers of a children's activity: search and tap in gabbai mode, a new child, approvals in the tools page
// (needs: npm install playwright).
const assert = require('assert');
const { chromium } = require('playwright');
const { makeEnv } = require('./mock');
const env = makeEnv(); const G = env.ctx; G.setup();
const tz = 'Asia/Jerusalem', st = env.ss.getSheetByName('הגדרות');
const set = (l, v) => env.userEdit('הגדרות', 'B' + (st.data.findIndex(x => x[0] === l) + 1), v);
env.now.offsetMs = Date.parse('2026-12-12T18:00:00Z') - Date.now();                           // Motzaei Shabbat, 20:00
set('שם הפעילות', 'לימוד הורים וילדים'); set('תחילת התקופה', G.keyToDate_('2026-11-01', tz)); set('סוף התקופה', G.keyToDate_('2027-03-01', tz));
set('ימי הפעילות', 'ש'); set('מי נרשם', 'ילדים'); G.setup();
env.props.WEB_URL = 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec';
const kids = env.ss.getSheetByName('ילדים'), att = env.ss.getSheetByName('נוכחות ילדים'), pend = env.ss.getSheetByName('ילדים לבדיקה');
[['ישראלי', 'שמעון', 'ראובן'], ['ישראלי', 'לוי', 'ראובן'], ['לדוגמה', 'אשר', 'יוסף'], ['לדוגמה', 'מנחם מענדל', '']].forEach((r, i) => r.forEach((v, j) => kids.set(i + 2, j + 2, v)));
const key = env.props.KIOSK_KEY, pin = G.gabbaiPin_();
const shim = `(function(){function r(h){return new Proxy({},{get:function(_,p){if(p==='withSuccessHandler')return function(f){return r(Object.assign({},h,{ok:f}))};if(p==='withFailureHandler')return function(f){return r(Object.assign({},h,{fail:f}))};return function(){var a=[].slice.call(arguments);window.__gs(p,JSON.stringify(a)).then(function(x){var o=JSON.parse(x);if(o.err){h.fail&&h.fail({message:o.err})}else{h.ok&&h.ok(o.val)}})}}})}window.google={script:{run:r({})}}})();`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const errors = [];
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, userAgent: IPHONE, hasTouch: true, isMobile: true });
  async function open(params) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.exposeFunction('__gs', (fn, a) => {
      G.__webContext = true;
      try { return JSON.stringify({ val: G[fn](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ err: e.message }); } finally { G.__webContext = false; }
    });
    const html = G.doGet({ parameter: Object.assign({ k: key }, params) }).html.replace('<head>', '<head><script>' + shim + '</script>');
    await p.route('https://kiosk.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
    await p.route(/fonts\.g|cdnjs/, r => r.abort());
    await p.goto('https://kiosk.test/'); await p.waitForTimeout(300);
    return p;
  }
  const w = (p, ms) => p.waitForTimeout(ms || 250);
  const list = p => p.$$eval('#orgList .kid', x => x.map(k => k.querySelector('.kid-name').firstChild.textContent + (k.classList.contains('on') ? '+' : '')));
  const row = name => `#orgList .kid:has(.kid-name:has-text("${name}"))`;
  const fits = async (p, what) => assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling: ' + what);
  const login = async p => { await p.click('#gabbaiOn'); await p.fill('#pin', pin); await p.click('#pinOk'); await w(p, 400); };

  let p = await open({}); assert(await p.isHidden('#org'), 'parents have no search'); await login(p);
  assert(await p.isVisible('#org')); assert(await p.isHidden('#form'), 'children only: the search replaces the form'); assert.equal(await p.textContent('#orgCount'), 'נרשמו היום: 0');
  // part of the surname → brothers together; one tap registers
  await p.fill('#orgSearch', 'ישר'); assert.deepEqual(await list(p), ['לוי ישראלי', 'שמעון ישראלי']); assert(/הורה: ראובן/.test(await p.textContent(row('לוי'))));
  await p.click(row('לוי') + ' .kid-tick'); await w(p); assert.deepEqual(await list(p), ['לוי ישראלי+', 'שמעון ישראלי']); assert.equal(att.getLastRow(), 2); assert.equal(await p.textContent('#orgCount'), 'נרשמו היום: 1');
  assert(/^מוצאי שבת/.test(await p.textContent('#gregDate')), 'the header never says Shabbat');
  await p.click(row('שמעון') + ' .kid-tick'); await w(p); await p.screenshot({ path: 'test/shots/o1-search.png', fullPage: true }); await fits(p, 'search');
  // a wrong tap: "ביטול", and once more
  await p.click(row('שמעון') + ' .link'); assert(/לבטל/.test(await p.textContent(row('שמעון')))); assert.equal(att.getLastRow(), 3); await p.click(row('שמעון') + ' .link'); await w(p); assert.deepEqual(await list(p), ['לוי ישראלי+', 'שמעון ישראלי']); assert.equal(att.getLastRow(), 2);
  // by the parent's name; by another spelling
  await p.fill('#orgSearch', 'יוסף'); assert.deepEqual(await list(p), ['אשר לדוגמה']); await p.fill('#orgSearch', 'מנדי לדוגמא'); assert((await list(p)).includes('מנחם מענדל לדוגמה'));
  // a new child: what was searched is filled in; a similar one is asked about
  await p.fill('#orgSearch', 'שימי ישראלי'); await p.click('#orgNew'); assert.deepEqual([await p.inputValue('#orgFirst'), await p.inputValue('#orgLast')], ['שימי', 'ישראלי']);
  await p.click('#orgOk'); await w(p); assert(/האם זה אותו ילד/.test(await p.textContent('#orgAsk'))); await p.screenshot({ path: 'test/shots/o2-similar.png', fullPage: true });
  await p.click('#orgAsk button >> nth=0'); await w(p); assert.deepEqual(await list(p), ['שמעון ישראלי+']); assert.equal(kids.getLastRow(), 5);
  await p.fill('#orgSearch', 'זבולון חדשים'); assert(/לא נמצא/.test(await p.textContent('#orgList'))); await p.click('#orgNew'); await p.screenshot({ path: 'test/shots/o3-new.png', fullPage: true }); await fits(p, 'new child');
  await p.click('#orgOk'); await w(p); assert.deepEqual(await list(p), ['זבולון חדשים+']); assert.equal(kids.getLastRow(), 6); assert.equal(await p.textContent('#orgCount'), 'נרשמו היום: 3');
  // a past date has its own list; a date without an activity is refused
  await p.fill('#date', '2026-12-05'); await w(p); assert.equal(await p.textContent('#orgCount'), 'נרשמו ב-05/12: 0'); await p.fill('#orgSearch', 'אשר'); await p.click(row('אשר') + ' .kid-tick'); await w(p); assert.equal(await p.textContent('#orgCount'), 'נרשמו ב-05/12: 1');
  await p.fill('#date', '2026-12-09'); await w(p); await p.click(row('אשר') + ' .kid-tick'); await w(p); assert(/אין פעילות/.test(await p.textContent('#orgMsg'))); assert.deepEqual(await list(p), ['אשר לדוגמה']);
  await p.click('#gabbaiOff'); await w(p); assert(await p.isHidden('#org')); assert(await p.isVisible('#form')); assert.equal(await p.evaluate(() => ORG.kids.length), 0, 'the list leaves with the organizer');

  // adults and children: the search, and the form under it
  set('מי נרשם', 'מבוגרים וילדים'); await p.close(); p = await open({}); await login(p);
  assert(await p.isVisible('#org') && await p.isVisible('#form') && await p.isVisible('#orgAdult')); await p.fill('#last', 'לדוגמה'); await p.fill('#first', 'יוסף'); await p.click('#submit'); await w(p, 400); assert.equal(await p.textContent('#doneTitle'), 'יוסף לדוגמה');
  set('מי נרשם', 'ילדים');

  // the tools page: approve one, reject one, then all; adults' tools are off
  ['ראובן', 'יעקב'].forEach((n, i) => pendAdd(i, n));
  function pendAdd(i, n) { [['C003', 'אשר לדוגמה'], ['C004', 'מנחם מענדל לדוגמה']].forEach((k, j) => [['W' + i + j], new Date(Date.now() + env.now.offsetMs), G.keyToDate_('2026-12-12', tz), k[0], k[1], n + ' לדוגמה · 052-111111' + i, 'נשלח מחוץ לבית הכנסת, כ-850 מ׳', 'ממתין'].flat().forEach((v, c) => pend.set(2 + i * 2 + j, c + 1, v))); }
  await p.close(); p = await open({}); await login(p); assert(/ממתינים לאישור: 4/.test(await p.textContent('#orgWaiting')), 'the page says how many wait');
  await p.close(); const q = await open({ view: 'gabbai' }); await q.fill('#pin', pin); await q.click('#loginBtn'); await w(q, 400);
  assert.equal(await q.textContent('#kidsCnt'), '4'); for (const t of ['review', 'weekly', 'final', 'rebbe', 'draw', 'person', 'dups', 'import']) assert(await q.isDisabled('[data-go=' + t + ']'), t);
  await q.screenshot({ path: 'test/shots/o4-tools.png', fullPage: true });
  await q.click('[data-go=kids]'); await w(q); assert.equal(await q.locator('#kidsList .group').count(), 2); await q.screenshot({ path: 'test/shots/o5-approve.png', fullPage: true }); await fits(q, 'approvals');
  const n = att.getLastRow(); await q.click('.kidReq button[data-ok="1"] >> nth=0'); await w(q); assert(/אושרו: 1/.test(await q.textContent('#kidsNote'))); assert.equal(att.getLastRow(), n + 1);
  await q.click('.kidReq button[data-ok=""] >> nth=0'); await w(q); assert(/נדחו: 1/.test(await q.textContent('#kidsNote'))); assert.equal(att.getLastRow(), n + 1);
  await q.click('#barBtn'); assert(/לאשר את כולם/.test(await q.textContent('#barBtn'))); await q.click('#barBtn'); await w(q); assert(/אין ילדים שממתינים/.test(await q.textContent('#kidsList'))); assert.equal(att.getLastRow(), n + 2, 'a child sent by two parents counts once');
  // editing a child: found by the parent's name; nothing is saved before "שמירה"; leaving warns once
  await q.click('#back'); await w(q); await q.click('[data-go=kid]'); await w(q); await q.fill('#kidSearch', 'ראובן'); assert.equal(await q.locator('.kidPick').count(), 2); await q.click('.kidPick:has-text("שמעון")'); await w(q);
  assert.equal(await q.inputValue('#kidFirst'), 'שמעון'); assert(/נכח פעם אחת/.test(await q.textContent('#kidStats'))); assert(await q.isHidden('#bar')); assert(/אין טלפון מקושר/.test(await q.textContent('#kidPhones')));
  await q.fill('#kidFirst', 'שמעון דוד'); assert(await q.isVisible('#bar')); await q.fill('#kidPhone', '12'); await q.click('#kidPhoneAdd'); assert(/אינו תקין/.test(await q.textContent('#kidNote')));
  await q.fill('#kidPhone', '052-4444444'); await q.click('#kidPhoneAdd'); await q.fill('#kidPhone', '0525555555'); await q.click('#kidPhoneAdd'); assert.equal(await q.locator('#kidPhones .kidPhone').count(), 2);
  await q.click('#kidPhones button >> nth=1'); assert.equal(await q.locator('#kidPhones .kidPhone').count(), 1, 'a new number taken off again'); await q.screenshot({ path: 'test/shots/o6-edit.png', fullPage: true }); await fits(q, 'editing');
  await q.click('#back'); assert(await q.isVisible('#v-kid')); assert(/לא נשמרו/.test(await q.textContent('#kidNote'))); assert.equal(kids.data[1][2], 'שמעון');
  await q.fill('#kidPhone', '0526666666'); await q.click('#barBtn'); await w(q); assert(/נשמר/.test(await q.textContent('#kidNote'))); assert.deepEqual([kids.data[1][2], kids.data[1][4]], ['שמעון דוד', '0524444444; 0526666666'], 'a number left in the field is saved too'); assert(await q.isHidden('#bar'));
  // a phone off and on again is no change; "גדול מדי"
  await q.click('#kidPhones button >> nth=0'); assert.equal(await q.locator('.kidPhone.gone').count(), 1); assert(await q.isVisible('#bar')); await q.click('#kidPhones button >> nth=0'); assert(await q.isHidden('#bar'));
  await q.click('#kidPhones button >> nth=0'); await q.check('#kidBig'); await q.click('#barBtn'); await w(q); assert.deepEqual([kids.data[1][4], kids.data[1][6]], ['0526666666', 'גדול מדי']);
  await q.fill('#kidSearch', 'שמעון'); assert(/לא מוצג/.test(await q.textContent('#kidFound'))); await q.click('#back'); await w(q); assert(await q.isVisible('#v-home'));
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('organizers on the pages OK');
})().catch(e => { console.error(e); process.exit(1); });
