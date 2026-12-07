// Cycle de vie d'un arbre : génération par tranches → pousse → adulte → résorption → nouvel arbre.
import { generateTree } from './generator.js';
import { buildTreeMesh } from './treeMesh.js';
import { buildBlossoms } from './blossoms.js';

const SLICE_MS = 7;      // budget de génération par image
const WITHER_S = 0.6;    // durée de la résorption avant un nouvel arbre

export class TreeController {
  constructor(scene, U, cfg, { onBuilt } = {}) {
    this.scene = scene; this.U = U; this.cfg = cfg; this.onBuilt = onBuilt;
    this.state = 'idle';
    this.data = null; this.wood = null; this.blossoms = null;
    this.t = 0; this.seed = null; this.pending = null;
    this.growSeconds = cfg.GROW_SECONDS;
  }

  /** Lance un nouvel arbre (résorbe l'actuel s'il existe). */
  plant(seed) {
    if (this.wood && this.state !== 'withering') {
      this.state = 'withering';
      this.t = 0;
      this.witherFrom = [this.U.uGrow.value, this.U.uBloomGrow.value];
      this.pending = seed;
    } else if (this.state === 'withering') {
      this.pending = seed;
    } else {
      this._generate(seed);
    }
  }

  _generate(seed) {
    this._dispose();
    this.seed = seed;
    this.gen = generateTree(seed);
    this.state = 'generating';
    this.U.uGrow.value = 0;
    this.U.uBloomGrow.value = 0;
  }

  _dispose() {
    for (const m of [this.wood, this.blossoms]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.wood = this.blossoms = null;
  }

  _build() {
    this.wood = buildTreeMesh(this.data, this.U);
    this.blossoms = buildBlossoms(this.data, this.U, this.cfg.FLOWER_DENSITY, this.seed);
    this.scene.add(this.wood, this.blossoms);
    this.onBuilt?.(this);
  }

  /** Termine la pousse immédiatement (tests, mouvement réduit). */
  finishGrowth() { if (this.state === 'growing') this.t = this.growSeconds; }

  get grown() { return this.state === 'grown'; }

  update(dt) {
    const U = this.U;
    switch (this.state) {
      case 'generating': {
        const t0 = performance.now();
        while (performance.now() - t0 < SLICE_MS) {
          const r = this.gen.next();
          if (r.done) {
            this.data = r.value;
            this.gen = null;
            this._build();
            this.state = 'growing';
            this.t = 0;
            break;
          }
        }
        break;
      }
      case 'growing': {
        this.t += dt;
        const T = this.growSeconds;
        // bois sur les 70 % du temps (tronc → branches), fleurs ensuite en chevauchement
        const gw = Math.min(1, this.t / (T * 0.7));
        U.uGrow.value = 1 - Math.pow(1 - gw, 1.6);
        U.uBloomGrow.value = Math.min(1, Math.max(0, (this.t - T * 0.55) / (T * 0.45)));
        if (this.t >= T) { U.uGrow.value = 1; U.uBloomGrow.value = 1; this.state = 'grown'; }
        break;
      }
      case 'withering': {
        this.t += dt;
        const k = Math.max(0, 1 - this.t / WITHER_S);
        U.uGrow.value = this.witherFrom[0] * k;
        U.uBloomGrow.value = this.witherFrom[1] * k * k;
        if (k <= 0) this._generate(this.pending);
        break;
      }
      default:
    }
  }

  stats() {
    return {
      seed: this.seed,
      state: this.state,
      nodes: this.data?.nodes.length ?? 0,
      woodTriangles: this.wood?.userData.triangles ?? 0,
      blossoms: this.blossoms?.geometry.instanceCount ?? 0,
    };
  }
}
