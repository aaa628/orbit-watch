import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOrbit, stateAt, closestApproach, pathOf, findPasses, EARTH } from '../src/orbits.js';
import { screenAll } from '../scripts/screen.js';
import { Breakup, pieceCount } from '../src/breakup.js';

const EPOCH = '2026-12-26T00:00:00.000000', start = Date.parse(EPOCH + 'Z');
// epoch, revolutions a day, eccentricity, tilt, node, perigee, anomaly, drag terms
const row = (n, e, i, node, w, m) => [EPOCH, n, e, i, node, w, m, 1e-5, 0, 0];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const crowd = Array.from({ length: 220 }, () => row(15.05 + rnd() * 0.03, rnd() * 0.0008, 40 + rnd() * 60, rnd() * 360, rnd() * 360, rnd() * 360));

test('an orbit has a sensible height and speed', () => {
  const s = new Float64Array(6), o = makeOrbit(row(15.5, 0.0005, 51.6, 10, 20, 30));
  assert.ok(stateAt(o, start + 6e5, s));
  const up = Math.hypot(s[0], s[1], s[2]) - EARTH, v = Math.hypot(s[3], s[4], s[5]);
  assert.ok(up > 380 && up < 450, `${up} km`); assert.ok(v > 7.6 && v < 7.7, `${v} km/s`);
});

test('both searches find what checking every second by hand finds', async () => {
  const end = start + 2 * 36e5, limit = 25, orbits = crowd.map(r => makeOrbit(r)), n = orbits.length;
  // The slow, obvious way: every pair, every 2 seconds, then refine.
  const truth = new Map(), pos = new Float64Array(n * 6);
  for (let t = start; t < end; t += 2000) {
    orbits.forEach((o, i) => stateAt(o, t, pos, i * 6));
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const x = pos[i * 6] - pos[j * 6], y = pos[i * 6 + 1] - pos[j * 6 + 1], z = pos[i * 6 + 2] - pos[j * 6 + 2];
      if (x * x + y * y + z * z > (limit + 16) ** 2) continue;
      const c = closestApproach(orbits[i], orbits[j], t);
      if (c && c.km < limit && c.kms > 0.5 && c.t >= start && c.t < end) truth.set(`${j} ${i} ${Math.round(c.t / 1000)}`, c.km);
    }
  }
  assert.ok(truth.size > 20, `only ${truth.size} passes to compare`);
  const near = (set, i, j, t) => [-1, 0, 1].some(d => set.has(`${Math.min(i, j)} ${Math.max(i, j)} ${Math.round(t / 1000) + d}`));

  const all = await screenAll(crowd, start, end, limit), keys = new Set(all.map(e => `${e[0]} ${e[1]} ${Math.round(e[2] / 1000)}`));
  for (const k of truth.keys()) { const [i, j, t] = k.split(' ').map(Number); assert.ok(near(keys, i, j, t * 1000), `full search missed ${k}`); }
  for (const e of all) assert.ok(near(truth, e[0], e[1], e[2]), `full search invented ${e}`);

  for (let i = 0; i < n; i += 11) {
    const path = pathOf(orbits[i], start, end), mine = new Set();
    orbits.forEach((o, j) => { if (j !== i) for (const p of findPasses(orbits[i], path, o, start, end, limit)) mine.add(`${Math.min(i, j)} ${Math.max(i, j)} ${Math.round(p.t / 1000)}`); });
    for (const k of truth.keys()) { const [a, b, t] = k.split(' ').map(Number); if (a === i || b === i) assert.ok(near(mine, a, b, t * 1000), `single search missed ${k}`); }
  }
});

test('collision debris starts where the crash was and stays in orbit around it', () => {
  const a = new Float64Array([7000, 0, 0, 0, 7.5, 0]), b = new Float64Array([7000, 0, 0, 0, 0, 7.5]), c = new Breakup(a, b, start);
  assert.equal(c.n, pieceCount); assert.ok(pieceCount > 800 && pieceCount < 1000);
  const p = c.at(start);
  for (let i = 0; i < p.length; i += 3) assert.ok(Math.hypot(p[i] * EARTH - 7000, p[i + 1] * EARTH, p[i + 2] * EARTH) < 1);
  const q = c.at(start + 36e5); let alive = 0;
  for (let i = 0; i < q.length; i += 3) { const r = Math.hypot(q[i], q[i + 1], q[i + 2]); if (r) { alive++; assert.ok(r > 1 && r < 12); } }
  assert.ok(alive > c.n * 0.6);
  assert.ok(c.low < 622 && c.high > 622);
});
