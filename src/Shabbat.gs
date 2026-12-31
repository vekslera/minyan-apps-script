// ======================================================================================
//  SHABBAT — the pages are closed from candle lighting on Friday until Shabbat ends
//  Registration, gabbai login and the gabbai tools page all refuse meanwhile (the Sheet's own menu does not).
//  On Motzaei Shabbat, when it is one of the minyan's days, registration is open from the end of Shabbat until
//  midnight, whatever the registration hours are.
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

/** {start, end} (ms, whole minutes) of the Shabbat whose Friday is fri, at area (the shul's point, or null). */
function shabbatTimes_(fri, area) {
  const p = area || SHABBAT.CITIES[0];
  const city = SHABBAT.CITIES.find(c => distanceMeters_(p, c) <= SHABBAT.CITY_KM * 1000);
  const minute = 60000;
  return { start: Math.floor(sunEvening_(fri, p, SHABBAT.SUNSET) / minute - (city ? city.candles : SHABBAT.CANDLES_MIN)) * minute,
           end: (Math.ceil(sunEvening_(addDays_(fri, 1), p, SHABBAT.END) / minute) + SHABBAT.MARGIN_MIN) * minute };
}

/** While it is Shabbat: the time it ends, "17:21". Otherwise ''. */
function shabbatNow_(tz) {
  const today = todayKey_(tz), d = dow_(today);
  if (d !== 5 && d !== 6) return '';
  const t = shabbatTimes_(d === 5 ? today : addDays_(today, -1), shulArea_()), now = Date.now();
  return now >= t.start && now < t.end ? Utilities.formatDate(new Date(t.end), tz, 'HH:mm') : '';
}

/** What a refused action says on Shabbat, or '' when it is not Shabbat. */
function shabbatClosed_(tz) {
  const ends = shabbatNow_(tz);
  return ends ? 'שבת שלום. הדף סגור עד צאת השבת (' + ends + ')' : '';
}

/** Is self-registration open at this hour? On Motzaei Shabbat until midnight; other days by the hours in הגדרות. */
function selfOpen_(s, tz) { return dow_(todayKey_(tz)) === 6 ? !shabbatNow_(tz) : isOpenHour_(s, tz); }
