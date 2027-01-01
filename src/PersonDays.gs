// ======================================================================================
//  ONE PERSON'S ATTENDANCE — the calendar on the gabbai tools page (scripts/gabbai/person.js)
//  Shows every day of the period and lets the gabbai add or remove past days. A day can be changed when it is a
//  minyan day of the period before today: the rules of registration in gabbai mode, without today.
//  Adding writes a normal attendance row (source: גבאי); removing deletes the person's row of that day.
// ======================================================================================

const PERSON_DAYS_RAW = 'סומן בלוח הנוכחות';

/** Everyone, for the search box: [{id, name, hint: the phone's last 3 digits}], by surname. */
function gabbaiPeople(key, session) {
  checkSession_(key, session);
  return peopleForReading_(SpreadsheetApp.getActive())
    .sort((a, b) => (a.last + ' ' + a.first).localeCompare(b.last + ' ' + b.first, 'he'))
    .map(p => ({ id: p.id, name: displayName_(p), hint: p.phone ? p.phone.slice(-3) : '' }));
}

function gabbaiPersonDays(key, session, id) {
  checkSession_(key, session);
  return personDays_(loadCtx_(SpreadsheetApp.getActive()), String(id));
}

/** changes = [{date: 'yyyy-mm-dd', on: true | false}]. All or nothing; returns the person's days again, with {added, removed}. */
function gabbaiSavePersonDays(key, session, id, changes) {
  checkSession_(key, session);
  return withLock_(() => {
    const ctx = loadCtx_(SpreadsheetApp.getActive()), p = ctx.byId[String(id)];
    if (!p) throw new Error('האדם לא נמצא');
    const add = [], drop = new Set();
    (changes || []).forEach(c => {
      const k = toKey_(c.date, ctx.tz);
      if (!k || !personDayOpen_(ctx, k)) throw new Error('אי אפשר לשנות את ' + (k ? fmtKey_(k) : 'התאריך') + ': רק ימי פעילות שעברו, בתוך התקופה');
      if (c.on) add.push(k); else drop.add(k);
    });
    // Rows to delete, from the bottom up, so the numbers above stay right (attRows starts at row 2).
    const sh = sheet_(ctx.ss, SH.ATT), isDropped = r => String(r[1]).trim() === p.id && drop.has(toKey_(r[0], ctx.tz));
    const removed = new Set();
    for (let i = ctx.attRows.length - 1; i >= 0; i--) {
      if (isDropped(ctx.attRows[i])) { removed.add(toKey_(ctx.attRows[i][0], ctx.tz)); sh.deleteRow(i + 2); }
    }
    ctx.attRows = ctx.attRows.filter(r => !isDropped(r));
    const added = add.filter(k => record_(ctx, p, { date: k, source: SRC.GABBAI, raw: PERSON_DAYS_RAW })).length;
    flushCtx_(ctx);
    return Object.assign(personDays_(ctx, p.id), { added: added, removed: removed.size });
  });
}

/** May the gabbai change this day? */
function personDayOpen_(ctx, k) {
  const s = ctx.settings;
  return k >= s.start && k <= s.end && k < todayKey_(ctx.tz) && isMinyanDay_(s, k);
}

/** {id, name, today, days: [{k, heb: 'ח׳', month: 'חשוון', minyan, open, on}]} — every day of the period, in order. */
function personDays_(ctx, id) {
  const p = ctx.byId[id], s = ctx.settings;
  if (!p) throw new Error('האדם לא נמצא');
  if (!s.start || !s.end) throw new Error(NO_PERIOD);
  const on = new Set(ctx.attRows.filter(r => String(r[1]).trim() === id).map(r => toKey_(r[0], ctx.tz)));
  const days = [];
  for (let k = s.start; k <= s.end; k = addDays_(k, 1)) {
    const h = hebFromKey_(k);
    days.push({ k: k, heb: gematria_(h.d), month: hebMonthName_(h.y, h.m), minyan: isMinyanDay_(s, k), open: personDayOpen_(ctx, k), on: on.has(k) });
  }
  return { id: id, name: displayName_(p), today: todayKey_(ctx.tz), days: days };
}
