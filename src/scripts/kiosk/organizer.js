// Registration page — gabbai mode where children register: the organizer types part of a name and taps the child.
// One tap registers (for the date in the bar); "ביטול" takes it back. Also a child who isn't in the list yet.
// The whole list is on the page, so searching doesn't wait for the server. The server part is KidsOrganizer.gs.
// Declarations only — nothing runs when the file loads; the page calls the start function.

var ORG = { kids: [], here: {}, at: 0, date: '', wait: {}, undo: '', ask: null, seq: 0 };
var ORG_SHOW = 15, ORG_FRESH = 60 * 1000;

function orgOn() { return kidsOn() && !!S.session; }
/** Entering or leaving gabbai mode: the list is kept only while in it. */
function orgStart() {
  ORG = { kids: [], here: {}, at: 0, date: '', wait: {}, undo: '', ask: null, seq: ORG.seq + 1 };
  ['orgSearch', 'orgFirst', 'orgLast', 'orgParent'].forEach(function (id) { $(id).value = ''; });
  orgMsg(''); show('orgForm', false); show('orgNew', true);
  $('orgList').innerHTML = ''; $('orgCount').textContent = ''; show('orgWaiting', false);
  show('org', orgOn());
  show('orgAdult', orgOn() && kidsWho() === 'both');
  if (orgOn()) orgLoad();
}
function orgMsg(t) { $('orgMsg').textContent = t; show('orgMsg', !!t); }
function orgFail(after) {
  return function (e) { if (after) after(); if (!sessionEnded(e)) orgMsg(errText(e)); };
}
function orgHere(ids) { ORG.here = {}; ids.forEach(function (id) { ORG.here[id] = true; }); }

/** The list and who is registered on the chosen date. */
function orgLoad() {
  var my = ++ORG.seq, date = $('date').value;
  if (!ORG.kids.length) $('orgList').innerHTML = '<p class="org-hint">טוען…</p>';
  call('gabbaiKids', [KEY, S.session, date], function (r) {
    if (my !== ORG.seq) return;
    ORG.kids = r.kids.sort(function (a, b) { return (a.last + ' ' + a.parent + ' ' + a.first).localeCompare(b.last + ' ' + b.parent + ' ' + b.first, 'he'); });
    ORG.at = Date.now(); ORG.date = r.date; orgHere(r.here);
    $('orgWaiting').textContent = 'ממתינים לאישור: ' + r.waiting + ' (בכלי גבאי)';
    if (TOOLS_URL) $('orgWaiting').href = TOOLS_URL;
    show('orgWaiting', r.waiting > 0 && !!TOOLS_URL);
    orgRender();
  }, orgFail());
}
function orgDate() { if (orgOn()) { orgHere([]); ORG.at = 0; ORG.undo = ''; orgMsg(''); $('orgCount').textContent = ''; orgLoad(); } }
/** Back to the search after a while: other organizers and parents have registered meanwhile. */
function orgFocus() { $('orgSearch').select(); if (Date.now() - ORG.at > ORG_FRESH) orgLoad(); }

/** Every typed word, anywhere in the child's or the parent's name; nothing found = similar spellings. */
function orgFind(q) {
  var words = norm_(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  var hit = ORG.kids.filter(function (k) {
    var n = norm_(k.first + ' ' + k.last + ' ' + k.parent);
    return words.every(function (w) { return n.indexOf(w) >= 0; });
  });
  if (hit.length || norm_(q).length < 3) return hit;
  var split = splitFull_(clean_(q)), seen = {};
  return suggest_(ORG.kids, split.first, split.last).concat(suggest_(ORG.kids, q, ''))
    .map(function (c) { return c.person; }).filter(function (k) { return seen[k.id] ? false : (seen[k.id] = true); }).slice(0, 6);
}
function orgRender() {
  var box = $('orgList'), q = $('orgSearch').value, list = orgFind(q), other = $('date').value !== S.info.today;
  box.innerHTML = '';
  $('orgCount').textContent = (other ? 'נרשמו ב-' + shortDate($('date').value) : 'נרשמו היום') + ': ' + Object.keys(ORG.here).length;
  if (!norm_(q)) return;
  if (!list.length) box.appendChild(el('p', 'org-hint', 'לא נמצא ילד כזה. אפשר להוסיף אותו:'));
  list.slice(0, ORG_SHOW).forEach(function (k) { box.appendChild(orgRow(k)); });
  if (list.length > ORG_SHOW) box.appendChild(el('p', 'org-hint', 'ועוד ' + (list.length - ORG_SHOW) + '. הקלידו עוד אותיות.'));
}
function orgRow(k) {
  var on = !!ORG.here[k.id], busy = !!ORG.wait[k.id], name = (k.first + ' ' + k.last).trim();
  var row = kidRow(name, on, '', on || busy ? null : function () { orgSet(k, true); },
    on && !busy ? [[ORG.undo === k.id ? 'לבטל את הרישום?' : 'ביטול', function () {
      if (ORG.undo !== k.id) { ORG.undo = k.id; return orgRender(); }
      orgSet(k, false);
    }]] : []);
  var sub = [k.parent ? 'הורה: ' + k.parent : 'בלי שם הורה', k.big ? 'גדול מדי' : ''].filter(Boolean).join(' · ');
  row.querySelector('.kid-name').appendChild(el('small', '', sub));
  if (busy) row.appendChild(el('span', 'kid-state', 'רגע…'));
  return row;
}
function orgSet(k, on) {
  var date = $('date').value, after = function () { delete ORG.wait[k.id]; orgRender(); };
  ORG.wait[k.id] = true; ORG.undo = ''; orgMsg(''); gabbaiActive(); orgRender();
  call('gabbaiKidSet', [KEY, S.session, { id: k.id, date: date, on: on }], function (r) { orgTake(r, date); after(); }, orgFail(after));
}
/** An answer with the registered children. Ignored when the date was changed meanwhile. */
function orgTake(r, date) {
  if (!r.ok) { orgMsg(r.message); return false; }
  if (r.here && date === $('date').value) { orgHere(r.here); }
  return true;
}

// ---------- A new child ----------
function orgNew(open) {
  ORG.ask = null; orgMsg('');
  show('orgForm', open); show('orgNew', !open);
  if (open) {                                                  // what was searched is probably the name
    var t = splitFull_(clean_($('orgSearch').value));
    $('orgFirst').value = t.first; $('orgLast').value = t.last; $('orgParent').value = '';
    $(t.first ? 'orgLast' : 'orgFirst').focus();
  }
  orgAskRender();
}
function orgAdd(sure) {
  var date = $('date').value, d = { first: $('orgFirst').value.trim(), last: $('orgLast').value.trim(), parent: $('orgParent').value.trim(), date: date, sure: !!sure };
  if (!d.first || !d.last) return orgMsg('נא למלא שם פרטי ושם משפחה של הילד');
  orgMsg(''); gabbaiActive(); $('orgOk').disabled = true; $('orgAsk').innerHTML = '';
  var free = function () { $('orgOk').disabled = false; };
  call('gabbaiKidNew', [KEY, S.session, d], function (r) {
    free();
    if (!orgTake(r, date)) return;
    if (r.similar) { ORG.ask = r.similar; return orgAskRender(); }
    if (!ORG.kids.some(function (k) { return k.id === r.kid.id; })) ORG.kids.push(r.kid);
    $('orgSearch').value = (r.kid.first + ' ' + r.kid.last).trim();
    orgNew(false); orgRender();
  }, orgFail(function () { free(); orgAskRender(); }));
}
function orgAskRender() {
  var box = $('orgAsk'), list = ORG.ask;
  box.innerHTML = '';
  show('orgFields', !list); show(box, !!list);
  if (!list) return;
  box.appendChild(el('div', 'kids-title', 'האם זה אותו ילד?'));
  list.forEach(function (c) {
    var b = el('button', 'secondary kid-same');
    b.innerHTML = 'כן: <b>' + esc((c.first + ' ' + c.last).trim()) + '</b><br><small>' + (c.parent ? 'שם ההורה: ' + esc(c.parent) : 'בלי שם הורה') + '</small>';
    b.onclick = function () {
      $('orgSearch').value = (c.first + ' ' + c.last).trim();
      orgNew(false); orgRender();
      if (!ORG.here[c.id]) orgSet(c, true);
    };
    box.appendChild(b);
  });
  var no = el('button', 'secondary kid-same', 'לא, זה ילד אחר'), back = el('button', 'link', 'ביטול');
  no.onclick = function () { orgAdd(true); };
  back.onclick = function () { orgNew(false); };
  box.appendChild(no); box.appendChild(back);
}
