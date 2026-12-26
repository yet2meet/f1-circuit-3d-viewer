// 斯皮尔伯格红牛环赛道（2026 奥地利大奖赛）档案。
// 资料与精度说明见 tools/spielberg-sources.md。
import { t } from '../engine/i18n.js';
import { fitRunoffToStands, indexPath, plainAsphalt } from '../kits/circuit-kit.js';
import { buildTrack } from '../engine/track.js';
import { defineCircuit, pitEdgeSkip, placeStartControl } from '../kits/circuit-factory.js';
import { buildTerrain, buildFarTerrain, groundAt } from './spielberg/terrain.js';
import { buildPit, pitPath } from './spielberg/pit.js';
import { buildSpielbergLandmarks } from './spielberg/landmarks.js';
import { buildScenery } from './spielberg/scenery.js';
import { buildSpielbergStands, standPlans } from './spielberg/stands.js';
import { loadCircuitJson } from '../engine/circuit-data.js';
import projection from './spielberg/projection.json';

const map = await loadCircuitJson('at');

const venue = map.venue;

// 2026 奥地利大奖赛 FIA 官方顺时针 10 弯坐标 [弯号, x, n, 海拔相对高程 y]
const TURNS = [
  [1, -117.23, -359.88, 12.9],
  [2, -470.83, 227.25, 34.7],
  [3, -637.13, 411.64, 65.0],
  [4, 158.15, 344.23, 42.5],
  [5, -7.11, 203.90, 30.4],
  [6, -291.24, 173.70, 29.2],
  [7, -149.16, -50.44, 14.8],
  [8, -33.82, 32.19, 19.5],
  [9, 529.87, 72.00, 27.0],
  [10, 612.55, -128.04, 6.5],
];

const fiaSource = 'https://www.formula1.com/en/racing/2026/austria';
const gpTickets = 'https://www.redbullring.com/en/events-tickets/formula-1/';
const rbrSite = 'https://www.redbullring.com/en/';

const WALL_GAP = 3.0;

function hotelLandmark(hotel) {
  if (!hotel?.p?.length) return null;
  let sx = 0, sn = 0, gMax = -Infinity;
  for (const [x, n] of hotel.p) {
    sx += x;
    sn += n;
    gMax = Math.max(gMax, groundAt(x, -n));
  }
  const cx = sx / hotel.p.length;
  const cn = sn / hotel.p.length;
  const roofY = gMax + 11.2;
  return {
    name: '舍恩贝格霍夫酒店',
    nameEn: 'Landhotel Schönberghof',
    at: [cx, cn, roofY + 12],
    targetY: roofY - 1.5,
    view: [46, 32, 92],
  };
}

export default defineCircuit({
  id: 'at',
  TURNS,
  projection,
  venue,
  currency: '€',
  passDays: 3,
  osmData: { OSM_BUILDINGS: map.buildings },
  center: [0, 30],
  home: {
    span: [1180, 920],
    ref: 2450,
    offsets: (portrait) => ({
      target: [0, 22, 0],
      pos: portrait ? [0, 2100, 480] : [110, 1550, 1120],
    }),
  },
  minimap: { turnOffset: 38, coneScale: 0.82 },

  async setup(scene, { step, tr }) {
    await step(0.18, tr('塑造施蒂利亚山谷地形', 'Shaping Styrian valley terrain'));
    const terrain = buildTerrain(scene);
    buildFarTerrain(scene);

    await step(0.32, tr('铺设红牛环赛道', 'Laying Red Bull Ring circuit'));
    const path = pitPath(map, groundAt);
    const pitAt = indexPath(path.pts, false, 20);
    const plans = standPlans();
    const track = buildTrack(scene, {
      circuitId: 'at',
      points: map.track,
      pit: map.pit,
      hw: 6.5,
      pitSide: 'right',
      wallGap: WALL_GAP,
      runoff: true,
      runoffScale: 0.62,
      wallColor: '#aeb4b8',
      groundHeight: groundAt,
      raisedRoadbed: true,
      prepareGround: (layout) => fitRunoffToStands(layout, plans.map((s) => s.polygon), { wallGap: WALL_GAP, margin: 0.8, maxReach: 32, wrap: true }),
      skipEdgeLine: pitEdgeSkip(pitAt, 3.4),
      finishAsphalt: plainAsphalt('#383c3d'),
    });

    const [sx, sn] = map.landmarks?.start ?? [203.76, -276.34];
    const [fx, fn] = map.landmarks?.finish ?? [319.38, -245.03];
    const start = track.nearest(sx, -sn);
    const finish = track.nearest(fx, -fn);
    const { minimapStartLine } = placeStartControl(scene, track, TURNS, {
      startTurn: 10,
      startIndex: start,
      finishIndex: finish,
      controlName: 'spielberg-control-line',
    });

    await step(0.48, tr('搭建维修区与核心地标', 'Building pit lane & landmarks'));
    const pit = buildPit(scene, track, map, path, groundAt, { startIndex: start });
    const land = buildSpielbergLandmarks(scene, groundAt, map);
    const hotelLm = hotelLandmark(map.hotel);
    const landmarks = hotelLm ? [...land.landmarks, hotelLm] : [...land.landmarks];

    await step(0.65, tr('构建隧道、缓冲区与山地林景', 'Building tunnels, runoffs & valley woodland'));
    const scenery = buildScenery(scene, track, map);

    await step(0.80, tr('布置看台与山坡座席', 'Placing grandstands & hillside seating'));
    const { stands, hitboxes } = buildSpielbergStands(scene, track, map);

    return {
      terrain,
      track,
      stands,
      hitboxes,
      minimapStartLine,
      landmarks,
      groundAt,
      camVenue: [-980, -680, 980, -680, 980, 860, -980, 860],
      camBuildings: [...scenery.camBuildings, ...pit.camBuildings, ...land.camBuildings],
      // 2026-06-28 15:00 CEST（日落 20:18 / 满月 0.99）
      envOpts: {
        sun: { az: 234.1, el: 56.7 },
        duskSun: { az: 298.9, el: 5.3 },
        moon: { az: 152.1, el: 16.0, phase: 0.99 },
        fog: [2200, 5600],
      },
      hideGround: true,
      shadowBias: 0.26,
      update(dt, camera) {
        pit.update(camera);
      },
    };
  },

  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '4.326 km'],
      [t('弯道', 'Corners'), t('10 个', '10')],
      [t('正赛圈数', 'Race laps'), '71'],
      [t('赛道方向', 'Direction'), t('顺时针', 'Clockwise')],
      [t('2026 年正赛', '2026 race'), t('6 月 28 日 · 当地 15:00 发车', 'Jun 28 · 15:00 CEST')],
      [t('正赛圈速纪录', 'Race lap record'), '1:07.924 (Piastri, 2025)'],
      [t('经典弯角', 'Signature corners'), t('T1 Niki Lauda · T3 Remus · T9 Rindt', 'T1 Niki Lauda · T3 Remus · T9 Rindt')],
    ],
    notes: () => [
      t('采用红牛环 10 弯顺时针现役布局（4.326 km），结合 Copernicus EU-DEM v1.1（25 m）与 OpenStreetMap 还原从发车直道经 T1→T3 约 65 米的山地爬坡高差，以及 T1/T9/T10 红白奥地利国旗缓冲区与 4 条下穿隧道。局部路肩、护墙与砂石区边界为示意。',
        'Uses the 10-corner clockwise Red Bull Ring layout (4.326 km), combining Copernicus EU-DEM v1.1 (25 m) and OpenStreetMap to model the ~65 m climb from the main straight through Turns 1–3, Austrian-flag runoffs at T1/T9/T10, and four underpass tunnels. Kerbs, barriers and trap edges are illustrative.'),
      t('按 FIA 奥地利大奖赛维修道格局布置 11 支车队车房（按 2026 年终积分榜 / 2027 赛季顺序，Pit Entry 东端至 Pit Exit 西端为 Mercedes 至 Cadillac）、Paddock Club 露台、Voestalpine Wing 迎宾翼楼、内场巨型红牛雕像（Der Bulle vom Spielberg）及 Landhotel Schönberghof。车房陈设与建筑立面为示意。',
        'Arranges all 11 teams along the FIA pit lane layout by the 2026 constructors\' standings (2027 season order, Pit Entry east to Pit Exit west: Mercedes through Cadillac), with the Paddock Club deck, Voestalpine Wing & Welcome Center, Der Bulle vom Spielberg sculpture and Landhotel Schönberghof. Interiors and facades are illustrative.'),
      t('收录 2026 奥地利大奖赛 12 处官方观赛区（Start-Ziel、Steiermark、Red Bull A–N、T3、Schönberg、Green Zone GA、Nord、Mitte、T8、T9、T10 与 Paddock Club）及三日周末 EUR 参考价，配套 Gates A–F 观众入口。模型排座为示意。',
        'Includes all 12 official 2026 viewing areas (Start-Ziel, Steiermark, Red Bull A–N, T3, Schönberg, Green Zone GA, Nord, Mitte, T8, T9, T10 and Paddock Club) with 3-day EUR reference prices and Gates A–F. Seats are schematic.'),
    ],
    trademarkNote: () => t(
      '场景中出现的 Red Bull Ring、Formula 1 Lenovo Austrian Grand Prix、Voestalpine Wing 与 Landhotel Schönberghof 等名称归各自权利人所有，仅作场馆与地标识别。',
      'Red Bull Ring, Formula 1 Lenovo Austrian Grand Prix, Voestalpine Wing and Landhotel Schönberghof belong to their respective owners and appear strictly for venue identification.',
    ),
    sources: () => `${t('赛事、票务与高程参考：', 'Event, ticketing & elevation references: ')}<a href="${fiaSource}" target="_blank" rel="noopener">Formula 1 2026</a>${t('、', ', ')}<a href="${gpTickets}" target="_blank" rel="noopener">${t('红牛环官方票务', 'Red Bull Ring tickets')}</a>${t('、', ', ')}<a href="${rbrSite}" target="_blank" rel="noopener">Red Bull Ring</a>${t('、Copernicus EU-DEM v1.1 (25m)', ', Copernicus EU-DEM v1.1 (25m)')}`,
    guide: {
      night: () => t('默认正赛发车日光（15:00 CEST），切夜赛可赏 Wing 幕墙与红牛雕像泛光。',
        'Opens in race-start daylight (15:00 CEST); switch to night for illuminated Wing facades and the Bull.'),
    },
  },
});
