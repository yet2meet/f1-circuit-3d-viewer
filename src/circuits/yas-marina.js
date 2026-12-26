import * as THREE from 'three';
import { loadCircuitJson } from '../engine/circuit-data.js';
import { t } from '../engine/i18n.js';
import { buildTrack } from '../engine/track.js';
import { ribbon, std, V } from '../engine/util.js';
import { defineCircuit, placeStartControl, venueFromBounds } from '../kits/circuit-factory.js';
import { bounds, fitRunoffToStands, indexPath, plainAsphalt } from '../kits/circuit-kit.js';
import { buildFerrariWorld } from './ae/ferrari-world.js';
import { buildYasLandmarks } from './ae/landmarks.js';
import { buildYasPit, yasPitProfile } from './ae/pit.js';
import { buildYasScenery, yasLandscaping } from './ae/scenery.js';
import { buildYasStands, yasStandCatalog } from './ae/stands.js';

const map = await loadCircuitJson('ae');

// FIA 2026 corner sequence on the independent, projected OSM centerline.
const TURNS = [
  [1, 500, 353], [2, 453, 588], [3, 274, 701], [4, 298, 910], [5, 233, 1272],
  [6, -153, 140], [7, -89, 142], [8, -43, -12], [9, 651, -381],
  [10, 366, -271], [11, 256, -185], [12, 230, -69], [13, 341, -31],
  [14, 336, 66], [15, 61, 60], [16, -43, 264],
];
const BACK_BRIDGE = map.backBridge.map(p => V(...p));
const backSpan = BACK_BRIDGE[0].distanceTo(BACK_BRIDGE[1]);
const backAxis = BACK_BRIDGE[1].clone().sub(BACK_BRIDGE[0]).normalize();
const bridgeStation = p => backAxis.dot(p.clone().sub(BACK_BRIDGE[0]));
const bridgeHeight = p => {
  const s = bridgeStation(p);
  return 6.25 * THREE.MathUtils.smoothstep(s, -92, 0) * (1 - THREE.MathUtils.smoothstep(s, backSpan, backSpan + 92));
};

export default defineCircuit({
  id: 'ae', TURNS, projection: map.projection,
  venue: venueFromBounds(map.bounds), currency: 'AED ', defaultNight: true,
  osmData: { OSM_BUILDINGS: [] },
  center: [225, 405],
  home: {
    span: [1200, 520], ref: 2080,
    offsets: portrait => ({ target: [0, 0, 0], pos: portrait ? [30, 2730, 460] : [155, 2460, 1130] }),
  },
  mapCamera: { bounds: bounds(map.sceneBoundary), zoomOutFactor: 1.05, tiltRange: [400, 1000] },
  minimap: { turnOffset: 27, coneScale: 0.8 },

  async setup(scene, { step, tr, brand }) {
    await step(0.22, tr('铺设亚斯码头赛道', 'Laying the Yas Marina circuit'));
    const pitProfile = yasPitProfile(map);
    const pitAt = pitProfile.at;
    const layout = map.stands;
    const polygons = [...yasStandCatalog(layout).standPlans(),
      ...layout.filter(s => s.type !== 'seats' && !s.baseY)].map(s => s.polygon);
    const isAtGrade = (i, side, track, extra, reach = 4.05) => {
      const p = track.pts[i].clone().addScaledVector(track.nor[i], side * (track.widthAt(i) + extra));
      const hit = pitAt(p.x, p.z);
      return hit && Math.abs(p.y - hit.height) < 0.65 && hit.d < reach;
    };
    const track = buildTrack(scene, {
      circuitId: 'ae',
      points: map.track, hw: 6.5, wallGap: 3.2, wallColor: '#a8b6b7', runoffScale: 0.65,
      runoffMaterial: std('#189eac', { roughness: 0.91 }, 0.49),
      finishAsphalt: plainAsphalt('#45494f'),
      setTrackHeights(pts) {
        for (const p of pts) if (Math.abs(p.x) < 100 && p.z < -410 && p.z > -675) p.y = bridgeHeight(p);
      },
      groundHeight: (x, z) => pitProfile.groundAt(x, z),
      prepareGround(track) {
        fitRunoffToStands(track, polygons, { wallGap: 3.2, margin: 1.4 });
        // Use the same fit along the right-hand edge by reflecting the lateral frame.
        fitRunoffToStands({ ...track, nor: track.nor.map(n => n.clone().negate()), gwL: track.gwR },
          polygons, { wallGap: 3.2, margin: 1.4 });
      },
      skipEdgeLine: (i, side, track) => isAtGrade(i, side, track, -0.4, 2.85),
      skipPitSideKerb: (i, track) => isAtGrade(i, -1, track, 1.0),
      skipScenery(i, track) {
        const p = track.pts[i];
        const hit = pitAt(p.x, p.z);
        const d = hit && pitProfile.grade(hit.i);
        const [start, roof, exit, end] = pitProfile.section;
        return p.y > 0.5 || Boolean(hit && ((d >= start && d < roof) || (d >= exit && d < end)) && hit.d < 14);
      },
      skipBarrier(i, side, track) {
        const extra = 3.2 + (side > 0 ? track.gwL[i] : track.gwR[i]);
        const p = track.pts[i].clone().addScaledVector(track.nor[i], side * (track.hw + extra));
        const lane = pitAt(p.x, p.z);
        const d = lane && pitProfile.grade(lane.i);
        const [start, roof, exit, end] = pitProfile.section;
        return isAtGrade(i, side, track, extra, 4.65) ||
          Boolean(lane && lane.d < 4 && ((d >= start && d < roof) || (d >= exit && d < end)));
      },
    });
    const bridge = new THREE.Mesh(ribbon(track.path, {
      offA: 8.1, offB: -8.1, y: -0.62,
      skip: i => track.pts[i].y <= 0.65,
    }), std('#c5beb1', { side: THREE.DoubleSide }, 0.28));
    bridge.name = 'ae-back-straight-deck';
    scene.add(bridge);
    const { minimapStartLine } = placeStartControl(scene, track, TURNS, {
      startTurn: 16, startIndex: track.nearest(278, -313), finishIndex: track.nearest(110, -289),
      controlName: 'yas-marina-control-line',
    });

    await step(0.41, tr('接通维修道与下穿隧道', 'Connecting the pit lane and its tunnel'));
    const pit = buildYasPit(scene, track, map, pitProfile);
    const landscaping = yasLandscaping(track, map, layout, pit);
    await step(0.58, tr('搭建看台与观景平台', 'Building grandstands and viewing terraces'));
    const { stands, hitboxes } = buildYasStands(scene, track,
      layout.map(item => item.code === 'HILL' ? { ...item, surface: landscaping.hill } : item));
    await step(0.74, tr('搭建 W 酒店及游艇码头', 'Building W Abu Dhabi and Yas Marina'));
    const hero = buildYasLandmarks(scene, map, track);
    const ferrariWorld = buildFerrariWorld(scene, map.ferrariWorld, brand);
    const scenery = buildYasScenery(scene, track, map, layout, pit, landscaping);
    const raisedTrack = indexPath(track.pts, true, 18);
    return {
      track, stands, hitboxes, minimapStartLine, landmarks: [...hero.landmarks, ferrariWorld],
      groundAt(x, z) {
        const race = raisedTrack(x, z);
        return race?.d < track.hw && race.height > 0.1 ? race.height : pitProfile.groundAt(x, z);
      },
      camBuildings: [...hero.camBuildings, pit.camBuilding],
      satelliteCuts: pitProfile.cuts,
      hideGround: true,
      envOpts: { sun: { az: 210.7, el: 35.3 }, duskSun: { az: 243.8, el: 3.5 } },
      shadowBias: 0.21,
      update(dt, camera) {
        hero.update(dt);
        scenery.update(dt);
        pit.update(camera);
      },
    };
  },
  info: {
    facts: () => [
      [t('赛道长度', 'Track length'), '5.281 km'],
      [t('比赛圈数', 'Race laps'), '58'],
      [t('弯道', 'Corners'), t('16 个', '16')],
      [t('赛道方向', 'Direction'), t('逆时针', 'Counter-clockwise')],
      [t('2026 年正赛', '2026 race'), t('12 月 6 日 · 当地 17:00 发车', 'Dec 6 · 17:00 GST')],
      [t('经典弯角', 'Signature corners'), t('T5 发夹弯 · T9 码头弯', 'T5 hairpin · T9 Marsa Corner')],
    ],
    notes: () => [
      t('按 2026 FIA 赛事图核对 2021 年改建后的赛道。维修出口先下穿 T1，再爬升汇入主赛道。隧道坡度、净空与建筑细节为模型值。',
        'The 2021 layout follows the 2026 FIA circuit map. The pit exit dips under T1, then climbs to the merge. Grades, clearances and architectural details are modeled.'),
      t('五座永久看台及北、西直道看台都有独立席位，草坡和款待区以可辨识的三维结构呈现。票价为 2026 年官方四日票参考起价，单位为阿联酋迪拉姆。',
        'Five permanent grandstands plus North and West Straight stands have modeled seats. The hillside and hospitality areas have separate 3D structures. Prices are published 2026 four-day starting rates in UAE dirhams.'),
    ],
    trademarkNote: () => t('赛事及地标名称归各自权利人所有，仅作场馆辨识。',
      'Event and landmark names belong to their respective owners and are used for venue identification.'),
    sources: () => t(
      '<a href="https://www.fia.com/system/files/decision-document/2026_abu_dhabi_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf" target="_blank" rel="noopener">FIA 2026 赛图与维修道图</a> · <a href="https://www.abudhabigp.com/en/formula1/tickets-2026/" target="_blank" rel="noopener">主办方票务</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      '<a href="https://www.fia.com/system/files/decision-document/2026_abu_dhabi_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf" target="_blank" rel="noopener">FIA 2026 circuit and pit maps</a> · <a href="https://www.abudhabigp.com/en/formula1/tickets-2026/" target="_blank" rel="noopener">Official ticketing</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'),
    guide: { night: () => t('默认显示夜景，可切换到日间查看维修道、看台和滨海地标。',
      'Opens at night. Switch to daylight to inspect the pit lane, grandstands and marina landmarks.') },
  },
});
