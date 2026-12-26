// Compares our answers with CelesTrak's own close-approach predictions (SOCRATES).
// Only pairs where both sides used the same orbit measurements are a fair test, so the
// rest are skipped. Run `npm run data` first.
import { readFile, stat, writeFile } from 'node:fs/promises';
import { makeOrbit, closestApproach } from '../src/orbits.js';

const file = new URL('../.cache/socrates.csv', import.meta.url);
if (await stat(file).then(s => Date.now() - s.mtimeMs > 72e5, () => true)) {
  const res = await fetch('https://celestrak.org/SOCRATES/sort-minRange.csv');
  if (!res.ok) throw new Error(`CelesTrak answered ${res.status}`);
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
}
const cat = JSON.parse(await readFile(new URL('../public/data/catalogue.json', import.meta.url)));
const orbits = new Map(cat.rows.map(r => [r[0], makeOrbit(r.slice(6))]));
const same = (o, t, days) => Math.abs((t - o.epochMs) / 864e5 - days) < 0.002;

const km = [], ms = []; let total = 0, agree = 0;
for (const line of String(await readFile(file)).trim().split('\n').slice(1)) {
  const [idA, , ageA, idB, , ageB, when, range, speed] = line.split(','), a = orbits.get(+idA), b = orbits.get(+idB);
  total++;
  if (!a || !b || speed < 0.5) continue;
  const t = Date.parse(when.replace(' ', 'T') + 'Z');
  if (!same(a, t, ageA) || !same(b, t, ageB)) continue;
  const c = closestApproach(a, b, t);
  km.push(c ? Math.abs(c.km - range) : Infinity); ms.push(c ? Math.abs(c.t - t) : Infinity);
  if (km.at(-1) < 0.05 && ms.at(-1) < 50) agree++;
}
const at = (list, f) => list.sort((x, y) => x - y)[Math.floor(list.length * f)];
console.log(`${total} CelesTrak predictions, ${km.length} made from the same orbits as ours.`);
console.log(`${(100 * agree / km.length).toFixed(2)}% agree within 50 m and 50 ms.`);
console.log(`Typical difference ${(at(km, 0.5) * 1000).toFixed(1)} m and ${at(ms, 0.5).toFixed(1)} ms; 99 in 100 are within ${(at(km, 0.99) * 1000).toFixed(1)} m.`);
