import * as THREE from 'three';
import { canvasTex, ribbon, rng } from './util.js';

let rubber;

// The longitudinal axis repeats, the transverse axis spans six metres.
// Two overlapping tyre paths sit inside a broader, feathered deposit.
function wearTexture() {
  const random = rng(417);
  const tex = canvasTex(1024, 256, (ctx, w, h) => {
    const band = (y, radius, alpha) => {
      const g = ctx.createLinearGradient(0, y - radius, 0, y + radius);
      for (const [u, a] of [[0, 0], [0.3, 0.6], [0.5, 1], [0.7, 0.6], [1, 0]]) {
        g.addColorStop(u, `rgba(4,6,9,${a * alpha})`);
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, y - radius, w, 2 * radius);
    };
    band(h / 2, h / 2, 0.35);
    for (const side of [-1, 1]) {
      const centre = h * (0.5 + side * 0.8 / 6);
      band(centre, 38, 0.4);
      for (let i = 0; i < 180; i++) {
        const x = random() * w, length = 18 + random() * 290;
        const y = centre + (random() + random() - 1) * 45;
        const dy = (random() - 0.5) * 9;
        ctx.lineWidth = 0.4 + random() * 2.8;
        ctx.strokeStyle = `rgba(0,0,0,${0.04 + random() * 0.25})`;
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + length, y + dy);
        ctx.moveTo(x - w, y); ctx.lineTo(x - w + length, y + dy);
        ctx.stroke();
      }
    }
  }, [1, 1]);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function buildTrackWear({ path, racingLine, widthAt, skipScenery }) {
  const { N, total } = path;
  const { offsetAt, curvatureAt } = racingLine;
  // Match the asphalt triangles exactly, including crests and hairpins.
  // Only UVs move towards the apex, so the overlay cannot cut through a slope.
  const geometry = ribbon(path, {
    offA: widthAt, offB: i => -widthAt(i), y: 0.162, skip: skipScenery,
    uv: total / Math.round(total / 43),
  });
  const color = new THREE.BufferAttribute(new Float32Array((N + 1) * 8), 4);
  const uv = geometry.attributes.uv;
  for (let row = 0; row <= N; row++) {
    const i = row % N, distance = path.dist[i];
    const k = Math.abs(curvatureAt(distance));
    const offset = offsetAt(distance);
    const braking = Math.max(0, Math.abs(curvatureAt(distance + 34)) - k);
    const load = THREE.MathUtils.clamp(0.18 + k * 17 + braking * 28, 0.18, 0.82);
    for (let edge = 0; edge < 2; edge++) {
      const vertex = 2 * row + edge;
      const lateral = (edge ? -1 : 1) * widthAt(i);
      uv.setY(vertex, 0.5 + (offset - lateral) / 6);
      color.setXYZW(vertex, 1, 1, 1, load);
    }
  }
  geometry.setAttribute('color', color);
  rubber ??= wearTexture();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map: rubber, vertexColors: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  mesh.name = 'racing-line-rubber';
  mesh.renderOrder = -1.12;
  return mesh;
}
