import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { gstime, sunPos } from 'satellite.js';
import { EARTH, stateAt } from './orbits.js';
import { Catalogue, KINDS, loadJson } from './catalogue.js';
import { Swarm, hidden } from './swarm.js';
import { Globe } from './globe.js';
import { Closeup, spark } from './closeup.js';
import { modelNote } from './models.js';
import { Breakup } from './breakup.js';
import { Timeline } from './timeline.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat()); return e; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const Z = V(0, 0, 1);

// --- Words and numbers ---
const metres = km => km >= 10 ? [Math.round(km).toLocaleString(), 'km'] : km >= 1 ? [km.toFixed(1), 'km'] : [String(Math.max(1, Math.round(km * 1000))), 'm'];
const said = km => metres(km).join(' ');
const when = t => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
function until(t) {
  const m = Math.round((t - clock.t) / 60000);
  return m < 0 ? when(t) : m < 1 ? 'in under a minute' : m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.floor(m / 60)} h ${m % 60} min` : when(t);
}
const likeA = m => m < 12 ? 'less than the length of a bus' : m < 24 ? 'less than the length of a tennis court' : m < 64 ? 'less than the wingspan of a jumbo jet' : m < 105 ? 'less than the length of a football pitch' : m < 330 ? 'less than the height of the Eiffel Tower' : 'a few minutes on foot';

// --- Stage ---
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.autoClear = false;
renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.002, 300);
const globe = new Globe(scene, renderer), closeup = new Closeup(renderer);
const clock = { t: Date.now(), rate: 60, on: true };
let cat, swarm, line, mode = 'loading', scenario = null, picked = -1, hover = -1, preview = null, order = 'soonest';

// --- Camera: a globe view you can spin, and a close-up that rides along ---
const view = { az: 0, el: 0.32, dist: 3.5, vaz: 0, vel: 0, shift: 0, yaw: 0, pitch: 0, zoom: 1, touched: false };
const eye = V(), turn = new THREE.Quaternion(), look = new THREE.Matrix4();
let flight = null;
const fit = () => Math.max(1, 1.05 / camera.aspect);

function globePose() {
  const p = V(Math.cos(view.el) * Math.cos(view.az), Math.cos(view.el) * Math.sin(view.az), Math.sin(view.el)).multiplyScalar(view.dist * (view.dist < 6 ? lerp(1, fit(), clamp((view.dist - 1.3) / 1.5, 0, 1)) : fit()));
  return { p, q: new THREE.Quaternion().setFromRotationMatrix(look.lookAt(p, V(), Z)) };
}
// middle in Earth radii, distance in km.
function closePose(middle, out, up, distance) {
  const side = V().crossVectors(up, out).normalize(), d = out.clone().applyAxisAngle(side, -view.pitch).applyAxisAngle(up, view.yaw);
  const p = middle.clone().addScaledVector(d, distance / EARTH);
  return { p, q: new THREE.Quaternion().setFromRotationMatrix(look.lookAt(d, V(), up)) };
}
function fly(seconds) { flight = { from: { p: eye.clone(), q: turn.clone() }, s: 0, seconds: calm ? 0.01 : seconds }; }
function settle(pose, dt) {
  if (flight) {
    flight.s += dt / flight.seconds;
    if (flight.s < 1) {
      const s = flight.s, e = s < 0.5 ? 8 * s ** 4 : 1 - (-2 * s + 2) ** 4 / 2, a = flight.from.p, b = pose.p;
      const ra = a.length(), rb = b.length(), arc = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
      const q = new THREE.Quaternion().slerp(arc, e);
      eye.copy(a).normalize().applyQuaternion(q).multiplyScalar(1 + Math.exp(lerp(Math.log(ra - 1), Math.log(rb - 1), e)));
      turn.slerpQuaternions(flight.from.q, pose.q, e);
      return;
    }
    flight = null;
  }
  eye.copy(pose.p); turn.copy(pose.q);
}

// --- Orbit lines ---
const orbitLine = () => { const l = new Line2(new LineGeometry(), new LineMaterial({ linewidth: 1.8, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); l.frustumCulled = false; l.visible = false; l.renderOrder = 2; scene.add(l); return l; };
const lines = [orbitLine(), orbitLine()], drawn = [null, null];
function trace(slot, i) {
  const l = lines[slot], key = i < 0 ? null : `${i} ${Math.round(clock.t / 40000)}`;
  if (key === drawn[slot]) return;
  drawn[slot] = key; l.visible = i >= 0;
  if (i < 0) return;
  // One full turn, fading out behind the object.
  const o = cat.orbit(i), period = 86400000 / cat.rows[i][7], n = 240, p = [], c = [], s = new Float64Array(6), k = new THREE.Color(KINDS[cat.kinds[i]].colour);
  for (let j = 0; j <= n; j++) {
    if (!stateAt(o, clock.t - period * (1 - j / n), s)) { l.visible = false; return; }
    const f = 0.12 + 0.88 * (j / n) ** 2; p.push(s[0] / EARTH, s[1] / EARTH, s[2] / EARTH); c.push(k.r * f, k.g * f, k.b * f);
  }
  l.geometry.dispose(); l.geometry = new LineGeometry(); l.geometry.setPositions(p); l.geometry.setColors(c);
}

// --- Labels ---
const tags = [0, 1, 2].map(() => { const t = el('div', { hidden: true }, el('span')); $('labels').append(t); return t; });
function tag(k, text, colour, p, cam, kind = '', drop = 44) {
  const t = tags[k], v = p && p.clone().project(cam);
  t.hidden = !v || v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
  if (t.hidden) return;
  if (t.firstChild.textContent !== text) t.firstChild.textContent = text;
  const x = (v.x + 1) / 2 * innerWidth; t.className = `${kind}${!kind && x > innerWidth - 220 ? ' left' : ''}`;
  t.style.setProperty('--c', colour); t.style.setProperty('--drop', `${drop}px`); t.style.transform = `translate(${x}px,${(1 - v.y) / 2 * innerHeight}px)`;
}
const S = new Float64Array(6), S2 = new Float64Array(6);
const place = (i, t = clock.t) => stateAt(cat.orbit(i), t, S) ? V(S[0], S[1], S[2]) : null;

// --- Lists ---
function passRow(p, self) {
  const [n, unit] = metres(p.km), names = self == null ? [cat.names[p.a], cat.names[p.b]] : [cat.names[p.a === self ? p.b : p.a]];
  const b = el('button', { type: 'button', className: `pass${p.km < 0.1 ? ' hot' : ''}` }, el('b', {}, n, el('small', { textContent: unit })), el('span', {}, names.join(' and '), el('em', { textContent: until(p.t) })));
  b.onclick = () => watch(p);
  b.onpointerenter = b.onfocus = () => { preview = p; line.hover = p; line.draw(); };
  b.onpointerleave = b.onblur = () => { preview = null; line.hover = null; line.draw(); };
  b.dataset.t = p.t;
  return el('li', {}, b);
}
let listed = '';
function fillList(force) {
  const from = clock.t, all = cat.passes.filter(p => p.t > from);
  const rows = order === 'soonest' ? all.slice(0, 24) : [...all].sort((a, b) => a.km - b.km).slice(0, 40);
  const key = order + rows.map(p => p.id).join();
  if (!force && ($('list').matches(':hover') || $('list').contains(document.activeElement))) return;
  if (key !== listed) { listed = key; $('list').replaceChildren(...(rows.length ? rows.map(p => passRow(p)) : [el('li', { textContent: 'No more in this forecast. Drag the timeline back to see earlier ones.' })])); }
  else for (const b of $('list').querySelectorAll('[data-t]')) b.querySelector('em').textContent = until(+b.dataset.t);
}

// --- One object ---
function choose(i) {
  picked = i; $('card').hidden = i < 0;
  if (i < 0) return;
  const f = cat.facts(i, clock.t), rows = [['Belongs to', f.owner], ['Launched', f.launched ? new Date(f.launched + 'T00:00Z').toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Not listed'], ['Altitude now', `${Math.round(f.altitude).toLocaleString()} km`], ['Speed', `${f.speed.toFixed(2)} km/s`], ['Once around', f.minutes < 200 ? `${Math.round(f.minutes)} min` : `${(f.minutes / 60).toFixed(1)} h`], ['Orbit tilt', `${f.tilt.toFixed(1)}°`], ['Catalogue number', String(f.id)], ['3D model', modelNote(cat.identity(i))]];
  const shut = el('button', { type: 'button', className: 'shut', textContent: '×', ariaLabel: 'Close', onclick: () => { choose(-1); if (mode === 'follow') home(); } });
  const ride = el('button', { type: 'button', className: 'solid', textContent: 'Ride along', onclick: () => follow(i) });
  const check = el('button', { type: 'button', className: 'ghost', textContent: 'Check for near misses' }), bar = el('i'), out = el('ol'), status = el('p', { hidden: true });
  check.onclick = () => {
    check.disabled = true; check.hidden = true; status.hidden = false; status.textContent = `Comparing with ${(cat.size - 1).toLocaleString()} objects`; const holder = el('div', { className: 'bar' }, bar); status.after(holder);
    const start = clamp(clock.t, cat.start, cat.end - 36e5), end = start + 864e5;
    swarm.check(i, start, end, 5, (share, found) => {
      bar.style.width = `${share * 100}%`;
      const both = p => cat.kinds[i] === 1 && cat.kinds[p.other] === 1, best = found.filter(p => !both(p)).sort((x, y) => x.km - y.km);
      out.replaceChildren(...best.slice(0, 12).map(p => passRow({ a: i, b: p.other, t: p.t, km: p.km, kms: p.kms }, i)));
      if (share >= 1) { holder.remove(); status.textContent = best.length ? `${best.length} pass${best.length === 1 ? '' : 'es'} within 5 km in the next 24 hours${best.length > 12 ? '. The closest 12:' : ':'}` : 'Nothing comes within 5 km in the next 24 hours.'; status.scrollIntoView({ block: 'nearest' }); }
    });
  };
  const c = $('card'); c.style.setProperty('--k', KINDS[cat.kinds[i]].colour); c.scrollTop = 0;
  c.replaceChildren(el('h2', { textContent: f.name }), shut, el('p', { className: 'kind', textContent: f.kind }), el('div', { className: 'acts' }, mode === 'follow' ? [] : ride, check), status, out, el('dl', {}, rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])));
  status.style.marginTop = '14px';
}

// --- Moving between scenes ---
function setMode(m) { mode = m; document.body.dataset.mode = m; $('back').hidden = m === 'globe' || m === 'loading'; $('meet').hidden = !(m === 'meet' || m === 'crash'); }
function home() {
  const d = eye.clone().normalize();
  view.az = Math.atan2(d.y, d.x); view.el = clamp(Math.asin(d.z), -1.2, 1.2); view.dist = 3.2; view.vaz = view.vel = 0;
  scenario = null; closeup.leave(); swarm.uniforms.dim.value = 1; cloud.visible = false; clock.on = true; clock.rate = speed; line.chosen = null;
  setMode('globe'); fly(2.4); fillList(true); line.draw(); paintPlay();
}
function follow(i) {
  setMode('follow'); view.yaw = view.pitch = 0; view.zoom = 1; scenario = { i };
  closeup.enter([cat.identity(i)]); clock.on = true; clock.rate = 1; choose(i); fly(3);
}
function watch(p) {
  choose(-1); preview = null; line.hover = null; line.chosen = p; view.yaw = view.pitch = 0; view.zoom = 1;
  stateAt(cat.orbit(p.a), p.t, S); stateAt(cat.orbit(p.b), p.t, S2);
  const a = V(S[0], S[1], S[2]), b = V(S2[0], S2[1], S2[2]), way = V(S[3] - S2[3], S[4] - S2[4], S[5] - S2[5]).normalize(), up = a.clone().normalize();
  // Look from the side, so that both the gap and the horizon are in view.
  const out = V().crossVectors(way, a.clone().sub(b).normalize()); if (out.dot(up) < 0) out.negate();
  const flat = out.clone().addScaledVector(up, -out.dot(up)); if (flat.length() < 0.25) flat.crossVectors(way, up);
  out.multiplyScalar(0.55).addScaledVector(flat.normalize(), 0.75).addScaledVector(up, 0.12).addScaledVector(way, 0.2).normalize();
  scenario = { p, way, up, out, done: false, sa: Float64Array.from(S), sb: Float64Array.from(S2) };
  closeup.enter([cat.identity(p.a), cat.identity(p.b)]);
  clock.t = p.t - 45000; clock.on = true; setMode('meet'); fly(3.4); hud();
}
function hud() {
  const { p } = scenario, m = $('meet'); m.className = '';
  scenario.far = el('div', { className: 'far' }); scenario.note = el('p', { className: 'soft' });
  m.replaceChildren(scenario.far, scenario.note);
}
function finish() {
  const { p } = scenario, ms = p.km / p.kms * 1000; scenario.done = true;
  const [n, u] = metres(p.km), steer = [p.a, p.b].filter(i => cat.kinds[i] < 2).map(i => cat.names[i]);
  scenario.far.replaceChildren(n, el('small', { textContent: u }));
  $('meet').replaceChildren(scenario.far,
    el('p', { textContent: `That's how close they're predicted to come${p.km < 0.33 ? `, ${likeA(p.km * 1000)}` : ''}. They pass at ${p.kms.toFixed(1)} km/s, fast enough to cross that gap in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} milliseconds.` }),
    el('p', { className: 'soft', textContent: steer.length ? 'Satellites that can steer are often moved before a pass like this.' : 'Neither one can steer, so nobody can move them apart.' }),
    el('div', { className: 'acts' }, el('button', { type: 'button', className: 'solid', textContent: 'What if they hit?', onclick: crash }), el('button', { type: 'button', className: 'ghost', textContent: 'Watch again', onclick: () => watch(p) })));
}

const cloud = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: spark(), color: '#ff7a45', size: 8 * renderer.getPixelRatio(), sizeAttenuation: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
cloud.frustumCulled = false; cloud.visible = false; cloud.renderOrder = 5; scene.add(cloud);

function crash() {
  const { p, sa, sb } = scenario, b = new Breakup(sa, sb, p.t);
  scenario = { ...scenario, b, s: 0, wide: false, share: cat.sharing(b.low, b.high) };
  cloud.geometry.setAttribute('position', new THREE.BufferAttribute(b.out, 3));
  for (const o of [...closeup.models, ...closeup.rails, closeup.gap]) o.visible = false;
  closeup.pieces.visible = closeup.blast.visible = true; clock.t = p.t; clock.on = true; view.yaw = view.pitch = 0; view.zoom = 1; setMode('crash');
  const m = $('meet'); m.className = ''; scenario.far = el('div', { className: 'far' }); scenario.note = el('p');
  m.replaceChildren(scenario.far, scenario.note);
}

// --- Every frame ---
const jd = t => t / 86400000 + 2440587.5;
let speed = 60, last = performance.now(), slow = 0, passAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const before = clock.t; let rate = clock.rate;

  if (mode === 'meet') {
    const s = (clock.t - scenario.p.t) / 1000, floor = Math.max(0.004, scenario.p.km / scenario.p.kms) * 0.4;
    // Time slows as they close in, so that the last metres take as long as the first kilometres.
    rate = flight && flight.s < 0.72 ? 0 : 0.85 * Math.max(Math.abs(s), floor);
    if (!scenario.done && s * scenario.p.kms > Math.max(3, scenario.p.km * 6)) finish();
    // Then wind back and hold on the closest moment.
    if (scenario.done) { rate = 0; clock.t = scenario.p.t + s * 1000 * Math.exp(-dt * 3.2); }
  } else if (mode === 'crash') {
    scenario.s += dt;
    if (!scenario.wide) { rate = 0.12 * Math.exp(1.15 * scenario.s); if (scenario.s > 4.4) { scenario.wide = true; const d = eye.clone().normalize(); view.az = Math.atan2(d.y, d.x); view.el = clamp(Math.asin(d.z), -0.6, 0.6); view.dist = 3.3; fly(3.6); } }
    else rate = clock.on ? Math.min(2700, 20 * Math.exp(1.1 * (scenario.s - 4.4))) : 0;
    if (clock.t - scenario.p.t > 24 * 36e5) rate = 0;
  } else if (!clock.on) rate = 0;

  const ready = swarm.seek(clock.t, rate);
  if (ready || mode === 'meet' || (mode === 'crash' && !scenario.wide)) clock.t += dt * rate * 1000;
  if (clock.t > cat.end && mode === 'globe') { clock.t = cat.end; clock.on = false; paintPlay(); }

  const sp = sunPos(jd(clock.t)).rsun, sun = V(sp[0] ?? sp.x, sp[1] ?? sp.y, sp[2] ?? sp.z).normalize();
  let pose, close = null;
  if (mode === 'globe' || (mode === 'crash' && scenario.wide)) {
    if (!view.touched && !calm) view.az += dt * 0.012;
    view.az += view.vaz * dt; view.el = clamp(view.el + view.vel * dt, -1.45, 1.45); const f = Math.exp(-dt * 5); view.vaz *= f; view.vel *= f;
    pose = globePose();
  } else if (mode === 'follow') {
    const a = place(scenario.i);
    if (a) { const up = a.clone().normalize(), way = V(S[3], S[4], S[5]).normalize(), side = V().crossVectors(up, way).normalize(), D = 0.03 * view.zoom;
      const out = side.clone().multiplyScalar(0.72).addScaledVector(way, -0.5).addScaledVector(up, 0.32).normalize();
      pose = closePose(a.clone().divideScalar(EARTH), out, up, D); close = { at: [V()], middle: a, way, up, D, scale: 0.34 }; }
  } else if (mode === 'meet') {
    const { p, way, up, out } = scenario, a = place(p.a), b = place(p.b), middle = a.clone().add(b).multiplyScalar(0.5), gap = a.distanceTo(b);
    const D = Math.hypot(gap * 1.25, p.km * 3.3, 0.03) * fit() * view.zoom;
    pose = closePose(middle.clone().divideScalar(EARTH), out, up, D); close = { at: [a.sub(middle), b.sub(middle)], middle, way, up, D, scale: 0.13, gap };
  } else if (mode === 'crash') {
    const { p, sa, sb, up, out, b, way } = scenario, s = (clock.t - p.t) / 1000, middle = V();
    const r = Math.hypot(sa[0], sa[1], sa[2]), g = -398600.4418 / r ** 3 * s * s / 2;
    middle.set(...[0, 1, 2].map(k => (sa[k] + sb[k]) / 2 * (1 + g) + (sa[k + 3] + sb[k + 3]) / 2 * s));
    const D = (0.5 + s * p.kms * 1.1) * fit() * view.zoom; b.at(clock.t);
    for (let i = 0; i < b.out.length; i += 3) { closeup.dust[i] = b.out[i] * EARTH - middle.x; closeup.dust[i + 1] = b.out[i + 1] * EARTH - middle.y; closeup.dust[i + 2] = b.out[i + 2] * EARTH - middle.z; }
    closeup.pieces.geometry.attributes.position.needsUpdate = true;
    const q = clamp(scenario.s / 1.3, 0, 1); closeup.blast.scale.setScalar(D * (0.12 + 0.75 * q)); closeup.blast.material.opacity = (1 - q) ** 1.6;
    pose = closePose(middle.clone().divideScalar(EARTH), out, up, D); close = { at: [], middle, way, up, D, scale: 0.13 };
  }
  if (pose) settle(pose, dt);

  // Slide the Earth clear of the list on wide screens.
  const want = innerWidth <= 900 ? 0 : mode === 'follow' ? -160 : mode === 'globe' && innerWidth > 1000 ? 150 : 0; view.shift = Math.abs(want - view.shift) < 0.5 ? want : lerp(view.shift, want, 1 - Math.exp(-dt * 3));
  const lift = innerWidth <= 760 && (mode === 'globe') ? innerHeight * 0.12 : mode === 'meet' ? innerHeight * (scenario.done ? 0.21 : 0.17) : mode === 'crash' ? innerHeight * 0.08 : 0; view.lift = lerp(view.lift ?? lift, lift, 1 - Math.exp(-dt * 3));
  for (const c of [camera, closeup.camera]) { c.fov = camera.fov; c.aspect = camera.aspect; c.setViewOffset(innerWidth, innerHeight, -view.shift, view.lift, innerWidth, innerHeight); }
  camera.position.copy(eye); camera.quaternion.copy(turn); camera.updateMatrixWorld();
  globe.update(sun, gstime(jd(clock.t)), camera); swarm.uniforms.sun.value.copy(sun);
  swarm.uniforms.size.value = renderer.getPixelRatio() * (close ? 0.8 : 1);
  swarm.uniforms.skip.value.set(...(mode === 'meet' ? [scenario.p.a, scenario.p.b] : mode === 'follow' ? [scenario.i, -1] : [-1, -1]));

  // Spark each near miss as it goes by.
  if (mode === 'globe' && rate > 0) {
    while (passAt < cat.passes.length && cat.passes[passAt].t < before) passAt++;
    for (let n = 0; passAt < cat.passes.length && cat.passes[passAt].t <= clock.t; passAt++) if (n++ < 6) { const at = place(cat.passes[passAt].a, cat.passes[passAt].t); if (at) swarm.spark(at.divideScalar(EARTH).toArray()); }
  }
  swarm.age(dt);

  const pv = mode === 'globe' ? preview : null; cloud.visible = mode === 'crash' && scenario.wide;
  trace(0, cloud.visible ? scenario.p.a : pv ? pv.a : mode === 'globe' || mode === 'follow' ? picked : -1); trace(1, cloud.visible ? scenario.p.b : pv ? pv.b : -1);
  if (cloud.visible) { scenario.b.at(clock.t); cloud.geometry.attributes.position.needsUpdate = true; }
  swarm.uniforms.dim.value = lerp(swarm.uniforms.dim.value, cloud.visible ? 0.1 : close ? 0.75 : 1, 1 - Math.exp(-dt * 3));

  renderer.clear(); renderer.render(scene, camera);
  const near = close && (!flight || flight.s > 0.6);
  if (near) {
    const lit = close.middle.dot(sun) < 0 && close.middle.clone().addScaledVector(sun, -close.middle.dot(sun)).length() < EARTH ? 0 : 1;
    const distance = eye.clone().multiplyScalar(EARTH).distanceTo(close.middle);
    closeup.update({ ...close, eye: eye.clone().multiplyScalar(EARTH).sub(close.middle), quaternion: turn, distance, sun, lit, time: now / 1000 });
    renderer.clearDepth(); renderer.render(closeup.scene, closeup.camera);
  }

  // Labels
  if (mode === 'globe') {
    const show = pv ? [pv.a, pv.b] : [picked, hover === picked ? -1 : hover];
    show.forEach((i, k) => { const p = i >= 0 && place(i)?.divideScalar(EARTH); tag(k, i >= 0 ? cat.names[i] : '', i >= 0 ? KINDS[cat.kinds[i]].colour : '', p && !hidden(eye, eye.lengthSq(), p.x, p.y, p.z) ? p : null, camera, pv ? 'far' : ''); }); tag(2);
  } else if (mode === 'meet' && near) {
    const drop = Math.min(innerHeight, innerWidth * 1.2) * 0.085;
    [scenario.p.a, scenario.p.b].forEach((i, k) => tag(k, cat.names[i], KINDS[cat.kinds[i]].colour, close.at[k], closeup.camera, 'model', drop)); tag(2);
  } else [0, 1, 2].forEach(k => tag(k));

  if (mode === 'meet' && !scenario.done) {
    const [n, u] = metres(close.gap), s = (scenario.p.t - clock.t) / 1000;
    scenario.far.replaceChildren(n, el('small', { textContent: u })); $('meet').classList.toggle('hot', scenario.p.km < 0.1 && close.gap < 1);
    scenario.note.textContent = `${s >= 0 ? `${s >= 1 ? `${s.toFixed(0)} seconds` : `${(s * 1000).toFixed(0)} milliseconds`} to go` : 'Moving apart'}. ${when(scenario.p.t)}.`;
  } else if (mode === 'crash') {
    const m = (clock.t - scenario.p.t) / 60000, b = scenario.b;
    scenario.far.replaceChildren(b.n.toLocaleString(), el('small', { textContent: 'pieces' }));
    scenario.note.textContent = !scenario.wide ? 'Each one bigger than 10 cm, and fast enough to destroy another satellite.' : `${m < 60 ? `${Math.floor(m)} min` : `${Math.floor(m / 60)} h ${Math.floor(m % 60)} min`} after the crash. The debris spreads between ${Math.round(b.low / 10) * 10} and ${(Math.round(b.high / 10) * 10).toLocaleString()} km up, where ${scenario.share.toLocaleString()} working satellites fly.`;
  }

  if ((slow += dt) > 0.25) {
    slow = 0;
    $('clock').textContent = new Date(clock.t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: speed < 600 ? '2-digit' : undefined });
    if (mode === 'globe') { line.t = clock.t; line.draw(); fillList(); $('line').setAttribute('aria-valuenow', Math.round((clock.t - cat.start) / (cat.end - cat.start) * 100)); $('line').setAttribute('aria-valuetext', when(clock.t)); }
  }
}

// --- Controls ---
const paintPlay = () => { $('play').classList.toggle('off', !clock.on); $('play').ariaLabel = clock.on ? 'Pause' : 'Play'; };
function jump(t) { clock.t = clamp(t, cat.start, cat.end); passAt = cat.passes.findIndex(p => p.t > clock.t); if (passAt < 0) passAt = cat.passes.length; line.t = clock.t; line.draw(); }

function controls() {
  const c = $('view'), touches = new Map(); let moved = 0, spread = 0, hoverAt = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 1) moved = 0; spread = 0; view.vaz = view.vel = 0; $('hits').hidden = true; });
  c.addEventListener('pointermove', e => {
    const was = touches.get(e.pointerId);
    if (!was) {
      if (mode === 'globe' && performance.now() - hoverAt > 60) { hoverAt = performance.now(); hover = swarm.pick(e.clientX, e.clientY, camera, innerWidth, innerHeight, 10); c.classList.toggle('hit', hover >= 0); }
      return;
    }
    const dx = e.clientX - was[0], dy = e.clientY - was[1]; touches.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 4) view.touched = true;
    if (touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) zoom(spread / d); spread = d; return; }
    if (mode === 'globe' || (mode === 'crash' && scenario.wide)) { const k = 0.0042 * clamp((view.dist - 1) / 2, 0.08, 1); view.az -= dx * k; view.el = clamp(view.el + dy * k, -1.45, 1.45); view.vaz = -dx * k * 22; view.vel = dy * k * 22; }
    else { view.yaw -= dx * 0.006; view.pitch = clamp(view.pitch + dy * 0.005, -0.5, 1.1); }
  });
  const up = e => { const was = touches.delete(e.pointerId); if (e.type === 'pointerup' && was && moved < 6 && mode === 'globe' && !touches.size) choose(swarm.pick(e.clientX, e.clientY, camera, innerWidth, innerHeight, e.pointerType === 'mouse' ? 10 : 24)); };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  const zoom = k => { view.touched = true; if (mode === 'globe' || (mode === 'crash' && scenario.wide)) view.dist = 1 + clamp((view.dist - 1) * k, 0.12, 14); else view.zoom = clamp(view.zoom * k, 0.45, 6); };
  c.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });
  addEventListener('keydown', e => {
    if (e.target.matches('input') || $('about').open) return;
    if (e.key === 'Escape' && mode !== 'globe') home(); else if (e.key === ' ' && !e.target.closest('button') && mode === 'globe') { e.preventDefault(); $('play').click(); }
  });

  $('play').onclick = () => { if (!clock.on && clock.t >= cat.end) jump(cat.start); clock.on = !clock.on; paintPlay(); };
  $('speeds').append(...[[1, 'Real time'], [60, '60×'], [600, '600×']].map(([r, text]) => { const b = el('button', { type: 'button', textContent: text, ariaPressed: r === speed }); b.onclick = () => { speed = clock.rate = r; clock.on = true; paintPlay(); for (const x of $('speeds').children) x.ariaPressed = x === b; }; return b; }));
  $('now').onclick = () => { jump(Date.now()); fillList(true); };
  $('now').hidden = Date.now() > cat.end;
  $('back').onclick = () => { choose(-1); home(); };
  for (const id of ['soonest', 'closest']) $(id).onclick = () => { order = id; $('soonest').ariaPressed = id === 'soonest'; $('closest').ariaPressed = id === 'closest'; $('list').scrollTo(0, 0); fillList(true); };
  $('kinds').append(...KINDS.map((k, i) => { const b = el('button', { type: 'button', ariaPressed: true }, el('i'), k.many, el('small', { textContent: cat.count(i).toLocaleString() })); b.style.setProperty('--k', k.colour); b.onclick = () => { const on = b.ariaPressed !== 'true'; b.ariaPressed = on; swarm.uniforms.show.value.setComponent(i, on ? 1 : 0); }; return b; }));
  $('aboutbtn').onclick = () => $('about').showModal();

  let at = 0;
  const go = i => { $('hits').hidden = true; $('find').value = ''; $('find').blur(); choose(i); const p = place(i); if (p) { const from = eye.clone(); view.az = Math.atan2(p.y, p.x); view.el = clamp(Math.asin(p.z / p.length()), -1.2, 1.2); view.dist = Math.max(3, p.length() / EARTH * 1.7); view.touched = true; eye.copy(from); fly(1.8); } };
  const seek = () => {
    const text = $('find').value.trim(), hits = text ? cat.search(text) : [25544, 20580, 48274].map(n => cat.find(n)).filter(i => i >= 0); at = 0;
    $('hits').replaceChildren(...(hits.length ? hits.map((i, k) => { const b = el('button', { type: 'button' }, cat.names[i], el('small', { textContent: `${KINDS[cat.kinds[i]].one}, number ${cat.rows[i][0]}` })); b.onclick = () => go(i); b.dataset.i = i; return el('li', { className: k ? '' : 'on' }, b); }) : [el('li', {}, el('p', { textContent: 'No match. Try a name like Sentinel, or a catalogue number.' }))]));
    $('hits').hidden = false;
  };
  $('find').oninput = $('find').onfocus = seek;
  $('find').onkeydown = e => { const n = $('hits').children; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); n[at]?.classList.remove('on'); at = (at + (e.key === 'ArrowDown' ? 1 : n.length - 1)) % n.length; n[at]?.classList.add('on'); } else if (e.key === 'Escape') { $('hits').hidden = true; } };
  $('search').onsubmit = e => { e.preventDefault(); const b = $('hits').children[at]?.querySelector('[data-i]'); if (b) go(+b.dataset.i); };
  $('search').addEventListener('focusout', e => { if (!$('search').contains(e.relatedTarget)) setTimeout(() => { if (!$('search').contains(document.activeElement)) $('hits').hidden = true; }, 150); });
}

new ResizeObserver(([e]) => document.documentElement.style.setProperty('--foot', `${e.contentRect.height + 30}px`)).observe(document.querySelector('footer'));
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

async function begin() {
  resize(); addEventListener('resize', resize);
  const url = name => new URL(`textures/${name}`, document.baseURI).href, data = name => new URL(`data/${name}.json`, document.baseURI).href;
  let got = 0; const step = n => { got += n; $('loadbar').style.width = `${Math.min(100, got / 5.4e6 * 85)}%`; };
  const [c, p, s] = await Promise.all([loadJson(data('catalogue'), step), loadJson(data('passes'), step), loadJson(data('stars'), step), globe.load(url), document.fonts?.load('16px B612')]);
  cat = new Catalogue(c, p); swarm = new Swarm(cat, scene); globe.stars(s, scene);
  $('loadtext').textContent = 'Setting everything in motion'; $('loadbar').style.width = '92%';
  await swarm.start();

  const now = Date.now(), fresh = now >= cat.start && now < cat.end - 36e5;
  clock.t = fresh ? now : cat.start;
  const sp = sunPos(jd(clock.t)).rsun; view.az = Math.atan2(sp[1] ?? sp.y, sp[0] ?? sp.x) - 0.95;
  $('tally').append(el('b', { textContent: cat.size.toLocaleString() }), ' objects are being tracked right now. In three days, ', el('b', { textContent: cat.passes.length.toLocaleString() }), ' pairs will pass within a kilometre of each other.');
  if (!fresh) $('tally').append(` Showing the forecast from ${new Date(cat.start).toLocaleDateString([], { day: 'numeric', month: 'long' })}.`);
  $('made').textContent = new Date(cat.made).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' }); $('pairs').textContent = Math.round(cat.size * (cat.size - 1) / 2e6).toLocaleString();
  line = new Timeline($('line'), cat, {
    onScrub: t => { jump(t); fillList(true); }, onPick: watch,
    onHover: (p, x) => { preview = p; const t = $('tip'); t.hidden = !p; if (p) { t.replaceChildren(el('b', { textContent: said(p.km) }), el('br'), `${cat.names[p.a]} and ${cat.names[p.b]}`, el('br'), when(p.t)); t.style.left = `${clamp((x ?? 0) - 140, 0, line.w - 290)}px`; } },
  });
  jump(clock.t); controls(); paintPlay(); fillList(true);
  await new Promise(done => { const wait = () => swarm.seek(clock.t, clock.rate) ? done() : setTimeout(wait, 30); wait(); });
  const g = globePose(); eye.copy(g.p).multiplyScalar(calm ? 1 : 1.9); turn.copy(g.q); fly(3); setMode('globe'); last = performance.now(); requestAnimationFrame(frame);
  // Open one pass directly with #pass-12, or its collision with #crash-12.
  const m = location.hash.match(/^#(pass|crash)-(\d+)$/); if (m && cat.passes[m[2]]) { watch(cat.passes[m[2]]); if (m[1] === 'crash') crash(); }
}
begin().catch(e => { console.error(e); $('loadtext').textContent = `Orbit Watch couldn't start. ${/WebGL/i.test(e.message) ? 'It needs WebGL, which this browser has turned off.' : 'Check your connection and reload the page.'}`; });
