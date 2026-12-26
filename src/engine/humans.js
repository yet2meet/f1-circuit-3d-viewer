// Procedural anatomically proportioned human characters for 3-layer InstancedMesh crowds.
// Shared contract:
//   humanGeometries(archetype) -> { top, bottom, skin }
//     top & skin: non-indexed, attributes [position, normal, uv] (tinted via setColorAt)
//     bottom:     non-indexed, attributes [position, normal, uv, color] (vertexColors: true)
//   Standing/walking poses face +Z, foot soles at y = 0, height ~1.72m.
//   sitFan faces -Z, hip/seat pan resting at y = 0.44, feet planted near y = 0.05.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HUMAN_SKIN_TONES = [
  '#f3cfb2',
  '#e6bb95',
  '#d4a078',
  '#bd865c',
  '#9c6844',
  '#784c31',
];

export const HUMAN_TOP_PALETTE = [
  '#d91e18', // Ferrari Red
  '#ff7a00', // McLaren Papaya
  '#1b2d5b', // Red Bull Navy
  '#00b8aa', // Mercedes Teal
  '#1f242c', // Charcoal / Mercedes Black
  '#006e5f', // Aston Martin Green
  '#0b74d1', // Alpine / Williams Blue
  '#f0f2f5', // Off-white casual tee
  '#39424e', // Slate hoodie
  '#e6b822', // Racing yellow
  '#7d283b', // Burgundy knit
  '#4f6272', // Steel blue shirt
];

const _cache = new Map();
const _UP = new THREE.Vector3(0, 1, 0);

function normGeo(raw, colorHex = null) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (colorHex !== null) {
    const col = new THREE.Color(colorHex);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  const keep = colorHex !== null
    ? new Set(['position', 'normal', 'uv', 'color'])
    : new Set(['position', 'normal', 'uv']);
  for (const name of Object.keys(g.attributes)) {
    if (!keep.has(name)) g.deleteAttribute(name);
  }
  return g;
}

function mergeParts(parts, withColor = false) {
  const normed = [];
  for (const p of parts) {
    if (!p) continue;
    if (withColor) {
      normed.push(normGeo(p.geo, p.color));
      p.geo.dispose();
    } else {
      normed.push(normGeo(p, null));
      p.dispose();
    }
  }
  if (!normed.length) return new THREE.BufferGeometry();
  const merged = mergeGeometries(normed, false);
  for (const g of normed) g.dispose();
  return merged;
}

/** Smooth LatheGeometry torso centered vertically from pelvis (0) to collar top (1), scaled to body dimensions. */
function makeSculptedTorso({
  hipY = 0.87,
  collarY = 1.41,
  width = 0.39,
  depth = 0.22,
  seg = 12,
  leanX = 0,
  twistY = 0,
  hemFlare = 1.0,
} = {}) {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.76 * hemFlare, 0.02),
    new THREE.Vector2(0.84 * hemFlare, 0.14), // lower pelvis/hem
    new THREE.Vector2(0.74, 0.34),            // waist taper
    new THREE.Vector2(0.82, 0.56),            // lower ribcage
    new THREE.Vector2(0.98, 0.78),            // chest
    new THREE.Vector2(1.0, 0.89),             // shoulders
    new THREE.Vector2(0.56, 0.97),            // trapezius slope
    new THREE.Vector2(0.32, 1.0),             // collar opening
    new THREE.Vector2(0.0, 1.0),
  ];
  const h = collarY - hipY;
  const g = new THREE.LatheGeometry(profile, seg);
  g.scale(width * 0.5, h, depth * 0.5);

  // Subtle anatomical chest/back asymmetry (+Z front chest slightly fuller, -Z upper back slightly arched)
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / h, 0, 1);
    let x = pos.getX(i);
    let z = pos.getZ(i);
    if (z > 0) z *= 1.0 + Math.sin(t * Math.PI) * 0.10;
    else z *= 1.0 + Math.sin(Math.pow(t, 1.4) * Math.PI) * 0.06;
    pos.setX(i, x);
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;

  if (twistY) g.rotateY(twistY);
  if (leanX) g.rotateX(leanX);
  g.translate(0, hipY, 0);
  g.computeVertexNormals();
  return g;
}

/** Smooth tapered limb segment running from point a to point b with optional muscle bulge. */
function makeLimbSegment(a, b, rTop, rBot, seg = 9, bulge = 0.0, bulgePos = 0.42) {
  const va = a instanceof THREE.Vector3 ? a : new THREE.Vector3(...a);
  const vb = b instanceof THREE.Vector3 ? b : new THREE.Vector3(...b);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  if (len < 1e-4) return null;

  const rMid1 = THREE.MathUtils.lerp(rTop, rBot, bulgePos * 0.6) + bulge * 0.55;
  const rMid2 = THREE.MathUtils.lerp(rTop, rBot, bulgePos) + bulge;
  const rMid3 = THREE.MathUtils.lerp(rTop, rBot, 0.78);
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(rTop * 0.94, len * 0.04),
    new THREE.Vector2(rMid1, len * (bulgePos * 0.55)),
    new THREE.Vector2(rMid2, len * bulgePos),
    new THREE.Vector2(rMid3, len * 0.78),
    new THREE.Vector2(rBot * 0.95, len * 0.96),
    new THREE.Vector2(0.0, len),
  ];
  const g = new THREE.LatheGeometry(pts, seg);
  // Flip so y=0 is joint a and y=-len points down before orienting along (b - a)
  const q = new THREE.Quaternion().setFromUnitVectors(_UP, dir.normalize());
  g.applyQuaternion(q);
  g.translate(va.x, va.y, va.z);
  g.computeVertexNormals();
  return g;
}

/** Sculpted sneaker / dress shoe resting flat at y = soleY. */
function makeShoe(x, z, soleY = 0, yaw = 0, pitch = 0, style = 'sneaker') {
  const upperColor = style === 'dress' ? '#17191f' : (style === 'boot' ? '#1e2024' : '#2f3742');
  const soleColor = style === 'dress' ? '#2c2520' : (style === 'boot' ? '#141518' : '#e6e8ec');
  const shoeLen = style === 'boot' ? 0.27 : 0.255;
  const shoeW = style === 'dress' ? 0.092 : 0.102;
  const soleH = style === 'boot' ? 0.032 : 0.026;
  const upperH = style === 'boot' ? 0.088 : 0.068;

  const sole = new THREE.BoxGeometry(shoeW, soleH, shoeLen);
  sole.translate(0, soleH * 0.5, shoeLen * 0.22);

  const upper = new THREE.SphereGeometry(1, 8, 6);
  upper.scale(shoeW * 0.49, upperH * 0.72, shoeLen * 0.50);
  // Flatten bottom slightly so it hugs sole cleanly
  const upPos = upper.getAttribute('position');
  for (let i = 0; i < upPos.count; i++) {
    const y = upPos.getY(i);
    if (y < -upperH * 0.18) upPos.setY(i, -upperH * 0.18);
  }
  upPos.needsUpdate = true;
  upper.translate(0, soleH + upperH * 0.22, shoeLen * 0.20);
  upper.computeVertexNormals();

  if (pitch) {
    sole.rotateX(pitch);
    upper.rotateX(pitch);
  }
  if (yaw) {
    sole.rotateY(yaw);
    upper.rotateY(yaw);
  }
  sole.translate(x, soleY, z);
  upper.translate(x, soleY, z);

  return [
    { geo: sole, color: soleColor },
    { geo: upper, color: upperColor },
  ];
}

/** Sculpted neck + ovoid head + contoured jaw + hair cap / optional baseball cap facing +Z. */
function makeHeadGroup({
  neckBaseY = 1.40,
  headCenterY = 1.59,
  headZ = 0.015,
  yaw = 0,
  pitch = 0,
  hairColor = '#251c17',
  capColor = null,
  sunglasses = false,
} = {}) {
  const skinParts = [];
  const hairParts = [];

  // Tapered neck
  const neck = new THREE.CylinderGeometry(0.044, 0.052, headCenterY - neckBaseY - 0.03, 8);
  neck.translate(0, (neckBaseY + headCenterY - 0.04) * 0.5, headZ * 0.5);
  skinParts.push(neck);

  // Sculpted ovoid head with subtle jaw taper
  const head = new THREE.SphereGeometry(0.102, 11, 8);
  head.scale(0.90, 1.13, 1.02);
  const hp = head.getAttribute('position');
  for (let i = 0; i < hp.count; i++) {
    const y = hp.getY(i);
    const z = hp.getZ(i);
    if (y < -0.02) {
      // Narrow jaw slightly and push chin mildly forward (+Z)
      const jawT = THREE.MathUtils.clamp((-y - 0.02) / 0.09, 0, 1);
      hp.setX(i, hp.getX(i) * (1 - jawT * 0.28));
      if (z > 0) hp.setZ(i, z + jawT * 0.012);
    }
  }
  hp.needsUpdate = true;
  head.translate(0, headCenterY, headZ);
  head.computeVertexNormals();
  skinParts.push(head);

  // Styled hair cap covering crown & back of head
  const hair = new THREE.SphereGeometry(0.107, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hair.scale(0.92, 1.12, 1.04);
  hair.rotateX(-0.22); // cover nape slightly more than forehead
  hair.translate(0, headCenterY + 0.012, headZ - 0.006);
  hairParts.push({ geo: hair, color: capColor || hairColor });

  // Side/back hair tuft below crown so head reads naturally from behind
  const backHair = new THREE.SphereGeometry(0.096, 8, 5, Math.PI * 0.55, Math.PI * 0.9, 0, Math.PI * 0.62);
  backHair.scale(0.94, 1.02, 0.96);
  backHair.translate(0, headCenterY - 0.005, headZ - 0.022);
  hairParts.push({ geo: backHair, color: hairColor });

  if (capColor) {
    const brim = new THREE.CylinderGeometry(0.098, 0.102, 0.016, 10, 1, false, -Math.PI * 0.44, Math.PI * 0.88);
    brim.rotateX(0.12);
    brim.translate(0, headCenterY + 0.044, headZ + 0.088);
    hairParts.push({ geo: brim, color: capColor });
  }

  if (sunglasses) {
    const glasses = new THREE.BoxGeometry(0.155, 0.036, 0.042);
    glasses.translate(0, headCenterY + 0.015, headZ + 0.088);
    hairParts.push({ geo: glasses, color: '#111419' });
  }

  // Apply head rotation around neck base
  if (pitch || yaw) {
    const pivot = new THREE.Vector3(0, neckBaseY, 0);
    const m = new THREE.Matrix4()
      .makeTranslation(pivot.x, pivot.y, pivot.z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeRotationX(pitch))
      .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (const g of skinParts) g.applyMatrix4(m);
    for (const item of hairParts) item.geo.applyMatrix4(m);
  }

  return { skinParts, hairParts };
}

/** Small articulated hand ovoid at wrist position. */
function makeHand(pos, r = 0.036) {
  const g = new THREE.SphereGeometry(r, 7, 6);
  g.scale(0.78, 1.18, 0.95);
  g.translate(pos[0], pos[1], pos[2]);
  return g;
}

/** Build a standing or walking articulated human facing +Z with soles at y = 0. */
function buildStandingHuman(archetype) {
  const topParts = [];
  const bottomParts = []; // { geo, color }
  const skinParts = [];

  const isWalkA = archetype === 'walkA';
  const isWalkB = archetype === 'walkB';
  const isPhoto = archetype === 'standPhoto';
  const isVip = archetype === 'vip';
  const isMarshal = archetype === 'marshal';

  // Color palette for bottom/hair/props
  const pantsColor = isVip
    ? '#232830'
    : isMarshal
      ? '#1d2228'
      : isWalkA
        ? '#2d415a' // denim blue
        : isWalkB
          ? '#32373e' // charcoal chinos
          : isPhoto
            ? '#3c4a5c' // slate jeans
            : '#2c3645';
  const hairColor = isVip ? '#1b1817' : (isWalkB ? '#3b2b22' : '#241c17');
  const shoeStyle = isVip ? 'dress' : (isMarshal ? 'boot' : 'sneaker');
  const capColor = isPhoto ? '#1e293b' : (isMarshal ? '#e85d04' : null);

  const hipShiftX = archetype === 'standRelax' ? 0.018 : 0;
  const torsoLean = isWalkA || isWalkB ? 0.055 : (isPhoto ? -0.02 : 0.01);
  const torsoTwist = isWalkA ? -0.09 : (isWalkB ? 0.09 : (archetype === 'standRelax' ? 0.05 : 0));

  // Torso
  topParts.push(makeSculptedTorso({
    hipY: 0.86,
    collarY: 1.42,
    width: isVip ? 0.41 : (isMarshal ? 0.42 : 0.39),
    depth: isMarshal ? 0.24 : 0.22,
    seg: 12,
    leanX: torsoLean,
    twistY: torsoTwist,
    hemFlare: isVip ? 1.07 : 1.0,
  }));

  // Pelvis / hips block connecting torso smoothly to thighs
  const pelvis = new THREE.SphereGeometry(0.145, 10, 7);
  pelvis.scale(1.12, 0.72, 0.76);
  pelvis.translate(hipShiftX, 0.87, 0);
  bottomParts.push({ geo: pelvis, color: pantsColor });

  // Head + neck + hair/cap
  const head = makeHeadGroup({
    neckBaseY: 1.40,
    headCenterY: 1.59,
    headZ: isWalkA || isWalkB ? 0.028 : 0.012,
    yaw: archetype === 'standRelax' ? -0.08 : 0,
    pitch: isPhoto ? -0.07 : 0,
    hairColor,
    capColor,
    sunglasses: isVip,
  });
  skinParts.push(...head.skinParts);
  bottomParts.push(...head.hairParts);

  // Leg joint coordinates
  let hipL = [-0.095 + hipShiftX, 0.85, 0];
  let hipR = [0.095 + hipShiftX, 0.85, 0];
  let kneeL, kneeR, ankleL, ankleR;
  let footLY = 0, footRY = 0, pitchL = 0, pitchR = 0;

  if (isWalkA) {
    // Left leg forward, right leg trailing
    kneeL = [-0.095, 0.47, 0.14];
    ankleL = [-0.095, 0.09, 0.22];
    kneeR = [0.095, 0.46, -0.07];
    ankleR = [0.095, 0.09, -0.22];
    pitchL = -0.08;
    pitchR = 0.16;
  } else if (isWalkB) {
    // Right leg forward, left leg trailing
    kneeR = [0.095, 0.47, 0.14];
    ankleR = [0.095, 0.09, 0.22];
    kneeL = [-0.095, 0.46, -0.07];
    ankleL = [-0.095, 0.09, -0.22];
    pitchR = -0.08;
    pitchL = 0.16;
  } else if (archetype === 'standRelax') {
    kneeL = [-0.098, 0.47, 0.02];
    ankleL = [-0.105, 0.08, 0.01];
    kneeR = [0.115, 0.47, 0.07];
    ankleR = [0.135, 0.08, 0.04];
  } else {
    kneeL = [-0.098, 0.47, 0.02];
    ankleL = [-0.102, 0.08, 0.0];
    kneeR = [0.098, 0.47, 0.02];
    ankleR = [0.102, 0.08, 0.0];
  }

  // Thighs + calves + sculpted shoes
  bottomParts.push(
    { geo: makeLimbSegment(hipL, kneeL, 0.086, 0.062, 9, 0.008, 0.42), color: pantsColor },
    { geo: makeLimbSegment(kneeL, ankleL, 0.062, 0.046, 9, 0.009, 0.36), color: pantsColor },
    { geo: makeLimbSegment(hipR, kneeR, 0.086, 0.062, 9, 0.008, 0.42), color: pantsColor },
    { geo: makeLimbSegment(kneeR, ankleR, 0.062, 0.046, 9, 0.009, 0.36), color: pantsColor },
    ...makeShoe(ankleL[0], ankleL[2], footLY, -0.06, pitchL, shoeStyle),
    ...makeShoe(ankleR[0], ankleR[2], footRY, 0.06, pitchR, shoeStyle),
  );

  // Arm joint coordinates
  const shL = [-0.215, 1.35, 0.01];
  const shR = [0.215, 1.35, 0.01];
  let elL, elR, wrL, wrR;

  if (isWalkA) {
    // Opposite arm swing: left arm back, right arm forward
    elL = [-0.245, 1.07, -0.07];
    wrL = [-0.23, 0.85, -0.14];
    elR = [0.24, 1.07, 0.09];
    wrR = [0.22, 0.89, 0.22];
  } else if (isWalkB) {
    // Left arm forward, right arm back
    elL = [-0.24, 1.07, 0.09];
    wrL = [-0.22, 0.89, 0.22];
    elR = [0.245, 1.07, -0.07];
    wrR = [0.23, 0.85, -0.14];
  } else if (isPhoto) {
    // Both arms raised holding smartphone forward
    elL = [-0.20, 1.24, 0.16];
    wrL = [-0.075, 1.44, 0.31];
    elR = [0.20, 1.24, 0.16];
    wrR = [0.075, 1.44, 0.31];
  } else if (isMarshal) {
    // Right arm holding flag pole upright
    elL = [-0.24, 1.08, 0.03];
    wrL = [-0.22, 0.84, 0.06];
    elR = [0.25, 1.15, 0.12];
    wrR = [0.23, 1.18, 0.26];
  } else {
    elL = [-0.24, 1.08, -0.01];
    wrL = [-0.215, 0.84, 0.045];
    elR = [0.245, 1.08, 0.01];
    wrR = [0.22, 0.84, 0.06];
  }

  // Upper arms (sleeves in top) + forearms & hands
  const sleeveR = isVip ? 0.056 : 0.052;
  topParts.push(
    makeLimbSegment(shL, elL, sleeveR, sleeveR * 0.84, 8, 0.005, 0.45),
    makeLimbSegment(shR, elR, sleeveR, sleeveR * 0.84, 8, 0.005, 0.45),
  );
  if (isVip || isMarshal) {
    // Long sleeves
    topParts.push(
      makeLimbSegment(elL, wrL, sleeveR * 0.84, 0.036, 8),
      makeLimbSegment(elR, wrR, sleeveR * 0.84, 0.036, 8),
    );
  } else {
    // Exposed skin forearms for casual tees/jerseys
    skinParts.push(
      makeLimbSegment(elL, wrL, 0.041, 0.031, 8, 0.004, 0.30),
      makeLimbSegment(elR, wrR, 0.041, 0.031, 8, 0.004, 0.30),
    );
  }
  skinParts.push(makeHand(wrL), makeHand(wrR));

  // Pose-specific authentic props
  if (isWalkA) {
    // Compact backpack on -Z back
    const pack = new THREE.BoxGeometry(0.26, 0.34, 0.14);
    pack.translate(0, 1.15, -0.155);
    bottomParts.push({ geo: pack, color: '#2b3441' });
    const pocket = new THREE.BoxGeometry(0.20, 0.13, 0.04);
    pocket.translate(0, 1.07, -0.235);
    bottomParts.push({ geo: pocket, color: '#455163' });
  }

  if (isWalkB) {
    // Race pass lanyard & credential badge on chest
    const strapL = new THREE.BoxGeometry(0.018, 0.28, 0.015);
    strapL.rotateZ(-0.24);
    strapL.translate(-0.045, 1.24, 0.115);
    const strapR = new THREE.BoxGeometry(0.018, 0.28, 0.015);
    strapR.rotateZ(0.24);
    strapR.translate(0.045, 1.24, 0.115);
    const badge = new THREE.BoxGeometry(0.068, 0.092, 0.012);
    badge.translate(0, 1.08, 0.125);
    bottomParts.push(
      { geo: strapL, color: '#e10600' },
      { geo: strapR, color: '#e10600' },
      { geo: badge, color: '#f3f4f6' },
    );
  }

  if (isPhoto) {
    // Smartphone held horizontally between both hands
    const phone = new THREE.BoxGeometry(0.115, 0.066, 0.014);
    phone.rotateX(-0.18);
    phone.translate(0, 1.46, 0.34);
    const screen = new THREE.BoxGeometry(0.098, 0.052, 0.004);
    screen.rotateX(-0.18);
    screen.translate(0, 1.46, 0.333);
    bottomParts.push(
      { geo: phone, color: '#14171d' },
      { geo: screen, color: '#4ca6dc' },
    );
  }

  if (isVip) {
    // Smart blazer lapels + crisp dress shirt V-front + VIP lanyard
    const shirtV = new THREE.BoxGeometry(0.088, 0.26, 0.032);
    shirtV.translate(0, 1.25, 0.102);
    const lapelL = new THREE.BoxGeometry(0.044, 0.28, 0.036);
    lapelL.rotateZ(-0.16);
    lapelL.translate(-0.062, 1.25, 0.108);
    const lapelR = new THREE.BoxGeometry(0.044, 0.28, 0.036);
    lapelR.rotateZ(0.16);
    lapelR.translate(0.062, 1.25, 0.108);
    const lanyard = new THREE.BoxGeometry(0.045, 0.068, 0.012);
    lanyard.translate(0.055, 1.12, 0.125);
    bottomParts.push(
      { geo: shirtV, color: '#eef2f6' },
      { geo: lapelL, color: '#181c24' },
      { geo: lapelR, color: '#181c24' },
      { geo: lanyard, color: '#c9a23b' },
    );
  }

  if (isMarshal) {
    // High-vis reflective silver safety vest strips + race flag pole & yellow flag
    const bandLow = new THREE.CylinderGeometry(0.175, 0.172, 0.042, 10);
    bandLow.scale(1.16, 1.0, 0.72);
    bandLow.translate(0, 1.01, 0);
    const bandMid = new THREE.CylinderGeometry(0.188, 0.182, 0.038, 10);
    bandMid.scale(1.14, 1.0, 0.70);
    bandMid.translate(0, 1.16, 0);
    const pole = new THREE.CylinderGeometry(0.014, 0.016, 1.05, 6);
    pole.translate(0.24, 1.54, 0.26);
    const flag = new THREE.BoxGeometry(0.018, 0.44, 0.56);
    flag.translate(0.24, 1.84, 0.55);
    bottomParts.push(
      { geo: bandLow, color: '#e2e8f0' },
      { geo: bandMid, color: '#e2e8f0' },
      { geo: pole, color: '#cfd6df' },
      { geo: flag, color: '#facc15' },
    );
  }

  return {
    top: mergeParts(topParts, false),
    bottom: mergeParts(bottomParts, true),
    skin: mergeParts(skinParts, false),
  };
}

// Seen from the track, the whole spectator is usually just a few pixels tall.
// Keep the same seat origin, jersey, face and hat layers as the close-up mesh.
function buildTrackViewFan() {
  const shirt = new THREE.CylinderGeometry(0.245, 0.18, 0.39, 6, 1, true);
  shirt.scale(1, 1, 0.61).translate(0, 0.675, 0.035);
  const shoulders = new THREE.CylinderGeometry(0.065, 0.245, 0.075, 6, 1, true);
  shoulders.scale(1, 1, 0.61).translate(0, 0.9075, 0.035);
  const face = new THREE.CylinderGeometry(0.104, 0.078, 0.14, 5, 1, true);
  face.translate(0, 1.00, 0.035);
  const cap = new THREE.ConeGeometry(0.115, 0.09, 6, 1, true);
  cap.translate(0, 1.105, 0.035);
  const lap = new THREE.BoxGeometry(0.32, 0.12, 0.39).translate(0, 0.47, -0.1);
  return {
    top: mergeParts([shirt, shoulders]),
    bottom: mergeParts([{ geo: cap, color: '#231b16' }, { geo: lap, color: '#283241' }], true),
    skin: mergeParts([face]),
  };
}

/**
 * Detailed seated fan for grandstand and seat views.
 * Faces -Z toward the track, hip/seat pan resting at y = 0.44, feet planted near y = 0.05.
 */
function buildSitFan() {
  const topParts = [];
  const bottomParts = [];
  const skinParts = [];

  // Torso (leaned very slightly back against seat backrest toward +Z)
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.76, 0.05),
    new THREE.Vector2(0.84, 0.35),
    new THREE.Vector2(1.0, 0.86),
    new THREE.Vector2(0.36, 1.0),
    new THREE.Vector2(0.0, 1.0),
  ];
  const torso = new THREE.LatheGeometry(torsoProfile, 6);
  torso.scale(0.195, 0.49, 0.118);
  torso.rotateX(0.08);
  torso.translate(0, 0.44, 0.05);
  topParts.push(torso);

  // Arms bent forward resting toward lap (-Z)
  topParts.push(
    makeLimbSegment([-0.185, 0.85, 0.05], [-0.19, 0.61, -0.05], 0.048, 0.039, 4),
    makeLimbSegment([0.185, 0.85, 0.05], [0.19, 0.61, -0.05], 0.048, 0.039, 4),
    makeLimbSegment([-0.19, 0.61, -0.05], [-0.10, 0.54, -0.22], 0.039, 0.030, 4),
    makeLimbSegment([0.19, 0.61, -0.05], [0.10, 0.54, -0.22], 0.039, 0.030, 4),
  );

  // Neck + ovoid head facing -Z
  const neck = new THREE.CylinderGeometry(0.038, 0.046, 0.075, 5);
  neck.translate(0, 0.945, 0.045);
  const head = new THREE.SphereGeometry(0.098, 6, 5);
  head.scale(0.92, 1.10, 1.0);
  head.translate(0, 1.045, 0.038);
  skinParts.push(neck, head);

  // Seated thighs extending forward toward -Z + bent shins dropping to y=0.05
  const pantsColor = '#283241';
  const hairColor = '#231b16';
  bottomParts.push(
    { geo: makeLimbSegment([-0.095, 0.48, 0.04], [-0.095, 0.45, -0.28], 0.072, 0.058, 4), color: pantsColor },
    { geo: makeLimbSegment([0.095, 0.48, 0.04], [0.095, 0.45, -0.28], 0.072, 0.058, 4), color: pantsColor },
    { geo: makeLimbSegment([-0.095, 0.45, -0.28], [-0.095, 0.06, -0.32], 0.056, 0.044, 4), color: pantsColor },
    { geo: makeLimbSegment([0.095, 0.45, -0.28], [0.095, 0.06, -0.32], 0.056, 0.044, 4), color: pantsColor },
  );

  // Low-poly contoured hair cap + baseball cap visor facing -Z
  const hair = new THREE.SphereGeometry(0.104, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hair.scale(0.94, 1.08, 1.02);
  hair.rotateX(0.18);
  hair.translate(0, 1.055, 0.044);
  bottomParts.push({ geo: hair, color: hairColor });

  return {
    top: mergeParts(topParts, false),
    bottom: mergeParts(bottomParts, true),
    skin: mergeParts(skinParts, false),
  };
}

/**
 * Return cached { top, bottom, skin } BufferGeometries for the requested human archetype.
 * @param {'walkA'|'walkB'|'standRelax'|'standPhoto'|'vip'|'marshal'|'sitFan'|'trackFan'} archetype
 */
export function humanGeometries(archetype = 'standRelax') {
  const key = _validArchetype(archetype);
  if (_cache.has(key)) return _cache.get(key);
  const built = key === 'sitFan' ? buildSitFan()
    : key === 'trackFan' ? buildTrackViewFan() : buildStandingHuman(key);
  _cache.set(key, built);
  return built;
}

function _validArchetype(a) {
  switch (a) {
    case 'walkA':
    case 'walkB':
    case 'standRelax':
    case 'standPhoto':
    case 'vip':
    case 'marshal':
    case 'sitFan':
    case 'trackFan':
      return a;
    default:
      return 'standRelax';
  }
}
