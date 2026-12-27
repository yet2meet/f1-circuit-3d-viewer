import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { loadF1CarGLB } from '../src/engine/f1car-glb.js';
import { createDistantCars } from '../src/engine/car-lod.js';
import { makePath } from '../src/engine/util.js';
import { createRacingLine } from '../src/engine/racing-line.js';
import { createRaceTraffic } from '../src/engine/race-traffic.js';
import { createRacePace, selectGear } from '../src/engine/race-pace.js';

// Three's file loader emits progress events even for a local data URL.
globalThis.ProgressEvent ??= class extends Event {};
const bytes = await readFile(new URL('../public/models/f226.glb', import.meta.url));
const data = await loadF1CarGLB('data:model/gltf-binary;base64,' + bytes.toString('base64'));
const scene = new THREE.Scene();
const distant = createDistantCars(scene, data, new THREE.MeshStandardMaterial(), 22);
const paint = scene.children.find(m => m.geometry.attributes.aCarIdx);
const farTriangles = scene.children.reduce((sum, m) => sum + m.geometry.index.count / 3, 0);
assert.ok(data.body.paint.index.count > data.body.paint.attributes.position.count);
assert.ok(farTriangles > 0 && farTriangles < data.totalTris / 4);
for (const visible of [[0, 11, 21], [21, 8], [], [4]]) {
  visible.forEach((id, slot) => distant.write(slot, id, new THREE.Matrix4().makeTranslation(id, 0, 0)));
  distant.finish(visible.length);
  for (const mesh of scene.children) {
    assert.equal(mesh.count, visible.length);
    visible.forEach((id, slot) => {
      assert.equal(paint.geometry.attributes.aCarIdx.getX(slot), id);
      assert.equal(mesh.instanceMatrix.array[slot * 16 + 12], id);
    });
  }
}
console.log(`F226: ${data.totalTris} source triangles, ${farTriangles} distant triangles, instance IDs verified`);

// A tight, elevated loop exercises the inside clearance after smoothing
// and the seam at the start of a new lap, including negative grid offsets.
const radius = 18, halfWidth = 5.5;
const track = makePath(Array.from({ length: 160 }, (_, i) => {
  const a = i * Math.PI / 80;
  return new THREE.Vector3(radius * Math.sin(a), Math.sin(2 * a), radius * Math.cos(a));
}), true);
track.curv = new Float32Array(track.N).fill(1 / radius);
track.widthAt = () => halfWidth;
const line = createRacingLine(track);
const pos = new THREE.Vector3(), dir = new THREE.Vector3(), next = new THREE.Vector3();
for (let s = -20; s < track.total; s += 0.25) {
  line.sample(s, 0, pos, dir);
  assert.ok(Math.abs(dir.length() - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(pos.x, pos.z) - radius) < halfWidth - 1.45);
  assert.ok(Math.abs(line.offsetAt(s)) <= halfWidth - 1.65 + 1e-5);
  line.sample(s + track.total, 0, next, dir);
  assert.ok(pos.distanceTo(next) < 1e-5);
}
console.log('Racing line: corner clearance and lap continuity verified');

// On a broad oval, start on opposite sides of lap zero. The trailing
// car must leave the slipstream, clear the rival and only then come back.
const loop = makePath(Array.from({ length: 800 }, (_, i) => {
  const angle = i * Math.PI / 400;
  return new THREE.Vector3(500 * Math.sin(angle), 0, 500 * Math.cos(angle));
}), true);
loop.curv = new Float32Array(loop.N).fill(1 / 500);
loop.widthAt = () => 6.5;
loop.racingLine = createRacingLine(loop);
const pace = createRacePace(loop);
assert.ok(pace.speedAt(0, 1) < pace.speedAt(0, 0));
assert.equal(selectGear(86 / 3.6, 1), 2);
assert.equal(selectGear(84 / 3.6, 2), 2);
assert.equal(selectGear(70 / 3.6, 2), 1);

for (const fps of [20, 60, 120]) {
  const attacker = { s: loop.total - 15, team: { pace: 1.03 } };
  const rival = { s: loop.total + 5, team: { pace: 0.98 } };
  const advance = createRaceTraffic(loop, [attacker, rival]);
  let alongside = false;
  for (let frame = 0; frame < 12 * fps; frame++) {
    const before = attacker.v;
    advance(1 / fps, 0);
    assert.ok(Math.abs(attacker.v - before) * fps < 60);
    if (Math.abs(attacker.s - rival.s) < 5.6) {
      alongside = true;
      assert.ok(Math.abs(attacker.lane - rival.lane) > 2.1);
    }
  }
  assert.ok(alongside && attacker.s > rival.s + 6);
  assert.equal(attacker.lap, 2);
  assert.equal(attacker.overtakes, 1);
  assert.ok(Math.abs(attacker.lane) < 0.01 && Math.abs(rival.lane) < 0.01);
}
console.log('Traffic: wet pace, shifts and complete passes across lap zero verified');
