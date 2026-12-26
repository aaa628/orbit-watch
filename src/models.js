// Spacecraft built from simple shapes. They stand for a kind of object, not its exact design.
import * as THREE from 'three';

const std = (color, metalness, roughness, more) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...more });
const foil = std('#d9a441', 0.95, 0.34), white = std('#e9ebee', 0.15, 0.55), steel = std('#9aa2ad', 0.9, 0.35), black = std('#15171b', 0.3, 0.7);

function crinkle() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) {
    const v = Math.random() * 255 | 0; x.fillStyle = `rgba(${v},${v},${v},.28)`; x.beginPath();
    const px = Math.random() * 128, py = Math.random() * 128;
    for (let k = 0; k < 3; k++) x.lineTo(px + (Math.random() - 0.5) * 34, py + (Math.random() - 0.5) * 34);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function cells(cols, rows) {
  const c = document.createElement('canvas'); c.width = cols * 32; c.height = rows * 32;
  const x = c.getContext('2d'); x.fillStyle = '#8b93a3'; x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const g = x.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32);
    g.addColorStop(0, '#22408c'); g.addColorStop(1, '#101f52'); x.fillStyle = g; x.fillRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29);
    x.fillStyle = 'rgba(190,205,240,.35)'; x.fillRect(i * 32 + 10, j * 32 + 1.5, 1, 29); x.fillRect(i * 32 + 21, j * 32 + 1.5, 1, 29);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

function panel(w, h, cols, rows) {
  const g = new THREE.Group(), face = std('#ffffff', 0.45, 0.28, { map: cells(cols, rows) });
  add(g, box(w, h, 0.012), [steel, steel, steel, steel, face, black]);
  return g;
}

function satellite() {
  const g = new THREE.Group(), bump = crinkle(), gold = foil.clone(); gold.bumpMap = bump; gold.bumpScale = 3;
  add(g, box(0.34, 0.34, 0.46), gold);
  add(g, box(0.352, 0.2, 0.2), white, 0, 0, 0.08); add(g, box(0.16, 0.35, 0.1), steel, 0, 0, -0.12);
  for (const s of [-1, 1]) {
    add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), steel, s * 0.25, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) { const p = panel(0.3, 0.34, 6, 7); p.position.x = s * (0.47 + i * 0.315); g.add(p); }
  }
  const dish = add(g, new THREE.SphereGeometry(0.19, 32, 12, 0, Math.PI * 2, 0, 0.95), white.clone(), 0, 0, 0.42, -Math.PI / 2);
  dish.material.side = THREE.DoubleSide;
  add(g, new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), steel, 0, 0, 0.36, Math.PI / 2); add(g, new THREE.ConeGeometry(0.025, 0.05, 12), black, 0, 0, 0.45, Math.PI / 2);
  add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.4, 6), steel, 0.1, 0.32, -0.15); add(g, new THREE.CylinderGeometry(0.05, 0.08, 0.09, 20, 1, true), black, 0, 0, -0.27, Math.PI / 2);
  return g;
}
function starlink() {
  const g = new THREE.Group();
  add(g, box(0.62, 0.3, 0.035), white); add(g, box(0.56, 0.25, 0.012), std('#30343c', 0.6, 0.35), 0, 0, -0.022);
  for (let i = 0; i < 4; i++) add(g, box(0.1, 0.1, 0.008), std('#cfd4da', 0.3, 0.4), -0.2 + i * 0.133, 0, -0.03);
  add(g, box(0.05, 0.05, 0.07), steel, 0, 0.17, 0.03);
  for (let i = 0; i < 4; i++) { const p = panel(0.58, 0.29, 12, 6); p.position.set(0, 0.36 + i * 0.3, 0.05); g.add(p); }
  g.children.forEach(c => { c.position.y -= 0.42; });
  return g;
}
function rocket() {
  const g = new THREE.Group(), tank = std('#dfe1e3', 0.35, 0.45);
  add(g, new THREE.CylinderGeometry(0.2, 0.2, 0.86, 48), tank); add(g, new THREE.SphereGeometry(0.2, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), tank, 0, 0.43, 0).scale.y = 0.45;
  add(g, new THREE.CylinderGeometry(0.203, 0.203, 0.1, 48), std('#2c3a4d', 0.3, 0.5), 0, 0.24, 0); add(g, new THREE.CylinderGeometry(0.203, 0.203, 0.03, 48), steel, 0, -0.3, 0);
  add(g, new THREE.CylinderGeometry(0.2, 0.12, 0.1, 48), black, 0, -0.48, 0);
  const bell = add(g, new THREE.LatheGeometry([[0.045, 0], [0.05, -0.04], [0.09, -0.12], [0.12, -0.21], [0.135, -0.3]].map(p => new THREE.Vector2(...p)), 40), std('#5e5148', 0.85, 0.4), 0, -0.52, 0);
  bell.material.side = THREE.DoubleSide;
  for (let i = 0; i < 4; i++) add(g, new THREE.CylinderGeometry(0.016, 0.016, 0.6, 10), steel, Math.cos(i * 1.57) * 0.21, -0.02, Math.sin(i * 1.57) * 0.21);
  return g;
}
function debris(seed) {
  let s = seed * 9301 + 49297; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const g = new THREE.Group(), torn = new THREE.PlaneGeometry(0.8, 0.6, 9, 7), p = torn.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), edge = Math.max(Math.abs(x) / 0.4, Math.abs(y) / 0.3);
    p.setXYZ(i, x * (1 - edge * rnd() * 0.45), y * (1 - edge * rnd() * 0.45), Math.sin(x * 5 + seed) * 0.12 + y * y * 0.7 + (rnd() - 0.5) * 0.05);
  }
  const flat = torn.toNonIndexed(); flat.computeVertexNormals();
  add(g, flat, std('#a9adb3', 0.85, 0.42, { side: THREE.DoubleSide, flatShading: true }));
  const scrap = flat.clone(); add(g, scrap, foil.clone(), 0.05, 0.02, 0.09, 0.5, 0.4, seed).scale.setScalar(0.5); g.children[1].material.side = THREE.DoubleSide;
  add(g, new THREE.CylinderGeometry(0.018, 0.018, 0.75, 8), steel, 0, 0, 0.05, 0.3, 0.2, 1.1); add(g, new THREE.CylinderGeometry(0.01, 0.01, 0.42, 8), black, 0.12, 0.1, 0, 1.2, 0.2, 0.4);
  return g;
}

function station() {
  const g = new THREE.Group(), X = Math.PI / 2, tube = (r, l, m, x, y, z, along) => add(g, new THREE.CylinderGeometry(r, r, l, 24), m, x, y, z, along === 'z' ? X : 0, 0, along === 'x' ? X : 0);
  // The long truss, with four pairs of solar wings and the radiators.
  add(g, box(1.5, 0.035, 0.035), steel); for (let i = -14; i <= 14; i++) add(g, box(0.006, 0.05, 0.05), white, i * 0.052, 0, 0, 0.78);
  const wing = std('#ffffff', 0.35, 0.4, { map: cells(4, 22), color: '#ffcf9a', side: THREE.DoubleSide });
  for (const x of [-0.7, -0.5, 0.5, 0.7]) for (const s of [-1, 1]) {
    add(g, box(0.008, 0.6, 0.008), steel, x, s * 0.31, 0);
    for (const d of [-0.038, 0.038]) add(g, box(0.062, 0.52, 0.004), wing, x + d, s * 0.33, 0);
  }
  for (const x of [-0.2, 0, 0.2]) add(g, box(0.1, 0.006, 0.32), white, x, 0.02, -0.18, 0.2);
  // The living quarters, running fore and aft beneath it.
  tube(0.034, 0.24, white, 0, -0.07, 0.04, 'z'); tube(0.036, 0.16, white, 0, -0.07, 0.24, 'z'); tube(0.036, 0.13, white, 0.11, -0.07, 0.29, 'x'); tube(0.036, 0.19, white, -0.13, -0.07, 0.29, 'x');
  tube(0.03, 0.2, std('#c9b48c', 0.2, 0.7), 0, -0.07, -0.19, 'z'); tube(0.033, 0.2, white, 0, -0.07, -0.4, 'z'); tube(0.026, 0.13, white, 0, -0.15, -0.3); tube(0.02, 0.09, std('#5d6b52', 0.2, 0.8), 0, -0.07, -0.54, 'z');
  add(g, new THREE.SphereGeometry(0.026, 16, 10), black, 0.04, -0.115, 0.1);
  for (const s of [-1, 1]) add(g, box(0.2, 0.004, 0.05), std('#22408c', 0.4, 0.4), s * 0.14, -0.07, -0.42);
  return g;
}
function telescope() {
  const g = new THREE.Group(), silver = std('#e3e6ea', 0.9, 0.3, { bumpMap: crinkle(), bumpScale: 2 }), X = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.12, 0.12, 0.5, 48, 1, true), silver, 0, 0, 0.17, X); add(g, new THREE.CylinderGeometry(0.165, 0.165, 0.32, 48), silver, 0, 0, -0.23, X);
  add(g, new THREE.CircleGeometry(0.119, 48), black, 0, 0, 0.36); add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.012, 48, 1, true), black, 0, 0, 0.42, X);
  add(g, new THREE.CylinderGeometry(0.125, 0.125, 0.012, 48), silver, 0, 0.12, 0.44, 0.9);
  for (const s of [-1, 1]) { const p = panel(0.2, 0.62, 5, 14); p.position.set(s * 0.32, 0, -0.02); g.add(p); add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), steel, s * 0.2, 0, -0.02, 0, 0, X); add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.26, 8), steel, 0, s * 0.25, -0.1); add(g, new THREE.CylinderGeometry(0.05, 0.03, 0.02, 24), white, 0, s * 0.38, -0.1); }
  return g;
}

const OWN = { 25544: station, 20580: telescope };
export const buildModel = (kind, number) => OWN[number]?.() ?? [satellite, starlink, rocket, debris][kind](number % 97 + 1);

// What shiny surfaces reflect: black sky, the blue Earth below and a hard Sun.
export function surroundings(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 p; void main(){ vec3 c = mix(vec3(.05, .06, .09), vec3(.22, .42, .85) * 1.4, smoothstep(.05, -.35, p.y)); c += vec3(9., 8.4, 7.4) * smoothstep(.965, .985, dot(p, normalize(vec3(.6, .5, .4)))); c += vec3(.5) * smoothstep(.75, .95, dot(p, normalize(vec3(-.7, .3, -.5)))); gl_FragColor = vec4(c, 1.); }' })));
  const gen = new THREE.PMREMGenerator(renderer), map = gen.fromScene(scene, 0.03).texture; gen.dispose();
  return map;
}
