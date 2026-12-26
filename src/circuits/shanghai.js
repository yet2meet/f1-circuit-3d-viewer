// 上海国际赛车场档案：这条赛道的场景搭建、数据与文案。
// 搭建步骤与原 main.js 中的写法一致，只是搬到了这里，主程序对各条赛道一视同仁。
import { t } from '../engine/i18n.js';
import { STANDS, TURNS, TRUE_NORTH } from './shanghai/data.js';
import { OSM_STANDS } from './shanghai/osm-data.js';
import { TRACK_POINTS } from './shanghai/track-data.js';
import { OSM_TRACK, OSM_PIT, OSM_VENUE, OSM_BUILDINGS, OSM_AREAS, OSM_LINES } from './shanghai/osm-data.js';
import projection from '../../tools/projection.json';
import { buildTrack } from '../engine/track.js';
import { buildStands } from './shanghai/stands.js';
import { buildVenue } from './shanghai/venue.js';
import { buildOSM } from '../engine/osm.js';
import { buildKarting } from './shanghai/karting.js';
import { buildPitBuilding } from '../kits/pitbuilding.js';
import { defineCircuit, pitDetailUpdater } from '../kits/circuit-factory.js';

// 护墙标识带：赛车场名称 + 2026 赛事官方全称（喜力为冠名赞助商）。
// 各弯道的具体赞助商布置没有可靠公开资料，因此不按弯道摆放品牌，只用已确认的赛事名称。
const ADS = [
  ['#0d1b3e', '#ffffff', '上海国际赛车场'], ['#e10600', '#ffffff', 'SHANGHAI INTERNATIONAL CIRCUIT'],
  ['#0b7a3b', '#ffffff', 'FORMULA 1 HEINEKEN CHINESE GRAND PRIX 2026'], ['#15151e', '#ffd60a', 'F1 喜力中国大奖赛 · SHANGHAI 2026'],
];

// 场馆自身的范围（场景坐标）：落在里面的建筑按场内配套楼、顶棚、“翼”等专门造型处理
const venueZone = (p) => {
  let x0 = Infinity, n0 = Infinity, x1 = -Infinity, n1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); n0 = Math.min(n0, p[i + 1]); n1 = Math.max(n1, p[i + 1]); }
  const cx = (x0 + x1) / 2, cn = (n0 + n1) / 2;
  return cx > -900 && cx < 560 && cn > -620 && cn < 640;
};

export default defineCircuit({
  id: 'sh',
  TURNS, TRUE_NORTH, projection,
  venue: OSM_VENUE,
  osmData: { OSM_BUILDINGS, OSM_AREAS, OSM_LINES },
  trackside: { skipBrakingBoards: true },
  center: [-200, -20],
  // 开场与“全景”镜头：从主看台一侧望向赛道，大直道横在近处，1 号弯在左、14 号发卡弯在右；竖屏时更接近俯视
  home: {
    span: [860, 620], ref: 2013,
    offsets: (portrait, wide) => ({
      target: [portrait ? -120 : -40, 0, wide ? -150 : 0],
      pos: portrait ? [-900, 1850, 40] : [-1680, 1560, 60],
    }),
  },
  minimap: {
    orient: 'x-up', turnOffset: 62,
    startLine: '<line class="mm-start" x1="-120" y1="478" x2="-120" y2="522"/>',
  },
  landmarks: [
    { name: '空中新闻中心', nameEn: 'Skybridge Media Centre', at: [-496, 250, 38], targetY: 22, view: [-180, 95, 220] },
    { name: '围场湖心区', nameEn: 'Paddock Lake', at: [-352, 50, 14], targetY: 4, view: [200, 130, 180] },
    { name: '上赛卡丁车场', nameEn: 'SIC Karting Circuit', at: [236, 230, 14], targetY: 2, view: [-220, 160, 220] },
  ],

  /** 搭建场景。step(进度, 文字) 让出主线程并更新启动页文字 */
  async setup(scene, { step, brand, tr }) {
    await step(0.3, tr('铺设上赛赛道', 'Laying Shanghai circuit'));
    const track = buildTrack(scene, { circuitId: 'sh', points: OSM_TRACK, pit: OSM_PIT, hw: 7.5, runoff: true, ads: ADS });
    await step(0.45, tr('布置看台与座席', 'Placing grandstands & seats'));
    const { stands, hitboxes } = buildStands(scene, track);
    await step(0.6, tr('搭建维修区与围场', 'Building pit lane & paddock'));
    const pitb = buildPitBuilding(scene, brand, { circuitId: 'sh', P: OSM_STANDS.P[0], trackPoints: TRACK_POINTS });
    const venue = buildVenue(scene, track, pitb);
    await step(0.68, tr('加载周边道路与建筑', 'Loading roads & buildings'));
    buildOSM(scene, { OSM_BUILDINGS, OSM_AREAS, OSM_LINES }, { venueZone });
    const karting = buildKarting(scene);
    await step(0.72, tr('布置园林环境', 'Placing parkland'));
    return {
      track, stands, hitboxes, standList: STANDS,
      // 2026-03-15 15:00 CST（日落 17:36 / 月相 0.28）
      envOpts: {
        poles: true,
        sun: { az: 239.7, el: 36.5 },
        duskSun: { az: 264.6, el: 4.9 },
        moon: { az: 245.0, el: 32.0, phase: 0.28 },
      },
      /** 每帧：卡丁车、维修区时钟、发车灯倒计时、车库内部细节（离维修楼 260 m 以内才画） */
      update: pitDetailUpdater(pitb, {
        onUpdate: (dt, camera) => {
          venue.updateClock(camera);
          venue.updateStartLights(dt);
          karting.update(dt);
        },
      }),
    };
  },

  // ───────────── 文案（赛道信息面板、“关于”、分享海报）─────────────
  info: {
    // 赛道基本信息（FIA / F1 官方公布的赛道数据；圈速纪录截至 2025 赛季）
    facts: () => [
      [t('赛道长度', 'Track length'), '5.451 km'],
      [t('比赛圈数', 'Race laps'), '56'],
      [t('比赛距离', 'Race distance'), '305.066 km'],
      [t('弯道', 'Corners'), t('16 个（7 左 · 9 右）', '16 (7 left · 9 right)')],
      [t('最长直道', 'Longest straight'), t('约 1.2 km（13–14 号弯之间）', '≈ 1.2 km (Turns 13–14)')],
      [t('首届大奖赛', 'First Grand Prix'), '2004'],
      [t('赛道设计', 'Designer'), 'Hermann Tilke'],
      [t('比赛圈速纪录', 'Race lap record'), '1:32.238'],
    ],
    notes: () => [
      t('圈速纪录由迈克尔·舒马赫于 2004 年创造（截至 2025 赛季）。', 'Lap record set by Michael Schumacher in 2004 (as of the 2025 season).'),
      t('赛道平面取汉字“上”的造型；1–2 号弯是一个不断收紧的蜗牛形右弯，14 号弯是全年最重的刹车点之一。', 'The layout is shaped like the Chinese character 上 (“shang”). Turns 1–2 form a tightening snail-shaped right-hander; Turn 14 is one of the heaviest braking points of the season.'),
      t('赛车场建在嘉定原有的沼泽地上，地基靠大量桩基和发泡聚苯乙烯块稳定，整体地势平坦。', 'The circuit was built on former marshland in Jiading, stabilised with extensive piling and expanded polystyrene blocks; the site is essentially flat.'),
    ],
    trademarkNote: () => t(
      '场景中还原的赛事冠名（喜力 Heineken）与官方计时（TAG Heuer）同属其各自权利人，仅以现场文字形式呈现。',
      'The event title sponsor (Heineken) and official timekeeper (TAG Heuer) appear solely as plain-text venue details.',
    ),
    sources: () => t(
      '赛道中心线：<a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a>（MIT）；票价：2026 F1 喜力中国大奖赛官方票价表（久事体育）',
      'Track centreline: <a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a> (MIT); Prices: official 2026 F1 Heineken Chinese Grand Prix price list (Juss Sports)',
    ),
    // 新手引导里与本赛道相关的文字
    guide: {
      night: () => t('切至夜赛后，赛道、看台与周边建筑灯光将点亮。', 'Switch to night to illuminate the track, grandstands and skyline.'),
    },
  },
});
