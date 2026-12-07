// Souris : rafale locale et détection du clic sans glisser (moins de 5 px et 350 ms entre appui et relâche).
//
// La rafale n'est pas un déplacement qui suivrait le curseur (effet caoutchouc) : le trajet du curseur
// dépose des « bouffées » d'énergie, une toutes les 75 ms, proportionnelles à sa vitesse. Chaque bouffée
// monte en ~60 ms puis s'éteint (≈ 0,3 s) sans jamais changer de signe, et disparaît d'elle-même
// au bout de 0,6 s : les rameaux frémissent puis reviennent au repos sans dépasser ni rebondir.
import * as THREE from 'three';
import { GUSTS } from './wind.js';

const CLICK_PX = 5;
const CLICK_MS = 350;
const SAMPLE_S = 0.075;   // une bouffée toutes les 75 ms au plus
const RISE_S = 0.06;      // montée
const FALL_S = 0.28;      // extinction
const LIFE_S = SAMPLE_S * GUSTS; // 0,6 s : la plus ancienne s'est éteinte quand sa place est reprise
const MAX_SPEED = 4;      // m/s
const MIN_SPEED = 0.25;   // en dessous : pas de rafale (curseur qui dérive)

export class PointerWind {
  constructor(canvas, camera, target, U, { strength = 1, onClick, onGust } = {}) {
    this.canvas = canvas; this.camera = camera; this.target = target; this.U = U;
    this.strength = strength; this.onClick = onClick; this.onGust = onGust;
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane();
    this.ndc = new THREE.Vector2();
    this.pos = new THREE.Vector3(0, -100, 0);
    this.last = null; this.lastT = 0;
    this.vel = new THREE.Vector3();
    this.inst = new THREE.Vector3();
    this.active = false;
    this.locked = false; // mode AFK manuel : ni vent, ni clic
    this.down = null;
    this.sinceSample = 0;
    this.puffs = Array.from({ length: GUSTS }, () => ({ p: new THREE.Vector3(0, -100, 0), dir: new THREE.Vector3(1, 0, 0), amp: 0, age: 99 }));
    this.next = 0;

    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('pointerleave', () => { this.last = null; this.active = false; });
    canvas.addEventListener('pointerdown', (e) => {
      this.down = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false };
      canvas.classList.add('dragging');
    });
    window.addEventListener('pointerup', (e) => {
      canvas.classList.remove('dragging');
      const d = this.down;
      this.down = null;
      if (!d || d.moved || e.timeStamp - d.t > CLICK_MS || this.locked) return;
      this.onClick?.(e.clientX, e.clientY);
    });
  }

  /** Point de la scène sous le curseur, sur le plan face caméra passant par la cible. */
  project(clientX, clientY, out) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const n = this.camera.getWorldDirection(new THREE.Vector3());
    this.plane.setFromNormalAndCoplanarPoint(n, this.target);
    return this.ray.ray.intersectPlane(this.plane, out);
  }

  _move(e) {
    if (this.locked) { this.last = null; this.active = false; return; }
    if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > CLICK_PX) this.down.moved = true;
    // pendant un glisser, on tourne la caméra : pas de vent
    if (this.down?.moved) { this.last = null; this.active = false; return; }
    const p = this.project(e.clientX, e.clientY, new THREE.Vector3());
    if (!p) return;
    if (this.last) {
      const dt = Math.max(1 / 240, (e.timeStamp - this.lastT) / 1000);
      this.inst.copy(p).sub(this.last).divideScalar(dt);
      if (this.inst.length() > MAX_SPEED) this.inst.setLength(MAX_SPEED);
      this.vel.lerp(this.inst, 0.35);
    }
    this.last = p; this.lastT = e.timeStamp;
    this.pos.copy(p);
    this.active = true;
  }

  /** Bouffée imposée (tests, secousse) : position, sens, amplitude. */
  puff(p, dir, amp) {
    const f = this.puffs[this.next];
    this.next = (this.next + 1) % GUSTS;
    f.p.copy(p); f.dir.copy(dir).normalize(); f.amp = amp; f.age = 0;
  }

  update(dt) {
    // la vitesse retombe vite quand le curseur s'arrête
    this.vel.multiplyScalar(Math.exp(-dt / 0.12));
    this.sinceSample += dt;
    const speed = this.vel.length();
    if (this.active && this.sinceSample >= SAMPLE_S && speed > MIN_SPEED) {
      this.sinceSample = 0;
      const amp = (Math.min(speed, MAX_SPEED) / 2.4) * this.strength;
      this.puff(this.pos, this.vel, amp);
      this.onGust?.(this.pos, amp);
    }
    const G = this.U.uGust.value, D = this.U.uGustDir.value;
    this.puffs.forEach((f, i) => {
      f.age += dt;
      const env = f.age >= LIFE_S ? 0
        : (1 - Math.exp(-f.age / RISE_S)) * Math.exp(-f.age / FALL_S) * (1 - smooth(LIFE_S * 0.65, LIFE_S, f.age));
      G[i].set(f.p.x, f.p.y, f.p.z, f.amp * env);
      D[i].copy(f.dir);
    });
    this.U.uMouseVel.value.copy(this.vel).multiplyScalar(this.strength);
  }
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
