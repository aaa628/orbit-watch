import { EARTH, MU, makeOrbit, stateAt } from './orbits.js';

export const KINDS = [
  { one: 'Satellite', many: 'Satellites', colour: '#8ff0d0' },
  { one: 'Starlink satellite', many: 'Starlink', colour: '#6fb1ff' },
  { one: 'Rocket body', many: 'Rocket bodies', colour: '#f5e27a' },
  { one: 'Debris', many: 'Debris', colour: '#ff9d5c' },
];
const OWNERS = { US: 'United States', CIS: 'Russia or the former USSR', PRC: 'China', UK: 'United Kingdom', FR: 'France', JPN: 'Japan', IND: 'India', ESA: 'European Space Agency', ESRO: 'European Space Agency', GER: 'Germany', CA: 'Canada', IT: 'Italy', SKOR: 'South Korea', SPN: 'Spain', BRAZ: 'Brazil', AUS: 'Australia', ARGN: 'Argentina', ISRA: 'Israel', TURK: 'Türkiye', UAE: 'United Arab Emirates', FIN: 'Finland', LUXE: 'Luxembourg', NOR: 'Norway', SES: 'SES', ITSO: 'Intelsat', GLOB: 'Globalstar', ORB: 'Orbcomm', EUTE: 'Eutelsat', EUME: 'EUMETSAT', ISS: 'International partners', SING: 'Singapore', INDO: 'Indonesia', SAUD: 'Saudi Arabia', IRAN: 'Iran', PAKI: 'Pakistan', EGYP: 'Egypt', NETH: 'Netherlands', SWED: 'Sweden', DEN: 'Denmark', POL: 'Poland', CBERS: 'China and Brazil', FRIT: 'France and Italy', TWN: 'Taiwan', ROC: 'Taiwan', MALA: 'Malaysia', THAI: 'Thailand', KAZ: 'Kazakhstan', UKR: 'Ukraine', SWTZ: 'Switzerland', BEL: 'Belgium', NKOR: 'North Korea', NZ: 'New Zealand', MEX: 'Mexico', STCT: 'Singapore and Taiwan' };
const NICKNAMES = { 25544: 'International Space Station', 20580: 'Hubble Space Telescope', 48274: 'Tiangong space station' };

const tidy = s => s.replace(/\s+/g, ' ').trim().replace(/\bDEB\b/, 'debris').replace(/R\/B/, 'rocket body')
  .replace(/\b[A-Z][A-Z]{3,}\b/g, w => /^(NOAA|IRNSS|GSAT|CBERS|COSMO)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase());

export async function loadJson(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const reader = res.body.getReader(), parts = [];
  for (let r; !(r = await reader.read()).done;) { parts.push(r.value); onBytes?.(r.value.length); }
  return JSON.parse(await new Blob(parts).text());
}

export class Catalogue {
  constructor(data, passes) {
    this.made = Date.parse(data.made);
    this.rows = data.rows;
    this.size = data.rows.length;
    this.owners = data.owners;
    this.start = passes.start; this.end = passes.end; this.within5km = passes.within5km;
    this.passes = passes.rows.map(([a, b, t, km, kms], id) => ({ id, a, b, t, km, kms }));
    this.orbits = new Map();
    this.kinds = Uint8Array.from(data.rows, r => r[3]);
    this.names = data.rows.map(r => NICKNAMES[r[0]] ?? tidy(r[1]));
    this.lower = data.rows.map((r, i) => `${this.names[i]} ${r[1]} ${r[0]}`.toLowerCase());
  }
  orbit(i) {
    if (!this.orbits.has(i)) this.orbits.set(i, makeOrbit(this.rows[i].slice(6), this.rows[i][0]));
    return this.orbits.get(i);
  }
  count(kind) { return this.kinds.reduce((n, k) => n + (k === kind), 0); }
  identity(i) { return { kind: this.kinds[i], number: this.rows[i][0], name: this.names[i], high: this.orbit(i).high - EARTH }; }
  find(id) { return this.rows.findIndex(r => r[0] === id); }

  search(text, max = 8) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean), hits = [];
    if (!words.length) return hits;
    for (let i = 0; i < this.size; i++) {
      const s = this.lower[i];
      if (words.every(w => s.includes(w))) hits.push([s.startsWith(words[0]) ? 0 : 1, this.kinds[i], i]);
    }
    return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, max).map(h => h[2]);
  }

  facts(i, ms) {
    const r = this.rows[i], o = this.orbit(i), s = new Float64Array(6);
    const alive = stateAt(o, ms, s);
    return {
      id: r[0], name: this.names[i], kind: KINDS[r[3]].one, owner: OWNERS[this.owners[r[4]]] ?? 'Not listed',
      launched: r[5], high: o.high - EARTH, low: o.low - EARTH, tilt: r[9],
      minutes: 1440 / r[7], altitude: alive ? Math.hypot(s[0], s[1], s[2]) - EARTH : NaN, speed: Math.hypot(s[3], s[4], s[5]),
    };
  }

  // How many working satellites have orbits that pass through a band of altitudes.
  sharing(low, high) {
    let n = 0;
    for (let i = 0; i < this.size; i++) {
      if (this.kinds[i] > 1) continue;
      const a = Math.cbrt(MU / (this.rows[i][7] * 2 * Math.PI / 86400) ** 2), e = this.rows[i][8];
      if (a * (1 - e) - EARTH <= high && a * (1 + e) - EARTH >= low) n++;
    }
    return n;
  }
}
