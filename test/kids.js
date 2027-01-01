// A parent registers their children on the page, on a phone and on the shul's tablet (needs: npm install playwright).
const assert = require('assert');
const { chromium } = require('playwright');
const { makeEnv } = require('./mock');
const env = makeEnv(); const G = env.ctx; G.setup();
const tz = 'Asia/Jerusalem', st = env.ss.getSheetByName('הגדרות');
const set = (l, v) => env.userEdit('הגדרות', 'B' + (st.data.findIndex(x => x[0] === l) + 1), v);
env.now.offsetMs = Date.parse('2026-12-05T18:00:00Z') - Date.now();                           // Motzaei Shabbat, 20:00
set('שם הפעילות', 'לימוד הורים וילדים'); set('תחילת התקופה', G.keyToDate_('2026-11-01', tz)); set('סוף התקופה', G.keyToDate_('2027-03-01', tz));
set('ימי הפעילות', 'ש'); set('מי נרשם', 'ילדים'); set('קישור לקבוצת הוואטסאפ', 'https://chat.whatsapp.com/TestGroup123'); G.setup();
const kids = env.ss.getSheetByName('ילדים'), att = env.ss.getSheetByName('נוכחות ילדים'), pend = env.ss.getSheetByName('ילדים לבדיקה');
[['ישראלי', 'שמעון', 'ראובן'], ['ישראלי', 'לוי', 'ראובן'], ['ישראלי', 'מנחם מענדל', 'ראובן'], ['ישראלי', 'גד', 'יעקב']].forEach((r, i) => r.forEach((v, j) => kids.set(i + 2, j + 2, v)));
const key = env.props.KIOSK_KEY;
const shim = `(function(){function r(h){return new Proxy({},{get:function(_,p){if(p==='withSuccessHandler')return function(f){return r(Object.assign({},h,{ok:f}))};if(p==='withFailureHandler')return function(f){return r(Object.assign({},h,{fail:f}))};return function(){var a=[].slice.call(arguments);window.__gs(p,JSON.stringify(a)).then(function(x){var o=JSON.parse(x);if(o.err){h.fail&&h.fail({message:o.err})}else{h.ok&&h.ok(o.val)}})}}})}window.google={script:{run:r({})}}})();`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const calls = [], errors = [];
(async () => {
  const browser = await chromium.launch();
  async function context(o) { return browser.newContext(Object.assign({ viewport: { width: 390, height: 760 }, userAgent: IPHONE, hasTouch: true, isMobile: true }, o)); }
  async function open(ctx, params) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.exposeFunction('__gs', (fn, a) => {
      calls.push(fn); G.__webContext = true;
      try { return JSON.stringify({ val: G[fn](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ err: e.message }); } finally { G.__webContext = false; }
    });
    const html = G.doGet({ parameter: Object.assign({ k: key }, params || {}) }).html.replace('<head>', '<head><script>' + shim + '</script>');
    await p.route('https://kiosk.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
    await p.route(/fonts\.g/, r => r.abort());
    await p.goto('https://kiosk.test/'); await p.waitForTimeout(300);
    return p;
  }
  const w = (p, ms) => p.waitForTimeout(ms || 250);
  const names = p => p.$$eval('#kidsList .kid', x => x.map(k => k.querySelector('.kid-name').textContent + (k.classList.contains('on') ? '+' : '') + (k.classList.contains('off') ? '-' : '')));
  const tap = (p, name) => p.click(`#kidsList .kid:has(.kid-name:text-is("${name}")) .kid-tick`);
  const mark = (p, name, label) => p.click(`#kidsList .kid:has(.kid-name:text-is("${name}")) .link:text-is("${label}")`);
  const fits = async (p, what) => assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling: ' + what);
  const main = async p => (await p.textContent('#submit')).trim();

  // ---- first time on a phone: phone, name, "המשך", tick, "רישום" ----
  const father = await context(); let p = await open(father);
  assert.equal(await main(p), 'המשך'); assert(await p.isHidden('#kids')); assert.equal((await p.textContent('#phoneNote')).trim(), '(חובה)');
  await p.click('#submit'); assert(/מספר טלפון/.test(await p.textContent('#msg')));
  await p.fill('#phone', '052-1111111'); await w(p);
  assert(/מספר חדש/.test(await p.textContent('#phoneHit')));
  await p.click('#submit'); await w(p); assert(/שם משפחה ושם פרטי/.test(await p.textContent('#msg')));
  await p.fill('#last', 'ישראלי'); await p.fill('#first', 'ראובן'); await w(p); assert(await p.isHidden('#sugg'), 'no list of other parents');
  await p.screenshot({ path: 'test/shots/c1-new-parent.png', fullPage: true });
  await p.click('#submit'); await w(p);
  assert.deepEqual(await names(p), ['שמעון', 'לוי', 'מנחם מענדל'], 'nobody ticked in advance'); assert.equal(await main(p), 'רישום');
  await p.click('#submit'); assert.equal(await p.textContent('#msg'), 'נא לסמן מי הגיע');
  await tap(p, 'שמעון'); await tap(p, 'לוי'); await mark(p, 'מנחם מענדל', 'לא שלי');
  assert.deepEqual(await names(p), ['שמעון+', 'לוי+', 'מנחם מענדל-']);
  await p.screenshot({ path: 'test/shots/c2-children.png', fullPage: true }); await fits(p, 'children');
  await mark(p, 'מנחם מענדל', 'ביטול'); assert.deepEqual(await names(p), ['שמעון+', 'לוי+', 'מנחם מענדל']); await mark(p, 'מנחם מענדל', 'לא שלי');
  await p.fill('#first', 'ראובן ב'); assert(await p.isHidden('#kids'), 'another name: another list'); assert.equal(await main(p), 'המשך');
  await p.fill('#first', 'ראובן'); await p.click('#submit'); await w(p); await tap(p, 'שמעון'); await tap(p, 'לוי'); await mark(p, 'מנחם מענדל', 'לא שלי');
  await p.click('#submit'); await w(p);
  assert.equal(await p.textContent('#doneTitle'), 'נרשמו 2 ילדים'); assert.equal(await p.textContent('#doneText'), 'שמעון, לוי');
  assert.equal(await p.getAttribute('#waJoin', 'href'), 'https://chat.whatsapp.com/TestGroup123'); assert(await p.isVisible('#waJoin'));
  await p.screenshot({ path: 'test/shots/c3-done.png', fullPage: true });
  await p.waitForTimeout(6500); assert(await p.isVisible('#done'), 'the confirmation stays on a personal phone'); assert.equal(att.getLastRow(), 3);

  // ---- next time: the phone is remembered; one call finds the children ----
  calls.length = 0; p = await open(father);
  assert.deepEqual(calls, ['kidsFind']); assert(/שלום, ראובן ישראלי/.test(await p.textContent('#phoneHit'))); assert(await p.isHidden('#names'));
  assert.deepEqual(await names(p), ['שמעון+', 'לוי+']); assert.equal(await p.locator('.kid-state').count(), 2, 'already registered tonight');
  await p.click('#submit'); assert(/כבר רשומים/.test(await p.textContent('#msg')));
  // adding: a name that is in the list → the question; "another child" → a new one
  await p.click('#kidAdd'); assert.equal(await p.inputValue('#kidLast'), 'ישראלי');
  await p.fill('#kidFirst', 'מנדי'); await p.click('#kidOk'); await w(p);
  assert(/האם זה אותו ילד/.test(await p.textContent('#kidAsk'))); assert(/שם ההורה: ראובן/.test(await p.textContent('#kidAsk')));
  await p.screenshot({ path: 'test/shots/c4-same-child.png', fullPage: true }); await fits(p, 'same child');
  await p.click('#submit'); assert(/נא לענות/.test(await p.textContent('#msg')));
  await p.click('#kidAsk button >> nth=0'); assert.deepEqual(await names(p), ['שמעון+', 'לוי+', 'מנחם מענדל+']);
  // the big button with a typed, not yet added name adds it and registers
  await p.click('#kidAdd'); await p.fill('#kidFirst', 'זבולון'); await p.click('#submit'); await w(p, 500);
  assert.equal(await p.textContent('#doneText'), 'מנחם מענדל, זבולון'); assert.equal(att.getLastRow(), 5);
  await p.click('#again'); await w(p); assert.deepEqual(await names(p), ['שמעון+', 'לוי+', 'מנחם מענדל+', 'זבולון+']);
  // "גדול מדי" alone is saved
  env.now.offsetMs += 7 * 86400000; await p.close(); p = await open(father);
  assert.deepEqual(await names(p), ['שמעון', 'לוי', 'מנחם מענדל', 'זבולון'], 'a new evening');
  await mark(p, 'זבולון', 'גדול מדי'); await p.click('#submit'); await w(p); assert.equal(await p.textContent('#doneTitle'), 'השינויים נשמרו'); assert.equal(att.getLastRow(), 5);
  await father.close();

  // ---- a parent whose children are not in the list: straight to adding ----
  const other = await context(); p = await open(other);
  await p.fill('#phone', '052-2222222'); await p.fill('#last', 'לדוגמה'); await p.fill('#first', 'יוסף'); await p.click('#submit'); await w(p);
  assert(/לא מצאנו ילדים/.test(await p.textContent('#kidsTitle'))); assert(await p.isVisible('#kidForm')); assert.equal(await p.inputValue('#kidLast'), 'לדוגמה');
  await p.screenshot({ path: 'test/shots/c5-no-children.png', fullPage: true });
  await p.click('#submit'); assert.equal(await p.textContent('#msg'), 'נא להוסיף ילד');
  await p.fill('#kidFirst', 'אשר'); await p.click('#kidOk'); await w(p); assert.deepEqual(await names(p), ['אשר+']);
  await p.click('#kidsList .link:text-is("הסרה")'); assert.deepEqual(await names(p), []);
  await p.click('#kidAdd').catch(() => {}); await p.fill('#kidFirst', 'אשר'); await p.click('#submit'); await w(p, 500); assert.equal(await p.textContent('#doneText'), 'אשר');
  await other.close();

  // ---- outside: the usual screen, then for approval ----
  G.setSettings_({ 'מיקום בית הכנסת — קו רוחב': 30.1357924, 'מיקום בית הכנסת — קו אורך': 35.7654321, 'רדיוס מותר (מטרים)': 50 });
  const away = await context({ geolocation: { latitude: 32.01, longitude: 35.7654321, accuracy: 10 }, permissions: ['geolocation'] }); p = await open(away);
  await p.fill('#phone', '052-2222222'); await w(p); await p.click('#kidAdd'); await p.fill('#kidFirst', 'נפתלי'); await p.click('#kidOk'); await w(p);
  await p.click('#submit'); await w(p, 600); assert(/מחוץ לבית הכנסת/.test(await p.textContent('#whereTitle')));
  const n = att.getLastRow(); await p.click('#whereSend'); await w(p, 400);
  assert.equal(await p.textContent('#doneTitle'), 'הרישום התקבל'); assert(/יאשר/.test(await p.textContent('#doneText'))); assert.equal(att.getLastRow(), n); assert.equal(pend.getLastRow(), 2);
  await away.close(); G.setSettings_({ 'מיקום בית הכנסת — קו רוחב': '', 'מיקום בית הכנסת — קו אורך': '' });

  // ---- the shul's tablet: resets by itself, no WhatsApp button ----
  const tablet = await context({ viewport: { width: 800, height: 1000 } }); p = await open(tablet, { device: 'kiosk' });
  await p.fill('#phone', '052-1111111'); await w(p); await tap(p, 'לוי'); await p.click('#submit'); await w(p, 400);
  assert.equal(await p.textContent('#doneText'), 'לוי'); assert(await p.isHidden('#waJoin'));
  await p.waitForTimeout(6300); assert(await p.isVisible('#form')); assert(await p.isHidden('#kids')); assert.equal(await p.inputValue('#phone'), '');
  await tablet.close();

  // ---- adults and children: "אני" is ticked; an adult without a phone registers alone ----
  set('מי נרשם', 'מבוגרים וילדים');
  const both = await context(); p = await open(both);
  assert.equal(await main(p), 'רישום'); await p.fill('#last', 'לדוגמה'); await p.fill('#first', 'יששכר'); await p.click('#submit'); await w(p, 400);
  assert(/תודה, יששכר לדוגמה/.test(await p.textContent('#doneTitle'))); await p.click('#again');
  await p.fill('#phone', '052-1111111'); await w(p); assert.deepEqual(await names(p), ['אני+', 'שמעון', 'לוי+', 'מנחם מענדל']);
  await tap(p, 'שמעון'); await p.screenshot({ path: 'test/shots/c6-both.png', fullPage: true }); await fits(p, 'both');
  await p.click('#submit'); await w(p, 400); assert(/שמעון/.test(await p.textContent('#doneText'))); assert(/גם הנוכחות שלך נרשמה/.test(await p.textContent('#doneText'))); assert(await p.isVisible('#doneStats'));
  await both.close();
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('children on the page OK');
})().catch(e => { console.error(e); process.exit(1); });
