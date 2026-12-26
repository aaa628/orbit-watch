// Downloads today's catalogue from CelesTrak, searches it for close approaches and
// writes the compact files the app loads. CelesTrak updates every two hours and asks
// for no more than one download per update, so files are kept in .cache for that long.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { makeOrbit, packRow, stateAt } from '../src/orbits.js';
import { screenAll } from './screen.js';

const cache = new URL('../.cache/', import.meta.url), out = new URL('../public/data/', import.meta.url);
await mkdir(cache, { recursive: true }); await mkdir(out, { recursive: true });

async function get(name, url, hours = 2) {
  const file = new URL(name, cache);
  const age = await stat(file).then(s => (Date.now() - s.mtimeMs) / 3.6e6, () => Infinity);
  if (age > hours) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFile(file);
}
const gp = 'https://celestrak.org/NORAD/elements/gp.php?FORMAT=json&';
const json = async (name, query) => JSON.parse(await get(`${name}.json`, gp + query));

const lists = [await json('active', 'GROUP=active'), await json('stations', 'GROUP=stations'), await json('rocket-bodies', 'NAME=R/B'), await json('debris', 'NAME=DEB')];
for (const g of ['fengyun-1c-debris', 'cosmos-1408-debris', 'iridium-33-debris', 'cosmos-2251-debris']) lists.push(await json(g, `GROUP=${g}`));

const satcat = new Map();
for (const line of String(await get('satcat.csv', 'https://celestrak.org/pub/satcat.csv', 24)).trim().split('\n').slice(1)) {
  // Names can hold commas, so read the fixed columns from the right.
  const c = line.trim().split(','), at = c.length - 17;
  satcat.set(Number(c[2 + at]), { type: c[3 + at], owner: c[5 + at], launched: c[6 + at], rcs: c[13 + at] });
}

const TYPES = { PAY: 0, 'R/B': 2, DEB: 3 };
const now = Date.now(), state = new Float64Array(6), seen = new Map(), owners = [], rows = [];
for (const o of lists.flat()) {
  const old = seen.get(o.NORAD_CAT_ID);
  if (!old || old.EPOCH < o.EPOCH) seen.set(o.NORAD_CAT_ID, o);
}
for (const o of [...seen.values()].sort((a, b) => a.NORAD_CAT_ID - b.NORAD_CAT_ID)) {
  if (!stateAt(makeOrbit(packRow(o)), now, state)) continue;
  const s = satcat.get(o.NORAD_CAT_ID) ?? {};
  let type = TYPES[s.type] ?? (/\bDEB\b/.test(o.OBJECT_NAME) ? 3 : /R\/B/.test(o.OBJECT_NAME) ? 2 : 0);
  if (type === 0 && /^STARLINK/.test(o.OBJECT_NAME)) type = 1;
  const owner = s.owner || 'TBD';
  if (!owners.includes(owner)) owners.push(owner);
  rows.push([o.NORAD_CAT_ID, o.OBJECT_NAME, o.OBJECT_ID, type, owners.indexOf(owner), s.launched ?? '', ...packRow(o)]);
}
const index = new Map(rows.map((r, i) => [r[0], i]));
const orbit = id => makeOrbit(rows[index.get(id)].slice(6));

// Every pass within 5 km in the next three days. Those within 1 km are kept for the app.
const HOURS = Number(process.env.HOURS ?? 72);
const start = Math.floor(now / 3.6e6) * 3.6e6, end = start + HOURS * 3.6e6;
const began = Date.now();
// Starlink satellites steer around each other all the time, which orbit data can't foresee,
// so passes between two of them would be false alarms.
const starlink = i => rows[i][3] === 1;
const found = (await screenAll(rows.map(r => r.slice(6)), start, end, 5)).filter(e => !(starlink(e[0]) && starlink(e[1])));
const close = found.filter(e => e[3] < 1).map(([i, j, t, km, kms]) => [i, j, Math.round(t * 1000) / 1000, +km.toFixed(4), +kms.toFixed(3)]);

const times = rows.map(r => Date.parse(r[6] + 'Z')).sort((a, b) => a - b);
const catalogue = { made: new Date(now).toISOString(), median: new Date(times[times.length >> 1]).toISOString(), owners, rows };
await writeFile(new URL('catalogue.json', out), JSON.stringify(catalogue).replace(/\],\[/g, '],\n['));
await writeFile(new URL('passes.json', out), JSON.stringify({ start, end, within5km: found.length, rows: close }).replace(/\],\[/g, '],\n['));

console.log(`${rows.length} objects:`, ['satellites', 'Starlink', 'rocket bodies', 'debris'].map((n, t) => `${rows.filter(r => r[3] === t).length} ${n}`).join(', '));
console.log(`${(rows.length * (rows.length - 1) / 2e6).toFixed(0)} million pairs over ${HOURS} hours in ${Math.round((Date.now() - began) / 1000)} s: ${found.length} passes within 5 km, ${close.length} within 1 km.`);

// Real stars down to magnitude 6, about what the eye can see.
const stars = await get('hyg.csv', 'https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/v3/hyg_v38.csv.gz', 1e6);
const table = String(stars[0] === 0x1f ? gunzipSync(stars) : stars).split('\n').map(l => l.replace(/"/g, '').split(','));
const col = Object.fromEntries(table[0].map((n, i) => [n.trim(), i]));
const bright = table.slice(1).filter(r => r[col.mag] && +r[col.mag] < 6 && +r[col.mag] > -20).map(r => [+(+r[col.ra] * 15).toFixed(3), +(+r[col.dec]).toFixed(3), +r[col.mag], +(+r[col.ci] || 0).toFixed(2)]);
await writeFile(new URL('stars.json', out), JSON.stringify(bright));
console.log(`${bright.length} stars.`);
