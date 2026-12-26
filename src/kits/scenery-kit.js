import * as THREE from 'three';
import clipping from 'polygon-clipping';
import { asGround } from '../engine/osm.js';
import { bounds, contains } from './circuit-kit.js';
import {
  cleanPoly,
  distToSegSq2D,
  ensureCCW,
  ensureCW,
  polyCentroid,
  safeMerge,
  scaleBoxUVs,
  signedArea,
} from './geo-kit.js';
import { canvasTex, floodlit, night, nightEmissives, rng } from '../engine/util.js';

/** Check whether a 2D [x, n] ring has at least 3 points and non-degenerate area. */
export function validRing(ring, minArea = 0.5) {
  return Array.isArray(ring) && ring.length >= 3 && Math.abs(signedArea(ring)) > minArea;
}

const asMultiPoly = (p) => (typeof p?.[0]?.[0]?.[0] === 'number' ? [p] : p);

/** Chunked polygon-clipping union that skips degenerate OSM slivers on failure. */
export function safeUnion(polys, chunkSize = 24) {
  const clean = (polys || [])
    .filter((p) => Array.isArray(p) && p.length)
    .map(asMultiPoly)
    .filter((m) => Array.isArray(m[0]) && validRing(m[0][0]));
  if (!clean.length) return [];
  if (clean.length === 1) return clean[0];
  let acc = clean[0];
  for (let i = 1; i < clean.length; i += chunkSize) {
    const slice = clean.slice(i, i + chunkSize);
    try {
      acc = clipping.union(acc, ...slice);
    } catch {
      for (const p of slice) {
        try {
          acc = clipping.union(acc, p);
        } catch {
          // Skip degenerate self-intersecting OSM sliver
        }
      }
    }
  }
  return acc;
}

/** Robust polygon-clipping difference with per-clip fallback. */
export function safeDiff(subject, clips) {
  const validClips = (clips || []).filter((c) => Array.isArray(c) && c.length);
  if (!subject?.length || !validClips.length) return subject || [];
  try {
    return clipping.difference(subject, ...validClips);
  } catch {
    let cur = subject;
    for (const c of validClips) {
      try {
        cur = clipping.difference(cur, c);
      } catch {
        // Skip problematic clip sliver
      }
    }
    return cur;
  }
}

/** Convert polygon-clipping multi-polygon [outline, ...holes] arrays into THREE.Shapes. */
export function shapesFromPolys(polygons, { normalizeWinding = false } = {}) {
  const toVecs = (ring) => ring.map(([x, n]) => new THREE.Vector2(x, n));
  const out = [];
  for (const [outline, ...holes] of polygons) {
    if (normalizeWinding && !validRing(outline)) continue;
    const outer = normalizeWinding ? ensureCCW(outline) : outline;
    const shape = new THREE.Shape(toVecs(outer));
    const validHoles = normalizeWinding ? holes.filter((h) => validRing(h)).map(ensureCW) : holes;
    shape.holes = validHoles.map((h) => new THREE.Path(toVecs(h)));
    out.push(shape);
  }
  return out;
}

/** Create a flat ground-layer mesh from 2D polygons with optional winding cleanup. */
export function flatPolys(parent, polys, y, material, order, name, { curveSegments = 2, normalizeWinding = false } = {}) {
  if (!polys?.length) return null;
  const s = shapesFromPolys(polys, { normalizeWinding });
  if (!s.length) return null;
  const geo = new THREE.ShapeGeometry(s, curveSegments).rotateX(-Math.PI / 2).translate(0, y, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  parent.add(asGround(mesh, order));
  return mesh;
}

/** Build a closed [x, n] polygon ring around a path ribbon between indices [from..to]. */
export function ribbonOutline(path, half, from = 0, to = path.N - 1) {
  const side = (signVal) => path.pts.slice(from, to + 1).map((p, j) => {
    const q = p.clone().addScaledVector(path.nor[from + j], half * signVal);
    return [Math.round(q.x * 1000) / 1000, Math.round(-q.z * 1000) / 1000];
  });
  return [...side(1), ...side(-1).reverse()];
}

/** Build a 2D spatial hash grid over [ax, az, bx, bz, pad] line segments. */
export function createSegmentGrid(segs, cellSize = 32) {
  const grid = new Map();
  const key = (ix, iz) => `${ix}|${iz}`;
  for (const seg of segs) {
    const pad = seg[4];
    const x0 = Math.floor((Math.min(seg[0], seg[2]) - pad) / cellSize);
    const x1 = Math.floor((Math.max(seg[0], seg[2]) + pad) / cellSize);
    const z0 = Math.floor((Math.min(seg[1], seg[3]) - pad) / cellSize);
    const z1 = Math.floor((Math.max(seg[1], seg[3]) + pad) / cellSize);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(seg);
      }
    }
  }
  return {
    near(x, z, extraPad = 0) {
      const arr = grid.get(key(Math.floor(x / cellSize), Math.floor(z / cellSize)));
      if (!arr) return false;
      for (const seg of arr) {
        const thresh = Math.max(0.5, seg[4] + extraPad);
        if (distToSegSq2D(x, z, seg[0], seg[1], seg[2], seg[3]) < thresh * thresh) return true;
      }
      return false;
    },
  };
}

/** 2D point spacing grid to enforce minimum distance between placed trees/props. */
export function createPointSpacingGrid(cellSize = 5.0) {
  const grid = new Map();
  return {
    hasNeighbor(x, n, minDist = cellSize) {
      const gx = Math.floor(x / cellSize);
      const gn = Math.floor(n / cellSize);
      const min2 = minDist * minDist;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dn = -1; dn <= 1; dn++) {
          const list = grid.get(`${gx + dx}|${gn + dn}`);
          if (list && list.some(([ox, on]) => (ox - x) ** 2 + (on - n) ** 2 < min2)) return true;
        }
      }
      return false;
    },
    mark(x, n) {
      const k = `${Math.floor(x / cellSize)}|${Math.floor(n / cellSize)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([x, n]);
    },
  };
}

/** Build grandstand sightline exclusion boxes pointing from each stand toward its track target. */
export function createSightlineZones(standLayout, {
  sidePad = 6.0,
  backPad = 5.0,
  frontMin = 22,
  frontMax = 44,
  frontPad = 10,
  filter = null,
} = {}) {
  const zones = [];
  for (const s of standLayout || []) {
    if (filter && !filter(s)) continue;
    if (!s.polygon?.length || !s.target) continue;
    const poly = cleanPoly(s.polygon, 1);
    if (!poly) continue;
    const [cx, cn] = polyCentroid(poly);
    const dx = s.target[0] - cx;
    const dn = s.target[1] - cn;
    const len = Math.hypot(dx, dn) || 1;
    const fwd = [dx / len, dn / len];
    const side = [-fwd[1], fwd[0]];
    const sVals = poly.map(([px, pn]) => (px - cx) * side[0] + (pn - cn) * side[1]);
    const fVals = poly.map(([px, pn]) => (px - cx) * fwd[0] + (pn - cn) * fwd[1]);
    const fMax = Math.max(...fVals);
    const targetFwd = (s.target[0] - cx) * fwd[0] + (s.target[1] - cn) * fwd[1];
    const frontClear = Math.max(frontMin, Math.min(frontMax, targetFwd - fMax + frontPad));
    zones.push({
      poly,
      cx,
      cn,
      fwd,
      side,
      sMin: Math.min(...sVals) - sidePad,
      sMax: Math.max(...sVals) + sidePad,
      fMin: Math.min(...fVals) - backPad,
      fMax: fMax + frontClear,
    });
  }
  return zones;
}

/** Test whether point (x, n) falls inside any stand sightline zone or within edgePad of its polygon. */
export function inSightlineZone(zones, x, n, edgePad = 4.5, edgeDistFn = null) {
  for (const sz of zones) {
    if (contains(sz.poly, x, n)) return true;
    if (edgeDistFn && edgeDistFn(x, n, sz.poly) < edgePad) return true;
    const rx = x - sz.cx;
    const rn = n - sz.cn;
    const sProj = rx * sz.side[0] + rn * sz.side[1];
    const fProj = rx * sz.fwd[0] + rn * sz.fwd[1];
    if (sProj >= sz.sMin && sProj <= sz.sMax && fProj >= sz.fMin && fProj <= sz.fMax) return true;
  }
  return false;
}

/** OBB-aligned pitched gable roof with closed gables, eaves fascia, ridge cap, optional bargeboards, chimney & dormer. */
export function addOBBGableRoof(batch, mats, obb, roofY, ridgeH, opts = {}) {
  const roofMat = mats.roof;
  const trimMat = mats.trim;
  const gableMat = mats.gable ?? trimMat;
  const chimneyMat = mats.chimney ?? trimMat;
  const chimneyCapMat = mats.chimneyCap ?? roofMat;

  const {
    overhang = 0.85,
    gableUvDiv = 4.0,
    bargeboards = false,
    chimney = false,
    chimneyMinLen = 6,
    chimneyMinSpan = 5,
    chimneySize = 0.66,
    chimneyCapSize = 0.84,
    chimneyHeightScale = 0.5,
    chimneyHeightBase = 0.95,
    dormer = false,
    dormerSide = 1,
  } = opts;

  const len = obb.len + overhang;
  const span = obb.span + overhang;
  const half = span * 0.5;
  const slopeLen = Math.hypot(half, ridgeH);
  const slopeAng = Math.atan2(ridgeH, half);
  const yaw = Math.atan2(obb.un, obb.ux);
  const mBase = new THREE.Matrix4()
    .makeTranslation(obb.cx, roofY, -obb.cn)
    .multiply(new THREE.Matrix4().makeRotationY(yaw));

  for (const side of [-1, 1]) {
    const plane = scaleBoxUVs(new THREE.BoxGeometry(len, 0.16, slopeLen), len / 2.6, slopeLen / 2.6);
    const m = mBase.clone()
      .multiply(new THREE.Matrix4().makeTranslation(0, ridgeH * 0.5, -side * half * 0.5))
      .multiply(new THREE.Matrix4().makeRotationX(side * slopeAng));
    batch.add(roofMat, plane.applyMatrix4(m));

    const fascia = new THREE.BoxGeometry(len + 0.06, 0.22, bargeboards ? 0.12 : 0.14)
      .translate(0, -0.05, -side * (half - 0.04));
    batch.add(trimMat, fascia.applyMatrix4(mBase));
  }

  batch.add(trimMat, new THREE.BoxGeometry(len + (bargeboards ? 0.12 : 0.1), bargeboards ? 0.22 : 0.2, bargeboards ? 0.34 : 0.3)
    .translate(0, ridgeH + 0.06, 0)
    .applyMatrix4(mBase));

  const xh = obb.len * 0.5;
  const zh = obb.span * 0.5;
  const gPos = [
    xh, -0.05, zh,
    xh, -0.05, -zh,
    xh, ridgeH + 0.02, 0,
    -xh, -0.05, -zh,
    -xh, -0.05, zh,
    -xh, ridgeH + 0.02, 0,
  ];
  const gUvs = [
    0, 0, zh / gableUvDiv, 0, zh / (gableUvDiv * 2), (ridgeH + 0.07) / 6,
    0, 0, zh / gableUvDiv, 0, zh / (gableUvDiv * 2), (ridgeH + 0.07) / 6,
  ];
  const gableGeo = new THREE.BufferGeometry();
  gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  gableGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUvs, 2));
  gableGeo.computeVertexNormals();
  batch.add(gableMat, gableGeo.applyMatrix4(mBase));

  if (bargeboards) {
    const rakeLen = Math.hypot(zh + 0.45, ridgeH);
    const rakeAng = Math.atan2(ridgeH, zh + 0.45);
    for (const xSide of [-1, 1]) {
      for (const zSide of [-1, 1]) {
        const barge = new THREE.BoxGeometry(0.18, 0.22, rakeLen);
        const bm = mBase.clone()
          .multiply(new THREE.Matrix4().makeTranslation(xSide * (len * 0.5 - 0.08), ridgeH * 0.5, -zSide * (half * 0.5)))
          .multiply(new THREE.Matrix4().makeRotationX(zSide * rakeAng));
        batch.add(trimMat, barge.applyMatrix4(bm));
      }
    }
  }

  if (chimney && obb.len >= chimneyMinLen && obb.span >= chimneyMinSpan) {
    const chH = ridgeH * chimneyHeightScale + chimneyHeightBase;
    const chX = obb.len * 0.22;
    const chZ = -obb.span * 0.16;
    batch.add(chimneyMat, new THREE.BoxGeometry(chimneySize, chH, chimneySize)
      .translate(chX, ridgeH * 0.42 + chH * 0.5, chZ)
      .applyMatrix4(mBase));
    batch.add(chimneyCapMat, new THREE.BoxGeometry(chimneyCapSize, 0.14, chimneyCapSize)
      .translate(chX, ridgeH * 0.42 + chH + 0.06, chZ)
      .applyMatrix4(mBase));
  }

  if (dormer && obb.len >= 9.5 && obb.span >= 6.2) {
    const dOffZ = dormerSide * (half * 0.46);
    const dY = ridgeH * 0.44;
    batch.add(gableMat, new THREE.BoxGeometry(2.1, 1.25, 1.85)
      .translate(0, dY + 0.48, dOffZ)
      .applyMatrix4(mBase));
    batch.add(roofMat, scaleBoxUVs(new THREE.BoxGeometry(2.45, 0.16, 2.25), 1, 1)
      .translate(0, dY + 1.15, dOffZ)
      .applyMatrix4(mBase));
  }
}

/** Footprint-matched sloped hipped roof with overhanging eave fascia and optional chimney. */
export function addFootprintHippedRoof(batch, mats, poly, roofY, ridgeH, opts = {}) {
  const roofMat = mats.roof;
  const trimMat = mats.trim;
  const chimneyMat = mats.chimney ?? trimMat;
  const chimneyCapMat = mats.chimneyCap ?? roofMat;

  const {
    normalizeWinding = false,
    eaveOut = 0.48,
    insetMax = 3.2,
    insetFrac = 0.26,
    minTopFrac = 0.24,
    trimDrop = 0.25,
    chimney = false,
    chimneyHeight = 1.25,
    chimneyOffX = 0.7,
    chimneyOffN = 0.5,
  } = opts;

  const ring = normalizeWinding ? ensureCCW(poly) : poly;
  const n = ring.length;
  const [cx, cn] = polyCentroid(ring);
  const [x0, n0, x1, n1] = bounds(ring);
  const inset = Math.min(insetMax, Math.min(x1 - x0, n1 - n0) * insetFrac);

  const eavePts = ring.map(([x, nn]) => {
    const d = Math.hypot(x - cx, nn - cn) || 1;
    return [x + ((x - cx) / d) * eaveOut, nn + ((nn - cn) / d) * eaveOut];
  });
  const topPts = ring.map(([x, nn]) => {
    const d = Math.hypot(x - cx, nn - cn) || 1;
    const f = Math.max(minTopFrac, 1 - inset / d);
    return [cx + (x - cx) * f, cn + (nn - cn) * f];
  });

  const pos = [];
  const uvs = [];
  const idx = [];
  const trimPos = [];
  const trimUvs = [];
  const trimIdx = [];

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [ax, an] = eavePts[i];
    const [bx, bn] = eavePts[j];
    const [cxT, cnT] = topPts[j];
    const [dxT, dnT] = topPts[i];
    const edgeLen = Math.hypot(bx - ax, bn - an);
    const slopeLen = Math.hypot((cxT + dxT - ax - bx) * 0.5, (cnT + dnT - an - bn) * 0.5, ridgeH);
    const base = pos.length / 3;
    pos.push(
      ax, roofY - 0.08, -an,
      bx, roofY - 0.08, -bn,
      cxT, roofY + ridgeH, -cnT,
      dxT, roofY + ridgeH, -dnT,
    );
    uvs.push(0, 0, edgeLen / 2.6, 0, edgeLen / 2.6, slopeLen / 2.6, 0, slopeLen / 2.6);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);

    const tBase = trimPos.length / 3;
    trimPos.push(
      ax, roofY - trimDrop, -an,
      bx, roofY - trimDrop, -bn,
      bx, roofY - 0.04, -bn,
      ax, roofY - 0.04, -an,
    );
    trimUvs.push(0, 0, edgeLen / 2, 0, edgeLen / 2, 1, 0, 1);
    trimIdx.push(tBase, tBase + 1, tBase + 2, tBase, tBase + 2, tBase + 3);
  }

  const contour = topPts.map(([x, nn]) => new THREE.Vector2(x, nn));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  if (tris.length) {
    const topBase = pos.length / 3;
    for (const [x, nn] of topPts) {
      pos.push(x, roofY + ridgeH, -nn);
      uvs.push(x / 2.6, nn / 2.6);
    }
    for (const [a, b, c] of tris) idx.push(topBase + a, topBase + b, topBase + c);
  }

  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    batch.add(roofMat, g);
  }
  if (trimIdx.length) {
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(trimPos, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(trimUvs, 2));
    tg.setIndex(trimIdx);
    tg.computeVertexNormals();
    batch.add(trimMat, tg);
  }

  if (chimney) {
    const chW = normalizeWinding ? 0.7 : 0.68;
    const capW = normalizeWinding ? 0.86 : 0.84;
    batch.add(chimneyMat, new THREE.BoxGeometry(chW, chimneyHeight, chW).translate(cx + chimneyOffX, roofY + ridgeH + chimneyHeight * 0.35, -cn + chimneyOffN));
    batch.add(chimneyCapMat, new THREE.BoxGeometry(capW, 0.14, capW).translate(cx + chimneyOffX, roofY + ridgeH + chimneyHeight * 0.85 + 0.06, -cn + chimneyOffN));
  }
}

/** Add a flat roof slab with coping parapet and optional rooftop penthouse. */
export function addFlatRoofCap(batch, mats, poly, roofY, opts = {}) {
  const { roof: roofMat, trim: trimMat } = mats;
  const {
    normalizeWinding = false,
    uvScale = 5.5,
    minEdge = 0.9,
    copingLenPad = 0.14,
    copingH = 0.32,
    copingW = 0.28,
    copingY = 0.12,
    addPenthouse = false,
    obb = null,
    area = 0,
  } = opts;

  const ring = normalizeWinding ? ensureCCW(poly) : poly;
  const contour = ring.map(([x, n]) => new THREE.Vector2(x, n));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  if (tris.length) {
    const pos = [];
    const uvs = [];
    const idx = [];
    for (const [x, n] of ring) {
      pos.push(x, roofY, -n);
      uvs.push(x / uvScale, n / uvScale);
    }
    for (const [a, b, c] of tris) idx.push(a, b, c);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    batch.add(roofMat, g);
  }

  for (let i = 0; i < ring.length; i++) {
    const [ax, an] = ring[i];
    const [bx, bn] = ring[(i + 1) % ring.length];
    const len = Math.hypot(bx - ax, bn - an);
    if (len < minEdge) continue;
    const yaw = Math.atan2(bn - an, bx - ax);
    const coping = new THREE.BoxGeometry(len + copingLenPad, copingH, copingW)
      .rotateY(yaw)
      .translate((ax + bx) * 0.5, roofY + copingY, -(an + bn) * 0.5);
    batch.add(trimMat, coping);
  }

  if (addPenthouse && obb && area >= 180 && obb.len >= 9 && obb.span >= 7) {
    const pw = Math.min(obb.len * 0.42, 8.5);
    const pd = Math.min(obb.span * 0.42, 6.2);
    const ph = 2.1;
    const yaw = Math.atan2(obb.un, obb.ux);
    const m = new THREE.Matrix4()
      .makeTranslation(obb.cx, roofY + ph * 0.5, -obb.cn)
      .multiply(new THREE.Matrix4().makeRotationY(yaw));
    batch.add(trimMat, new THREE.BoxGeometry(pw, ph, pd).applyMatrix4(m));
    batch.add(roofMat, scaleBoxUVs(new THREE.BoxGeometry(pw + 0.35, 0.18, pd + 0.35), 1, 1)
      .translate(0, ph * 0.5 + 0.08, 0)
      .applyMatrix4(m));
  }
}

/** Add an illuminated horizontal perimeter marquee/crown band around a polygon footprint. */
export function addPerimeterBand(list, poly, yCenter, bandH, thick) {
  const ccw = signedArea(poly) >= 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dn = b[1] - a[1];
    const len = Math.hypot(dx, dn);
    if (len < 3.5) continue;
    const outX = ccw ? dn / len : -dn / len;
    const outN = ccw ? -dx / len : dx / len;
    const mx = (a[0] + b[0]) * 0.5 + outX * 0.25;
    const mz = -((a[1] + b[1]) * 0.5 + outN * 0.25);
    const box = new THREE.BoxGeometry(len, bandH, thick);
    box.rotateY(Math.atan2(dn, dx));
    box.translate(mx, yCenter, mz);
    list.push(box);
  }
}

/** Create a MeshStandardMaterial backed by paired day/emissive canvas textures registered in nightEmissives. */
export function createLitCanvasMaterial({
  width = 512,
  height = 512,
  drawDay,
  drawLit,
  roughness = 0.84,
  metalness = 0,
  flood = 0.18,
  maxEmissive = 1.38,
  repeat = [1, 1],
}) {
  const mapTex = canvasTex(width, height, drawDay, repeat);
  const litTex = canvasTex(width, height, drawLit, repeat);
  const mat = floodlit(new THREE.MeshStandardMaterial({
    map: mapTex,
    emissive: '#ffffff',
    emissiveMap: litTex,
    emissiveIntensity: 0,
    roughness,
    metalness,
  }), flood);
  nightEmissives.push({ m: mat, max: maxEmissive });
  return mat;
}

/** Procedural tiled-clay or standing-seam roof material. */
export function makeTileRoofMat({
  baseHex,
  darkHex,
  lightHex,
  mode = 'clay',
  seed = 101,
  alpha = 0.32,
  pDark = 0.35,
  pBase = 0.70,
  roughness,
  metalness,
  flood = 0.18,
}) {
  const tex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = baseHex;
    c.fillRect(0, 0, w, h);
    const r = rng(seed);
    if (mode === 'seam') {
      const cols = 12;
      const cw = w / cols;
      for (let i = 0; i < cols; i++) {
        c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
        c.fillRect(i * cw, 0, cw, h);
        c.fillStyle = darkHex;
        c.fillRect(i * cw, 0, 2, h);
        c.fillStyle = lightHex;
        c.fillRect(i * cw + 2, 0, 1, h);
      }
    } else {
      const rows = 14;
      const cols = 12;
      const rh = h / rows;
      const cw = w / cols;
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * (cw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const x = col * cw + off;
          const y = row * rh;
          c.fillStyle = r() < pDark ? darkHex : r() < pBase ? baseHex : lightHex;
          c.globalAlpha = alpha;
          c.fillRect(x + 1, y + 1, cw - 2, rh - 2);
          c.globalAlpha = 1;
          c.fillStyle = 'rgba(0,0,0,0.22)';
          c.fillRect(x, y + rh - 2, cw, 2);
          c.fillStyle = 'rgba(0,0,0,0.12)';
          c.fillRect(x, y, 1.5, rh);
        }
      }
    }
  }, [1, 1]);
  return floodlit(new THREE.MeshStandardMaterial({
    map: tex,
    roughness: roughness ?? (mode === 'seam' ? 0.74 : 0.83),
    metalness: metalness ?? (mode === 'seam' ? 0.14 : 0.02),
  }), flood);
}

/** Procedural flat membrane/gravel roof material with expansion joint grid. */
export function makeFlatRoofMat({ color = '#c1bab0', seed = 202607, roughness = 0.88, flood = 0.16 } = {}) {
  const tex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.05)';
      c.fillRect(r() * w, r() * h, 3, 3);
    }
    c.strokeStyle = 'rgba(80,76,70,0.16)';
    c.lineWidth = 1;
    for (let k = 0; k <= w; k += 32) {
      c.beginPath();
      c.moveTo(k, 0);
      c.lineTo(k, h);
      c.moveTo(0, k);
      c.lineTo(w, k);
      c.stroke();
    }
  }, [1, 1]);
  return floodlit(new THREE.MeshStandardMaterial({ map: tex, roughness }), flood);
}

/** Simple 4x8 window-grid building material with random night window illumination. */
export function makeGridWindowMat(wallColor, glassColor, litColors, repeatW, repeatH, opts = {}) {
  return createLitCanvasMaterial({
    width: 128,
    height: 256,
    repeat: [1 / repeatW, 1 / repeatH],
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.25,
    flood: opts.glow ?? 0.14,
    maxEmissive: opts.maxEmissive ?? 1.05,
    drawDay: (c, w, h) => {
      c.fillStyle = wallColor;
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 8; j++) {
        for (let i = 0; i < 4; i++) {
          c.fillStyle = glassColor;
          c.fillRect(i * 32 + 4, j * 32 + 7, 24, 18);
        }
      }
    },
    drawLit: (c, w, h) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);
      const r = rng(opts.seed || 771);
      for (let j = 0; j < 8; j++) {
        const rowOn = opts.rowProb === undefined || r() < opts.rowProb;
        for (let i = 0; i < 4; i++) {
          if (!rowOn || r() > (opts.litProb ?? 0.42)) continue;
          c.fillStyle = litColors[Math.floor(r() * litColors.length)];
          c.fillRect(i * 32 + 4, j * 32 + 7, 24, 18);
        }
      }
    },
  });
}

/** Populate an InstancedMesh layer with per-instance transforms and optional sRGB-to-linear colors. */
export function addInstancedLayer(parent, {
  name = '',
  geometry,
  material,
  items,
  setMatrix,
  setColor = null,
  castShadow = false,
  receiveShadow = false,
}) {
  if (!items?.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  if (name) mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    setMatrix(items[i], dummy, i);
    mesh.setMatrixAt(i, dummy.matrix);
    if (setColor) {
      setColor(items[i], cTmp, i);
      mesh.setColorAt(i, cTmp);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (setColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);
  return mesh;
}

/** Curved date-palm trunk geometry of unit height. */
export function buildCurvedPalmTrunkGeo(segs = 6, rBottom = 0.28, rTop = 0.14, bend = 0.85) {
  const parts = [];
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs;
    const t1 = (s + 1) / segs;
    const r0 = THREE.MathUtils.lerp(rBottom, rTop, t0);
    const r1 = THREE.MathUtils.lerp(rBottom, rTop, t1);
    const x0 = Math.pow(t0, 1.8) * bend;
    const x1 = Math.pow(t1, 1.8) * bend;
    const segLen = Math.hypot(x1 - x0, t1 - t0);
    const cyl = new THREE.CylinderGeometry(r1, r0, segLen * 1.08, 6);
    cyl.rotateZ(-Math.atan2(x1 - x0, t1 - t0));
    cyl.translate((x0 + x1) * 0.5, (t0 + t1) * 0.5, 0);
    parts.push(cyl);
  }
  return safeMerge(parts);
}

/** Radiating palm frond crown geometry ('date' for Mediterranean date palm, 'fan' for Vegas Strip palm). */
export function buildPalmCrownGeo(style = 'date') {
  const fronds = [];
  if (style === 'fan') {
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const f = new THREE.ConeGeometry(0.85, 2.6, 4);
      f.rotateZ(Math.PI * 0.42);
      f.rotateY(a);
      f.translate(Math.cos(a) * 1.1, 0, -Math.sin(a) * 1.1);
      fronds.push(f);
    }
    return safeMerge(fronds);
  }
  const count = 10;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + (k % 2) * 0.12;
    const tilt = k % 2 === 0 ? 0.92 : 0.68;
    const len = k % 2 === 0 ? 2.9 : 2.4;
    const f = new THREE.ConeGeometry(0.58, len, 4);
    f.scale(0.42, 1.0, 1.15);
    f.translate(0, len * 0.42, 0);
    f.rotateZ(-tilt);
    f.rotateY(a);
    fronds.push(f);
  }
  fronds.push(new THREE.DodecahedronGeometry(0.45, 0).translate(0, 0.25, 0));
  return safeMerge(fronds);
}

/** Radial soft glow sprite texture for night streetlamps and stadium floodlights. */
export function makeRadialGlowTexture(size = 64) {
  const half = size * 0.5;
  return canvasTex(size, size, (c) => {
    const grd = c.createRadialGradient(half, half, 0, half, half, half);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.14, 'rgba(255,244,214,0.46)');
    grd.addColorStop(0.42, 'rgba(255,240,200,0.06)');
    grd.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = grd;
    c.fillRect(0, 0, size, size);
  });
}

/** Additive night-only shader point glow layer (scaled by uNight and perspective distance). */
export function buildNightGlowPoints(parent, { name, positions, colors, sizes, nightUniform = night }) {
  if (!positions?.length) return null;
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  gg.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  gg.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uNight: nightUniform },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uNight;
      varying vec3 vCol;
      void main() {
        vCol = aColor;
        if (uNight <= 0.005) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (520.0 / max(24.0, -mv.z)), 2.0, 38.0);
      }
    `,
    fragmentShader: `
      uniform float uNight;
      varying vec3 vCol;
      void main() {
        if (uNight <= 0.005) discard;
        vec2 c = gl_PointCoord - vec2(0.5);
        float r2 = dot(c, c);
        if (r2 > 0.25) discard;
        float falloff = exp(-r2 * 18.0) * (1.0 - smoothstep(0.14, 0.25, r2));
        gl_FragColor = vec4(vCol * uNight * falloff * 0.82, falloff * uNight);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(gg, glowMat);
  if (name) points.name = name;
  points.frustumCulled = false;
  parent.add(points);
  return points;
}

/** Additive PointsMaterial sprite glow layer (for floodlight & streetlamp bloom). */
export function buildGlowSprites(parent, { positions, map, size, color }) {
  if (!positions?.length) return null;
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const points = new THREE.Points(gg, new THREE.PointsMaterial({
    map,
    size: size * 0.48,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    color,
    fog: false,
  }));
  parent.add(points);
  return points;
}
