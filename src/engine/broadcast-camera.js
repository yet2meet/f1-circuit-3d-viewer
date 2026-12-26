import * as THREE from 'three';

// Fixed trackside cameras are indexed by lap distance, so stacked roads
// at a crossover never compete for the same nearest XZ point.
function passageShots(track, sections) {
  const shots = [];
  const ds = track.total / track.N;
  const add = (from, to, index, side, offset = -0.65) => {
    const i = THREE.MathUtils.euclideanModulo(index, track.N);
    const position = track.pts[i].clone();
    position.addScaledVector(track.nor[i], side * (track.widthAt(i) + offset));
    position.y += 3.1;
    shots.push({ from, to, position });
  };
  for (const { startIdx, endIdx } of sections) {
    const start = track.dist[startIdx], end = track.dist[endIdx];
    const sign = track.curv[startIdx] > 0 ? 1 : -1;
    // Cut to a low portal camera before the old exterior shot loses sight.
    add(start - 28, start, startIdx - Math.round(38 / ds), sign);
    if (end - start < 40) {
      add(start, end, Math.round((startIdx + endIdx) / 2), sign, 0.9);
    } else {
      // Keep sightlines short on curved bores. Hand off before the car
      // reaches each camera and watch the last few metres from behind.
      const count = Math.ceil((end - start) / 54);
      const step = (endIdx - 1 - startIdx) / count;
      let from = start;
      for (let k = 1; k <= count; k++) {
        const i = startIdx + Math.round(k * step);
        const to = track.dist[i] - 11;
        add(from, to, i, track.curv[i] > 0 ? -1 : 1);
        from = to;
      }
      add(from, end, endIdx - Math.round(34 / ds), -sign);
    }
    add(end, end + 26, endIdx + Math.round(35 / ds), -sign);
  }
  return shots;
}

export function createBroadcastCamera({ track, stands, groundAt, coveredSections = [] }, limits) {
  const shots = passageShots(track, coveredSections);
  const position = new THREE.Vector3();
  let timer = 0, lastShot, lastCar;

  function pickExterior(car, distance) {
    const idx = Math.round(distance / track.total * track.N) % track.N;
    const ds = track.total / track.N;
    for (const metres of [95, 130, 65, 165, 42]) {
      const ahead = (idx + Math.round(metres / ds)) % track.N;
      if (track.skipScenery(ahead)) continue;
      const p = track.pts[ahead], n = track.nor[ahead];
      for (const side of [1, -1]) {
        if (side === 1 && track.pitLeft && track.pitZone(ahead)) continue;
        const buffer = side > 0 ? track.gwL[ahead] : track.gwR[ahead];
        position.copy(p).addScaledVector(n, (track.widthAt(ahead) + buffer + 8.5) * side);
        const { x, z } = position;
        if (stands.some(s => (s.center.x - x) ** 2 + (s.center.z - z) ** 2 < ((s.radius ?? (s.L ?? 60) * 0.5) + 4) ** 2)) continue;
        position.y = Math.max(groundAt?.(x, z) ?? p.y, p.y) + 5.2;
        if (!limits.obstructed(position, car.pos)) return;
      }
    }
    // Dense city blocks can rule out both sides. Use a short view along
    // the road, keeping the lens above the verge and inside the fence.
    const near = (idx + Math.round(24 / ds)) % track.N;
    position.copy(track.pts[near]).addScaledVector(track.nor[near], track.widthAt(near) - 1);
    position.y += 3.6;
  }

  return function update(car, dt, reset) {
    const distance = THREE.MathUtils.euclideanModulo(car.s + 1e-6, track.total);
    const shot = shots.find(s => distance >= s.from && distance < s.to);
    timer += dt;
    if (shot) {
      position.copy(shot.position);
      timer = 0;
    } else if (reset || lastShot || lastCar !== car || timer > 5.5 ||
               position.distanceToSquared(car.pos) > 260 ** 2 ||
               (timer > 0.4 && limits.obstructed(position, car.pos))) {
      pickExterior(car, distance);
      timer = 0;
    }
    lastShot = shot;
    lastCar = car;
    return position;
  };
}
