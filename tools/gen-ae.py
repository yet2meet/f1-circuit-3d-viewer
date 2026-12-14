"""Generate Yas Marina's meter-based scene from the retained OSM extract."""

import math
from pathlib import Path

from lib.osm_parser import parse_building_height, parse_osm_gz
from lib.proj import LocalProjection, in_box, poly_area, signed_area, write_compact_json

ROOT = Path(__file__).resolve().parents[1]
PROJECTION = LocalProjection(24.4672, 54.6031)
BOUNDS = [-990, -820, 1050, 1550]
TRACK = [168477013, 1469184731, 1469184732, 188337196, 1255169703, 1255169704]
PIT = [176695254, 176695255, 176695253]
COAST = [24293927, 312181485, 188215353, 188205155, 188215354]
STANDS = [188731381, 168411369, 133907352, 133907081, 133907079]
HOTEL = [1228229328, 520940413]
GARAGES = 133907082
TOWER = [1473728616, 1473728615, 188339057]
FERRARI_WORLD = 139010069
SCENE_BOUNDARY = [
    [-1090, -850], [-665, -1175], [-50, -1190], [660, -920], [990, -555],
    [1000, 100], [980, 650], [945, 1210], [918, 1750], [885, 2120],
    [690, 2250], [210, 2260], [-250, 2030], [-730, 1550], [-1100, 1190],
    [-1320, 490], [-1290, -245],
]


def generate():
    nodes, ways, _ = parse_osm_gz(ROOT / 'tools/osm-raw-ae/venue.osm.gz', PROJECTION.project_rounded)

    def points(wid):
        return [nodes[n] for n in ways[wid][0] if n in nodes]

    def chain(ids):
        out = points(ids[0])
        for wid in ids[1:]:
            segment = points(wid)
            assert out[-1] == segment[0], (wid, out[-1], segment[0])
            out.extend(segment[1:])
        return out

    def stand(code, polygon, target, **extra):
        return {'code': code, 'type': 'seats', 'covered': True, 'membraneRoof': True,
                'polygon': polygon, 'target': target, **extra}

    def rectangle(a, b, depth):
        length = math.dist(a, b)
        east = (b[1] - a[1]) * depth / length
        north = (a[0] - b[0]) * depth / length
        return [a, b, [round(b[0] + east, 2), round(b[1] + north, 2)],
                [round(a[0] + east, 2), round(a[1] + north, 2)]]

    track = chain(TRACK)
    assert track[0] == track[-1] and signed_area(track[:-1]) > 0
    length = sum(math.dist(a, b) for a, b in zip(track, track[1:]))
    assert abs(length / 5281 - 1) < 0.005, length
    pit = chain(PIT)
    excluded = {*STANDS, *HOTEL, GARAGES, *TOWER, FERRARI_WORLD}
    roads, buildings, greens = [], [], []
    widths = {'trunk': 11, 'primary': 9, 'secondary': 7, 'tertiary': 6,
              'unclassified': 5, 'service': 4.2, 'pedestrian': 4, 'footway': 2.1,
              'steps': 1.9, 'path': 1.6}
    for wid, (_, tags) in ways.items():
        path = points(wid)
        if len(path) < 2 or not any(in_box(*p, BOUNDS, 30) for p in path):
            continue
        kind = tags.get('highway', '').removesuffix('_link')
        if kind in widths and tags.get('tunnel') != 'yes':
            if tags.get('service') == 'parking_aisle' and len(path) < 6:
                continue
            bridge = tags.get('bridge') == 'yes'
            roads.append({'id': wid, 'p': path, 'w': widths[kind],
                          'walk': kind in ('footway', 'path', 'steps', 'pedestrian'),
                          **({'bridge': True} if bridge else {})})
        if path[0] != path[-1] or len(path) < 4:
            continue
        ring = path[:-1]
        if wid not in excluded and tags.get('building') not in (None, 'grandstand', 'roof') and poly_area(ring) > 90:
            h = parse_building_height(tags, poly_area(ring), {}, area_tiers=[(400, 5), (2000, 8), (math.inf, 12)])
            levels = tags.get('building:levels', '')
            buildings.append({'id': wid, 'p': ring, 'h': h, 'kind': tags['building'],
                              **({'levels': int(levels)} if levels.isdecimal() and int(levels) > 0 else {}),
                              **({'roof': True} if tags['building'] in ('carport', 'canopy') else {})})
        if poly_area(ring) > 150 and (tags.get('landuse') == 'grass' or
                                     tags.get('leisure') in ('park', 'garden')):
            greens.append(ring)

    east = chain(COAST)
    # Complete the western perimeter and join beyond the playable northern extent.
    west = chain([168410972, 820460596])
    land = west + east[1:]
    marina = points(188466584)[:-1]
    marina_walk = points(188732722)
    # Keep the OSM span level above the race surface and grade its approaches
    # back into the mapped pedestrian routes.
    road_by_id = {road['id']: road for road in roads}
    south_path = road_by_id[520933546]
    a, b = south_path['p'][2:]
    south = [round(start + 0.43 * (end - start), 2) for start, end in zip(a, b)]
    approach = [south, *south_path['p'][1:3][::-1], marina_walk[0]]
    south_path['p'] = [south, b]
    north = points(1418547633)[0]
    bridge = road_by_id[188732722]
    bridge['p'] = [*approach, marina_walk[1], north]
    first_landing = sum(math.dist(p, q) for p, q in zip(approach, approach[1:]))
    bridge['levelRange'] = [first_landing, first_landing + math.dist(*marina_walk)]
    front = points(168411369)[30:74:2]
    depth = 20.4
    rear = []
    for j, (x, n) in enumerate(front):
        a = front[max(0, j - 1)]
        b = front[min(len(front) - 1, j + 1)]
        chord = math.dist(a, b)
        rear.append([round(x - depth * (b[1] - a[1]) / chord, 2),
                     round(n + depth * (b[0] - a[0]) / chord, 2)])
    layout = [
        stand('M', points(188731381)[:-1], [265, 310], maxRows=18, seatingEye=[258, 26, -290]),
        stand('N', front + rear[::-1], [231, 1230], depth=depth, arc=list(range(len(front))), maxRows=20,
              seatingEye=[233, 28, -1310]),
        stand('W6', rectangle([-139, 308], [-197, 121], 18.7), [-124, 244], family='W', section='6', maxRows=17),
        stand('W7', rectangle([-184, 98], [-102, 59], 15.3), [-92, 139], family='W', section='7', maxRows=15),
        stand('S', points(133907081)[:-1], [531, -424], maxRows=17, seatingEye=[535, 26, 421]),
        stand('MAR', points(133907079)[:-1], [148, -201], maxRows=18, seatingEye=[165, 26, 192]),
        stand('NS', rectangle([76, 958], [145, 1155], -16.15), [136, 1020], maxRows=17,
              seatingEye=[150, 26, -1041]),
        stand('WS', rectangle([-148, 326], [-105, 460], -17), [-106, 369], maxRows=17,
              seatingEye=[-89, 26, -379]),
    ]
    # Media-kit locations and schematic extents for grass and hospitality terraces.
    venues = [
        ('PC', [211, 279], [346, 298], 15, [281, 313], 5.0, 6.4, 'garage'),
        ('D2', [433, 645], [484, 636], 18, [425, 609], 5.2, 0, None),
        ('SUN', [323, 995], [314.3, 1068], -12.2, [294, 1033], 3.6, 2.95, 'central'),
        ('CC', [-35.1, 617], [-27.7, 641], -24, [-7, 633], 3.7, 8.92, 188860555),
        ('D9', [659, -434], [687, -399], 13, [625, -413], 4.7, 0, None),
        ('LUNA', [133, 112], [173, 117], -17, [127, 60], 3.1, 12, 188732696),
        ('16360', [-13.5, 307], [19.5, 312], -10, [-18, 271], 4.4, 2.55, 'terrace'),
        ('SHAMS', [218, 1367], [257, 1369], -10.7, [232, 1272], 3.6, 15.8, 'N'),
        ('HOUSE', [320.3, -368.8], [361.2, -388.7], 10.6, [377, -359], 3.8, 8, 1273325681),
        ('SC', [486, -458], [554, -488], 8, [534, -435], 3.8, 0, 'S'),
        ('NSC', [145.4, 1156.5], [150.8, 1172.5], -10.8, [172, 1165], 3.1, 3.45, 'NS'),
    ]
    layout += [{'code': code, 'type': 'hospitality',
                'polygon': rectangle(a, b, width), 'target': target, 'height': height, 'baseY': base,
                **({'host': host} if host is not None else {})}
               for code, a, b, width, target, height, base, host in venues]
    # These lounges sit behind a higher structure when viewed from trackside.
    venue_eyes = {
        'PC': [348, 28, -355], 'D2': [400, 24, -601], 'SUN': [248, 25, -1005],
        'CC': [20, 24, -602], 'D9': [627, 20, 448], 'LUNA': [199, 29, -71],
        '16360': [38, 19, -277], 'SHAMS': [296, 36, -1330], 'HOUSE': [389, 29, 331],
        'SC': [455, 28, 517], 'NSC': [187, 18, -1140],
    }
    # The numbered lounge markers show entrances. For race viewing, use the
    # track-facing balconies or the included grandstand seats for Club tickets.
    viewing = {
        'PC': {'eye': [278, 13.75, -290.1], 'aim': [277, 0.65, -310], 'radius': 27},
        'SUN': {'eye': [306.2, 4.83, -1042], 'aim': [289, 0.65, -1061], 'radius': 22},
        'CC': {'eye': [-31.8, 10.90, -629], 'aim': [-3, 0.65, -634], 'radius': 20},
        'D2': {'eye': [452.20, 1.87, -624.62], 'aim': [426, 0.65, -611], 'radius': 17},
        'D9': {'eye': [677.1, 1.9, 412.7], 'aim': [644, 0.65, 417], 'radius': 28},
        'LUNA': {'eye': [136.7, 13.93, -113.1], 'aim': [63, 0.65, -59], 'radius': 12},
        '16360': {'eye': [4.3, 4.45, -311.8], 'aim': [-35, 0.65, -281], 'radius': 26},
        'SHAMS': {'eye': [239, 17.72, -1370], 'aim': [234, 0.65, -1272], 'radius': 22},
        'HOUSE': {'eye': [342, 9.90, 380.2], 'aim': [363, 0.65, 344], 'radius': 24},
        'NSC': {'stand': 'NS', 'row': 9, 'aim': [142, 0.65, -1050], 'radius': 30,
                'terraceEye': [146, 5.35, -1164.8], 'terraceAim': [174, 0.65, -1170]},
        'SC': {'stand': 'S', 'row': 9, 'aim': [534, 0.65, 424], 'radius': 30},
    }
    for item in layout:
        if item['code'] in venue_eyes:
            item['overviewEye'] = venue_eyes[item['code']]
            item['viewing'] = viewing[item['code']]
        if item['code'] == 'CC':
            item['supportY'] = 8
    layout.append({
        'code': 'HILL', 'type': 'grass', 'height': 8.4, 'baseY': 0, 'target': [270, 759],
        'polygon': [[76, 630], [119, 628], [170, 656], [218, 707], [235, 761], [228, 819],
                    [198, 869], [154, 913], [132, 912], [111, 871], [98, 811], [68, 740], [59, 684]],
    })
    result = {
        'bounds': BOUNDS, 'projection': PROJECTION.to_dict(), 'track': track[:-1], 'sourceLength': round(length, 2),
        'pit': pit, 'portals': [points(PIT[1])[0], points(PIT[1])[-1]],
        'backBridge': points(188337196),
        'land': land, 'sceneBoundary': SCENE_BOUNDARY, 'piers': [marina, points(188732724)[:-1]],
        'shore': chain([188215353, 188205155]),
        'buildings': buildings, 'roads': roads, 'greens': greens,
        'referenceStands': {wid: points(wid)[:-1] for wid in STANDS},
        'stands': layout,
        'hotel': [points(wid)[:-1] for wid in HOTEL],
        'garage': [[97.5, 263.25], [448.5, 314.35], 24.5],
        'tower': [574, 356.5],
        'ferrariWorld': {'outline': points(FERRARI_WORLD)[:-1], 'funnel': [385, 1847], 'shield': [345, 1710],
                         'entrance': [441, 1994]},
    }
    write_compact_json(ROOT / 'public/circuits/ae/map-data.json', result)
    print(f'Track: {length:.2f} m CCW | {len(track)-1} points | pit: {len(pit)} points | {len(roads)} roads')


if __name__ == '__main__':
    generate()
