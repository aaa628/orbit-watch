// Draws every object as a point. Workers supply positions at two moments, and the
// graphics card fills in the smooth path between them.
import * as THREE from 'three';
import { KINDS } from './catalogue.js';

const FLASHES = 48;

export class Swarm {
  constructor(catalogue, scene) {
    this.cat = catalogue; this.n = catalogue.size;
    this.frames = []; this.waiting = new Map(); this.key = 0; this.listeners = new Map();
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 3), 3));
    g.setAttribute('kind', new THREE.BufferAttribute(Float32Array.from(catalogue.kinds), 1));
    this.slots = [0, 1, 2].map(() => ({ buffer: new THREE.InterleavedBuffer(new Float32Array(this.n * 6), 6) }));
    for (const s of this.slots) { s.buffer.setUsage(THREE.DynamicDrawUsage); s.p = new THREE.InterleavedBufferAttribute(s.buffer, 3, 0); s.v = new THREE.InterleavedBufferAttribute(s.buffer, 3, 3); }
    this.uniforms = {
      u: { value: 0 }, h: { value: 1 }, size: { value: 1 }, dim: { value: 1 }, skip: { value: new THREE.Vector2(-1, -1) }, sun: { value: new THREE.Vector3(1, 0, 0) },
      show: { value: new THREE.Vector4(1, 1, 1, 1) }, tint: { value: KINDS.map(k => new THREE.Color(k.colour)) },
    };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 p0, v0, p1, v1; attribute float kind;
        uniform float u, h, size, dim; uniform vec3 sun; uniform vec2 skip; uniform vec4 show; uniform vec3 tint[4];
        varying vec4 c;
        void main() {
          float u2 = u * u, u3 = u2 * u;
          vec3 p = (2.*u3 - 3.*u2 + 1.) * p0 + (u3 - 2.*u2 + u) * h * v0 + (3.*u2 - 2.*u3) * p1 + (u3 - u2) * h * v1;
          int k = int(kind + .5);
          float on = k == 0 ? show.x : k == 1 ? show.y : k == 2 ? show.z : show.w;
          vec4 m = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * m;
          // Fainter inside the Earth's shadow, where sunlight can't reach.
          float along = dot(p, sun), lit = (along < 0. && length(p - along * sun) < 1.) ? .45 : 1.;
          float s = size * 7.5 / -m.z;
          gl_PointSize = clamp(s, 1.7 * size, 6. * size);
          c = vec4(tint[k], dim * lit * mix(.62, 1., clamp(s / (3. * size), 0., 1.)));
          if (gl_VertexID == int(skip.x) || gl_VertexID == int(skip.y) || on < .5 || dot(p0, p0) < .5 || dot(p1, p1) < .5) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `
        varying vec4 c;
        void main() {
          float d = length(gl_PointCoord - .5) * 2.;
          float a = smoothstep(1., .35, d);
          if (a <= 0.) discard;
          gl_FragColor = vec4(c.rgb, c.a * a);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 3;
    scene.add(this.points);

    // Flashes mark each near miss as the clock passes it.
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLASHES * 3), 3));
    f.setAttribute('age', new THREE.BufferAttribute(new Float32Array(FLASHES).fill(9), 1));
    this.flash = new THREE.Points(f, new THREE.ShaderMaterial({
      uniforms: { size: this.uniforms.size }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float age; uniform float size; varying float a; void main(){ a = age; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = age < 1. ? projectionMatrix * m : vec4(2., 2., 2., 1.); gl_PointSize = size * 46.; }',
      fragmentShader: `varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; float r = mix(.12, .92, 1. - pow(1. - a, 3.));
        float ring = smoothstep(.09, .0, abs(d - r)) * (1. - a), core = smoothstep(.22, 0., d) * pow(1. - a, 3.) * 1.6;
        gl_FragColor = vec4(mix(vec3(1., .06, .12), vec3(1.), core * .6), ring * .9 + core); }`,
    }));
    this.flash.frustumCulled = false; this.flash.renderOrder = 4; this.next = 0;
    scene.add(this.flash);
  }

  async start() {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)), share = Math.ceil(this.n / n);
    this.workers = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, fail) => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onerror = e => fail(new Error(e.message || 'A worker could not start'));
      w.onmessage = ({ data }) => data.type === 'ready' ? ok(w) : this.receive(data);
      w.postMessage({ type: 'load', first: k * share, rows: this.cat.rows.slice(k * share, (k + 1) * share).map(r => r.slice(6)) });
    })));
  }

  receive(m) {
    if (m.type === 'checked') return this.listeners.get(m.key)?.(m);
    const f = this.waiting.get(m.key);
    if (!f) return;
    f.data.set(m.out, m.first * 6);
    if (++f.parts === this.workers.length) { this.waiting.delete(m.key); f.ready = true; }
  }

  request(t) {
    const f = { t, key: ++this.key, data: new Float32Array(this.n * 6), parts: 0, ready: false };
    this.waiting.set(f.key, f);
    for (const w of this.workers) w.postMessage({ type: 'frame', t, key: f.key });
    return f;
  }

  // Prepares to draw moment t. Returns false while the workers catch up.
  seek(t, rate) {
    const span = Math.max(20, Math.min(240, Math.abs(rate) * 1.3)) * 1000;
    const F = this.frames;
    if (F.length === 3 && t > F[1].t && F[2].ready) F.shift();
    const covered = F.length >= 2 && t >= F[0].t && t <= F[1].t;
    if (covered) {
      if (F.length === 2 && F[0].ready && F[1].ready) F.push(this.request(F[1].t + span));
    } else if (!(F.length === 3 && t >= F[0].t && t <= F[2].t) && F.every(f => f.ready)) {
      this.frames = [this.request(t), this.request(t + span)];
    }
    const [a, b] = this.frames;
    if (!a?.ready || !b?.ready) return false;
    if (this.shownA !== a || this.shownB !== b) this.upload(a, b);
    this.uniforms.u.value = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    this.uniforms.h.value = (b.t - a.t) / 1000;
    this.points.visible = true;
    return covered;
  }

  upload(a, b) {
    for (const f of [a, b]) {
      if (f.slot) continue;
      f.slot = this.slots.find(s => s.owner !== a && s.owner !== b);
      f.slot.owner = f;
      f.slot.buffer.array.set(f.data); f.slot.buffer.needsUpdate = true;
    }
    for (const f of [this.shownA, this.shownB]) if (f && f !== a && f !== b) f.slot = null;
    const g = this.geometry;
    g.setAttribute('p0', a.slot.p); g.setAttribute('v0', a.slot.v); g.setAttribute('p1', b.slot.p); g.setAttribute('v1', b.slot.v);
    this.shownA = a; this.shownB = b;
  }

  // The object drawn nearest to a spot on the screen, ignoring any behind the Earth.
  pick(x, y, camera, width, height, reach) {
    if (!this.shownA) return -1;
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const a = this.shownA.data, b = this.shownB.data, u = this.uniforms.u.value, h = this.uniforms.h.value;
    const u2 = u * u, u3 = u2 * u, c0 = 2 * u3 - 3 * u2 + 1, c1 = (u3 - 2 * u2 + u) * h, c2 = 3 * u2 - 2 * u3, c3 = (u3 - u2) * h;
    const show = this.uniforms.show.value.toArray(), cam = camera.position, cc = cam.lengthSq();
    let best = -1, near = reach * reach;
    for (let i = 0, j = 0; i < this.n; i++, j += 6) {
      if (!show[this.cat.kinds[i]] || (a[j] === 0 && a[j + 1] === 0)) continue;
      const px = c0 * a[j] + c1 * a[j + 3] + c2 * b[j] + c3 * b[j + 3], py = c0 * a[j + 1] + c1 * a[j + 4] + c2 * b[j + 1] + c3 * b[j + 4], pz = c0 * a[j + 2] + c1 * a[j + 5] + c2 * b[j + 2] + c3 * b[j + 5];
      const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
      if (w <= 0) continue;
      const sx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / w * 0.5 + 0.5) * width - x, sy = (0.5 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / w * 0.5) * height - y;
      const d = sx * sx + sy * sy;
      if (d >= near || hidden(cam, cc, px, py, pz)) continue;
      near = d; best = i;
    }
    return best;
  }

  spark(p) {
    const i = this.next++ % FLASHES, g = this.flash.geometry;
    g.attributes.position.setXYZ(i, p[0], p[1], p[2]); g.attributes.position.needsUpdate = true;
    g.attributes.age.setX(i, 0);
  }
  age(dt) {
    const a = this.flash.geometry.attributes.age;
    for (let i = 0; i < FLASHES; i++) a.array[i] += dt / 1.5;
    a.needsUpdate = true;
  }

  // Checks one object against all the others, spread over the workers.
  check(index, start, end, limit, onUpdate) {
    const key = ++this.key, shares = new Map(), found = [];
    this.listeners.clear();
    this.listeners.set(key, m => {
      shares.set(m.first, m.share); found.push(...m.found);
      onUpdate([...shares.values()].reduce((x, y) => x + y, 0) / this.workers.length, found);
    });
    for (const w of this.workers) w.postMessage({ type: 'check', key, index, row: this.cat.rows[index].slice(6), start, end, limit });
  }
}

export function hidden(cam, cc, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z, dd = dx * dx + dy * dy + dz * dz;
  const t = -(cam.x * dx + cam.y * dy + cam.z * dz) / dd;
  return t > 0 && t < 1 && cc + 2 * t * (cam.x * dx + cam.y * dy + cam.z * dz) + t * t * dd < 1;
}
