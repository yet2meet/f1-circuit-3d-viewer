import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, floodlit, lampMat, std } from './util.js';
import { asGround } from './osm.js';
import {
  CIRCUIT_BRANDING,
  createGantryTexture,
  createGroundPaintTexture,
  createLedBoardTexture,
} from './sponsors.js';
import { humanGeometries, HUMAN_SKIN_TONES } from './humans.js';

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

function digiFlagTexture(bgColor, dotColor, label = '') {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = bgColor;
    c.fillRect(0, 0, w, h);
    c.fillStyle = dotColor;
    if (label) {
      c.font = '900 58px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, w / 2, h / 2 + 2);
    } else {
      for (let gx = 16; gx <= 112; gx += 24) {
        for (let gy = 16; gy <= 112; gy += 24) {
          c.beginPath();
          c.arc(gx, gy, 7, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    // 细微 LED 像素格
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 1);
  });
}

function brakingBoardTexture(dist) {
  return canvasTex(256, 192, (c, w, h) => {
    c.fillStyle = '#f6f7f9';
    c.fillRect(0, 0, w, h);
    // 顶部官方红条 + F1 标记
    c.fillStyle = '#e10600';
    c.fillRect(0, 0, w, 34);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 18px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText('F1 BRAKING ZONE', 14, 18);
    c.textAlign = 'right';
    c.fillText('M', w - 14, 18);
    // 黑框
    c.strokeStyle = '#111827';
    c.lineWidth = 8;
    c.strokeRect(4, 4, w - 8, h - 8);
    // 大号粗体距离数字
    c.fillStyle = '#0f172a';
    c.font = '900 112px "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(dist), w / 2, h / 2 + 18);
  });
}

function drsBoardTexture() {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#00a651';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, 14);
    c.fillRect(0, h - 14, w, 14);
    c.font = 'italic 900 72px "Arial Black", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('DRS', w / 2, h / 2 + 3);
  });
}

function timingTowerTexture(circuitId) {
  const brand = CIRCUIT_BRANDING[circuitId] || CIRCUIT_BRANDING.sh;
  const rows = [
    ['1', 'NOR', '#ff8000', '1:31.2'],
    ['2', 'VER', '#3671c6', '+0.4'],
    ['3', 'LEC', '#e8002d', '+0.9'],
    ['4', 'RUS', '#27f4d2', '+1.5'],
    ['5', 'HAM', '#e8002d', '+2.1'],
    ['6', 'PIA', '#ff8000', '+2.6'],
    ['7', 'ANT', '#27f4d2', '+3.4'],
    ['8', 'ALO', '#229971', '+4.2'],
    ['9', 'LIN', '#6692ff', '+5.1'],
    ['10', 'ALB', '#64c4ff', '+5.8'],
  ];
  return canvasTex(256, 768, (c, w, h) => {
    c.fillStyle = '#0a0d12';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e10600';
    c.fillRect(0, 0, w, 92);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 44px "Arial Black", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('F1', w / 2, 34);
    c.font = '700 20px "Segoe UI", system-ui, sans-serif';
    c.fillText(brand.city, w / 2, 70);

    const rh = (h - 106) / 10;
    rows.forEach(([pos, code, col, gap], i) => {
      const y = 98 + i * rh;
      c.fillStyle = i % 2 ? '#11161f' : '#161d29';
      c.fillRect(10, y, w - 20, rh - 5);
      c.fillStyle = col;
      c.fillRect(14, y + 6, 8, rh - 17);
      c.fillStyle = i === 0 ? '#fbbf24' : '#e5e7eb';
      c.font = '700 24px ui-monospace, monospace';
      c.textAlign = 'right';
      c.fillText(pos, 52, y + (rh - 5) / 2);
      c.fillStyle = '#ffffff';
      c.font = '800 26px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'left';
      c.fillText(code, 64, y + (rh - 5) / 2);
      c.fillStyle = i === 0 ? '#a855f7' : '#9ca3af';
      c.font = '600 18px ui-monospace, monospace';
      c.textAlign = 'right';
      c.fillText(gap, w - 18, y + (rh - 5) / 2);
    });
  });
}

function isBlocked(track, k) {
  return track.pts[k].y > 1.2 || Boolean(track.skipScenery?.(k));
}

/**
 * 寻找最长的若干条直线段（用于 DRS 激活区与龙门架布置）
 */
function findStraights(track, minLen = 140) {
  const N = track.N;
  const ds = track.total / N;
  const isStraight = (i) => Math.abs(track.curv[i]) < 0.0024;
  const segs = [];
  let start = 0;
  while (start < N && isStraight(start)) start++;
  for (let k = start; k < start + N; k++) {
    if (!isStraight(k % N)) continue;
    let e = k;
    while (isStraight((e + 1) % N) && e - k < N) e++;
    const len = (e - k) * ds;
    if (len >= minLen) {
      segs.push({ a: k % N, b: e % N, mid: Math.floor((k + e) / 2) % N, len, span: e - k });
    }
    k = e;
  }
  return segs.sort((x, y) => y.len - x.len);
}

/**
 * 全赛道通用赛道侧设施：
 *   1. FIA 电子旗语灯板（绿灯常态 / 周期性黄灯・SC・蓝旗闪烁）
 *   2. 5–6 座跨赛道钢桁架龙门架广告桥（正面/背面真实 F1 赞助商横幅 + 底部灯条）
 *   3. 滚动数字 LED 广告板（主直道与重刹区）
 *   4. DRS 激活区绿白指示牌 + 白色虚线激活线
 *   5. 宽缓冲区地面喷绘 Logo
 *   6. 裁判岗亭（Marshall Posts）与电视转播摇臂摄像塔（TV Cranes）
 *   7. F1 竖向 14m LED 实时排名计时塔
 *   8. 升级版 150 / 100 / 50 m F1 刹车距离牌
 */
export function buildTrackside(scene, track, { skipBrakingBoards = false, groundAt = null, circuitId = 'sh', circuitName = 'F1', stands = [] } = {}) {
  const cid = circuitId || track.circuitId || 'sh';
  const brand = CIRCUIT_BRANDING[cid] || CIRCUIT_BRANDING.sh;
  const group = new THREE.Group();
  group.name = 'trackside-furniture';

  /** 判断 (x, z) 是否落入任意看台占地外扩 pad 米范围内，避免计时塔、裁判亭、摇臂塔和 LED 板穿模 */
  const nearStand = (x, z, pad = 6) => {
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
  };

  const steel = std('#6d747d', { roughness: 0.42, metalness: 0.65 }, 0.25);
  const dark = std('#181c22', { roughness: 0.72, metalness: 0.35 }, 0.14);
  const orangeMat = floodlit(new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.55 }), 0.65);
  const whiteMat = floodlit(new THREE.MeshStandardMaterial({ color: '#f4f6f8', roughness: 0.6 }), 0.7);
  const lampStripMat = lampMat('#e8eef5', '#fff8e8', 2.2);
  const redTallyMat = new THREE.MeshStandardMaterial({ color: '#ff2222', emissive: '#ff1111', emissiveIntensity: 1.8, roughness: 0.3 });

  const N = track.N;
  const ds = track.total / N;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);

  // ── 1. FIA 电子旗语灯板（沿赛道约每 210 m 设一座） ──
  const flagInterval = Math.max(8, Math.round(210 / ds));
  const flagPanels = [];
  const postGeos = [];
  const greenFaces = [];
  const postBaseGeo = new THREE.BoxGeometry(0.11, 2.6, 0.11).translate(0, 1.3, 0);
  const headBaseGeo = new THREE.BoxGeometry(1.26, 0.86, 0.16).translate(0, 2.75, 0);
  const faceBaseGeo = new THREE.PlaneGeometry(1.12, 0.72).translate(0, 2.75, 0.085);

  for (let k = 10, idx = 0; k < N - 10; k += flagInterval, idx++) {
    if (isBlocked(track, k)) continue;
    const preferred = idx % 2 === 0 ? 1 : -1;
    let side = preferred;
    if ((side > 0) === track.pitLeft && track.pitZone(k)) side = -preferred;
    if ((side > 0) === track.pitLeft && track.pitZone(k)) continue;

    const gw = side > 0 ? track.gwL[k] : track.gwR[k];
    const lat = track.widthAt(k) + gw + 3.1;
    const px = track.pts[k].x + track.nor[k].x * side * lat;
    const pz = track.pts[k].z + track.nor[k].z * side * lat;
    if (nearStand(px, pz, 6)) {
      const altSide = -side;
      if ((altSide > 0) === track.pitLeft && track.pitZone(k)) continue;
      const altGw = altSide > 0 ? track.gwL[k] : track.gwR[k];
      const altLat = track.widthAt(k) + altGw + 3.1;
      const ax = track.pts[k].x + track.nor[k].x * altSide * altLat;
      const az = track.pts[k].z + track.nor[k].z * altSide * altLat;
      if (nearStand(ax, az, 6)) continue;
      const ay = groundAt ? groundAt(ax, az) : track.pts[k].y;
      const aYaw = Math.atan2(track.tan[k].x, track.tan[k].z) + Math.PI;
      q.setFromAxisAngle(up, aYaw);
      m.compose(p.set(ax, ay, az), q, one);
      postGeos.push(postBaseGeo.clone().applyMatrix4(m));
      postGeos.push(headBaseGeo.clone().applyMatrix4(m));
      greenFaces.push(faceBaseGeo.clone().applyMatrix4(m));
      flagPanels.push({ x: ax, y: ay, z: az, yaw: aYaw });
      continue;
    }
    const py = groundAt ? groundAt(px, pz) : track.pts[k].y;
    const yaw = Math.atan2(track.tan[k].x, track.tan[k].z) + Math.PI;

    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(px, py, pz), q, one);
    postGeos.push(postBaseGeo.clone().applyMatrix4(m));
    postGeos.push(headBaseGeo.clone().applyMatrix4(m));
    greenFaces.push(faceBaseGeo.clone().applyMatrix4(m));
    flagPanels.push({ x: px, y: py, z: pz, yaw });
  }

  let activeFlagMesh = null;
  let flagMats = null;
  if (flagPanels.length) {
    const greenTex = digiFlagTexture('#052e16', '#22c55e');
    const yellowTex = digiFlagTexture('#3b2504', '#facc15');
    const scTex = digiFlagTexture('#3b2504', '#fde047', 'SC');
    const blueTex = digiFlagTexture('#0a1e46', '#38bdf8');
    const makeFlagMat = (tex, intensity) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: '#ffffff',
        emissiveIntensity: intensity,
        roughness: 0.32,
      });

    flagMats = [
      makeFlagMat(yellowTex, 1.5),
      makeFlagMat(scTex, 1.55),
      makeFlagMat(blueTex, 1.45),
    ];

    const flagStruct = new THREE.Mesh(safeMerge(postGeos), dark);
    flagStruct.castShadow = true;
    const greenMesh = new THREE.Mesh(safeMerge(greenFaces), makeFlagMat(greenTex, 1.1));
    activeFlagMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.72), flagMats[0]);
    activeFlagMesh.visible = false;
    group.add(flagStruct, greenMesh, activeFlagMesh);
  }

  // ── 2. 跨赛道钢桁架龙门架广告桥（5–6 座，使用分站定制赞助商顺序，并避开高架桥/跨线桥） ──
  const gantrySponsors = brand.gantries?.length ? brand.gantries : ['aramco', 'pirelli', 'dhl', 'qatar', 'heineken', 'lenovo'];
  const gantryCandidates = [];
  const gantrySpacing = Math.max(20, Math.round(track.total / 6.2 / ds));
  for (let s = 0; s < 6; s++) {
    const target = (Math.round(N * 0.08) + s * gantrySpacing) % N;
    // 在目标点附近寻找平直、贴地、无遮挡、非维修区路段
    let best = -1;
    let bestScore = Infinity;
    for (let off = -35; off <= 35; off += 2) {
      const k = (target + off + N) % N;
      if (isBlocked(track, k) || track.pitZone(k)) continue;
      if (groundAt && Math.abs(track.pts[k].y - groundAt(track.pts[k].x, track.pts[k].z)) >= 1.8) continue;
      const score = Math.abs(track.curv[k]) * 1000 + Math.abs(off) * 0.02;
      if (score < bestScore) { bestScore = score; best = k; }
    }
    if (best < 0) continue;
    if (gantryCandidates.some((c) => Math.min(Math.abs(c - best), N - Math.abs(c - best)) < 75)) continue;
    gantryCandidates.push(best);
  }

  const gantrySteelGeos = [];
  const gantryLampGeos = [];
  gantryCandidates.forEach((k, idx) => {
    const hw = track.widthAt(k);
    const span = hw * 2 + 6.4;
    const hClear = 7.2;
    const bannerH = Math.max(2.1, (span - 0.6) / 8);
    const centerY = track.pts[k].y;
    const yaw = Math.atan2(track.tan[k].x, track.tan[k].z);
    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(track.pts[k].x, centerY, track.pts[k].z), q, one);

    // 双侧钢立柱塔架
    for (const sx of [-span / 2, span / 2]) {
      gantrySteelGeos.push(new THREE.BoxGeometry(0.42, hClear + bannerH + 0.5, 0.42).translate(sx, (hClear + bannerH + 0.5) / 2, -0.5).applyMatrix4(m));
      gantrySteelGeos.push(new THREE.BoxGeometry(0.42, hClear + bannerH + 0.5, 0.42).translate(sx, (hClear + bannerH + 0.5) / 2, 0.5).applyMatrix4(m));
      // 横向联系梁
      for (const hy of [2.2, 4.6, hClear]) {
        gantrySteelGeos.push(new THREE.BoxGeometry(0.32, 0.22, 1.1).translate(sx, hy, 0).applyMatrix4(m));
      }
      // 柱脚混凝土基座
      gantrySteelGeos.push(new THREE.BoxGeometry(1.1, 0.75, 1.8).translate(sx, 0.375, 0).applyMatrix4(m));
    }
    // 顶部横跨桁架箱梁
    gantrySteelGeos.push(new THREE.BoxGeometry(span + 0.8, 0.42, 1.35).translate(0, hClear + 0.21, 0).applyMatrix4(m));
    gantrySteelGeos.push(new THREE.BoxGeometry(span + 0.8, 0.36, 1.35).translate(0, hClear + bannerH + 0.28, 0).applyMatrix4(m));
    // 底部照明灯条
    gantryLampGeos.push(new THREE.BoxGeometry(span - 1.2, 0.12, 0.32).translate(0, hClear - 0.04, 0).applyMatrix4(m));

    // 正反面高清 F1 赞助商广告横幅
    const key = gantrySponsors[idx % gantrySponsors.length];
    const gTex = createGantryTexture(key, cid);
    const gMat = floodlit(new THREE.MeshStandardMaterial({
      map: gTex,
      emissiveMap: gTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.22,
      roughness: 0.42,
    }), 0.85);
    const frontFace = new THREE.Mesh(
      new THREE.PlaneGeometry(span - 0.6, bannerH).translate(0, hClear + bannerH * 0.5 + 0.12, 0.72).applyMatrix4(m),
      gMat
    );
    const backFace = new THREE.Mesh(
      new THREE.PlaneGeometry(span - 0.6, bannerH).rotateY(Math.PI).translate(0, hClear + bannerH * 0.5 + 0.12, -0.72).applyMatrix4(m),
      gMat
    );
    group.add(frontFace, backFace);
  });

  if (gantrySteelGeos.length) {
    const gantrySteelMat = std('#2b313a', { roughness: 0.48, metalness: 0.72 }, 0.12);
    const gantryMesh = new THREE.Mesh(safeMerge(gantrySteelGeos), gantrySteelMat);
    gantryMesh.castShadow = true;
    gantryMesh.receiveShadow = true;
    group.add(gantryMesh);
    group.add(new THREE.Mesh(safeMerge(gantryLampGeos), lampStripMat));
  }

  // ── 3. 滚动数字 LED 广告板（沿主直道与高速直线段） ──
  const straights = findStraights(track, 120);
  const ledTex = createLedBoardTexture(cid);
  const ledMat = new THREE.MeshStandardMaterial({
    map: ledTex,
    emissiveMap: ledTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.92,
    roughness: 0.28,
  });
  const ledFrameGeos = [];
  const ledFaceGeos = [];
  const ledLen = 28;
  const ledH = 1.65;
  const ledBoardBase = new THREE.BoxGeometry(ledLen + 0.5, ledH + 0.3, 0.32).translate(0, 1.35 + ledH / 2, 0);
  const ledPlaneBase = new THREE.PlaneGeometry(ledLen, ledH).translate(0, 1.35 + ledH / 2, 0.18);
  const ledUv = ledPlaneBase.attributes.uv;
  const ledRepeatX = ledLen / (ledH * 16);
  for (let i = 0; i < ledUv.count; i++) {
    ledUv.setX(i, ledUv.getX(i) * ledRepeatX);
  }

  straights.slice(0, 4).forEach((seg, si) => {
    const k = seg.mid;
    if (isBlocked(track, k)) return;
    let side = si % 2 === 0 ? 1 : -1;
    if ((side > 0) === track.pitLeft && track.pitZone(k)) side = -side;
    if ((side > 0) === track.pitLeft && track.pitZone(k)) return;
    const gw = side > 0 ? track.gwL[k] : track.gwR[k];
    const lat = track.widthAt(k) + gw + (track.wallGap ?? 3) + 0.2;
    const px = track.pts[k].x + track.nor[k].x * side * lat;
    const pz = track.pts[k].z + track.nor[k].z * side * lat;
    if (nearStand(px, pz, 6)) {
      const altSide = -side;
      if ((altSide > 0) === track.pitLeft && track.pitZone(k)) return;
      const altGw = altSide > 0 ? track.gwL[k] : track.gwR[k];
      const altLat = track.widthAt(k) + altGw + (track.wallGap ?? 3) + 0.2;
      const ax = track.pts[k].x + track.nor[k].x * altSide * altLat;
      const az = track.pts[k].z + track.nor[k].z * altSide * altLat;
      if (nearStand(ax, az, 6)) return;
      const ay = groundAt ? groundAt(ax, az) : track.pts[k].y;
      const aYaw = Math.atan2(-track.nor[k].x * altSide, -track.nor[k].z * altSide);
      q.setFromAxisAngle(up, aYaw);
      m.compose(p.set(ax, ay, az), q, one);
      ledFrameGeos.push(ledBoardBase.clone().applyMatrix4(m));
      ledFaceGeos.push(ledPlaneBase.clone().applyMatrix4(m));
      return;
    }
    const py = groundAt ? groundAt(px, pz) : track.pts[k].y;
    // 朝向赛道中心
    const yaw = Math.atan2(-track.nor[k].x * side, -track.nor[k].z * side);
    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(px, py, pz), q, one);
    ledFrameGeos.push(ledBoardBase.clone().applyMatrix4(m));
    ledFaceGeos.push(ledPlaneBase.clone().applyMatrix4(m));
  });

  if (ledFrameGeos.length) {
    group.add(new THREE.Mesh(safeMerge(ledFrameGeos), dark));
    group.add(new THREE.Mesh(safeMerge(ledFaceGeos), ledMat));
  }

  // ── 4. DRS 激活区（最长 2 条直线：绿色 DRS 指示牌 + 路面白色虚线） ──
  const drsTex = drsBoardTexture();
  const drsMat = floodlit(new THREE.MeshStandardMaterial({ map: drsTex, roughness: 0.4 }), 0.85);
  const drsPosts = [];
  const drsFaces = [];
  const drsPostBase = new THREE.BoxGeometry(0.12, 1.8, 0.12).translate(0, 0.9, 0);
  const drsBoardBase = new THREE.BoxGeometry(1.85, 0.92, 0.12).translate(0, 1.95, 0);
  const drsFaceBase = new THREE.PlaneGeometry(1.78, 0.86).translate(0, 1.95, 0.07);
  const drsLineGeos = [];

  straights.slice(0, 2).forEach((seg) => {
    const startIdx = (seg.a + Math.round(seg.span * 0.18)) % N;
    if (isBlocked(track, startIdx)) return;
    let side = 1;
    if ((side > 0) === track.pitLeft && track.pitZone(startIdx)) side = -1;
    const hw = track.widthAt(startIdx);
    const lat = hw + 2.8;
    const px = track.pts[startIdx].x + track.nor[startIdx].x * side * lat;
    const pz = track.pts[startIdx].z + track.nor[startIdx].z * side * lat;
    const py = groundAt ? groundAt(px, pz) : track.pts[startIdx].y;
    const yaw = Math.atan2(track.tan[startIdx].x, track.tan[startIdx].z) + Math.PI;
    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(px, py, pz), q, one);
    drsPosts.push(drsPostBase.clone().applyMatrix4(m), drsBoardBase.clone().applyMatrix4(m));
    drsFaces.push(drsFaceBase.clone().applyMatrix4(m));

    // 横跨路面的白色虚线 DRS 激活线
    const roadYaw = Math.atan2(track.tan[startIdx].x, track.tan[startIdx].z);
    q.setFromAxisAngle(up, roadYaw);
    m.compose(p.set(track.pts[startIdx].x, track.pts[startIdx].y + 0.21, track.pts[startIdx].z), q, one);
    for (let x = -hw + 1.2; x <= hw - 1.2; x += 1.65) {
      drsLineGeos.push(new THREE.PlaneGeometry(0.95, 0.42).rotateX(-Math.PI / 2).translate(x, 0, 0).applyMatrix4(m));
    }
  });

  if (drsPosts.length) {
    group.add(new THREE.Mesh(safeMerge(drsPosts), steel));
    group.add(new THREE.Mesh(safeMerge(drsFaces), drsMat));
  }
  if (drsLineGeos.length) {
    group.add(asGround(new THREE.Mesh(safeMerge(drsLineGeos), whiteMat), -1.02));
  }

  // ── 5. 缓冲区地面喷绘 Logo（宽缓冲区 4–6 处，使用分站定制品牌） ──
  const runoffSpecs = brand.runoff?.length
    ? brand.runoff
    : [
        { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
        { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
        { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
        { label: brand.city, bg: '#111827', fg: '#ffffff' },
        { label: 'DHL', bg: '#ffcc00', fg: '#d40511' },
        { label: 'HEINEKEN 0.0', bg: '#005a2b', fg: '#ffffff' },
      ];
  const paintSpots = [];
  for (let k = 25; k < N - 25 && paintSpots.length < 6; k += Math.max(40, Math.round(N / 7))) {
    if (isBlocked(track, k)) continue;
    const wL = track.gwL[k];
    const wR = track.gwR[k];
    const bestSide = wL >= wR ? 1 : -1;
    const bestW = Math.max(wL, wR);
    if (bestW <= 10) continue;
    paintSpots.push({ k, side: bestSide, w: bestW });
  }
  paintSpots.forEach((ps, idx) => {
    const spec = runoffSpecs[idx % runoffSpecs.length];
    const tex = createGroundPaintTexture(spec.label, spec.bg, spec.fg);
    const mat = floodlit(new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }), 0.55);
    const dw = Math.min(18, ps.w * 0.62);
    const dl = dw * 0.5;
    const lat = track.widthAt(ps.k) + 3.5 + ps.w * 0.52;
    const px = track.pts[ps.k].x + track.nor[ps.k].x * ps.side * lat;
    const pz = track.pts[ps.k].z + track.nor[ps.k].z * ps.side * lat;
    const py = (groundAt ? groundAt(px, pz) : track.pts[ps.k].y) + 0.14;
    const yaw = Math.atan2(track.tan[ps.k].x, track.tan[ps.k].z) + (ps.side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(dw, dl), mat);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(-Math.PI / 2, yaw, 0);
    mesh.position.set(px, py, pz);
    group.add(asGround(mesh, -1.3));
  });

  // ── 6. 裁判岗亭（Marshall Posts）与电视转播摇臂塔（TV Cranes） ──
  const win = Math.max(2, Math.round(14 / ds));
  const minGap = Math.round(260 / ds);
  const peaks = [];
  for (let k = 0; k < N; k++) {
    const val = Math.abs(track.curv[k]);
    if (val < 0.008) continue;
    let isMax = true;
    for (let d = -win; d <= win; d++) {
      if (Math.abs(track.curv[(k + d + N) % N]) > val) { isMax = false; break; }
    }
    if (!isMax) continue;
    if (peaks.length && Math.abs(k - peaks[peaks.length - 1]) < minGap) {
      if (val > Math.abs(track.curv[peaks[peaks.length - 1]])) peaks[peaks.length - 1] = k;
    } else {
      peaks.push(k);
    }
  }
  const keyCorners = peaks.sort((a, b) => Math.abs(track.curv[b]) - Math.abs(track.curv[a])).slice(0, 6);

  const boothGeos = [];
  const boothRoofGeos = [];
  const marshalMatrices = [];
  const craneGeos = [];
  const tallyGeos = [];

  keyCorners.forEach((apex, idx) => {
    if (isBlocked(track, apex)) return;
    const outSide = -(Math.sign(track.curv[apex]) || 1);
    const gw = outSide > 0 ? track.gwL[apex] : track.gwR[apex];
    const lat = track.widthAt(apex) + gw + (track.wallGap ?? 4) + 2.8;
    const px = track.pts[apex].x + track.nor[apex].x * outSide * lat;
    const pz = track.pts[apex].z + track.nor[apex].z * outSide * lat;
    if (nearStand(px, pz, 6)) return;
    const py = groundAt ? groundAt(px, pz) : track.pts[apex].y;
    const yaw = Math.atan2(-track.nor[apex].x * outSide, -track.nor[apex].z * outSide);
    q.setFromAxisAngle(up, yaw);
    m.compose(p.set(px, py, pz), q, one);

    // 橙色裁判安全岗亭 + 站立裁判员
    boothGeos.push(new THREE.BoxGeometry(2.2, 2.3, 1.8).translate(0, 1.15, 0).applyMatrix4(m));
    boothRoofGeos.push(new THREE.BoxGeometry(2.55, 0.16, 2.15).translate(0, 2.36, 0).applyMatrix4(m));
    const localMarshal = new THREE.Matrix4().makeTranslation(1.65, 0, 0.3);
    marshalMatrices.push(m.clone().multiply(localMarshal));

    // 电视转播摇臂摄像机塔（偶数弯角）
    if (idx < 5) {
      const cLat = lat + 3.2;
      const cx = track.pts[apex].x + track.nor[apex].x * outSide * cLat;
      const cz = track.pts[apex].z + track.nor[apex].z * outSide * cLat;
      if (nearStand(cx, cz, 6)) return;
      const cy = groundAt ? groundAt(cx, cz) : track.pts[apex].y;
      const cm = new THREE.Matrix4().compose(p.set(cx, cy, cz), q, one);
      craneGeos.push(new THREE.CylinderGeometry(0.32, 0.48, 5.2, 8).translate(0, 2.6, 0).applyMatrix4(cm));
      craneGeos.push(new THREE.BoxGeometry(0.45, 0.32, 5.6).rotateX(-0.32).translate(0, 6.0, 2.1).applyMatrix4(cm));
      craneGeos.push(new THREE.BoxGeometry(0.65, 0.55, 0.85).translate(0, 6.85, 4.7).applyMatrix4(cm));
      tallyGeos.push(new THREE.SphereGeometry(0.14, 8, 8).translate(0, 7.25, 4.95).applyMatrix4(cm));
    }
  });

  if (boothGeos.length) {
    const bMesh = new THREE.Mesh(safeMerge(boothGeos), orangeMat);
    bMesh.castShadow = true;
    group.add(bMesh);
    group.add(new THREE.Mesh(safeMerge(boothRoofGeos), whiteMat));

    if (marshalMatrices.length) {
      const mGeo = humanGeometries('marshal');
      const mCount = marshalMatrices.length;
      const mTopMat = floodlit(new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.62 }), 0.68);
      const hasBottomColors = Boolean(mGeo.bottom.attributes?.color);
      const mBottomMat = floodlit(
        new THREE.MeshStandardMaterial({
          color: hasBottomColors ? '#ffffff' : '#1e293b',
          vertexColors: hasBottomColors,
          roughness: 0.78,
        }),
        0.55
      );
      const mSkinMat = floodlit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 }), 0.55);

      const mTop = new THREE.InstancedMesh(mGeo.top, mTopMat, mCount);
      const mBottom = new THREE.InstancedMesh(mGeo.bottom, mBottomMat, mCount);
      const mSkin = new THREE.InstancedMesh(mGeo.skin, mSkinMat, mCount);
      mTop.castShadow = true;
      mBottom.castShadow = true;
      mSkin.castShadow = true;

      const skinCol = new THREE.Color();
      marshalMatrices.forEach((mat4, i) => {
        mTop.setMatrixAt(i, mat4);
        mBottom.setMatrixAt(i, mat4);
        mSkin.setMatrixAt(i, mat4);
        const tone = HUMAN_SKIN_TONES[i % HUMAN_SKIN_TONES.length];
        skinCol.set(tone);
        mSkin.setColorAt(i, skinCol);
      });
      mTop.instanceMatrix.needsUpdate = true;
      mBottom.instanceMatrix.needsUpdate = true;
      mSkin.instanceMatrix.needsUpdate = true;
      if (mSkin.instanceColor) mSkin.instanceColor.needsUpdate = true;
      group.add(mTop, mBottom, mSkin);
    }
  }
  if (craneGeos.length) {
    const cMesh = new THREE.Mesh(safeMerge(craneGeos), steel);
    cMesh.castShadow = true;
    group.add(cMesh);
    group.add(new THREE.Mesh(safeMerge(tallyGeos), redTallyMat));
  }

  // ── 7. F1 竖向 14m LED 实时排名计时塔（起终点/维修区出口附近，避开所有看台） ──
  {
    let placedTower = null;
    const pitCandidates = [];
    for (let k = 0; k < N; k += 8) {
      if (track.pitZone(k) && !isBlocked(track, k)) pitCandidates.push(k);
    }
    if (!pitCandidates.length) pitCandidates.push(0);
    for (const cand of pitCandidates) {
      const side = track.pitLeft ? -1 : 1;
      const lat = track.widthAt(cand) + (side > 0 ? track.gwL[cand] : track.gwR[cand]) + 10.5;
      const tx = track.pts[cand].x + track.nor[cand].x * side * lat;
      const tz = track.pts[cand].z + track.nor[cand].z * side * lat;
      if (!nearStand(tx, tz, 6)) {
        placedTower = { k: cand, side, tx, tz };
        break;
      }
    }
    if (placedTower) {
      const { k: tIdx, side, tx, tz } = placedTower;
      const ty = groundAt ? groundAt(tx, tz) : track.pts[tIdx].y;
      const tYaw = Math.atan2(-track.nor[tIdx].x * side, -track.nor[tIdx].z * side);
      const tGroup = new THREE.Group();
      tGroup.position.set(tx, ty, tz);
      tGroup.rotation.y = tYaw;

      const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 1.9), dark);
      base.position.y = 1.1;
      base.castShadow = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 11.8, 1.25), dark);
      body.position.y = 8.1;
      body.castShadow = true;
      const towerTex = timingTowerTexture(cid);
      const towerFaceMat = new THREE.MeshStandardMaterial({
        map: towerTex,
        emissiveMap: towerTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.9,
        roughness: 0.3,
      });
      const faceF = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 11.2), towerFaceMat);
      faceF.position.set(0, 8.1, 0.64);
      const faceB = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 11.2), towerFaceMat);
      faceB.position.set(0, 8.1, -0.64);
      faceB.rotation.y = Math.PI;
      tGroup.add(base, body, faceF, faceB);
      group.add(tGroup);
    }
  }

  // ── 8. 刹车距离牌：150 / 100 / 50 m（F1 红顶官方样式） ──
  if (!skipBrakingBoards) {
    const boardPostGeos = [];
    const boardBackGeos = [];
    const distBuckets = { 150: [], 100: [], 50: [] };
    const bPostBase = new THREE.BoxGeometry(0.11, 1.35, 0.11).translate(0, 0.675, 0);
    const bBackBase = new THREE.BoxGeometry(1.36, 1.0, 0.1).translate(0, 1.54, 0);
    const bFaceBase = new THREE.PlaneGeometry(1.32, 0.96).translate(0, 1.54, 0.06);

    for (const apex of keyCorners) {
      let entry = apex;
      for (let k = 0; k < 100; k++) {
        const j = (apex - k + N) % N;
        if (Math.abs(track.curv[j]) < 0.0032) { entry = j; break; }
      }
      const dir = Math.sign(track.curv[apex]) || 1;
      const side = -dir;
      for (const dMeters of [150, 100, 50]) {
        const j = (entry - Math.round(dMeters / ds) + N) % N;
        if (isBlocked(track, j)) continue;
        if ((side > 0) === track.pitLeft && track.pitZone(j)) continue;
        const off = side * (track.widthAt(j) + 3.0);
        const px = track.pts[j].x + track.nor[j].x * off;
        const pz = track.pts[j].z + track.nor[j].z * off;
        const py = groundAt ? groundAt(px, pz) : track.pts[j].y;
        const yaw = Math.atan2(track.tan[j].x, track.tan[j].z) + Math.PI;
        q.setFromAxisAngle(up, yaw);
        m.compose(p.set(px, py, pz), q, one);
        boardPostGeos.push(bPostBase.clone().applyMatrix4(m));
        boardBackGeos.push(bBackBase.clone().applyMatrix4(m));
        distBuckets[dMeters].push(bFaceBase.clone().applyMatrix4(m));
      }
    }

    if (boardPostGeos.length) {
      const postsMesh = new THREE.Mesh(safeMerge(boardPostGeos), steel);
      postsMesh.castShadow = true;
      const backsMesh = new THREE.Mesh(safeMerge(boardBackGeos), dark);
      backsMesh.castShadow = true;
      group.add(postsMesh, backsMesh);
      for (const dMeters of [150, 100, 50]) {
        const list = distBuckets[dMeters];
        if (!list.length) continue;
        const mat = floodlit(new THREE.MeshStandardMaterial({
          map: brakingBoardTexture(dMeters),
          roughness: 0.44,
        }), 0.78);
        group.add(new THREE.Mesh(safeMerge(list), mat));
      }
    }
  }

  // Silence unused param warning while keeping signature documented
  void circuitName;

  scene.add(group);

  let timer = 0;
  let activeSector = 0;
  let flagMode = 0;
  return {
    update(dt) {
      // LED 数字广告板平滑滚动
      ledTex.offset.x = (ledTex.offset.x + dt * 0.085) % 1;

      if (!activeFlagMesh || !flagPanels.length || !flagMats) return;
      timer += dt;
      const cycle = timer % 20;
      const cautionOn = cycle < 5.5;
      if (!cautionOn) {
        if (activeFlagMesh.visible) {
          activeFlagMesh.visible = false;
          activeSector = (activeSector + 1) % flagPanels.length;
          flagMode = (flagMode + 1) % flagMats.length;
          activeFlagMesh.material = flagMats[flagMode];
        }
        return;
      }
      const flash = Math.sin(timer * 13) > 0;
      activeFlagMesh.visible = flash;
      if (flash) {
        const fp = flagPanels[activeSector];
        activeFlagMesh.rotation.set(0, fp.yaw, 0);
        const fz = Math.cos(fp.yaw) * 0.095;
        const fx = Math.sin(fp.yaw) * 0.095;
        activeFlagMesh.position.set(fp.x + fx, fp.y + 2.75, fp.z + fz);
      }
    },
  };
}
