// 摩纳哥蒙特卡洛赛道档案（Circuit de Monaco · 2026 Formula 1 Grand Prix de Monaco）。
// 资料口径、高程基准与看台定价说明见 tools/monaco-sources.md。
import { t } from '../engine/i18n.js';
import { indexPath, plainAsphalt } from '../kits/circuit-kit.js';
import { buildTrack } from '../engine/track.js';
import { defineCircuit, placeStartControl } from '../kits/circuit-factory.js';
import { buildTerrain, buildFarTerrain, groundAt } from './monaco/terrain.js';
import { buildTunnelAndRoads, tunnelRange } from './monaco/tunnel-roads.js';
import { buildPit, pitPath } from './monaco/pit.js';
import { buildMonacoLandmarks } from './monaco/landmarks.js';
import { buildScenery } from './monaco/scenery.js';
import { buildMonacoStands } from './monaco/stands.js';
import { loadCircuitJson } from '../engine/circuit-data.js';
import projection from './monaco/projection.json';

const map = await loadCircuitJson('mc');

// 2026 FIA 19 弯顺时针序号与 (x, n, y) 基准坐标（与 map.track 实测曲率极值对齐）
const TURNS = [
  [1, -322, 50, 4.3],     // Sainte-Dévote 圣德沃特
  [2, -39, 109, 26.5],    // Beau Rivage 爬坡
  [3, 174, 282, 43.9],    // Massenet 马塞内
  [4, 134, 333, 45.1],    // Casino 赌场广场
  [5, 267, 513, 36.7],    // Mirabeau Haute 上米拉博
  [6, 341, 425, 23.0],    // Fairmont 发卡弯
  [7, 309, 488, 17.6],    // Mirabeau Bas 下米拉博
  [8, 388, 506, 11.0],    // Portier 波蒂埃
  [9, 335, 250, 6.5],     // Tunnel Louis II 路易二世隧道
  [10, -4, 73, 2.8],      // Nouvelle 减速弯入口
  [11, -13, 57, 2.8],     // Nouvelle 减速弯出口
  [12, -263, 28, 2.5],    // Tabac 烟草弯
  [13, -293, -121, 2.3],  // Louis Chiron / 泳池入口左弯
  [14, -267, -144, 2.3],  // 泳池入口右弯
  [15, -244, -271, 2.3],  // 泳池出口右弯
  [16, -263, -285, 2.3],  // 泳池出口左弯
  [17, -167, -423, 2.5],  // La Rascasse 入口
  [18, -162, -443, 2.5],  // La Rascasse 出口
  [19, -246, -451, 2.8],  // Antony Noghès 末弯
];

const TRACK_ADS = [
  ['#0f1f3d', '#ffffff', 'FORMULA 1 GRAND PRIX DE MONACO 2026'],
  ['#b81d25', '#ffffff', 'CIRCUIT DE MONACO'],
  ['#f4f3ef', '#15202d', 'MONTE CARLO · MONACO'],
  ['#182635', '#e8d8a8', 'GRAND PRIX DE MONACO 2026'],
];

const acmOfficialUrl = 'https://acm.mc/en/edition/83e-formula-1-grand-prix-de-monaco/';
const f1TicketsUrl = 'https://www.formula1monaco.com/';
const euDemUrl = 'https://land.copernicus.eu/imagery-in-situ/eu-dem';

export default defineCircuit({
  id: 'mc',
  TURNS,
  projection,
  venue: map.venue,
  currency: '€',
  passDays: 3,
  osmData: { OSM_BUILDINGS: map.buildings },
  center: [20, 40],
  home: {
    span: [820, 1020],
    ref: 2050,
    offsets: (portrait) => ({
      target: [15, 18, -25],
      pos: portrait ? [30, 1980, 920] : [220, 1380, 960],
    }),
  },
  minimap: { turnOffset: 24, coneScale: 0.72 },

  async setup(scene, { step, tr }) {
    await step(0.16, tr('生成摩纳哥 EU-DEM 山地地形', 'Building Monaco EU-DEM mountain terrain'));
    const terrain = buildTerrain(scene);
    buildFarTerrain(scene);

    await step(0.30, tr('铺设蒙特卡洛街道赛道', 'Laying Circuit de Monaco street track'));
    const path = pitPath(map, groundAt);
    const pitAt = indexPath(path.pts, false, 20);
    // Road, lining, collision floor and TV cameras share the same portals.
    let bore;

    const track = buildTrack(scene, {
      circuitId: 'mc',
      points: map.track,
      pit: map.pit,
      hw: 5.5,
      pitSide: 'right',
      runoff: false,
      ads: TRACK_ADS,
      groundHeight: groundAt,
      raisedRoadbed: true,
      prepareGround(layout) { bore = tunnelRange(layout, map.landmarks.tunnel); },
      skipScenery: i => i > bore.startIdx && i < bore.endIdx,
      skipPitSideKerb: (i) => (i >= 1420 && i <= 1455) || (i >= 0 && i <= 140),
      skipEdgeLine(i, side, layout) {
        if (side !== -1) return false;
        if (i >= 1424 && i <= 1444) return true; // Rascasse Pit Entry split
        if (i >= 10 && i <= 136) {
          const p = layout.pts[i].clone().addScaledVector(layout.nor[i], -layout.widthAt(i) + 0.4);
          return (pitAt(p.x, p.z)?.d ?? Infinity) < 3.2;
        }
        return false;
      },
      finishAsphalt: plainAsphalt('#363a40'),
    });

    const start = track.nearest(-327.54, 246.1);
    const { minimapStartLine } = placeStartControl(scene, track, TURNS, {
      startTurn: 19,
      startIndex: start,
      controlName: 'monaco-control-line',
    });

    await step(0.44, tr('建造路易二世隧道、港湾水体与路网', 'Building Tunnel Louis II, harbor & streets'));
    const tunnel = buildTunnelAndRoads(scene, track, map, bore);

    await step(0.56, tr('搭建阿尔贝一世大道 2026 维修区', 'Building 2026 Port Hercule pit lane & garages'));
    const pit = buildPit(scene, track, map, path, groundAt, { startIndex: start });

    await step(0.68, tr('还原大赌场、Fairmont 发卡弯、泳池与游艇群', 'Sculpting Casino, Fairmont, Piscine & superyachts'));
    const lm = buildMonacoLandmarks(scene, track, map, groundAt);

    await step(0.80, tr('生成依山层叠城市建筑与地中海植被', 'Building hillside Mediterranean townscape & flora'));
    const sc = buildScenery(scene, track, map, groundAt);

    await step(0.90, tr('布置摩纳哥看台、栈桥台体与巨岩观赛区', 'Placing Monaco grandstands, pier tiers & Le Rocher'));
    const { stands, hitboxes } = buildMonacoStands(scene, track, map);

    const tunnelPath = indexPath(track.pts.slice(bore.startIdx, bore.endIdx + 1), false, 16);
    // Keep camera collision floor at carriageway height inside Tunnel Louis II so interior bore remains inspectable
    const camGroundAt = (x, z) => {
      const hit = tunnelPath(x, z);
      if (hit && hit.d < 8.8) return hit.height;
      return groundAt(x, z);
    };

    return {
      terrain,
      coveredSections: [bore],
      track,
      stands,
      hitboxes,
      minimapStartLine,
      landmarks: lm.landmarks,
      groundAt: camGroundAt,
      camBuildings: [...tunnel.camBuildings, ...pit.camBuildings, ...lm.camBuildings, ...sc.camBuildings],
      // 2026-06-07 15:00 CEST (43.7365°N, 7.4255°E): sun az 229.10°, el 61.92°; dusk az 296.68°, el 5.36°
      envOpts: {
        sun: { az: 229.10, el: 61.92 },
        duskSun: { az: 296.68, el: 5.36 },
        moon: { az: 145, el: 34, phase: 0.49 },
      },
      hideGround: true,
      shadowBias: 0.25,
      update(dt, camera) {
        pit.update(camera);
        lm.update(dt, camera);
      },
    };
  },

  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '3.337 km'],
      [t('弯道', 'Corners'), t('19 个（顺时针）', '19 (Clockwise)')],
      [t('正赛圈数', 'Race laps'), t('78 圈（260.286 km）', '78 (260.286 km)')],
      [t('地形落差', 'Elevation span'), t('海港 +2.3 m → 赌场 +45.2 m（坡度约 43 m）', 'Harbor +2.3 m → Casino +45.2 m (~43 m climb)')],
      [t('2026 年正赛', '2026 race'), t('6 月 7 日 · 当地 15:00 CEST', 'Jun 7 · 15:00 CEST')],
      [t('正赛圈速纪录', 'Race lap record'), '1:12.909 (Hamilton, 2021)'],
      [t('经典地标与弯角', 'Signature sections'), t('T1 圣德沃特 · T6 Fairmont 发卡弯 · T9 路易二世隧道 · T15 泳池弯', 'T1 Sainte-Dévote · T6 Fairmont Hairpin · T9 Tunnel Louis II · T15 Piscine')],
    ],
    notes: () => [
      t('依据 OpenStreetMap 街道建筑轮廓与 Copernicus EU-DEM v1.1（25 m）高程，并对海滨高层造成的 DSM 畸变在赫库勒港水面与沿海大道进行海港基准校正，真实呈现发车直道经 Sainte-Dévote 攀升至赌场广场（+45.2 m）、经 Fairmont 发卡弯下坡穿行 Tunnel Louis II 并重返海港码头的高落差街道风貌。',
        'Combines OpenStreetMap geometry with Copernicus EU-DEM v1.1 (25 m), correcting skyscraper DSM spikes along Boulevard Albert 1er and Port Hercule against harbor datum (+2.3 m) to faithfully model the climb from Sainte-Dévote to Casino Square (+45.2 m), descent through Fairmont Hairpin and Tunnel Louis II back onto the quay.'),
      t('收录 2026 摩纳哥大奖赛 15 处核心观赛区：主直道 X1/X2（近年随 ACM 方案动态调整，标注参考口径）、A1 圣德沃特、Z1 肯尼迪阶梯、B 赌场广场、C 波蒂埃、K 港湾看台群、L/M 泳池看台、N/O/P 赫库勒港栈桥看台、T 维修区对面两层看台、V 末弯及亲王宫北麓 Le Rocher 自由观赛岩坡。',
        'Covers 15 spectator zones for the 2026 Monaco GP: X1/X2 (illustrative due to periodic ACM Boulevard Albert 1er reconfiguration), A1 Sainte-Dévote, Z1 Kennedy terrace, B Casino, C Portier, grouped K harborfront, L/M Piscine, N/O/P Port Hercule pier stands, two-tier T opposite Pit Lane, V Antony Noghès, and Le Rocher GA hillside.'),
      t('三日周末与单日欧元（EUR）票价源自 2026 摩纳哥大奖赛公开参考区间，台体建筑、维修区车房及排座编号均由模型示意生成，不代表 ACM 官方售票库存或精确席位坐标。',
        '3-day weekend and single-day EUR rates reflect published 2026 Monaco GP reference tiers; grandstand geometry, pit garage bays and seat numbers are model-generated and schematic.'),
    ],
    trademarkNote: () => t(
      '本模型内出现的赛会标牌仅用于赛事地点标识与科普示意，均不涉及未确认商业赞助商立场；实体看台分区、票价与入场安排以 ACM 摩纳哥汽车俱乐部官方发布为准。',
      'Circuit signage in the 3D scene identifies the venue and 2026 race window without implying unverified commercial sponsorships; confirm official ticket tiers and entry rules with the Automobile Club de Monaco (ACM).',
    ),
    sources: () => `${t('赛道中心线：', 'Track centreline: ')}<a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a>${t('（MIT）；地形高程：', ' (MIT); Terrain: ')}<a href="${euDemUrl}" target="_blank" rel="noopener">Copernicus EU-DEM v1.1</a>${t('；官方赛历与票务参考：', '; Official event & ticket refs: ')}<a href="${acmOfficialUrl}" target="_blank" rel="noopener">ACM</a>${t('、', ', ')}<a href="${f1TicketsUrl}" target="_blank" rel="noopener">Formula1Monaco</a>`,
    guide: {
      night: () => t('默认 2026 年 6 月 7 日 15:00 CEST 晴朗日光；可随时切换小雨、暴雨、黄昏或夜间照明示意（海滨隧道、港口游艇、大赌场与山地窗灯亮起）。',
        'Opens in race-start 15:00 CEST daylight; rain, storm, dusk and night modes light Tunnel Louis II, harbor yachts, Casino Square and hillside windows.'),
      satellite: () => t('支持一键切换高分卫星底图，按 1:1 经纬度投影贴合 EU-DEM 山地高程，并保持 Tunnel Louis II 上覆地貌与洞口立体通透。',
        'Toggle the 3D satellite basemap aligned 1:1 to EU-DEM terrain while keeping Tunnel Louis II portals and overburden hills crisp.'),
    },
  },
});
