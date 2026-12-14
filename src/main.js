import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { V, night, nightEmissives } from './engine/util.js';
import { applyWeather, fitShadow, setWeatherFog } from './engine/environment.js';
import { initGuide } from './ui/guide.js';
import { initAbout } from './ui/about.js';
import { mountMinimap } from './ui/minimap.js';
import { badgeCls, badgeHtml, mainColor, minPrice, mountStandPanel } from './ui/stand-panel.js';
import { mountWeatherPanel, weatherToast } from './ui/weather-panel.js';
import { initDrawers, closeDrawers } from './ui/drawers.js';
import { initShare } from './ui/share.js';
import { createSatellite, SAT_CREDIT } from './engine/satellite.js';
import { loadPhotoTextures } from './engine/textures.js';
import { buildCamLimits } from './engine/camlimits.js';
import { createEngineAudio } from './engine/audio.js';
import { buildTrackScreens } from './engine/screens.js';
import { buildTrackside } from './engine/trackside.js';
import { MARKED_SEAT_LIFT, MARKED_SEAT_SCALE, SELECTED_COLOR, pickSeat, seatColor, seatFacing, seatMatrix, seatWorld } from './engine/seatkit.js';
import {
  WEATHER, WEATHER_PRESETS,
  applyWeatherInstant, createWeatherState, createRainCurtain,
} from './engine/weather.js';
import { t as tr, L, onLang, isEn } from './engine/i18n.js';
import { prefetchCircuitAssets } from './engine/circuit-data.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');
const engineAudio = createEngineAudio();

// ───────────────────────── 渲染器 ─────────────────────────
// 性能档位：桌面端 / 移动端统一按总像素预算自适应像素比，兼容 Win / Mac / iOS / Android 横竖屏全屏
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth <= 860;
const MAX_PIXELS = MOBILE ? 2_200_000 : 3_200_000;
function dprCap() {
  const dpr = devicePixelRatio || 1;
  const budget = Math.sqrt(MAX_PIXELS / Math.max(1, innerWidth * innerHeight));
  const capped = Math.round(Math.min(dpr, 2, budget) * 20) / 20;
  return Math.max(Math.min(dpr, 1), capped);
}
// 画布开启原生硬件多重采样抗锯齿（日间直接出图清晰且轻量）；
// 不用对数深度缓冲（会让显卡的提前深度剔除失效），改为按镜头距离动态调整近裁剪面来保证深度精度
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(dprCap());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // 柔和阴影边缘
renderer.shadowMap.autoUpdate = false; // 阴影只在视角变化或每隔几帧更新一次
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 }));
const renderPass = new RenderPass(null, null);
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.55, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

let composerDirty = true;
function syncComposer() {
  if (!composerDirty || !bloom.enabled) return;
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return;
  const pr = renderer.getPixelRatio();
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  bloom.setSize(Math.ceil((w * pr) / 2), Math.ceil((h * pr) / 2)); // 泛光用半分辨率
  composerDirty = false;
}
function renderActive() {
  if (bloom.enabled) {
    syncComposer();
    composer.render();
  } else if (renderPass.scene && renderPass.camera) {
    renderer.render(renderPass.scene, renderPass.camera);
  }
}

const profiles = new Map();
const prepared = new Map();
let brand;
let shadowTarget;

export function prefetchCircuit(circuit) {
  if (!profiles.has(circuit.id)) {
    prefetchCircuitAssets(circuit.id).catch(() => {});
    const loading = circuit.load().then((mod) => mod.default).catch((error) => {
      profiles.delete(circuit.id);
      throw error;
    });
    profiles.set(circuit.id, loading);
  }
  return profiles.get(circuit.id);
}

// 在实际搭建阶段之间让浏览器绘制地球，无需为每一阶段固定等待。
function paintOpportunity() {
  if (document.hidden) return Promise.resolve();
  if (globalThis.scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function homeView(camera, profile, center, home) {
  const aspect = innerWidth && innerHeight ? innerWidth / innerHeight : 1.6;
  const portrait = aspect < 0.85;
  camera.fov = portrait ? 55 : 38;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect);
  const H = profile.home;
  const k = Math.max(1, H.span[portrait ? 1 : 0] / Math.tan(hf) / H.ref);
  const offsets = H.offsets(portrait, innerWidth > 860);
  home.target.copy(center).add(new THREE.Vector3(...offsets.target));
  home.pos.copy(home.target).add(new THREE.Vector3(...offsets.pos).multiplyScalar(k));
}

function sceneLighting(entry, ws) {
  const { scene, built: { env }, sat, emissives } = entry;
  applyWeather(env, scene, ws);
  sat.night(Math.max(ws.phase, (ws.overcast || 0) * 0.35));
  for (const { m, max } of emissives) m.emissiveIntensity = max * ws.lights;
  for (const g of env.glows) g.material.opacity = ws.lights * 0.9;
  return ws;
}

function rendererLighting(ws) {
  night.value = ws.lights;
  bloom.strength = ws.lights * 0.5;
  bloom.enabled = ws.phase > 0.65 && ws.lights > 0.55;
  renderer.toneMappingExposure = ws.exposure ?? 1;
}

/** 构建并预渲染场景，之后的切换可直接复用几何、材质和 GPU 缓冲。 */
export async function prepareCircuit(circuit, progress, initialProfile) {
  if (prepared.has(circuit.id)) {
    progress(1, tr('切入赛道', 'Opening circuit'));
    return prepared.get(circuit.id);
  }
  brand ??= fetch('./brand/manifest.json').then((r) => r.ok ? r.json() : null).catch(() => null);
  const [profile, assets] = await Promise.all([initialProfile || prefetchCircuit(circuit), brand]);
  progress(0.17, tr('读取赛道数据', 'Loading circuit data'));
  await paintOpportunity();

  const scene = new THREE.Scene();
  const step = (value, label) => {
    progress(value, label);
    return paintOpportunity();
  };
  let built, emissives;
  try {
    built = await profile.build(scene, { renderer, step, brand: assets, tr });
  } finally {
    emissives = nightEmissives.splice(0);
  }
  const { env, stands } = built;
  // 每次只绘制一条赛道，各场景可轮流使用同一个阴影缓冲。
  if (shadowTarget) env.sun.shadow.map = shadowTarget;
  const sat = createSatellite(scene, { mobile: MOBILE, projection: profile.projection, venue: profile.venue,
    terrain: built.terrain, cuts: built.satelliteCuts });
  const camLimits = buildCamLimits(stands, { buildings: built.camBuildings || profile.osmData.OSM_BUILDINGS, venue: built.camVenue || profile.venue,
    groundAt: built.groundAt, mapBounds: profile.mapCamera?.bounds });
  const screens = buildTrackScreens(scene, built.track, stands, { name: circuit.shortEn || circuit.nameEn, groundAt: built.groundAt });
  const trackside = buildTrackside(scene, built.track, { ...profile.trackside, groundAt: built.groundAt });
  const rain = createRainCurtain(scene);
  const entry = { circuit, scene, profile, built, sat, emissives, camLimits, screens, trackside, rain };
  const camera = new THREE.PerspectiveCamera(38, 1, 30, 14000);
  const home = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  homeView(camera, profile, env.center, home);
  camera.position.copy(home.target).add(new THREE.Vector3(-500, 6000, 0));
  camera.lookAt(home.target);
  const initMode = profile.defaultTime || (profile.defaultNight ? 'night' : 'day');
  const lighting = sceneLighting(entry, applyWeatherInstant(initMode));
  fitShadow(env, home.target, camera.position.distanceTo(home.target), camera.position, true);
  await step(0.85, tr('加载光影与材质', 'Lighting & shaders'));
  try { await renderer.compileAsync(scene, camera); } catch { /* 首帧可以同步编译 */ }

  renderPass.scene = scene;
  renderPass.camera = camera;
  rendererLighting(lighting);
  renderer.shadowMap.needsUpdate = true;
  composerDirty = true;
  if (bloom.enabled) {
    // 夜间赛道提前以小尺寸离屏预热 Bloom 与后期着色器；日间赛道直接跳过，加速启动与切图
    composer.setPixelRatio(1);
    composer.setSize(320, Math.round(320 / camera.aspect));
    composer.renderToScreen = false;
    try { composer.render(); } finally { composer.renderToScreen = true; composerDirty = true; }
  }
  shadowTarget = env.sun.shadow.map;
  prepared.set(circuit.id, entry);
  progress(1, tr('已就绪', 'Ready'));
  return entry;
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2400);
}

export function mountCircuit(entry) {
  const { circuit, scene, profile, built, sat, camLimits } = entry;
  const { TURNS, TRUE_NORTH, mapCamera } = profile;
  const { track, stands, hitboxes, env, cars, standList = stands.map((stand) => stand.spec), landmarks = profile.landmarks } = built;
  const standById = Object.fromEntries(stands.map((s) => [s.spec.id, s]));
  const fmtPrice = (p) => p == null ? tr('未收录票价', 'Price not recorded') : (profile.currency || '¥') + p.toLocaleString('zh-CN');
  const listeners = new AbortController();
  const { signal } = listeners;
  const camera = new THREE.PerspectiveCamera(38, 1, 30, 14000);
  renderPass.scene = scene;
  renderPass.camera = camera;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.18;
  // 地图式操作：左键 / 单指拖动 = 沿地面平移；右键 / 双指拖动 = 旋转与倾斜；滚轮 / 双指捏合 = 朝指针处缩放
  const MAP_MOUSE = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  const MAP_TOUCH = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.mouseButtons = { ...MAP_MOUSE };
  controls.touches = { ...MAP_TOUCH };
  controls.screenSpacePanning = false;
  controls.maxPolarAngle = 1.5;
  controls.minDistance = 0.5; // 推到 8 m 以内后继续放大会变成向前走（见 freeCam），不会卡住
  controls.maxDistance = 6500;
  controls.zoomToCursor = true;
  controls.zoomSpeed = 1.25;
  controls.panSpeed = 1.15;

  const HOME = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  function updateHome() {
    homeView(camera, profile, env.center, HOME);
    controls.maxDistance = HOME.pos.distanceTo(HOME.target) * (mapCamera?.zoomOutFactor ?? 1.2);
  }
  updateHome();
  camera.position.copy(HOME.target).add(new THREE.Vector3(-500, 6000, 0));
  camera.lookAt(HOME.target);
  controls.target.copy(HOME.target);

  // ───────────────────────── 状态 ─────────────────────────
  const state = {
    mode: 'overview',        // overview | stand | seats
    stand: null,
    hoverSeat: -1,
    hoverStand: null,
    selected: new Map(),     // 'A:123' -> { stand, idx }
    weather: 'day',
    t: 0,
  };
  const MAX_SEATS = 6;

  // ───────────────────────── 镜头飞行 ─────────────────────────
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  let fly = null;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  function flyTo(pos, target, dur = 1.6) {
    exitSeatCam();
    if (reducedMotion) {
      fly = null;
      camera.position.copy(pos);
      controls.target.copy(target);
      camera.lookAt(controls.target);
      controls.enabled = true;
      lastDist = 0;
      limitsDirty = true;
      return;
    }
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: target.clone(),
      started: performance.now(), duration: dur * 1000 };
    controls.enabled = false;
  }
  // ───────────────────────── 自由视角：边界、防穿模、随缩放自动倾斜 ─────────────────────────
  const _off = new THREE.Vector3(), _fwd = new THREE.Vector3(), _sph = new THREE.Spherical();
  let lastDist = 0, limitsDirty = true;
  const WALK_D = 8; // 镜头与注视点的最近距离；再放大就向前走
  controls.addEventListener('change', () => { limitsDirty = true; });
  function limitMapTilt() {
    if (!mapCamera?.tiltRange) return;
    const t = controls.target, p = camera.position;
    _sph.setFromVector3(_off.subVectors(p, t));
    const blend = THREE.MathUtils.smoothstep(_sph.radius, ...mapCamera.tiltRange);
    if (!blend) return;
    // 拉远时仍让视野上沿落在地图上。投影系数也包含手机抽屉的取景偏移。
    const projection = camera.projectionMatrix.elements;
    const topAngle = Math.atan((1 + projection[9]) / projection[5]);
    const safeDepth = camera.far * 0.73;
    const heightAngle = Math.asin(Math.min(1, (_sph.radius + Math.max(0, t.y) + 3) / safeDepth));
    const overviewPolar = Math.max(0.1, Math.PI / 2 - topAngle - heightAngle);
    const maxPolar = THREE.MathUtils.lerp(1.5, overviewPolar, blend);
    if (_sph.phi > maxPolar) {
      _sph.phi = maxPolar;
      p.copy(t).add(_off.setFromSpherical(_sph));
    }
  }
  function freeCam() {
    if (!limitsDirty) return;              // 镜头没动就什么都不算
    limitsDirty = false;
    const t = controls.target, p = camera.position;
    let d = p.distanceTo(t);
    const collide = state.mode !== 'seats'; // 选座模式要压到顶棚下贴近座位，只限制范围与离地高度
    const onGround = collide && p.y <= camLimits.minYAt(p.x, p.z) + 0.6 && d < 120;
    if (lastDist && d < lastDist - 1e-3 && collide && (onGround || d < WALK_D)) {
      // 已经贴近地面时继续放大 = 向前走：保持距离，镜头和注视点一起沿水平方向前进，视线逐渐放平
      const step = Math.min(15, ((lastDist - d) / lastDist) * 40); // 每格滚轮约前进 2 m，与当前距离无关
      _off.subVectors(p, t).setLength(lastDist);
      p.copy(t).add(_off);
      _fwd.subVectors(t, p).setY(0);
      if (_fwd.lengthSq() > 1e-6) {
        _fwd.normalize();
        p.addScaledVector(_fwd, step); t.addScaledVector(_fwd, step);
        const dy = (camLimits.minYAt(p.x, p.z) - p.y) * Math.min(1, step * 0.08); // 边走边降到人眼高度
        p.y += dy; t.y = Math.max(built.groundAt?.(t.x, t.z) ?? 0, t.y + dy);
        _dir.subVectors(t, p).normalize();
        const el = Math.asin(THREE.MathUtils.clamp(_dir.y, -1, 1));
        const el2 = el + (-0.14 - el) * 0.25;  // 目标俯角约 8°，接近站立时平视
        _dir.set(_fwd.x * Math.cos(el2), Math.sin(el2), _fwd.z * Math.cos(el2));
        t.copy(p).addScaledVector(_dir, lastDist);
      }
      d = lastDist;
    } else if (lastDist && Math.abs(Math.log(d / lastDist)) > 1e-4 && collide) {
      // 空中缩放时顺带调整倾斜：拉远逐渐变成俯视，推近逐渐放平（只在缩放时生效，不干扰手动旋转）
      const s = THREE.MathUtils.clamp(Math.log(d / 8) / Math.log(2400 / 8), 0, 1);
      const want = THREE.MathUtils.lerp(1.42, 0.72, s);
      _sph.setFromVector3(_off.subVectors(p, t));
      _sph.phi += (want - _sph.phi) * Math.min(1, Math.abs(Math.log(d / lastDist)) * 3);
      _sph.makeSafe();
      p.copy(t).add(_off.setFromSpherical(_sph));
    }
    limitMapTilt();
    camLimits.apply(camera, t, { collide });
    // 贴地时朝指针缩放会把注视点拉到脚下，改为沿视线方向前进
    controls.zoomToCursor = !(collide && p.y <= camLimits.minYAt(p.x, p.z) + 0.6 && p.distanceTo(t) < 120);
    camera.lookAt(t);
    lastDist = p.distanceTo(t);
  }

  // ───────────────────────── 座位视角：原地环顾 ─────────────────────────
  // 相机固定在座位的视线点上，拖动只改变视线方向；滚轮 / ± 按钮改变视野角度（望远），不移动相机。
  let seatCam = null; // { eye, fov }：进入座位视角前的视野角度，退出时恢复
  const ORBIT_DEFAULTS = { minDistance: 0.5, minPolarAngle: 0, maxPolarAngle: controls.maxPolarAngle, enablePan: true, enableZoom: true };
  const SEAT_LOOK = 0.1; // 视线目标点离眼睛的距离（米），只用来确定朝向
  function syncRoofVisibility() {
    const hideStand = state.mode === 'seats' && !seatCam ? state.stand : null;
    for (const s of stands) {
      if (!s.roofMeshes?.length) continue;
      const visible = s !== hideStand;
      for (const m of s.roofMeshes) m.visible = visible;
    }
  }
  function enterSeatCam(eye) {
    seatCam = { eye: eye.clone(), fov: camera.fov };
    Object.assign(controls, { minDistance: 0.01, minPolarAngle: 0.05, maxPolarAngle: Math.PI - 0.05, enablePan: false, enableZoom: false });
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: null, RIGHT: THREE.MOUSE.ROTATE };   // 座位视角：拖动 = 原地环顾
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: null };
    applyViewOffset();
    document.body.dataset.seatcam = '1';
    syncRoofVisibility();
  }
  function exitSeatCam() {
    if (!seatCam) return;
    Object.assign(controls, ORBIT_DEFAULTS);
    controls.mouseButtons = { ...MAP_MOUSE };
    controls.touches = { ...MAP_TOUCH };
    camera.fov = seatCam.fov;
    camera.updateProjectionMatrix();
    seatCam = null;
    applyViewOffset();
    delete document.body.dataset.seatcam;
    syncRoofVisibility();
  }
  function setSeatFov(fov) {
    camera.fov = THREE.MathUtils.clamp(fov, 12, 80);
    camera.updateProjectionMatrix();
  }
  /** 每帧把相机钉回座位，只保留拖动产生的视线方向 */
  const _dir = new THREE.Vector3();
  function pinSeatCam() {
    _dir.subVectors(controls.target, camera.position).normalize();
    camera.position.copy(seatCam.eye);
    controls.target.copy(seatCam.eye).addScaledVector(_dir, SEAT_LOOK);
  }
  canvas.addEventListener('wheel', (e) => {
    if (!seatCam) return;
    e.preventDefault();
    setSeatFov(camera.fov * Math.exp(e.deltaY * 0.0012));
  }, { passive: false, signal });

  /** 有顶棚的看台：把镜头压到顶棚底部以下，并相应拉远，保证从棚下看清座位 */
  function underRoof(s, pos, target) {
    const roof = s.spec.roofBottom;
    if (!roof || pos.y <= roof - 2.5) return pos;
    const y = roof - 2.5;
    const flat = pos.clone().sub(target).setY(0);
    const drop = pos.y - y;
    flat.setLength(flat.length() + drop * 0.6); // 降低高度的同时往外退一些，视角不至于太平
    return target.clone().add(flat).setY(y);
  }

  function viewFor(s, mode) {
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(s.f, up);
    const target = s.center.clone();
    const mk = isMobile() ? 1.7 : 1;
    const presetEye = mode === 'seats' ? s.spec.seatingEye : s.spec.overviewEye;
    if (presetEye) {
      const eye = new THREE.Vector3(...presetEye);
      if (mode !== 'seats' && isMobile()) eye.lerp(target, -0.18);
      return { pos: eye, target };
    }
    if (mode === 'seats') {
      const d = THREE.MathUtils.clamp(s.L * 0.16 + 40, 52, 105) * (isMobile() ? 1.35 : 1);
      const pos = s.center.clone().addScaledVector(s.f, d).addScaledVector(up, s.H * 0.5 + 40);
      return { pos: s.roofMeshes?.length ? pos : underRoof(s, pos, target), target };
    }
    const d = (s.L * 0.55 + 120) * mk;
    return { pos: s.center.clone().addScaledVector(s.f, d).addScaledVector(right, d * 0.45).addScaledVector(up, d * (s.spec.roof === 'cantilever' ? 0.5 : 0.72)), target };
  }

  // ───────────────────────── 座位着色 ─────────────────────────
  const _c = new THREE.Color(), _m = new THREE.Matrix4(), _white = new THREE.Color('#ffffff');
  function paintSeat(s, i) {
    const seat = s.seats[i];
    const sel = state.selected.has(s.spec.id + ':' + i);
    if (sel) _c.copy(SELECTED_COLOR);
    else {
      seatColor(s.spec, seat, _c);
      if (i === state.hoverSeat && s === state.stand) _c.lerp(_white, 0.6);
    }
    s.mesh.setColorAt(i, _c);
    s.mesh.instanceColor.needsUpdate = true;
    const k = sel ? MARKED_SEAT_SCALE : 1;
    s.mesh.setMatrixAt(i, seatMatrix(s, i, k, sel ? MARKED_SEAT_LIFT : 0, _m));
    s.mesh.instanceMatrix.needsUpdate = true;
  }
  // 排号、座号是模型内按位置的计数（每层从前往后数排，面向赛道从左往右数座），不是票面座号
  const seatName = (s, seat) => (isEn()
    ? `${L(s.spec.zones[seat.zone], 'name')} · Row ${seat.row} · Seat ${seat.num} from left`
    : `${s.spec.zones[seat.zone].name} · 第 ${seat.row} 排 · 左起第 ${seat.num} 座`);
  const isMobile = () => innerWidth <= 860;

  function blockView(s, b) {
    const up = new THREE.Vector3(0, 1, 0);
    const k = isMobile() ? 1.5 : 1;
    const viewStand = b.roofBottom ? { ...s, spec: { ...s.spec, roofBottom: b.roofBottom } } : s;
    const basePos = b.center.clone().addScaledVector(b.f, 26 * k).addScaledVector(up, 15 * k);
    let pos = s.roofMeshes?.length ? basePos : underRoof(viewStand, basePos, b.center);
    if (b.maxDist) {
      const flat = pos.clone().sub(b.center).setY(0);
      if (flat.length() > b.maxDist) pos = b.center.clone().add(flat.setLength(b.maxDist)).setY(pos.y);
    }
    flyTo(pos, b.center, 1.1);
  }

  // ───────────────────────── UI：列表 ─────────────────────────
  const hasRange = (spec) => {
    const zs = Object.values(spec.zones);
    return new Set(zs.map((z) => z.price).filter((p) => p != null)).size > 1 || zs.some((z) => z.priceRange);
  };
  const passShort = () => (circuit.passDays === 4 ? tr('四日票', '4-day') : tr('三日票', '3-day'));
  const passLong = () => (circuit.passDays === 4 ? tr('四日票', '4-day pass') : tr('三日票', '3-day pass'));
  const listEl = $('#listItems');
  const fromTxt = () => tr(' 起', '+');
  function renderList() {
    listEl.innerHTML = '';
    standList.forEach((spec) => {
      const multi = hasRange(spec);
      const min = minPrice(spec);
      const b = document.createElement('button');
      b.className = 'item';
      b.dataset.id = spec.id;
      b.innerHTML = `<div class="${badgeCls(spec.code)}" style="background:${mainColor(spec)}">${badgeHtml(spec.code)}</div>
        <div class="item-main"><b>${L(spec, 'name')}</b><span>${L(spec, 'turns')}</span></div>
        ${circuit.unpriced ? '' : `<div class="item-price">${fmtPrice(min)}${min == null ? '' : `<small>${multi ? tr('起 · ', 'from · ') : ''}${passShort()}</small>`}</div>`}`;
      b.onclick = () => selectStand(spec.id);
      listEl.appendChild(b);
    });
  }
  renderList();

  // ───────────────────────── UI：场景标签 ─────────────────────────
  const labelsEl = $('#labels');
  labelsEl.replaceChildren();
  const labels = [];
  const standLabel = (s) => {
    const min = minPrice(s.spec);
    return `<em${s.spec.code.length >= 3 ? ' class="wide"' : ''} style="background:${mainColor(s.spec)}">${s.spec.code}</em><b>${L(s.spec, 'name')}</b>${circuit.unpriced || min == null ? '' : `<span>${fmtPrice(min)}${hasRange(s.spec) ? fromTxt() : ''}</span>`}`;
  };
  stands.forEach((s) => {
    const el = document.createElement('div');
    el.className = 'label';
    el.innerHTML = standLabel(s);
    el.onclick = () => selectStand(s.spec.id);
    labelsEl.appendChild(el);
    labels.push({ el, pos: s.labelPos, kind: 'stand', id: s.spec.id, ax: -0.5, ay: -1, dy: -16 });
  });
  TURNS.forEach(([n, x, y, h = 0]) => {
    const el = document.createElement('div');
    el.className = 'turn';
    el.textContent = n;
    labelsEl.appendChild(el);
    labels.push({ el, pos: V(x, y, h + 14), kind: 'turn', ax: -0.5, ay: -0.5, dy: 0 });
  });
  // 地标标签（如滨海湾金沙、鱼尾狮公园）：像弯号一样标在地图上，点击镜头飞过去
  (landmarks || []).forEach((lm) => {
    const el = document.createElement('div');
    el.className = 'lm glass';
    el.innerHTML = `<i></i><b>${L(lm, 'name')}</b>`;
    el.onclick = () => flyToLandmark(lm);
    labelsEl.appendChild(el);
    labels.push({ el, pos: V(lm.at[0], lm.at[1], lm.at[2] ?? 12), kind: 'landmark', lm, ax: -0.5, ay: -1, dy: lm.labelOffset ?? -6 });
  });
  function flyToLandmark(lm) {
    if (state.mode !== 'overview') goHome();
    const t = V(lm.at[0], lm.at[1], lm.targetY ?? (lm.at[2] ?? 12) * 0.25);
    const v = lm.view || [-230, 150, 260];
    flyTo(t.clone().add(new THREE.Vector3(v[0], v[1], v[2])), t, 1.8);
  }
  // 票区标签（进入选座后显示；只有一个票区的看台不重复标注）
  stands.forEach((s) => s.blocks && new Set(s.blocks.map((b) => b.zone)).size > 1 && (s.sectionBlocks ?? s.blocks).forEach((b) => {
    const el = document.createElement('div');
    el.className = 'sec off';
    el.style.setProperty('--c', s.spec.zones[b.zone].color);
    el.textContent = L(s.spec.zones[b.zone], 'name');
    el.onclick = () => blockView(s, b);
    labelsEl.appendChild(el);
    labels.push({ el, pos: b.label, kind: 'block', id: s.spec.id, zone: b.zone, ax: -0.5, ay: -1, dy: 0 });
  }));

  // ───────────────────────── UI：小地图 ─────────────────────────
  // 小地图与全景视角同向：orient 'x-up'（上海：屏幕右 = 场景 +z，屏幕上 = 场景 +x）；'north-up'（屏幕右 = 场景 +x，屏幕上 = 场景 -z）
  const mm = mountMinimap($('#minimap'), {
    track, stands, turns: TURNS, north: TRUE_NORTH, config: profile.minimap,
    startLine: built.minimapStartLine, mainColor, onSelectStand: selectStand, signal,
  });

  const _v = new THREE.Vector3();
  function updateLabels() {
    const w = innerWidth, h = innerHeight;
    const mobile = isMobile();
    const dist = camera.position.distanceTo(controls.target);
    const groundY = built.groundAt?.(camera.position.x, camera.position.z) ?? 0;
    const low = camera.position.y - groundY < 40; // 贴近地面时只保留近处的标签
    const homeDist = HOME.pos.distanceTo(HOME.target); // 全景镜头的距离：手机竖屏的全景比桌面远得多，标签的显示范围随它放宽
    for (const l of labels) {
      _v.copy(l.pos).project(camera);
      let show = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
      if (show && low && l.kind !== 'block' && l.kind !== 'landmark') show = camera.position.distanceTo(l.pos) < (l.kind === 'stand' ? 450 : 220);
      if (l.kind === 'stand') show &&= state.mode !== 'seats' && !(state.mode === 'stand' && state.stand.spec.id === l.id);
      else if (l.kind === 'block') show &&= state.mode === 'seats' && state.stand.spec.id === l.id && camera.position.distanceTo(l.pos) < 330 && camera.position.y > l.pos.y;
      else if (l.kind === 'landmark') show &&= state.mode !== 'seats' && dist < Math.max(4200, homeDist * 1.3) && !(low && camera.position.distanceTo(l.pos) > 900);
      else show &&= state.mode === 'overview' ? dist < Math.max(mobile ? 0 : 3200, homeDist * 1.15) : state.mode === 'stand';
      l.el.classList.toggle('off', !show);
      if (!show) continue;
      const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h + l.dy;
      l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(${l.ax * 100}%,${l.ay * 100}%)`;
      if (l.kind === 'stand') l.el.classList.toggle('hot', state.hoverStand === l.id);
    }
  }

  // ───────────────────────── UI：详情面板 ─────────────────────────
  const standPanel = mountStandPanel($('#detail'), {
    circuit, fmtPrice, passLong, seatName, isMobile, maxSeats: MAX_SEATS, signal,
    onAction: handleStandPanelAction,
  });
  const renderDetail = () => standPanel.render(state.stand, state.mode, state.selected, Boolean(seatCam && seatNow?.idx == null));

  function handleStandPanelAction({ act, key, b: blockIndex }) {
    if (act === 'close') goHome();
    else if (act === 'seats') enterSeats();
    else if (act === 'back') selectStand(state.stand.spec.id);
    else if (act === 'remove') toggleSeat(key);
    else if (act === 'seatview') { const last = [...state.selected.values()].pop(); if (last) seatView(last.stand, last.idx); }
    else if (act === 'spectator') spectatorView(state.stand);
    else if (act === 'block') blockView(state.stand, state.stand.blocks[+blockIndex]);
    else if (act === 'group-zone') { const block = state.stand.blocks[+blockIndex]; enterSeats(); blockView(state.stand, block); }
    else if (act === 'view') { const p = state.selected.get(key); if (p) seatView(p.stand, p.idx); }
  }

  /** 手机端底部有面板时，把画面整体上移，避免看台被面板挡住 */
  function applyViewOffset() {
    const w = innerWidth, h = innerHeight;
    if (isMobile() && state.mode !== 'overview' && !seatCam && w && h) camera.setViewOffset(w, h, 0, Math.round(h * 0.2), w, h);
    else camera.clearViewOffset();
  }
  const hintEl = $('#hint');
  let hintMode = '', hintFaded = false, hintTimer = 0;
  const showHint = () => { clearTimeout(hintTimer); hintFaded = false; hintEl.classList.remove('fade'); };
  const fadeHintSoon = () => {
    if (hintFaded) return;
    hintFaded = true;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.add('fade'), 1600);
  };
  signal.addEventListener('abort', () => clearTimeout(hintTimer));

  function syncList() {
    document.body.dataset.mode = state.mode;
    applyViewOffset();
    mm.highlight(state.stand?.spec.id);
    listEl.querySelectorAll('.item').forEach((el) => el.classList.toggle('active', state.stand?.spec.id === el.dataset.id));
    const nextHint = state.mode === 'seats' ? 'seats' : 'map';
    if (nextHint !== hintMode) { hintMode = nextHint; showHint(); }
    hintEl.textContent = state.mode === 'seats'
      ? (isMobile()
        ? tr('轻点标记 · 轻点两下进入视野', 'Tap to pin · double-tap for view')
        : tr('点选标记 · 双击进入视野 · Esc 返回', 'Click to pin · double-click for seat view · Esc to exit'))
      : circuit.hasStands
        ? (isMobile()
          ? tr('单指平移 · 双指缩放旋转 · 轻点看台', 'Drag to pan · pinch to zoom · tap a stand')
          : tr('拖动平移 · 右键旋转 · 滚轮缩放 · 点击看台', 'Drag to pan · right-drag to orbit · scroll to zoom · select a stand'))
        : (isMobile()
          ? tr('单指平移 · 双指缩放旋转', 'Drag to pan · pinch to zoom')
          : tr('拖动平移 · 右键旋转 · 滚轮缩放', 'Drag to pan · right-drag to orbit · scroll to zoom'));
    syncRoofVisibility();
  }

  // ───────────────────────── 交互流程 ─────────────────────────
  function clearHover() {
    const s = state.stand, i = state.hoverSeat;
    state.hoverSeat = -1;
    if (s?.mesh && i >= 0) paintSeat(s, i);
    tooltip.classList.remove('on');
  }
  function selectStand(id) {
    clearHover();
    state.stand = standById[id];
    state.mode = 'stand';
    const v = viewFor(state.stand, 'stand');
    flyTo(v.pos, v.target);
    renderDetail(); syncList();
  }
  function enterSeats() {
    if (!state.stand?.mesh) return;
    state.mode = 'seats';
    const v = viewFor(state.stand, 'seats');
    flyTo(v.pos, v.target, 1.3);
    renderDetail(); syncList();
  }
  function goHome() {
    clearHover();
    updateHome();
    state.mode = 'overview';
    state.stand = null;
    flyTo(HOME.pos, HOME.target, 1.8);
    renderDetail(); syncList();
  }
  function toggleSeat(key) {
    const [id, idxS] = key.split(':');
    const s = standById[id], idx = +idxS;
    if (state.selected.has(key)) state.selected.delete(key);
    else {
      if (state.selected.size >= MAX_SEATS) return toast(tr(`最多同时标记 ${MAX_SEATS} 个座位`, `You can mark up to ${MAX_SEATS} seats`));
      state.selected.set(key, { stand: s, idx });
    }
    paintSeat(s, idx);
    renderDetail();
  }
  // 手机端座位视角：收起底部大面板，只留一条小胶囊（座位名 · 票价 · 退出），不挡视野
  let seatNow = null;
  const seatBar = document.createElement('div');
  seatBar.id = 'seatBar';
  seatBar.className = 'glass';
  document.body.appendChild(seatBar);
  function renderSeatBar() {
    if (!seatNow) return;
    if (seatNow.idx == null) {
      const { spec } = seatNow.s;
      const title = spec.spectator.grandstand ? tr('看台观赛视角', 'Grandstand view') : tr('露台观赛视角', 'Terrace view');
      seatBar.innerHTML = `<i style="background:${spec.color}"></i><div><b>${L(spec, 'name')}</b><small>${title}</small></div><button>${tr('退出', 'Exit')}</button>`;
      return;
    }
    const seat = seatNow.s.seats[seatNow.idx], z = seatNow.s.spec.zones[seat.zone];
    seatBar.innerHTML = `<i style="background:${z.color}"></i><div><b>${seatName(seatNow.s, seat)}</b><small>${circuit.unpriced || z.price == null ? (z.price == null && !circuit.unpriced ? fmtPrice(null) : tr('模型示意', 'Schematic model')) : `${passLong()} ${fmtPrice(z.price)}`}</small></div><button>${tr('退出', 'Exit')}</button>`;
  }
  seatBar.addEventListener('click', (e) => {
    if (!e.target.closest('button')) return;
    if (seatNow.idx == null) selectStand(seatNow.s.spec.id);
    else enterSeats();
  });
  function spectatorView(s) {
    const { eye, aim } = s.spec.spectator;
    const pos = new THREE.Vector3(...eye);
    const target = new THREE.Vector3(...aim).sub(pos).normalize().multiplyScalar(SEAT_LOOK).add(pos);
    flyTo(pos, target, 1.4);
    enterSeatCam(pos);
    seatNow = { s };
    renderDetail();
    renderSeatBar();
  }
  function seatView(s, idx) {
    const p = seatWorld(s, idx);
    const eye = p.clone().add(new THREE.Vector3(0, 1.25, 0)); // 坐姿视线高度
    // 视线：朝向赛道、略微向下（与看向 14 m 外、低 2.85 m 的点同一方向）
    const dir = seatFacing(s, idx).clone().multiplyScalar(14).add(new THREE.Vector3(0, -2.85, 0)).normalize();
    flyTo(eye, eye.clone().addScaledVector(dir, SEAT_LOOK), 1.4);
    enterSeatCam(eye);
    seatNow = { s, idx }; renderSeatBar();
    toast(isMobile() ? tr('拖动环顾 · ± 变焦', 'Drag to look · ± to zoom') : tr('拖动环顾 · 滚轮变焦', 'Drag to look · scroll to zoom'));
  }

  // ───────────────────────── 指针拾取 ─────────────────────────
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tooltip = $('#tooltip');
  let pointer = null, down = null, lastClick = 0, lastKey = '';
  let lastInteraction = 0, pickDirty = false, pointerButtons = 0;
  canvas.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY, type: e.pointerType };
    pointerButtons = e.buttons;
    lastInteraction = performance.now();
    if (!e.buttons) pickDirty = true;
  }, { signal });
  canvas.addEventListener('pointerleave', () => { pointer = null; pointerButtons = 0; pickDirty = false; clearHover(); state.hoverStand = null; }, { signal });
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, b: e.button };
    pointerButtons = e.buttons || 1;
    lastInteraction = performance.now();
    fadeHintSoon();
  }, { signal });
  canvas.addEventListener('pointercancel', () => { pointerButtons = 0; pickDirty = true; lastInteraction = performance.now(); }, { signal });
  canvas.addEventListener('wheel', () => { lastInteraction = performance.now(); fadeHintSoon(); }, { passive: true, signal });
  canvas.addEventListener('pointerup', (e) => {
    pointerButtons = e.buttons || 0;
    pickDirty = true;
    lastInteraction = performance.now();
    if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    pick(e.clientX, e.clientY, e.pointerType);
    if (state.mode === 'seats' && state.hoverSeat >= 0) {
      const now = performance.now();
      const key = state.stand.spec.id + ':' + state.hoverSeat;
      const dbl = now - lastClick < 340 && lastKey === key;
      lastKey = key;
      if (dbl) {
        if (!state.selected.has(key)) toggleSeat(key);
        if (state.selected.has(key)) seatView(state.stand, state.hoverSeat);
      } else toggleSeat(key);
      lastClick = now;
    } else if (state.hoverStand) selectStand(state.hoverStand);
  }, { signal });
  function pick(x, y, pointerType) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    ndc.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    if (state.mode === 'seats') {
      const s = state.stand;
      const i = pickSeat(s, ray.ray, pointerType);
      if (i !== state.hoverSeat) {
        const prev = state.hoverSeat;
        state.hoverSeat = i;
        if (prev >= 0) paintSeat(s, prev);
        if (i >= 0) paintSeat(s, i);
      }
      if (i >= 0) {
        const seat = s.seats[i], z = s.spec.zones[seat.zone];
        tooltip.innerHTML = `<b>${seatName(s, seat)}</b><small>${state.selected.has(s.spec.id + ':' + i) ? tr('已标记 · 再次点击取消', 'Marked · click again to unmark') : circuit.unpriced ? L(z, 'name') : z.price == null ? `${L(z, 'name')} · ${fmtPrice(null)}` : `${L(z, 'name')} · ${passShort()} ${fmtPrice(z.price)}`}</small>`;
        tooltip.style.transform = `translate(${Math.min(x + 16, innerWidth - 240)}px,${y + 18}px)`;
        tooltip.classList.add('on');
        canvas.style.cursor = 'pointer';
      } else { tooltip.classList.remove('on'); canvas.style.cursor = ''; }
      state.hoverStand = null;
      return;
    }
    const hit = ray.intersectObjects(hitboxes, false)[0];
    const id = hit ? hit.object.userData.standId : null;
    state.hoverStand = id && !(state.mode === 'stand' && state.stand.spec.id === id) ? id : null;
    canvas.style.cursor = state.hoverStand ? 'pointer' : '';
  }

  // ───────────────────────── 工具条 / 主题 ─────────────────────────
  function dolly(k) {
    if (fly) return;
    if (seatCam) return setSeatFov(camera.fov * (k < 1 ? 0.7 : 1.4));
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
    const len = THREE.MathUtils.clamp(dir.length() * k, controls.minDistance, controls.maxDistance);
    flyTo(controls.target.clone().add(dir.setLength(len)), controls.target, 0.45);
  }
  $('#zoomIn').onclick = () => dolly(0.62);
  $('#zoomOut').onclick = () => dolly(1.6);
  $('#home').onclick = goHome;
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (state.mode === 'seats') selectStand(state.stand.spec.id);
    else if (state.mode === 'stand') goHome();
  }, { signal });

  const initWeatherMode = profile.defaultTime || (profile.defaultNight ? 'night' : 'day');
  const weather = createWeatherState(initWeatherMode);
  const weatherPanel = mountWeatherPanel({ onSelect: setWeather, signal });
  const renderWeatherUI = () => weatherPanel.render(weather.mode);
  function applyWeatherNow() {
    state.t = weather.current.phase;
    rendererLighting(sceneLighting(entry, weather.current));
  }
  function setWeather(mode, { instant = false, silent = false } = {}) {
    const m = weather.setMode(mode in WEATHER_PRESETS ? mode : 'day', instant);
    state.weather = m;
    state.timeMode = m;
    if (instant) applyWeatherNow();
    document.documentElement.dataset.theme = WEATHER_PRESETS[m].darkUI ? 'dark' : 'light';
    renderWeatherUI();
    if (!silent) toast(weatherToast(m));
  }
  const setTimeMode = setWeather;
  function setNight(on, opts) {
    setWeather(on ? 'night' : 'day', opts);
  }
  const soundBtn = $('#soundBtn');
  if (soundBtn) {
    soundBtn.setAttribute('aria-pressed', String(engineAudio.isEnabled()));
    soundBtn.onclick = () => {
      const on = engineAudio.toggle();
      soundBtn.setAttribute('aria-pressed', String(on));
      toast(on ? tr('引擎声浪开启', 'Engine audio on') : tr('引擎声浪关闭', 'Engine audio off'));
    };
  }
  setWeather(initWeatherMode, { instant: true, silent: true });

  // ── 运行时的性能控制 ──
  let prevCap = dprCap();
  const perf = { ema: 16.6, dpr: prevCap, slow: 0, fast: 0, frame: 0, lastShadow: -99, warmup: 2.0 };
  const lastCam = new THREE.Vector3(), lastTgt = new THREE.Vector3();
  let camMoved = true;

  // ───────────────────────── 循环 ─────────────────────────
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    const cap = dprCap();
    if (perf.dpr === prevCap || perf.dpr > cap) perf.dpr = cap;
    prevCap = cap;
    renderer.setPixelRatio(perf.dpr);
    renderer.setSize(w, h, false);
    composerDirty = true;
    camera.aspect = w / h;
    const seatFov = seatCam ? camera.fov : null;
    updateHome();
    if (seatCam) { seatCam.fov = camera.fov; camera.fov = seatFov; }
    applyViewOffset();
    camera.updateProjectionMatrix();
    if (mapCamera) limitsDirty = true;
  }
  addEventListener('resize', resize, { signal });
  resize();

  const clock = new THREE.Clock();
  /** 自适应画质：持续掉帧时降低像素比（不低于 1x），稳定流畅再升回；兼容 60Hz/120Hz+ 屏幕 */
  function governor(dt) {
    if (perf.warmup > 0) { perf.warmup = Math.max(0, perf.warmup - dt); return; }
    perf.ema = perf.ema * 0.95 + dt * 1000 * 0.05;
    if (perf.ema > 34) { perf.slow += dt; perf.fast = 0; } else if (perf.ema < 20) { perf.fast += dt; perf.slow = 0; } else { perf.slow = perf.fast = 0; }
    const cap = dprCap(), floor = Math.min(cap, 1);
    let next = perf.dpr;
    if (perf.slow > 2.5 && perf.dpr > floor) next = Math.max(floor, Math.round((perf.dpr - 0.25) * 20) / 20);
    if (perf.fast > 3.0 && perf.dpr < cap) next = Math.min(cap, Math.round((perf.dpr + 0.25) * 20) / 20);
    if (next !== perf.dpr) { perf.dpr = next; perf.slow = perf.fast = 0; resize(); }
  }
  let skip = false, frameId = 0;
  function frame() {
    frameId = requestAnimationFrame(frame);
    const elapsed = clock.getDelta();
    const dt = Math.min(elapsed, 0.05);
    // 画面静止时降到约 30 帧/秒（赛道上的赛车仍在动），节省一半的显卡开销
    const busy = fly || camMoved || weather.transitioning || performance.now() - lastInteraction < 1500;
    if (busy && !fly) governor(dt); // 避开开场/切角飞行，用真实交互帧间隔判断是否掉帧
    skip = !busy && !skip;
    if (skip) { perfClock.dt += dt; return; }
    const step = Math.min(dt + perfClock.dt, 0.1); perfClock.dt = 0;
    tick(step, elapsed);
  }
  const perfClock = { dt: 0 };
  function tick(dt, visualDt = dt) {
    perf.frame++;
    const ws = weather.step(visualDt);
    if (ws.changed) applyWeatherNow();
    if (fly) {
      const progress = THREE.MathUtils.clamp((performance.now() - fly.started) / fly.duration, 0, 1);
      const e = ease(progress);
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.t0, fly.t1, e);
      limitMapTilt();
      camera.lookAt(controls.target);
      if (progress === 1) { fly = null; controls.enabled = true; lastDist = 0; limitsDirty = true; } // 飞行结束后不触发自动倾斜
    } else {
      controls.update();
      if (seatCam) pinSeatCam();
      else freeCam();
    }
    const dist = camera.position.distanceTo(controls.target);
    // 雨雾随镜头距离自适应（只在有雨雾的天气里每帧更新，晴天/黄昏/夜赛不做）
    if (weather.current.fogFar < (env.baseFog?.far ?? 14000) && Math.abs(dist - (env.fogDist ?? 0)) > 8) {
      setWeatherFog(env, scene, weather.current, dist);
    }
    camMoved = camera.position.distanceToSquared(lastCam) > 1e-4 || controls.target.distanceToSquared(lastTgt) > 1e-4;
    lastCam.copy(camera.position); lastTgt.copy(controls.target);
    // 近裁剪面随镜头距离变化：近看时 0.3 m，远看时放宽，保证深度精度
    const near = THREE.MathUtils.clamp(Math.min(dist, camera.position.y) * 0.02, 0.3, 30);
    if (Math.abs(camera.near - near) / near > 0.15) { camera.near = near; camera.updateProjectionMatrix(); }
    const shadowMoved = fitShadow(env, controls.target, dist, camera.position);
    // 阴影：夜间减弱且变化不明显，拉长重绘间隔；日间跨阈值或按固定帧间隔更新
    const shadowInterval = state.t > 0.8 ? (camMoved ? 14 : 24) : (camMoved ? 10 : 18);
    if (shadowMoved || perf.frame - perf.lastShadow >= shadowInterval) { renderer.shadowMap.needsUpdate = true; perf.lastShadow = perf.frame; }
    // 看台细节层级：镜头离看台较远时用座面条带代替逐个座位
    for (const s of stands) {
      if (!s.carpet) continue;
      const near = camera.position.distanceTo(s.center) < (MOBILE ? 170 : 220) + s.L * 0.35 || state.stand === s;
      s.mesh.visible = near; s.carpet.visible = !near;
    }
    if (camMoved && pointer && !pointerButtons) pickDirty = true;
    if (pickDirty && pointer && !fly && !pointerButtons) { pickDirty = false; pick(pointer.x, pointer.y, pointer.type); }
    env.update?.(dt);
    entry.rain?.update(camera, controls.target);
    cars.update(dt);
    entry.screens?.update(dt, cars.list);
    entry.trackside?.update(dt);
    engineAudio.update(dt, camera, cars.list, WEATHER.rain.value);
    built.update?.(dt, camera); // 赛道自己的逐帧更新（上海：卡丁车、车库内部细节）
    renderActive();
    updateLabels();
    mm.update(controls.target, camera.position);

  }

  renderDetail();
  syncList();
  initGuide(profile.info, { offer: false });
  initAbout(profile.info);
  if (!$('#shareBtn')) initShare(toast, () => { renderActive(); return renderer.domElement; });
  initDrawers(profile.info, { signal });
  fitShadow(env, controls.target, camera.position.distanceTo(controls.target), camera.position, true);
  renderer.shadowMap.needsUpdate = true;
  tick(0); // 首帧与界面都提交后，启动页才获准收尾。

  // 卫星底图开关：第一次打开时才下载影像
  {
    const btn = $('#pillSat'), credit = $('#satCredit');
    btn.classList.remove('busy');
    btn.setAttribute('aria-pressed', String(sat.on));
    credit.textContent = sat.on ? tr('影像 © ', 'Imagery © ') + SAT_CREDIT : '';
    btn.addEventListener('click', async () => {
      if (btn.classList.contains('busy')) return;
      const next = !sat.on;
      btn.setAttribute('aria-pressed', next);
      if (next) { btn.classList.add('busy'); toast(tr('正在加载卫星影像…', 'Loading satellite…')); }
      const status = await sat.set(next, (p) => { if (!signal.aborted) btn.style.setProperty('--p', p); });
      if (signal.aborted) return;
      btn.classList.remove('busy');
      btn.setAttribute('aria-pressed', sat.on);
      credit.textContent = sat.on ? tr('影像 © ', 'Imagery © ') + SAT_CREDIT : '';
      if (sat.on) toast(tr('已开启实景卫星', 'Satellite on'));
      else if (next) toast(status === 'partial'
        ? tr('卫星影像加载不完整，点按重试', 'Satellite coverage incomplete. Tap to retry.')
        : tr('卫星影像暂不可用，点按重试', 'Satellite imagery unavailable. Tap to retry.'));
      limitsDirty = true;
    }, { signal });
    onLang(() => { if (sat.on) credit.textContent = tr('影像 © ', 'Imagery © ') + SAT_CREDIT; }, { signal });
  }
  onLang(() => {
    renderList(); renderDetail(); syncList(); renderSeatBar(); renderWeatherUI();
    labels.forEach((l) => {
      if (l.kind === 'stand') l.el.innerHTML = standLabel(standById[l.id]);
      else if (l.kind === 'block') l.el.textContent = L(standById[l.id].spec.zones[l.zone], 'name');
      else if (l.kind === 'landmark') l.el.innerHTML = `<i></i><b>${L(l.lm, 'name')}</b>`;
    });
    const svg = $('#minimap svg'); if (svg) svg.setAttribute('aria-label', tr('赛道小地图', 'Track map'));
    $('#minimap').querySelectorAll('.mm-stand').forEach((g) => { const ti = g.querySelector('title'); if (ti) ti.textContent = L(standById[g.dataset.id].spec, 'name'); });
    toast(tr('已切换为中文', 'English'));
  }, { signal });

  /** 切换赛道的第一段：退出选座，镜头升到高空（与启动页“从高空俯冲下来”的镜头方向相反），地球随后盖上来 */
  function liftOff() {
    clearHover();
    const t = controls.target.clone().setY(0);
    flyTo(t.clone().add(new THREE.Vector3(-500, 6000, 0)), t, 1.7);
  }
  window.__app = { state, camera, controls, scene, renderer, stands, selectStand, enterSeats, goHome, setNight, setTimeMode, toggleSeat, seatView, track, dolly, liftOff, get seatCam() { return seatCam; }, perf };

  function resume() {
    if (frameId) return;
    clock.getDelta();
    frameId = requestAnimationFrame(frame);
  }

  function pause() {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  return {
    liftOff,
    pause,
    notify: toast,
    reveal({ startup = false, guide = false, recovering = false } = {}) {
      if (startup) setTimeout(() => loadPhotoTextures(renderer), 600);
      if (guide) initGuide(profile.info);
      flyTo(HOME.pos, HOME.target, startup ? 2.1 : recovering ? 0.65 : 1.55);
      resume();
    },
    dispose() {
      pause();
      closeDrawers();
      clearHover();
      const seats = [...state.selected.values()];
      state.selected.clear();
      for (const { stand, idx } of seats) paintSeat(stand, idx);
      exitSeatCam();
      listeners.abort();
      weatherPanel.close();
      controls.dispose();
      seatBar.remove();
      if (sat.on) void sat.set(false);
      $('#toast').classList.remove('on');
    },
  };
}
