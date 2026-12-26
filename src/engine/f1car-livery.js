// Multi-view object-space livery atlas & shader projection for the 2026/2027 Formula F226 GLB model.
// Renders custom team stripes, carbon cutouts, sponsor branding, emblems, and individual driver numbers
// across BodyLivery (top + left/right sides), RearWingLivery, FrontWingLivery, endplates, and AeroLivery
// in single InstancedMesh draw calls with zero floating decals and zero backwards text.
import * as THREE from 'three';
import { night } from './util.js';

const atlasCache = new Map();

function lum(hex) {
  const c = new THREE.Color(hex || '#111111');
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function fitImg(img, maxW, maxH) {
  const k = Math.min(maxW / img.width, maxH / img.height);
  return [img.width * k, img.height * k];
}

function textOn(bg) {
  return lum(bg) > 0.45 ? '#12151b' : '#f8f9fa';
}

function drawFourRings(g, cx, cy, r, col) {
  g.save();
  g.strokeStyle = col;
  g.lineWidth = Math.max(2, r * 0.28);
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(cx + (i - 1.5) * r * 1.38, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

function drawStar(g, cx, cy, r, col) {
  g.save();
  g.strokeStyle = col;
  g.lineWidth = Math.max(1.5, r * 0.18);
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    g.stroke();
  }
  g.restore();
}

function drawBoldText(g, text, x, y, maxW, size, color, align = 'center', angle = 0) {
  g.save();
  g.translate(x, y);
  if (angle) g.rotate(angle);
  g.fillStyle = color;
  g.font = `900 ${size}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(String(text || ''), 0, 0, maxW);
  g.restore();
}

/** Draw top-down livery into a 512x512 cell: x=0 left (+X), x=512 right (-X), y=0 nose (+Z), y=512 tail (-Z). */
function drawTopCell(g, x, y, w, h, team, driver, logo, isFull) {
  const id = team.id || '';
  const [c0, c1, c2] = team.livery || [team.color || '#222', '#181a20', team.color || '#fff'];
  const sp = team.sponsors || { sidepod: team.name.toUpperCase(), wing: 'F1', nose: 'PIRELLI' };
  const cx = x + w * 0.5;

  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // Base fill
  g.fillStyle = c0;
  g.fillRect(x, y, w, h);

  if (id === 'mercedes') {
    // Silver nose/cockpit fading into stealth carbon-black rear
    const grad = g.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0.0, '#d2d7de');
    grad.addColorStop(0.32, '#b9c0c9');
    grad.addColorStop(0.46, '#23262d');
    grad.addColorStop(1.0, '#14161b');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    // Twin Petronas teal sweeping sidepod & spine stripes
    g.fillStyle = '#27f4d2';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + s * w * 0.08, y + h * 0.36);
      g.quadraticCurveTo(cx + s * w * 0.38, y + h * 0.50, cx + s * w * 0.42, y + h * 0.96);
      g.lineTo(cx + s * w * 0.34, y + h * 0.96);
      g.quadraticCurveTo(cx + s * w * 0.31, y + h * 0.54, cx + s * w * 0.05, y + h * 0.41);
      g.closePath();
      g.fill();
    }
    // INEOS crimson airbox shoulder band
    g.fillStyle = '#d4002a';
    g.fillRect(cx - w * 0.11, y + h * 0.50, w * 0.22, h * 0.07);
    // Engine cover silver stars
    drawStar(g, cx - w * 0.16, y + h * 0.72, 16, 'rgba(218,224,232,0.48)');
    drawStar(g, cx + w * 0.16, y + h * 0.72, 16, 'rgba(218,224,232,0.48)');
    drawStar(g, cx, y + h * 0.84, 18, 'rgba(218,224,232,0.58)');
    // Nose emblem + bold driver number (positioned cleanly for T-Cam & Cockpit visibility)
    drawStar(g, cx, y + h * 0.08, 13, '#14171d');
    drawBoldText(g, driver.num, cx, y + h * 0.24, w * 0.24, 48, '#111419');
    drawBoldText(g, sp.nose, cx, y + h * 0.31, w * 0.18, 18, '#1c2028');
    // Sidepod shoulders
    drawBoldText(g, sp.sidepod, cx - w * 0.31, y + h * 0.56, w * 0.36, 28, '#27f4d2', 'center', Math.PI / 2);
    drawBoldText(g, sp.sidepod, cx + w * 0.31, y + h * 0.56, w * 0.36, 28, '#27f4d2', 'center', -Math.PI / 2);
  } else if (id === 'ferrari') {
    g.fillStyle = '#dc0000';
    g.fillRect(x, y, w, h);
    // Bold white engine-cover saddle band (2026 look)
    g.fillStyle = '#f8f9fa';
    g.fillRect(cx - w * 0.18, y + h * 0.44, w * 0.36, h * 0.24);
    // Giallo Modena twin pinstripes along nose & spine
    g.fillStyle = '#ffd800';
    g.fillRect(cx - w * 0.055, y, w * 0.015, h * 0.44);
    g.fillRect(cx + w * 0.04, y, w * 0.015, h * 0.44);
    g.fillRect(cx - w * 0.22, y + h * 0.44, w * 0.02, h * 0.52);
    g.fillRect(cx + w * 0.20, y + h * 0.44, w * 0.02, h * 0.52);
    // Carbon lower rear taper
    g.fillStyle = '#181a1f';
    g.fillRect(cx - w * 0.10, y + h * 0.86, w * 0.20, h * 0.14);
    // HP blue roundel on engine cover & nose
    for (const [rx, ry, rr] of [[cx, y + h * 0.56, 30], [cx, y + h * 0.10, 14]]) {
      g.fillStyle = '#0096d6';
      g.beginPath(); g.arc(rx, ry, rr, 0, Math.PI * 2); g.fill();
      drawBoldText(g, 'hp', rx, ry + 1, rr * 1.6, Math.round(rr * 1.15), '#ffffff');
    }
    // Scuderia yellow shield accent
    g.fillStyle = '#ffd800';
    g.fillRect(cx - w * 0.045, y + h * 0.29, w * 0.09, h * 0.06);
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#ffffff');
    drawBoldText(g, 'HP', cx - w * 0.32, y + h * 0.57, w * 0.28, 34, '#ffffff', 'center', Math.PI / 2);
    drawBoldText(g, 'HP', cx + w * 0.32, y + h * 0.57, w * 0.28, 34, '#ffffff', 'center', -Math.PI / 2);
    drawBoldText(g, 'SHELL', cx, y + h * 0.77, w * 0.22, 24, '#ffd800');
  } else if (id === 'redbull') {
    g.fillStyle = '#132248';
    g.fillRect(x, y, w, h);
    // Yellow nose tip & airbox sun crown
    g.fillStyle = '#ffcc00';
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(cx + w * 0.24, y + h * 0.14); g.lineTo(cx - w * 0.24, y + h * 0.14);
    g.closePath(); g.fill();
    g.beginPath(); g.arc(cx, y + h * 0.58, 56, 0, Math.PI * 2); g.fill();
    // Crimson bull/racing chevron sweep across engine cover
    g.fillStyle = '#e10600';
    g.beginPath();
    g.moveTo(cx - w * 0.18, y + h * 0.44);
    g.lineTo(cx + w * 0.18, y + h * 0.44);
    g.lineTo(cx + w * 0.07, y + h * 0.88);
    g.lineTo(cx - w * 0.07, y + h * 0.88);
    g.closePath(); g.fill();
    g.fillStyle = '#ffcc00';
    g.fillRect(cx - w * 0.36, y + h * 0.42, w * 0.025, h * 0.52);
    g.fillRect(cx + w * 0.335, y + h * 0.42, w * 0.025, h * 0.52);
    drawBoldText(g, driver.num, cx, y + h * 0.19, w * 0.22, 46, '#e10600');
    drawBoldText(g, 'ORACLE', cx - w * 0.30, y + h * 0.57, w * 0.34, 28, '#e10600', 'center', Math.PI / 2);
    drawBoldText(g, 'ORACLE', cx + w * 0.30, y + h * 0.57, w * 0.34, 28, '#e10600', 'center', -Math.PI / 2);
    drawBoldText(g, 'RED BULL', cx, y + h * 0.72, w * 0.28, 24, '#ffffff');
    drawBoldText(g, sp.nose, cx, y + h * 0.29, w * 0.20, 20, '#ffffff');
  } else if (id === 'mclaren') {
    // Vivid Papaya front + sharp diagonal carbon V-cut rear
    g.fillStyle = '#ff8000';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#15181e';
    g.beginPath();
    g.moveTo(x, y + h * 0.42);
    g.lineTo(cx, y + h * 0.72);
    g.lineTo(x + w, y + h * 0.42);
    g.lineTo(x + w, y + h);
    g.lineTo(x, y + h);
    g.closePath(); g.fill();
    // Sidepod papaya stripes slicing back
    g.fillStyle = '#ff8000';
    g.beginPath();
    g.moveTo(x + w * 0.06, y + h * 0.52);
    g.lineTo(x + w * 0.16, y + h * 0.58);
    g.lineTo(x + w * 0.14, y + h * 0.96);
    g.lineTo(x + w * 0.05, y + h * 0.96);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(x + w * 0.94, y + h * 0.52);
    g.lineTo(x + w * 0.84, y + h * 0.58);
    g.lineTo(x + w * 0.86, y + h * 0.96);
    g.lineTo(x + w * 0.95, y + h * 0.96);
    g.closePath(); g.fill();
    // 4-color Google Chrome bar on airbox shoulder
    const chrome = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
    chrome.forEach((cc, idx) => {
      g.fillStyle = cc;
      g.fillRect(cx - w * 0.14 + idx * w * 0.07, y + h * 0.47, w * 0.07, h * 0.032);
    });
    drawBoldText(g, driver.num, cx, y + h * 0.19, w * 0.22, 46, '#15181e');
    drawBoldText(g, 'OKX', cx - w * 0.30, y + h * 0.56, w * 0.30, 34, '#ffffff', 'center', Math.PI / 2);
    drawBoldText(g, 'OKX', cx + w * 0.30, y + h * 0.56, w * 0.30, 34, '#ffffff', 'center', -Math.PI / 2);
    drawBoldText(g, 'GOOGLE', cx, y + h * 0.77, w * 0.28, 22, '#ff8000');
  } else if (id === 'racingbulls') {
    g.fillStyle = '#f4f6f9';
    g.fillRect(x, y, w, h);
    // Bold royal blue + crimson chevron graphics
    g.fillStyle = '#1634cc';
    g.beginPath();
    g.moveTo(x, y + h * 0.42); g.lineTo(cx, y + h * 0.64); g.lineTo(x + w, y + h * 0.42);
    g.lineTo(x + w, y + h * 0.56); g.lineTo(cx, y + h * 0.78); g.lineTo(x, y + h * 0.56);
    g.closePath(); g.fill();
    g.fillStyle = '#e10600';
    g.fillRect(cx - w * 0.04, y + h * 0.02, w * 0.08, h * 0.12);
    g.beginPath(); g.arc(cx, y + h * 0.54, 28, 0, Math.PI * 2); g.fill();
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#1634cc');
    drawBoldText(g, 'VISA', cx - w * 0.30, y + h * 0.52, w * 0.30, 32, '#1634cc', 'center', Math.PI / 2);
    drawBoldText(g, 'VISA', cx + w * 0.30, y + h * 0.52, w * 0.30, 32, '#1634cc', 'center', -Math.PI / 2);
    drawBoldText(g, 'HUGO', cx, y + h * 0.78, w * 0.26, 24, '#15181f');
  } else if (id === 'alpine') {
    g.fillStyle = '#0c3b8e';
    g.fillRect(x, y, w, h);
    // BWT hot-pink sidepod shoulders & nose tip
    g.fillStyle = '#ff74b8';
    g.fillRect(x, y, w, h * 0.11);
    g.fillRect(x, y + h * 0.40, w * 0.26, h * 0.36);
    g.fillRect(x + w * 0.74, y + h * 0.40, w * 0.26, h * 0.36);
    // Carbon rear taper
    g.fillStyle = '#15181f';
    g.fillRect(x, y + h * 0.78, w, h * 0.22);
    g.fillStyle = '#ff74b8';
    g.fillRect(cx - w * 0.02, y + h * 0.44, w * 0.04, h * 0.48);
    drawBoldText(g, driver.num, cx, y + h * 0.21, w * 0.22, 44, '#ffffff');
    drawBoldText(g, 'BWT', cx - w * 0.36, y + h * 0.58, w * 0.26, 32, '#0c3b8e', 'center', Math.PI / 2);
    drawBoldText(g, 'BWT', cx + w * 0.36, y + h * 0.58, w * 0.26, 32, '#0c3b8e', 'center', -Math.PI / 2);
    drawBoldText(g, 'ALPINE', cx, y + h * 0.68, w * 0.28, 22, '#ff74b8');
  } else if (id === 'haas') {
    g.fillStyle = '#f2f3f5';
    g.fillRect(x, y, w, h);
    // Carbon black sidepod flanks
    g.fillStyle = '#16181e';
    g.fillRect(x, y + h * 0.46, w * 0.22, h * 0.54);
    g.fillRect(x + w * 0.78, y + h * 0.46, w * 0.22, h * 0.54);
    // Razor-sharp crimson twin centerline stripes
    g.fillStyle = '#e10600';
    g.fillRect(cx - w * 0.06, y, w * 0.025, h);
    g.fillRect(cx + w * 0.035, y, w * 0.025, h);
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#e10600');
    drawBoldText(g, 'HAAS', cx - w * 0.36, y + h * 0.59, w * 0.30, 32, '#ffffff', 'center', Math.PI / 2);
    drawBoldText(g, 'HAAS', cx + w * 0.36, y + h * 0.59, w * 0.30, 32, '#ffffff', 'center', -Math.PI / 2);
    drawBoldText(g, 'MONEYGRAM', cx, y + h * 0.75, w * 0.34, 18, '#16181e');
  } else if (id === 'audi') {
    // Titanium silver front slicing diagonally into carbon-black rear + lava red wedge
    g.fillStyle = '#c4c8ce';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#15171c';
    g.beginPath();
    g.moveTo(x, y + h * 0.42); g.lineTo(x + w, y + h * 0.42);
    g.lineTo(x + w, y + h); g.lineTo(x, y + h);
    g.closePath(); g.fill();
    g.fillStyle = '#e2001a';
    g.beginPath();
    g.moveTo(x + w * 0.16, y + h * 0.62); g.lineTo(cx, y + h * 0.48); g.lineTo(x + w * 0.84, y + h * 0.62);
    g.lineTo(x + w * 0.84, y + h * 0.96); g.lineTo(x + w * 0.16, y + h * 0.96);
    g.closePath(); g.fill();
    drawFourRings(g, cx, y + h * 0.09, 10, '#16181f');
    drawFourRings(g, cx, y + h * 0.73, 18, '#ffffff');
    drawBoldText(g, driver.num, cx, y + h * 0.21, w * 0.22, 44, '#e2001a');
    drawBoldText(g, 'REVOLUT', cx - w * 0.32, y + h * 0.54, w * 0.30, 24, '#ffffff', 'center', Math.PI / 2);
    drawBoldText(g, 'REVOLUT', cx + w * 0.32, y + h * 0.54, w * 0.30, 24, '#ffffff', 'center', -Math.PI / 2);
  } else if (id === 'williams') {
    g.fillStyle = '#08215c';
    g.fillRect(x, y, w, h);
    // Iconic Duracell copper-top airbox crown
    g.fillStyle = '#c87533';
    g.fillRect(cx - w * 0.12, y + h * 0.44, w * 0.24, h * 0.12);
    g.fillStyle = '#12151a';
    g.fillRect(cx - w * 0.12, y + h * 0.56, w * 0.24, h * 0.18);
    // Electric cyan racing pinstripes
    g.fillStyle = '#00a8e8';
    g.fillRect(cx - w * 0.26, y + h * 0.38, w * 0.025, h * 0.58);
    g.fillRect(cx + w * 0.235, y + h * 0.38, w * 0.025, h * 0.58);
    g.fillRect(cx - w * 0.05, y + h * 0.02, w * 0.10, h * 0.09);
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#ffffff');
    drawBoldText(g, 'ATLASSIAN', cx - w * 0.35, y + h * 0.58, w * 0.34, 22, '#00a8e8', 'center', Math.PI / 2);
    drawBoldText(g, 'ATLASSIAN', cx + w * 0.35, y + h * 0.58, w * 0.34, 22, '#00a8e8', 'center', -Math.PI / 2);
  } else if (id === 'astonmartin') {
    g.fillStyle = '#00594f';
    g.fillRect(x, y, w, h);
    // Razor-sharp lime-yellow racing pinstripes
    g.fillStyle = '#cedc00';
    g.fillRect(cx - w * 0.025, y, w * 0.05, h * 0.12);
    g.fillRect(cx - w * 0.24, y + h * 0.38, w * 0.022, h * 0.58);
    g.fillRect(cx + w * 0.218, y + h * 0.38, w * 0.022, h * 0.58);
    g.fillRect(cx - w * 0.18, y + h * 0.44, w * 0.36, h * 0.018);
    // Winged nose bar emblem
    g.fillStyle = '#f8f9fa';
    g.fillRect(cx - w * 0.10, y + h * 0.09, w * 0.20, h * 0.022);
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#cedc00');
    drawBoldText(g, 'ARAMCO', cx - w * 0.35, y + h * 0.58, w * 0.34, 26, '#ffffff', 'center', Math.PI / 2);
    drawBoldText(g, 'ARAMCO', cx + w * 0.35, y + h * 0.58, w * 0.34, 26, '#ffffff', 'center', -Math.PI / 2);
    drawBoldText(g, 'VALVOLINE', cx, y + h * 0.77, w * 0.28, 19, '#cedc00');
  } else {
    // Cadillac & fallback
    g.fillStyle = c0;
    g.fillRect(x, y, w, h);
    g.fillStyle = c1;
    g.fillRect(x, y + h * 0.42, w * 0.22, h * 0.44);
    g.fillRect(x + w * 0.78, y + h * 0.42, w * 0.22, h * 0.44);
    g.fillStyle = c2;
    g.fillRect(cx - w * 0.04, y, w * 0.08, h * 0.96);
    g.fillRect(x + w * 0.22, y + h * 0.42, w * 0.02, h * 0.46);
    g.fillRect(x + w * 0.76, y + h * 0.42, w * 0.02, h * 0.46);
    drawBoldText(g, driver.num, cx, y + h * 0.20, w * 0.22, 44, '#ffffff');
    drawBoldText(g, sp.sidepod, cx - w * 0.36, y + h * 0.62, w * 0.30, 28, '#111419', 'center', Math.PI / 2);
    drawBoldText(g, sp.sidepod, cx + w * 0.36, y + h * 0.62, w * 0.30, 28, '#111419', 'center', -Math.PI / 2);
  }

  // Optional team brand crest on engine cover if loaded
  if (logo) {
    const [lw, lh] = fitImg(logo, w * 0.16, h * 0.10);
    if (isFull) {
      g.drawImage(logo, cx - lw * 0.5, y + h * 0.32 - lh * 0.5, lw, lh);
    } else {
      g.drawImage(logo, cx - lw * 0.5, y + h * 0.32 - lh * 0.5, lw, lh);
    }
  }

  g.restore();
}

/** Draw one horizontal sidepod/engine-cover strip (512x256). dir = 1 for left (tail->nose), -1 for right (nose->tail). */
function drawSideStrip(g, x, y, w, h, team, driver, dir) {
  const [c0, c1, c2] = team.livery || [team.color || '#222', '#181a20', team.color || '#fff'];
  const sp = team.sponsors || { sidepod: team.name.toUpperCase(), wing: 'F1', nose: 'PIRELLI' };
  const id = team.id || '';

  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // Base fill
  g.fillStyle = id === 'mercedes' ? '#1a1d24' : id === 'redbull' ? '#132248' : id === 'williams' ? '#08215c' : c0;
  g.fillRect(x, y, w, h);

  // Diagonal racing color blocks mirrored correctly so nose aligns with nose!
  const mapU = (u) => (dir > 0 ? x + w * u : x + w * (1 - u));

  // Secondary nose/rear wedge
  g.fillStyle = id === 'mclaren' ? '#15181e' : id === 'mercedes' ? '#c9ced6' : c1;
  g.beginPath();
  if (id === 'mercedes') {
    g.moveTo(mapU(0.45), y); g.lineTo(mapU(1.0), y); g.lineTo(mapU(1.0), y + h); g.lineTo(mapU(0.55), y + h);
  } else if (id === 'mclaren') {
    g.moveTo(mapU(0.0), y); g.lineTo(mapU(0.48), y); g.lineTo(mapU(0.32), y + h); g.lineTo(mapU(0.0), y + h);
  } else {
    g.moveTo(mapU(0.0), y); g.lineTo(mapU(0.34), y); g.lineTo(mapU(0.22), y + h); g.lineTo(mapU(0.0), y + h);
  }
  g.closePath(); g.fill();

  // Accent pinstripe slash sweeping front-to-rear
  g.fillStyle = id === 'mercedes' ? '#27f4d2' : id === 'astonmartin' ? '#cedc00' : id === 'alpine' ? '#ff74b8' : c2;
  g.beginPath();
  g.moveTo(mapU(0.0), y + h * 0.56);
  g.lineTo(mapU(1.0), y + h * 0.38);
  g.lineTo(mapU(1.0), y + h * 0.48);
  g.lineTo(mapU(0.0), y + h * 0.68);
  g.closePath(); g.fill();

  // Lower carbon undercut skirt
  g.fillStyle = '#121418';
  g.fillRect(x, y + h * 0.82, w, h * 0.18);

  // Text always drawn normal left-to-right inside clean flat vertical flank / shark fin!
  const textCol = id === 'mercedes' ? '#27f4d2' : id === 'mclaren' ? '#ffffff' : id === 'redbull' ? '#ffcc00' : textOn(c0);
  const sideSponsorX = x + w * (dir > 0 ? 0.56 : 0.44);
  drawBoldText(g, sp.sidepod, sideSponsorX, y + h * 0.62, w * 0.44, 44, textCol);

  // Crisp Driver Number + 3-letter code on flat vertical engine cover/shark fin
  const finX = x + w * (dir > 0 ? 0.19 : 0.81);
  const numCol = id === 'ferrari' || id === 'mclaren' || id === 'haas' || id === 'racingbulls' ? textOn(c1) : '#ffffff';
  drawBoldText(g, driver.num, finX, y + h * 0.26, w * 0.22, 52, numCol);
  drawBoldText(g, driver.code, finX, y + h * 0.50, w * 0.20, 20, numCol);

  g.restore();
}

/** Draw 3-strip team wing/endplate cell (512x512). */
function drawWingCell(g, x, y, w, h, team) {
  const [c0, c1, c2] = team.livery || [team.color || '#222', '#181a20', team.color || '#fff'];
  const sp = team.sponsors || { sidepod: team.name.toUpperCase(), wing: 'F1', nose: 'PIRELLI' };
  const id = team.id || '';

  const rearLabelMap = {
    mercedes: 'PETRONAS', ferrari: 'HP', redbull: 'ORACLE', mclaren: 'OKX',
    racingbulls: 'VISA', alpine: 'BWT', haas: 'MONEYGRAM', audi: 'AUDI',
    williams: 'ATLASSIAN', astonmartin: 'ARAMCO', cadillac: 'CADILLAC',
  };
  const rearBgMap = {
    mercedes: '#16191f', ferrari: '#dc0000', redbull: '#132248', mclaren: '#16181e',
    racingbulls: '#1634cc', alpine: '#ff74b8', haas: '#f2f3f5', audi: '#e2001a',
    williams: '#08215c', astonmartin: '#00594f', cadillac: '#111216',
  };
  const rearFgMap = {
    mercedes: '#27f4d2', ferrari: '#ffffff', redbull: '#ffcc00', mclaren: '#ff8000',
    racingbulls: '#ffffff', alpine: '#0c3b8e', haas: '#e10600', audi: '#ffffff',
    williams: '#00a8e8', astonmartin: '#cedc00', cadillac: '#c9a14a',
  };

  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // Strip 1 (0.00..0.33): Rear Wing Mainplane & DRS Flap (compact centered wordmark + slim 6px stripes)
  const h1 = h * 0.33;
  const rBg = rearBgMap[id] || c0;
  const rFg = rearFgMap[id] || textOn(rBg);
  g.fillStyle = rBg;
  g.fillRect(x, y, w, h1);
  g.fillStyle = rFg;
  g.fillRect(x, y + 6, w, 6);
  g.fillRect(x, y + h1 - 12, w, 6);
  drawBoldText(g, rearLabelMap[id] || sp.sidepod, x + w * 0.5, y + h1 * 0.51, w * 0.82, 58, rFg);

  // Strip 2 (0.34..0.66): Rear & Front Wing Endplates
  const y2 = y + h * 0.34, h2 = h * 0.32;
  g.fillStyle = id === 'mercedes' ? '#27f4d2' : id === 'ferrari' ? '#dc0000' : id === 'mclaren' ? '#ff8000' : id === 'astonmartin' ? '#cedc00' : c2;
  g.fillRect(x, y2, w, h2);
  g.fillStyle = '#14171d';
  g.beginPath();
  g.moveTo(x, y2 + h2 * 0.65); g.lineTo(x + w, y2 + h2 * 0.28);
  g.lineTo(x + w, y2 + h2); g.lineTo(x, y2 + h2);
  g.closePath(); g.fill();
  const epFg = lum(g.fillStyle) > 0.45 ? '#111418' : '#ffffff';
  drawBoldText(g, sp.wing, x + w * 0.5, y2 + h2 * 0.40, w * 0.84, 58, epFg === '#111418' ? '#111418' : '#ffffff');
  drawBoldText(g, team.name.toUpperCase(), x + w * 0.5, y2 + h2 * 0.80, w * 0.82, 30, '#e8ecf2');

  // Strip 3 (0.67..1.00): Front Wing Flaps & Aero Trim
  const y3 = y + h * 0.67, h3 = h * 0.33;
  const fgGrad = g.createLinearGradient(x, y3, x, y3 + h3);
  fgGrad.addColorStop(0.0, c0);
  fgGrad.addColorStop(0.75, '#181b22');
  fgGrad.addColorStop(1.0, '#121418');
  g.fillStyle = fgGrad;
  g.fillRect(x, y3, w, h3);
  g.fillStyle = c2;
  g.fillRect(x, y3 + 6, w, 12);
  drawBoldText(g, sp.nose, x + w * 0.5, y3 + h3 * 0.54, w * 0.82, 58, textOn(c0));

  g.restore();
}

function getOrBuildAtlases(teams, brand) {
  const key = `${teams.map((t) => t.id || t.name).join(',')}|${brand ? 1 : 0}`;
  const cached = atlasCache.get(key);
  if (cached) return cached;

  const COLS = 4, TOP_ROWS = 6, WING_ROWS = 3;
  const CW = 512, CH = 512;
  const rosterLen = Math.min(COLS * TOP_ROWS, teams.length * 2);

  const makeCanvas = (cw, ch) => {
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    return { c, g: c.getContext('2d'), t };
  };

  const top = makeCanvas(COLS * CW, TOP_ROWS * CH);
  const side = makeCanvas(COLS * CW, TOP_ROWS * CH);
  const wing = makeCanvas(COLS * CW, WING_ROWS * CH);
  const logoCache = new Map();

  const renderCar = (i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const x = col * CW, y = row * CH;
    const team = teams[i % teams.length];
    const dIdx = Math.floor(i / teams.length);
    const driver = team.drivers?.[dIdx] || { num: i + 1, code: team.name.slice(0, 3).toUpperCase() };
    const isFull = !!brand?.fullColor?.includes(team.id);
    drawTopCell(top.g, x, y, CW, CH, team, driver, logoCache.get(team.id) || null, isFull);
    drawSideStrip(side.g, x, y, CW, CH * 0.5, team, driver, -1);
    drawSideStrip(side.g, x, y + CH * 0.5, CW, CH * 0.5, team, driver, 1);
  };

  for (let i = 0; i < rosterLen; i++) renderCar(i);
  for (let ti = 0; ti < Math.min(COLS * WING_ROWS, teams.length); ti++) {
    drawWingCell(wing.g, (ti % COLS) * CW, Math.floor(ti / COLS) * CH, CW, CH, teams[ti]);
  }
  top.t.needsUpdate = true;
  side.t.needsUpdate = true;
  wing.t.needsUpdate = true;

  if (brand?.teams) {
    for (const team of teams) {
      const file = brand.teams[team.id];
      if (!file) continue;
      const img = new Image();
      img.onload = () => {
        logoCache.set(team.id, img);
        for (let i = 0; i < rosterLen; i++) {
          if (teams[i % teams.length] === team) renderCar(i);
        }
        top.t.needsUpdate = true;
      };
      img.src = './brand/' + file;
    }
  }

  const entry = { topTex: top.t, sideTex: side.t, wingTex: wing.t };
  atlasCache.set(key, entry);
  return entry;
}

function boxVecs(b, fallbackMin, fallbackMax) {
  return {
    min: new THREE.Vector3(...(b?.min || fallbackMin)),
    max: new THREE.Vector3(...(b?.max || fallbackMax)),
  };
}

/**
 * Create object-space projected PBR materials for all 6 Formula F226 livery mesh groups.
 * All materials include integrated uNight floodlit illumination.
 */
export function createGLBLiveryMaterials(teams, brand = null, bounds = {}) {
  const { topTex, sideTex, wingTex } = getOrBuildAtlases(teams, brand);

  // 1) Main BodyLivery: satin-matte authentic F1 paint blending top-down + left/right side atlases (aCarIdx)
  const bPaint = boxVecs(bounds.paint, [-0.95, 0.12, -2.5], [0.95, 1.05, 2.5]);
  const paint = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.44,
    metalness: 0.14,
    clearcoat: 0.22,
    clearcoatRoughness: 0.38,
    envMapIntensity: 0.55,
  });
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.uTopMap = { value: topTex };
    shader.uniforms.uSideMap = { value: sideTex };
    shader.uniforms.uMin = { value: bPaint.min };
    shader.uniforms.uMax = { value: bPaint.max };
    shader.uniforms.uNight = night;
    shader.vertexShader = `
      attribute float aCarIdx;
      varying vec3 vLivPos;
      varying vec3 vLivNrm;
      varying float vLivIdx;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vLivPos = position;
       vLivNrm = normal;
       vLivIdx = aCarIdx;`
    );
    shader.fragmentShader = `
      uniform sampler2D uTopMap;
      uniform sampler2D uSideMap;
      uniform vec3 uMin;
      uniform vec3 uMax;
      uniform float uNight;
      varying vec3 vLivPos;
      varying vec3 vLivNrm;
      varying float vLivIdx;
    ` + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        float ci = floor(vLivIdx + 0.5);
        float cCol = mod(ci, 4.0);
        float cRow = floor(ci / 4.0);
        vec3 span = max(vec3(0.01), uMax - uMin);
        float uTop = clamp((uMax.x - vLivPos.x) / span.x, 0.01, 0.99);
        float vTop = clamp((uMax.z - vLivPos.z) / span.z, 0.01, 0.99);
        vec2 topUv = vec2((cCol + uTop) / 4.0, (cRow + vTop) / 6.0);

        float zFrac = clamp((vLivPos.z - uMin.z) / span.z, 0.01, 0.99);
        float yFrac = clamp((uMax.y - vLivPos.y) / span.y, 0.01, 0.99);
        float isLeft = step(0.0, vLivNrm.x);
        float uSide = mix(zFrac, 1.0 - zFrac, isLeft);
        float vSide = mix(0.51 + yFrac * 0.48, 0.01 + yFrac * 0.48, isLeft);
        vec2 sideUv = vec2((cCol + uSide) / 4.0, (cRow + vSide) / 6.0);

        vec3 topCol = texture2D(uTopMap, topUv).rgb;
        vec3 sideCol = texture2D(uSideMap, sideUv).rgb;
        float sideW = smoothstep(0.56, 0.80, abs(normalize(vLivNrm).x));
        diffuseColor.rgb = mix(topCol, sideCol, sideW);
      }`
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += diffuseColor.rgb * uNight * 0.34;`
    );
  };
  paint.customProgramCacheKey = () => 'f226-liv-body-v1';

  // Helper for wingAtlas-projected team parts (aTeamIdx)
  const makeWingMat = (key, b, fallbackMin, fallbackMax, mode, physOpts) => {
    const bv = boxVecs(b, fallbackMin, fallbackMax);
    const mat = physOpts.clearcoat
      ? new THREE.MeshPhysicalMaterial({ color: '#ffffff', ...physOpts })
      : new THREE.MeshStandardMaterial({ color: '#ffffff', ...physOpts });

    const uvCode = mode === 'rearWing'
      ? `
        float xFrac = clamp((uMax.x - vLivPos.x) / span.x, 0.01, 0.99);
        float yFrac = clamp((uMax.y - vLivPos.y) / span.y, 0.01, 0.99);
        vec3 nn = normalize(vLivNrm);
        float lu = nn.z > 0.2 ? (1.0 - xFrac) : xFrac;
        float lv = 0.02 + yFrac * 0.29;`
      : mode === 'endplate'
        ? `
          float zFrac = clamp((vLivPos.z - uMin.z) / span.z, 0.01, 0.99);
          float yFrac = clamp((uMax.y - vLivPos.y) / span.y, 0.01, 0.99);
          float isLeft = step(0.0, vLivNrm.x);
          float lu = mix(zFrac, 1.0 - zFrac, isLeft);
          float lv = 0.355 + yFrac * 0.29;`
        : `
          float xFrac = clamp((uMax.x - vLivPos.x) / span.x, 0.01, 0.99);
          float zFrac = clamp((uMax.z - vLivPos.z) / span.z, 0.01, 0.99);
          float lu = xFrac;
          float lv = 0.685 + zFrac * 0.30;`;

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWingMap = { value: wingTex };
      shader.uniforms.uMin = { value: bv.min };
      shader.uniforms.uMax = { value: bv.max };
      shader.uniforms.uNight = night;
      shader.vertexShader = `
        attribute float aTeamIdx;
        varying vec3 vLivPos;
        varying vec3 vLivNrm;
        varying float vTeamIdx;
      ` + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vLivPos = position;
         vLivNrm = normal;
         vTeamIdx = aTeamIdx;`
      );
      shader.fragmentShader = `
        uniform sampler2D uWingMap;
        uniform vec3 uMin;
        uniform vec3 uMax;
        uniform float uNight;
        varying vec3 vLivPos;
        varying vec3 vLivNrm;
        varying float vTeamIdx;
      ` + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float ti = floor(vTeamIdx + 0.5);
          float tCol = mod(ti, 4.0);
          float tRow = floor(ti / 4.0);
          vec3 span = max(vec3(0.01), uMax - uMin);
          ${uvCode}
          vec2 wUv = vec2((tCol + lu) / 4.0, (tRow + lv) / 3.0);
          diffuseColor.rgb = texture2D(uWingMap, wUv).rgb;
        }`
      ).replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += diffuseColor.rgb * uNight * 0.32;`
      );
    };
    mat.customProgramCacheKey = () => `f226-liv-${key}-v1`;
    return mat;
  };

  return {
    paint,
    rearWing: makeWingMat('rw', bounds.rearWing, [-0.55, 0.72, -2.6], [0.55, 1.05, -2.0], 'rearWing',
      { roughness: 0.46, metalness: 0.14, clearcoat: 0.18, clearcoatRoughness: 0.40, envMapIntensity: 0.50 }),
    rearEndplate: makeWingMat('rep', bounds.rearEndplate, [-0.58, 0.40, -2.7], [0.58, 1.05, -1.9], 'endplate',
      { roughness: 0.48, metalness: 0.16, envMapIntensity: 0.50 }),
    frontEndplate: makeWingMat('fep', bounds.frontEndplate, [-0.95, 0.08, 2.0], [0.95, 0.45, 3.0], 'endplate',
      { roughness: 0.48, metalness: 0.16, envMapIntensity: 0.50 }),
    frontWing: makeWingMat('fw', bounds.frontWing, [-0.95, 0.06, 2.1], [0.95, 0.35, 3.0], 'frontWing',
      { roughness: 0.46, metalness: 0.14, clearcoat: 0.18, clearcoatRoughness: 0.40, envMapIntensity: 0.50 }),
    aero: makeWingMat('aero', bounds.aero, [-0.95, 0.12, -1.8], [0.95, 0.75, 2.6], 'frontWing',
      { roughness: 0.46, metalness: 0.14, clearcoat: 0.18, clearcoatRoughness: 0.40, envMapIntensity: 0.50 }),
  };
}
