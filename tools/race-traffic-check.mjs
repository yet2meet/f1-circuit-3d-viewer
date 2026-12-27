import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { TEAMS } from '../src/engine/teams.js';
import { createRaceTraffic, placeField } from '../src/engine/race-traffic.js';

// Separating axes for two oriented 5.6 x 2 m footprints. Height separates
// the two levels of a crossover. Use the same damped body yaw as the viewer.
function overlap(a, b) {
  const x = a.pos.x - b.pos.x, z = a.pos.z - b.pos.z;
  if (Math.abs(x) > 6 || Math.abs(z) > 6 || Math.abs(a.pos.y - b.pos.y) > 1.1) return false;
  const cos = Math.abs(a.dx * b.dx + a.dz * b.dz);
  const sin = Math.abs(a.dx * b.dz - a.dz * b.dx);
  const along = Math.max(Math.abs(x * a.dx + z * a.dz), Math.abs(x * b.dx + z * b.dz));
  const across = Math.max(Math.abs(x * a.dz - z * a.dx), Math.abs(x * b.dz - z * b.dx));
  return along < 2.8 * (1 + cos) + sin && across < 1 + cos + 2.8 * sin;
}

export function checkTraffic(track, wet, fps, seconds) {
  const cars = [...TEAMS, ...TEAMS].map(team => ({ team, pos: new Vector3(), dir: new Vector3() }));
  placeField(cars, track);
  const advance = createRaceTraffic(track, cars, wet);
  const dt = 1 / fps, damp = 1 - Math.exp(-24 * dt);
  const line = track.racingLine;
  for (let frame = 0; frame < seconds * fps; frame++) {
    advance(dt, wet);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      assert.ok(car.v > 0 && car.v <= 100 && Number.isFinite(car.s));
      assert.ok(!car.drs || (wet < 0.25 && car.braking === 0));
      assert.ok(Math.abs(car.lane) <= line.roomAt(car.s, Math.sign(car.lane)) + 1e-4);
      line.sample(car.s, car.lane, car.pos, car.dir, car.lateralSpeed, car.v);
      const yaw = Math.atan2(car.dir.x, car.dir.z);
      const delta = yaw - (car.yaw ?? yaw);
      car.yaw = (car.yaw ?? yaw) + Math.atan2(Math.sin(delta), Math.cos(delta)) * damp;
      car.dx = Math.sin(car.yaw);
      car.dz = Math.cos(car.yaw);
      for (let j = 0; j < i; j++) {
        if (overlap(car, cars[j])) assert.fail(`Overlap at ${frame / fps}s, wet=${wet}, cars ${i} and ${j}, station ${car.s % track.total}`);
      }
    }
  }
  assert.ok(cars.every(car => car.lap >= 2));
  return cars.reduce((sum, car) => sum + car.overtakes, 0);
}
