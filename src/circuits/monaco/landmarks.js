// 摩纳哥蒙特卡洛赛道核心地标与 Port Hercule 游艇群：
//   1. Port Hercule / Fontvieille 港湾游艇群（InstancedMesh 约 75–85 艘多尺度豪华白船与超级游艇，严格水域内+零穿模校验）
//   2. 蒙特卡洛大赌场与广场（Casino de Monte-Carlo 双绿铜穹顶塔楼、Salle Garnier 南翼、圆镜喷泉、Hôtel de Paris、Café de Paris）
//   3. Fairmont 酒店与发卡弯（Fairmont Monte Carlo 7 层阶梯海景酒店、悬空海滨立柱、屋顶泳池，严格避让 T6 发卡弯与 Louis II 隧道北口）
//   4. 泳池弯露天泳池（Stade Nautique Rainier III 50m 奥林匹克室外泳池、泳道线与跳水台）
//   5. 圣德沃特教堂（Chapelle Sainte-Dévote 石墙钟楼）
//   6. 摩纳哥亲王宫（Palais Princier）、摩纳哥游艇俱乐部（Yacht Club de Monaco）、La Rascasse 海滨酒吧与 Grimaldi Forum
import * as THREE from 'three';
import clipping from 'polygon-clipping';
import { closeRing, safeMerge } from '../../kits/geo-kit.js';
import { canvasTex, floodlit, lampMat, rng, std, V } from '../../engine/util.js';
import { meshBatch, sign } from '../../kits/mesh-kit.js';
import { buildCurvedPalmTrunkGeo, buildPalmCrownGeo, ribbonOutline } from '../../kits/scenery-kit.js';
import { groundAt as terrainGroundAt } from './terrain.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

// ───────────── 通用几何与空间判定工具 ─────────────

function containsPoly(poly, x, n) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, an] = poly[i];
    const [bx, bn] = poly[j];
    if ((an > n) !== (bn > n) && x < ((bx - ax) * (n - an)) / (bn - an) + ax) inside = !inside;
  }
  return inside;
}

function distPointToSeg(px, pn, ax, an, bx, bn) {
  const dx = bx - ax;
  const dn = bn - an;
  const l2 = dx * dx + dn * dn || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pn - an) * dn) / l2));
  return Math.hypot(px - ax - dx * t, pn - an - dn * t);
}

function distToPoly(px, pn, poly) {
  let bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    bd = Math.min(bd, distPointToSeg(px, pn, a[0], a[1], b[0], b[1]));
  }
  return bd;
}

function polyCentroid(pts) {
  let sx = 0, sn = 0;
  for (const [x, n] of pts) {
    sx += x;
    sn += n;
  }
  return [sx / pts.length, sn / pts.length];
}

function polyBounds(pts) {
  let minX = Infinity, minN = Infinity, maxX = -Infinity, maxN = -Infinity;
  for (const [x, n] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (n < minN) minN = n;
    if (n > maxN) maxN = n;
  }
  return { minX, minN, maxX, maxN };
}

function pushPolyClearOfTrack(poly, track, minClear = 7.2) {
  if (!track?.pts?.length) return poly;
  return poly.map(([x, n]) => {
    const z = -n;
    const i = track.nearest(x, z);
    const tp = track.pts[i];
    const dx = x - tp.x;
    const dz = z - tp.z;
    const d = Math.hypot(dx, dz);
    if (d >= minClear || d < 1e-4) return [x, n];
    const k = minClear / d;
    return [tp.x + dx * k, -(tp.z + dz * k)];
  });
}

function groundStats(pts, getGround) {
  let min = Infinity, max = -Infinity, sum = 0;
  for (const [x, n] of pts) {
    const g = getGround(x, -n);
    if (g < min) min = g;
    if (g > max) max = g;
    sum += g;
  }
  const [cx, cn] = polyCentroid(pts);
  const gCenter = getGround(cx, -cn);
  min = Math.min(min, gCenter);
  max = Math.max(max, gCenter);
  return { min, max, avg: sum / pts.length, gCenter, cx, cn };
}

function makeShape(poly, holes = []) {
  const shape = new THREE.Shape();
  poly.forEach(([x, n], i) => (i ? shape.lineTo(x, n) : shape.moveTo(x, n)));
  shape.closePath();
  for (const h of holes) {
    if (!h?.length) continue;
    const hp = new THREE.Path();
    h.forEach(([x, n], i) => (i ? hp.lineTo(x, n) : hp.moveTo(x, n)));
    hp.closePath();
    shape.holes.push(hp);
  }
  return shape;
}

function extrudeFootprint(poly, baseY, height, holes = [], bevelSize = 0, bevelThick = 0) {
  const shape = makeShape(poly, holes);
  const bt = bevelSize > 0 ? (bevelThick || 0.04) : 0;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - 2 * bt),
    bevelEnabled: bevelSize > 0,
    bevelThickness: bt,
    bevelSize,
    bevelSegments: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, baseY + bt, 0);
  // 统一写入米级 UV，便于立面条纹或窗户贴图按层高平铺
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    const ny = Math.abs(nor[i * 3 + 1]);
    if (ny > 0.7) {
      uv[i * 2] = pos[i * 3] / 12;
      uv[i * 2 + 1] = pos[i * 3 + 2] / 12;
    } else {
      const nx = nor[i * 3], nz = nor[i * 3 + 2], L = Math.hypot(nx, nz) || 1;
      uv[i * 2] = (pos[i * 3] * (-nz / L) + pos[i * 3 + 2] * (nx / L)) / 4;
      uv[i * 2 + 1] = (pos[i * 3 + 1] - baseY) / 3.4;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function capPoly(poly, y, holes = []) {
  const g = new THREE.ShapeGeometry(makeShape(poly, holes));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function drapedPoly(poly, getGround, yOffset = 0.08, maxEdge = 8) {
  let geo = new THREE.ShapeGeometry(makeShape(poly), 1).rotateX(-Math.PI / 2);
  geo = geo.index ? geo.toNonIndexed() : geo;
  let pos = Array.from(geo.attributes.position.array);
  for (let pass = 0; pass < 4; pass++) {
    const next = [];
    let split = false;
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i], az = pos[i + 2];
      const bx = pos[i + 3], bz = pos[i + 5];
      const cx = pos[i + 6], cz = pos[i + 8];
      const ab = Math.hypot(bx - ax, bz - az);
      const bc = Math.hypot(cx - bx, cz - bz);
      const ca = Math.hypot(ax - cx, az - cz);
      if (Math.max(ab, bc, ca) <= maxEdge) {
        next.push(ax, 0, az, bx, 0, bz, cx, 0, cz);
        continue;
      }
      split = true;
      if (ab >= bc && ab >= ca) {
        const dx = (ax + bx) * 0.5, dz = (az + bz) * 0.5;
        next.push(ax, 0, az, dx, 0, dz, cx, 0, cz, dx, 0, dz, bx, 0, bz, cx, 0, cz);
      } else if (bc >= ab && bc >= ca) {
        const dx = (bx + cx) * 0.5, dz = (bz + cz) * 0.5;
        next.push(ax, 0, az, bx, 0, bz, dx, 0, dz, ax, 0, az, dx, 0, dz, cx, 0, cz);
      } else {
        const dx = (cx + ax) * 0.5, dz = (cz + az) * 0.5;
        next.push(ax, 0, az, bx, 0, bz, dx, 0, dz, dx, 0, dz, bx, 0, bz, cx, 0, cz);
      }
    }
    pos = next;
    if (!split) break;
  }
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], z = pos[i + 2];
    pos[i + 1] = getGround(x, z) + yOffset;
    const vi = i / 3;
    uv[vi * 2] = x / 10;
    uv[vi * 2 + 1] = z / 10;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeVertexNormals();
  return out;
}

/** 分离顶/底面与侧面，使同一栋楼可以使用屋顶材质与立面材质 */
function splitCapsAndSides(extruded) {
  const g = extruded.index ? extruded.toNonIndexed() : extruded;
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  const uv = g.attributes.uv?.array;
  const cap = { p: [], n: [], u: [] };
  const side = { p: [], n: [], u: [] };
  for (let i = 0; i < pos.length / 9; i++) {
    const ny = Math.abs(nor[i * 9 + 1]);
    const dst = ny > 0.72 ? cap : side;
    for (let k = 0; k < 9; k++) {
      dst.p.push(pos[i * 9 + k]);
      dst.n.push(nor[i * 9 + k]);
    }
    if (uv) {
      for (let k = 0; k < 6; k++) dst.u.push(uv[i * 6 + k]);
    }
  }
  const makeGeo = (d) => {
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3));
    b.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3));
    if (uv) b.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2));
    return b;
  };
  return { cap: makeGeo(cap), side: makeGeo(side) };
}

/** 2D 有向包围盒分离轴碰撞检测（防止船体间穿模） */
function obbOverlap(a, b, pad = 2.0) {
  const dx = b.cx - a.cx;
  const dn = b.cn - a.cn;
  const axes = [
    [Math.cos(a.heading), Math.sin(a.heading)],
    [-Math.sin(a.heading), Math.cos(a.heading)],
    [Math.cos(b.heading), Math.sin(b.heading)],
    [-Math.sin(b.heading), Math.cos(b.heading)],
  ];
  const aHalfL = a.len * 0.52 + pad * 0.5;
  const aHalfB = a.beam * 0.52 + pad * 0.5;
  const bHalfL = b.len * 0.52 + pad * 0.5;
  const bHalfB = b.beam * 0.52 + pad * 0.5;
  const aU = axes[0], aV = axes[1], bU = axes[2], bV = axes[3];
  for (const [ax, an] of axes) {
    const dist = Math.abs(dx * ax + dn * an);
    const ra = aHalfL * Math.abs(aU[0] * ax + aU[1] * an) + aHalfB * Math.abs(aV[0] * ax + aV[1] * an);
    const rb = bHalfL * Math.abs(bU[0] * ax + bU[1] * an) + bHalfB * Math.abs(bV[0] * ax + bV[1] * an);
    if (dist >= ra + rb) return false;
  }
  return true;
}

// ───────────── 1. Port Hercule & Fontvieille 豪华游艇群 ─────────────

/** 构建 5 类差异化摩纳哥港湾船型模板（归一化 XZ ∈ [-0.5, +0.5]，+Z 为船艏） */
function createYachtArchetypes() {
  const loftHull = (stations, scaleX = 1.0, yOverride = null) => {
    const pos = [], idx = [];
    const M = stations.length;
    for (let m = 0; m < M; m++) {
      const s = stations[m];
      const hwB = s.hw * scaleX * (s.bRatio ?? 0.78);
      const hwT = s.hw * scaleX;
      const yL = yOverride ? yOverride[0](s) : s.yBot;
      const yH = yOverride ? yOverride[1](s) : s.yDeck;
      pos.push(-hwB, yL, s.z, hwB, yL, s.z, hwT, yH, s.z, -hwT, yH, s.z);
    }
    for (let m = 0; m < M - 1; m++) {
      const a = m * 4, b = (m + 1) * 4;
      idx.push(a + 3, a + 2, b + 2, a + 3, b + 2, b + 3);
      idx.push(a + 1, a + 0, b + 0, a + 1, b + 0, b + 1);
      idx.push(a + 2, a + 1, b + 1, a + 2, b + 1, b + 2);
      idx.push(a + 0, a + 3, b + 3, a + 0, b + 3, b + 0);
    }
    idx.push(0, 1, 2, 0, 2, 3);
    const e = (M - 1) * 4;
    idx.push(e + 1, e + 0, e + 3, e + 1, e + 3, e + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const ng = g.toNonIndexed();
    ng.computeVertexNormals();
    return ng;
  };

  const cylinderBetween = (rBot, rTop, ax, ay, az, bx, by, bz, segs = 6) => {
    const a = new THREE.Vector3(ax, ay, az);
    const b = new THREE.Vector3(bx, by, bz);
    const d = b.clone().sub(a);
    const len = d.length() || 1e-4;
    const g = new THREE.CylinderGeometry(rTop, rBot, len, segs);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    const mid = a.clone().lerp(b, 0.5);
    return g.translate(mid.x, mid.y, mid.z);
  };

  const monoStations = [
    { z: -0.50, hw: 0.34, yBot: -0.95, yDeck: 1.45 },
    { z: -0.34, hw: 0.46, yBot: -1.05, yDeck: 1.55 },
    { z: -0.05, hw: 0.50, yBot: -1.10, yDeck: 1.65 },
    { z: 0.22, hw: 0.42, yBot: -1.00, yDeck: 1.85 },
    { z: 0.39, hw: 0.22, yBot: -0.82, yDeck: 2.08 },
    { z: 0.50, hw: 0.015, yBot: -0.55, yDeck: 2.28 },
  ];

  // 1. 超级游艇 (42–70 m): 4层甲板 + 船艏直升机停机坪 + 船艉无边泳池 + 集成桅杆与三雷达罩
  const megaHeliRing = new THREE.RingGeometry(0.11, 0.145, 18).rotateX(-Math.PI / 2).translate(0, 2.24, 0.29);
  const mega = {
    hull: safeMerge([
      loftHull(monoStations, 1.0, [() => 0.16, (s) => s.yDeck]),
      new THREE.BoxGeometry(0.08, 0.38, 0.36).translate(-0.43, 1.72, -0.26),
      new THREE.BoxGeometry(0.08, 0.38, 0.36).translate(0.43, 1.72, -0.26),
    ]),
    waterline: loftHull(monoStations, 0.99, [(s) => s.yBot, () => 0.22]),
    teak: safeMerge([
      loftHull(monoStations, 0.90, [(s) => s.yDeck - 0.05, (s) => s.yDeck + 0.06]),
      new THREE.BoxGeometry(0.68, 0.22, 0.12).translate(0, 0.38, -0.52),
    ]),
    superWhite: safeMerge([
      new THREE.BoxGeometry(0.76, 1.15, 0.56).translate(0, 2.22, -0.08),
      new THREE.BoxGeometry(0.66, 1.00, 0.44).translate(0, 3.28, -0.09),
      new THREE.BoxGeometry(0.56, 0.88, 0.32).translate(0, 4.20, -0.10),
      new THREE.BoxGeometry(0.52, 0.18, 0.24).translate(0, 5.15, -0.12),
      new THREE.BoxGeometry(0.07, 0.85, 0.18).rotateX(-0.24).translate(-0.24, 4.82, -0.16),
      new THREE.BoxGeometry(0.07, 0.85, 0.18).rotateX(-0.24).translate(0.24, 4.82, -0.16),
      // 船艏直升机停机坪平台 + 集成雷达桅杆与3颗球形雷达罩
      new THREE.CylinderGeometry(0.19, 0.21, 0.18, 16).translate(0, 2.13, 0.29),
      new THREE.CylinderGeometry(0.032, 0.065, 1.85, 8).translate(0, 5.95, -0.10),
      new THREE.BoxGeometry(0.32, 0.08, 0.06).translate(0, 6.18, -0.10),
      new THREE.SphereGeometry(0.11, 10, 8).translate(-0.16, 5.42, -0.09),
      new THREE.SphereGeometry(0.11, 10, 8).translate(0.16, 5.42, -0.09),
      new THREE.SphereGeometry(0.09, 10, 8).translate(0, 5.65, -0.14),
    ]),
    glass: safeMerge([
      new THREE.BoxGeometry(0.78, 0.65, 0.52).translate(0, 2.24, -0.07),
      new THREE.BoxGeometry(0.68, 0.58, 0.40).translate(0, 3.28, -0.08),
      new THREE.BoxGeometry(0.58, 0.48, 0.28).translate(0, 4.20, -0.09),
      new THREE.BoxGeometry(0.94, 0.24, 0.26).translate(0, 1.06, 0.05),
      new THREE.BoxGeometry(0.84, 0.20, 0.16).translate(0, 1.12, -0.22),
    ]),
    glow: safeMerge([
      new THREE.BoxGeometry(0.70, 0.08, 0.52).translate(0, 2.84, -0.08),
      new THREE.BoxGeometry(0.60, 0.08, 0.40).translate(0, 3.80, -0.09),
      new THREE.BoxGeometry(0.50, 0.07, 0.28).translate(0, 4.66, -0.10),
      new THREE.BoxGeometry(0.58, 0.14, 0.05).translate(0, 0.22, -0.54),
    ]),
    accent: safeMerge([
      // 停机坪环线、H字与船艉蓝色无边泳池
      megaHeliRing,
      new THREE.BoxGeometry(0.025, 0.03, 0.10).translate(-0.04, 2.23, 0.29),
      new THREE.BoxGeometry(0.025, 0.03, 0.10).translate(0.04, 2.23, 0.29),
      new THREE.BoxGeometry(0.08, 0.03, 0.022).translate(0, 2.23, 0.29),
      new THREE.BoxGeometry(0.32, 0.12, 0.14).translate(0, 1.62, -0.42),
    ]),
  };

  // 2. 飞桥机动游艇 (20–36 m): 硬顶比米尼蓬、后倾雷达拱架、前甲板日光浴垫
  const motor = {
    hull: safeMerge([
      loftHull(monoStations, 1.0, [() => 0.14, (s) => s.yDeck * 0.92]),
      new THREE.BoxGeometry(0.10, 0.30, 0.24).translate(-0.40, 1.50, -0.34),
      new THREE.BoxGeometry(0.10, 0.30, 0.24).translate(0.40, 1.50, -0.34),
    ]),
    waterline: loftHull(monoStations, 0.99, [(s) => s.yBot * 0.9, () => 0.20]),
    teak: safeMerge([
      loftHull(monoStations, 0.90, [(s) => s.yDeck * 0.92 - 0.05, (s) => s.yDeck * 0.92 + 0.06]),
      new THREE.BoxGeometry(0.60, 0.20, 0.09).translate(0, 0.34, -0.51),
    ]),
    superWhite: safeMerge([
      new THREE.BoxGeometry(0.66, 0.98, 0.50).translate(0, 1.98, -0.05),
      new THREE.BoxGeometry(0.50, 0.26, 0.32).translate(0, 2.60, -0.10),
      // 飞桥硬顶遮阳棚与后倾雷达拱
      new THREE.BoxGeometry(0.52, 0.14, 0.34).translate(0, 3.42, -0.12),
      new THREE.BoxGeometry(0.08, 0.78, 0.12).rotateX(-0.34).translate(-0.22, 3.04, -0.22),
      new THREE.BoxGeometry(0.08, 0.78, 0.12).rotateX(-0.34).translate(0.22, 3.04, -0.22),
      new THREE.BoxGeometry(0.05, 0.70, 0.08).rotateX(0.25).translate(-0.20, 3.02, 0.02),
      new THREE.BoxGeometry(0.05, 0.70, 0.08).rotateX(0.25).translate(0.20, 3.02, 0.02),
      new THREE.SphereGeometry(0.08, 8, 6).translate(0, 3.60, -0.12),
    ]),
    glass: safeMerge([
      new THREE.BoxGeometry(0.68, 0.54, 0.44).translate(0, 2.02, -0.03),
      new THREE.BoxGeometry(0.52, 0.22, 0.26).translate(0, 2.62, -0.04),
      new THREE.BoxGeometry(0.90, 0.22, 0.20).translate(0, 0.96, 0.06),
    ]),
    glow: safeMerge([
      new THREE.BoxGeometry(0.60, 0.07, 0.44).translate(0, 2.52, -0.05),
      new THREE.BoxGeometry(0.48, 0.06, 0.28).translate(0, 3.35, -0.12),
    ]),
    accent: new THREE.BoxGeometry(0.42, 0.12, 0.22).translate(0, 1.68, 0.24),
  };

  // 3. 远洋单桅豪华帆船 (22–46 m, Y 轴按船长等比缩放以保证桅杆与索具修长准确)
  const sailStations = [
    { z: -0.50, hw: 0.28, yBot: -0.036, yDeck: 0.048, bRatio: 0.65 },
    { z: -0.28, hw: 0.45, yBot: -0.042, yDeck: 0.050, bRatio: 0.68 },
    { z: 0.00, hw: 0.50, yBot: -0.046, yDeck: 0.052, bRatio: 0.70 },
    { z: 0.26, hw: 0.38, yBot: -0.040, yDeck: 0.056, bRatio: 0.66 },
    { z: 0.44, hw: 0.14, yBot: -0.030, yDeck: 0.060, bRatio: 0.55 },
    { z: 0.50, hw: 0.012, yBot: -0.015, yDeck: 0.064, bRatio: 0.50 },
  ];
  const sailing = {
    hull: loftHull(sailStations, 1.0, [() => 0.004, (s) => s.yDeck]),
    waterline: loftHull(sailStations, 0.99, [(s) => s.yBot, () => 0.007]),
    teak: loftHull(sailStations, 0.90, [(s) => s.yDeck - 0.003, (s) => s.yDeck + 0.003]),
    superWhite: safeMerge([
      // 低矮流线驾驶舱顶与高耸白色铝合金主桅杆 + 三层横桅杆 + 桁杆
      new THREE.BoxGeometry(0.56, 0.028, 0.44).translate(0, 0.066, -0.06),
      new THREE.CylinderGeometry(0.014, 0.024, 0.70, 8).translate(0, 0.405, 0.04),
      new THREE.BoxGeometry(0.32, 0.008, 0.008).translate(0, 0.30, 0.04),
      new THREE.BoxGeometry(0.24, 0.007, 0.007).translate(0, 0.46, 0.04),
      new THREE.BoxGeometry(0.15, 0.006, 0.006).translate(0, 0.60, 0.04),
      cylinderBetween(0.012, 0.010, 0, 0.135, 0.04, 0, 0.125, -0.34, 6),
      // 前斜拉索与后支索
      cylinderBetween(0.004, 0.004, 0, 0.74, 0.04, 0, 0.065, 0.48, 5),
      cylinderBetween(0.004, 0.004, 0, 0.74, 0.04, 0, 0.052, -0.47, 5),
      cylinderBetween(0.004, 0.004, 0, 0.70, 0.04, -0.36, 0.054, 0.02, 5),
      cylinderBetween(0.004, 0.004, 0, 0.70, 0.04, 0.36, 0.054, 0.02, 5),
    ]),
    glass: new THREE.BoxGeometry(0.58, 0.014, 0.38).translate(0, 0.068, -0.04),
    glow: new THREE.BoxGeometry(0.025, 0.014, 0.025).translate(0, 0.76, 0.04),
    accent: cylinderBetween(0.022, 0.016, 0, 0.148, 0.02, 0, 0.136, -0.32, 8),
  };

  // 4. 地中海开放式运动快艇 (14–22 m, Riva 风木纹前甲板 + 后掠挡风玻璃)
  const sportStations = [
    { z: -0.50, hw: 0.38, yBot: -0.70, yDeck: 1.05 },
    { z: -0.20, hw: 0.48, yBot: -0.82, yDeck: 1.15 },
    { z: 0.15, hw: 0.44, yBot: -0.78, yDeck: 1.25 },
    { z: 0.40, hw: 0.22, yBot: -0.60, yDeck: 1.38 },
    { z: 0.50, hw: 0.015, yBot: -0.35, yDeck: 1.48 },
  ];
  const sport = {
    hull: loftHull(sportStations, 1.0, [() => 0.10, (s) => s.yDeck]),
    waterline: loftHull(sportStations, 0.99, [(s) => s.yBot, () => 0.16]),
    teak: safeMerge([
      loftHull(sportStations, 0.92, [(s) => s.yDeck - 0.04, (s) => s.yDeck + 0.06]),
      new THREE.BoxGeometry(0.70, 0.16, 0.12).translate(0, 0.28, -0.52),
    ]),
    superWhite: safeMerge([
      new THREE.BoxGeometry(0.64, 0.22, 0.28).translate(0, 1.38, -0.26),
      new THREE.BoxGeometry(0.08, 0.85, 0.12).rotateX(-0.42).translate(-0.30, 1.82, -0.18),
      new THREE.BoxGeometry(0.08, 0.85, 0.12).rotateX(-0.42).translate(0.30, 1.82, -0.18),
      new THREE.BoxGeometry(0.68, 0.10, 0.14).translate(0, 2.24, -0.34),
    ]),
    glass: new THREE.BoxGeometry(0.66, 0.44, 0.16).rotateX(-0.55).translate(0, 1.56, 0.06),
    glow: new THREE.BoxGeometry(0.50, 0.08, 0.05).translate(0, 0.18, -0.54),
    accent: new THREE.BoxGeometry(0.54, 0.18, 0.24).translate(0, 1.32, -0.30),
  };

  // 5. 豪华双体船 (15–24 m, 平行双浮体船壳 + 宽体沙龙桥楼 + 飞桥硬顶)
  const hullSpanL = loftHull(monoStations, 0.26, [() => 0.12, (s) => s.yDeck * 0.90]).translate(-0.35, 0, 0);
  const hullSpanR = loftHull(monoStations, 0.26, [() => 0.12, (s) => s.yDeck * 0.90]).translate(0.35, 0, 0);
  const wlSpanL = loftHull(monoStations, 0.25, [(s) => s.yBot * 0.85, () => 0.18]).translate(-0.35, 0, 0);
  const wlSpanR = loftHull(monoStations, 0.25, [(s) => s.yBot * 0.85, () => 0.18]).translate(0.35, 0, 0);
  const catamaran = {
    hull: safeMerge([hullSpanL, hullSpanR]),
    waterline: safeMerge([wlSpanL, wlSpanR]),
    teak: safeMerge([
      new THREE.BoxGeometry(0.92, 0.18, 0.62).translate(0, 1.48, -0.12),
      new THREE.BoxGeometry(0.84, 0.08, 0.22).translate(0, 1.44, 0.30),
    ]),
    superWhite: safeMerge([
      new THREE.BoxGeometry(0.86, 1.15, 0.56).translate(0, 2.10, -0.10),
      new THREE.BoxGeometry(0.76, 0.18, 0.48).translate(0, 2.74, -0.12),
      new THREE.BoxGeometry(0.68, 0.14, 0.38).translate(0, 3.65, -0.14),
      new THREE.BoxGeometry(0.07, 0.90, 0.10).translate(-0.30, 3.20, -0.30),
      new THREE.BoxGeometry(0.07, 0.90, 0.10).translate(0.30, 3.20, -0.30),
      new THREE.BoxGeometry(0.06, 0.90, 0.08).translate(-0.28, 3.20, 0.02),
      new THREE.BoxGeometry(0.06, 0.90, 0.08).translate(0.28, 3.20, 0.02),
    ]),
    glass: new THREE.BoxGeometry(0.88, 0.66, 0.50).translate(0, 2.12, -0.06),
    glow: new THREE.BoxGeometry(0.78, 0.07, 0.48).translate(0, 2.70, -0.10),
    accent: new THREE.BoxGeometry(0.56, 0.04, 0.18).translate(0, 1.49, 0.30),
  };

  return { megayacht: mega, motoryacht: motor, sailing, sport, catamaran };
}

function buildYachts(scene, map, getGround) {
  const harbors = map.harbors || [];
  const piers = map.piers || [];
  const boats = [];
  const rand = rng(20260524);

  const hullFits = (cx, cn, heading, len, beam) => {
    const h = harbors.find((hb) => containsPoly(hb.p, cx, cn));
    if (!h) return false;
    const ux = Math.cos(heading), un = Math.sin(heading);
    const vx = -un, vn = ux;
    const samples = [
      [0, 0], [0.54, 0], [-0.54, 0], [0.28, 0], [-0.28, 0],
      [0, 0.56], [0, -0.56],
      [0.44, 0.50], [0.44, -0.50],
      [-0.44, 0.50], [-0.44, -0.50],
      [0.20, 0.56], [-0.20, -0.56],
    ];
    for (const [su, sv] of samples) {
      const px = cx + ux * (su * len) + vx * (sv * beam);
      const pn = cn + un * (su * len) + vn * (sv * beam);
      if (!containsPoly(h.p, px, pn)) return false;
      if (distToPoly(px, pn, h.p) < 1.8) return false;
      if (getGround(px, -pn) > -0.35) return false;
      for (const pier of piers) {
        if (containsPoly(pier.p, px, pn)) return false;
        if (distToPoly(px, pn, pier.p) < 1.35) return false;
      }
    }
    return true;
  };

  const canPlace = (cand) => {
    if (!hullFits(cand.cx, cand.cn, cand.heading, cand.len, cand.beam)) return false;
    for (const other of boats) {
      if (Math.hypot(cand.cx - other.cx, cand.cn - other.cn) > (cand.len + other.len) * 0.6 + 3) continue;
      if (obbOverlap(cand, other, 2.2)) return false;
    }
    return true;
  };

  const pickHullColor = (arch) => {
    const palettes = {
      megayacht: ['#f7f9fb', '#d5dee7', '#1a2f46', '#e6dcc8', '#384654'],
      motoryacht: ['#f6f8fa', '#ede6d8', '#223a56', '#4a5c6c', '#d8e0e6'],
      sailing: ['#162c4a', '#1e473a', '#5f212b', '#f4f6f8', '#3b4754'],
      sport: ['#193452', '#256c80', '#96272f', '#7a6045', '#f3f5f8'],
      catamaran: ['#f7f9fb', '#d8e2ea', '#274760', '#dfd8cc'],
    };
    const list = palettes[arch];
    return new THREE.Color(list[Math.floor(rand() * list.length)]);
  };

  // Phase 1: 沿 27 座栈桥两侧停泊（飞桥游艇 / 运动快艇 / 双体船 / 远洋帆船混编）
  for (let pIdx = 0; pIdx < piers.length; pIdx++) {
    const pier = piers[pIdx];
    const poly = pier.p;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0], dn = b[1] - a[1], L = Math.hypot(dx, dn);
      if (L < 14) continue;
      const tx = dx / L, tn = dn / L;
      const edgeAng = Math.atan2(tn, tx);
      for (const side of [-1, 1]) {
        const nx = -tn * side, nn = tx * side;
        const probeX = (a[0] + b[0]) * 0.5 + nx * 7.5;
        const probeN = (a[1] + b[1]) * 0.5 + nn * 7.5;
        if (!harbors.some((h) => containsPoly(h.p, probeX, probeN))) continue;

        let s = 7.5;
        while (s < L - 7.5) {
          if (boats.length >= 66) break;
          const rType = rand();
          let archetype = 'motoryacht';
          let len = 22 + rand() * 13;
          let beam = len * (0.24 + rand() * 0.04);
          if (rType < 0.24) {
            archetype = 'sport';
            len = 14 + rand() * 8;
            beam = len * (0.26 + rand() * 0.04);
          } else if (rType < 0.44) {
            archetype = 'sailing';
            len = 22 + rand() * 14;
            beam = len * 0.20;
          } else if (rType < 0.56) {
            archetype = 'catamaran';
            len = 16 + rand() * 7;
            beam = len * 0.44;
          }

          const headPerp = Math.atan2(nn, nx);
          const candPerp = {
            cx: a[0] + tx * s + nx * (len * 0.52 + 2.6),
            cn: a[1] + tn * s + nn * (len * 0.52 + 2.6),
            heading: headPerp,
            len,
            beam,
            phase: rand() * TAU,
            archetype,
            hullColor: pickHullColor(archetype),
          };
          if (canPlace(candPerp)) {
            boats.push(candPerp);
            s += beam + 5.0;
            continue;
          }
          const candPar = {
            cx: a[0] + tx * s + nx * (beam * 0.55 + 2.4),
            cn: a[1] + tn * s + nn * (beam * 0.55 + 2.4),
            heading: edgeAng + (rand() < 0.5 ? 0 : Math.PI),
            len,
            beam,
            phase: rand() * TAU,
            archetype,
            hullColor: pickHullColor(archetype),
          };
          if (canPlace(candPar)) {
            boats.push(candPar);
            s += len + 5.8;
          } else {
            s += 7.0;
          }
        }
      }
    }
  }

  // Phase 2: Port Hercule 中心港池及外防波堤内侧停泊 42–68 m 超级游艇与大型单桅帆船
  const gridCandidates = [];
  for (let x = -230; x <= 320; x += 42) {
    for (let n = -360; n <= 60; n += 42) {
      gridCandidates.push([x + (rand() - 0.5) * 14, n + (rand() - 0.5) * 14]);
    }
  }
  for (const [cx, cn] of gridCandidates) {
    if (boats.length >= 84) break;
    const isBigSail = rand() < 0.25;
    const archetype = isBigSail ? 'sailing' : 'megayacht';
    const len = isBigSail ? 34 + rand() * 14 : 44 + rand() * 26;
    const beam = isBigSail ? len * 0.19 : len * 0.21;
    const heading = 0.25 + (rand() - 0.5) * 0.45;
    const cand = {
      cx,
      cn,
      heading,
      len,
      beam,
      phase: rand() * TAU,
      archetype,
      hullColor: pickHullColor(archetype),
    };
    if (canPlace(cand)) boats.push(cand);
  }

  const group = new THREE.Group();
  group.name = 'monaco-yachts';
  const archetypes = createYachtArchetypes();
  const baseMats = {
    hull: std('#ffffff', { roughness: 0.28, metalness: 0.08 }, 0.35),
    waterline: std('#10263f', { roughness: 0.35, metalness: 0.12 }, 0.2),
    teak: std('#a98356', { roughness: 0.72 }, 0.25),
    superWhite: std('#ffffff', { roughness: 0.28, metalness: 0.05 }, 0.42),
    glass: lampMat('#182a3b', '#ffd59a', 0.52, { roughness: 0.08, metalness: 0.62 }),
    glow: lampMat('#fff3dc', '#ffd89a', 1.7, { roughness: 0.25 }),
    accent: std('#3eb2cf', { roughness: 0.35, metalness: 0.15 }, 0.42),
  };
  const sailAccentMat = std('#e7dfd0', { roughness: 0.68 }, 0.28);
  const sportAccentMat = std('#f3efe6', { roughness: 0.55 }, 0.35);

  const buckets = new Map();
  boats.forEach((b) => {
    if (!buckets.has(b.archetype)) buckets.set(b.archetype, []);
    buckets.get(b.archetype).push(b);
  });

  const bucketMeshes = [];
  for (const [archName, list] of buckets.entries()) {
    const tpl = archetypes[archName];
    const parts = [];
    for (const [partKey, geo] of Object.entries(tpl)) {
      let mat = baseMats[partKey];
      if (partKey === 'accent') {
        mat = archName === 'sailing' ? sailAccentMat : archName === 'sport' ? sportAccentMat : baseMats.accent;
      }
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.name = `monaco-yachts-${archName}-${partKey}`;
      im.castShadow = partKey === 'hull' || partKey === 'superWhite';
      im.receiveShadow = true;
      im.frustumCulled = false;
      if (partKey === 'hull') {
        for (let i = 0; i < list.length; i++) im.setColorAt(i, list[i].hullColor);
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      group.add(im);
      parts.push(im);
    }
    bucketMeshes.push({ archName, list, parts });
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  const writePose = (time) => {
    for (const { archName, list, parts } of bucketMeshes) {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const hScale = archName === 'sailing' ? b.len : Math.pow(b.len / 28, 0.72);
        const heave = time ? Math.sin(time * 0.9 + b.phase) * 0.05 : 0;
        const roll = time ? Math.sin(time * 0.7 + b.phase * 1.3) * 0.012 : 0;
        const pitch = time ? Math.cos(time * 0.6 + b.phase) * 0.006 : 0;
        euler.set(pitch, b.heading + Math.PI * 0.5, roll);
        q.setFromEuler(euler);
        pos.set(b.cx, heave, -b.cn);
        scl.set(b.beam, hScale, b.len);
        m.compose(pos, q, scl);
        for (const im of parts) im.setMatrixAt(i, m);
      }
      for (const im of parts) im.instanceMatrix.needsUpdate = true;
    }
  };
  writePose(0);
  scene.add(group);

  let tAcc = 0;
  const harborCenter = new THREE.Vector3(-40, 0, 180);
  return {
    count: boats.length,
    boats,
    update(dt, camera) {
      tAcc += dt;
      if (camera && camera.position.distanceToSquared(harborCenter) > 2200 ** 2) return;
      writePose(tAcc);
    },
  };
}

// ───────────── 2. 蒙特卡洛大赌场与广场建筑群 ─────────────

function facadeWindowTex(wallHex, trimHex, winHex, litHexA, litHexB) {
  const day = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = wallHex;
    c.fillRect(0, 0, w, h);
    // Horizontal Beaux-Arts stone stringcourses & vertical pilasters between arched bays
    c.fillStyle = trimHex;
    for (let r = 0; r < 4; r++) {
      c.fillRect(0, r * 64, w, 6);
      c.fillRect(0, r * 64 + 60, w, 2);
    }
    for (let col = 0; col < 4; col++) {
      c.fillStyle = 'rgba(255, 252, 244, 0.28)';
      c.fillRect(col * 64 + 2, 0, 6, h);
    }
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        const x = col * 64 + 15;
        const y = r * 64 + 14;
        c.fillStyle = winHex;
        c.fillRect(x, y + 8, 34, 34);
        c.beginPath();
        c.arc(x + 17, y + 8, 17, Math.PI, 0);
        c.fill();
        c.strokeStyle = trimHex;
        c.lineWidth = 3;
        c.strokeRect(x - 2, y + 8, 38, 34);
        c.fillStyle = trimHex;
        c.fillRect(x + 16, y - 6, 2, 48);
        c.fillRect(x - 4, y + 42, 42, 4);
      }
    }
  }, [0.25, 0.25]);
  const emissive = canvasTex(256, 256, (c, w, h) => {
    // Warm architectural floodlit limestone base so night walls match portico stone instead of turning pitch-black
    c.fillStyle = '#524432';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#65543e';
    for (let r = 0; r < 4; r++) c.fillRect(0, r * 64, w, 6);
    const rand = rng(9021);
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        if (rand() < 0.22) continue;
        const x = col * 64 + 15;
        const y = r * 64 + 14;
        c.fillStyle = rand() < 0.65 ? litHexA : litHexB;
        c.fillRect(x, y + 8, 34, 34);
        c.beginPath();
        c.arc(x + 17, y + 8, 17, Math.PI, 0);
        c.fill();
      }
    }
  }, [0.25, 0.25]);
  return { day, emissive };
}

function makeAshlarStoneTex(baseHex = '#e0d6c2', blockHex = '#d2c5ac', mortarHex = '#a69a84', repeat = [0.30, 0.30]) {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = baseHex;
    c.fillRect(0, 0, w, h);
    const r = rng(4242);
    const rows = 8;
    const cols = 4;
    const rh = h / rows;
    const cw = w / cols;
    for (let row = 0; row < rows; row++) {
      const shift = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        c.fillStyle = r() < 0.45 ? blockHex : baseHex;
        c.fillRect(col * cw + shift + 2, row * rh + 2, cw - 4, rh - 4);
      }
      c.fillStyle = mortarHex;
      c.fillRect(0, row * rh, w, 2);
    }
  }, repeat);
}

function makeTerraceArcadeTex(stoneHex = '#e6dcc8', archShadowHex = '#7c7465', trimHex = '#cfc2aa') {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = stoneHex;
    c.fillRect(0, 0, w, h);
    c.fillStyle = trimHex;
    for (let row = 0; row < 8; row++) c.fillRect(0, row * 32, w, 3);
    // 古典半圆盲拱券（Terrasses du Casino 海滨台基柱廊）
    const bays = 4;
    const bw = w / bays;
    for (let b = 0; b < bays; b++) {
      const cx = (b + 0.5) * bw;
      const aw = bw * 0.54;
      c.fillStyle = archShadowHex;
      c.fillRect(cx - aw * 0.5, 58, aw, h - 78);
      c.beginPath();
      c.arc(cx, 58, aw * 0.5, Math.PI, 0);
      c.fill();
      c.strokeStyle = trimHex;
      c.lineWidth = 4;
      c.strokeRect(cx - aw * 0.5 - 2, 58, aw + 4, h - 76);
    }
    c.fillStyle = '#f1e9d8';
    c.fillRect(0, 0, w, 12);
    c.fillRect(0, h - 18, w, 18);
  }, [0.25, 0.25]);
}

function buildCasinoDistrict(scene, track, map, getGround) {
  const g = new THREE.Group();
  g.name = 'monaco-casino-district';
  const camBuildings = [];

  const casino = pushPolyClearOfTrack(map.landmarks.casino, track, 7.2);
  const casinoSquare = pushPolyClearOfTrack(map.landmarks.casinoSquare, track, 6.2);
  const fountain = map.landmarks.fountain;
  const hotelDeParis = pushPolyClearOfTrack(map.landmarks.hotelDeParis, track, 7.2);
  const cafeDeParis = pushPolyClearOfTrack(map.landmarks.cafeDeParis, track, 7.2);
  const creamStone = std('#efe5d0', { roughness: 0.72 }, 0.36);
  const ashlarMat = floodlit(new THREE.MeshStandardMaterial({
    map: makeAshlarStoneTex('#e4dac6', '#d8ccb4', '#b2a690', [0.30, 0.30]),
    roughness: 0.80,
  }), 0.42);
  const terraceArcadeMat = floodlit(new THREE.MeshStandardMaterial({
    map: makeTerraceArcadeTex('#e5dbc6', '#766d5e', '#c8bba3'),
    roughness: 0.78,
  }), 0.44);
  const slateRoof = std('#5c6976', { roughness: 0.56, metalness: 0.14 }, 0.26);
  const copperDome = std('#488977', { roughness: 0.42, metalness: 0.35 }, 0.35);
  const goldTrim = lampMat('#d7b159', '#ffe18a', 0.95, { roughness: 0.25, metalness: 0.55 });
  const granite = std('#d8d0c2', { roughness: 0.88 }, 0.25);

  const beauxTex = facadeWindowTex('#efe4cf', '#d7cbb4', '#314454', '#ffd895', '#ffefb8');
  const casinoFacadeMat = lampMat('#ffffff', '#ffffff', 0.95, {
    map: beauxTex.day,
    emissiveMap: beauxTex.emissive,
    roughness: 0.65,
  });

  // ── A. Place du Casino 平整石材广场台基、环道铺装与花园圆环 ──
  const sqStats = groundStats(casinoSquare, getGround);
  const casStats = groundStats(casino, getGround);
  const fStats = groundStats(fountain, getGround);
  const plazaY = 45.32;
  const sqBaseY = Math.min(sqStats.min, casStats.min) - 3.0;
  const sqBatch = meshBatch(g);
  sqBatch.add(ashlarMat, extrudeFootprint(casinoSquare, sqBaseY, (plazaY - 0.16) - sqBaseY));
  sqBatch.add(granite, extrudeFootprint(casinoSquare, plazaY - 0.16, 0.16, [], 0.10, 0.04));
  sqBatch.flush();

  const inlayMat = floodlit(new THREE.MeshStandardMaterial({
    color: '#efe7d6',
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }), 0.30);
  const darkPaveMat = floodlit(new THREE.MeshStandardMaterial({
    color: '#b8b1a3',
    roughness: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }), 0.22);
  const carpetMat = floodlit(std('#8b1c24', { roughness: 0.88 }, 0.24), 0.28);

  // ── B. Place du Casino 圆镜喷泉 (fY = plazaY 水平放置，杜绝斜坡穿模) ──
  const fY = plazaY;
  const fBatch = meshBatch(g);
  const fR = 4.65;
  const hedgeMat = floodlit(std('#2c5534', { roughness: 0.90 }, 0.16), 0.18);
  const floralMat = floodlit(std('#e9c2be', { roughness: 0.75 }, 0.32), 0.30);
  const mirrorChrome = lampMat('#e4ecf2', '#ffe9c4', 0.55, { roughness: 0.07, metalness: 0.92 });
  // 广场环形铺装纹样 & 喷泉外围矮树篱花坛圈（各层垂直分离，杜绝共面 Z-fighting）
  fBatch.add(inlayMat, new THREE.RingGeometry(5.1, 8.2, 36).rotateX(-Math.PI / 2).translate(fStats.cx, fY + 0.02, -fStats.cn));
  fBatch.add(darkPaveMat, new THREE.RingGeometry(8.2, 8.65, 36).rotateX(-Math.PI / 2).translate(fStats.cx, fY + 0.035, -fStats.cn));
  fBatch.add(creamStone, new THREE.CylinderGeometry(5.45, 5.65, 0.30, 32).translate(fStats.cx, fY + 0.15, -fStats.cn));
  fBatch.add(hedgeMat, new THREE.TorusGeometry(5.2, 0.28, 8, 32).rotateX(Math.PI / 2).translate(fStats.cx, fY + 0.40, -fStats.cn));
  for (let b = 0; b < 16; b++) {
    const ba = (b / 16) * TAU;
    fBatch.add(floralMat, new THREE.DodecahedronGeometry(0.24, 0).scale(1.0, 0.55, 1.0).translate(
      fStats.cx + Math.cos(ba) * 5.2,
      fY + 0.68,
      -fStats.cn + Math.sin(ba) * 5.2,
    ));
  }
  // 喷泉池底、外围池壁与独立高程水面圆盘（池底 0.34，水面 0.50，石缘 0.56，完全分离无共面闪烁）
  fBatch.add(ashlarMat, new THREE.CylinderGeometry(fR + 0.25, fR + 0.40, 0.34, 32).translate(fStats.cx, fY + 0.17, -fStats.cn));
  fBatch.add(ashlarMat, new THREE.CylinderGeometry(fR + 0.32, fR + 0.45, 0.56, 32, 1, true).translate(fStats.cx, fY + 0.28, -fStats.cn));
  fBatch.add(creamStone, new THREE.TorusGeometry(fR, 0.28, 10, 32).rotateX(Math.PI / 2).translate(fStats.cx, fY + 0.56, -fStats.cn));
  const poolWaterMat = lampMat('#267f9c', '#ffd996', 1.15, { roughness: 0.06, metalness: 0.52 });
  fBatch.add(poolWaterMat, new THREE.CircleGeometry(fR - 0.10, 36).rotateX(-Math.PI / 2).translate(fStats.cx, fY + 0.50, -fStats.cn));
  fBatch.add(goldTrim, new THREE.TorusGeometry(2.35, 0.06, 8, 28).rotateX(Math.PI / 2).translate(fStats.cx, fY + 0.53, -fStats.cn));
  // 天空之镜雕像底座与倾角镜面圆盘（静态雕塑居中，无穿模抽动水柱）
  fBatch.add(creamStone, new THREE.CylinderGeometry(0.75, 1.10, 0.85, 18).translate(fStats.cx, fY + 0.78, -fStats.cn));
  fBatch.add(mirrorChrome, new THREE.CylinderGeometry(1.75, 1.45, 0.22, 24).rotateX(0.32).rotateY(0.6).translate(fStats.cx, fY + 1.48, -fStats.cn));
  fBatch.flush();

  const rippleMat = lampMat('#d6f2ff', '#ffe2ad', 1.25, { transparent: true, opacity: 0.48, depthWrite: false });
  const fountainRipple = new THREE.Mesh(
    new THREE.RingGeometry(1.35, 1.85, 28).rotateX(-Math.PI / 2),
    rippleMat,
  );
  fountainRipple.position.set(fStats.cx, fY + 0.52, -fStats.cn);
  g.add(fountainRipple);

  // ── C. Casino de Monte-Carlo 大赌场主楼 + 对齐前立面的古典凯旋门廊与双绿铜穹顶钟塔 ──
  const casPlazaY = plazaY;
  const casBatch = meshBatch(g);
  const casBaseH = casPlazaY - (casStats.min - 2.8);
  casBatch.add(terraceArcadeMat, extrudeFootprint(casino, casStats.min - 2.8, casBaseH));

  const mainShell = splitCapsAndSides(extrudeFootprint(casino, casPlazaY, 13.8));
  casBatch.add(casinoFacadeMat, mainShell.side);
  casBatch.add(slateRoof, mainShell.cap);
  // 坡顶曼萨德屋面退台、奶油石檐口、女儿墙压顶与金饰线脚
  casBatch.add(slateRoof, extrudeFootprint(casino, casPlazaY + 13.8, 3.1));
  casBatch.add(creamStone, extrudeFootprint(casino, casPlazaY + 13.55, 0.48, [], 0.24, 0.04));
  casBatch.add(creamStone, extrudeFootprint(casino, casPlazaY + 16.85, 0.46, [], 0.18, 0.04));
  casBatch.add(goldTrim, extrudeFootprint(casino, casPlazaY + 14.04, 0.22, [], 0.14, 0.02));
  // 屋脊檐口女儿墙与转角矮墩
  for (let i = 0; i < casino.length; i += 2) {
    const [vx, vn] = casino[i];
    casBatch.box(creamStone, vx, casPlazaY + 17.35, -vn, 0.78, 0.72, 0.78);
  }
  const archGlow = lampMat('#2a3f52', '#ffe0a2', 1.35, { roughness: 0.25 });
  // 精确对齐 OSM 前立面边 cas[40]=(188.74,287.37) -> cas[41]=(201.07,303.75)
  const swMidX = 194.90, swMidN = 295.56;
  const facadeOutX = -0.7989, facadeOutZ = -0.6015;
  const faceYaw = Math.atan2(facadeOutX, facadeOutZ);

  // 中央 Belle Époque 采光天窗阁楼（Atrium Skylight Pavilion，轴向与主立面一致）
  const atrCenter = new THREE.Vector3(235, casPlazaY + 16.9, -313);
  const atrGrp = new THREE.Group();
  atrGrp.position.copy(atrCenter);
  atrGrp.rotation.y = faceYaw;
  const aBatch = meshBatch(atrGrp);
  aBatch.box(creamStone, 0, 1.5, 0, 18.0, 3.0, 26.0);
  aBatch.box(archGlow, 0, 1.6, 0, 18.2, 1.6, 22.0);
  aBatch.box(archGlow, 0, 1.6, 0, 14.0, 1.6, 26.2);
  aBatch.add(slateRoof, new THREE.CylinderGeometry(3.2, 11.8, 3.6, 4).rotateY(Math.PI * 0.25).scale(0.85, 1, 1.25).translate(0, 4.7, 0));
  aBatch.box(goldTrim, 0, 6.6, 0, 0.45, 0.45, 11.5);
  aBatch.flush();
  g.add(atrGrp);

  const casPortal = new THREE.Group();
  casPortal.position.set(swMidX, casPlazaY, -swMidN);
  casPortal.rotation.y = faceYaw;

  const pBatch = meshBatch(casPortal);
  const darkIron = std('#1d242b', { roughness: 0.42, metalness: 0.52 }, 0.22);
  const bronzeMat = lampMat('#4a3c28', '#c69a4a', 0.45, { roughness: 0.35, metalness: 0.65 });
  const canopyGlass = lampMat('#7299b0', '#ffdfb0', 0.78, { transparent: true, opacity: 0.64, roughness: 0.14, metalness: 0.25 });
  const lampGlobeMat = lampMat('#fff6e2', '#ffe2a6', 2.0, { roughness: 0.15 });

  // 入口前场铺装通道（止于喷泉外圈之前，避免与喷泉圆环重合）与红毯迎宾道
  pBatch.add(inlayMat, new THREE.PlaneGeometry(15.6, 20.0).rotateX(-Math.PI / 2).translate(0, 0.02, 18.5));
  pBatch.box(carpetMat, 0, 0.04, 10.6, 4.2, 0.05, 5.2);

  // 宏伟 4 级石灰岩迎宾大阶梯 + 两侧石雕栏板与门灯墩柱
  pBatch.box(ashlarMat, 0, 0.52, 2.5, 24.4, 1.24, 6.2);
  pBatch.box(creamStone, 0, 1.12, 3.0, 23.6, 0.22, 5.8);
  const stairSteps = [
    [5.85, 0.96, 17.6, 0.95],
    [6.65, 0.72, 18.2, 0.90],
    [7.45, 0.48, 18.8, 0.90],
    [8.25, 0.24, 19.4, 0.95],
  ];
  for (const [sz, sy, sw, sd] of stairSteps) {
    pBatch.box(creamStone, 0, sy * 0.5, sz, sw, sy, sd);
    pBatch.box(carpetMat, 0, sy + 0.025, sz, 4.2, 0.04, sd + 0.06);
  }
  // 阶梯两侧防撞护墙墩与古典球形路灯座
  for (const sx of [-9.4, 9.4]) {
    pBatch.box(creamStone, sx, 0.72, 6.9, 1.35, 1.44, 3.6);
    pBatch.box(creamStone, sx, 0.98, 8.8, 1.55, 1.96, 1.55);
    pBatch.box(goldTrim, sx, 1.98, 8.8, 1.65, 0.14, 1.65);
    pBatch.add(darkIron, new THREE.CylinderGeometry(0.08, 0.14, 2.0, 10).translate(sx, 3.05, 8.8));
    pBatch.add(lampGlobeMat, new THREE.SphereGeometry(0.42, 12, 10).translate(sx, 4.25, 8.8));
  }

  // 中央凯旋门主墙（实心奶油石墙面退后以突出门廊拱券与科林斯双柱进深）
  pBatch.box(creamStone, 0, 7.8, 1.3, 22.8, 14.4, 5.0);
  pBatch.box(slateRoof, 0, 16.4, 1.2, 24.0, 2.9, 5.4);
  pBatch.box(goldTrim, 0, 14.98, 4.05, 23.2, 0.38, 0.42);
  pBatch.box(creamStone, 0, 15.32, 4.18, 23.8, 0.36, 0.58);
  // 门廊主檐口细密齿饰块
  for (let dx = -10.8; dx <= 10.8; dx += 1.2) {
    pBatch.box(creamStone, dx, 14.72, 4.15, 0.45, 0.24, 0.34);
  }

  // 3 对（共 6 根）成对科林斯古典石柱廊 + 雕花底座 + 镀金柱头
  for (const cxCol of [-9.2, -6.5, -2.5, 2.5, 6.5, 9.2]) {
    pBatch.box(creamStone, cxCol, 1.62, 4.55, 1.18, 0.85, 1.18);
    pBatch.add(creamStone, new THREE.CylinderGeometry(0.35, 0.44, 10.9, 14).translate(cxCol, 7.50, 4.55));
    pBatch.box(goldTrim, cxCol, 13.05, 4.55, 1.02, 0.44, 1.02);
    pBatch.box(creamStone, cxCol, 13.42, 4.55, 1.22, 0.32, 1.22);
  }

  // 3 座深凹古典拱券入口门廊（青铜框格落地玻璃拱门 + 石拱心券 + 镀金拱心石）
  for (const ax of [-4.5, 0, 4.5]) {
    pBatch.box(archGlow, ax, 4.55, 3.88, 2.75, 5.8, 0.32);
    pBatch.add(archGlow, new THREE.CylinderGeometry(1.37, 1.37, 0.32, 16).rotateX(Math.PI / 2).translate(ax, 7.45, 3.88));
    // 青铜门梃与拱窗格
    pBatch.box(bronzeMat, ax, 4.4, 4.06, 0.14, 5.6, 0.12);
    pBatch.box(bronzeMat, ax, 5.65, 4.06, 2.75, 0.16, 0.12);
    pBatch.add(creamStone, new THREE.TorusGeometry(1.52, 0.22, 8, 18, Math.PI).translate(ax, 7.45, 4.02));
    pBatch.box(goldTrim, ax, 9.05, 4.16, 0.52, 0.62, 0.32);
    pBatch.box(goldTrim, ax, 7.45, 4.12, 3.25, 0.26, 0.32);
  }

  // 华丽 Belle Époque 铸铁与暖光磨砂玻璃大雨篷 Marquise（稳固落于阶梯石墩柱上）
  pBatch.box(darkIron, 0, 5.95, 6.25, 16.8, 0.34, 4.75);
  pBatch.box(goldTrim, 0, 5.95, 8.66, 16.9, 0.14, 0.10);
  pBatch.box(goldTrim, 0, 5.76, 6.25, 16.2, 0.08, 4.30);
  pBatch.add(canopyGlass, new THREE.BoxGeometry(16.0, 0.18, 4.15).translate(0, 6.18, 6.25));
  pBatch.add(canopyGlass, new THREE.BoxGeometry(13.8, 0.36, 2.95).translate(0, 6.38, 6.15));
  for (const mx of [-7.8, -2.7, 2.7, 7.8]) {
    pBatch.box(creamStone, mx, 1.38, 8.2, 0.65, 0.42, 0.65);
    pBatch.add(darkIron, new THREE.CylinderGeometry(0.11, 0.15, 4.35, 10).translate(mx, 3.72, 8.2));
    pBatch.box(goldTrim, mx, 5.72, 8.2, 0.36, 0.24, 0.36);
  }

  // 清晰庄重的古典金框黑底招牌：CASINO DE MONTE-CARLO
  pBatch.box(goldTrim, 0, 14.18, 4.34, 15.2, 1.12, 0.18);
  const casSign = sign('CASINO DE MONTE-CARLO', 14.8, 0.94, '#1b2634');
  casSign.position.set(0, 14.18, 4.46);
  casPortal.add(casSign);

  // 古典三角形山花（加厚斜坡挑檐 + 内凹山花墙 + 镀金太阳徽章 + 顶冠雕饰座）
  const pedOuter = new THREE.Shape([new THREE.Vector2(-11.4, 0), new THREE.Vector2(11.4, 0), new THREE.Vector2(0, 4.05)]);
  pBatch.add(creamStone, new THREE.ExtrudeGeometry(pedOuter, { depth: 1.35, bevelEnabled: false }).translate(0, 15.32, 3.5));
  pBatch.add(goldTrim, new THREE.CylinderGeometry(1.08, 1.08, 0.24, 20).rotateX(Math.PI / 2).translate(0, 17.05, 4.92));
  pBatch.box(goldTrim, 0, 19.75, 4.18, 1.05, 0.92, 0.85);
  pBatch.add(creamStone, new THREE.CylinderGeometry(0.28, 0.48, 1.2, 8).translate(0, 20.6, 4.18));

  // 曼萨德屋面老虎窗阵列（带三角山花挑檐）
  for (const dx of [-7.4, -2.5, 2.5, 7.4]) {
    pBatch.box(creamStone, dx, 16.3, 3.65, 1.55, 1.85, 1.45);
    pBatch.box(archGlow, dx, 16.25, 4.40, 0.96, 1.18, 0.14);
    pBatch.add(creamStone, new THREE.ConeGeometry(1.15, 0.8, 4).rotateY(Math.PI * 0.25).translate(dx, 17.55, 3.65));
  }

  // 标志性双肋绿铜穹顶钟塔亭阁（朱丽叶石栏阳台 + 发光时钟玫瑰窗 + 八角开窗鼓座 + 8 肋绿铜穹顶 + 灯笼塔刹）
  for (const side of [-1, 1]) {
    const tx = side * 14.2;
    pBatch.box(creamStone, tx, 10.0, 0.5, 8.6, 20.0, 8.6);
    // 塔身转角隅石壁柱
    for (const qx of [-3.95, 3.95]) {
      pBatch.box(ashlarMat, tx + qx, 10.0, 4.86, 0.95, 19.8, 0.36);
    }
    // 底层暖窗壁龛
    pBatch.box(archGlow, tx, 4.4, 4.82, 2.5, 4.4, 0.22);
    // 二层拱窗 + 凸出半圆石雕朱丽叶阳台与铸铁栏杆
    pBatch.box(archGlow, tx, 10.2, 4.82, 2.7, 4.6, 0.24);
    pBatch.add(creamStone, new THREE.CylinderGeometry(1.9, 1.6, 0.46, 14, 1, false, -Math.PI * 0.5, Math.PI).translate(tx, 7.65, 4.82));
    pBatch.add(darkIron, new THREE.CylinderGeometry(1.88, 1.88, 0.78, 14, 1, true, -Math.PI * 0.5, Math.PI).translate(tx, 8.25, 4.82));
    // 三层纪念性发光时钟玫瑰圆窗
    pBatch.add(goldTrim, new THREE.TorusGeometry(1.38, 0.18, 8, 22).translate(tx, 15.6, 4.88));
    pBatch.add(archGlow, new THREE.CylinderGeometry(1.26, 1.26, 0.22, 20).rotateX(Math.PI / 2).translate(tx, 15.6, 4.84));
    // 塔冠大檐口与镀金装饰带
    pBatch.box(goldTrim, tx, 19.55, 4.88, 9.0, 0.40, 0.44);
    pBatch.box(creamStone, tx, 19.95, 0.5, 9.3, 0.44, 9.3);
    // 八角开窗石鼓座 + 8 条镀金拱肋绿铜穹顶 + 开放小亭 + 金顶塔刹
    pBatch.add(creamStone, new THREE.CylinderGeometry(3.6, 3.9, 3.1, 8).translate(tx, 21.6, 0.5));
    pBatch.add(archGlow, new THREE.CylinderGeometry(3.66, 3.66, 1.55, 8).translate(tx, 21.6, 0.5));
    pBatch.add(copperDome, new THREE.SphereGeometry(3.78, 18, 12, 0, TAU, 0, Math.PI * 0.55).scale(1, 1.28, 1).translate(tx, 23.0, 0.5));
    for (let rb = 0; rb < 4; rb++) {
      pBatch.add(goldTrim, new THREE.TorusGeometry(3.80, 0.08, 6, 18, Math.PI).scale(1, 1.28, 1).rotateY((rb / 4) * Math.PI).translate(tx, 23.0, 0.5));
    }
    pBatch.add(creamStone, new THREE.CylinderGeometry(0.95, 1.05, 1.4, 8).translate(tx, 27.9, 0.5));
    pBatch.add(copperDome, new THREE.ConeGeometry(1.12, 1.35, 8).translate(tx, 29.2, 0.5));
    pBatch.add(goldTrim, new THREE.CylinderGeometry(0.10, 0.26, 2.2, 8).translate(tx, 30.4, 0.5));
  }
  pBatch.flush();
  g.add(casPortal);

  // 南翼蒙特卡洛歌剧院 (Salle Garnier) 临海半圆柱廊 + 带金肋绿铜穹顶
  const opX = 250.0, opN = 268.0;
  const opBaseY = Math.min(casStats.min - 2.8, getGround(opX + 9, -(opN - 6)) - 3.0);
  const opBaseH = Math.max(10.0, casPlazaY - opBaseY);
  casBatch.add(terraceArcadeMat, new THREE.CylinderGeometry(12.2, 12.6, opBaseH, 18).translate(opX, opBaseY + opBaseH * 0.5, -opN));
  casBatch.add(creamStone, new THREE.CylinderGeometry(11.2, 11.8, 14.5, 18).translate(opX, casPlazaY + 7.2, -opN));
  casBatch.add(archGlow, new THREE.CylinderGeometry(11.32, 11.32, 6.2, 18).translate(opX, casPlazaY + 7.8, -opN));
  for (let c = 0; c < 10; c++) {
    const a = (c / 10) * TAU;
    const cx = opX + Math.cos(a) * 11.95;
    const cz = -opN + Math.sin(a) * 11.95;
    casBatch.add(creamStone, new THREE.CylinderGeometry(0.32, 0.38, 13.8, 10).translate(cx, casPlazaY + 7.0, cz));
    casBatch.add(goldTrim, new THREE.BoxGeometry(0.8, 0.4, 0.8).translate(cx, casPlazaY + 14.0, cz));
  }
  casBatch.add(copperDome, new THREE.SphereGeometry(10.8, 20, 12, 0, TAU, 0, Math.PI * 0.52).scale(1, 0.86, 1).translate(opX, casPlazaY + 14.6, -opN));
  for (let rb = 0; rb < 4; rb++) {
    casBatch.add(goldTrim, new THREE.TorusGeometry(10.86, 0.11, 6, 20, Math.PI).scale(1, 0.86, 1).rotateY((rb / 4) * Math.PI).translate(opX, casPlazaY + 14.6, -opN));
  }
  casBatch.add(goldTrim, new THREE.TorusGeometry(11.2, 0.34, 8, 24).rotateX(Math.PI / 2).translate(opX, casPlazaY + 14.5, -opN));
  casBatch.add(creamStone, new THREE.CylinderGeometry(1.8, 2.0, 2.2, 10).translate(opX, casPlazaY + 24.4, -opN));
  casBatch.add(goldTrim, new THREE.ConeGeometry(1.9, 2.4, 10).translate(opX, casPlazaY + 26.6, -opN));
  casBatch.flush();

  camBuildings.push({ p: casino.flat(), h: casPlazaY + 26.5, m: 0 });

  // ── D. Hôtel de Paris Monte-Carlo（带窗酒店立面顺坡延伸至路面，无实心暗台基） ──
  const hStats = groundStats(hotelDeParis, getGround);
  const hBaseY = hStats.min - 2.8;
  const hTopY = Math.max(hStats.avg + 24.0, hStats.max + 15.0);
  const hBatch = meshBatch(g);
  const hShell = splitCapsAndSides(extrudeFootprint(hotelDeParis, hBaseY, hTopY - hBaseY));
  hBatch.add(casinoFacadeMat, hShell.side);
  hBatch.add(slateRoof, hShell.cap);
  hBatch.add(slateRoof, extrudeFootprint(hotelDeParis, hTopY, 3.2));
  // 面向 Place du Casino 的标志性拐角圆形穹顶塔楼（严密退入轮廓内部并落至路面）
  const rotundaH = hTopY + 2.5 - hBaseY;
  hBatch.add(creamStone, new THREE.CylinderGeometry(6.2, 6.6, rotundaH, 16).translate(154, hBaseY + rotundaH * 0.5, -274));
  hBatch.add(copperDome, new THREE.SphereGeometry(6.2, 16, 12, 0, TAU, 0, Math.PI * 0.55).scale(1, 1.15, 1).translate(154, hTopY + 2.5, -274));
  hBatch.flush();
  camBuildings.push({ p: hotelDeParis.flat(), h: hTopY + 6, m: 0 });

  // ── E. Café de Paris Monte-Carlo（落地拱窗立面顺接广场地面） ──
  const cStats = groundStats(cafeDeParis, getGround);
  const cBaseY = cStats.min - 2.5;
  const cMainY = cStats.max - 0.3;
  const cBatch = meshBatch(g);
  const cShell = splitCapsAndSides(extrudeFootprint(cafeDeParis, cBaseY, (cMainY + 9.6) - cBaseY));
  cBatch.add(casinoFacadeMat, cShell.side);
  cBatch.add(slateRoof, cShell.cap);
  cBatch.add(std('#215842', { roughness: 0.6 }, 0.45), new THREE.BoxGeometry(22, 0.75, 4.2).rotateY(Math.PI * 0.25).translate(178, cMainY + 3.8, -365));
  cBatch.flush();
  camBuildings.push({ p: cafeDeParis.flat(), h: cMainY + 11, m: 0 });

  // ── F. 广场外围弯曲海枣棕榈（严格退让中央入口视廊）与 Belle Époque 暖光球形路灯 ──
  const distToVistaAxis = (x, n) => distPointToSeg(x, n, swMidX, swMidN, fStats.cx, fStats.cn);
  const palmSpots = [
    [164, 344], [174, 340], [184, 332], [192, 323],
    [154, 315], [165, 300], [176, 290],
  ].filter(([px, pn]) =>
    containsPoly(casinoSquare, px, pn)
    && distToVistaAxis(px, pn) >= 7.2
    && distToPoly(px, pn, fountain) > 7.2
    && !containsPoly(casino, px, pn)
    && (!track || track.distTo(px, -pn, 1) >= 10.5)
  );
  if (palmSpots.length) {
    const trunkGeo = buildCurvedPalmTrunkGeo(6, 0.24, 0.13, 0.72);
    const crownGeo = buildPalmCrownGeo('date');
    const planterBatch = meshBatch(g);
    const soilMat = std('#3b3228', { roughness: 0.95 }, 0.12);
    const pTrunkMat = floodlit(std('#765a40', { roughness: 0.90 }, 0.20), 0.22);
    const pCrownMat = floodlit(std('#3c6f3e', { roughness: 0.78 }, 0.26), 0.26);
    const trunkIm = new THREE.InstancedMesh(trunkGeo, pTrunkMat, palmSpots.length);
    const crownIm = new THREE.InstancedMesh(crownGeo, pCrownMat, palmSpots.length);
    const m4 = new THREE.Matrix4();
    const qRot = new THREE.Quaternion();
    const vPos = new THREE.Vector3();
    const vScl = new THREE.Vector3();
    const pr = rng(7319);
    palmSpots.forEach(([px, pn], idx) => {
      planterBatch.add(creamStone, new THREE.CylinderGeometry(1.05, 1.15, 0.42, 14).translate(px, plazaY + 0.21, -pn));
      planterBatch.add(soilMat, new THREE.CylinderGeometry(0.86, 0.86, 0.44, 12).translate(px, plazaY + 0.21, -pn));
      const h = 7.4 + pr() * 2.2;
      const yaw = pr() * TAU;
      const lean = 0.75 + pr() * 0.35;
      vPos.set(px, plazaY + 0.36, -pn);
      qRot.setFromAxisAngle(UP, yaw);
      vScl.set(lean, h, lean);
      m4.compose(vPos, qRot, vScl);
      trunkIm.setMatrixAt(idx, m4);
      const topOff = new THREE.Vector3(0.72 * lean, h, 0).applyQuaternion(qRot);
      vPos.add(topOff);
      vScl.setScalar(1.05 + pr() * 0.22);
      m4.compose(vPos, qRot, vScl);
      crownIm.setMatrixAt(idx, m4);
    });
    planterBatch.flush();
    g.add(trunkIm, crownIm);
  }

  // 对称点缀喷泉与前场两侧的 6 盏 Belle Époque 铸铁暖光球灯
  const lampBatch = meshBatch(g);
  const lampSpots = [
    [155.0, 329.0], [174.5, 327.0], [159.5, 309.5],
    [176.5, 315.5], [186.5, 312.5], [178.0, 297.0],
  ].filter(([lx, ln]) =>
    containsPoly(casinoSquare, lx, ln)
    && (!track || track.distTo(lx, -ln, 1) >= 9.2)
  );
  for (const [lx, ln] of lampSpots) {
    lampBatch.add(creamStone, new THREE.CylinderGeometry(0.28, 0.36, 0.45, 10).translate(lx, plazaY + 0.22, -ln));
    lampBatch.add(darkIron, new THREE.CylinderGeometry(0.07, 0.11, 3.6, 8).translate(lx, plazaY + 2.2, -ln));
    lampBatch.add(lampGlobeMat, new THREE.SphereGeometry(0.32, 10, 8).translate(lx, plazaY + 4.15, -ln));
  }
  lampBatch.flush();

  scene.add(g);

  let fTime = 0;
  return {
    camBuildings,
    casinoCenter: [casStats.cx, casStats.cn, casPlazaY + 20],
    update(dt) {
      fTime += dt;
      const s = 1 + 0.025 * Math.sin(fTime * 1.4);
      fountainRipple.scale.set(s, 1, s);
    },
  };
}

// ───────────── 3. Fairmont Monte Carlo 7层阶梯海景大酒店 ─────────────

function buildFairmont(scene, track, map, getGround) {
  const { fairmont, fairmontCourtyards = [] } = map.landmarks;
  const g = new THREE.Group();
  g.name = 'monaco-fairmont';

  // 构建 T6 发卡弯与 Louis II 隧道避让检查：绝不遮挡下方 T6 或隧道北口
  const distToCorridor = (x, n) => (track?.distTo ? track.distTo(x, -n, 1) : Infinity);

  // 将北端直接跨过隧道北口顶部的尖角部分 (n > 407) 与主体建筑分开：
  // 主体 7 层海景建筑保持在隧道净空之上 (y >= 20.2 m > portalNorthY 9.62 + 6.7 m)，
  // 从而隧道北口 (y = 9.62..16.3 m) 与 T6 发卡弯完全敞开无阻。
  const fStats = groundStats(fairmont, getGround);
  const DECK_Y = 20.4; // 酒店海景悬挑基准平台底面，高于 Louis II 隧道拱顶 ~4 m

  const creamWall = std('#f3eee3', { roughness: 0.65 }, 0.38);
  const pierMat = std('#d5cfc3', { roughness: 0.78 }, 0.30);
  const balconyGlass = new THREE.MeshStandardMaterial({
    color: '#9fc0d4',
    transparent: true,
    opacity: 0.42,
    roughness: 0.12,
    metalness: 0.35,
  });
  const roomWinMat = lampMat('#2d4354', '#ffd899', 1.15, { roughness: 0.22, metalness: 0.45 });
  const roofPoolMat = lampMat('#1fa8c9', '#6ae6ff', 1.1, { roughness: 0.12, metalness: 0.25 });
  const ledStrip = lampMat('#fff1d4', '#ffd38c', 1.5, { roughness: 0.25 });

  const batch = meshBatch(g);

  // 以酒店轮廓落地，扣除中庭、海面和赛道走廊。临海悬挑部分保留独立支柱。
  const mainPoly = fairmont.map(([x, n]) => [x, Math.min(n, 416)]);
  const { minX, maxX, minN, maxN } = polyBounds(fairmont);
  const nearby = p => p.x >= minX - 15 && p.x <= maxX + 15 && -p.z >= minN - 15 && -p.z <= maxN + 15;
  const corridor = ribbonOutline(track.path, 11, track.pts.findIndex(nearby), track.pts.findLastIndex(nearby));
  const bases = clipping.difference(
    [closeRing(mainPoly), ...fairmontCourtyards.map(closeRing)],
    [closeRing(corridor)], [closeRing(map.seaPoly)],
  );
  const podium = std('#b9b1a3', { roughness: 0.92 }, 0.28);
  const footingY = Math.min(-2, fStats.min - 1);
  for (const [outline, ...holes] of bases) {
    batch.add(podium, extrudeFootprint(outline, footingY, DECK_Y - 0.6 - footingY, holes));
  }
  for (let x = minX + 6; x <= maxX - 6; x += 11) {
    for (let n = minN + 6; n <= maxN - 6; n += 11) {
      if (!containsPoly(mainPoly, x, n) || !containsPoly(map.seaPoly, x, n)) continue;
      if (fairmontCourtyards.some(cy => containsPoly(cy, x, n))) continue;
      if (distToCorridor(x, n) < 12.8) continue;
      const gy = getGround(x, -n);
      if (gy < DECK_Y - 0.5) {
        const h = DECK_Y - (gy - 2.2);
        batch.box(pierMat, x, gy - 2.2 + h * 0.5, -n, 3.2, h, 3.2);
      }
    }
  }

  // 2) 标志性海景悬空平台板（避让最北端隧道洞口外侧，跨于隧道与海滨之上）
  const roofPoly = fairmont.map(([x, n]) => [x, Math.min(n, 408)]);
  batch.add(pierMat, extrudeFootprint(mainPoly, DECK_Y - 0.8, 0.9, fairmontCourtyards));

  // 3) 7 层米白阶梯海景客房体量（每层高 3.1 m：y = 20.5 .. 42.2 m，层叠露台+暗色玻璃窗带）
  const FLOORS = 7;
  const FLOOR_H = 3.1;
  for (let f = 0; f < FLOORS; f++) {
    const y0 = DECK_Y + 0.1 + f * FLOOR_H;
    // 随楼层向北略退，塑造阶梯层叠感
    const maxNorth = 414 - f * 2.2;
    const floorPoly = fairmont.map(([x, n]) => [x, Math.min(n, maxNorth)]);
    // 落地窗核心层
    batch.add(roomWinMat, extrudeFootprint(floorPoly, y0 + 0.25, FLOOR_H - 0.65, fairmontCourtyards));
    // 每层挑出米白阳台中板与护栏边带
    batch.add(creamWall, extrudeFootprint(floorPoly, y0, 0.34, fairmontCourtyards, 0.35, 0.04));
    batch.add(balconyGlass, extrudeFootprint(floorPoly, y0 + 0.34, 0.85, fairmontCourtyards, 0.32, 0.03));
  }

  // 4) 屋顶露台、标志性屋顶恒温泳池与夜间灯带
  const roofY = DECK_Y + 0.1 + FLOORS * FLOOR_H; // ~42.2 m
  batch.add(creamWall, extrudeFootprint(roofPoly, roofY, 0.55, fairmontCourtyards, 0.25, 0.04));
  // 屋顶泳池设于东海景露台 (x ≈ 380, n ≈ 315)
  batch.box(creamWall, 378, roofY + 0.65, -315, 22, 0.45, 36);
  batch.box(roofPoolMat, 378, roofY + 0.90, -315, 14, 0.15, 26);
  batch.box(ledStrip, 378, roofY + 0.60, -315, 22.4, 0.18, 36.4);

  // 海滨立面夜间垂直暖光装饰条（选位于远离洞口的东侧立面节点）
  for (const [x, n] of [[409.5, 398], [407.0, 366], [397.5, 326], [382.0, 280], [351.0, 236]]) {
    batch.box(ledStrip, x, DECK_Y + 11.0, -n, 0.35, 21.0, 0.35);
  }

  batch.flush();
  scene.add(g);

  return {
    camBuildings: [
      { p: mainPoly.flat(), h: roofY + 1.5, m: DECK_Y - 1.0 },
    ],
    fairmontCenter: [fStats.cx, fStats.cn, roofY + 8],
    fairmontRoofY: roofY,
  };
}

// ───────────── 4. 泳池弯水上中心 (Stade Nautique Rainier III) ─────────────

function buildPiscine(scene, map, getGround) {
  const { piscineComplex, piscinePool } = map.landmarks;
  const g = new THREE.Group();
  g.name = 'monaco-piscine';

  const cStats = groundStats(piscineComplex, getGround);
  const deckY = Math.max(cStats.max, 2.35) + 0.35;
  const poolCenter = polyCentroid(piscinePool);

  // 池面主方向（~50 m 长轴）
  const p0 = piscinePool[0], p1 = piscinePool[1];
  const dx = p1[0] - p0[0], dn = p1[1] - p0[1];
  const poolLen = Math.hypot(dx, dn);
  const poolYaw = Math.atan2(dx, -dn); // 沿池长方向向量在 Three.js (x, -n) 的偏航角

  const stoneDeck = std('#e6dfd2', { roughness: 0.78 }, 0.35);
  const poolRim = std('#f7f4ec', { roughness: 0.45 }, 0.40);
  const poolWater = lampMat('#1fb3d8', '#6ae6ff', 1.25, { roughness: 0.10, metalness: 0.25 });
  const laneWhite = std('#ffffff', { roughness: 0.4 }, 0.55);
  const laneRed = std('#d83232', { roughness: 0.4 }, 0.55);
  const pavilionMat = std('#283440', { roughness: 0.5 }, 0.35);

  const batch = meshBatch(g);
  // 石砌泳池平台（带真实泳池镂空）
  const baseBot = cStats.min - 1.6;
  batch.add(stoneDeck, extrudeFootprint(piscineComplex, baseBot, deckY - baseBot, [piscinePool]));
  // 泳池底池壁与清澈海水面
  batch.add(poolRim, capPoly(piscinePool, deckY - 0.85));
  batch.add(poolWater, capPoly(piscinePool, deckY - 0.14));
  batch.flush();

  // 泳池内部局部坐标系摆放 8 道泳道分道线、1m/3m/5m/10m 跳水塔台与遮阳伞
  const localGrp = new THREE.Group();
  localGrp.position.set(poolCenter[0], deckY, -poolCenter[1]);
  localGrp.rotation.y = poolYaw;
  const lBatch = meshBatch(localGrp);

  const poolW = 21.0;
  for (let lane = -3; lane <= 3; lane++) {
    const lx = lane * 2.5;
    lBatch.box(laneWhite, lx, -0.09, 0, 0.12, 0.08, poolLen - 2.2);
    lBatch.box(laneRed, lx, -0.08, (poolLen - 4) * 0.42, 0.14, 0.09, 4.5);
    lBatch.box(laneRed, lx, -0.08, -(poolLen - 4) * 0.42, 0.14, 0.09, 4.5);
  }

  // 跳水塔台 (1m / 3m / 5m / 10m 悬挑跳板台，位于泳池南端)
  const towerZ = -poolLen * 0.5 - 2.8;
  lBatch.box(poolRim, 0, 4.8, towerZ, 3.2, 9.6, 2.6);
  for (const [h, w, reach, offX] of [
    [1.0, 1.2, 2.0, -2.1],
    [3.0, 1.2, 2.2, 2.1],
    [5.0, 2.2, 2.8, -0.8],
    [9.4, 2.6, 3.2, 0.2],
  ]) {
    lBatch.box(poolRim, offX, h, towerZ + reach * 0.5, w, 0.24, reach);
  }

  // 北侧更衣看台亭与池畔遮阳伞
  lBatch.box(pavilionMat, 0, 1.8, poolLen * 0.5 + 5.5, 16.0, 3.6, 5.2);
  lBatch.box(poolRim, 0, 3.7, poolLen * 0.5 + 5.2, 17.2, 0.28, 6.2);
  for (let u = -2; u <= 2; u++) {
    const uz = u * 8.5;
    lBatch.add(std('#e65b3d', { roughness: 0.6 }, 0.4), new THREE.ConeGeometry(1.7, 0.85, 8).translate(-12.2, 2.6, uz));
    lBatch.add(std('#7a828a', {}, 0.2), new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6).translate(-12.2, 1.3, uz));
  }
  lBatch.flush();
  g.add(localGrp);

  scene.add(g);
  return {
    camBuildings: [{ p: piscineComplex.flat(), h: deckY + 4, m: 0 }],
    piscineCenter: [cStats.cx, cStats.cn, deckY + 6],
  };
}

// ───────────── 5. 圣德沃特教堂 (Chapelle Sainte-Dévote) ─────────────

function buildChapel(scene, map, getGround) {
  const poly = map.landmarks.chapelSainteDevote;
  const stats = groundStats(poly, getGround);
  const g = new THREE.Group();
  g.name = 'monaco-chapel-sainte-devote';

  const plazaY = stats.gCenter + 0.35;
  const stone = floodlit(std('#efe4cf', { roughness: 0.70 }), 0.65);
  const trim = floodlit(std('#d9cbb1', { roughness: 0.78 }), 0.45);
  const ashlarSkirt = floodlit(new THREE.MeshStandardMaterial({
    map: makeAshlarStoneTex('#e2d7c2', '#d3c5ab', '#a89c86', [0.32, 0.32]),
    roughness: 0.80,
  }), 0.44);
  const roof = std('#9a4d39', { roughness: 0.72 }, 0.32);
  const oakDoor = std('#4d3322', { roughness: 0.75 }, 0.20);
  const bronze = std('#4c4134', { roughness: 0.42, metalness: 0.55 }, 0.25);
  const gold = lampMat('#d9b359', '#ffe18f', 1.25, { roughness: 0.25, metalness: 0.5 });
  const roseGlow = lampMat('#33475c', '#ffd78b', 1.65, { roughness: 0.2 });

  // 按教堂真方位角朝东南面向 T1 峡谷对齐，贴合自身建筑轮廓向下延展浅石砌基础与入口石阶
  const [cx, cn] = polyCentroid(poly);
  const ch = new THREE.Group();
  ch.position.set(cx, plazaY, -cn);
  ch.rotation.y = Math.atan2(0.787, 0.617);
  const cBatch = meshBatch(ch);

  const naveW = 12.6, naveL = 22.8, wallH = 7.8;
  // 紧贴教堂轮廓的明亮石砌坡地基础（无门前凸出巨型灰块）
  cBatch.box(ashlarSkirt, 0, -2.75, 0, naveW + 0.3, 5.5, naveL + 0.3);
  cBatch.add(ashlarSkirt, new THREE.CylinderGeometry(4.75, 4.9, 5.5, 16).translate(0, -2.75, -naveL * 0.5 - 1.4));
  // 主殿石墙体、底脚勒脚与高窗立柱
  cBatch.box(stone, 0, wallH * 0.5, 0, naveW, wallH, naveL);
  cBatch.box(trim, 0, 0.45, 0, naveW + 0.5, 0.9, naveL + 0.5);
  cBatch.box(trim, 0, wallH + 0.2, 0, naveW + 0.7, 0.45, naveL + 0.7);
  for (const sx of [-1, 1]) {
    for (const wz of [-7.5, -2.5, 2.5, 7.5]) {
      cBatch.box(trim, sx * (naveW * 0.5 + 0.15), wallH * 0.5, wz, 0.42, wallH, 0.75);
      cBatch.box(roseGlow, sx * (naveW * 0.5 + 0.08), 4.6, wz + 2.4 * (wz < 7 ? 1 : -1), 0.18, 3.0, 1.35);
      cBatch.add(roseGlow, new THREE.CylinderGeometry(0.68, 0.68, 0.18, 12).rotateZ(Math.PI * 0.5).translate(sx * (naveW * 0.5 + 0.08), 6.1, wz + 2.4 * (wz < 7 ? 1 : -1)));
    }
  }
  // 真实人字坡陶瓷瓦屋顶（Gable Roof Prism）+ 山花脊瓦
  const roofShape = new THREE.Shape([
    new THREE.Vector2(-(naveW * 0.5 + 0.65), 0),
    new THREE.Vector2(naveW * 0.5 + 0.65, 0),
    new THREE.Vector2(0, 3.45),
  ]);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: naveL + 0.9, bevelEnabled: false });
  roofGeo.translate(0, wallH + 0.35, -(naveL + 0.9) * 0.5);
  cBatch.add(roof, roofGeo);
  cBatch.box(trim, 0, wallH + 3.82, 0, 0.45, 0.28, naveL + 1.0);

  // 西北半圆圣坛（Apse）与圆锥屋顶
  cBatch.add(stone, new THREE.CylinderGeometry(4.6, 4.7, wallH - 0.5, 16).translate(0, (wallH - 0.5) * 0.5, -naveL * 0.5 - 1.4));
  cBatch.add(roof, new THREE.ConeGeometry(5.1, 3.0, 16).translate(0, wallH + 1.0, -naveL * 0.5 - 1.4));

  // 东南新古典正立面（+Z 朝向 T1）：紧致门廊平台与 6 级下坡石阶 + 4 壁柱、三角山花、拱门与玫瑰圆窗
  const zFront = naveL * 0.5;
  cBatch.box(trim, 0, -0.1, zFront + 1.2, 6.8, 0.48, 2.4);
  for (let st = 0; st < 6; st++) {
    const sy = -0.35 - st * 0.28;
    const sz = zFront + 2.4 + st * 0.48;
    cBatch.box(ashlarSkirt, 0, sy, sz, 6.4 - st * 0.15, 0.56, 0.54);
  }
  for (const px of [-5.2, -2.1, 2.1, 5.2]) {
    cBatch.box(trim, px, wallH * 0.5, zFront + 0.24, 0.72, wallH, 0.48);
    cBatch.box(gold, px, wallH - 0.2, zFront + 0.28, 0.85, 0.36, 0.55);
  }
  const facPed = new THREE.Shape([new THREE.Vector2(-6.6, 0), new THREE.Vector2(6.6, 0), new THREE.Vector2(0, 3.55)]);
  cBatch.add(stone, new THREE.ExtrudeGeometry(facPed, { depth: 0.7, bevelEnabled: false }).translate(0, wallH + 0.35, zFront - 0.1));
  cBatch.box(gold, 0, wallH + 4.85, zFront + 0.25, 0.22, 1.85, 0.22);
  cBatch.box(gold, 0, wallH + 5.25, zFront + 0.25, 1.05, 0.22, 0.22);
  // 主拱门 + 玫瑰窗棂 + 两侧壁龛
  cBatch.box(oakDoor, 0, 2.0, zFront + 0.14, 2.5, 3.2, 0.28);
  cBatch.add(oakDoor, new THREE.CylinderGeometry(1.25, 1.25, 0.28, 14).rotateX(Math.PI * 0.5).translate(0, 3.6, zFront + 0.14));
  cBatch.box(trim, 0, 4.95, zFront + 0.22, 2.9, 0.30, 0.36);
  cBatch.add(trim, new THREE.TorusGeometry(1.38, 0.22, 8, 20).translate(0, 6.8, zFront + 0.24));
  cBatch.add(roseGlow, new THREE.CylinderGeometry(1.25, 1.25, 0.18, 18).rotateX(Math.PI * 0.5).translate(0, 6.8, zFront + 0.18));
  for (let sp = 0; sp < 4; sp++) {
    cBatch.add(trim, new THREE.BoxGeometry(0.11, 2.5, 0.10).rotateZ((sp / 4) * Math.PI).translate(0, 6.8, zFront + 0.28));
  }
  for (const nx of [-3.65, 3.65]) {
    cBatch.box(roseGlow, nx, 3.2, zFront + 0.12, 1.15, 2.4, 0.20);
  }

  // 东北肩侧方形钟楼（贴合教堂侧翼，含石砌基础、角柱、镂空钟室拱窗、悬吊铜钟与尖塔）
  const twX = 5.4, twZ = -6.2, twW = 4.3, twH = 14.5;
  cBatch.box(ashlarSkirt, twX, -2.75, twZ, twW + 0.25, 5.5, twW + 0.25);
  cBatch.box(stone, twX, twH * 0.5, twZ, twW, twH, twW);
  cBatch.box(trim, twX, 8.4, twZ, twW + 0.45, 0.38, twW + 0.45);
  cBatch.box(trim, twX, twH + 0.2, twZ, twW + 0.65, 0.44, twW + 0.65);
  for (const [bx, bz, rot] of [[0, twW * 0.5 + 0.08, 0], [0, -twW * 0.5 - 0.08, 0], [twW * 0.5 + 0.08, 0, Math.PI * 0.5], [-twW * 0.5 - 0.08, 0, Math.PI * 0.5]]) {
    cBatch.box(roseGlow, twX + bx, 11.4, twZ + bz, rot ? 0.18 : 1.75, 2.9, rot ? 1.75 : 0.18);
  }
  cBatch.add(bronze, new THREE.CylinderGeometry(0.35, 0.62, 0.85, 10).translate(twX, 11.6, twZ));
  cBatch.add(roof, new THREE.ConeGeometry(3.25, 4.8, 4).rotateY(Math.PI / 4).translate(twX, twH + 2.7, twZ));
  cBatch.box(gold, twX, twH + 5.75, twZ, 0.18, 1.5, 0.18);
  cBatch.box(gold, twX, twH + 6.1, twZ, 0.85, 0.18, 0.18);

  cBatch.flush();
  g.add(ch);

  scene.add(g);
  return {
    camBuildings: [{ p: poly.flat(), h: plazaY + 20.5, m: 0 }],
    chapelCenter: [cx, cn, plazaY + 10],
  };
}

// ───────────── 6. 摩纳哥亲王宫、游艇俱乐部、La Rascasse 与 Grimaldi Forum ─────────────

function buildPalaisAndWaterfront(scene, map, getGround) {
  const g = new THREE.Group();
  g.name = 'monaco-palais-waterfront';
  const camBuildings = [];

  // ── A. Palais Princier (Le Rocher 山顶亲王宫城堡：雕砌灰岩堡垒城墙、扶壁与文艺复兴宫殿) ──
  const pal = map.landmarks.palaisPrincier;
  const palStats = groundStats(pal, getGround);
  const palPlazaY = Math.max(palStats.gCenter + 1.5, palStats.max - 1.8);
  const bastion = floodlit(new THREE.MeshStandardMaterial({
    map: makeAshlarStoneTex('#e0d6c2', '#d2c5ac', '#a69a84', [0.30, 0.30]),
    roughness: 0.80,
  }), 0.44);
  const palaceStone = floodlit(std('#e7dbc5', { roughness: 0.68 }), 0.56);
  const palTex = facadeWindowTex('#ead9ba', '#d2be9d', '#2b3b4a', '#ffd489', '#ffebb5');
  const palaceFacadeMat = lampMat('#ffffff', '#ffffff', 0.92, {
    map: palTex.day,
    emissiveMap: palTex.emissive,
    roughness: 0.66,
  });
  const tileRoof = std('#a84b36', { roughness: 0.72 }, 0.28);
  const slateTrim = std('#4d5863', { roughness: 0.65 }, 0.22);
  const palGold = lampMat('#d8b45c', '#ffe28e', 0.95, { roughness: 0.28, metalness: 0.5 });
  const warmGlow = lampMat('#2d3a46', '#ffda94', 1.25, { roughness: 0.25 });
  const flagRed = std('#ce1126', { roughness: 0.65, side: THREE.DoubleSide }, 0.38);
  const flagWhite = std('#f7f7f7', { roughness: 0.65, side: THREE.DoubleSide }, 0.40);

  const pBatch = meshBatch(g);
  // 重型浅色雕砌灰岩堡垒石基、束腰线与峭壁阶梯扶壁
  pBatch.add(bastion, extrudeFootprint(pal, palStats.min - 4.5, palPlazaY - (palStats.min - 4.5)));
  pBatch.add(palaceStone, extrudeFootprint(pal, palPlazaY - 0.6, 0.65, [], 0.35, 0.04));
  for (let i = 0; i < pal.length; i += 2) {
    const [bx, bn] = pal[i];
    const gWall = getGround(bx, -bn);
    if (gWall < palPlazaY - 6.0) {
      const hBut = palPlazaY - (gWall - 2.0);
      pBatch.box(bastion, bx, gWall - 2.0 + hBut * 0.5, -bn, 2.6, hBut, 2.6);
      pBatch.box(palaceStone, bx, palPlazaY - 0.8, -bn, 2.9, 0.55, 2.9);
    }
  }

  // 文艺复兴主城堡长翼立面与坡屋面基底
  const palShell = splitCapsAndSides(extrudeFootprint(pal, palPlazaY, 10.8));
  pBatch.add(palaceFacadeMat, palShell.side);
  pBatch.add(bastion, palShell.cap);
  pBatch.add(palaceStone, extrudeFootprint(pal, palPlazaY + 10.65, 0.55, [], 0.24, 0.04));

  // 城堡外廓锯齿女墙垛口与崖顶角楼哨塔 (Échauguettes)
  for (let i = 0; i < pal.length; i++) {
    const a = pal[i], b = pal[(i + 1) % pal.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.floor(len / 5.2));
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps;
      const mx = THREE.MathUtils.lerp(a[0], b[0], f);
      const mn = THREE.MathUtils.lerp(a[1], b[1], f);
      pBatch.box(palaceStone, mx, palPlazaY + 11.7, -mn, 1.85, 1.2, 1.85);
    }
  }
  for (const [bx, bn] of [[-375, -572], [-438, -536], [-480, -558]]) {
    pBatch.add(bastion, new THREE.CylinderGeometry(3.2, 2.2, 8.0, 12).translate(bx, palPlazaY + 7.0, -bn));
    pBatch.add(palaceStone, new THREE.CylinderGeometry(3.3, 3.3, 3.2, 12).translate(bx, palPlazaY + 12.2, -bn));
    pBatch.add(tileRoof, new THREE.ConeGeometry(3.7, 3.8, 12).translate(bx, palPlazaY + 15.7, -bn));
  }

  // 主体四翼斜坡红瓦屋面 + 内嵌 Cour d'Honneur 荣誉庭院 + 屋顶烟囱
  const palGrp = new THREE.Group();
  palGrp.position.set(palStats.cx, palPlazaY + 10.8, -palStats.cn);
  palGrp.rotation.y = -0.78;
  const pgBatch = meshBatch(palGrp);
  // 东、北、南、西四翼红瓦斜坡屋顶（中央留出荣誉庭院天井）
  for (const [rx, rz, rw, rl] of [[0, -23, 56, 13], [0, 22, 54, 12], [-23, 0, 13, 46], [23, 0, 13, 46]]) {
    pgBatch.box(palaceStone, rx, 1.0, rz, rw, 2.0, rl);
    pgBatch.add(tileRoof, new THREE.CylinderGeometry(Math.min(rw, rl) * 0.25, Math.max(rw, rl) * 0.58, 3.8, 4).rotateY(Math.PI * 0.25).scale(rw / Math.max(rw, rl), 1, rl / Math.max(rw, rl)).translate(rx, 3.9, rz));
    pgBatch.box(palaceStone, rx + rw * 0.22, 5.2, rz, 1.5, 2.4, 1.5);
  }
  // 1) Tour Sainte-Marie 东崖方形主城堡瞭望塔 + 摩纳哥红白国旗
  pgBatch.box(palaceStone, 24, 9.2, -16, 10.8, 18.4, 10.8);
  pgBatch.box(bastion, 24, 18.8, -16, 11.6, 1.1, 11.6);
  for (const [mx, mz] of [[-4.4, -4.4], [0, -4.4], [4.4, -4.4], [-4.4, 4.4], [0, 4.4], [4.4, 4.4], [-4.4, 0], [4.4, 0]]) {
    pgBatch.box(palaceStone, 24 + mx, 20.1, -16 + mz, 2.2, 1.5, 2.2);
  }
  pgBatch.box(warmGlow, 24, 14.5, -21.5, 2.4, 3.8, 0.25);
  pgBatch.box(warmGlow, 29.5, 14.5, -16, 0.25, 3.8, 2.4);
  // 摩纳哥红白国旗旗杆
  pgBatch.add(palGold, new THREE.CylinderGeometry(0.14, 0.20, 11.5, 8).translate(24, 24.5, -16));
  pgBatch.box(flagRed, 26.8, 29.4, -16, 5.4, 1.6, 0.08);
  pgBatch.box(flagWhite, 26.8, 27.8, -16, 5.4, 1.6, 0.08);

  // 2) Tour de l'Horloge 中央钟楼（深色金字钟盘 + 钟亭尖顶）
  pgBatch.box(palaceStone, -10, 8.2, -22, 8.6, 16.4, 8.6);
  pgBatch.add(slateTrim, new THREE.CylinderGeometry(1.75, 1.75, 0.28, 18).rotateX(Math.PI * 0.5).translate(-10, 12.8, -26.4));
  pgBatch.add(palGold, new THREE.TorusGeometry(1.78, 0.14, 6, 18).translate(-10, 12.8, -26.5));
  pgBatch.box(warmGlow, -10, 15.2, -26.35, 2.4, 2.8, 0.2);
  pgBatch.add(tileRoof, new THREE.ConeGeometry(6.6, 5.4, 4).rotateY(Math.PI * 0.25).translate(-10, 19.1, -22));
  pgBatch.box(palGold, -10, 22.3, -22, 0.35, 1.6, 0.35);

  // 3) Tour de l'Orillon 西翼堡垒塔楼
  pgBatch.box(palaceStone, -24, 6.8, 12, 9.6, 13.6, 9.6);
  pgBatch.add(tileRoof, new THREE.ConeGeometry(7.2, 4.2, 4).rotateY(Math.PI * 0.25).translate(-24, 15.7, 12));

  pgBatch.flush();
  g.add(palGrp);
  pBatch.flush();
  camBuildings.push({ p: pal.flat(), h: palPlazaY + 24, m: 0 });

  // ── B. Yacht Club de Monaco (诺曼·福斯特流线型帆船甲板造型，齐平 Quai Louis II 码头) ──
  const yc = map.landmarks.yachtClub;
  const ycStats = groundStats(yc, getGround);
  const ycBaseY = 1.6;
  const ycDeckY = Math.min(ycStats.max, ycStats.min + 1.2);
  const ycWhite = std('#f7f9fb', { roughness: 0.30, metalness: 0.12 }, 0.42);
  const ycGlass = lampMat('#264257', '#ffe2ac', 1.1, { roughness: 0.12, metalness: 0.55 });
  const ycDeckLed = lampMat('#fff5e0', '#ffd89a', 1.4, { roughness: 0.25 });

  const yBatch = meshBatch(g);
  yBatch.add(bastion, extrudeFootprint(yc, ycBaseY, ycDeckY - ycBaseY));
  // 4 层阶梯白色甲板与玻璃幕墙（齐平码头低台，无厚重高混凝土块）
  for (let lv = 0; lv < 4; lv++) {
    const y0 = ycDeckY + lv * 3.8;
    const pad = Math.max(0, 0.25 - lv * 0.08);
    yBatch.add(ycWhite, extrudeFootprint(yc, y0, 0.46, [], pad, 0.04));
    yBatch.add(ycGlass, extrudeFootprint(yc, y0 + 0.46, 3.30, []));
    yBatch.add(ycDeckLed, extrudeFootprint(yc, y0 + 0.20, 0.12, [], pad + 0.05, 0.02));
  }
  const ycRoofY = ycDeckY + 4 * 3.8;
  yBatch.add(ycWhite, extrudeFootprint(yc, ycRoofY, 0.52, [], 0.32, 0.04));
  // 屋面双流线白色帆船桅杆与斜拉索
  const ycStay = std('#d4dde6', { metalness: 0.55, roughness: 0.32 }, 0.25);
  for (const frac of [0.34, 0.66]) {
    const mx = THREE.MathUtils.lerp(130, 260, frac);
    const mn = THREE.MathUtils.lerp(88, 124, frac);
    yBatch.beam(ycWhite, new THREE.Vector3(mx, ycRoofY + 0.5, -mn), new THREE.Vector3(mx - 3.5, ycRoofY + 18.5, -(mn - 1.5)), 0.19);
    yBatch.beam(ycWhite, new THREE.Vector3(mx - 2.0, ycRoofY + 12.0, -(mn - 1.0) - 4.0), new THREE.Vector3(mx - 2.0, ycRoofY + 12.0, -(mn - 1.0) + 4.0), 0.08);
    yBatch.beam(ycStay, new THREE.Vector3(mx - 3.5, ycRoofY + 18.5, -(mn - 1.5)), new THREE.Vector3(mx + 12, ycRoofY + 0.5, -(mn + 3)), 0.045);
  }
  yBatch.flush();
  camBuildings.push({ p: yc.flat(), h: ycRoofY + 2, m: 0 });

  // ── C. La Rascasse 红白海滨露台酒吧 (T17 弯内侧) ──
  if (map.landmarks.rascasse) {
    const [rx, rn] = map.landmarks.rascasse;
    const ry = getGround(rx, -rn);
    const rGroup = new THREE.Group();
    rGroup.position.set(rx, ry, -rn);
    rGroup.rotation.y = 0.28;
    const rBatch = meshBatch(rGroup);
    const rRed = floodlit(std('#c8232c', { roughness: 0.48 }), 0.55);
    const rWhite = std('#f7f2e8', { roughness: 0.60 }, 0.38);
    const rDeck = std('#8c6745', { roughness: 0.80 }, 0.28);
    const rGlow = lampMat('#ffe8c4', '#ffc86e', 1.45, { roughness: 0.28 });

    rBatch.box(bastion, 0, -0.7, 0, 11.4, 1.5, 7.6);
    rBatch.box(rDeck, 0, 0.14, 0, 11.2, 0.22, 7.4);
    rBatch.box(rWhite, 0, 2.0, -0.6, 8.6, 3.5, 4.6);
    rBatch.box(rGlow, 0, 1.8, 1.75, 7.8, 2.6, 0.15);
    // 标志性红白露台雨篷与二层 VIP 露台
    rBatch.box(rRed, 0, 3.85, 0.5, 10.8, 0.55, 6.8);
    rBatch.box(rWhite, 0, 4.55, 0.5, 10.6, 0.85, 6.6);
    rBatch.box(rRed, 0, 6.45, -0.4, 6.8, 0.42, 4.4);
    rBatch.flush();
    const rSign = sign('LA RASCASSE', 6.4, 0.72, '#b81d25');
    rSign.position.set(0, 4.0, 3.94);
    rGroup.add(rSign);
    g.add(rGroup);
  }

  // ── D. Grimaldi Forum 文化会议中心 (Larvotto 海滨全玻璃幕墙与水平遮阳格栅) ──
  if (map.landmarks.grimaldiForum?.length >= 3) {
    const gf = map.landmarks.grimaldiForum;
    const gfStats = groundStats(gf, getGround);
    const gfBaseY = gfStats.min - 1.5;
    const gfTopY = Math.max(gfStats.max + 11.5, gfBaseY + 14.0);
    const gfBatch = meshBatch(g);
    gfBatch.add(ycGlass, extrudeFootprint(gf, gfBaseY, gfTopY - gfBaseY));
    gfBatch.add(ycWhite, extrudeFootprint(gf, gfBaseY + 4.5, 0.45, [], 0.35, 0.04));
    gfBatch.add(ycWhite, extrudeFootprint(gf, gfBaseY + 9.0, 0.45, [], 0.35, 0.04));
    gfBatch.add(ycWhite, extrudeFootprint(gf, gfTopY, 1.3, [], 0.9, 0.08));
    gfBatch.flush();
    camBuildings.push({ p: gf.flat(), h: gfTopY + 2.0, m: 0 });
  }

  scene.add(g);
  return {
    camBuildings,
    palaisCenter: [palStats.cx, palStats.cn, palPlazaY + 18],
    palaisRoofY: palPlazaY + 18,
  };
}

// ───────────── 主导出函数 ─────────────

export function buildMonacoLandmarks(scene, track, map, groundArg = terrainGroundAt) {
  const getGround = typeof groundArg === 'function' ? groundArg : terrainGroundAt;

  const yachts = buildYachts(scene, map, getGround);
  const casino = buildCasinoDistrict(scene, track, map, getGround);
  const fairmont = buildFairmont(scene, track, map, getGround);
  const piscine = buildPiscine(scene, map, getGround);
  const chapel = buildChapel(scene, map, getGround);
  const palais = buildPalaisAndWaterfront(scene, map, getGround);

  const tun = map.landmarks.tunnel || {};
  const tunPortalN = tun.portalNorth || [388.15, 429.61];
  const tunPortalNY = tun.portalNorthY ?? 9.62;

  const landmarks = [
    {
      name: '蒙特卡洛大赌场',
      nameEn: 'Casino de Monte-Carlo',
      at: casino.casinoCenter,
      targetY: casino.casinoCenter[2] - 8,
      view: [-155, 78, 125],
    },
    {
      name: 'Fairmont 发卡弯',
      nameEn: 'Fairmont Hairpin',
      at: [338, 426, 36],
      targetY: 24,
      view: [-95, 58, -110],
    },
    {
      name: 'Louis II 海滨隧道',
      nameEn: 'Tunnel Louis II',
      at: [tunPortalN[0], tunPortalN[1], tunPortalNY + 16],
      targetY: tunPortalNY + 2,
      view: [95, 36, -125],
    },
    {
      name: 'Port Hercule 港湾游艇',
      nameEn: 'Port Hercule Yachts',
      at: [-45, -185, 16],
      targetY: 2,
      view: [185, 88, 195],
    },
    {
      name: '泳池弯水上中心',
      nameEn: 'Stade Nautique Rainier III',
      at: piscine.piscineCenter,
      targetY: 3,
      view: [110, 56, 82],
    },
    {
      name: '圣德沃特教堂',
      nameEn: 'Chapelle Sainte-Dévote',
      at: chapel.chapelCenter,
      targetY: chapel.chapelCenter[2] - 4,
      view: [85, 48, 95],
    },
    {
      name: '摩纳哥亲王宫',
      nameEn: 'Palais Princier',
      at: palais.palaisCenter,
      targetY: palais.palaisRoofY - 8,
      view: [155, 72, -135],
    },
  ];

  const camBuildings = [
    ...casino.camBuildings,
    ...fairmont.camBuildings,
    ...piscine.camBuildings,
    ...chapel.camBuildings,
    ...palais.camBuildings,
  ];

  return {
    camBuildings,
    landmarks,
    yachtCount: yachts.count,
    update(dt, camera) {
      yachts.update(dt, camera);
      casino.update(dt);
    },
  };
}
