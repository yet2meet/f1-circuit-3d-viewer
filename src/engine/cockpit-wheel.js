// Hero cockpit F1 carbon butterfly steering wheel with live 512x256 OLED telemetry screen,
// 15 sequential RPM shift LEDs, rotary dials, shift paddles, and articulated driver gloved hands.
import * as THREE from 'three';
import { attachDriverGloves } from './driver-gloves.js';

const GEAR_BANDS = [0, 85, 125, 165, 205, 245, 280, 312, 355];

function controlsBatch(geometry, material, layout) {
  const batch = new THREE.InstancedMesh(geometry, material, layout.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  layout.forEach(([x, y, tint], i) => {
    batch.setMatrixAt(i, matrix.makeTranslation(x, y, -0.016));
    batch.setColorAt(i, color.set(tint));
  });
  return batch;
}

/**
 * Create a single hero cockpit steering wheel rig attached to the scene.
 * Local car convention: +Z = forward (nose), -Z = backward (toward driver), +X = driver left.
 * Thus driver-facing side of the wheel faces -Z.
 */
export function createCockpitWheel(scene, gloveModel) {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'cockpit-steering-wheel-rig';
  scene.add(rigRoot);

  // Tilt steering column upward toward driver's eyes
  const shaftGroup = new THREE.Group();
  shaftGroup.rotation.x = 0.28;
  rigRoot.add(shaftGroup);

  const wheelPivot = new THREE.Group();
  shaftGroup.add(wheelPivot);

  const carbonMat = new THREE.MeshStandardMaterial({ color: '#1b1f27', roughness: 0.44, metalness: 0.34 });
  const gripMat = new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.88, metalness: 0.04 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#8f98a6', roughness: 0.30, metalness: 0.78 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#27f4d2', roughness: 0.42, metalness: 0.16 });

  // Sculpted carbon butterfly main body
  const chassis = new THREE.Shape();
  // Open finger pockets between the switch panel and both handgrips.
  chassis.moveTo(-0.141, 0.054);
  chassis.lineTo(-0.095, 0.074);
  chassis.lineTo(0.095, 0.074);
  chassis.lineTo(0.141, 0.054);
  chassis.lineTo(0.138, 0.048);
  chassis.lineTo(0.094, 0.046);
  chassis.lineTo(0.092, -0.044);
  chassis.lineTo(0.138, -0.049);
  chassis.lineTo(0.138, -0.058);
  chassis.lineTo(0.096, -0.072);
  chassis.lineTo(0.052, -0.052);
  chassis.lineTo(-0.052, -0.052);
  chassis.lineTo(-0.096, -0.072);
  chassis.lineTo(-0.138, -0.058);
  chassis.lineTo(-0.138, -0.049);
  chassis.lineTo(-0.092, -0.044);
  chassis.lineTo(-0.094, 0.046);
  chassis.lineTo(-0.138, 0.048);
  chassis.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(chassis, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.011);
  wheelPivot.add(new THREE.Mesh(bodyGeo, carbonMat));

  // Steering shaft / quick-release hub extending forward (+Z)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.12, 16), carbonMat);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, -0.004, 0.068);
  wheelPivot.add(hub);

  const qrRing = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.016, 16), accentMat);
  qrRing.rotation.x = Math.PI / 2;
  qrRing.position.set(0, -0.004, 0.036);
  wheelPivot.add(qrRing);

  // Curved ergonomic dark Alcantara handgrips
  const gripGeo = new THREE.CylinderGeometry(0.017, 0.018, 0.118, 12);
  for (const s of [-1, 1]) {
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(s * 0.131, -0.002, -0.002);
    grip.rotation.z = s * -0.055;
    wheelPivot.add(grip);
  }

  // Rear carbon upshift / downshift paddles (+Z side of wheel)
  const paddleGeo = new THREE.BoxGeometry(0.052, 0.034, 0.006);
  const paddleL = new THREE.Mesh(paddleGeo, metalMat);
  paddleL.position.set(0.088, 0.004, 0.024);
  wheelPivot.add(paddleL);
  const paddleR = new THREE.Mesh(paddleGeo, metalMat);
  paddleR.position.set(-0.088, 0.004, 0.024);
  wheelPivot.add(paddleR);

  // Live 512x256 OLED Telemetry Screen on driver-facing -Z side (rotated PI so text reads left-to-right!)
  const scrCanvas = document.createElement('canvas');
  scrCanvas.width = 512;
  scrCanvas.height = 256;
  const scrCtx = scrCanvas.getContext('2d');
  const scrTex = new THREE.CanvasTexture(scrCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  scrTex.anisotropy = 4;

  const scrFrame = new THREE.Mesh(new THREE.BoxGeometry(0.126, 0.066, 0.006), gripMat);
  scrFrame.position.set(0, 0.012, -0.014);
  wheelPivot.add(scrFrame);

  const scrMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.118, 0.058),
    new THREE.MeshBasicMaterial({ map: scrTex }),
  );
  scrMesh.position.set(0, 0.012, -0.018);
  scrMesh.rotation.y = Math.PI;
  wheelPivot.add(scrMesh);

  // 15 physical sequential RPM shift LEDs across the top brow
  const ledColors = ['#22c55e', '#ef4444', '#38bdf8'].map(hex => new THREE.Color(hex));
  const ledColor = new THREE.Color();
  const rpmLeds = controlsBatch(
    new THREE.BoxGeometry(0.0075, 0.0075, 0.006),
    new THREE.MeshBasicMaterial(),
    Array.from({ length: 15 }, (_, i) => [0.070 - i * 0.010, 0.058, '#1b1e24']),
  );
  wheelPivot.add(rpmLeds);

  // 3 metallic rotary encoders below screen (DIFF / BBAL / STRAT)
  const switches = new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.26 });
  const dialGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.010, 16).rotateX(Math.PI / 2);
  wheelPivot.add(controlsBatch(dialGeo, switches, [
    [0.032, -0.032, '#ef4444'], [0, -0.032, '#facc15'], [-0.032, -0.032, '#38bdf8'],
  ]));

  // 8 color-coded push buttons flanking the screen
  const btnGeo = new THREE.CylinderGeometry(0.0062, 0.0062, 0.008, 10);
  btnGeo.rotateX(Math.PI / 2);
  const btnDefs = [
    [0.082, 0.034, '#3b82f6'], [0.082, 0.014, '#f59e0b'], [0.082, -0.006, '#ef4444'], [0.082, -0.026, '#22c55e'],
    [-0.082, 0.034, '#22c55e'], [-0.082, 0.014, '#ec4899'], [-0.082, -0.006, '#f8fafc'], [-0.082, -0.026, '#eab308'],
  ];
  wheelPivot.add(controlsBatch(btnGeo, switches, btnDefs));

  const gloves = attachDriverGloves(wheelPivot, gloveModel, accentMat.color);

  let curWheelAngle = 0;
  let lastGear = -1;
  let paddleFlick = 0;
  let paddleSide = 1;
  let screenTimer = 0;
  let clockT = 0;
  let lastTeamId = '';

  function drawScreen(car, rpmFrac) {
    const g = scrCtx;
    const w = 512, h = 256;
    g.fillStyle = '#070a0f';
    g.fillRect(0, 0, w, h);

    // Top RPM bar strip
    const barW = Math.round(w * Math.min(1, rpmFrac));
    const rpmGrad = g.createLinearGradient(0, 0, w, 0);
    rpmGrad.addColorStop(0.0, '#22c55e');
    rpmGrad.addColorStop(0.55, '#f59e0b');
    rpmGrad.addColorStop(0.85, '#ef4444');
    rpmGrad.addColorStop(1.0, '#38bdf8');
    g.fillStyle = rpmGrad;
    g.fillRect(0, 0, barW, 18);

    // Speed top-left
    const kmh = Math.round((car.v || 0) * 3.6);
    g.fillStyle = '#94a3b8';
    g.font = '700 22px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText('KM/H', 22, 34);
    g.fillStyle = '#f8fafc';
    g.font = '900 58px "Segoe UI", Arial, sans-serif';
    g.fillText(String(kmh), 20, 58);

    // Lap & tyre top-right
    g.textAlign = 'right';
    g.fillStyle = '#94a3b8';
    g.font = '700 22px "Segoe UI", Arial, sans-serif';
    g.fillText(`LAP ${car.lap || 1}`, w - 22, 34);
    const comp = car.compound || 'S';
    const compCol = comp === 'S' ? '#ef4444' : comp === 'M' ? '#facc15' : comp === 'I' ? '#22c55e' : comp === 'W' ? '#38bdf8' : '#e2e8f0';
    g.fillStyle = compCol;
    g.font = '900 42px "Segoe UI", Arial, sans-serif';
    g.fillText(comp, w - 24, 62);

    // Giant central gear number
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = rpmFrac > 0.92 ? '#38bdf8' : '#ffffff';
    g.font = '900 132px "Segoe UI", Arial, sans-serif';
    g.fillText(String(car.gear || 1), w * 0.5, 130);

    // DRS pill
    if (car.drs) {
      g.fillStyle = '#22c55e';
      g.fillRect(w * 0.5 - 52, 200, 104, 34);
      g.fillStyle = '#052e16';
      g.font = '900 22px "Segoe UI", Arial, sans-serif';
      g.fillText('DRS', w * 0.5, 218);
    } else {
      g.fillStyle = '#1e293b';
      g.fillRect(w * 0.5 - 52, 200, 104, 34);
      g.fillStyle = '#64748b';
      g.font = '800 20px "Segoe UI", Arial, sans-serif';
      g.fillText('DRS', w * 0.5, 218);
    }

    // Live G-force bottom-left
    g.textAlign = 'left';
    g.fillStyle = '#cbd5e1';
    g.font = '800 26px "Segoe UI", Arial, sans-serif';
    g.fillText(`${(car.gForce || 0).toFixed(1)}G`, 22, 218);

    // Live throttle (green) & brake (red) bars along bottom flanks
    const braking = THREE.MathUtils.clamp(car.braking || 0, 0, 1);
    const throttle = THREE.MathUtils.clamp(1 - braking * 1.6, 0, 1);
    g.fillStyle = '#1e293b';
    g.fillRect(22, 160, 128, 18);
    g.fillRect(w - 150, 160, 128, 18);
    g.fillStyle = '#22c55e';
    g.fillRect(22, 160, Math.round(128 * throttle), 18);
    g.fillStyle = '#ef4444';
    g.fillRect(w - 150, 160, Math.round(128 * braking), 18);

    g.fillStyle = '#94a3b8';
    g.font = '700 15px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'left';
    g.fillText('THR', 22, 146);
    g.textAlign = 'right';
    g.fillText('BRK', w - 22, 146);

    scrTex.needsUpdate = true;
  }

  return {
    accent: accentMat.color,
    update(dt, car, wheelMountPos, reset) {
      clockT += dt;
      const tid = car.team?.id || '';
      if (tid !== lastTeamId) {
        lastTeamId = tid;
        const liv = car.team?.livery || [car.team?.color || '#222', '#1a1d24', car.team?.color || '#27f4d2'];
        accentMat.color.set(liv[2]);
      }

      // Mount wheel directly onto car local wheel anchor (offset slightly back toward driver for clean clearance)
      const wp = wheelMountPos || [0, 0.63, 0.65];
      rigRoot.position.set(wp[0], wp[1] + 0.01, wp[2] - 0.03);

      // Realistic steering wheel rotation: left turn (+steer) -> CCW (-Z), right turn (-steer) -> CW (+Z)
      const targetAngle = THREE.MathUtils.clamp(-(car.steer || 0) * 3.8, -1.95, 1.95);
      const damp = reset ? 1 : 1 - Math.exp(-dt * 18);
      curWheelAngle += (targetAngle - curWheelAngle) * damp;
      const vibe = Math.sin(clockT * 48) * 0.0028;
      wheelPivot.rotation.z = curWheelAngle + vibe;
      gloves.update(wheelPivot.rotation.z);

      // Shift-paddle flick on gear change
      const gNow = car.gear || 1;
      if (reset) paddleFlick = 0;
      else if (lastGear !== -1 && gNow !== lastGear) {
        paddleFlick = 1.0;
        paddleSide = gNow > lastGear ? 1 : -1;
      }
      lastGear = gNow;
      if (paddleFlick > 0) paddleFlick = Math.max(0, paddleFlick - dt * 8);
      paddleR.rotation.y = paddleSide > 0 ? paddleFlick * 0.28 : 0;
      paddleL.rotation.y = paddleSide < 0 ? -paddleFlick * 0.28 : 0;

      // Compute realistic per-gear RPM fraction & animate 15 LEDs
      const kmh = (car.v || 0) * 3.6;
      const lo = GEAR_BANDS[Math.max(0, gNow - 1)] || 0;
      const hi = GEAR_BANDS[Math.min(GEAR_BANDS.length - 1, gNow)] || 355;
      const rpmFrac = THREE.MathUtils.clamp(0.28 + ((kmh - lo) / Math.max(20, hi - lo)) * 0.72, 0.25, 1.0);
      const flash = rpmFrac > 0.94 && Math.sin(clockT * 36) > 0;
      for (let i = 0; i < 15; i++) {
        const threshold = (i + 1) / 15;
        const intensity = flash ? 2.8 : (rpmFrac >= threshold * 0.95 ? 2.1 : 0.08);
        rpmLeds.setColorAt(i, ledColor.copy(ledColors[Math.floor(i / 5)]).multiplyScalar(intensity));
      }
      rpmLeds.instanceColor.needsUpdate = true;

      // Redraw OLED screen every ~40ms
      screenTimer += dt;
      if (reset || screenTimer >= 0.04) {
        screenTimer = 0;
        drawScreen(car, rpmFrac);
      }
    },
    dispose() {
      scene.remove(rigRoot);
      gloves.dispose();
      const resources = new Set();
      rigRoot.traverse((part) => {
        if (!part.isMesh || part.isSkinnedMesh) return;
        if (part.isInstancedMesh) part.dispose();
        resources.add(part.geometry);
        resources.add(part.material);
      });
      for (const resource of resources) resource.dispose();
      scrTex.dispose();
    },
  };
}
