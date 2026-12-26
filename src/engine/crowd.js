// Grandstand atmosphere: instanced animated seated crowd, fascia sponsor banners, and Fan Zone clusters.
import * as THREE from 'three';
import { rng, floodlit, std } from './util.js';
import { createGrandstandBannerTexture } from './sponsors.js';
import { humanGeometries, HUMAN_SKIN_TONES } from './humans.js';

const UP = new THREE.Vector3(0, 1, 0);

// Weighted fan jersey palettes by circuit id (realistic F1 fan wear with subtle home-team bias).
const BASE_PALETTE = [
  ['#dc0000', 18], // Ferrari Red
  ['#ff8000', 11], // McLaren Papaya
  ['#1e3264', 12], // Red Bull Navy
  ['#00d2be', 9],  // Mercedes Teal
  ['#1d2026', 10], // Mercedes Black
  ['#006f62', 8],  // Aston Green
  ['#0090ff', 7],  // Alpine Blue
  ['#ff87bc', 4],  // Alpine Pink
  ['#f0f2f5', 10], // White casual
  ['#f5c518', 6],  // Yellow accent
  ['#8c939d', 5],  // Grey casual
];

const CIRCUIT_BIASES = {
  it: [['#dc0000', 38], ['#c00000', 18], ['#e81e10', 12]],
  gb: [['#ff8000', 22], ['#00d2be', 16], ['#e2e6eb', 14]],
  sh: [['#dc0000', 26], ['#f5c518', 14], ['#f0f2f5', 12]],
  at: [['#ff6a00', 28], ['#1e3264', 18]],
  nl: [['#ff6a00', 46], ['#ff8800', 14]],
  es: [['#006f62', 18], ['#dc0000', 16], ['#0090ff', 10]],
  mc: [['#dc0000', 22], ['#f0f2f5', 16], ['#1e3264', 12]],
};

function buildPalettePicker(circuitId) {
  const entries = [...BASE_PALETTE, ...(CIRCUIT_BIASES[circuitId] || [])];
  let total = 0;
  const cumulative = entries.map(([color, weight]) => {
    total += weight;
    return [color, total];
  });
  return (rand) => {
    const r = rand() * total;
    for (let i = 0; i < cumulative.length; i++) {
      if (r <= cumulative[i][1]) return cumulative[i][0];
    }
    return entries[0][0];
  };
}

function attachCrowdWave(mat, uCrowdTime, keySuffix) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uCrowdTime = uCrowdTime;
    shader.vertexShader =
      'uniform float uCrowdTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    vec2 crowdXZ = vec2(0.0);
    #ifdef USE_INSTANCING
      crowdXZ = instanceMatrix[3].xz;
    #endif
    float cPhase = dot(crowdXZ, vec2(0.37, 0.71));
    float cWave = sin(uCrowdTime * 2.1 + cPhase) * 0.018;
    float cCheer = pow(max(0.0, sin(uCrowdTime * 0.72 + dot(crowdXZ, vec2(0.045, 0.032)))), 7.0) * 0.075;
    float cMask = smoothstep(0.45, 0.92, transformed.y);
    transformed.y += (cWave + cCheer) * cMask;
    transformed.x += sin(uCrowdTime * 1.45 + cPhase * 1.3) * 0.014 * cMask;
  }`
      );
  };
  mat.customProgramCacheKey = () => prevKey + '|' + keySuffix;
  return mat;
}

function attachFlagWave(mat, uCrowdTime) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uCrowdTime = uCrowdTime;
    shader.vertexShader =
      'uniform float uCrowdTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    vec2 fXZ = vec2(0.0);
    #ifdef USE_INSTANCING
      fXZ = instanceMatrix[3].xz;
    #endif
    float fPhase = dot(fXZ, vec2(0.21, 0.37));
    float fEdge = clamp(transformed.x + 0.45, 0.0, 1.0);
    float fH = clamp(transformed.y / 3.8, 0.0, 1.0);
    transformed.z += sin(uCrowdTime * 4.2 + fPhase + transformed.y * 1.1) * 0.20 * fEdge * fH;
    transformed.x += cos(uCrowdTime * 2.3 + fPhase) * 0.05 * fH;
  }`
      );
  };
  mat.customProgramCacheKey = () => prevKey + '|flag-sway-v1';
  return mat;
}

function createBannerGroup(stands, circuitId) {
  const group = new THREE.Group();
  const texCache = new Map();
  const planeGeo = new THREE.PlaneGeometry(1, 1);

  for (const s of stands) {
    if (!s.seats?.length || !s.parts?.length || !s.spec) continue;
    const code = s.spec.code || s.spec.id || '';
    const name = s.spec.nameEn || s.spec.name || '';
    const key = `${circuitId}|${code}|${name}`;
    let mat = texCache.get(key);
    if (!mat) {
      let tex = null;
      try {
        tex = createGrandstandBannerTexture(code, name, circuitId);
      } catch {
        tex = null;
      }
      if (!tex) continue;
      mat = floodlit(new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        metalness: 0.08,
        side: THREE.FrontSide,
      }), 0.42);
      texCache.set(key, mat);
    }

    for (const p of s.parts) {
      if (!p.front || !p.f || (p.L ?? 0) < 12) continue;
      let bw = Math.min((p.L ?? 20) * 0.72, 34);
      bw = p.pick?.arc ? Math.min(bw, 14) : Math.min(bw, 28);
      const bh = 0.82;
      // Texture is 1024x128 (8:1, RepeatWrapping): scale uv.x to keep exact 1:1 aspect ratio
      const bannerGeo = planeGeo.clone();
      const uvAttr = bannerGeo.getAttribute('uv');
      const uScale = bw / (bh * 8);
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setX(i, uvAttr.getX(i) * uScale);
      }
      uvAttr.needsUpdate = true;
      const banner = new THREE.Mesh(bannerGeo, mat);
      banner.scale.set(bw, bh, 1);
      banner.position.set(
        p.front.x + p.f.x * 0.35,
        (p.front.y ?? 0) + 0.48,
        p.front.z + p.f.z * 0.35,
      );
      banner.rotation.y = Math.atan2(p.f.x, p.f.z);
      banner.renderOrder = 1;
      group.add(banner);
    }
  }
  return group;
}

function createFanZones(stands, track, circuitId, groundAt, uCrowdTime) {
  const group = new THREE.Group();
  // Street/harbor circuits have water or dense urban buildings immediately behind grandstands;
  // never spawn generic pagoda tent clusters behind them.
  if (circuitId === 'mc' || circuitId === 'sg' || circuitId === 'lv') return group;
  const seated = stands
    .filter(s => s.seats?.length && s.center && s.f)
    .sort((a, b) => b.seats.length - a.seats.length);

  if (!seated.length) return group;

  const isClear = (x, z, owner) => {
    if (track?.distTo && track.distTo(x, z) <= 28) return false;
    for (const other of stands) {
      if (other === owner || !other.center) continue;
      const dx = x - other.center.x;
      const dz = z - other.center.z;
      const minR = Math.max(20, (other.radius || 25) * 0.78);
      if (dx * dx + dz * dz < minR * minR) return false;
    }
    return true;
  };

  const clusters = [];
  for (const s of seated) {
    if (clusters.length >= 3) break;
    const f = s.f;
    const side = new THREE.Vector3(-f.z, 0, f.x);
    const backDist = Math.max(20, (s.D || 22) * 0.72 + 16);
    const candidates = [
      [0, backDist],
      [0, backDist + 14],
      [18, backDist + 8],
      [-18, backDist + 8],
      [0, backDist + 28],
    ];
    for (const [lat, back] of candidates) {
      const cx = s.center.x - f.x * back + side.x * lat;
      const cz = s.center.z - f.z * back + side.z * lat;
      if (isClear(cx, cz, s)) {
        const gy = groundAt ? groundAt(cx, cz) : (s.parts?.[0]?.front?.y ?? 0);
        clusters.push({ cx, cz, gy, f: f.clone(), side: side.clone(), seed: (s.spec?.id?.charCodeAt(0) || 1) * 97 + clusters.length * 31 });
        break;
      }
    }
  }

  if (!clusters.length) return group;

  const tentMatrices = [];
  const flagMatrices = [];
  const flagColors = [];
  const flagPalette = ['#e10600', '#ff8000', '#00d2be', '#1e5bc6', '#f5c518', '#006f62', '#ff87bc', '#ffffff'];
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3(1, 1, 1);

  const archPostGeo = new THREE.BoxGeometry(0.45, 5.2, 0.45);
  const archBeamGeo = new THREE.BoxGeometry(8.8, 1.05, 0.55);
  const archFrameMat = std('#1d2228', { roughness: 0.45, metalness: 0.55 }, 0.25);
  const archBannerColors = ['#e10600', '#ff8000', '#0090ff'];

  for (let ci = 0; ci < clusters.length; ci++) {
    const cl = clusters[ci];
    const rand = rng(cl.seed + circuitId.charCodeAt(0) * 13);
    const yaw = Math.atan2(cl.f.x, cl.f.z);
    q4.setFromAxisAngle(UP, yaw);

    // 4-6 white pagoda tents arranged behind the grandstand
    const cols = 3, rows = 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === 1 && c === 1 && rand() < 0.35) continue;
        const tx = cl.cx + cl.side.x * ((c - 1) * 8.2) - cl.f.x * (r * 8.0);
        const tz = cl.cz + cl.side.z * ((c - 1) * 8.2) - cl.f.z * (r * 8.0);
        const ty = groundAt ? groundAt(tx, tz) : cl.gy;
        m4.compose(v3.set(tx, ty, tz), q4, s3);
        tentMatrices.push(m4.clone());
      }
    }

    // Feather flags lining the approach
    for (let k = -2; k <= 2; k++) {
      const fx = cl.cx + cl.side.x * (k * 5.2) + cl.f.x * 6.5;
      const fz = cl.cz + cl.side.z * (k * 5.2) + cl.f.z * 6.5;
      const fy = groundAt ? groundAt(fx, fz) : cl.gy;
      const fq = new THREE.Quaternion().setFromAxisAngle(UP, yaw + (rand() - 0.5) * 0.45);
      m4.compose(v3.set(fx, fy, fz), fq, s3);
      flagMatrices.push(m4.clone());
      flagColors.push(flagPalette[Math.floor(rand() * flagPalette.length)]);
    }

    // Sponsor totem arch at the front center of each fan zone cluster
    const archGroup = new THREE.Group();
    const ay = groundAt ? groundAt(cl.cx + cl.f.x * 5.5, cl.cz + cl.f.z * 5.5) : cl.gy;
    archGroup.position.set(cl.cx + cl.f.x * 5.5, ay, cl.cz + cl.f.z * 5.5);
    archGroup.rotation.y = yaw;
    const postL = new THREE.Mesh(archPostGeo, archFrameMat);
    postL.position.set(-4.1, 2.6, 0);
    const postR = new THREE.Mesh(archPostGeo, archFrameMat);
    postR.position.set(4.1, 2.6, 0);
    const header = new THREE.Mesh(
      archBeamGeo,
      std(archBannerColors[ci % archBannerColors.length], { roughness: 0.4, metalness: 0.2 }, 0.65),
    );
    header.position.set(0, 4.95, 0);
    archGroup.add(postL, postR, header);
    group.add(archGroup);
  }

  if (tentMatrices.length) {
    // White pagoda tent: walls + peaked pyramid canopy
    const wallGeo = new THREE.BoxGeometry(5.2, 2.5, 5.2).translate(0, 1.25, 0);
    const roofGeo = new THREE.ConeGeometry(4.15, 2.35, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 3.65, 0);

    const wallMat = std('#e7eaee', { roughness: 0.85 }, 0.28);
    const roofMat = std('#f7f9fb', { roughness: 0.55 }, 0.38);

    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, tentMatrices.length);
    const roofMesh = new THREE.InstancedMesh(roofGeo, roofMat, tentMatrices.length);
    tentMatrices.forEach((mm, i) => {
      wallMesh.setMatrixAt(i, mm);
      roofMesh.setMatrixAt(i, mm);
    });
    wallMesh.castShadow = roofMesh.castShadow = true;
    wallMesh.receiveShadow = roofMesh.receiveShadow = true;
    group.add(wallMesh, roofMesh);
  }

  if (flagMatrices.length) {
    const poleGeo = new THREE.CylinderGeometry(0.035, 0.05, 4.2, 5).translate(0, 2.1, 0);
    const flagGeo = new THREE.PlaneGeometry(0.95, 2.65, 2, 5).translate(0.50, 2.95, 0);
    const poleMat = std('#b5bdc6', { roughness: 0.4, metalness: 0.65 }, 0.2);
    const flagMat = attachFlagWave(
      floodlit(new THREE.MeshStandardMaterial({ roughness: 0.65, side: THREE.DoubleSide }), 0.48),
      uCrowdTime,
    );

    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, flagMatrices.length);
    const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, flagMatrices.length);
    const col = new THREE.Color();
    flagMatrices.forEach((mm, i) => {
      poleMesh.setMatrixAt(i, mm);
      flagMesh.setMatrixAt(i, mm);
      flagMesh.setColorAt(i, col.set(flagColors[i]));
    });
    poleMesh.castShadow = flagMesh.castShadow = false;
    group.add(poleMesh, flagMesh);
  }

  return group;
}

export function buildGrandstandAtmosphere(
  scene,
  stands,
  track,
  { circuitId = 'sh', groundAt = null, mobile = false } = {},
) {
  const uCrowdTime = { value: 0 };
  const MAX_CROWD = mobile ? 8500 : 22000;
  const TARGET_OCCUPANCY = 0.70;

  const eligible = stands.filter(s => s.seats?.length && s.base && s.rot);
  const totalSeats = eligible.reduce((sum, s) => sum + s.seats.length, 0);
  const fillRatio = totalSeats > 0 ? Math.min(TARGET_OCCUPANCY, MAX_CROWD / totalSeats) : 0;

  const { top: topGeo, bottom: bottomGeo, skin: skinGeo } = humanGeometries('sitFan');
  const topMat = attachCrowdWave(
    floodlit(new THREE.MeshStandardMaterial({ roughness: 0.82 }), 0.42),
    uCrowdTime,
    'crowd-top-wave-v2',
  );
  const bottomMat = attachCrowdWave(
    floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 0.34),
    uCrowdTime,
    'crowd-bottom-wave-v2',
  );
  const skinMat = attachCrowdWave(
    floodlit(new THREE.MeshStandardMaterial({ roughness: 0.72 }), 0.36),
    uCrowdTime,
    'crowd-skin-wave-v2',
  );

  const pickColor = buildPalettePicker(circuitId);
  const standCrowdMap = new Map();
  const standCrowdData = new Map();

  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const zeroM4 = new THREE.Matrix4().makeScale(0, 0, 0);

  let remainingCap = MAX_CROWD;

  for (const s of eligible) {
    const n = s.seats.length;
    const rand = rng(((s.spec?.id?.charCodeAt(0) || 7) * 2654435761) >>> 0);
    const chosen = [];
    for (let i = 0; i < n; i++) {
      if (chosen.length >= remainingCap) break;
      if (rand() < fillRatio) chosen.push(i);
    }
    if (!chosen.length) {
      s.crowdMeshes = [];
      continue;
    }
    remainingCap -= chosen.length;

    const topMesh = new THREE.InstancedMesh(topGeo, topMat, chosen.length);
    const bottomMesh = new THREE.InstancedMesh(bottomGeo, bottomMat, chosen.length);
    const skinMesh = new THREE.InstancedMesh(skinGeo, skinMat, chosen.length);
    topMesh.castShadow = bottomMesh.castShadow = skinMesh.castShadow = false;
    topMesh.receiveShadow = bottomMesh.receiveShadow = skinMesh.receiveShadow = true;

    const seatToInstance = new Map();
    const baseMatrices = new Float32Array(chosen.length * 16);

    for (let k = 0; k < chosen.length; k++) {
      const i = chosen[k];
      const yaw = s.rot[i] + (rand() - 0.5) * 0.22;
      q4.setFromAxisAngle(UP, yaw);
      const sx = 0.92 + rand() * 0.16;
      const sy = 0.91 + rand() * 0.18;
      pos.set(s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]);
      m4.compose(pos, q4, scl.set(sx, sy, sx));
      topMesh.setMatrixAt(k, m4);
      bottomMesh.setMatrixAt(k, m4);
      skinMesh.setMatrixAt(k, m4);
      m4.toArray(baseMatrices, k * 16);
      seatToInstance.set(i, k);

      col.set(pickColor(rand)).offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.06);
      topMesh.setColorAt(k, col);

      col.set(HUMAN_SKIN_TONES[Math.floor(rand() * HUMAN_SKIN_TONES.length)]).offsetHSL(0, 0, (rand() - 0.5) * 0.04);
      skinMesh.setColorAt(k, col);
    }
    topMesh.instanceMatrix.needsUpdate = true;
    bottomMesh.instanceMatrix.needsUpdate = true;
    skinMesh.instanceMatrix.needsUpdate = true;
    if (topMesh.instanceColor) topMesh.instanceColor.needsUpdate = true;
    if (skinMesh.instanceColor) skinMesh.instanceColor.needsUpdate = true;

    // The instances never leave their seats. Include feet, caps and shader motion
    // in one conservative bound, even while individual spectators are hidden.
    topMesh.computeBoundingSphere();
    topMesh.boundingSphere.radius += 1;
    bottomMesh.boundingSphere = skinMesh.boundingSphere = topMesh.boundingSphere;
    scene.add(topMesh, bottomMesh, skinMesh);
    const trio = [topMesh, bottomMesh, skinMesh];
    s.crowdMeshes = trio;
    standCrowdMap.set(s, trio);
    standCrowdData.set(s, { topMesh, bottomMesh, skinMesh, chosen, seatToInstance, baseMatrices });
  }

  const bannerGroup = createBannerGroup(stands, circuitId);
  scene.add(bannerGroup);

  const fanZoneGroup = createFanZones(stands, track, circuitId, groundAt, uCrowdTime);
  scene.add(fanZoneGroup);

  let isVisible = true;
  let hiddenStand = null;
  const lodHidden = new Set();
  const baseLodDist = mobile ? 280 : 460;
  let hiddenSeatState = null;
  let trackView = false;

  function applyVisibility() {
    for (const [s, pair] of standCrowdMap) {
      const show = isVisible && s !== hiddenStand && !lodHidden.has(s);
      for (const m of pair) m.visible = show;
    }
    bannerGroup.visible = isVisible;
    fanZoneGroup.visible = isVisible;
  }

  function restoreHiddenSeatInstances() {
    if (!hiddenSeatState) return;
    const { entry, indices } = hiddenSeatState;
    for (const k of indices) {
      m4.fromArray(entry.baseMatrices, k * 16);
      entry.topMesh.setMatrixAt(k, m4);
      entry.bottomMesh.setMatrixAt(k, m4);
      entry.skinMesh.setMatrixAt(k, m4);
    }
    entry.topMesh.instanceMatrix.needsUpdate = true;
    entry.bottomMesh.instanceMatrix.needsUpdate = true;
    entry.skinMesh.instanceMatrix.needsUpdate = true;
    hiddenSeatState = null;
  }

  return {
    update(dt) {
      if (!isVisible) return;
      uCrowdTime.value += Math.min(0.05, Math.max(0, dt || 0));
    },
    setVisible(bool) {
      isVisible = Boolean(bool);
      applyVisibility();
    },
    syncSeatMode(activeStand, inSeatMode) {
      hiddenStand = inSeatMode ? (activeStand || null) : null;
      applyVisibility();
    },
    syncSeatView(stand, seatIdx) {
      restoreHiddenSeatInstances();
      if (!stand || seatIdx == null) return;
      const entry = standCrowdData.get(stand);
      if (!entry || !stand.base || !stand.rot) return;
      if (seatIdx < 0 || seatIdx * 3 + 2 >= stand.base.length) return;

      const sx = stand.base[seatIdx * 3];
      const sz = stand.base[seatIdx * 3 + 2];
      const yaw = stand.rot[seatIdx] || 0;
      // Spectators face local -Z in humanGeometries('sitFan').
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const hidden = [];

      const selfK = entry.seatToInstance.get(seatIdx);
      if (selfK !== undefined) hidden.push(selfK);

      for (let k = 0; k < entry.chosen.length; k++) {
        const i = entry.chosen[k];
        if (i === seatIdx) continue;
        const dx = stand.base[i * 3] - sx;
        const dz = stand.base[i * 3 + 2] - sz;
        const d2 = dx * dx + dz * dz;
        if (d2 > 1.25 * 1.25) continue;
        const along = dx * fx + dz * fz;
        if (along >= -0.05 && along <= 1.25) {
          hidden.push(k);
        }
      }

      if (!hidden.length) return;
      for (const k of hidden) {
        entry.topMesh.setMatrixAt(k, zeroM4);
        entry.bottomMesh.setMatrixAt(k, zeroM4);
        entry.skinMesh.setMatrixAt(k, zeroM4);
      }
      entry.topMesh.instanceMatrix.needsUpdate = true;
      entry.bottomMesh.instanceMatrix.needsUpdate = true;
      entry.skinMesh.instanceMatrix.needsUpdate = true;
      hiddenSeatState = { stand, entry, indices: hidden };
    },
    updateLOD(camera, activeStand, racing) {
      if (trackView !== racing) {
        trackView = racing;
        const geometry = humanGeometries(racing ? 'trackFan' : 'sitFan');
        for (const [shirt, pants, face] of standCrowdMap.values()) {
          shirt.geometry = geometry.top;
          pants.geometry = geometry.bottom;
          face.geometry = geometry.skin;
        }
      }
      const camPos = camera.position;
      let changed = false;
      for (const s of standCrowdMap.keys()) {
        const maxDist = baseLodDist + (s.L || 60) * 0.45;
        const shouldHide = (racing || s !== activeStand) && camPos.distanceTo(s.center) > maxDist;
        const wasHidden = lodHidden.has(s);
        if (shouldHide !== wasHidden) {
          if (shouldHide) lodHidden.add(s);
          else lodHidden.delete(s);
          changed = true;
        }
      }
      if (changed) applyVisibility();
    },
  };
}
