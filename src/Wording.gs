// ======================================================================================
//  "פעילות" INSTEAD OF "מניין"
//  The interface says "activity", because not every copy is a minyan. Sheets set up by an older version still
//  have the old labels: they are read as the new ones, and setup() rewrites them. A name that someone gave
//  an activity (e.g. one that contains the old word) is a value, and is never changed.
// ======================================================================================

/** The name of a new copy, until someone changes it. */
const NEW_NAME = 'פעילות חדשה';

/** Labels of older versions in column A of הגדרות → the labels in SET (Config.gs). */
const RENAMED_LABELS = {
  'שם המניין': 'שם הפעילות',
  'ימי המניין': 'ימי הפעילות',
  'חשבון Google של המניין': 'חשבון Google של הפעילות',
};

/** The app's own phrases in a Sheet (explanations, the heading of column E, the lock's name), old → new. */
const RENAMED_PHRASES = [
  ['מימי המניין', 'מימי הפעילות'],
  ['שבהם יש מניין', 'שבהם יש פעילות'],
  ['מניין גם במוצאי שבת', 'פעילות גם במוצאי שבת'],
  ['ימים ללא מניין', 'ימים ללא פעילות'],
  ['חשבון Google של המניין', 'חשבון Google של הפעילות'],
];

/** A label as read from the sheet, in the current wording. */
function settingLabel_(cell) {
  const k = String(cell == null ? '' : cell).trim();
  return Object.prototype.hasOwnProperty.call(RENAMED_LABELS, k) ? RENAMED_LABELS[k] : k;
}

/** A text the app itself wrote, in the current wording. Anything else in it stays as it is. */
function newWording_(text) {
  return RENAMED_PHRASES.reduce((t, p) => t.split(p[0]).join(p[1]), String(text == null ? '' : text));
}
