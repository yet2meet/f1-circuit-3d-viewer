// 滨海湾街道赛道（新加坡）档案。
// 只做查得到的内容（原则见 docs/场馆三维复刻指令模板.md）：
//   · 赛道中心线：bacinger/f1-circuits（MIT）sg-2008.geojson，4928 m，对应 2023 年起的 19 弯布局；按真实行驶方向（逆时针）排列
//   · 维修通道、道路、水域、公园、建筑（含高度，含 F1 Pit Building 与 Padang）：OpenStreetMap 真实测绘数据
//   · 新加坡摩天轮：位置与朝向取自 OSM，轮径 / 总高 / 轿厢数取自官网（见 sg/landmarks.js）
//   · 弯号：官方 19 弯的左右方向序列与中心线曲率位置对应（见 tools/gen-sg.mjs）
// 看台：位置取自官网各看台页面与官方 Circuit Park Map（见 sg/stands-data.js），范围与座位数官网未公布，3D 为沿赛道扫掠的示意体量；
// 没有可核实资料、因此没有做的：看台的具体范围与座位数、起终点线的精确位置、赛道灯杆位置、赛道上的赞助商广告布置。
import * as THREE from 'three';
import { t } from '../engine/i18n.js';
import { TRACK_POINTS, TRUE_NORTH, TURNS, PIT, VENUE, CENTER, FLYER, PITB, MERLION, LANDMARKS, GROVE, OSM_BUILDINGS, OSM_AREAS, OSM_LINES } from './sg/data.js';
import { buildStartGrid } from '../kits/circuit-kit.js';
import { buildFlyer, buildMerlion, buildSkyParkDetail, buildSupertrees } from './sg/landmarks.js';
import { buildEsplanadeRoof, esplanadeFacade } from './sg/esplanade.js';
import { alignRaceDecks, buildEsplanadeBridge, esplanadeBridgeTreeClearance } from './sg/esplanade-bridge.js';
import { buildSGPitLane, sgPitEntryEdges, sgPitExitKerbs, SG_GARAGE_SLOTS } from './sg/pitlane.js';
import { addBayGlints, addRoadFill, buildSingaporeNightDecor } from './sg/night-lighting.js';
import { buildPitBuilding } from '../kits/pitbuilding.js';
import { buildSGStands } from './sg/stands.js';
import { SG_STANDS_NOTE } from './sg/stands-data.js';
import projection from './sg/projection.json';
import { buildTrack } from '../engine/track.js';
import { buildEnvironment } from '../engine/environment.js';
import { buildOSM } from '../engine/osm.js';
import { night } from '../engine/util.js';
import { defineCircuit, pitDetailUpdater } from '../kits/circuit-factory.js';

// 护墙标识带：赛道名称 + 2026 赛事官方全称（formula1.com 与 singaporegp.sg 页面标题所用名称，新加坡航空为冠名赞助商）。
// 各弯道的具体赞助商布置没有可靠公开资料，因此不按位置摆放品牌，只用已确认的赛事名称（纯文字）。
const ADS = [
  ['#0d1b3e', '#ffffff', '滨海湾街道赛道'], ['#e10600', '#ffffff', 'MARINA BAY STREET CIRCUIT'],
  ['#0b3b8c', '#ffffff', 'FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX 2026'], ['#15151e', '#ffd60a', 'F1 新加坡大奖赛 · SINGAPORE 2026'],
];

/** 由 OSM 的 F1 Pit Building 轮廓得出立面框架：面向赛道（东）一侧近似沿 n 方向的最长边为立面，进深取到轮廓最西处 */
function pitFrame({ p }) {
  let xMax = -Infinity, xMin = Infinity;
  for (let i = 0; i < p.length; i += 2) { xMax = Math.max(xMax, p[i]); xMin = Math.min(xMin, p[i]); }
  const n = p.length / 2;
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = [p[i * 2], p[i * 2 + 1]], b = [p[((i + 1) % n) * 2], p[((i + 1) % n) * 2 + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (Math.abs(b[0] - a[0]) < 4 && (a[0] + b[0]) / 2 > xMin + (xMax - xMin) * 0.5 && (!best || len > best.len)) best = { a, b, len };
  }
  const faceX = (best.a[0] + best.b[0]) / 2;
  let n0 = Infinity, n1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - faceX) < 2) { n0 = Math.min(n0, p[i + 1]); n1 = Math.max(n1, p[i + 1]); }
  const midN = (n0 + n1) / 2;
  const slope = (best.b[0] - best.a[0]) / (best.b[1] - best.a[1]);
  const x = best.a[0] + slope * (midN - best.a[1]);
  return { front: [x, midN], f: [1, -slope], L: (n1 - n0) * Math.hypot(1, slope), D: x - xMin };
}

// 扩大南侧视角边界以覆盖滨海湾金沙与滨海湾花园，避免点击地标飞过去后被 camLimits 弹回。
const SG_VENUE = [-2069.1, -1260, -345.2, -1260, -345.2, 530.6, -2069.1, 530.6];

export default defineCircuit({
  id: 'sg',
  TURNS, TRUE_NORTH, projection,
  currency: 'S$', // 官网标价为新币
  // 地标标注（像弯号一样标在场景里，点击飞过去）：位置取自 OSM 同名地物
  landmarks: [
    LANDMARKS.mbs && { name: '滨海湾金沙', nameEn: 'Marina Bay Sands', at: [...LANDMARKS.mbs, 205], targetY: 60, view: [-340, 225, -270] },
    MERLION && { name: '鱼尾狮公园', nameEn: 'Merlion Park', at: [...MERLION.c, 14], view: [40, 45, 130] },
    FLYER && { name: '新加坡摩天轮', nameEn: 'Singapore Flyer', at: [...FLYER.c, 170], view: [-260, 120, 300] },
    LANDMARKS.esplanade && { name: '滨海艺术中心', nameEn: 'Esplanade', at: [...LANDMARKS.esplanade, 24], view: [-200, 140, 280] },
    LANDMARKS.gardens && { name: '滨海湾花园', nameEn: 'Gardens by the Bay', at: [...LANDMARKS.gardens, 40], targetY: 22, view: [220, 125, 240] },
  ].filter(Boolean),
  venue: SG_VENUE,
  osmData: { OSM_BUILDINGS, OSM_AREAS, OSM_LINES },
  // 夜赛赛道（2026 年正赛 10 月 11 日当地时间 20:00 发车）：打开就是夜景
  defaultNight: true,
  center: CENTER,
  // 全景镜头：从南侧望向北，东西向的长边横在画面里，北在上
  home: {
    span: [1250, 1260], ref: 2013, // 按屏幕宽高比拉远，保证整条赛道进画面
    offsets: (portrait) => ({
      target: [0, 0, 0],
      pos: portrait ? [0, 1700, 330] : [60, 1000, 1080],
    }),
  },
  minimap: { turnOffset: 46, coneScale: 0.6, startLine: '' },

  async setup(scene, { renderer, step, tr, brand }) {
    await step(0.3, tr('铺设赛道', 'Laying the track'));
    // 赛道半宽取 6.5 m（路宽约 13 m，示意；街道赛护墙紧贴路面）
    let asphalt, asphaltUV, entryEdges, exitKerbs;
    const track = buildTrack(scene, {
      circuitId: 'sg',
      points: TRACK_POINTS, pit: PIT, hw: 6.5, runoff: false, ads: ADS, kerbCurv: 0.006, pitSide: 'left',
      finishAsphalt: (material, path, uvMetres) => {
        asphalt = material;
        asphaltUV = uvMetres;
        addRoadFill(material, path.total, uvMetres, 2.30);
      },
      skipEdgeLine: (i, side, track) => side === 1 && (entryEdges ??= sgPitEntryEdges(track))(i),
      skipPitSideKerb: (i, track) => (exitKerbs ??= sgPitExitKerbs(track, PIT))(i),
    });
    buildStartGrid(scene, track, TURNS); // 起终点线与发车格：位置依据官方 Circuit Park Map，近似
    // F1 Pit Building（P 房）：位置与轮廓取自 OSM；建模与上海维修楼同一套——车库、车队名称牌与标志、赛车、技师、工程师控制台、遥测屏
    const frame = pitFrame(PITB);
    const pitb = buildPitBuilding(scene, brand, {
      circuitId: 'sg',
      P: frame, trackPoints: TRACK_POINTS, trackLabel: { name: 'MARINA BAY', km: '4.927 km' },
      garageSlots: SG_GARAGE_SLOTS, showApron: false, podium: false,
      band: ['FORMULA 1', '新加坡大奖赛', 'SINGAPORE GRAND PRIX', '滨海湾街道赛道', 'MARINA BAY 2026', 'FORMULA 1'], tvLive: 'LIVE · MARINA BAY',
    });
    buildSGPitLane(scene, PIT, track, pitb, asphalt, asphaltUV);
    await step(0.55, tr('加载周边道路、水系与建筑', 'Loading roads, water and buildings'));
    const artsFacade = esplanadeFacade();
    const { deckUndersideAt } = buildOSM(scene, { OSM_BUILDINGS, OSM_AREAS, OSM_LINES: alignRaceDecks(OSM_LINES, track) }, {
      treeKeepOut: [...esplanadeBridgeTreeClearance(), MERLION && { c: MERLION.c, r: 17 }].filter(Boolean),
      roadSupportClear: (x, n) => track.distTo(x, -n, 2) > 35,
      domeRoof: buildEsplanadeRoof,
      finishWater: LANDMARKS.esplanade && MERLION
        ? (material) => addBayGlints(material, { esplanade: LANDMARKS.esplanade, merlion: MERLION.c })
        : undefined,
      facade: { wall: '#9fa9b4', glass: '#566f88', cols: 2, glow: 0.09 },
      // 滨海湾金沙的塔楼（OSM 建筑部件，高 100 m 以上、在金沙一带）用深色玻璃幕墙
      specialFacade: (b) => {
        if (b.n === 'Esplanade Theatres on the Bay') return artsFacade;
        return b.h > 100 && Math.hypot(b.p[0] - LANDMARKS.mbs[0], b.p[1] - LANDMARKS.mbs[1]) < 150 ? 'landmark' : null;
      },
    });
    buildEsplanadeBridge(scene);
    // 金沙空中花园：OSM 的平台（min_height 193 → 207 m）上加三段式无边泳池、灯带、休息甲板与绿化
    const extraFarEmissives = [];
    const deck = OSM_BUILDINGS.find((b) => b.m > 150 && b.h > 200 && b.p.length > 20);
    const skyPark = (deck && LANDMARKS.tower3) ? buildSkyParkDetail(scene, { deck, tower3: LANDMARKS.tower3 }) : null;
    if (skyPark?.farEmissives) extraFarEmissives.push(...skyPark.farEmissives);
    if (GROVE) {
      const trees = buildSupertrees(scene, GROVE); // 滨海湾花园的超级树（位置示意，树丛轮廓取自 OSM）
      if (trees?.farEmissives) extraFarEmissives.push(...trees.farEmissives);
    }
    if (MERLION) buildMerlion(scene, MERLION); // 鱼尾狮（高 8.6 m）：位置取自 OSM Merlion Fountain
    if (FLYER) {
      const flyer = buildFlyer(scene, FLYER); // 新加坡摩天轮：轮径 150 m、总高 165 m、28 个轿厢（官网 / Wikipedia）
      if (flyer?.userData?.farEmissives) extraFarEmissives.push(...flyer.userData.farEmissives);
    }
    await step(0.72, tr('点亮滨海湾夜景', 'Lighting Marina Bay'));
    // 白天的太阳：2026-10-09（周五）当地 16:30、北纬 1.3° 算出的方位 —— 高度角约 35°、方位角约 261°（偏西）；
    // 夜间在现有路面上做连续补光，并单独控制滨水地标灯光。
    const pitPoly = [];
    for (let k = 0; k < PITB.p.length; k += 2) pitPoly.push([PITB.p[k], PITB.p[k + 1]]);
    const { stands, hitboxes } = buildSGStands(scene, track, {
      turns: TURNS,
      buildings: [...OSM_BUILDINGS, { p: PITB.p, h: PITB.h }].map((b) => ({ p: b.p, h: b.h })),
      water: OSM_AREAS.filter((a) => a.k === 'water'),
      deckUndersideAt,
      pitFace: { n0: frame.front[1] - frame.L / 2, n1: frame.front[1] + frame.L / 2 }, // 车库段在直道上的范围
      pitPoly,
    });
    // 2026-10-11 20:00 SGT 夜赛（日间 14:30 / 日落 18:36 / 月相 0.24）
    const env = buildEnvironment(scene, track, stands, renderer, {
      center: CENTER, trueNorth: TRUE_NORTH,
      sun: { az: 251.0, el: 64.0 },
      duskSun: { az: 262.8, el: 3.6 },
      moon: { az: 254.8, el: 34.0, phase: 0.24 },
      poles: false,
    });
    const groundMat = env.ground.material;
    groundMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = night;
      shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.055, 0.10), uNight * 0.85);`,
      )}`;
    };
    groundMat.customProgramCacheKey = () => 'sg-night-ground';

    const sgDecor = buildSingaporeNightDecor(scene, track, {
      buildings: OSM_BUILDINGS,
      areas: OSM_AREAS,
      stands,
      deckUndersideAt,
      mbs: LANDMARKS.mbs,
      extraFarEmissives,
    });
    if (sgDecor.glows?.length) env.glows.push(...sgDecor.glows);

    const sgHemi = new THREE.HemisphereLight('#35568c', '#c89b62', 0);
    const sgKey = new THREE.DirectionalLight('#f4ecd8', 0);
    sgKey.position.set(300, 1300, 600);
    scene.add(sgHemi, sgKey);

    return {
      track, stands, hitboxes, env,
      camBuildings: [...OSM_BUILDINGS, { k: 'yes', h: PITB.h, m: 0, r: '', n: 'F1 Pit Building', p: PITB.p, q: [] }],
      /** 每帧：车库内部细节离维修楼 260 m 以内才画 */
      update: pitDetailUpdater(pitb, {
        onUpdate(dt, camera) {
          const k = night.value;
          sgHemi.intensity = 0.22 * k;
          sgKey.intensity = 0.18 * k;
          sgDecor.update(camera);
          skyPark?.update(dt);
        },
      }),
    };
  },

  // ───────────── 文案 ─────────────
  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '4.927 km'],
      [t('比赛圈数', 'Race laps'), '62'],
      [t('弯道', 'Corners'), t('19 个', '19')],
      [t('首届大奖赛', 'First Grand Prix'), '2008'],
      [t('2026 年正赛', '2026 race'), t('10 月 11 日 · 当地 20:00 发车', 'Oct 11 · 20:00 local start')],
      [t('最高时速', 'Top speed'), t('约 325 km/h（6–7 号弯之间）', '≈ 325 km/h (Turns 6–7)')],
      [t('比赛圈速纪录', 'Race lap record'), t('1:33.808（汉密尔顿，2025）', '1:33.808 (Hamilton, 2025)')],
      [t('经典弯角', 'Signature corners'), t('1 号 Sheares · 7 号 Memorial', 'T1 Sheares · T7 Memorial')],
    ],
    notes: () => [
      t('赛道主要由滨海湾一带的城市道路围合而成，逆时针行驶；1 号弯是起终点直道尽头的 90° 左弯，13 号弯是赛道上最紧的左发卡。', 'The circuit is laid out on city streets around Marina Bay and runs anti-clockwise. Turn 1 is a 90° left at the end of the pit straight; Turn 13 is the tightest left-hand hairpin on the lap.'),
      t('弯号位置按官方的 19 弯左右方向序列与中心线曲率对应；4、6、15 号是官方称为“kink”的小角度弯，位置为近似。', 'Turn numbers are matched to the centreline by the official left/right sequence of the 19 corners and the curvature of the track; Turns 4, 6 and 15 are the shallow “kinks” and their positions are approximate.'),
      t(`看台位置依据官网各看台页面与官方 Circuit Park Map（该图不按比例绘制）；官网没有公布看台的长度、进深、高度和座位数，3D 体量和座位数为示意（座位按常规尺寸排满，可以选座、进入座位视角，但座位数不是官方数字）。标价是官网当前显示的三日票成人价（页面为 2027 年赛事，未找到 2026 年价格）。${SG_STANDS_NOTE}`, 'Stand locations follow the official grandstand pages and the official Circuit Park Map (not drawn to scale). The website gives no length, depth, height or seat count, so the 3D volumes and seat counts are schematic (seats are laid out at standard spacing — you can pick seats and view from them, but the count is not the official capacity). Prices are the 3-day adult prices currently shown on the website (the page is for the 2027 event; no 2026 prices were found). Includes 16 seated grandstands plus Paddock Club and Zone 4 Walkabout (dimensions and seating are schematic).'),
      t('维修楼和维修通道的走向取自 OSM，41 个车库开间的分配格局与每队一个比赛换胎位参考 FIA 2026 新加坡站维修通道图，11 支车队按 2026 车队年终积分榜（2027 赛季顺序）由入口至出口排列。快车道与车库侧工作区用白线分隔，车队指挥台沿维修墙布置。车库开间尺寸、通道宽度、指挥台位置和内部陈设为示意。', 'The pit building and pit lane alignment use OSM data. The FIA 2026 Singapore pit lane diagram guides the 41-bay layout and one race pit-stop position per team, ordered from entry to exit by the 2026 constructors\' standings (2027 season order). A white line divides the fast lane from the garage-side working lane, with team consoles along the pit wall. Bay dimensions, lane widths, console positions and interiors are illustrative.'),
    ],
    trademarkNote: () => t(
      '场景中还原的赛事冠名 FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX（新加坡航空为冠名赞助商）同属其各自权利人，仅以现场文字形式呈现。',
      'The event title FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX (Singapore Airlines) appears solely as plain-text venue details.',
    ),
    sources: () => t(
      '赛道中心线：<a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a>（MIT）；赛事与票务参考：新加坡大奖赛官网（singaporegp.sg，含 Circuit Park Map）、Formula 1 官网',
      'Track centreline: <a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a> (MIT); Event & ticketing references: Singapore GP website (singaporegp.sg, incl. Circuit Park Map) and formula1.com',
    ),
    guide: {
      night: () => t('默认夜赛夜景（20:00 发车），可切日间查看周边。', 'Opens at night for the 20:00 race start; switch to day to inspect the surroundings.'),
    },
  },
});
