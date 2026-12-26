// The scene around one or two objects. Units are kilometres, measured from the point between
// them, so that metres stay sharp even though the Earth is thousands of kilometres wide.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { buildModel, surroundings } from './models.js';
import { KINDS } from './catalogue.js';
import { pieceCount } from './breakup.js';

const line = (color, width, more) => {
  const l = new Line2(new LineGeometry(), new LineMaterial({ color, linewidth: width, transparent: true, depthWrite: false, toneMapped: false, ...more }));
  l.frustumCulled = false; l.geometry.setPositions([0, 0, 0, 0, 0, 1]); return l;
};

// A soft round dot for each piece of debris.
export function spark() {
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#fff'); g.addColorStop(0.6, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
}

export class Closeup {
  constructor(renderer) {
    this.scene = new THREE.Scene(); this.scene.environment = surroundings(renderer); this.scene.environmentIntensity = 0.55;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.001, 10);
    this.key = new THREE.DirectionalLight('#fff6e8', 4.2); this.bounce = new THREE.DirectionalLight('#6fa4ff', 0.9);
    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.radius = 2;
    this.scene.add(this.key, this.key.target, this.bounce, this.bounce.target);
    this.rails = [line('#fff', 2), line('#fff', 2)]; this.gap = line('#ff2e4d', 2.5, { depthTest: false });
    this.scene.add(...this.rails, this.gap);
    this.models = []; this.on = false;

    const g = new THREE.BufferGeometry(); this.dust = new Float32Array(pieceCount * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.dust, 3));
    this.pieces = new THREE.Points(g, new THREE.PointsMaterial({ map: spark(), color: '#ffc18a', size: 6 * renderer.getPixelRatio(), sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.pieces.frustumCulled = false; this.pieces.visible = false;
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, '#fff'); r.addColorStop(0.18, '#fff'); r.addColorStop(0.35, 'rgba(255,214,160,.7)'); r.addColorStop(1, 'rgba(255,90,40,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128);
    this.blast = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false })); this.blast.visible = false;
    this.scene.add(this.pieces, this.blast);
  }

  enter(objects) {
    const kinds = objects.map(o => o.kind), seeds = objects.map(o => o.number);
    this.leave(); this.on = true;
    this.models = kinds.map((k, i) => { const m = buildModel(objects[i]); m.userData = { ...m.userData, kind: k, spin: new THREE.Vector3(Math.sin(seeds[i]), Math.cos(seeds[i] * 2), Math.sin(seeds[i] * 3)).normalize() }; this.scene.add(m); return m; });
    kinds.forEach((k, i) => this.rails[i].material.color.set(KINDS[k].colour));
    for (const l of [...this.rails, this.gap]) l.visible = kinds.length === 2;
  }
  leave() {
    for (const m of this.models) { this.scene.remove(m); }
    this.models = []; this.on = false; this.pieces.visible = this.blast.visible = false;
  }

  // Fits the shadow map around the models, so they shade themselves crisply at any scale.
  shade(at, sun, size) {
    const near = at.length === 2 && at[0].distanceTo(at[1]) < size * 5, reach = size * 1.5 + (near ? at[0].distanceTo(at[1]) / 2 : 0), s = this.key.shadow;
    this.key.target.position.set(0, 0, 0); if (at[0] && !near) this.key.target.position.copy(at[0]); else if (near) this.key.target.position.addVectors(at[0], at[1]).multiplyScalar(0.5);
    this.key.position.copy(sun).setLength(reach * 2).add(this.key.target.position);
    Object.assign(s.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: reach * 0.5, far: reach * 3.5 }); s.camera.updateProjectionMatrix(); s.normalBias = size * 0.004; s.bias = -0.0006;
  }

  // at: positions in km from the middle. way: the direction one passes the other.
  update({ at, way, eye, quaternion, distance, sun, up, lit, time, scale }) {
    const c = this.camera;
    c.position.copy(eye); c.quaternion.copy(quaternion); c.near = distance * 0.01; c.far = distance * 400; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.shade(at, sun, distance * scale); this.key.intensity = 0.9 + 3.4 * lit; this.bounce.position.copy(up).negate(); this.bounce.intensity = 0.5 + 0.55 * lit;
    this.scene.environmentIntensity = 0.5 + 0.15 * lit;
    const x = new THREE.Vector3(), z = new THREE.Vector3(), basis = new THREE.Matrix4();
    this.models.forEach((m, i) => {
      if (!at[i]) return;
      m.position.copy(at[i]); m.scale.setScalar(distance * scale);
      z.copy(up); x.copy(way).addScaledVector(up, -way.dot(up)).normalize(); if (i) x.negate();
      m.quaternion.setFromRotationMatrix(basis.makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
      if (m.userData.kind > 1) m.rotateOnAxis(m.userData.spin, time * (m.userData.kind === 3 ? 0.9 : 0.35) + i);
      else m.rotateZ(1.15 + i * 0.5).rotateX(m.userData.kind ? 0.9 : 0.5);
    });
    if (at.length === 2) {
      const reach = distance * 30;
      this.rails.forEach((l, i) => { const s = i ? -1 : 1, a = at[i]; l.geometry.setPositions([a.x, a.y, a.z, a.x - s * way.x * reach, a.y - s * way.y * reach, a.z - s * way.z * reach]); l.material.opacity = 0.55; });
      this.gap.geometry.setPositions([...at[0].toArray(), ...at[1].toArray()]);
    }
  }
}
