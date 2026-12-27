import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createServer } from 'vite';
import { MAX_LANE_OFFSET } from '../src/engine/racing-line.js';
import { checkTraffic } from './race-traffic-check.mjs';

// Headless geometry audit. No GPU, production render loop or collision code required.
const root = fileURLToPath(new URL('../', import.meta.url));
const noop = () => {};
const gradient = () => ({ addColorStop: noop });
const context = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient }, {
  get: (target, key) => target[key] ?? noop,
});
globalThis.document = { createElement: () => ({ getContext: () => context }) };
globalThis.__CIRCUIT_DATA_FETCH__ = async (path, binary) => {
  const data = await readFile(new URL('../public/' + path, import.meta.url));
  return binary ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : JSON.parse(data);
};

// Cover the entire range of lane offsets at one-metre intervals, including
// the wings. Ignore low surface details such as tyre marks, kerbs and paint.
function clearanceGrid(track) {
  const up = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3(), b = a.clone(), forward = a.clone();
  const cells = new Map(), samples = [];
  const cell = x => Math.floor(x / 12);
  const key = (x, z) => x * 65536 + z;
  function visit(box, fn) {
    for (let x = cell(box.min.x); x <= cell(box.max.x); x++) {
      for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
        if (fn(key(x, z))) return true;
      }
    }
    return false;
  }
  for (let s = 0; s < track.total; s++) {
    track.racingLine.sample(s, -MAX_LANE_OFFSET, a, forward);
    track.racingLine.sample(s, MAX_LANE_OFFSET, b, forward);
    const half = a.distanceTo(b) / 2 + 1.03;
    const right = up.clone().cross(forward).normalize();
    const matrix = new THREE.Matrix4().makeBasis(right, forward.clone().cross(right), forward);
    matrix.setPosition(a.lerp(b, 0.5));
    const body = new THREE.Box3(new THREE.Vector3(-half, 0.07, -2.85), new THREE.Vector3(half, 1.1, 2.85));
    const bounds = body.clone().applyMatrix4(matrix);
    const sample = { s, body, bounds, inverse: matrix.invert() };
    samples.push(sample);
    visit(bounds, id => {
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(sample);
    });
  }
  return (box, test) => {
    const intersects = sample => sample.bounds.intersectsBox(box) && (!test || test(sample));
    if (box.max.x - box.min.x > 500 || box.max.z - box.min.z > 500) return samples.some(intersects);
    return visit(box, id => cells.get(id)?.some(intersects));
  };
}

function obstacles(scene, track) {
  const overlaps = clearanceGrid(track);
  const bounds = new THREE.Box3(), world = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), tri = new THREE.Triangle();
  const hits = [];
  let station;
  function intersects({ body, inverse, s }) {
    tri.a.copy(a).applyMatrix4(inverse);
    tri.b.copy(b).applyMatrix4(inverse);
    tri.c.copy(c).applyMatrix4(inverse);
    station = s;
    return body.intersectsTriangle(tri);
  }
  scene.updateMatrixWorld(true);
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.visible === false || mesh.material.opacity === 0) return;
    if (mesh.parent.name === 'track' && mesh.renderOrder < 0) return;
    const g = mesh.geometry, p = g.attributes.position, idx = g.index?.array;
    if (!g.boundingBox) g.computeBoundingBox();
    for (let j = 0; j < (mesh.isInstancedMesh ? mesh.count : 1); j++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(j, world);
        world.premultiply(mesh.matrixWorld);
      } else world.copy(mesh.matrixWorld);
      bounds.copy(g.boundingBox).applyMatrix4(world);
      if (bounds.isEmpty() || !overlaps(bounds)) continue;
      for (let i = 0; i < (idx?.length ?? p.count); i += 3) {
        a.fromBufferAttribute(p, idx ? idx[i] : i).applyMatrix4(world);
        b.fromBufferAttribute(p, idx ? idx[i + 1] : i + 1).applyMatrix4(world);
        c.fromBufferAttribute(p, idx ? idx[i + 2] : i + 2).applyMatrix4(world);
        bounds.min.copy(a).min(b).min(c);
        bounds.max.copy(a).max(b).max(c);
        if (!overlaps(bounds, intersects)) continue;
        hits.push({ object: mesh.name || mesh.parent.name || mesh.id, instance: j, station, vertex: a.toArray() });
        return;
      }
    }
  });
  return hits;
}

const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { CIRCUITS } = await vite.ssrLoadModule('/src/circuits/index.js');
  const { buildTrackside } = await vite.ssrLoadModule('/src/engine/trackside.js');
  const { buildPaddockDecor } = await vite.ssrLoadModule('/src/engine/paddock-decor.js');
  const stress = process.argv.includes('--stress');
  const requested = process.argv.slice(2).filter(arg => arg !== '--stress');
  const circuits = requested.length ? CIRCUITS.filter(c => requested.includes(c.id)) : CIRCUITS;
  assert.equal(circuits.length, requested.length || CIRCUITS.length, 'Unknown or repeated circuit ID');
  const failures = [];
  for (const circuit of circuits) {
    const { default: profile } = await circuit.load();
    const scene = new THREE.Scene();
    const { track, stands, groundAt } = await profile.setup(scene, { step: noop, tr: zh => zh });
    const options = { circuitId: circuit.id, groundAt, stands };
    buildTrackside(scene, track, { ...profile.trackside, ...options });
    buildPaddockDecor(scene, track, stands, options);
    const hits = obstacles(scene, track);
    if (hits.length) failures.push({ id: circuit.id, hits });
    console.log(circuit.id, Math.ceil(track.total), 'samples,', hits.length, 'obstructions');
    for (const [wet, fps] of stress ? [[0, 60], [0, 30], [0.55, 30], [1, 20]] : [[0, 30]]) {
      const passes = checkTraffic(track, wet, fps, stress ? 900 : 180);
      console.log(circuit.id, wet, fps, passes, 'completed passes');
      if (!wet) assert.ok(passes > 0, `No passes in dry conditions at ${circuit.id}`);
    }
  }
  assert.deepEqual(failures, []);
} finally {
  await vite.close();
}
