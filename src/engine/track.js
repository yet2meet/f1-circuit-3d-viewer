import * as THREE from 'three';
import { V, makePath, ribbon, wall, smooth, std, canvasTex, floodlit } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { asGround } from './osm.js';
import { groundDetail } from './textures.js';
import { createBarrierBannerTexture } from './sponsors.js';
import { buildRoadbed } from './track-bed.js';

export const HW = 7.5; // 上海赛道半宽（真实路面宽约 13–15 m）；其他赛道由档案的 hw 指定

/**
 * 生成赛道。cfg（由各赛道档案提供）：
 *   points   赛道中心线 [[x, n], …]（闭合）
 *   pit      维修通道折线 [[x, n], …]；赛道右侧靠近它的一段不设护墙
 *   hw       赛道半宽（米）
 *   runoff   true = 弯道外侧有草坪与砂石缓冲区（专用赛道）；false = 街道赛，护墙紧贴路面
 *   ads      护墙标识带：[[背景色, 文字色, 文字], …]
 *   kerbCurv 弯道路肩的曲率阈值
 *   setTrackHeights(points) 在横向宽度采样后设置渲染用标高
 *   finishAsphalt(material, path, uvMetres) 材质生成后的赛道专用设置
 *   skipEdgeLine(i, side, track) 按采样点和侧别省略赛道白边线
 *   skipPitSideKerb(i, track) 额外清除维修通道一侧的路肩
 */
export function buildTrack(scene, cfg) {
  const { points: TRACK_POINTS, pit: OSM_PIT, hw = 7.5, runoff = true, ads, kerbCurv = 0.005, pitSide = 'right' } = cfg;
  const pitLeft = pitSide === 'left'; // 维修通道在行驶方向的左侧还是右侧（上海在右，滨海湾在左）
  const HW = hw;
  const WG = cfg.wallGap ?? (runoff ? 6 : 1.7); // 护墙离路面边缘的距离
  const source = TRACK_POINTS.map(([x, n, y]) => V(x, n, y));
  const curve = new THREE.CatmullRomCurve3(source, true, 'centripetal');
  const N = 1600;
  curve.arcLengthDivisions = 20000; // 默认 200 段对 5.4 km 太粗，会让采样点间距从 0.2 m 到 14 m 不等
  const pts = curve.getSpacedPoints(N);
  pts.pop();
  if (cfg.elevationSmoothing) {
    const raw = pts.map(p => p.y);
    const heights = smooth(smooth(raw, cfg.elevationSmoothing), cfg.elevationSmoothing);
    pts.forEach((p, i) => { p.y = heights[i]; });
  }
  const widths = cfg.halfWidth ? smooth(pts.map(p => cfg.halfWidth(p, source)), 6) : null;
  cfg.setTrackHeights?.(pts);
  const path = makePath(pts, true);
  const widthAt = i => widths?.[i] ?? HW;

  // 有符号曲率（负 = 右弯）
  const raw = new Float32Array(N);
  const ds = path.total / N;
  for (let i = 0; i < N; i++) {
    const a = path.tan[(i - 1 + N) % N], b = path.tan[(i + 1) % N];
    const cr = a.z * b.x - a.x * b.z;
    raw[i] = Math.asin(THREE.MathUtils.clamp(cr, -1, 1)) / (2 * ds);
  }
  const curv = smooth(raw, 6);

  // 缓冲区（砂石）宽度：只在弯道外侧
  const gl = new Float32Array(N), gr = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = curv[i];
    const w = runoff ? THREE.MathUtils.clamp((Math.abs(k) - 0.0045) * 3200, 0, 28) : 0;
    if (k < 0) gl[i] = w; else gr[i] = w;
  }
  const gwL = smooth(gl, 22), gwR = smooth(gr, 22);
  if (cfg.runoffScale !== undefined) for (const buffer of [gwL, gwR]) {
    for (let i = 0; i < N; i++) buffer[i] *= cfg.runoffScale;
  }

  // 维修区一侧（大直道东侧）不设护墙
  // 维修区一侧：离真实维修通道 24 m 以内的右侧不设护墙（维修墙由 venue.js 单独生成）
  const pitPts = (OSM_PIT || []).map(([x, n]) => [x, -n]);
  const nearPit = new Uint8Array(N);
  const kerbPit = new Uint8Array(N); // 维修区一侧的路肩会压到维修通道路面（维修区出口并线段）
  const _pitD = (x, z) => {
    let bd = Infinity;
    if (pitPts.length < 2) return bd;
    for (let m = 0; m < pitPts.length - 1; m++) {
      const [ax, az] = pitPts[m], [bx, bz] = pitPts[m + 1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const tt = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      bd = Math.min(bd, Math.hypot(x - ax - dx * tt, z - az - dz * tt));
    }
    return bd;
  };
  for (let k = 0; k < N; k++) {
    const P = pts[k], n = path.nor[k];
    if (_pitD(P.x, P.z) < 24) nearPit[k] = 1;
    const ps = pitLeft ? 1 : -1;
    if (_pitD(P.x + n.x * ps * (widthAt(k) + 1), P.z + n.z * ps * (widthAt(k) + 1)) < 7.5) kerbPit[k] = 1;
  }
  const pitZone = (k) => nearPit[k] === 1;

  const track = {
    path, pts, tan: path.tan, nor: path.nor, dist: path.dist, total: path.total, N, curv, gwL, gwR, pitZone, pitLeft, hw: HW, widthAt,
    nearest(x, z) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < N; i++) {
        const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    },
    distTo(x, z, step = 4) {
      let bd = Infinity;
      for (let i = 0; i < N; i += step) {
        const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz;
        if (d < bd) bd = d;
      }
      return Math.sqrt(bd);
    },
  };

  const g = new THREE.Group();
  g.name = 'track';
  cfg.prepareGround?.(track);
  const skipScenery = i => Boolean(cfg.skipScenery?.(i % N, track));
  track.skipScenery = skipScenery;
  track.runoff = runoff;
  track.wallGap = WG;
  track.circuitId = cfg.circuitId;
  const off = (side, extra, widths) => i => side * (widthAt(i) + extra + (widths?.[i] ?? 0));

  // A raised circuit has one design grade from kerb to barrier. The DEM
  // describes the underlying hillside, sometimes an entirely different street.
  const surfaceHeight = cfg.raisedRoadbed ? undefined : cfg.groundHeight;
  if (cfg.raisedRoadbed) buildRoadbed(g, track, cfg.groundHeight);

  // 修剪草坪带（夜间被灯光照亮）
  const vergeTex = canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = cfg.vergeColor || '#86ba69'; c.fillRect(0, 0, w, h);
    c.fillStyle = cfg.vergeColor || '#92c375'; c.fillRect(0, 0, w / 2, h);
  }, [1, 1]);
  const verge = new THREE.Mesh(
    ribbon(path, { offA: off(1, 13, gwL), offB: off(-1, 13, gwR), y: 0.05, uv: 24, heightAt: cfg.groundHeight, skip: skipScenery }),
    groundDetail(floodlit(new THREE.MeshStandardMaterial({ map: vergeTex, roughness: 1 }), 0.25), 'grass', { size: 3, k: 0.8 })
  );
  if (runoff && !cfg.groundHeight) g.add(asGround(verge, -1.5));
  else { verge.geometry.dispose(); verge.material.map.dispose(); verge.material.dispose(); }

  // 砂石缓冲区
  const gravelMat = cfg.runoffMaterial ??
    groundDetail(std('#dcc189', { roughness: 1 }, 0.3), 'gravel', { size: 2.2, k: 1.0, mk: 0.14 });
  const gravelL = new THREE.Mesh(ribbon(path, { offA: off(1, 3.5, gwL), offB: off(1, 3.5), y: 0.1, heightAt: surfaceHeight, skip: skipScenery }), gravelMat);
  const gravelR = new THREE.Mesh(ribbon(path, { offA: off(-1, 3.5), offB: off(-1, 3.5, gwR), y: 0.1, heightAt: surfaceHeight, skip: skipScenery }), gravelMat);
  if (runoff) g.add(asGround(gravelL, -1.4), asGround(gravelR, -1.4));

  // 沥青路面
  const asphaltTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#34363b'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 40 + Math.random() * 35;
      c.fillStyle = `rgba(${v},${v},${v + 3},0.5)`;
      c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    // 行车线橡胶痕
    const gr2 = c.createLinearGradient(0, 0, 0, h);
    gr2.addColorStop(0.2, 'rgba(0,0,0,0)'); gr2.addColorStop(0.5, 'rgba(0,0,0,0.28)'); gr2.addColorStop(0.8, 'rgba(0,0,0,0)');
    c.fillStyle = gr2; c.fillRect(0, 0, w, h);
  }, [1, 1]);
  const uvMetres = 16;
  const asphalt = new THREE.Mesh(
    ribbon(path, { offA: widthAt, offB: off(-1, 0), y: 0.16, uv: uvMetres }),
    groundDetail(floodlit(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.92 }), 0.55), 'asphalt', { size: 3, k: 0.7, mk: 0.12 })
  );
  asphalt.name = 'circuit-asphalt';
  cfg.finishAsphalt?.(asphalt.material, path, uvMetres);
  g.add(asGround(asphalt, -1.2));
  if (cfg.groundHeight) asphalt.material.depthWrite = true;

  // 动态赛车线橡胶痕 & 重刹抱死胎痕叠加层（依据曲率与入弯减速区调制透明度）
  {
    const rubberGeo = ribbon(path, { offA: i => widthAt(i) * 0.72, offB: i => -widthAt(i) * 0.72, y: 0.172, uv: 20, heightAt: surfaceHeight, skip: skipScenery });
    const count = rubberGeo.attributes.position.count;
    const rgba = new Float32Array(count * 4);
    const numRows = Math.floor(count / 2);
    for (let r = 0; r < numRows; r++) {
      const i = r % N;
      const kAbs = Math.abs(curv[i]);
      // 检查前方入弯曲率增长（重刹区）
      const ahead = Math.abs(curv[(i + 10) % N]);
      const ahead2 = Math.abs(curv[(i + 20) % N]);
      const braking = Math.max(0, (Math.max(ahead, ahead2) - kAbs) * 180);
      const apexLoad = THREE.MathUtils.clamp((kAbs - 0.0025) * 130, 0, 1);
      const alpha = THREE.MathUtils.clamp(0.14 + apexLoad * 0.42 + braking * 0.32, 0.1, 0.72);
      // 偏向弯心侧加深
      const sideBias = curv[i] > 0 ? 0.12 : curv[i] < 0 ? -0.12 : 0;
      const aL = THREE.MathUtils.clamp(alpha * (0.85 + sideBias), 0.08, 0.78);
      const aR = THREE.MathUtils.clamp(alpha * (0.85 - sideBias), 0.08, 0.78);
      const base = r * 8;
      // Left vertex
      rgba[base] = 1; rgba[base + 1] = 1; rgba[base + 2] = 1; rgba[base + 3] = aL;
      // Right vertex
      rgba[base + 4] = 1; rgba[base + 5] = 1; rgba[base + 6] = 1; rgba[base + 7] = aR;
    }
    rubberGeo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    const rubberTex = canvasTex(128, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.28, 'rgba(8,10,12,0.55)');
      grad.addColorStop(0.5, 'rgba(5,6,8,0.85)');
      grad.addColorStop(0.72, 'rgba(8,10,12,0.55)');
      grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, w, h);
      // 细微刹车纵痕
      c.fillStyle = 'rgba(0,0,0,0.28)';
      for (let s = 0; s < 14; s++) {
        c.fillRect(Math.random() * w, h * (0.22 + Math.random() * 0.56), 14 + Math.random() * 44, 1.5);
      }
    }, [1, 1]);
    const rubberMat = new THREE.MeshStandardMaterial({
      color: '#101216',
      map: rubberTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      roughness: 0.52,
      metalness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const rubberMesh = asGround(new THREE.Mesh(rubberGeo, rubberMat), -1.12);
    rubberMesh.name = 'racing-line-rubber';
    g.add(rubberMesh);
  }

  // 白色边线
  const lineMat = std('#f4f4f4', { roughness: 0.6 }, 0.9);
  for (const side of [1, -1]) {
    const offsets = side > 0 ? { offA: off(1, -0.35), offB: off(1, -0.8) } : { offA: off(-1, -0.8), offB: off(-1, -0.35) };
    if (!cfg.skipEdgeLine) {
      g.add(asGround(new THREE.Mesh(ribbon(path, { ...offsets, y: 0.2 }), lineMat), -1.05));
      continue;
    }
    let start = -1;
    for (let i = 0; i <= N + 1; i++) {
      const draw = i <= N && !cfg.skipEdgeLine(i % N, side, track);
      if (draw && start < 0) start = i;
      if (!draw && start >= 0) {
        if (i - start > 1) g.add(asGround(new THREE.Mesh(ribbon(path, { ...offsets, y: 0.2, from: start, to: i - 1 }), lineMat), -1.05));
        start = -1;
      }
    }
  }

  // 红白锯齿路肩（含 3D 立体阴影、排水沟与橡胶胎痕）+ 专用赛道绿草皮镶边 + 弯心橙黄防切弯柱
  const kerbTex = canvasTex(128, 32, (c, w, h) => {
    c.fillStyle = '#f3f3f0'; c.fillRect(0, 0, w, h);
    // 锯齿状红块 + 轻微斜边阴影营造立体感
    c.fillStyle = '#d42222';
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(w * 0.56, 0); c.lineTo(w * 0.44, h); c.lineTo(0, h);
    c.closePath(); c.fill();
    // 排水凹槽纹理
    for (let gx = 4; gx < w; gx += 16) {
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.fillRect(gx, 0, 2, h);
      c.fillStyle = 'rgba(255,255,255,0.25)';
      c.fillRect(gx + 2, 0, 1.5, h);
    }
    // 胎痕磨损
    for (let i = 0; i < 240; i++) {
      c.fillStyle = `rgba(18,18,22,${Math.random() * 0.16})`;
      c.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 9, 1.5);
    }
    // 边缘压暗增加层次
    c.fillStyle = 'rgba(0,0,0,0.26)'; c.fillRect(0, 0, w, 2.5);
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(0, h * 0.45, w, 2);
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(0, h - 2.5, w, 2.5);
  }, [1, 1]);
  const kerbMat = floodlit(new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.66 }), 0.9);
  const astroMat = groundDetail(floodlit(new THREE.MeshStandardMaterial({ color: '#2b6430', roughness: 0.92 }), 0.45), 'grass', { size: 1.5, k: 0.55 });
  const bollardSpots = [];
  const isKerb = (i) => Math.abs(curv[i]) > kerbCurv;
  let start = 0;
  while (start < N && isKerb(start)) start++;
  for (let k = start; k < start + N; k++) {
    if (!isKerb(k % N)) continue;
    let e = k;
    while (isKerb((e + 1) % N) && e - k < N) e++;
    const a = Math.max(k - 4, start), b = e + 4;
    for (const side of [1, -1]) {
      const offs = side > 0 ? { offA: off(1, 2.2), offB: off(1, -0.2) } : { offA: off(-1, -0.2), offB: off(-1, 2.2) };
      const astroOffs = side > 0 ? { offA: off(1, 3.35), offB: off(1, 2.15) } : { offA: off(-1, 2.15), offB: off(-1, 3.35) };
      if ((side > 0) !== pitLeft) { // 不是维修区一侧：整段路肩
        g.add(asGround(new THREE.Mesh(ribbon(path, { ...offs, y: 0.18, uv: 5, from: a, to: b, skip: skipScenery }), kerbMat), -1.0));
        if (runoff) g.add(asGround(new THREE.Mesh(ribbon(path, { ...astroOffs, y: 0.168, uv: 6, from: a, to: b, skip: skipScenery }), astroMat), -1.03));
      } else {
        // 维修区一侧：跳过与维修通道重叠的部分
        const skip = (i) => skipScenery(i) || kerbPit[i % N] || cfg.skipPitSideKerb?.(i % N, track);
        for (let s0 = a; s0 <= b; s0++) {
          if (skip(s0)) continue;
          let s1 = s0;
          while (s1 < b && !skip(s1 + 1)) s1++;
          if (s1 > s0) {
            g.add(asGround(new THREE.Mesh(ribbon(path, { ...offs, y: 0.18, uv: 5, from: s0, to: s1 }), kerbMat), -1.0));
            if (runoff) g.add(asGround(new THREE.Mesh(ribbon(path, { ...astroOffs, y: 0.168, uv: 6, from: s0, to: s1 }), astroMat), -1.03));
          }
          s0 = s1;
        }
      }
    }
    // 急弯内侧弯心放置橙黄防切弯柱（Apex Bollards）
    if (runoff) {
      let peakIdx = k % N, peakVal = 0;
      for (let j = k; j <= e; j++) {
        const av = Math.abs(curv[j % N]);
        if (av > peakVal) { peakVal = av; peakIdx = j % N; }
      }
      if (peakVal > 0.0082 && !skipScenery(peakIdx)) {
        const insideSide = curv[peakIdx] > 0 ? 1 : -1;
        if (!((insideSide > 0) === pitLeft && (kerbPit[peakIdx] || pitZone(peakIdx)))) {
          for (const dStep of [-2, 0, 2]) {
            const bi = (peakIdx + dStep + N) % N;
            if (skipScenery(bi)) continue;
            const lat = off(insideSide, 2.38)(bi);
            bollardSpots.push(pts[bi].x + path.nor[bi].x * lat, pts[bi].y + 0.18, pts[bi].z + path.nor[bi].z * lat);
          }
        }
      }
    }
    k = e;
  }

  if (bollardSpots.length) {
    const bGeo = new THREE.CylinderGeometry(0.085, 0.1, 0.72, 10);
    bGeo.translate(0, 0.36, 0);
    const bTex = canvasTex(32, 64, (c, w, h) => {
      c.fillStyle = '#ff6a00'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#facc15'; c.fillRect(0, h * 0.2, w, h * 0.18);
      c.fillStyle = '#f8fafc'; c.fillRect(0, h * 0.56, w, h * 0.14);
    });
    const bMat = floodlit(new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.45 }), 0.7);
    const bollards = new THREE.InstancedMesh(bGeo, bMat, bollardSpots.length / 3);
    const bm = new THREE.Matrix4(), bp = new THREE.Vector3(), bq = new THREE.Quaternion(), bOne = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < bollardSpots.length / 3; i++) {
      bollards.setMatrixAt(i, bm.compose(bp.set(bollardSpots[i * 3], bollardSpots[i * 3 + 1], bollardSpots[i * 3 + 2]), bq, bOne));
    }
    g.add(bollards);
  }

  // 护墙：内侧面使用真实 F1 官方赞助商高清标识带，外侧面使用素色背板（消除透过背面看到的镜像文字）
  // 街道赛（!runoff）补齐白边线到护墙之间的沥青路肩与混凝土基座，彻底封死墙底缝隙避免穿模透景
  if (!runoff && !cfg.raisedRoadbed) {
    const apronMat = groundDetail(
      floodlit(std('#2c2f36', { roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.45),
      'asphalt',
      { size: 3, k: 0.5, mk: 0.1 },
    );
    const apronL = new THREE.Mesh(
      ribbon(path, { offA: off(1, WG + 0.55, gwL), offB: off(1, -0.15), y: 0.145, uv: 10, heightAt: cfg.groundHeight, skip: i => skipScenery(i) || (pitLeft && pitZone(i)) }),
      apronMat,
    );
    const apronR = new THREE.Mesh(
      ribbon(path, { offA: off(-1, -0.15), offB: off(-1, WG + 0.55, gwR), y: 0.145, uv: 10, heightAt: cfg.groundHeight, skip: i => skipScenery(i) || (!pitLeft && pitZone(i)) }),
      apronMat,
    );
    apronL.receiveShadow = apronR.receiveShadow = true;
    g.add(apronL, apronR);
  }
  // wall() 顶点绕序法线 = (+Y) × (+tan) = +nor（指向行进方向左侧），因此左护墙内侧为 BackSide，右护墙内侧为 FrontSide
  const adTex = createBarrierBannerTexture(cfg.circuitId || 'sh', ads);
  const wallMatL = floodlit(new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: adTex,
    roughness: 0.52,
    metalness: 0.08,
    side: THREE.BackSide,
  }), 0.72);
  const wallMatR = floodlit(new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: adTex,
    roughness: 0.52,
    metalness: 0.08,
    side: THREE.FrontSide,
  }), 0.72);
  const wallBackL = std('#232830', { roughness: 0.85, metalness: 0.1, side: THREE.FrontSide }, 0.25);
  const wallBackR = std('#232830', { roughness: 0.85, metalness: 0.1, side: THREE.BackSide }, 0.25);
  const barrierSkip = (i, side) => skipScenery(i) || cfg.skipBarrier?.(i % N, side, track)
    || ((side > 0) === pitLeft && pitZone(i));
  const wlGeo = wall(path, { off: off(1, WG, gwL), h: 1.32, to: N, skip: i => barrierSkip(i, 1), uv: 28 });
  // 右侧护墙从赛道看过去方向相反，贴图反向，文字才不会镜像
  const wrGeo = wall(path, { off: off(-1, WG, gwR), h: 1.32, to: N, skip: i => barrierSkip(i, -1), uv: -28 });
  const wl = new THREE.Mesh(wlGeo, wallMatL);
  const wr = new THREE.Mesh(wrGeo, wallMatR);
  const wlBack = new THREE.Mesh(wlGeo, wallBackL);
  const wrBack = new THREE.Mesh(wrGeo, wallBackR);
  wl.castShadow = wr.castShadow = true;
  g.add(wl, wr, wlBack, wrBack);
  // 混凝土墙脚基座（y: -0.7 .. +0.04），密封斜坡段护墙底部，不遮挡上方 1:1 赞助商画面
  const plinthMat = std('#2b3038', { roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide }, 0.2);
  const wlPlinth = new THREE.Mesh(wall(path, { off: off(1, WG + 0.02, gwL), h: 0.74, y: -0.7, to: N, skip: i => barrierSkip(i, 1), uv: 10 }), plinthMat);
  const wrPlinth = new THREE.Mesh(wall(path, { off: off(-1, WG + 0.02, gwR), h: 0.74, y: -0.7, to: N, skip: i => barrierSkip(i, -1), uv: 10 }), plinthMat);
  g.add(wlPlinth, wrPlinth);
  // 防护网：菱形金属网纹理（每米 4 格）+ 鹅颈立柱 + 顶部斜向挑檐网
  const meshTex = fenceTexture();
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#c3c9d1', alphaMap: meshTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, metalness: 0.6, roughness: 0.4 });
  const FH = 3.4, armLen = 1.0, armTilt = 0.6;
  const armDx = armLen * Math.cos(armTilt), armDy = armLen * Math.sin(armTilt);
  g.add(new THREE.Mesh(wall(path, { off: off(1, WG + 0.2, gwL), h: FH, y: 1.3, to: N, skip: i => barrierSkip(i, 1), uv: 1 }), fenceMat));
  g.add(new THREE.Mesh(wall(path, { off: off(-1, WG + 0.2, gwR), h: FH, y: 1.3, to: N, skip: i => barrierSkip(i, -1), uv: 1 }), fenceMat));
  g.add(new THREE.Mesh(slantedWall(path, { offBottom: off(1, WG + 0.2, gwL), offTop: off(1, WG + 0.2 - armDx, gwL), yBottom: 1.3 + FH, yTop: 1.26 + FH + armDy, vTop: armLen / FH, to: N, skip: i => barrierSkip(i, 1), uv: 1 }), fenceMat));
  g.add(new THREE.Mesh(slantedWall(path, { offBottom: off(-1, WG + 0.2, gwR), offTop: off(-1, WG + 0.2 - armDx, gwR), yBottom: 1.3 + FH, yTop: 1.26 + FH + armDy, vTop: armLen / FH, to: N, skip: i => barrierSkip(i, -1), uv: 1 }), fenceMat));
  const postSpots = [];
  const step = Math.max(1, Math.round(4 / (path.total / N)));
  for (let k = 0; k < N; k += step) {
    for (const side of [1, -1]) {
      if (barrierSkip(k, side)) continue;
      const lateral = off(side, WG + 0.3, side > 0 ? gwL : gwR)(k);
      postSpots.push(pts[k].x + path.nor[k].x * lateral, pts[k].y, pts[k].z + path.nor[k].z * lateral, Math.atan2(path.tan[k].x, path.tan[k].z) + (side > 0 ? 0 : Math.PI));
    }
  }
  // 立柱带一段向赛道内侧倾斜的顶部（真实防护网的“鹅颈”造型）
  const pPartA = new THREE.BoxGeometry(0.12, FH + 1.3, 0.12).translate(0, (FH + 1.3) / 2, 0).toNonIndexed();
  const pPartB = new THREE.BoxGeometry(0.1, 0.1, armLen).rotateX(armTilt).translate(0, FH + 1.26 + armDy / 2, -armDx / 2).toNonIndexed();
  const postGeo = mergeGeometries([pPartA, pPartB]);
  const posts = new THREE.InstancedMesh(postGeo, std('#8d949c', { roughness: 0.4, metalness: 0.7 }, 0.3), postSpots.length / 4);
  const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), pp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), upv = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < postSpots.length / 4; i++) {
    pq.setFromAxisAngle(upv, postSpots[i * 4 + 3] + Math.PI / 2);
    posts.setMatrixAt(i, pm.compose(pp.fromArray(postSpots, i * 4), pq, one));
  }
  g.add(posts);
  // Tecpro 模块化防撞墙 + 3D 轮胎堆顶部圆柱（弯道外侧宽缓冲区）
  const tecproTex = canvasTex(512, 64, (c, w, h) => {
    const blocks = 8, bw = w / blocks;
    for (let i = 0; i < blocks; i++) {
      c.fillStyle = i % 2 === 0 ? '#d81e24' : '#f1f3f5';
      c.fillRect(i * bw, 0, bw, h);
      // 模块化垂直拼接缝与水平加强筋
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.fillRect(i * bw, 0, 3, h);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(i * bw + 3, h * 0.22, bw - 3, 4);
      c.fillStyle = 'rgba(0,0,0,0.2)';
      c.fillRect(i * bw + 3, h * 0.72, bw - 3, 4);
      // 黑底白字防撞条纹底边
      c.fillStyle = '#181a1f';
      c.fillRect(i * bw, h - 8, bw, 8);
    }
  }, [1, 1]);
  const beltMat = floodlit(new THREE.MeshStandardMaterial({ map: tecproTex, roughness: 0.62, side: THREE.DoubleSide }), 0.62);
  const beltL = (k) => gwL[k] < 8 || barrierSkip(k, 1), beltR = (k) => gwR[k] < 8 || barrierSkip(k, -1);
  if (runoff) {
    g.add(new THREE.Mesh(wall(path, { off: off(1, WG - 0.85, gwL), h: 1.12, to: N, skip: beltL, uv: 10 }), beltMat));
    g.add(new THREE.Mesh(wall(path, { off: off(-1, WG - 0.85, gwR), h: 1.12, to: N, skip: beltR, uv: 10 }), beltMat));
    const topMat = std('#202226', { roughness: 0.9 }, 0.12);
    g.add(new THREE.Mesh(ribbon(path, { offA: off(1, WG, gwL), offB: off(1, WG - 0.85, gwL), y: 1.12, to: N, skip: beltL }), topMat));
    g.add(new THREE.Mesh(ribbon(path, { offA: off(-1, WG - 0.85, gwR), offB: off(-1, WG, gwR), y: 1.12, to: N, skip: beltR }), topMat));

    // 沿防撞墙上方间隔实例化 3D 轮胎堆顶部圆柱增强真实感
    const tireSpots = [];
    const tireStep = Math.max(1, Math.round(2.4 / ds));
    for (let k = 0; k < N; k += tireStep) {
      for (const side of [1, -1]) {
        const skipFn = side > 0 ? beltL : beltR;
        if (skipFn(k)) continue;
        const lat = off(side, WG - 0.42, side > 0 ? gwL : gwR)(k);
        tireSpots.push(pts[k].x + path.nor[k].x * lat, pts[k].y + 1.12, pts[k].z + path.nor[k].z * lat);
      }
    }
    if (tireSpots.length) {
      const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12);
      tireGeo.translate(0, 0.12, 0);
      const tireInst = new THREE.InstancedMesh(tireGeo, std('#1c1e23', { roughness: 0.92 }, 0.12), tireSpots.length / 3);
      const tm = new THREE.Matrix4(), tp = new THREE.Vector3(), tq = new THREE.Quaternion();
      for (let i = 0; i < tireSpots.length / 3; i++) {
        tireInst.setMatrixAt(i, tm.compose(tp.set(tireSpots[i * 3], tireSpots[i * 3 + 1], tireSpots[i * 3 + 2]), tq, one));
      }
      g.add(tireInst);
    }
  }

  scene.add(g);
  return track;
}

/** 倾斜防护网挑檐（底边与顶边各自独立偏移与高度，随道路起伏） */
function slantedWall(path, { offBottom, offTop, yBottom, yTop, vTop = 1, to = null, skip = null, uv = 1 }) {
  const N = path.N;
  const last = to ?? (path.closed ? N : N - 1);
  const pos = [], uvs = [], idx = [];
  let q = 0, prev = false;
  for (let k = 0; k <= last; k++) {
    const i = k % N;
    if (skip && skip(i)) { prev = false; continue; }
    const p = path.pts[i], n = path.nor[i], ob = offBottom(i), ot = offTop(i);
    pos.push(
      p.x + n.x * ob, p.y + yBottom, p.z + n.z * ob,
      p.x + n.x * ot, p.y + yTop, p.z + n.z * ot,
    );
    const u = path.dist[i] / uv;
    uvs.push(u, 0, u, vTop);
    if (prev) idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
    q += 2; prev = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 菱形金属网的透明度贴图：wall({ uv: 1 }) 时 u 以米计，每米 4 格；v 方向覆盖整个网高 */
function fenceTexture() {
  const tex = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w, h); c.moveTo(w, 0); c.lineTo(0, h); c.stroke();
  }, [4, 14]);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
