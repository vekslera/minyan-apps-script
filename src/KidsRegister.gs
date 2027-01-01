// ======================================================================================
//  CHILDREN ON THE REGISTRATION PAGE — a parent gives a phone number, sees their children and ticks who came
//  kidsFind (which children to offer) → kidsSimilar (only when adding a child) → kidsSubmit.
//  A child belongs to phone numbers (טלפוני הורים). A child without any is offered by surname + parent's first name.
//  The page is sent names and IDs, never phone numbers. Every child that comes back is checked again.
// ======================================================================================

const KID_BIG = 'גדול מדי';
const KIDS_PAGE = { MAX_ADD: 10, MAX_ASK: 4, NAME_LEN: 40, LIKE: 0.75, LOCK_MS: 25000 };

// ---- The list of children ----
function kidPhones_(cell) { return String(cell == null ? '' : cell).split(';').map(normPhone_).filter(Boolean); }

/** Rows of ילדים → children with an ID and a name. row = the row in the sheet. Any status means "not offered". */
function kidsFromRows_(rows) {
  const t = v => String(v == null ? '' : v).trim();
  return rows.map((r, i) => ({ row: i + 2, id: t(r[KQ.ID]), last: t(r[KQ.LAST]), first: t(r[KQ.FIRST]), parent: t(r[KQ.PARENT]),
                               phones: kidPhones_(r[KQ.PHONES]), notMine: kidPhones_(r[KQ.NOT_MINE]), status: t(r[KQ.STATUS]) }))
    .filter(k => k.id && hasName_(k.first));
}
function kidRows_(ss) {
  const sh = sheet_(ss, SH.KIDS), n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, KIDS_HDR.length).getValues() : [];
}

/**
 * The children, for looking up only: from the cache, else the sheet. A child that an organizer typed straight into
 * the sheet has no ID yet; it gets one here, so nobody has to remember the menu. (onEdit clears the cache.)
 */
function kidsForReading_(ss, s) {
  const c = cacheGetJson_(CACHE_KEYS.KIDS);
  if (c) return c;
  if (!sheet_(ss, SH.KIDS) || !sheet_(ss, SH.KIDS_ATT) || !sheet_(ss, SH.KIDS_PENDING)) withLock_(() => ensureKidsSheets_(ss, s));
  let rows = kidRows_(ss);
  if (rows.some(r => !String(r[KQ.ID]).trim() && hasName_(r[KQ.FIRST]))) {
    withLock_(() => arrangeKids_(ss, false));
    rows = kidRows_(ss);
  }
  const kids = kidsFromRows_(rows);
  cachePutJson_(CACHE_KEYS.KIDS, kids);
  return kids;
}

/** The IDs of the children already registered on a date. */
function kidsHere_(ss, tz, date) {
  const sh = sheet_(ss, SH.KIDS_ATT), n = sh.getLastRow() - 1;
  const here = new Set();
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach(r => { if (r[0] && toKey_(r[0], tz) === date) here.add(String(r[1]).trim()); });
  return here;
}

// ---- Who is asking, and which children are theirs ----
/** A name typed on the page: tidy, not too long, and never a formula. */
function typedName_(v) { return clean_(v).replace(/^[=+@\-\s]+/, '').slice(0, KIDS_PAGE.NAME_LEN).trim(); }

/** The parent: whoever has this phone, else the name that was typed. {phone, owner (a person or null), first, last} */
function kidsParent_(people, q) {
  const phone = normPhone_(q.phone), owner = people.find(p => p.phone === phone) || null;
  return { phone: phone, owner: owner, first: (owner && owner.first) || typedName_(q.first), last: (owner && owner.last) || typedName_(q.last) };
}

/** The children to offer: linked to this phone, then those linked to no phone whose surname and parent's name match. */
function kidsOffered_(kids, parent) {
  const variants = parent.first && parent.last ? nameVariants_({ first: parent.first, last: parent.last }) : [];
  const active = kids.filter(k => !k.status && k.notMine.indexOf(parent.phone) < 0);
  const mine = active.filter(k => k.phones.indexOf(parent.phone) >= 0);
  const byName = !variants.length ? [] : active.filter(k => !k.phones.length && hasName_(k.parent) && hasName_(k.last) &&
    nameScore_({ first: k.parent, last: k.last, aliases: [] }, variants) >= MATCH.AUTO);
  return mine.concat(byName);
}

/** Could this child be the one whose name was typed? (Only to ask "is it the same child?", so it is lenient.) */
function kidLike_(k, first, last) {
  const f = firstSim_(norm_(k.first), norm_(first));
  if (!hasName_(k.last)) return f >= 0.9 ? 0.8 * f : 0;
  const l = sim_(norm_(k.last), norm_(last));
  return f >= KIDS_PAGE.LIKE && l >= KIDS_PAGE.LIKE ? (f + l) / 2 : 0;
}

/** What the page shows for a parent. */
function kidsAnswer_(parent, offered, here) {
  return { known: !!parent.owner, parent: { first: parent.first, last: parent.last, name: [parent.first, parent.last].filter(Boolean).join(' ') },
           kids: offered.map(k => ({ id: k.id, first: k.first, last: k.last, here: here.has(k.id) })) };
}

/**
 * The children of whoever has this phone. An unknown phone needs a surname and a first name, and so does a known
 * person without a first name: then {needName: true}. q = {phone, first, last, session, date}.
 */
function kidsFind(key, q) { return withMs_(Date.now(), kidsFind_(key, q || {})); }
function kidsFind_(key, q) {
  checkKey_(key);
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), s = readSettings_(ss, tz);
  if (!s.kids) throw new Error('כאן לא נרשמים ילדים');
  const parent = kidsParent_(peopleForReading_(ss), q);
  if (!validPhone_(parent.phone)) throw new Error('מספר הטלפון אינו תקין');
  if (!parent.first || !parent.last) return { needName: true, known: !!parent.owner, parent: { first: parent.first, last: parent.last }, kids: [] };
  const date = (q.date && q.session && sessionValid_(key, q.session) && toKey_(q.date, tz)) || todayKey_(tz);
  const kids = kidsForReading_(ss, s);                                       // first: it makes missing tabs
  return kidsAnswer_(parent, kidsOffered_(kids, parent), kidsHere_(ss, tz, date));
}

/** Adding a child: children already in the list who may be the same one, [{id, first, last, parent}]. q = {phone, first, last} (the child's name). */
function kidsSimilar(key, q) {
  checkKey_(key);
  q = q || {};
  const ss = SpreadsheetApp.getActive(), s = readSettings_(ss, ss.getSpreadsheetTimeZone());
  const first = typedName_(q.first), last = typedName_(q.last);
  if (!s.kids || !validPhone_(normPhone_(q.phone)) || !hasName_(first) || !hasName_(last)) return [];
  return similarKids_(kidsForReading_(ss, s), first, last);
}
function similarKids_(kids, first, last) {
  return kids.map(k => ({ k: k, like: kidLike_(k, first, last) })).filter(x => x.like)
    .sort((a, b) => b.like - a.like).slice(0, KIDS_PAGE.MAX_ASK)
    .map(x => ({ id: x.k.id, first: x.k.first, last: x.k.last, parent: hasName_(x.k.parent) ? x.k.parent : '' }));
}

// ---- Registering ----
/**
 * d = {phone, first, last, personId, me, tick: [IDs], add: [{first, last, same: ID or ''}], notMine: [IDs], tooBig: [IDs],
 *      device, session, date, loc, outsideOk}
 * → {ok, status: 'recorded' | 'pending' | 'saved', date, kids: [{name, already}], me: {status, stats} or null, waGroup}
 * or, when a ticked child was linked to another phone meanwhile, {ok: false, message, find: a fresh list}.
 * Sending the same thing twice changes nothing more.
 */
function kidsSubmit(key, d) { return withMs_(Date.now(), kidsSubmit_(key, d || {})); }
function kidsSubmit_(key, d) {
  checkKey_(key);
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), s = readSettings_(ss, tz);
  const fail = msg => ({ ok: false, message: msg });
  if (!s.kids) return fail('כאן לא נרשמים ילדים');
  const ids = v => (Array.isArray(v) ? v : []).map(x => String(x));
  const tick = ids(d.tick), notMine = ids(d.notMine), tooBig = ids(d.tooBig), me = !!d.me && s.adults;
  const add = (Array.isArray(d.add) ? d.add : []).slice(0, KIDS_PAGE.MAX_ADD)
    .map(a => ({ first: typedName_(a && a.first), last: typedName_(a && a.last), same: String((a && a.same) || '') }));
  const coming = me || tick.length > 0 || add.length > 0;
  if (!coming && !notMine.length && !tooBig.length) return fail('נא לסמן מי הגיע');
  if (!validPhone_(normPhone_(d.phone))) return fail('מספר הטלפון אינו תקין');
  if (add.some(a => !hasName_(a.first) || !hasName_(a.last))) return fail('נא למלא שם פרטי ושם משפחה לכל ילד');

  const gate = registrationGate_(key, d, s, tz, !coming);                    // Kiosk.gs; marks alone need no location
  if (gate.stop) return gate.stop;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(KIDS_PAGE.LOCK_MS)) return fail('הרבה נרשמים עכשיו. נא לנסות שוב בעוד רגע');
  try {
    if (!(sheet_(ss, SH.KIDS) && sheet_(ss, SH.KIDS_ATT) && sheet_(ss, SH.KIDS_PENDING))) ensureKidsSheets_(ss, s);
    const ctx = loadCtx_(ss), parent = kidsParent_(ctx.people, d);
    if (!parent.first || !parent.last) return fail('נא למלא שם משפחה ושם פרטי');
    const rows = kidRows_(ss), kids = kidsFromRows_(rows), offered = kidsOffered_(kids, parent);
    const mine = id => offered.find(k => k.id === id);
    const here = coming ? kidsHere_(ss, tz, gate.date) : new Set();
    const same = add.map(a => (a.same ? kids.find(k => k.id === a.same && kidLike_(k, a.first, a.last)) || null : undefined));
    if (!tick.every(mine) || same.some(k => k === null)) {
      return Object.assign(fail('רשימת הילדים השתנתה. נא לבדוק את הסימונים וללחוץ שוב'), { find: kidsAnswer_(parent, offered, here) });
    }

    // The children: link, marks, new ones. Only the rows that changed are written.
    const changed = new Set(), fresh = [];
    const link = k => {
      if (k.phones.indexOf(parent.phone) < 0) { k.phones.push(parent.phone); changed.add(k); }
      if (k.notMine.indexOf(parent.phone) >= 0) { k.notMine = k.notMine.filter(p => p !== parent.phone); changed.add(k); }
      if (k.status === KID_BIG) { k.status = ''; changed.add(k); }           // someone brought the child after all
      if (!hasName_(k.parent)) { k.parent = parent.first; changed.add(k); }
      return k;
    };
    const came = tick.map(mine).map(link);
    let next = nextKidNumber_(rows);
    add.forEach((a, i) => {
      const twin = k => k.phones.indexOf(parent.phone) >= 0 && norm_(k.first) === norm_(a.first) && norm_(k.last) === norm_(a.last);
      let k = same[i] || kids.find(twin) || fresh.find(twin);                  // (the same request sent twice)
      if (k) link(k);
      else { k = { id: kidId_(next++), last: a.last, first: a.first, parent: parent.first, phones: [parent.phone], notMine: [], status: '' }; fresh.push(k); }
      came.push(k);
    });
    const marked = id => { const k = mine(id); return k && came.indexOf(k) < 0 ? k : null; };
    notMine.map(marked).filter(Boolean).forEach(k => {
      k.phones = k.phones.filter(p => p !== parent.phone); k.notMine.push(parent.phone); changed.add(k);
    });
    tooBig.map(marked).filter(Boolean).forEach(k => { k.status = KID_BIG; changed.add(k); });
    const sh = sheet_(ss, SH.KIDS);
    changed.forEach(k => sh.getRange(k.row, KQ.PARENT + 1, 1, 4).setValues([[k.parent, k.phones.join('; '), k.notMine.join('; '), k.status]]));
    if (changed.size) cachePutJson_(CACHE_KEYS.KIDS, kids);
    addKids_(ss, rows, kids, fresh);

    // Attendance, or a request for approval. Each child counts once an evening, whoever registers.
    const unique = came.filter((k, i) => came.indexOf(k) === i), todo = unique.filter(k => !here.has(k.id)), now = new Date();
    const by = [parent.first, parent.last].join(' ') + ' · ' + fmtPhone_(parent.phone);
    if (gate.locNote) queueKids_(ss, tz, todo, gate, by, now);
    else appendRows_(sheet_(ss, SH.KIDS_ATT), todo.map(k => kidAttRow_(gate.date, tz, k.id, kidName_(k), gate.source, by, now)));

    const self = kidsParentEntry_(ctx, parent, d, gate, me);
    flushCtx_(ctx);
    return { ok: true, status: !coming ? 'saved' : gate.locNote ? 'pending' : 'recorded', date: gate.date,
             kids: unique.map(k => ({ name: k.first, already: here.has(k.id) })), me: self, waGroup: gate.gabbai ? '' : s.waGroup };
  } finally {
    lock.releaseLock();
  }
}

function kidName_(k) { return [k.first, k.last].filter(Boolean).join(' '); }

function kidAttRow_(date, tz, id, name, source, by, now) { return [keyToDate_(date, tz), id, name, source, by, now, attHebrew_(date, tz)]; }

/** Writes new children under the list. rows = the sheet's rows as read, kids = the children in it (updated, and cached). */
function addKids_(ss, rows, kids, fresh) {
  if (!fresh.length) return;
  const at = rows.length + 2, last = Number(fresh[fresh.length - 1].id.replace(/\D/g, ''));
  PropertiesService.getDocumentProperties().setProperty('NEXT_KID', String(last + 1));
  sheet_(ss, SH.KIDS).getRange(at, 1, fresh.length, KIDS_HDR.length)
    .setValues(fresh.map(k => [k.id, k.last, k.first, k.parent, k.phones.join('; '), '', '', new Date(), '']));
  fresh.forEach((k, i) => { k.row = at + i; kids.push(k); });
  cachePutJson_(CACHE_KEYS.KIDS, kids);
}

/** Children sent for approval from outside: each waits once per date. */
function queueKids_(ss, tz, kids, gate, by, now) {
  const sh = sheet_(ss, SH.KIDS_PENDING), last = Math.max(sh.getLastRow(), 1);
  const waiting = new Set((last > 1 ? sh.getRange(2, 1, last - 1, KIDS_PEND_HDR.length).getValues() : [])
    .filter(r => String(r[KP.STATUS]) === ST.WAIT && toKey_(r[KP.DATE], tz) === gate.date).map(r => String(r[KP.KID]).trim()));
  appendRows_(sh, kids.filter(k => !waiting.has(k.id)).map((k, i) =>
    ['W' + String(last + i).padStart(4, '0'), now, keyToDate_(gate.date, tz), k.id, kidName_(k), by, gate.locNote, ST.WAIT]));
}

/**
 * The parent. Registering too ("אני"): the adults' usual rules, review included. Otherwise only kept in אנשים, without
 * attendance, so that the phone is known next time; an unclear name makes a new person and never stops the children.
 */
function kidsParentEntry_(ctx, parent, d, gate, me) {
  const e = { date: gate.date, source: gate.source, loggedAt: new Date(), first: parent.first, last: parent.last, phone: parent.phone,
              full: '', personId: parent.owner ? '' : String(d.personId || '').trim() };
  if (me) {
    if (gate.locNote) { queuePending_(ctx, e, gate.locNote); return { status: 'pending', stats: null }; }
    const res = submitEntry_(ctx, e);
    return { status: res.status, stats: res.person ? personStats_(ctx, res.person.id) : null };
  }
  if (parent.owner) { learn_(ctx, parent.owner, e); return null; }
  const m = matchPerson_(ctx.people, e);
  if (m.decision === 'auto') learn_(ctx, m.best.person, e); else createPerson_(ctx, e);
  return null;
}

/** For the daily check: the dates on which a child was registered. */
function kidsDates_(ss, tz, s) {
  const sh = s.kids ? sheet_(ss, SH.KIDS_ATT) : null, n = sh ? sh.getLastRow() - 1 : 0;
  return n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => (r[0] ? toKey_(r[0], tz) : '')).filter(Boolean) : [];
}
