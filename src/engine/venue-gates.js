import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, floodlit, lampMat, std, rng } from './util.js';
import { resolveCircuitGates } from './gates-data.js';
import { humanGeometries, HUMAN_SKIN_TONES, HUMAN_TOP_PALETTE } from './humans.js';

/** Normalize any geometry to non-indexed with strictly identical attributes: position, normal, uv. */
function normGeo(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

function safeMerge(list) {
  const normed = list.filter(Boolean).map(normGeo);
  if (!normed.length) return null;
  const merged = mergeGeometries(normed, false);
  normed.forEach((g) => g.dispose());
  list.forEach((g) => g?.dispose());
  return merged;
}

function makeGateHeaderTex(titleZh, titleEn, isVip = false, isMain = false) {
  const accent = isVip ? '#c99b3b' : (isMain ? '#e10600' : '#d21b22');
  const subtitle = (titleEn || titleZh || 'GATE').toUpperCase().slice(0, 28);
  const label = (titleZh || titleEn || '检票口').slice(0, 18);
  return canvasTex(1024, 180, (ctx, w, h) => {
    ctx.fillStyle = '#14171d';
    ctx.fillRect(0, 0, w, h);

    // Top accent bar & diagonal F1-style slash
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 15);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(130, h);
    ctx.lineTo(170, 15);
    ctx.lineTo(0, 15);
    ctx.closePath();
    ctx.fill();

    // Small badge text inside red/gold tab
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isVip ? 'VIP' : 'F1', 72, h * 0.44);
    ctx.font = '700 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(isVip ? 'PADDOCK' : 'ENTRY', 72, h * 0.70);

    // Main title (EN uppercase crisp header + ZH subline)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 48px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(subtitle, 202, h * 0.40, w - 232);

    ctx.fillStyle = '#cfd6e2';
    ctx.font = '600 30px "Microsoft YaHei", "Segoe UI", sans-serif';
    ctx.fillText(label, 202, h * 0.74, w - 232);

    // Subtle right border chevron
    ctx.fillStyle = accent;
    ctx.fillRect(w - 14, 15, 14, h - 15);
  });
}

function makeTotemTex(gate, standCodes) {
  const accent = gate.type === 'vip' ? '#c99b3b' : '#e10600';
  return canvasTex(256, 640, (ctx, w, h) => {
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 26);
    ctx.fillRect(0, h - 20, w, 20);

    ctx.fillStyle = '#f5f7fb';
    ctx.font = '800 28px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gate.type === 'vip' ? 'VIP ENTRY' : 'WAYFINDING', w / 2, 74);

    ctx.fillStyle = '#9aa6b8';
    ctx.font = '600 22px "Microsoft YaHei", sans-serif';
    ctx.fillText(gate.type === 'vip' ? '贵宾通道导向' : '看台入场导向', w / 2, 114);

    ctx.fillStyle = '#2d3442';
    ctx.fillRect(26, 146, w - 52, 2);

    const list = standCodes.length ? standCodes.slice(0, 6) : ['ALL'];
    let y = 205;
    for (const code of list) {
      ctx.fillStyle = accent;
      ctx.fillRect(36, y - 24, 58, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px "Segoe UI", sans-serif';
      ctx.fillText(code, 65, y + 1);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#e6ecf5';
      ctx.font = '600 22px "Microsoft YaHei", sans-serif';
      ctx.fillText(`↑  ${code} 区`, 112, y + 1);
      ctx.textAlign = 'center';
      y += 68;
    }
  });
}

function makeMetroSignTex() {
  return canvasTex(1024, 180, (ctx, w, h) => {
    // Shanghai Metro Line 11 signature dark burgundy-red (#8b1d2e)
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8b1d2e';
    ctx.fillRect(0, 0, w, 20);
    ctx.fillRect(0, h - 15, w, 15);

    // Line 11 red square badge
    ctx.fillStyle = '#8b1d2e';
    ctx.fillRect(34, 34, 114, 114);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 66px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('11', 91, 93);

    // Station names
    ctx.textAlign = 'left';
    ctx.fillStyle = '#15181f';
    ctx.font = '800 52px "Microsoft YaHei", "Segoe UI", sans-serif';
    ctx.fillText('上海赛车场站', 180, 74);

    ctx.fillStyle = '#4c5565';
    ctx.font = '700 30px "Segoe UI", Arial, sans-serif';
    ctx.fillText('SHANGHAI CIRCUIT STA. · LINE 11', 182, 128);
  });
}

function makeRouteChevronTex() {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Subtle translucent base glow strip
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0, 212, 255, 0.0)');
    grad.addColorStop(0.18, 'rgba(0, 212, 255, 0.25)');
    grad.addColorStop(0.5, 'rgba(0, 232, 255, 0.42)');
    grad.addColorStop(0.82, 'rgba(0, 212, 255, 0.25)');
    grad.addColorStop(1, 'rgba(0, 212, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp scrolling chevron arrows pointing along +U
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    for (let x = 24; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x - 16, 10);
      ctx.lineTo(x + 8, 10);
      ctx.lineTo(x + 28, h / 2);
      ctx.lineTo(x + 8, h - 10);
      ctx.lineTo(x - 16, h - 10);
      ctx.lineTo(x + 4, h / 2);
      ctx.closePath();
      ctx.fill();
    }
  }, [1, 1]);
}

/** Build a flat ground-hugging ribbon geometry along an array of Vector3 points. */
function buildRouteRibbonGeometry(points, width = 3.2, yOffset = 0.22) {
  const N = points.length;
  if (N < 2) return null;
  const pos = [];
  const nrm = [];
  const uvs = [];
  const idx = [];
  let accDist = 0;

  for (let i = 0; i < N; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(N - 1, i + 1)];
    if (i > 0) accDist += Math.hypot(p.x - prev.x, p.z - prev.z);

    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Perpendicular left vector
    const nx = tz;
    const nz = -tx;
    const hw = width * 0.5;

    pos.push(p.x + nx * hw, p.y + yOffset, p.z + nz * hw);
    pos.push(p.x - nx * hw, p.y + yOffset, p.z - nz * hw);
    nrm.push(0, 1, 0, 0, 1, 0);
    const u = accDist / 10;
    uvs.push(u, 0, u, 1);

    if (i > 0) {
      const q = i * 2;
      idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return { geometry: g, totalLength: accDist };
}

/** Compute nearest point on a road line array (skipping waterways/rails). */
function findNearestRoadPoint(x, n, roads) {
  if (!Array.isArray(roads) || !roads.length) return null;
  let bestD = Infinity;
  let bestPt = null;
  for (const r of roads) {
    if (!r?.p || r.p.length < 2) continue;
    const k = String(r.k || r.kind || '').toLowerCase();
    if (k === 'waterway' || k === 'river' || k === 'canal' || k === 'rail' || k === 'railway') continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i], b = r.p[i + 1];
      if (!a || !b) continue;
      const dx = b[0] - a[0], dn = b[1] - a[1], l2 = dx * dx + dn * dn || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (n - a[1]) * dn) / l2));
      const px = a[0] + dx * t, pn = a[1] + dn * t;
      const d = Math.hypot(x - px, n - pn);
      if (d < bestD) { bestD = d; bestPt = [px, pn]; }
    }
  }
  return bestPt ? { x: bestPt[0], n: bestPt[1], dist: bestD } : null;
}

function buildGateArchitecture(gate, materials, crowdTransforms, seed) {
  const grp = new THREE.Group();
  grp.name = `gate-${gate.id}`;
  grp.position.copy(gate.pos);
  grp.rotation.y = gate.yaw;

  const isMain = gate.type === 'main';
  const isVip = gate.type === 'vip';
  const isCompact = Boolean(gate.compact);
  const lanes = isCompact ? 3 : (isMain ? 6 : 4);
  const archwayW = isCompact ? 6.2 : (isMain ? 12.2 : 10.5);
  const archwayH = isCompact ? 4.6 : (isMain ? 6.8 : 6.4);
  const footDepth = isCompact ? 2.2 : 0.6;

  const steelParts = [];
  const darkParts = [];
  const canopyParts = [];

  // Grounded stone/asphalt plaza pad with skirt so gates never float on slopes
  const padW = isCompact ? archwayW + 2.4 : archwayW + 4.0;
  const padD = isCompact ? 7.0 : 12.0;
  const padH = isCompact ? 2.0 : 0.66;
  const padGeo = new THREE.BoxGeometry(padW, padH, padD);
  padGeo.translate(0, 0.06 - padH * 0.5, -1.6);
  darkParts.push(padGeo);

  // 1) F1 GP Welcome Archway (two columns + top truss beam)
  const colW = isCompact ? 0.48 : 0.72;
  const colD = isCompact ? 0.62 : 0.88;
  for (const s of [-1, 1]) {
    const col = new THREE.BoxGeometry(colW, archwayH + footDepth, colD);
    col.translate(s * (archwayW * 0.5 - colW * 0.5), (archwayH - footDepth) * 0.5, 0);
    steelParts.push(col);

    // Base concrete plinth extending underground
    const plinthH = footDepth + 0.7;
    const plinth = new THREE.BoxGeometry(colW + 0.42, plinthH, colD + 0.42);
    plinth.translate(s * (archwayW * 0.5 - colW * 0.5), 0.7 - plinthH * 0.5, 0);
    darkParts.push(plinth);
  }

  // Top fascia backing box
  const beamH = isCompact ? 1.15 : 1.65;
  const beam = new THREE.BoxGeometry(archwayW + 0.5, beamH, 1.05);
  beam.translate(0, archwayH - beamH * 0.5 + 0.25, 0);
  darkParts.push(beam);

  // Subtle decorative overhang cap
  const cap = new THREE.BoxGeometry(archwayW + 0.9, 0.18, 1.32);
  cap.translate(0, archwayH + 0.28, 0);
  steelParts.push(cap);

  // 2) Ticket Turnstiles & Security Check Canopy behind archway
  const canopyZ = isCompact ? -2.2 : -3.8;
  const canopyD = isCompact ? 2.8 : 4.6;
  const canopyW = Math.min(archwayW - 0.3, lanes * 1.65 + 1.4);
  const canopyH = isCompact ? 3.05 : 3.55;
  const canopy = new THREE.BoxGeometry(canopyW, 0.22, canopyD);
  canopy.translate(0, canopyH, canopyZ);
  canopyParts.push(canopy);

  // Canopy support columns
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.BoxGeometry(0.22, canopyH, 0.22);
      p.translate(sx * (canopyW * 0.5 - 0.3), canopyH * 0.5, canopyZ + sz * (canopyD * 0.5 - 0.35));
      steelParts.push(p);
    }
  }

  // Turnstile pedestals & queue stanchions
  const laneSpacing = (canopyW - 1.0) / lanes;
  const startX = -(lanes * laneSpacing) * 0.5;
  for (let i = 0; i <= lanes; i++) {
    const lx = startX + i * laneSpacing;
    const ped = new THREE.BoxGeometry(0.24, 1.05, isCompact ? 0.95 : 1.25);
    ped.translate(lx, 0.525, canopyZ);
    darkParts.push(ped);

    if (!isCompact) {
      // Queue stanchion posts leading out in front
      for (const qz of [-1.2, 0.7, 2.4]) {
        const post = new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6);
        post.translate(lx, 0.45, qz);
        steelParts.push(post);
      }
    }
  }

  const steelGeo = safeMerge(steelParts);
  const darkGeo = safeMerge(darkParts);
  const canopyGeo = safeMerge(canopyParts);
  if (steelGeo) grp.add(new THREE.Mesh(steelGeo, materials.steel));
  if (darkGeo) grp.add(new THREE.Mesh(darkGeo, materials.dark));
  if (canopyGeo) grp.add(new THREE.Mesh(canopyGeo, materials.canopy));

  // Header signboards (both front & rear faces)
  const signTex = makeGateHeaderTex(gate.name, gate.nameEn, isVip, isMain);
  const signMat = floodlit(new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.35,
    metalness: 0.15,
  }), 0.85);
  const signGeo = new THREE.PlaneGeometry(archwayW - 0.25, beamH - 0.12);
  const frontSign = new THREE.Mesh(signGeo, signMat);
  frontSign.position.set(0, archwayH - beamH * 0.5 + 0.25, 0.55);
  grp.add(frontSign);
  const backSign = new THREE.Mesh(signGeo, signMat);
  backSign.position.set(0, archwayH - beamH * 0.5 + 0.25, -0.55);
  backSign.rotation.y = Math.PI;
  grp.add(backSign);

  // Top LED accent strip glowing at night
  const ledGeo = new THREE.BoxGeometry(archwayW + 0.4, 0.14, 0.14);
  const ledColor = isVip ? 0xf2c94c : 0xff3b30;
  const ledMat = lampMat(ledColor, ledColor, 2.2);
  const ledFront = new THREE.Mesh(ledGeo, ledMat);
  ledFront.position.set(0, archwayH + 0.18, 0.62);
  grp.add(ledFront);
  const ledBack = new THREE.Mesh(ledGeo, ledMat);
  ledBack.position.set(0, archwayH + 0.18, -0.62);
  grp.add(ledBack);

  // Glowing green entry arrows over each turnstile lane
  const arrowGeo = new THREE.BoxGeometry(0.42, 0.24, 0.08);
  for (let i = 0; i < lanes; i++) {
    const lx = startX + (i + 0.5) * laneSpacing;
    const arrow = new THREE.Mesh(arrowGeo, materials.greenArrow);
    arrow.position.set(lx, canopyH - 0.24, canopyZ + canopyD * 0.5 - 0.06);
    grp.add(arrow);
  }

  // 3) Illuminated Wayfinding Sign Totem flanking the gate (omit on compact street checkpoints)
  if (!isCompact) {
    const totemX = archwayW * 0.5 + 1.85;
    const totemBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 3.05, 0.26), materials.dark);
    totemBase.position.set(totemX, 1.525, 0.4);
    grp.add(totemBase);
    const totemTex = makeTotemTex(gate, gate.stands || []);
    const totemMat = floodlit(new THREE.MeshStandardMaterial({
      map: totemTex,
      roughness: 0.4,
      metalness: 0.1,
    }), 0.8);
    const totemFaceGeo = new THREE.PlaneGeometry(0.88, 2.92);
    const tFront = new THREE.Mesh(totemFaceGeo, totemMat);
    tFront.position.set(totemX, 1.54, 0.54);
    grp.add(tFront);
    const tBack = new THREE.Mesh(totemFaceGeo, totemMat);
    tBack.position.set(totemX, 1.54, 0.26);
    tBack.rotation.y = Math.PI;
    grp.add(tBack);
  }

  // 4) Record InstancedMesh transforms for arriving spectators streaming through lanes
  const rand = rng(seed);
  const dummy = new THREE.Object3D();
  grp.updateMatrixWorld(true);
  const worldMat = new THREE.Matrix4().compose(
    gate.pos,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gate.yaw, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  const localPos = new THREE.Vector3();
  const count = isCompact ? 10 : (isMain ? 28 : 16);
  const gateArchetypes = ['walkA', 'walkB', 'standRelax', 'standPhoto'];
  for (let i = 0; i < count; i++) {
    const laneIdx = Math.floor(rand() * lanes);
    const lx = startX + (laneIdx + 0.5) * laneSpacing + (rand() - 0.5) * 0.45;
    const lz = isCompact ? (-3.2 + rand() * 7.2) : (-6.2 + rand() * 14.5);
    localPos.set(lx, 0, lz).applyMatrix4(worldMat);
    dummy.position.copy(localPos);
    const facingOffset = rand() < 0.72 ? Math.PI : 0;
    dummy.rotation.set(0, gate.yaw + facingOffset + (rand() - 0.5) * 0.55, 0);
    const sc = 0.94 + rand() * 0.12;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    const arch = gateArchetypes[Math.floor(rand() * gateArchetypes.length)];
    crowdTransforms.push({
      archetype: arch,
      matrix: dummy.matrix.clone(),
      topColor: new THREE.Color(HUMAN_TOP_PALETTE[Math.floor(rand() * HUMAN_TOP_PALETTE.length)]),
      skinColor: new THREE.Color(HUMAN_SKIN_TONES[Math.floor(rand() * HUMAN_SKIN_TONES.length)]),
    });
  }

  return grp;
}

/** Shanghai Metro Line 11 sunken station entrance portal at [-900, 87]. */
function buildMetro11Station(gate, materials) {
  const grp = new THREE.Group();
  grp.name = 'metro11-station';
  grp.position.copy(gate.pos);
  grp.rotation.y = gate.yaw;

  const steelParts = [];
  const darkParts = [];
  const stoneParts = [];

  // Stepped entry apron leading down toward concourse
  const apron = new THREE.BoxGeometry(22, 0.35, 16);
  apron.translate(0, 0.175, 0);
  stoneParts.push(apron);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.BoxGeometry(16, 0.22, 1.1);
    step.translate(0, 0.11 + s * 0.18, 4.2 - s * 1.1);
    stoneParts.push(step);
  }

  // Sweeping glazed canopy structure
  const roof = new THREE.BoxGeometry(18.5, 0.45, 9.6);
  roof.translate(0, 5.4, -1.2);
  steelParts.push(roof);

  // Side walls & columns
  for (const sx of [-1, 1]) {
    const colA = new THREE.BoxGeometry(0.55, 5.4, 0.55);
    colA.translate(sx * 8.4, 2.7, 2.6);
    steelParts.push(colA);
    const colB = new THREE.BoxGeometry(0.55, 5.4, 0.55);
    colB.translate(sx * 8.4, 2.7, -5.0);
    steelParts.push(colB);

    const wall = new THREE.BoxGeometry(0.45, 2.2, 8.6);
    wall.translate(sx * 8.4, 1.1, -1.2);
    darkParts.push(wall);
  }

  // Back wall frame
  const back = new THREE.BoxGeometry(17.2, 3.6, 0.45);
  back.translate(0, 1.8, -5.2);
  darkParts.push(back);

  // Red Metro Line 11 accent fascia
  const redBand = new THREE.BoxGeometry(18.7, 0.38, 0.25);
  redBand.translate(0, 5.58, 3.62);
  const redMat = floodlit(std(0x8b1d2e, { roughness: 0.35, metalness: 0.18 }), 0.7);
  grp.add(new THREE.Mesh(redBand, redMat));

  const stoneGeo = safeMerge(stoneParts);
  const steelGeo = safeMerge(steelParts);
  const darkGeo = safeMerge(darkParts);
  if (stoneGeo) grp.add(new THREE.Mesh(stoneGeo, materials.stone));
  if (steelGeo) grp.add(new THREE.Mesh(steelGeo, materials.steel));
  if (darkGeo) grp.add(new THREE.Mesh(darkGeo, materials.dark));

  // Translucent glazed canopy panel
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xaed4ec,
    transparent: true,
    opacity: 0.42,
    roughness: 0.15,
    metalness: 0.3,
  });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.18, 8.8), glassMat);
  glass.position.set(0, 5.18, -1.2);
  grp.add(glass);

  // Metro 11 Signage fascia facing Waterview Square (+Z)
  const signMat = floodlit(new THREE.MeshStandardMaterial({
    map: makeMetroSignTex(),
    roughness: 0.3,
    metalness: 0.08,
  }), 0.9);
  const signGeo = new THREE.PlaneGeometry(14.6, 3.1);
  const signFront = new THREE.Mesh(signGeo, signMat);
  signFront.position.set(0, 6.95, 3.1);
  grp.add(signFront);
  const signBack = new THREE.Mesh(signGeo, signMat);
  signBack.position.set(0, 6.95, 2.85);
  signBack.rotation.y = Math.PI;
  grp.add(signBack);

  // Signboard steel posts
  for (const sx of [-5.8, 5.8]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.2, 0.4), materials.steel);
    p.position.set(sx, 5.8, 2.98);
    grp.add(p);
  }

  return grp;
}

/** Shanghai Waterview Square (水景广场) reflective fountain terrace around [-770, 82]. */
function buildWaterviewSquare(mainPlaza, materials) {
  const grp = new THREE.Group();
  grp.name = 'waterview-square';
  grp.position.copy(mainPlaza.pos);
  grp.rotation.y = mainPlaza.yaw;

  const stoneParts = [];
  // Large symmetric stone terrace pad
  const terrace = new THREE.BoxGeometry(46, 0.24, 34);
  terrace.translate(0, 0.12, 0);
  stoneParts.push(terrace);

  // Raised coping borders around twin reflecting pools
  for (const sx of [-1, 1]) {
    const px = sx * 12.2;
    const copingN = new THREE.BoxGeometry(16.6, 0.42, 0.7);
    copingN.translate(px, 0.28, -9.2);
    stoneParts.push(copingN);
    const copingS = new THREE.BoxGeometry(16.6, 0.42, 0.7);
    copingS.translate(px, 0.28, 9.2);
    stoneParts.push(copingS);
    const copingW = new THREE.BoxGeometry(0.7, 0.42, 18.8);
    copingW.translate(px - 8.1, 0.28, 0);
    stoneParts.push(copingW);
    const copingE = new THREE.BoxGeometry(0.7, 0.42, 18.8);
    copingE.translate(px + 8.1, 0.28, 0);
    stoneParts.push(copingE);
  }

  const stoneGeo = safeMerge(stoneParts);
  if (stoneGeo) grp.add(new THREE.Mesh(stoneGeo, materials.stone));

  // Reflective water surfaces
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2b7a9e,
    emissive: 0x0a2538,
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.72,
    transparent: true,
    opacity: 0.9,
  });
  const plumes = [];
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xeef8ff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const plumeGeo = new THREE.ConeGeometry(0.36, 2.2, 8);
  plumeGeo.translate(0, 1.1, 0);

  for (const sx of [-1, 1]) {
    const px = sx * 12.2;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 17.8), waterMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(px, 0.36, 0);
    grp.add(pool);

    // Fountain jet nozzles & animated plumes
    for (let j = -1; j <= 1; j++) {
      const pz = j * 5.2;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.32, 8), materials.steel);
      nozzle.position.set(px, 0.36, pz);
      grp.add(nozzle);

      const plume = new THREE.Mesh(plumeGeo, plumeMat);
      plume.position.set(px, 0.44, pz);
      plume.userData.phase = (sx > 0 ? 1.4 : 0) + (j + 1) * 0.85;
      grp.add(plume);
      plumes.push(plume);
    }
  }

  return { group: grp, plumes };
}

/**
 * Build verified 3D entry gates, ticket checkpoints, wayfinding totems,
 * road connector walkways, and Shanghai Metro Line 11 / Waterview Square landmarks.
 */
export function buildVenueGates(scene, track, stands, { circuitId = 'sh', groundAt = null, roads = null } = {}) {
  const { gates, standToGate, mainPlaza } = resolveCircuitGates(circuitId, stands, track, groundAt);

  if (!gates.length) {
    return { gates: [], mainPlaza: null, getArrivalInfo: () => null, update: () => {} };
  }

  const root = new THREE.Group();
  root.name = 'venue-gates';
  scene.add(root);

  const materials = {
    steel: floodlit(std(0xc8ced8, { roughness: 0.42, metalness: 0.65 }), 0.35),
    dark: floodlit(std(0x232730, { roughness: 0.65, metalness: 0.35 }), 0.25),
    canopy: floodlit(std(0xe9edf2, { roughness: 0.55, metalness: 0.1 }), 0.42),
    stone: floodlit(std(0xd2cfc7, { roughness: 0.82, metalness: 0.04 }), 0.35),
    connector: floodlit(std(0x525760, { roughness: 0.90, metalness: 0.04 }), 0.28),
    greenArrow: lampMat(0x22c55e, 0x22c55e, 1.8),
  };

  const crowdTransforms = [];
  let fountainPlumes = [];

  // Build every verified gate or transit portal
  gates.forEach((gate, i) => {
    if (gate.type === 'transit') {
      if (circuitId === 'sh' && gate.id === 'metro11') {
        root.add(buildMetro11Station(gate, materials));
      }
      return;
    }

    if (gate.skipArch) {
      // Circuit scenery.js already renders its own 3D entrance portal at this exact road-connected spot.
      // Add a small realistic cluster of arriving spectators right at the gate plaza.
      const rand = rng(4200 + i * 137);
      const dummy = new THREE.Object3D();
      const gateArchetypes = ['walkA', 'walkB', 'standRelax', 'standPhoto'];
      for (let c = 0; c < 10; c++) {
        const ang = rand() * Math.PI * 2;
        const rad = 1.6 + rand() * 4.5;
        const px = gate.pos.x + Math.cos(ang) * rad;
        const pz = gate.pos.z + Math.sin(ang) * rad;
        const py = typeof groundAt === 'function' ? (groundAt(px, pz) || 0) : gate.pos.y;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(0, gate.yaw + (rand() - 0.5) * 1.4, 0);
        const sc = 0.94 + rand() * 0.12;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        crowdTransforms.push({
          archetype: gateArchetypes[Math.floor(rand() * gateArchetypes.length)],
          matrix: dummy.matrix.clone(),
          topColor: new THREE.Color(HUMAN_TOP_PALETTE[Math.floor(rand() * HUMAN_TOP_PALETTE.length)]),
          skinColor: new THREE.Color(HUMAN_SKIN_TONES[Math.floor(rand() * HUMAN_SKIN_TONES.length)]),
        });
      }
      return;
    }

    root.add(buildGateArchitecture(gate, materials, crowdTransforms, 4100 + i * 137));

    // Automatic paved walkway connector bridging gate plaza to the nearest real road segment
    if (roads?.length) {
      const nearest = findNearestRoadPoint(gate.pos.x, -gate.pos.z, roads);
      if (nearest && nearest.dist > 4 && nearest.dist < 65) {
        const ax = gate.pos.x, az = gate.pos.z;
        const bx = nearest.x, bz = -nearest.n;
        const len = Math.hypot(bx - ax, bz - az);
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const by = typeof groundAt === 'function' ? (groundAt(bx, bz) || 0) : gate.pos.y;
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(5.5, len + 2.0), materials.connector);
        strip.rotation.x = -Math.PI / 2;
        strip.rotation.z = -Math.atan2(bx - ax, bz - az);
        strip.position.set(mx, (gate.pos.y + by) * 0.5 + 0.072, mz);
        root.add(strip);
      }
    }
  });

  // Shanghai Waterview Square reflective fountain plaza
  if (circuitId === 'sh' && mainPlaza) {
    const wv = buildWaterviewSquare(mainPlaza, materials);
    root.add(wv.group);
    fountainPlumes = wv.plumes;
  }

  // Arriving spectators 3-layer InstancedMesh (top, bottom, skin) grouped by archetype
  if (crowdTransforms.length > 0) {
    const topMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02 }), 0.34);
    const bottomMat = floodlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.02 }), 0.30);
    const skinMat = floodlit(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.0 }), 0.28);

    const byArch = new Map();
    for (const item of crowdTransforms) {
      let arr = byArch.get(item.archetype);
      if (!arr) {
        arr = [];
        byArch.set(item.archetype, arr);
      }
      arr.push(item);
    }

    for (const [arch, items] of byArch) {
      const geo = humanGeometries(arch);
      const topMesh = new THREE.InstancedMesh(geo.top, topMat, items.length);
      const bottomMesh = new THREE.InstancedMesh(geo.bottom, bottomMat, items.length);
      const skinMesh = new THREE.InstancedMesh(geo.skin, skinMat, items.length);
      topMesh.name = `gate-crowd-${arch}-top`;
      bottomMesh.name = `gate-crowd-${arch}-bottom`;
      skinMesh.name = `gate-crowd-${arch}-skin`;
      items.forEach((item, i) => {
        topMesh.setMatrixAt(i, item.matrix);
        bottomMesh.setMatrixAt(i, item.matrix);
        skinMesh.setMatrixAt(i, item.matrix);
        topMesh.setColorAt(i, item.topColor);
        skinMesh.setColorAt(i, item.skinColor);
      });
      topMesh.instanceMatrix.needsUpdate = true;
      bottomMesh.instanceMatrix.needsUpdate = true;
      skinMesh.instanceMatrix.needsUpdate = true;
      if (topMesh.instanceColor) topMesh.instanceColor.needsUpdate = true;
      if (skinMesh.instanceColor) skinMesh.instanceColor.needsUpdate = true;
      root.add(topMesh, bottomMesh, skinMesh);
    }
  }

  let animTime = 0;

  function getArrivalInfo(stand) {
    const id = stand?.spec?.id;
    if (!id || !standToGate[id]) return null;
    const entry = standToGate[id];
    const g = entry.gate;
    return {
      gate: {
        id: g.id,
        name: g.name,
        nameEn: g.nameEn,
        type: g.type,
        pos: g.pos.clone(),
        yaw: g.yaw,
        stands: [...g.stands],
      },
      transit: entry.transitGate
        ? {
            id: entry.transitGate.id,
            name: entry.transitGate.name,
            nameEn: entry.transitGate.nameEn,
            pos: entry.transitGate.pos.clone(),
          }
        : (g.transit ? { id: 'transit', name: g.transit, nameEn: g.transitEn, pos: null } : null),
      walkMin: entry.walkMin,
      distMeters: entry.distMeters,
      tip: g.tip,
      tipEn: g.tipEn,
    };
  }

  function update(dt) {
    animTime += dt;
    if (fountainPlumes.length) {
      for (let i = 0; i < fountainPlumes.length; i++) {
        const pl = fountainPlumes[i];
        const wave = 0.72 + Math.sin(animTime * 4.2 + pl.userData.phase) * 0.3;
        pl.scale.set(1, wave, 1);
      }
    }
  }

  return {
    gates: gates.map(({ transitId, walkMinMap, ...rest }) => rest),
    mainPlaza: mainPlaza ? { pos: mainPlaza.pos.clone(), yaw: mainPlaza.yaw } : null,
    getArrivalInfo,
    update,
  };
}
