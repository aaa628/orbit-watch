// Works out where a share of the catalogue is at a given moment, and hunts for close passes.
import { EARTH, makeOrbit, stateAt, pathOf, findPasses } from './orbits.js';

let orbits = [], first = 0, job = 0;
const s = new Float64Array(6);

self.onmessage = async ({ data: m }) => {
  if (m.type === 'load') {
    orbits = m.rows.map(r => makeOrbit(r)); first = m.first;
    self.postMessage({ type: 'ready' });
  } else if (m.type === 'frame') {
    const out = new Float32Array(orbits.length * 6);
    for (let i = 0; i < orbits.length; i++) if (stateAt(orbits[i], m.t, s)) for (let k = 0; k < 6; k++) out[i * 6 + k] = s[k] / EARTH;
    self.postMessage({ type: 'frame', key: m.key, first, out }, [out.buffer]);
  } else if (m.type === 'check') {
    const mine = ++job, target = makeOrbit(m.row), path = pathOf(target, m.start, m.end);
    for (let i = 0; path && i < orbits.length;) {
      const found = [];
      for (const stop = Math.min(orbits.length, i + 400); i < stop; i++) {
        if (first + i !== m.index) for (const p of findPasses(target, path, orbits[i], m.start, m.end, m.limit)) if (p.kms > 0.5) found.push({ ...p, other: first + i });
      }
      self.postMessage({ type: 'checked', key: m.key, first, found, share: i / orbits.length });
      await new Promise(r => setTimeout(r)); // Let frames through between batches.
      if (mine !== job) return;
    }
    if (!path) self.postMessage({ type: 'checked', key: m.key, first, found: [], share: 1 });
  }
};
