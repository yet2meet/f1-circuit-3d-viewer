import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { floodlit, lampMat, std } from './util.js';
import { createZoneBillboardTexture } from './sponsors.js';

function normGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function safeMerge(list) {
  if (!list.length) return null;
  return mergeGeometries(list.map(normGeo), false);
}

const NIGHT_CIRCUITS = new Set(['sg', 'lv', 'ae']);

/**
 * 10 条 F1 赛道专属地标/弯角赞助商大牌配置
 * 每个条目:
 *   key       赞助商标识（传入 createZoneBillboardTexture）
 *   subtitle  可选副标题文字
 *   turn      对应官方弯道编号（优先用 turns 坐标定位）
 *   frac      无弯道匹配时的归一化赛道进度 [0..1)
 *   offset    沿赛道前后微调（米，负值 = 刹车入弯区）
 *   side      'out' 弯外侧 / 'in' 弯内侧 / 'left' / 'right' / 'auto'
 *   w, h      物理牌面尺寸（米）；贴图按 w/h 1:1 等比生成
 *   legH      底部离地净高（米）
 *   monolith  true = 拉斯维加斯/夜间立柱式 LED 发光 monolith
 */
const CIRCUIT_ZONE_SPECS = {
  sh: [
    // Main straight / Skybridge approach
    { key: 'heineken', subtitle: 'CHINESE GRAND PRIX', frac: 0.03, side: 'auto', w: 18, h: 4.5, legH: 3.2 },
    { key: 'lenovo', subtitle: 'SHANGHAI 2026', frac: 0.94, side: 'auto', w: 16, h: 4.0, legH: 3.0 },
    // Turn 1-2 Snail Corner
    { key: 'aramco', subtitle: 'TURN 1 · SNAIL', turn: 1, offset: -18, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'heineken', subtitle: 'SNAIL CORNER', turn: 2, offset: 12, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    // Turn 14 Hairpin (end of 1.2 km back straight)
    { key: 'pirelli', subtitle: 'TURN 14 · BRAKING ZONE', turn: 14, offset: -45, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'tagheuer', subtitle: 'OFFICIAL TIMEKEEPER', turn: 14, offset: 10, side: 'out', w: 14, h: 3.6, legH: 2.8 },
  ],
  mc: [
    // Port Hercule / Piscine (T12-T16)
    { key: 'tagheuer', subtitle: 'PORT HERCULE', turn: 12, side: 'out', w: 14, h: 3.5, legH: 2.6 },
    { key: 'louisvuitton', subtitle: 'PISCINE CHICANE', turn: 14, side: 'out', w: 13, h: 3.4, legH: 2.6 },
    { key: 'moet', subtitle: 'MONACO HARBOUR', turn: 16, side: 'out', w: 13, h: 3.4, legH: 2.6 },
    // Casino Square (T3-T4)
    { key: 'louisvuitton', subtitle: 'CASINO SQUARE', turn: 3, side: 'out', w: 13, h: 3.4, legH: 2.6 },
    { key: 'moet', subtitle: 'GRAND PRIX DE MONACO', turn: 4, side: 'out', w: 12, h: 3.2, legH: 2.6 },
    // Tunnel Exit / Nouvelle Chicane (T10)
    { key: 'aramco', subtitle: 'NOUVELLE CHICANE', turn: 10, offset: -16, side: 'out', w: 14, h: 3.5, legH: 2.6 },
    { key: 'heineken', subtitle: 'TUNNEL EXIT', turn: 10, offset: 18, side: 'out', w: 12, h: 3.2, legH: 2.6 },
  ],
  lv: [
    // Sphere Zone (T5-T9) — glowing monoliths
    { key: 'tmobile', subtitle: 'T-MOBILE ZONE AT SPHERE', turn: 6, side: 'out', w: 16, h: 4.5, legH: 3.2, monolith: true },
    { key: 'heinekensilver', subtitle: 'SPHERE ZONE · LVGP', turn: 8, side: 'out', w: 15, h: 4.2, legH: 3.2, monolith: true },
    { key: 'tmobile', subtitle: 'LIVE AT THE SPHERE', turn: 9, side: 'out', w: 14, h: 4.0, legH: 3.0, monolith: true },
    // Las Vegas Strip (T12-T14) — glowing Strip-side LED boards
    { key: 'amex', subtitle: 'LAS VEGAS STRIP', turn: 12, side: 'out', w: 16, h: 4.2, legH: 3.2, monolith: true },
    { key: 'crypto', subtitle: 'THE STRIP · NIGHT RACE', turn: 13, side: 'out', w: 16, h: 4.2, legH: 3.2, monolith: true },
    { key: 'heinekensilver', subtitle: 'LAS VEGAS GRAND PRIX', turn: 14, offset: -35, side: 'out', w: 16, h: 4.2, legH: 3.2, monolith: true },
  ],
  sg: [
    // Main/Pit Straight & T1
    { key: 'singaporeair', subtitle: 'SINGAPORE NIGHT RACE', turn: 1, offset: -30, side: 'out', w: 16, h: 4.0, legH: 3.0, monolith: true },
    { key: 'heinekensilver', subtitle: 'MARINA BAY · T1', turn: 1, offset: 18, side: 'out', w: 14, h: 3.6, legH: 2.8, monolith: true },
    // Bayfront / Esplanade (T14-T17)
    { key: 'qatar', subtitle: 'BAYFRONT SECTOR', turn: 14, side: 'out', w: 15, h: 3.8, legH: 3.0, monolith: true },
    { key: 'crypto', subtitle: 'ESPLANADE DRIVE', turn: 16, side: 'out', w: 15, h: 3.8, legH: 3.0, monolith: true },
  ],
  jp: [
    // Crossover / Main Straight
    { key: 'honda', subtitle: 'JAPANESE GRAND PRIX', frac: 0.04, side: 'auto', w: 17, h: 4.2, legH: 3.0 },
    { key: 'lenovo', subtitle: 'SUZUKA CIRCUIT', frac: 0.92, side: 'auto', w: 15, h: 3.8, legH: 2.8 },
    // S-Curves (T3-T6) & 130R (T15)
    { key: 'pirelli', subtitle: 'S-CURVES', turn: 3, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    { key: 'aramco', subtitle: 'S-CURVES · SECTOR 1', turn: 5, side: 'out', w: 14, h: 3.6, legH: 2.8 },
    { key: 'pirelli', subtitle: '130R', turn: 15, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'aramco', subtitle: 'SUZUKA · 130R', turn: 15, offset: -40, side: 'out', w: 14, h: 3.6, legH: 2.8 },
  ],
  gb: [
    // Hamilton Straight & Abbey (T1)
    { key: 'qatar', subtitle: 'HAMILTON STRAIGHT', frac: 0.02, side: 'auto', w: 18, h: 4.4, legH: 3.2 },
    { key: 'santander', subtitle: 'ABBEY · TURN 1', turn: 1, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    // Maggotts-Becketts & Hangar Straight (T11-T15)
    { key: 'aramco', subtitle: 'MAGGOTTS · BECKETTS', turn: 11, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'aws', subtitle: 'HANGAR STRAIGHT', turn: 14, offset: -35, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    { key: 'lenovo', subtitle: 'STOWE CORNER', turn: 15, side: 'out', w: 16, h: 4.0, legH: 2.8 },
  ],
  it: [
    // Rettifilo Chicane (T1-T2) & Main Straight
    { key: 'pirelli', subtitle: 'TEMPLE OF SPEED', frac: 0.03, side: 'auto', w: 18, h: 4.4, legH: 3.2 },
    { key: 'msc', subtitle: 'VARIANTE DEL RETTIFILO', turn: 1, offset: -28, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'pirelli', subtitle: 'MONZA CHICANE', turn: 2, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    // Ascari & Curva Alboreto (T11)
    { key: 'santander', subtitle: 'VARIANTE ASCARI', turn: 9, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    { key: 'aramco', subtitle: 'CURVA ALBORETO', turn: 11, side: 'out', w: 16, h: 4.0, legH: 2.8 },
  ],
  au: [
    // Main Straight & T1
    { key: 'louisvuitton', subtitle: 'AUSTRALIAN GRAND PRIX', frac: 0.03, side: 'auto', w: 18, h: 4.4, legH: 3.2 },
    { key: 'qatar', subtitle: 'ALBERT PARK · T1', turn: 1, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    // Turn 3-4 & Lakeside Straight (T9-T10)
    { key: 'amex', subtitle: 'TURN 3 · BRAKING ZONE', turn: 3, offset: -20, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    { key: 'pirelli', subtitle: 'LAKESIDE STRAIGHT', turn: 9, side: 'out', w: 16, h: 4.0, legH: 2.8 },
    { key: 'amex', subtitle: 'MELBOURNE · T10', turn: 10, side: 'out', w: 14, h: 3.6, legH: 2.8 },
  ],
  at: [
    // Turn 1 (Niki Lauda) & Turn 3 Uphill
    { key: 'redbull', subtitle: 'NIKI LAUDA KURVE', turn: 1, offset: -18, side: 'out', w: 16, h: 4.0, legH: 3.0 },
    { key: 'bwt', subtitle: 'RED BULL RING', turn: 2, side: 'out', w: 15, h: 3.8, legH: 2.8 },
    { key: 'msc', subtitle: 'TURN 3 · UPHILL', turn: 3, offset: -24, side: 'out', w: 16, h: 4.0, legH: 3.0 },
    { key: 'redbull', subtitle: 'SPIELBERG 2026', turn: 3, offset: 18, side: 'out', w: 14, h: 3.6, legH: 2.8 },
  ],
  ae: [
    // Marina / W Hotel Sector & Main Straight
    { key: 'etihad', subtitle: 'ABU DHABI GRAND PRIX', frac: 0.03, side: 'auto', w: 18, h: 4.4, legH: 3.2, monolith: true },
    { key: 'aramco', subtitle: 'YAS MARINA HARBOUR', frac: 0.72, side: 'out', w: 16, h: 4.0, legH: 3.0, monolith: true },
    { key: 'crypto', subtitle: 'W HOTEL SECTOR', frac: 0.80, side: 'out', w: 15, h: 3.8, legH: 3.0, monolith: true },
    { key: 'etihad', subtitle: 'YAS MARINA 2026', frac: 0.93, side: 'auto', w: 16, h: 4.0, legH: 3.0, monolith: true },
  ],
};

function nearStand(x, z, stands, pad = 5.5) {
  if (!stands || !stands.length) return false;
  for (const s of stands) {
    if (s.parts && s.parts.length) {
      for (const pt of s.parts) {
        if (!pt.front || !pt.f) continue;
        const fx = pt.f.x, fz = pt.f.z;
        const rx = -fz, rz = fx;
        const cx = pt.front.x - fx * (pt.D * 0.5);
        const cz = pt.front.z - fz * (pt.D * 0.5);
        const dx = x - cx, dz = z - cz;
        const u = Math.abs(dx * rx + dz * rz);
        const v = Math.abs(dx * fx + dz * fz);
        if (u <= pt.L * 0.5 + pad && v <= pt.D * 0.5 + pad) return true;
      }
    } else if (s.center && s.f && s.L && s.D) {
      const fx = s.f.x, fz = s.f.z;
      const rx = -fz, rz = fx;
      const dx = x - s.center.x, dz = z - s.center.z;
      const u = Math.abs(dx * rx + dz * rz);
      const v = Math.abs(dx * fx + dz * fz);
      if (u <= s.L * 0.5 + pad && v <= s.D * 0.5 + pad) return true;
    } else if (s.center && s.radius) {
      if (Math.hypot(x - s.center.x, z - s.center.z) <= s.radius + pad) return true;
    }
  }
  return false;
}

function resolveZoneIndex(track, turns, spec) {
  const N = track.N;
  const ds = track.total / N;
  let base = -1;

  if (spec.turn != null && Array.isArray(turns) && turns.length) {
    const match = turns.find((entry) => entry && entry[0] === spec.turn);
    if (match) {
      const [, tx, tn] = match;
      base = track.nearest(tx, -tn);
    }
  }

  if (base < 0) {
    const frac = spec.frac ?? 0.05;
    base = ((Math.round(frac * N) % N) + N) % N;
  }

  if (spec.offset) {
    const steps = Math.round(spec.offset / ds);
    base = ((base + steps) % N + N) % N;
  }
  return base;
}

/**
 * 构建分站专属地标与弯角赞助商大牌（1:1 比例校准贴图 + 双立柱钢桁架 + 夜间自发光）
 */
export function buildCircuitZoneAds(
  scene,
  track,
  stands = [],
  { circuitId = 'sh', groundAt = null, turns = [] } = {}
) {
  const cid = circuitId || track.circuitId || 'sh';
  const specs = CIRCUIT_ZONE_SPECS[cid] || CIRCUIT_ZONE_SPECS.sh;
  const isNight = NIGHT_CIRCUITS.has(cid);

  const group = new THREE.Group();
  group.name = `circuit-zone-ads-${cid}`;

  const steelMat = std('#6a737d', { roughness: 0.42, metalness: 0.68 }, 0.25);
  const frameMat = std('#151921', { roughness: 0.68, metalness: 0.42 }, 0.16);
  const plinthMat = std('#8c9198', { roughness: 0.9, metalness: 0.05 }, 0.18);
  const washLampMat = lampMat('#dce8f5', '#fff8e6', isNight ? 2.6 : 1.3);

  const steelGeos = [];
  const frameGeos = [];
  const plinthGeos = [];
  const lampGeos = [];
  const matCache = new Map();
  const placedPositions = [];

  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const mat4 = new THREE.Matrix4();

  const getBoardMat = (key, aspect, subtitle, monolith) => {
    const cacheKey = `${cid}:${key}:${aspect.toFixed(2)}:${subtitle || ''}:${monolith ? 1 : 0}`;
    if (matCache.has(cacheKey)) return matCache.get(cacheKey);
    const tex = createZoneBillboardTexture(key, cid, aspect, subtitle || '');
    const emi = isNight ? (monolith ? 1.12 : 0.85) : 0.22;
    const mat = floodlit(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: '#ffffff',
        emissiveIntensity: emi,
        roughness: isNight ? 0.28 : 0.42,
        metalness: 0.08,
      }),
      isNight ? 0.95 : 0.82
    );
    matCache.set(cacheKey, mat);
    return mat;
  };

  let count = 0;
  const wallGap = track.wallGap ?? 3;

  const tryPlace = (k, side, spec) => {
    if (track.pts[k].y > 1.5 || track.skipScenery?.(k)) return null;
    if ((side > 0) === track.pitLeft && track.pitZone(k)) return null;

    const gw = side > 0 ? track.gwL[k] : track.gwR[k];
    const lat = track.widthAt(k) + gw + wallGap + 3.2 + (spec.extraOut || 0);
    const px = track.pts[k].x + track.nor[k].x * side * lat;
    const pz = track.pts[k].z + track.nor[k].z * side * lat;

    if (nearStand(px, pz, stands, 5.5)) return null;
    if (placedPositions.some(([ox, oz]) => Math.hypot(px - ox, pz - oz) < Math.max(16, spec.w + 4))) return null;

    const py = groundAt ? groundAt(px, pz) : track.pts[k].y;
    const yaw = Math.atan2(-track.nor[k].x * side, -track.nor[k].z * side);
    return { x: px, y: py, z: pz, yaw };
  };

  for (const spec of specs) {
    const k = resolveZoneIndex(track, turns, spec);
    if (track.pts[k].y > 1.5 || track.skipScenery?.(k)) continue;

    let preferredSide = 1;
    if (spec.side === 'right') preferredSide = -1;
    else if (spec.side === 'left') preferredSide = 1;
    else if (spec.side === 'out') preferredSide = -(Math.sign(track.curv[k]) || 1);
    else if (spec.side === 'in') preferredSide = Math.sign(track.curv[k]) || 1;
    else preferredSide = track.pitLeft ? -1 : 1;

    const placement = tryPlace(k, preferredSide, spec) || tryPlace(k, -preferredSide, spec);
    if (!placement) continue;

    placedPositions.push([placement.x, placement.z]);
    const w = spec.w || 16;
    const h = spec.h || 4;
    const legH = spec.legH || 2.8;
    const boardCenterY = legH + h * 0.5;
    const legX = w * 0.34;
    const depth = spec.monolith ? 0.52 : 0.36;

    q.setFromAxisAngle(up, placement.yaw);
    mat4.compose(p.set(placement.x, placement.y, placement.z), q, one);

    // 混凝土基础墩 + 双立柱钢桁架
    for (const sx of [-legX, legX]) {
      plinthGeos.push(new THREE.BoxGeometry(1.15, 0.55, 1.35).translate(sx, 0.275, 0).applyMatrix4(mat4));
      steelGeos.push(new THREE.BoxGeometry(0.28, legH + h * 0.85, 0.28).translate(sx, (legH + h * 0.85) * 0.5, -0.18).applyMatrix4(mat4));
      steelGeos.push(new THREE.BoxGeometry(0.24, legH + h * 0.85, 0.24).translate(sx, (legH + h * 0.85) * 0.5, 0.18).applyMatrix4(mat4));
      // 水平联系撑
      steelGeos.push(new THREE.BoxGeometry(0.22, 0.16, 0.58).translate(sx, legH * 0.52, 0).applyMatrix4(mat4));
    }
    // 顶部与底部横向背桁架
    steelGeos.push(new THREE.BoxGeometry(w * 0.92, 0.22, 0.44).translate(0, legH - 0.12, 0).applyMatrix4(mat4));
    steelGeos.push(new THREE.BoxGeometry(w * 0.92, 0.22, 0.44).translate(0, legH + h + 0.12, 0).applyMatrix4(mat4));

    // 黑色超薄外框背板
    frameGeos.push(new THREE.BoxGeometry(w + 0.36, h + 0.32, depth).translate(0, boardCenterY, 0).applyMatrix4(mat4));

    // 夜间或 monolith 顶部灯条
    if (isNight || spec.monolith) {
      lampGeos.push(new THREE.BoxGeometry(w - 0.6, 0.1, 0.18).translate(0, legH + h + 0.24, depth * 0.5 + 0.08).applyMatrix4(mat4));
      lampGeos.push(new THREE.BoxGeometry(w - 0.6, 0.1, 0.18).translate(0, legH + h + 0.24, -depth * 0.5 - 0.08).applyMatrix4(mat4));
    }

    // 正反面 1:1 比例贴图广告面
    const mat = getBoardMat(spec.key, w / h, spec.subtitle, spec.monolith);
    const frontGeo = new THREE.PlaneGeometry(w, h)
      .translate(0, boardCenterY, depth * 0.5 + 0.025)
      .applyMatrix4(mat4);
    const backGeo = new THREE.PlaneGeometry(w, h)
      .rotateY(Math.PI)
      .translate(0, boardCenterY, -depth * 0.5 - 0.025)
      .applyMatrix4(mat4);

    const frontMesh = new THREE.Mesh(frontGeo, mat);
    const backMesh = new THREE.Mesh(backGeo, mat);
    group.add(frontMesh, backMesh);
    count++;
  }

  if (plinthGeos.length) {
    const plinthMesh = new THREE.Mesh(safeMerge(plinthGeos), plinthMat);
    plinthMesh.receiveShadow = true;
    group.add(plinthMesh);
  }
  if (steelGeos.length) {
    const steelMesh = new THREE.Mesh(safeMerge(steelGeos), steelMat);
    steelMesh.castShadow = true;
    steelMesh.receiveShadow = true;
    group.add(steelMesh);
  }
  if (frameGeos.length) {
    const frameMesh = new THREE.Mesh(safeMerge(frameGeos), frameMat);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    group.add(frameMesh);
  }
  if (lampGeos.length) {
    group.add(new THREE.Mesh(safeMerge(lampGeos), washLampMat));
  }

  if (count > 0) scene.add(group);
  return { count, group };
}
