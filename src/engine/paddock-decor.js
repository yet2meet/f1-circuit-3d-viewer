import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, canvasTex, floodlit, lampMat, std, rng, night } from './util.js';
import { humanGeometries, HUMAN_SKIN_TONES, HUMAN_TOP_PALETTE } from './humans.js';

// Shared uniform driven in update(dt) for zero-CPU GPU wind animation on flags & bunting
const uDecorTime = { value: 0 };

const HOST_FLAG_COLORS = {
  sh: ['#de2910', '#ffde00'],
  sg: ['#ef3340', '#ffffff'],
  mc: ['#ce1126', '#ffffff'],
  at: ['#ed2939', '#ffffff'],
  gb: ['#012169', '#c8102e', '#ffffff'],
  jp: ['#ffffff', '#bc002d'],
  it: ['#009246', '#ffffff', '#ce2b37'],
  au: ['#00008b', '#ff0000', '#ffd700'],
  lv: ['#b22234', '#3c3b6e', '#ffffff'],
  ae: ['#ff0000', '#00732f', '#ffffff', '#000000'],
};

function normGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only canonical attributes so mergeGeometries never throws mismatch errors
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(list) {
  if (!list || !list.length) return null;
  const normalized = list.map(normGeo);
  return mergeGeometries(normalized, false);
}

/** Attach lightweight GPU wind-flutter vertex shader + optional floodlit night glow */
function attachWindShader(mat, amp = 0.22, freq = 3.2, key = 'decorWind', glowK = 0, usePosX = false) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDecorTime = uDecorTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindFreq = { value: freq };
    const edgeExpr = usePosX ? 'clamp(position.x / 2.35, 0.0, 1.0)' : 'clamp(uv.x, 0.0, 1.0)';
    shader.vertexShader =
      `uniform float uDecorTime;\nuniform float uWindAmp;\nuniform float uWindFreq;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float edgeWeight = ${edgeExpr};
        float phase = uDecorTime * uWindFreq + position.x * 2.4 + position.y * 1.1;
        #ifdef USE_INSTANCING
          phase += instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
        #endif
        transformed.z += sin(phase) * uWindAmp * edgeWeight * edgeWeight;
        transformed.y += cos(phase * 1.35) * uWindAmp * 0.25 * edgeWeight;`
      );
    if (glowK > 0) {
      shader.uniforms.uNight = night;
      shader.uniforms.uGlowK = { value: glowK };
      shader.fragmentShader =
        'uniform float uNight;\nuniform float uGlowK;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uNight * uGlowK;'
        );
    }
  };
  mat.customProgramCacheKey = () => `${key}_${glowK}_${usePosX ? 'px' : 'uv'}`;
  return mat;
}

/** Draw host-country flag texture using exact specified circuit palette */
function createHostFlagTexture(circuitId) {
  const colors = HOST_FLAG_COLORS[circuitId] || HOST_FLAG_COLORS.sh;
  return canvasTex(256, 160, (c, w, h) => {
    c.fillStyle = colors[0];
    c.fillRect(0, 0, w, h);

    if (circuitId === 'sh') {
      // China: red field + yellow stars in upper hoist
      c.fillStyle = colors[1];
      drawStar(c, 48, 48, 5, 22, 9);
      const minis = [
        [88, 22, -0.4],
        [102, 42, -0.15],
        [102, 68, 0.15],
        [86, 86, 0.45],
      ];
      for (const [sx, sy, rot] of minis) {
        c.save();
        c.translate(sx, sy);
        c.rotate(rot);
        drawStar(c, 0, 0, 5, 8, 3.5);
        c.restore();
      }
    } else if (circuitId === 'sg') {
      // Singapore: red over white + crescent & 5 stars
      c.fillStyle = colors[1];
      c.fillRect(0, h / 2, w, h / 2);
      c.beginPath();
      c.arc(54, 40, 22, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = colors[0];
      c.beginPath();
      c.arc(62, 40, 19, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = colors[1];
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        drawStar(c, 72 + Math.cos(a) * 14, 40 + Math.sin(a) * 14, 5, 5, 2);
      }
    } else if (circuitId === 'mc') {
      // Monaco: red over white bicolor
      c.fillStyle = colors[1];
      c.fillRect(0, h / 2, w, h / 2);
    } else if (circuitId === 'at') {
      // Austria: red / white / red horizontal triband
      c.fillStyle = colors[1];
      c.fillRect(0, h / 3, w, h / 3);
    } else if (circuitId === 'gb') {
      // UK: navy field + white/red saltire & cross
      c.strokeStyle = colors[2];
      c.lineWidth = 28;
      c.beginPath();
      c.moveTo(0, 0); c.lineTo(w, h);
      c.moveTo(w, 0); c.lineTo(0, h);
      c.stroke();
      c.strokeStyle = colors[1];
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(0, 0); c.lineTo(w, h);
      c.moveTo(w, 0); c.lineTo(0, h);
      c.stroke();
      c.fillStyle = colors[2];
      c.fillRect(w / 2 - 22, 0, 44, h);
      c.fillRect(0, h / 2 - 22, w, 44);
      c.fillStyle = colors[1];
      c.fillRect(w / 2 - 12, 0, 24, h);
      c.fillRect(0, h / 2 - 12, w, 24);
    } else if (circuitId === 'jp') {
      // Japan: white field + crimson sun disc
      c.fillStyle = colors[1];
      c.beginPath();
      c.arc(w / 2, h / 2, 46, 0, Math.PI * 2);
      c.fill();
    } else if (circuitId === 'it') {
      // Italy: green / white / red vertical tricolor
      c.fillStyle = colors[1];
      c.fillRect(w / 3, 0, w / 3, h);
      c.fillStyle = colors[2];
      c.fillRect((w * 2) / 3, 0, w / 3, h);
    } else if (circuitId === 'au') {
      // Australia: dark blue + simplified canton & gold Southern Cross
      c.fillStyle = colors[1];
      c.fillRect(0, 28, 112, 20);
      c.fillRect(46, 0, 20, 76);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 6;
      c.strokeRect(0, 0, 112, 76);
      c.fillStyle = colors[2];
      drawStar(c, 56, 118, 7, 18, 8);
      drawStar(c, 192, 34, 6, 10, 4.5);
      drawStar(c, 218, 76, 6, 10, 4.5);
      drawStar(c, 188, 122, 6, 11, 5);
      drawStar(c, 158, 78, 6, 9, 4);
    } else if (circuitId === 'lv') {
      // USA: red/white stripes + navy canton with white dots
      for (let i = 0; i < 13; i++) {
        c.fillStyle = i % 2 === 0 ? colors[0] : colors[2];
        c.fillRect(0, (i * h) / 13, w, h / 13 + 1);
      }
      c.fillStyle = colors[1];
      c.fillRect(0, 0, w * 0.44, (h * 7) / 13);
      c.fillStyle = colors[2];
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 6; k++) {
          c.beginPath();
          c.arc(12 + k * 18, 10 + r * 16, 2.6, 0, Math.PI * 2);
          c.fill();
        }
      }
    } else if (circuitId === 'ae') {
      // UAE: vertical red hoist + green/white/black horizontal stripes
      c.fillStyle = colors[1];
      c.fillRect(w * 0.25, 0, w * 0.75, h / 3);
      c.fillStyle = colors[2];
      c.fillRect(w * 0.25, h / 3, w * 0.75, h / 3);
      c.fillStyle = colors[3];
      c.fillRect(w * 0.25, (h * 2) / 3, w * 0.75, h / 3);
    }
    // Subtle woven fabric sheen
    c.fillStyle = 'rgba(255,255,255,0.06)';
    for (let x = 0; x < w; x += 6) c.fillRect(x, 0, 2, h);
  });
}

function drawStar(c, cx, cy, spikes, outerR, innerR) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  c.beginPath();
  c.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    c.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    c.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  c.closePath();
  c.fill();
}

function createF1RedFlagTexture() {
  return canvasTex(256, 160, (c, w, h) => {
    c.fillStyle = '#e10600';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#111827';
    c.fillRect(0, h - 24, w, 24);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 84px "Arial Black", "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('F1', w / 2, h * 0.44);
    c.font = '800 18px "Segoe UI", sans-serif';
    c.fillText('GRAND PRIX', w / 2, h - 12);
  });
}

function createCheckeredFlagTexture() {
  return canvasTex(256, 160, (c, w, h) => {
    const cw = 32, ch = 32;
    for (let y = 0; y < h; y += ch) {
      for (let x = 0; x < w; x += cw) {
        c.fillStyle = ((x / cw + y / ch) & 1) === 0 ? '#111318' : '#f8fafc';
        c.fillRect(x, y, cw, ch);
      }
    }
  });
}

function createStageLedTexture(circuitId) {
  return canvasTex(1024, 384, (c, w, h) => {
    const bg = c.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0b0e17');
    bg.addColorStop(0.5, '#190a14');
    bg.addColorStop(1, '#091020');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    // Checkered accent strips
    const sq = 24;
    for (let x = 0; x < w; x += sq) {
      c.fillStyle = ((x / sq) & 1) === 0 ? '#ffffff' : '#111827';
      c.fillRect(x, 0, sq, 24);
      c.fillStyle = ((x / sq) & 1) === 1 ? '#ffffff' : '#111827';
      c.fillRect(x, h - 24, sq, 24);
    }

    // Dynamic diagonal speed bars
    c.fillStyle = 'rgba(225, 6, 0, 0.25)';
    c.beginPath();
    c.moveTo(0, h - 24); c.lineTo(260, 24); c.lineTo(340, 24); c.lineTo(80, h - 24);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255, 215, 0, 0.16)';
    c.beginPath();
    c.moveTo(w - 300, h - 24); c.lineTo(w - 40, 24); c.lineTo(w, 24); c.lineTo(w - 220, h - 24);
    c.closePath();
    c.fill();

    // Red hero bar
    c.fillStyle = '#e10600';
    c.fillRect(140, 74, w - 280, 96);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 66px "Arial Black", "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('F1 FAN FESTIVAL', w / 2, 124);

    // Subtitle
    c.fillStyle = '#f8fafc';
    c.font = '800 38px "Segoe UI", system-ui, sans-serif';
    c.fillText('· LIVE STAGE ·', w / 2, 224);

    // Circuit badge
    c.fillStyle = '#ffd200';
    c.font = '700 24px "Segoe UI", system-ui, sans-serif';
    c.fillText(`OFFICIAL RACE WEEKEND · ${String(circuitId || 'SH').toUpperCase()}`, w / 2, 294);
  });
}

function createMerchSignTexture(label, accent) {
  return canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = accent;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.fillRect(0, h - 22, w, 22);
    c.fillStyle = '#ffffff';
    c.font = 'italic 900 48px "Arial Black", "Segoe UI", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, w / 2, h * 0.44);
    c.font = '700 16px "Segoe UI", sans-serif';
    c.fillText('OFFICIAL TEAM MERCHANDISE', w / 2, h - 11);
  });
}

function createCheckeredPlinthTexture() {
  return canvasTex(256, 64, (c, w, h) => {
    const s = 16;
    for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
        c.fillStyle = ((x / s + y / s) & 1) === 0 ? '#0f172a' : '#f8fafc';
        c.fillRect(x, y, s, s);
      }
    }
  }, [2, 1]);
}

function normalizePlazaPoint(mainPlaza) {
  if (!mainPlaza) return null;
  if (Array.isArray(mainPlaza)) {
    return V(mainPlaza[0], mainPlaza[1], mainPlaza[2] ?? 0);
  }
  if (typeof mainPlaza.z === 'number') {
    return new THREE.Vector3(mainPlaza.x, mainPlaza.y ?? 0, mainPlaza.z);
  }
  if (typeof mainPlaza.n === 'number') {
    return V(mainPlaza.x, mainPlaza.n, mainPlaza.y ?? 0);
  }
  return null;
}

/**
 * Build non-sponsor race-weekend venue & paddock decorations across all 10 circuits.
 * Returns { update(dt) } to drive shared GPU wind shader time.
 */
export function buildPaddockDecor(
  scene,
  track,
  stands = [],
  { circuitId = 'sh', groundAt = null, mainPlaza = null } = {}
) {
  const cid = circuitId || track?.circuitId || 'sh';
  const rand = rng(
    [...cid].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 2026)
  );
  const group = new THREE.Group();
  group.name = 'paddock-decor';

  const gY = (x, z, fallback = 0) => (groundAt ? groundAt(x, z) : fallback);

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

  const trackDist = (x, z) => (track?.distTo ? track.distTo(x, z, 2) : 999);
  const isSkipped = (i) => Boolean(track?.skipScenery?.(i % track.N));

  // Shared materials
  const silverPoleMat = std('#d8dee6', { roughness: 0.24, metalness: 0.88 }, 0.25);
  const darkSteelMat = std('#1c2128', { roughness: 0.55, metalness: 0.55 }, 0.16);
  const trussMat = std('#b9c1cc', { roughness: 0.34, metalness: 0.82 }, 0.22);
  const whiteMat = std('#f3f4f6', { roughness: 0.65, metalness: 0.05 }, 0.3);
  const redCarpetMat = std('#b91c1c', { roughness: 0.92, metalness: 0.0 }, 0.22);
  const goldMat = std('#d4af37', { roughness: 0.28, metalness: 0.88 }, 0.35);
  const f1RedMat = std('#e10600', { roughness: 0.36, metalness: 0.22 }, 0.48);
  const safetyRedMat = std('#dc2626', { roughness: 0.42, metalness: 0.35 }, 0.3);
  const woodMat = std('#8c6239', { roughness: 0.86, metalness: 0.0 }, 0.22);
  const shrubMat = std('#2d6a3e', { roughness: 0.92, metalness: 0.0 }, 0.22);
  const warmBulbMat = lampMat('#fff7df', '#ffcf70', 2.6);
  const stageFloodMat = lampMat('#ffffff', '#ffe7b3', 3.4);

  // Flag collector arrays -> rendered via 4 InstancedMesh calls total
  const polePlacements = []; // { x, y, z, h }
  const hostFlagPlacements = []; // { x, y, z, yaw, scale }
  const redFlagPlacements = [];
  const checkFlagPlacements = [];

  function queueFlag(x, y, z, yaw, kind, h = 8.2, scale = 1.0) {
    polePlacements.push({ x, y, z, h });
    const entry = { x, y: y + h - 0.82 * scale, z, yaw, scale };
    if (kind === 0) hostFlagPlacements.push(entry);
    else if (kind === 1) redFlagPlacements.push(entry);
    else checkFlagPlacements.push(entry);
  }

  // Helper: place an InstancedMesh safely
  const dummy = new THREE.Object3D();
  function buildInstanced(geo, mat, items, configure, { castShadow = false, receiveShadow = false } = {}) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, idx) => {
      configure(dummy, it, idx, mesh);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
    return mesh;
  }

  // Detect pit-zone index span
  const pitIndices = [];
  if (track && track.N && track.pitZone) {
    for (let i = 0; i < track.N; i++) {
      if (track.pitZone(i) && !isSkipped(i)) pitIndices.push(i);
    }
  }
  const pitSideSign = track?.pitLeft ? 1 : -1;
  const nonPitSideSign = -pitSideSign;

  // =========================================================================
  // 1. Ceremonial National & Event Flag Boulevards (国旗/彩旗大道)
  // =========================================================================
  const plazaVec = normalizePlazaPoint(mainPlaza);

  // 1a. Approach avenue leading toward mainPlaza (if provided)
  if (plazaVec && track) {
    const nearI = track.nearest(plazaVec.x, plazaVec.z);
    const trackPt = track.pts[nearI];
    const dir = new THREE.Vector3().subVectors(plazaVec, trackPt).setY(0);
    if (dir.lengthSq() > 4) {
      dir.normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const yaw = Math.atan2(side.x, side.z);
      const count = 8;
      for (let i = 0; i < count; i++) {
        const backDist = 14 + i * 7.2;
        const baseX = plazaVec.x - dir.x * backDist;
        const baseZ = plazaVec.z - dir.z * backDist;
        for (const s of [-1, 1]) {
          const fx = baseX + side.x * s * 6.8;
          const fz = baseZ + side.z * s * 6.8;
          if (trackDist(fx, fz) < 12 || nearStand(fx, fz, 2.5)) continue;
          const fy = gY(fx, fz, plazaVec.y);
          queueFlag(fx, fy, fz, yaw + (s > 0 ? 0.15 : -0.15), (i + (s > 0 ? 0 : 1)) % 3, 8.6, 1.08);
        }
      }
    }
  }

  // 1b. Start/finish straight promenade outside pit wall / main grandstand
  if (track && track.N) {
    const centerIdx = pitIndices.length ? pitIndices[Math.floor(pitIndices.length * 0.5)] : 0;
    const halfSpan = Math.max(40, Math.min(95, Math.floor(pitIndices.length * 0.65) || 65));
    const step = 10;
    let flagCounter = 0;
    for (let d = -halfSpan; d <= halfSpan; d += step) {
      const i = (centerIdx + d + track.N) % track.N;
      if (isSkipped(i)) continue;
      const p = track.pts[i];
      const n = track.nor[i];
      const t = track.tan[i];
      const hw = track.widthAt ? track.widthAt(i) : 7.5;
      const yaw = Math.atan2(t.x, t.z);

      // Non-pit side promenade
      const offOut = nonPitSideSign * (hw + (track.wallGap ?? 4) + 5.5);
      const px = p.x + n.x * offOut;
      const pz = p.z + n.z * offOut;
      if (!nearStand(px, pz, 2.5) && trackDist(px, pz) > hw + 2.5) {
        const py = gY(px, pz, p.y);
        queueFlag(px, py, pz, yaw, flagCounter % 3, 8.2, 1.0);
        flagCounter++;
      }

      // Pit-side start-grid ceremonial flag row (far enough outside the pit lane apron)
      if (Math.abs(d) <= halfSpan * 0.7 && track.runoff) {
        const offPit = pitSideSign * (hw + 32);
        const qx = p.x + n.x * offPit;
        const qz = p.z + n.z * offPit;
        if (!nearStand(qx, qz, 3.0) && trackDist(qx, qz) > hw + 18) {
          const qy = gY(qx, qz, p.y);
          queueFlag(qx, qy, qz, yaw + Math.PI * 0.5, (flagCounter + 1) % 3, 7.6, 0.92);
        }
      }
    }
  }

  // =========================================================================
  // 2. F1 Fan Festival / Checkered Flag Carnival Plaza (格子旗嘉年华)
  // =========================================================================
  let fanZoneCenter = null;
  let fanZoneYaw = 0;
  if (plazaVec) {
    const isSpotClear = (cx, cz) => {
      if (trackDist(cx, cz) <= 26) return false;
      if (nearStand(cx, cz, 8)) return false;
      // Check four corners of the festival footprint (~32m x 22m)
      const checks = [
        [15, 10], [-15, 10], [15, -10], [-15, -10],
        [0, 12], [0, -12],
      ];
      for (const [ox, oz] of checks) {
        if (trackDist(cx + ox, cz + oz) <= 22) return false;
        if (nearStand(cx + ox, cz + oz, 4)) return false;
      }
      return true;
    };

    if (isSpotClear(plazaVec.x, plazaVec.z)) {
      fanZoneCenter = plazaVec.clone();
    } else {
      // Spiral search around mainPlaza for an unobstructed open spot
      for (let r = 8; r <= 56 && !fanZoneCenter; r += 8) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const tx = plazaVec.x + Math.cos(ang) * r;
          const tz = plazaVec.z + Math.sin(ang) * r;
          if (isSpotClear(tx, tz)) {
            fanZoneCenter = new THREE.Vector3(tx, gY(tx, tz, plazaVec.y), tz);
            break;
          }
        }
      }
    }
    if (fanZoneCenter && track) {
      const ni = track.nearest(fanZoneCenter.x, fanZoneCenter.z);
      const toTrack = new THREE.Vector3().subVectors(track.pts[ni], fanZoneCenter).setY(0);
      fanZoneYaw = Math.atan2(toTrack.x, toTrack.z);
    }
  }

  if (fanZoneCenter) {
    const fzGroup = new THREE.Group();
    fzGroup.name = 'fan-festival-plaza';
    const baseY = gY(fanZoneCenter.x, fanZoneCenter.z, fanZoneCenter.y);
    fzGroup.position.set(fanZoneCenter.x, baseY, fanZoneCenter.z);
    fzGroup.rotation.y = fanZoneYaw;
    group.add(fzGroup);

    // Subtle checkered plaza perimeter floor pad
    const padTex = canvasTex(512, 512, (c, w, h) => {
      c.fillStyle = '#2b303a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,0.04)';
      for (let y = 0; y < h; y += 32) {
        for (let x = 0; x < w; x += 32) {
          if (((x / 32 + y / 32) & 1) === 0) c.fillRect(x, y, 32, 32);
        }
      }
      // Subtle red border line
      c.strokeStyle = '#e10600';
      c.lineWidth = 10;
      c.strokeRect(10, 10, w - 20, h - 20);
    });
    const plazaPadMat = std('#ffffff', { map: padTex, roughness: 0.9, depthWrite: false }, 0.25);
    const plazaPad = new THREE.Mesh(new THREE.PlaneGeometry(36, 28), plazaPadMat);
    plazaPad.rotation.x = -Math.PI / 2;
    plazaPad.position.y = 0.08;
    plazaPad.renderOrder = 3;
    plazaPad.receiveShadow = true;
    fzGroup.add(plazaPad);

    // --- 2a. Carnival Main Stage ---
    const stageGroup = new THREE.Group();
    stageGroup.position.set(0, 0, -7.5);
    fzGroup.add(stageGroup);

    const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(14, 1.15, 7.6), darkSteelMat);
    stageDeck.position.y = 0.575;
    stageDeck.castShadow = true;
    stageDeck.receiveShadow = true;
    stageGroup.add(stageDeck);

    // Stage front step & red accent trim
    const stageTrim = new THREE.Mesh(new THREE.BoxGeometry(14.1, 0.16, 0.18), f1RedMat);
    stageTrim.position.set(0, 1.08, 3.8);
    stageGroup.add(stageTrim);
    const stageStep = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.48, 0.9), darkSteelMat);
    stageStep.position.set(0, 0.24, 4.25);
    stageGroup.add(stageStep);

    // Box-truss arch & roof canopy (merged into 1 draw call)
    const trussParts = [];
    for (const sx of [-6.4, 6.4]) {
      for (const sz of [-3.2, 3.0]) {
        const col = new THREE.BoxGeometry(0.36, 6.8, 0.36);
        col.translate(sx, 1.15 + 3.4, sz);
        trussParts.push(col);
      }
      const sideBeam = new THREE.BoxGeometry(0.34, 0.34, 6.56);
      sideBeam.translate(sx, 7.8, -0.1);
      trussParts.push(sideBeam);
    }
    for (const sz of [-3.2, 3.0]) {
      const topBeam = new THREE.BoxGeometry(13.16, 0.38, 0.38);
      topBeam.translate(0, 7.8, sz);
      trussParts.push(topBeam);
    }
    const trussGeo = safeMerge(trussParts);
    if (trussGeo) {
      const trussMesh = new THREE.Mesh(trussGeo, trussMat);
      trussMesh.castShadow = true;
      stageGroup.add(trussMesh);
    }

    const stageRoof = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.24, 6.9), darkSteelMat);
    stageRoof.position.set(0, 8.1, -0.1);
    stageRoof.castShadow = true;
    stageGroup.add(stageRoof);

    // Glowing LED stage backdrop
    const ledTex = createStageLedTexture(cid);
    const ledMat = lampMat('#18181b', '#ffffff', 1.4, {
      map: ledTex,
      emissiveMap: ledTex,
      roughness: 0.35,
    });
    const ledBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 4.4), ledMat);
    ledBackdrop.position.set(0, 3.9, -2.9);
    stageGroup.add(ledBackdrop);

    // Side PA speaker stacks
    const paParts = [];
    for (const sx of [-7.5, 7.5]) {
      const base = new THREE.BoxGeometry(1.4, 2.2, 1.3);
      base.translate(sx, 1.1, 2.0);
      paParts.push(base);
      const hang = new THREE.BoxGeometry(1.2, 2.5, 1.0);
      hang.translate(sx, 5.2, 2.0);
      paParts.push(hang);
    }
    const paGeo = safeMerge(paParts);
    if (paGeo) {
      const paMesh = new THREE.Mesh(paGeo, darkSteelMat);
      paMesh.castShadow = false;
      stageGroup.add(paMesh);
    }

    // Warm stage floodlights along front truss
    const floodParts = [];
    for (let i = -2; i <= 2; i++) {
      const lamp = new THREE.BoxGeometry(0.45, 0.22, 0.26);
      lamp.translate(i * 2.5, 7.52, 2.95);
      floodParts.push(lamp);
    }
    const floodGeo = safeMerge(floodParts);
    if (floodGeo) {
      stageGroup.add(new THREE.Mesh(floodGeo, stageFloodMat));
    }

    // --- 2b. Giant 3D Sculptural 'F1' Photo Monument (~7m wide, 3.4m tall) ---
    const monGroup = new THREE.Group();
    monGroup.position.set(0, 0, 5.2);
    fzGroup.add(monGroup);

    const plinthTex = createCheckeredPlinthTexture();
    const plinthBandMat = std('#ffffff', { map: plinthTex, roughness: 0.72 }, 0.28);
    const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.45, 2.6), whiteMat);
    plinthBase.position.y = 0.225;
    plinthBase.receiveShadow = true;
    monGroup.add(plinthBase);

    const plinthTop = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.32, 2.1), plinthBandMat);
    plinthTop.position.y = 0.61;
    monGroup.add(plinthTop);

    // Sculptural 3D F1 letterforms extruded for clean bold italic silhouette
    const fShape = new THREE.Shape();
    fShape.moveTo(-3.2, 0);
    fShape.lineTo(-2.35, 0);
    fShape.lineTo(-1.95, 1.05);
    fShape.lineTo(-0.35, 1.05);
    fShape.lineTo(-0.1, 1.65);
    fShape.lineTo(-1.72, 1.65);
    fShape.lineTo(-1.55, 2.1);
    fShape.lineTo(0.45, 2.1);
    fShape.lineTo(0.7, 2.7);
    fShape.lineTo(-2.15, 2.7);
    fShape.closePath();

    const oneShape = new THREE.Shape();
    oneShape.moveTo(0.8, 0);
    oneShape.lineTo(1.75, 0);
    oneShape.lineTo(2.75, 2.7);
    oneShape.lineTo(1.75, 2.7);
    oneShape.lineTo(1.25, 2.05);
    oneShape.lineTo(1.52, 2.05);
    oneShape.closePath();

    const speedStripeShape = new THREE.Shape();
    speedStripeShape.moveTo(-0.15, 0);
    speedStripeShape.lineTo(0.58, 0);
    speedStripeShape.lineTo(1.38, 2.1);
    speedStripeShape.lineTo(0.66, 2.1);
    speedStripeShape.closePath();

    const extrudeOpts = { depth: 0.72, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 };
    const f1Geo = safeMerge([
      new THREE.ExtrudeGeometry(fShape, extrudeOpts),
      new THREE.ExtrudeGeometry(oneShape, extrudeOpts),
      new THREE.ExtrudeGeometry(speedStripeShape, extrudeOpts),
    ]);
    if (f1Geo) {
      f1Geo.translate(0.15, 0.77, -0.36);
      const f1Monument = new THREE.Mesh(f1Geo, f1RedMat);
      f1Monument.castShadow = true;
      monGroup.add(f1Monument);
    }

    // --- 2c. 4 Team Official Merchandise Pavilions ---
    const merchTeams = [
      { label: 'SCUDERIA', color: '#dc0000', x: -13.2, z: 1.5, yaw: Math.PI / 2 },
      { label: 'RED BULL', color: '#1b2a4a', x: -13.2, z: 8.2, yaw: Math.PI / 2 },
      { label: 'McLAREN', color: '#ff8000', x: 13.2, z: 1.5, yaw: -Math.PI / 2 },
      { label: 'MERCEDES', color: '#00a19b', x: 13.2, z: 8.2, yaw: -Math.PI / 2 },
    ];
    for (const tm of merchTeams) {
      const booth = new THREE.Group();
      booth.position.set(tm.x, 0, tm.z);
      booth.rotation.y = tm.yaw;
      const teamMat = std(tm.color, { roughness: 0.48, metalness: 0.16 }, 0.34);

      const shell = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.0, 3.0), teamMat);
      shell.position.set(0, 1.5, -0.4);
      shell.castShadow = true;
      shell.receiveShadow = true;
      booth.add(shell);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 4.2), darkSteelMat);
      roof.position.set(0, 3.12, 0.15);
      roof.castShadow = true;
      booth.add(roof);

      const awning = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.16, 1.4), teamMat);
      awning.position.set(0, 2.55, 1.8);
      awning.rotation.x = 0.22;
      booth.add(awning);

      const counter = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.0, 0.85), whiteMat);
      counter.position.set(0, 0.5, 1.35);
      booth.add(counter);

      const signTex = createMerchSignTexture(tm.label, tm.color);
      const signMat = lampMat('#18181b', '#ffffff', 0.9, {
        map: signTex,
        emissiveMap: signTex,
        roughness: 0.4,
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.0), signMat);
      sign.position.set(0, 3.72, 2.24);
      booth.add(sign);

      fzGroup.add(booth);
    }

    // --- 2d. Festive Plaza Furniture & Overhead String Lights ---
    const umbrellaPts = [
      [-6.8, 3.8], [-6.8, 8.8], [6.8, 3.8], [6.8, 8.8],
      [-6.8, 12.0], [6.8, 12.0],
    ];
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.55, 6);
    const canopyGeo = new THREE.ConeGeometry(1.9, 0.65, 8);
    const benchGeo = new THREE.BoxGeometry(1.8, 0.48, 0.45);
    const tableTopGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.08, 10);
    const planterGeo = new THREE.BoxGeometry(1.5, 0.55, 1.5);
    const shrubGeo = new THREE.SphereGeometry(0.62, 7, 6);

    const umbPoles = [], umbCanopies = [], umbTables = [], umbBenches = [];
    for (const [ux, uz] of umbrellaPts) {
      umbPoles.push({ x: ux, y: 1.275, z: uz });
      umbCanopies.push({ x: ux, y: 2.7, z: uz });
      umbTables.push({ x: ux, y: 0.76, z: uz });
      umbBenches.push({ x: ux - 1.1, y: 0.24, z: uz });
      umbBenches.push({ x: ux + 1.1, y: 0.24, z: uz });
    }
    const buildLocalInst = (geo, mat, arr) => {
      if (!arr.length) return;
      const m = new THREE.InstancedMesh(geo, mat, arr.length);
      arr.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        m.setMatrixAt(idx, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
      fzGroup.add(m);
    };
    buildLocalInst(poleGeo, darkSteelMat, umbPoles);
    buildLocalInst(canopyGeo, whiteMat, umbCanopies);
    buildLocalInst(tableTopGeo, woodMat, umbTables);
    buildLocalInst(benchGeo, woodMat, umbBenches);

    const planterPts = [
      [-9.4, -4.0], [9.4, -4.0], [-9.4, 12.2], [9.4, 12.2], [-3.8, 12.4], [3.8, 12.4],
    ];
    buildLocalInst(planterGeo, darkSteelMat, planterPts.map(([x, z]) => ({ x, y: 0.275, z })));
    buildLocalInst(shrubGeo, shrubMat, planterPts.map(([x, z]) => ({ x, y: 0.85, z })));

    // Overhead warm festive string-light strands
    const stringPostGeo = new THREE.CylinderGeometry(0.08, 0.1, 5.2, 6);
    const stringPosts = [
      [-10.2, 0], [10.2, 0], [-10.2, 11.2], [10.2, 11.2],
    ];
    buildLocalInst(stringPostGeo, darkSteelMat, stringPosts.map(([x, z]) => ({ x, y: 2.6, z })));

    const bulbPositions = [];
    const wirePts = [];
    const spans = [
      [[-10.2, 5.1, 0], [10.2, 5.1, 0]],
      [[-10.2, 5.1, 11.2], [10.2, 5.1, 11.2]],
      [[-10.2, 5.1, 0], [10.2, 5.1, 11.2]],
      [[10.2, 5.1, 0], [-10.2, 5.1, 11.2]],
    ];
    for (const [a, b] of spans) {
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = THREE.MathUtils.lerp(a[0], b[0], u);
        const z = THREE.MathUtils.lerp(a[2], b[2], u);
        const sag = Math.sin(u * Math.PI) * 0.72;
        const y = a[1] - sag;
        wirePts.push(new THREE.Vector3(x, y, z));
        if (i > 0 && i < steps) bulbPositions.push({ x, y: y - 0.1, z });
      }
    }
    const bulbGeo = new THREE.SphereGeometry(0.11, 6, 5);
    buildLocalInst(bulbGeo, warmBulbMat, bulbPositions);

    // Subtle dark cable lines for each span
    const cableMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    for (let s = 0; s < spans.length; s++) {
      const seg = wirePts.slice(s * 15, (s + 1) * 15);
      const lg = new THREE.BufferGeometry().setFromPoints(seg);
      fzGroup.add(new THREE.Line(lg, cableMat));
    }

    // --- 2e. Spectators around Carnival Main Stage & 3D F1 Monument ---
    const cosY = Math.cos(fanZoneYaw);
    const sinY = Math.sin(fanZoneYaw);
    const toWorld = (lx, lz) => ({
      x: fanZoneCenter.x + lx * cosY + lz * sinY,
      z: fanZoneCenter.z - lx * sinY + lz * cosY,
    });
    // Fans facing the stage (local z in [-2.8, 2.2])
    for (let i = 0; i < 22; i++) {
      const lx = (rand() - 0.5) * 11.5;
      const lz = -2.2 + rand() * 4.4;
      const w = toWorld(lx, lz);
      const arch = rand() < 0.35 ? 'standPhoto' : (rand() < 0.72 ? 'standRelax' : 'walkA');
      carnivalCrowdPlacements.push({
        archetype: arch,
        x: w.x,
        y: gY(w.x, w.z, baseY),
        z: w.z,
        yaw: fanZoneYaw + Math.PI + (rand() - 0.5) * 0.55,
        scale: 0.94 + rand() * 0.12,
        topColor: HUMAN_TOP_PALETTE[Math.floor(rand() * HUMAN_TOP_PALETTE.length)],
        skinColor: HUMAN_SKIN_TONES[Math.floor(rand() * HUMAN_SKIN_TONES.length)],
      });
    }
    // Fans taking photos in front of the 3D F1 monument (local z in [7.2, 10.6])
    for (let i = 0; i < 12; i++) {
      const lx = (rand() - 0.5) * 9.0;
      const lz = 7.4 + rand() * 3.0;
      const w = toWorld(lx, lz);
      const arch = rand() < 0.55 ? 'standPhoto' : (rand() < 0.8 ? 'standRelax' : 'walkA');
      carnivalCrowdPlacements.push({
        archetype: arch,
        x: w.x,
        y: gY(w.x, w.z, baseY),
        z: w.z,
        yaw: fanZoneYaw + Math.PI + (rand() - 0.5) * 0.65,
        scale: 0.94 + rand() * 0.12,
        topColor: HUMAN_TOP_PALETTE[Math.floor(rand() * HUMAN_TOP_PALETTE.length)],
        skinColor: HUMAN_SKIN_TONES[Math.floor(rand() * HUMAN_SKIN_TONES.length)],
      });
    }
  }

  // =========================================================================
  // 3. Paddock & Pit-Lane Event Dressings (围场装饰)
  // =========================================================================
  const fireStationPlacements = [];
  const vipGuestPlacements = [];
  const carnivalCrowdPlacements = [];
  const parasolPlacements = [];
  const patioTablePlacements = [];
  const buntingPlacements = [];

  if (track && track.N) {
    // 3a. Pit-wall fire-extinguisher & safety-equipment stations
    const safetySpan = pitIndices.length ? pitIndices : [];
    const safetyStep = Math.max(8, Math.floor(safetySpan.length / 10) || 12);
    for (let idx = 0; idx < safetySpan.length; idx += safetyStep) {
      const i = safetySpan[idx];
      const p = track.pts[i];
      const n = track.nor[i];
      const t = track.tan[i];
      const hw = track.widthAt ? track.widthAt(i) : 7.5;
      const offset = hw + 2.2;
      // Require room between the two centre lines. At a merge a box can
      // otherwise land on the far side of the pit lane, out in the open.
      if (track.pitDistance(p.x, p.z) < offset + 4) continue;
      const sx = p.x + n.x * pitSideSign * offset;
      const sz = p.z + n.z * pitSideSign * offset;
      if (nearStand(sx, sz, 1.5)) continue;
      fireStationPlacements.push({
        x: sx,
        y: gY(sx, sz, p.y),
        z: sz,
        yaw: Math.atan2(t.x, t.z),
      });
    }

    // 3b. Paddock Club VIP Red Carpet Entrance + Hospitality Patio + Bunting
    if (pitIndices.length >= 20) {
      const midPit = pitIndices[Math.floor(pitIndices.length * 0.5)];
      const mp = track.pts[midPit];
      const mn = track.nor[midPit];
      const mt = track.tan[midPit];
      const hw = track.widthAt ? track.widthAt(midPit) : 7.5;
      const padOff = pitSideSign * (hw + 36);
      const rx = mp.x + mn.x * padOff;
      const rz = mp.z + mn.z * padOff;

      // Skip gracefully on tight street circuits where paddock side is blocked
      if (trackDist(rx, rz) > 20 && !nearStand(rx, rz, 4.5)) {
        const ry = gY(rx, rz, mp.y);
        const pYaw = Math.atan2(mt.x, mt.z);
        const vipGroup = new THREE.Group();
        vipGroup.name = 'paddock-vip-entrance';
        vipGroup.position.set(rx, ry, rz);
        vipGroup.rotation.y = pYaw;
        group.add(vipGroup);

        // Red carpet runner
        const carpet = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 12.0), redCarpetMat);
        carpet.position.set(0, 0.03, 0);
        carpet.receiveShadow = true;
        vipGroup.add(carpet);

        // Gold stanchion posts & velvet rope rails
        const stanchParts = [];
        for (const side of [-1.85, 1.85]) {
          for (let k = -5; k <= 5; k += 2.5) {
            const post = new THREE.CylinderGeometry(0.055, 0.07, 0.95, 6);
            post.translate(side, 0.475, k);
            stanchParts.push(post);
            const base = new THREE.CylinderGeometry(0.18, 0.2, 0.06, 8);
            base.translate(side, 0.03, k);
            stanchParts.push(base);
          }
          const rail = new THREE.CylinderGeometry(0.025, 0.025, 10.2, 5);
          rail.rotateX(Math.PI / 2);
          rail.translate(side, 0.78, 0);
          stanchParts.push(rail);
        }
        const stanchGeo = safeMerge(stanchParts);
        if (stanchGeo) vipGroup.add(new THREE.Mesh(stanchGeo, goldMat));

        // Potted cypress trees framing entrance
        const cypressParts = [];
        const potParts = [];
        for (const [cx, cz] of [[-2.7, 5.2], [2.7, 5.2], [-2.7, -5.2], [2.7, -5.2]]) {
          const pot = new THREE.CylinderGeometry(0.36, 0.28, 0.65, 8);
          pot.translate(cx, 0.325, cz);
          potParts.push(pot);
          const tree = new THREE.ConeGeometry(0.45, 2.5, 7);
          tree.translate(cx, 1.85, cz);
          cypressParts.push(tree);
        }
        const potGeo = safeMerge(potParts);
        if (potGeo) vipGroup.add(new THREE.Mesh(potGeo, darkSteelMat));
        const cypressGeo = safeMerge(cypressParts);
        if (cypressGeo) vipGroup.add(new THREE.Mesh(cypressGeo, shrubMat));

        // Overhead VIP canopy arch
        const vipRoof = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.26, 4.4), darkSteelMat);
        vipRoof.position.set(0, 3.85, -3.5);
        vipGroup.add(vipRoof);
        const vipTrim = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.14, 0.16), goldMat);
        vipTrim.position.set(0, 3.82, -1.28);
        vipGroup.add(vipTrim);
        for (const sx of [-2.55, 2.55]) {
          for (const sz of [-5.3, -1.7]) {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 3.85, 6), goldMat);
            col.position.set(sx, 1.925, sz);
            vipGroup.add(col);
          }
        }

        // Bunting pennant strings along paddock walkway
        for (let b = -3; b <= 3; b++) {
          const bx = rx + mt.x * b * 10.5;
          const bz = rz + mt.z * b * 10.5;
          if (trackDist(bx, bz) < 18 || nearStand(bx, bz, 3)) continue;
          const by = gY(bx, bz, ry) + 4.4;
          for (let k = -4; k <= 4; k++) {
            const ox = bx + mn.x * pitSideSign * (k * 0.92);
            const oz = bz + mn.z * pitSideSign * (k * 0.92);
            buntingPlacements.push({
              x: ox,
              y: by - Math.cos((k / 4) * (Math.PI * 0.45)) * -0.35 - 0.35,
              z: oz,
              yaw: pYaw,
              isRed: ((k + b) & 1) === 0,
            });
          }
        }

        // Outdoor hospitality café patio parasols, tables, & strolling VIPs
        for (let s = -2; s <= 2; s++) {
          if (s === 0) continue;
          const px = rx + mt.x * s * 8.5 + mn.x * pitSideSign * 6.5;
          const pz = rz + mt.z * s * 8.5 + mn.z * pitSideSign * 6.5;
          if (trackDist(px, pz) < 18 || nearStand(px, pz, 3.5)) continue;
          const py = gY(px, pz, ry);
          parasolPlacements.push({ x: px, y: py, z: pz });
          patioTablePlacements.push({ x: px, y: py + 0.72, z: pz });
          for (let g = 0; g < 3; g++) {
            const ang = rand() * Math.PI * 2;
            const rad = 1.6 + rand() * 2.2;
            vipGuestPlacements.push({
              x: px + Math.cos(ang) * rad,
              y: py,
              z: pz + Math.sin(ang) * rad,
              yaw: rand() * Math.PI * 2,
              hue: rand(),
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // Build InstancedMeshes for all pooled props
  // =========================================================================
  // 1. Flagpoles
  const flagpoleGeo = new THREE.CylinderGeometry(0.055, 0.1, 1.0, 6);
  flagpoleGeo.translate(0, 0.5, 0);
  buildInstanced(flagpoleGeo, silverPoleMat, polePlacements, (d, it) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(0, 0, 0);
    d.scale.set(1, it.h, 1);
  });

  // 2. Wind-swaying flags (F1 flag uses dual FrontSide planes so text never mirrors to "1F")
  const flagGeo = new THREE.PlaneGeometry(2.35, 1.42, 8, 2);
  flagGeo.translate(1.175, 0, 0); // hinge at hoist edge x = 0
  const flagGeoFront = new THREE.PlaneGeometry(2.35, 1.42, 8, 2);
  flagGeoFront.translate(1.175, 0, 0.008);
  const flagGeoBack = new THREE.PlaneGeometry(2.35, 1.42, 8, 2);
  flagGeoBack.rotateY(Math.PI);
  flagGeoBack.translate(1.175, 0, -0.008);

  const makeFlagMat = (tex, key, side = THREE.DoubleSide, usePosX = false) =>
    attachWindShader(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0.02,
        side,
      }),
      0.24,
      3.1,
      key,
      0.55,
      usePosX
    );

  const placeFlag = (d, it) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(0, it.yaw, 0);
    d.scale.set(it.scale, it.scale, it.scale);
  };

  buildInstanced(flagGeo, makeFlagMat(createHostFlagTexture(cid), 'hostFlagWind'), hostFlagPlacements, placeFlag);
  const f1FlagMat = makeFlagMat(createF1RedFlagTexture(), 'f1FlagWind', THREE.FrontSide, true);
  buildInstanced(flagGeoFront, f1FlagMat, redFlagPlacements, placeFlag);
  buildInstanced(flagGeoBack, f1FlagMat, redFlagPlacements, placeFlag);
  buildInstanced(flagGeo, makeFlagMat(createCheckeredFlagTexture(), 'checkFlagWind'), checkFlagPlacements, placeFlag);

  // 3. Fire-extinguisher & safety-equipment stations along pit wall
  const fireBoxGeo = new THREE.BoxGeometry(0.65, 1.05, 0.42);
  fireBoxGeo.translate(0, 0.525, 0);
  buildInstanced(fireBoxGeo, safetyRedMat, fireStationPlacements, (d, it) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(0, it.yaw, 0);
    d.scale.set(1, 1, 1);
  });

  // 4. Bunting pennants
  const pennantGeo = new THREE.ConeGeometry(0.32, 0.65, 3);
  pennantGeo.rotateX(Math.PI);
  const redPennantMat = attachWindShader(
    new THREE.MeshStandardMaterial({ color: '#e10600', roughness: 0.7, side: THREE.DoubleSide }),
    0.1,
    4.2,
    'buntingWind',
    0.42
  );
  const whitePennantMat = attachWindShader(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7, side: THREE.DoubleSide }),
    0.1,
    4.2,
    'buntingWind',
    0.42
  );
  buildInstanced(
    pennantGeo,
    redPennantMat,
    buntingPlacements.filter((b) => b.isRed),
    (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.yaw, 0);
      d.scale.set(1, 1, 1);
    }
  );
  buildInstanced(
    pennantGeo,
    whitePennantMat,
    buntingPlacements.filter((b) => !b.isRed),
    (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.yaw, 0);
      d.scale.set(1, 1, 1);
    }
  );

  // 5. Paddock hospitality parasols & patio tables
  const paraGeo = safeMerge([
    (() => {
      const p = new THREE.CylinderGeometry(0.055, 0.065, 2.55, 6);
      p.translate(0, 1.275, 0);
      return p;
    })(),
    (() => {
      const c = new THREE.ConeGeometry(1.95, 0.62, 8);
      c.translate(0, 2.68, 0);
      return c;
    })(),
  ]);
  if (paraGeo) {
    buildInstanced(paraGeo, whiteMat, parasolPlacements, (d, it) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
    });
  }
  const patioTableGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.08, 10);
  buildInstanced(patioTableGeo, woodMat, patioTablePlacements, (d, it) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(0, 0, 0);
    d.scale.set(1, 1, 1);
  });

  // 6. Realistic 3-layer InstancedMesh humans (VIP guests + Carnival crowds)
  const humanTopMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.04 }), 0.30);
  const humanBottomMat = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }), 0.28);
  const humanSkinMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.0 }), 0.28);

  const spawnHumanLayer = (archetype, list) => {
    if (!list.length) return;
    const geo = humanGeometries(archetype);
    const topMesh = new THREE.InstancedMesh(geo.top, humanTopMat, list.length);
    const bottomMesh = new THREE.InstancedMesh(geo.bottom, humanBottomMat, list.length);
    const skinMesh = new THREE.InstancedMesh(geo.skin, humanSkinMat, list.length);
    const tmpCol = new THREE.Color();
    list.forEach((it, idx) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      const sc = it.scale ?? (0.94 + it.hue * 0.12);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      topMesh.setMatrixAt(idx, dummy.matrix);
      bottomMesh.setMatrixAt(idx, dummy.matrix);
      skinMesh.setMatrixAt(idx, dummy.matrix);
      topMesh.setColorAt(idx, tmpCol.set(it.topColor));
      skinMesh.setColorAt(idx, tmpCol.set(it.skinColor));
    });
    topMesh.instanceMatrix.needsUpdate = true;
    bottomMesh.instanceMatrix.needsUpdate = true;
    skinMesh.instanceMatrix.needsUpdate = true;
    if (topMesh.instanceColor) topMesh.instanceColor.needsUpdate = true;
    if (skinMesh.instanceColor) skinMesh.instanceColor.needsUpdate = true;
    group.add(topMesh, bottomMesh, skinMesh);
  };

  if (vipGuestPlacements.length) {
    const vipPalette = ['#1f2937', '#2b3446', '#4c1d24', '#1e3a5f', '#3b3d42', '#7c2d3f'];
    spawnHumanLayer(
      'vip',
      vipGuestPlacements.map((it, idx) => ({
        ...it,
        scale: 0.95 + it.hue * 0.11,
        topColor: vipPalette[idx % vipPalette.length],
        skinColor: HUMAN_SKIN_TONES[Math.floor(it.hue * HUMAN_SKIN_TONES.length) % HUMAN_SKIN_TONES.length],
      }))
    );
  }

  if (carnivalCrowdPlacements.length) {
    for (const arch of ['standPhoto', 'standRelax', 'walkA']) {
      spawnHumanLayer(arch, carnivalCrowdPlacements.filter((p) => p.archetype === arch));
    }
  }

  scene.add(group);

  return {
    update(dt) {
      uDecorTime.value += dt;
    },
  };
}
