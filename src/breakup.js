// What a collision would leave behind, using a simplified form of NASA's standard breakup model.
import { EARTH, MU } from './orbits.js';

const J2 = 1.08262668e-3, normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
export const EACH_KG = 500;
// Pieces larger than 10 cm from a total break-up: 0.1 M^0.75 L^-1.71
export const pieceCount = Math.round(0.1 * (2 * EACH_KG) ** 0.75 * 0.1 ** -1.71);

export class Breakup {
  // a and b are position and velocity (km, km/s) of the two objects as they meet.
  constructor(a, b, t) {
    this.t = t; this.n = pieceCount; this.out = new Float32Array(this.n * 3);
    this.orbits = [];
    const alts = [];
    while (this.orbits.length < this.n) {
      const from = this.orbits.length % 2 ? a : b;
      // Lighter pieces for their size are thrown harder.
      const chi = -0.8 + 0.45 * normal(), dv = Math.min(1.3, 10 ** (0.9 * chi + 2.9 + 0.4 * normal()) / 1000);
      const z = Math.random() * 2 - 1, f = Math.random() * 2 * Math.PI, s = Math.sqrt(1 - z * z);
      const o = elements([from[0], from[1], from[2]], [from[3] + dv * s * Math.cos(f), from[4] + dv * s * Math.sin(f), from[5] + dv * z]);
      if (!o) continue;
      this.orbits.push(o); alts.push(o.a * (1 - o.e) - EARTH, o.a * (1 + o.e) - EARTH);
    }
    alts.sort((x, y) => x - y);
    this.low = Math.max(120, alts[Math.floor(alts.length * 0.1)]); this.high = alts[Math.floor(alts.length * 0.9)];
  }

  // Fills out with positions in Earth radii. Pieces that dip into the air are gone.
  at(t) {
    const dt = (t - this.t) / 1000;
    this.orbits.forEach((o, i) => {
      const M = o.M + o.n * dt; let E = M;
      for (let k = 0; k < 7; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
      const x = o.a * (Math.cos(E) - o.e), y = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
      const w = o.w + o.dw * dt, O = o.O + o.dO * dt, cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(o.i), si = Math.sin(o.i);
      const u = x * cw - y * sw, v = x * sw + y * cw, dead = Math.hypot(x, y) < EARTH + 90;
      if (dead) o.gone = true;
      const k = o.gone ? 0 : 1 / EARTH;
      this.out[i * 3] = (u * cO - v * ci * sO) * k; this.out[i * 3 + 1] = (u * sO + v * ci * cO) * k; this.out[i * 3 + 2] = v * si * k;
    });
    return this.out;
  }
}

function elements(r, v) {
  const R = Math.hypot(...r), V2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, rv = r[0] * v[0] + r[1] * v[1] + r[2] * v[2], a = 1 / (2 / R - V2 / MU);
  if (!(a > 0)) return null;
  const h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]], H = Math.hypot(...h);
  const e3 = r.map((x, k) => ((V2 - MU / R) * x - rv * v[k]) / MU), e = Math.hypot(...e3);
  if (e >= 0.95) return null;
  const i = Math.acos(h[2] / H), O = Math.atan2(h[0], -h[1]);
  const node = [Math.cos(O), Math.sin(O), 0], up = [-Math.sin(O) * Math.cos(i), Math.cos(O) * Math.cos(i), Math.sin(i)], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const w = Math.atan2(dot(e3, up), dot(e3, node)), nu = Math.atan2(dot(r, up), dot(r, node)) - w;
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2)), n = Math.sqrt(MU / a ** 3), k = 1.5 * J2 * (EARTH / (a * (1 - e * e))) ** 2 * n;
  return { a, e, i, O, w, M: E - e * Math.sin(E), n, dO: -k * Math.cos(i), dw: k * (2 - 2.5 * Math.sin(i) ** 2) };
}
