// Registration page — a parent and their children (used only where the setting "מי נרשם" includes children).
// A complete phone number brings the children of whoever has it; a new number needs a name first ("המשך").
// Nobody is ticked in advance except "אני". The server part is KidsRegister.gs.
// Declarations only — nothing runs when the file loads; the page calls the start function.

// row: {id ('' = added now), first, last, here, on, mark: '' | 'notMine' | 'tooBig', same (ID confirmed as the same child)}
var KID = { shown: false, phone: '', parent: null, me: true, rows: [], ask: null, adding: false, seq: 0 };

function kidsWho() { return (S.info || INIT || {}).who || 'adults'; }
function kidsOn() { return kidsWho() !== 'adults'; }

// ---------- The form around the list ----------
/** Today's data has arrived: labels for this kind of registration. Called on every start. */
function kidsSetup() {
  if (!kidsOn()) return;
  $('firstReq').textContent = '*';
  setupPersonalPhone();                                        // calls kidsPhoneNote
  setBusy(false);
}
function kidsPhoneNote() {
  if (kidsOn()) $('phoneNote').textContent = kidsWho() === 'kids' ? '(חובה)' : '(חובה לרישום ילדים)';
}
/** The main button: "המשך" until the children are shown. An adult without a phone registers alone. */
function submitLabel() {
  if (!kidsOn()) return 'רישום נוכחות';
  return KID.shown || (kidsWho() === 'both' && !$('phone').value.trim()) ? 'רישום' : 'המשך';
}
/** The phone or the name changed: the list on the screen is no longer theirs. */
function kidsStale() {
  if (!kidsOn()) return;
  KID = { shown: false, phone: '', parent: null, me: true, rows: [], ask: null, adding: false, seq: KID.seq + 1 };
  show('kids', false);
  if (!S.busy) setBusy(false);
}

/** Asks the server whose phone this is and for the children. asked = the person tapped "המשך". */
function kidsLookup(phone, asked) {
  var my = ++KID.seq, first = $('first').value.trim(), last = $('last').value.trim();
  if (asked) setBusy(true, 'מחפש…');
  call('kidsFind', [KEY, { phone: phone, first: asked ? first : '', last: asked ? last : '', session: S.session, date: S.session ? $('date').value : '' }], function (res) {
    if (asked) setBusy(false);
    if (my !== KID.seq) return;
    var hit = $('phoneHit');
    if (res.needName) {
      hit.className = 'hit new';
      hit.textContent = res.known ? 'המספר מוכר. נא להשלים את השם' : 'מספר חדש — נא למלא שם משפחה ושם פרטי';
      show(hit, true); show('names', true);
      if (res.parent.last && !$('last').value) $('last').value = res.parent.last;
      if (res.parent.first && !$('first').value) $('first').value = res.parent.first;
      if (asked) { showMsg('נא למלא שם משפחה ושם פרטי'); $(last ? 'first' : 'last').focus(); }
      return;
    }
    if (res.known) {
      hit.className = 'hit found';
      hit.innerHTML = 'שלום, <b>' + esc(res.parent.name) + '</b>';
      show('names', false);
    }
    show(hit, res.known);
    renderChips([]);
    kidsShow(phone, res);
  }, asked ? null : function () {});
}

/** The list for this parent. keep = rows from before, whose ticks, marks and added children stay. */
function kidsShow(phone, res, keep) {
  KID.shown = true; KID.phone = phone; KID.parent = res.parent; KID.ask = null;
  KID.rows = res.kids.map(function (k) {
    var old = (keep || []).filter(function (r) { return r.id === k.id; })[0] || {};
    return { id: k.id, first: k.first, last: k.last, here: k.here, on: !k.here && !!old.on, mark: old.mark || '', same: '' };
  }).concat((keep || []).filter(function (r) { return !r.id && !res.kids.some(function (k) { return k.id === r.same; }); }));
  KID.adding = !KID.rows.length && kidsWho() === 'kids';
  kidsRender();
  show('kids', true);
  setBusy(false);
}

// ---------- Drawing ----------
function kidLabel(r) {
  var p = KID.parent || {};
  return r.first + (r.last && norm_(r.last) !== norm_(p.last || '') ? ' ' + r.last : '');
}
function el(tag, cls, text) {
  var x = document.createElement(tag);
  if (tag === 'button') x.type = 'button';
  if (cls) x.className = cls;
  if (text) x.textContent = text;
  return x;
}
function kidsRender() {
  var box = $('kidsList');
  box.innerHTML = '';
  if (kidsWho() === 'both') {
    box.appendChild(kidRow('אני', KID.me, '', function () { KID.me = !KID.me; kidsRender(); }, []));
  }
  KID.rows.forEach(function (r) {
    if (r.here) {
      var done = kidRow(kidLabel(r), true, '', null, []);
      done.appendChild(el('span', 'kid-state', 'כבר נרשם'));
      return box.appendChild(done);
    }
    var links = [];
    if (!r.id) links.push(['הסרה', function () { KID.rows.splice(KID.rows.indexOf(r), 1); kidsRender(); }]);
    else if (r.mark) links.push(['ביטול', function () { r.mark = ''; kidsRender(); }]);
    else [['לא שלי', 'notMine'], ['גדול מדי', 'tooBig']].forEach(function (m) {
      links.push([m[0], function () { r.mark = m[1]; r.on = false; kidsRender(); }]);
    });
    var row = kidRow(kidLabel(r), r.on, r.mark, r.mark ? null : function () { r.on = !r.on; showMsg(''); kidsRender(); }, links);
    if (r.mark) row.insertBefore(el('span', 'kid-state', r.mark === 'notMine' ? 'לא שלי' : 'גדול מדי'), row.lastChild);
    box.appendChild(row);
  });
  $('kidsTitle').textContent = KID.rows.length || kidsWho() === 'both' ? 'מי הגיע היום?' : 'לא מצאנו ילדים על שמך. נא להוסיף אותם:';
  if (S.session && $('date').value !== S.info.today) $('kidsTitle').textContent = 'מי הגיע ב-' + shortDate($('date').value) + '?';
  show('kidAdd', !KID.adding);
  show('kidForm', KID.adding);
  if (KID.adding && !$('kidLast').value) $('kidLast').value = (KID.parent || {}).last || '';
  kidsAskRender();
}
function kidRow(name, on, mark, onTap, links) {
  var row = el('div', 'kid' + (on ? ' on' : '') + (mark ? ' off' : '')), b = el('button', 'kid-tick');
  b.setAttribute('role', 'checkbox');
  b.setAttribute('aria-checked', on ? 'true' : 'false');
  b.appendChild(el('span', 'kid-box', on ? '✓' : ''));
  b.appendChild(el('span', 'kid-name', name));
  if (onTap) b.onclick = onTap; else b.disabled = true;
  row.appendChild(b);
  if (links.length) {
    var box = el('span', 'kid-links');
    links.forEach(function (l) { var x = el('button', 'link', l[0]); x.onclick = l[1]; x.setAttribute('aria-label', l[0] + ': ' + name); box.appendChild(x); });
    row.appendChild(box);
  }
  return row;
}

// ---------- Adding a child ----------
function kidAddOpen() { KID.adding = true; $('kidFirst').value = ''; $('kidLast').value = ''; showMsg(''); kidsRender(); $('kidFirst').focus(); }
function kidAddClose() { KID.adding = false; KID.ask = null; $('kidFirst').value = ''; $('kidLast').value = ''; showMsg(''); kidsRender(); }
/** "הוספה". then = what to do once the child is in the list without a question (the main button was tapped). */
function kidAdd(then) {
  var first = clean_($('kidFirst').value), last = clean_($('kidLast').value);
  if (!/[a-zא-ת]/i.test(first) || !/[a-zא-ת]/i.test(last)) { $(first ? 'kidLast' : 'kidFirst').focus(); return showMsg('נא למלא שם פרטי ושם משפחה של הילד'); }
  showMsg('');
  var known = KID.rows.filter(function (r) { return norm_(r.first) === norm_(first) && norm_(r.last) === norm_(last); })[0];
  if (known) { kidTake(known); return then && then(); }
  var my = KID.seq;
  setBusy(true, 'בודק…');
  call('kidsSimilar', [KEY, { phone: KID.phone, first: first, last: last }], function (list) {
    setBusy(false);
    if (my !== KID.seq) return;
    if (!list.length) { kidPush({ first: first, last: last, same: '' }); return then && then(); }
    KID.ask = { first: first, last: last, list: list };
    kidsRender();
  });
}
function kidTake(r) { r.mark = ''; if (!r.here) r.on = true; kidAddClose(); }
function kidPush(k) { KID.rows.push({ id: '', first: k.first, last: k.last, here: false, on: true, mark: '', same: k.same }); kidAddClose(); }
/** "האם זה אותו ילד?" — the children already in the list with a similar name. */
function kidsAskRender() {
  var box = $('kidAsk'), a = KID.ask;
  box.innerHTML = '';
  show('kidFields', !a); show(box, !!a);
  if (!a) return;
  box.appendChild(el('div', 'kids-title', 'האם זה אותו ילד?'));
  a.list.forEach(function (k) {
    var b = el('button', 'secondary kid-same');
    b.innerHTML = 'כן: <b>' + esc((k.first + ' ' + k.last).trim()) + '</b><br><small>' + (k.parent ? 'שם ההורה: ' + esc(k.parent) : 'בלי שם הורה') + '</small>';
    b.onclick = function () {
      var mine = KID.rows.filter(function (r) { return (r.id || r.same) === k.id; })[0];
      if (mine) return kidTake(mine);
      kidPush({ first: k.first, last: k.last || a.last, same: k.id });
    };
    box.appendChild(b);
  });
  var no = el('button', 'secondary kid-same', 'לא, זה ילד אחר');
  no.onclick = function () { kidPush({ first: a.first, last: a.last, same: '' }); };
  box.appendChild(no);
  var cancel = el('button', 'link', 'ביטול');
  cancel.onclick = kidAddClose;
  box.appendChild(cancel);
}

// ---------- Registering ----------
/** The main button, where children register. Returns false when it is an adult alone, without a phone: the usual way. */
function kidsSubmitForm(phone, last, first) {
  if (!phone) {
    if (kidsWho() === 'both') return false;
    $('phone').focus(); showMsg('נא למלא מספר טלפון');
    return true;
  }
  if (!KID.shown) { kidsLookup(phone, true); return true; }
  if (KID.ask) { showMsg('נא לענות: האם זה אותו ילד?'); return true; }
  if (KID.adding && $('kidFirst').value.trim()) { kidAdd(function () { kidsSubmitForm(phone, last, first); }); return true; }
  var pick = function (f) { return KID.rows.filter(f); }, ids = function (rows) { return rows.map(function (r) { return r.id; }); };
  var on = pick(function (r) { return r.on; });
  var k = { phone: phone, first: first, last: last, personId: S.selectedId, me: kidsWho() === 'both' && KID.me,
            tick: ids(on.filter(function (r) { return r.id; })),
            add: on.filter(function (r) { return !r.id; }).map(function (r) { return { first: r.first, last: r.last, same: r.same }; }),
            notMine: ids(pick(function (r) { return r.mark === 'notMine'; })), tooBig: ids(pick(function (r) { return r.mark === 'tooBig'; })) };
  var coming = k.me || on.length;
  if (!coming && !k.notMine.length && !k.tooBig.length) {
    var all = KID.rows.length && KID.rows.every(function (r) { return r.here; });
    showMsg(all ? 'כל הילדים כבר רשומים להיום' : KID.rows.length ? 'נא לסמן מי הגיע' : 'נא להוסיף ילד');
    return true;
  }
  S.form = { kids: k };
  tmark('tap: register');
  if (coming) resubmit(false); else send(false);               // marks alone need no location
  return true;
}

function kidsDone(res) {
  setBusy(false);
  if (!res.ok && res.where) return showWhere(res);
  if (!res.ok) {
    if (res.find) kidsShow(KID.phone, res.find, KID.rows);
    return showMsg(res.message);
  }
  if (onPersonalPhone()) rememberPhone(S.lastPhone);
  var names = function (already) { return res.kids.filter(function (k) { return k.already === already; }).map(function (k) { return k.name; }); };
  var now = names(false), before = names(true), wait = res.status === 'pending', lines = [], me = res.me;
  $('mark').className = 'mark ' + (wait ? 'wait' : 'ok'); $('mark').textContent = wait ? '…' : '✓';
  $('doneTitle').textContent = wait ? 'הרישום התקבל' : res.status === 'saved' ? 'השינויים נשמרו'
    : now.length > 1 ? 'נרשמו ' + now.length + ' ילדים' : now.length || me ? 'הרישום בוצע' : 'כבר רשומים';
  if (now.length) lines.push(now.join(', '));
  if (before.length) lines.push('כבר נרשמו קודם: ' + before.join(', '));
  if (wait) lines.push('הגבאי יאשר אותו בהמשך');
  else if (me) lines.push(me.status === 'pending' ? 'הנוכחות שלך ממתינה לאישור הגבאי' : me.status === 'already' ? 'הנוכחות שלך כבר נרשמה היום' : 'גם הנוכחות שלך נרשמה');
  if (!wait && res.date !== S.info.today) lines.push('לתאריך ' + shortDate(res.date));
  $('doneText').innerHTML = lines.map(esc).join('<br>');
  doneStats(me && me.stats);
  finishDone(res, S.session || DEVICE === 'kiosk');
}
