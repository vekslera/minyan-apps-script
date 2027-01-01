// Gabbai tools page in a browser: login, every tool, logout; on a computer and at phone width
// (needs: npm install playwright). Served from a real origin so sessionStorage works.
const assert = require('assert');
const { chromium } = require('playwright');
const { makeEnv } = require('./mock');
const fs = require('fs'), path = require('path');
// The QR and PDF libraries normally come from cdnjs; here from a local copy when there is one
// (npm install qrcodejs@1.0.0 jspdf@2.5.1 in the project folder, or MINYAN_TEST_LIBS=<a node_modules folder>).
const LIBS = (() => {
  for (const d of [process.env.MINYAN_TEST_LIBS, path.join(__dirname, '..', 'node_modules')].filter(Boolean)) {
    const q = path.join(d, 'qrcodejs', 'qrcode.min.js'), j = path.join(d, 'jspdf', 'dist', 'jspdf.umd.min.js');
    if (fs.existsSync(q) && fs.existsSync(j)) return { qr: fs.readFileSync(q, 'utf8'), pdf: fs.readFileSync(j, 'utf8') };
  }
  return null;
})();
const env = makeEnv(); const G = env.ctx; G.setup(); G.setPin_('1234');   // an old-style short code, to see the "weak code" hint
env.userEdit('הגדרות', 'B6', 0); env.userEdit('הגדרות', 'B7', 24);
const today = G.todayKey_('Asia/Jerusalem');
env.userEdit('הגדרות', 'B3', G.keyToDate_(G.addDays_(today, -9), 'Asia/Jerusalem'));
env.props.WEB_URL = 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec';
const key = env.props.KIOSK_KEY, pin = env.ctx.gabbaiPin_();
const sess = G.kioskLogin(key, pin).token;
const sub = d => G.kioskSubmit(key, Object.assign({ device: 'tablet' }, d));
const past = [1, 2, 3, 4, 5, 6, 7, 8].map(n => G.addDays_(today, -n)).filter(d => G.dow_(d) !== 6);
sub({ phone: '0521111111', first: 'משה', last: 'כהן' });
sub({ phone: '0522222222', first: 'דוד', last: 'לוי' });
past.forEach(d => sub({ phone: '0521111111', session: sess, date: d }));
sub({ phone: '0522222222', session: sess, date: past[past.length - 1] });   // over the 25% of the report to the Rebbe on any weekday
// a duplicate: "דוד לוי" once more without a phone
{ const c = G.loadCtx_(env.ss); G.createPerson_(c, { first: 'דוד', last: 'לוי', phone: '' }); G.flushCtx_(c); G.cacheClear_(); }

// what the pages report to the maintainer (Notify.gs clientError)
const reported = []; { const real = G.clientError; G.clientError = (a, i) => { reported.push(i); return real(a, i); }; }
const shim = `(function(){function r(h){return new Proxy({},{get:function(_,p){if(p==='withSuccessHandler')return function(f){return r(Object.assign({},h,{ok:f}))};if(p==='withFailureHandler')return function(f){return r(Object.assign({},h,{fail:f}))};return function(){var a=[].slice.call(arguments);window.__gs(p,JSON.stringify(a)).then(function(x){var o=JSON.parse(x);if(o.err){h.fail&&h.fail({message:o.err})}else{h.ok&&h.ok(o.val)}})}}})}window.google={script:{run:r({})}}})();`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function open(ctx) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.exposeFunction('__gs', (fn, a) => { G.__webContext = true; try { return JSON.stringify({ val: G[fn](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ err: e.message }); } finally { G.__webContext = false; } });
    const html = G.doGet({ parameter: { k: key, view: 'gabbai' } }).html.replace('<head>', '<head><script>' + shim + '</script>');
    await p.route('https://kiosk.test/', r => r.fulfill({ contentType: 'text/html', body: html }));
    await p.route(/fonts\.g|cdnjs/, r => {
      const u = r.request().url();
      if (LIBS && /qrcode\.min\.js$/.test(u)) return r.fulfill({ contentType: 'text/javascript', body: LIBS.qr });
      if (LIBS && /jspdf\.umd\.min\.js$/.test(u)) return r.fulfill({ contentType: 'text/javascript', body: LIBS.pdf });
      return r.abort();
    });
    await p.goto('https://kiosk.test/'); await p.waitForTimeout(400);
    return p;
  }
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const tile = (p, v) => p.click('[data-go=' + v + ']').then(() => p.waitForTimeout(400));

  // ---------- computer ----------
  const desk = await browser.newContext({ viewport: { width: 1100, height: 800 }, locale: 'he-IL' });
  let p = await open(desk);
  assert(await p.isVisible('#v-login'), 'without a session: login');
  await p.fill('#pin', 'wrong'); await p.click('#loginBtn'); await p.waitForTimeout(300);
  assert(/שגוי/.test(await p.textContent('#loginNote')));
  await p.fill('#pin', pin); await p.press('#pin', 'Enter'); await p.waitForTimeout(400);
  assert(await p.isVisible('#v-home'));
  assert(/לקוד ארוך יותר/.test(await p.textContent('#homeNote')), 'weak code warning');
  console.log('home:', (await p.textContent('#sub')).trim(), '|', (await p.textContent('#period')).trim());
  await p.screenshot({ path: 'test/shots/g1-home.png' });

  // import → review
  await tile(p, 'import');
  await p.fill('#waText', past[0].slice(8, 10) + '/' + past[0].slice(5, 7) + '\nכהן משה\nשניאורסון\nלוי דוד');
  await p.click('#parseBtn'); await p.waitForTimeout(400);
  console.log('import bar:', await p.textContent('#barMsg'));
  await p.click('#barBtn'); await p.waitForTimeout(500);
  assert(await p.isVisible('#v-review'));
  console.log('review:', await p.textContent('#revSummary'));
  await p.click('#confirmAll'); await p.waitForTimeout(100);
  for (const g of await p.$$('.group')) {
    const conf = await g.$('[data-k=confirm]'); if (conf && !(await conf.isChecked())) await conf.click();
  }
  await p.screenshot({ path: 'test/shots/g2-review.png', fullPage: true });
  await p.click('#barBtn'); await p.waitForTimeout(500);
  console.log('saved:', (await p.textContent('#revNote')).trim());
  assert(/נשמרו/.test(await p.textContent('#revNote')));

  // weekly report
  await p.click('#back'); await p.waitForTimeout(300); await tile(p, 'weekly');
  await p.click('#weeklyBtn'); await p.waitForTimeout(400);
  const wtext = await p.inputValue('#weeklyOutText');
  assert(/משה כהן/.test(wtext));
  assert((await p.getAttribute('#weeklyOutWa', 'href')).startsWith('https://wa.me/?text='));
  await p.screenshot({ path: 'test/shots/g3-weekly.png', fullPage: true });
  console.log('weekly text, 1st line:', wtext.split('\n')[0]);

  // final summary
  await p.click('#back'); await tile(p, 'final');
  console.log('final lead:', await p.textContent('#finalLead'));
  await p.click('#finalBtn'); await p.waitForTimeout(400);
  const ftext = await p.inputValue('#finalOutText');
  assert(/משה כהן — \d+\/\d+ ✓/.test(ftext) && /דוד לוי — \d+\/\d+$/m.test(ftext), ftext);

  // report to the Rebbe
  await p.click('#back'); await tile(p, 'rebbe');
  console.log('rebbe lead:', await p.textContent('#rebbeLead'));
  await p.click('#rebbeBtn'); await p.waitForTimeout(400);
  const rtext = await p.inputValue('#rebbeOutText');
  assert(rtext.startsWith('*דוח לרבי') && /^1\. משה כהן$/m.test(rtext) && /^2\. דוד לוי$/m.test(rtext), 'by surname: כהן before לוי\n' + rtext);
  assert(!/בגיליון/.test(await p.textContent('#rebbeOut')));
  assert((await p.getAttribute('#rebbeOutWa', 'href')).startsWith('https://wa.me/?text='));
  await p.screenshot({ path: 'test/shots/g13-rebbe.png', fullPage: true });

  // lottery: two taps
  await p.click('#back'); await tile(p, 'draw');
  console.log('draw list:', (await p.$$eval('#drawBox li', l => l.map(x => x.textContent))).join(' | '));
  await p.click('#drawBtn'); await p.waitForTimeout(100);
  assert(/בטוח/.test(await p.textContent('#drawBtn')));
  await p.click('#drawBtn'); await p.waitForTimeout(400);
  console.log('winner:', (await p.textContent('.winner .who')).trim());
  await p.screenshot({ path: 'test/shots/g4-draw.png' });

  // duplicates
  await p.click('#back'); await tile(p, 'dups');
  const nPairs = (await p.$$('#dupsList .group')).length;
  console.log('duplicate pairs:', nPairs);
  assert(nPairs >= 1);
  await p.click('.dupOn >> nth=0'); await p.waitForTimeout(100);
  await p.screenshot({ path: 'test/shots/g5-dups.png', fullPage: true });
  await p.click('#barBtn'); await p.waitForTimeout(500);
  console.log('merge:', (await p.textContent('#dupsNote')).trim());
  assert(/מוזגו 1/.test(await p.textContent('#dupsNote')));

  // link
  await p.click('#back'); await tile(p, 'link');
  assert.equal((await p.textContent('#url')).trim(), 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec?k=' + key);
  await p.screenshot({ path: 'test/shots/g6-link.png' });
  // the printable QR sign: the texts, with and without the gabbai's details
  const tx = await p.evaluate(() => [posterTexts({ name: '', dev: { name: 'מפתח', phone: '050-0000000' } }),
    posterTexts({ name: 'מניין לדוגמה', gabbai: { name: 'ישראל', phone: '050-1111111' }, dev: { name: 'מפתח', phone: '050-0000000' } }),
    posterTexts({ name: 'מניין לדוגמה', gabbai: { name: 'ישראל', phone: '' }, dev: { name: 'מפתח', phone: '050-0000000' } }),
    posterTexts({ name: 'מניין לדוגמה', prize: 'פרס לדוגמה', threshold: 70, rebbe: 25, from: 'א׳ בכסלו', to: 'ב׳ בטבת', dev: {} }),
    posterTexts({ name: 'מניין לדוגמה', prize: 'פרס לדוגמה', threshold: 0, rebbe: 0, from: 'א׳ בכסלו', to: '', dev: {} }),
    posterTexts({ name: 'מניין לדוגמה', prize: '', threshold: 60, rebbe: 0, dev: {} })]);
  assert.equal(tx[0].title, 'רישום לפעילות', 'no name → "רישום לפעילות"');
  assert.equal(tx[0].who, 'גש למפתח או שלח סמס למספר'); assert.equal(tx[0].phone, '050-0000000'); assert.equal(tx[0].dev, '');
  assert.equal(tx[1].who, 'גש לישראל או שלח סמס למספר', 'no "גבאי" before the name'); assert.equal(tx[1].phone, '050-1111111');
  assert.equal(tx[1].dev, 'תקלה טכנית? פנה למפתח, למספר 050-0000000', 'the developer too');
  assert.equal(tx[2].who, 'גש לישראל'); assert.equal(tx[2].phone, '');
  // the lottery, the report to the Rebbe and the period; left out when switched off or missing
  assert.equal(tx[3].promo, 'מבצע!!! הגרלה על פרס לדוגמה'); assert.equal(tx[3].lottery, 'משתתפים בהגרלה: מי שהגיע 70% מהתפילות.');
  assert.equal(tx[3].rebbe, 'יוזכרו בדו"ח מיוחד לרבי: מי שהגיע 25% מהתפילות.'); assert.equal(tx[3].dates, 'תאריכי הרישום: מא׳ בכסלו עד ב׳ בטבת.');
  assert.equal(tx[3].steps.length, 4);
  assert.deepEqual([tx[4].promo, tx[4].lottery, tx[4].rebbe, tx[4].dates], ['', '', '', ''], 'lottery and report off, no end date');
  assert.equal(tx[5].promo, 'מבצע!!! הגרלה!', 'no prize');
  assert.equal(tx[1].top, 'בס"ד');
  if (LIBS) {
    const [dl] = await Promise.all([
      p.waitForEvent('download', { timeout: 20000 }),
      p.click('#posterBtn').then(() => p.waitForSelector('#posterDownload', { timeout: 15000 })).then(() => p.click('#posterDownload'))
    ]);
    assert.equal(dl.suggestedFilename(), 'minyan-QR.pdf');
    await dl.saveAs('test/shots/qr-sign.pdf');
    const head = fs.readFileSync('test/shots/qr-sign.pdf').slice(0, 5).toString();
    assert.equal(head, '%PDF-', 'a PDF file');
    assert(await p.isVisible('#posterImg'), 'a preview of the sign');
    await p.screenshot({ path: 'test/shots/g6b-poster.png', fullPage: true });
    console.log('QR sign: ' + dl.suggestedFilename() + ', ' + fs.statSync('test/shots/qr-sign.pdf').size + ' bytes');
  } else console.log('QR sign: PDF not checked (no local qrcodejs/jspdf)');

  // problems are reported: a server call failing with a non-Hebrew error, and a script error on the page
  { const real = G.gabbaiRebbe; G.gabbaiRebbe = () => { throw new TypeError("Cannot read properties of undefined (reading 'x')"); };
    await p.click('#back'); await tile(p, 'rebbe'); await p.click('#rebbeBtn'); await p.waitForTimeout(400);
    G.gabbaiRebbe = real; }
  assert(reported.some(r => r.kind === 'call' && r.where === 'gabbaiRebbe' && /TypeError|Cannot read/.test(r.message)), JSON.stringify(reported));
  await p.evaluate(() => setTimeout(() => { notDefinedAnywhere(); }, 0)); await p.waitForTimeout(400);
  assert(reported.some(r => r.kind === 'page' && /notDefinedAnywhere/.test(r.message)), JSON.stringify(reported));
  await p.evaluate(() => Array.from(document.body.children).filter(d => /^תקלה בדף/.test(d.textContent)).forEach(d => d.remove()));   // the red bar
  const before = reported.length;
  await p.click('#back'); await tile(p, 'pin'); await p.fill('#pinCur', 'wrong-code-x'); await p.fill('#pinNew', 'testcode8'); await p.fill('#pinNew2', 'testcode8');
  await p.click('#pinSave'); await p.waitForTimeout(400);
  assert.equal(reported.length, before, "the app's own Hebrew messages are not reported");
  errors.length = 0;                                            // the page error above was on purpose
  console.log('reported to the maintainer:', reported.map(r => r.kind + ' ' + r.where).join(', '));

  // change the code, then log out
  await p.click('#back'); await tile(p, 'pin');
  await p.fill('#pinCur', pin); await p.fill('#pinNew', 'testcode9'); await p.fill('#pinNew2', 'testcode92');
  await p.click('#pinSave'); await p.waitForTimeout(200);
  assert(/לא זהה/.test(await p.textContent('#pinNote')));
  await p.fill('#pinNew2', 'testcode9'); await p.click('#pinSave'); await p.waitForTimeout(400);
  console.log('pin:', (await p.textContent('#pinNote')).trim());
  assert(/שונה/.test(await p.textContent('#pinNote')));
  await p.click('#back'); await p.waitForTimeout(300);
  assert(await p.isVisible('#v-home'), 'still logged in after changing the code');
  await p.click('#logout'); await p.waitForTimeout(300);
  assert(await p.isVisible('#v-login'));
  console.log('logout:', (await p.textContent('#loginNote')).trim());
  await p.close();

  // a session from the registration page (same tab) opens the tools directly; an ended one asks for the code
  const fresh = G.kioskLogin(key, 'testcode9').token;
  await desk.addInitScript(t => sessionStorage.setItem('minyanSession', t), fresh);
  p = await open(desk);
  assert(await p.isVisible('#v-home'), 'session carried over');
  G.kioskLogout(key, fresh);
  await tile(p, 'review');
  assert(await p.isVisible('#v-login'), 'ended session → login');
  console.log('ended session →', (await p.textContent('#loginNote')).trim());
  await p.close(); await desk.close();

  // ---------- shul location, measured on a phone in the shul ----------
  const SH = { latitude: 30.1357924, longitude: 35.7654321 };
  const inShul = await browser.newContext({ userAgent: IPHONE, hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 },
                                            permissions: ['geolocation'], geolocation: Object.assign({ accuracy: 6 }, SH) });
  await inShul.grantPermissions(['geolocation'], { origin: 'https://kiosk.test' });
  p = await open(inShul);
  await p.fill('#pin', 'testcode9'); await p.click('#loginBtn'); await p.waitForTimeout(400);
  await tile(p, 'shul');
  assert(/כבויה/.test(await p.textContent('#shulBox')), 'no location yet');
  assert(await p.isHidden('#shulRadiusCard'));
  await p.click('#shulMeasure'); await p.waitForSelector('#shulSet:not([hidden])', { timeout: 25000 });
  console.log('measured:', (await p.textContent('#shulMeasureOut')).trim());
  await p.click('#shulSet'); assert(/בטוח/.test(await p.textContent('#shulSet')));
  await p.click('#shulSet'); await p.waitForTimeout(400);
  console.log('set:', (await p.textContent('#shulNote')).trim(), '|', (await p.textContent('#shulBox')).replace(/\s+/g, ' ').trim());
  assert(/רדיוס: 50 מ׳/.test(await p.textContent('#shulBox')));
  await p.fill('#shulRadius', '40'); await p.click('#shulRadiusSave'); await p.waitForTimeout(300);
  assert(/רדיוס: 40 מ׳/.test(await p.textContent('#shulBox')));
  await inShul.setGeolocation({ latitude: SH.latitude + 20 / 111320, longitude: SH.longitude, accuracy: 10 });
  await p.click('#shulTest'); await p.waitForTimeout(400);
  console.log('20 m away:', (await p.textContent('#shulTestOut')).trim());
  assert(/בתוך/.test(await p.textContent('#shulTestOut')));
  await inShul.setGeolocation({ latitude: SH.latitude + 84 / 111320, longitude: SH.longitude, accuracy: 30 });
  await p.click('#shulTest'); await p.waitForTimeout(400);
  console.log('84 m away:', (await p.textContent('#shulTestOut')).trim());
  assert(/מחוץ/.test(await p.textContent('#shulTestOut')));
  // a vague reading (as on most computers) can't be set
  await inShul.setGeolocation(Object.assign({ accuracy: 120 }, SH));
  await p.click('#shulMeasure'); await p.waitForTimeout(21500);
  console.log('vague:', (await p.textContent('#shulMeasureOut')).trim());
  assert(/לא מדויקת/.test(await p.textContent('#shulMeasureOut'))); assert(await p.isHidden('#shulSet'));
  assert(!(await overflow(p)), 'shul screen fits the phone');
  await p.screenshot({ path: 'test/shots/g11-phone-shul.png', fullPage: true });
  await p.close(); await inShul.close();

  // ---------- settings screen ----------
  const sctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, userAgent: IPHONE });
  p = await open(sctx);
  await p.fill('#pin', 'testcode9'); await p.click('#loginBtn'); await p.waitForTimeout(400);
  await tile(p, 'settings');
  assert.equal(await p.inputValue('#setFrom'), '0'); assert.equal(await p.inputValue('#setTo'), '24');
  await p.selectOption('#setFrom', '11'); await p.selectOption('#setTo', '8'); await p.click('#setSave'); await p.waitForTimeout(200);
  assert(/לפני/.test(await p.textContent('#settingsNote')), 'hours checked in the page');
  assert.equal(await p.$eval('#setFrom', s => s.options[17].text), '8:30', 'half-hour steps');
  await p.fill('#setName', 'מניין לדוגמה'); await p.selectOption('#setFrom', '8.5'); await p.selectOption('#setTo', '11'); await p.fill('#setPct', '70'); await p.fill('#setRebbe', '30');
  await p.click('#setSave'); await p.waitForTimeout(400);
  console.log('settings:', (await p.textContent('#settingsNote')).trim(), '| header:', await p.textContent('#sub'));
  const sNow = G.readSettings_(env.ss, 'Asia/Jerusalem');
  assert.equal(sNow.from, 8.5); assert.equal(sNow.to, 11); assert.equal(sNow.rebbe, 30);
  assert(/מ-8:30 עד 11:00/.test(await p.textContent('#settingsNote'))); assert.equal(sNow.threshold, 70); assert.equal(sNow.name, 'מניין לדוגמה');
  // minyan weekdays: seven boxes (Shabbat off by default), at least one, Sunday–Thursday saved as letters
  assert.equal(await p.$$eval('.dayBox:checked', b => b.length), 6, 'Sunday–Friday by default');
  assert.equal(await p.$$eval('.dayBox', b => b.length), 7); assert(!(await (await p.$$('.dayBox'))[6].isChecked()), 'Shabbat off by default');
  for (const b of await p.$$('.dayBox')) await b.uncheck();
  await p.click('#setSave'); await p.waitForTimeout(200);
  assert(/לפחות יום פעילות אחד/.test(await p.textContent('#settingsNote')), 'at least one day, checked in the page');
  for (const b of (await p.$$('.dayBox')).slice(0, 5)) await b.check();
  await p.click('#setSave'); await p.waitForTimeout(400);
  assert(/ימי פעילות: א׳–ה׳/.test(await p.textContent('#settingsNote')), await p.textContent('#settingsNote'));
  assert.deepEqual(Array.from(G.readSettings_(env.ss, 'Asia/Jerusalem').days), [0, 1, 2, 3, 4]);
  assert.equal(await p.$$eval('label.opt.sel', l => l.length), 5, 'chosen days highlighted');
  await p.screenshot({ path: 'test/shots/g13-phone-days.png', fullPage: true });
  await (await p.$$('.dayBox'))[5].check(); await p.click('#setSave'); await p.waitForTimeout(400);
  assert.equal(G.readSettings_(env.ss, 'Asia/Jerusalem').days.length, 6);
  await (await p.$$('.dayBox'))[6].check(); await p.click('#setSave'); await p.waitForTimeout(400);
  assert(/ימי פעילות: א׳–מוצאי שבת/.test(await p.textContent('#settingsNote')), await p.textContent('#settingsNote'));
  assert(!(await overflow(p)), 'seven days fit on a phone');
  await p.screenshot({ path: 'test/shots/g13-phone-shabbat.png', fullPage: true });
  await (await p.$$('.dayBox'))[6].uncheck(); await p.click('#setSave'); await p.waitForTimeout(400);
  const nm = G.addDays_(today, 1);
  await p.fill('#noMinyanDate', nm); await p.click('#noMinyanAdd'); await p.waitForTimeout(400);
  assert(G.readSettings_(env.ss, 'Asia/Jerusalem').excluded.has(nm));
  await p.click('.nmDel'); await p.waitForTimeout(400);
  assert(!G.readSettings_(env.ss, 'Asia/Jerusalem').excluded.has(nm));
  assert(!(await overflow(p)), 'settings fit the phone');
  await p.screenshot({ path: 'test/shots/g12-phone-settings.png', fullPage: true });
  // 0 = off: the tiles stay, disabled and marked "כבוי"
  // who registers and the WhatsApp group
  assert.equal(await p.inputValue('#setWho'), 'adults');
  await p.selectOption('#setWho', 'both'); await p.fill('#setWaGroup', 'https://example.com/x'); await p.click('#setSave'); await p.waitForTimeout(400);
  assert(/וואטסאפ אינו תקין/.test(await p.textContent('body'))); assert.equal(env.ss.getSheetByName('ילדים'), null);
  await p.fill('#setWaGroup', 'https://chat.whatsapp.com/TestGroup123'); await p.click('#setSave'); await p.waitForTimeout(400);
  assert(/נשמרו/.test(await p.textContent('#settingsNote'))); assert.equal(await p.inputValue('#setWho'), 'both'); assert(env.ss.getSheetByName('ילדים'));
  await p.screenshot({ path: 'test/shots/g15-who.png', fullPage: true });
  await p.selectOption('#setWho', 'adults'); await p.fill('#setWaGroup', ''); await p.click('#setSave'); await p.waitForTimeout(400);
  assert.equal(G.readSettings_(env.ss, 'Asia/Jerusalem').kids, false);
  await p.fill('#setPct', '0'); await p.fill('#setRebbe', '0'); await p.click('#setSave'); await p.waitForTimeout(400);
  assert(/ההגרלה כבויה/.test(await p.textContent('#settingsNote')) && /הדוח לרבי כבוי/.test(await p.textContent('#settingsNote')));
  await p.click('#back'); await p.waitForTimeout(500);
  for (const v of ['draw', 'rebbe']) {
    assert(await p.isDisabled('[data-go=' + v + ']'), v + ' disabled');
    assert(/כבוי/.test(await p.textContent('[data-go=' + v + ']')), v + ' marked');
  }
  assert(/הגרלה: כבויה/.test(await p.textContent('#period')));
  await p.screenshot({ path: 'test/shots/g14-phone-off.png', fullPage: true });
  await tile(p, 'settings');
  await p.fill('#setPct', '70'); await p.fill('#setRebbe', '30'); await p.click('#setSave'); await p.waitForTimeout(400);
  await p.click('#back'); await p.waitForTimeout(500);
  assert(!(await p.isDisabled('[data-go=draw]')) && !/כבוי/.test(await p.textContent('[data-go=draw]')), 'back on');
  assert(/הגרלה מ-70%/.test(await p.textContent('#period')), 'home shows the new threshold');
  await tile(p, 'settings');
  env.userEdit('הגדרות', 'B6', 0); env.userEdit('הגדרות', 'B7', 24);   // back to "open all day" for the rest
  await p.close(); await sctx.close();

  // ---------- one person's calendar, on a phone ----------
  {
    const cctx = await browser.newContext({ userAgent: IPHONE, hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
    p = await open(cctx);
    await p.fill('#pin', 'testcode9'); await p.click('#loginBtn'); await p.waitForTimeout(400);
    await tile(p, 'person');
    await p.fill('#personSearch', 'אין כזה'); assert(/לא נמצא/.test(await p.textContent('#personList')));
    await p.fill('#personSearch', 'משה כה'); await p.click('.personPick'); await p.waitForTimeout(400);
    assert.equal(await p.textContent('#personName'), 'משה כהן');
    const stats = async () => Number((await p.textContent('#personStats')).split(' ')[0]), n0 = await stats();
    const s0 = G.readSettings_(env.ss, 'Asia/Jerusalem'), target = past.find(d => d >= s0.start && G.isMinyanDay_(s0, d));
    const has = () => G.loadCtx_(env.ss).attKeys.has(target + '|P001'), was = has(), cell = '.day[data-k="' + target + '"]';
    if (target.slice(0, 7) !== today.slice(0, 7)) await p.click('#calPrev');
    assert(!(await p.isVisible('#bar')), 'nothing to save yet');
    await p.click(cell); assert.equal(await stats(), n0 + (was ? -1 : 1), 'the total follows the tap');
    assert.equal(has(), was, 'not saved yet'); assert(await p.isVisible('#bar'));
    assert(!(await overflow(p)), 'calendar fits the phone');
    await p.screenshot({ path: 'test/shots/g15-phone-person.png', fullPage: true });
    await p.click(cell); assert.equal(await stats(), n0, 'a second tap undoes'); assert(!(await p.isVisible('#bar')));
    await p.click(cell); await p.click('#back'); assert(await p.isVisible('#v-person'), 'unsaved: the first tap warns'); assert(/לא נשמרו/.test(await p.textContent('#personNote')));
    await p.click('#barBtn'); await p.waitForTimeout(400);
    assert(/נשמר/.test(await p.textContent('#personNote'))); assert.equal(has(), !was); assert(!(await p.isVisible('#bar')));
    await p.click(cell); await p.click('#barBtn'); await p.waitForTimeout(400); assert.equal(has(), was, 'and back');
    if (await p.$('.day[data-k="' + today + '"]')) assert(await p.isDisabled('.day[data-k="' + today + '"]'), 'today is not changed here');
    await p.click('#back'); await p.waitForTimeout(300); assert(await p.isVisible('#v-home'));
    await p.close(); await cctx.close();
  }

  // ---------- phone ----------
  const phone = await browser.newContext({ userAgent: IPHONE, hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  p = await open(phone);
  await p.fill('#pin', 'testcode9'); await p.click('#loginBtn'); await p.waitForTimeout(400);
  assert(!(await overflow(p)), 'home fits the phone');
  await p.screenshot({ path: 'test/shots/g7-phone-home.png', fullPage: true });
  sub({ first: 'אברהם', last: 'רבינוביץ', device: 'mobile', loc: { error: 'denied' }, outsideOk: true });   // something to review
  await tile(p, 'import');
  await p.fill('#waText', past[1].slice(8, 10) + '/' + past[1].slice(5, 7) + '\nכהן\nגולדשטיין, פרידמן');
  await p.click('#parseBtn'); await p.waitForTimeout(400);
  assert(!(await overflow(p)), 'import preview fits the phone');
  await p.screenshot({ path: 'test/shots/g8-phone-import.png', fullPage: true });
  await p.click('#barBtn'); await p.waitForTimeout(500);
  assert(!(await overflow(p)), 'review fits the phone');
  await p.screenshot({ path: 'test/shots/g9-phone-review.png', fullPage: true });
  for (const v of ['weekly', 'final', 'rebbe', 'draw', 'person', 'dups', 'link', 'shul', 'settings', 'pin']) {
    await p.click('#back'); await p.waitForTimeout(200); await tile(p, v);
    if (v === 'weekly') { await p.click('#weeklyBtn'); await p.waitForTimeout(300); }
    assert(!(await overflow(p)), v + ' fits the phone');
  }
  await p.screenshot({ path: 'test/shots/g10-phone-pin.png', fullPage: true });
  await p.close(); await phone.close();
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('gabbai tools page OK');
})().catch(e => { console.error(e); process.exit(1); });
