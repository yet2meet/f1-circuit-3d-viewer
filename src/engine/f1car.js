// F1 赛车模型（2026/2027 规则比例）：车长 5.6 m、轴距 3.4 m、宽 1.9 m、轮径 0.72 m。
// 车身用“截面放样”生成：沿车长方向给出一串超椭圆截面（宽、高、中心高度），连成光滑的鼻锥—座舱—发动机盖。
// 支持静态模式（车库、维修楼复用）和动画模式（赛道上独立转动前/后轮、转向、DRS 襟翼、T-Cam、刹车卡钳与涂装贴花）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const WHEEL_POS = {
  fl: [0.80, 0.36, 1.72],
  fr: [-0.80, 0.36, 1.72],
  rl: [0.79, 0.36, -1.68],
  rr: [-0.79, 0.36, -1.68],
};
export const DRS_HINGE = [0, 0.98, -2.56];

/** 截面放样：sections = [{ z, w, h, y, p, x }]，p 为超椭圆指数（2=椭圆，越大越方） */
export function loft(sections, seg = 20) {
  const pos = [], idx = [];
  const ring = (s) => {
    const a = s.w / 2, b = s.h / 2, p = s.p ?? 2.6, x0 = s.x ?? 0;
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      pos.push(x0 + a * Math.sign(c) * Math.abs(c) ** (2 / p), s.y + b * Math.sign(sn) * Math.abs(sn) ** (2 / p), s.z);
    }
  };
  sections.forEach(ring);
  for (let k = 0; k < sections.length - 1; k++) {
    for (let i = 0; i < seg; i++) {
      const a = k * seg + i, b = k * seg + ((i + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  // 两端封口
  for (const [k, flip] of [[0, true], [sections.length - 1, false]]) {
    const s = sections[k], ci = pos.length / 3;
    pos.push(s.x ?? 0, s.y, s.z);
    for (let i = 0; i < seg; i++) {
      const a = k * seg + i, b = k * seg + ((i + 1) % seg);
      flip ? idx.push(ci, b, a) : idx.push(ci, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** 翼型截面沿 x 方向拉伸成翼片：chord 弦长、thick 厚度、aoa 迎角（弧度） */
function airfoil(span, chord, thick, aoa, x, y, z) {
  const s = new THREE.Shape();
  const n = 10;
  for (let i = 0; i <= n; i++) { const t = i / n; s.lineTo(t * chord, thick * 4 * t * (1 - t) * (1 - 0.3 * t)); }
  for (let i = n; i >= 0; i--) { const t = i / n; s.lineTo(t * chord, -thick * 0.6 * 4 * t * (1 - t)); }
  const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, curveSegments: 2 });
  g.translate(0, 0, -span / 2);
  g.rotateY(Math.PI / 2);   // 拉伸方向改为 x（翼展），弦长沿 -z
  g.rotateX(-aoa);          // 负值 = 后缘上翘
  g.translate(x, y, z);
  return g;
}

function tube(points, r, seg = 24) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(c, seg, r, 6, false).toNonIndexed();
}
function rod(a, b, r = 0.018) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, len, 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g.toNonIndexed();
}
function box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z).toNonIndexed();
}

/** 归一化所有几何体为 non-indexed，且仅保留一致的 position / normal / uv 属性 */
function clean(geos) {
  const norm = geos.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const pos = g.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i) * 0.5 + 0.5;
        uvs[i * 2 + 1] = pos.getZ(i) * 0.2 + 0.5;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    return g;
  });
  return mergeGeometries(norm, false);
}

/** 贴花平面：UV 映射到图集单元格内的 [u0..u1, vTop..vBot]（配合 flipY = false） */
function decalQuad(w, h, u0, u1, vTop, vBot) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, u0 + (u1 - u0) * u, vBot + (vTop - vBot) * v);
  }
  uv.needsUpdate = true;
  return g;
}

/** 轮胎几何体（居中于原点，轴沿 X） */
function tyreGeo(width, r = 0.36) {
  const pts = [];
  const ri = 0.235, rr = 0.06;
  pts.push(new THREE.Vector2(ri, -width / 2));
  for (let i = 0; i <= 6; i++) {
    const t = -Math.PI / 2 + (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - rr + Math.cos(t) * rr, -width / 2 + rr + Math.sin(t) * rr));
  }
  for (let i = 0; i <= 6; i++) {
    const t = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - rr + Math.cos(t) * rr, width / 2 - rr + Math.sin(t) * rr));
  }
  pts.push(new THREE.Vector2(ri, width / 2));
  const g = new THREE.LatheGeometry(pts, 28);
  g.rotateZ(Math.PI / 2);
  return g.toNonIndexed();
}

/** 18 英寸多辐轮毂罩（居中于原点，轴沿 X） */
function rimGeo(width) {
  const parts = [];
  // 外圈轮辋
  const barrel = new THREE.CylinderGeometry(0.236, 0.236, width * 0.94, 24);
  barrel.rotateZ(Math.PI / 2);
  parts.push(barrel);
  // 中心毂与锁紧螺母
  const hub = new THREE.CylinderGeometry(0.088, 0.088, width + 0.014, 16);
  hub.rotateZ(Math.PI / 2);
  parts.push(hub);
  const nut = new THREE.CylinderGeometry(0.042, 0.052, width + 0.036, 10);
  nut.rotateZ(Math.PI / 2);
  parts.push(nut);
  // 两侧多辐条雕塑感轮毂盖
  const spokes = 10;
  for (const s of [-1, 1]) {
    const sx = s * (width * 0.48);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.018, 0.034, 0.16);
      g.translate(sx, 0, 0.145);
      g.rotateX(a);
      parts.push(g);
    }
    const ring = new THREE.TorusGeometry(0.218, 0.014, 5, 24);
    ring.rotateY(Math.PI / 2);
    ring.translate(sx, 0, 0);
    parts.push(ring);
  }
  return clean(parts);
}

/** 胎侧 Pirelli 配方色环（居中于原点，轴沿 X） */
function stripeGeo(width) {
  const parts = [];
  for (const s of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.305, 0.013, 4, 36);
    g.rotateY(Math.PI / 2);
    g.translate(s * (width / 2 + 0.003), 0, 0);
    parts.push(g);
  }
  return clean(parts);
}

let staticCache = null;
let animCache = null;

/**
 * 车头朝 +z，地面 y = 0。
 * 默认返回静态集合：{ paint, secondary, accent, carbon, tyre, rim, stripe, helmet, visor }
 * opts.animated = true 时返回独立车轮与可动 DRS 襟翼等：
 *   { paint, secondary, accent, carbon, helmet, visor, tcam, caliper, decals,
 *     wheelFront: { tyre, rim, stripe }, wheelRear: { tyre, rim, stripe },
 *     drsFlap, WHEEL_POS, DRS_HINGE }
 */
export function f1CarGeometry(opts = {}) {
  const animated = !!opts.animated;
  if (animated && animCache) return animCache;
  if (!animated && staticCache) return staticCache;

  const FZ = WHEEL_POS.fl[2], RZ = WHEEL_POS.rl[2];

  // 主车身：雕塑感鼻锥 → 座舱 → 发动机盖 → 收紧车尾
  const body = loft([
    { z: 3.00, w: 0.14, h: 0.075, y: 0.255, p: 2.2 },
    { z: 2.66, w: 0.22, h: 0.14, y: 0.295, p: 2.4 },
    { z: 2.15, w: 0.34, h: 0.24, y: 0.375, p: 2.5 },
    { z: 1.55, w: 0.46, h: 0.36, y: 0.455, p: 2.6 },
    { z: 1.00, w: 0.58, h: 0.48, y: 0.515, p: 2.7 },
    { z: 0.52, w: 0.72, h: 0.56, y: 0.555, p: 3.0 },
    { z: 0.05, w: 0.80, h: 0.55, y: 0.545, p: 3.1 },
    { z: -0.45, w: 0.82, h: 0.66, y: 0.60, p: 3.0 },
    { z: -0.92, w: 0.60, h: 0.82, y: 0.67, p: 2.8 },
    { z: -1.48, w: 0.42, h: 0.58, y: 0.57, p: 2.6 },
    { z: -2.02, w: 0.28, h: 0.36, y: 0.46, p: 2.4 },
    { z: -2.48, w: 0.19, h: 0.21, y: 0.39, p: 2.2 },
  ]);

  // 鼻锥摄像头吊舱
  const noseCams = [-1, 1].map((s) => box(0.06, 0.032, 0.11, s * 0.16, 0.31, 2.38, 0, s * -0.12, 0));

  // 侵略性内切侧箱（左右）+ 顶部散热百叶
  const pods = [-1, 1].map((s) => loft([
    { z: 0.64, w: 0.28, h: 0.28, y: 0.46, x: s * 0.50, p: 3.2 },
    { z: 0.32, w: 0.46, h: 0.36, y: 0.47, x: s * 0.58, p: 3.4 },
    { z: -0.25, w: 0.49, h: 0.34, y: 0.45, x: s * 0.56, p: 3.2 },
    { z: -0.95, w: 0.35, h: 0.27, y: 0.40, x: s * 0.46, p: 2.8 },
    { z: -1.62, w: 0.17, h: 0.18, y: 0.34, x: s * 0.32, p: 2.4 },
  ], 16));
  const louvers = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      louvers.push(box(0.16, 0.014, 0.045, s * 0.54, 0.635 - i * 0.014, 0.16 - i * 0.15, 0.12, s * 0.16, 0));
    }
  }

  // 发动机盖鲨鱼鳍 + 顶部进气口
  const fin = loft([
    { z: -0.82, w: 0.032, h: 0.28, y: 0.96, p: 4 },
    { z: -1.25, w: 0.026, h: 0.32, y: 0.95, p: 4 },
    { z: -1.85, w: 0.022, h: 0.26, y: 0.89, p: 4 },
    { z: -2.18, w: 0.018, h: 0.14, y: 0.78, p: 4 },
  ], 10);
  const intake = loft([
    { z: -0.40, w: 0.26, h: 0.24, y: 1.00, p: 2.2 },
    { z: -0.58, w: 0.29, h: 0.26, y: 0.99, p: 2.2 },
  ], 14);

  // T-Cam 车载摄像头（车手 1 黑色、车手 2 荧光黄）
  const tcamParts = [
    box(0.035, 0.11, 0.06, 0, 1.15, -0.46),
    box(0.24, 0.026, 0.055, 0, 1.21, -0.46),
  ];

  // 内凹深色座舱 + 头枕护颈 + 方向盘（含 LED 指示条）
  const cockpitTub = box(0.46, 0.16, 0.86, 0, 0.69, -0.02);
  const headrest = loft([
    { z: -0.26, w: 0.34, h: 0.11, y: 0.79, p: 2.5 },
    { z: -0.44, w: 0.32, h: 0.13, y: 0.81, p: 2.5 },
  ], 12);
  const steering = [
    box(0.21, 0.085, 0.025, 0, 0.73, 0.26, -0.22),
    box(0.14, 0.014, 0.028, 0, 0.768, 0.262, -0.22),
  ];

  // 底板（俯视轮廓挤出）+ 底板边缘翼片
  const fs = new THREE.Shape();
  [
    [-0.45, 1.28], [0.45, 1.28], [0.74, 0.78], [0.80, -1.20],
    [0.62, -2.22], [-0.62, -2.22], [-0.80, -1.20], [-0.74, 0.78],
  ].forEach(([x, z], i) => (i ? fs.lineTo(x, -z) : fs.moveTo(x, -z)));
  const floor = new THREE.ExtrudeGeometry(fs, { depth: 0.036, bevelEnabled: false });
  floor.rotateX(-Math.PI / 2); floor.translate(0, 0.06, 0);
  const floorEdgeWings = [-1, 1].flatMap((s) => [
    box(0.065, 0.018, 1.25, s * 0.81, 0.085, -0.22, 0, 0, s * 0.18),
    box(0.032, 0.055, 0.55, s * 0.78, 0.105, -1.15, 0, s * -0.06, 0),
  ]);

  // 4 导流片后扩散器 + 中央排气管
  const diffuserStrakes = [-0.42, -0.14, 0.14, 0.42].map((dx) => box(0.022, 0.16, 0.42, dx, 0.15, -2.28, 0.28));
  const exhaust = (() => {
    const g = new THREE.CylinderGeometry(0.048, 0.056, 0.22, 12);
    g.rotateX(Math.PI / 2 - 0.12);
    return g.translate(0, 0.34, -2.42).toNonIndexed();
  })();

  // 前翼：4 片曲面翼片 + 轮廓端板 + 潜水翼（diveplanes）
  const fwCarbon = [
    airfoil(1.80, 0.30, 0.022, -0.04, 0, 0.085, 3.20),
    airfoil(1.72, 0.20, 0.017, -0.20, 0, 0.135, 3.00),
    airfoil(1.62, 0.16, 0.015, -0.36, 0, 0.185, 2.86),
    airfoil(1.50, 0.13, 0.013, -0.54, 0, 0.235, 2.74),
    box(0.03, 0.15, 0.09, 0.10, 0.18, 2.90),
    box(0.03, 0.15, 0.09, -0.10, 0.18, 2.90),
  ];
  const fwEndplates = [-1, 1].flatMap((s) => [
    box(0.024, 0.26, 0.54, s * 0.90, 0.19, 2.96, 0.04, s * -0.04, 0),
    box(0.075, 0.018, 0.26, s * 0.925, 0.24, 2.92, -0.22, 0, s * 0.28),
  ]);

  // 前轮导流眉（Wheel Brows / Wake Deflectors）
  const wheelBrows = [-1, 1].map((s) =>
    tube([
      [s * 0.62, 0.62, FZ + 0.30],
      [s * 0.72, 0.74, FZ + 0.14],
      [s * 0.75, 0.72, FZ - 0.18],
      [s * 0.68, 0.56, FZ - 0.36],
    ], 0.018, 12)
  );

  // 尾翼：主翼 + 梁翼 + 雕塑端板 + 鹅颈双支柱
  const rwCarbon = [
    airfoil(1.02, 0.30, 0.030, -0.12, 0, 0.84, -2.42),
    box(0.024, 0.44, 0.055, 0.06, 0.66, -2.40),
    box(0.024, 0.44, 0.055, -0.06, 0.66, -2.40),
    airfoil(0.84, 0.16, 0.016, -0.22, 0, 0.42, -2.30),
    box(1.02, 0.032, 0.44, 0, 0.15, -2.36, 0.32),
  ];
  const rwEndplates = [-1, 1].map((s) => box(0.024, 0.64, 0.66, s * 0.52, 0.78, -2.56, 0, 0, s * -0.03));

  // DRS 襟翼（相对铰链点 [0, 0.98, -2.56] 居中，绕 X 轴旋转向上开启）
  const drsFlapLocal = airfoil(1.00, 0.19, 0.020, -0.52, 0, 0.0, -0.06);

  // Halo + 气动后视镜
  const halo = [
    tube([
      [-0.27, 0.80, -0.38], [-0.30, 0.90, -0.05], [-0.18, 0.955, 0.25],
      [0, 0.965, 0.36], [0.18, 0.955, 0.25], [0.30, 0.90, -0.05], [0.27, 0.80, -0.38],
    ], 0.024, 30),
    tube([[0, 0.965, 0.36], [0, 0.86, 0.50], [0, 0.72, 0.60]], 0.026, 8),
  ];
  const mirrors = [-1, 1].flatMap((s) => [
    box(0.13, 0.048, 0.035, s * 0.48, 0.78, 0.42, 0, s * -0.15, 0),
    rod([s * 0.36, 0.66, 0.42], [s * 0.46, 0.76, 0.42], 0.011),
    rod([s * 0.52, 0.77, 0.41], [s * 0.54, 0.62, 0.38], 0.008),
  ]);

  // 悬挂（上下叉臂 + 推杆/拉杆）
  const susp = [];
  for (const [z, wx] of [[FZ, 0.80], [RZ, 0.79]]) for (const s of [-1, 1]) {
    const hub = [s * (wx - 0.12), 0.36, z];
    susp.push(rod([s * 0.20, 0.52, z + 0.25], [hub[0], 0.50, z]), rod([s * 0.20, 0.52, z - 0.25], [hub[0], 0.50, z]));
    susp.push(rod([s * 0.20, 0.30, z + 0.28], [hub[0], 0.24, z]), rod([s * 0.20, 0.30, z - 0.28], [hub[0], 0.24, z]));
    susp.push(rod([s * 0.22, 0.60, z - 0.10], [hub[0], 0.26, z], 0.014));
  }

  // 刹车卡钳（四个轮内侧可见）
  const calipers = [
    box(0.055, 0.13, 0.085, 0.69, 0.36, FZ - 0.14),
    box(0.055, 0.13, 0.085, -0.69, 0.36, FZ - 0.14),
    box(0.055, 0.12, 0.080, 0.67, 0.36, RZ + 0.14),
    box(0.055, 0.12, 0.080, -0.67, 0.36, RZ + 0.14),
  ];

  // 车手头盔与深色护目镜
  const helmet = new THREE.SphereGeometry(0.135, 16, 12).translate(0, 0.86, -0.12).toNonIndexed();
  const visor = new THREE.SphereGeometry(0.137, 16, 6, -0.9, 1.8, 1.25, 0.4).translate(0, 0.86, -0.12).toNonIndexed();

  // 涂装贴花 UV 面板（侧箱、鲨鱼鳍、尾翼正反面、鼻锥顶部），UV 严格限制在 [0..1, 0..1]
  // 单元格布局（flipY=false）：
  //   上带 v: 0.04..0.38 -> 侧箱赞助商与色带
  //   中带 v: 0.40..0.72 -> 鲨鱼鳍车手号码与队标
  //   下带 v: 0.74..0.97 -> 尾翼与鼻锥赞助商
  const decals = [
    // 左/右侧箱（面向 ±X）
    decalQuad(1.18, 0.22, 0.02, 0.98, 0.04, 0.38).rotateY(Math.PI / 2).translate(0.835, 0.48, -0.02),
    decalQuad(1.18, 0.22, 0.02, 0.98, 0.04, 0.38).rotateY(-Math.PI / 2).translate(-0.835, 0.48, -0.02),
    // 左/右鲨鱼鳍
    decalQuad(0.76, 0.21, 0.04, 0.96, 0.40, 0.72).rotateY(Math.PI / 2).translate(0.022, 0.96, -1.42),
    decalQuad(0.76, 0.21, 0.04, 0.96, 0.40, 0.72).rotateY(-Math.PI / 2).translate(-0.022, 0.96, -1.42),
    // 尾翼前/后面
    decalQuad(0.92, 0.16, 0.04, 0.96, 0.74, 0.96).translate(0, 0.87, -2.26),
    decalQuad(0.92, 0.16, 0.04, 0.96, 0.74, 0.96).rotateY(Math.PI).translate(0, 0.90, -2.72),
    // 鼻锥顶部
    decalQuad(0.24, 0.56, 0.06, 0.94, 0.74, 0.96).rotateX(-Math.PI / 2 + 0.15).translate(0, 0.455, 1.98),
  ];

  // 前轮（宽 0.30）、后轮（宽 0.375）
  const wfTyre = tyreGeo(0.30), wfRim = rimGeo(0.30), wfStripe = stripeGeo(0.30);
  const wrTyre = tyreGeo(0.375), wrRim = rimGeo(0.375), wrStripe = stripeGeo(0.375);

  const paintGeo = clean([body, ...pods, ...noseCams, ...louvers]);
  const secondaryGeo = clean([fin, headrest, ...halo]);
  const accentGeo = clean([...fwEndplates, ...rwEndplates]);
  const carbonGeo = clean([
    floor, ...floorEdgeWings, intake, cockpitTub, ...steering,
    ...diffuserStrakes, exhaust, ...fwCarbon, ...wheelBrows,
    ...rwCarbon, ...mirrors, ...susp,
  ]);
  const tcamGeo = clean(tcamParts);
  const caliperGeo = clean(calipers);
  const drsFlapGeo = clean([drsFlapLocal]);

  if (animated) {
    animCache = {
      paint: paintGeo,
      secondary: secondaryGeo,
      accent: accentGeo,
      carbon: carbonGeo,
      helmet: clean([helmet]),
      visor: clean([visor]),
      tcam: tcamGeo,
      caliper: caliperGeo,
      decals: clean(decals),
      wheelFront: { tyre: clean([wfTyre]), rim: wfRim, stripe: wfStripe },
      wheelRear: { tyre: clean([wrTyre]), rim: wrRim, stripe: wrStripe },
      drsFlap: drsFlapGeo,
      WHEEL_POS,
      DRS_HINGE,
    };
    return animCache;
  }

  // 静态合并模式（车库、维修楼复用）
  const placedTyres = [], placedRims = [], placedStripes = [];
  for (const [k, pos] of Object.entries(WHEEL_POS)) {
    const isFront = k.startsWith('f');
    const t = (isFront ? wfTyre : wrTyre).clone().translate(pos[0], pos[1], pos[2]);
    const r = (isFront ? wfRim : wrRim).clone().translate(pos[0], pos[1], pos[2]);
    const st = (isFront ? wfStripe : wrStripe).clone().translate(pos[0], pos[1], pos[2]);
    placedTyres.push(t);
    placedRims.push(r);
    placedStripes.push(st);
  }
  const placedDrs = drsFlapLocal.clone().translate(DRS_HINGE[0], DRS_HINGE[1], DRS_HINGE[2]);
  staticCache = {
    paint: paintGeo,
    secondary: clean([secondaryGeo, tcamGeo]),
    accent: accentGeo,
    carbon: clean([carbonGeo, placedDrs, caliperGeo]),
    tyre: clean(placedTyres),
    rim: clean(placedRims),
    stripe: clean(placedStripes),
    helmet: clean([helmet]),
    visor: clean([visor]),
  };
  return staticCache;
}

let carbonTexCache = null;
/** 128×128 编织碳纤维纹理 */
export function carbonTexture() {
  if (carbonTexCache) return carbonTexCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#141518';
  g.fillRect(0, 0, 128, 128);
  const step = 8;
  for (let y = 0; y < 128; y += step) {
    for (let x = 0; x < 128; x += step) {
      const odd = ((x / step) + (y / step)) % 2 === 0;
      const grad = g.createLinearGradient(x, y, x + step, y + step);
      if (odd) {
        grad.addColorStop(0, '#1e2026');
        grad.addColorStop(0.5, '#2b2e36');
        grad.addColorStop(1, '#121316');
      } else {
        grad.addColorStop(0, '#111215');
        grad.addColorStop(0.5, '#1b1d22');
        grad.addColorStop(1, '#262930');
      }
      g.fillStyle = grad;
      g.fillRect(x, y, step, step);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  carbonTexCache = tex;
  return tex;
}

// One transparent quad for the floor, diffuser, wings and all four tyres.
// Canvas coordinates follow the local X/Z axes of the 3.2 x 6.6 m plane.
const contactMaps = new WeakMap();
export function carShadowTex(wheels = WHEEL_POS) {
  if (contactMaps.has(wheels)) return contactMaps.get(wheels);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 528;
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.scale(80, 80);
  function patch(x, z, rx, rz, strength) {
    g.save();
    g.translate(x, z);
    g.scale(rx, rz);
    const shade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [u, a] of [[0, 1], [0.42, 0.84], [0.75, 0.25], [1, 0]]) {
      shade.addColorStop(u, `rgba(3,5,9,${strength * a})`);
    }
    g.fillStyle = shade;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  patch(0, -0.25, 1.54, 2.85, 0.75);
  patch(0, -0.48, 1.11, 2.46, 0.81);
  patch(0, -2.12, 1.16, 0.95, 0.66);
  patch(0, 2.35, 1.21, 0.68, 0.60);
  for (const [x, , z] of Object.values(wheels)) {
    patch(x, z, 0.53, 0.76, 0.70);
    patch(x, z, 0.30, 0.35, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  contactMaps.set(wheels, tex);
  return tex;
}

function fitImg(img, maxW, maxH) {
  const k = Math.min(maxW / img.width, maxH / img.height);
  return [img.width * k, img.height * k];
}

function lum(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function drawCell(g, x, y, w, h, team, driver, logo, isFull) {
  const [c0, c1, c2] = team.livery || [team.color, '#1b1b1f', team.color];
  const sp = team.sponsors || { sidepod: team.name.toUpperCase(), wing: 'F1', nose: 'PIRELLI' };
  const textCol = lum(c0) > 0.45 ? '#111418' : '#f8f9fa';

  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // 底色（透明边距仅极小，配合 alphaTest）
  g.clearRect(x, y, w, h);

  // 上带：侧箱赞助商与涂装斜带（v: 0.04..0.38）
  const y1 = y + h * 0.04, h1 = h * 0.34;
  g.fillStyle = c0;
  g.fillRect(x, y1, w, h1);
  g.fillStyle = c1;
  g.beginPath();
  g.moveTo(x + w * 0.62, y1 + h1);
  g.lineTo(x + w * 0.78, y1);
  g.lineTo(x + w, y1);
  g.lineTo(x + w, y1 + h1);
  g.closePath();
  g.fill();
  g.fillStyle = c2;
  g.beginPath();
  g.moveTo(x + w * 0.56, y1 + h1);
  g.lineTo(x + w * 0.72, y1);
  g.lineTo(x + w * 0.76, y1);
  g.lineTo(x + w * 0.60, y1 + h1);
  g.closePath();
  g.fill();
  g.fillStyle = textCol;
  g.font = `900 ${Math.round(h1 * 0.46)}px "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(sp.sidepod, x + w * 0.06, y1 + h1 * 0.52, w * 0.56);
  // 右侧车手号码徽章
  g.fillStyle = lum(c1) > 0.45 ? '#111418' : '#ffffff';
  g.font = `900 ${Math.round(h1 * 0.50)}px "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'right';
  g.fillText(String(driver.num), x + w * 0.94, y1 + h1 * 0.52);

  // 中带：鲨鱼鳍（v: 0.40..0.72）
  const y2 = y + h * 0.40, h2 = h * 0.32;
  g.fillStyle = c1;
  g.fillRect(x, y2, w, h2);
  g.fillStyle = c2;
  g.fillRect(x, y2 + h2 - 8, w, 8);
  let nx = x + w * 0.06;
  if (logo) {
    const [lw, lh] = fitImg(logo, w * 0.34, h2 * 0.72);
    if (isFull || lum(c1) > 0.45) {
      g.drawImage(logo, nx, y2 + (h2 - lh) / 2, lw, lh);
    } else {
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.ceil(lw));
      off.height = Math.max(1, Math.ceil(lh));
      const oc = off.getContext('2d');
      oc.drawImage(logo, 0, 0, lw, lh);
      oc.globalCompositeOperation = 'source-in';
      oc.fillStyle = '#ffffff';
      oc.fillRect(0, 0, lw, lh);
      g.drawImage(off, nx, y2 + (h2 - lh) / 2);
    }
    nx += lw + 18;
  } else {
    g.fillStyle = lum(c1) > 0.45 ? '#111418' : '#ffffff';
    g.font = `800 ${Math.round(h2 * 0.34)}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'left';
    g.fillText(driver.code, nx, y2 + h2 * 0.52);
  }
  g.fillStyle = lum(c1) > 0.45 ? '#111418' : '#ffffff';
  g.font = `900 ${Math.round(h2 * 0.72)}px "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'right';
  g.fillText(String(driver.num), x + w * 0.94, y2 + h2 * 0.52);

  // 下带：尾翼与鼻锥（v: 0.74..0.97）
  const y3 = y + h * 0.74, h3 = h * 0.23;
  g.fillStyle = c0;
  g.fillRect(x, y3, w, h3);
  g.fillStyle = c2;
  g.fillRect(x, y3, w, 6);
  g.fillStyle = textCol;
  g.font = `800 ${Math.round(h3 * 0.46)}px "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'left';
  g.fillText(sp.wing, x + w * 0.06, y3 + h3 * 0.54, w * 0.46);
  g.textAlign = 'right';
  g.fillText(sp.nose, x + w * 0.94, y3 + h3 * 0.54, w * 0.38);

  g.restore();
}

const liveryAtlasCache = new Map();

/**
 * 构建 2048×1024 的 4×6 涂装贴花图集（最多 24 辆车，每车 1 格）。
 * 索引顺序与 cars.js 一致：i = 0..n-1, team = teams[i % teams.length], dIdx = Math.floor(i / teams.length)。
 */
export function buildLiveryAtlas(teams, brand = null) {
  const key = `${teams.map((t) => t.id || t.name).join(',')}|${brand ? 1 : 0}`;
  const cached = liveryAtlasCache.get(key);
  if (cached) return cached;

  const W = 2048, H = 1024, COLS = 4, ROWS = 6;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  liveryAtlasCache.set(key, tex);

  const rosterLen = Math.min(COLS * ROWS, teams.length * 2);
  const logoCache = new Map();

  const renderCell = (i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const x = Math.round((col * W) / COLS);
    const w = Math.round(((col + 1) * W) / COLS) - x;
    const y = Math.round((row * H) / ROWS);
    const h = Math.round(((row + 1) * H) / ROWS) - y;
    const team = teams[i % teams.length];
    const dIdx = Math.floor(i / teams.length);
    const driver = team.drivers?.[dIdx] || { num: i + 1, code: team.name.slice(0, 3).toUpperCase() };
    const isFull = !!brand?.fullColor?.includes(team.id);
    drawCell(g, x, y, w, h, team, driver, logoCache.get(team.id) || null, isFull);
  };

  for (let i = 0; i < rosterLen; i++) renderCell(i);
  tex.needsUpdate = true;

  // 异步加载品牌车队标志，加载完成后仅重绘对应单元格
  if (brand?.teams) {
    for (const team of teams) {
      const file = brand.teams[team.id];
      if (!file) continue;
      const img = new Image();
      img.onload = () => {
        logoCache.set(team.id, img);
        for (let i = 0; i < rosterLen; i++) {
          if (teams[i % teams.length] === team) renderCell(i);
        }
        tex.needsUpdate = true;
      };
      img.src = './brand/' + file;
    }
  }
  return tex;
}

/** 材质（每支车队一套涂装：主色 / 副色 / 点缀色） */
export function carMaterials(team, floodlit) {
  const L = team.livery || [team.color, '#1b1b1f', team.color];
  const paint = (c, r = 0.30) => floodlit(new THREE.MeshPhysicalMaterial({ color: c, roughness: r, metalness: 0.38, clearcoat: 0.85, clearcoatRoughness: 0.14 }), 0.6);
  return {
    paint: paint(L[0]),
    secondary: paint(L[1]),
    accent: paint(L[2]),
    carbon: floodlit(new THREE.MeshStandardMaterial({ color: '#1a1c20', map: carbonTexture(), roughness: 0.40, metalness: 0.42 }), 0.15),
    tyre: new THREE.MeshStandardMaterial({ color: '#18191b', roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: '#2b2e33', roughness: 0.32, metalness: 0.82 }),
    stripe: new THREE.MeshStandardMaterial({ color: team.compound || '#e10600', roughness: 0.58 }),
    helmet: paint('#f4f4f4', 0.24),
    visor: new THREE.MeshStandardMaterial({ color: '#0d0f14', roughness: 0.08, metalness: 0.92 }),
    tcam: new THREE.MeshStandardMaterial({ color: '#181a1f', roughness: 0.4, metalness: 0.3 }),
    caliper: new THREE.MeshStandardMaterial({ color: '#d82020', roughness: 0.38, metalness: 0.55 }),
  };
}
