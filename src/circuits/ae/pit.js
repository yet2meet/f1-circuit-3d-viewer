import * as THREE from 'three';
import { lampMat, makePath, std, V, ribbon, wall } from '../../engine/util.js';
import { buildPitPath, indexPath } from '../../kits/circuit-kit.js';
import { buildPitBays, createPitLaneContext, emitPitWallBeams } from '../../kits/pit-kit.js';
import { buildPitBuilding } from '../../kits/pitbuilding.js';
import { footprint, meshBatch, sign } from '../../kits/mesh-kit.js';

const SURFACE = 0.163;
const HALF_LANE = 3.25;
const DEPTH = 6.45;
const smooth = THREE.MathUtils.smoothstep;

export function yasPitProfile(map) {
  const flat = buildPitPath(map.pit, 1);
  const station = point => flat.dist[flat.pts.reduce((best, p, i) =>
    p.distanceToSquared(point) < flat.pts[best].distanceToSquared(point) ? i : best, 0)];
  const [entry, exit] = map.portals.map(p => station(V(...p)));
  const descent = entry + 3;
  const roofFrom = entry + 57;
  const roofTo = exit;
  const gradeEnd = roofTo + 57;
  // OSM supplies the crossing and alignment. Slopes and sections are model dimensions.
  const elevation = s => -DEPTH * smooth(s, descent, roofFrom) * (1 - smooth(s, roofTo, gradeEnd));
  const path = makePath(flat.pts.map((p, i) => p.clone().setY(elevation(flat.dist[i]))));
  const at = indexPath(path.pts, false, 30);
  const section = [descent, roofFrom, roofTo, gradeEnd];
  const grade = i => flat.dist[i];
  const byGrade = s => flat.dist.findIndex(d => d >= s);
  const cutout = (from, to) => {
    const edge = side => flat.pts.slice(byGrade(from), byGrade(to) + 1).map((p, k) => {
      const v = p.clone().addScaledVector(flat.nor[byGrade(from) + k], side * (HALF_LANE + 0.23));
      return [v.x, -v.z];
    });
    return [...edge(1), ...edge(-1).reverse()];
  };
  const groundAt = (x, z) => {
    const hit = at(x, z);
    return hit?.d < HALF_LANE + 0.18 && hit.height < 0 ? hit.height : 0;
  };
  return { path, at, station, section, grade, groundAt,
    cuts: [cutout(descent, roofFrom), cutout(roofTo, gradeEnd)] };
}

export function buildYasPit(scene, track, map, profile) {
  const root = new THREE.Group();
  root.name = 'ae-pit-complex';
  const { path, grade, section, station } = profile;
  const [descent, roofFrom, roofTo, gradeEnd] = section;
  const position = (i, off, y) => path.pts[i].clone().addScaledVector(path.nor[i], off).setY(path.pts[i].y + y);
  const { joins, addPavement, paint } = createPitLaneContext(scene, root, track, path, { position });
  const front = map.garage.slice(0, 2).map(p => V(...p));
  const axis = front[1].clone().sub(front[0]).normalize();
  const facing = new THREE.Vector3(axis.z, 0, -axis.x);
  const [start, end] = [station(front[0]), station(front[1])];
  const inGarage = i => start - 0.5 <= grade(i) && grade(i) <= end + 0.5;
  const apron = i => {
    const d = grade(i);
    const width = path.pts[i].clone().sub(front[0]).dot(facing);
    const taper = smooth(d, start - 23, start) * (1 - smooth(d, end, Math.min(end + 18, descent)));
    return THREE.MathUtils.lerp(HALF_LANE, Math.max(HALF_LANE, width + 0.38), taper);
  };
  addPavement('ae-pit-asphalt', { offA: HALF_LANE, offB: i => -apron(i), y: SURFACE, uv: 16 });
  const line = std('#f6f1df', {}, 0.86);
  const blue = std('#12a5ae', {}, 0.63);
  const concrete = std('#c1bfae', { side: THREE.DoubleSide }, 0.56);
  const fence = std('#8e9c9c', { metalness: 0.3 }, 0.46);
  const fitting = lampMat('#fff6ce', '#ffe3a5', 1.65);
  const batch = meshBatch(root);
  // The merge predicate intentionally ignores the two-dimensional crossing in the tunnel.
  const atGradeJoin = (i, side) => grade(i) < start || grade(i) > gradeEnd ? joins(i, side, 0.12) : false;
  paint(HALF_LANE - 0.25, HALF_LANE - 0.08, line, i => atGradeJoin(i, HALF_LANE), { y: SURFACE });
  paint(-HALF_LANE + 0.08, -HALF_LANE + 0.25, line, i => atGradeJoin(i, -HALF_LANE), { y: SURFACE });
  paint(-3.9, -3.4, blue, i => !inGarage(i) || apron(i) < 4.0, { y: SURFACE, yOff: 0.026 });
  emitPitWallBeams(batch, concrete, fence, path, position, {
    wallOff: HALF_LANE + 0.43, wallRelY: 0.63, railRelY: 1.56,
    postBotRelY: 1, postTopRelY: 1.63, skip: i => !inGarage(i) || atGradeJoin(i, HALF_LANE + 0.43),
  });

  const wallSkip = i => grade(i) < descent || grade(i) > gradeEnd;
  const roofSkip = i => grade(i) < roofFrom || grade(i) > roofTo;
  const underside = -1.10;
  for (const side of [-1, 1]) {
    const off = side * (HALF_LANE + 0.22);
    const geo = wall(path, { off, y: SURFACE, h: DEPTH + 0.85, skip: wallSkip });
    // Only the ramps have above-ground parapets. Under T1 both walls must
    // terminate at the ceiling, including the section under the racing line.
    const attr = geo.getAttribute('position');
    let top = 1;
    for (let i = 0; i < path.N; i++) {
      if (wallSkip(i)) continue;
      attr.setY(top, roofSkip(i) ? 0.78 : underside);
      top += 2;
    }
    geo.computeVertexNormals();
    const sidewall = new THREE.Mesh(geo, concrete);
    sidewall.name = 'ae-pit-tunnel-wall';
    root.add(sidewall);
    for (let i = 1; i < path.N; i++) {
      if (wallSkip(i) || wallSkip(i - 1) || !roofSkip(i)) continue;
      batch.beam(concrete, position(i - 1, off, 0).setY(0.77), position(i, off, 0).setY(0.77), 0.30);
    }
  }
  const roof = new THREE.Mesh(ribbon(path, {
    offA: HALF_LANE + 0.28, offB: -HALF_LANE - 0.28,
    heightAt: () => underside, skip: roofSkip,
  }), concrete);
  roof.name = 'ae-pit-tunnel-underside';
  root.add(roof);
  for (let i = 0; i < path.N; i++) {
    if (roofSkip(i) || i % 8) continue;
    for (const side of [-1, 1]) {
      const p = position(i, side * 2.35, 0).setY(underside - 0.06);
      batch.beam(fitting, p, p.clone().addScaledVector(path.tan[i], 2.5), 0.12);
    }
  }
  for (const s of [roofFrom, roofTo]) {
    const i = path.dist.findIndex((_, k) => grade(k) >= s);
    batch.beam(concrete, position(i, -3.5, 0).setY(-0.11), position(i, 3.5, 0).setY(-0.11), 1.55);
    const panel = sign('PIT EXIT', 5.6, 0.52, '#235664');
    panel.position.copy(path.pts[i]).setY(-0.07);
    panel.rotation.y = Math.atan2(path.tan[i].x, path.tan[i].z);
    root.add(panel);
  }

  const center = front[0].clone().lerp(front[1], 0.5);
  const depth = map.garage[2];
  // Retain the 40-bay layout and use the site's season ranking from pit entry.
  const garageSlots = buildPitBays({ mode: 'blocks', totalBays: 40, teamOffset: 6, baysPerTeam: 3 });
  const pitb = buildPitBuilding(root, null, {
    P: { front: [center.x, -center.z], f: [facing.x, -facing.z], L: front[0].distanceTo(front[1]), D: depth },
    band: ['YAS MARINA CIRCUIT', 'ABU DHABI GRAND PRIX 2026'],
    trackLabel: { name: 'YAS MARINA', km: '5.281 km' },
    tvLive: 'LIVE · YAS MARINA', trackPoints: map.track, garageSlots,
    podium: false,
  });
  pitb.group.name = 'ae-pit-building';
  for (let k = 0; k < garageSlots.length; k++) {
    if (!garageSlots[k] || garageSlots[k] === garageSlots[k - 1]) continue;
    const p = pitb.toWorld(pitb.bayX(k + 1), -4.6).setY(SURFACE + 0.047);
    for (const side of [-1, 1]) {
      const a = p.clone().addScaledVector(axis, side * 2.6);
      batch.beam(line, a, a.clone().addScaledVector(facing, 2.7), 0.075);
    }
    batch.beam(line, p.clone().addScaledVector(axis, -2.6), p.clone().addScaledVector(axis, 2.6), 0.075);
  }
  batch.flush();
  scene.add(root);
  const rear = front.map(p => p.clone().addScaledVector(facing, -depth));
  const camBuilding = { p: [...front, ...rear.reverse()].flatMap(p => [p.x, -p.z]), h: 13.6, m: 0 };
  // Level service apron between the garage rear and the paddock road.
  const apronRing = [rear[1], rear[0], rear[0].clone().addScaledVector(facing, -12),
    rear[1].clone().addScaledVector(facing, -12)].map(p => [p.x, -p.z]);
  const service = new THREE.Mesh(footprint(apronRing, -0.03, 0.13), std('#aaa69d', {}, 0.38));
  root.add(service);
  const closest = new THREE.Vector3();
  return {
    camBuilding, profile, underside, apron, serviceApron: apronRing, update(camera) {
      const near = pitb.axis.closestPointToPoint(camera.position, true, closest).distanceToSquared(camera.position) < 270 ** 2;
      for (const object of pitb.detail) object.visible = near;
    },
  };
}
