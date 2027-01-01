// ======================================================================================
//  CHILDREN — who registers (adults / children / both), the children's tabs, the list of children
//  The children and their attendance live in their own tabs, never among the adults: no adult report,
//  lottery or duplicate check can meet a child. The tabs exist only where children register.
// ======================================================================================

// The children's tabs. Surname, child and parent (columns 2–4) are in the order of a list pasted by the organizer.
// Rows are read by position: new columns go at the end.
const KIDS_HDR      = ['מזהה', 'שם משפחה', 'שם הילד', 'שם ההורה', 'טלפוני הורים', 'לא שלי', 'סטטוס', 'נוסף בתאריך', 'הערות'];
const KIDS_ATT_HDR  = ['תאריך', 'מזהה', 'שם', 'מקור', 'נרשם על ידי', 'זמן רישום', 'תאריך עברי'];
const KIDS_PEND_HDR = ['מזהה', 'זמן רישום', 'תאריך', 'מזהה ילד', 'שם', 'נרשם על ידי', 'הערה', 'סטטוס'];
const KP = { ID: 0, LOGGED: 1, DATE: 2, KID: 3, NAME: 4, BY: 5, NOTE: 6, STATUS: 7 };
const KQ = { ID: 0, LAST: 1, FIRST: 2, PARENT: 3, PHONES: 4, NOT_MINE: 5, STATUS: 6, ADDED: 7, NOTES: 8 };

// ---- The two settings ----
const WHO_LABELS = { adults: 'מבוגרים', kids: 'ילדים', both: 'מבוגרים וילדים' };

/** The "מי נרשם" cell → 'adults' | 'kids' | 'both'. Empty or unclear = adults, as before this setting existed. */
function parseWho_(v) {
  const t = String(v == null ? '' : v);
  const kids = /ילד/.test(t), adults = /מבוגר/.test(t);
  return kids && adults ? 'both' : kids ? 'kids' : 'adults';
}

/** The WhatsApp group's invite link, or '' when the text isn't one. */
function parseWaGroup_(v) {
  const t = String(v == null ? '' : v).trim();
  return /^https:\/\/chat\.whatsapp\.com\/[\w-]+(?:\/[\w-]+)?\/?(?:\?[\w=&%.-]*)?$/.test(t) ? t : '';
}

/** For readSettings_: {who, adults, kids, waGroup}. */
function kidsSettings_(map) {
  const who = parseWho_(map[SET.WHO]);
  return { who: who, adults: who !== 'kids', kids: who !== 'adults', waGroup: parseWaGroup_(map[SET.WA_GROUP]) };
}

/** For gabbaiSaveSettings: checks d.who and d.waGroup and returns the cells to write. Left out = unchanged. */
function kidsSettingsToSave_(d) {
  const v = {};
  if (d.who !== undefined) {
    if (!Object.prototype.hasOwnProperty.call(WHO_LABELS, d.who)) throw new Error('יש לבחור מי נרשם');
    v[SET.WHO] = WHO_LABELS[d.who];
  }
  if (d.waGroup !== undefined) {
    const link = parseWaGroup_(d.waGroup);
    if (String(d.waGroup || '').trim() && !link) throw new Error('הקישור לקבוצת הוואטסאפ אינו תקין. הוא מתחיל ב-https://chat.whatsapp.com/');
    v[SET.WA_GROUP] = link;
  }
  return v;
}

// ---- The tabs ----
/** Where children register: makes the children's tabs if they're missing. Called by setup, the settings screen and the menu. */
function ensureKidsSheets_(ss, s) {
  if (!s.kids) return;
  const kids = ensureSheet_(ss, SH.KIDS, KIDS_HDR);
  kids.getRange('E:F').setNumberFormat('@');                   // phones as text
  kids.getRange('H:H').setNumberFormat('dd/mm/yyyy');
  const att = ensureSheet_(ss, SH.KIDS_ATT, KIDS_ATT_HDR);
  att.getRange('A:A').setNumberFormat('dd/mm/yyyy');
  att.getRange('F:F').setNumberFormat('dd/mm/yyyy hh:mm');
  const pend = ensureSheet_(ss, SH.KIDS_PENDING, KIDS_PEND_HDR);
  pend.getRange('B:B').setNumberFormat('dd/mm/yyyy hh:mm');
  pend.getRange('C:C').setNumberFormat('dd/mm/yyyy');
}

/** setup(): the choice list in the "מי נרשם" cell. */
function whoChoices_(st) {
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(Object.values(WHO_LABELS), true).setAllowInvalid(false).build();
  st.getRange(SET_ROWS.findIndex(r => r[0] === SET.WHO) + 2, 2).setDataValidation(rule);
}

// ---- Arranging the list ----
/** The highest child number so far + 1. IDs are never reused, even after a row is deleted by hand (like createPerson_). */
function nextKidNumber_(rows) {
  const max = rows.reduce((m, r) => Math.max(m, Number(String(r[KQ.ID]).replace(/\D/g, '')) || 0), 0);
  return Math.max(max + 1, Number(PropertiesService.getDocumentProperties().getProperty('NEXT_KID') || 0));
}
function kidId_(n) { return 'C' + String(n).padStart(3, '0'); }

/** Is there a real name in the cell? Lists use "?" or "." for an unknown one. */
function hasName_(v) { return /[a-zא-ת]/i.test(String(v)); }

/**
 * After a list was pasted into columns 2–4 of ילדים: tidies spaces, gives every child an ID and a date, and finds
 * rows that are the same child (surname + child + parent). Of such rows the ones in use (linked phone, note,
 * attendance …) stay, or the first when none is; the others are deleted only when removeDuplicates is true.
 * A row without a child's name is left as it is. Rows are changed in place, so the organizer's own columns stay with them.
 * Returns {total, added, duplicates, removed, inUse, noChild, noParent, noLast}.
 */
function arrangeKids_(ss, removeDuplicates) {
  const sh = sheet_(ss, SH.KIDS), n = sh.getLastRow() - 1;
  const res = { total: 0, added: 0, duplicates: 0, removed: 0, inUse: 0, noChild: 0, noParent: 0, noLast: 0 };
  if (n < 1) return res;
  const rows = sh.getRange(2, 1, n, KIDS_HDR.length).getValues();
  const used = usedKidIds_(ss);
  const groups = {};
  rows.forEach((r, i) => {
    [KQ.LAST, KQ.FIRST, KQ.PARENT].forEach(c => { r[c] = String(r[c]).replace(/\s+/g, ' ').trim(); });
    if (!hasName_(r[KQ.FIRST])) { if (r[KQ.LAST] || r[KQ.FIRST] || r[KQ.PARENT]) res.noChild++; return; }
    const key = [r[KQ.LAST], r[KQ.FIRST], r[KQ.PARENT]].map(norm_).join('|');
    (groups[key] = groups[key] || []).push(i);
  });
  const drop = new Set();
  Object.values(groups).filter(g => g.length > 1).forEach(g => {
    const inUse = g.filter(i => used.has(String(rows[i][KQ.ID]).trim()) ||
      [KQ.PHONES, KQ.NOT_MINE, KQ.STATUS, KQ.NOTES].some(c => String(rows[i][c]).trim()));
    const keep = inUse.length ? inUse : [g.find(i => String(rows[i][KQ.ID]).trim()) || g[0]];
    res.inUse += keep.length - 1;
    g.forEach(i => { if (keep.indexOf(i) < 0) drop.add(i); });
  });
  res.duplicates = drop.size;

  let next = nextKidNumber_(rows);
  rows.forEach((r, i) => {
    if (!hasName_(r[KQ.FIRST]) || (drop.has(i) && removeDuplicates)) return;
    res.total++;
    if (!hasName_(r[KQ.PARENT])) res.noParent++;
    if (!hasName_(r[KQ.LAST])) res.noLast++;
    if (drop.has(i) || String(r[KQ.ID]).trim()) return;
    r[KQ.ID] = kidId_(next++);
    if (!r[KQ.ADDED]) r[KQ.ADDED] = new Date();
    res.added++;
  });
  PropertiesService.getDocumentProperties().setProperty('NEXT_KID', String(next));
  sh.getRange(2, 1, n, KIDS_HDR.length).setValues(rows);
  if (removeDuplicates) {
    Array.from(drop).sort((a, b) => b - a).forEach(i => sh.deleteRow(i + 2));       // from the bottom up
    res.removed = drop.size;
  }
  cacheClear_();
  return res;
}

/** The IDs of children with attendance, recorded or waiting for approval. */
function usedKidIds_(ss) {
  const ids = new Set();
  [[SH.KIDS_ATT, 2], [SH.KIDS_PENDING, 4]].forEach(x => {
    const sh = sheet_(ss, x[0]), n = sh ? sh.getLastRow() - 1 : 0;
    if (n > 0) sh.getRange(2, x[1], n, 1).getValues().forEach(r => { if (String(r[0]).trim()) ids.add(String(r[0]).trim()); });
  });
  return ids;
}

/** Menu: סידור רשימת הילדים. */
function menuArrangeKids() {
  const ui = SpreadsheetApp.getUi(), ss = SpreadsheetApp.getActive();
  const title = 'סידור רשימת הילדים';
  const s = readSettings_(ss, ss.getSpreadsheetTimeZone());
  if (!s.kids) return ui.alert(title, 'רישום ילדים כבוי. להפעלה: גיליון הגדרות ← "' + SET.WHO + '".', ui.ButtonSet.OK);
  ensureKidsSheets_(ss, s);
  let r = withLock_(() => arrangeKids_(ss, false));
  const added = r.added;
  if (r.duplicates) {
    const go = ui.alert(title, 'נמצאו ' + r.duplicates + ' שורות כפולות: אותו שם משפחה, שם ילד ושם הורה. למחוק אותן?', ui.ButtonSet.YES_NO);
    if (go === ui.Button.YES) r = withLock_(() => arrangeKids_(ss, true));
  }
  const lines = ['ילדים ברשימה: ' + r.total + ' (נוספו עכשיו: ' + (added + (r.removed ? r.added : 0)) + ')'];
  if (r.removed) lines.push('שורות כפולות שנמחקו: ' + r.removed);
  else if (r.duplicates) lines.push('שורות כפולות שנשארו, בלי מזהה חדש: ' + r.duplicates);
  if (r.inUse) lines.push('שורות כפולות שכבר בשימוש ולכן לא נמחקו: ' + r.inUse);
  if (r.noChild) lines.push('שורות בלי שם ילד, שלא יוצגו בדף: ' + r.noChild);
  if (r.noParent) lines.push('ילדים בלי שם הורה: ' + r.noParent);
  if (r.noLast) lines.push('ילדים בלי שם משפחה: ' + r.noLast);
  if (!r.total) lines.push('להתחלה: מדביקים בגיליון "' + SH.KIDS + '" שם משפחה, שם הילד ושם ההורה (עמודות B עד D), ומריצים שוב.');
  ui.alert(title, lines.join('\n'), ui.ButtonSet.OK);
}
