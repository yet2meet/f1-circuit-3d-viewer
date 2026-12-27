import * as THREE from 'three';
import { std } from './util.js';

// At ~20 pixels across a car, a 9 cm cell is smaller than one pixel.
// Collapse coincident detail once, in car space, retaining the F226 silhouette.
const cache = new WeakMap();

function clustered(parts) {
  const cells = new Map(), positions = [], indices = [];
  for (const [geometry, dx = 0, dy = 0, dz = 0] of parts) {
    if (!geometry) continue;
    const p = geometry.attributes.position;
    const remap = new Uint32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + dx, y = p.getY(i) + dy, z = p.getZ(i) + dz;
      const key = Math.round(x / 0.09) + 128 * (Math.round(y / 0.09) + 128 * Math.round(z / 0.09));
      if (!cells.has(key)) {
        cells.set(key, positions.length / 3);
        positions.push(x, y, z);
      }
      remap[i] = cells.get(key);
    }
    const src = geometry.index.array;
    for (let i = 0; i < src.length; i += 3) {
      const a = remap[src[i]], b = remap[src[i + 1]], c = remap[src[i + 2]];
      if (a !== b && b !== c && c !== a) indices.push(a, b, c);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setIndex(indices);
  out.computeVertexNormals();
  return out;
}

function farGeometry(data) {
  if (cache.has(data)) return cache.get(data);
  const { body, wheels, WHEEL_POS } = data;
  const parts = Object.entries(body).filter(([key]) => key !== 'paint').map(([, g]) => [g]);
  for (const [key, wheel] of Object.entries(wheels)) {
    for (const part of ['tyre', 'cover', 'metal']) parts.push([wheel[part], ...WHEEL_POS[key]]);
  }
  const geometry = { paint: clustered([[body.paint]]), dark: clustered(parts) };
  cache.set(data, geometry);
  return geometry;
}

export function createDistantCars(scene, data, paintMaterial, capacity) {
  const geometry = farGeometry(data);
  const paint = new THREE.InstancedMesh(geometry.paint.clone(), paintMaterial, capacity);
  const dark = new THREE.InstancedMesh(geometry.dark, std('#212327', { roughness: 0.68 }, 0.25), capacity);
  const ids = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  paint.geometry.setAttribute('aCarIdx', ids);
  for (const mesh of [paint, dark]) {
    mesh.name = 'distant-car';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return {
    write(slot, index, matrix) {
      paint.setMatrixAt(slot, matrix);
      dark.setMatrixAt(slot, matrix);
      ids.setX(slot, index);
    },
    finish(count) {
      paint.count = dark.count = count;
      if (count) ids.needsUpdate = paint.instanceMatrix.needsUpdate = dark.instanceMatrix.needsUpdate = true;
    },
  };
}
