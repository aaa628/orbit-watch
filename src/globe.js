// The Earth, its air, the Sun and the stars. One unit is the Earth's radius.
import * as THREE from 'three';

const NOISE = `
  float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;

// A sphere laid out by latitude and longitude, with the poles on the z axis.
function sphere(cols, rows) {
  const p = [], uv = [], ix = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const lat = (r / rows - 0.5) * Math.PI, lon = (c / cols - 0.5) * 2 * Math.PI;
    p.push(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)); uv.push(c / cols, r / rows);
    if (r < rows && c < cols) { const a = r * (cols + 1) + c, b = a + cols + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  return g;
}

function glow(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export class Globe {
  constructor(scene, renderer) {
    this.renderer = renderer;
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.sun = new THREE.Vector3(1, 0, 0);
    this.u = { day: { value: blank }, night: { value: blank }, relief: { value: blank }, clouds: { value: blank }, mask: { value: new THREE.Vector3(0, 0, 1) }, sun: { value: new THREE.Vector3(1, 0, 0) }, eye: { value: new THREE.Vector3() }, near: { value: 0 } };
    this.earth = new THREE.Mesh(sphere(256, 128), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec3 n; varying vec2 st; void main(){ n = position; st = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        uniform sampler2D day, night, relief, clouds; uniform vec3 mask, sun, eye; uniform float near;
        varying vec3 n; varying vec2 st;
        ${NOISE}
        float cover(vec2 uv){ return dot(texture2D(clouds, uv).rgb, mask); }
        void main() {
          vec3 N = normalize(n), V = normalize(eye - n);
          vec3 E = normalize(vec3(-N.y, N.x, 1e-5)), U = cross(N, E);
          vec3 r = texture2D(relief, st).rgb;
          vec2 px = vec2(1. / 4096., 1. / 2048.);
          float hx = texture2D(relief, st + vec2(px.x, 0.)).r - texture2D(relief, st - vec2(px.x, 0.)).r;
          float hy = texture2D(relief, st + vec2(0., px.y)).r - texture2D(relief, st - vec2(0., px.y)).r;
          vec3 B = normalize(N - (E * hx + U * hy) * 1.6);
          float flatSun = dot(N, sun), slope = max(dot(B, sun), 0.);

          vec3 land = texture2D(day, st).rgb;
          float sea = smoothstep(.55, .2, r.g);
          land = mix(land, land * vec3(.62, .82, 1.05), sea * .5);
          float c = cover(st);
          // Up close the picture runs out of detail, so break up the cloud edges.
          if (near > .01) c = clamp(c + near * (fbm(N * 340.) - .5) * .75 * smoothstep(.02, .3, c) * (1.2 - c), 0., 1.);
          c = smoothstep(.12, .95, c);
          vec2 throwTo = vec2(dot(sun, E), dot(sun, U)) * .0022;
          float shade = 1. - .55 * smoothstep(.12, .95, cover(st + throwTo)) * (1. - c);

          vec3 H = normalize(sun + V);
          float glint = pow(max(dot(N, H), 0.), 260.) * sea * (1. - c) * .28 + pow(max(dot(N, H), 0.), 45.) * sea * (1. - c) * .05;
          float dusk = smoothstep(-.08, .22, flatSun);
          vec3 warm = mix(vec3(1.25, .62, .34), vec3(1.), smoothstep(0., .32, flatSun));
          vec3 lit = land * slope * shade * 1.55 + glint * warm;
          lit = mix(lit, vec3(.93, .96, 1.) * max(flatSun + .04, 0.) * 1.35, c * .94) * warm;

          vec3 lamps = texture2D(night, st).rgb;
          vec3 dark = pow(lamps, vec3(1.35)) * vec3(1.5, 1.12, .7) * 2.4 * (1. - c * .8) + vec3(.006, .010, .022) + c * vec3(.007, .010, .017);
          vec3 col = lit * dusk + dark * (1. - smoothstep(-.18, .06, flatSun));

          float rim = pow(1. - max(dot(N, V), 0.), 3.2);
          vec3 sky = mix(vec3(.62, .3, .2), vec3(.26, .52, 1.), smoothstep(-.1, .2, flatSun));
          col = mix(col, sky * 1.15, clamp(rim * .8 * smoothstep(-.1, .3, flatSun), 0., 1.));
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    scene.add(this.earth);

    this.air = { sun: { value: this.sun } };
    const air = new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), new THREE.ShaderMaterial({
      uniforms: this.air, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        uniform vec3 sun; varying vec3 p;
        void main() {
          // How close this line of sight comes to the ground sets how much air it crosses.
          vec3 d = normalize(p - cameraPosition);
          vec3 low = cameraPosition + d * max(-dot(cameraPosition, d), 0.);
          float h = max(length(low) - 1., 0.), s = dot(normalize(low), sun);
          float day = smoothstep(-.22, .25, s);
          vec3 blue = mix(vec3(1., .36, .12), vec3(.22, .5, 1.), smoothstep(-.06, .22, s));
          vec3 col = blue * exp(-h / .0085) * 1.1 * day + vec3(.5, .75, 1.) * exp(-h / .0035) * day * .9 + vec3(.1, .26, .8) * exp(-h / .03) * day * .07;
          col += vec3(.10, .34, .20) * exp(-pow((h - .013) / .003, 2.)) * .05 * smoothstep(1.6, 1.1, length(cameraPosition)) * (1. - day);
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    air.renderOrder = 1; scene.add(air);

    this.disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow([[0, '#ffffff'], [0.05, '#ffffff'], [0.075, 'rgba(255,244,222,.55)'], [0.2, 'rgba(255,214,160,.16)'], [0.5, 'rgba(255,190,130,.04)'], [1, 'rgba(0,0,0,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.disc.scale.setScalar(26); scene.add(this.disc);
  }

  async load(url, onStep) {
    const loader = new THREE.TextureLoader(), most = this.renderer.capabilities.getMaxAnisotropy();
    const get = (name, colour) => loader.loadAsync(url(name)).then(t => {
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(8, most);
      this.renderer.initTexture(t); onStep?.();
      return t;
    });
    const [day, night, relief] = await Promise.all([get('day.jpg', true), get('night.jpg', true), get('relief.jpg', false)]);
    Object.assign(this.u, { });
    this.u.day.value = day; this.u.night.value = night; this.u.relief.value = relief; this.u.clouds.value = relief;
    // Big screens then get sharper pictures, without anyone waiting for them.
    if (this.renderer.capabilities.maxTextureSize >= 8192 && matchMedia('(pointer: fine)').matches && innerWidth > 900) {
      this.sharp = Promise.all([get('day-8k.jpg', true), get('clouds-8k.jpg', false)]).then(([d, c]) => {
        this.u.day.value = d; this.u.clouds.value = c; this.u.mask.value.set(1, 0, 0); day.dispose();
      }, () => {});
    }
  }

  stars(list, scene) {
    const p = [], c = [], s = [], k = new THREE.Color();
    for (const [ra, dec, mag, bv] of list) {
      const a = ra * Math.PI / 180, d = dec * Math.PI / 180;
      p.push(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
      const t = Math.max(0, Math.min(1, (bv + 0.3) / 1.9));
      k.setRGB(0.72 + 0.28 * Math.min(1, t * 2), 0.82 + 0.1 * (1 - Math.abs(t - 0.4)), 1 - 0.45 * t);
      const b = Math.min(1, 0.14 + 0.95 * 10 ** (-0.21 * (mag + 0.4)));
      c.push(k.r * b, k.g * b, k.b * b); s.push(Math.max(1.1, 3.4 - mag * 0.42));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1));
    this.sky = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { r: { value: this.renderer.getPixelRatio() } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 color; attribute float s; uniform float r; varying vec3 c; void main(){ c = color; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_PointSize = s * r; }',
      fragmentShader: 'varying vec3 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * smoothstep(1., .2, d), 1.); }',
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; scene.add(this.sky);
  }

  update(sun, turn, camera) {
    this.sun.copy(sun);
    this.earth.rotation.z = turn;
    this.u.sun.value.copy(sun).applyAxisAngle(THREE.Object3D.DEFAULT_UP.clone().set(0, 0, 1), -turn);
    this.u.eye.value.copy(camera.position).applyAxisAngle(new THREE.Vector3(0, 0, 1), -turn);
    this.u.near.value = THREE.MathUtils.clamp(1 - (camera.position.length() - 1.15) / 0.8, 0, 1);
    this.disc.position.copy(camera.position).addScaledVector(sun, 60);
  }
}
