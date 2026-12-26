// 墨尔本阿尔伯特公园赛道（2026 澳大利亚大奖赛）档案。
// 资料与精度说明见 tools/melbourne-sources.md。
import { t } from '../engine/i18n.js';
import { buildPitPath, indexPath, plainAsphalt } from '../kits/circuit-kit.js';
import { buildTrack } from '../engine/track.js';
import { defineCircuit, pitEdgeSkip, placeStartControl } from '../kits/circuit-factory.js';
import { buildPit } from './melbourne/pit.js';
import { buildScenery } from './melbourne/scenery.js';
import { buildMelbourneStands } from './melbourne/stands.js';
import { loadCircuitJson } from '../engine/circuit-data.js';
import projection from './melbourne/projection.json';

const map = await loadCircuitJson('au');

const venue = [-820, -880, 1180, -880, 1180, 1585, -820, 1585];
const TURNS = [
  [1, -176, 235],
  [2, -157, 285],
  [3, -509, 842],
  [4, -383, 874],
  [5, -379, 1092],
  [6, -3, 1300],
  [7, 52, 1255],
  [8, 257, 1181],
  [9, 488, 179],
  [10, 600, 175],
  [11, 930, -383],
  [12, 689, -469],
  [13, 532, -263],
  [14, 419, -354],
];
const groundAt = () => 0;

const fiaSource = 'https://www.fia.com/system/files/decision-document/2026_australian_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_quarantine_zone.pdf';
const gpTickets = 'https://www.grandprix.com.au/en/tickets';
const gpMap = 'https://www.grandprix.com.au/en/event/map';

export default defineCircuit({
  id: 'au',
  TURNS,
  projection,
  venue,
  currency: 'A$',
  passDays: 4,
  osmData: { OSM_BUILDINGS: map.buildings },
  center: [200, 400],
  home: {
    span: [1100, 960],
    ref: 2450,
    offsets: (portrait) => ({
      target: [0, 0, 0],
      pos: portrait ? [0, 3200, 260] : [140, 2900, 560],
    }),
  },
  minimap: { turnOffset: 40, coneScale: 0.85 },

  async setup(scene, { step, tr }) {
    await step(0.24, tr('铺设阿尔伯特公园赛道', 'Laying Albert Park circuit'));
    const path = buildPitPath(map.pit);
    const pitAt = indexPath(path.pts, false, 20);
    const track = buildTrack(scene, {
      circuitId: 'au',
      points: map.track,
      pit: map.pit,
      hw: 6.5,
      pitSide: 'right',
      wallGap: 3.2,
      runoff: true,
      runoffScale: 0.48,
      vergeColor: '#8ba36e',
      wallColor: '#aeb4b8',
      groundHeight: groundAt,
      skipEdgeLine: pitEdgeSkip(pitAt, 3.4),
      finishAsphalt: plainAsphalt('#383c3d'),
    });

    const start = track.nearest(44, -6);
    const { minimapStartLine } = placeStartControl(scene, track, TURNS, {
      startTurn: 14,
      startIndex: start,
      controlName: 'melbourne-control-line',
    });

    await step(0.42, tr('搭建维修区与车房', 'Building pit lane & garages'));
    const pit = buildPit(scene, track, map, path);

    await step(0.60, tr('构建湖泊与场馆', 'Building lake & venue'));
    const scenery = buildScenery(scene, track, map);
    const landmarks = scenery.landmarks;

    await step(0.76, tr('布置看台与座席', 'Placing grandstands & seats'));
    const { stands, hitboxes } = buildMelbourneStands(scene, track, map);

    return {
      track,
      stands,
      hitboxes,
      minimapStartLine,
      landmarks,
      groundAt,
      camBuildings: [...scenery.camBuildings, ...pit.camBuildings],
      // 2026-03-08 15:00 AEDT（日落 19:12 / 夜晚月相 0.77）
      envOpts: {
        sun: { az: 322.9, el: 51.3 },
        duskSun: { az: 269.2, el: 6.9 },
        moon: { az: 125.7, el: 28.0, phase: 0.77 },
      },
      groundColor: '#d4dbd0',
      shadowBias: 0.25,
      update(dt, camera) {
        pit.update(camera);
      },
    };
  },

  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '5.278 km'],
      [t('弯道', 'Corners'), t('14 个', '14')],
      [t('正赛圈数', 'Race laps'), '58'],
      [t('赛道方向', 'Direction'), t('顺时针', 'Clockwise')],
      [t('2026 年正赛', '2026 race'), t('3 月 8 日 · 当地 15:00 发车', 'Mar 8 · 15:00 AEDT')],
      [t('正赛圈速纪录', 'Race lap record'), '1:19.813 (Leclerc, 2024)'],
      [t('经典弯角', 'Signature corners'), t('T1 Jones · T6 In Her Corner · T14 Prost', 'T1 Jones · T6 In Her Corner · T14 Prost')],
    ],
    notes: () => [
      t('现役赛道采用 2022 年改建后的 14 弯顺时针布局（5.278 km），取消原 9–10 号慢弯并改建为湖畔高速直道。场地为平面基准，局部路宽、路肩、护墙与缓冲区为示意。',
        'Uses the 2022+ 14-corner clockwise layout (5.278 km) featuring the fast lakeside straight to Turns 9–10. The site uses a flat datum; widths, kerbs, barriers and runoffs are illustrative.'),
      t('包含 2026 年 17 座现役对号看台（含新设 Piastri 看台，已剔除 2026 停用的 Moss 看台）、Paddock Club 上层平台与 Park Pass 自由观赛区。看台台体、顶棚边界、出入口和模型排座均为示意。',
        'Includes all 17 active 2026 reserved grandstands (including the new Piastri stand, excluding Moss removed for 2026), Paddock Club and Park Pass GA. Stand geometry, canopies, gates and seat counts are illustrative.'),
      t('维修区沿用 FIA 澳大利亚大奖赛维修道图方向并按 2026 年终积分榜（2027 赛季顺序）排列 11 支车队车房（北端 Pit Exit → 南端 Pit Entry：Mercedes 至 Cadillac）。园区开放 Gate 1、2、3、5、8、9、10 七处观众入口及跨赛道人行桥。',
        'The pit building follows the FIA Australian GP diagram layout and arranges all 11 teams by the 2026 constructors\' standings (2027 season order, Pit Exit to Pit Entry: Mercedes through Cadillac). Seven active spectator gates (1, 2, 3, 5, 8, 9, 10) and track footbridges are modeled.'),
    ],
    sources: () => `${t('赛道中心线：', 'Track centreline: ')}<a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a>${t('（MIT）；赛事与票务参考：', ' (MIT); Event & ticketing references: ')}<a href="${fiaSource}" target="_blank" rel="noopener">FIA 2026</a>${t('、', ', ')}<a href="${gpTickets}" target="_blank" rel="noopener">${t('官方票务', 'Official tickets')}</a>${t('、', ', ')}<a href="${gpMap}" target="_blank" rel="noopener">${t('官方园区图', 'Official event map')}</a>`,
    guide: {
      night: () => t('默认正赛发车日光（15:00 AEDT），可切夜赛示意。',
        'Opens in race-start daylight (15:00 AEDT); night mode is illustrative.'),
    },
  },
});
