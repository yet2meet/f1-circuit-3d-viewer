import * as THREE from 'three';
import { asGround } from '../../engine/osm.js';
import { groundDetail } from '../../engine/textures.js';
import { canvasTex, floodlit, makePath, nightEmissives, ribbon, rng, std, V } from '../../engine/util.js';
import { meshBatch, sign } from '../../kits/mesh-kit.js';
import { bounds, contains, indexPath, polygonIndex, sampleLine } from '../../kits/circuit-kit.js';
import {
  distPointToPolyEdge,
  ensureCCW,
  ensureCW,
  offsetUV,
  polyCentroid,
  safeMerge,
  signedArea,
  splitCapsSides,
  wallUV,
} from '../../kits/geo-kit.js';
import {
  addInstancedLayer,
  createPointSpacingGrid,
  createSightlineZones,
  flatPolys,
  inSightlineZone,
  makeGridWindowMat,
  ribbonOutline,
  safeDiff,
  safeUnion,
  validRing,
} from '../../kits/scenery-kit.js';
import { buildCrossings, crossingWays } from './crossing.js';
import standLayout from './stand-layout.json';

const SURFACE = 0.056;
const mix = THREE.MathUtils.lerp;

export const ACTIVE_GATES = [
  { id: '1', name: 'Gate 1 · Canterbury Rd', nameZh: '1 号门 · Canterbury Rd', p: [-66.73, -165.94], stands: ['PIA', 'FAN', 'JON', 'BRA', 'SEN', 'PAD'] },
  { id: '2', name: 'Gate 2 · Canterbury Rd', nameZh: '2 号门 · Canterbury Rd', p: [-649.59, 555.32], stands: ['RIC'] },
  { id: '3', name: 'Gate 3 · Albert Rd', nameZh: '3 号门 · Albert Rd', p: [-398.40, 1147.99], stands: ['HIL', 'AMX', 'STE'] },
  { id: '5', name: 'Gate 5 · Albert Rd', nameZh: '5 号门 · Albert Rd', p: [78.04, 1390.46], stands: ['BUT', 'CLA'] },
  { id: '8', name: 'Gate 8 · Queens Rd', nameZh: '8 号门 · Queens Rd', p: [847.70, 157.12], stands: ['CLA', 'WAI'] },
  { id: '9', name: 'Gate 9 · Queens Rd', nameZh: '9 号门 · Queens Rd', p: [963.20, -243.84], stands: ['VET', 'WEB'] },
  { id: '10', name: 'Gate 10 · Queens Rd', nameZh: '10 号门 · Queens Rd', p: [954.28, -556.62], stands: ['WEB', 'LAU', 'SCH', 'PRO', 'SEN'] },
];

export const LANDMARKS = [
  {
    name: '阿尔伯特公园湖（冈恩岛）',
    nameEn: 'Albert Park Lake (Gunn Island)',
    at: [93.1, 816.9, 14],
    targetY: 2.0,
    view: [-190, 65, -240],
  },
  {
    name: '湖畔体育场',
    nameEn: 'Lakeside Stadium',
    at: [-230.3, 1064.8, 18],
    targetY: 4.0,
    view: [-160, 70, 180],
  },
];

function buildLakeAndPiers(root, map) {
  const lakeGroup = new THREE.Group();
  lakeGroup.name = 'melbourne-albert-park-lake';
  root.add(lakeGroup);

  const outer = ensureCCW(map.lake.outer);
  const holes = (map.lake.holes ?? []).map(ensureCW);

  // Subtle procedural water ripple texture
  const ripple = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#4e8396';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 36; i++) {
      g.strokeStyle = i % 3 === 0 ? '#416f80' : '#5e96aa';
      g.lineWidth = 0.7;
      g.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const y = (i * h) / 36 + 1.6 * Math.sin((x / w) * Math.PI * 4 + i * 0.55);
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }, [1, 1]);

  const waterMat = floodlit(new THREE.MeshStandardMaterial({
    color: '#6397a8',
    map: ripple,
    roughness: 0.16,
    metalness: 0.28,
    envMapIntensity: 0.9,
    side: THREE.DoubleSide,
  }), 0.12);

  const lakeShape = new THREE.Shape(outer.map(([x, n]) => new THREE.Vector2(x, n)));
  lakeShape.holes = holes.map(h => new THREE.Path(h.map(([x, n]) => new THREE.Vector2(x, n))));
  const lakeGeo = new THREE.ShapeGeometry(lakeShape, 2).rotateX(-Math.PI / 2);
  const uv = lakeGeo.attributes.uv;
  const pos = lakeGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 28, pos.getZ(i) / 28);

  const waterMesh = new THREE.Mesh(lakeGeo, waterMat);
  waterMesh.name = 'albert-park-lake-water';
  waterMesh.position.y = 0.042;
  lakeGroup.add(asGround(waterMesh, -4.5));

  // Shoreline stone/gravel bank around outer lake edge & the 3 islands
  const bankMat = groundDetail(std('#b6b0a0', { side: THREE.DoubleSide }, 0.12), 'gravel', { size: 3, k: 0.34 });
  const bankGeos = [];
  for (const ring of [outer, ...holes]) {
    const path = makePath(ring.map(([x, n]) => V(x, n)), true);
    // For CCW outer and CW holes, -nor points toward land
    bankGeos.push(ribbon(path, { offA: 0.25, offB: -2.35, y: 0.036, uv: 8 }));
  }
  const bankMesh = new THREE.Mesh(safeMerge(bankGeos, { dispose: true }), bankMat);
  bankMesh.name = 'albert-park-lake-shoreline';
  lakeGroup.add(asGround(bankMesh, -4.7));

  // Island grass turf inside each of the 3 lake holes (Gunn Island, Mud Island, SW islet)
  const islandMat = groundDetail(std('#739d56', { side: THREE.DoubleSide }, 0.14), 'grass', { size: 3.5, k: 0.36 });
  const islandMesh = flatPolys(
    lakeGroup,
    holes.map(h => [ensureCCW(h)]),
    0.044,
    islandMat,
    -4.2,
    'albert-park-lake-islands',
    { normalizeWinding: true },
  );

  // Lakefront piers / jetties (7 mapped timber piers)
  const pierGroup = new THREE.Group();
  pierGroup.name = 'albert-park-lake-piers';
  lakeGroup.add(pierGroup);
  const pierBatch = meshBatch(pierGroup);
  const timber = std('#8c7054', { roughness: 0.84, metalness: 0.04 }, 0.18);
  const timberTrim = std('#a89278', { roughness: 0.80 }, 0.20);
  const piling = std('#484038', { roughness: 0.90 }, 0.14);

  for (const pier of map.piers ?? []) {
    if (!pier.p || pier.p.length < 3) continue;
    const ring = ensureCCW(pier.p);
    const shape = new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n)));
    const deckGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, 0.28, 0);
    pierBatch.add(timber, deckGeo);

    // Timber kerbs and pilings down into water
    for (let i = 0; i < ring.length; i++) {
      const [ax, an] = ring[i];
      const [bx, bn] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bn - an);
      pierBatch.add(piling, new THREE.CylinderGeometry(0.14, 0.16, 0.85, 7).translate(ax, 0.08, -an));
      if (len > 2.5) {
        const mx = (ax + bx) * 0.5;
        const mn = (an + bn) * 0.5;
        pierBatch.add(piling, new THREE.CylinderGeometry(0.12, 0.14, 0.80, 7).translate(mx, 0.05, -mn));
      }
      if (len > 4.0) {
        pierBatch.beam(timberTrim, V(ax, an, 0.50), V(bx, bn, 0.50), 0.10);
      }
    }
  }
  pierBatch.flush();

  return {
    lakeMeshCount: 1 + (islandMesh ? 1 : 0) + 1 + (map.piers?.length ?? 0),
    outer,
    holes,
  };
}

const AREA_LAYERS = [
  ['park', '#8bb06a', 0.012, -8.5, 'grass', true],
  ['golf_course', '#84ab62', 0.015, -8.2, 'grass', true],
  ['wood', '#6b8e50', 0.018, -7.9, 'grass', false],
  ['grass', '#8cb36c', 0.020, -7.7, 'grass', true],
  ['golf_rough', '#68934b', 0.022, -7.4, 'grass', true],
  ['stadium', '#94ab84', 0.024, -7.1, 'grass', false],
  ['sports_centre', '#97aa88', 0.0245, -7.05, 'grass', false],
  ['pitch', '#69a651', 0.026, -6.8, 'grass', true],
  ['golf_fairway', '#73b355', 0.028, -6.5, 'grass', true],
  ['golf_tee', '#60a848', 0.030, -6.2, 'grass', true],
  ['golf_green', '#4ea340', 0.032, -5.9, 'grass', true],
  ['golf_bunker', '#e3d0a0', 0.034, -5.6, 'gravel', true],
  ['track', '#b86852', 0.0345, -5.5, 'gravel', false],
  ['playground', '#c4b68f', 0.035, -5.4, 'gravel', false],
  ['parking', '#8f959d', 0.0355, -5.3, 'asphalt', true],
  ['paved', '#b4b5af', 0.036, -5.2, 'asphalt', true],
  ['water', '#4f8699', 0.042, -4.5, null, false],
  ['swimming_pool', '#45a7cf', 0.0425, -4.45, null, false],
];

function buildAreas(root, map) {
  const areaGroup = new THREE.Group();
  areaGroup.name = 'melbourne-areas';
  root.add(areaGroup);

  const byKind = new Map();
  for (const a of map.areas ?? []) {
    if (!a.p || !validRing(a.p)) continue;
    if (!byKind.has(a.k)) byKind.set(a.k, []);
    const holes = (a.holes ?? []).filter(validRing).map(ensureCW);
    byKind.get(a.k).push([ensureCCW(a.p), ...holes]);
  }

  const areaCounts = {};
  for (const [kind, color, y, order, detail, mergeUnion] of AREA_LAYERS) {
    const raw = byKind.get(kind);
    if (!raw?.length) continue;
    const polys = mergeUnion ? safeUnion(raw, 32) : raw;
    let mat = std(color, { side: THREE.DoubleSide }, kind === 'water' ? 0.12 : 0.14);
    if (detail) {
      mat = groundDetail(mat, detail, detail === 'grass' ? { size: 3.6, k: 0.35 } : detail === 'gravel' ? { size: 2.5, k: 0.30 } : { size: 4, k: 0.28 });
    }
    flatPolys(areaGroup, polys, y, mat, order, `melbourne-area-${kind}`, { normalizeWinding: true });
    areaCounts[kind] = raw.length;
  }

  // Lakeside Stadium rectangular soccer/athletics infield chalk markings
  const lakesidePitch = (map.areas ?? []).find(a => a.id === 154181835 && a.p?.length >= 4);
  if (lakesidePitch) {
    const pts = lakesidePitch.p.map(([x, n]) => V(x, n));
    const e01 = pts[0].distanceTo(pts[1]);
    const e12 = pts[1].distanceTo(pts[2]);
    const [pA, pB, pD] = e01 >= e12 ? [pts[0], pts[1], pts[3]] : [pts[1], pts[2], pts[0]];
    const uVec = pB.clone().sub(pA);
    const vVec = pD.clone().sub(pA);
    const uLen = uVec.length();
    const vLen = vVec.length();
    const uDir = uVec.clone().normalize();
    const vDir = vVec.clone().normalize();
    const pCenter = pA.clone().addScaledVector(uVec, 0.5).addScaledVector(vVec, 0.5);
    const chalk = std('#eef2ed', { roughness: 0.78, side: THREE.DoubleSide }, 0.35);
    const lineW = 0.24;
    const fLen = Math.max(80, uLen * 0.94);
    const fWid = Math.max(50, vLen * 0.88);
    const lineGeos = [];
    const addChalkSeg = (lx0, lz0, lx1, lz1) => {
      const dx = lx1 - lx0;
      const dz = lz1 - lz0;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.1) return;
      const g = new THREE.PlaneGeometry(segLen, lineW).rotateX(-Math.PI / 2);
      g.rotateY(-Math.atan2(dz, dx));
      g.translate((lx0 + lx1) * 0.5, 0, (lz0 + lz1) * 0.5);
      lineGeos.push(g);
    };
    addChalkSeg(-fLen / 2, -fWid / 2, fLen / 2, -fWid / 2);
    addChalkSeg(-fLen / 2, fWid / 2, fLen / 2, fWid / 2);
    addChalkSeg(-fLen / 2, -fWid / 2, -fLen / 2, fWid / 2);
    addChalkSeg(fLen / 2, -fWid / 2, fLen / 2, fWid / 2);
    addChalkSeg(0, -fWid / 2, 0, fWid / 2);
    for (const sgn of [-1, 1]) {
      const gx = sgn * fLen / 2;
      const bx = gx - sgn * 15.0;
      const bHalf = 18.0;
      addChalkSeg(gx, -bHalf, bx, -bHalf);
      addChalkSeg(gx, bHalf, bx, bHalf);
      addChalkSeg(bx, -bHalf, bx, bHalf);
    }
    const ringGeo = new THREE.RingGeometry(8.9, 9.15, 36).rotateX(-Math.PI / 2);
    lineGeos.push(ringGeo);
    const pitchGroup = new THREE.Group();
    pitchGroup.position.copy(pCenter).setY(0.039);
    pitchGroup.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(uDir, new THREE.Vector3(0, 1, 0), vDir),
    );
    const pitchLines = new THREE.Mesh(safeMerge(lineGeos, { dispose: true }), chalk);
    pitchLines.name = 'lakeside-pitch-markings';
    pitchGroup.add(asGround(pitchLines, -5.3));
    areaGroup.add(pitchGroup);
  }

  // Golf course pin flagsticks on every golf_green
  const greens = (map.areas ?? []).filter(a => a.k === 'golf_green' && validRing(a.p));
  if (greens.length) {
    const poleMat = std('#f3f4f6', {}, 0.25);
    const flagMat = std('#d82e2a', { side: THREE.DoubleSide }, 0.35);
    const gBatch = meshBatch(areaGroup);
    for (const green of greens) {
      const [gx, gn] = polyCentroid(green.p);
      gBatch.add(poleMat, new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6).translate(gx, 1.15, -gn));
      gBatch.add(flagMat, new THREE.BoxGeometry(0.55, 0.34, 0.03).translate(gx + 0.27, 2.10, -gn));
    }
    gBatch.flush();
  }

  return { areaCounts, golfGreenPins: greens.length };
}

function buildLakesideGrandstand(b, pitchCenter, MAT, root, isMainStand) {
  const pts = b.p;
  const up = new THREE.Vector3(0, 1, 0);
  let bestA = pts[0], bestB = pts[1], bestScore = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (len < 60) continue;
    const mx = (a[0] + c[0]) * 0.5;
    const mn = (a[1] + c[1]) * 0.5;
    const dPitch = Math.hypot(mx - pitchCenter[0], mn - pitchCenter[1]);
    if (dPitch < bestScore) {
      bestScore = dPitch;
      bestA = a;
      bestB = c;
    }
  }

  let p0 = V(bestA[0], bestA[1]);
  let p1 = V(bestB[0], bestB[1]);
  const uDir = p1.clone().sub(p0).normalize();
  const vDir = uDir.clone().cross(up).normalize(); // right-handed: uDir x up = vDir
  const toPitch = V(pitchCenter[0], pitchCenter[1]).sub(p0.clone().lerp(p1, 0.5)).setY(0);
  if (vDir.dot(toPitch) > 0) {
    [p0, p1] = [p1, p0];
    uDir.negate();
    vDir.negate();
  }

  const L = p0.distanceTo(p1);
  const vMax = Math.max(...pts.map(([x, n]) => V(x, n).sub(p0).dot(vDir)));
  const D = THREE.MathUtils.clamp(vMax, 11.2, 22.5);

  const standGroup = new THREE.Group();
  standGroup.name = isMainStand ? 'lakeside-main-stand' : 'lakeside-north-stand';
  standGroup.position.copy(p0);
  standGroup.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(uDir, up, vDir));
  root.add(standGroup);

  const sb = meshBatch(standGroup);
  const rows = isMainStand ? 14 : 10;
  const zStart = 0.75;
  const zEnd = D - (isMainStand ? 3.4 : 1.15);
  const rowDepth = (zEnd - zStart) / rows;
  const baseY = 1.35;
  const topRowY = isMainStand ? 7.65 : 5.85;
  const rise = (topRowY - baseY) / rows;
  const roofRearY = isMainStand ? 11.4 : 8.5;
  const roofFrontY = isMainStand ? 13.3 : 9.95;

  // Front trackside parapet wall, dark navy sponsor fascia, and safety rail
  sb.box(MAT.stadiumConcrete, L / 2, 0.68, 0.25, L, 1.36, 0.50);
  sb.box(MAT.stadiumTrimNavy, L / 2, 0.72, -0.02, L - 0.8, 0.62, 0.06);
  sb.beam(MAT.stadiumTruss, new THREE.Vector3(0.2, 1.58, 0.25), new THREE.Vector3(L - 0.2, 1.58, 0.25), 0.06);

  // Side gable wing walls and rear concourse enclosure with glazed strip
  const gableH = roofRearY - 0.3;
  for (const xWing of [0.22, L - 0.22]) {
    sb.box(MAT.stadiumWall, xWing, gableH / 2, D / 2, 0.44, gableH, D);
  }
  const rearH = isMainStand ? roofRearY - 0.25 : topRowY + 1.15;
  sb.box(MAT.stadiumWall, L / 2, rearH / 2, D - 0.35, L - 0.5, rearH, 0.65);
  sb.box(MAT.stadiumDarkGlass, L / 2, 2.75, D + 0.01, L - 3.0, 2.1, 0.14);

  // Radial stair aisles every ~13.2 m and stepped concrete seating bowl with blue seats
  const baySpan = 13.2;
  const nBays = Math.max(4, Math.round(L / baySpan));
  const aisleW = 1.28;
  const aisleCenters = [];
  for (let k = 1; k < nBays; k++) aisleCenters.push((k * L) / nBays);

  const spans = [];
  let cursor = 0.55;
  for (const cx of aisleCenters) {
    if (cx - aisleW / 2 - cursor > 0.6) spans.push([cursor, cx - aisleW / 2, false]);
    spans.push([cx - aisleW / 2, cx + aisleW / 2, true]);
    cursor = cx + aisleW / 2;
  }
  if (L - 0.55 - cursor > 0.6) spans.push([cursor, L - 0.55, false]);

  for (let r = 0; r < rows; r++) {
    const zMid = zStart + (r + 0.5) * rowDepth;
    const stepTop = baseY + (r + 1) * rise;
    sb.box(MAT.stadiumConcrete, L / 2, stepTop * 0.5, zMid, L - 0.9, stepTop, rowDepth + 0.04);
    const seatMat = r % 3 === 1 ? MAT.stadiumSeatAccent : MAT.stadiumSeatBlue;
    for (const [a, c, isAisle] of spans) {
      if (isAisle) continue;
      const w = c - a;
      const xm = (a + c) * 0.5;
      sb.box(seatMat, xm, stepTop + 0.19, zMid + rowDepth * 0.06, w - 0.18, 0.36, rowDepth * 0.48);
      sb.box(seatMat, xm, stepTop + 0.44, zMid + rowDepth * 0.24, w - 0.18, 0.42, 0.10);
    }
  }
  for (const cx of aisleCenters) {
    sb.beam(
      MAT.stadiumTruss,
      new THREE.Vector3(cx, baseY + 0.85, zStart),
      new THREE.Vector3(cx, topRowY + 0.85, zEnd),
      0.05,
    );
  }

  // Corporate / Press box level on the Main Stand
  if (isMainStand) {
    const boxStart = L * 0.20;
    const boxEnd = L * 0.80;
    const boxLen = boxEnd - boxStart;
    const boxX = (boxStart + boxEnd) * 0.5;
    const boxZ = D - 1.95;
    const boxD = 3.2;
    const boxH = 3.05;
    sb.box(MAT.stadiumDarkGlass, boxX, topRowY + boxH * 0.5, boxZ, boxLen, boxH, boxD);
    sb.box(MAT.stadiumTrim, boxX, topRowY + boxH + 0.14, boxZ, boxLen + 0.6, 0.28, boxD + 0.4);
    const mullions = Math.max(6, Math.round(boxLen / 4.2));
    for (let m = 0; m <= mullions; m++) {
      const mx = THREE.MathUtils.lerp(boxStart, boxEnd, m / mullions);
      sb.box(MAT.stadiumTruss, mx, topRowY + boxH * 0.5, boxZ - boxD * 0.5 - 0.04, 0.16, boxH, 0.14);
    }
  }

  // Cantilevered steel truss roof canopy + fascia
  const roofZ0 = 0.25;
  const roofZ1 = D + 0.45;
  const roofMidZ = (roofZ0 + roofZ1) * 0.5;
  const roofDepth = roofZ1 - roofZ0;
  const roofSlope = Math.atan2(roofFrontY - roofRearY, roofDepth);
  const roofMidY = (roofFrontY + roofRearY) * 0.5;
  const roofSlab = new THREE.BoxGeometry(L + 0.8, 0.34, roofDepth / Math.cos(roofSlope))
    .rotateX(roofSlope)
    .translate(L / 2, roofMidY, roofMidZ);
  sb.add(MAT.roofWhite, roofSlab);

  // Navy front canopy fascia band
  sb.box(MAT.stadiumTrimNavy, L / 2, roofFrontY - 0.08, roofZ0 - 0.04, L + 0.8, 0.44, 0.14);

  const trussCount = Math.max(6, Math.round(L / 8.5));
  for (let i = 0; i <= trussCount; i++) {
    const tx = THREE.MathUtils.lerp(0.6, L - 0.6, i / trussCount);
    const colTopY = roofRearY + (isMainStand ? 2.4 : 0.4);
    sb.beam(MAT.stadiumTruss, new THREE.Vector3(tx, 0, D - 0.25), new THREE.Vector3(tx, colTopY, D - 0.25), 0.30);
    sb.beam(
      MAT.stadiumTruss,
      new THREE.Vector3(tx, roofRearY - 0.25, roofZ1 - 0.2),
      new THREE.Vector3(tx, roofFrontY - 0.25, roofZ0 + 0.2),
      0.26,
    );
    if (isMainStand) {
      sb.beam(
        MAT.stadiumTruss,
        new THREE.Vector3(tx, colTopY - 0.15, D - 0.25),
        new THREE.Vector3(tx, (roofRearY + roofFrontY) * 0.52, roofZ0 + roofDepth * 0.35),
        0.13,
      );
    }
  }
  for (const frac of [0.28, 0.65]) {
    const pz = THREE.MathUtils.lerp(roofZ0, roofZ1, frac);
    const py = THREE.MathUtils.lerp(roofFrontY, roofRearY, frac) - 0.28;
    sb.beam(MAT.stadiumTruss, new THREE.Vector3(0.5, py, pz), new THREE.Vector3(L - 0.5, py, pz), 0.14);
  }
  sb.flush();

  if (!isMainStand) {
    const board = sign('LAKESIDE STADIUM', 18, 1.25, '#1d324a');
    board.position.set(L * 0.5, roofFrontY + 0.82, roofZ0 - 0.08);
    board.rotation.y = Math.PI; // local -Z points toward the pitch
    standGroup.add(board);
  }
}

function buildBuildings(scene, map, track, pitAt, raceAt) {
  const root = new THREE.Group();
  root.name = 'melbourne-buildings';
  scene.add(root);

  const rand = rng(20260308);
  const MAT = {
    roof: std('#7d848b', { roughness: 0.72 }, 0.16),
    roofWhite: std('#eef2f6', { roughness: 0.40, metalness: 0.30, side: THREE.DoubleSide }, 0.24),
    roofSlate: std('#454e56', { roughness: 0.65, metalness: 0.15 }, 0.18),
    roofCoastal: std('#3b5b6b', { roughness: 0.62, metalness: 0.15 }, 0.18),
    roofTerra: std('#845d4f', { roughness: 0.78 }, 0.16),
    steel: std('#c8d0d6', { roughness: 0.42, metalness: 0.45 }, 0.24),
    stadiumWall: std('#35485e', { roughness: 0.60, metalness: 0.18 }, 0.22),
    stadiumTrim: std('#e4e8ec', { roughness: 0.48 }, 0.24),
    stadiumSeatBlue: std('#235391', { roughness: 0.65 }, 0.22),
    stadiumSeatAccent: std('#2f6db8', { roughness: 0.62 }, 0.24),
    stadiumConcrete: std('#c9cdd1', { roughness: 0.80 }, 0.18),
    stadiumDarkGlass: std('#263d52', { roughness: 0.18, metalness: 0.48 }, 0.24),
    stadiumTruss: std('#dce2e8', { roughness: 0.38, metalness: 0.52 }, 0.26),
    stadiumTrimNavy: std('#1a3047', { roughness: 0.55 }, 0.20),
    msacGlass: std('#4e899c', { roughness: 0.16, metalness: 0.45 }, 0.22),
    msacWall: std('#dce2e8', { roughness: 0.55, metalness: 0.18 }, 0.22),
    clubWall: std('#e2d7c2', { roughness: 0.76 }, 0.20),
    boathouseWall: std('#f0ede4', { roughness: 0.72 }, 0.22),
    carparkWall: makeGridWindowMat('#8b9097', '#262b30', ['#ffd9a0', '#cfe0ff'], 6.4, 3.0, { seed: 589, litProb: 0.22, roughness: 0.8 }),
    resiWarm: std('#d5cab9', { roughness: 0.82 }, 0.16),
    resiStone: std('#c7bfb3', { roughness: 0.84 }, 0.16),
    commercial: std('#bfc4ca', { roughness: 0.72 }, 0.18),
    skylineOffice: makeGridWindowMat('#9aa6b3', '#3b5975', ['#e6efff', '#fff4dc', '#d6e4ff'], 7.2, 26.5, { seed: 101, rowProb: 0.55, litProb: 0.85 }),
    skylineApt: makeGridWindowMat('#cbd1d8', '#526b80', ['#ffd9a0', '#ffe6bd', '#fff1d6'], 7.2, 26.5, { seed: 202, litProb: 0.36 }),
    skylineHotel: makeGridWindowMat('#b8c0c8', '#415d72', ['#ffe2b0', '#fff0d0', '#ffd49a'], 7.2, 26.5, { seed: 303, litProb: 0.52 }),
    skylineDark: makeGridWindowMat('#7b8590', '#2b4359', ['#dfeaff', '#ffe6bd'], 7.2, 26.5, { seed: 404, litProb: 0.40 }),
  };

  const MSAC_IDS = new Set([154881920, 321791693, 321791694, 321791696, 321791822, 1021617864]);
  const LAKESIDE_IDS = new Set([45381088, 154181818, 619251112, 1135836112, 154188513]);
  const CLUBHOUSE_IDS = new Set([26811631, 45390514, 698804415, 45118481, 45380085, 26811587, 26812017]);
  const BOATHOUSE_IDS = new Set([208150113, 205284426, 208150114, 208150115, 488129125]);

  const bucket = new Map();
  const put = (mat, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!bucket.has(mat)) bucket.set(mat, []);
    bucket.get(mat).push(g);
  };

  const renderedBuildings = [];
  const camBuildings = [];
  let skippedGarage = 0;
  let skippedTrackOrPit = 0;
  let skippedBridge = 0;

  const isInLake = (x, n) => contains(map.lake.outer, x, n) && !(map.lake.holes ?? []).some(h => contains(h, x, n));

  for (const b of map.buildings ?? []) {
    if (!b.p || b.p.length < 3) continue;
    if (b.k === 'bridge') {
      skippedBridge++;
      continue;
    }

    const [cx, cn] = polyCentroid(b.p);
    // Skip any building overlapping map.garage footprint
    if (contains(map.garage, cx, cn) || b.p.some(([x, n]) => contains(map.garage, x, n))) {
      skippedGarage++;
      continue;
    }

    // Skip any building overlapping track asphalt or pit lane
    const onTrack = [ [cx, cn], ...b.p ].some(([x, n]) => {
      const hit = raceAt(x, -n);
      if (hit && hit.d < track.widthAt(hit.i) + 1.5) return true;
      const ph = pitAt(x, -n);
      return Boolean(ph && ph.d < 5.0);
    });
    if (onTrack || isInLake(cx, cn)) {
      skippedTrackOrPit++;
      continue;
    }

    // Keep official spectator entrance gate portals free of building clipping
    if (ACTIVE_GATES.some(g => Math.hypot(g.p[0] - cx, g.p[1] - cn) < 11.5 || b.p.some(([x, n]) => Math.hypot(g.p[0] - x, g.p[1] - n) < 8.5))) {
      continue;
    }

    if (b.id === 45381088 || b.id === 154181818) {
      const isMainStand = b.id === 45381088;
      buildLakesideGrandstand(b, [-233.0, 1038.7], MAT, root, isMainStand);
      renderedBuildings.push(b);
      camBuildings.push({ p: b.p.flat(), m: 0, h: isMainStand ? 13.5 : 10.5 });
      continue;
    }

    const ring = ensureCCW(b.p);
    const mBase = b.m ?? 0;
    const hTop = Math.max(mBase + 2.5, b.h ?? 7.5);
    const hh = hTop - mBase;
    const shape = new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: hh, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, mBase, 0);
    const [caps, sides] = splitCapsSides(geo);
    const sideGeo = wallUV(sides || caps, mBase);

    if (MSAC_IDS.has(b.id)) {
      if (b.k === 'roof') {
        put(MAT.roofWhite, caps);
        put(MAT.roofWhite, sideGeo);
        // Support steel columns under elevated MSAC roof canopies
        if (mBase > 1) {
          for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 4))) {
            const [vx, vn] = ring[i];
            put(MAT.steel, new THREE.CylinderGeometry(0.18, 0.22, mBase, 8).translate(vx, mBase / 2, -vn));
          }
        }
      } else {
        put(MAT.roofWhite, caps);
        put(MAT.msacGlass, sideGeo);
        // Architectural cornice band
        const cornice = new THREE.ExtrudeGeometry(shape, { depth: 0.85, bevelEnabled: false })
          .rotateX(-Math.PI / 2)
          .translate(0, hTop - 0.85, 0);
        put(MAT.msacWall, cornice);
      }
    } else if (b.id === 58946757) {
      // MSAC Multi-Storey Car Park
      put(MAT.roof, caps);
      put(MAT.carparkWall, sideGeo);
    } else if (LAKESIDE_IDS.has(b.id)) {
      if (b.k === 'roof') {
        put(MAT.stadiumTrim, caps);
        put(MAT.stadiumTrim, sideGeo);
      } else {
        put(MAT.stadiumTrim, caps);
        put(MAT.stadiumWall, sideGeo);
        if (b.k === 'grandstand') {
          const overhang = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.15, bevelSegments: 1 })
            .rotateX(-Math.PI / 2)
            .translate(0, hTop, 0);
          put(MAT.roofWhite, overhang);
        }
      }
    } else if (BOATHOUSE_IDS.has(b.id) || b.k === 'boathouse') {
      put(MAT.roofCoastal, caps);
      put(MAT.boathouseWall, sideGeo);
    } else if (CLUBHOUSE_IDS.has(b.id) || b.k === 'clubhouse' || b.k === 'pavilion') {
      put(MAT.roofSlate, caps);
      put(MAT.clubWall, sideGeo);
    } else if (hh >= 14 || b.k === 'apartments' || b.k === 'hotel' || b.k === 'office') {
      put(MAT.roof, caps);
      const du = rand() * 7.2;
      const dv = rand() * 26.5;
      const mat = b.k === 'hotel'
        ? MAT.skylineHotel
        : b.k === 'office'
          ? MAT.skylineOffice
          : hh > 45
            ? (rand() < 0.5 ? MAT.skylineOffice : MAT.skylineDark)
            : MAT.skylineApt;
      put(mat, offsetUV(sideGeo, du, dv));
    } else {
      const isResidential = ['house', 'semidetached_house', 'terrace', 'residential'].includes(b.k);
      put(isResidential ? MAT.roofTerra : MAT.roofSlate, caps);
      put(isResidential ? (rand() < 0.5 ? MAT.resiWarm : MAT.resiStone) : MAT.commercial, sideGeo);
    }

    renderedBuildings.push(b);
    camBuildings.push({ p: b.p.flat(), m: mBase, h: hTop });
  }

  // Lakeside Stadium floodlight pylons & crisp signage
  const stadiumCorners = [[-285, 1110], [-172, 1110], [-285, 985], [-172, 985]];
  const lightMat = floodlit(new THREE.MeshStandardMaterial({
    color: '#eef4ff',
    emissive: '#fff4dc',
    emissiveIntensity: 0.35,
    roughness: 0.4,
  }), 0.45);
  nightEmissives.push({ m: lightMat, max: 1.55 });
  const pitchCenterPt = V(-233.0, 1038.7);
  for (const [lx, ln] of stadiumCorners) {
    const pBase = V(lx, ln);
    const toPitch = pitchCenterPt.clone().sub(pBase).setY(0).normalize();
    const yaw = Math.atan2(toPitch.x, toPitch.z);
    const pGrp = new THREE.Group();
    pGrp.position.copy(pBase);
    pGrp.rotation.y = yaw;
    const pb = meshBatch(pGrp);
    pb.add(MAT.steel, new THREE.CylinderGeometry(0.28, 0.48, 28, 8).translate(0, 14, 0));
    pb.box(MAT.steel, 0, 27.6, 0.3, 5.2, 0.25, 0.55);
    pb.box(MAT.steel, 0, 29.2, 0.3, 5.2, 0.25, 0.55);
    pb.box(lightMat, 0, 28.4, 0.6, 4.8, 1.5, 0.32);
    pb.flush();
    root.add(pGrp);
  }

  for (const [mat, list] of bucket) {
    const mesh = new THREE.Mesh(safeMerge(list, { dispose: true }), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Landmark signs on MSAC and Golf Clubhouse (Lakeside Stadium sign is mounted on North Stand fascia)
  const landmarksToSign = [
    { id: 154881920, text: 'MSAC · ALBERT PARK', w: 18, bg: '#164b5c' },
    { id: 26811631, text: 'ALBERT PARK GOLF CLUB', w: 12, bg: '#214534' },
  ];
  for (const item of landmarksToSign) {
    const b = renderedBuildings.find(x => x.id === item.id);
    if (!b) continue;
    const [cx, cn] = polyCentroid(b.p);
    const board = sign(item.text, item.w, 1.15, item.bg);
    board.position.set(cx, (b.h ?? 10) + 1.1, -cn);
    root.add(board);
  }

  return {
    root,
    renderedBuildings,
    camBuildings,
    counts: {
      rendered: renderedBuildings.length,
      skippedGarage,
      skippedTrackOrPit,
      skippedBridge,
    },
  };
}

function buildRoadNetworkAndGates(scene, map, track, pitAt, raceAt, crossing) {
  const root = new THREE.Group();
  root.name = 'melbourne-road-network';
  scene.add(root);

  const arterialMat = groundDetail(std('#737a84', { side: THREE.DoubleSide }, 0.22), 'asphalt', { size: 3.5, k: 0.28 });
  const serviceMat = groundDetail(std('#939aa4', { side: THREE.DoubleSide }, 0.22), 'asphalt', { size: 3.0, k: 0.24 });
  const walkMat = groundDetail(std('#ccd0d5', { side: THREE.DoubleSide }, 0.20), 'asphalt', { size: 2.0, k: 0.18 });
  const edgeMat = std('#eceee9', { side: THREE.DoubleSide }, 0.36);
  const dashMat = std('#f0f1ec', { side: THREE.DoubleSide }, 0.40);

  // Connect overpass stair feet to nearest mapped footpath / service road node
  const walkNodes = [];
  for (const r of map.roads ?? []) {
    if (r.onTrack || crossingWays.has(r.id) || r.tunnel) continue;
    if (['footway', 'cycleway', 'path', 'pedestrian', 'steps'].includes(r.kind)) {
      for (const pt of r.p) walkNodes.push(pt);
    }
  }
  const bridgeConnectors = [];
  for (const foot of crossing.connectors ?? []) {
    if (!walkNodes.length) continue;
    let best = null;
    let bd = Infinity;
    for (const q of walkNodes) {
      const d = Math.hypot(foot[0] - q[0], foot[1] - q[1]);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best && bd > 0.4 && bd < 60) {
      bridgeConnectors.push({ id: 'bridge-connector', kind: 'footway', w: 3.2, p: [foot, best], onTrack: false, tunnel: false, bridge: false });
    }
  }

  const allWays = [
    ...(map.roads ?? []),
    ...(map.walkLinks ?? []).map((p, idx) => ({ id: `walklink-${idx}`, kind: 'footway', w: 2.6, p, onTrack: false, tunnel: false, bridge: false })),
    ...bridgeConnectors,
  ];

  const level = { arterial: [], service: [], walk: [] };
  const surfaceLines = [];
  const edgeGeos = [];
  const dashGeos = [];
  const filterCounts = { total: allWays.length, skippedOnTrack: 0, skippedBridge: 0, skippedTunnel: 0, keptDrive: 0, keptWalk: 0 };

  const ARTERIAL_KINDS = new Set(['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link']);

  for (const road of allWays) {
    if (!road.p || road.p.length < 2) continue;
    if (road.onTrack) {
      filterCounts.skippedOnTrack++;
      continue;
    }
    if (crossingWays.has(road.id)) {
      filterCounts.skippedBridge++;
      continue;
    }
    if (road.tunnel) {
      filterCounts.skippedTunnel++;
      continue;
    }

    const isWalk = ['footway', 'cycleway', 'path', 'pedestrian', 'steps', 'track'].includes(road.kind);
    const bucketKey = isWalk ? 'walk' : (ARTERIAL_KINDS.has(road.kind) ? 'arterial' : 'service');
    if (isWalk) filterCounts.keptWalk++;
    else filterCounts.keptDrive++;

    const path = makePath(sampleLine(road.p, 4.0));
    const half = Math.max(0.9, (road.w || (isWalk ? 2.4 : 7.0)) / 2);
    surfaceLines.push(...path.pts, null);
    level[bucketKey].push([ribbonOutline(path, half)]);

    // Tie road ends with junction disks
    for (const pt of [road.p[0], road.p[road.p.length - 1]]) {
      const key = `${pt[0]},${pt[1]}`;
      if (crossing.feet.has(key)) continue;
      const disk = Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return [pt[0] + half * 0.94 * Math.cos(a), pt[1] + half * 0.94 * Math.sin(a)];
      });
      level[bucketKey].push([disk]);
    }

    const clearPoint = (i, margin) => {
      const pt = path.pts[i];
      if (Math.min(path.dist[i], path.total - path.dist[i]) < margin) return true;
      if (track.distTo(pt.x, pt.z, 2) < 10.5) return true;
      return contains(map.lake.outer, pt.x, -pt.z);
    };

    if (!isWalk && road.w >= 5.5 && path.total > 18) {
      for (const side of [-1, 1]) {
        const off = side * (half - 0.26);
        const e = ribbon(path, {
          offA: off + 0.075,
          offB: off - 0.075,
          y: SURFACE + 0.008,
          skip: i => clearPoint(i, 4.0),
        });
        if (e.index?.count) edgeGeos.push(e);
      }
    }

    // Center dashed lane line on major arterials & wide internal roads
    if (!isWalk && road.w >= 9.0 && path.total > 24) {
      const d = ribbon(path, {
        offA: 0.08,
        offB: -0.08,
        y: SURFACE + 0.009,
        skip: i => clearPoint(i, 5.0) || path.dist[i] % 12 > 5.5,
      });
      if (d.index?.count) dashGeos.push(d);
    }
  }

  // Add spectator gate plaza disks into walk pavement
  for (const gate of ACTIVE_GATES) {
    const r = 7.5;
    const plaza = Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI * 2) / 12;
      return [gate.p[0] + r * Math.cos(a), gate.p[1] + r * Math.sin(a)];
    });
    level.walk.push([plaza]);
  }

  // Build exclusion corridors for track, pit lane, and lake water so flat paving never crosses track/pit/water
  const trackPoly = [];
  const leftSide = [];
  const rightSide = [];
  for (let i = 0; i < track.N; i += 2) {
    const p = track.pts[i];
    const n = track.nor[i];
    const hw = track.widthAt(i) + 2.2;
    leftSide.push([p.x + n.x * hw, -(p.z + n.z * hw)]);
    rightSide.push([p.x - n.x * hw, -(p.z - n.z * hw)]);
  }
  const outerTrackRing = ensureCCW(leftSide);
  const innerTrackRing = ensureCW(rightSide);
  trackPoly.push([outerTrackRing, innerTrackRing]);

  const lakeMask = [[ensureCCW(map.lake.outer), ...(map.lake.holes ?? []).map(ensureCW)]];

  const exclusions = [...trackPoly, lakeMask];
  const arterialUnion = safeDiff(safeUnion(level.arterial, 32), exclusions);
  const serviceRawUnion = safeDiff(safeUnion(level.service, 32), exclusions);
  const serviceUnion = arterialUnion.length ? safeDiff(serviceRawUnion, arterialUnion) : serviceRawUnion;
  const walkRawUnion = safeDiff(safeUnion(level.walk, 32), exclusions);
  const driveMask = [...arterialUnion, ...serviceUnion];
  const walkUnion = driveMask.length ? safeDiff(walkRawUnion, driveMask) : walkRawUnion;

  flatPolys(root, arterialUnion, SURFACE, arterialMat, -2.22, 'melbourne-arterial-pavement', { normalizeWinding: true });
  flatPolys(root, serviceUnion, SURFACE, serviceMat, -2.20, 'melbourne-service-pavement', { normalizeWinding: true });
  flatPolys(root, walkUnion, SURFACE, walkMat, -2.15, 'melbourne-walk-pavement', { normalizeWinding: true });
  if (edgeGeos.length) {
    const edgeMesh = new THREE.Mesh(safeMerge(edgeGeos, { dispose: true }), edgeMat);
    edgeMesh.name = 'melbourne-road-edges';
    root.add(asGround(edgeMesh, -2.08));
  }
  if (dashGeos.length) {
    const dashMesh = new THREE.Mesh(safeMerge(dashGeos, { dispose: true }), dashMat);
    dashMesh.name = 'melbourne-road-dashes';
    root.add(asGround(dashMesh, -2.05));
  }

  // Visually mark the 7 active spectator gates (Gate 1, 2, 3, 5, 8, 9, 10)
  const gateRoot = new THREE.Group();
  gateRoot.name = 'melbourne-spectator-gates';
  scene.add(gateRoot);
  const gBatch = meshBatch(gateRoot);
  const gantrySteel = std('#283c4f', { metalness: 0.38, roughness: 0.45 }, 0.26);
  const accentRed = std('#d12229', { roughness: 0.48 }, 0.40);
  const kioskBody = std('#e6e9ec', { roughness: 0.60 }, 0.22);
  const trackCenter = V(160, 420);

  for (const gate of ACTIVE_GATES) {
    const pos = V(gate.p[0], gate.p[1]);
    const toCenter = trackCenter.clone().sub(pos).setY(0).normalize();
    const across = new THREE.Vector3(toCenter.z, 0, -toCenter.x);
    const yaw = Math.atan2(toCenter.x, toCenter.z);

    const gGroup = new THREE.Group();
    gGroup.position.copy(pos);
    gGroup.rotation.y = yaw;
    gateRoot.add(gGroup);

    const gb = meshBatch(gGroup);
    // Steel entrance portal pillars + overhead crossbeam + turnstile kiosks
    for (const side of [-1, 1]) {
      gb.box(gantrySteel, side * 3.6, 2.25, 0, 0.28, 4.5, 0.34);
      gb.box(kioskBody, side * 4.9, 1.35, 0, 1.5, 2.7, 2.1);
      gb.box(accentRed, side * 4.9, 2.78, 0, 1.65, 0.16, 2.25);
    }
    gb.box(gantrySteel, 0, 4.55, 0, 7.6, 0.55, 0.42);
    gb.box(accentRed, 0, 4.90, 0, 7.7, 0.14, 0.46);
    gb.flush();

    const board = sign(gate.name.toUpperCase(), 6.8, 0.92, '#102438');
    board.position.set(0, 4.55, 0.23);
    gGroup.add(board);

    const boardBack = sign(`GATE ${gate.id}`, 3.8, 0.85, '#c81d25');
    boardBack.position.set(0, 4.55, -0.23);
    boardBack.rotation.y = Math.PI;
    gGroup.add(boardBack);
  }
  gBatch.flush();

  const roadAt = indexPath(surfaceLines, false, 16);
  return { root, roadAt, filterCounts };
}

function buildTrees(scene, map, track, pitAt, raceAt, roadAt, usedBuildings, bridgeFootprints) {
  const rand = rng(378497);
  const candidates = [];

  // 1. OSM point trees
  for (const pt of map.trees ?? []) {
    candidates.push({ x: pt[0], n: pt[1], scale: 1.0, source: 'osm' });
  }

  // 2. OSM treeRows sampled along polylines
  for (const row of map.treeRows ?? []) {
    if (!row.p || row.p.length < 2) continue;
    for (const pt of sampleLine(row.p, 10.5)) {
      candidates.push({ x: pt.x, n: -pt.z, scale: 1.05, source: 'row' });
    }
  }

  // 3. Woods / scrub polygons
  for (const wood of map.woods ?? []) {
    const [x0, n0, x1, n1] = bounds(wood.p);
    const count = Math.min(240, Math.ceil(((x1 - x0) * (n1 - n0)) / 180));
    for (let i = 0; i < count; i++) {
      const x = mix(x0, x1, rand());
      const n = mix(n0, n1, rand());
      if (contains(wood.p, x, n)) candidates.push({ x, n, scale: 0.92, source: 'wood' });
    }
  }

  // 4. Lake island foliage inside the 3 holes (Gunn Island, Mud Island, SW islet)
  for (const hole of map.lake.holes ?? []) {
    const [x0, n0, x1, n1] = bounds(hole);
    const areaApprox = Math.abs(signedArea(hole));
    const target = Math.min(90, Math.max(8, Math.round(areaApprox / 150)));
    for (let i = 0; i < target * 3; i++) {
      const x = mix(x0, x1, rand());
      const n = mix(n0, n1, rand());
      if (contains(hole, x, n) && distPointToPolyEdge(x, n, hole) >= 3.5) {
        candidates.push({ x, n, scale: 1.05, source: 'island' });
      }
    }
  }

  // 5. Park rough / parkland woods fill inside Albert Park (outside golf fairways/greens/bunkers/pitches)
  const parkArea = (map.areas ?? []).find(a => a.id === 15865305);
  const roughAreas = (map.areas ?? []).filter(a => a.k === 'golf_rough');
  for (const area of roughAreas) {
    const [x0, n0, x1, n1] = bounds(area.p);
    const count = Math.min(80, Math.ceil(Math.abs(signedArea(area.p)) / 320));
    for (let i = 0; i < count; i++) {
      const x = mix(x0, x1, rand());
      const n = mix(n0, n1, rand());
      if (contains(area.p, x, n)) candidates.push({ x, n, scale: 1.0, source: 'park' });
    }
  }
  if (parkArea) {
    const [x0, n0, x1, n1] = bounds(parkArea.p);
    for (let i = 0; i < 650; i++) {
      const x = mix(x0, x1, rand());
      const n = mix(n0, n1, rand());
      if (contains(parkArea.p, x, n)) candidates.push({ x, n, scale: 1.08, source: 'park' });
    }
  }

  // Spatial exclusion indexes
  const noTreeKinds = new Set([
    'golf_fairway', 'golf_green', 'golf_tee', 'golf_bunker',
    'pitch', 'track', 'swimming_pool', 'parking', 'paved', 'playground', 'water',
  ]);
  const noTreeAreaIndex = polygonIndex((map.areas ?? []).filter(a => noTreeKinds.has(a.k)));
  const buildingEdgeIndex = indexPath(
    [...(map.buildings ?? []), { p: map.garage }].flatMap(({ p }) => [...p.map(q => V(...q)), V(...p[0]), null]),
    false,
    4,
  );
  const bridgeLines = bridgeFootprints.flatMap(fp => [...fp.map(q => V(...q)), V(...fp[0]), null]);
  const bridgeAt = indexPath(bridgeLines, false, 10);

  const [bx0, bn0, bx1, bn1] = map.bounds ?? [-820, -880, 1180, 1450];
  const standExclusionZones = createSightlineZones(standLayout, {
    sidePad: 8.0,
    backPad: 6.5,
    frontMin: 24,
    frontMax: 36,
    frontPad: 10,
    filter: item => (item.type === 'seats' || item.type === 'grass') && item.polygon?.length >= 3 && item.target,
  });
  const lakeOuter = map.lake.outer;
  const lakeHoles = map.lake.holes ?? [];
  const isLakeWater = (x, n) => contains(lakeOuter, x, n) && !lakeHoles.some(h => contains(h, x, n));
  const nearLakeShore = (x, n) => distPointToPolyEdge(x, n, lakeOuter) < 3.0 || lakeHoles.some(h => distPointToPolyEdge(x, n, h) < 3.0);

  // Grid hash for minimum 5.0 m tree spacing
  const spacingGrid = createPointSpacingGrid(5.0);

  const kept = [];
  const counts = {
    totalCandidates: candidates.length,
    kept: 0,
    filteredBounds: 0,
    filteredTrack: 0,
    filteredPit: 0,
    filteredLake: 0,
    filteredRoad: 0,
    filteredBuilding: 0,
    filteredBridge: 0,
    filteredGate: 0,
    filteredStand: 0,
    filteredSportsArea: 0,
    filteredSpacing: 0,
  };

  for (const c of candidates) {
    const { x, n, scale } = c;
    const z = -n;
    if (x < bx0 || x > bx1 || n < bn0 || n > bn1) {
      counts.filteredBounds++;
      continue;
    }

    const hitTrack = raceAt(x, z);
    const runoffMargin = hitTrack ? Math.max(track.gwL?.[hitTrack.i] ?? 0, track.gwR?.[hitTrack.i] ?? 0) : 0;
    const trackClearance = (hitTrack ? track.widthAt(hitTrack.i) : 6.0) + runoffMargin + 10.5;
    if (hitTrack && hitTrack.d < trackClearance) {
      counts.filteredTrack++;
      continue;
    }

    if ((pitAt(x, z)?.d ?? Infinity) < 16.0) {
      counts.filteredPit++;
      continue;
    }

    if (isLakeWater(x, n) || nearLakeShore(x, n)) {
      counts.filteredLake++;
      continue;
    }

    if ((roadAt(x, z)?.d ?? Infinity) < 5.5) {
      counts.filteredRoad++;
      continue;
    }

    if (usedBuildings(x, n) || (buildingEdgeIndex(x, z)?.d ?? Infinity) < 2.5) {
      counts.filteredBuilding++;
      continue;
    }

    if ((bridgeAt(x, z)?.d ?? Infinity) < 9.0) {
      counts.filteredBridge++;
      continue;
    }

    if (ACTIVE_GATES.some(g => Math.hypot(g.p[0] - x, g.p[1] - n) < 9.5)) {
      counts.filteredGate++;
      continue;
    }

    if (inSightlineZone(standExclusionZones, x, n, 6.5, distPointToPolyEdge)) {
      counts.filteredStand++;
      continue;
    }

    if (noTreeAreaIndex(x, n)) {
      counts.filteredSportsArea++;
      continue;
    }

    if (spacingGrid.hasNeighbor(x, n)) {
      counts.filteredSpacing++;
      continue;
    }

    spacingGrid.mark(x, n);
    const h = mix(7.5, 15.5, rand()) * scale;
    const radius = h * mix(0.22, 0.34, rand());
    kept.push({ x, z, h, radius });
    counts.kept++;
  }

  if (kept.length) {
    const palette = ['#48683d', '#527545', '#5e804b', '#415d39', '#678852'];
    addInstancedLayer(scene, {
      name: 'melbourne-tree-trunks',
      geometry: new THREE.CylinderGeometry(0.16, 0.30, 1, 5),
      material: std('#6a5b48', {}, 0.10),
      items: kept,
      setMatrix: ({ x, z, h }, d) => {
        d.position.set(x, h * 0.31, z);
        d.scale.set(1, h * 0.62, 1);
        d.updateMatrix();
      },
    });
    addInstancedLayer(scene, {
      name: 'melbourne-tree-canopy',
      geometry: new THREE.IcosahedronGeometry(1, 1),
      material: std('#ffffff', { roughness: 0.90 }, 0.12),
      items: kept,
      receiveShadow: true,
      setMatrix: ({ x, z, h, radius }, d) => {
        d.position.set(x, h * 0.66, z);
        d.scale.set(radius, h * 0.44, radius * 0.95);
        d.updateMatrix();
      },
      setColor: (_, c) => c.set(palette[Math.floor(rand() * palette.length)]),
    });
  }

  return counts;
}

export function buildScenery(scene, track, map) {
  const root = new THREE.Group();
  root.name = 'melbourne-scenery';
  scene.add(root);

  const pitPts = (map.pit ?? []).map(([x, n]) => V(x, n));
  const pitAt = indexPath(pitPts, false, 30);
  const raceAt = indexPath(track.pts, true, 120);

  const areaResult = buildAreas(root, map);
  const lakeResult = buildLakeAndPiers(root, map);
  const crossing = buildCrossings(scene, track, map, SURFACE);
  const roadResult = buildRoadNetworkAndGates(scene, map, track, pitAt, raceAt, crossing);
  const buildingResult = buildBuildings(scene, map, track, pitAt, raceAt);

  const usedBuildings = polygonIndex([
    ...buildingResult.renderedBuildings,
    { p: map.garage },
  ]);

  const treeCounts = buildTrees(
    scene,
    map,
    track,
    pitAt,
    raceAt,
    roadResult.roadAt,
    usedBuildings,
    crossing.bridgeFootprints,
  );

  const camBuildings = [
    ...buildingResult.camBuildings,
    ...crossing.camBuildings,
  ];

  const stats = {
    minClearanceM: crossing.minClearanceM,
    bridgeCount: crossing.bridgeClearances.length,
    lakeMeshCount: lakeResult.lakeMeshCount,
    lakeHoles: lakeResult.holes.length,
    piersCount: map.piers?.length ?? 0,
    areasByKind: areaResult.areaCounts,
    golfGreenPins: areaResult.golfGreenPins,
    buildings: buildingResult.counts,
    roads: roadResult.filterCounts,
    trees: treeCounts,
  };

  console.info('[melbourne/scenery] Summary:', JSON.stringify(stats));

  return {
    camBuildings,
    gates: ACTIVE_GATES,
    landmarks: LANDMARKS,
    bridgeClearances: crossing.bridgeClearances,
    stats,
  };
}
