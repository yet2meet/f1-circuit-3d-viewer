// 2026 F1 Monaco Grand Prix (Circuit de Monaco, Monte Carlo) scenery:
// Terraced Mediterranean hillside & Riviera high-rise buildings (batched <= 25 draw calls),
// slope-anchored retaining plinths, Tunnel Louis II overburden & portal clearance,
// InstancedMesh Mediterranean cypresses / umbrella pines / olive trees / date palms (castShadow=false),
// and warm coastal streetlamps & hillside twilight/night/storm ambiance glow.
import * as THREE from 'three';
import { bounds, contains, indexPath, polygonIndex, sampleLine } from '../../kits/circuit-kit.js';
import {
  cleanPoly,
  computeOBB,
  distPointToPolyEdge,
  isConvexPoly,
  polyAreaAbs,
  polyCentroid,
  polysOverlapOrNear,
  safeMerge,
  sampleGroundRange,
  samplePolyPoints,
  toPairs,
} from '../../kits/geo-kit.js';
import { buildBuildingVolume } from '../../kits/building-kit.js';
import { meshBatch } from '../../kits/mesh-kit.js';
import {
  addFlatRoofCap,
  addFootprintHippedRoof,
  addInstancedLayer,
  addOBBGableRoof,
  buildCurvedPalmTrunkGeo,
  buildNightGlowPoints,
  buildPalmCrownGeo,
  createLitCanvasMaterial,
  createPointSpacingGrid,
  createSegmentGrid,
  createSightlineZones,
  inSightlineZone,
  makeFlatRoofMat,
  makeTileRoofMat,
} from '../../kits/scenery-kit.js';
import { floodlit, lampMat, rng, std, V } from '../../engine/util.js';
import { groundAt as defaultGroundAt } from './terrain.js';
import defaultStandLayout from './stand-layout.json';

const LANDMARK_POLY_KEYS = [
  'casino',
  'casinoSquare',
  'fountain',
  'hotelDeParis',
  'cafeDeParis',
  'fairmont',
  'piscineComplex',
  'piscinePool',
  'chapelSainteDevote',
  'palaisPrincier',
  'yachtClub',
  'grimaldiForum',
];

const UTILITY_KINDS = new Set(['roof', 'shed', 'garage', 'kiosk', 'toilets', 'tent', 'greenhouse', 'parking']);
const TOWER_KINDS = new Set(['apartments', 'office', 'hotel', 'commercial']);

/**
 * Traditional Mediterranean stucco facade with Provençal louvered shutters,
 * wrought-iron French balconies, stone sills, and warm night-lit window emissiveMap.
 */
function makeMedFacadeMat({
  wall, shutter, trim = '#efe9dc', glass = '#364d61', seed = 1, cols = 4, rows = 3, litProb = 0.62,
}) {
  const r = rng(seed);
  const litMask = Array.from({ length: rows * cols }, () => r() < litProb);
  if (!litMask.some(Boolean)) litMask[0] = true;

  const drawSet = (c, w, h, emissiveOnly) => {
    if (emissiveOnly) {
      c.fillStyle = '#000000';
      c.fillRect(0, 0, w, h);
    } else {
      c.fillStyle = wall;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.036)';
        c.fillRect(r() * w, r() * h, 2, 2);
      }
      // Subtle Mediterranean limestone stringcourses between floors
      const ch = h / rows;
      for (let row = 0; row < rows; row++) {
        const yCornice = row * ch;
        c.fillStyle = 'rgba(255,250,240,0.28)';
        c.fillRect(0, yCornice, w, 4);
        c.fillStyle = 'rgba(40,28,18,0.10)';
        c.fillRect(0, yCornice + 4, w, 3);
      }
    }

    const cw = w / cols;
    const ch = h / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const bx = col * cw;
        const by = row * ch;
        const ww = cw * 0.38;
        const wh = ch * 0.62;
        const wx = bx + (cw - ww) * 0.5;
        const wy = by + ch * 0.20;
        const lit = litMask[row * cols + col];
        const warmTone = r() < 0.4 ? '#ffca72' : r() < 0.78 ? '#ffdf9e' : '#ffeed0';

        if (emissiveOnly) {
          if (lit) {
            const g = c.createLinearGradient(0, wy, 0, wy + wh);
            g.addColorStop(0, warmTone);
            g.addColorStop(0.75, '#ffb85c');
            g.addColorStop(1, '#d98a38');
            c.fillStyle = g;
            c.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
            // Mullion + Juliet wrought-iron rail occluding lower window glow
            c.fillStyle = '#1f160c';
            c.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
            c.fillRect(wx, wy + wh * 0.42, ww, 3);
            c.fillRect(wx, wy + wh * 0.68, ww, 3);
          }
          continue;
        }

        // Provençal louvered shutters flanking each French window
        const sw = ww * 0.34;
        c.fillStyle = shutter;
        c.fillRect(wx - sw - 3, wy - 2, sw, wh + 3);
        c.fillRect(wx + ww + 3, wy - 2, sw, wh + 3);
        c.fillStyle = 'rgba(0,0,0,0.22)';
        for (let sy = wy + 4; sy < wy + wh; sy += 6) {
          c.fillRect(wx - sw - 1, sy, sw - 4, 2);
          c.fillRect(wx + ww + 5, sy, sw - 4, 2);
        }

        // Cream stone surround + lintel
        c.fillStyle = trim;
        c.fillRect(wx - 4, wy - 5, ww + 8, wh + 8);

        // Recessed Mediterranean window glass
        const gg = c.createLinearGradient(0, wy, 0, wy + wh);
        gg.addColorStop(0, '#223444');
        gg.addColorStop(1, glass);
        c.fillStyle = gg;
        c.fillRect(wx, wy, ww, wh);

        // Casement mullions
        c.fillStyle = trim;
        c.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
        c.fillRect(wx, wy + wh * 0.42, ww, 2.5);

        // Wrought-iron Juliet balcony balustrade at bottom of window (lower canvas = bottom in 3D!)
        const railTop = wy + wh * 0.66;
        c.fillStyle = '#262b30';
        c.fillRect(wx - 5, railTop, ww + 10, 3);
        c.fillRect(wx - 5, wy + wh - 2, ww + 10, 3);
        for (let rx = wx - 2; rx <= wx + ww + 2; rx += 6) {
          c.fillRect(rx, railTop, 2, wy + wh - railTop);
        }

        // Stone balcony sill
        c.fillStyle = '#d3cab8';
        c.fillRect(wx - 7, wy + wh + 2, ww + 14, 5);
      }
    }
  };

  return createLitCanvasMaterial({
    drawDay: (c, w, h) => drawSet(c, w, h, false),
    drawLit: (c, w, h) => drawSet(c, w, h, true),
    roughness: 0.84,
    flood: 0.18,
    maxEmissive: 1.38,
  });
}

/**
 * Modern Monte-Carlo coastal high-rise apartment facade with continuous horizontal balcony slabs,
 * glazed/grille French balcony balustrades, and warm luxury apartment night lighting.
 */
function makeTowerFacadeMat({
  slab, glass, rail, mullion, seed = 1, cols = 4, rows = 4, litProb = 0.58,
}) {
  const r = rng(seed);
  const litMask = Array.from({ length: rows * cols }, () => r() < litProb);
  if (!litMask.some(Boolean)) litMask[0] = true;

  const drawSet = (c, w, h, emissiveOnly) => {
    if (emissiveOnly) {
      c.fillStyle = '#000000';
      c.fillRect(0, 0, w, h);
    } else {
      c.fillStyle = slab;
      c.fillRect(0, 0, w, h);
    }

    const cw = w / cols;
    const ch = h / rows;
    for (let row = 0; row < rows; row++) {
      const by = row * ch;
      if (!emissiveOnly) {
        // Horizontal floor slab edge + underside shadow
        c.fillStyle = slab;
        c.fillRect(0, by + ch * 0.78, w, ch * 0.22);
        c.fillStyle = 'rgba(20,26,34,0.22)';
        c.fillRect(0, by, w, 5);
      }

      for (let col = 0; col < cols; col++) {
        const bx = col * cw;
        const lit = litMask[row * cols + col];
        const gx = bx + cw * 0.08;
        const gw = cw * 0.84;
        const gy = by + ch * 0.08;
        const gh = ch * 0.70;
        const warm = r() < 0.72 ? (r() < 0.5 ? '#ffd68c' : '#ffebbf') : '#dcedff';

        if (emissiveOnly) {
          if (lit) {
            const g = c.createLinearGradient(0, gy, 0, gy + gh);
            g.addColorStop(0, warm);
            g.addColorStop(0.7, '#ffca78');
            g.addColorStop(1, '#c98842');
            c.fillStyle = g;
            c.fillRect(gx + 3, gy + 2, gw - 6, gh * 0.88);
            // Balcony rail + sliding-door frame shadow across lit apartment bay
            c.fillStyle = '#181410';
            c.fillRect(gx + gw * 0.5 - 1.5, gy, 3, gh);
            c.fillRect(gx, gy + gh * 0.54, gw, 3);
            for (let rx = gx + 6; rx < gx + gw - 4; rx += 10) {
              c.fillRect(rx, gy + gh * 0.54, 1.5, gh * 0.46);
            }
          }
          continue;
        }

        // Glazed balcony door bay
        const gg = c.createLinearGradient(0, gy, 0, gy + gh);
        gg.addColorStop(0, '#22384c');
        gg.addColorStop(1, glass);
        c.fillStyle = gg;
        c.fillRect(gx, gy, gw, gh);

        // Sliding window vertical dividers
        c.fillStyle = mullion;
        c.fillRect(bx, by, 4, ch * 0.78);
        c.fillRect(gx + gw * 0.5 - 1.5, gy, 3, gh);

        // French balcony glass tint + metal handrail + vertical grille bars (bottom half of bay)
        const bTop = gy + gh * 0.52;
        c.fillStyle = 'rgba(175,212,232,0.22)';
        c.fillRect(gx, bTop, gw, gy + gh - bTop);
        c.fillStyle = rail;
        c.fillRect(gx - 2, bTop, gw + 4, 3.5);
        for (let rx = gx + 5; rx < gx + gw - 3; rx += 10) {
          c.fillRect(rx, bTop, 1.5, gy + gh - bTop);
        }
      }
    }
  };

  return createLitCanvasMaterial({
    drawDay: (c, w, h) => drawSet(c, w, h, false),
    drawLit: (c, w, h) => drawSet(c, w, h, true),
    roughness: 0.62,
    metalness: 0.14,
    flood: 0.22,
    maxEmissive: 1.48,
  });
}

function createSpatialContext(track, map, groundAt, standLayout) {
  const trackIndex = indexPath(track.pts, true, 36);
  const pitPts = (map.pit || []).map(([x, n]) => V(x, n));
  const pitIndex = indexPath(pitPts, false, 32);

  const tun = map.landmarks?.tunnel;
  const pn = tun?.portalNorth || [388.15, 429.61];
  const ps = tun?.portalSouth || [204.76, 142.65];
  const pnY = tun?.portalNorthY ?? 9.62;
  const psY = tun?.portalSouthY ?? 3.62;

  const tunStart = track.nearest(pn[0], -pn[1]);
  const tunEnd = track.nearest(ps[0], -ps[1]);
  const tunSpan = (tunEnd - tunStart + track.N) % track.N;
  const isTrackIdxInTunnel = (i) => ((i - tunStart + track.N) % track.N) <= tunSpan;

  const waterPolys = [
    ...(map.harbors || []).map((hb) => ({ p: toPairs(hb.p) })).filter((w) => w.p.length >= 3),
    ...(map.seaPoly?.length >= 3 ? [{ p: toPairs(map.seaPoly) }] : []),
  ];
  const waterIndex = polygonIndex(waterPolys);
  const isWaterPt = (x, n) => Boolean(waterIndex(x, n));

  const exclusionZones = [];
  if (map.pitBuilding?.p?.length >= 3) {
    const p = cleanPoly(map.pitBuilding.p, 1);
    if (p) exclusionZones.push({ poly: p, bb: bounds(p), pad: 3.5 });
  }
  for (const key of LANDMARK_POLY_KEYS) {
    const raw = map.landmarks?.[key];
    if (!raw?.length) continue;
    const p = cleanPoly(raw, 1);
    if (p) exclusionZones.push({ poly: p, bb: bounds(p), pad: key === 'casinoSquare' ? 0.4 : 2.2 });
  }

  const standZones = (standLayout || [])
    .filter((s) => s.polygon?.length >= 3)
    .map((s) => {
      const p = cleanPoly(s.polygon, 1);
      return p ? { poly: p, bb: bounds(p), pad: 3.0, target: s.target } : null;
    })
    .filter(Boolean);

  const rascasse = map.landmarks?.rascasse || null;

  return {
    trackIndex,
    pitIndex,
    pn,
    ps,
    pnY,
    psY,
    isTrackIdxInTunnel,
    isWaterPt,
    exclusionZones,
    standZones,
    rascasse,
    groundAt,
  };
}

function buildMonacoBuildings(sceneryGroup, track, map, ctx) {
  const camBuildings = [];
  const batch = meshBatch(sceneryGroup, { castShadow: true, receiveShadow: true });

  // 12 shared building materials (12 Draw Calls total after meshBatch.flush())
  const terracottaRoofMat = makeTileRoofMat({
    baseHex: '#b45d43',
    darkHex: '#8f412c',
    lightHex: '#cf7a59',
    seed: 202605,
    alpha: 0.42,
    pDark: 0.34,
    pBase: 0.72,
    roughness: 0.84,
    metalness: 0.02,
  });
  const flatRoofMat = makeFlatRoofMat();
  const trimMat = floodlit(std('#e0d8c9', { roughness: 0.85 }), 0.18);

  const medMats = [
    makeMedFacadeMat({ wall: '#efe4cf', shutter: '#4a6752', seed: 101 }),
    makeMedFacadeMat({ wall: '#e5bb6f', shutter: '#435c70', seed: 202 }),
    makeMedFacadeMat({ wall: '#e8b08d', shutter: '#5a6747', seed: 303 }),
    makeMedFacadeMat({ wall: '#dc9d85', shutter: '#3d5444', seed: 404 }),
    makeMedFacadeMat({ wall: '#c7dbe5', shutter: '#ede7db', seed: 505 }),
    makeMedFacadeMat({ wall: '#e5cfa9', shutter: '#704938', seed: 606 }),
  ];

  const towerMats = [
    makeTowerFacadeMat({ slab: '#ece9e2', glass: '#335068', rail: '#6f7882', mullion: '#cfd4da', seed: 707 }),
    makeTowerFacadeMat({ slab: '#ded2be', glass: '#474b52', rail: '#594a3c', mullion: '#9b8d79', seed: 808 }),
    makeTowerFacadeMat({ slab: '#cbd4dc', glass: '#2c4966', rail: '#5a6672', mullion: '#a6b1bc', seed: 909 }),
  ];

  let buildingCount = 0;
  const skipped = {
    degenerate: 0,
    water: 0,
    landmark: 0,
    stand: 0,
    pit: 0,
    track: 0,
    tunnelPortal: 0,
    tunnelBore: 0,
  };

  for (const b of map.buildings || []) {
    const poly = cleanPoly(b.p, 4.0);
    if (!poly) {
      skipped.degenerate++;
      continue;
    }

    const bb = bounds(poly);
    const [cx, cn] = polyCentroid(poly);
    const cz = -cn;
    const { gMin: rawGMin, gMax, gCen } = sampleGroundRange(poly, cx, cn, ctx.groundAt);

    // 1. Water exclusion (Port Hercule / Fontvieille / Petit Portier / Mediterranean Sea)
    let waterVerts = 0;
    for (const [vx, vn] of poly) {
      if (ctx.isWaterPt(vx, vn)) waterVerts++;
    }
    if (ctx.isWaterPt(cx, cn) || waterVerts >= poly.length * 0.4 || gCen <= 0.15) {
      skipped.water++;
      continue;
    }

    // 2. Core landmarks + pitBuilding + Rascasse exclusion
    if (ctx.rascasse && Math.hypot(cx - ctx.rascasse[0], cn - ctx.rascasse[1]) < 16) {
      skipped.landmark++;
      continue;
    }
    if (ctx.exclusionZones.some((z) => polysOverlapOrNear(poly, bb, [cx, cn], z.poly, z.bb, z.pad))) {
      skipped.landmark++;
      continue;
    }

    // 3. Stand layout polygon exclusion (+3 m buffer)
    if (ctx.standZones.some((z) => polysOverlapOrNear(poly, bb, [cx, cn], z.poly, z.bb, z.pad))) {
      skipped.stand++;
      continue;
    }

    // 4. Pit lane exclusion (< 12.5 m)
    const samplePts = samplePolyPoints(poly, cx, cn);
    let minPitD = Infinity;
    for (const [sx, sn] of samplePts) {
      const ph = ctx.pitIndex(sx, -sn);
      if (ph && ph.d < minPitD) minPitD = ph.d;
    }
    if (minPitD < 12.5) {
      skipped.pit++;
      continue;
    }

    // 5. Track & Tunnel Louis II corridor exclusion (also subdivide polygon edges every 3.5m so walls never slice inside barriers)
    const thCen = ctx.trackIndex(cx, cz);
    const dCen = thCen ? thCen.d : track.distTo(cx, cz, 4);
    let minEdgeD = dCen;
    let nearestHit = thCen;
    for (let k = 1; k < samplePts.length; k++) {
      const [sx, sn] = samplePts[k];
      const hit = ctx.trackIndex(sx, -sn);
      if (hit && hit.d < minEdgeD) {
        minEdgeD = hit.d;
        nearestHit = hit;
      }
    }
    for (let k = 0; k < poly.length; k++) {
      const [ax, an] = poly[k];
      const [bx, bn] = poly[(k + 1) % poly.length];
      const segLen = Math.hypot(bx - ax, bn - an);
      const steps = Math.min(12, Math.floor(segLen / 3.5));
      for (let st = 1; st < steps; st++) {
        const f = st / steps;
        const hit = ctx.trackIndex(ax + (bx - ax) * f, -(an + (bn - an) * f));
        if (hit && hit.d < minEdgeD) {
          minEdgeD = hit.d;
          nearestHit = hit;
        }
      }
    }

    const dPortalN = Math.hypot(cx - ctx.pn[0], cn - ctx.pn[1]);
    const dPortalS = Math.hypot(cx - ctx.ps[0], cn - ctx.ps[1]);
    let minPortalND = dPortalN;
    let minPortalSD = dPortalS;
    for (const [vx, vn] of poly) {
      minPortalND = Math.min(minPortalND, Math.hypot(vx - ctx.pn[0], vn - ctx.pn[1]));
      minPortalSD = Math.min(minPortalSD, Math.hypot(vx - ctx.ps[0], vn - ctx.ps[1]));
    }

    const minH = b.m || 0;
    const inTunnelZone = nearestHit ? ctx.isTrackIdxInTunnel(nearestHit.i) : false;
    const tunTrackY = nearestHit ? nearestHit.height : 6.0;
    let overTunnelPlatform = false;

    if (minPortalND <= 25 || minPortalSD <= 25) {
      const portalY = minPortalND <= minPortalSD ? ctx.pnY : ctx.psY;
      const highBridge = minH >= portalY + 7.5 || (rawGMin >= portalY + 9.0 && minEdgeD >= 11.5);
      if (minEdgeD < 16.0 && !highBridge) {
        skipped.tunnelPortal++;
        continue;
      }
      if (highBridge) overTunnelPlatform = true;
    } else if (inTunnelZone && (dCen < 14.5 || minEdgeD < 12.5)) {
      if (b.kind === 'bridge') {
        skipped.tunnelBore++;
        continue;
      }
      // Allow buildings whose entire footprint rests cleanly on the overburden plateau above Tunnel Louis II
      const clearOverTunnel = minH >= tunTrackY + 8.0 || rawGMin >= tunTrackY + 8.5;
      if (!clearOverTunnel) {
        skipped.tunnelBore++;
        continue;
      }
      overTunnelPlatform = true;
    } else if (dCen < 12.6 || minEdgeD < 9.4) {
      skipped.track++;
      continue;
    }

    const obb = computeOBB(poly);
    const area = polyAreaAbs(poly);
    const minSpan = Math.min(obb.len, obb.span);

    // Prevent orphaned/pinched cliff-edge slivers (e.g. T1 wedge 161883155, orphaned 6.6m annex 835116296, tiny near-fence sheds)
    if (
      b.id === 161883155 ||
      b.id === 835116296 ||
      (area < 55 && minEdgeD < 10.5) ||
      (area < 170 && minSpan < 8.5 && gMax - rawGMin > 10.0 && minEdgeD < 22.0)
    ) {
      skipped.track++;
      continue;
    }

    // Slope-grounded facade baseline: anchor down to gMin - 1.2m while balancing steep slope height datum
    const clampedGMin = gCen > 0.4 && rawGMin < -0.2 ? -0.2 : rawGMin;
    let baseBottom = clampedGMin - 1.2;
    const slopeExcess = Math.max(0, gMax - gCen);
    const refGround = gCen + Math.min(slopeExcess, 5.0);
    let plinthTop = Math.max(refGround + 0.4, baseBottom + 0.45);
    if (overTunnelPlatform) {
      const minRoofClear = Math.max(tunTrackY + 8.0, minH > 0 ? minH : -Infinity);
      baseBottom = Math.max(baseBottom, minRoofClear);
      plinthTop = Math.max(plinthTop, baseBottom + 0.45);
    }

    const br = rng(((b.id || buildingCount + 1) * 2654435761) >>> 0);
    const kind = b.kind || 'yes';
    const rawH = Math.max(3.2, b.h || 12.0);
    const isDefaultH = rawH === 12 || rawH === 16 || rawH === 18;
    let hEff = rawH;
    if (isDefaultH && !UTILITY_KINDS.has(kind)) {
      if (kind === 'apartments' || kind === 'hotel') {
        hEff = gCen < 55 ? rawH * (0.95 + br() * 0.55) : rawH * (0.82 + br() * 0.36);
      } else if (gCen < 55) {
        hEff = rawH * (0.92 + br() * 0.58);
      } else {
        hEff = rawH * (0.74 + br() * 0.44);
      }
    }
    const eaveY = Math.max(baseBottom + 1.8, gMax + 2.8, plinthTop + hEff);

    const obbArea = Math.max(1, obb.len * obb.span);
    const compactness = area / obbArea;
    const isUtility = UTILITY_KINDS.has(kind) || hEff < 5.5;
    const isSacred = kind === 'chapel' || kind === 'church' || kind === 'cathedral';
    const isTower = !isUtility && !isSacred && (hEff >= 25.0 || (kind !== 'apartments' && TOWER_KINDS.has(kind) && hEff >= 18.0));

    const bayShift = Math.floor(br() * 4) / 4;
    let wallMat;
    let tileU = 10.4;
    let tileV = 9.6;

    if (isUtility) {
      wallMat = trimMat;
      tileU = 8.0;
      tileV = 4.5;
    } else if (isTower) {
      wallMat = towerMats[Math.floor(br() * towerMats.length)];
      tileU = 12.0;
      tileV = 12.8;
    } else if (isSacred) {
      wallMat = medMats[0];
      tileU = 10.4;
      tileV = 9.6;
    } else {
      wallMat = medMats[Math.floor(br() * medMats.length)];
    }

    const bodyGeo = buildBuildingVolume(poly, baseBottom, eaveY, tileU, tileV, false, bayShift);
    if (!bodyGeo) continue;
    batch.add(wallMat, bodyGeo);

    let ridge = 0;
    const wantPitched = !isUtility && !isTower && (isSacred || (hEff < 20.5 && br() < 0.72));

    if (wantPitched && minSpan >= 3.2) {
      ridge = Math.min(3.4, Math.max(1.1, minSpan * (isSacred ? 0.36 : 0.22)));
      const addChimney = !isSacred && br() < 0.45;
      if (compactness >= 0.76) {
        addOBBGableRoof(batch, { roof: terracottaRoofMat, trim: trimMat }, obb, eaveY, ridge, { chimney: addChimney });
      } else if (compactness >= 0.64 && minSpan >= 4.2 && isConvexPoly(poly)) {
        addFootprintHippedRoof(batch, { roof: terracottaRoofMat, trim: trimMat }, poly, eaveY, ridge, { chimney: addChimney });
      } else {
        ridge = 0;
        addFlatRoofCap(batch, { roof: flatRoofMat, trim: trimMat }, poly, eaveY);
      }
      if (isSacred) {
        batch.add(trimMat, new THREE.BoxGeometry(1.1, 2.5, 1.1).translate(cx, eaveY + ridge + 1.0, cz));
        batch.add(terracottaRoofMat, new THREE.ConeGeometry(0.9, 2.3, 4).rotateY(Math.PI * 0.25).translate(cx, eaveY + ridge + 3.4, cz));
      }
    } else {
      addFlatRoofCap(batch, { roof: flatRoofMat, trim: trimMat }, poly, eaveY, {
        addPenthouse: isTower && hEff >= 26,
        obb,
        area,
      });
    }

    camBuildings.push({
      p: poly.flat(),
      m: overTunnelPlatform ? Math.max(1.0, +(baseBottom - 0.5).toFixed(2)) : 0,
      h: +(eaveY + ridge).toFixed(2),
    });
    buildingCount++;
  }

  batch.flush();
  return { camBuildings, buildingCount, skipped };
}

/**
 * Mediterranean cypress, umbrella pine, olive/laurel, and coastal date palms
 * placed across map.areas ('forest', 'grass') and harbor/Casino/promenade corridors.
 * Strictly castShadow = false on all tree layers.
 */
function buildMediterraneanTrees(sceneryGroup, track, map, ctx, standLayout, renderedBuildings) {
  const forestPolys = (map.areas || []).filter((a) => a.kind === 'forest' && a.p?.length >= 3);
  const grassPolys = (map.areas || []).filter((a) => a.kind === 'grass' && a.p?.length >= 3);

  const roadSegs = [];
  for (const r of map.roads || []) {
    if (!r.p || r.p.length < 2) continue;
    const hw = (r.w || 4.5) * 0.5 + 2.6;
    for (let i = 0; i < r.p.length - 1; i++) {
      roadSegs.push([r.p[i][0], -r.p[i][1], r.p[i + 1][0], -r.p[i + 1][1], hw]);
    }
  }
  const roadGrid = createSegmentGrid(roadSegs, 32);

  const blockedPolys = [];
  for (const b of renderedBuildings || map.buildings || []) {
    const p = toPairs(b.p);
    if (p.length >= 3) blockedPolys.push({ p });
  }
  for (const a of map.areas || []) {
    if (a.kind === 'parking' && a.p?.length >= 3) blockedPolys.push({ p: a.p });
  }
  if (map.pitBuilding?.p?.length >= 3) blockedPolys.push({ p: map.pitBuilding.p });
  for (const key of LANDMARK_POLY_KEYS) {
    const lp = map.landmarks?.[key];
    if (lp?.length >= 3) blockedPolys.push({ p: lp });
  }
  for (const s of standLayout || []) {
    if (s.polygon?.length >= 3) blockedPolys.push({ p: s.polygon });
  }
  const blockedIndex = polygonIndex(blockedPolys);
  const sightZones = createSightlineZones(standLayout);

  const isBlockedPoint = (x, n, roadExtraPad = 0) => {
    const z = -n;
    const gy = ctx.groundAt(x, z);
    if (gy < 1.0) return true;
    if (ctx.isWaterPt(x, n)) return true;
    for (const [dx, dn] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
      if (ctx.isWaterPt(x + dx, n + dn)) return true;
    }

    const th = ctx.trackIndex(x, z);
    const dTrack = th ? th.d : track.distTo(x, z, 4);
    const runoff = th ? Math.max(track.gwL?.[th.i] ?? 0, track.gwR?.[th.i] ?? 0) : 0;
    const hw = th ? track.widthAt(th.i) : track.hw;
    const inTun = th ? ctx.isTrackIdxInTunnel(th.i) : false;
    const dPortalN = Math.hypot(x - ctx.pn[0], n - ctx.pn[1]);
    const dPortalS = Math.hypot(x - ctx.ps[0], n - ctx.ps[1]);
    if (dPortalN < 24 || dPortalS < 24) {
      if (dTrack < hw + 15) return true;
    } else if (inTun) {
      if (dTrack < hw + 12.5 && (!th || gy < th.height + 9.0)) return true;
    } else if (dTrack < hw + runoff + 12.8) {
      return true;
    }

    const ph = ctx.pitIndex(x, z);
    if (ph && ph.d < 14) return true;
    if (ctx.rascasse && Math.hypot(x - ctx.rascasse[0], n - ctx.rascasse[1]) < 15) return true;
    if (blockedIndex(x, n)) return true;
    if (
      blockedIndex(x + 2.4, n) ||
      blockedIndex(x - 2.4, n) ||
      blockedIndex(x, n + 2.4) ||
      blockedIndex(x, n - 2.4)
    ) {
      return true;
    }
    if (roadGrid.near(x, z, roadExtraPad)) return true;
    return inSightlineZone(sightZones, x, n, 4.5, distPointToPolyEdge);
  };

  // Spatial grid to prevent tree-on-tree overlap
  const spacing = createPointSpacingGrid(5.2);

  const r = rng(20260524);
  const forestIdx = polygonIndex(forestPolys);
  const grassIdx = polygonIndex(grassPolys);

  const cypresses = [];
  const pines = [];
  const olives = [];
  const palms = [];

  // 1. Hillside woods & cliff forests (map.areas 'forest') + coastal parks & Casino gardens ('grass')
  const X_MIN = -1260;
  const X_MAX = 1260;
  const N_MIN = -1120;
  const N_MAX = 1260;
  const step = 11.5;

  for (let gx = X_MIN; gx <= X_MAX; gx += step) {
    for (let gn = N_MIN; gn <= N_MAX; gn += step) {
      const px = gx + (r() - 0.5) * (step * 0.8);
      const pn = gn + (r() - 0.5) * (step * 0.8);
      const inForest = Boolean(forestIdx(px, pn));
      const inGrass = !inForest && Boolean(grassIdx(px, pn));
      if (!inForest && !inGrass) continue;

      const pz = -pn;
      const th = ctx.trackIndex(px, pz);
      const dTrack = th ? th.d : track.distTo(px, pz, 4);
      const keepProb = inGrass
        ? (dTrack < 450 ? 0.84 : 0.48)
        : (dTrack < 420 ? 0.86 : dTrack < 780 ? 0.54 : 0.25);
      if (r() > keepProb) continue;

      if (spacing.hasNeighbor(px, pn, inGrass ? 5.6 : 5.0)) continue;
      if (isBlockedPoint(px, pn, 0)) continue;

      const py = ctx.groundAt(px, pz) - 0.25;
      const yaw = r() * Math.PI * 2;
      const tint = r();
      spacing.mark(px, pn);

      const nearCoastOrCasino = py < 72 && px > -550 && px < 700 && pn > -680 && pn < 850;
      if (inGrass && nearCoastOrCasino) {
        const pick = r();
        if (pick < 0.48) {
          palms.push({ px, py, pz, h: 6.8 + r() * 3.8, yaw, lean: 0.7 + r() * 0.55, tint });
        } else if (pick < 0.72) {
          cypresses.push({ px, py, pz, scale: 0.85 + r() * 0.55, yaw, tint });
        } else if (pick < 0.88) {
          pines.push({ px, py, pz, scale: 0.85 + r() * 0.45, yaw, tint });
        } else {
          olives.push({ px, py, pz, scale: 0.8 + r() * 0.45, yaw, tint });
        }
      } else {
        const pick = r();
        if (pick < 0.40) {
          cypresses.push({ px, py, pz, scale: 0.8 + r() * 0.65, yaw, tint });
        } else if (pick < 0.78) {
          pines.push({ px, py, pz, scale: 0.85 + r() * 0.65, yaw, tint });
        } else {
          olives.push({ px, py, pz, scale: 0.82 + r() * 0.55, yaw, tint });
        }
      }
      if (cypresses.length + pines.length + olives.length + palms.length >= 4800) break;
    }
    if (cypresses.length + pines.length + olives.length + palms.length >= 4800) break;
  }

  // 2. Coastal waterfront & promenade Date Palms along Harbor Quay, Casino approach, and Larvotto
  for (const road of map.roads || []) {
    if (!['primary', 'secondary', 'tertiary', 'pedestrian'].includes(road.kind)) continue;
    if (!road.p || road.p.length < 2) continue;
    const [ax, an] = road.p[0];
    if (ax < -460 || ax > 660 || an < -540 || an > 760) continue;
    const samples = sampleLine(road.p, 17.5);
    const hw = (road.w || 6) * 0.5;
    for (let i = 1; i < samples.length - 1; i++) {
      const p = samples[i];
      const gy = ctx.groundAt(p.x, p.z);
      if (gy < 1.2 || gy > 68) continue;
      const prev = samples[i - 1];
      const next = samples[i + 1];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      for (const side of [-1, 1]) {
        const off = hw + 2.5;
        const px = p.x + nx * side * off;
        const pz = p.z + nz * side * off;
        const pn = -pz;
        if (spacing.hasNeighbor(px, pn, 8.5)) continue;
        if (isBlockedPoint(px, pn, -1.3)) continue;
        spacing.mark(px, pn);
        palms.push({
          px,
          py: ctx.groundAt(px, pz) - 0.18,
          pz,
          h: 6.5 + r() * 3.2,
          yaw: r() * Math.PI * 2,
          lean: 0.65 + r() * 0.5,
          tint: r(),
        });
        if (palms.length >= 750) break;
      }
      if (palms.length >= 750) break;
    }
    if (palms.length >= 750) break;
  }

  // 3. Open hillside terrace pockets along the Beau Rivage / Sainte-Dévote slope
  for (let gx = -320; gx <= 40; gx += 10.5) {
    for (let gn = 70; gn <= 175; gn += 10.5) {
      const px = gx + (r() - 0.5) * 6.4;
      const pn = gn + (r() - 0.5) * 6.4;
      const pz = -pn;
      const gy = ctx.groundAt(px, pz);
      if (gy < 12 || gy > 62) continue;
      if (spacing.hasNeighbor(px, pn, 6.2)) continue;
      if (isBlockedPoint(px, pn, 0.5)) continue;
      spacing.mark(px, pn);
      const py = gy - 0.25;
      const yaw = r() * Math.PI * 2;
      const tint = r();
      const pick = r();
      if (pick < 0.45) {
        cypresses.push({ px, py, pz, scale: 0.85 + r() * 0.55, yaw, tint });
      } else if (pick < 0.80) {
        pines.push({ px, py, pz, scale: 0.85 + r() * 0.55, yaw, tint });
      } else {
        olives.push({ px, py, pz, scale: 0.82 + r() * 0.45, yaw, tint });
      }
    }
  }

  const trunkCount = cypresses.length + pines.length + olives.length;
  const totalTrees = trunkCount + palms.length;
  if (!totalTrees) return { treeCount: 0, cypressCount: 0, pineCount: 0, oliveCount: 0, palmCount: 0 };

  const trunkMat = floodlit(std('#5d432e', { roughness: 0.94 }), 0.14);
  const foliageMat = floodlit(std('#ffffff', { roughness: 0.88 }), 0.22);
  const palmTrunkMat = floodlit(std('#765a40', { roughness: 0.92 }), 0.16);
  const palmFoliageMat = floodlit(std('#ffffff', { roughness: 0.82 }), 0.24);

  // Shared conifer/olive trunks (InstancedMesh #1)
  if (trunkCount > 0) {
    const trunkItems = [
      ...cypresses.map((t) => ({ ...t, sx: t.scale * 0.85, sy: t.scale * 2.4 })),
      ...pines.map((t) => ({ ...t, sx: t.scale * 1.1, sy: t.scale * 5.6 })),
      ...olives.map((t) => ({ ...t, sx: t.scale * 1.0, sy: t.scale * 3.0 })),
    ];
    addInstancedLayer(sceneryGroup, {
      name: 'monaco-tree-trunks',
      geometry: new THREE.CylinderGeometry(0.14, 0.28, 1.0, 6).translate(0, 0.5, 0),
      material: trunkMat,
      items: trunkItems,
      setMatrix: (t, dummy) => {
        dummy.position.set(t.px, t.py, t.pz);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.sx, t.sy, t.sx);
        dummy.updateMatrix();
      },
    });
  }

  const cypPalette = ['#1d3e23', '#244829', '#19351e', '#2b532f'];
  addInstancedLayer(sceneryGroup, {
    name: 'monaco-cypress-canopy',
    geometry: safeMerge([
      new THREE.ConeGeometry(1.05, 4.2, 7).translate(0, 3.6, 0),
      new THREE.ConeGeometry(0.88, 4.6, 7).translate(0, 6.2, 0),
      new THREE.ConeGeometry(0.55, 3.8, 7).translate(0, 8.8, 0),
    ]),
    material: foliageMat,
    items: cypresses,
    receiveShadow: true,
    setMatrix: (t, dummy) => {
      dummy.position.set(t.px, t.py, t.pz);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.set(t.scale, t.scale * (0.95 + t.tint * 0.25), t.scale);
      dummy.updateMatrix();
    },
    setColor: (t, cTmp) => cTmp.set(cypPalette[(t.tint * cypPalette.length) | 0]).convertSRGBToLinear(),
  });

  const pinePalette = ['#395d35', '#446b3b', '#2e4e2a', '#4f7443'];
  addInstancedLayer(sceneryGroup, {
    name: 'monaco-umbrella-pine-canopy',
    geometry: safeMerge([
      new THREE.CylinderGeometry(1.9, 2.7, 1.4, 8).translate(0, 5.8, 0),
      new THREE.DodecahedronGeometry(2.35, 1).scale(1.15, 0.45, 1.15).translate(0, 6.7, 0),
    ]),
    material: foliageMat,
    items: pines,
    receiveShadow: true,
    setMatrix: (t, dummy) => {
      dummy.position.set(t.px, t.py, t.pz);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
    },
    setColor: (t, cTmp) => cTmp.set(pinePalette[(t.tint * pinePalette.length) | 0]).convertSRGBToLinear(),
  });

  const olivePalette = ['#577445', '#648252', '#4c673d', '#6f8b5b'];
  addInstancedLayer(sceneryGroup, {
    name: 'monaco-olive-canopy',
    geometry: safeMerge([
      new THREE.DodecahedronGeometry(1.9, 1).scale(1.1, 0.8, 1.1).translate(0, 4.2, 0),
      new THREE.DodecahedronGeometry(1.35, 1).translate(0.45, 5.2, -0.3),
    ]),
    material: foliageMat,
    items: olives,
    receiveShadow: true,
    setMatrix: (t, dummy) => {
      dummy.position.set(t.px, t.py, t.pz);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
    },
    setColor: (t, cTmp) => cTmp.set(olivePalette[(t.tint * olivePalette.length) | 0]).convertSRGBToLinear(),
  });

  if (palms.length > 0) {
    const palmPalette = ['#3f6e33', '#4d7d3a', '#355f2c', '#5a8742'];
    addInstancedLayer(sceneryGroup, {
      name: 'monaco-palm-trunks',
      geometry: buildCurvedPalmTrunkGeo(),
      material: palmTrunkMat,
      items: palms,
      setMatrix: (t, dummy) => {
        dummy.position.set(t.px, t.py, t.pz);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.lean, t.h, t.lean);
        dummy.updateMatrix();
      },
    });
    addInstancedLayer(sceneryGroup, {
      name: 'monaco-palm-crowns',
      geometry: buildPalmCrownGeo('date'),
      material: palmFoliageMat,
      items: palms,
      receiveShadow: true,
      setMatrix: (t, dummy) => {
        // Trunk apex shifts by local (+0.85 * lean, h, 0) rotated by yaw around Y
        const tipOffX = Math.cos(t.yaw) * 0.85 * t.lean;
        const tipOffZ = -Math.sin(t.yaw) * 0.85 * t.lean;
        dummy.position.set(t.px + tipOffX, t.py + t.h - 0.15, t.pz + tipOffZ);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.setScalar(0.85 + (t.h - 6.5) * 0.06);
        dummy.updateMatrix();
      },
      setColor: (t, cTmp) => cTmp.set(palmPalette[(t.tint * palmPalette.length) | 0]).convertSRGBToLinear(),
    });
  }

  return {
    treeCount: totalTrees,
    cypressCount: cypresses.length,
    pineCount: pines.length,
    oliveCount: olives.length,
    palmCount: palms.length,
  };
}

/**
 * Riviera warm-white streetlamps along primary/secondary/tertiary roads & coastal boulevards,
 * plus uNight-driven additive bokeh glow points across Monaco & Beausoleil amphitheater hills.
 */
function buildMonacoNightLights(sceneryGroup, track, map, ctx, standLayout) {
  const bldgPolys = [];
  for (const b of map.buildings || []) {
    const p = toPairs(b.p);
    if (p.length >= 3) bldgPolys.push({ p });
  }
  if (map.pitBuilding?.p?.length >= 3) bldgPolys.push({ p: map.pitBuilding.p });
  for (const s of standLayout || []) {
    if (s.polygon?.length >= 3) bldgPolys.push({ p: s.polygon });
  }
  const bldgIndex = polygonIndex(bldgPolys);

  const lampSpots = [];
  const CELL = 24;
  const placed = new Set();
  const tryCell = (x, n) => {
    const key = `${Math.floor(x / CELL)}|${Math.floor(n / CELL)}`;
    if (placed.has(key)) return false;
    placed.add(key);
    return true;
  };

  for (const road of map.roads || []) {
    if (!['primary', 'secondary', 'tertiary', 'pedestrian'].includes(road.kind)) continue;
    if (!road.p || road.p.length < 2) continue;
    const samples = sampleLine(road.p, 32);
    const hw = (road.w || 6.5) * 0.5;
    for (let i = 1; i < samples.length - 1; i++) {
      const p = samples[i];
      const prev = samples[i - 1];
      const next = samples[i + 1];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;
      const side = i % 2 === 0 ? 1 : -1;
      const off = hw + 1.0;
      const wx = p.x + nx * side * off;
      const wz = p.z + nz * side * off;
      const wn = -wz;
      if (wx < -1180 || wx > 1180 || wn < -1050 || wn > 1180) continue;

      const gy = ctx.groundAt(wx, wz);
      if (gy < 1.0) continue;
      if (ctx.isWaterPt(wx, wn)) continue;

      const th = ctx.trackIndex(wx, wz);
      const dTrack = th ? th.d : track.distTo(wx, wz, 4);
      const inTun = th ? ctx.isTrackIdxInTunnel(th.i) : false;
      if (Math.hypot(wx - ctx.pn[0], wn - ctx.pn[1]) < 20 || Math.hypot(wx - ctx.ps[0], wn - ctx.ps[1]) < 20) continue;
      if (inTun) {
        if (dTrack < 11 && (!th || gy < th.height + 9.0)) continue;
      } else if (dTrack < 10.5) {
        continue;
      }

      const ph = ctx.pitIndex(wx, wz);
      if (ph && ph.d < 10.0) continue;
      if (bldgIndex(wx, wn) || bldgIndex(wx + 1.5, wn) || bldgIndex(wx - 1.5, wn) || bldgIndex(wx, wn + 1.5) || bldgIndex(wx, wn - 1.5)) {
        continue;
      }
      if (ctx.standZones.some((sz) => contains(sz.poly, wx, wn) || distPointToPolyEdge(wx, wn, sz.poly) < 3.5)) {
        continue;
      }
      if (!tryCell(wx, wn)) continue;

      lampSpots.push({ x: wx, y: gy, z: wz, yaw: Math.atan2(-nx * side, -nz * side) });
      if (lampSpots.length >= 420) break;
    }
    if (lampSpots.length >= 420) break;
  }

  const glowPos = [];
  const glowCols = [];
  const glowSizes = [];
  const cTmp = new THREE.Color();

  if (lampSpots.length > 0) {
    const poleH = 6.2;
    const poleGeo = safeMerge([
      new THREE.CylinderGeometry(0.08, 0.13, poleH, 6).translate(0, poleH * 0.5, 0),
      new THREE.BoxGeometry(0.1, 0.1, 0.75).translate(0, poleH - 0.12, 0.35),
    ]);
    const poleMat = floodlit(std('#343a42', { metalness: 0.55, roughness: 0.45 }), 0.22);
    const globeMat = lampMat('#fff3d6', '#ffd27d', 3.4);

    addInstancedLayer(sceneryGroup, {
      name: 'monaco-streetlamp-poles',
      geometry: poleGeo,
      material: poleMat,
      items: lampSpots,
      setMatrix: (lp, dummy) => {
        dummy.position.set(lp.x, lp.y - 0.15, lp.z);
        dummy.rotation.set(0, lp.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
      },
    });
    addInstancedLayer(sceneryGroup, {
      name: 'monaco-streetlamp-globes',
      geometry: new THREE.SphereGeometry(0.3, 7, 5),
      material: globeMat,
      items: lampSpots,
      setMatrix: (lp, dummy) => {
        const gx = lp.x + Math.sin(lp.yaw) * 0.7;
        const gz = lp.z + Math.cos(lp.yaw) * 0.7;
        const gy = lp.y + poleH - 0.2;
        dummy.position.set(gx, gy, gz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        glowPos.push(gx, gy, gz);
        cTmp.set('#ffd98f');
        glowCols.push(cTmp.r, cTmp.g, cTmp.b);
        glowSizes.push(13.5);
      },
    });
  }

  // Hillside street & coastal terrace warm twinkle accents tracing Monaco's mountain amphitheater
  const r = rng(202609);
  for (const road of map.roads || []) {
    if (glowSizes.length >= 960) break;
    if (!['residential', 'tertiary', 'secondary', 'steps', 'pedestrian'].includes(road.kind)) continue;
    if (!road.p?.length) continue;
    if (r() > 0.38) continue;
    const pt = road.p[Math.floor(road.p.length * 0.5)];
    const [cx, cn] = pt;
    if (cx < -1180 || cx > 1180 || cn < -1050 || cn > 1180) continue;
    if (ctx.isWaterPt(cx, cn)) continue;
    const th = ctx.trackIndex(cx, -cn);
    if (th && th.d < 14 && !ctx.isTrackIdxInTunnel(th.i)) continue;
    const gy = ctx.groundAt(cx, -cn);
    if (gy < 1.5) continue;
    if (bldgIndex(cx, cn)) continue;
    glowPos.push(cx, gy + 4.2 + r() * 2.4, -cn);
    cTmp.set(r() < 0.72 ? '#ffc875' : '#ffe6b5');
    glowCols.push(cTmp.r, cTmp.g, cTmp.b);
    glowSizes.push(gy > 45 ? 14.5 : 11.5);
  }

  buildNightGlowPoints(sceneryGroup, {
    name: 'monaco-night-glow-points',
    positions: glowPos,
    colors: glowCols,
    sizes: glowSizes,
  });

  return { lampCount: lampSpots.length, glowPointCount: glowSizes.length };
}

export function buildScenery(scene, track, map, groundAt, opts = {}) {
  const getGround = typeof groundAt === 'function' ? groundAt : defaultGroundAt;
  const standLayout = Array.isArray(opts.standLayout) ? opts.standLayout : defaultStandLayout;

  const sceneryGroup = new THREE.Group();
  sceneryGroup.name = 'monaco-scenery';
  scene.add(sceneryGroup);

  const ctx = createSpatialContext(track, map, getGround, standLayout);
  const { camBuildings, buildingCount, skipped } = buildMonacoBuildings(sceneryGroup, track, map, ctx);
  const treeStats = buildMediterraneanTrees(sceneryGroup, track, map, ctx, standLayout, camBuildings);
  const lightStats = buildMonacoNightLights(sceneryGroup, track, map, ctx, standLayout);

  let drawCalls = 0;
  sceneryGroup.traverse((obj) => {
    if (obj.isMesh || obj.isPoints) drawCalls++;
  });

  return {
    camBuildings,
    buildingCount,
    treeCount: treeStats.treeCount,
    stats: {
      drawCalls,
      skipped,
      ...treeStats,
      ...lightStats,
    },
  };
}
