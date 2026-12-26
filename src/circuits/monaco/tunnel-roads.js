import * as THREE from 'three';
import clipping from 'polygon-clipping';
import { asGround } from '../../engine/osm.js';
import { groundDetail } from '../../engine/textures.js';
import { canvasTex, floodlit, lampMat, night, ribbon, std, V } from '../../engine/util.js';
import { meshBatch, sign } from '../../kits/mesh-kit.js';
import { bounds, contains, indexPath, polygonIndex, sampleLine } from '../../kits/circuit-kit.js';
import { closeRing, polyAreaAbs as ringAreaAbs, safeMerge } from '../../kits/geo-kit.js';
import { buildSegmentedRibbon, getOsmGroup, terrainPolyGeo } from '../../kits/roads-kit.js';
import { WEATHER } from '../../engine/weather.js';
import { groundAt } from './terrain.js';

function triangulateMultiPolyXZ(multiList, y = 0, uvScale = 0.04) {
  const pos = [];
  const uvs = [];
  const nrm = [];
  const idx = [];
  for (const multi of multiList) {
    const outerRaw = multi[0];
    if (!outerRaw || outerRaw.length < 4) continue;
    const outerPts = outerRaw.slice(0, -1);
    if (ringAreaAbs(outerPts) < 2.0) continue;
    const contour = outerPts.map(([x, n]) => new THREE.Vector2(x, n));
    const holes = multi.slice(1)
      .map((h) => h.slice(0, -1))
      .filter((h) => h.length >= 3 && ringAreaAbs(h) >= 1.0)
      .map((h) => h.map(([x, n]) => new THREE.Vector2(x, n)));
    const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    if (!tris.length) continue;
    const ptsAll = [...contour];
    for (const h of holes) ptsAll.push(...h);
    const base = pos.length / 3;
    for (const pt of ptsAll) {
      pos.push(pt.x, y, -pt.y);
      uvs.push(pt.x * uvScale, pt.y * uvScale);
      nrm.push(0, 1, 0);
    }
    // Note: in (x, z=-n), CCW in (x, n) gives clockwise in (x, z), so reverse winding for +Y normal
    for (const [a, b, c] of tris) {
      const pa = ptsAll[a];
      const pb = ptsAll[b];
      const pc = ptsAll[c];
      const cross = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
      if (Math.abs(cross) < 1e-6) continue;
      if (cross > 0) idx.push(base + a, base + b, base + c);
      else idx.push(base + a, base + c, base + b);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Water shader combining Mediterranean swells, harbor shallow turquoise gradients,
 * raindrop splash ripples & storm chop, plus night/dusk harbour light reflections
 * (Casino/Fairmont slopes, Quai Albert 1er yachts, Le Rocher & Fontvieille).
 */
function createMonacoWaterMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: '#1b647d',
    roughness: 0.14,
    metalness: 0.44,
    depthWrite: false,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WEATHER.time;
    shader.uniforms.uWet = WEATHER.wet;
    shader.uniforms.uRain = WEATHER.rain;
    shader.uniforms.uLightning = WEATHER.lightning;
    shader.uniforms.uNight = night;

    shader.vertexShader = `varying vec2 vSeaXZ;\n${shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vSeaXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
    )}`;

    shader.fragmentShader = `varying vec2 vSeaXZ;
uniform float uTime;
uniform float uWet;
uniform float uRain;
uniform float uLightning;
uniform float uNight;
${shader.fragmentShader.replace(
  '#include <map_fragment>',
  `#include <map_fragment>
  {
    // Shallow harbor turquoise inside Port Hercule / Fontvieille vs deeper Mediterranean cobalt offshore
    float harborProx = exp(-dot(vSeaXZ - vec2(40.0, 180.0), vSeaXZ - vec2(40.0, 180.0)) / (360.0 * 360.0));
    float fontProx = exp(-dot(vSeaXZ - vec2(-380.0, 760.0), vSeaXZ - vec2(-380.0, 760.0)) / (220.0 * 220.0));
    float portierProx = exp(-dot(vSeaXZ - vec2(435.0, -455.0), vSeaXZ - vec2(435.0, -455.0)) / (110.0 * 110.0));
    float shallow = clamp(harborProx + fontProx + portierProx, 0.0, 1.0);
    vec3 deepSea = vec3(0.065, 0.255, 0.365);
    vec3 baySea = vec3(0.115, 0.375, 0.445);
    vec3 stormSea = vec3(0.055, 0.145, 0.195);
    diffuseColor.rgb = mix(deepSea, baySea, shallow * 0.78);
    diffuseColor.rgb = mix(diffuseColor.rgb, stormSea, uWet * 0.56);
    diffuseColor.rgb += vec3(0.08, 0.11, 0.16) * uLightning;
  }`,
).replace(
  '#include <roughnessmap_fragment>',
  `#include <roughnessmap_fragment>
  roughnessFactor = mix(0.14, 0.06, clamp(uWet * 0.6 + uNight * 0.2, 0.0, 1.0));
  `,
).replace(
  '#include <normal_fragment_maps>',
  `#include <normal_fragment_maps>
  {
    float vDist = length(vViewPosition);
    float fade = (1.0 - smoothstep(140.0, 1400.0, vDist));
    if (fade > 0.001) {
      float t = uTime;
      float chop = 1.0 + uRain * 1.45;
      float w1 = sin(vSeaXZ.x * 0.24 + vSeaXZ.y * 0.16 + t * 1.35);
      float w2 = sin(vSeaXZ.x * 0.53 - vSeaXZ.y * 0.42 - t * 1.95);
      float w3 = sin(vSeaXZ.x * 1.15 + vSeaXZ.y * 0.94 + t * 2.65) * 0.55;
      float hWave = (w1 + w2 * 0.72 + w3) * (0.042 * chop * fade);
      if (uRain > 0.05 && vDist < 160.0) {
        vec2 ruv = vSeaXZ * 0.42;
        vec2 cell = floor(ruv);
        vec2 rf = fract(ruv) - 0.5;
        float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 jit = vec2(fract(seed * 19.7), fract(seed * 37.3)) * 0.44 - 0.22;
        float phase = fract(t * (1.0 + 0.5 * uRain) + seed);
        float rd = length(rf - jit);
        float ring = sin((rd - phase * 0.38) * 38.0) * exp(-rd * 8.5) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
        hWave += ring * uRain * (1.0 - smoothstep(45.0, 160.0, vDist)) * 0.08;
      }
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1);
      vec2 dh = vec2(dFdx(hWave), dFdy(hWave));
      vec3 nPert = abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2);
      float nMax = max(max(abs(nPert.x), abs(nPert.y)), abs(nPert.z));
      if (abs(det) > 1e-12 && nMax > 1e-12) {
        normal = normalize(nPert / nMax);
      }
    }
  }`,
).replace(
  '#include <emissivemap_fragment>',
  `#include <emissivemap_fragment>
  {
    float duskGlow = max(uNight, uWet * 0.34);
    if (duskGlow > 0.005) {
      float t = uTime;
      // Harbor & Monte-Carlo hillside reflection clusters in (x, z=-n)
      float casino = 1.0 - smoothstep(0.0, 1.0, length((vSeaXZ - vec2(140.0, -80.0)) / vec2(170.0, 220.0)));
      float fairmont = 1.0 - smoothstep(0.0, 1.0, length((vSeaXZ - vec2(375.0, -240.0)) / vec2(140.0, 210.0)));
      float yachts = 1.0 - smoothstep(0.0, 1.0, length((vSeaXZ - vec2(15.0, 210.0)) / vec2(180.0, 165.0)));
      float rocher = 1.0 - smoothstep(0.0, 1.0, length((vSeaXZ - vec2(120.0, 410.0)) / vec2(145.0, 125.0)));
      float fontv = 1.0 - smoothstep(0.0, 1.0, length((vSeaXZ - vec2(-370.0, 740.0)) / vec2(140.0, 130.0)));

      float wave = vSeaXZ.y * 0.88 + t * 0.9 + sin(vSeaXZ.x * 0.21 + vSeaXZ.y * 0.14 - t * 0.7)
                 + 0.65 * sin(vSeaXZ.x * 0.44 - vSeaXZ.y * 0.32 + t * 1.1);
      float streak = smoothstep(0.42, 0.98, sin(wave));
      float breakup = 0.55 + 0.45 * sin(vSeaXZ.x * 0.29 + vSeaXZ.y * 0.58 + 1.4 * sin(vSeaXZ.x * 0.09 + t * 0.4));
      float aa = 1.0 - smoothstep(0.65, 2.5, fwidth(wave));
      float glints = 0.24 + 0.72 * streak * breakup * aa;

      vec3 refCol = casino * vec3(0.095, 0.068, 0.028)
                  + fairmont * vec3(0.085, 0.060, 0.026)
                  + yachts * vec3(0.088, 0.082, 0.068)
                  + rocher * vec3(0.060, 0.052, 0.036)
                  + fontv * vec3(0.072, 0.058, 0.034);
      totalEmissiveRadiance += uNight * glints * refCol;
      // Subtle stormy sky/lightning specular bounce across harbor ripples
      totalEmissiveRadiance += (uWet * 0.022 + uLightning * 0.18) * (0.4 + 0.6 * streak * aa) * vec3(0.45, 0.58, 0.72);
    }
  }`,
)}`;
  };
  mat.customProgramCacheKey = () => 'monaco-med-water-v1';
  return mat;
}

/**
 * Build Mediterranean water surface, vertical non-hidden concrete seawalls (0.0..+2.25 m)
 * along coastlines and harbor quays, and solid 27 OSM pier decks / floating pontoons.
 */
function buildWaterHarborsAndPiers(osmGroup, sceneryGroup, map) {
  // 1. Unified Mediterranean + Harbors water polygon in 'osm' (hidden cleanly when satellite is ON)
  const rawSea = map.seaPoly || [];
  const extendedSea = rawSea.map(([x, n]) => {
    if (n <= -5400) return [x, -6600];
    return [x, n];
  });
  const waterPolys = [
    ...(extendedSea.length >= 3 ? [[closeRing(extendedSea)]] : []),
    ...(map.harbors || []).map((h) => [closeRing(h.p)]),
  ];
  let unifiedWater = waterPolys;
  try {
    if (waterPolys.length > 1) unifiedWater = clipping.union(...waterPolys);
    else if (waterPolys.length === 1) unifiedWater = [waterPolys[0]];
  } catch {
    unifiedWater = waterPolys;
  }

  const waterGeo = triangulateMultiPolyXZ(unifiedWater, 0.0, 0.035);
  if (waterGeo) {
    const waterMesh = new THREE.Mesh(waterGeo, createMonacoWaterMaterial());
    waterMesh.name = 'monaco-mediterranean-water';
    osmGroup.add(asGround(waterMesh, -5));
  }

  // Water point-in-polygon index for seawall mouth detection & road/area avoidance
  const harborItems = (map.harbors || []).map((h) => ({ p: h.p }));
  const harborPolyIdx = polygonIndex(harborItems);
  const seaBBox = extendedSea.length >= 3 ? bounds(extendedSea) : [1, 1, -1, -1];
  const isWaterXZ = (x, z) => {
    const n = -z;
    if (harborPolyIdx(x, n)) return true;
    if (x >= seaBBox[0] && x <= seaBBox[2] && n >= seaBBox[1] && n <= seaBBox[3]) {
      return contains(extendedSea, x, n);
    }
    return false;
  };

  // 2. Non-hidden concrete quay seawalls (0.0..+2.25m) & piers so Satellite view never leaks seabed gaps
  const quayConcreteMat = floodlit(std('#ada79b', { roughness: 0.88, metalness: 0.02 }), 0.22);
  const quayCopingMat = floodlit(std('#c9c3b6', { roughness: 0.80 }), 0.25);
  const pontoonWoodMat = floodlit(std('#9b8264', { roughness: 0.84 }), 0.20);
  const pontoonSkirtMat = floodlit(std('#2c323a', { roughness: 0.72, metalness: 0.15 }), 0.16);
  const bollardMat = floodlit(std('#d5d8de', { roughness: 0.45, metalness: 0.55 }), 0.25);

  const wallBatch = meshBatch(sceneryGroup, { castShadow: true, receiveShadow: true });

  // Deduplicate seawall segments using spatial grid of segment midpoints
  const placedWalls = new Map();
  const addWallSeg = (ax, an, bx, bn, yTop, thick = 0.92, withCoping = true) => {
    const dx = bx - ax;
    const dn = bn - an;
    const len = Math.hypot(dx, dn);
    if (len < 0.8) return;
    const mx = (ax + bx) * 0.5;
    const mn = (an + bn) * 0.5;
    const cellKey = `${Math.round(mx * 0.5)}|${Math.round(mn * 0.5)}`;
    if (placedWalls.has(cellKey)) {
      for (const [ox, on] of placedWalls.get(cellKey)) {
        if (Math.hypot(mx - ox, mn - on) < 1.6) return;
      }
    } else {
      placedWalls.set(cellKey, []);
    }
    placedWalls.get(cellKey).push([mx, mn]);

    const yBottom = -0.55;
    const h = Math.max(1.2, yTop - yBottom);
    const yaw = Math.atan2(dn, dx);
    const m = new THREE.Matrix4()
      .makeTranslation(mx, yBottom + h * 0.5, -mn)
      .multiply(new THREE.Matrix4().makeRotationY(yaw));
    wallBatch.add(quayConcreteMat, new THREE.BoxGeometry(len + 0.35, h, thick).applyMatrix4(m));
    if (withCoping) {
      const mc = new THREE.Matrix4()
        .makeTranslation(mx, yTop + 0.04, -mn)
        .multiply(new THREE.Matrix4().makeRotationY(yaw));
      wallBatch.add(quayCopingMat, new THREE.BoxGeometry(len + 0.4, 0.11, thick + 0.24).applyMatrix4(mc));
    }
  };

  // Harbor perimeter seawalls (skip open harbor mouths where water lies on both sides and len > 35m)
  for (const hb of map.harbors || []) {
    const p = hb.p;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const dx = b[0] - a[0];
      const dn = b[1] - a[1];
      const L = Math.hypot(dx, dn);
      if (L < 0.8) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const mn = (a[1] + b[1]) * 0.5;
      const nx = -dn / L;
      const nn = dx / L;
      const wA = isWaterXZ(mx + nx * 5, -(mn + nn * 5));
      const wB = isWaterXZ(mx - nx * 5, -(mn - nn * 5));
      if (wA && wB && L > 35) continue; // Harbor entrance channel
      const landG = Math.max(
        groundAt(mx + nx * 3.5, -(mn + nn * 3.5)),
        groundAt(mx - nx * 3.5, -(mn - nn * 3.5)),
      );
      const yTop = landG > 2.4 ? THREE.MathUtils.clamp(landG, 2.25, 3.6) : 2.25;
      addWallSeg(a[0], a[1], b[0], b[1], yTop);
    }
  }

  // Outer coastline seawalls (including Digue Rainier III outer breakwater & Fontvieille sea wall)
  for (const chain of map.coastlines || []) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      if (Math.max(Math.abs(a[0]), Math.abs(a[1])) > 1420 && Math.max(Math.abs(b[0]), Math.abs(b[1])) > 1420) continue;
      const dx = b[0] - a[0];
      const dn = b[1] - a[1];
      const L = Math.hypot(dx, dn);
      if (L < 0.8) continue;
      const mx = (a[0] + b[0]) * 0.5;
      const mn = (a[1] + b[1]) * 0.5;
      const nx = -dn / L;
      const nn = dx / L;
      const wA = isWaterXZ(mx + nx * 5, -(mn + nn * 5));
      const wB = isWaterXZ(mx - nx * 5, -(mn - nn * 5));
      if (wA && wB && L > 35) continue;
      const landG = Math.max(
        groundAt(mx + nx * 3.5, -(mn + nn * 3.5)),
        groundAt(mx - nx * 3.5, -(mn - nn * 3.5)),
      );
      const yTop = landG > 2.4 ? THREE.MathUtils.clamp(landG, 2.25, 3.6) : 2.25;
      addWallSeg(a[0], a[1], b[0], b[1], yTop);
    }
  }

  // 3. All 27 OSM piers: fixed concrete decks (+2.25m) & floating timber pontoons (+0.85m)
  const fixedPiers = [];
  for (const pier of map.piers || []) {
    if (!pier.p || pier.p.length < 3) continue;
    const shape = new THREE.Shape(pier.p.map(([x, n]) => new THREE.Vector2(x, n)));
    if (pier.floating) {
      const skirt = new THREE.ExtrudeGeometry(shape, { depth: 0.90, bevelEnabled: false });
      skirt.rotateX(-Math.PI / 2);
      skirt.translate(0, -0.35, 0);
      wallBatch.add(pontoonSkirtMat, skirt);

      const deck = new THREE.ExtrudeGeometry(shape, { depth: 0.30, bevelEnabled: false });
      deck.rotateX(-Math.PI / 2);
      deck.translate(0, 0.55, 0);
      wallBatch.add(pontoonWoodMat, deck);

      // Small mooring cleats along pontoon edge
      for (let i = 0; i < pier.p.length; i += 2) {
        const [bx, bn] = pier.p[i];
        wallBatch.box(bollardMat, bx, 0.98, -bn, 0.24, 0.26, 0.24);
      }
    } else {
      fixedPiers.push({ p: pier.p });
      const slab = new THREE.ExtrudeGeometry(shape, { depth: 2.80, bevelEnabled: false });
      slab.rotateX(-Math.PI / 2);
      slab.translate(0, -0.55, 0);
      wallBatch.add(quayConcreteMat, slab);

      // Coping rim around fixed jetty
      for (let i = 0; i < pier.p.length; i++) {
        const a = pier.p[i];
        const b = pier.p[(i + 1) % pier.p.length];
        const dx = b[0] - a[0];
        const dn = b[1] - a[1];
        const len = Math.hypot(dx, dn);
        if (len < 1.5) continue;
        const m = new THREE.Matrix4()
          .makeTranslation((a[0] + b[0]) * 0.5, 2.27, -((a[1] + b[1]) * 0.5))
          .multiply(new THREE.Matrix4().makeRotationY(Math.atan2(dn, dx)));
        wallBatch.add(quayCopingMat, new THREE.BoxGeometry(len + 0.15, 0.10, 0.42).applyMatrix4(m));
      }
    }
  }
  wallBatch.flush();

  const fixedPierIdx = polygonIndex(fixedPiers);
  return { isWaterXZ, fixedPierIdx };
}

/**
 * Textured board-formed reinforced concrete lining for Tunnel Louis II:
 * warm continuous overhead LED bounce readable in daytime shadow and dusk/night/storm.
 */
function createTunnelLiningMaterial() {
  const liningTex = canvasTex(512, 512, (c, cw, ch) => {
    c.fillStyle = '#d4cec2';
    c.fillRect(0, 0, cw, ch);
    // Subtle formwork panel tonal variation (4 cols along tunnel × 8 bands across arch)
    const cols = 4, rows = 8;
    const pw = cw / cols, ph = ch / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const delta = ((r * 7 + col * 13) % 9 - 4) * 2.5;
        const base = 212 + delta;
        c.fillStyle = `rgb(${base}, ${base - 5}, ${base - 15})`;
        c.fillRect(col * pw, r * ph, pw, ph);
      }
    }
    // Fine concrete aggregate speckle
    for (let i = 0; i < 4200; i++) {
      const x = (i * 73) % cw;
      const y = (i * 197 + Math.floor(i / 29) * 11) % ch;
      const a = 0.03 + ((i * 17) % 10) * 0.005;
      c.fillStyle = (i & 1) ? `rgba(38,34,30,${a})` : `rgba(255,250,242,${a})`;
      c.fillRect(x, y, 2, 2);
    }
    // Subtle darker exhaust/soot crown wash centered around v=0.5 (ceiling apex)
    const soot = c.createLinearGradient(0, 0, 0, ch);
    soot.addColorStop(0.0, 'rgba(30,28,26,0.18)');
    soot.addColorStop(0.22, 'rgba(35,32,28,0.02)');
    soot.addColorStop(0.5, 'rgba(38,34,30,0.16)');
    soot.addColorStop(0.78, 'rgba(35,32,28,0.02)');
    soot.addColorStop(1.0, 'rgba(30,28,26,0.18)');
    c.fillStyle = soot;
    c.fillRect(0, 0, cw, ch);
    // Crisp subtle formwork panel joints
    c.fillStyle = 'rgba(42,38,34,0.20)';
    for (let col = 0; col < cols; col++) c.fillRect(col * pw, 0, 2, ch);
    for (let r = 0; r < rows; r++) c.fillRect(0, r * ph, cw, 2);
    // Formwork tie-hole dimples
    c.fillStyle = 'rgba(55,50,44,0.24)';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        c.fillRect(col * pw + pw * 0.2, r * ph + ph * 0.5 - 1.5, 3, 3);
        c.fillRect(col * pw + pw * 0.8, r * ph + ph * 0.5 - 1.5, 3, 3);
      }
    }
  }, [1, 1]);

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: liningTex,
    vertexColors: true,
    roughness: 0.80,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // Warm continuous overhead LED bounce inside Tunnel Louis II (readable day & night)
      float wash = mix(0.52, 0.96, uNight);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.00, 0.93, 0.80) * wash;`,
    )}`;
  };
  mat.customProgramCacheKey = () => 'monaco-tunnel-lining-v2';
  return mat;
}

/**
 * Tunnel LED luminaire material: visibly lit 24/7 (daytime baseline + night boost via nightEmissives).
 */
function createTunnelLedMaterial() {
  const mat = lampMat('#fff7e6', '#ffc86e', 2.6, { roughness: 0.25, metalness: 0.05 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.88, 0.62) * 1.40;`,
    );
  };
  mat.customProgramCacheKey = () => 'monaco-tunnel-led-247';
  return mat;
}

/** Helper: warm tunnel-lit standard material preventing cold blue sky-hemisphere shading inside the bore. */
function makeTunnelLitMat(opts, bounce = 0.42, cacheId = 'tun-lit') {
  const mat = new THREE.MeshStandardMaterial(opts);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.00, 0.93, 0.82) * mix(${bounce.toFixed(2)}, ${(Math.min(0.92, bounce + 0.14)).toFixed(2)}, uNight);`,
    )}`;
  };
  mat.customProgramCacheKey = () => `monaco-${cacheId}-${Math.round(bounce * 100)}`;
  return mat;
}

/**
 * Build complete Tunnel Louis II structure along track.pts[iN..iS]:
 * - Textured reinforced-concrete curved interior lining (±8.2m clear width, >= 5.85m overhead clearance)
 * - Outer structural concrete shell sealing terrain slope cutouts
 * - Warm-lit carriageway tarmac & crisp warm-white edge lines (prevents blue sun-shadow cast)
 * - Raised concrete maintenance walkways + 3D repeating Tecpro/Armco steel safety barriers & handrails
 * - Structural concrete portal frames (pilasters + transverse ceiling ribs) & haunch conduits
 * - Clean mid-bay recessed slate acoustic panels, 1:1 illuminated sponsor lightboxes,
 *   seaward louvered daylight gallery openings, curve chevron boards, & right-side SORTIE escape alcoves
 * - Dual continuous LED light strips + high-density portal adaptation luminaire banks
 * - Rib-anchored twin ventilation jet fans & 3 overhead electronic tunnel gantries
 * - North & South architectural headwall portals + camBuildings covering the tunnel roof deck
 */
function buildTunnelLouisII(sceneryGroup, track, map) {
  const tun = map.landmarks?.tunnel;
  if (!tun) return { camBuildings: [], portalNorth: null, portalSouth: null };

  const [nxCoord, nnCoord] = tun.portalNorth;
  const [sxCoord, snCoord] = tun.portalSouth;
  const iN = track.nearest(nxCoord, -nnCoord);
  const iS = track.nearest(sxCoord, -snCoord);
  const startIdx = Math.min(iN, iS);
  const endIdx = Math.max(iN, iS);

  const innerPos = [];
  const innerCol = [];
  const innerUv = [];
  const innerIdx = [];

  const outerPos = [];
  const outerUv = [];
  const outerIdx = [];

  const ledPos = [];
  const ledUv = [];
  const ledIdx = [];

  // Inner cross-section profile (13 points from right base -> right haunch -> crown -> left haunch -> left base)
  // Guaranteed >= 5.85m clearance above carriageway and >= +-8.2m wall spacing
  const ARCH_STEPS = 8;
  const SPRING_H = 4.35;
  const CROWN_H = 6.35;
  const ROOF_OUTER_H = 7.45;
  const WALL_THICK = 1.05;

  const innerRingSize = 4 + ARCH_STEPS + 1; // 13 verts per station
  const outerRingSize = 4; // right-bot, right-top, left-top, left-bot

  const cDado = new THREE.Color('#7d8288');
  const cMid = new THREE.Color('#d2cdc2');
  const cVault = new THREE.Color('#e4dfd4');
  const cTmp = new THREE.Color();

  const stations = endIdx - startIdx + 1;
  for (let s = 0; s < stations; s++) {
    const k = startIdx + s;
    const p = track.pts[k];
    const nor = track.nor[k];
    const hwIn = Math.max(8.2, track.widthAt(k) + 1.85);
    const hwOut = hwIn + WALL_THICK;
    const uDist = (track.dist[k] - track.dist[startIdx]) / 8.0;

    // 1. Inner lining profile: right-bottom (-hwIn) -> right-spring -> arch -> left-spring -> left-bottom (+hwIn)
    const prof = [];
    prof.push([-hwIn, -0.45, cDado]);
    prof.push([-hwIn, 1.15, cDado]);
    for (let a = 0; a <= ARCH_STEPS; a++) {
      const theta = (a / ARCH_STEPS) * Math.PI; // 0 = right (-hwIn), PI = left (+hwIn)
      const lat = -hwIn * Math.cos(theta);
      const h = SPRING_H + (CROWN_H - SPRING_H) * Math.sin(theta);
      const tCol = Math.sin(theta);
      cTmp.copy(cMid).lerp(cVault, tCol);
      prof.push([lat, h, cTmp.clone()]);
    }
    prof.push([hwIn, 1.15, cDado]);
    prof.push([hwIn, -0.45, cDado]);

    for (let v = 0; v < prof.length; v++) {
      const [lat, h, col] = prof[v];
      innerPos.push(p.x + nor.x * lat, p.y + h, p.z + nor.z * lat);
      innerCol.push(col.r, col.g, col.b);
      innerUv.push(uDist, v / (prof.length - 1));
    }

    if (s > 0) {
      const b0 = (s - 1) * innerRingSize;
      const b1 = s * innerRingSize;
      for (let v = 0; v < innerRingSize - 1; v++) {
        innerIdx.push(b0 + v, b1 + v, b0 + v + 1);
        innerIdx.push(b0 + v + 1, b1 + v, b1 + v + 1);
      }
    }

    // 2. Outer concrete shell (covers open-cut sections & seals terrain slope transitions)
    const xR = p.x - nor.x * hwOut;
    const zR = p.z - nor.z * hwOut;
    const xL = p.x + nor.x * hwOut;
    const zL = p.z + nor.z * hwOut;
    const yBotR = Math.min(p.y - 1.2, groundAt(xR, zR) - 1.4);
    const yBotL = Math.min(p.y - 1.2, groundAt(xL, zL) - 1.4);
    const yTop = p.y + ROOF_OUTER_H;

    outerPos.push(
      xR, yBotR, zR,
      xR, yTop, zR,
      xL, yTop, zL,
      xL, yBotL, zL,
    );
    outerUv.push(uDist, 0, uDist, 0.35, uDist, 0.65, uDist, 1);

    if (s > 0) {
      const o0 = (s - 1) * outerRingSize;
      const o1 = s * outerRingSize;
      for (let v = 0; v < outerRingSize - 1; v++) {
        outerIdx.push(o0 + v, o0 + v + 1, o1 + v);
        outerIdx.push(o0 + v + 1, o1 + v + 1, o1 + v);
      }
    }

    // 3. Dual continuous overhead warm-white/amber LED light strips (at lat = +/-4.45 m, h = 5.70 m)
    for (const side of [-1, 1]) {
      const base = ledPos.length / 3;
      const latA = side * 4.25;
      const latB = side * 4.72;
      const hA = 5.78;
      const hB = 5.62;
      ledPos.push(
        p.x + nor.x * latA, p.y + hA, p.z + nor.z * latA,
        p.x + nor.x * latB, p.y + hB, p.z + nor.z * latB,
      );
      ledUv.push(uDist, 0, uDist, 1);
      if (s > 0) {
        const prev = base - 4;
        if (side < 0) {
          ledIdx.push(prev, base, prev + 1, prev + 1, base, base + 1);
        } else {
          ledIdx.push(prev, prev + 1, base, prev + 1, base + 1, base);
        }
      }
    }
  }

  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
  innerGeo.setAttribute('color', new THREE.Float32BufferAttribute(innerCol, 3));
  innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUv, 2));
  innerGeo.setIndex(innerIdx);
  innerGeo.computeVertexNormals();
  const innerMesh = new THREE.Mesh(innerGeo, createTunnelLiningMaterial());
  innerMesh.name = 'monaco-tunnel-louis-ii-lining';
  innerMesh.castShadow = false;
  innerMesh.receiveShadow = true;
  sceneryGroup.add(innerMesh);

  const outerMat = floodlit(std('#a9a59c', { roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide }), 0.24);
  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPos, 3));
  outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUv, 2));
  outerGeo.setIndex(outerIdx);
  outerGeo.computeVertexNormals();
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.name = 'monaco-tunnel-louis-ii-shell';
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  sceneryGroup.add(outerMesh);

  const ledMat = createTunnelLedMaterial();
  ledMat.side = THREE.DoubleSide;
  const ledGeo = new THREE.BufferGeometry();
  ledGeo.setAttribute('position', new THREE.Float32BufferAttribute(ledPos, 3));
  ledGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ledUv, 2));
  ledGeo.setIndex(ledIdx);
  ledGeo.computeVertexNormals();
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.name = 'monaco-tunnel-louis-ii-leds';
  sceneryGroup.add(ledMesh);

  // 4. Interior materials (all warm tunnel-lit so sun shadow never turns concrete/road navy-blue)
  const concreteMat = floodlit(std('#979aa0', { roughness: 0.86 }), 0.24); // exterior portals & wing walls
  const darkFasciaMat = floodlit(std('#242930', { roughness: 0.72 }), 0.28);
  const tunConcreteMat = makeTunnelLitMat({ color: '#aba79e', roughness: 0.84, metalness: 0.04 }, 0.44, 'tun-conc');
  const tunBarrierTopMat = makeTunnelLitMat({ color: '#2c313a', roughness: 0.62, metalness: 0.22 }, 0.34, 'tun-bartop');
  const railSteelMat = makeTunnelLitMat({ color: '#8f97a3', roughness: 0.38, metalness: 0.72 }, 0.42, 'tun-steel');
  const fanHousingMat = makeTunnelLitMat({ color: '#383f4a', roughness: 0.44, metalness: 0.68 }, 0.36, 'tun-fan');
  const fanTrimMat = makeTunnelLitMat({ color: '#eab308', roughness: 0.42, metalness: 0.18 }, 0.55, 'tun-fantrim');
  const fanIntakeMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.88, metalness: 0.15 });
  const firePipeMat = makeTunnelLitMat({ color: '#b91c1c', roughness: 0.42, metalness: 0.28 }, 0.42, 'tun-pipe');
  const cableTrayMat = makeTunnelLitMat({ color: '#58606b', roughness: 0.55, metalness: 0.60 }, 0.34, 'tun-tray');
  const bezelMat = makeTunnelLitMat({ color: '#2b3038', roughness: 0.42, metalness: 0.58 }, 0.34, 'tun-bezel');
  const sosOrangeMat = makeTunnelLitMat({ color: '#ea580c', roughness: 0.40, metalness: 0.18 }, 0.58, 'tun-sos');

  const acousticTex = canvasTex(128, 128, (c, cw, ch) => {
    c.fillStyle = '#383f4a';
    c.fillRect(0, 0, cw, ch);
    for (let y = 0; y < ch; y += 8) {
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(0, y, cw, 2);
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.fillRect(0, y + 6, cw, 2);
    }
    for (let x = 0; x < cw; x += 64) {
      c.fillStyle = 'rgba(0,0,0,0.26)';
      c.fillRect(x, 0, 2, ch);
    }
  }, [6, 1]);
  const tunAcousticMat = makeTunnelLitMat({ map: acousticTex, roughness: 0.78, metalness: 0.12 }, 0.36, 'tun-acoust');

  // Warm-lit tunnel carriageway asphalt texture (charcoal tarmac + rubber line + dual LED reflection bands)
  const tunRoadTex = canvasTex(512, 512, (c, cw, ch) => {
    c.fillStyle = '#33363d';
    c.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 6500; i++) {
      const x = (i * 101) % cw;
      const y = (i * 227 + Math.floor(i / 43) * 19) % ch;
      const v = 42 + ((i * 29) % 34);
      c.fillStyle = `rgba(${v},${v},${v + 2},0.48)`;
      c.fillRect(x, y, 2, 2);
    }
    // Subtle central rubber racing line
    const rub = c.createLinearGradient(0, 0, 0, ch);
    rub.addColorStop(0.18, 'rgba(0,0,0,0)');
    rub.addColorStop(0.50, 'rgba(10,11,14,0.34)');
    rub.addColorStop(0.82, 'rgba(0,0,0,0)');
    c.fillStyle = rub;
    c.fillRect(0, 0, cw, ch);
    // Faint warm overhead LED sheen streaks aligned with ±4.4m strips
    for (const vOff of [0.19, 0.81]) {
      const cy = ch * vOff;
      const sheen = c.createLinearGradient(0, cy - 42, 0, cy + 42);
      sheen.addColorStop(0.0, 'rgba(255,232,190,0)');
      sheen.addColorStop(0.5, 'rgba(255,232,190,0.12)');
      sheen.addColorStop(1.0, 'rgba(255,232,190,0)');
      c.fillStyle = sheen;
      c.fillRect(0, cy - 42, cw, 84);
    }
    // Concrete gutter joint strips at far edges
    c.fillStyle = 'rgba(18,20,24,0.45)';
    c.fillRect(0, 0, cw, 12);
    c.fillRect(0, ch - 12, cw, 12);
    // Subtle transverse expansion joints
    c.fillStyle = 'rgba(20,22,26,0.22)';
    c.fillRect(0, 0, 2, ch);
    c.fillRect(cw * 0.5, 0, 2, ch);
  }, [1, 1]);
  const tunRoadMat = new THREE.MeshStandardMaterial({
    map: tunRoadTex,
    roughness: 0.72,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  tunRoadMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.00, 0.91, 0.76) * mix(0.46, 0.62, uNight);`,
    )}`;
  };
  tunRoadMat.customProgramCacheKey = () => 'monaco-tunnel-road-v2';

  const tunRoadRibbon = ribbon(track.path, {
    offA: (k) => Math.max(7.2, track.widthAt(k) + 1.6),
    offB: (k) => -Math.max(7.2, track.widthAt(k) + 1.6),
    y: 0.166,
    from: startIdx,
    to: endIdx,
    uv: 14,
  });
  const tunRoadMesh = new THREE.Mesh(tunRoadRibbon, tunRoadMat);
  tunRoadMesh.name = 'monaco-tunnel-road';
  tunRoadMesh.receiveShadow = false;
  sceneryGroup.add(tunRoadMesh);

  // Warm-lit crisp white carriageway edge lines matching track.js offsets
  const tunEdgeMat = new THREE.MeshStandardMaterial({
    color: '#f7f4ec',
    emissive: '#fff3dc',
    emissiveIntensity: 0.52,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const side of [1, -1]) {
    const offs = side > 0
      ? { offA: (k) => track.widthAt(k) - 0.35, offB: (k) => track.widthAt(k) - 0.80 }
      : { offA: (k) => -track.widthAt(k) + 0.80, offB: (k) => -track.widthAt(k) + 0.35 };
    const edgeMesh = new THREE.Mesh(
      ribbon(track.path, { ...offs, y: 0.208, from: startIdx, to: endIdx, uv: 10 }),
      tunEdgeMat,
    );
    sceneryGroup.add(edgeMesh);
  }

  // Solid raised concrete maintenance walkways + kerb faces between barriers and tunnel walls
  for (const side of [-1, 1]) {
    const deckOffs = side > 0
      ? { offA: (k) => Math.max(8.2, track.widthAt(k) + 1.85) + 0.15, offB: (k) => track.widthAt(k) + 1.35 }
      : { offA: (k) => -(track.widthAt(k) + 1.35), offB: (k) => -(Math.max(8.2, track.widthAt(k) + 1.85) + 0.15) };
    sceneryGroup.add(new THREE.Mesh(
      ribbon(track.path, { ...deckOffs, y: 0.48, from: startIdx, to: endIdx, uv: 8 }),
      tunConcreteMat,
    ));

    // Vertical concrete kerb riser face at ±(widthAt(k) + 1.35)
    const kerbPos = [], kerbUv = [], kerbIdx = [];
    for (let k = startIdx; k <= endIdx; k++) {
      const p = track.pts[k], nor = track.nor[k];
      const o = side * (track.widthAt(k) + 1.35);
      const x = p.x + nor.x * o, z = p.z + nor.z * o;
      kerbPos.push(x, p.y + 0.14, z, x, p.y + 0.48, z);
      const u = (track.dist[k] - track.dist[startIdx]) / 6.0;
      kerbUv.push(u, 0, u, 1);
      if (k > startIdx) {
        const q = (k - startIdx) * 2;
        if (side > 0) kerbIdx.push(q - 2, q, q - 1, q - 1, q, q + 1);
        else kerbIdx.push(q - 2, q - 1, q, q - 1, q + 1, q);
      }
    }
    const kerbGeo = new THREE.BufferGeometry();
    kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3));
    kerbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUv, 2));
    kerbGeo.setIndex(kerbIdx);
    kerbGeo.computeVertexNormals();
    sceneryGroup.add(new THREE.Mesh(kerbGeo, tunConcreteMat));
  }

  // Repeating Tecpro (red/white cushions) + double-wave galvanized steel Armco 3D box-section safety barriers
  // Note: [1, 1] repeat arg enables RepeatWrapping so tiles repeat cleanly every 6m!
  const barrierStripeTex = canvasTex(512, 128, (c, cw, ch) => {
    // Upper Tecpro cushion band (y: 0..56)
    const blocks = 4, bw = cw / blocks;
    for (let i = 0; i < blocks; i++) {
      c.fillStyle = i % 2 === 0 ? '#d41e24' : '#f2f4f7';
      c.fillRect(i * bw, 0, bw, 56);
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.fillRect(i * bw + 3, 2, bw - 6, 5);
      c.fillStyle = 'rgba(0,0,0,0.26)';
      c.fillRect(i * bw, 0, 4, 56);
      c.fillRect(i * bw + 3, 50, bw - 3, 6);
    }
    // Lower double-wave galvanized steel Armco guardrail (y: 56..114)
    c.fillStyle = '#8a929e';
    c.fillRect(0, 56, cw, 58);
    // Upper corrugation
    c.fillStyle = 'rgba(255,255,255,0.34)'; c.fillRect(0, 62, cw, 6);
    c.fillStyle = 'rgba(22,26,32,0.40)'; c.fillRect(0, 74, cw, 7);
    // Lower corrugation
    c.fillStyle = 'rgba(255,255,255,0.30)'; c.fillRect(0, 88, cw, 6);
    c.fillStyle = 'rgba(22,26,32,0.42)'; c.fillRect(0, 100, cw, 7);
    // Guardrail bolt seams
    c.fillStyle = 'rgba(30,34,40,0.55)';
    for (let bx = 32; bx < cw; bx += 64) {
      c.fillRect(bx, 68, 5, 5);
      c.fillRect(bx, 94, 5, 5);
    }
    // Dark concrete toe band (y: 114..128)
    c.fillStyle = '#242830';
    c.fillRect(0, 114, cw, 14);
  }, [1, 1]);
  const tunBarrierMat = makeTunnelLitMat({
    map: barrierStripeTex,
    roughness: 0.50,
    metalness: 0.24,
    side: THREE.DoubleSide,
  }, 0.44, 'tun-barrier');

  for (const side of [-1, 1]) {
    // Inner face vertical barrier wall (y: 0.20..1.22)
    const bPos = [], bUvs = [], bIdx = [];
    for (let k = startIdx; k <= endIdx; k++) {
      const p = track.pts[k], nor = track.nor[k];
      const o = side * (track.widthAt(k) + 1.32);
      const x = p.x + nor.x * o, z = p.z + nor.z * o;
      bPos.push(x, p.y + 0.20, z, x, p.y + 1.22, z);
      const u = (track.dist[k] - track.dist[startIdx]) / 6.0;
      bUvs.push(u, 0, u, 1);
      if (k > startIdx) {
        const q = (k - startIdx) * 2;
        if (side > 0) bIdx.push(q - 2, q, q - 1, q - 1, q, q + 1);
        else bIdx.push(q - 2, q - 1, q, q - 1, q + 1, q);
      }
    }
    const barGeo = new THREE.BufferGeometry();
    barGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    barGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUvs, 2));
    barGeo.setIndex(bIdx);
    barGeo.computeVertexNormals();
    sceneryGroup.add(new THREE.Mesh(barGeo, tunBarrierMat));

    // Box-section top cap (1.32..1.70 at y: 1.22)
    const capOffs = side > 0
      ? { offA: (k) => track.widthAt(k) + 1.70, offB: (k) => track.widthAt(k) + 1.32 }
      : { offA: (k) => -(track.widthAt(k) + 1.32), offB: (k) => -(track.widthAt(k) + 1.70) };
    sceneryGroup.add(new THREE.Mesh(
      ribbon(track.path, { ...capOffs, y: 1.22, from: startIdx, to: endIdx, uv: 8 }),
      tunBarrierTopMat,
    ));

    // Brushed-steel top handrail bar at y = 1.38
    const railOffs = side > 0
      ? { offA: (k) => track.widthAt(k) + 1.54, offB: (k) => track.widthAt(k) + 1.46 }
      : { offA: (k) => -(track.widthAt(k) + 1.46), offB: (k) => -(track.widthAt(k) + 1.54) };
    sceneryGroup.add(new THREE.Mesh(
      ribbon(track.path, { ...railOffs, y: 1.38, from: startIdx, to: endIdx, uv: 8 }),
      railSteelMat,
    ));

    // Continuous upper haunch steel cable-tray + red fire-main pipe ribbons (h = 4.55)
    const trayOffs = side > 0
      ? { offA: (k) => Math.max(8.2, track.widthAt(k) + 1.85) - 0.32, offB: (k) => Math.max(8.2, track.widthAt(k) + 1.85) - 0.72 }
      : { offA: (k) => -(Math.max(8.2, track.widthAt(k) + 1.85) - 0.72), offB: (k) => -(Math.max(8.2, track.widthAt(k) + 1.85) - 0.32) };
    sceneryGroup.add(new THREE.Mesh(
      ribbon(track.path, { ...trayOffs, y: 4.52, from: startIdx, to: endIdx, uv: 10 }),
      cableTrayMat,
    ));
    const pipeOffs = side > 0
      ? { offA: (k) => Math.max(8.2, track.widthAt(k) + 1.85) - 0.44, offB: (k) => Math.max(8.2, track.widthAt(k) + 1.85) - 0.60 }
      : { offA: (k) => -(Math.max(8.2, track.widthAt(k) + 1.85) - 0.60), offB: (k) => -(Math.max(8.2, track.widthAt(k) + 1.85) - 0.44) };
    sceneryGroup.add(new THREE.Mesh(
      ribbon(track.path, { ...pipeOffs, y: 4.68, from: startIdx, to: endIdx, uv: 10 }),
      firePipeMat,
    ));
  }

  // Emergency exit & signage textures
  const sortieGreenMat = new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.85,
    roughness: 0.32,
  });
  const sortieDoorMat = makeTunnelLitMat({ color: '#8f98a3', roughness: 0.36, metalness: 0.65 }, 0.36, 'tun-door');
  const sortieSeamMat = new THREE.MeshStandardMaterial({ color: '#1b2229', roughness: 0.8 });
  const sortieTex = canvasTex(256, 74, (c, cw, ch) => {
    c.fillStyle = '#047857'; c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.strokeRect(4, 4, cw - 8, ch - 8);
    // Crisp white running-man pictogram on left
    c.fillStyle = '#ffffff';
    c.fillRect(18, 14, 34, 46);
    c.fillStyle = '#047857';
    c.beginPath(); c.arc(36, 23, 4.5, 0, Math.PI * 2); c.fill();
    c.fillRect(30, 30, 12, 12);
    c.beginPath(); c.moveTo(26, 48); c.lineTo(35, 38); c.lineTo(44, 52); c.lineWidth = 4; c.strokeStyle = '#047857'; c.stroke();
    // SORTIE label
    c.fillStyle = '#ffffff';
    c.font = '900 38px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('SORTIE', 152, ch / 2 + 2);
  });
  const sortieSignMat = new THREE.MeshStandardMaterial({
    map: sortieTex, emissiveMap: sortieTex, emissive: '#ffffff', emissiveIntensity: 1.45, roughness: 0.32, side: THREE.DoubleSide,
  });

  // 1:1 Aspect-Ratio Monaco Tunnel F1 Sponsor Lightboxes (1024×178 canvas -> 7.6m × 1.32m plane)
  const makeTunnelSponsorTex = (label, bg, fg, accent = null, sub = null) => canvasTex(1024, 178, (c, cw, ch) => {
    c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
    if (accent) {
      c.fillStyle = accent;
      c.fillRect(0, 0, cw, 16);
      c.fillRect(0, ch - 16, cw, 16);
    }
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (sub) {
      c.font = '900 76px "Segoe UI", Arial, sans-serif';
      c.fillText(label, cw / 2, ch * 0.44);
      c.font = '700 28px "Segoe UI", Arial, sans-serif';
      c.fillStyle = accent || fg;
      c.fillText(sub, cw / 2, ch * 0.78);
    } else {
      c.font = label.length > 13 ? '900 78px "Segoe UI", Arial, sans-serif' : '900 92px "Segoe UI", Arial, sans-serif';
      c.fillText(label, cw / 2, ch / 2 + 4);
    }
  });
  const tunSponsorMats = [
    ['TAG HEUER', '#0f172a', '#ffffff', '#e10600'],
    ['ARAMCO', '#00353b', '#2ee59d', '#00a676'],
    ['LOUIS VUITTON', '#171412', '#d4af37', '#8b6d2e'],
    ['PIRELLI', '#ffd200', '#d40000', '#111111'],
    ['MOËT & CHANDON', '#f6f1e6', '#1c1814', '#b88c32'],
    ['HEINEKEN 0.0', '#00572f', '#ffffff', '#e10600'],
    ['DHL', '#ffcc00', '#d40511', '#d40511'],
    ['MSC CRUISES', '#0b2247', '#ffffff', '#38bdf8'],
  ].map(([label, bg, fg, acc]) => {
    const tex = makeTunnelSponsorTex(label, bg, fg, acc);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: 0.72,
      roughness: 0.36,
      side: THREE.DoubleSide,
    });
  });

  // Seaward concrete gallery louvered daylight opening texture (left / harbor wall)
  const galleryTex = canvasTex(256, 128, (c, cw, ch) => {
    const sky = c.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0.0, '#cfe6f7');
    sky.addColorStop(0.55, '#9ec9e6');
    sky.addColorStop(1.0, '#6a97b8');
    c.fillStyle = sky;
    c.fillRect(0, 0, cw, ch);
    // Vertical architectural concrete louvers / structural mullions
    for (let x = 0; x < cw; x += 28) {
      c.fillStyle = '#4e545c';
      c.fillRect(x, 0, 9, ch);
      c.fillStyle = 'rgba(255,250,240,0.32)';
      c.fillRect(x + 9, 0, 3, ch);
    }
    // Outer frame & sill
    c.strokeStyle = '#6c7075';
    c.lineWidth = 10;
    c.strokeRect(0, 0, cw, ch);
  });
  const galleryMat = new THREE.MeshStandardMaterial({
    map: galleryTex,
    roughness: 0.45,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  galleryMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // Soft Mediterranean coastal daylight filtering through seaward gallery louvers (dims at night)
      float dayGlow = mix(0.68, 0.12, uNight);
      totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.92, 0.96, 1.00), vec3(0.18, 0.30, 0.48), uNight) * dayGlow;`,
    )}`;
  };
  galleryMat.customProgramCacheKey = () => 'monaco-tunnel-gallery-v1';

  // Retroreflective red-and-white curve chevron boards (>>>)
  const chevronTex = canvasTex(256, 64, (c, cw, ch) => {
    c.fillStyle = '#1d222b';
    c.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 4; i++) {
      const bx = i * 64;
      c.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
      c.beginPath();
      c.moveTo(bx + 8, 6);
      c.lineTo(bx + 36, 6);
      c.lineTo(bx + 56, ch / 2);
      c.lineTo(bx + 36, ch - 6);
      c.lineTo(bx + 8, ch - 6);
      c.lineTo(bx + 28, ch / 2);
      c.closePath();
      c.fill();
    }
  });
  const chevronMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    emissiveMap: chevronTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.55,
    roughness: 0.38,
    side: THREE.DoubleSide,
  });

  // Electronic tunnel gantry board textures
  const gantryBoardTex = canvasTex(512, 112, (c, cw, ch) => {
    c.fillStyle = '#0f141c';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#334155';
    c.lineWidth = 4;
    c.strokeRect(4, 4, cw - 8, ch - 8);
    // FIA green track-clear beacon square left & right
    c.fillStyle = '#16a34a';
    c.fillRect(14, 14, 52, ch - 28);
    c.fillRect(cw - 66, 14, 52, ch - 28);
    c.fillStyle = '#bbf7d0';
    c.font = '900 32px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('OK', 40, ch / 2 + 2);
    c.fillText('OK', cw - 40, ch / 2 + 2);
    c.fillStyle = '#f8fafc';
    c.font = '900 30px "Segoe UI", Arial, sans-serif';
    c.fillText('TUNNEL LOUIS II', cw / 2, ch * 0.37);
    c.fillStyle = '#facc15';
    c.font = '800 24px "Segoe UI", Arial, sans-serif';
    c.fillText('MONACO GP · TRACK CLEAR', cw / 2, ch * 0.72);
  });
  const gantryBoardMat = new THREE.MeshStandardMaterial({
    map: gantryBoardTex,
    emissiveMap: gantryBoardTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.92,
    roughness: 0.30,
    side: THREE.DoubleSide,
  });

  const laneArrowTex = canvasTex(96, 96, (c, cw, ch) => {
    c.fillStyle = '#0c1118';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#22c55e';
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(cw / 2, 16); c.lineTo(cw / 2, 74);
    c.moveTo(22, 48); c.lineTo(cw / 2, 78); c.lineTo(cw - 22, 48);
    c.stroke();
  });
  const laneArrowMat = new THREE.MeshStandardMaterial({
    map: laneArrowTex,
    emissiveMap: laneArrowTex,
    emissive: '#22c55e',
    emissiveIntensity: 1.05,
    roughness: 0.30,
    side: THREE.DoubleSide,
  });

  const ceilingLuminaireMat = new THREE.MeshStandardMaterial({
    color: '#fffdf7',
    emissive: '#ffe9b8',
    emissiveIntensity: 1.85,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });

  const hazardTex = canvasTex(256, 32, (c, cw, ch) => {
    c.fillStyle = '#e5b219';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#1d1f23';
    for (let x = -ch; x < cw + ch; x += 32) {
      c.beginPath();
      c.moveTo(x, ch);
      c.lineTo(x + 16, ch);
      c.lineTo(x + 16 + ch, 0);
      c.lineTo(x + ch, 0);
      c.closePath();
      c.fill();
    }
  }, [6, 1]);
  const hazardMat = floodlit(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.65 }), 0.42);
  const wallLampMat = lampMat('#ffb444', '#ff9b28', 2.6);
  wallLampMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.68, 0.24) * 1.25;',
    );
  };
  wallLampMat.customProgramCacheKey = () => 'monaco-tunnel-wall-lamp-v3';

  const catEyeMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fbbf24',
    emissiveIntensity: 1.35,
    roughness: 0.25,
  });

  const detailBatch = meshBatch(sceneryGroup, { castShadow: false, receiveShadow: false });
  const portalBatch = meshBatch(sceneryGroup, { castShadow: true, receiveShadow: true });

  // A. Structural concrete portal frames (pilasters + transverse ceiling ribs) & rib-anchored twin jet fans
  let frameIdx = 0;
  for (let k = startIdx + 4; k <= endIdx - 4; k += 8) {
    const p = track.pts[k];
    const nor = track.nor[k];
    const tan = track.tan[k];
    const hwIn = Math.max(8.2, track.widthAt(k) + 1.85);
    const yaw = Math.atan2(tan.x, tan.z);
    const baseM = new THREE.Matrix4()
      .makeTranslation(p.x, p.y, p.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw));
    const atLocal = (geo, lx, ly, lz, rotZ = 0, rotX = 0) => {
      const m = baseM.clone().multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz));
      if (rotZ) m.multiply(new THREE.Matrix4().makeRotationZ(rotZ));
      if (rotX) m.multiply(new THREE.Matrix4().makeRotationX(rotX));
      return geo.applyMatrix4(m);
    };

    for (const side of [-1, 1]) {
      // Vertical reinforced-concrete pilaster
      detailBatch.add(tunConcreteMat, atLocal(new THREE.BoxGeometry(0.42, 4.5, 0.68), side * (hwIn - 0.21), 2.25, 0));
      // Warm amber guide delineator mounted cleanly on pilaster front face
      detailBatch.add(wallLampMat, atLocal(new THREE.BoxGeometry(0.10, 0.28, 0.44), side * (hwIn - 0.44), 1.38, 0));
      // Reflective cat's-eye road-edge stud at barrier toe
      detailBatch.add(catEyeMat, atLocal(new THREE.BoxGeometry(0.14, 0.08, 0.24), side * (track.widthAt(k) + 1.18), 0.22, 0));
    }

    // Transverse overhead concrete structural ceiling rib (3 angled segments following vault arch)
    detailBatch.add(tunConcreteMat, atLocal(new THREE.BoxGeometry(5.6, 0.42, 0.62), -5.3, 5.15, 0, 0.34));
    detailBatch.add(tunConcreteMat, atLocal(new THREE.BoxGeometry(6.2, 0.42, 0.62), 0, 6.08, 0, 0));
    detailBatch.add(tunConcreteMat, atLocal(new THREE.BoxGeometry(5.6, 0.42, 0.62), 5.3, 5.15, 0, -0.34));

    // Upgraded twin-turbine ventilation jet fans anchored cleanly to every 3rd concrete rib (~50m)
    if (frameIdx % 3 === 1) {
      for (const fx of [-2.35, 2.35]) {
        // Cylindrical casing
        detailBatch.add(fanHousingMat, atLocal(new THREE.CylinderGeometry(0.52, 0.52, 2.9, 14), fx, CROWN_H - 0.88, 0, 0, Math.PI / 2));
        // Yellow/black safety trim rings at both ends
        for (const ez of [-1.42, 1.42]) {
          detailBatch.add(fanTrimMat, atLocal(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 14), fx, CROWN_H - 0.88, ez, 0, Math.PI / 2));
          detailBatch.add(fanIntakeMat, atLocal(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 14), fx, CROWN_H - 0.88, ez + (ez < 0 ? -0.05 : 0.05), 0, Math.PI / 2));
          // Central motor hub cone
          detailBatch.add(railSteelMat, atLocal(new THREE.ConeGeometry(0.14, 0.36, 10), fx, CROWN_H - 0.88, ez + (ez < 0 ? -0.10 : 0.10), 0, ez < 0 ? -Math.PI / 2 : Math.PI / 2));
        }
        // Twin steel suspension brackets anchored up into the concrete ceiling rib
        for (const sz of [-0.75, 0.75]) {
          detailBatch.add(railSteelMat, atLocal(new THREE.BoxGeometry(0.24, 0.55, 0.18), fx, CROWN_H - 0.32, sz));
        }
      }
    }
    frameIdx++;
  }

  // B. Clean mid-bay architecture strictly BETWEEN pilasters (mid = k + 4, zero pilaster slicing!)
  let bayIdx = 0;
  let adCount = 0;
  for (let k = startIdx + 4; k + 8 <= endIdx - 4; k += 8) {
    const mid = k + 4;
    const p = track.pts[mid];
    const nor = track.nor[mid];
    const tan = track.tan[mid];
    const hwIn = Math.max(8.2, track.widthAt(mid) + 1.85);
    const yaw = Math.atan2(tan.x, tan.z);
    const baseM = new THREE.Matrix4()
      .makeTranslation(p.x, p.y, p.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw));
    const atLocal = (geo, lx, ly, lz) => geo.applyMatrix4(baseM.clone().multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz)));

    for (const side of [-1, 1]) {
      // Recessed ribbed slate-grey acoustic cladding cleanly spanning between pilasters (len 14.6m)
      detailBatch.add(tunAcousticMat, atLocal(new THREE.BoxGeometry(0.08, 2.15, 14.6), side * (hwIn - 0.05), 2.35, 0));

      const panelYaw = Math.atan2(-nor.x * side, -nor.z * side);
      const isSeaward = side === 1;
      const isSortieBay = !isSeaward && (bayIdx % 4 === 1);
      const isGalleryBay = isSeaward && (bayIdx % 2 === 1);

      if (isSortieBay) {
        // Right / landward emergency escape alcove (guaranteed ~5 times along Tunnel Louis II!)
        detailBatch.add(sortieGreenMat, atLocal(new THREE.BoxGeometry(0.14, 2.85, 3.6), side * (hwIn - 0.12), 1.90, 0));
        // Recessed brushed-steel double escape door
        detailBatch.add(sortieDoorMat, atLocal(new THREE.BoxGeometry(0.10, 2.25, 1.70), side * (hwIn - 0.17), 1.62, 0));
        // Dark center seam + horizontal silver panic push-bars
        detailBatch.add(sortieSeamMat, atLocal(new THREE.BoxGeometry(0.06, 2.22, 0.06), side * (hwIn - 0.21), 1.62, 0));
        detailBatch.add(railSteelMat, atLocal(new THREE.BoxGeometry(0.08, 0.07, 1.38), side * (hwIn - 0.23), 1.48, 0));
        // Orange emergency SOS telephone box beside the door
        detailBatch.add(sosOrangeMat, atLocal(new THREE.BoxGeometry(0.16, 0.82, 0.52), side * (hwIn - 0.18), 1.65, 2.45));
        // Glowing SORTIE running-man overhead sign
        const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.54), sortieSignMat);
        signMesh.position.set(p.x + nor.x * side * (hwIn - 0.22), p.y + 3.12, p.z + nor.z * side * (hwIn - 0.22));
        signMesh.rotation.y = panelYaw;
        sceneryGroup.add(signMesh);
      } else if (isGalleryBay) {
        // Iconic seaward concrete gallery louvered daylight opening (left wall, odd bays)
        detailBatch.add(bezelMat, atLocal(new THREE.BoxGeometry(0.16, 1.90, 7.65), side * (hwIn - 0.10), 2.55, 0));
        const galMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.75), galleryMat);
        galMesh.position.set(p.x + nor.x * side * (hwIn - 0.20), p.y + 2.55, p.z + nor.z * side * (hwIn - 0.20));
        galMesh.rotation.y = panelYaw;
        sceneryGroup.add(galMesh);
        // Retroreflective red-and-white curve chevron boards (>>>) flanking the gallery bay
        for (const zOff of [-5.2, 5.2]) {
          const chMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.58), chevronMat);
          const cp = track.pts[mid];
          chMesh.position.set(
            cp.x + nor.x * side * (hwIn - 0.22) + tan.x * zOff,
            cp.y + 1.82,
            cp.z + nor.z * side * (hwIn - 0.22) + tan.z * zOff,
          );
          chMesh.rotation.y = panelYaw;
          sceneryGroup.add(chMesh);
        }
      } else {
        // Illuminated 1:1 aspect-ratio F1 Monaco sponsor lightbox (7.6m × 1.32m on metallic bezel)
        const mat = tunSponsorMats[(adCount + (side > 0 ? 1 : 0)) % tunSponsorMats.length];
        detailBatch.add(bezelMat, atLocal(new THREE.BoxGeometry(0.14, 1.48, 7.85), side * (hwIn - 0.16), 2.38, 0));
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.32), mat);
        panel.position.set(p.x + nor.x * side * (hwIn - 0.24), p.y + 2.38, p.z + nor.z * side * (hwIn - 0.24));
        panel.rotation.y = panelYaw;
        sceneryGroup.add(panel);
        adCount++;
      }
    }
    bayIdx++;
  }

  // C. Overhead luminaire panels (double density within 20 stations of both portals for daylight adaptation!)
  for (let k = startIdx + 2; k <= endIdx - 2; k += 2) {
    const nearPortal = (k - startIdx) <= 20 || (endIdx - k) <= 20;
    if (!nearPortal && (k - startIdx) % 4 !== 0) continue;
    const p = track.pts[k];
    const tan = track.tan[k];
    const yaw = Math.atan2(tan.x, tan.z);
    const baseM = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationY(yaw));
    for (const fx of [-4.45, 4.45]) {
      const m = baseM.clone().multiply(new THREE.Matrix4().makeTranslation(fx, 5.64, 0));
      detailBatch.add(ceilingLuminaireMat, new THREE.BoxGeometry(0.55, 0.08, 2.2).applyMatrix4(m));
    }
  }

  // D. 3 overhead suspended electronic tunnel gantries (start+24, mid, end-24)
  const gantryIndices = [
    Math.min(endIdx - 12, startIdx + 24),
    Math.round((startIdx + endIdx) * 0.5),
    Math.max(startIdx + 12, endIdx - 24),
  ];
  for (const gk of gantryIndices) {
    const p = track.pts[gk];
    const nor = track.nor[gk];
    const tan = track.tan[gk];
    const yaw = Math.atan2(tan.x, tan.z);
    const baseM = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationY(yaw));
    const atLocal = (geo, lx, ly, lz) => geo.applyMatrix4(baseM.clone().multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz)));
    // Dark steel overhead truss beam spanning ±6.8m at y = 5.15m (clear >= 4.65m above tarmac)
    detailBatch.add(bezelMat, atLocal(new THREE.BoxGeometry(13.6, 0.34, 0.38), 0, 5.15, 0));
    for (const sx of [-4.2, 0, 4.2]) {
      detailBatch.add(railSteelMat, atLocal(new THREE.BoxGeometry(0.16, 1.05, 0.16), sx, 5.68, 0));
    }
    // Display housing + glowing board + twin green lane arrows facing incoming traffic (-tan)
    const faceYaw = Math.atan2(-tan.x, -tan.z);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.78), gantryBoardMat);
    board.position.set(p.x - tan.x * 0.22, p.y + 5.05, p.z - tan.z * 0.22);
    board.rotation.y = faceYaw;
    sceneryGroup.add(board);
    for (const ax of [-3.4, 3.4]) {
      const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.76), laneArrowMat);
      arrow.position.set(p.x + nor.x * ax - tan.x * 0.22, p.y + 5.05, p.z + nor.z * ax - tan.z * 0.22);
      arrow.rotation.y = faceYaw;
      sceneryGroup.add(arrow);
    }
  }
  detailBatch.flush();

  // Headwall Portals + Wing Walls at North (startIdx, facing -tan) and South (endIdx, facing +tan)
  const buildPortal = (kIdx, outSign, labelText) => {
    const p = track.pts[kIdx];
    const nor = track.nor[kIdx];
    const tan = track.tan[kIdx];
    const outDir = tan.clone().multiplyScalar(outSign).setY(0).normalize();
    const rightDir = new THREE.Vector3(outDir.z, 0, -outDir.x); // +X in portal frame
    const yaw = Math.atan2(outDir.x, outDir.z); // +Z faces outDir
    const hwIn = Math.max(8.2, track.widthAt(kIdx) + 1.85);
    const clearW = hwIn * 2;
    const pierW = 1.95;
    const depth = 2.6;
    const clearH = 6.0;
    const headTopH = 8.4;

    const xform = (geo, lx, ly, lz) => {
      const m = new THREE.Matrix4()
        .makeTranslation(p.x, p.y, p.z)
        .multiply(new THREE.Matrix4().makeRotationY(yaw))
        .multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz));
      return geo.applyMatrix4(m);
    };

    // Left & right headwall abutments
    for (const sx of [-1, 1]) {
      const xPier = sx * (hwIn + pierW * 0.5);
      const px = p.x + rightDir.x * xPier;
      const pz = p.z + rightDir.z * xPier;
      const yFoot = Math.min(p.y - 1.8, groundAt(px, pz) - 1.8);
      const hPier = (p.y + headTopH) - yFoot;
      portalBatch.add(
        concreteMat,
        xform(new THREE.BoxGeometry(pierW, hPier, depth), xPier, (yFoot - p.y) + hPier * 0.5, 0),
      );
      // Portal corner vertical beacon light
      portalBatch.add(
        wallLampMat,
        xform(new THREE.BoxGeometry(0.24, 1.4, 0.16), sx * (hwIn + 0.55), 4.6, depth * 0.5 + 0.08),
      );
    }

    // Upper headwall lintel + fascia
    const lintelH = headTopH - clearH;
    portalBatch.add(
      concreteMat,
      xform(new THREE.BoxGeometry(clearW + pierW * 2 + 0.6, lintelH, depth), 0, clearH + lintelH * 0.5, 0),
    );
    portalBatch.add(
      darkFasciaMat,
      xform(new THREE.BoxGeometry(clearW + 1.2, 1.15, 0.22), 0, clearH + 0.92, depth * 0.5 + 0.06),
    );
    // Yellow/black clearance warning beam along lintel soffit
    portalBatch.add(
      hazardMat,
      xform(new THREE.BoxGeometry(clearW + 0.4, 0.34, 0.24), 0, clearH - 0.12, depth * 0.5 + 0.08),
    );

    // Architectural name plaque
    const plaque = sign(labelText, 12.6, 1.05, '#19222b');
    const pm = new THREE.Matrix4()
      .makeTranslation(p.x, p.y, p.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeTranslation(0, clearH + 0.95, depth * 0.5 + 0.19));
    plaque.applyMatrix4(pm);
    sceneryGroup.add(plaque);

    // Flared monolithic concrete retaining wing walls extending 22m outward without gaps
    const wingLen = 22;
    const segs = 6;
    const wingThick = 0.92;
    for (const sx of [-1, 1]) {
      const wPos = [];
      const wIdx = [];
      for (let s = 0; s <= segs; s++) {
        const tFrac = s / segs;
        const dm = tFrac * wingLen + depth * 0.48;
        const latC = sx * (hwIn + pierW * 0.48 + tFrac * 2.8);
        const latIn = latC - sx * wingThick * 0.5;
        const latOut = latC + sx * wingThick * 0.5;
        const xIn = p.x + outDir.x * dm + rightDir.x * latIn;
        const zIn = p.z + outDir.z * dm + rightDir.z * latIn;
        const xOut = p.x + outDir.x * dm + rightDir.x * latOut;
        const zOut = p.z + outDir.z * dm + rightDir.z * latOut;
        const gLocal = groundAt((xIn + xOut) * 0.5, (zIn + zOut) * 0.5);
        const yBot = Math.min(p.y - 1.5, gLocal - 1.6);
        const yWingTop = THREE.MathUtils.lerp(p.y + headTopH - 0.35, Math.max(p.y + 1.5, gLocal + 0.65), tFrac);
        wPos.push(
          xIn, yBot, zIn,
          xIn, yWingTop, zIn,
          xOut, yWingTop, zOut,
          xOut, yBot, zOut,
        );
        if (s > 0) {
          const b0 = (s - 1) * 4;
          const b1 = s * 4;
          for (let v = 0; v < 4; v++) {
            const vn = (v + 1) % 4;
            wIdx.push(b0 + v, b1 + v, b0 + vn, b0 + vn, b1 + v, b1 + vn);
          }
        }
      }
      const bEnd = segs * 4;
      wIdx.push(0, 2, 1, 0, 3, 2, bEnd, bEnd + 1, bEnd + 2, bEnd, bEnd + 2, bEnd + 3);
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wg.setIndex(wIdx);
      const wng = wg.toNonIndexed();
      wng.computeVertexNormals();
      wng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(wng.attributes.position.count * 2), 2));
      portalBatch.add(concreteMat, wng);
    }
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      n: -p.z,
      idx: kIdx,
      pos: p.clone(),
      outDir,
      nor: nor.clone(),
    };
  };

  const portalNorth = buildPortal(startIdx, -1, 'TUNNEL LOUIS II · ENTRÉE NORD');
  const portalSouth = buildPortal(endIdx, 1, 'TUNNEL LOUIS II · SORTIE PORT HERCULE');
  portalBatch.flush();

  // 5. Camera collision slabs covering the tunnel roof deck (prevents orbit camera clipping inside from top)
  const camBuildings = [];
  const stepSpan = 6;
  const HALF_CAM_W = 9.8;
  for (let k = startIdx; k < endIdx; k += stepSpan) {
    const k2 = Math.min(endIdx, k + stepSpan);
    const pA = track.pts[k];
    const pB = track.pts[k2];
    const nA = track.nor[k];
    const nB = track.nor[k2];
    const tA = track.tan[k];
    const tB = track.tan[k2];
    const padA = k === startIdx ? -2.5 : -0.6;
    const padB = k2 === endIdx ? 2.5 : 0.6;
    const ax = pA.x + tA.x * padA;
    const az = pA.z + tA.z * padA;
    const bx = pB.x + tB.x * padB;
    const bz = pB.z + tB.z * padB;

    const poly = [
      ax - nA.x * HALF_CAM_W, -(az - nA.z * HALF_CAM_W),
      bx - nB.x * HALF_CAM_W, -(bz - nB.z * HALF_CAM_W),
      bx + nB.x * HALF_CAM_W, -(bz + nB.z * HALF_CAM_W),
      ax + nA.x * HALF_CAM_W, -(az + nA.z * HALF_CAM_W),
    ];
    let roofH = Math.max(pA.y, pB.y) + ROOF_OUTER_H + 0.35;
    const roofLo = Math.max(1.0, Math.min(pA.y, pB.y) + CROWN_H - 0.15);
    if (k === startIdx || k2 === endIdx) roofH = Math.max(roofH, Math.max(pA.y, pB.y) + 8.6);
    for (let m = k; m <= k2; m++) {
      roofH = Math.max(roofH, groundAt(track.pts[m].x, track.pts[m].z) + 0.4);
    }
    camBuildings.push({ p: poly, m: roofLo, h: roofH });
  }

  return { camBuildings, portalNorth, portalSouth, startIdx, endIdx };
}

/**
 * Build paved urban plazas, parking lots, and Monte Carlo / Beausoleil continuous road network
 * (major arterials, minor streets, coastal promenades, and stone hillside steps),
 * keeping roads above Tunnel Louis II overburden intact while strictly avoiding open-air track,
 * pit lane, tunnel bore level, and harbor water.
 */
function buildRoadsAndPlazas(osmGroup, map, track, { startIdx, endIdx, isWaterXZ, fixedPierIdx }) {
  const trackIndex = indexPath(track.pts, true, 32);
  const pitPts = (map.pit || []).map(([x, n]) => V(x, n));
  const pitIndex = indexPath(pitPts, false, 24);

  const isAboveTunnel = (th, x, z) => {
    const idxMod = th.i % track.N;
    if (idxMod >= startIdx + 2 && idxMod <= endIdx - 2) {
      return groundAt(x, z) > th.height + 6.5;
    }
    return false;
  };

  const makeTrackClearAt = (roadHalfW = 0) => (x, z) => {
    if (isWaterXZ(x, z) && !fixedPierIdx(x, -z)) return true;
    const th = trackIndex(x, z);
    if (th && th.d < track.widthAt(th.i % track.N) + 1.8 + roadHalfW * 0.55) {
      if (!isAboveTunnel(th, x, z)) return true;
    }
    const ph = pitIndex(x, z);
    if (ph && ph.d < 4.8 + roadHalfW * 0.35) return true;
    return false;
  };

  // Build open-air track & pit exclusion polygons for clean plaza/parking clipping
  const buildSwath = (pts, halfWFn) => {
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(pts.length - 1, i + 1)];
      const t = new THREE.Vector3().subVectors(p1, p0).setY(0).normalize();
      const n = new THREE.Vector3(t.z, 0, -t.x);
      const hw = halfWFn(i);
      left.push([pts[i].x + n.x * hw, -(pts[i].z + n.z * hw)]);
      right.push([pts[i].x - n.x * hw, -(pts[i].z - n.z * hw)]);
    }
    const ring = [...left, ...right.reverse()];
    return ring.length >= 3 ? [[closeRing(ring)]] : null;
  };

  // Split track into non-underground segments so plazas sitting on Tunnel Louis II roof aren't clipped
  const clipSwaths = [];
  const openSwathPts = [];
  const openSwathHW = [];
  for (let i = 0; i < track.N; i++) {
    const inTunRoof = i >= startIdx + 2 && i <= endIdx - 2 && groundAt(track.pts[i].x, track.pts[i].z) > track.pts[i].y + 6.5;
    if (!inTunRoof) {
      openSwathPts.push(track.pts[i]);
      openSwathHW.push(track.widthAt(i) + 1.8);
    } else if (openSwathPts.length > 1) {
      const s = buildSwath(openSwathPts, (k) => openSwathHW[k]);
      if (s) clipSwaths.push(s);
      openSwathPts.length = 0;
      openSwathHW.length = 0;
    }
  }
  if (openSwathPts.length > 1) {
    const s = buildSwath(openSwathPts, (k) => openSwathHW[k]);
    if (s) clipSwaths.push(s);
  }
  if (pitPts.length > 1) {
    const s = buildSwath(pitPts, () => 4.9);
    if (s) clipSwaths.push(s);
  }

  // Paved plazas & parking areas
  const pavedGeos = [];
  const parkingGeos = [];
  const waterCellBlocked = (x, z) => isWaterXZ(x, z) && !fixedPierIdx(x, -z);
  const surfaceYAt = (yOff) => (x, z) => {
    const g = groundAt(x, z);
    return (fixedPierIdx(x, -z) ? Math.max(g, 2.25) : g) + yOff;
  };

  for (const area of map.areas || []) {
    if (area.kind !== 'paved' && area.kind !== 'parking') continue;
    if (!area.p || area.p.length < 3) continue;

    // Check if bounding box is close to any track/pit swath before invoking polygon-clipping
    const [ax0, an0, ax1, an1] = bounds(area.p);
    let nearCircuit = false;
    for (let i = 0; i < track.N; i += 4) {
      const tx = track.pts[i].x;
      const tn = -track.pts[i].z;
      if (tx >= ax0 - 20 && tx <= ax1 + 20 && tn >= an0 - 20 && tn <= an1 + 20) {
        nearCircuit = true;
        break;
      }
    }
    if (!nearCircuit) {
      for (const p of pitPts) {
        if (p.x >= ax0 - 15 && p.x <= ax1 + 15 && -p.z >= an0 - 15 && -p.z <= an1 + 15) {
          nearCircuit = true;
          break;
        }
      }
    }

    let rings = [area.p];
    if (nearCircuit && clipSwaths.length) {
      try {
        const diff = clipping.difference([[closeRing(area.p)]], ...clipSwaths);
        rings = [];
        for (const multi of diff) {
          const outer = multi[0]?.slice(0, -1);
          if (outer && outer.length >= 3 && ringAreaAbs(outer) >= 4.0) rings.push(outer);
        }
      } catch {
        rings = [area.p];
      }
    }

    const yOff = area.kind === 'paved' ? 0.11 : 0.09;
    const targetList = area.kind === 'paved' ? pavedGeos : parkingGeos;
    for (const r of rings) {
      const g = terrainPolyGeo(r, surfaceYAt(yOff), { cellBlocked: waterCellBlocked, baseStep: 6, targetCells: 1200 });
      if (g) targetList.push(g);
    }
  }

  if (pavedGeos.length) {
    const merged = safeMerge(pavedGeos);
    if (merged) {
      const mat = groundDetail(
        floodlit(std('#beb7a8', { roughness: 0.90, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.24),
        'gravel',
        { size: 4, k: 0.28, mk: 0.10 },
      );
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'monaco-paved-plazas';
      osmGroup.add(asGround(mesh, -3.8));
    }
  }
  if (parkingGeos.length) {
    const merged = safeMerge(parkingGeos);
    if (merged) {
      const mat = groundDetail(
        floodlit(std('#5d626a', { roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.22),
        'asphalt',
        { size: 4, k: 0.42, mk: 0.14 },
      );
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'monaco-parking';
      osmGroup.add(asGround(mesh, -3.6));
    }
  }

  // City road network grouped by road hierarchy
  const buckets = {
    majorAsphalt: [],
    minorAsphalt: [],
    footpath: [],
    steps: [],
    markings: [],
  };

  for (const r of map.roads || []) {
    if (!r.p || r.p.length < 2) continue;
    const isMajor = r.kind === 'primary' || r.kind === 'secondary';
    const isSteps = r.kind === 'steps';
    const isFoot = r.kind === 'footway' || r.kind === 'path' || r.kind === 'pedestrian' || r.kind === 'cycleway';
    const pts = sampleLine(r.p, isFoot || isSteps ? 3.2 : 2.4);
    if (pts.length < 2) continue;

    const minW = isMajor ? 7.2 : (isFoot || isSteps) ? 2.2 : 4.4;
    const w = Math.max(minW, r.w || minW);
    const yOff = isSteps ? 0.19 : isFoot ? 0.17 : isMajor ? 0.23 : 0.21;
    const yAt = surfaceYAt(yOff);

    const roadClearAt = makeTrackClearAt(w * 0.5);

    const g = buildSegmentedRibbon(
      pts,
      w,
      yAt,
      roadClearAt,
      {
        uvMetres: isSteps ? 1.4 : 8,
        endpointDiskRadius: !isFoot && !isSteps && w >= 4.0 ? w * 0.46 : 0,
        endpointClear: roadClearAt,
        diskSides: 6,
        minLength: 0.25,
      },
    );
    if (!g) continue;

    if (isSteps) buckets.steps.push(g);
    else if (isFoot) buckets.footpath.push(g);
    else if (isMajor) buckets.majorAsphalt.push(g);
    else buckets.minorAsphalt.push(g);

    if (!isFoot && !isSteps && (isMajor || w >= 6.8)) {
      const yMark = surfaceYAt(yOff + 0.03);
      for (const side of [-1, 1]) {
        const edgeG = buildSegmentedRibbon(pts, 0.15, yMark, roadClearAt, { offset: side * (w * 0.5 - 0.24), minLength: 0.25 });
        if (edgeG) buckets.markings.push(edgeG);
      }
      const dashG = buildSegmentedRibbon(pts, 0.15, yMark, roadClearAt, { dashed: true, minLength: 0.25 });
      if (dashG) buckets.markings.push(dashG);
    }
  }

  const roadDefs = [
    ['majorAsphalt', 'monaco-roads-major', '#6b717a', 'asphalt', -2.3],
    ['minorAsphalt', 'monaco-roads-minor', '#818790', 'asphalt', -2.4],
    ['footpath', 'monaco-roads-footpaths', '#c8c1b3', 'gravel', -2.75],
  ];
  for (const [key, name, col, detailKind, order] of roadDefs) {
    const merged = safeMerge(buckets[key]);
    if (!merged) continue;
    const mat = groundDetail(
      floodlit(std(col, { roughness: 0.90, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0.26),
      detailKind,
      { size: 3.5, k: 0.34, mk: 0.09 },
    );
    const m = new THREE.Mesh(merged, mat);
    m.name = name;
    osmGroup.add(asGround(m, order));
  }

  // Travertine stepped stone stair texture for Monaco's hillside staircases
  const stepsMerged = safeMerge(buckets.steps);
  if (stepsMerged) {
    const stairTex = canvasTex(64, 64, (c, cw, ch) => {
      c.fillStyle = '#cfc8b9';
      c.fillRect(0, 0, cw, ch);
      for (let x = 0; x < cw; x += 16) {
        c.fillStyle = '#a49d8f';
        c.fillRect(x, 0, 4, ch);
        c.fillStyle = '#ddd7c9';
        c.fillRect(x + 4, 0, 3, ch);
      }
    }, [1, 1]);
    const stairMat = floodlit(new THREE.MeshStandardMaterial({
      map: stairTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), 0.25);
    const m = new THREE.Mesh(stepsMerged, stairMat);
    m.name = 'monaco-roads-steps';
    osmGroup.add(asGround(m, -2.7));
  }

  const markingsMerged = safeMerge(buckets.markings);
  if (markingsMerged) {
    const mat = floodlit(std('#eef0f2', { roughness: 0.80, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0.38);
    const m = new THREE.Mesh(markingsMerged, mat);
    m.name = 'monaco-road-markings';
    osmGroup.add(asGround(m, -2.15));
  }
}

/**
 * Build Monaco Mediterranean sea/harbors water + seawalls + 27 piers,
 * Tunnel Louis II complete concrete lining/shell/LEDs/portals,
 * and continuous urban road/plaza network.
 */
export function buildTunnelAndRoads(scene, track, map) {
  const osmGroup = getOsmGroup(scene);
  const sceneryGroup = new THREE.Group();
  sceneryGroup.name = 'monaco-tunnel-harbor';
  scene.add(sceneryGroup);

  const waterCtx = buildWaterHarborsAndPiers(osmGroup, sceneryGroup, map);
  const tunnelRes = buildTunnelLouisII(sceneryGroup, track, map);
  buildRoadsAndPlazas(osmGroup, map, track, {
    startIdx: tunnelRes.startIdx,
    endIdx: tunnelRes.endIdx,
    isWaterXZ: waterCtx.isWaterXZ,
    fixedPierIdx: waterCtx.fixedPierIdx,
  });

  return {
    camBuildings: tunnelRes.camBuildings,
    portalNorth: tunnelRes.portalNorth,
    portalSouth: tunnelRes.portalSouth,
  };
}
