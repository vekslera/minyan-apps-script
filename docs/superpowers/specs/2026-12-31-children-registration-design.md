# Children's registration: design

Status: approved by the owner on 2026-12-31; rule 3 of the parent's screen (cousins) on 2027-01-01. Names below are invented.

## Why

A weekly parents-and-children study evening (Motzaei Shabbat, in winter) records which children came. Today one
organizer types everyone into a laptop, and it can take the whole hour. The children care about being registered:
prizes and lotteries depend on it. Success = every parent registers their own children on their own phone, all at the
same time, and the organizers handle only the exceptions (about 10%: parents without a smartphone, children who come
without a parent).

## Goals

- A parent identifies by phone, sees their children, ticks who came, and adds a missing child.
- One setting per copy decides who registers: adults, children, or both.
- Children and their attendance live in their own tabs, never mixed with the adults.
- A button to join the WhatsApp group after registering.
- The same code serves an evening without a location check (the shul's point is empty), such as a study held in homes.
- An existing adults-only minyan sees no change.

## Not now

- Children's reports, attendance lists, prizes and lotteries. The owner wants to watch the first evenings, then decide.
  Attendance is stored in a form that allows all of these later.
- Exporting a contact list (CSV): replaced by the join button.
- The old fingerprint-device numbers: never imported.
- A separate time window for the sliding hour (see Hours).

## What would make it a failure

- A queue at the organizer's table again.
- A child in an adult report, in the adults' lottery or in the report to the Rebbe.
- A parent who taps the big button without reading and registers a child who stayed home.

## Approaches

1. **Two new tabs in the same Sheet, code in new files (chosen by the owner).** Reuses the page, location check, Shabbat
   closing, matching and gabbai mode. Cost: the registration page handles three modes.
2. **Children as rows in אנשים with a type.** Less code, but every adult feature must filter children out, and one missed
   filter puts a child in an adult report.
3. **A separate app.** No risk to the existing minyanim, but every fix is made twice, and a place that counts both needs
   two pages and two QR codes.

## Settings (two new rows, at the end of הגדרות)

| Row | Values | Default |
|---|---|---|
| מי נרשם | מבוגרים / ילדים / מבוגרים וילדים (a list to choose from) | מבוגרים, also when empty |
| קישור לקבוצת הוואטסאפ | a `https://chat.whatsapp.com/…` address; anything else is refused | empty = no button |

Both can also be changed in the tools page's settings.

## Data

**ילדים**, one row per child. Columns 2–4 have the same order as the owner's list, so it can be pasted in.

| Column | Content |
|---|---|
| מזהה | C001, C002 …; never reused |
| שם משפחה, שם הילד, שם ההורה | the parent's first name; may be empty |
| טלפוני הורים | the phones linked to the child, separated by `;` (two parents = two phones) |
| לא שלי | phones whose owner said "not my child" |
| סטטוס | empty = active; `גדול מדי` = no longer offered |
| נוסף בתאריך, הערות | |

**נוכחות ילדים**: date, child ID, name, source, registered by, time, Hebrew date. One row per child per evening, whoever
registered (two parents still count once).

**ילדים לבדיקה**: registrations sent for approval from outside the allowed area: ID, time, date, child ID, name,
registered by, note (distance only, never coordinates), status.

The tabs are created by `setup` only when children are registered. A phone may be missing in any tab.

**Parents** are saved in אנשים with their phone, so the page knows them next time. In children-only mode they get no
attendance row.

### Bringing in an existing list

The organizer pastes surname, child and parent into columns 2–4 and runs **מניין → סידור רשימת הילדים**. It gives IDs,
trims spaces, and reports exact duplicates and rows without a child's or a parent's name. Duplicates are removed only
after a confirmation. A row without a child's name is left alone and never offered. Attendance marks and numbers from the
old list are not brought in.

## The parent's screen

```
 טלפון נייד *   שם משפחה *   שם פרטי *
 (known number: "שלום, ראובן ישראלי" instead of the names)

 מי הגיע היום?
 [✓] אני                                   (only when both register)
 [ ] שמעון          לא שלי · גדול מדי
 [ ] לוי            לא שלי · גדול מדי
 + הוספת ילד

 [ רישום ]
```

1. **A phone number is required to register children**, not to register an adult. In "both" mode an adult without a phone
   can register only himself. A known number is enough; with a new number the surname and first name are required too. The main button reads "המשך" until the children are shown, then "רישום".
2. **Which children are offered:** active children linked to this phone, plus children not yet linked to any phone whose
   surname and parent's first name match (spellings and nicknames, as for adults). Children this phone marked "לא שלי"
   are left out. The list is one screen that scrolls.
3. **A child already linked to another phone is not offered by name alone.** This keeps cousins apart and limits what a
   stranger can see. The second parent adds the child by name, and the "same child?" question links both phones.
4. **No child is ticked in advance.** "אני" is, because whoever is registering is there.
5. **Ticked** = attendance today, and the child is linked to this phone. **Not ticked** = absent; offered again next time.
6. **לא שלי** removes the child from this phone only. **גדול מדי** stops offering the child to everyone; past
   attendance stays. Tapping either again undoes it; both are saved with the main button.
7. **+ הוספת ילד** asks for the first name; the surname is filled in and can be changed. If a similar child exists with
   that surname, the page asks "האם זה אותו ילד?" and shows the parent's name. An added child is ticked and counts at once.
8. **Nothing ticked:** if a child was marked "לא שלי" or "גדול מדי", that is saved; otherwise the page asks to tick a child.
9. **Outside the allowed area:** the existing screen (try again / "שלח לאישור הגבאי"). The children wait in ילדים לבדיקה;
   newly added children are saved in the list, only their attendance waits.
10. **Confirmation:** "נרשמו 2 ילדים: שמעון, לוי". Children already registered that evening are shown as such.
    With a link in the settings and a phone given: **הצטרפות לקבוצת הוואטסאפ**. On a personal phone this screen stays until
    closed; on the shul's tablet it resets as today.

The server checks every child it receives: offered to this phone or name, or confirmed in "same child?". Registration
never fails because the parent's name resembles another adult's: the phone decides, and an unclear name creates a new
person (joined later with the existing duplicates tool). In "both" mode the adult's own attendance keeps the current rules,
including review; the children are registered either way.

Wording is neutral: "ילדים" and "הורה".

## "פעילות" instead of "מניין"

Everywhere in the interface, for every copy, the general word becomes "פעילות" ("היום אין פעילות", "ימי הפעילות", the
Sheet's menu). "מניין" stays only inside the names of existing activities (the value of the name setting). Settings are
found by label, so `setup` and the reading code must accept the old labels too.

## Organizers (gabbai mode)

- A child search: type part of a child's name or surname, tap the child, registered. The parent's name is shown beside
  each child. Works on several phones at once, and for a past date as today.
- A new child: surname, first name, and the parent's name. The parent's name is asked for and may be left empty. No phone.
- **Waiting for approval:** the list from ילדים לבדיקה, approve or reject.
- **Editing a child:** names, parent, linked phones, "גדול מדי" on or off. A step of its own, after the first three.

## Hours

As on any Motzaei Shabbat now: open from the end of Shabbat until midnight, with no weekly update. The location check keeps
people from registering from home. Period dates, dates without an activity, and Shabbat and Yom Tov closing work as they do now.

## QR sheets

The existing sign with wording for children (without lottery and report lines), plus a page of several small QR codes
to cut and hand out.

## Existing features when children register

- Adult reports, the lottery and the report to the Rebbe read only the adult tabs. Children-only copies show them as "כבוי".
- The daily check looks at children's attendance too, so a children-only copy gets no false "no registrations" alert.
- Alerts never contain children's or parents' names or phones.

## Privacy

Who types a parent's name on the page can see the first names of children not yet linked to a phone. Phones are never sent
to the page, and only a parent's own children are, never the whole list (except to a logged-in organizer). Proposed as acceptable;
the owner raised no objection. The Sheet is shared only with the owner, the maintainer and the organizers. The owner's list is never
put in git, tests or docs.

## Order of work

One step at a time, each with tests, README, help sheet, commit and approval:

1. Settings, tabs, and bringing in the list. **Done.**
2. "פעילות" instead of "מניין" in the whole interface. **Done.**
3. The parent's screen, sending for approval, and the WhatsApp button. **Done** (also the daily check). A parent who adds a child marked
   "גדול מדי" restores the child.
4. Organizers: child search, new child, approvals; adult reports and lottery shown as "כבוי" in children-only copies.
   **Done.** A child added by an organizer isn't linked to a phone.
5. Organizers: editing a child in the gabbai tools. **Done.** A renamed child is renamed in past attendance too.
6. QR sheets.
7. Later: children's lists, prizes and lotteries.

The first real evening needs steps 1–4 and the usual setup of a new copy (`docs/INSTALL-he.md`).

## Left to the builder

File names (new files, one-line hooks), the exact match threshold, caching, and the layout details. Each parent's
registration should stay at one server call to find the children and one to register.
