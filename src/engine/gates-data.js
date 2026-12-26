import * as THREE from 'three';
import { V } from './util.js';

/** Real-world transit hub metadata for verified circuits only. */
export const CIRCUIT_ENTRY_META = {
  sh: {
    transit: '地铁11号线 · 上海赛车场站',
    transitEn: 'Metro Line 11 · Shanghai Circuit Sta.',
    tip: '刷本人身份证原件+人脸核验入场，建议提前 45 分钟抵达检票口',
    tipEn: 'Original ID + face verification required; arrive 45 min prior to session',
  },
  au: {
    transit: '墨尔本有轨电车 96 / 12 号线 · Albert Park',
    transitEn: 'Melbourne Tram Route 96 / 12 · Albert Park',
    tip: '持 F1 门票可在赛事日免费乘坐市区至阿尔伯特公园指定接驳电车',
    tipEn: 'F1 tickets include free event-day shuttle tram rides from Melbourne CBD',
  },
  at: {
    transit: 'ÖBB 火车 · Knittelfeld 站 + 官方免费摆渡车',
    transitEn: 'ÖBB Rail · Knittelfeld Sta. + Free Event Shuttle',
    tip: '山地赛道昼夜温差较大，建议凭电子票由外环步行道分流进场',
    tipEn: 'Alpine weather shifts quickly; follow outer perimeter walkways with your digital ticket',
  },
  it: {
    transit: '米兰中央车站 → 蒙扎站 + 黑线免费接驳巴士',
    transitEn: 'Milano Centrale → Monza Sta. + Black Line Shuttle',
    tip: '禁止携带玻璃瓶及硬质水壶入场，请经对应看台颜色通道安检',
    tipEn: 'No glass bottles or hard flasks allowed; follow colour-coded grandstand gate lanes',
  },
  mc: {
    transit: 'TER 区域列车 · Monaco-Monte-Carlo 站',
    transitEn: 'TER Regional Rail · Monaco-Monte-Carlo Sta.',
    tip: '街道赛安检口位于各扇区外围道路，跨区通行请使用指定人行天桥与步道',
    tipEn: 'Street circuit checkpoints sit along perimeter roads; use signed footbridges between sectors',
  },
};

/** Strictly verified, named, road-connected gate datasets per circuit. */
const VERIFIED_GATES = {
  sh: [
    {
      id: 'metro11',
      name: '地铁11号线 · 上海赛车场站',
      nameEn: 'Metro Line 11 · Shanghai Circuit Sta.',
      type: 'transit',
      xn: [-900, 87],
      stands: ['A', 'B', 'K'],
      tip: '11号线直达下沉式车站，出站沿水景广场步行即达 1 号主检票口',
      tipEn: 'Direct sunken Metro Line 11 station; walk across Waterview Square to Main Gate 1',
      walkMin: { A: 9, B: 14, K: 18 },
    },
    {
      id: 'gate1',
      name: '1 号主检票口 · 水景广场',
      nameEn: 'Gate 1 · Waterview Square',
      type: 'main',
      xn: [-665, 80],
      stands: ['A', 'B', 'K'],
      transitId: 'metro11',
      walkMin: { A: 6, B: 11, K: 15 },
      tip: '刷本人身份证+人脸入场，检票后直通格子旗嘉年华与主看台',
      tipEn: 'Original ID + face scan; opens directly onto Checkered Flag Carnival & Main Grandstand',
    },
    {
      id: 'gate2',
      name: '2 号检票口',
      nameEn: 'Gate 2',
      type: 'gate',
      xn: [-655, 455],
      stands: ['B', 'C'],
      walkMin: { B: 5, C: 7 },
      tip: '紧邻 1–3 号弯外侧，B 看台与 C 草地就近快速入场',
      tipEn: 'Adjacent to Turns 1–3 outside; fastest access to Grandstand B & C Grass',
    },
    {
      id: 'gate6',
      name: '6 号检票口 · E看台接驳点',
      nameEn: 'Gate 6 · E Stand Shuttle',
      type: 'gate',
      xn: [565, 25],
      stands: ['E'],
      walkMin: { E: 4 },
      tip: 'E 看台专属入口，可于 P5↔P13 乘坐官方免费短驳车直达',
      tipEn: 'Dedicated Grandstand E gate; free official shuttle operates between P5 & P13',
    },
    {
      id: 'gate9',
      name: '9 号检票口 · 东侧入口',
      nameEn: 'Gate 9 · East Entrance',
      type: 'gate',
      xn: [-835, -670],
      stands: ['H', 'J', 'F'],
      walkMin: { H: 5, J: 4, F: 9 },
      tip: '靠近胜辛北路/白银路方向，直达 14 号发卡弯 H/J/F 观赛区',
      tipEn: 'East entrance near Shengxin N Rd; shortest walk to H, J & F Turn 14 zones',
    },
    {
      id: 'p1',
      name: 'P1 围场俱乐部贵宾入口',
      nameEn: 'P1 Paddock Club VIP Entry',
      type: 'vip',
      xn: [-405, 72],
      stands: ['P'],
      walkMin: { P: 3 },
      tip: '凭 Paddock Club 贵宾证经 P1 专用通道及接驳进入维修区二层',
      tipEn: 'Paddock Club pass holders enter via P1 VIP shuttle directly to Pit Building Level 2',
    },
  ],

  // Exact dRoad=0 official gates matching melbourne/scenery.js (skipArch avoids duplicate portals)
  au: [
    { id: '1', name: '1 号门 · Canterbury Rd', nameEn: 'Gate 1 · Canterbury Rd', type: 'main', skipArch: true, xn: [-66.73, -165.94], stands: ['PIA', 'FAN', 'JON', 'BRA', 'SEN', 'PAD'] },
    { id: '2', name: '2 号门 · Canterbury Rd', nameEn: 'Gate 2 · Canterbury Rd', type: 'gate', skipArch: true, xn: [-649.59, 555.32], stands: ['RIC'] },
    { id: '3', name: '3 号门 · Albert Rd', nameEn: 'Gate 3 · Albert Rd', type: 'gate', skipArch: true, xn: [-398.40, 1147.99], stands: ['HIL', 'AMX', 'STE'] },
    { id: '5', name: '5 号门 · Albert Rd', nameEn: 'Gate 5 · Albert Rd', type: 'gate', skipArch: true, xn: [78.04, 1390.46], stands: ['BUT', 'CLA'] },
    { id: '8', name: '8 号门 · Queens Rd', nameEn: 'Gate 8 · Queens Rd', type: 'gate', skipArch: true, xn: [847.70, 157.12], stands: ['CLA', 'WAI'] },
    { id: '9', name: '9 号门 · Queens Rd', nameEn: 'Gate 9 · Queens Rd', type: 'gate', skipArch: true, xn: [963.20, -243.84], stands: ['VET', 'WEB'] },
    { id: '10', name: '10 号门 · Queens Rd', nameEn: 'Gate 10 · Queens Rd', type: 'gate', skipArch: true, xn: [954.28, -556.62], stands: ['WEB', 'LAU', 'SCH', 'PRO', 'SEN'] },
  ],

  // Exact dRoad=0 official gates matching spielberg/scenery.js (skipArch avoids duplicate portals)
  at: [
    { id: 'A', name: 'A 号门 · 主入口', nameEn: 'Gate A · Main Entrance', type: 'main', skipArch: true, xn: [209.33, -366.82], stands: ['SZ', 'PAD'] },
    { id: 'B', name: 'B 号门 · Start-Ziel / Steiermark', nameEn: 'Gate B · Start-Ziel / Steiermark', type: 'gate', skipArch: true, xn: [-80.06, -394.17], stands: ['SZ', 'ST', 'RB'] },
    { id: 'C', name: 'C 号门 · Red Bull 看台', nameEn: 'Gate C · Red Bull Grandstand', type: 'gate', skipArch: true, xn: [-361.05, -318.76], stands: ['RB'] },
    { id: 'D', name: 'D 号门 · T3 / Schönberg / 绿区', nameEn: 'Gate D · T3 / Schönberg / Green Zone', type: 'gate', skipArch: true, xn: [-609.04, 489.10], stands: ['T3', 'SB', 'GA'] },
    { id: 'E', name: 'E 号门 · Nord / Mitte / T8 / 绿区', nameEn: 'Gate E · Nord / Mitte / T8 / Green Zone', type: 'gate', skipArch: true, xn: [221.10, 427.02], stands: ['SB', 'GA', 'NO', 'MI', 'T8'] },
    { id: 'F', name: 'F 号门 · T9 / T10', nameEn: 'Gate F · T9 / T10', type: 'gate', skipArch: true, xn: [669.40, -41.43], stands: ['T9', 'T10'] },
  ],

  // Exact dRoad=0 official park gates from public/circuits/it/map-data.json
  it: [
    { id: 'A', name: 'A/B 号门 · Vedano 主入口', nameEn: 'Gate A/B · Vedano', type: 'main', xn: [-519.21, -1191.45], stands: ['1', 'GT', '4', '5', '23', '24', '25', '26', '35'] },
    { id: 'B', name: 'B 号门 · Santa Maria', nameEn: 'Gate B · Santa Maria', type: 'gate', xn: [-421.54, 190.79], stands: ['1', 'GT', '4', '5', '6', '7', '8', 'ASC', '26', '32', 'P'] },
    { id: 'C', name: 'C 号门 · Costa Bassa', nameEn: 'Gate C · Costa Bassa', type: 'gate', xn: [-484.56, 969.01], stands: ['6', '7', '8', 'ASC', '32', 'P'] },
    { id: 'D', name: 'D 号门 · Lesmo', nameEn: 'Gate D · Lesmo', type: 'gate', xn: [928.98, 1227.54], stands: ['6', '9', '10', '10 BIS', '11', 'ASC', '18', '32', '33', '34', 'P'] },
    { id: 'G', name: 'G 号门 · Mirabello', nameEn: 'Gate G · Mirabello', type: 'gate', xn: [-85.07, -1374.55], stands: ['9', '10', '10 BIS', '11', 'ASC', '17', '18', '20', '21', '22', '23', '33', 'GF', 'P'] },
  ],

  // Mathematically verified, road-snapped, zero-water, zero-building-clipping Monaco ACM sector entrances
  mc: [
    {
      id: 'S1', name: '1 号扇区 · 圣德沃特 / 阿尔贝一世大道', nameEn: 'Sector 1 · Sainte-Dévote / Blvd Albert 1er',
      type: 'main', compact: true, xn: [-327.0, 60.9], yaw: 0.861, stands: ['X1', 'X2', 'A1', 'Z1'],
    },
    {
      id: 'S2', name: '2 号扇区 · 赌场广场', nameEn: 'Sector 2 · Place du Casino',
      type: 'gate', compact: true, xn: [96.5, 337.3], yaw: 0.971, stands: ['B', 'C'],
    },
    {
      id: 'S3', name: '3 号扇区 · 阿尔贝一世码头 / 泳池弯', nameEn: 'Sector 3 · Quai Albert 1er / Piscine',
      type: 'gate', compact: true, xn: [-402.3, -174.9], yaw: -2.958, stands: ['K', 'L', 'M', 'BEL'],
    },
    {
      id: 'S4', name: '4 号扇区 · 赫库勒港栈桥区', nameEn: 'Sector 4 · Port Hercule Piers',
      type: 'gate', compact: true, xn: [-290.0, 14.3], yaw: -0.653, stands: ['N', 'O', 'P'],
    },
    {
      id: 'S5', name: '5/6 号扇区 · 拉斯卡斯 / 巨岩观景区', nameEn: 'Sector 5/6 · Rascasse & Le Rocher',
      type: 'gate', compact: true, xn: [-250.7, -484.5], yaw: 0.078, stands: ['T', 'V', 'ROCHER', 'PAD'],
    },
  ],
};

const SH_PLAZA_XN = [-770, 82];

function safeGround(groundAt, x, z) {
  if (typeof groundAt === 'function') {
    const y = groundAt(x, z);
    return Number.isFinite(y) ? y : 0;
  }
  return 0;
}

function outwardYawFromTrack(x, z, track) {
  if (track && track.pts && track.pts.length) {
    const tp = track.pts[track.nearest(x, z)];
    return Math.atan2(tp.x - x, tp.z - z);
  }
  return 0;
}

function mainColorOf(spec) {
  if (spec?.color) return spec.color;
  const zs = spec?.zones ? Object.values(spec.zones) : [];
  return zs.length ? zs[zs.length - 1].color : '#334155';
}

/**
 * Resolve ONLY verified, named, road-connected entry gates.
 * Unverified circuits (gb, jp, ae, sg, lv) return empty arrays so no fake or "待核实" gates appear.
 */
export function resolveCircuitGates(circuitId, stands = [], track = null, groundAt = null) {
  const defs = VERIFIED_GATES[circuitId];
  if (!defs || !defs.length) {
    return { gates: [], standToGate: {}, mainPlaza: null };
  }

  const meta = CIRCUIT_ENTRY_META[circuitId] || { transit: null, transitEn: null, tip: '', tipEn: '' };
  const standByKey = new Map();
  for (const s of stands) {
    if (!s?.spec) continue;
    if (s.spec.id) standByKey.set(String(s.spec.id).toUpperCase(), s);
    if (s.spec.code) standByKey.set(String(s.spec.code).toUpperCase(), s);
  }

  const gateMap = new Map();
  const gates = defs.map((def) => {
    const p2 = V(def.xn[0], def.xn[1], 0);
    const y = safeGround(groundAt, p2.x, p2.z);
    const pos = new THREE.Vector3(p2.x, y, p2.z);
    let yaw = def.yaw;
    if (yaw === undefined) {
      if (circuitId === 'sh' && def.id === 'metro11') {
        const g1 = V(-665, 80, 0);
        yaw = Math.atan2(g1.x - pos.x, g1.z - pos.z);
      } else if (circuitId === 'sh' && def.id === 'gate1') {
        const m = V(-900, 87, 0);
        yaw = Math.atan2(pos.x - m.x, pos.z - m.z);
      } else {
        yaw = outwardYawFromTrack(pos.x, pos.z, track);
      }
    }

    const seen = new Set();
    const standEntries = [];
    for (const code of def.stands || []) {
      const s = standByKey.get(String(code).toUpperCase());
      if (!s || seen.has(s.spec.id)) continue;
      seen.add(s.spec.id);
      standEntries.push({
        id: s.spec.id,
        code: s.spec.code || s.spec.id,
        name: s.spec.name || s.spec.code || s.spec.id,
        nameEn: s.spec.nameEn || s.spec.name || s.spec.code || s.spec.id,
        color: mainColorOf(s.spec),
      });
    }

    const obj = {
      id: def.id,
      name: def.name,
      nameEn: def.nameEn,
      type: def.type,
      skipArch: Boolean(def.skipArch),
      compact: Boolean(def.compact),
      pos,
      yaw,
      stands: [...(def.stands || [])],
      standEntries,
      tip: def.tip || meta.tip,
      tipEn: def.tipEn || meta.tipEn,
      transit: def.transitId || def.id === 'metro11' ? meta.transit : meta.transit,
      transitEn: def.transitId || def.id === 'metro11' ? meta.transitEn : meta.transitEn,
      transitId: def.transitId || null,
      walkMinMap: { ...(def.walkMin || {}) },
    };
    gateMap.set(obj.id, obj);
    return obj;
  });

  // Main arrival plaza (null on Monaco so carnival tents never block tight streets)
  let mainPlaza = null;
  if (circuitId === 'sh') {
    const plazaP = V(SH_PLAZA_XN[0], SH_PLAZA_XN[1], 0);
    plazaP.y = safeGround(groundAt, plazaP.x, plazaP.z);
    const g1Pos = gateMap.get('gate1').pos;
    mainPlaza = { pos: plazaP, yaw: Math.atan2(g1Pos.x - plazaP.x, g1Pos.z - plazaP.z) };
  } else if (circuitId !== 'mc') {
    const mainGate = gates.find((g) => g.type === 'main') || gates[0];
    if (mainGate) {
      mainPlaza = { pos: mainGate.pos.clone(), yaw: mainGate.yaw };
    }
  }

  // Stand -> primary gate lookup for stand detail panel arrival card (no route ribbon)
  const standToGate = {};
  for (const g of gates) {
    if (g.type === 'transit') continue;
    for (const se of g.standEntries) {
      if (standToGate[se.id]) continue;
      const stObj = standByKey.get(String(se.id).toUpperCase());
      const distMeters = stObj?.center ? Math.round(g.pos.distanceTo(stObj.center)) : 0;
      const explicitMin = g.walkMinMap?.[se.code] ?? g.walkMinMap?.[se.id];
      const walkMin = Number.isFinite(explicitMin)
        ? explicitMin
        : Math.max(2, Math.round(distMeters / 75));
      standToGate[se.id] = {
        gate: g,
        transitGate: g.transitId ? gateMap.get(g.transitId) || null : null,
        walkMin,
        distMeters,
      };
    }
  }

  return { gates, standToGate, mainPlaza };
}
