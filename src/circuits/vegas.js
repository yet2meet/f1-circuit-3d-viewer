// 拉斯维加斯大道街道赛道（2026 拉斯维加斯大奖赛）档案。
// 资料与精度说明见 tools/vegas-sources.md。
import * as THREE from 'three';
import { t } from '../engine/i18n.js';
import { buildPitPath, indexPath } from '../kits/circuit-kit.js';
import { buildTrack } from '../engine/track.js';
import { night } from '../engine/util.js';
import { defineCircuit, pitEdgeSkip, placeStartControl, venueFromBounds } from '../kits/circuit-factory.js';
import { addRoadFill } from './sg/night-lighting.js';
import { buildLandmarks } from './vegas/landmarks.js';
import { buildPit } from './vegas/pit.js';
import { buildScenery } from './vegas/scenery.js';
import { buildVegasStands } from './vegas/stands.js';
import { loadCircuitJson } from '../engine/circuit-data.js';
import projection from './vegas/projection.json';

const map = await loadCircuitJson('lv');

const venue = venueFromBounds(map.bounds);

// 17 official corners along the counter-clockwise Las Vegas Strip Circuit (matched to map.track).
const TURNS = [
  [1, 688.53, -427.43],
  [2, 629.15, -391.52],
  [3, 516.78, -457.46],
  [4, 369.19, -406.75],
  [5, 357.24, 495.04],
  [6, 668.41, 545.30],
  [7, 708.11, 676.18],
  [8, 656.01, 702.75],
  [9, 690.24, 829.96],
  [10, 213.16, 886.33],
  [11, 92.97, 1107.39],
  [12, -126.57, 1203.35],
  [13, -360.48, 752.34],
  [14, -465.40, -680.85],
  [15, -419.85, -696.53],
  [16, -362.27, -742.67],
  [17, 437.46, -719.43],
];

// Plain-text event banners along street barriers (sponsor-neutral except official event title).
const ADS = [
  ['#0f1422', '#ffffff', 'LAS VEGAS STRIP CIRCUIT'],
  ['#e10600', '#ffffff', 'FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX 2026'],
  ['#161b28', '#ffd466', '拉斯维加斯大道街道赛道 · LAS VEGAS 2026'],
  ['#0e3b7a', '#ffffff', 'GRAND PRIX PLAZA · EAST HARMON · THE STRIP'],
];

const groundAt = () => 0;

export default defineCircuit({
  id: 'lv',
  TURNS,
  projection,
  venue,
  currency: '$',
  osmData: { OSM_BUILDINGS: map.buildings },
  center: [120, 220],
  defaultNight: true,
  home: {
    span: [1550, 1400],
    ref: 2450,
    offsets: (portrait) => ({
      target: [0, 0, 0],
      pos: portrait ? [0, 3250, 420] : [180, 2400, 1180],
    }),
  },
  minimap: { turnOffset: 42, coneScale: 0.72 },

  async setup(scene, { step, tr }) {
    await step(0.22, tr('铺设拉斯维加斯大道赛道', 'Laying Las Vegas Strip circuit'));
    const path = buildPitPath(map.pit, 1.8);
    const pitAt = indexPath(path.pts, false, 20);
    const pitExitIdx = map.pit.at(-1);

    const track = buildTrack(scene, {
      circuitId: 'lv',
      points: map.track,
      pit: map.pit,
      hw: 6.5,
      pitSide: 'left',
      runoff: false,
      ads: ADS,
      kerbCurv: 0.0055,
      wallColor: '#b4bac2',
      groundHeight: groundAt,
      skipEdgeLine: pitEdgeSkip(pitAt, 4.2, { side: 1 }),
      skipPitSideKerb(i, layout) {
        const join = layout.nearest(pitExitIdx[0], -pitExitIdx[1]);
        const d = (i - join + layout.N) % layout.N;
        return d <= 10 || d >= layout.N - 6;
      },
      finishAsphalt(material, tPath, uvMetres) {
        addRoadFill(material, tPath.total, uvMetres, 2.45);
      },
    });

    // Start/Finish control line in front of Grand Prix Plaza ([610.65, -533.29] -> Three.js z = +533.29)
    const start = track.nearest(610.65, 533.29);
    const { minimapStartLine } = placeStartControl(scene, track, TURNS, {
      startTurn: 17,
      startIndex: start,
      controlName: 'vegas-control-line',
    });

    await step(0.42, tr('搭建 Grand Prix Plaza 维修区', 'Building Grand Prix Plaza & pit lane'));
    const pit = buildPit(scene, track, map, path);

    await step(0.58, tr('点亮拉斯维加斯地标', 'Illuminating Strip landmarks'));
    const hero = buildLandmarks(scene, track, map);

    await step(0.72, tr('布置看台与座席', 'Placing grandstands & seats'));
    const { stands, hitboxes, standKeepOuts } = buildVegasStands(scene, track);

    await step(0.84, tr('构建酒店天际线与路网', 'Building Strip skyline & roads'));
    const scenery = buildScenery(scene, track, map, standKeepOuts);
    const landmarks = scenery.landmarks;

    const groundMat = new THREE.MeshStandardMaterial({ color: '#c4bdb0', roughness: 1, depthWrite: false });
    groundMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNight = night;
      shader.vertexShader = `varying vec2 vGroundXZ;\n${shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
      )}`;
      shader.fragmentShader = `varying vec2 vGroundXZ;\nuniform float uNight;\n${shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.072, 0.115), uNight * 0.90);`,
      ).replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uNight > 0.0) {
          vec2 d = (vGroundXZ - vec2(-40.0, -180.0)) / vec2(780.0, 1180.0);
          float city = exp(-dot(d, d) * 1.15);
          totalEmissiveRadiance += vec3(0.052, 0.046, 0.056) * city * uNight;
        }`,
      )}`;
    };
    groundMat.customProgramCacheKey = () => 'vegas-desert-ground';

    const vegasHemi = new THREE.HemisphereLight('#304678', '#d99b52', 0);
    const vegasKey = new THREE.DirectionalLight('#ffe6c0', 0);
    vegasKey.position.set(400, 1400, 700);
    scene.add(vegasHemi, vegasKey);

    return {
      track,
      stands,
      hitboxes,
      minimapStartLine,
      landmarks,
      groundAt,
      camBuildings: [...scenery.camBuildings, ...hero.camBuildings, ...pit.camBuildings],
      // 2026-11-21 20:00 PST 夜赛（日间 14:30 / 日落 16:12 / 盈凸月 0.92）
      envOpts: {
        sun: map.solar,
        duskSun: { az: 242.8, el: 3.5 },
        moon: { az: 140.0, el: 63.7, phase: 0.92 },
      },
      onEnv(env) {
        env.ground.material.dispose();
        env.ground.material = groundMat;
      },
      shadowBias: 0.25,
      glows: scenery.glows,
      update(dt, camera) {
        const k = night.value;
        vegasHemi.intensity = 0.22 * k;
        vegasKey.intensity = 0.18 * k;
        scenery.update(camera);
        pit.update(camera);
        hero.update(dt);
      },
    };
  },

  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '6.201 km'],
      [t('比赛圈数', 'Race laps'), '50'],
      [t('弯道', 'Corners'), t('17 个', '17')],
      [t('赛道方向', 'Direction'), t('逆时针', 'Counter-clockwise')],
      [t('2026 年正赛', '2026 race'), t('11 月 21 日 · 当地 20:00 发车', 'Nov 21 · 20:00 PST')],
      [t('正赛圈速纪录', 'Race lap record'), '1:33.365 (Verstappen, 2025)'],
      [t('经典弯角', 'Signature corners'), t('T5–T9 Sphere 弯组 · T14–T16 减速弯', 'T5–T9 Sphere · T14–T16 Strip Chicane')],
    ],
    notes: () => [
      t('采用拉斯维加斯大道街道赛道现役 17 弯逆时针布局（官方 6.201 km），沿 Harmon、Koval、Sands 与 Las Vegas Boulevard 穿行。场地为平面基准，局部路宽、路肩与连续护墙为示意。',
        'Uses the 17-corner counter-clockwise Las Vegas Strip Circuit (6.201 km official), weaving along Harmon, Koval, Sands and Las Vegas Boulevard. Flat datum; track width, kerbs and barriers are illustrative.'),
      t('按 OpenStreetMap 测绘与公开尺寸还原 Grand Prix Plaza 四层维修楼（含屋顶 F1 标志巨屏）、Sphere 巨球、百乐宫音乐喷泉与湖体、巴黎酒店埃菲尔铁塔、High Roller 摩天轮、单轨高架及过街天桥；夜间光影与建筑窗格为程序化视觉示意。',
        'Models Grand Prix Plaza (4 stories + rooftop F1 display), the Sphere, Fountains of Bellagio, Paris Eiffel Tower, High Roller wheel, Monorail viaduct and Strip pedestrian bridges from OSM and published dimensions; night lighting and facade glows are procedural.'),
      t('涵盖 East Harmon（PG1–PG3 主看台群、T3）、Koval（KOV、Flamingo 观赛区）、T-Mobile Sphere 区（SG1–SG8）、T12、百乐宫喷泉俱乐部、West Harmon（WH）及围场俱乐部，2026 美元参考起价依据公开赛事票务口径，台体与排座为示意。',
        'Covers East Harmon (PG1–PG3, T3), Koval (KOV, Flamingo Zone), T-Mobile Zone at Sphere (SG1–SG8), T12, Bellagio Fountain Club, West Harmon (WH) and Paddock Club. Reference 2026 USD rates follow published tiers; stands and seats are schematic.'),
    ],
    trademarkNote: () => t(
      '场景中还原的赛事名称 FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX 及 Sphere、Bellagio、Paris Las Vegas、High Roller 等地标名称均归各自权利人所有，仅作现场识别用途。',
      'Event title FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX and landmark names (Sphere, Bellagio, Paris Las Vegas, High Roller) belong to their respective owners and appear strictly for venue identification.',
    ),
    sources: () => t(
      '赛道中心线：<a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a>（MIT）；赛事与票务参考：F1 拉斯维加斯大奖赛官网（f1lasvegasgp.com）、Formula 1 官网',
      'Track centreline: <a href="https://github.com/bacinger/f1-circuits" target="_blank" rel="noopener">bacinger/f1-circuits</a> (MIT); Event & ticketing references: F1 Las Vegas GP (f1lasvegasgp.com) and formula1.com',
    ),
    guide: {
      night: () => t('默认夜赛夜景（20:00 PST 发车），可切日间查看城市街景。',
        'Opens in night-race lighting (20:00 PST start); switch to day to inspect the Strip.'),
    },
  },
});
