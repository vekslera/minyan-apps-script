// ======================================================================================
//  THE HEBREW DATE IN THE ATTENDANCE SHEET — the last column of נוכחות ("ח׳ חשוון תשפ״ז")
//  For people reading the sheet; the app itself always works with the date in column A.
//  New rows get it when they are written (record_, mergePeople_); setup() adds the column to an older sheet
//  and fills it for every row. Plain text, not a formula.
// ======================================================================================

/** A date (cell value or 'yyyy-mm-dd') → its Hebrew date, or '' when it isn't a date. */
function attHebrew_(v, tz) {
  const k = toKey_(v, tz);
  return k ? hebDateStr_(k) : '';
}

/** setup(): the column's heading, and the Hebrew date of every row. Returns a line for setup's message, or ''. */
function fillAttHebrew_(sh, tz) {
  const col = ATT_HDR.length, title = ATT_HDR[col - 1];
  const isNew = String(sh.getRange(1, col).getValue()).trim() !== title;
  if (isNew) sh.getRange(1, col).setValue(title).setFontWeight('bold').setBackground(HDR_BG);
  sh.setColumnWidth(col, 140);
  const n = sh.getLastRow() - 1;
  if (n < 1) return '';
  const dates = sh.getRange(2, 1, n, 1).getValues();
  sh.getRange(2, col, n, 1).setValues(dates.map(r => [attHebrew_(r[0], tz)]));
  return isNew ? 'נוספה עמודת "' + title + '" בגיליון נוכחות.' : '';
}
