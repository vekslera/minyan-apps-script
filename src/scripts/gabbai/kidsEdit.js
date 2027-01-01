// Gabbai tools page — editing one child: names, the parent's name, linked phones, "גדול מדי" (KidsEdit.gs).
// Nothing changes until "שמירה", and only what was changed is sent.
// Declarations only — nothing runs when the file loads; the page calls the start function.

var KE = { kids: [], kid: null, add: [], drop: [], allow: [], warned: false };

function openKidEdit() {
  KE = { kids: [], kid: null, add: [], drop: [], allow: [], warned: false };
  $('kidSearch').value = '';
  $('kidFound').innerHTML = '<p class="g-meta">טוען…</p>';
  show('kidCard', false);
  call('Kids', [''], function (r) { KE.kids = r.kids; renderKidFound(); });
}
/** The children that fit what was typed: every word, anywhere in the child's or the parent's name. */
function renderKidFound() {
  var words = norm_($('kidSearch').value).split(' ').filter(Boolean);
  var list = !words.length ? [] : KE.kids.filter(function (k) {
    var n = norm_(k.first + ' ' + k.last + ' ' + k.parent);
    return words.every(function (w) { return n.indexOf(w) >= 0; });
  });
  $('kidFound').innerHTML = !words.length ? '<p class="g-meta">' + (KE.kids.length ? 'הקלידו שם ילד, משפחה או הורה.' : 'עדיין אין ילדים ברשימה.') + '</p>'
    : !list.length ? '<p class="g-meta">לא נמצא שם כזה.</p>'
    : list.slice(0, 12).map(function (k) {
        return '<button type="button" class="btn kidPick" data-id="' + esc(k.id) + '">' + esc((k.first + ' ' + k.last).trim()) +
          '<small>' + esc([k.parent ? 'הורה: ' + k.parent : 'בלי שם הורה', k.big ? 'לא מוצג' : ''].filter(Boolean).join(' · ')) + '</small></button>';
      }).join('') + (list.length > 12 ? '<p class="g-meta">ועוד ' + (list.length - 12) + '. הקלידו עוד אותיות.</p>' : '');
  Array.prototype.forEach.call(document.querySelectorAll('.kidPick'), function (b) {
    b.onclick = function () { if (!kidUnsaved()) loadKidCard(b.getAttribute('data-id')); };
  });
}
function loadKidCard(id) {
  if (S.busy) return;
  busy(true);
  flash('kidNote', '', '');
  call('KidCard', [id], function (k) { busy(false); $('kidSearch').value = ''; renderKidFound(); showKidCard(k); });
}
function showKidCard(k) {
  KE.kid = k; KE.add = []; KE.drop = []; KE.allow = []; KE.warned = false;
  $('kidName').textContent = (k.first + ' ' + k.last).trim();
  $('kidStats').textContent = k.count ? 'נכח ' + (k.count === 1 ? 'פעם אחת' : k.count + ' פעמים') + ', לאחרונה ב' + dlabel(k.lastDay) : 'עדיין לא נרשמה נוכחות';
  $('kidFirst').value = k.first; $('kidLast').value = k.last; $('kidParent').value = k.parent; $('kidPhone').value = '';
  $('kidBig').checked = !!k.status;
  $('kidBigText').textContent = k.status && k.status !== 'גדול מדי' ? 'לא מוצג להורים: ' + k.status : 'גדול מדי (לא מוצג להורים)';
  show('kidCard', true);
  renderKidPhones();
}
function renderKidPhones() {
  var k = KE.kid;
  var line = function (p, list, off, on) {
    var gone = KE[list].indexOf(p.phone) >= 0;
    return '<div class="kidPhone' + (gone ? ' gone' : '') + '"><span><bdi dir="ltr">' + esc(p.text) + '</bdi>' + (p.name ? ' · ' + esc(p.name) : '') + '</span>' +
      '<button type="button" class="btn" data-list="' + list + '" data-p="' + esc(p.phone) + '">' + (gone ? on : off) + '</button></div>';
  };
  var fresh = KE.add.map(function (p) { return line({ phone: p, text: fmtPhone_(p), name: 'חדש' }, 'add', '', 'הסרה').replace(' gone', ''); });
  $('kidPhones').innerHTML = k.phones.map(function (p) { return line(p, 'drop', 'הסרה', 'החזרה'); }).concat(fresh).join('') ||
    '<p class="g-meta">אין טלפון מקושר. הילד מוצע להורה לפי שם המשפחה ושם ההורה.</p>';
  show('kidNotMineBox', k.notMine.length > 0);
  $('kidNotMine').innerHTML = k.notMine.map(function (p) { return line(p, 'allow', 'ביטול הסימון', 'החזרה'); }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.kidPhone button'), function (b) {
    b.onclick = function () {
      if (S.busy) return;
      var list = KE[b.getAttribute('data-list')], p = b.getAttribute('data-p'), i = list.indexOf(p);
      if (i < 0) list.push(p); else list.splice(i, 1);
      renderKidPhones();
    };
  });
  renderKidBar();
}
/** The number in the field joins the list. false = it isn't a phone number. */
function addKidPhone() {
  var p = normPhone($('kidPhone').value);
  if (!p) return true;
  if (!validPhone_(p)) { flash('kidNote', 'err', 'מספר הטלפון אינו תקין.'); window.scrollTo(0, 0); return false; }
  flash('kidNote', '', '');
  $('kidPhone').value = '';
  var linked = KE.kid.phones.some(function (x) { return x.phone === p; }), i = KE.drop.indexOf(p);
  if (i >= 0) KE.drop.splice(i, 1);
  else if (!linked && KE.add.indexOf(p) < 0) KE.add.push(p);
  renderKidPhones();
  return true;
}
/** What changed, for the server; null when nothing did. */
function kidChanges() {
  var k = KE.kid, d = {};
  if (!k) return null;
  [['first', 'kidFirst'], ['last', 'kidLast'], ['parent', 'kidParent']].forEach(function (x) { var v = clean_($(x[1]).value); if (v !== k[x[0]]) d[x[0]] = v; });
  if ($('kidBig').checked !== !!k.status) d.big = $('kidBig').checked;
  if (KE.add.length) d.addPhones = KE.add;
  if (KE.drop.length) d.dropPhones = KE.drop;
  if (KE.allow.length) d.allowPhones = KE.allow;
  if (!Object.keys(d).length) return null;
  d.id = k.id;
  return d;
}
function renderKidBar() {
  KE.warned = false;
  show('bar', !!kidChanges() || !!$('kidPhone').value.trim());
  $('barMsg').textContent = 'יש שינויים שלא נשמרו';
  $('barBtn').textContent = 'שמירה';
  $('barBtn').disabled = S.busy;
  $('barBtn').onclick = saveKid;
}
/** Leaving with unsaved changes: the first tap only warns. */
function kidUnsaved() {
  if (S.view !== 'kid' || KE.warned || !(kidChanges() || (KE.kid && $('kidPhone').value.trim()))) return false;
  KE.warned = true;
  flash('kidNote', 'err', 'יש שינויים שלא נשמרו. לחצו "שמירה", או לחצו שוב כדי לצאת בלי לשמור.');
  window.scrollTo(0, 0);
  return true;
}
function saveKid() {
  if (S.busy || !addKidPhone()) return;                        // a number left in the field counts too
  var d = kidChanges();
  if (!d) return;
  busy(true);
  call('KidSave', [d], function (k) {
    busy(false);
    KE.kids.forEach(function (x) { if (x.id === k.id) { x.first = k.first; x.last = k.last; x.parent = k.parent; x.big = !!k.status; } });
    showKidCard(k);
    flash('kidNote', k.same ? 'err' : 'ok', k.same ? 'נשמר. שימו לב: יש ברשימה עוד ילד עם אותם שמות בדיוק (ילד, משפחה והורה).' : 'נשמר.');
    window.scrollTo(0, 0);
  });
}
function startKidEdit() {
  $('kidSearch').addEventListener('input', renderKidFound);
  ['kidFirst', 'kidLast', 'kidParent', 'kidPhone'].forEach(function (id) { $(id).addEventListener('input', renderKidBar); });
  $('kidBig').addEventListener('change', renderKidBar);
  $('kidPhoneAdd').onclick = addKidPhone;
  $('kidPhone').addEventListener('keydown', function (e) { if (e.key === 'Enter') addKidPhone(); });
}
