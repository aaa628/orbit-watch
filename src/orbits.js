// Orbit maths shared by the app, its workers, the data script and the tests.
// Positions are in kilometres and speeds in km/s, in the TEME frame SGP4 uses.
import { sgp4, json2satrec } from 'satellite.js';

export const EARTH = 6378.137;
export const MU = 398600.4418;
const COLUMNS = ['EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT'];
export const packRow = o => COLUMNS.map(c => o[c]);

export function makeOrbit(row, id = 0) {
  const o = Object.fromEntries(COLUMNS.map((c, i) => [c, row[i]]));
  const rec = json2satrec({ ...o, NORAD_CAT_ID: id, OBJECT_NAME: '', OBJECT_ID: '', EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U', ELEMENT_SET_NO: 999, REV_AT_EPOCH: 0 });
  rec.epochMs = Date.parse(o.EPOCH.endsWith('Z') ? o.EPOCH : o.EPOCH + 'Z');
  // Date only keeps milliseconds, which is 8 metres of travel. Keep the rest.
  const frac = o.EPOCH.match(/\.\d{3}(\d+)/)?.[1];
  if (frac) rec.epochMs += Number(`0.${frac}`);
  const a = (MU / (o.MEAN_MOTION * 2 * Math.PI / 86400) ** 2) ** (1 / 3);
  rec.high = a * (1 + o.ECCENTRICITY);
  rec.low = a * (1 - o.ECCENTRICITY);
  rec.fastest = Math.sqrt(MU * (2 / rec.low - 1 / a));
  return rec;
}

// Writes x y z vx vy vz to out at i. Returns false if the orbit has decayed.
export function stateAt(rec, ms, out, i = 0) {
  const s = sgp4(rec, (ms - rec.epochMs) / 60000);
  if (!s || !s.position || Number.isNaN(s.position.x)) return false;
  out[i] = s.position.x; out[i + 1] = s.position.y; out[i + 2] = s.position.z;
  out[i + 3] = s.velocity.x; out[i + 4] = s.velocity.y; out[i + 5] = s.velocity.z;
  return true;
}

const A = new Float64Array(6), B = new Float64Array(6);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const speed = (a, b) => Math.hypot(a[3] - b[3], a[4] - b[4], a[5] - b[5]);
// Seconds until two objects are closest, if both kept going straight.
function secondsToClosest(a, b) {
  let rv = 0, vv = 0;
  for (let k = 0; k < 3; k++) { const v = a[k + 3] - b[k + 3]; rv += (a[k] - b[k]) * v; vv += v * v; }
  return vv > 1e-12 ? -rv / vv : 0;
}

// Homes in on the closest approach near a starting guess.
export function closestApproach(ra, rb, guess, reach = 120000) {
  let t = guess;
  for (let i = 0; i < 25; i++) {
    if (!stateAt(ra, t, A) || !stateAt(rb, t, B)) return null;
    const step = Math.max(-30, Math.min(30, secondsToClosest(A, B))) * 1000;
    t += step;
    if (Math.abs(t - guess) > reach) return null;
    if (Math.abs(step) < 0.01) break;
  }
  if (!stateAt(ra, t, A) || !stateAt(rb, t, B)) return null;
  return { t, km: gap(A, B), kms: speed(A, B) };
}

// The target's path on a fixed grid, so that it is worked out once and not once per object.
export function pathOf(rec, start, end, stepMs = 20000) {
  const n = Math.ceil((end - start) / stepMs) + 2, p = new Float64Array(n * 6);
  for (let i = 0; i < n; i++) if (!stateAt(rec, start + i * stepMs, p, i * 6)) return null;
  return (t, out) => {
    const f = Math.max(0, Math.min(n - 1.000001, (t - start) / stepMs)), i = Math.floor(f), u = f - i, h = stepMs / 1000, j = i * 6;
    const u2 = u * u, u3 = u2 * u;
    for (let k = 0; k < 3; k++) {
      const p0 = p[j + k], p1 = p[j + 6 + k], v0 = p[j + 3 + k] * h, v1 = p[j + 9 + k] * h;
      out[k] = (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * v1;
      out[k + 3] = p[j + 3 + k] * (1 - u) + p[j + 9 + k] * u;
    }
  };
}

// Finds every pass of `other` within `limit` km of the target. Two objects can only close
// at the sum of their top speeds, so the search safely leaps ahead whenever they are far apart.
export function findPasses(target, path, other, start, end, limit) {
  if (other.low - limit > target.high || other.high + limit < target.low) return [];
  const a = new Float64Array(6), b = new Float64Array(6), found = [];
  const top = target.fastest + other.fastest + 0.1;
  let t = start;
  while (t < end) {
    path(t, a);
    if (!stateAt(other, t, b)) return found;
    const d = gap(a, b), wait = secondsToClosest(a, b);
    if (wait >= 0 && wait < 60 && d < 1000) {
      const c = closestApproach(target, other, t + wait * 1000);
      if (c && c.km <= limit && c.t >= start && c.t <= end && !found.some(f => Math.abs(f.t - c.t) < 5000)) found.push(c);
      t = Math.max(t + 10000, (c?.t ?? t) + 10000);
    } else t += Math.max(5, (d - limit) / top) * 1000;
  }
  return found;
}
