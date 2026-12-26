// Spacecraft for the close-up views. Famous ones use NASA's own 3D models; other satellites
// borrow a similar NASA model. Starlink, rocket bodies and debris are built here from scratch.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------- Surfaces ----------

// Real insulation foil is a mass of small creases, each catching the light differently.
function crumple(material, size = 26, strength = 0.34) {
  material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLocal;
      vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
      vec3 crease(vec3 p) { vec3 i = floor(p), f = fract(p), id = i; float best = 9.;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + hash3(i + g) - f; float d = dot(r, r); if (d < best) { best = d; id = i + g; } }
        return hash3(id + 7.3) - .5; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + (crease(vLocal * ${size.toFixed(1)}) + .55 * crease(vLocal * ${(size * 2.7).toFixed(1)} + 4.)) * ${strength.toFixed(2)} * 1.6);`);
  };
  material.customProgramCacheKey = () => `foil${size}/${strength}`;
  return material;
}
const std = (color, metalness, roughness, more) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...more });
const gold = crumple(std('#e0a040', 1, 0.27)), silver = crumple(std('#d8dce2', 1, 0.24), 24, 0.26);
const white = std('#e4e6e9', 0.05, 0.5), steel = std('#a4abb5', 0.95, 0.32), black = std('#111318', 0.25, 0.6), graphite = std('#2b2f36', 0.55, 0.42), copper = std('#b8703f', 0.95, 0.35);

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const texture = (c, colour = true) => { const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 12; return t; };
const lazy = make => { let v; return () => v ??= make(); };
const random = seed => { let s = (seed * 7919 + 12345) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// Solar cells: dark blue tiles with clipped corners, silver threads and visible gaps.
const cellSkin = lazy(() => {
  const n = 8, u = 128, r = random(3);
  const map = texture(canvas(n * u, n * u, x => {
    x.fillStyle = '#5b6278'; x.fillRect(0, 0, n * u, n * u);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const X = i * u + 3, Y = j * u + 3, w = u - 6, k = 13, v = r();
      const g = x.createLinearGradient(X, Y, X + w, Y + w); g.addColorStop(0, `hsl(${222 + v * 10} 62% ${15 + v * 5}%)`); g.addColorStop(1, `hsl(${228 + v * 8} 68% ${8 + v * 3}%)`);
      x.fillStyle = g; x.beginPath(); x.moveTo(X + k, Y); x.lineTo(X + w - k, Y); x.lineTo(X + w, Y + k); x.lineTo(X + w, Y + w - k); x.lineTo(X + w - k, Y + w); x.lineTo(X + k, Y + w); x.lineTo(X, Y + w - k); x.lineTo(X, Y + k); x.fill();
      x.fillStyle = 'rgba(200,212,235,.13)'; for (let q = 6; q < w; q += 7) x.fillRect(X, Y + q, w, 1);
      x.fillStyle = 'rgba(190,200,222,.3)'; for (const q of [0.25, 0.5, 0.75]) x.fillRect(X + w * q - 1, Y, 2, w);
    }
  }));
  const rough = texture(canvas(256, 256, x => { x.fillStyle = 'rgb(0,60,150)'; x.fillRect(0, 0, 256, 256); x.fillStyle = 'rgb(0,150,230)'; for (let i = 0; i < 8; i++) { x.fillRect(i * 32 - 1, 0, 2, 256); x.fillRect(0, i * 32 - 1, 256, 2); } }), false);
  return { map, rough };
});
function cells(across, up) {
  const s = cellSkin(), one = t => { const c = t.clone(); c.repeat.set(across / 8, up / 8); c.needsUpdate = true; return c; };
  return std('#ffffff', 1, 1, { map: one(s.map), metalnessMap: one(s.rough), roughnessMap: one(s.rough) });
}

// ---------- Parts ----------

const X = Math.PI / 2;
const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
const box = (x, y, z, r = Math.min(x, y, z) * 0.14) => new RoundedBoxGeometry(x, y, z, 2, r);
const rod = (r, l, r2 = r, n = 20) => new THREE.CylinderGeometry(r2, r, l, n);
const ball = (r, from = 0, to = Math.PI) => new THREE.SphereGeometry(r, 40, 24, 0, Math.PI * 2, from, to);
const turned = (points, n = 64) => new THREE.LatheGeometry((points.at(-1)[1] < points[0][1] ? [...points].reverse() : points).map(p => new THREE.Vector2(...p)), n);
const wire = (g, points, r, mat) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 28, r, 8), mat);

// A folding solar wing: framed leaves, hinges between them and a gentle zigzag from unfolding.
function wing(width, leaf, count, across, up) {
  const g = new THREE.Group(), face = cells(across, up);
  for (let i = 0; i < count; i++) {
    const leafy = new THREE.Group(); leafy.position.y = (i + 0.5) * leaf; leafy.rotation.x = (i % 2 ? -1 : 1) * 0.035; g.add(leafy);
    add(leafy, box(width, leaf * 0.975, 0.007, 0.002), graphite); add(leafy, new THREE.PlaneGeometry(width * 0.985, leaf * 0.95), face, 0, 0, 0.0042);
    add(leafy, new THREE.PlaneGeometry(width * 0.985, leaf * 0.95), std('#c08a55', 0.1, 0.55), 0, 0, -0.0042, 0, Math.PI);
    for (const s of [-0.36, 0, 0.36]) { add(leafy, box(0.008, leaf * 0.95, 0.006, 0.001), steel, s * width, 0, -0.007); add(leafy, rod(0.006, 0.035), steel, s * width, leaf / 2, 0, 0, 0, X); }
  }
  return g;
}

const arraySkin = lazy(() => texture(canvas(512, 512, (x, w) => {
  x.fillStyle = '#dfe2e6'; x.fillRect(0, 0, w, w); x.strokeStyle = 'rgba(90,98,110,.55)';
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { x.beginPath(); x.arc(i * 32 + (j % 2 ? 32 : 16), j * 32 + 16, 9, 0, 7); x.stroke(); }
})));

function starlink(second) {
  const g = new THREE.Group(), W = second ? 0.62 : 0.56, H = second ? 0.42 : 0.28;
  add(g, box(W, H, 0.028), white); add(g, box(W * 1.01, H * 0.2, 0.031, 0.004), graphite, 0, H * 0.32, 0);
  // The Earth-facing side: flat antennas that steer their beams without moving.
  const face = std('#ffffff', 0.1, 0.42, { map: arraySkin() }), n = second ? 3 : 4;
  for (let i = 0; i < n; i++) { const x = W * ((i + 0.5) / n - 0.5) * 0.94; add(g, box(W / n * 0.86, H * 0.52, 0.007, 0.002), graphite, x, -H * 0.13, -0.016); add(g, new THREE.PlaneGeometry(W / n * 0.8, H * 0.47), face, x, -H * 0.13, -0.0202, 0, Math.PI); }
  for (const s of [-1, 1]) {
    // Dishes for ground stations, and the laser links to neighbouring satellites.
    const dish = add(g, turned([[0, 0], [0.018, 0.003], [0.036, 0.012], [0.044, 0.02], [0.042, 0.021], [0.02, 0.006], [0, 0.003]], 40), white, s * W * 0.36, H * 0.33, -0.05, -X - 0.25, 0, s * 0.2); dish.material.side = THREE.DoubleSide;
    add(g, rod(0.007, 0.034), steel, s * W * 0.36, H * 0.33, -0.032, X); add(g, rod(0.004, 0.02), black, s * W * 0.36, H * 0.33, -0.068, X);
    add(g, box(0.04, 0.034, 0.03), graphite, s * W * 0.43, -H * 0.36, 0.03); add(g, rod(0.014, 0.03, 0.014, 28), black, s * W * 0.43, -H * 0.44, 0.032); add(g, rod(0.0115, 0.002), std('#5b2130', 0.9, 0.08), s * W * 0.43, -H * 0.44 - 0.016, 0.032);
  }
  add(g, box(W * 0.5, H * 0.4, 0.02), silver, -W * 0.08, -H * 0.1, 0.022); add(g, box(0.07, 0.05, 0.026), steel, W * 0.26, H * 0.1, 0.025); add(g, box(0.05, 0.09, 0.022), gold, W * 0.26, -H * 0.12, 0.023);
  add(g, rod(0.021, 0.025, 0.017, 32), graphite, 0, -H / 2 - 0.012, 0); add(g, new THREE.TorusGeometry(0.016, 0.003, 10, 32), copper, 0, -H / 2 - 0.025, 0, X);
  for (const s of [-0.1, 0.02, 0.12]) wire(g, [[W * s, H * 0.12, 0.028], [W * (s + 0.05), H * 0.2, 0.034], [W * (s + 0.12), H * 0.16, 0.03], [W * 0.24, H * 0.12, 0.036]], 0.0022, black);
  if (second) for (const s of [-1, 1]) {
    const w = wing(0.4, 0.105, 9, 14, 4); w.rotation.z = -s * X; w.position.set(s * (W / 2 + 0.06), 0, 0.02); g.add(w);
    add(g, rod(0.011, 0.075), steel, s * (W / 2 + 0.03), 0, 0.016, 0, 0, X); add(g, box(0.035, 0.09, 0.03), graphite, s * (W / 2 + 0.008), 0, 0.016);
  } else {
    const w = wing(W * 0.98, 0.115, 10, 18, 4); w.position.set(0, H / 2 + 0.07, 0.035); w.rotation.x = 0.1; g.add(w);
    add(g, rod(0.011, 0.085), steel, 0, H / 2 + 0.035, 0.022, 0.15); add(g, box(0.1, 0.03, 0.03), graphite, 0, H / 2 + 0.004, 0.018);
  }
  return g;
}

// A tank skin with weld lines, rivets, faded paint and scorched streaks.
const tankSkin = lazy(() => {
  const r = random(11), W = 2048, H = 1024;
  const seams = (x, shade) => { x.fillStyle = shade; for (const y of [0.13, 0.31, 0.5, 0.69, 0.87]) x.fillRect(0, y * H, W, 4); for (let i = 0; i < 8; i++) x.fillRect(i * 256 + 90, (0.13 + 0.185 * (i % 4)) * H, 3, 0.185 * H); };
  const map = texture(canvas(W, H, x => {
    x.fillStyle = '#d9dad8'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { const v = r(); x.fillStyle = v > 0.5 ? `rgba(255,253,246,${r() * 0.07})` : `rgba(92,78,62,${r() * 0.06})`; x.fillRect(r() * W, r() * H, 20 + r() * 220, 6 + r() * 60); }
    for (let i = 0; i < 120; i++) { const X0 = r() * W, l = 100 + r() * 520, g = x.createLinearGradient(0, H, 0, H - l); g.addColorStop(0, `rgba(44,34,28,${0.1 + r() * 0.24})`); g.addColorStop(1, 'rgba(44,34,28,0)'); x.fillStyle = g; x.fillRect(X0, H - l, 4 + r() * 46, l); }
    seams(x, 'rgba(70,72,76,.55)'); x.fillStyle = 'rgba(60,62,66,.5)'; for (const y of [0.145, 0.325, 0.515, 0.705, 0.885]) for (let i = 0; i < 256; i++) x.fillRect(i * 8, y * H, 2, 2);
    for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(30,28,28,${0.3 + r() * 0.4})`; x.beginPath(); x.arc(r() * W, r() * H, 1 + r() * 2.5, 0, 7); x.fill(); }
  }));
  const bump = texture(canvas(W, H, x => { x.fillStyle = '#808080'; x.fillRect(0, 0, W, H); for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.05)`; x.beginPath(); x.ellipse(r() * W, r() * H, 20 + r() * 90, 10 + r() * 40, 0, 0, 7); x.fill(); } seams(x, '#d8d8d8'); }), false);
  return { map, bump };
});
function rocket() {
  const g = new THREE.Group(), skin = tankSkin(), R = 0.2, tank = std('#ffffff', 0.25, 0.5, { map: skin.map, bumpMap: skin.bump, bumpScale: 1.4 });
  add(g, new THREE.CylinderGeometry(R, R, 0.86, 96, 1, true), tank);
  add(g, turned([[R, 0], [R * 0.985, 0.03], [R * 0.9, 0.068], [R * 0.7, 0.098], [R * 0.45, 0.112]]), silver, 0, 0.43, 0);
  // Payload adapter: the ring the satellite was once bolted to.
  add(g, turned([[R * 0.5, 0], [R * 0.4, 0.075], [R * 0.44, 0.08], [R * 0.44, 0.092], [R * 0.36, 0.092], [R * 0.36, 0.06], [R * 0.46, 0]]), graphite, 0, 0.535, 0).material.side = THREE.DoubleSide;
  for (let i = 0; i < 24; i++) add(g, rod(0.0035, 0.01, 0.0035, 8), steel, Math.cos(i * Math.PI / 12) * R * 0.41, 0.631, Math.sin(i * Math.PI / 12) * R * 0.41);
  for (const y of [0.425, 0.24, -0.16, -0.425]) add(g, new THREE.TorusGeometry(R + 0.001, 0.0055, 12, 96), steel, 0, y, 0, X);
  add(g, box(0.034, 0.8, 0.022), white, 0, 0, R + 0.008); add(g, box(0.02, 0.62, 0.014), graphite, 0.112, -0.05, R * 0.84, 0, 0.6);
  for (let i = 0; i < 7; i++) add(g, box(0.042, 0.012, 0.027, 0.002), steel, 0, -0.36 + i * 0.12, R + 0.008);
  // The engine bay: helium bottles, pipes, struts and the bell.
  add(g, turned([[R, 0], [R * 0.99, -0.03], [R * 0.8, -0.075], [R * 0.48, -0.105], [0, -0.115]]), gold, 0, -0.43, 0);
  add(g, turned([[0.045, 0], [0.07, -0.02], [0.07, -0.05], [0.042, -0.08]]), steel, 0, -0.53, 0);
  const bell = [[0.036, 0], [0.034, -0.012], [0.05, -0.045], [0.082, -0.105], [0.113, -0.18], [0.137, -0.26], [0.152, -0.345]];
  add(g, turned([...bell, [0.156, -0.345], ...bell.slice(1).reverse().map(([r, y]) => [r + 0.004, y])], 96), std('#6b5a50', 0.9, 0.36, { side: THREE.DoubleSide }), 0, -0.6, 0);
  for (const [r, y] of [[0.055, -0.045], [0.087, -0.105], [0.118, -0.18], [0.142, -0.26], [0.157, -0.343]]) add(g, new THREE.TorusGeometry(r, 0.0036, 10, 80), copper, 0, -0.6 + y, 0, X);
  add(g, rod(0.03, 0.075), steel, 0.082, -0.575, 0.012, 0.1, 0, 0.1); add(g, rod(0.021, 0.055), copper, 0.082, -0.625, 0.014); add(g, box(0.05, 0.04, 0.045), graphite, -0.075, -0.575, 0.03);
  wire(g, [[0.09, -0.5, 0.04], [0.13, -0.54, 0.05], [0.12, -0.61, 0.03], [0.06, -0.63, 0.01]], 0.0095, steel); wire(g, [[-0.1, -0.49, 0.02], [-0.12, -0.56, 0.05], [-0.08, -0.62, 0.05], [-0.045, -0.64, 0.02]], 0.007, copper); wire(g, [[-0.02, -0.52, -0.1], [-0.05, -0.58, -0.11], [-0.03, -0.64, -0.06]], 0.006, black);
  for (let i = 0; i < 4; i++) {
    const a = i * X + 0.62, c = Math.cos(a), s = Math.sin(a);
    add(g, ball(0.04), i % 2 ? copper : graphite, c * 0.148, -0.535, s * 0.148); wire(g, [[c * 0.148, -0.5, s * 0.148], [c * 0.12, -0.52, s * 0.12], [c * 0.06, -0.57, s * 0.06]], 0.004, steel);
    const q = i * X + 0.2; wire(g, [[Math.cos(q) * 0.16, -0.48, Math.sin(q) * 0.16], [Math.cos(q) * 0.1, -0.56, Math.sin(q) * 0.1], [Math.cos(q) * 0.066, -0.665, Math.sin(q) * 0.066]], 0.005, steel);
    // Small thrusters that once kept it pointing the right way.
    const pod = new THREE.Group(); pod.rotation.y = i * X + 0.8; g.add(pod); add(pod, box(0.05, 0.06, 0.03), white, 0, 0.35, R + 0.012); for (const d of [-1, 1]) add(pod, rod(0.011, 0.024, 0.005, 20), graphite, d * 0.034, 0.35, R + 0.016, 0, 0, d * X);
  }
  return g;
}

const combSkin = lazy(() => texture(canvas(512, 512, (x, w) => {
  x.fillStyle = '#5a5e66'; x.fillRect(0, 0, w, w); x.strokeStyle = '#c6cad1'; x.lineWidth = 2.2; const a = 16, h = a * Math.sqrt(3);
  for (let i = -1; i < w / (a * 1.5) + 1; i++) for (let j = -1; j < w / h + 1; j++) { x.beginPath(); for (let k = 0; k < 7; k++) x.lineTo(i * a * 1.5 + a * Math.cos(k * 1.0472), j * h + (i % 2 ? h / 2 : 0) + a * Math.sin(k * 1.0472)); x.stroke(); }
})));
// A piece torn from a spacecraft: a bent honeycomb panel with foil, ribs and wires hanging off.
function debris(seed) {
  const r = random(seed), g = new THREE.Group(), N = 72, cut = [], bend = 0.5 + r() * 0.8, twist = (r() - 0.5) * 1.3, long = 0.42 + r() * 0.16, tall = 0.27 + r() * 0.13;
  for (let i = 0; i < N; i++) cut.push(0.9 + r() * 0.09 - (r() > 0.88 ? 0.2 + r() * 0.3 : 0));
  const edge = a => { const t = (a / (2 * Math.PI) + 1) % 1 * N, i = Math.floor(t) % N; return cut[i] + (cut[(i + 1) % N] - cut[i]) * (t % 1); };
  const warp = (x, y, z) => [x, y, z + bend * x * x + twist * x * y + 0.022 * Math.sin(x * 17 + seed) * Math.cos(y * 13)];
  const sheet = (scale, z, wrinkle = 0) => {
    const rings = 26, around = 288, p = [], uv = [], ix = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
      const a = j / around * Math.PI * 2, box01 = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.94, q = Math.min(i / rings, edge(a)) * scale * box01, x = Math.cos(a) * q * long, y = Math.sin(a) * q * tall;
      p.push(...warp(x, y, z + wrinkle * Math.sin(x * 31 + y * 22 + seed) * (i / rings) + wrinkle * 2 * (i / rings) ** 4)); uv.push(x * 2.2, y * 2.2);
      if (i < rings && j < around) { const k = i * (around + 1) + j; ix.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals(); return geo;
  };
  const two = m => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.side = THREE.DoubleSide; return c; };
  add(g, sheet(1, 0.011), std('#c4c8ce', 0.85, 0.36, { side: THREE.DoubleSide })); add(g, sheet(0.985, 0), std('#ffffff', 0.7, 0.45, { map: combSkin(), side: THREE.DoubleSide })); add(g, sheet(0.8, -0.011), two(std('#8f959e', 0.85, 0.4)));
  add(g, sheet(0.66 + r() * 0.12, 0.026, 0.012), two(r() > 0.35 ? gold : silver));
  for (const y of [-0.45, 0.4]) wire(g, [-0.92, -0.4, 0.1, 0.5, 0.8 + r() * 0.3].map(t => warp(t * long * 0.8, y * tall, -0.026)), 0.011, steel);
  add(g, box(0.1, 0.075, 0.05), graphite, 0.08, 0.02, -0.04); add(g, box(0.06, 0.05, 0.035), gold, -0.12, -0.05, -0.02);
  for (let i = 0; i < 6; i++) { const s = r() > 0.5 ? 1 : -1, x = s * long * 0.6, y = (r() - 0.5) * tall; wire(g, [warp(x * 0.5, y, -0.02), warp(x, y * 1.2, -0.035), [x * 1.45, y * 1.6 + (r() - 0.5) * 0.12, bend * x * x + (r() - 0.5) * 0.2], [x * (1.6 + r() * 0.3), y * 2 + (r() - 0.5) * 0.26, bend * x * x + (r() - 0.5) * 0.3]], 0.0028 + r() * 0.003, [black, copper, white][i % 3]); }
  return g;
}

// A plain satellite, used only if a NASA model can't be loaded.
function satellite() {
  const g = new THREE.Group(); add(g, box(0.34, 0.34, 0.46), gold); add(g, box(0.352, 0.2, 0.2), white, 0, 0, 0.08); add(g, box(0.16, 0.35, 0.1), steel, 0, 0, -0.12);
  for (const s of [-1, 1]) { const w = wing(0.32, 0.28, 3, 6, 5); w.rotation.z = -s * X; w.position.x = s * 0.25; g.add(w); add(g, rod(0.012, 0.12), steel, s * 0.22, 0, 0, 0, 0, X); }
  add(g, turned([[0, 0], [0.08, 0.015], [0.15, 0.055], [0.18, 0.09], [0.176, 0.092], [0.08, 0.02], [0, 0.005]]), white, 0, 0, 0.27, X); add(g, rod(0.005, 0.12), steel, 0, 0, 0.32, X); add(g, rod(0.02, 0.03, 0.01), black, 0, 0, 0.385, X);
  return g;
}

// ---------- NASA's models ----------

// file: [longest side on screen, tilt, whose model it is]
const NASA = {
  iss: [1.95, [X, 0, X], 'the Space Station'], hubble: [1.5, [X, 0, 0], 'Hubble'], aqua: [1.7, [0, 0, 0], 'Aqua'], aura: [1.8, [0, 0, 0], 'Aura'], chandra: [1.7, [0, 0, 0], 'Chandra'], cygnss: [1.4, [X, 0, 0], 'CYGNSS'],
  fermi: [2, [X, 0, 0], 'Fermi'], gpm: [1.7, [X, 0, 0], 'the GPM satellite'], landsat: [1.7, [0, 0, 0], 'Landsat 8'], icesat2: [1.7, [X, 0, 0], 'ICESat-2'], oco2: [1.9, [X, 0, 0], 'OCO-2'], jason: [1.8, [X, 0, 0], 'Jason-2'],
  sentinel6: [1.4, [X, 0, 0], 'Sentinel-6'], tdrs: [1.9, [X, 0, 0], 'a TDRS satellite'], geo: [2.2, [X, 0, 0], 'a large communications satellite'], cubesat: [0.95, [X, 0, 0], 'the IceCube CubeSat'], icon: [1.6, [X, 0, 0], 'ICON'],
};
const EXACT = { 25544: 'iss', 25575: 'iss', 26400: 'iss', 26700: 'iss', 49044: 'iss', 20580: 'hubble', 27424: 'aqua', 28376: 'aura', 25867: 'chandra', 33053: 'fermi', 39574: 'gpm', 39084: 'landsat', 43613: 'icesat2', 40059: 'oco2', 46984: 'sentinel6', 66514: 'sentinel6', 19548: 'tdrs', 21639: 'tdrs', 22314: 'tdrs', 23613: 'tdrs' };
const SIMILAR = { 41240: 'jason', 49260: 'landsat' };
const SMALL = /^(flock|lemur|spacebee|hawk|kineis|connecta|tianqi|phasma|nusat|bro-|suomi|astrocast|swarm|sitro|transporter|tomorrow|global-|cubesat|cute|unisat|netsat|dove|hotsat|falconsat)/i;

// Which model shows an object, and whether it is really that craft.
export function modelOf({ kind, number, name, high }) {
  if (kind) return null;
  if (/^cygfm/i.test(name)) return { file: 'cygnss', exact: true };
  if (EXACT[number]) return { file: EXACT[number], exact: true };
  if (SIMILAR[number]) return { file: SIMILAR[number], exact: false };
  if (/^tdrs/i.test(name)) return { file: 'tdrs', exact: false };
  if (high > 15000) return { file: 'geo', exact: false };
  if (SMALL.test(name)) return { file: 'cubesat', exact: false };
  return { file: ['jason', 'oco2', 'icon', 'fermi'][number % 4], exact: false };
}
export function modelNote(object) {
  const m = modelOf(object); if (!m) return object.kind === 1 ? 'Drawn for Orbit Watch' : 'Typical example';
  return m.exact ? 'By NASA' : `Stand-in: ${NASA[m.file][2]}`;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
const loaded = new Map();
function load(file) {
  if (!loaded.has(file)) loaded.set(file, loader.loadAsync(`./models/${file}.glb`).then(({ scene }) => {
    const [size, tilt] = NASA[file], all = new THREE.Box3().setFromObject(scene), span = all.getSize(new THREE.Vector3()), k = size / Math.max(span.x, span.y, span.z), mid = all.getCenter(new THREE.Vector3());
    const place = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...tilt)).scale(new THREE.Vector3(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
    const g = new THREE.Group(), seen = new Set(), v = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh) return;
      const m = place.clone().multiply(o.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(m), src = o.geometry, geo = new THREE.BufferGeometry(), flat = (a, matrix) => { const out = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); matrix.isMatrix3 ? v.applyMatrix3(matrix).normalize() : v.applyMatrix4(matrix); v.toArray(out, i * 3); } return new THREE.BufferAttribute(out, 3); };
      geo.setAttribute('position', flat(src.attributes.position, m)); geo.setAttribute('normal', flat(src.attributes.normal, nm)); if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv);
      const ix = Array.from(src.index.array); if (m.determinant() < 0) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; geo.setIndex(ix);
      const mat = o.material; if (!seen.has(mat)) { seen.add(mat); mat.side = THREE.DoubleSide; if (mat.map) mat.map.anisotropy = 12; if (mat.name === 'foil') file === 'cubesat' ? mat.color.set('#33373e') : crumple(mat, 34, 0.3); if (mat.name === 'cells') mat.color.setRGB(0.018, 0.034, 0.12); }
      g.add(new THREE.Mesh(geo, mat));
    });
    return g;
  }).catch(e => { loaded.delete(file); throw e; }));
  return loaded.get(file);
}

const shaded = g => { g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g; };

export function buildModel(object) {
  const g = new THREE.Group(), m = modelOf(object), { kind, number, name } = object;
  if (!m) g.add(kind === 1 ? starlink(+/(\d+)/.exec(name)?.[1] >= 11000) : kind === 2 ? rocket() : debris(number % 9973 + 1));
  else { g.userData.ready = load(m.file).then(made => { g.add(shaded(made.clone())); }, () => { g.add(shaded(satellite())); }); }
  return shaded(g);
}

// What shiny surfaces reflect: black sky, the blue Earth below and a hard Sun.
export function surroundings(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p;
      float h(vec3 q) { return fract(sin(dot(q, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 q) { vec3 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main() {
        vec2 g = p.xz / max(.08, -p.y); float cloud = smoothstep(.42, .72, .55 * n(vec3(g * 2.2, 1.)) + .3 * n(vec3(g * 5., 4.)) + .15 * n(vec3(g * 11., 9.))), below = smoothstep(-.1, -.2, p.y);
        vec3 c = mix(vec3(.02, .024, .034), mix(vec3(.05, .13, .3), vec3(.95, .97, 1.), cloud) * 1.15, below);
        c += vec3(.3, .55, 1.) * .9 * exp(-pow((p.y + .13) / .045, 2.));
        c += vec3(26., 24., 21.) * smoothstep(.985, .993, dot(p, normalize(vec3(.6, .5, .4)))) + vec3(.55, .58, .64) * smoothstep(.72, .98, dot(p, normalize(vec3(-.7, .3, -.5))));
        gl_FragColor = vec4(c, 1.);
      }` })));
  const gen = new THREE.PMREMGenerator(renderer), map = gen.fromScene(scene, 0.012).texture; gen.dispose();
  return map;
}
