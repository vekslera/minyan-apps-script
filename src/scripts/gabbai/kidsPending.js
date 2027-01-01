// Gabbai tools page — children sent for approval from outside: one card per parent and date (KidsOrganizer.gs).
// Each child is approved or rejected at once; "אישור הכול" needs a second tap.
// Declarations only — nothing runs when the file loads; the page calls the start function.

var KP = { list: [], armed: false };

function loadKidRequests() {
  KP = { list: [], armed: false };
  $('kidsList').innerHTML = '<div class="empty">טוען…</div>';
  call('KidRequests', [], showKidRequests);
}
function showKidRequests(list) { KP.list = list; KP.armed = false; renderKidRequests(); }
function renderKidRequests() {
  if (!KP.list.length) { $('kidsList').innerHTML = '<div class="empty">אין ילדים שממתינים לאישור ✓</div>'; show('bar', false); return; }
  $('kidsList').innerHTML = KP.list.map(function (g, i) {
    return '<div class="group"><div class="g-raw" style="font-size:17px">' + esc(g.by) + '</div><div class="g-meta">' + esc(dlabel(g.date)) + (g.at ? ' · ' + esc(g.at) : '') + '</div>' +
      (g.note ? '<div class="g-note">' + esc(g.note) + '</div>' : '') +
      g.kids.map(function (k, j) {
        var at = ' data-g="' + i + '" data-k="' + j + '"';
        return '<div class="kidReq"><b>' + esc(k.name) + '</b><span><button type="button" class="btn primary" data-ok="1"' + at + '>אישור</button> ' +
               '<button type="button" class="btn" data-ok=""' + at + '>דחייה</button></span></div>';
      }).join('') + '</div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.kidReq button'), function (b) {
    b.onclick = function () {
      var k = KP.list[+b.getAttribute('data-g')].kids[+b.getAttribute('data-k')];
      resolveKids([{ id: k.id, kid: k.kid, ok: !!b.getAttribute('data-ok') }]);
    };
  });
  var all = [];
  KP.list.forEach(function (g) { g.kids.forEach(function (k) { all.push({ id: k.id, kid: k.kid, ok: true }); }); });
  show('bar', true);
  $('barMsg').textContent = 'ממתינים: ' + all.length;
  $('barBtn').textContent = KP.armed ? 'לאשר את כולם?' : 'אישור הכול';
  $('barBtn').disabled = S.busy;
  $('barBtn').onclick = function () {
    if (!KP.armed) { KP.armed = true; return renderKidRequests(); }
    resolveKids(all);
  };
}
function resolveKids(decisions) {
  if (S.busy) return;
  busy(true);
  call('KidsResolve', [decisions], function (r) {
    busy(false);
    showKidRequests(r.left);
    var t = [r.approved ? 'אושרו: ' + r.approved : '', r.rejected ? 'נדחו: ' + r.rejected : ''].filter(Boolean).join(' · ');
    flash('kidsNote', 'ok', t || 'הרישום כבר טופל על ידי מישהו אחר.');
  });
}
