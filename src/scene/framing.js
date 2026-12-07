// Cadrage : distance minimale pour que l'arbre entier tienne dans l'image avec une marge,
// quel que soit le format de la fenêtre (paysage, portrait 375×812…).
// On projette un échantillon des vrais points de l'arbre (élargis pour couvrir les fleurs)
// et on garde le pire cas sur 8 azimuts : la marge tient quand on tourne autour.
import * as THREE from 'three';

const cam = new THREE.PerspectiveCamera();
const v = new THREE.Vector3();
const AZIMUTHS = 8;

/** Axe de visée (cx, cz), hauteur H et échantillon de points englobants. */
export function treeExtents(data, pad = 0.3, maxPoints = 500) {
  const { bbMin, bbMax, nodes } = data;
  const cx = (bbMin[0] + bbMax[0]) / 2, cz = (bbMin[2] + bbMax[2]) / 2;
  const step = Math.max(1, Math.floor(nodes.length / maxPoints));
  const pts = [];
  let H = 0;
  for (let i = 0; i < nodes.length; i += step) {
    if (nodes[i].root) continue; // les racines plongent sous le sol : hors cadre
    const p = nodes[i].p;
    const dx = p[0] - cx, dz = p[2] - cz, r = Math.hypot(dx, dz) || 1;
    const k = (r + pad) / r; // élargi horizontalement de pad
    pts.push([cx + dx * k, p[1] + pad, cz + dz * k]);
    H = Math.max(H, p[1] + pad);
  }
  pts.push([cx, 0, cz]); // pied du tronc
  return { cx, cz, H, pts };
}

/**
 * Plus petite distance caméra–cible telle que tous les points soient visibles sous tous les azimuts,
 * à `margin` près (fraction de la demi-largeur/hauteur de l'image, de chaque côté).
 * `marginX` (facultatif) borne la largeur séparément : 0.5 = l'arbre occupe au plus la moitié de la largeur.
 */
export function fitDistance(camera, ext, targetY, polar, margin = 0.08, marginX = margin) {
  cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far;
  cam.updateProjectionMatrix();
  const lim = 1 - margin, limX = 1 - marginX;
  const fits = (d, az) => {
    const s = Math.sin(polar);
    cam.position.set(ext.cx + d * s * Math.sin(az), targetY + d * Math.cos(polar), ext.cz + d * s * Math.cos(az));
    cam.lookAt(ext.cx, targetY, ext.cz);
    cam.updateMatrixWorld();
    for (const p of ext.pts) {
      v.set(p[0], p[1], p[2]).applyMatrix4(cam.matrixWorldInverse);
      if (v.z > -cam.near) return false;
      v.applyMatrix4(cam.projectionMatrix);
      if (Math.abs(v.x) > limX || Math.abs(v.y) > lim) return false;
    }
    return true;
  };
  let worst = 0;
  for (let a = 0; a < AZIMUTHS; a++) {
    const az = (a / AZIMUTHS) * Math.PI * 2;
    let lo = Math.max(0.5, worst), hi = 400;
    if (fits(lo, az)) continue; // déjà couvert par le pire cas courant
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid, az)) hi = mid; else lo = mid;
    }
    worst = Math.max(worst, hi);
  }
  return worst;
}
