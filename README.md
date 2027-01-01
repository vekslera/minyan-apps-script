# Minyan attendance tracker (מעקב נוכחות)

Built with Google Scripts · By **Alex Veksler** · [vekslera@gmail.com](mailto:vekslera@gmail.com) · +972-52-8353205

A Google Sheet plus Apps Script that tracks attendance at a daily minyan and runs a lottery for regular attendees.

- **Registration page.** A Hebrew page that people open on their own phone or tablet, by scanning a QR code at the shul (or on a shul tablet, if there is one). A person types a phone number (or a surname) and taps "רישום נוכחות".
  - **Location check.** Self-registration must come from the shul. Someone outside is told so, and can retry or send the registration for the gabbai's approval. Coordinates are never stored.
  - **Remembered number.** On a phone, a number that was entered once is remembered for next time.
  - **Computers.** A computer can be used only in gabbai mode.
- **Gabbai mode.** The gabbai can register others, also for earlier dates.
- **WhatsApp import.** Paste the attendance lists posted in the WhatsApp group. Each name is matched to a known person, allowing for typos, nicknames and swapped first/last names.
- **Review screen.** Uncertain matches wait here. The gabbai confirms the person and adds or confirms the phone number.
- **Reports.** A weekly report and a final report for the whole period, each with a text ready to paste into WhatsApp.
- **Lottery.** Only people at or above the threshold (75% by default) take part, and every draw is logged.

Everything the users see is in Hebrew. The code and this README are in English.

---

## Contents

1. [What you need](#1-what-you-need)
2. [Create the Sheet and its script project](#2-create-the-sheet-and-its-script-project)
3. [Upload the code](#3-upload-the-code): route A with clasp, or route B by copy-paste
4. [Run setup() and grant permissions](#4-run-setup-and-grant-permissions)
5. [Publish the registration page](#5-publish-the-registration-page-web-app)
6. [Fill in the settings](#6-fill-in-the-settings)
7. [Open the page and test it](#7-open-the-page-and-test-it)
8. [Daily use](#8-daily-use)
9. [Updating the code later](#9-updating-the-code-later)
10. [Troubleshooting](#10-troubleshooting)
11. [Files](#11-files) and [private settings](#12-private-settings-secretsgs)
12. [Local tests](#13-local-tests) and [performance notes](#14-performance-notes)
13. [More minyanim: the template and deploy-all](#15-more-minyanim-the-template-and-deploy-all) — a copy per minyan, a one-page Hebrew guide, updating them all
14. [Error alerts to the maintainer (email)](#16-error-alerts-to-the-maintainer-email)

Google's menus are shown here as **English / עברית**, because the labels depend on your Google language setting.

---

## 1. What you need

- **A Google account** to own the Sheet. A dedicated account for the minyan is a good idea (for example `minyan.yourshul@gmail.com`): the registration page runs under this account, and the gabbai can be given access to it.
- **A computer with a browser.** The installation is done on a computer, not on a phone.
- **For route A only:** [Node.js](https://nodejs.org) 22 or newer, and `clasp`, Google's command-line tool for Apps Script. Route B needs nothing besides the browser.

Sign in to Chrome with **only** the minyan account while installing, or use a separate Chrome profile for it. Apps Script misbehaves when several Google accounts are signed in at once ([§10](#10-troubleshooting)).

---

## 2. Create the Sheet and its script project

1. Go to <https://sheets.google.com> → **Blank spreadsheet / גיליון אלקטרוני ריק**.
2. Rename it (top left), e.g. `נוכחות`.
3. Menu **Extensions / תוספים → Apps Script**. A new tab opens with the script editor. This script is *bound* to the Sheet.
4. Rename the project (top left, "Untitled project / פרויקט ללא שם"), e.g. `minyan-attendance`.

Keep both tabs (Sheet and editor) open.

---

## 3. Upload the code

### Route A: with clasp (recommended for developers)

**One-time setup on your computer:**

```bash
npm install -g @google/clasp
clasp --version            # 3.x
clasp login                # opens a browser: choose the minyan account and allow
```

- Enable the Apps Script API for that account at <https://script.google.com/home/usersettings>: **Google Apps Script API → On**.
- `clasp login` stores its token in your home folder (`~/.clasprc.json`), outside this project. No password is ever stored in the project.

**Connect this folder to the project:**

1. In the script editor: **Project Settings / הגדרות הפרויקט** (⚙ in the side bar) → **IDs / מזהים → Script ID / מזהה סקריפט** → **Copy**.
2. In this folder:

   ```bash
   cp .clasp.json.example .clasp.json          # Windows: copy .clasp.json.example .clasp.json
   ```

   Paste the Script ID into `.clasp.json`. Keep the two extension lines as they are:

   ```json
   {
     "scriptId": "1AbC…your-script-id…",
     "rootDir": "src",
     "scriptExtensions": [".gs"],
     "htmlExtensions": [".html", ".js"]
   }
   ```

   **`"rootDir": "src"` is required:** the Apps Script project is the `src/` folder; the rest (docs, tests, deploy scripts) stays on your computer. **The extension lines are required too.** By default clasp uploads `.js` files as *server* code. These two lines make it upload the browser scripts in `scripts/` as HTML-type files instead ([§11](#11-files)). `deploy.ps1` / `deploy.sh` refuse to run without them.
   `.clasp.json` is git-ignored. No `Secrets.gs` is needed ([§12](#12-private-settings-secretsgs)).

**Push:**

```bash
clasp status      # lists what will be uploaded from src/: 26 .gs files, 8 .html files (two in styles/), 33 scripts/…/*.js files, appsscript.json
clasp push -f     # -f overwrites the project's manifest without asking
```

- **Push replaces the whole online project with `src/`.** The editor's default `Code.gs` disappears; that is expected.
- **Check the result.** Reload the editor tab: you should see the files listed in [§11](#11-files).

### Route B: copy-paste in the browser (no tools)

In the script editor (all the files are in the `src/` folder):

1. Click the default file **`Code.gs`** → ⋮ → **Rename / שינוי שם** → `Setup`. Replace its content with the content of `Setup.gs`.
2. For each of the other `.gs` files (`Account`, `Admin`, `Auth`, `Children`, `Config`, `Data`, `Duplicates`, `Gabbai`, `HebrewCalendar`, `HebrewColumn`, `KidsEdit`, `KidsOrganizer`, `KidsRegister`, `Kiosk`, `Location`, `Matching`, `Names`, `Notify`, `PersonDays`, `Poster`, `Reports`, `Shabbat`, `Utils`, `WhatsApp`, `Wording`): **Files / קבצים → + → Script / סקריפט**. Type the name **without `.gs`** and paste the content.
3. For each `.html` file: **+ → HTML**. Type the name **exactly**, without `.html`: `KioskPage`, `GabbaiPage`, `AdminPage`, `LinkDialog`, `ReportTextDialog`, `BadLinkPage`, then paste. Also `styles/tools` and `styles/kids` (from `styles/tools.html` and `styles/kids.html`, slash included).
4. For each file in the `scripts` folder: also **+ → HTML** (not Script). Type its path **without `.js`**, slashes included, e.g. `scripts/kiosk/main`. Paste the file's content as it is. All 30 files:
   `scripts/common/dom`, `scripts/common/clipboard`, `scripts/common/timing`, `scripts/common/report`,
   `scripts/kiosk/helpers`, `scripts/kiosk/deviceDetection`, `scripts/kiosk/hebrewDate`, `scripts/kiosk/lookup`, `scripts/kiosk/registration`, `scripts/kiosk/kids`, `scripts/kiosk/organizer`, `scripts/kiosk/gabbaiMode`, `scripts/kiosk/myPhone`, `scripts/kiosk/location`, `scripts/kiosk/main`,
   `scripts/admin/helpers`, `scripts/admin/import`, `scripts/admin/review`, `scripts/admin/main`,
   `scripts/gabbai/main`, `scripts/gabbai/reports`, `scripts/gabbai/draw`, `scripts/gabbai/duplicates`, `scripts/gabbai/person`, `scripts/gabbai/kidsPending`, `scripts/gabbai/kidsEdit`, `scripts/gabbai/link`, `scripts/gabbai/poster`, `scripts/gabbai/shul`, `scripts/gabbai/settings`, `scripts/gabbai/pin`,
   `scripts/dialogs/linkDialog`, `scripts/dialogs/reportText`.
5. No `Secrets` file is needed: the page address is pasted in **פעילות → כתובת דף הרישום (הדבקה)**, and everything else is configured in the הגדרות sheet and on the gabbai tools page.
6. The manifest: **Project Settings / הגדרות הפרויקט** (⚙) → tick **Show "appsscript.json" manifest file in editor**. Back in the editor, open `appsscript.json` and replace its content with the content of `src/appsscript.json`. It sets the time zone (Israel) and how the page is published.
7. Save (Ctrl+S).

**File names must be unique, ignoring the extension.** Apps Script treats `Admin.gs` and `Admin.html` as the same name, so the HTML files carry `Page`/`Dialog` suffixes.

---

## 4. Run setup() and grant permissions

1. In the editor, open the file **Setup**. The function list only shows the open file's functions.
2. In the toolbar, choose **`setup`** in the function drop-down, then click **▷ Run / הפעלה**.
3. First time only, Google asks for permissions:
   - **Review permissions / בדיקת הרשאות** → choose the minyan account.
   - "Google hasn't verified this app / Google לא אימתה את האפליקציה הזו" → **Advanced / מתקדם** → **Go to … (unsafe) / מעבר אל … (לא בטוח)**. This warning is normal for your own script.
   - If permissions are listed with checkboxes, tick all of them (**Select all / בחירת הכול**), then **Continue / המשך**.
4. **Switch to the Sheet tab.** setup() finishes with a popup, "ההגדרה הושלמה", that appears in the Sheet, not in the editor. Click **OK**. Until you do, the editor's log stays at "Execution started" and eventually times out after 6 minutes.

**Result:** the Sheet now has the tabs **הוראות · הגדרות · אנשים · נוכחות · לבדיקה · כפילויות**, and a **פעילות** menu appears in the menu bar. Reload the Sheet if you don't see the menu. Running `setup` again is safe: it never overwrites data, settings or the link key.

---

## 5. Publish the registration page (web app)

1. In the editor: **Deploy / פריסה → New deployment / פריסה חדשה**.
2. Click the ⚙ next to **Select type / בחירת סוג** → **Web app / אפליקציית אינטרנט**.
3. Set:
   - **Description:** e.g. `registration page`
   - **Execute as / הפעלה בתור:** **Me / אני (<your-account@gmail.com>)**
   - **Who has access / למי יש גישה:** **Anyone / כל אחד**. Not "Anyone with a Google account", because people's phones need not be signed in to Google.
4. **Deploy / פריסה** (authorize again if asked).
5. Copy two things from the result screen:
   - the **Deployment ID / מזהה פריסה** (starts with `AKfycb…`);
   - the **Web app URL**, which is `https://script.google.com/macros/s/<Deployment ID>/exec`.

Create a **new** deployment only this once. Later code updates go to the **same** deployment ([§9](#9-updating-the-code-later)); otherwise the address changes and the links (and the printed QR code) stop working.

Route A alternative: `clasp create-deployment -d "registration page"` prints the deployment ID.

**Without `Secrets.gs`** (route B, or a copy made from the template): **פעילות → כתובת דף הרישום (הדבקה)** → paste the Web app URL. It is kept in the script's properties, not in the sheet, and can be replaced the same way. (**קישור לדף הרישום** also asks for it while none is known.) The address Google itself reports for the script is never used: in a copy it opened a Drive error page.

---

## 6. Fill in the settings

Settings come in two kinds:

- **Set once, by whoever installs the project** → the page address, pasted in **פעילות → כתובת דף הרישום (הדבקה)** ([§5](#5-publish-the-registration-page-web-app)). (Older installs: `Secrets.gs`, below — now optional.)
- **Things the gabbai may change** → the **הגדרות** sheet, or more simply the gabbai tools page (**הגדרות** and **מיקום בית הכנסת**, [§8](#gabbai-tools-page)). The gabbai code is the exception: it is kept hidden, see [Gabbai code and login](#gabbai-code-and-login).

**`Secrets.gs`** (optional, older installs; see [§12](#12-private-settings-secretsgs)):

```js
const SECRETS = {
  ownerAccount: 'minyan.yourshul@gmail.com',
  deploymentId: 'AKfycb…',         // from step 5: the only source of the page address
  locationLog: false,              // reserved, not implemented yet
  kioskKey: '',                    // leave empty
};
```

Then upload it with `clasp push` (route B: just save the file).

**The הגדרות sheet.** The sheet is right-to-left, so column A is on the right. Rows are found by their label in column A, so their order doesn't matter, but `setup` keeps them in this order:

| Row | Column A (setting) | Column B |
|---|---|---|
| 2 | שם הפעילות | Shown at the top of the page and in the reports |
| 3 | תחילת התקופה | First day of the lottery period. **Registration is closed before it** ([below](#before-and-after-the-period)). Empty = no such limit |
| 4 | סוף התקופה | Last day of the period. **Registration closes after it** ([below](#before-and-after-the-period)). Empty = never closes |
| 5 | אחוז נוכחות מינימלי להגרלה | `75` means 75% or more. **`0` = no lottery** (switched off) |
| 6–7 | רישום עצמי פתוח משעה / עד שעה | Self-registration hours in half-hour steps, e.g. `8:30` and `11:00` (`8`, `8.5` also work). Kept as text. The gabbai can register at any time. Motzaei Shabbat has its own hours ([Shabbat and Yom Tov](#shabbat-and-yom-tov)) |
| 8–9 | מיקום בית הכנסת — קו רוחב / קו אורך | The shul's point. Empty = no location check. Best set by measuring in the shul ([below](#location-check-registering-from-the-shul)) |
| 10 | רדיוס מותר (מטרים) | Self-registration only within this distance; 40–60 is usually right |
| 11 | סטיית GPS מותרת (מטרים) | How much GPS inaccuracy is forgiven beyond the radius. Empty = half the radius |
| 12 | אחוז נוכחות מינימלי לדוח לרבי | Who is included in the report to the Rebbe, e.g. `25` = 25% or more of the minyan days (usually much lower than the lottery threshold). **`0` = no report** (switched off) |
| 13 | ימי הפעילות | The weekdays the minyan meets, as Hebrew letters: `א ב ג ד ה ו` (Sunday–Friday, the default) or a range like `א-ה` (Sunday–Thursday). Only these days count toward the percentages, and only on them is registration open (also in gabbai mode and in the WhatsApp import). **Motzaei Shabbat** only when chosen: add `ש` (e.g. `א ב ג ד ה ו ש` or `א-ש`), or tick **מוצאי שבת** in the gabbai tools; it is recorded under Saturday's date and counts like any other day. Unreadable or empty = Sunday–Friday |
| 14–15 | שם הגבאי / טלפון הגבאי | Optional. Shown on the printable QR sign as the person to ask when someone can't register. Empty = the sign names only the developer. The phone is kept as text (`050-1234567`) |
| 16 | חשבון Google של הפעילות | **Filled in by setup, read-only:** the Google account that owns the Sheet. Editing the cell brings a warning, and a change is put back at once. Information for whoever looks after the minyan; error alerts mention it too |
| 17 | פרס ההגרלה | Optional. Shown on the printable QR sign: "מבצע!!! הגרלה על …". Empty = "מבצע!!! הגרלה!". Kept as text (so `770$` stays as typed) |
| 18 | מי נרשם | Who registers: `מבוגרים` (the default), `ילדים` or `מבוגרים וילדים`, chosen from a list. See [Children](#children). Empty or unclear = adults |
| 19 | קישור לקבוצת הוואטסאפ | Optional. The invite link of a WhatsApp group (`https://chat.whatsapp.com/…`), for a join button after registering. Empty, or any other address = no button |

- **Values go in column B.** Column C is only an explanation, and a value typed there is ignored.
- **Days with no minyan.** Column **E**, one date per cell, for single dates with no registration (e.g. a holiday week). Yom Tov is [left out by itself](#shabbat-and-yom-tov). They don't count toward the percentage. Weekdays the minyan never meets go in row 13, not here.
- **Switching the lottery or the report off.** A threshold of `0` switches it off. The tool stays in the gabbai tools (greyed out, marked **כבוי**) and in the פעילות menu (marked "(כבוי)"); choosing it explains how to switch it on again. With the lottery off, the period summary lists attendance without ✓ marks.
- **The gabbai code is not in this sheet.** A new installation gets a random 6-digit code; `setup` shows it once. Change it with **פעילות → שינוי קוד גבאי**.

---

## 7. Open the page and test it

1. In the Sheet: **פעילות → קישור לדף הרישום**. A window shows the full link (ending in `?k=…`), a QR code, and the gabbai code.
2. **Make it available to the people who come:**
   - **Their own phones.** Print the QR code and put it up in the shul. People scan it with the phone's camera and may add the page to the home screen.
   - **A shul tablet, if there is one.** Open the link with `&device=kiosk` added at the end, and add it to the home screen ([below](#the-device-the-page-runs-on)).
3. **Test it on a phone, standing in the shul:**
   - **Location.** Open the page, tap **מצב גבאי**, enter the code and press **בדיקת מיקום**. You should see the distance from the shul and "בתוך התחום ✓" ([location check](#location-check-registering-from-the-shul)).
   - **Registration.** Leave gabbai mode ("יציאה") and register yourself. A row appears in the **נוכחות** tab, with `דף רישום · נייד` in the מקור column.
   - **From a computer** only gabbai mode works. Self-registration there shows "רישום עצמי — מטלפון נייד או מטאבלט", by design.

- **Use the full link, with `?k=…`.** The bare `/exec` address deliberately shows "הקישור אינו תקין". The key keeps people who only know the address from registering from home.
- **Keep the full link private.** Anyone who has it can register.

---

### The device the page runs on

Outside gabbai mode, the page detects what it runs on: **טלפון נייד** (phone), **טאבלט** (tablet) or **מחשב** (desktop). It shows the result in small print under "מצב גבאי".

- **Where it's recorded.** Each self-registration stores it in the **מקור** column of the נוכחות sheet, for example `דף רישום · נייד`. Gabbai-mode registrations stay `גבאי`.
- **How it decides.** It uses the browser's own report (client hints, then the user-agent). An iPad that presents itself as a Mac is recognized by its touch screen.
- **The shul's own tablet.** Add `&device=kiosk` to the end of its link, i.e. `…/exec?k=…&device=kiosk`. That marks it as **טאבלט בית הכנסת** whatever the browser reports, so it is never treated as a private phone. The printed QR code should stay *without* this ending.

### Location check: registering from the shul

Once the shul's location is set, a **self-registration** must come from within a radius of it. The point, the radius and the GPS tolerance are rows of the **הגדרות** sheet, set on the gabbai tools page (**מיקום בית הכנסת**, below). With no point, there is no location check.

- **Who is checked.** Phones and tablets registering themselves. Gabbai mode and the shul's own tablet (`&device=kiosk`) are not checked. A **computer cannot self-register at all**: it shows "רישום עצמי — מטלפון נייד או מטאבלט" and works only in gabbai mode.
- **How it works.** The browser asks for location permission (the first time) when the person starts filling in the form, takes the reading while they type, and sends it with the registration. The server compares it with the shul's point. A reading older than 2 minutes is replaced by a fresh one.
- **GPS tolerance.** GPS indoors is often off by tens of metres, so the reading's accuracy is added to the radius, but at most the **GPS tolerance** setting (empty = half the radius; 0 = the radius only). With a 40 m radius and the default 20 m, someone 50 m away with ±15 m accuracy counts as inside, while a house 84 m away with ±30 m does not (40 + 20 = 60 m).
- **Outside the shul, or no position** (permission refused, GPS off): the person sees "נראה שאתה מחוץ לבית הכנסת" with the approximate distance, or "לא התקבל מיקום" with what to fix. Nothing is refused outright; there are two choices:
  - **"נסה שוב"** (outside) takes a new reading, for someone who has just walked in.
  - **No position** (location off, or the browser refused): the main button is **"שלח לאישור הגבאי"**, so nobody is stuck — a web page cannot switch the phone's location on, and people tend to press the big button without reading. Under it a smaller **"הפעלתי מיקום — נסה שוב"**, and the steps for that phone folded behind **"איך מפעילים מיקום?"** (iPhone: Settings → Privacy → Location Services, and the browser's permission; Android: the Location switch in quick settings, and the site permission behind the icon next to the address). If the retry still gets no position, a red line says so and the steps open.
  - **"שלח לאישור הגבאי"** puts the registration on the **רישומים לבדיקה** list. The note there says only `מחוץ לבית הכנסת (~850 מ׳)` or `ללא מיקום (…)`.
- **Privacy.** The page tells people so: under the button (where the check applies) and on the "לא התקבל מיקום" screen — "המיקום לא נשמר — הוא משמש רק לבדיקה שאתה בבית הכנסת". The coordinates are used once on the server for that comparison and are **never stored** anywhere. Only the outcome is kept, and only for entries sent for approval. A test checks that no coordinate ever reaches the spreadsheet.
- **Setting the location and the radius** — gabbai tools page → **מיקום בית הכנסת**:
  - **Measure in the shul.** Stand in the middle of the hall with a phone and tap **"מדידה"**. The page watches the GPS for up to 20 seconds and keeps the most precise reading; a reading worse than ±50 m is refused (typical of computers). Then **"קביעה כמיקום בית הכנסת"** (tap twice). The radius stays as it was, or 50 m the first time.
  - **Radius**, 20–1000 m. 40–60 m is usually right: the hall and the yard. **GPS tolerance**, 0–500 m, or empty for half the radius.
  - **"בדיקה"** shows your distance, the accuracy, and whether a registration from here would count as inside — exactly as a registration is judged. Nothing is stored.
  - **"כיבוי בדיקת המיקום"** (tap twice) clears the point; radius and tolerance stay for next time.
  - Everything is written to the הגדרות sheet, with the measurement's date and accuracy in column C. It's the shul's point, set on purpose; registrants' positions are still never stored.
- **Quick check in gabbai mode.** On the registration page, **"בדיקת מיקום"** shows the same distance test.
- **Reserved, not implemented yet:** `locationLog` in `Secrets.gs` and `logLocationCheck_()` in `Location.gs`. This is a hook for a future log of check *outcomes*, to investigate poor readings. Today it does nothing.

The location prompt runs inside Google's page frame. If a browser doesn't allow location there, every reading fails with "לא התקבל מיקום". Check this once with "בדיקת מיקום" on a real phone after deploying.

### On a personal phone

When the page runs on a **phone** (not the shul's tablet, not gabbai mode):

- **The phone number is optional**, as everywhere. Without it the person is identified by surname as usual.
- **If given, the number is remembered on that phone** after the first registration. On the next visit it is already filled in and recognized ("שלום, …"), so one tap on "רישום נוכחות" is enough.
- **"זה לא אני — להקליד מספר אחר"** clears the remembered number, for a phone shared within a family.
- **First use.** The field is marked as a phone-number field, so the phone's keyboard or autofill may offer the owner's number.
- **Why not detect the number automatically?** No web page can read the device's own phone number; browsers don't allow it.
- **When the number is forgotten.** It is kept in the browser's storage for this page. Clearing the browser data, or a private/incognito tab, forgets it; the person then simply types it again.

## 8. Daily use

The **הוראות** tab in the Sheet explains it in Hebrew. In short:

- **Phone or tablet, in the shul.** A person scans the QR code (or opens the saved page), types a phone number or a surname, and taps "רישום נוכחות". The page suggests known names while typing.
  - **Phone numbers.** Israeli mobile, 07X and landline numbers and US/Canadian numbers (`+1`) are accepted, typed with or without dashes, spaces or a country code. The number is optional; the first time, people also type their name.
  - **On a phone, the number is remembered** for next time.
  - **Location.** The phone asks for location permission the first time. Someone reported as outside the shul can retry, or send the registration for the gabbai's approval (it then appears in **רישומים לבדיקה**).
- **Gabbai mode** ("מצב גבאי" at the bottom of the page, plus the code): register others, choose an earlier date, and register outside the self-registration hours. See [Gabbai code and login](#gabbai-code-and-login).
- **Gabbai tools** (**"כלי גבאי"** in the gabbai bar, or the registration link with `&view=gabbai` added): the Sheet's tools in the browser, on a computer or a phone. See [Gabbai tools page](#gabbai-tools-page).

The same tools are in the Sheet's **פעילות** menu:

- **פעילות → ייבוא רשימה מוואטסאפ.** Paste the lists from WhatsApp; a date line such as `19/10` or `ח׳ חשוון` starts each day. Check the dates, then confirm the names in the review screen.
  - A list sent on Shabbat or Motzaei Shabbat with no date of its own is dated Friday. If Motzaei Shabbat is one of the minyan's days it gets Saturday's date instead. Either way a note asks you to check the date.
- **פעילות → רישומים לבדיקה.** Entries the system wasn't sure about. Pick the right person, confirm or add the phone, and save.
- **פעילות → דוח שבועי / דוח סופי לתקופה.** Each report opens as a new tab, together with a text to paste into WhatsApp: everyone who came, with days out of the minyan days (e.g. `משה כהן — 17/20`). In the period summary, ✓ marks those in the lottery, and the top line says how many days that takes.
- **פעילות → דוח לרבי.** The names of everyone at or above the report threshold (default 25%), by surname, as text for WhatsApp. No new tab. (The exact contents and sending it by e-mail are still to come.)
- **פעילות → הגרלה.** Draws one winner among those at or above the threshold, and logs the draw in the **הגרלות** tab.
- **פעילות → איתור כפילויות** finds people entered twice. Tick "למזג?" next to the real duplicates, then use **מיזוג הכפילויות המסומנות**.

**The נוכחות sheet** has one row per person per day. Its last column, **תאריך עברי**, shows the Hebrew date (e.g. `ח׳ חשוון תשפ״ז`). It is written automatically, for information only: reports and percentages use the date in column A. In a Sheet from before this column existed, new rows get the Hebrew date right after the update; **פעילות → הגדרה ראשונית** adds the heading and fills the older rows.

### Shabbat and Yom Tov

- **Closed on Shabbat and Yom Tov:** the registration page, gabbai login and the gabbai tools close on the eve at candle lighting and open when Shabbat or Yom Tov ends. The page says "שבת שלום", "חג שמח" etc. The server refuses too, so a page left open doesn't help. (The Sheet and its **פעילות** menu are not blocked.)
- **Motzaei Shabbat,** when it is one of the minyan's days: registration is open from the end of Shabbat until midnight, whatever the registration hours are, and the page says beforehand when it opens. After midnight the gabbai can still add people, choosing Saturday's date.
- **Yom Tov** as in Israel, one day each: Rosh Hashana (two days), Yom Kippur, the first day of Sukkot, Simchat Torah, the first and seventh days of Pesach, Shavuot. Next to Shabbat they make one long closure.
  - Yom Tov **is never a minyan day**: it doesn't count in the percentages and can't be registered, also by the gabbai. No need to list it in column E. The same goes for a Shabbat that Yom Tov follows, which has no Motzaei Shabbat.
  - Chol HaMoed, Purim, Chanukah and fasts are ordinary days.
- **The times** are calculated (`src/Shabbat.gs`) for the shul's location, or Jerusalem when it isn't set, by [Chabad.org's definitions](https://www.chabad.org/library/article_cdo/aid/3209349/jewish/About-Our-Zmanim-Calculations.htm):
  - **Start:** candle lighting, 18 minutes before sunset; 40 in Jerusalem and 30 in Haifa (within 12 km of the center).
  - **End:** the sun 8.5° below the horizon (three small stars), plus the two minutes Chabad.org advises adding.

### Before and after the period

- **Before תחילת התקופה** self-registration is closed too: the page shows "הרישום עוד לא נפתח" and the opening date. So the next period can be set in advance; the page opens by itself on its first day.
- **Self-registration closes** on the day after **סוף התקופה**. The page shows "הרישום הסתיים" with the last day, and the server refuses registrations, including "שלח לאישור הגבאי". The last day itself is still open.
- **Gabbai mode** can still fill in missed days of the period. A date before the period or after its end is refused, because it would not be counted. **Set the new period only after finishing the old one** (missed days, review list, final report, lottery).
- **The review list and the WhatsApp import** keep working, so what is waiting can be finished before the final report and the lottery.
- **To open registration again,** set new dates in the gabbai tools → **הגדרות** (or in the הגדרות sheet).

### Children

For an activity where children are counted: parents register their own children, each on their own phone. Organizers help the rest in gabbai mode. Still to come: QR sheets for children. The whole design: [docs/superpowers/specs](docs/superpowers/specs/2026-12-31-children-registration-design.md).

- **Switch it on.** Gabbai tools → **הגדרות** → **מי נרשם**, or the same row in the הגדרות sheet and then **פעילות → הגדרה ראשונית**. This adds three tabs, separate from the adults': **ילדים** (the list), **נוכחות ילדים** and **ילדים לבדיקה**. Switching back to adults leaves the tabs and their contents in place.
- **Bring in an existing list.**
  1. Copy the surname, child and parent columns, without the headings, and paste them into columns B–D of **ילדים**, under the heading row.
  2. Run **פעילות → סידור רשימת הילדים** (in the menu only where children register; reload the Sheet if it's missing).
  3. It tidies spaces and gives each child an ID (`C001` …). It asks before deleting duplicate rows (same surname, child and parent), and never deletes a row already in use.
  4. It counts the rows without a child's name (a blank or `?`; these never get an ID), and the children without a parent or a surname. Fill them in and run it again; it is safe to repeat.
- **Don't fill in or change the ID column.** Your own columns can go to the right of **הערות**.
- **A child typed straight into the list** gets an ID by itself when the page next reads the list.
- **What a parent does on the page:**
  1. Types a phone number (required to register children). A new number also needs a surname and a first name, then **המשך**. Next time the phone remembers the number and the children appear at once.
  2. Ticks who came. Nobody is ticked in advance. Where adults register too, **אני** is on the list, and is ticked.
  3. Taps **רישום**. The confirmation lists the children and, with a link in the settings, shows **הצטרפות לקבוצת הוואטסאפ**. It stays on a private phone until closed; the shul's tablet returns to an empty form.
- **Which children are offered:** those linked to this phone, plus children not linked to any phone whose surname and parent's name match. Ticking a child links them to the phone. So two cousins with the same name each keep their own children once they have registered.
- **הוספת ילד** adds a missing child. If a similar child is already in the list, the page asks "האם זה אותו ילד?" and shows the parent's name; "yes" links the child to this phone too. That is how a second parent, or a parent with a new number, gets their children.
- **לא שלי** stops offering the child to this phone only. **גדול מדי** stops offering the child to everyone (it is written in the **סטטוס** column; past attendance stays). To undo it, use **עריכת ילד** in the gabbai tools or clear the cell; a parent who adds the child again also undoes it.
- **Once an evening:** a child registered by two parents counts once.
- **From outside the shul,** as for adults: try again or send for approval. New children are saved in the list at once; only their attendance waits. Without a shul point in the settings there is no location check, e.g. for a study in homes.
- **Adults and children:** an adult without a phone can register only himself. The adult's own attendance follows the usual rules, including review; the children are registered either way. Children never appear in the adults' reports or lottery.
- **What an organizer does,** in gabbai mode on the registration page (the gabbai code; any device, no location check, past dates too):
  1. Types part of the child's name, the surname or the parent's name, and taps the child. The child is registered at once. The number registered that day shows at the top.
  2. **ביטול** next to a registered child takes the registration back, after a second tap. It deletes the child's row for that day, whoever registered them.
  3. **+ ילד חדש** adds a child who isn't on the list and registers them. The parent's name is optional. If a similar child exists, the page asks "האם זה אותו ילד?" first.
  - Such a child isn't linked to a phone. A parent whose surname and first name match is offered the child next time; any other parent finds them with **הוספת ילד**.
  - Where adults register too, the usual form is below the search.
- **Requests from outside:** gabbai tools → **ילדים לאישור** (the gabbai bar on the registration page also links to it when something waits). Each parent's request shows the phone, the date and the distance; approve or reject each child, or **אישור הכול** with a second tap. Registering the child in gabbai mode also closes the request.
- **Editing a child:** gabbai tools → **עריכת ילד**. Search by the child's or the parent's name, change what is needed, then **שמירה**. Nothing changes before that; leaving with unsaved changes asks for a second tap.
  - **Names:** the child's, the surname and the parent's. A new name also replaces the old one beside the child in **נוכחות ילדים** and **ילדים לבדיקה**. If another child has exactly the same three names, the page says so.
  - **Parents' phones:** add (up to 6) or remove. A linked phone is offered this child. A child with no phone left is again offered by surname and parent's name.
  - **סימנו "לא שלי":** the phones that said so, each with **ביטול הסימון**. Shown only when there are any.
  - **גדול מדי:** on or off. Attendance stays either way.
  - Only what you changed is written, so a parent who registers at the same moment loses nothing. Deleting a child, or joining two records of one child, is not possible here.
- **Where only children register,** the adults' tools (review, WhatsApp import, reports, lottery, one person's attendance, duplicates) are shown as "כבוי". Children's lists, prizes and lotteries will come later.

### Gabbai tools page

A web page with the gabbai's work, for when the Sheet isn't at hand. It needs the gabbai code, like gabbai mode.

- **How to open it.**
  - From the registration page: log in to gabbai mode, then tap **"כלי גבאי"** in the gabbai bar. The login carries over in the same browser tab.
  - Directly: the registration link with `&view=gabbai` at the end. **פעילות → קישור לדף הרישום** and the page's own "קישור ו-QR" screen show it; bookmark it on your phone.
- **What's on it:**
  - **רישומים לבדיקה** and **ייבוא מוואטסאפ** — the same screens as in the Sheet. On a phone the import works too; a long list is easier on a computer.
  - **דוח שבועי** (choose the last day) and **סיכום התקופה** — the report tab is written in the Sheet, and the page shows the WhatsApp text with **העתקה** and **שליחה בוואטסאפ**.
  - **דוח לרבי** — the name list for the report to the Rebbe, with **העתקה** and **שליחה בוואטסאפ**. Its threshold is set on the **הגדרות** screen.
  - **הגרלה** — shows who takes part, warns about entries still waiting for review and about an earlier draw, and asks for a second tap before drawing. The draw is logged in **הגרלות**.
  - **נוכחות לפי אדם** — one person's attendance on a monthly calendar.
    - Type part of a name and choose the person. The calendar shows the period, month by month, with the Hebrew dates, a ✓ on each day of attendance, and the total ("17 מתוך 20 ימי פעילות").
    - Tap a past day to tick or untick it, then **שמירה**. Nothing changes before that; leaving with unsaved changes asks for a second tap.
    - Only past minyan days within the period can be changed. Days without a minyan are grey; today is registered on the registration page.
    - A ticked day is a normal row in נוכחות (source `גבאי`, "סומן בלוח הנוכחות"). Unticking **deletes** that day's row; ticking it again doesn't bring back who registered it and when.
  - **ילדים לאישור** — children's requests sent from outside the shul; shown only where children register ([Children](#children)).
  - **עריכת ילד** — a child's names, parent, linked phones and "גדול מדי"; shown only where children register ([Children](#children)).
  - **כפילויות** — pairs that look like one person. Tick "למזג" and choose which record to keep (the one with more days is preselected); attendance moves to it.
  - **קישור ו-QR** — the registration link with a QR code, copy and share, and **דף QR להדפסה (PDF)**: an A4 sign to print and hang in the shul, or to send.
    - **On the sign**, top to bottom:
      - בס"ד at the top right, and the minyan's name (or "רישום לפעילות") in large print.
      - The lottery: "מבצע!!! הגרלה על …" (the prize from **הגדרות**) and who takes part (the lottery threshold). Left out when the lottery is off (0%).
      - Who is mentioned in the report to the Rebbe (its threshold). Left out when the report is off (0%).
      - The period as Hebrew dates ("מט״ו בחשוון תשפ״ז עד …").
      - "סרקו את הקוד…", a QR code about 5 cm wide, and the four registration steps.
      - A wide line, then in large bold print: whom to ask (the gabbai's name and phone from **הגדרות**, without the word "גבאי"), and the developer for technical trouble. With no gabbai details, only the developer.
      - When some lines are left out, the content is centered on the page.
    - **How it is made:** the page draws it in the browser (`scripts/gabbai/poster.js`) and makes the PDF with jsPDF from cdnjs, loaded only when the button is pressed. No new Google permission is needed.
    - **Getting it:** **הורדת PDF** downloads `minyan-QR.pdf`, and **שיתוף** appears where the phone can share files. If the download doesn't work, long-press the picture to save it.
  - **הגדרות** — the gabbai's name and phone (for the QR sign), the minyan's name, the minyan's weekdays (a box per day, Sunday to Friday and Motzaei Shabbat; at least one; Motzaei Shabbat is off by default), the self-registration hours (half-hour steps: 8:00, 8:30, 9:00 …), the period, the lottery threshold, the report-to-the-Rebbe threshold, who registers and the WhatsApp group ([Children](#children)), and the days without a minyan (add or remove dates). Saved to the הגדרות sheet.
  - **שינוי קוד גבאי** — asks for the current code; everyone else is logged out of gabbai mode, you stay in.
  - **יציאה** — logs out. After 30 minutes without activity the page logs out by itself.
- **What stays in the Sheet only:** editing the tabs by hand. Every setting can be changed on the tools page.

---

### Gabbai code and login

- **One code for everything in gabbai mode.** Use at least 6 characters. Letters and digits are fine; spaces are not.
- **Where it is kept:** hidden, in the script's properties — not in the Sheet (anyone who can open the Sheet would see it) and not in git. **פעילות → קישור לדף הרישום** shows it to the Sheet's owner.
- **Changing it.** The gabbai can change it on the gabbai tools page (**שינוי קוד גבאי**), which asks for the current code again, or the owner via **פעילות → שינוי קוד גבאי** in the Sheet. A change logs everyone out of gabbai mode.
- **Logging in and out.** Logging in gives the browser a session for 30 minutes after the last activity; the code itself is never kept in the browser. **"יציאה"** logs out at once. After 30 minutes without activity the page leaves gabbai mode by itself.
- **Wrong codes.** 3 wrong codes in a row lock gabbai login for **60 seconds**, for every device. This is a brake on guessing, since anyone with the page link could try.
- **Weak code warning.** A code shorter than 6 characters still works, but after logging in the page suggests changing it.

## 9. Updating the code later

Menus and dialogs in the Sheet always use the latest uploaded code. The **registration page** runs the *deployed version*, so it needs one more step.

**Route A:**

```powershell
.\deploy\deploy.ps1 "what changed"      # Windows PowerShell
```

```bash
./deploy/deploy.sh "what changed"       # macOS / Linux
```

Both run `clasp push -f`, then `clasp update-deployment <deploymentId>`. `deploy.ps1` takes this folder's minyan from `minyanim.json` when it is listed there (and then also checks the link), otherwise the deployment ID from `Secrets.gs`. The address, the links and the printed QR code stay the same. With several minyanim, `deploy-all` updates them all at once ([§15](#15-more-minyanim-the-template-and-deploy-all)).

**Without a terminal:** double-click **`deploy.cmd`** in the `deploy` folder (Windows). It runs `deploy.ps1`, shows "DEPLOY OK" or "DEPLOY FAILED", and saves the output to `deploy\deploy-last.log`.

- **PowerShell may block the script.** If it says running scripts is disabled, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

**Route B (browser):** **Deploy / פריסה → Manage deployments / ניהול פריסות** → select the web-app deployment → ✎ **Edit / עריכה** → **Version / גרסה: New version / גרסה חדשה** → **Deploy / פריסה**.

Don't create a new deployment for an update: it gets a new address.

**After an update that changes the settings layout, run `setup` once** (**פעילות → הגדרה ראשונית**). It is safe to run any time: it puts the הגדרות sheet in the current layout and keeps every value. Coming from a version that kept settings in `Secrets.gs`, it also moves them:

- the gabbai code → hidden in the script's properties (the code itself doesn't change);
- the shul's location and radius → the sheet (your measurement on the tools page, else `shulLat`/`shulLng`/`shulRadius`);
- the lottery threshold → the sheet;
- the old "כתובת דף הרישום" row is dropped from the sheet; its address is kept hidden (used only when `deploymentId` is empty).

Its closing message lists what moved. After that, `gabbaiPin`, `lotteryThreshold`, `shulLat`, `shulLng` and `shulRadius` can be deleted from your `Secrets.gs`; they are no longer read.

---

## 10. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Pages break with `ReferenceError: document is not defined` in **Executions**, or functions "not found" | `scripts/*.js` were uploaded as server code because `.clasp.json` lacks `"scriptExtensions": [".gs"]` and `"htmlExtensions": [".html", ".js"]`. Add them (see `.clasp.json.example`) and push again. |
| `clasp push`: "A file with this name already exists … Admin" | Two files with the same name ignoring extension (e.g. an old `Admin.html` next to `Admin.gs`). Delete the old file and push again. |
| `clasp push`: "User has not enabled the Apps Script API" | Turn it on at <https://script.google.com/home/usersettings>, wait a minute, retry. |
| setup() "Exceeded maximum execution time" | The "ההגדרה הושלמה" popup in the Sheet tab wasn't clicked. Run it again and click OK in the Sheet. |
| No **פעילות** menu | Reload the Sheet. If it's still missing, setup() hasn't run successfully ([§4](#4-run-setup-and-grant-permissions)). |
| The הגדרות sheet still says "שם המניין", "ימי המניין" | The Sheet was set up before the wording changed to "פעילות". Everything works as it is; **פעילות → הגדרה ראשונית** updates the labels and explanations and keeps the values. The menu's name changes by itself when the Sheet is reloaded. |
| A parent sees none of their children | The list has another spelling, no parent's name, or the child is already linked to another phone. Tap **הוספת ילד**, type the name, and answer yes to "האם זה אותו ילד?". |
| "הרבה נרשמים עכשיו" | Many registered in the same moment. Tap **רישום** again. |
| "חיבור דף הרישום" asks for an address | No web-app address is known yet. Paste the Web app URL from the deployment ([§5](#5-publish-the-registration-page-web-app)). |
| The link opens "Sorry, unable to open the file at this time" (Drive) | A wrong address. **פעילות → כתובת דף הרישום (הדבקה)** → paste the Web app URL from **Deploy / פריסה → Manage deployments / ניהול פריסות**. |
| Page says "הקישור אינו תקין" | You opened the bare `/exec` address. Use the full link from **פעילות → קישור לדף הרישום**. |
| Google page: "Sorry, unable to open the file at this time / מצטערים, לא ניתן לפתוח את הקובץ כרגע" | The address doesn't belong to an *active* deployment (an old or archived one, or a typo), or several Google accounts are signed in. Check **Deploy → Manage deployments** and compare the deployment ID with yours. Try a private window. In the editor, **Executions / ביצועים** shows a `doGet` row for every request that actually reached the script. |
| A registration shows "הרישום התקבל ויאושר על ידי הגבאי" | The system wasn't sure who it was, or the person sent it for approval from outside the shul. The entry waits in **פעילות → רישומים לבדיקה**; its note says why. |
| The page says "הרישום הסתיים" | The period is over ([before and after the period](#before-and-after-the-period)). For a new period, set its dates in the gabbai tools → **הגדרות**. |
| "קוד שגוי 3 פעמים — הכניסה נעולה ל-60 שניות" | Wait a minute and type the code carefully; it is case-sensitive. If the code is lost, the Sheet's owner can set a new one: **פעילות → שינוי קוד גבאי**. |
| "ההתחברות למצב גבאי הסתיימה" | The session ended: 30 minutes without activity, or the code was changed. Log in again. |
| The page stays on "טוען…", or shows a red bar "תקלה בדף" | The browser code failed. The red bar has the error message. If Executions shows `doGet` but no `kioskInit`, it's the browser side: open the page on a computer, press F12 → Console, and look for the error. |
| A computer shows "רישום עצמי — מטלפון נייד או מטאבלט" | By design: self-registration is for phones and tablets. On a computer use **מצב גבאי**. |
| Someone standing in the shul gets "נראה שאתה מחוץ לבית הכנסת" | Indoor GPS can be poor. They can press "נסה שוב" after a few seconds, or "שלח לאישור הגבאי". If it happens often, check with **בדיקת מיקום** (gabbai mode) and, on the gabbai tools page → **מיקום בית הכנסת**, measure the point again or raise the radius or the GPS tolerance ([location check](#location-check-registering-from-the-shul)). It takes effect at once; no update of the code is needed. |
| Every phone gets "לא התקבל מיקום", even after allowing location | Location permission: phone settings → the browser → Location → allow, and in the browser the site's permission. If it still fails for everyone, the browser may not allow location inside Google's page frame; meanwhile turn the check off: gabbai tools page → **מיקום בית הכנסת → כיבוי בדיקת המיקום**. |
| A person's number is no longer filled in | The browser's data was cleared, or a private tab was used. They type it once more. |
| A day shows "אין אף רישום" in a report | Import that day's WhatsApp list, or add the date to column E of הגדרות if there was no minyan. |

---

## 11. Files

```text
README.md, CLAUDE.md, LICENSE      this manual; notes for AI coding sessions; the license
.clasp.json.example, .claspignore  clasp settings ("rootDir": "src"); .markdownlint.json: Markdown checker settings
src/                               the Apps Script project — everything clasp uploads
  *.gs, *.html, appsscript.json      server code, pages, manifest
  scripts/, styles/                  browser code and shared CSS (uploaded as HTML-type files)
  Secrets.gs.example                 optional private values (older installs)
deploy/                            updating the minyanim from your computer (Windows; deploy.sh for macOS/Linux)
docs/INSTALL-he.md                 one-page Hebrew installation guide for a new minyan
test/                              local tests against a simulated Sheet
```

Private, git-ignored, only on your computer: `.clasp.json` (your Script ID), `src/Secrets.gs` (if you still have one), `deploy/minyanim.json` (every minyan's Script ID and full link), `deploy/maintainer.json` (the address for error alerts), `deploy/*.log`.

**`src/`:**

| File | What it holds |
|---|---|
| `Setup.gs` | The פעילות menu, `setup()` (first-time setup, and moving settings after an update), the הוראות (help) sheet |
| `Config.gs` | Sheet names, column layouts, settings labels, matching thresholds |
| `Kiosk.gs` | Server side of the registration page (`doGet`, `kiosk*`); `doGet` also serves the gabbai tools page |
| `Gabbai.gs` | Server side of the gabbai tools page (`gabbai*`, each needs a gabbai session), including the settings screen |
| `Admin.gs` | WhatsApp import and review (shared by the Sheet dialog and the tools page), registration-link dialog |
| `Auth.gs` | Gabbai code, login sessions, lockout after 3 wrong codes, changing the code |
| `Location.gs` | Location check for self-registration: distance to the shul, never storing registrants' coordinates; the gabbai's shul-location tools |
| `Shabbat.gs` | Closing on Shabbat and Yom Tov: candle lighting and their end, calculated for the shul's location |
| `Matching.gs` | Who-is-this logic: phone first, then fuzzy Hebrew name matching |
| `Names.gs` | First-name list and nicknames (מנדי = מנחם מענדל …) |
| `Data.gs` | Reading/writing the People, Attendance and Review sheets |
| `WhatsApp.gs` | Parser for pasted WhatsApp lists |
| `HebrewCalendar.gs` | Hebrew calendar arithmetic, gematria, Hebrew-date parsing |
| `HebrewColumn.gs` | The Hebrew-date column of the נוכחות sheet: its text for new rows, and filling older rows in setup |
| `Reports.gs` | Weekly and final reports, lottery draw (shared by the Sheet menu and the tools page) |
| `PersonDays.gs` | One person's attendance calendar on the gabbai tools page: reading the days, adding and removing them |
| `Children.gs` | Who registers (adults / children / both), the WhatsApp link, the children's tabs, arranging a pasted list of children |
| `Duplicates.gs` | Finding and merging duplicate people (shared by the Sheet menu and the tools page) |
| `Wording.gs` | "פעילות" instead of "מניין": the older labels and phrases that are still read in existing Sheets, and how `setup` rewrites them |
| `KidsRegister.gs` | Children on the registration page: which to offer a parent, "is it the same child?", registering, sending for approval |
| `KidsEdit.gs` | Editing a child on the gabbai tools page: names, parent, linked phones, "גדול מדי" |
| `KidsOrganizer.gs` | Children for the organizers: the list for the search, registering and taking back, a new child, approving requests from outside; marks the adults' tools "כבוי" where only children register |
| `Utils.gs` | Dates, settings, keys, private-settings loader, small helpers |
| `Account.gs` | The read-only row with the minyan's Google account (filled in by setup, put back if edited) |
| `Poster.gs` | The QR sign's data besides the link: the prize, both thresholds, the period as Hebrew dates (`hebDateLong_`) |
| `Notify.gs` | Error alerts and the daily check, emailed to the maintainer ([§16](#16-error-alerts-to-the-maintainer-email)); the test alert; also `doGet`, which reports a page that fails to build |
| `KioskPage.html` | The registration page: markup and styles |
| `GabbaiPage.html` | The gabbai tools page: markup and styles |
| `AdminPage.html` | Import + review dialog in the Sheet: markup |
| `styles/kids.html` | Styles of the children's list and the organizers' search on the registration page |
| `styles/tools.html` | Styles of the import and review screens, shared by `AdminPage` and `GabbaiPage` |
| `LinkDialog.html`, `ReportTextDialog.html`, `BadLinkPage.html` | Small dialogs/pages |
| `scripts/common/dom.js`, `clipboard.js`, `timing.js`, `report.js` | Browser helpers shared by the pages; `timing.js` = the `&debug=1` timing panel; `report.js` = tells the maintainer about a failed call or a page error |
| `scripts/kiosk/*.js` | Registration page: `helpers`, `deviceDetection`, `hebrewDate`, `lookup` (live suggestions), `registration` (submit/confirmation), `kids` (a parent's children), `organizer` (gabbai mode: search and register children), `gabbaiMode`, `myPhone` (remembered number on a phone), `location` (location check, "outside the shul" panel, gabbai test), `main` (state + `startKiosk()`) |
| `scripts/admin/*.js` | Import and review screens: `helpers`, `import`, `review` (used by both pages), `main` (the Sheet dialog's tabs + `startAdmin()`) |
| `scripts/gabbai/*.js` | Gabbai tools page: `main` (login, navigation + `startGabbai()`), `reports`, `draw`, `duplicates`, `person` (the attendance calendar), `kidsPending` (children waiting for approval), `kidsEdit` (editing a child), `link`, `poster` (the printable QR sign, PDF), `shul` (the shul's location), `settings`, `pin` |
| `scripts/dialogs/*.js` | `linkDialog` (QR + copy), `reportText` (copy) |
| `appsscript.json` | Manifest (time zone, V8, web-app access) |
| `Secrets.gs.example` | Template for your private `Secrets.gs` |

**`deploy/`** (run from anywhere; they work on the project folder above them):

| File | What it holds |
|---|---|
| `deploy.ps1`, `deploy.cmd` | Update this project's own minyan: push + new version of its page (through `minyanim.json` when it is listed there, else `src/Secrets.gs`) |
| `deploy.sh` | The same for macOS/Linux, with the deployment ID from `src/Secrets.gs` |
| `deploy-all.ps1`, `deploy-all.cmd` | Update every minyan in `minyanim.json` and the template ([§15](#15-more-minyanim-the-template-and-deploy-all)) |
| `template.cmd` | Double-click: update the template only: every entry without a page (`deploy-all.ps1 -Templates`) |
| `maintainer.ps1` | The email address for error alerts (`maintainer.json`, set with `deploy-all.ps1 -Alerts`), written by `deploy-all` into each minyan's upload as `Maintainer.gs` |

All `.gs` files share one global scope, and nothing runs at load time across files, so the order of files in the editor doesn't matter.

### How the browser code is organized

Apps Script cannot serve a `.js` file to the browser: a page is one HTML document. So:

- **Where it lives.** The browser code is in `scripts/**/*.js`, plain JavaScript that your editor understands. `.clasp.json` (`"htmlExtensions": [".html", ".js"]`) uploads each one as an HTML-type file named by its path, e.g. `scripts/kiosk/main`.
- **How it gets into the page.** A page refers to it with `<script data-include="scripts/kiosk/main.js"></script>`. When the server builds the page (`page_()` in `Utils.gs`), it replaces that tag with the file's code. The page's small first `<script>` holds the values the server fills in (`KEY`, `TOKEN` …), and its last one calls the start function (`startKiosk()`, `startAdmin()`, `startGabbai()` …).
- **Read as written.** `page_()` reads every file with `HtmlService.createTemplateFromFile(name).getRawContent()`. The usual `createHtmlOutputFromFile(name).getContent()` does not return the file as written: Google removes the comments, and in a plain script file turns every `<` into `&lt;`, which breaks the code. For the same reason nothing may depend on a comment, so the shared-code marker is a tag, not a comment. The test mock (`test/mock.js`) behaves the same way, so the tests catch this.
- **Errors show on the page.** A small script at the top of each page shows any browser error in a red bar, instead of the page staying on "טוען…".
- **Shared styles.** `<link data-include="styles/tools.html">` is replaced the same way with that file's `<style>` block.
- **One screen, two pages.** The import and review scripts call the server through `call('GetPending', …)`. Each page sets `API`: the Sheet dialog sends it to `adminGetPending(TOKEN)`, the tools page to `gabbaiGetPending(KEY, session)`.
- **Declarations only.** The files only declare functions and variables; nothing runs until the page calls its start function. Order between files therefore doesn't matter, and a file uploaded by mistake as server code can't break the project (a test checks this).
- **Code shared with the server.** Phone rules and name matching are not copied into `scripts/`. They are the server's own functions, sent into the page as text by `sharedJs_()` (the `<script data-shared></script>` tag in the page).

## 12. Private settings (`Secrets.gs`)

- **Not needed any more.** A minyan's page address and link key live in its Sheet's hidden storage (pasted address, generated key), so new installs and copies have no `Secrets.gs`. An existing one is retired as in [§15](#retiring-secretsgs-the-original-minyan). The rest of this section is for installs that still have it.
- **Where they live.** Private values live in `Secrets.gs`. It is in `.gitignore`, so it never reaches git, but `clasp push` uploads it and the script reads it at run time.
- **What it holds.** Only values set once: the owner account, the web-app deployment ID (the single source of the page address) and, optionally, a fixed link key. What the gabbai may change is in the הגדרות sheet; the gabbai code is in the script's properties.
- **Every value is optional.** An empty `deploymentId` falls back to the address pasted in **פעילות → כתובת דף הרישום (הדבקה)**; an empty `kioskKey` to an automatically generated key.
- **Other private files.** `.clasp.json` (your Script ID) and `minyanim.json` (every minyan's Script ID and full registration link) are also git-ignored.
- **No passwords.** None are stored anywhere in the project. `clasp login` keeps its token in your user folder (`~/.clasprc.json`), outside the repo.

## 13. Local tests

The tests run the real `.gs` files in Node.js against a simulated Sheet. They never use your real `Secrets.gs`.

```bash
node test/e2e.js           # end-to-end: registration, import, review, reports, settings  → "ALL OK"
node test/hebcal_check.js  # Hebrew calendar vs. the ICU calendar, 2023–2028
node test/ui.js            # renders the pages in Chromium; needs:  npm install playwright
node test/kids.js          # a parent registers children: phone, tablet, from outside, adults and children (Playwright)
node test/organizer.js     # organizers: child search, taking back, a new child, approvals, editing a child, tools switched off (Playwright)
node test/device.js        # device detection with emulated iPhone/Android/iPad/desktop browsers (Playwright)
node test/mobile.js        # personal-phone flow: optional, remembered, "זה לא אני", gabbai mode, shul tablet (Playwright)
node test/location.js      # location check with emulated GPS: inside, outside + retry, send for approval, no permission, computer (Playwright)
node test/gabbai.js        # gabbai tools page: login, every tool, logout; computer and phone width (Playwright).
                           # The QR sign's PDF is also made and checked when qrcodejs and jspdf are installed locally:
                           # npm install qrcodejs@1.0.0 jspdf@2.5.1   (or MINYAN_TEST_LIBS=<a node_modules folder>)
node test/shul.js          # measuring the shul's location on the tools page (Playwright); about 30 seconds of real measuring
node test/profile.js       # counts Google-service calls per action on a month of sample data
```

## 14. Performance notes

- **Measuring on a real phone: add `&debug=1` to the link** (registration page or gabbai tools). A small panel in the corner lists, in milliseconds from the moment the page frame started:
  - **server built the page** — the time `doGet` spent;
  - every **server call** (`kioskInit`, `kioskSubmit`, `gabbai…`), its total and, in brackets, the server's own share — the rest is Google's overhead and the network;
  - **GPS** and its accuracy, **form ready**, **tap: register**, **confirmation shown**.

  The panel shows about 4 lines and scrolls (the newest at the bottom); **hide** leaves a small "timing" tab to bring it back. **copy** puts the whole list on the clipboard (to send it on). The flag stays when moving between the registration page and the gabbai tools; the link for sharing (קישור ו-QR) never gets it. Without `&debug=1` nothing is shown or recorded. Not covered: the time before the page frame starts (Google's outer page loading).
- **Each call to a Google service is the main cost**, roughly 30–150 ms on Google's servers. `test/profile.js` counts them per action.
- **Today's data comes with the page.** `doGet` puts today's date, the hours and the name list into the registration page itself, so the form shows without a second server call (about a second sooner). Only a saved gabbai login is checked with the server first; the 5-minute refresh is a call as before.
- **The GPS starts before the tap.** On a phone that must register from the shul, the page takes the reading while the person types: at once if the phone already allows location, otherwise from the first tap into a field (so the permission question doesn't appear the moment the page opens). On "רישום נוכחות" a reading up to 2 minutes old is used at once; otherwise a fresh one is taken. "נסה שוב" and "הפעלתי מיקום — נסה שוב" always take a fresh one. The reading stops after 3 minutes, after the confirmation, and when the page leaves the screen (it starts again on return). As always it is sent only with the registration and never stored.
- **Name suggestions run in the page.** The registration page matches names itself, against the list of names it gets once on load and refreshes every 5 minutes. That list never includes phone numbers. Typing never waits for the server; only a complete phone number is checked there.
- **Cache for read-only lookups.** People and settings are kept in the script cache for up to 10 minutes. The cache is cleared whenever the script writes, and by the `onEdit` trigger whenever someone edits the אנשים or הגדרות sheet by hand. Every write reads the sheet fresh, so the cache can never overwrite data.
- **Deleting rows by hand** fires no `onEdit`. The registration page may then still suggest a deleted name for up to 10 minutes; registrations are not affected.
- **Large sheets load only when needed.** The attendance history and the review sheet are read only by actions that use them.

---

## 15. More minyanim: the template and deploy-all

Each minyan gets **its own copy** of the Sheet, in **its own Google account**: its own people, attendance, settings, gabbai code and registration page. Copies are made from one **template** Sheet that holds only the code, and all of them are updated together from the developer's computer with **`deploy-all`**.

### The maintainer account

`deploy-all` runs as the Google account `clasp` is signed in to, the **maintainer account**:

- **Every minyan's Sheet**, this folder's own minyan included, and the template are shared with it as **Editor / עורך**. Sharing the Sheet shares its script.
- **Publishing a new version of a page makes the page run as the account that published it.** After the first update, every minyan's page runs as the maintainer account. That account has edit access to each Sheet, so the pages keep working, and each Sheet still belongs to its minyan.
- **Once per minyan, before its first update,** open its Sheet signed in as the maintainer account, choose **פעילות → קישור לדף הרישום** and allow the permissions. Without this the page would answer "Authorization is required". Do the same after an update that needs new permissions (for example, sending email).
- **To switch clasp to the maintainer account:** run `clasp logout`, then `clasp login`, and sign in as that account. It must have the Apps Script API on: <https://script.google.com/home/usersettings>. `clasp` keeps one login at a time, so `deploy.cmd` then also runs as the maintainer.

### The list of minyanim

`deploy\minyanim.json` lists them: a short name, the Script ID, the registration link split into its deployment ID and its key (both empty for the template), and the Google account that owns the Sheet (its address only, never a password). **It holds every minyan's full link, so it is private:** git-ignored, never sent to anyone; keep a backup somewhere safe (it can always be rebuilt from each Sheet's **קישור לדף הרישום**). It is filled by:

```powershell
.\deploy\deploy-all.ps1 -Add          # asks: a short name; the Script ID; the registration link
.\deploy\deploy-all.ps1 -List         # every minyan with its full registration link
.\deploy\deploy-all.ps1 -Remove name  # off the list (to re-add it, e.g. with a new link)
.\deploy\deploy-all.ps1 -SetAccount name  # record or change the Google account that owns its Sheet
```

- **Script ID:** that Sheet → **Extensions / תוספים → Apps Script → Project Settings ⚙ / הגדרות הפרויקט → Script ID**.
- **Registration link:** that Sheet → **פעילות → קישור לדף הרישום → העתקה** (it ends with `?k=…`). Leave it empty for the template.
- **Google account:** the address in that Sheet's הגדרות → **חשבון Google של הפעילות**. `-List` shows the accounts, or which ones are missing.
- **This folder's own minyan:** Enter at the Script ID takes it from `.clasp.json`; while `Secrets.gs` exists, Enter at the link takes it from there.
- **`Secrets.gs` goes only to this folder's own minyan** (the Script ID in `.clasp.json`), and only while the file exists. No copy ever gets it.
- **An older `.clasp-template.json`** (from the first `template.cmd`) is moved into the list as `template` automatically.

### Updating

```powershell
.\deploy\deploy-all.ps1 "what changed"                 # every minyan + the template
.\deploy\deploy-all.ps1 "what changed" -Only steinbach  # just one
.\deploy\deploy-all.ps1 "what changed" -Templates       # just the template(s)
```

Or double-click **`deploy\deploy-all.cmd`** (output in `deploy\deploy-all-last.log`), or **`deploy\template.cmd`** for the template only.

- **Per minyan,** it uploads the code from a temporary folder (`clasp push -f`), then publishes a new version of the **same** page (`clasp update-deployment`), so the address and the printed QR codes stay valid.
- **Then it opens the registration link, with its key**, as a worshipper would, and reads the page's title. "רישום נוכחות" means all is well ("the registration link opens the page"). "הקישור אינו תקין" means the key no longer opens it. Anything else is one of Google's pages, usually missing permissions right after a first update; it prints a **Check:** line with the HTTP code and the title it found.
- **One failure doesn't stop the others.** The summary lists what failed; the usual cause is a Sheet not shared with the maintainer account.
- **After a settings-layout change,** each minyan's gabbai (or the maintainer) runs **פעילות → הגדרה ראשונית** once.

### Making the template (once)

The template belongs in the **maintainer's own account**, not in one of the minyanim's.

1. Signed in as the maintainer: a new blank Sheet, e.g. `פעילות — תבנית (לא לגעת)`. Don't run `setup` in it and don't deploy it: a copy starts from nothing.
2. **Extensions / תוספים → Apps Script → Project Settings ⚙ / הגדרות הפרויקט → Script ID**: copy it.
3. `.\deploy\deploy-all.ps1 -Add` → any short name (e.g. `template`), its Script ID, **Enter** at the link (no page), the maintainer's address as its account. Then double-click `deploy\template.cmd`; it updates every entry without a page (`deploy-all.ps1 -Templates`), whatever its name.
4. Sheet → **Share / שיתוף → General access: Anyone with the link, Viewer**. Copy the link and change its end from `/edit…` to **`/copy`**. That link opens Google's "Make a copy" page; the copy includes the script.

`deploy-all` keeps the template current along with the minyanim, so copies made later get the latest code.

**Moving a template** to another account means making a new one: steps 1–4 there, then `.\deploy\deploy-all.ps1 -Remove <old name>` and the old Sheet to the trash. Its old `/copy` link stops working.

### Setting up a minyan (the whole sequence)

**At the new minyan**, signed in as its own Google account, following **[`docs/INSTALL-he.md`](docs/INSTALL-he.md)** (Hebrew, one page):

1. The template's `/copy` link → **יצירת עותק**.
2. **פעילות → הגדרה ראשונית** → allow. The copy gets its own link key and gabbai code (shown once), and its account row is filled in.
3. **Extensions / תוספים → Apps Script → Deploy / פריסה → New deployment / פריסה חדשה → Web app** (Me / Anyone), then copy its address.
4. **פעילות → כתובת דף הרישום (הדבקה)** → paste.
5. On the tools page: settings, the shul's location, the QR sign.
6. Share the Sheet with the maintainer account as **Editor**.

**Then the maintainer:**

1. Open the new Sheet as the maintainer → **פעילות → הגדרה ראשונית** → allow. This must come before step 3: after `deploy-all` the page runs as the maintainer.
2. `.\deploy\deploy-all.ps1 -Add` → a short name, its Script ID, its registration link (**פעילות → קישור לדף הרישום → העתקה**), its account.
3. `.\deploy\deploy-all.ps1 "add <name>" -Only <name>` → "the registration link opens the page". This also switches its error alerts on.
4. In its Sheet: **פעילות → שליחת התראת בדיקה למפתח** → the email arrives.

From then on `deploy-all.cmd` updates it with the others.

### What makes a copy independent

- The template has no `Secrets.gs`, so a copy's address comes from the one pasted in **כתובת דף הרישום (הדבקה)** (document property `WEB_URL`), and its key is generated by `setup` (`KIOSK_KEY`). `deploy-all` never uploads `Secrets.gs` to it.
- `setup` records the Sheet's ID. If it later finds a different ID (the Sheet was copied, and Google copied the hidden values along), it drops them all and makes new ones: a new page key, a new gabbai code, no address until one is pasted. The original's links don't open the copy.
- Copy the **template**, never a minyan's working Sheet: that one has people and attendance (and possibly `Secrets.gs`).
- Signed in to an account the Sheet is shared with, on a device with several Google accounts, the page may open Drive's "Sorry, unable to open the file" page. Worshippers aren't affected; an Incognito tab works around it. A brand-new deployment may also show that page for its first few minutes.

### Retiring `Secrets.gs` (the original minyan)

The minyan installed first keeps its page address and link key in `Secrets.gs`. Moving them into its Sheet makes it like every other minyan, without changing its link or the printed QR codes:

1. **Update it with `Secrets.gs` still in place:** `deploy.cmd` (or `deploy-all.cmd`).
2. **In its Sheet: פעילות → הגדרה ראשונית.** The closing message says the link (address and key) is now kept in the Sheet's hidden storage too. Check that **פעילות → קישור לדף הרישום** shows the same link as before.
3. **Put the link in the list:** `.\deploy\deploy-all.ps1 -Remove <name>`, then `.\deploy\deploy-all.ps1 -Add` with the same name, Enter at the Script ID, and the link from step 2.
4. **Move `src\Secrets.gs` out of the project folder** to a safe place outside the repo (keep it until step 5 has passed).
5. **Update again** (`deploy-all.cmd`). The upload now replaces the script's files without `Secrets.gs`, and the check opens the page with the key from the list. "the registration link opens the page" → done; `Secrets.gs` may be deleted. A **Check: THE REGISTRATION LINK NO LONGER WORKS** → put `Secrets.gs` back, update, and run step 2 again.

From then on `deploy.cmd` updates this folder's minyan through `minyanim.json` (the entry with the Script ID in `.clasp.json`).

---

## 16. Error alerts to the maintainer (email)

When something goes wrong in any minyan, the maintainer gets an **email**. The Gmail app on his phone notifies at once. There's no other service to sign up to, and no checking each Sheet's Executions log. (ntfy.sh was tried first, but from Google's shared servers its free daily quota is always used up.)

**Instant alerts** (`src/Notify.gs`, `src/scripts/common/report.js`):

- **What is sent:** a page that breaks in the browser, a server call that fails with an error nobody meant, and the page failing to build. The email says where it happened and the error text.
- **What isn't:** the app's own messages to its users (all in Hebrew: a wrong code, closed hours, a wrong date). The same error from the same place is sent at most once an hour.
- **Which minyan:** every subject starts with the minyan's short name from `minyanim.json`, then its own name from הגדרות, e.g. "⚠ steinbach · מניין שחרית" or "בדיקה יומית · mincha · …". Every email ends with **חשבון:** followed by the minyan's Google account (its read-only הגדרות row) and a link to its Sheet. So two minyanim with the same name are still told apart.
- **No registrants' data:** no names, phones or places of the people who register; long numbers in an error text are masked.
- **To test:** **פעילות → שליחת התראת בדיקה למפתח** sends one email, or says that alerts aren't on in this Sheet yet. If sending fails, it shows Google's reason.

**The daily check** (about 22:00; a time trigger that **פעילות → הגדרה ראשונית** sets up) sends one email only when something is wrong:

- no page address;
- the period ends in 7 days or tomorrow, or ended in the last 3 days;
- **no registration at all on the last 3 minyan days** (usually a broken page or link);
- 20 or more names waiting for review, or 20 or more children waiting for approval.

If the gabbai also runs setup from his account, there are two triggers, but the check runs once a day.

**The address:**

- **Setting it:** `.\deploy\deploy-all.ps1 -Alerts` asks for it (Enter keeps the current one) and keeps it in `deploy\maintainer.json`, which is git-ignored.
- **How each minyan gets it:** `deploy-all` writes it, with the minyan's short name, into each minyan's upload as `Maintainer.gs`, never into the template. A copy only gets it after the maintainer adds it to `minyanim.json`.
  - A minyan updated any other way (a plain `clasp push`, `deploy.sh`) loses `Maintainer.gs` and stops sending until the next `deploy-all`.
  - Without an address, `deploy-all` says "error alerts are off" and nothing is sent.
- **Who sends it:** the emails are sent by the account the code runs as. For the pages, after `deploy-all` that's the maintainer account, so they arrive from yourself. A Gmail filter on the sender name "פעילות — התראות" with its own label and notifications makes them stand out (in versions before the change of wording the sender name was "מניין — התראות": update an existing filter). Google allows about 100 emails a day per account, far more than the once-an-hour limit can produce.

**Permissions:** this needs two more Google permissions: sending email and running on a schedule (the daily check). After the update that brings them:

1. Open each minyan's Sheet as the maintainer account.
2. Run **פעילות → הגדרה ראשונית** and allow. That also sets up the daily check.
