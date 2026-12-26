import * as THREE from 'three';
import { ribbon, std, wall } from './util.js';
import { groundDetail } from './textures.js';

// Follow the road across the entire paved shoulder / runoff. Only the foot
// of the retaining wall samples the terrain. At stacked roads this keeps
// the upper carriageway intact without lifting the ground under the lower one.
export function buildRoadbed(group, track, groundAt) {
  const { path, widthAt, wallGap, gwL, gwR, runoff, skipScenery } = track;
  const surface = runoff
    ? groundDetail(std('#69844d', { roughness: 1 }, 0.25), 'grass', { size: 3, k: 0.6 })
    : groundDetail(std('#34363b', { roughness: 0.92 }, 0.45), 'asphalt', { size: 3, k: 0.5 });
  // Allow for reversed inner triangles where a kerb curls around a hairpin.
  surface.side = THREE.DoubleSide;
  const retaining = std(runoff ? '#736f60' : '#968e82', { roughness: 1, side: THREE.DoubleSide }, 0.24);
  const y = runoff ? 0.065 : 0.145;
  // Lap the shoulder one sample under the tunnel pavement at each portal.
  const inside = i => skipScenery(i) && skipScenery((i + path.N - 1) % path.N) && skipScenery(i + 1);
  for (const side of [1, -1]) {
    const widths = side > 0 ? gwL : gwR;
    const inner = i => side * (widthAt(i) - 0.25);
    const outer = i => side * (widthAt(i) + wallGap + widths[i] + 0.55);
    const deck = new THREE.Mesh(ribbon(path, {
      offA: side > 0 ? outer : inner, offB: side > 0 ? inner : outer, y, skip: inside,
    }), surface);
    deck.name = 'circuit-shoulder';
    deck.receiveShadow = true;
    deck.renderOrder = -1.5;
    group.add(deck);

    const skirt = wall(path, { off: outer, y: y - 1, h: 1, skip: skipScenery });
    const pos = skirt.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      const ground = groundAt(pos.getX(i), pos.getZ(i));
      pos.setY(i, Math.min(pos.getY(i), ground - 0.6));
    }
    skirt.computeVertexNormals();
    const face = new THREE.Mesh(skirt, retaining);
    face.name = 'circuit-retaining-wall';
    face.receiveShadow = true;
    group.add(face);
  }
}
