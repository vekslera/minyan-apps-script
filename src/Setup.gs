/****************************************************************************************
 * מעקב נוכחות  ·  Minyan attendance tracker  (Google Sheets + Apps Script)
 *
 * FILES (all share one global scope; the order of files in the editor does not matter)
 *   Setup.gs           menu, first-time setup, the הוראות (help) sheet
 *   Config.gs          sheet names, column layouts, settings labels, matching thresholds
 *   Kiosk.gs           the registration web page's server side (doGet + kiosk* functions)
 *   Gabbai.gs          the gabbai tools web page's server side (gabbai* functions, need a gabbai session)
 *   Admin.gs           WhatsApp import and review dialogs (admin* functions), registration-link dialog
 *   Auth.gs            gabbai code, login sessions, lockout after wrong codes, changing the code
 *   Shabbat.gs         closing on Shabbat and Yom Tov: candle lighting and nightfall, calculated
 *   Location.gs        location check for self-registration (coordinates are never stored)
 *   Matching.gs        who-is-this logic: phone first, then fuzzy Hebrew name matching
 *   Names.gs           first-name list and nicknames (מנדי = מנחם מענדל …)
 *   Data.gs            reading/writing the People, Attendance and Review sheets
 *   WhatsApp.gs        parser for pasted WhatsApp lists
 *   HebrewCalendar.gs  Hebrew calendar arithmetic, gematria, Hebrew-date parsing
 *   HebrewColumn.gs    the Hebrew-date column of the attendance sheet
 *   Reports.gs         weekly and final reports, lottery draw
 *   PersonDays.gs      one person's attendance calendar on the gabbai tools page
 *   Children.gs        who registers (adults / children), the children's tabs and list
 *   Duplicates.gs      finding and merging duplicate people
 *   Utils.gs           dates, settings, keys, small helpers
 *   Secrets.gs         optional, older installs only (page address, link key). Not in git; see Secrets.gs.example.
 *   KioskPage.html, GabbaiPage.html, AdminPage.html, LinkDialog.html, ReportTextDialog.html, BadLinkPage.html   the pages
 *   styles/tools.html  styles shared by the import/review screens; the scripts folder  the browser code
 *   (Apps Script needs every file name unique across .gs and .html, hence the suffixes.)
 *
 * This folder (src/) is the whole Apps Script project ("rootDir": "src" in .clasp.json).
 * INSTALL — see README.md (manual copy into the editor, or `clasp push`); updating: deploy/.
 ****************************************************************************************/

// ======================================================================================
//  MENU & SETUP
//  The פעילות menu, first-time setup() and the help sheet.
// ======================================================================================

function onOpen() {
  // A Sheet that was never set up (e.g. just copied from the template): point to the first step.
  try { const ss = SpreadsheetApp.getActive(); if (!ss.getSheetByName(SH.SETTINGS)) ss.toast('להתחלה: תפריט פעילות ← הגדרה ראשונית', 'ברוכים הבאים', 30); } catch (e) {}
  // A switched-off tool (threshold 0) stays in the menu, marked "(כבוי)"; choosing it explains how to switch it on.
  let lotteryOn = true, rebbeOn = true, kidsOn = false, adultsOn = true;
  try { const ss = SpreadsheetApp.getActive(), s = readSettings_(ss, ss.getSpreadsheetTimeZone()); adultsOn = s.adults; lotteryOn = adultsOn && s.threshold > 0; rebbeOn = adultsOn && s.rebbe > 0; kidsOn = s.kids; } catch (e) {}
  const menu = SpreadsheetApp.getUi().createMenu('פעילות')
    .addItem('קישור לדף הרישום', 'menuKioskLink')
    .addItem('כתובת דף הרישום (הדבקה)', 'menuWebUrl')
    .addItem('רישומים לבדיקה', 'menuReview')
    .addItem('ייבוא רשימה מוואטסאפ', 'menuImport')
    .addSeparator()
    .addItem(adultsOn ? 'דוח שבועי' : 'דוח שבועי (כבוי)', 'menuWeekly')
    .addItem(adultsOn ? 'דוח סופי לתקופה' : 'דוח סופי לתקופה (כבוי)', 'menuFinal')
    .addItem(rebbeOn ? 'דוח לרבי' : 'דוח לרבי (כבוי)', 'menuRebbe')
    .addItem(lotteryOn ? 'הגרלה' : 'הגרלה (כבוי)', 'menuDraw')
    .addSeparator()
    .addItem('איתור כפילויות', 'menuFindDuplicates')
    .addItem('מיזוג הכפילויות המסומנות', 'menuMerge');
  if (kidsOn) menu.addItem('סידור רשימת הילדים', 'menuArrangeKids');       // Children.gs
  menu
    .addSeparator()
    .addItem('שינוי קוד גבאי', 'menuChangePin')
    .addItem('הגדרה ראשונית', 'setup')
    .addItem('שליחת התראת בדיקה למפתח', 'menuTestAlert')      // Notify.gs
    .addToUi();
}

/** Simple trigger: a manual edit of the people or settings sheet clears the cached copy. */
function onEdit(e) {
  try {
    const name = e && e.range ? e.range.getSheet().getName() : '';
    if (name === SH.PEOPLE || name === SH.SETTINGS || name === SH.KIDS) cacheClear_();
    if (name === SH.SETTINGS) { try { onOpen(); } catch (err) {} }        // menu labels follow the thresholds
    if (name === SH.SETTINGS) guardAccount_(e);                            // Account.gs: the account row is read-only
  } catch (err) {}
}

function setup() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const owner = secret_('ownerAccount');
  let me = '';
  try { me = Session.getEffectiveUser().getEmail(); } catch (e) {}
  if (owner && me && owner.toLowerCase() !== me.toLowerCase()) {
    const go = ui.alert('חשבון Google שונה',
      'הסקריפט רץ בחשבון ' + me + ', אבל בקובץ Secrets.gs רשום ' + owner + '.\nלהמשיך בכל זאת?', ui.ButtonSet.YES_NO);
    if (go !== ui.Button.YES) return;
  }
  try { ss.setSpreadsheetTimeZone('Asia/Jerusalem'); } catch (e) {}
  try { ss.setSpreadsheetLocale('iw_IL'); } catch (e) {}
  const tz = ss.getSpreadsheetTimeZone();

  const copied = forgetIfCopied_(ss);

  writeHelp_(ensureSheet_(ss, SH.HELP, null));

  const st = ensureSheet_(ss, SH.SETTINGS, null);
  const moved = migrateSettings_(st, tz);
  whoChoices_(st);                                             // Children.gs
  recordAccount_(ss);                                          // Account.gs

  const people = ensureSheet_(ss, SH.PEOPLE, PEOPLE_HDR);
  people.getRange('D:D').setNumberFormat('@');
  people.getRange('F:F').setNumberFormat('dd/mm/yyyy');

  const att = ensureSheet_(ss, SH.ATT, ATT_HDR);
  att.getRange('A:A').setNumberFormat('dd/mm/yyyy');
  att.getRange('F:F').setNumberFormat('dd/mm/yyyy hh:mm');
  { const h = fillAttHebrew_(att, tz); if (h) moved.push(h); }  // HebrewColumn.gs

  const pend = ensureSheet_(ss, SH.PENDING, PEND_HDR);
  pend.getRange('B:B').setNumberFormat('dd/mm/yyyy hh:mm');
  pend.getRange('C:C').setNumberFormat('dd/mm/yyyy');
  pend.getRange('H:H').setNumberFormat('@');

  ensureSheet_(ss, SH.DUPS, DUPS_HDR);

  kioskKey_(); adminToken_();
  { const n = installDailyCheck_(); if (n) moved.push(n); }   // Notify.gs
  cacheClear_();
  ensureKidsSheets_(ss, readSettings_(ss, tz));                // Children.gs

  // Remove the empty default sheet ("Sheet1" / "גיליון1").
  const ours = new Set(Object.values(SH));
  ss.getSheets().forEach(s => {
    if (!ours.has(s.getName()) && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  ss.getSheetByName(SH.HELP).activate();
  onOpen();

  if (copied) moved.unshift('זהו עותק של גיליון אחר: נוצרו לו קישור וקוד גבאי משלו.');
  ui.alert('ההגדרה הושלמה',
    (moved.length ? 'עודכן:\n• ' + moved.join('\n• ') + '\n\n' : '') +
    'קוד הגבאי והקישור לדף הרישום: תפריט פעילות ← קישור לדף הרישום. שינוי הקוד: פעילות ← שינוי קוד גבאי.\n\n' +
    (kioskLink_(readSettings_(ss, tz)) ? '' :
    'השלב הבא — פרסום דף הרישום:\n\n' +
    '1. תוספים (Extensions) ← Apps Script ← פריסה (Deploy) ← פריסה חדשה (New deployment) ← סוג: אפליקציית אינטרנט (Web app).\n' +
    '2. הפעלה בתור (Execute as): אני (Me).  גישה (Who has access): כל אחד (Anyone).\n' +
    '3. לחצו "פריסה" (Deploy) ואשרו את ההרשאות. העתיקו את כתובת אפליקציית האינטרנט (Web app URL).\n' +
    '4. כאן: תפריט פעילות ← כתובת דף הרישום (הדבקה) ← הדביקו את הכתובת.'),
    ui.ButtonSet.OK);
}

/**
 * Copying the Sheet (File → Make a copy, e.g. from the template) may copy the script's hidden values too.
 * A copy must not share the original's page key, gabbai code, admin token, page address or shul point:
 * when the Sheet's ID differs from the one recorded, they are all dropped, and setup() makes new ones.
 * Returns true when this is such a copy.
 */
function forgetIfCopied_(ss) {
  const props = PropertiesService.getDocumentProperties();
  const home = props.getProperty('SHEET_ID'), id = ss.getId();
  const copied = !!home && home !== id;
  if (copied) { props.deleteAllProperties(); gabbaiPin_.v = undefined; shulArea_.v = undefined; }
  props.setProperty('SHEET_ID', id);
  return copied;
}

/**
 * Puts the הגדרות sheet in the current layout (SET_ROWS order), keeping every value and note already
 * there, and moves settings from older versions:
 *  - the gabbai code → script properties (from Secrets.gs gabbaiPin or the old "קוד גבאי" row; a new
 *    installation gets a random 6-digit code);
 *  - the shul's location → the sheet (from the gabbai's measurement in script properties, or Secrets.gs);
 *  - the lottery threshold → the sheet (from Secrets.gs lotteryThreshold);
 *  - the old "כתובת דף הרישום" row is dropped: the address comes from Secrets.gs deploymentId, or is
 *    pasted (פעילות → כתובת דף הרישום (הדבקה)).
 * Safe to run again. Returns what it changed, in Hebrew, for the closing message.
 */
function migrateSettings_(st, tz) {
  const moved = [];
  const props = PropertiesService.getDocumentProperties();
  const lastA = Math.max(st.getLastRow(), 1);
  const old = {};
  const extra = [];
  st.getRange(1, 1, lastA, 3).getValues().forEach((r, i) => {
    const k = settingLabel_(r[0]);                                  // Wording.gs: also the old labels
    if (!k || i === 0) return;
    old[k] = { b: r[1], c: r[2] };
    if (!SET_ROWS.some(x => x[0] === k) && k !== OLD_SET.PIN && k !== OLD_SET.URL) extra.push([k, r[1], r[2]]);
  });
  const fresh = !Object.keys(old).length;

  // The gabbai code → out of sight.
  if (!gabbaiPin_()) {
    const fromOld = secret_('gabbaiPin') || String(old[OLD_SET.PIN] ? old[OLD_SET.PIN].b : '').trim();
    const pin = fromOld || newPin_();
    props.setProperty('GABBAI_PIN', pin);
    gabbaiPin_.v = pin;
    moved.push(fromOld ? 'קוד הגבאי הועבר למקום מוסתר (לא בגיליון). הקוד עצמו לא השתנה.'
                       : 'קוד הגבאי הראשוני: ' + pin + ' — לשינוי: פעילות ← שינוי קוד גבאי.');
  }
  // An older Secrets.gs with the page address and/or the link key: copy them to hidden storage, so Secrets.gs
  // can be removed without changing the link (and the printed QR codes). Repeated on every run while they're there.
  const sUrl = webAppUrlFromSecrets_(), sKey = secret_('kioskKey');
  if (sUrl) props.setProperty('WEB_URL', sUrl);
  if (sKey) props.setProperty('KIOSK_KEY', sKey);
  if (sUrl || sKey) moved.push('הקישור לדף הרישום (' + [sUrl ? 'הכתובת' : '', sKey ? 'המפתח' : ''].filter(Boolean).join(' ו') +
    ') נשמר גם במקום מוסתר בגיליון. מעכשיו אפשר להסיר את Secrets.gs — הקישור וקודי ה-QR לא ישתנו.');
  if (old[OLD_SET.URL]) {
    const was = parseWebUrl_(old[OLD_SET.URL].b);
    if (was && !secret_('deploymentId')) props.setProperty('WEB_URL', was);
    moved.push('השורה "' + OLD_SET.URL + '" הוסרה מהגיליון (הכתובת נשמרת במקום מוסתר).');
  }

  const value = {}, note = {};
  const today = todayKey_(tz);
  const defaults = {};
  defaults[SET.NAME] = NEW_NAME; defaults[SET.START] = keyToDate_(today, tz); defaults[SET.END] = keyToDate_(addDays_(today, 29), tz);
  defaults[SET.PCT] = 75; defaults[SET.REBBE] = 25; defaults[SET.DAYS] = fmtDays_(DEFAULT_DAYS); defaults[SET.FROM] = 5; defaults[SET.TO] = 11;
  defaults[SET.GNAME] = ''; defaults[SET.GPHONE] = ''; defaults[SET.ACCOUNT] = ''; defaults[SET.PRIZE] = '';
  defaults[SET.WHO] = WHO_LABELS.adults; defaults[SET.WA_GROUP] = '';
  defaults[SET.LAT] = ''; defaults[SET.LNG] = ''; defaults[SET.RADIUS] = SHUL_SET.NEW_RADIUS; defaults[SET.TOL] = '';
  SET_ROWS.forEach(r => { value[r[0]] = old[r[0]] ? old[r[0]].b : defaults[r[0]]; note[r[0]] = old[r[0]] && String(old[r[0]].c) ? old[r[0]].c : r[1]; });
  if (/שעה עגולה/.test(String(note[SET.FROM]))) note[SET.FROM] = SET_ROWS.find(r => r[0] === SET.FROM)[1];   // older wording
  [SET.PCT, SET.REBBE].forEach(l => { if (!/כבוי/.test(String(note[l]))) note[l] = SET_ROWS.find(r => r[0] === l)[1]; });   // mention "0 = off"
  [SET.PCT, SET.REBBE, SET.DAYS].forEach(l => { note[l] = newWording_(note[l]); });             // Wording.gs
  value[SET.WHO] = WHO_LABELS[parseWho_(value[SET.WHO])];                                      // one of the cell's choices
  if (!/מוצאי שבת/.test(String(note[SET.DAYS]))) note[SET.DAYS] = SET_ROWS.find(r => r[0] === SET.DAYS)[1];                        // mention Motzaei Shabbat
  // Hours as text ("8:30"): a number stays as it is, a time typed into the cell becomes "H:MM".
  [SET.FROM, SET.TO].forEach(l => { const h = parseHour_(value[l], null, tz); if (h != null) value[l] = fmtHour_(h); });

  // The shul's location → the sheet.
  if (!old[SET.LAT]) {
    const a = oldShulArea_();
    if (a) {
      value[SET.LAT] = a.lat; value[SET.LNG] = a.lng; value[SET.RADIUS] = a.radius;
      if (a.note) note[SET.LAT] = a.note;
      moved.push('מיקום בית הכנסת והרדיוס (' + a.radius + ' מ׳) הועברו לגיליון.');
    }
    props.deleteProperty('SHUL_AREA');
  }
  // The lottery threshold → the sheet, once (afterwards the gabbai's value in the sheet is the only one).
  const thr = props.getProperty('SETTINGS_MOVED') ? 0 : secretPercent_('lotteryThreshold');
  if (thr && Number(value[SET.PCT]) !== thr) {
    value[SET.PCT] = thr;
    moved.push('אחוז הנוכחות להגרלה (' + thr + '%) הועבר מ-Secrets.gs לגיליון.');
  }

  props.setProperty('SETTINGS_MOVED', '1');
  const rows = [['הגדרה', 'ערך', 'הסבר']].concat(SET_ROWS.map(r => [r[0], value[r[0]], note[r[0]]])).concat(extra);
  st.getRange(1, 1, lastA, 3).clearContent();
  st.getRange(1, 1, rows.length, 3).setValues(rows);
  const row = label => SET_ROWS.findIndex(r => r[0] === label) + 2;
  st.getRange(row(SET.START), 2, 2, 1).setNumberFormat('dd/mm/yyyy');
  st.getRange(row(SET.FROM), 2, 2, 1).setNumberFormat('@');
  st.getRange(row(SET.LAT), 2, 2, 1).setNumberFormat('0.0000000');
  st.getRange(row(SET.RADIUS), 2, 2, 1).setNumberFormat('0');
  const e1 = String(st.getRange('E1').getValue());
  if (e1 && newWording_(e1) !== e1) st.getRange('E1').setValue(newWording_(e1));
  if (!e1) {
    st.getRange('E1').setValue('ימים ללא פעילות (תאריך אחד בכל תא)');
    st.getRange('E2:E').setNumberFormat('dd/mm/yyyy');
  }
  st.getRange('A1:E1').setFontWeight('bold').setBackground(HDR_BG);
  if (fresh) { st.setColumnWidth(1, 230); st.setColumnWidth(2, 260); st.setColumnWidth(3, 420); st.setColumnWidth(5, 220); }
  return moved;
}

function writeHelp_(sh) {
  sh.clear();
  const lines = [
    ['מעקב נוכחות — הוראות שימוש'],
    [''],
    ['רישום יומי'],
    ['כל מתפלל סורק בבית הכנסת את קוד ה-QR (או פותח את הדף השמור בטלפון), מקיש מספר טלפון או שם משפחה ולוחץ "רישום נוכחות". בפעם הראשונה ממלאים גם שם. בטלפון המספר נשמר לפעם הבאה.'],
    ['מספר הטלפון הוא המזהה העיקרי. שדה החובה היחיד הוא שם משפחה. בזמן ההקלדה הדף מציע שמות שכבר רשומים.'],
    ['רישום עצמי — רק מטלפון נייד או מטאבלט, ומתוך בית הכנסת (בדיקת מיקום). מי שנמצא מחוץ לבית הכנסת יכול לנסות שוב או לשלוח לאישור הגבאי. מי שהמיקום אצלו כבוי יכול לשלוח לאישור הגבאי (הכפתור הראשי), או להפעיל מיקום ולנסות שוב — עם הסבר מותאם לטלפון שלו. במחשב — רק במצב גבאי.'],
    ['בשבת ובחג הכול סגור: דף הרישום, מצב גבאי וכלי הגבאי נסגרים בערב שבת ובערב חג בהדלקת נרות ונפתחים בצאת השבת או החג. ימים טובים (לא חול המועד) אינם נספרים כימי פעילות, ואין צורך לסמן אותם. השעות מחושבות אוטומטית לפי מיקום בית הכנסת (ללא מיקום: ירושלים), לפי מנהג חב"ד. אם מוצאי שבת מסומן בימי הפעילות, הרישום פתוח מצאת השבת עד חצות, בלי קשר לשעות הרישום הרגילות.'],
    ['בטאבלט של בית הכנסת: מוסיפים לסוף הקישור ‎&device=kiosk‎ — כך הוא מזוהה תמיד כטאבלט בית הכנסת ולא כטלפון פרטי.'],
    ['אפשר טלפון נייד או קווי ישראלי (05X, 07X, 02/03/04/08/09) ומספר אמריקאי (‎+1‎). אפשר להקליד עם מקפים, רווחים או קידומת בינלאומית.'],
    ['הרישום פתוח מתחילת התקופה ועד סופה (לפי ההגדרות), ונסגר אחרי היום האחרון. במצב גבאי אפשר עדיין להשלים ימים מתוך התקופה. לפתיחה מחדש קובעים תאריך סוף חדש בכלי הגבאי ← הגדרות.'],
    [''],
    ['מצב גבאי'],
    ['בתחתית דף הרישום: "מצב גבאי" + קוד הגבאי. מאפשר לרשום אחרים, גם לתאריכים קודמים ומחוץ לשעות הרישום.'],
    ['הקוד: לפחות 6 תווים. הוא שמור במקום מוסתר (לא בגיליון); בעל הגיליון רואה אותו בתפריט פעילות ← קישור לדף הרישום. אפשר להחליף אותו (בכלי הגבאי, או כאן: פעילות ← שינוי קוד גבאי). 3 קודים שגויים נועלים את הכניסה לדקה. "יציאה" מנתקת; אחרי 30 דקות ללא שימוש הניתוק אוטומטי.'],
    ['כלי גבאי בדפדפן ובטלפון: במצב גבאי לוחצים "כלי גבאי". שם: רישומים לבדיקה, ייבוא מוואטסאפ, דוחות עם טקסט לוואטסאפ, הגרלה, נוכחות לפי אדם, כפילויות, קישור ו-QR, מיקום בית הכנסת, הגדרות (שם, ימי הפעילות, שעות רישום, תקופה, אחוזים, פרטי הגבאי, פרס ההגרלה, ימים ללא פעילות), שינוי קוד. אותם כלים גם בתפריט "פעילות" כאן.'],
    ['נוכחות לפי אדם (בכלי הגבאי): מחפשים שם ורואים לוח חודשי של ימי הנוכחות בתקופה. לחיצה על יום פעילות שעבר מוסיפה או מסירה נוכחות, ואז "שמירה".'],
    ['מי נרשם (בהגדרות): מבוגרים, ילדים, או מבוגרים וילדים. כשנרשמים ילדים נוספים הגיליונות "ילדים", "נוכחות ילדים" ו"ילדים לבדיקה", נפרדים מאלה של המבוגרים. אחרי שינוי ישירות בגיליון הגדרות מריצים שוב: פעילות ← הגדרה ראשונית.'],
    ['רשימת ילדים קיימת: מדביקים בגיליון "ילדים" שם משפחה, שם הילד ושם ההורה (עמודות B עד D), ואז פעילות ← סידור רשימת הילדים. כל ילד מקבל מזהה, ושורות כפולות נמחקות רק אחרי אישור. את עמודת המזהה לא ממלאים ולא משנים.'],
    ['רישום ילדים על ידי ההורים: ההורה מקיש טלפון (בפעם הראשונה גם שם), רואה את הילדים שלו, מסמן מי הגיע ולוחץ "רישום". ילד שחסר מוסיפים ב"הוספת ילד". "לא שלי" מסיר את הילד מהטלפון הזה בלבד; "גדול מדי" מפסיק להציג אותו לכולם (לביטול: מוחקים את הסטטוס בגיליון "ילדים"). ילד שנרשם על ידי שני הורים נספר פעם אחת. עם קישור לקבוצת וואטסאפ בהגדרות מופיע אחרי הרישום כפתור הצטרפות.'],
    ['רישום ילדים על ידי המארגנים: במצב גבאי בדף הרישום מקלידים חלק משם הילד, המשפחה או ההורה ומקישים על הילד. "ביטול" (בשתי הקשות) מוחק את הרישום של אותו יום. ילד שאינו ברשימה מוסיפים ב"ילד חדש"; שם ההורה אינו חובה. אפשר גם לתאריכים קודמים.'],
    ['ילדים שנשלחו לאישור מחוץ לבית הכנסת: כלי גבאי ← ילדים לאישור. מאשרים או דוחים כל ילד, או "אישור הכול". כשנרשמים ילדים בלבד, הדוחות, ההגרלה ושאר הכלים של המבוגרים מסומנים "כבוי".'],
    ['תיקון פרטי ילד: כלי גבאי ← עריכת ילד. אפשר לשנות את השמות, את שם ההורה ואת הטלפונים המקושרים, לבטל סימון "לא שלי", ולסמן או לבטל "גדול מדי". השינויים נשמרים רק בלחיצה על "שמירה".'],
    ['חשבון Google של הפעילות: נרשם אוטומטית בגיליון הגדרות בהגדרה ראשונית, ואינו לעריכה.'],
    ['תקלות: תקלה בדף או בכלי הגבאי נשלחת מיד כהתראה למפתח (בדיקה: פעילות ← שליחת התראת בדיקה למפתח), ופעם ביום נבדק שהכול תקין (למשל שיש רישומים ושהתקופה לא הסתיימה). בהתראה אין שמות, טלפונים או מיקומים.'],
    ['דף QR להדפסה: כלי הגבאי ← קישור ו-QR ← "דף QR להדפסה (PDF)". דף A4 עם שם הפעילות, ההגרלה (הפרס והאחוז), הדוח לרבי, תאריכי הרישום בעברית, קוד QR, הוראות רישום, ולמי לפנות: הגבאי (שם וטלפון) והמפתח. הפרס, האחוזים והתאריכים — בכלי הגבאי ← הגדרות. מורידים כ-PDF ומדפיסים, או משתפים.'],
    ['מיקום בית הכנסת (בכלי הגבאי): עומדים באמצע האולם עם טלפון, "מדידה", ואז "קביעה כמיקום בית הכנסת". שם גם קובעים את הרדיוס (מומלץ 40–60 מ׳) ואת סטיית ה-GPS המותרת, ובודקים מרחק. הכול נשמר בגיליון "הגדרות".'],
    ['במצב גבאי יש כפתור "בדיקת מיקום": מראה את המרחק מבית הכנסת ואת דיוק המיקום. שימושי כדי לבדוק שהרדיוס מתאים.'],
    [''],
    ['רישומים לבדיקה'],
    ['כשהמערכת לא בטוחה מי נרשם (איות דומה, כמה אנשים באותו שם, טלפון של מישהו אחר) — הרישום ממתין לאישור.'],
    ['תפריט פעילות ← רישומים לבדיקה. לכל שם בוחרים את האדם הנכון, מאשרים את הטלפון או מוסיפים טלפון, ושומרים.'],
    [''],
    ['ייבוא מוואטסאפ'],
    ['מעתיקים מהוואטסאפ את ההודעות עם הרשימות. תפריט פעילות ← ייבוא רשימה מוואטסאפ ← מדביקים ← "ניתוח הטקסט".'],
    ['בודקים שהתאריכים נכונים, ממשיכים לבדיקה, ושם מאשרים כל שם ומוסיפים טלפון למי שחסר.'],
    [''],
    ['דוחות והגרלה'],
    ['דוח שבועי: נוכחות כל אחד ב-7 הימים האחרונים, וגם טקסט מוכן להדבקה בוואטסאפ.'],
    ['דוח סופי: נוכחות לכל התקופה, וגם סיכום קצר להדבקה בוואטסאפ. משתתפים בהגרלה מי שהגיע ל-75% מימי הפעילות ומעלה (ניתן לשנות בהגדרות).'],
    ['דוח לרבי: רשימת השמות של מי שהגיע ל-25% מימי הפעילות ומעלה (ניתן לשנות בהגדרות), לפי שם משפחה, להדבקה בוואטסאפ. בכלי הגבאי או בתפריט פעילות ← דוח לרבי.'],
    ['אחוז 0 מכבה: אחוז 0 להגרלה = ללא הגרלה; אחוז 0 לדוח לרבי = ללא דוח. הכלי נשאר ברשימה ומסומן "כבוי".'],
    ['ימי הפעילות: הימים בשבוע שבהם יש פעילות (ברירת מחדל: ראשון עד שישי; אפשר להוסיף גם מוצאי שבת). רק בהם יש רישום והם נספרים באחוזים. משנים בכלי הגבאי ← הגדרות, או בגיליון הגדרות (למשל: א-ה). תאריכים מסוימים בלי פעילות (למשל חופשה) — באותו מסך, או בעמודה E בגיליון הגדרות.'],
    ['הגדרות: כל ההגדרות שהגבאי משנה (שם, ימי הפעילות, שעות, תקופה, אחוזים, מיקום) נמצאות בגיליון "הגדרות" ובכלי הגבאי ← הגדרות. אחרי עדכון גרסה מריצים פעם אחת: פעילות ← הגדרה ראשונית.'],
    [''],
    ['כפילויות'],
    ['אם אותו אדם נרשם פעמיים בשמות שונים: תפריט פעילות ← איתור כפילויות, מסמנים "למזג?" ← מיזוג הכפילויות המסומנות.'],
    [''],
    ['בגיליון "נוכחות" יש ליד כל רישום גם התאריך העברי (העמודה האחרונה). הוא נכתב אוטומטית.'],
    ['חשוב: לא לערוך ידנית את הגיליונות "נוכחות" ו"לבדיקה". מותר למחוק שורה שגויה בגיליון "נוכחות".'],
  ];
  sh.getRange(1, 1, lines.length, 1).setValues(lines).setWrap(true);
  sh.setColumnWidth(1, 820);
  sh.getRange('A1').setFontSize(16).setFontWeight('bold');
  // Section titles: a short line right after an empty one (computed, so adding lines never shifts the bold).
  lines.forEach((l, i) => {
    if (i > 1 && !lines[i - 1][0] && l[0] && l[0].length < 30) sh.getRange(i + 1, 1).setFontWeight('bold').setBackground(HDR_BG);
  });
}
