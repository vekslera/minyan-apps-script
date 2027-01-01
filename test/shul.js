// The shul's location on the gabbai tools page, measured with emulated GPS on a phone. Apart from gabbai.js because
// measuring really takes about 20 seconds each time; run the two side by side. (needs: npm install playwright)
const assert = require('assert');
const { chromium } = require('playwright');
const { makeEnv } = require('./mock');
const env = makeEnv(); const G = env.ctx; G.setup(); G.setPin_('testcode9');
env.props.WEB_URL = 'https://script.google.com/macros/s/AKfyc_EXAMPLE/exec';
const key = env.props.KIOSK_KEY;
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
    await p.route(/fonts\.g|cdnjs/, r => r.abort());
    await p.goto('https://kiosk.test/'); await p.waitForTimeout(400);
    return p;
  }
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const tile = (p, v) => p.click('[data-go=' + v + ']').then(() => p.waitForTimeout(400));

  let p;
  // ---------- shul location, measured on a phone in the shul ----------
  const SH = { latitude: 32, longitude: 35 };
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
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('shul location OK');
})().catch(e => { console.error(e); process.exit(1); });
