import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { f1CarGeometry, carMaterials, carShadowTex, buildLiveryAtlas, carbonTexture } from './f1car.js';
import { loadF1CarGLB } from './f1car-glb.js';
import { createGLBLiveryMaterials } from './f1car-livery.js';
import { TEAMS } from './teams.js';
import { canvasTex, floodlit, night } from './util.js';
import { WEATHER } from './weather.js';

export function buildCars(scene, track, teams = TEAMS, brand = null) {
  // 22 辆车（11 支车队 × 每队 2 辆满编）：
  // 车身部件 / 独立转动前轮与后轮 / 可动 DRS 襟翼 / 车底接触阴影 / 单 Draw Call 涂装贴花图集
  const geo = f1CarGeometry({ animated: true });
  const roster = [...teams, ...teams];
  const n = roster.length;
  const base = carMaterials({ livery: ['#ffffff', '#ffffff', '#ffffff'], compound: '#ffffff' }, floodlit);
  const col = new THREE.Color();
  const brakeHot = new THREE.Color('#ffae38');

  const bodyKeys = ['paint', 'secondary', 'accent', 'carbon', 'helmet', 'visor', 'tcam', 'caliper'];
  const inst = {};
  const bodyInst = [];
  const dryStripes = [];
  const dryCodes = [];

  for (const k of bodyKeys) {
    const im = new THREE.InstancedMesh(geo[k], base[k], n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = k === 'paint';
    im.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const t = roster[i], L = t.livery || [t.color, '#1b1b1f', t.color];
      const dIdx = Math.floor(i / teams.length);
      const drv = t.drivers?.[dIdx] || { num: i + 1, code: t.name.slice(0, 3).toUpperCase(), helmet: ['#f4f4f4', t.color, '#111111'] };
      const cc = {
        paint: L[0],
        secondary: L[1],
        accent: L[2],
        helmet: drv.helmet?.[0] || '#f4f4f4',
        tcam: dIdx === 0 ? '#181a1f' : '#e4ff00',
        caliper: L[2],
      }[k];
      if (cc) im.setColorAt(i, col.set(cc));
    }
    scene.add(im);
    inst[k] = im;
    bodyInst.push(im);
  }

  // 单 Draw Call 涂装贴花（4×6 图集，通过 InstancedBufferAttribute aCarIdx 偏移 UV）
  const liveryAtlas = buildLiveryAtlas(teams, brand);
  const decalGeo = geo.decals.clone();
  const carIdxAttr = new Float32Array(n);
  for (let i = 0; i < n; i++) carIdxAttr[i] = i;
  decalGeo.setAttribute('aCarIdx', new THREE.InstancedBufferAttribute(carIdxAttr, 1));
  const decalMat = new THREE.MeshStandardMaterial({
    map: liveryAtlas,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.34,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  decalMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader =
      'attribute float aCarIdx;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_MAP
          float _ci = floor(aCarIdx + 0.5);
          float _col = mod(_ci, 4.0);
          float _row = floor(_ci / 4.0);
          vMapUv = vec2((_col + vMapUv.x) * 0.25, (_row + vMapUv.y) / 6.0);
        #endif`
      );
    shader.fragmentShader =
      'uniform float uNight;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uNight * 0.55;'
      );
  };
  decalMat.customProgramCacheKey = () => 'car-livery-decal';
  const decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, n);
  decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  decalMesh.frustumCulled = false;
  scene.add(decalMesh);
  bodyInst.push(decalMesh);

  // 可动 DRS 尾翼襟翼
  const drsMesh = new THREE.InstancedMesh(geo.drsFlap, base.carbon, n);
  drsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drsMesh.frustumCulled = false;
  scene.add(drsMesh);

  // 独立前轮（n×2）与后轮（n×2），支持滚动与前轮转向
  const wheelKeys = ['tyre', 'rim', 'stripe'];
  const frontWheels = {}, rearWheels = {};
  for (let i = 0; i < n; i++) {
    const ci = (i + Math.floor(i / teams.length)) % 3;
    dryStripes.push(['#e10600', '#ffd400', '#f2f2f2'][ci]);
    dryCodes.push(['S', 'M', 'H'][ci]);
  }
  for (const k of wheelKeys) {
    const fm = new THREE.InstancedMesh(geo.wheelFront[k], base[k], n * 2);
    const rm = new THREE.InstancedMesh(geo.wheelRear[k], base[k], n * 2);
    fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fm.frustumCulled = false;
    rm.frustumCulled = false;
    if (k === 'stripe') {
      for (let i = 0; i < n; i++) {
        col.set(dryStripes[i]);
        fm.setColorAt(i * 2, col); fm.setColorAt(i * 2 + 1, col);
        rm.setColorAt(i * 2, col); rm.setColorAt(i * 2 + 1, col);
      }
    }
    scene.add(fm);
    scene.add(rm);
    frontWheels[k] = fm;
    rearWheels[k] = rm;
  }
  let tyreCompound = 'dry';

  // 车底柔和接触阴影（让赛车紧贴赛道沥青）
  const shadowMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.35, 6.0).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: carShadowTex(), transparent: true, depthWrite: false, opacity: 0.80 }),
    n,
  );
  shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadowMesh.frustumCulled = false;
  shadowMesh.renderOrder = -0.82;
  scene.add(shadowMesh);

  // 车尾 ERS / 雨灯
  const rear = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.16, 0.1, 0.04).translate(0, 0.42, -2.62),
    new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1a10', emissiveIntensity: 4.2 }),
    n,
  );
  rear.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rear.frustumCulled = false;
  scene.add(rear);

  // 前轮刹车盘高温辉光（重刹入弯时泛出橘红热光）
  const brakeMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.06, 10).rotateZ(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    n * 2,
  );
  brakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  brakeMesh.frustumCulled = false;
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < n * 2; i++) {
    brakeMesh.setMatrixAt(i, zeroMat);
    brakeMesh.setColorAt(i, col.set('#ff4500'));
  }
  scene.add(brakeMesh);

  // 高速车底钛合金防滑块火花粒子池
  const MAX_SPARKS = 180;
  const sparkMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.045, 0.045, 0.85),
    new THREE.MeshBasicMaterial({ color: '#ffcf66', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    MAX_SPARKS,
  );
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  for (let i = 0; i < MAX_SPARKS; i++) sparkMesh.setMatrixAt(i, zeroMat);
  scene.add(sparkMesh);
  const sparks = Array.from({ length: MAX_SPARKS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.25, dead: true }));
  let sparkHead = 0;

  // 雨天尾流水雾粒子池（惰性创建：晴天/黄昏/夜赛零显存与零 Draw Call 开销）
  const MAX_SPRAYS = 320;
  let sprayMesh = null, sprays = null, sprayHead = 0, sprayActive = false;
  const sprayObj = new THREE.Object3D();
  function ensureSpray() {
    if (sprayMesh) return sprayMesh;
    const p1 = new THREE.PlaneGeometry(1, 1);
    const p2 = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2);
    const p3 = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2);
    const tex = canvasTex(64, 64, (g) => {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(232,240,250,0.85)');
      grad.addColorStop(0.55, 'rgba(218,228,240,0.36)');
      grad.addColorStop(1, 'rgba(210,222,235,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    });
    sprayMesh = new THREE.InstancedMesh(
      mergeGeometries([p1, p2, p3]),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
      MAX_SPRAYS,
    );
    sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sprayMesh.frustumCulled = false;
    for (let i = 0; i < MAX_SPRAYS; i++) sprayMesh.setMatrixAt(i, zeroMat);
    scene.add(sprayMesh);
    sprays = Array.from({ length: MAX_SPRAYS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.6, size: 1, dead: true }));
    return sprayMesh;
  }

  // ── 车辆初始状态与遥测字段 ──
  const cars = [];
  for (let i = 0; i < n; i++) {
    const t = roster[i];
    const dIdx = Math.floor(i / teams.length);
    const driver = t.drivers?.[dIdx] || { num: i + 1, code: t.name.slice(0, 3).toUpperCase(), helmet: ['#f4f4f4', t.color, '#111111'] };
    const lane0 = (((i * 13) % 7) - 3) * 0.65;
    cars.push({
      g: new THREE.Object3D(),
      s: track.total * (i / n) + ((i * 53) % 41) - 20,
      lane: lane0,
      baseLane: lane0,
      targetLane: lane0,
      v: 72 * (t.pace ?? 1),
      braking: 0,
      drs: false,
      drsAngle: 0,
      gear: 6,
      steer: 0,
      wheelSpin: Math.random() * Math.PI * 2,
      pos: new THREE.Vector3(),
      dir: new THREE.Vector3(0, 0, 1),
      team: t,
      driver,
      yaw: undefined,
      pitch: 0,
      suspPitch: 0,
      roll: 0,
      lap: 1,
      compound: dryCodes[i],
      gForce: 0,
    });
  }

  // ── 行车线：按真实弧长 1 m 等距重采样 + 三次 Catmull-Rom 插值，消除折角与坡顶/坡底抖动 ──
  const N = track.N, M = Math.max(N, Math.round(track.total)), step = track.total / M;
  const cx = new Float32Array(M), cy = new Float32Array(M), cz = new Float32Array(M), nx = new Float32Array(M), nz = new Float32Array(M), kk = new Float32Array(M), hwArr = new Float32Array(M);
  for (let m = 0, i = 0; m < M; m++) {
    const s = m * step;
    while (i < N - 1 && track.dist[i + 1] <= s) i++;
    const j = (i + 1) % N, d0 = track.dist[i], d1 = j ? track.dist[j] : track.total, t = (s - d0) / Math.max(1e-6, d1 - d0);
    const a = track.pts[i], b = track.pts[j];
    cx[m] = a.x + (b.x - a.x) * t; cy[m] = a.y + (b.y - a.y) * t; cz[m] = a.z + (b.z - a.z) * t;
    const na = track.nor[i], nb = track.nor[j], L = Math.hypot(na.x + (nb.x - na.x) * t, na.z + (nb.z - na.z) * t) || 1;
    nx[m] = (na.x + (nb.x - na.x) * t) / L; nz[m] = (na.z + (nb.z - na.z) * t) / L;
    kk[m] = track.curv[i] + (track.curv[j] - track.curv[i]) * t;
    const wi = track.widthAt ? track.widthAt(i) : track.hw;
    const wj = track.widthAt ? track.widthAt(j) : track.hw;
    hwArr[m] = wi + (wj - wi) * t;
  }
  const blur = (arr, r, passes = 3) => {
    let a = arr;
    for (let p = 0; p < passes; p++) {
      const o = new Float32Array(M);
      let acc = 0;
      for (let q = -r; q <= r; q++) acc += a[(q + M) % M];
      for (let m = 0; m < M; m++) { o[m] = acc / (2 * r + 1); acc += a[(m + r + 1) % M] - a[(m - r + M) % M]; }
      a = o;
    }
    return a;
  };
  const kS = blur(kk, 12);
  // 弯中内线偏移严格受限于路面半宽（留出车宽 + 路肩安全余量）与曲率半径（防止发卡弯折回自交/穿模）
  const safeOff = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const kAbs = Math.abs(kS[m]);
    const maxByWidth = Math.max(0.25, hwArr[m] - 1.65);
    const maxByRadius = kAbs > 1e-4 ? 0.42 / kAbs : maxByWidth;
    const lim = Math.min(3.8, maxByWidth, maxByRadius);
    safeOff[m] = THREE.MathUtils.clamp(kS[m] * 420, -lim, lim);
  }
  const off = blur(safeOff, 20);
  const laneK = blur(kS.map((k) => 1 - Math.min(1, Math.abs(k) * 180)), 20);
  const rx = new Float32Array(M), rz = new Float32Array(M), lx = new Float32Array(M), lz = new Float32Array(M);
  for (let m = 0; m < M; m++) { rx[m] = cx[m] + nx[m] * off[m]; rz[m] = cz[m] + nz[m] * off[m]; }
  // 平滑行车线与高程，消除过弯折角和坡顶/坡底分段线性抖动
  const sx = blur(rx, 8, 3), sz = blur(rz, 8, 3);
  const posY = blur(cy, 4, 2);
  const elevY = blur(cy, 8, 3);
  const tx = new Float32Array(M), ty = new Float32Array(M), tz = new Float32Array(M);
  const yawArr = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const a = (m - 4 + M) % M, b = (m + 4) % M;
    const dx = sx[b] - sx[a], dz = sz[b] - sz[a];
    const Lh = Math.hypot(dx, dz) || 1;
    const a2 = (m - 6 + M) % M, b2 = (m + 6) % M;
    const dy = (elevY[b2] - elevY[a2]) * (2 / 3);
    const L3 = Math.hypot(dx, dy, dz) || 1;
    tx[m] = dx / L3; ty[m] = dy / L3; tz[m] = dz / L3;
    lx[m] = -dz / Lh; lz[m] = dx / Lh;
    yawArr[m] = Math.atan2(tx[m], tz[m]);
  }
  // 带符号曲率：与 yaw = atan2(fwd.x, fwd.z) 符号一致（正 = 向 +X 转弯）
  const kSigned = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const a = (m - 6 + M) % M, b = (m + 6) % M;
    const dYaw = Math.atan2(Math.sin(yawArr[b] - yawArr[a]), Math.cos(yawArr[b] - yawArr[a]));
    kSigned[m] = dYaw / (12 * step);
  }
  const kSignedS = blur(kSigned, 6, 2);
  if (lx[0] * nx[0] + lz[0] * nz[0] < 0) for (let m = 0; m < M; m++) { lx[m] = -lx[m]; lz[m] = -lz[m]; }

  const p = new THREE.Vector3(), fwd = new THREE.Vector3();
  const rearObj = new THREE.Object3D(), brakeObj = new THREE.Object3D(), sparkObj = new THREE.Object3D(), shadowObj = new THREE.Object3D();
  const brakeLocal = new THREE.Vector3(), sparkVel = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4(), localMat = new THREE.Matrix4(), spinMat = new THREE.Matrix4(), steerMat = new THREE.Matrix4();
  const bodyObj = new THREE.Object3D();
  const { fl, fr, rl, rr } = geo.WHEEL_POS;
  const [dhx, dhy, dhz] = geo.DRS_HINGE;
  let glbActive = false;
  let glbWheels = null;
  let glbRearLight = null;
  let glbHelmetMesh = null;
  let glbVisorMesh = null;
  const glbAnchors = { wheelPos: [0, 0.63, 0.65], cockpitEye: [0, 0.78, 0.14], helmetPos: [0, 0.86, -0.12] };
  let glbBodyMeshes = [];
  let wheelPosArr = { fl, fr, rl, rr };
  let wheelRadius = 0.36;
  let brakeOffset = [0.80, 0.34, 1.62];
  const glbMats = {};
  const glbObjs = [];
  const carFrustum = new THREE.Frustum();
  const projectionView = new THREE.Matrix4();
  const carBounds = new THREE.Sphere(new THREE.Vector3(), 3.5);
  const visibleCars = new Uint16Array(n);
  const instanceData = new Map();
  let clockT = 0;

  // Physics, sound and the driver picker always use the full grid. Only pack
  // the draw buffers, after physics has rewritten every matrix in grid order.
  function cullCars(camera, detailedDriver) {
    if (detailedDriver >= 0) {
      const helmet = glbActive ? glbHelmetMesh : inst.helmet;
      const visor = glbActive ? glbVisorMesh : inst.visor;
      helmet.setMatrixAt(detailedDriver, zeroMat);
      visor.setMatrixAt(detailedDriver, zeroMat);
    }
    if (!glbActive) return;
    camera.updateMatrixWorld();
    carFrustum.setFromProjectionMatrix(projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let count = 0;
    for (let i = 0; i < n; i++) {
      carBounds.center.copy(cars[i].pos);
      if (carFrustum.intersectsSphere(carBounds)) visibleCars[count++] = i;
    }
    for (const mesh of glbObjs) {
      mesh.count = count;
      const matrices = mesh.instanceMatrix.array;
      for (let slot = 0; slot < count; slot++) {
        const src = visibleCars[slot] * 16;
        if (src !== slot * 16) matrices.copyWithin(slot * 16, src, src + 16);
      }
    }
    for (const [attribute, original] of instanceData) {
      for (let slot = 0; slot < count; slot++) attribute.copyAt(slot, original, visibleCars[slot]);
      attribute.needsUpdate = true;
    }
  }

  // 异步加载高精度 CC BY 4.0 Formula F226 现成 3D 模型（529 KB），就绪后无缝替换程序化赛车几何
  loadF1CarGLB('./models/f226.glb').then((data) => {
    if (!data?.body?.paint || !data?.wheels?.fl) return;
    // 移除旧的程序化车身/贴花/DRS/轮组
    for (const im of bodyInst) { im.visible = false; scene.remove(im); }
    drsMesh.visible = false; scene.remove(drsMesh);
    for (const k of wheelKeys) {
      frontWheels[k].visible = false; scene.remove(frontWheels[k]);
      rearWheels[k].visible = false; scene.remove(rearWheels[k]);
    }

    const sMat = (c, opts) => floodlit(new THREE.MeshStandardMaterial({ color: c, ...opts }), 0.30);
    const livMats = createGLBLiveryMaterials(teams, brand, data.bounds);
    glbMats.paint = livMats.paint;
    glbMats.rearWing = livMats.rearWing;
    glbMats.frontWing = livMats.frontWing;
    glbMats.rearEndplate = livMats.rearEndplate;
    glbMats.frontEndplate = livMats.frontEndplate;
    glbMats.aero = livMats.aero;
    glbMats.carbon = sMat('#1c2028', { map: carbonTexture(), roughness: 0.52, metalness: 0.22, envMapIntensity: 0.55 });
    glbMats.metal = sMat('#9aa1ac', { roughness: 0.30, metalness: 0.80, envMapIntensity: 0.65 });
    glbMats.cover = sMat('#22262e', { roughness: 0.50, metalness: 0.28, envMapIntensity: 0.50 });
    glbMats.tyre = sMat('#18191c', { roughness: 0.88, metalness: 0.04 });
    glbMats.stripe = sMat('#ffffff', { roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
    glbMats.redlight = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1a10', emissiveIntensity: 4.5, roughness: 0.25 });

    const carIdxArr = new Float32Array(n);
    const teamIdxArr = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      carIdxArr[i] = i;
      teamIdxArr[i] = i % teams.length;
    }

    const newBody = [];
    for (const k of ['paint', 'rearWing', 'frontWing', 'rearEndplate', 'frontEndplate', 'aero', 'carbon', 'metal', 'cover']) {
      if (!data.body[k]) continue;
      const g = data.body[k].clone();
      if (k === 'paint') {
        g.setAttribute('aCarIdx', new THREE.InstancedBufferAttribute(carIdxArr, 1));
      } else if (k === 'rearWing' || k === 'frontWing' || k === 'rearEndplate' || k === 'frontEndplate' || k === 'aero') {
        g.setAttribute('aTeamIdx', new THREE.InstancedBufferAttribute(teamIdxArr, 1));
      }
      const im = new THREE.InstancedMesh(g, glbMats[k], n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = false;
      im.frustumCulled = false;
      scene.add(im);
      newBody.push(im);
      glbObjs.push(im);
    }

    // 仅保留驾驶舱头盔 / 面罩（位置精确对齐 F226 座舱开口），并用纤薄 T-Cam 标识条区分 1/2 号车避免穿模
    const helmetAnchor = data.helmetPos || [0, 0.64, 0.14];
    for (const k of ['helmet', 'visor']) {
      const hg = geo[k].clone();
      // Both pieces share the procedural helmet's origin, including visor offset.
      hg.translate(helmetAnchor[0], helmetAnchor[1] - 0.86, helmetAnchor[2] + 0.12);
      const im = new THREE.InstancedMesh(hg, base[k], n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      if (k === 'helmet') {
        for (let i = 0; i < n; i++) {
          const t = roster[i];
          const dIdx = Math.floor(i / teams.length);
          const drv = t.drivers?.[dIdx];
          im.setColorAt(i, col.set(drv?.helmet?.[0] || '#f4f4f4'));
        }
      }
      scene.add(im);
      newBody.push(im);
      glbObjs.push(im);
      if (k === 'helmet') glbHelmetMesh = im;
      if (k === 'visor') glbVisorMesh = im;
    }
    const tPos = data.tcamPos || [0, 0.99, -0.34];
    const tcamCapGeo = new THREE.BoxGeometry(0.32, 0.045, 0.12).translate(tPos[0], tPos[1], tPos[2]);
    const tcamIm = new THREE.InstancedMesh(tcamCapGeo, base.tcam, n);
    tcamIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tcamIm.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const dIdx = Math.floor(i / teams.length);
      tcamIm.setColorAt(i, col.set(dIdx === 0 ? '#181a1f' : '#e4ff00'));
    }
    scene.add(tcamIm);
    newBody.push(tcamIm);
    glbObjs.push(tcamIm);

    // 用真实 F226 尾灯网格替换程序化方块尾灯
    if (data.body.redlight) {
      rear.visible = false; scene.remove(rear);
      glbRearLight = new THREE.InstancedMesh(data.body.redlight, glbMats.redlight, n);
      glbRearLight.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      glbRearLight.frustumCulled = false;
      scene.add(glbRearLight);
      glbObjs.push(glbRearLight);
    }

    // 独立 4 轮（fl / fr / rl / rr）— 轮胎、轮毂盖、金属轮圈、碳纤维件、倍耐力胎壁色带
    const wSets = { fl: {}, fr: {}, rl: {}, rr: {} };
    for (const wk of ['fl', 'fr', 'rl', 'rr']) {
      const wData = data.wheels[wk];
      if (!wData) continue;
      for (const part of ['tyre', 'cover', 'metal', 'carbon', 'stripe']) {
        if (!wData[part]) continue;
        const wm = new THREE.InstancedMesh(wData[part], glbMats[part], n);
        wm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        wm.frustumCulled = false;
        if (part === 'stripe') {
          for (let i = 0; i < n; i++) {
            const cHex = tyreCompound === 'dry' ? dryStripes[i] : (tyreCompound === 'wet' ? '#1a8cff' : '#18b84e');
            wm.setColorAt(i, col.set(cHex));
          }
          if (wm.instanceColor) wm.instanceColor.needsUpdate = true;
        }
        scene.add(wm);
        wSets[wk][part] = wm;
        glbObjs.push(wm);
      }
    }

    glbBodyMeshes = newBody;
    glbWheels = wSets;
    for (const mesh of glbObjs) {
      const attrs = mesh.geometry.attributes;
      for (const attr of [mesh.instanceColor, attrs.aCarIdx, attrs.aTeamIdx]) {
        if (attr) instanceData.set(attr, attr.clone());
      }
    }
    wheelPosArr = data.WHEEL_POS;
    wheelRadius = data.wheelRadius || 0.36;
    brakeOffset = data.brakePos || [0.80, 0.34, 1.62];
    if (data.wheelPos) glbAnchors.wheelPos = data.wheelPos;
    if (data.cockpitEye) glbAnchors.cockpitEye = data.cockpitEye;
    glbAnchors.helmetPos = helmetAnchor;
    glbActive = true;
    window.__f1CarGLB = { loaded: true, tris: data.totalTris, paintSize: data.paintSize, wheelPos: data.WHEEL_POS };
  }).catch((err) => {
    window.__f1CarGLB = { loaded: false, error: String(err) };
  });

  const cr = (arr, m0, m1, m2, m3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * arr[m1]) +
      (-arr[m0] + arr[m2]) * t +
      (2 * arr[m0] - 5 * arr[m1] + 4 * arr[m2] - arr[m3]) * t2 +
      (-arr[m0] + 3 * arr[m1] - 3 * arr[m2] + arr[m3]) * t3
    );
  };
  const sample = (s, lane, out, dir) => {
    const f = (((s % track.total) + track.total) % track.total) / step;
    const m1 = Math.floor(f) % M, m0 = (m1 - 1 + M) % M, m2 = (m1 + 1) % M, m3 = (m1 + 2) % M, t = f - Math.floor(f);
    const hwM = hwArr[m1] + (hwArr[m2] - hwArr[m1]) * t;
    const baseOff = off[m1] + (off[m2] - off[m1]) * t;
    const rawL = lane * (laneK[m1] + (laneK[m2] - laneK[m1]) * t);
    const maxLat = Math.max(0.25, hwM - 1.45);
    const clampedTotal = THREE.MathUtils.clamp(baseOff + rawL, -maxLat, maxLat);
    const L = clampedTotal - baseOff;
    out.set(
      cr(sx, m0, m1, m2, m3, t) + cr(lx, m0, m1, m2, m3, t) * L,
      cr(posY, m0, m1, m2, m3, t) + 0.2,
      cr(sz, m0, m1, m2, m3, t) + cr(lz, m0, m1, m2, m3, t) * L,
    );
    dir.set(cr(tx, m0, m1, m2, m3, t), cr(ty, m0, m1, m2, m3, t), cr(tz, m0, m1, m2, m3, t)).normalize();
    return Math.abs(kS[m1] + (kS[m2] - kS[m1]) * t);
  };
  const sampleSignedCurv = (s) => {
    const f = (((s % track.total) + track.total) % track.total) / step;
    const m = Math.floor(f) % M, n2 = (m + 1) % M, t = f - Math.floor(f);
    return kSignedS[m] + (kSignedS[n2] - kSignedS[m]) * t;
  };
  const gearFromSpeed = (v) => {
    const kmh = v * 3.6;
    if (kmh < 85) return 1;
    if (kmh < 125) return 2;
    if (kmh < 165) return 3;
    if (kmh < 205) return 4;
    if (kmh < 245) return 5;
    if (kmh < 280) return 6;
    if (kmh < 312) return 7;
    return 8;
  };

  sample(0, 0, p, fwd);
  return {
    list: cars,
    cullCars,
    getAnchors() { return glbAnchors; },
    update(dt) {
      const stepDt = Math.min(dt, 0.1);
      clockT += stepDt;
      const glowNight = night.value;
      const wet = WEATHER.wet.value;
      const nextCompound = wet > 0.72 ? 'wet' : wet > 0.18 ? 'inter' : 'dry';
      if (nextCompound !== tyreCompound) {
        tyreCompound = nextCompound;
        const cWet = nextCompound === 'wet' ? '#1a8cff' : '#18b84e';
        const cCode = nextCompound === 'wet' ? 'W' : 'I';
        for (let i = 0; i < n; i++) {
          col.set(nextCompound === 'dry' ? dryStripes[i] : cWet);
          frontWheels.stripe.setColorAt(i * 2, col);
          frontWheels.stripe.setColorAt(i * 2 + 1, col);
          rearWheels.stripe.setColorAt(i * 2, col);
          rearWheels.stripe.setColorAt(i * 2 + 1, col);
          if (glbWheels) {
            for (const wk of ['fl', 'fr', 'rl', 'rr']) {
              const sm = glbWheels[wk]?.stripe;
              if (sm) instanceData.get(sm.instanceColor).setXYZ(i, col.r, col.g, col.b);
            }
          }
          cars[i].compound = nextCompound === 'dry' ? dryCodes[i] : cCode;
        }
        frontWheels.stripe.instanceColor.needsUpdate = true;
        rearWheels.stripe.instanceColor.needsUpdate = true;
      }
      if (wet > 0.15) ensureSpray();
      if (sprayMesh && (wet > 0.15 || sprayActive)) sprayMesh.visible = true;

      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        const pace = c.team.pace ?? 1;

        // 目标速度：看前方 32 m 内最急弯道，结合车队速度系数与雨天抓地衰减
        let kMax = 0;
        for (let d = 0; d <= 32; d += 8) kMax = Math.max(kMax, sample(c.s + d, c.lane, p, fwd));
        const vBase = THREE.MathUtils.lerp(95 - wet * 11, 37 - wet * 7, Math.pow(Math.min(1, kMax / 0.011), 0.72));
        const vTarget = vBase * pace;

        // 直道动态超车变线（前方 30 m 内有慢车时切向更宽阔一侧）
        let overtakeTarget = c.baseLane;
        if (kMax < 0.004) {
          for (let j = 0; j < cars.length; j++) {
            if (j === i) continue;
            const o = cars[j];
            const ds = ((o.s - c.s) % track.total + track.total) % track.total;
            if (ds > 2 && ds < 30 && Math.abs(o.lane - c.lane) < 1.65 && (c.v > o.v - 0.5 || (o.team.pace ?? 1) < pace)) {
              const side = o.lane > 0 ? -1 : 1;
              overtakeTarget = THREE.MathUtils.clamp(o.lane + side * 2.25, -3.2, 3.2);
              break;
            }
          }
        }
        const damp = (rate) => 1 - Math.exp(-stepDt * rate);
        c.targetLane = overtakeTarget;
        c.lane += (c.targetLane - c.lane) * damp(1.8);

        c.v += (vTarget - c.v) * damp(vTarget < c.v ? 3.8 : 2.2);
        c.braking = THREE.MathUtils.clamp((c.v - vTarget) / 28, 0, 1);
        c.gear = gearFromSpeed(c.v);

        const prevS = c.s;
        c.s += c.v * stepDt;
        if (Math.floor(c.s / track.total) > Math.floor(prevS / track.total)) {
          c.lap += 1;
        }

        // DRS 状态：直道高速干燥路段自动打开
        const drsOpen = kMax < 0.0022 && c.v > 76 && wet < 0.25;
        c.drs = drsOpen;
        const drsTarget = drsOpen ? 0.46 : 0;
        c.drsAngle += (drsTarget - c.drsAngle) * damp(10);

        sample(c.s, c.lane, p, fwd);
        const signedCurv = sampleSignedCurv(c.s);
        const gLat = (c.v * c.v * signedCurv) / 9.81;
        c.gForce = Math.min(6.5, Math.abs(gLat));

        // 转向角与车轮滚动角
        const targetSteer = THREE.MathUtils.clamp(signedCurv * 28, -0.34, 0.34);
        c.steer += (targetSteer - c.steer) * damp(12);
        c.wheelSpin += (c.v / wheelRadius) * stepDt;

        c.pos.copy(p);
        c.dir.copy(fwd);
        bodyObj.position.copy(p);

        // 车头朝向（指数阻尼）+ 贴合坡度的即时俯仰 + 阻尼悬架点头与侧倾
        const yaw = Math.atan2(fwd.x, fwd.z);
        c.yaw = c.yaw === undefined ? yaw : c.yaw + Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * damp(24);
        const basePitch = -Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1));
        c.suspPitch += (c.braking * 0.02 - c.suspPitch) * damp(10);
        c.pitch = basePitch + c.suspPitch;
        const targetRoll = THREE.MathUtils.clamp(-gLat * 0.0085, -0.042, 0.042);
        c.roll += (targetRoll - c.roll) * damp(10);

        bodyObj.rotation.set(c.pitch, c.yaw, c.roll, 'YXZ');
        bodyObj.updateMatrix();
        c.g.position.copy(bodyObj.position);
        c.g.rotation.copy(bodyObj.rotation);
        c.g.matrix.copy(bodyObj.matrix);
        for (const im of glbActive ? glbBodyMeshes : bodyInst) im.setMatrixAt(i, bodyObj.matrix);

        // 车底接触阴影（紧贴沥青表面上方，不跟随侧倾/点头）
        shadowObj.position.set(p.x, p.y - 0.018, p.z);
        shadowObj.rotation.set(basePitch, c.yaw, 0, 'YXZ');
        shadowObj.updateMatrix();
        shadowMesh.setMatrixAt(i, shadowObj.matrix);

        // 独立前轮（带转向与滚动）与后轮（仅滚动）
        spinMat.makeRotationX(c.wheelSpin);
        steerMat.makeRotationY(c.steer);
        if (glbActive && glbWheels) {
          for (const wk of ['fl', 'fr']) {
            const wp = wheelPosArr[wk];
            localMat.makeTranslation(wp[0], wp[1], wp[2]);
            tmpMat.multiplyMatrices(bodyObj.matrix, localMat).multiply(steerMat).multiply(spinMat);
            const ws = glbWheels[wk];
            for (const part in ws) ws[part].setMatrixAt(i, tmpMat);
          }
          for (const wk of ['rl', 'rr']) {
            const wp = wheelPosArr[wk];
            localMat.makeTranslation(wp[0], wp[1], wp[2]);
            tmpMat.multiplyMatrices(bodyObj.matrix, localMat).multiply(spinMat);
            const ws = glbWheels[wk];
            for (const part in ws) ws[part].setMatrixAt(i, tmpMat);
          }
        } else {
          // 可动 DRS 尾翼襟翼（绕局部铰链 X 轴向上掀开）
          localMat.makeTranslation(dhx, dhy, dhz);
          steerMat.makeRotationX(c.drsAngle);
          tmpMat.multiplyMatrices(bodyObj.matrix, localMat).multiply(steerMat);
          drsMesh.setMatrixAt(i, tmpMat);

          steerMat.makeRotationY(c.steer);
          const fPos = [fl, fr];
          for (let s = 0; s < 2; s++) {
            const wp = fPos[s];
            localMat.makeTranslation(wp[0], wp[1], wp[2]);
            tmpMat.multiplyMatrices(bodyObj.matrix, localMat).multiply(steerMat).multiply(spinMat);
            const wi = i * 2 + s;
            frontWheels.tyre.setMatrixAt(wi, tmpMat);
            frontWheels.rim.setMatrixAt(wi, tmpMat);
            frontWheels.stripe.setMatrixAt(wi, tmpMat);
          }
          const rPos = [rl, rr];
          for (let s = 0; s < 2; s++) {
            const wp = rPos[s];
            localMat.makeTranslation(wp[0], wp[1], wp[2]);
            tmpMat.multiplyMatrices(bodyObj.matrix, localMat).multiply(spinMat);
            const wi = i * 2 + s;
            rearWheels.tyre.setMatrixAt(wi, tmpMat);
            rearWheels.rim.setMatrixAt(wi, tmpMat);
            rearWheels.stripe.setMatrixAt(wi, tmpMat);
          }
        }

        // ERS 能量回收 / 雨灯（F226 使用柔和制动增亮，避免共享材质频闪影响整排赛车与泛光）
        const ersFlash = c.braking > 0.15 || glowNight > 0.25 || wet > 0.15;
        const pulse = ersFlash ? (Math.sin(clockT * 25 + i * 1.7) > 0 ? 1.45 : 0.45) : 1;
        if (glbActive && glbRearLight) {
          glbMats.redlight.emissiveIntensity = glowNight > 0.25 || wet > 0.15 ? 4.2 : 3.2;
          glbRearLight.setMatrixAt(i, bodyObj.matrix);
        } else {
          rearObj.position.copy(bodyObj.position);
          rearObj.rotation.copy(bodyObj.rotation);
          rearObj.scale.setScalar(pulse);
          rearObj.updateMatrix();
          rear.setMatrixAt(i, rearObj.matrix);
        }

        // 前轮刹车盘红热（仅程序化开放轮毂使用，F226 为封闭气动轮毂盖，避免叠加圆盘穿出闪动）
        const bScale = !glbActive && c.braking > 0.12 ? 0.55 + c.braking * 0.65 : 0;
        if (bScale > 0) col.set('#ff3a00').lerp(brakeHot, c.braking);
        for (let side = 0; side < 2; side++) {
          const bi = i * 2 + side;
          if (bScale > 0) {
            brakeLocal.set(side ? -brakeOffset[0] : brakeOffset[0], brakeOffset[1], brakeOffset[2]).applyMatrix4(bodyObj.matrix);
            brakeObj.position.copy(brakeLocal);
            brakeObj.rotation.copy(bodyObj.rotation);
            brakeObj.scale.setScalar(bScale);
            brakeObj.updateMatrix();
            brakeMesh.setMatrixAt(bi, brakeObj.matrix);
            brakeMesh.setColorAt(bi, col);
          } else {
            brakeMesh.setMatrixAt(bi, zeroMat);
          }
        }

        // 高速直道随机迸射钛合金车底火花（暴雨天关闭）
        const sparkMult = Math.max(0, 1 - wet * 1.4);
        if (sparkMult > 0 && c.v > 80 && stepDt > 0 && Math.random() < stepDt * (14 + glowNight * 24) * sparkMult) {
          const sp = sparks[sparkHead];
          sparkHead = (sparkHead + 1) % MAX_SPARKS;
          sp.x = p.x - fwd.x * 2.1 + (Math.random() - 0.5) * 0.3;
          sp.y = p.y + 0.08;
          sp.z = p.z - fwd.z * 2.1 + (Math.random() - 0.5) * 0.3;
          sp.vx = -fwd.x * c.v * 0.32 + (Math.random() - 0.5) * 3.5;
          sp.vy = 1.2 + Math.random() * 2.4;
          sp.vz = -fwd.z * c.v * 0.32 + (Math.random() - 0.5) * 3.5;
          sp.maxLife = 0.16 + Math.random() * 0.14;
          sp.life = sp.maxLife;
          sp.dead = false;
        }

        // 雨战车尾“鸡尾”水雾喷溅
        if (sprays && wet > 0.15 && stepDt > 0 && Math.random() < stepDt * wet * (c.v / 95) * 26) {
          const sy = sprays[sprayHead];
          sprayHead = (sprayHead + 1) % MAX_SPRAYS;
          const sideOff = (Math.random() - 0.5) * 1.1;
          sy.x = p.x - fwd.x * 2.55 - fwd.z * sideOff;
          sy.y = p.y + 0.32 + Math.random() * 0.45;
          sy.z = p.z - fwd.z * 2.55 + fwd.x * sideOff;
          sy.vx = -fwd.x * c.v * 0.16 + (Math.random() - 0.5) * 2.4;
          sy.vy = 1.6 + wet * 2.6 + Math.random() * 1.6;
          sy.vz = -fwd.z * c.v * 0.16 + (Math.random() - 0.5) * 2.4;
          sy.maxLife = 0.38 + wet * 0.38;
          sy.life = sy.maxLife;
          sy.size = 0.7 + wet * 0.75;
          sy.dead = false;
        }
      }

      if (stepDt > 0) {
        let sparkDirty = false;
        for (let i = 0; i < MAX_SPARKS; i++) {
          const sp = sparks[i];
          if (sp.dead) continue;
          sparkDirty = true;
          sp.life -= stepDt;
          if (sp.life <= 0) {
            sp.dead = true;
            sparkMesh.setMatrixAt(i, zeroMat);
            continue;
          }
          sp.vy -= 14 * stepDt;
          sp.x += sp.vx * stepDt;
          sp.y += sp.vy * stepDt;
          sp.z += sp.vz * stepDt;
          sparkObj.position.set(sp.x, sp.y, sp.z);
          sparkVel.set(sp.x + sp.vx, sp.y + sp.vy, sp.z + sp.vz);
          sparkObj.lookAt(sparkVel);
          const k = sp.life / sp.maxLife;
          sparkObj.scale.set(k, k, 0.5 + k * 0.9);
          sparkObj.updateMatrix();
          sparkMesh.setMatrixAt(i, sparkObj.matrix);
        }
        if (sparkDirty) sparkMesh.instanceMatrix.needsUpdate = true;

        if (sprayMesh && (wet > 0.15 || sprayActive)) {
          let anyAlive = false;
          let sprayDirty = false;
          for (let i = 0; i < MAX_SPRAYS; i++) {
            const sy = sprays[i];
            if (sy.dead) continue;
            sprayDirty = true;
            sy.life -= stepDt;
            if (sy.life <= 0) {
              sy.dead = true;
              sprayMesh.setMatrixAt(i, zeroMat);
              continue;
            }
            anyAlive = true;
            const age = 1 - sy.life / sy.maxLife;
            sy.vy = Math.max(0.2, sy.vy - 2.2 * stepDt);
            sy.x += sy.vx * stepDt;
            sy.y += sy.vy * stepDt;
            sy.z += sy.vz * stepDt;
            sprayObj.position.set(sy.x, sy.y, sy.z);
            const sc = sy.size * (0.6 + age * 2.1) * Math.min(1, sy.life * 4.5);
            sprayObj.scale.set(sc, sc * 0.85, sc);
            sprayObj.updateMatrix();
            sprayMesh.setMatrixAt(i, sprayObj.matrix);
          }
          sprayActive = anyAlive;
          if (!anyAlive && wet <= 0.15) sprayMesh.visible = false;
          if (sprayDirty) sprayMesh.instanceMatrix.needsUpdate = true;
        }
      }

      if (glbActive) {
        for (const im of glbBodyMeshes) im.instanceMatrix.needsUpdate = true;
        if (glbRearLight) glbRearLight.instanceMatrix.needsUpdate = true;
        if (glbWheels) {
          for (const wk of ['fl', 'fr', 'rl', 'rr']) {
            const ws = glbWheels[wk];
            for (const part in ws) ws[part].instanceMatrix.needsUpdate = true;
          }
        }
      } else {
        for (const im of bodyInst) im.instanceMatrix.needsUpdate = true;
        drsMesh.instanceMatrix.needsUpdate = true;
        for (const k of wheelKeys) {
          frontWheels[k].instanceMatrix.needsUpdate = true;
          rearWheels[k].instanceMatrix.needsUpdate = true;
        }
        rear.instanceMatrix.needsUpdate = true;
      }
      shadowMesh.instanceMatrix.needsUpdate = true;
      brakeMesh.instanceMatrix.needsUpdate = true;
      if (brakeMesh.instanceColor) brakeMesh.instanceColor.needsUpdate = true;
    },
  };
}
