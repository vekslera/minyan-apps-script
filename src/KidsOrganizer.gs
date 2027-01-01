// ======================================================================================
//  CHILDREN, FOR THE ORGANIZERS (gabbai mode) — finding a child and registering with one tap, a new child,
//  and approving what parents sent from outside (ילדים לבדיקה).
//  Used by scripts/kiosk/organizer.js (registration page) and scripts/gabbai/kidsPending.js (tools page).
//  Several organizers may work at once: every answer brings the children registered by everyone so far.
// ======================================================================================

const ADULTS_OFF = 'כאן נרשמים ילדים בלבד, ולכן הכלי הזה כבוי. לשינוי: כלי גבאי ← הגדרות ← "מי נרשם".';

/** Why a tool for adults is switched off ('' = it's on): only children register here, or its percentage is 0. */
function offReason_(s, pct, zeroText) { return !s.adults ? ADULTS_OFF : pct > 0 ? '' : zeroText; }

/** The session, the settings, and the date: d.date or today. Throws in Hebrew when it can't be used. */
function kidsDesk_(key, session, d) {
  checkSession_(key, session);
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), s = readSettings_(ss, tz);
  if (!s.kids) throw new Error('כאן לא נרשמים ילדים');
  return { ss: ss, tz: tz, s: s, date: toKey_(d && d.date, tz) || todayKey_(tz) };
}

/** Every child, for the search on the page (without phone numbers), and who is registered on the date. */
function gabbaiKids(key, session, date) {
  const k = kidsDesk_(key, session, { date: date });
  const kids = kidsForReading_(k.ss, k.s);
  return { date: k.date, here: Array.from(kidsHere_(k.ss, k.tz, k.date)), waiting: kidsWaiting_(k.ss).length,
           kids: kids.map(c => ({ id: c.id, first: c.first, last: c.last, parent: hasName_(c.parent) ? c.parent : '', big: !!c.status })) };
}

/** Runs fn(date) with the lock, when registration for the date is allowed. → {ok: false, message} or fn's answer. */
function kidsDeskWrite_(k, key, session, fn) {
  const gate = registrationGate_(key, { session: session, date: k.date }, k.s, k.tz, true);      // Kiosk.gs
  if (gate.stop) return gate.stop;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(KIDS_PAGE.LOCK_MS)) return { ok: false, message: 'הרבה נרשמים עכשיו. נא לנסות שוב בעוד רגע' };
  try { return fn(); } finally { lock.releaseLock(); }
}

/** One tap: registers the child for the date, or with on = false takes the registration back. d = {id, date, on}. */
function gabbaiKidSet(key, session, d) {
  const k = kidsDesk_(key, session, d);
  return kidsDeskWrite_(k, key, session, () => {
    const kid = kidsFromRows_(kidRows_(k.ss)).find(c => c.id === String(d.id));
    if (!kid) return { ok: false, message: 'הילד לא נמצא ברשימה. נא לרענן את הדף' };
    const here = kidsHere_(k.ss, k.tz, k.date);
    if (d.on === false) { removeKidDay_(k.ss, k.tz, kid.id, k.date); here.delete(kid.id); }
    else registerKids_(k, [kid], here);
    return { ok: true, here: Array.from(here) };
  });
}

/**
 * A child who isn't in the list: d = {first, last, parent (may be empty), date, sure}. When a similar child exists and
 * sure isn't set: {ok: true, similar: [{id, first, last, parent}]}, and nothing is written. Otherwise the child is
 * added (linked to no phone, so the parent can still find them) and registered: {ok: true, kid, here}.
 */
function gabbaiKidNew(key, session, d) {
  const k = kidsDesk_(key, session, d);
  const first = typedName_(d.first), last = typedName_(d.last), parent = typedName_(d.parent);
  if (!hasName_(first) || !hasName_(last)) return { ok: false, message: 'נא למלא שם פרטי ושם משפחה של הילד' };
  return kidsDeskWrite_(k, key, session, () => {
    const rows = kidRows_(k.ss), kids = kidsFromRows_(rows), same = (a, b) => norm_(a) === norm_(b);
    if (!d.sure) {
      const similar = similarKids_(kids, first, last);
      if (similar.length) return { ok: true, similar: similar };
    }
    // exactly the same names again = the same request sent twice
    let kid = kids.find(c => same(c.first, first) && same(c.last, last) && same(hasName_(c.parent) ? c.parent : '', parent));
    if (!kid) { kid = { id: kidId_(nextKidNumber_(rows)), last: last, first: first, parent: parent, phones: [], notMine: [], status: '' }; addKids_(k.ss, rows, kids, [kid]); }
    const here = kidsHere_(k.ss, k.tz, k.date);
    registerKids_(k, [kid], here);
    return { ok: true, kid: { id: kid.id, first: kid.first, last: kid.last, parent: kid.parent, big: !!kid.status }, here: Array.from(here) };
  });
}

/** Attendance rows by an organizer, for the children not in `here` (updated). Requests of theirs that wait for that date are closed. */
function registerKids_(k, kids, here) {
  const now = new Date(), todo = kids.filter(c => !here.has(c.id));
  appendRows_(sheet_(k.ss, SH.KIDS_ATT), todo.map(c => kidAttRow_(k.date, k.tz, c.id, kidName_(c), SRC.GABBAI, SRC.GABBAI, now)));
  todo.forEach(c => here.add(c.id));
  closeKidRequests_(k.ss, r => r.date === k.date && kids.some(c => c.id === r.kid));
}
function closeKidRequests_(ss, which) {
  const sh = sheet_(ss, SH.KIDS_PENDING);
  kidsWaiting_(ss).filter(which).forEach(r => sh.getRange(r.row, KP.STATUS + 1).setValue(ST.DONE));
}
function removeKidDay_(ss, tz, id, date) {
  const sh = sheet_(ss, SH.KIDS_ATT), n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, 2).getValues() : [];
  for (let i = rows.length - 1; i >= 0; i--) if (String(rows[i][1]).trim() === id && toKey_(rows[i][0], tz) === date) sh.deleteRow(i + 2);
}

// ---- Approving ----
/** The requests that wait, in the order of the sheet: [{row, id, at, date, kid, name, by, note}]. */
function kidsWaiting_(ss) {
  const sh = sheet_(ss, SH.KIDS_PENDING), tz = ss.getSpreadsheetTimeZone(), n = sh ? sh.getLastRow() - 1 : 0;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, KIDS_PEND_HDR.length).getValues().map((r, i) => ({ row: i + 2, r: r }))
    .filter(x => String(x.r[KP.STATUS]).trim() === ST.WAIT)
    .map(x => ({ row: x.row, id: String(x.r[KP.ID]), at: x.r[KP.LOGGED], date: toKey_(x.r[KP.DATE], tz), kid: String(x.r[KP.KID]).trim(),
                 name: String(x.r[KP.NAME]), by: String(x.r[KP.BY]), note: String(x.r[KP.NOTE]) }));
}

/** For the tools page: one card per parent and date, the newest date first. [{by, note, date, at: 'HH:mm', kids: [{id, kid, name}]}] */
function kidRequests_(ss) {
  const tz = ss.getSpreadsheetTimeZone(), groups = {};
  kidsWaiting_(ss).filter(r => r.date).forEach(r => {
    const g = groups[r.date + '|' + r.by] = groups[r.date + '|' + r.by] || { by: r.by, note: r.note, date: r.date,
      at: r.at instanceof Date ? Utilities.formatDate(r.at, tz, 'HH:mm') : '', kids: [] };
    g.kids.push({ id: r.id, kid: r.kid, name: r.name });
  });
  return Object.values(groups).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
function gabbaiKidRequests(key, session) { return kidRequests_(kidsDesk_(key, session).ss); }

/** decisions = [{id, kid, ok: true | false}]. Approved = an attendance row (once per child and date). → {approved, rejected, left: the cards} */
function gabbaiKidsResolve(key, session, decisions) {
  const k = kidsDesk_(key, session);
  return withLock_(() => {
    const sh = sheet_(k.ss, SH.KIDS_PENDING), now = new Date(), here = {}, rows = [], res = { approved: 0, rejected: 0 };
    const waiting = kidsWaiting_(k.ss);
    (decisions || []).forEach(d => {
      const r = waiting.find(x => x.id === String(d.id) && x.kid === String(d.kid) && !x.done);
      if (!r || !r.date) return;                                         // another organizer was first
      r.done = true;
      if (d.ok) {
        const on = here[r.date] = here[r.date] || kidsHere_(k.ss, k.tz, r.date);
        if (!on.has(r.kid)) { on.add(r.kid); rows.push(kidAttRow_(r.date, k.tz, r.kid, r.name, SRC.GABBAI, r.by, now)); }
      }
      sh.getRange(r.row, KP.STATUS + 1).setValue(d.ok ? ST.DONE : ST.IGNORED);
      res[d.ok ? 'approved' : 'rejected']++;
    });
    appendRows_(sheet_(k.ss, SH.KIDS_ATT), rows);
    return Object.assign(res, { left: kidRequests_(k.ss) });
  });
}
