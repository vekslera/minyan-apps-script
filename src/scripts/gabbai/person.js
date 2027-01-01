// Gabbai tools page — one person's attendance on a monthly calendar. The gabbai ticks or unticks past minyan days;
// nothing changes until "שמירה" (all the changes in one server call).
// Declarations only — nothing runs when the file loads; the page calls the start function.

var PD = { people: [], data: null, changes: {}, month: '', warned: false };
var MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function openPerson() {
  PD = { people: [], data: null, changes: {}, month: '', warned: false };
  $('personSearch').value = '';
  $('personList').innerHTML = '<p class="g-meta">טוען…</p>';
  show('personCal', false);
  call('People', [], function (list) { PD.people = list; renderPeople(); });
}
/** The names that fit what was typed (every word, anywhere in the name). */
function renderPeople() {
  var words = norm_($('personSearch').value).split(' ').filter(Boolean);
  var list = !words.length ? [] : PD.people.filter(function (p) {
    var n = norm_(p.name);
    return words.every(function (w) { return n.indexOf(w) >= 0; });
  });
  $('personList').innerHTML = !words.length ? '<p class="g-meta">' + (PD.people.length ? 'הקלידו שם פרטי או שם משפחה.' : 'עדיין אין אנשים רשומים.') + '</p>'
    : !list.length ? '<p class="g-meta">לא נמצא שם כזה.</p>'
    : list.slice(0, 12).map(function (p) {
        return '<button type="button" class="btn personPick" data-id="' + esc(p.id) + '">' + esc(p.name) + (p.hint ? ' <span class="ph">…' + esc(p.hint) + '</span>' : '') + '</button>';
      }).join('') + (list.length > 12 ? '<p class="g-meta">ועוד ' + (list.length - 12) + '. הקלידו עוד אותיות.</p>' : '');
  Array.prototype.forEach.call(document.querySelectorAll('.personPick'), function (b) {
    b.onclick = function () { if (!personUnsaved()) loadPerson(b.getAttribute('data-id')); };
  });
}
function loadPerson(id) {
  if (S.busy) return;
  busy(true);
  flash('personNote', '', '');
  call('PersonDays', [id], function (d) {
    busy(false);
    $('personSearch').value = ''; renderPeople();
    var t = d.days.length ? (d.today < d.days[0].k ? d.days[0].k : d.today > d.days[d.days.length - 1].k ? d.days[d.days.length - 1].k : d.today) : d.today;
    showPerson(d, t.slice(0, 7));
  });
}
function showPerson(d, month) { PD.data = d; PD.changes = {}; PD.month = month; PD.warned = false; renderCalendar(); }

function changeCount() { return Object.keys(PD.changes).length; }
function dayOn(d) { return d.k in PD.changes ? PD.changes[d.k] : d.on; }
/** Leaving with unsaved changes: the first tap only warns. */
function personUnsaved() {
  if (S.view !== 'person' || !changeCount() || PD.warned) return false;
  PD.warned = true;
  flash('personNote', 'err', 'יש שינויים שלא נשמרו. לחצו "שמירה", או לחצו שוב כדי לצאת בלי לשמור.');
  window.scrollTo(0, 0);
  return true;
}

function renderCalendar() {
  var data = PD.data, months = [];
  data.days.forEach(function (d) { var m = d.k.slice(0, 7); if (months[months.length - 1] !== m) months.push(m); });
  var i = months.indexOf(PD.month), days = data.days.filter(function (d) { return d.k.slice(0, 7) === PD.month; });
  var counted = data.days.filter(function (d) { return d.minyan && d.k <= data.today; }), n = counted.filter(dayOn).length;
  $('personName').textContent = data.name;
  $('personStats').textContent = counted.length ? n + ' מתוך ' + counted.length + ' ימי פעילות (' + Math.round(100 * n / counted.length) + '%)' : 'עוד לא היו ימי פעילות בתקופה';
  var heb = []; days.forEach(function (d) { if (heb.indexOf(d.month) < 0) heb.push(d.month); });
  $('calTitle').innerHTML = MONTHS[+PD.month.slice(5) - 1] + ' ' + PD.month.slice(0, 4) + '<small>' + esc(heb.join('–')) + '</small>';
  $('calPrev').disabled = i <= 0; $('calNext').disabled = i >= months.length - 1;
  $('calPrev').onclick = function () { PD.month = months[i - 1]; renderCalendar(); };
  $('calNext').onclick = function () { PD.month = months[i + 1]; renderCalendar(); };

  var h = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map(function (x) { return '<span class="calH">' + x + '</span>'; }).join('');
  for (var b = days.length ? dow(days[0].k) : 0; b > 0; b--) h += '<span></span>';
  days.forEach(function (d) {
    var on = dayOn(d), cls = 'day' + (on ? ' on' : '') + (d.minyan ? '' : ' none') + (d.k in PD.changes ? ' changed' : '') + (d.k === data.today ? ' today' : '');
    h += '<button type="button" class="' + cls + '" data-k="' + d.k + '" aria-pressed="' + on + '" aria-label="' + esc(dlabel(d.k) + (on ? ' נכח' : '')) + '"' + (d.open ? '' : ' disabled') + '>' +
         '<b>' + (+d.k.slice(8)) + '</b><small>' + esc(d.heb) + '</small><i>' + (on ? '✓' : '') + '</i></button>';
  });
  $('calGrid').innerHTML = h;
  Array.prototype.forEach.call(document.querySelectorAll('#calGrid .day'), function (c) { c.onclick = function () { toggleDay(c.getAttribute('data-k')); }; });
  show('personCal', true);
  renderPersonBar();
}
function toggleDay(k) {
  if (S.busy) return;
  var d = PD.data.days.filter(function (x) { return x.k === k; })[0];
  if (k in PD.changes) delete PD.changes[k]; else PD.changes[k] = !d.on;        // a second tap undoes the first
  PD.warned = false;
  flash('personNote', '', '');
  renderCalendar();
}
function renderPersonBar() {
  var keys = Object.keys(PD.changes), add = keys.filter(function (k) { return PD.changes[k]; }).length, del = keys.length - add;
  show('bar', keys.length > 0);
  $('barMsg').textContent = [add ? 'להוסיף: ' + add : '', del ? 'להסיר: ' + del : ''].filter(Boolean).join(' · ');
  $('barBtn').textContent = 'שמירה';
  $('barBtn').disabled = S.busy;
  $('barBtn').onclick = savePerson;
}
function savePerson() {
  if (S.busy || !changeCount()) return;
  var list = Object.keys(PD.changes).map(function (k) { return { date: k, on: PD.changes[k] }; });
  busy(true);
  call('SavePersonDays', [PD.data.id, list], function (d) {
    busy(false);
    showPerson(d, PD.month);
    flash('personNote', 'ok', 'נשמר: ' + [d.added ? 'נוספו ' + d.added : '', d.removed ? 'הוסרו ' + d.removed : ''].filter(Boolean).join(', ') + '.');
  });
}
