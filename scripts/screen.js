// Checks every tracked object against every other one and lists all close approaches.
// Testing 435 million pairs directly would take days. Instead, space is cut into cubes a
// little wider than two objects can close in half a step, so that only neighbours are compared.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { makeOrbit, stateAt, closestApproach } from '../src/orbits.js';

const COARSE = 60, STEP = 10, HALF = STEP / 2; // seconds
const FASTEST = 15.8, CELL = FASTEST * HALF + 6; // km/s, km
const TABLE = 1 << 17;

function screenChunk({ orbits, start, end, limit }) {
  const recs = orbits.map(o => makeOrbit(o)), n = recs.length, found = [];
  let p = new Float64Array(n * 6), q = new Float64Array(n * 6);
  const okP = new Uint8Array(n), okQ = new Uint8Array(n);
  const pos = new Float64Array(n * 3), vel = new Float64Array(n * 3), cell = new Int32Array(n * 3);
  const head = new Int32Array(TABLE), next = new Int32Array(n);
  const hash = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & (TABLE - 1);
  const fill = (t, s, ok) => { for (let i = 0; i < n; i++) ok[i] = stateAt(recs[i], t, s, i * 6) ? 1 : 0; };
  fill(start, p, okP);

  for (let t0 = start; t0 < end; t0 += COARSE * 1000) {
    fill(t0 + COARSE * 1000, q, okQ);
    for (let s = 0; s < COARSE; s += STEP) {
      const u = s / COARSE, u2 = u * u, u3 = u2 * u, h = COARSE;
      const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
      const t = t0 + s * 1000;
      head.fill(-1);
      for (let i = 0; i < n; i++) {
        if (!okP[i] || !okQ[i]) continue;
        const i3 = i * 3, i6 = i * 6;
        for (let k = 0; k < 3; k++) {
          pos[i3 + k] = a * p[i6 + k] + b * p[i6 + 3 + k] + c * q[i6 + k] + d * q[i6 + 3 + k];
          vel[i3 + k] = p[i6 + 3 + k] * (1 - u) + q[i6 + 3 + k] * u;
          cell[i3 + k] = Math.floor(pos[i3 + k] / CELL);
        }
        // Look for neighbours among the objects already placed, then join them.
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
          const cx = cell[i3] + x, cy = cell[i3 + 1] + y, cz = cell[i3 + 2] + z;
          for (let j = head[hash(cx, cy, cz)]; j >= 0; j = next[j]) {
            const j3 = j * 3;
            if (cell[j3] !== cx || cell[j3 + 1] !== cy || cell[j3 + 2] !== cz) continue;
            const rx = pos[i3] - pos[j3], ry = pos[i3 + 1] - pos[j3 + 1], rz = pos[i3 + 2] - pos[j3 + 2];
            const vx = vel[i3] - vel[j3], vy = vel[i3 + 1] - vel[j3 + 1], vz = vel[i3 + 2] - vel[j3 + 2];
            const vv = vx * vx + vy * vy + vz * vz;
            if (vv < 0.25) continue; // Docked, or flying in formation.
            const w = -(rx * vx + ry * vy + rz * vz) / vv;
            if (w < -HALF - 0.2 || w > HALF + 0.2) continue;
            const mx = rx + vx * w, my = ry + vy * w, mz = rz + vz * w;
            if (mx * mx + my * my + mz * mz > (limit + 0.5) ** 2) continue;
            const e = closestApproach(recs[i], recs[j], t + w * 1000);
            if (e && e.km <= limit && e.kms >= 0.5 && e.t >= start && e.t < end) found.push([j, i, e.t, e.km, e.kms]);
          }
        }
        const k = hash(cell[i3], cell[i3 + 1], cell[i3 + 2]);
        next[i] = head[k]; head[k] = i;
      }
    }
    [p, q] = [q, p]; okP.set(okQ);
    parentPort?.postMessage({ done: 1 });
  }
  return found;
}

if (!isMainThread) parentPort.postMessage({ found: screenChunk(workerData) });

// Returns [i, j, time, km, km/s] for every pass within `limit` km, in time order.
export async function screenAll(orbits, start, end, limit, onProgress = () => {}) {
  const n = availableParallelism(), size = Math.ceil((end - start) / n / 60000) * 60000, steps = Math.ceil((end - start) / 60000);
  let done = 0;
  const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { orbits, start: start + k * size, end: Math.min(end, start + (k + 1) * size), limit } });
    w.on('message', m => m.found ? ok(m.found) : onProgress(++done / steps));
    w.on('error', fail);
  })));
  // Two neighbouring steps can both find the same pass.
  const all = parts.flat().sort((x, y) => x[2] - y[2]), last = new Map();
  return all.filter(e => {
    const key = `${e[0]} ${e[1]}`, near = e[2] - (last.get(key) ?? -Infinity) < 3000;
    last.set(key, e[2]);
    return !near;
  });
}
