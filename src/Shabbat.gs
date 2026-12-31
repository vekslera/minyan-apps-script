// ======================================================================================
//  SHABBAT AND YOM TOV — the pages are closed from candle lighting on the eve until Shabbat or Yom Tov ends
//  Registration, gabbai login and the gabbai tools page all refuse meanwhile (the Sheet's own menu does not).
//  On Motzaei Shabbat, when it is one of the minyan's days, registration is open from the end of Shabbat until
//  midnight, whatever the registration hours are. A weekday of Yom Tov is never a minyan day (isMinyanDay_).
//  The times are calculated for the shul's point (Jerusalem when it is not set) by NOAA's public-domain formulas.
//  Chabad's definitions, from chabad.org "About Our Zmanim Calculations": Shabbat ends when the sun is 8.5° below
//  the horizon (three small stars; weekday nightfall, 6°, is earlier); sunset is 0.833°; candle lighting is 18
//  minutes before sunset, more in some cities; and one should add two minutes to a calculated time.
// ======================================================================================

const SHABBAT = { SUNSET: 0.833, END: 8.5, MARGIN_MIN: 2, CANDLES_MIN: 18, CITY_KM: 12,
                  CITIES: [{ lat: 31.7683, lng: 35.2137, candles: 40 },        // Jerusalem (also when no point is set)
                           { lat: 32.794, lng: 34.9896, candles: 30 }] };      // Haifa

/** The moment (ms) in the evening of 'yyyy-mm-dd' when the sun's center is `degrees` below the horizon at p {lat, lng}. */
function sunEvening_(k, p, degrees) {
  const rad = Math.PI / 180, midnight = Date.parse(k + 'T00:00:00Z');
  let min = 720 - 4 * p.lng;                                                   // minutes after 00:00 UTC
  for (let i = 0; i < 3; i++) {                                                // the sun moves meanwhile: refine
    const t = ((midnight + min * 60000) / 86400000 + 2440587.5 - 2451545) / 36525;
    const L = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360, M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const C = Math.sin(M * rad) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * t) + Math.sin(3 * M * rad) * 0.000289;
    const om = (125.04 - 1934.136 * t) * rad, lon = L + C - 0.00569 - 0.00478 * Math.sin(om);
    const obl = (23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om)) * rad;
    const dec = Math.asin(Math.sin(obl) * Math.sin(lon * rad)), y = Math.pow(Math.tan(obl / 2), 2);
    const eqTime = 4 / rad * (y * Math.sin(2 * L * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L * rad) -
                              0.5 * y * y * Math.sin(4 * L * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
    const cos = (Math.sin(-degrees * rad) - Math.sin(p.lat * rad) * Math.sin(dec)) / (Math.cos(p.lat * rad) * Math.cos(dec));
    min = 720 - 4 * p.lng - eqTime + 4 * Math.acos(Math.max(-1, Math.min(1, cos))) / rad;
  }
  return midnight + min * 60000;
}

/** Yom Tov in Israel (one day; Rosh Hashana two): 'rosh', 'kippur' or 'tov'; '' on any other day. Chol HaMoed is not one. */
function yomTov_(k) {
  const h = hebFromKey_(k), is = days => days.indexOf(h.d) >= 0;               // months: 1 = Nisan, 3 = Sivan, 7 = Tishrei
  if (h.m === 7) return is([1, 2]) ? 'rosh' : is([10]) ? 'kippur' : is([15, 22]) ? 'tov' : '';
  return (h.m === 1 && is([15, 21])) || (h.m === 3 && is([6])) ? 'tov' : '';
}
function holyDay_(k) { return dow_(k) === 6 || !!yomTov_(k); }

/**
 * A date on which Yom Tov leaves no time to register, so it is never a minyan day: a weekday of Yom Tov, or a
 * Shabbat that Yom Tov follows (it has no Motzaei Shabbat).
 */
function lostToYomTov_(k) { return !!yomTov_(dow_(k) === 6 ? addDays_(k, 1) : k); }

/**
 * The closure that includes the holy day k, at area (the shul's point, or null): Shabbat and Yom Tov days in a row
 * are one. {start, end (ms, whole minutes), last (its last date), shabbat, tov ('' or as yomTov_)}
 */
function closureOf_(k, area) {
  const p = area || SHABBAT.CITIES[0];
  const city = SHABBAT.CITIES.find(c => distanceMeters_(p, c) <= SHABBAT.CITY_KM * 1000);
  const minute = 60000;
  let first = k, last = k;
  while (holyDay_(addDays_(first, -1))) first = addDays_(first, -1);
  while (holyDay_(addDays_(last, 1))) last = addDays_(last, 1);
  let shabbat = false, tov = '';
  for (let d = first; d <= last; d = addDays_(d, 1)) { shabbat = shabbat || dow_(d) === 6; tov = tov || yomTov_(d); }
  return { start: Math.floor(sunEvening_(addDays_(first, -1), p, SHABBAT.SUNSET) / minute - (city ? city.candles : SHABBAT.CANDLES_MIN)) * minute,
           end: (Math.ceil(sunEvening_(last, p, SHABBAT.END) / minute) + SHABBAT.MARGIN_MIN) * minute,
           last: last, shabbat: shabbat, tov: tov };
}

/** The closure in force now, or null. */
function closureNow_(tz) {
  const today = todayKey_(tz), k = [today, addDays_(today, 1)].find(holyDay_), now = Date.now();   // tomorrow: from candle lighting
  if (!k) return null;
  const c = closureOf_(k, shulArea_());
  return now >= c.start && now < c.end ? c : null;
}
function closureGreeting_(c) {
  const tov = { rosh: 'שנה טובה', kippur: 'גמר חתימה טובה', tov: 'חג שמח' }[c.tov];
  return !tov ? 'שבת שלום' : c.shabbat ? 'שבת שלום ו' + tov : tov;
}

/** For the registration page while closed: {title, text}; null when it isn't. text says when registration opens, if it does that evening. */
function closedPage_(s, tz) {
  const c = closureNow_(tz);
  if (!c) return null;
  const opens = dow_(c.last) === 6 && isMinyanDay_(s, c.last) && !periodEnded_(s, c.last) && !periodNotStarted_(s, c.last);
  return { title: closureGreeting_(c),
           text: opens ? 'הרישום ייפתח במוצאי שבת בשעה ' + Utilities.formatDate(new Date(c.end), tz, 'HH:mm')
             : 'אין רישום ' + (!c.tov ? 'בשבת' : c.shabbat ? 'בשבת ובחג' : 'בחג') };
}

/** What a refused action says on Shabbat and Yom Tov, or '' on other days. */
function shabbatClosed_(tz) {
  const c = closureNow_(tz);
  if (!c) return '';
  const at = Utilities.formatDate(new Date(c.end), tz, 'HH:mm');
  return closureGreeting_(c) + '. הדף סגור עד צאת ' + (dow_(c.last) === 6 ? 'השבת' : 'החג') + ' (' + (c.tov ? fmtShort_(c.last) + ' ' : '') + at + ')';
}

/** Is self-registration open at this hour? On Motzaei Shabbat until midnight; other days by the hours in הגדרות. */
function selfOpen_(s, tz) { return !closureNow_(tz) && (dow_(todayKey_(tz)) === 6 || isOpenHour_(s, tz)); }
