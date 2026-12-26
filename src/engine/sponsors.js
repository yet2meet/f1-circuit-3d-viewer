import * as THREE from 'three';
import { canvasTex } from './util.js';

/**
 * 内部纹理缓存：按类型 + 参数复用 CanvasTexture，避免重复绘制与浪费显存
 */
const texCache = new Map();
function cachedTex(key, factory) {
  if (texCache.has(key)) return texCache.get(key);
  const tex = factory();
  texCache.set(key, tex);
  return tex;
}

/**
 * 2026 F1 各分站冠名赞助、区域赞助商与赛事视觉信息（覆盖全部 10 条赛道 ID）
 */
export const CIRCUIT_BRANDING = {
  sh: {
    city: 'SHANGHAI',
    gp: 'CHINESE GRAND PRIX',
    titleSponsor: 'heineken',
    titleLabel: 'HEINEKEN CHINESE GRAND PRIX',
    accent: '#e10600',
    secondary: '#005a2b',
    year: '2026',
    partners: ['heineken', 'lenovo', 'aramco', 'pirelli', 'tagheuer', 'dhl', 'qatar', 'f1', 'msc', 'aws'],
    gantries: ['heineken', 'lenovo', 'aramco', 'pirelli', 'tagheuer', 'dhl'],
    led: [
      { bg: '#005a2b', fg: '#ffffff', text: 'HEINEKEN 0.0' },
      { bg: '#e2231a', fg: '#ffffff', text: 'LENOVO' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 SHANGHAI 2026' },
    ],
    runoff: [
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
      { label: 'HEINEKEN 0.0', bg: '#005a2b', fg: '#ffffff' },
      { label: 'LENOVO', bg: '#e2231a', fg: '#ffffff' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'SHANGHAI', bg: '#111827', fg: '#ffffff' },
    ],
  },
  sg: {
    city: 'SINGAPORE',
    gp: 'SINGAPORE GRAND PRIX',
    titleSponsor: 'singaporeair',
    titleLabel: 'SINGAPORE AIRLINES NIGHT RACE',
    accent: '#f2a900',
    secondary: '#0d2149',
    year: '2026',
    partners: ['singaporeair', 'heinekensilver', 'aramco', 'qatar', 'tagheuer', 'dhl', 'crypto', 'f1', 'pirelli', 'aws'],
    gantries: ['singaporeair', 'heinekensilver', 'aramco', 'qatar', 'tagheuer', 'dhl'],
    led: [
      { bg: '#0d2149', fg: '#f2a900', text: 'SINGAPORE AIRLINES' },
      { bg: '#dce5ee', fg: '#007041', text: 'HEINEKEN SILVER' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#061121', fg: '#1199fa', text: 'CRYPTO.COM' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 SINGAPORE 2026' },
    ],
    runoff: [
      { label: 'SINGAPORE AIR', bg: '#0d2149', fg: '#f2a900' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
      { label: 'HEINEKEN', bg: '#dce5ee', fg: '#007041' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'QATAR AIRWAYS', bg: '#5c0632', fg: '#ffffff' },
      { label: 'SINGAPORE', bg: '#111827', fg: '#ffffff' },
    ],
  },
  mc: {
    city: 'MONACO',
    gp: 'GRAND PRIX DE MONACO',
    titleSponsor: 'tagheuer',
    titleLabel: 'TAG HEUER GRAND PRIX DE MONACO',
    accent: '#d4af37',
    secondary: '#c4001c',
    year: '2026',
    partners: ['tagheuer', 'louisvuitton', 'moet', 'aramco', 'pirelli', 'msc', 'heineken', 'f1', 'dhl', 'crypto'],
    gantries: ['tagheuer', 'louisvuitton', 'moet', 'aramco', 'pirelli', 'msc'],
    led: [
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#1b1410', fg: '#d4af37', text: 'LOUIS VUITTON' },
      { bg: '#f6f1e6', fg: '#b88c32', text: 'MOËT & CHANDON' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI' },
      { bg: '#0a1e46', fg: '#ffffff', text: 'MSC CRUISES' },
      { bg: '#005a2b', fg: '#ffffff', text: 'HEINEKEN 0.0' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 MONACO 2026' },
    ],
    runoff: [
      { label: 'TAG HEUER', bg: '#0e1116', fg: '#ffffff' },
      { label: 'LOUIS VUITTON', bg: '#1b1410', fg: '#d4af37' },
      { label: 'MOËT', bg: '#f6f1e6', fg: '#b88c32' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'MONACO', bg: '#c4001c', fg: '#ffffff' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  at: {
    city: 'SPIELBERG',
    gp: 'AUSTRIAN GRAND PRIX',
    titleSponsor: 'msc',
    titleLabel: 'MSC CRUISES AUSTRIAN GRAND PRIX',
    accent: '#e10600',
    secondary: '#0a1e46',
    year: '2026',
    partners: ['msc', 'redbull', 'bwt', 'aramco', 'pirelli', 'dhl', 'heineken', 'f1', 'tagheuer', 'aws'],
    gantries: ['msc', 'redbull', 'bwt', 'aramco', 'pirelli', 'dhl'],
    led: [
      { bg: '#0a1e46', fg: '#ffffff', text: 'MSC CRUISES' },
      { bg: '#121f45', fg: '#ffcf00', text: 'RED BULL' },
      { bg: '#e85ca3', fg: '#ffffff', text: 'BWT' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#005a2b', fg: '#ffffff', text: 'HEINEKEN 0.0' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 AUSTRIA 2026' },
    ],
    runoff: [
      { label: 'RED BULL', bg: '#121f45', fg: '#ffcf00' },
      { label: 'MSC CRUISES', bg: '#0a1e46', fg: '#ffffff' },
      { label: 'BWT', bg: '#e85ca3', fg: '#ffffff' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'AUSTRIA', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  gb: {
    city: 'SILVERSTONE',
    gp: 'BRITISH GRAND PRIX',
    titleSponsor: 'qatar',
    titleLabel: 'QATAR AIRWAYS BRITISH GRAND PRIX',
    accent: '#e10600',
    secondary: '#5c0632',
    year: '2026',
    partners: ['qatar', 'pirelli', 'aramco', 'santander', 'aws', 'dhl', 'lenovo', 'f1', 'tagheuer', 'heineken'],
    gantries: ['qatar', 'pirelli', 'aramco', 'santander', 'aws', 'dhl'],
    led: [
      { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#ec0000', fg: '#ffffff', text: 'SANTANDER' },
      { bg: '#232f3e', fg: '#ff9900', text: 'AWS INSIGHTS' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#e2231a', fg: '#ffffff', text: 'LENOVO' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 SILVERSTONE 2026' },
    ],
    runoff: [
      { label: 'QATAR AIRWAYS', bg: '#5c0632', fg: '#ffffff' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'SANTANDER', bg: '#ec0000', fg: '#ffffff' },
      { label: 'AWS', bg: '#232f3e', fg: '#ff9900' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'SILVERSTONE', bg: '#111827', fg: '#ffffff' },
    ],
  },
  jp: {
    city: 'SUZUKA',
    gp: 'JAPANESE GRAND PRIX',
    titleSponsor: 'lenovo',
    titleLabel: 'LENOVO JAPANESE GRAND PRIX',
    accent: '#e2231a',
    secondary: '#11141a',
    year: '2026',
    partners: ['lenovo', 'honda', 'pirelli', 'aramco', 'dhl', 'tagheuer', 'msc', 'f1', 'qatar', 'aws'],
    gantries: ['lenovo', 'honda', 'pirelli', 'aramco', 'dhl', 'tagheuer'],
    led: [
      { bg: '#e2231a', fg: '#ffffff', text: 'LENOVO' },
      { bg: '#f8f9fa', fg: '#e10600', text: 'HONDA' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#0a1e46', fg: '#ffffff', text: 'MSC CRUISES' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 SUZUKA 2026' },
    ],
    runoff: [
      { label: 'HONDA', bg: '#f8f9fa', fg: '#e10600' },
      { label: 'LENOVO', bg: '#e2231a', fg: '#ffffff' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'SUZUKA', bg: '#111827', fg: '#ffffff' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  it: {
    city: 'MONZA',
    gp: 'GRAN PREMIO D’ITALIA',
    titleSponsor: 'pirelli',
    titleLabel: 'PIRELLI GRAN PREMIO D’ITALIA',
    accent: '#ffd200',
    secondary: '#d40000',
    year: '2026',
    partners: ['pirelli', 'msc', 'santander', 'aramco', 'tagheuer', 'heineken', 'dhl', 'f1', 'louisvuitton', 'aws'],
    gantries: ['pirelli', 'msc', 'santander', 'aramco', 'tagheuer', 'heineken'],
    led: [
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#0a1e46', fg: '#ffffff', text: 'MSC CRUISES' },
      { bg: '#ec0000', fg: '#ffffff', text: 'SANTANDER' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#005a2b', fg: '#ffffff', text: 'HEINEKEN 0.0' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 MONZA 2026' },
    ],
    runoff: [
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'SANTANDER', bg: '#ec0000', fg: '#ffffff' },
      { label: 'MSC CRUISES', bg: '#0a1e46', fg: '#ffffff' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'MONZA', bg: '#008c45', fg: '#ffffff' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  au: {
    city: 'MELBOURNE',
    gp: 'AUSTRALIAN GRAND PRIX',
    titleSponsor: 'louisvuitton',
    titleLabel: 'LOUIS VUITTON AUSTRALIAN GRAND PRIX',
    accent: '#00a878',
    secondary: '#1c1410',
    year: '2026',
    partners: ['louisvuitton', 'qatar', 'pirelli', 'aramco', 'tagheuer', 'heineken', 'dhl', 'f1', 'aws', 'crypto'],
    gantries: ['louisvuitton', 'qatar', 'pirelli', 'aramco', 'tagheuer', 'heineken'],
    led: [
      { bg: '#1b1410', fg: '#d4af37', text: 'LOUIS VUITTON' },
      { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#005a2b', fg: '#ffffff', text: 'HEINEKEN 0.0' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 MELBOURNE 2026' },
    ],
    runoff: [
      { label: 'LOUIS VUITTON', bg: '#1b1410', fg: '#d4af37' },
      { label: 'QATAR AIRWAYS', bg: '#5c0632', fg: '#ffffff' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'MELBOURNE', bg: '#00a878', fg: '#ffffff' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  lv: {
    city: 'LAS VEGAS',
    gp: 'LAS VEGAS GRAND PRIX',
    titleSponsor: 'heinekensilver',
    titleLabel: 'HEINEKEN SILVER LAS VEGAS GRAND PRIX',
    accent: '#e20074',
    secondary: '#006fcf',
    year: '2026',
    partners: ['heinekensilver', 'tmobile', 'amex', 'pirelli', 'aramco', 'crypto', 'aws', 'f1', 'tagheuer', 'dhl'],
    gantries: ['heinekensilver', 'tmobile', 'amex', 'pirelli', 'aramco', 'crypto'],
    led: [
      { bg: '#dce5ee', fg: '#007041', text: 'HEINEKEN SILVER' },
      { bg: '#e20074', fg: '#ffffff', text: 'T-MOBILE' },
      { bg: '#006fcf', fg: '#ffffff', text: 'AMERICAN EXPRESS' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#061121', fg: '#1199fa', text: 'CRYPTO.COM' },
      { bg: '#232f3e', fg: '#ff9900', text: 'AWS INSIGHTS' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 LAS VEGAS 2026' },
    ],
    runoff: [
      { label: 'T-MOBILE', bg: '#e20074', fg: '#ffffff' },
      { label: 'HEINEKEN', bg: '#dce5ee', fg: '#007041' },
      { label: 'AMEX', bg: '#006fcf', fg: '#ffffff' },
      { label: 'CRYPTO.COM', bg: '#061121', fg: '#1199fa' },
      { label: 'LAS VEGAS', bg: '#111827', fg: '#ff0055' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
  ae: {
    city: 'ABU DHABI',
    gp: 'ABU DHABI GRAND PRIX',
    titleSponsor: 'etihad',
    titleLabel: 'ETIHAD AIRWAYS ABU DHABI GRAND PRIX',
    accent: '#c9a14a',
    secondary: '#1a1612',
    year: '2026',
    partners: ['etihad', 'aramco', 'qatar', 'pirelli', 'dhl', 'tagheuer', 'crypto', 'f1', 'louisvuitton', 'aws'],
    gantries: ['etihad', 'aramco', 'qatar', 'pirelli', 'dhl', 'tagheuer'],
    led: [
      { bg: '#1a1612', fg: '#c9a14a', text: 'ETIHAD AIRWAYS' },
      { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
      { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
      { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
      { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
      { bg: '#0e1116', fg: '#ffffff', text: 'TAG HEUER' },
      { bg: '#061121', fg: '#1199fa', text: 'CRYPTO.COM' },
      { bg: '#e10600', fg: '#ffffff', text: 'F1 ABU DHABI 2026' },
    ],
    runoff: [
      { label: 'ETIHAD', bg: '#1a1612', fg: '#c9a14a' },
      { label: 'ARAMCO', bg: '#06202e', fg: '#2ee59d' },
      { label: 'PIRELLI', bg: '#ffd200', fg: '#d40000' },
      { label: 'QATAR AIRWAYS', bg: '#5c0632', fg: '#ffffff' },
      { label: 'ABU DHABI', bg: '#0b192c', fg: '#00b4d8' },
      { label: 'FORMULA 1', bg: '#e10600', fg: '#ffffff' },
    ],
  },
};

function getBranding(circuitId) {
  return CIRCUIT_BRANDING[circuitId] || CIRCUIT_BRANDING.sh;
}

function drawStar(c, cx, cy, spikes, outerR, innerR, fill) {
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
  c.lineTo(cx, cy - outerR);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

function drawF1Mark(c, x, y, h, color = '#ffffff') {
  const s = h / 40;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, 38);
  c.lineTo(28, 8);
  c.lineTo(90, 8);
  c.lineTo(80, 19);
  c.lineTo(35, 19);
  c.lineTo(17, 38);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(26, 38);
  c.lineTo(41, 22);
  c.lineTo(76, 22);
  c.lineTo(66, 32);
  c.lineTo(47, 32);
  c.lineTo(42, 38);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(76, 38);
  c.lineTo(106, 8);
  c.lineTo(128, 8);
  c.lineTo(98, 38);
  c.closePath();
  c.fill();
  c.restore();
}

function drawAramcoIcon(c, cx, cy, r) {
  const g = c.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#78be20');
  g.addColorStop(0.55, '#00a3e0');
  g.addColorStop(1, '#0067a5');
  c.save();
  c.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    c.save();
    c.rotate((i * Math.PI) / 4);
    c.beginPath();
    c.ellipse(0, -r * 0.56, r * 0.22, r * 0.42, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.restore();
  }
  c.beginPath();
  c.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  c.fillStyle = '#06202e';
  c.fill();
  c.restore();
}

function drawSponsorPanel(c, key, x, y, w, h, compact = false) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();

  const cx = x + w / 2;
  const cy = y + h / 2;
  // Derive typography and emblem sizing cleanly from panel height `h` so logos
  // are never vertically crushed or horizontally squashed; `maxWidth` guards narrow panels.
  const fs = h / 96;
  const padX = Math.max(10, h * 0.16);
  const safeW = Math.max(24, w - padX * 2);

  switch (key) {
    case 'singaporeair': {
      const g = c.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#0a1a3a');
      g.addColorStop(1, '#122c60');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      c.fillStyle = '#f2a900';
      c.fillRect(x, y + h - Math.max(3, h * 0.045), w, Math.max(3, h * 0.045));
      const bx = cx - Math.min(w * 0.3, h * 1.15);
      c.save();
      c.translate(bx, cy);
      c.fillStyle = '#f2a900';
      c.beginPath();
      c.moveTo(-h * 0.22, h * 0.18);
      c.quadraticCurveTo(0, -h * 0.04, h * 0.28, -h * 0.22);
      c.quadraticCurveTo(h * 0.08, h * 0.06, -h * 0.02, h * 0.24);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(-h * 0.12, h * 0.02);
      c.quadraticCurveTo(h * 0.06, -h * 0.18, h * 0.24, -h * 0.28);
      c.quadraticCurveTo(h * 0.02, -h * 0.06, -h * 0.12, h * 0.02);
      c.closePath();
      c.fill();
      c.restore();
      const tx = cx + h * 0.22;
      c.fillStyle = '#ffffff';
      c.font = `600 ${Math.round((compact ? 25 : 28) * fs)}px Georgia, serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('SINGAPORE', tx, cy - h * 0.15, safeW * 0.72);
      c.fillStyle = '#f2a900';
      c.font = `700 ${Math.round((compact ? 21 : 23) * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.fillText('AIRLINES', tx, cy + h * 0.18, safeW * 0.72);
      break;
    }

    case 'etihad': {
      c.fillStyle = '#1a1612';
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(201,161,74,0.22)';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.min(w * 0.22, h * 0.9), y);
      c.lineTo(x + Math.min(w * 0.1, h * 0.4), y + h);
      c.lineTo(x, y + h);
      c.closePath();
      c.fill();
      const cvX = x + Math.min(w * 0.12, h * 0.48);
      c.strokeStyle = '#c9a14a';
      c.lineWidth = Math.max(2, h * 0.028);
      c.beginPath();
      c.moveTo(cvX, y + h * 0.26);
      c.lineTo(cvX + h * 0.22, cy);
      c.lineTo(cvX, y + h * 0.74);
      c.stroke();
      const tx = cx + h * 0.12;
      c.fillStyle = '#c9a14a';
      c.font = `700 ${Math.round(32 * fs)}px Georgia, "Times New Roman", serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('ETIHAD', tx, cy - h * 0.13, safeW * 0.72);
      c.fillStyle = '#f3ebd8';
      c.font = `600 ${Math.round(17 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.fillText('AIRWAYS', tx, cy + h * 0.22, safeW * 0.72);
      break;
    }

    case 'moet': {
      c.fillStyle = '#f6f1e6';
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#b88c32';
      c.lineWidth = Math.max(2, h * 0.024);
      c.strokeRect(x + 6, y + 6, w - 12, h - 12);
      const crx = cx - Math.min(w * 0.34, h * 1.25);
      const cr = h * 0.14;
      c.fillStyle = '#b88c32';
      c.beginPath();
      c.moveTo(crx - cr, cy + cr * 0.7);
      c.lineTo(crx - cr * 1.25, cy - cr * 0.7);
      c.lineTo(crx - cr * 0.4, cy);
      c.lineTo(crx, cy - cr);
      c.lineTo(crx + cr * 0.4, cy);
      c.lineTo(crx + cr * 1.25, cy - cr * 0.7);
      c.lineTo(crx + cr, cy + cr * 0.7);
      c.closePath();
      c.fill();
      c.fillStyle = '#1c1814';
      c.font = `600 ${Math.round(28 * fs)}px Georgia, "Times New Roman", serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('MOËT & CHANDON', cx + h * 0.18, cy + 2, safeW * 0.74);
      break;
    }

    case 'redbull': {
      const g = c.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, '#0d1a3c');
      g.addColorStop(1, '#1a2f63');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      const sx = cx - Math.min(w * 0.24, h * 0.92);
      c.fillStyle = '#ffcf00';
      c.beginPath();
      c.arc(sx, cy, h * 0.28, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#db0a40';
      c.beginPath();
      c.moveTo(sx - h * 0.36, cy + h * 0.02);
      c.lineTo(sx - h * 0.04, cy - h * 0.08);
      c.lineTo(sx - h * 0.02, cy + h * 0.08);
      c.lineTo(sx - h * 0.24, cy + h * 0.14);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(sx + h * 0.36, cy + h * 0.02);
      c.lineTo(sx + h * 0.04, cy - h * 0.08);
      c.lineTo(sx + h * 0.02, cy + h * 0.08);
      c.lineTo(sx + h * 0.24, cy + h * 0.14);
      c.closePath();
      c.fill();
      c.fillStyle = '#db0a40';
      c.font = `900 ${Math.round(40 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Red Bull', cx + h * 0.38, cy + 2, safeW * 0.58);
      break;
    }

    case 'bwt': {
      const g = c.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#e85ca3');
      g.addColorStop(1, '#d83f8e');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.moveTo(x + w * 0.12, y);
      c.lineTo(x + w * 0.24, y);
      c.lineTo(x + w * 0.1, y + h);
      c.lineTo(x, y + h);
      c.closePath();
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = `900 ${Math.round(56 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('BWT', cx, cy + 2, safeW * 0.85);
      break;
    }

    case 'honda': {
      c.fillStyle = '#f8f9fa';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#e10600';
      const bar = Math.max(4, h * 0.06);
      c.fillRect(x, y, w, bar);
      c.fillRect(x, y + h - bar, w, bar);
      c.font = `900 ${Math.round(48 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('HONDA', cx, cy + 2, safeW * 0.86);
      break;
    }

    case 'tmobile': {
      c.fillStyle = '#e20074';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#ffffff';
      const sq = Math.max(5, h * 0.09);
      const off = Math.min(w * 0.36, h * 1.28);
      c.fillRect(cx - off - sq / 2, cy - sq / 2, sq, sq);
      c.fillRect(cx + off - sq / 2, cy - sq / 2, sq, sq);
      c.font = `900 ${Math.round(42 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('T-Mobile', cx, cy + 2, safeW * 0.72);
      break;
    }

    case 'amex': {
      c.fillStyle = '#006fcf';
      c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      c.lineWidth = Math.max(2, h * 0.024);
      c.strokeRect(x + 8, y + 8, w - 16, h - 16);
      c.fillStyle = '#ffffff';
      c.font = `900 ${Math.round(28 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('AMERICAN', cx, cy - h * 0.15, safeW * 0.84);
      c.fillText('EXPRESS', cx, cy + h * 0.18, safeW * 0.84);
      break;
    }

    case 'heinekensilver': {
      const g = c.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#eef3f8');
      g.addColorStop(0.5, '#dce5ee');
      g.addColorStop(1, '#c3d3e3');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      c.fillStyle = '#007041';
      c.fillRect(x, y + h - Math.max(4, h * 0.05), w, Math.max(4, h * 0.05));
      drawStar(c, cx - Math.min(w * 0.3, h * 1.12), cy, 5, h * 0.24, h * 0.1, '#e10600');
      const tx = cx + h * 0.2;
      c.fillStyle = '#007041';
      c.font = `700 ${Math.round(35 * fs)}px Georgia, "Times New Roman", serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Heineken', tx, cy - h * 0.13, safeW * 0.68);
      c.fillStyle = '#1b538a';
      c.font = `800 ${Math.round(18 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.fillText('SILVER', tx, cy + h * 0.22, safeW * 0.68);
      break;
    }

    case 'santander': {
      c.fillStyle = '#ec0000';
      c.fillRect(x, y, w, h);
      const fx = cx - Math.min(w * 0.32, h * 1.18);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(fx, cy + h * 0.26);
      c.bezierCurveTo(fx - h * 0.22, cy + h * 0.08, fx - h * 0.16, cy - h * 0.18, fx, cy - h * 0.28);
      c.bezierCurveTo(fx + h * 0.16, cy - h * 0.18, fx + h * 0.22, cy + h * 0.08, fx, cy + h * 0.26);
      c.fill();
      c.fillStyle = '#ec0000';
      c.beginPath();
      c.ellipse(fx, cy + h * 0.05, h * 0.055, h * 0.11, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.round(38 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Santander', cx + h * 0.22, cy + 2, safeW * 0.72);
      break;
    }

    case 'aramco': {
      c.fillStyle = '#06202e';
      c.fillRect(x, y, w, h);
      const grad = c.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, 'rgba(0,163,224,0.18)');
      grad.addColorStop(1, 'rgba(120,190,32,0.16)');
      c.fillStyle = grad;
      c.fillRect(x, y, w, h);
      const iconR = h * 0.26;
      const gap = h * 0.28;
      const textX = cx - gap;
      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.round(44 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('aramco', textX, cy + 2, safeW * 0.64);
      drawAramcoIcon(c, cx + Math.min(w * 0.3, h * 1.05), cy, iconR);
      break;
    }

    case 'pirelli': {
      c.fillStyle = '#ffd200';
      c.fillRect(x, y, w, h);
      const bw = Math.min(safeW * 0.86, h * 3.1);
      const bh = h * 0.62;
      const bx = cx - bw / 2;
      const by = cy - bh / 2;
      c.fillStyle = '#d40000';
      c.fillRect(bx, by + bh * 0.08, bw, bh * 0.24);
      c.font = `italic 900 ${Math.round(48 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('PIRELLI', cx + 2, cy + bh * 0.14, safeW * 0.82);
      break;
    }

    case 'dhl': {
      c.fillStyle = '#ffcc00';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#d40511';
      const lineW = Math.min(w * 0.18, h * 0.72);
      for (let i = 0; i < 3; i++) {
        const ly = cy - h * 0.2 + i * h * 0.16;
        c.fillRect(x + 6, ly, lineW, h * 0.08);
        c.fillRect(x + w - lineW - 6, ly, lineW, h * 0.08);
      }
      c.font = `italic 900 ${Math.round(56 * fs)}px "Arial Black", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('DHL', cx, cy + 2, safeW * 0.58);
      break;
    }

    case 'heineken': {
      const g = c.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#006b34');
      g.addColorStop(1, '#00421e');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(x, y + h * 0.08, w, 2);
      c.fillRect(x, y + h * 0.9, w, 2);
      drawStar(c, cx - Math.min(w * 0.34, h * 1.2), cy, 5, h * 0.25, h * 0.1, '#e10600');
      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.round(38 * fs)}px Georgia, "Times New Roman", serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(compact ? 'Heineken' : 'Heineken 0.0', cx + h * 0.2, cy + 2, safeW * 0.72);
      break;
    }

    case 'tagheuer': {
      c.fillStyle = '#0e1116';
      c.fillRect(x, y, w, h);
      const sx = cx - Math.min(w * 0.33, h * 1.16);
      const sh = h * 0.54;
      const sw = sh * 0.85;
      c.beginPath();
      c.moveTo(sx - sw / 2, cy - sh / 2);
      c.lineTo(sx + sw / 2, cy - sh / 2);
      c.lineTo(sx + sw / 2, cy + sh * 0.12);
      c.lineTo(sx, cy + sh / 2);
      c.lineTo(sx - sw / 2, cy + sh * 0.12);
      c.closePath();
      c.fillStyle = '#006b3f';
      c.fill();
      c.beginPath();
      c.moveTo(sx - sw / 2, cy);
      c.lineTo(sx + sw / 2, cy);
      c.lineTo(sx + sw / 2, cy + sh * 0.12);
      c.lineTo(sx, cy + sh / 2);
      c.lineTo(sx - sw / 2, cy + sh * 0.12);
      c.closePath();
      c.fillStyle = '#e10600';
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = `800 ${Math.round(36 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('TAG HEUER', cx + h * 0.24, cy + 2, safeW * 0.7);
      break;
    }

    case 'qatar': {
      const g = c.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, '#4d042a');
      g.addColorStop(0.5, '#6b0a3b');
      g.addColorStop(1, '#4d042a');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      const ox = cx - Math.min(w * 0.36, h * 1.32);
      c.strokeStyle = '#ffffff';
      c.lineWidth = Math.max(2, h * 0.032);
      c.beginPath();
      c.arc(ox, cy, h * 0.22, Math.PI * 0.2, Math.PI * 1.45);
      c.stroke();
      c.beginPath();
      c.moveTo(ox - h * 0.1, cy - h * 0.18);
      c.lineTo(ox + h * 0.12, cy + h * 0.16);
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = `600 ${Math.round(29 * fs)}px Georgia, serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('QATAR AIRWAYS', cx + h * 0.2, cy + 2, safeW * 0.74);
      break;
    }

    case 'lenovo': {
      c.fillStyle = '#e2231a';
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(x, y, Math.min(w * 0.06, h * 0.22), h);
      c.fillStyle = '#ffffff';
      c.font = `800 ${Math.round(46 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Lenovo', cx, cy + 2, safeW * 0.82);
      break;
    }

    case 'msc': {
      c.fillStyle = '#0a1e46';
      c.fillRect(x, y, w, h);
      drawStar(c, cx - Math.min(w * 0.35, h * 1.24), cy, 4, h * 0.25, h * 0.08, '#ffffff');
      c.fillStyle = '#ffffff';
      c.font = `800 ${Math.round(34 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('MSC CRUISES', cx + h * 0.2, cy + 2, safeW * 0.72);
      break;
    }

    case 'aws': {
      c.fillStyle = '#232f3e';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#ffffff';
      c.font = `800 ${Math.round(48 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('aws', cx, cy - h * 0.08, safeW * 0.65);
      const sw = Math.min(safeW * 0.42, h * 0.95);
      c.strokeStyle = '#ff9900';
      c.lineWidth = Math.max(2.5, h * 0.055);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - sw * 0.5, cy + h * 0.16);
      c.quadraticCurveTo(cx, cy + h * 0.34, cx + sw * 0.5, cy + h * 0.15);
      c.stroke();
      c.beginPath();
      c.moveTo(cx + sw * 0.34, cy + h * 0.12);
      c.lineTo(cx + sw * 0.52, cy + h * 0.15);
      c.lineTo(cx + sw * 0.44, cy + h * 0.26);
      c.stroke();
      break;
    }

    case 'louisvuitton': {
      c.fillStyle = '#1b1410';
      c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(212,175,55,0.28)';
      c.lineWidth = Math.max(2, h * 0.022);
      c.strokeRect(x + 6, y + 6, w - 12, h - 12);
      c.fillStyle = '#d4af37';
      c.font = `500 ${Math.round(30 * fs)}px Georgia, "Times New Roman", serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('LOUIS VUITTON', cx, cy + 2, safeW * 0.84);
      break;
    }

    case 'crypto': {
      c.fillStyle = '#061121';
      c.fillRect(x, y, w, h);
      const hx = cx - Math.min(w * 0.34, h * 1.24);
      const hr = h * 0.24;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = hx + Math.cos(a) * hr;
        const py = cy + Math.sin(a) * hr;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.strokeStyle = '#1199fa';
      c.lineWidth = Math.max(2, h * 0.04);
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.round(32 * fs)}px "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('CRYPTO.COM', cx + h * 0.22, cy + 2, safeW * 0.72);
      break;
    }

    case 'f1':
    default: {
      c.fillStyle = '#e10600';
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(0,0,0,0.14)';
      c.beginPath();
      c.moveTo(x + w * 0.65, y);
      c.lineTo(x + w, y);
      c.lineTo(x + w, y + h);
      c.lineTo(x + w * 0.52, y + h);
      c.closePath();
      c.fill();
      const markH = h * 0.48;
      drawF1Mark(c, cx - markH * 1.6, cy - markH * 0.52, markH, '#ffffff');
      break;
    }
  }

  c.fillStyle = 'rgba(255,255,255,0.14)';
  c.fillRect(x, y, 2, h);
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.fillRect(x + w - 2, y, 2, h);
  c.restore();
}

const DEFAULT_PARTNER_CYCLE = [
  'f1',
  'aramco',
  'pirelli',
  'dhl',
  'heineken',
  'qatar',
  'lenovo',
  'aws',
  'tagheuer',
  'msc',
];

/**
 * 赛道护墙连续赞助商长条贴图（2048×96，21.33:1，6 块宽屏等比画幅）
 * 严格匹配 track.js 护墙 uv=28 / h=1.32m (21.21:1 → 1.00×)
 */
export function createBarrierBannerTexture(circuitId = 'sh', customAds = null) {
  const hasCustom = Array.isArray(customAds) && customAds.length > 0 ? 1 : 0;
  return cachedTex(`barrier:${circuitId}:${hasCustom}`, () => {
    const brand = getBranding(circuitId);
    const pool = brand.partners?.length ? brand.partners : [brand.titleSponsor, ...DEFAULT_PARTNER_CYCLE.filter((k) => k !== brand.titleSponsor)];
    const seq = pool.slice(0, 6);
    while (seq.length < 6) seq.push(DEFAULT_PARTNER_CYCLE[seq.length % DEFAULT_PARTNER_CYCLE.length]);

    const tex = canvasTex(
      2048,
      96,
      (c, w, h) => {
        c.fillStyle = '#111318';
        c.fillRect(0, 0, w, h);

        const panelCount = 6;
        const pw = w / panelCount;
        seq.forEach((key, idx) => {
          drawSponsorPanel(c, key, idx * pw, 4, pw, h - 8);
        });

        c.fillStyle = 'rgba(255,255,255,0.85)';
        c.fillRect(0, 0, w, 4);
        c.fillStyle = 'rgba(20,24,30,0.9)';
        c.fillRect(0, h - 4, w, 4);

        if (hasCustom) {
          c.fillStyle = brand.accent;
          c.fillRect(0, h - 4, w / panelCount, 4);
        }
      },
      [1, 1]
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  });
}

/**
 * 滚动数字 LED 灯带贴图（2048×128，16:1，5 块清晰宽屏 LED 画幅）
 * 严格匹配 trackside.js 28m×1.65m (17:1 → 1.06×)
 */
export function createLedBoardTexture(circuitId = 'sh') {
  return cachedTex(`led:${circuitId}`, () => {
    const brand = getBranding(circuitId);
    const sourceItems = brand.led?.length
      ? brand.led
      : [
          { bg: '#e10600', fg: '#ffffff', text: `F1 ${brand.city} ${brand.year}` },
          { bg: '#06202e', fg: '#2ee59d', text: 'ARAMCO' },
          { bg: '#ffd200', fg: '#d40000', text: 'PIRELLI P ZERO' },
          { bg: '#ffcc00', fg: '#d40511', text: 'DHL' },
          { bg: '#5c0632', fg: '#ffffff', text: 'QATAR AIRWAYS' },
        ];
    const items = sourceItems.slice(0, 5);

    const tex = canvasTex(
      2048,
      128,
      (c, w, h) => {
        const pw = w / items.length;
        items.forEach((it, i) => {
          const x = i * pw;
          c.fillStyle = it.bg;
          c.fillRect(x, 0, pw, h);
          c.fillStyle = 'rgba(255,255,255,0.12)';
          c.fillRect(x, 0, pw, 4);
          c.fillStyle = 'rgba(0,0,0,0.28)';
          c.fillRect(x + pw - 3, 0, 3, h);
          c.fillStyle = it.fg;
          c.font = 'italic 900 42px "Segoe UI", system-ui, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(it.text, x + pw / 2, h / 2 + 2, pw - 32);
        });

        c.fillStyle = 'rgba(0,0,0,0.2)';
        for (let gx = 0; gx < w; gx += 8) c.fillRect(gx, 0, 1, h);
        for (let gy = 0; gy < h; gy += 8) c.fillRect(0, gy, w, 1);
      },
      [1, 1]
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  });
}

/**
 * 赛道上方龙门架/过街广告桥横幅贴图（1024×128，8:1 真实 F1 宽幅桥体）
 * 严格匹配 trackside.js ~20m×2.5m (8:1 → 1.00×)
 */
export function createGantryTexture(sponsorKey = 'aramco', circuitId = 'sh') {
  return cachedTex(`gantry:${circuitId}:${sponsorKey}`, () => {
    const brand = getBranding(circuitId);
    return canvasTex(1024, 128, (c, w, h) => {
      const sideW = 188;
      const midX = sideW;
      const midW = w - sideW * 2;
      const barH = 26;

      // Center hero sponsor panel
      drawSponsorPanel(c, sponsorKey, midX, 0, midW, h - barH);

      // Left subtle partner / city accent block
      c.fillStyle = '#0e1116';
      c.fillRect(0, 0, sideW, h);
      c.fillStyle = brand.accent;
      c.fillRect(0, 0, 10, h);
      c.fillStyle = '#f8fafc';
      c.font = '800 22px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(brand.city, sideW / 2 + 4, h * 0.38, sideW - 28);
      c.fillStyle = '#9ca3af';
      c.font = '700 15px "Segoe UI", system-ui, sans-serif';
      c.fillText(`GRAND PRIX ${brand.year}`, sideW / 2 + 4, h * 0.65, sideW - 28);

      // Right F1 official logo block
      c.fillStyle = '#0e1116';
      c.fillRect(w - sideW, 0, sideW, h);
      c.fillStyle = '#e10600';
      c.fillRect(w - 10, 0, 10, h);
      drawF1Mark(c, w - sideW + 30, h * 0.28, 44, '#e10600');

      // Bottom GP title strip
      c.fillStyle = '#0e1116';
      c.fillRect(midX, h - barH, midW, barH);
      c.fillStyle = brand.accent;
      c.fillRect(midX, h - barH, 6, barH);
      c.fillStyle = '#ffffff';
      c.font = '700 13px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`FORMULA 1 · ${brand.titleLabel} ${brand.year}`, midX + midW / 2, h - barH / 2 + 1, midW - 36);
    });
  });
}

/**
 * 缓冲区地面喷绘 Logo 贴图（512×256）
 */
export function createGroundPaintTexture(label = 'FORMULA 1', bgHex = '#111827', fgHex = '#ffffff') {
  return cachedTex(`ground:${label}:${bgHex}:${fgHex}`, () => {
    return canvasTex(512, 256, (c, w, h) => {
      c.fillStyle = bgHex;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,0.08)';
      for (let x = -128; x < w + 128; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 28, 0);
        c.lineTo(x - 16, h);
        c.lineTo(x - 44, h);
        c.closePath();
        c.fill();
      }
      c.strokeStyle = fgHex;
      c.globalAlpha = 0.65;
      c.lineWidth = 6;
      c.strokeRect(10, 10, w - 20, h - 20);
      c.globalAlpha = 1;

      c.fillStyle = fgHex;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (label.toUpperCase() === 'FORMULA 1') {
        drawF1Mark(c, w / 2 - 125, h / 2 - 52, 84, fgHex);
        c.font = '800 32px "Segoe UI", system-ui, sans-serif';
        c.fillText('FORMULA 1', w / 2, h / 2 + 62);
      } else {
        c.font = `italic 900 ${label.length > 10 ? 54 : 74}px "Arial Black", system-ui, sans-serif`;
        c.fillText(label.toUpperCase(), w / 2, h / 2 + 4, w - 48);
      }
    });
  });
}

/**
 * 看台立面横幅贴图（1024×128，8:1，RepeatWrapping）
 */
export function createGrandstandBannerTexture(code = 'A', name = 'MAIN', circuitId = 'sh') {
  return cachedTex(`stand:${circuitId}:${code}:${name}`, () => {
    const brand = getBranding(circuitId);
    const tex = canvasTex(1024, 128, (c, w, h) => {
      c.fillStyle = '#0f131a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = brand.accent;
      c.fillRect(0, 0, w, 10);
      c.fillRect(0, h - 8, w, 8);

      c.fillStyle = brand.accent;
      c.fillRect(24, 22, 92, 84);
      c.fillStyle = '#ffffff';
      c.font = '900 48px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(code).toUpperCase().slice(0, 3), 70, 66);

      c.fillStyle = '#f9fafb';
      c.font = '800 36px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'left';
      c.fillText(String(name).toUpperCase(), 138, 52, w - 320);

      c.fillStyle = '#9ca3af';
      c.font = '600 22px "Segoe UI", system-ui, sans-serif';
      c.fillText(`${brand.city} · ${brand.gp}`, 138, 90, w - 320);

      drawF1Mark(c, w - 164, 42, 42, '#e10600');
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  });
}

/**
 * 维修区车库上方长条赞助商立面贴图（2048×128，16:1，4 块宽屏等比画幅）
 * 严格匹配 pitbuilding.js repeat.x = L / 16 on h=1.0m (16:1 → 1.00×)
 */
export function createPitFasciaTexture(circuitId = 'sh') {
  return cachedTex(`pitfascia:${circuitId}`, () => {
    const brand = getBranding(circuitId);
    const pool = brand.partners?.length ? brand.partners : [brand.titleSponsor, 'pirelli', 'aramco', 'dhl'];
    const partners = pool.slice(0, 4);
    while (partners.length < 4) partners.push(DEFAULT_PARTNER_CYCLE[partners.length % DEFAULT_PARTNER_CYCLE.length]);

    const tex = canvasTex(
      2048,
      128,
      (c, w, h) => {
        c.fillStyle = '#0c0f14';
        c.fillRect(0, 0, w, h);
        const pw = w / 4;
        partners.forEach((p, idx) => {
          drawSponsorPanel(c, p, idx * pw, 10, pw, h - 20, true);
        });
        c.fillStyle = brand.accent;
        c.fillRect(0, 0, w, 6);
        c.fillStyle = '#ffffff';
        c.fillRect(0, h - 6, w, 6);
      },
      [1, 1]
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  });
}

/**
 * 区域大型广告牌 / 弯道立牌贴图（严格按 3D 几何宽高比 aspect 生成，零拉伸）
 * h = 160, w = Math.round(h * clamp(aspect, 2, 12))
 */
export function createZoneBillboardTexture(sponsorKey = 'aramco', circuitId = 'sh', aspect = 4, subtitle = '') {
  const clampedAspect = Math.max(2, Math.min(12, Number(aspect) || 4));
  const key = `zone:${circuitId}:${sponsorKey}:${clampedAspect.toFixed(2)}:${subtitle}`;
  return cachedTex(key, () => {
    const brand = getBranding(circuitId);
    const h = 160;
    const w = Math.round(h * clampedAspect);
    const hasSub = Boolean(subtitle && String(subtitle).trim());
    const subH = hasSub ? 32 : 0;

    return canvasTex(w, h, (c, cw, ch) => {
      drawSponsorPanel(c, sponsorKey, 0, 0, cw, ch - subH);

      if (hasSub) {
        c.fillStyle = '#0b0f16';
        c.fillRect(0, ch - subH, cw, subH);
        c.fillStyle = brand.accent;
        c.fillRect(0, ch - subH, 10, subH);
        c.fillStyle = '#f8fafc';
        c.font = '700 15px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(subtitle).toUpperCase(), cw / 2, ch - subH / 2 + 1, cw - 36);
      }
    });
  });
}
