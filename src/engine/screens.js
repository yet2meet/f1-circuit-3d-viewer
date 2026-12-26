import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAMS } from './teams.js';
import { std } from './util.js';

const CODES = {
  mclaren: 'MCL', mercedes: 'MER', redbull: 'RBR', ferrari: 'FER',
  williams: 'WIL', racingbulls: 'RB', astonmartin: 'AST', haas: 'HAA',
  audi: 'AUD', alpine: 'ALP', cadillac: 'CAD', sauber: 'SAU',
};

const TIRE_STYLE = {
  S: { ring: '#e10600', text: '#ff4d4d' },
  M: { ring: '#f5c400', text: '#ffd833' },
  H: { ring: '#e5e7eb', text: '#f9fafb' },
  I: { ring: '#16a34a', text: '#4ade80' },
  W: { ring: '#2563eb', text: '#60a5fa' },
};

function normGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return g;
}

function drawTrackMap(ctx, track, carsList, mx, my, mw, mh) {
  if (!track?.pts?.length) return;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const step = Math.max(1, Math.floor(track.pts.length / 160));
  for (let i = 0; i < track.pts.length; i += step) {
    const pt = track.pts[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const pad = 10;
  const scale = Math.min((mw - pad * 2) / spanX, (mh - pad * 2) / spanZ);
  const ox = mx + (mw - spanX * scale) / 2;
  const oy = my + (mh - spanZ * scale) / 2;
  const tx = (x) => ox + (x - minX) * scale;
  const ty = (z) => oy + (z - minZ) * scale;

  // 地图底框
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, mw, mh);

  // 赛道轮廓
  ctx.beginPath();
  for (let i = 0; i < track.pts.length; i += step) {
    const pt = track.pts[i];
    if (i === 0) ctx.moveTo(tx(pt.x), ty(pt.z));
    else ctx.lineTo(tx(pt.x), ty(pt.z));
  }
  ctx.closePath();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 起终点白线标记
  const p0 = track.pts[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(tx(p0.x) - 3, ty(p0.z) - 3, 6, 6);

  // 实时绘制全部赛车点位
  if (carsList?.length) {
    const total = track.total || 1;
    for (let i = 0; i < carsList.length; i++) {
      const car = carsList[i];
      const frac = ((car.s % total) + total) % total / total;
      const idx = Math.floor(frac * track.pts.length) % track.pts.length;
      const pt = track.pts[idx];
      ctx.beginPath();
      ctx.arc(tx(pt.x), ty(pt.z), i === 0 ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = car.team?.color || TEAMS[i % TEAMS.length].color;
      ctx.fill();
      if (i === 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
}

function drawBoard(ctx, cw, ch, title, carsList, track, elapsedSec) {
  const w = 512, h = 288;
  const trackTotal = track?.total || 1;
  ctx.save();
  ctx.scale(cw / w, ch / h);
  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, w, h);

  // 顶部 F1 World Feed 官方红条
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, w, 36);
  // 简化 F1 斜体标识
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 20px "Arial Black", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('F1', 12, 19);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(46, 8, 1.5, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title.toUpperCase(), 54, 19);

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsedSec % 60)).padStart(2, '0');
  ctx.font = '700 14px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`LAP ${Math.floor(elapsedSec / 85) + 1}  ·  ${mm}:${ss}`, w - 12, 19);

  // 右侧迷你赛道地图（占右侧 150px）
  const tableW = 344;
  drawTrackMap(ctx, track, carsList, tableW + 10, 44, w - tableW - 18, h - 54);

  if (!carsList?.length) { ctx.restore(); return; }
  const ordered = [...carsList].sort((a, b) => (b.s % trackTotal) - (a.s % trackTotal));
  const leadS = ordered[0].s % trackTotal;
  const rows = Math.min(10, ordered.length);
  const rowH = (h - 50) / 10;

  // 选出速度最快车手作为紫色最快圈标记
  let fastIdx = 0;
  let fastV = -1;
  for (let i = 0; i < rows; i++) {
    const vv = ordered[i].v || 0;
    if (vv > fastV) { fastV = vv; fastIdx = i; }
  }

  for (let i = 0; i < rows; i++) {
    const car = ordered[i];
    const y = 44 + i * rowH;
    const isFastest = i === fastIdx;
    ctx.fillStyle = i % 2 ? '#111722' : '#161e2c';
    ctx.fillRect(8, y, tableW - 6, rowH - 2.5);

    // 紫色最快圈左边框
    if (isFastest) {
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(8, y, 3, rowH - 2.5);
    }

    // 排名
    ctx.fillStyle = i < 3 ? '#ffffff' : '#9ca3af';
    ctx.font = '800 12.5px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(i + 1), 28, y + (rowH - 2.5) * 0.52);

    // 车队识别色条
    ctx.fillStyle = car.team?.color || TEAMS[i % TEAMS.length].color;
    ctx.fillRect(34, y + 3, 4.5, rowH - 8.5);

    // 真实三字母车手缩写（无则回退车队缩写）
    const code = (car.driver?.code || CODES[car.team?.id] || (car.team?.name || 'F1').slice(0, 3)).toUpperCase().slice(0, 3);
    ctx.fillStyle = '#f9fafb';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(code, 44, y + (rowH - 2.5) * 0.52);

    // 轮胎配方圆标（S / M / H / I / W）
    const compounds = ['S', 'M', 'H', 'M', 'S', 'H', 'M', 'S', 'I', 'W'];
    const compKey = (car.tire?.compound || car.compound || compounds[(i + Math.floor(car.s || 0)) % 3]).toUpperCase().slice(0, 1);
    const tStyle = TIRE_STYLE[compKey] || TIRE_STYLE.M;
    const tcx = 92;
    const tcy = y + (rowH - 2.5) * 0.5;
    ctx.beginPath();
    ctx.arc(tcx, tcy, 7, 0, Math.PI * 2);
    ctx.strokeStyle = tStyle.ring;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = tStyle.text;
    ctx.font = '800 8.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(compKey, tcx, tcy + 0.5);

    // DRS 激活绿标（模拟高速且紧随前车）
    const kmh = Math.round((car.v || 60) * 3.6);
    const ds = (leadS - (car.s % trackTotal) + trackTotal) % trackTotal;
    const drsOn = Boolean(car.drs || (i > 0 && kmh > 250 && ds < 90));
    if (drsOn) {
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(112, y + 4.5, 30, rowH - 11.5);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DRS', 127, y + (rowH - 2.5) * 0.53);
    }

    // 速度
    ctx.fillStyle = isFastest ? '#c084fc' : '#93c5fd';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${kmh} KM/H`, 228, y + (rowH - 2.5) * 0.52);

    // 间隔
    const gap = i === 0 ? 'LEADER' : `+${(ds / 72).toFixed(2)}s`;
    ctx.fillStyle = i === 0 ? '#fbbf24' : '#e5e7eb';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillText(gap, tableW - 6, y + (rowH - 2.5) * 0.52);
  }
  ctx.restore();
}

/**
 * 在各赛道主要看台对侧自动立起赛场实时排名 LED 大屏幕（共用 1 张 512×288 动态 Canvas 纹理，每 1.0s 刷新一次）。
 */
export function buildTrackScreens(scene, track, stands, { name = 'F1', groundAt = null } = {}) {
  const placed = [];
  const sorted = [...(stands || [])]
    .filter((s) => s.center)
    .sort((a, b) => ((b.L || (b.radius || 30) * 2) - (a.L || (a.radius || 30) * 2)));

  for (const s of sorted) {
    if (placed.length >= 7) break;
    const i = track.nearest(s.center.x, s.center.z);
    if (track.pitZone(i) || track.pts[i].y > 1.5 || track.skipScenery?.(i)) continue;
    const dot = (s.center.x - track.pts[i].x) * track.nor[i].x + (s.center.z - track.pts[i].z) * track.nor[i].z;
    const standSide = dot >= 0 ? 1 : -1;
    const side = -standSide;
    const gw = side > 0 ? track.gwL[i] : track.gwR[i];
    const lat = track.widthAt(i) + gw + 8.5;
    const px = track.pts[i].x + track.nor[i].x * side * lat;
    const pz = track.pts[i].z + track.nor[i].z * side * lat;

    // 避开其他看台占地区域以及过于靠近的屏幕
    const insideStand = sorted.some((st) => {
      const r = (st.radius ?? (st.L ?? 60) * 0.5) + 9;
      return (st.center.x - px) ** 2 + (st.center.z - pz) ** 2 < r * r;
    });
    if (insideStand) continue;
    if (placed.some((p) => (p.x - px) ** 2 + (p.z - pz) ** 2 < 240 * 240)) continue;

    const py = groundAt ? groundAt(px, pz) : track.pts[i].y;
    const yaw = Math.atan2(s.center.x - px, s.center.z - pz);
    placed.push({ x: px, y: py, z: pz, yaw });
  }

  if (!placed.length) return { update() {} };

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  drawBoard(ctx, 512, 288, name, null, track, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const darkMetal = std('#1c2026', { roughness: 0.55, metalness: 0.65 }, 0.25);
  const screenMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: '#ffffff',
    emissiveIntensity: 0.96,
    roughness: 0.34,
  });

  const frameGeos = [];
  const screenGeos = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);

  const legGeo = new THREE.BoxGeometry(0.45, 7.4, 0.45);
  const boxGeo = new THREE.BoxGeometry(11.6, 6.4, 0.52);
  const faceGeo = new THREE.PlaneGeometry(11.0, 5.8);

  for (const sc of placed) {
    q.setFromAxisAngle(up, sc.yaw);
    m.compose(p.set(sc.x, sc.y, sc.z), q, one);
    for (const lx of [-3.4, 3.4]) {
      frameGeos.push(legGeo.clone().translate(lx, 3.7, -0.05).applyMatrix4(m));
    }
    frameGeos.push(boxGeo.clone().translate(0, 7.6, 0).applyMatrix4(m));
    screenGeos.push(faceGeo.clone().translate(0, 7.6, 0.275).applyMatrix4(m));
  }

  const group = new THREE.Group();
  group.name = 'track-screens';
  const frameMesh = new THREE.Mesh(mergeGeometries(frameGeos.map(normGeo), false), darkMetal);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  const faceMesh = new THREE.Mesh(mergeGeometries(screenGeos.map(normGeo), false), screenMat);
  group.add(frameMesh, faceMesh);
  scene.add(group);

  let timer = 0;
  let elapsed = 0;
  let initialized = false;
  return {
    update(dt, carsList) {
      elapsed += dt;
      timer += dt;
      if (initialized && timer < 1.0) return;
      if (!carsList?.length) return;
      timer = 0;
      initialized = true;
      drawBoard(ctx, 512, 288, name, carsList, track, elapsed);
      tex.needsUpdate = true;
    },
  };
}
