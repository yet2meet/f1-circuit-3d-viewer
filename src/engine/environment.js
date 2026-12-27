import * as THREE from 'three';
import { V, rng, std, floodlit, lampMat, canvasTex } from './util.js';
import { WEATHER } from './weather.js';
import { BASE_GROUND_SPAN, createBaseGroundMaterial } from './textures.js';

function glowTexture() {
  return canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.14, 'rgba(255,244,214,0.48)');
    g.addColorStop(0.42, 'rgba(255,240,200,0.08)');
    g.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
}

// 天空：天顶→地平线渐变 + 动态薄云 + 真实方位太阳/日晕 + 相位月亮 + 地平线薄雾；下半球为地面色（供环境反射使用）
const SKY_VERT = 'varying vec3 vP; void main(){ vP = normalize(position); vec4 p = modelViewMatrix * vec4(position * 100.0, 0.0); gl_Position = projectionMatrix * vec4(p.xyz, 1.0); }';
const SKY_FRAG = `uniform vec3 top; uniform vec3 bottom; uniform vec3 ground;
uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunAmt;
uniform vec3 moonDir; uniform float moonAmt; uniform float moonPhase;
uniform float duskAmt; uniform float cloudAmt; uniform vec3 cloudColor; uniform vec3 cloudLit; uniform float uTime;
varying vec3 vP;

float hash21(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 2; i++){ v += a * noise2(p); p = p * 2.03 + vec2(17.1, 31.7); a *= 0.5; }
  return v;
}

void main(){
  vec3 d = normalize(vP);
  if(d.y <= -0.06){ gl_FragColor = vec4(ground, 1.0); return; }
  vec3 sDir = normalize(sunDir);
  vec3 mDir = normalize(moonDir);
  float h = clamp(d.y * 1.15 + 0.04, 0.0, 1.0);
  vec3 col = mix(bottom, top, pow(max(h, 1e-5), 0.55));
  float s = max(dot(d, sDir), 0.0);

  // 黄昏日落方向地平线暖红带
  vec3 sunsetTint = vec3(1.0, 0.48, 0.24);
  col = mix(col, sunsetTint, duskAmt * (0.28 + 0.52 * s * s * s) * exp(-max(d.y, 0.0) * 6.5));
  col = mix(col, bottom * 1.06, exp(-abs(d.y) * 18.0) * 0.55);

  // 太阳圆盘、日晕与余晖
  float sSafe = max(s, 1e-5);
  col += sunColor * (pow(sSafe, 1800.0) * 6.0 + pow(sSafe, 60.0) * 0.35 + pow(sSafe, 6.0) * (0.08 + duskAmt * 0.14)) * sunAmt;

  // 带相位与月海明暗的月亮
  float mDot = dot(d, mDir);
  if(moonAmt > 0.005 && mDot > 0.94){
    float md = acos(clamp(mDot, -1.0, 1.0));
    float moonR = 0.026;
    float moonMask = 1.0 - smoothstep(moonR * 0.85, moonR, md);
    float phaseLit = 1.0;
    float maria = 1.0;
    if(moonMask > 0.001){
      vec3 mRef = abs(mDir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 mRight = normalize(cross(mRef, mDir));
      vec3 mUp = cross(mDir, mRight);
      float mx = clamp(dot(d, mRight) / moonR, -1.0, 1.0);
      float my = clamp(dot(d, mUp) / moonR, -1.0, 1.0);
      float mz = sqrt(max(0.0, 1.0 - mx * mx - my * my));
      float pAng = acos(clamp(moonPhase * 2.0 - 1.0, -1.0, 1.0));
      vec3 lDir = normalize(vec3(sin(pAng), 0.12, cos(pAng)));
      phaseLit = smoothstep(-0.08, 0.16, dot(normalize(vec3(mx, my, mz)), lDir));
      maria = 0.84 + 0.16 * fbm(vec2(mx * 3.2 + 1.4, my * 3.2 + 2.7));
    }
    vec3 moonHalo = vec3(0.76, 0.85, 1.0) * pow(max(mDot, 1e-5), 140.0) * 0.24;
    vec3 moonDisc = vec3(0.95, 0.96, 1.0) * moonMask * phaseLit * maria * 1.4;
    col += (moonHalo + moonDisc) * moonAmt;
  }

  // 动态薄云层（随 uTime 缓步飘移，并在日照/夕照下呈现亮边）
  if(d.y > 0.01 && cloudAmt > 0.005){
    vec2 cuv = d.xz / (d.y + 0.16) * 0.95 + vec2(uTime * 0.0055, uTime * 0.0022);
    float cl = smoothstep(0.45, 0.78, fbm(cuv));
    float fade = smoothstep(0.015, 0.22, d.y);
    vec3 cc = mix(cloudColor, cloudLit, clamp(s * s * s * 0.75 + 0.25, 0.0, 1.0));
    col = mix(col, cc, cl * fade * cloudAmt);
  }

  col = mix(col, ground, smoothstep(0.0, -0.06, d.y));                    // 地面
  gl_FragColor = vec4(col, 1.0);
}`;
function skyMaterial(u, opts = {}) {
  return new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, ...opts });
}

/**
 * cfg（由各赛道档案提供）：
 *   center    视角中心 [x, n]（米）
 *   trueNorth 真北在场景 (x, n) 坐标中的单位向量
 *   sun       白天太阳的方位角、高度角（度；按比赛时刻与经纬度算出）
 *   duskSun   黄昏落日方位角、高度角（度；按比赛日落时刻算出，可选）
 *   moon      夜间月亮方位角、高度角与月相 0..1（可选）
 *   poles     是否沿赛道布置照明灯杆（灯杆位置没有可靠资料的赛道不放）
 */
export function buildEnvironment(scene, track, stands, renderer, cfg) {
  const CENTER = V(cfg.center[0], cfg.center[1]);
  const env = { glows: [] };
  const duskCfg = cfg.duskSun || { az: (cfg.sun.az + 36) % 360, el: 5.5 };
  const moonCfg = cfg.moon || { az: 145, el: 36, phase: 0.78 };
  const DAY = {
    top: C('#2f86e0'), bottom: C('#cfe6f7'), sun: C('#fff0d6'), hemiSky: C('#cfe4ff'), hemiGround: C('#7a7560'),
    sunPos: sunAt(cfg.trueNorth, cfg.sun.az, cfg.sun.el),
  };
  const DUSK = {
    top: C('#365f96'), bottom: C('#f7a467'), sun: C('#ffb066'), hemiSky: C('#ffc99e'), hemiGround: C('#6e5c4e'),
    skySunPos: sunAt(cfg.trueNorth, duskCfg.az, Math.max(3.5, duskCfg.el)),
    sunPos: sunAt(cfg.trueNorth, duskCfg.az, Math.max(11.0, duskCfg.el)),
  };
  const MOON = {
    pos: sunAt(cfg.trueNorth, moonCfg.az, Math.max(12, moonCfg.el)),
    phase: moonCfg.phase ?? 0.78,
  };
  env.DAY = DAY;
  env.DUSK = DUSK;
  env.MOON = MOON;
  const rand = rng(20040926);

  // ── 天空 ──
  const skyU = {
    top: { value: new THREE.Color() },
    bottom: { value: new THREE.Color() },
    ground: { value: new THREE.Color('#c9ccd1') },
    sunDir: { value: new THREE.Vector3(0.4, 0.75, -0.5) },
    sunColor: { value: new THREE.Color('#fff1d6') },
    sunAmt: { value: 1 },
    moonDir: { value: MOON.pos.clone().normalize() },
    moonAmt: { value: 0 },
    moonPhase: { value: MOON.phase },
    duskAmt: { value: 0 },
    cloudAmt: { value: 0.36 },
    cloudColor: { value: new THREE.Color('#eef4fb') },
    cloudLit: { value: new THREE.Color('#ffffff') },
    uTime: { value: 0 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMaterial(skyU));
  sky.renderOrder = -1000; sky.frustumCulled = false;
  scene.add(sky);
  env.skyU = skyU;

  // 星空
  const sp = [];
  for (let i = 0; i < 1400; i++) {
    const th = rand() * Math.PI * 2, ph = Math.acos(rand() * 0.95 + 0.03);
    sp.push(Math.sin(ph) * Math.cos(th) * 6000, Math.cos(ph) * 6000, Math.sin(ph) * Math.sin(th) * 6000);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  env.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  env.stars.frustumCulled = false;
  scene.add(env.stars);

  // ── 地面 ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(BASE_GROUND_SPAN, BASE_GROUND_SPAN), createBaseGroundMaterial());
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.renderOrder = -10;
  scene.add(ground);
  env.ground = ground;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  const nearStand = (x, z, pad = 0) => stands.some((s) => (s.center.x - x) ** 2 + (s.center.z - z) ** 2 < (s.radius + pad) ** 2);

  // ── 赛道照明灯杆 ──
  const poles = [];
  for (let i = 0; cfg.poles !== false && i < track.N; i += 34) {
    for (const side of [1, -1]) {
      if ((side > 0) === track.pitLeft && track.pitZone(i)) continue;
      const off = track.hw + 9 + (side > 0 ? track.gwL[i] : track.gwR[i]);
      const x = track.pts[i].x + track.nor[i].x * off * side, z = track.pts[i].z + track.nor[i].z * off * side;
      if (nearStand(x, z, -14)) continue;
      poles.push(x, z, Math.atan2(-track.nor[i].x * side, -track.nor[i].z * side));
    }
  }
  const nP = poles.length / 3, PH = 26;
  const polePositions = [];
  const poleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.5, PH, 6), std('#9aa0a8', { metalness: 0.6, roughness: 0.4 }, 0.3), nP);
  const headGeo = new THREE.BoxGeometry(4.2, 1.2, 0.8); headGeo.translate(0, 0, 0.6);
  const headMesh = new THREE.InstancedMesh(headGeo, lampMat('#f5f5f5', '#fff6de', 6), nP);
  const gp = [];
  for (let i = 0; i < nP; i++) {
    const x = poles[i * 3], z = poles[i * 3 + 1], yaw = poles[i * 3 + 2];
    p3.set(x, PH / 2, z); q.identity(); s3.set(1, 1, 1);
    poleMesh.setMatrixAt(i, m4.compose(p3, q, s3));
    p3.set(x, PH, z); q.setFromAxisAngle(up, yaw);
    headMesh.setMatrixAt(i, m4.compose(p3, q, s3));
    gp.push(x, PH, z);
    polePositions.push({ x, y: PH, z, yaw });
  }
  env.polePositions = polePositions;
  poleMesh.castShadow = true;
  scene.add(poleMesh, headMesh);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  const glow = new THREE.Points(gg, new THREE.PointsMaterial({
    map: glowTexture(), size: 18, sizeAttenuation: true, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, color: '#fff2d2', fog: false,
  }));
  scene.add(glow);
  env.glows.push(glow);

  // ── 光源 ──
  env.hemi = new THREE.HemisphereLight('#cfe6ff', '#6b7a55', 1.1);
  env.sun = new THREE.DirectionalLight('#fff4e0', 3);
  env.sun.castShadow = true;
  env.sun.shadow.mapSize.set(2048, 2048); // 阴影范围随视角缩放，2048 已足够清晰
  const sc = env.sun.shadow.camera;
  sc.left = -1250; sc.right = 1250; sc.top = 1250; sc.bottom = -1250; sc.near = 100; sc.far = 4200;
  env.sun.shadow.bias = -0.0004; env.sun.shadow.normalBias = 0.6;
  env.sun.target.position.copy(CENTER);
  scene.add(env.hemi, env.sun, env.sun.target);

  const [fogNear, fogFar] = cfg.fog || [5200, 14000];
  env.baseFog = { near: fogNear, far: fogFar };
  scene.fog = new THREE.Fog('#cfe4f5', fogNear, fogFar);

  // ── 环境反射：按当前天气按需懒烘焙并缓存（首屏只烤默认时段 1 张，明显加快进场） ──
  const envs = {};
  let envScene = null, envU = null, envRimMat = null, envBandMat = null, envNightRing = null;
  env.getEnv = (key = 'day') => {
    if (!renderer) return null;
    if (envs[key]) return envs[key];
    if (!envScene) {
      envScene = new THREE.Scene();
      envU = THREE.UniformsUtils.clone(skyU);
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMaterial(envU)));

      // Richer horizon rim & specular sky bands for crisp clearcoat / visor / glass reflections
      const rimGeo = new THREE.CylinderGeometry(18, 18, 2.2, 48, 1, true);
      envRimMat = new THREE.MeshBasicMaterial({
        color: '#ffffff', side: THREE.BackSide, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const rimMesh = new THREE.Mesh(rimGeo, envRimMat);
      rimMesh.position.y = 1.6;
      envScene.add(rimMesh);

      envBandMat = new THREE.MeshBasicMaterial({
        color: '#eef6ff', side: THREE.DoubleSide, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const bandConfigs = [
        [0, 13.5, 0, Math.PI * 0.46, 0, 26, 3.2],
        [8, 10.5, -10, Math.PI * 0.38, 0.7, 20, 2.4],
        [-9, 11.2, 9, Math.PI * 0.40, -0.65, 18, 2.2],
      ];
      for (const [bx, by, bz, rx, ry, bw, bh] of bandConfigs) {
        const band = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), envBandMat);
        band.position.set(bx, by, bz);
        band.rotation.set(rx, ry, 0);
        band.lookAt(0, 0, 0);
        envScene.add(band);
      }

      // Subtle stadium floodlight dot ring baked into night PMREM reflections
      const ringPts = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ringPts.push(Math.cos(a) * 16, 4.2 + (i % 2) * 0.8, Math.sin(a) * 16);
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));
      envNightRing = new THREE.Points(rGeo, new THREE.PointsMaterial({
        color: '#fff1cc', size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      envScene.add(envNightRing);
    }
    if (key === 'day') {
      envU.top.value.copy(DAY.top); envU.bottom.value.copy(DAY.bottom);
      envU.ground.value.set('#c9ccd1'); envU.sunDir.value.copy(DAY.sunPos).normalize();
      envU.sunColor.value.copy(DAY.sun); envU.sunAmt.value = 1; envU.moonAmt.value = 0; envU.duskAmt.value = 0;
      envU.cloudAmt.value = 0.25; envU.cloudColor.value.set('#eef4fb'); envU.cloudLit.value.set('#ffffff');
      envRimMat.color.set('#dceeff'); envRimMat.opacity = 0.22;
      envBandMat.color.set('#ffffff'); envBandMat.opacity = 0.34;
      envNightRing.material.opacity = 0;
    } else if (key === 'overcast') {
      envU.top.value.set('#7c8b9c'); envU.bottom.value.set('#c7d1dc');
      envU.ground.value.set('#6e747c'); envU.sunDir.value.copy(DAY.sunPos).normalize();
      envU.sunColor.value.set('#dce4ee'); envU.sunAmt.value = 0.14; envU.moonAmt.value = 0; envU.duskAmt.value = 0;
      envU.cloudAmt.value = 0.88; envU.cloudColor.value.set('#95a2b0'); envU.cloudLit.value.set('#dce3ec');
      envRimMat.color.set('#cfd8e2'); envRimMat.opacity = 0.18;
      envBandMat.color.set('#e6ecf2'); envBandMat.opacity = 0.22;
      envNightRing.material.opacity = 0;
    } else if (key === 'storm') {
      envU.top.value.set('#384352'); envU.bottom.value.set('#707e8f');
      envU.ground.value.set('#3c4149'); envU.sunDir.value.copy(DAY.sunPos).normalize();
      envU.sunColor.value.set('#a2b0c2'); envU.sunAmt.value = 0.04; envU.moonAmt.value = 0; envU.duskAmt.value = 0;
      envU.cloudAmt.value = 0.96; envU.cloudColor.value.set('#475262'); envU.cloudLit.value.set('#8996a8');
      envRimMat.color.set('#8b9db3'); envRimMat.opacity = 0.12;
      envBandMat.color.set('#9fb0c4'); envBandMat.opacity = 0.14;
      envNightRing.material.opacity = 0;
    } else if (key === 'dusk') {
      envU.top.value.copy(DUSK.top); envU.bottom.value.copy(DUSK.bottom);
      envU.ground.value.set('#6e5b4e'); envU.sunDir.value.copy(DUSK.skySunPos).normalize();
      envU.sunColor.value.copy(DUSK.sun); envU.sunAmt.value = 1.0; envU.moonAmt.value = 0.25; envU.duskAmt.value = 1;
      envU.cloudAmt.value = 0.42; envU.cloudColor.value.set('#9c7f90'); envU.cloudLit.value.set('#ffc488');
      envRimMat.color.set('#ffaa66'); envRimMat.opacity = 0.30;
      envBandMat.color.set('#ffd4a8'); envBandMat.opacity = 0.26;
      envNightRing.material.opacity = 0.35;
    } else {
      envU.top.value.copy(NIGHT.top); envU.bottom.value.copy(NIGHT.bottom);
      envU.ground.value.set('#0b0d10'); envU.sunDir.value.copy(MOON.pos).normalize();
      envU.sunColor.value.copy(NIGHT.sun); envU.sunAmt.value = 0; envU.moonAmt.value = 1; envU.duskAmt.value = 0;
      envU.cloudAmt.value = 0.14; envU.cloudColor.value.set('#141c2e'); envU.cloudLit.value.set('#304368');
      envRimMat.color.set('#334e7c'); envRimMat.opacity = 0.18;
      envBandMat.color.set('#89a8d8'); envBandMat.opacity = 0.10;
      envNightRing.material.opacity = 0.95;
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.02);
    pmrem.dispose();
    envs[key] = rt.texture;
    return envs[key];
  };
  env.sky = sky;
  env.center = CENTER;
  env.update = (dt) => { skyU.uTime.value += dt; };
  return env;
}

const C = (h) => new THREE.Color(h);
// 白天的太阳按比赛时刻与经纬度算出真实方位（各赛道档案给出方位角、高度角）。
// 场景坐标由 trueNorth 换算：北 N、东 E = (N.n, -N.x)，水平方向 = cos(az)·N + sin(az)·E。
const sunAt = (trueNorth, azDeg, elDeg) => {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  const [nx, nn] = trueNorth, ex = nn, en = -nx;
  const hx = Math.cos(az) * nx + Math.sin(az) * ex, hn = Math.cos(az) * nn + Math.sin(az) * en;
  return V(hx * Math.cos(el), hn * Math.cos(el), Math.sin(el)).multiplyScalar(2000);
};
const NIGHT = {
  top: C('#02040c'), bottom: C('#111d38'), sun: C('#8fb0ff'), hemiSky: C('#22355e'), hemiGround: C('#06080d'),
  sunPos: new THREE.Vector3(-700, 1400, -500),
};

const OVERCAST_RAIN = {
  top: C('#7c8b9c'), bottom: C('#c7d1dc'), ground: C('#6e747c'),
  cloudColor: C('#95a2b0'), cloudLit: C('#dce3ec'),
  hemiSky: C('#c4cfdc'), hemiGround: C('#585d63'), sun: C('#dce4ee'),
};
const OVERCAST_STORM = {
  top: C('#384352'), bottom: C('#707e8f'), ground: C('#3c4149'),
  cloudColor: C('#475262'), cloudLit: C('#8996a8'),
  hemiSky: C('#8594a6'), hemiGround: C('#383d44'), sun: C('#a2b0c2'),
};

/**
 * 自由视角按距离推远雾层。赛道镜头只让远处的山体和建筑逐渐融入天际线，
 * 转播机位切换时保持相同的能见度。
 */
export function setWeatherFog(env, scene, ws, camDist = 0, racing = false) {
  env.fogDist = camDist;
  env.raceFog = racing;
  if (racing) {
    const rain = ws.rain ?? 0;
    scene.fog.near = THREE.MathUtils.lerp(150, 65, rain);
    scene.fog.far = THREE.MathUtils.lerp(3900, 1650, rain);
    return;
  }
  const baseNear = env.baseFog?.near ?? 5200, baseFar = env.baseFog?.far ?? 14000;
  const far = Math.min(baseFar, Math.max(ws.fogFar ?? baseFar, camDist * 3.6));
  const near = Math.min(far * 0.62, Math.max(Math.min(baseNear, ws.fogNear ?? baseNear), camDist * 1.0));
  scene.fog.near = near;
  scene.fog.far = far;
}

/** 统一应用 5 档天气状态（phase 0..1 管昼夜，overcast 0..1 管小雨/暴雨阴沉度与积水倒影） */
export function applyWeather(env, scene, ws) {
  const L = THREE.MathUtils.lerp, DAY = env.DAY, DUSK = env.DUSK, MOON = env.MOON;
  const t = ws.phase ?? 0;
  const ov = ws.overcast ?? 0;
  const toDusk = THREE.MathUtils.clamp(t * 2, 0, 1);
  const toNight = THREE.MathUtils.clamp((t - 0.5) * 2, 0, 1);
  const duskAmt = Math.sin(t * Math.PI) * (1 - ov);

  if (t <= 0.5) {
    env.skyU.top.value.lerpColors(DAY.top, DUSK.top, toDusk);
    env.skyU.bottom.value.lerpColors(DAY.bottom, DUSK.bottom, toDusk);
    env.sun.color.lerpColors(DAY.sun, DUSK.sun, toDusk);
    env.sun.intensity = L(3.6, 3.1, toDusk);
    env.sunDir = new THREE.Vector3().lerpVectors(DAY.sunPos, DUSK.sunPos, toDusk).normalize();
    env.skyU.sunDir.value.lerpVectors(DAY.sunPos, DUSK.skySunPos, toDusk).normalize();
    env.hemi.color.lerpColors(DAY.hemiSky, DUSK.hemiSky, toDusk);
    env.hemi.groundColor.lerpColors(DAY.hemiGround, DUSK.hemiGround, toDusk);
    env.hemi.intensity = L(0.48, 0.72, toDusk);
    env.skyU.cloudColor.value.lerpColors(C('#eef4fb'), C('#9c7f90'), toDusk);
    env.skyU.cloudLit.value.lerpColors(C('#ffffff'), C('#ffc488'), toDusk);
    env.skyU.cloudAmt.value = L(0.34, 0.46, toDusk);
    env.skyU.ground.value.lerpColors(C('#c9ccd1'), C('#6e5b4e'), toDusk);
  } else {
    env.skyU.top.value.lerpColors(DUSK.top, NIGHT.top, toNight);
    env.skyU.bottom.value.lerpColors(DUSK.bottom, NIGHT.bottom, toNight);
    env.sun.color.lerpColors(DUSK.sun, NIGHT.sun, toNight);
    env.sun.intensity = L(3.1, 0.36, toNight);
    env.sunDir = new THREE.Vector3().lerpVectors(DUSK.sunPos, MOON.pos, toNight).normalize();
    env.skyU.sunDir.value.lerpVectors(DUSK.skySunPos, MOON.pos, toNight).normalize();
    env.hemi.color.lerpColors(DUSK.hemiSky, NIGHT.hemiSky, toNight);
    env.hemi.groundColor.lerpColors(DUSK.hemiGround, NIGHT.hemiGround, toNight);
    env.hemi.intensity = L(0.72, 0.24, toNight);
    env.skyU.cloudColor.value.lerpColors(C('#9c7f90'), C('#131b2e'), toNight);
    env.skyU.cloudLit.value.lerpColors(C('#ffc488'), C('#354b74'), toNight);
    env.skyU.cloudAmt.value = L(0.46, 0.16, toNight);
    env.skyU.ground.value.lerpColors(C('#6e5b4e'), C('#07090c'), toNight);
  }

  let sunAmt = 1 - THREE.MathUtils.smoothstep(t, 0.55, 0.78);
  let moonAmt = THREE.MathUtils.smoothstep(t, 0.38, 0.85);
  let starsOp = THREE.MathUtils.smoothstep(t, 0.42, 0.92);

  if (ov > 0.001) {
    const stormMix = THREE.MathUtils.smoothstep(ov, 0.65, 1.0);
    const ovTop = C('#000').lerpColors(OVERCAST_RAIN.top, OVERCAST_STORM.top, stormMix);
    const ovBot = C('#000').lerpColors(OVERCAST_RAIN.bottom, OVERCAST_STORM.bottom, stormMix);
    const ovGnd = C('#000').lerpColors(OVERCAST_RAIN.ground, OVERCAST_STORM.ground, stormMix);
    const ovCC = C('#000').lerpColors(OVERCAST_RAIN.cloudColor, OVERCAST_STORM.cloudColor, stormMix);
    const ovCL = C('#000').lerpColors(OVERCAST_RAIN.cloudLit, OVERCAST_STORM.cloudLit, stormMix);
    const ovHS = C('#000').lerpColors(OVERCAST_RAIN.hemiSky, OVERCAST_STORM.hemiSky, stormMix);
    const ovHG = C('#000').lerpColors(OVERCAST_RAIN.hemiGround, OVERCAST_STORM.hemiGround, stormMix);
    const ovSun = C('#000').lerpColors(OVERCAST_RAIN.sun, OVERCAST_STORM.sun, stormMix);

    env.skyU.top.value.lerp(ovTop, ov);
    env.skyU.bottom.value.lerp(ovBot, ov);
    env.skyU.ground.value.lerp(ovGnd, ov);
    env.skyU.cloudColor.value.lerp(ovCC, ov);
    env.skyU.cloudLit.value.lerp(ovCL, ov);
    env.skyU.cloudAmt.value = L(env.skyU.cloudAmt.value, ws.cloudAmt ?? 0.9, ov);
    env.hemi.color.lerp(ovHS, ov);
    env.hemi.groundColor.lerp(ovHG, ov);
    env.sun.color.lerp(ovSun, ov);
    sunAmt *= 1 - ov * 0.95;
    moonAmt *= 1 - ov;
    starsOp *= 1 - ov;
  }

  env.sun.intensity *= ws.sunMult ?? 1;
  env.hemi.intensity *= ws.hemiMult ?? 1;

  // 暴雨闪电柔光照亮天空与漫射光
  const flash = WEATHER.lightning.value;
  if (flash > 0.001) {
    const flashCol = C('#dce8ff');
    env.skyU.top.value.lerp(flashCol, flash * 0.42);
    env.skyU.bottom.value.lerp(flashCol, flash * 0.25);
    env.hemi.intensity += flash * 0.95;
  }

  scene.fog.color.copy(env.skyU.bottom.value);
  setWeatherFog(env, scene, ws, env.fogDist ?? 0, env.raceFog);
  env.sun.position.copy(env.sun.target.position).addScaledVector(env.sunDir, 2000);
  env.skyU.sunColor.value.copy(env.sun.color);
  env.skyU.duskAmt.value = duskAmt;
  env.skyU.sunAmt.value = sunAmt;
  env.skyU.moonAmt.value = moonAmt;

  if (env.getEnv) {
    const envKey = ov > 0.82 ? 'storm' : ov > 0.35 ? 'overcast' : t < 0.25 ? 'day' : t < 0.75 ? 'dusk' : 'night';
    scene.environment = env.getEnv(envKey);
    const dryEnvI = t <= 0.5 ? L(0.55, 0.65, toDusk) : L(0.65, 0.28, toNight);
    const rainEnvI = L(1.12, 1.02, THREE.MathUtils.smoothstep(ov, 0.65, 1.0));
    scene.environmentIntensity = L(dryEnvI, rainEnvI, ov);
  }
  env.stars.material.opacity = starsOp;
}

/** 兼容旧签名：t: 0 = 白天, 0.5 = 黄昏, 1 = 黑夜 */
export function applyTime(env, scene, t) {
  applyWeather(env, scene, {
    phase: t,
    overcast: 0,
    fogNear: t < 0.25 ? 5200 : 4200,
    fogFar: t < 0.25 ? 14000 : 12000,
    sunMult: 1,
    hemiMult: 1,
    cloudAmt: t <= 0.5 ? THREE.MathUtils.lerp(0.36, 0.46, t * 2) : THREE.MathUtils.lerp(0.46, 0.16, (t - 0.5) * 2),
  });
}

/** 阴影范围跟随视角：镜头越近，阴影贴图覆盖的范围越小、越清晰；光空间纹素对齐消除过弯阴影爬行闪动 */
// 斜看时镜头附近的物体也要在阴影范围内：阴影中心从目标点往镜头的地面投影挪一段，范围同时覆盖两者
const _fitC = new THREE.Vector3();
const _lFwd = new THREE.Vector3();
const _lRight = new THREE.Vector3();
const _lUp = new THREE.Vector3();
const _snapT = new THREE.Vector3();
const _wUp = new THREE.Vector3(0, 1, 0);
const _defSunDir = new THREE.Vector3(0.4, 0.75, -0.5).normalize();
export function fitShadow(env, aim, dist, eye, force = false, fixedHalf = 0) {
  let target = aim, half = fixedHalf > 0 ? fixedHalf : THREE.MathUtils.clamp(dist * 0.85, 45, 1300);
  if (eye) {
    _fitC.copy(eye);
    const span = Math.hypot(_fitC.x - aim.x, _fitC.z - aim.z);
    _fitC.lerpVectors(aim, _fitC, 0.45);
    // A tight race shadow frustum must follow the road over hill crests.
    if (!fixedHalf) _fitC.y = 0;
    target = _fitC;
    if (!(fixedHalf > 0)) {
      half = THREE.MathUtils.clamp(Math.max(dist * 0.6, span * 0.6 + 30), 45, 1300);
    }
  }
  const cam = env.sun.shadow.camera;
  const curHalf = cam.right;
  const texel = (half * 2) / env.sun.shadow.mapSize.x;
  _lFwd.copy(env.sunDir || _defSunDir).normalize();
  _lRight.crossVectors(_wUp, _lFwd);
  if (_lRight.lengthSq() < 1e-6) _lRight.set(1, 0, 0);
  else _lRight.normalize();
  _lUp.crossVectors(_lFwd, _lRight).normalize();
  const u = Math.round(target.dot(_lRight) / texel) * texel;
  const v = Math.round(target.dot(_lUp) / texel) * texel;
  const w = target.dot(_lFwd);
  _snapT.set(0, 0, 0).addScaledVector(_lRight, u).addScaledVector(_lUp, v).addScaledVector(_lFwd, w);
  const shiftSq = env.sun.target.position.distanceToSquared(_snapT);
  const moveThresh = Math.max(texel * 8, fixedHalf > 0 ? fixedHalf * 0.20 : curHalf * 0.07);
  const moved = force || shiftSq > moveThresh * moveThresh;
  if (moved) {
    env.sun.target.position.copy(_snapT);
    env.sun.target.updateMatrixWorld();
  }
  if (env.sunDir) env.sun.position.copy(env.sun.target.position).addScaledVector(env.sunDir, 2000);
  const resized = force || Math.abs(curHalf - half) / half > 0.06;
  if (resized) {
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.near = 1500; cam.far = 2600 + half;
    cam.updateProjectionMatrix();
    env.sun.shadow.normalBias = texel * 1.2;
    env.sun.shadow.bias = -0.00015;
  }
  return moved || resized;
}
