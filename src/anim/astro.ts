/**
 * Just enough astronomy for the festivals that follow the moon, worked out from the clock
 * instead of a table that needs updating: new moons and the Sun's longitude.
 *
 * New moons: Meeus, Astronomical Algorithms (2nd ed.), ch. 49, with all the periodic and
 * planetary terms (good to well under a minute). The Sun: ch. 25, low accuracy (about 0.01°,
 * a quarter of an hour). Festivals are dated in their home time zone (Beijing for the Lunar
 * New Year, India for Diwali), so a moment near midnight lands on the day its people use.
 */

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD);
/** Terrestrial minus universal time, near enough for this century (it has sat around 69-70 s). */
const DELTA_T_DAYS = 70 / 86_400;
const SYNODIC = 29.530588861;

/** Julian Day (UT) of a Date, and back. */
export const toJd = (t: Date) => t.getTime() / 86_400_000 + 2_440_587.5;
export const fromJd = (jd: number) => new Date((jd - 2_440_587.5) * 86_400_000);

/** The new moon of lunation `k` (0 = 6 Jan 2000), as a Julian Day in UT. */
export const newMoonJd = (k: number) => phaseJd(k, false);
/** The full moon of lunation `k` (the one after that new moon), as a Julian Day in UT. */
export const fullMoonJd = (k: number) => phaseJd(k + 0.5, true);

/** A new (or, with `full`, a full) moon at lunation `k`; the two differ only in the first seven terms. */
function phaseJd(k: number, full: boolean): number {
  const c = full
    ? [-0.40614, 0.17302, 0.01614, 0.01043, 0.00734, -0.00515, 0.00209]
    : [-0.4072, 0.17241, 0.01608, 0.01039, 0.00739, -0.00514, 0.00208];
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  let jde = 2451550.09766 + SYNODIC * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3;
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
  jde +=
    c[0] * sin(Mp) +
    c[1] * E * sin(M) +
    c[2] * sin(2 * Mp) +
    c[3] * sin(2 * F) +
    c[4] * E * sin(Mp - M) +
    c[5] * E * sin(Mp + M) +
    c[6] * E * E * sin(2 * M) -
    0.00111 * sin(Mp - 2 * F) -
    0.00057 * sin(Mp + 2 * F) +
    0.00056 * E * sin(2 * Mp + M) -
    0.00042 * sin(3 * Mp) +
    0.00042 * E * sin(M + 2 * F) +
    0.00038 * E * sin(M - 2 * F) -
    0.00024 * E * sin(2 * Mp - M) -
    0.00017 * sin(Om) -
    0.00007 * sin(Mp + 2 * M) +
    0.00004 * sin(2 * Mp - 2 * F) +
    0.00004 * sin(3 * M) +
    0.00003 * sin(Mp + M - 2 * F) +
    0.00003 * sin(2 * Mp + 2 * F) -
    0.00003 * sin(Mp + M + 2 * F) +
    0.00003 * sin(Mp - M + 2 * F) -
    0.00002 * sin(Mp - M - 2 * F) -
    0.00002 * sin(3 * Mp + M) +
    0.00002 * sin(4 * Mp);
  // planetary arguments
  const A: [number, number, number][] = [
    [299.77 + 0.107408 * k - 0.009173 * T2, 0, 325],
    [251.88 + 0.016321 * k, 0, 165],
    [251.83 + 26.651886 * k, 0, 164],
    [349.42 + 36.412478 * k, 0, 126],
    [84.66 + 18.206239 * k, 0, 110],
    [141.74 + 53.303771 * k, 0, 62],
    [207.14 + 2.453732 * k, 0, 60],
    [154.84 + 7.30686 * k, 0, 56],
    [34.52 + 27.261239 * k, 0, 47],
    [207.19 + 0.121824 * k, 0, 42],
    [291.34 + 1.844379 * k, 0, 40],
    [161.72 + 24.198154 * k, 0, 37],
    [239.56 + 25.513099 * k, 0, 35],
    [331.55 + 3.592518 * k, 0, 23],
  ];
  for (const [arg, , amp] of A) jde += amp * 0.000001 * sin(arg);
  return jde - DELTA_T_DAYS;
}

/** The first full moon at or after `jd` (UT). */
export function fullMoonAfter(jd: number): number {
  let k = Math.floor((jd - 2451550.09766) / SYNODIC) - 1;
  while (fullMoonJd(k) < jd) k++;
  return fullMoonJd(k);
}

/** The first new moon at or after `jd` (UT). */
export function newMoonAfter(jd: number): number {
  let k = Math.floor((jd - 2451550.09766) / SYNODIC) - 1;
  while (newMoonJd(k) < jd) k++;
  return newMoonJd(k);
}

/** The Sun's apparent ecliptic longitude in degrees (0-360) at `jd` (UT). */
export function sunLongitude(jd: number): number {
  const T = (jd + DELTA_T_DAYS - 2451545) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const om = 125.04 - 1934.136 * T;
  const lon = L0 + C - 0.00569 - 0.00478 * sin(om);
  return ((lon % 360) + 360) % 360;
}

/** When, at or after `jd`, the Sun next reaches longitude `deg` (within a minute). */
export function sunReaches(deg: number, jd: number): number {
  // about a degree a day: step to it, then refine
  let t = jd + ((((deg - sunLongitude(jd)) % 360) + 360) % 360) / 0.9856;
  for (let i = 0; i < 6; i++) {
    const d = ((deg - sunLongitude(t) + 540) % 360) - 180;
    t += d / 0.9856;
  }
  return t;
}

/** [year, month, day] of the moment `jd` (UT) on the clock of a place `hours` east of Greenwich. */
export function dateAt(jd: number, hours: number): [number, number, number] {
  const t = fromJd(jd + hours / 24);
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

const dayNumber = ([y, m, d]: [number, number, number]) => Math.round(Date.UTC(y, m - 1, d) / 86_400_000);

/** The Julian Day (UT) of local midnight starting the day [y, m, d] at `hours` east of Greenwich. */
const midnightJd = ([y, m, d]: [number, number, number], hours: number) => toJd(new Date(Date.UTC(y, m - 1, d))) - hours / 24;

/**
 * Lunar (Chinese) New Year of `year`, as [month, day] in Beijing (UTC+8), by the rules of the
 * calendar itself: the month holding the winter solstice is month 11; when the year from one
 * solstice-month to the next has 13 months, the first with no major solar term (zhongqi) is a leap
 * month; New Year is the second month after month 11, or the third if month 11 or 12 is doubled.
 * That gets the awkward winters (2033-34) right with no special cases.
 */
export function lunarNewYear(year: number): [number, number] {
  const BJ = 8;
  const day = (jd: number) => dayNumber(dateAt(jd, BJ));
  /** The new moon starting the month that holds the winter solstice of `y` (Beijing days). */
  const month11 = (y: number) => {
    const solstice = day(sunReaches(270, toJd(new Date(Date.UTC(y, 11, 1)))));
    let nm = newMoonAfter(toJd(new Date(Date.UTC(y, 10, 1))));
    let last = nm;
    while (day(nm) <= solstice) {
      last = nm;
      nm = newMoonAfter(nm + 1);
    }
    return last;
  };
  const a = month11(year - 1);
  const b = month11(year);
  const starts = [a];
  while (day(starts.at(-1)!) < day(b)) starts.push(newMoonAfter(starts.at(-1)! + 1));
  // starts runs from month 11 to the next month 11: 13 entries normally, 14 with a leap month
  let leap = -1;
  if (starts.length === 14) {
    /** Which 30° of solar longitude the Sun is in at the start of a month's first day. */
    const term = (jd: number) => Math.floor(sunLongitude(midnightJd(dateAt(jd, BJ), BJ)) / 30);
    for (let i = 1; i < 13; i++) {
      if (term(starts[i]) === term(starts[i + 1])) {
        leap = i;
        break;
      }
    }
  }
  const ny = starts[leap === 1 || leap === 2 ? 3 : 2];
  const [, m, d] = dateAt(ny, BJ);
  return [m, d];
}

/**
 * Diwali (Lakshmi Puja) of `year`, as [month, day] in India (UTC+5:30): the new moon (amavasya)
 * that ends the lunar month Ashvin, i.e. the one that falls while the Sun is in sidereal Libra
 * (from about 17 October to 16 November). It is kept on the day whose evening falls inside the
 * amavasya, the 23.6 hours or so before the new moon; with dusk taken as 18:00, that is the date of
 * the new moon less 18 hours. Regional practice can differ by a day; the theme spans the five days
 * of the festival, so the main day is always inside it.
 */
export function diwali(year: number): [number, number] {
  const IST = 5.5;
  // Tula sankranti (the Sun entering sidereal Libra): tropical 180° plus the ayanamsa,
  // about 24.1° now and growing 1° every 72 years
  const ayanamsa = 23.85 + (year - 2000) / 71.6;
  const start = sunReaches((180 + ayanamsa) % 360, toJd(new Date(Date.UTC(year, 8, 1))));
  const nm = newMoonAfter(start);
  const [, m, d] = dateAt(nm - 18 / 24, IST);
  return [m, d];
}

/**
 * Holi (the day of colours) of `year`, as [month, day] in India: the day after Holika Dahan, the
 * bonfire on the evening of the full moon (purnima) of Phalguna. Phalguna is the lunar month that
 * begins with the new moon while the Sun is in sidereal Aquarius (from about 13 February). As for
 * Diwali, the bonfire is on the day whose evening falls inside the purnima, the date of the full
 * moon less 18 hours. Some years an eclipse or a Bhadra period moves it a day; the theme spans the
 * bonfire to the day after Holi, so the day of colours is always inside it.
 */
export function holi(year: number): [number, number] {
  const IST = 5.5;
  const ayanamsa = 23.85 + (year - 2000) / 71.6;
  const kumbha = sunReaches((300 + ayanamsa) % 360, toJd(new Date(Date.UTC(year, 0, 1))));
  const fm = fullMoonAfter(newMoonAfter(kumbha));
  const [y, m, d] = dateAt(fm - 18 / 24, IST);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return [next.getUTCMonth() + 1, next.getUTCDate()];
}
