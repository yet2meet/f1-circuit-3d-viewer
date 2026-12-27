// 座位的共用部分（各赛道的看台共用）：几何、实例矩阵、世界坐标、朝向、颜色
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ROW_D = 0.85;   // 排距（米）
export const PITCH = 0.55;   // 座距（米）
export const SELECTED_COLOR = new THREE.Color('#ffffff');
export const MARKED_SEAT_SCALE = 1.35;
export const MARKED_SEAT_LIFT = 0.12;
const UP = new THREE.Vector3(0, 1, 0);

function normalizeSeatGeo(g) {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  }
  for (const key of Object.keys(out.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') out.deleteAttribute(key);
  }
  return out;
}

const seatShells = new WeakMap();

export function seatGeometry() {
  // Sculpted bucket stadium seat: contoured pan + ergonomic angled backrest + curved upper lip
  // Side profile in [z, y] where -Z faces the track and +Z is the backrest side (72 tris total).
  const profile = [
    [-0.22, 0.405],
    [0.145, 0.415],
    [0.23, 0.87],
    [0.185, 0.89],
    [0.155, 0.855],
    [0.115, 0.475],
    [-0.22, 0.455],
  ];
  const shape = new THREE.Shape();
  profile.forEach(([z, y], i) => (i ? shape.lineTo(-z, y) : shape.moveTo(-z, y)));
  shape.closePath();

  const shell = new THREE.ExtrudeGeometry(shape, { depth: 0.40, bevelEnabled: false });
  shell.rotateY(Math.PI / 2);
  shell.translate(-0.20, 0, 0);

  const armL = new THREE.BoxGeometry(0.036, 0.036, 0.24).translate(-0.217, 0.555, -0.02);
  const armR = new THREE.BoxGeometry(0.036, 0.036, 0.24).translate(0.217, 0.555, -0.02);
  const legL = new THREE.BoxGeometry(0.028, 0.405, 0.085).translate(-0.165, 0.2025, 0.045);
  const legR = new THREE.BoxGeometry(0.028, 0.405, 0.085).translate(0.165, 0.2025, 0.045);

  const merged = mergeGeometries([shell, armL, armR, legL, legR].map(normalizeSeatGeo), false);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  // Keep both faces of the pan and back. End caps, arms and supports are
  // sub-pixel in the moving track camera (eight triangles per seat).
  const raceShell = new THREE.BufferGeometry();
  const positions = [];
  for (const i of [0, 1, 2, 4, 5, 6]) {
    const [z, y] = profile[i];
    positions.push(-0.20, y, z, 0.20, y, z);
  }
  raceShell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const indices = [];
  for (const i of [0, 2, 6, 8]) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  raceShell.setIndex(indices);
  raceShell.computeVertexNormals();
  seatShells.set(merged, raceShell);
  return merged;
}

// Passing the stands at racing speed only the coloured pan and backrest
// resolve. Keep instance transforms/colours intact for returning to seat view.
export function createSeatLOD(stands, mobile) {
  const rows = stands.filter(s => s.carpet && s.mesh).map(s => ({
    stand: s,
    full: s.mesh.geometry,
    shell: seatShells.get(s.mesh.geometry) ?? s.mesh.geometry,
    distance: (mobile ? 170 : 220) + s.L * 0.35,
  }));
  return (camera, activeStand, racing) => {
    for (const { stand, full, shell, distance } of rows) {
      const near = camera.position.distanceToSquared(stand.center) < distance ** 2 || (!racing && activeStand === stand);
      stand.mesh.geometry = racing ? shell : full;
      stand.mesh.visible = near;
      stand.carpet.visible = !near;
    }
  };
}

/** 座位实例矩阵（高亮/选中时放大、抬高） */
export function seatMatrix(s, i, scale, lift, out) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, s.rot[i]);
  return out.compose(new THREE.Vector3(s.base[i * 3], s.base[i * 3 + 1] + lift, s.base[i * 3 + 2]), q, new THREE.Vector3(scale, scale, scale));
}
export const seatWorld = (s, i) => new THREE.Vector3(s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]);
export const seatFacing = (s, i) => (s.parts[s.seats[i].part].pick.arc ? new THREE.Vector3(-Math.sin(s.rot[i]), 0, -Math.cos(s.rot[i])) : s.parts[s.seats[i].part].f);

/** 座位颜色 = 官方票区颜色（带一点随机明暗，避免看起来像一整块色板） */
export function seatColor(spec, s, out = new THREE.Color()) {
  return out.set(spec.zones[s.zone].color).offsetHSL(0, 0, (s.j - 0.5) * 0.06);
}

const seatRaycaster = new THREE.Raycaster();
const localSeatRay = new THREE.Ray();
const seatBounds = new THREE.Sphere();
const seatTransform = new THREE.Matrix4();
const seatSurface = new THREE.Mesh();
const seatIntersections = [];
const _nearSeatPos = new THREE.Vector3();
const _nearSeatDelta = new THREE.Vector3();
const SEAT_CHUNK = 128;

function seatMetrics(mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  // 包围球同时覆盖普通座椅和抬高、放大后的标记座椅。
  const minY = Math.min(min.y, min.y * MARKED_SEAT_SCALE + MARKED_SEAT_LIFT);
  const maxY = Math.max(max.y, max.y * MARKED_SEAT_SCALE + MARKED_SEAT_LIFT);
  const halfX = Math.max(-min.x, max.x) * MARKED_SEAT_SCALE;
  const halfZ = Math.max(-min.z, max.z) * MARKED_SEAT_SCALE;
  const centerY = (minY + maxY) / 2;
  const radius = Math.hypot(halfX, (maxY - minY) / 2, halfZ);
  return { seatCenterY: (min.y + max.y) / 2, centerY, radius };
}

function seatChunks(mesh, base, centerY, radius) {
  const cached = mesh.userData._seatChunks;
  if (cached && cached.count === mesh.count && cached.radius >= radius) return cached.list;
  const list = [];
  for (let start = 0; start < mesh.count; start += SEAT_CHUNK) {
    const end = Math.min(mesh.count, start + SEAT_CHUNK);
    const box = new THREE.Box3();
    for (let i = start; i < end; i++) {
      seatBounds.center.set(base[i * 3], base[i * 3 + 1] + centerY, base[i * 3 + 2]);
      box.expandByPoint(seatBounds.center);
    }
    box.expandByScalar(radius);
    list.push({ start, end, box });
  }
  mesh.userData._seatChunks = { count: mesh.count, radius, list };
  return list;
}

export function pickSeatMesh(mesh, base, ray) {
  const { centerY, radius } = seatMetrics(mesh);
  seatBounds.radius = radius;

  mesh.updateWorldMatrix(true, false);
  localSeatRay.copy(ray).applyMatrix4(seatTransform.copy(mesh.matrixWorld).invert());
  seatRaycaster.ray.copy(ray);
  seatRaycaster.far = Infinity;
  seatSurface.geometry = mesh.geometry;
  seatSurface.material = mesh.material;

  let best = -1;
  for (const chunk of seatChunks(mesh, base, centerY, radius)) {
    if (!localSeatRay.intersectsBox(chunk.box)) continue;
    for (let i = chunk.start; i < chunk.end; i++) {
      seatBounds.center.set(base[i * 3], base[i * 3 + 1] + centerY, base[i * 3 + 2]);
      if (!localSeatRay.intersectsSphere(seatBounds)) continue;
      mesh.getMatrixAt(i, seatTransform);
      seatSurface.matrixWorld.multiplyMatrices(mesh.matrixWorld, seatTransform);
      seatSurface.raycast(seatRaycaster, seatIntersections);
      for (const hit of seatIntersections) {
        if (hit.distance >= seatRaycaster.far) continue;
        seatRaycaster.far = hit.distance;
        best = i;
      }
      seatIntersections.length = 0;
    }
  }
  return best;
}

function pickNearestSeat(mesh, base, ray, maxDist = 0.38) {
  const { seatCenterY, centerY, radius } = seatMetrics(mesh);
  const maxDistSq = maxDist * maxDist;
  mesh.updateWorldMatrix(true, false);
  localSeatRay.copy(ray).applyMatrix4(seatTransform.copy(mesh.matrixWorld).invert());
  let best = -1, bestScore = Infinity;
  for (const chunk of seatChunks(mesh, base, centerY, Math.max(radius, maxDist + Math.abs(seatCenterY - centerY)))) {
    if (!localSeatRay.intersectsBox(chunk.box)) continue;
    for (let i = chunk.start; i < chunk.end; i++) {
      _nearSeatPos.set(base[i * 3], base[i * 3 + 1] + seatCenterY, base[i * 3 + 2]);
      const t = _nearSeatDelta.subVectors(_nearSeatPos, localSeatRay.origin).dot(localSeatRay.direction);
      if (t <= 0) continue;
      const d2 = localSeatRay.distanceSqToPoint(_nearSeatPos);
      if (d2 > maxDistSq) continue;
      const score = t + Math.sqrt(d2) * 3;
      if (score < bestScore) { bestScore = score; best = i; }
    }
  }
  return best;
}

export function pickSeat(stand, ray, pointerType) {
  if (pointerType === 'touch') return stand.pickTouchSeat(ray);
  const exact = pickSeatMesh(stand.mesh, stand.base, ray);
  return exact >= 0 ? exact : pickNearestSeat(stand.mesh, stand.base, ray);
}
