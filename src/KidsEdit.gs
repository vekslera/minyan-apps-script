// ======================================================================================
//  EDITING A CHILD (gabbai tools page) — names, the parent's name, the linked phones, "גדול מדי"
//  Used by scripts/gabbai/kidsEdit.js. The page sends only what the organizer changed, and it is applied to the row
//  as it is now: a parent who registers meanwhile, and links a phone, loses nothing.
// ======================================================================================

const KID_MAX_PHONES = 6;

/** One child for the editing screen. Phones are shown here only, to a logged-in organizer. */
function gabbaiKidCard(key, session, id) { return kidCard_(kidsDesk_(key, session), id); }
function kidCard_(k, id) {
  const kid = kidsFromRows_(kidRows_(k.ss)).find(c => c.id === String(id));
  if (!kid) throw new Error('הילד לא נמצא ברשימה. נא לחפש שוב');
  const people = peopleForReading_(k.ss);
  const phone = p => { const o = people.find(x => x.phone === p); return { phone: p, text: fmtPhone_(p), name: o ? displayName_(o) : '' }; };
  const sh = sheet_(k.ss, SH.KIDS_ATT), n = sh.getLastRow() - 1;
  const days = (n > 0 ? sh.getRange(2, 1, n, 2).getValues() : []).filter(r => r[0] && String(r[1]).trim() === kid.id).map(r => toKey_(r[0], k.tz)).sort();
  return { id: kid.id, first: kid.first, last: kid.last, parent: hasName_(kid.parent) ? kid.parent : '', status: kid.status,
           phones: kid.phones.map(phone), notMine: kid.notMine.map(phone), count: new Set(days).size, lastDay: days[days.length - 1] || '' };
}

/**
 * d = {id} and only what changed: first, last, parent, big (true | false), addPhones, dropPhones (no longer linked),
 * allowPhones ("לא שלי" taken back). → the child as gabbaiKidCard gives it, and same: how many others have exactly these names.
 */
function gabbaiKidSave(key, session, d) {
  const k = kidsDesk_(key, session);
  d = d || {};
  const phones = v => (Array.isArray(v) ? v : []).map(normPhone_).filter(Boolean);
  const add = phones(d.addPhones), drop = phones(d.dropPhones), allow = phones(d.allowPhones).concat(add);
  const name = f => (d[f] === undefined ? undefined : typedName_(d[f]));
  const first = name('first'), last = name('last'), parent = name('parent');
  if ((first !== undefined && !hasName_(first)) || (last !== undefined && !hasName_(last))) throw new Error('נא למלא שם פרטי ושם משפחה של הילד');
  if (!add.every(validPhone_)) throw new Error('מספר הטלפון אינו תקין');
  return withLock_(() => {
    const rows = kidRows_(k.ss), kids = kidsFromRows_(rows), kid = kids.find(c => c.id === String(d.id));
    if (!kid) throw new Error('הילד לא נמצא ברשימה. נא לחפש שוב');
    const row = rows[kid.row - 2], before = kidName_(kid);
    if (first !== undefined) row[KQ.FIRST] = first;
    if (last !== undefined) row[KQ.LAST] = last;
    if (parent !== undefined) row[KQ.PARENT] = parent;
    if (add.length || drop.length) {
      const now = kid.phones.filter(p => drop.indexOf(p) < 0);
      add.forEach(p => { if (now.indexOf(p) < 0) now.push(p); });
      if (now.length > KID_MAX_PHONES) throw new Error('אפשר לקשר לילד עד ' + KID_MAX_PHONES + ' טלפונים');
      row[KQ.PHONES] = now.join('; ');
    }
    if (allow.length) row[KQ.NOT_MINE] = kid.notMine.filter(p => allow.indexOf(p) < 0).join('; ');
    if (d.big !== undefined) row[KQ.STATUS] = d.big ? KID_BIG : '';
    sheet_(k.ss, SH.KIDS).getRange(kid.row, KQ.LAST + 1, 1, KQ.STATUS - KQ.LAST + 1).setValues([row.slice(KQ.LAST, KQ.STATUS + 1)]);

    const list = kidsFromRows_(rows), now = list.find(c => c.id === kid.id), same = f => c => norm_(c[f]) === norm_(now[f]);
    cachePutJson_(CACHE_KEYS.KIDS, list);
    if (kidName_(now) !== before) renameKid_(k.ss, kid.id, kidName_(now));
    return Object.assign(kidCard_(k, kid.id), { same: list.filter(c => c !== now && ['first', 'last', 'parent'].every(f => same(f)(c))).length });
  });
}

/** The name beside the child's ID in the attendance and in the requests that wait. */
function renameKid_(ss, id, name) {
  [[SH.KIDS_ATT, 2], [SH.KIDS_PENDING, KP.KID + 1]].forEach(x => {                // the name is the column after the ID
    const sh = sheet_(ss, x[0]), n = sh.getLastRow() - 1;
    if (n < 1) return;
    const rows = sh.getRange(2, x[1], n, 2).getValues();
    if (!rows.some(r => String(r[0]).trim() === id)) return;
    sh.getRange(2, x[1] + 1, n, 1).setValues(rows.map(r => [String(r[0]).trim() === id ? name : r[1]]));
  });
}
