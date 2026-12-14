# F1 Circuit 3D Viewer

**English** · [简体中文](README.zh-CN.md)

Explore Shanghai International Circuit, Marina Bay Street Circuit, Circuit de Monaco, Silverstone, Suzuka, Red Bull Ring (Spielberg), Autodromo Nazionale Monza, Melbourne Albert Park, Las Vegas Strip Circuit, and Yas Marina Circuit in your browser. Find grandstands and available reference prices, look out from a modeled seat, and navigate using nearby landmarks.

| Circuit | What's modeled | Live viewer |
| --- | --- | --- |
| **Shanghai International Circuit** · 5.451 km · 16 turns | Grandstands and seating sections, the pit building, paddock, infield kart track, surrounding roads, and the metro line. Opens in daylight. | [Explore Shanghai](https://shanghai-f1-circuit.pages.dev/?c=sh) |
| **Marina Bay Street Circuit** · 4.927 km · 19 turns | 16 grandstands with selectable seats plus Paddock Club and Zone 4 Walkabout, the F1 Pit Building and pit lane, city roads and bridges, and Marina Bay landmarks. Opens at night. | [Explore Singapore](https://shanghai-f1-circuit.pages.dev/?c=sg) |
| **Silverstone Circuit** · 5.891 km · 18 turns | 2025 British Grand Prix layout, including Hamilton Straight A/B, The Loop, Landostand (19 seated entries + Paddock Club & GA), the Silverstone Wing, pit lane, the Stowe infield, and venue roads. Opens in daylight. | [Explore Silverstone](https://shanghai-f1-circuit.pages.dev/?c=gb) |
| **Suzuka Circuit** · 5.807 km · 18 turns | 2026 Japanese Grand Prix layout with the figure-eight crossover, spring cherry blossoms, Circuit Wheel, pit facilities, 19 seated grandstand entries plus Paddock Club and GRAN VIEW. Opens in daylight. | [Explore Suzuka](https://shanghai-f1-circuit.pages.dev/?c=jp) |
| **Autodromo Nazionale Monza** · 5.793 km · 11 turns | 2026 Italian Grand Prix layout with the first chicane, Curva Alboreto, historic banking, pit facilities, 26 seated entries plus Circolare Prato GA and Paddock Club. Opens in daylight. | [Explore Monza](https://shanghai-f1-circuit.pages.dev/?c=it) |
| **Albert Park Grand Prix Circuit** · 5.278 km · 14 turns | 2026 Australian Grand Prix layout with Albert Park Lake and islands, Lakeside Stadium, 17 reserved grandstands, 11-team pit building, track footbridges, and park roads. Opens in daylight. | [Explore Melbourne](https://shanghai-f1-circuit.pages.dev/?c=au) |
| **Las Vegas Strip Circuit** · 6.201 km · 17 turns | 2026 Las Vegas Grand Prix counter-clockwise layout with 4-story Grand Prix Plaza and rooftop F1 LED, Sphere, Fountains of Bellagio, Paris Eiffel Tower, High Roller wheel, Monorail viaduct, and 9 viewing zones (incl. PG1–PG3 and SG1–SG8). Opens at night. | [Explore Las Vegas](https://shanghai-f1-circuit.pages.dev/?c=lv) |
| **Red Bull Ring** · 4.326 km · 10 turns | 2026 Austrian Grand Prix clockwise alpine layout with EU-DEM terrain modeling the ~65 m climb from T1 to T3, Austrian-flag runoffs at T1/T9/T10, Der Bulle vom Spielberg, Voestalpine Wing, 11-team pit complex, 4 underpasses, and 12 viewing zones. Opens in daylight. | [Explore Red Bull Ring](https://shanghai-f1-circuit.pages.dev/?c=at) |
| **Circuit de Monaco** · 3.337 km · 19 turns | 2026 Monaco Grand Prix clockwise high-relief street layout combining EU-DEM terrain and harbor datum to capture the ~43 m climb to Casino Square, Fairmont Hairpin, illuminated Tunnel Louis II underpass, Port Hercule superyachts, Casino, Piscine, 11-team curved pit lane, and 17 viewing zones. Opens in daylight. | [Explore Monaco](https://shanghai-f1-circuit.pages.dev/?c=mc) |
| **Yas Marina Circuit** · 5.281 km · 16 turns | 2026 Abu Dhabi Grand Prix counter-clockwise layout with a pit-exit tunnel, W Abu Dhabi towers and illuminated gridshell, yacht marina, Shams Tower, seven grandstand entries with selectable seats, Abu Dhabi Hill and hospitality areas. Opens at night. | [Local preview](http://localhost:5173/?c=ae) |

## Using the viewer

- Switch cities from the circuit menu in the upper-left corner. The view transitions through the globe. The bare homepage opens Shanghai on a first visit and remembers your last circuit in the same browser. Links with `?c=sh`, `?c=sg`, `?c=mc`, `?c=gb`, `?c=jp`, `?c=at`, `?c=it`, `?c=au`, `?c=lv`, or `?c=ae` select a circuit directly.
- Find your bearings with the minimap, turn markers, and landmarks. Open the grandstand list to browse sections and available reference prices, then select a seat to see the circuit from there. The model generates seat numbers.
- Switch between English and Chinese or between day and night, and toggle the satellite basemap. The layout supports portrait phones. You can create a poster of the current view with a QR code or copy the circuit link.

## Singapore scene

- **Night lighting** adds separate fill to the racing surface and pit lane. The Esplanade, Merlion, and Singapore Flyer have individual lighting, with localized reflections along the waterfront.
- **Roads and bridges** include restored connections at Esplanade Bridge, the Sheares viaduct ramps, and Jubilee Bridge. Elevated roads join at shared OpenStreetMap endpoints. Connected decks use consistent elevations and surfacing at their joints. Piers avoid the circuit and neighboring roads, and grandstands below bridges follow the modeled clearance.
- **Grandstands and pit lane** include tiered aisles, entrances, and railings, as well as team garages, the fast lane, pit stop bays, pit-wall consoles, and crew.
- **Pit entry and exit** taper into the racing surface. The entry has a dashed line that becomes solid, and the exit has a yellow divider with red-and-white edges before Turn 1. Both junctions share the main track's asphalt texture and night lighting.

## Silverstone scene

- **Grandstands** cover 30 named seated sections from the 2025 event map (including Hamilton Straight A/B and The Loop, organized into 19 seated groups), plus Paddock Club and General Admission (21 entries total). Open Landostand or another group to browse its sections and modeled seats. Silverstone uses dynamic pricing with no single fixed price list (2025/2026 3-day stands ranged roughly £430–£909+, with Landostand at £474 in 2025 and from £539 in 2026).
- **Pit facilities** include the Silverstone Wing, 41 garage bays, the fast lane, pit stop bays, and consoles for eleven teams.
- **Venue landmarks** include the Stowe infield, Porsche Experience Centre, the Hilton, and the venue's bridges.

## Suzuka scene

- **Landmarks and cherry blossoms.** Select the Main Gate cherry avenue, the first Esses blossoms, the Circuit Wheel, or the figure-eight crossover for a closer view. Pale pink blossoms also appear around Welcome Square, S‑PLAZA, and the surrounding wooded areas.
- **Grandstands and pit facilities.** Browse 21 entries (19 seated grandstand groups plus Paddock Club and GRAN VIEW), such as A1 and A2 within Grandstand A. The main straight is flanked by the pit lane, team garages, and paddock.
- **Entrance routes.** Walks from the Main Gate and Hotel Gate join near Welcome Square and continue over the footbridge, past the Circuit Wheel, and through GP Square to the main grandstand.

Seat numbers, entrances, pavement dimensions, tree locations, pit facilities, and bridge details are illustrative; 3-day reference prices follow Suzuka's published 2027 Japanese GP advance adult rates (JPY, tax incl.). [Suzuka sources and modeling notes](tools/suzuka-sources.md)

## Monza scene

- **Race circuit and historic oval.** Select Serraglio underpass to see the historic oval's concrete bridge from the modern track.
- **Spectator gates and grandstands.** The 2026 spectator guide identifies five recommended spectator entrances at Vedano, Santa Maria, Costa Bassa, Lesmo, and Mirabello. Includes 28 entries (26 seated grandstand groups plus Circolare Prato GA and Paddock Club).
- **Pits.** Eleven teams follow the FIA pit drawing. The model includes the fast lane, the pit wall, pit stop markings, and furnished garages.

Bridge clearances, unmeasured stand boundaries, walkway connections, garage details and individual seats are illustrative; 3-day reference prices follow Monza's official 2026 Italian GP price list (EUR, VAT incl.). [Monza sources and modeling notes](tools/monza-sources.md)

## Melbourne scene

- **Circuit and lakeside landmarks.** Uses the 2022+ 14-corner clockwise layout with the fast lakeside straight to Turns 9–10. Models Albert Park Lake (with Gunn Island, two smaller islands, and seven piers), Lakeside Stadium, MSAC, and the golf course from OpenStreetMap.
- **Grandstands, gates, and footbridges.** Includes all 17 active 2026 reserved grandstands (including the new Piastri stand and excluding Moss removed for 2026), Paddock Club, and Park Pass GA, along with Gates 1, 2, 3, 5, 8, 9, and 10 and three track footbridges.
- **Pit complex.** Arranges all 11 teams per the FIA Australian GP pit lane drawing layout and the 2026 constructors' standings (2027 season order, Pit Exit to Pit Entry: Mercedes through Cadillac) with garage interiors, pit-wall consoles, and the Paddock Club upper deck.

Stand boundaries, canopies, footbridge details, garage interiors, and individual seats are illustrative; 4-day reference rates reflect published 2026 Australian GP prices (AUD; standalone Premium tier and Paddock Club tariffs were not published). [Melbourne sources and modeling notes](tools/melbourne-sources.md)

## Las Vegas scene

- **Night race & landmarks.** Uses the 17-turn counter-clockwise Las Vegas Strip Circuit (default 20:00 PST night lighting), placing the animated Sphere Exosphere, Fountains of Bellagio lake and water plumes, Paris Eiffel Tower, High Roller wheel, Strip pedestrian bridges, and Monorail viaduct at their OpenStreetMap locations.
- **Grandstands & zones.** Covers East Harmon (PG1–PG3 Main Grandstands, Turn 3), Koval (KOV, Flamingo Zone on Koval Lane), T-Mobile Zone at Sphere (all SG1–SG8 grandstands), T12, Bellagio Fountain Club, West Harmon (WH), and Paddock Club.
- **Pit complex.** Models the 4-story Grand Prix Plaza pit building with 11-team garages, pit-wall consoles, Paddock Club glass decks, and the signature rooftop F1 logo LED display.

Stand geometry, seats, night illumination, tower windows, and landmark details are illustrative; 3-day starting reference rates reflect published 2026 Las Vegas GP tiers (USD; standalone VIP club tariffs unpublished). [Las Vegas sources and modeling notes](tools/vegas-sources.md)

## Red Bull Ring scene

- **Alpine terrain & landmarks.** Combines Copernicus EU-DEM v1.1 (25 m) and OpenStreetMap to model the ~65 m uphill climb from the start straight through Turns 1–3, Styrian valley woodland, and terrain-draped 3D satellite imagery, alongside Der Bulle vom Spielberg sculpture, Voestalpine Wing & Welcome Center, Landhotel Schönberghof, the infield Driving Center, and four underpass tunnels.
- **Runoffs, grandstands & zones.** Features the iconic red-white-red Austrian-flag runoffs at Turn 1 (Niki Lauda) and Turns 9–10 plus 15 gravel traps, covering Start-Ziel, Steiermark, Red Bull A–N, T3, Schönberg, Green Zone GA, Nord, Mitte, T8, T9, T10, and Paddock Club across Yellow, Blue, and Green zones and Gates A–F.
- **Pit complex.** Follows the FIA Austrian GP pit lane plan (V1) with 11 team garages ordered by the 2026 constructors' standings (2027 season order, Pit Exit to Pit Entry: Cadillac through Mercedes + FIA/FOM), furnished garage interiors, pit-wall consoles, and the FIA starting light gantry.

Stand footprints, concrete plinths, building facades, garage details, and individual seats are illustrative; 3-day weekend reference rates reflect published 2026 Austrian GP tiers (EUR; standalone Paddock Club tariff unpublished). [Spielberg sources and modeling notes](tools/spielberg-sources.md)

## Monaco scene

- **Mountain terrain, harbor & Tunnel Louis II.** Combines Copernicus EU-DEM v1.1 (25 m) and OpenStreetMap with waterfront datum corrections to model the climb from Boulevard Albert 1er via Sainte-Dévote to Casino Square (+45.2 m), Port Hercule waters with 84 moored yachts, and Tunnel Louis II's arched concrete bore with continuous warm LED strips beneath intact hillside overburden (aligned 1:1 with the 3D satellite basemap).
- **Landmarks & hillside townscape.** Features Casino de Monte-Carlo with mirror fountain and gardens, Hôtel de Paris, Café de Paris, multi-story Fairmont Hairpin complex, Stade Nautique Rainier III Olympic pool, Chapelle Sainte-Dévote, Palais Princier, Yacht Club de Monaco, and batched Mediterranean terracotta facades with warm night window glow.
- **Grandstands & curved pit lane.** Places all 11 team garages along Boulevard Albert 1er's curved pit building ordered by the 2026 final constructors' standings (2027 season order, Pit Entry to Pit Exit: Mercedes through Cadillac), with interiors, pit-wall consoles, and FIA gantry, alongside 17 spectator zones (X1/X2, A1, Z1, B, C, K, L, M, pier stands N/O/P, two-tier T, V, Le Rocher GA, Belvédère, and Paddock Club) with 2026 EUR reference tariffs.

Stand geometry, architectural detailing, and seat numbers are illustrative (X1/X2 reflect dynamic ACM street allocation). [Monaco sources and modeling notes](tools/monaco-sources.md)

## Yas Marina scene

- **Track and pits.** The 2026 FIA map confirms the post-2021, 16-turn layout. The pit lane passes the team garages, dips under Turn 1 and climbs back to the racing surface.
- **Grandstands and waterfront.** Explore seven selectable grandstand entries, Abu Dhabi Hill, hospitality areas, the illuminated W Abu Dhabi gridshell, the yacht marina, and Shams Tower. The scene opens at night. Prices use published 2026 four-day starting rates in AED.
- Seat layouts, local grades, and tunnel and bridge clearances are modeled. See [Yas Marina sources and verification notes](tools/ae-sources.md) for the reference maps, ticket products, and measurements.

## Run locally

Use Node.js and npm to start the development server from the repository root.

```bash
npm ci
npm run dev
```

Open the local address printed in the terminal. Use the following commands to build and preview the production site.

```bash
npm run build
npm run preview
```

The production build goes into `dist/`. Cloudflare Pages hosts the live viewer. To add a circuit, create a scene profile under `src/circuits/` and register it with the circuit loader and the opening globe's venue list. [Circuit registry](src/circuits/index.js) · [Venue list](src/venues.js)

## Data and model accuracy

### Shanghai International Circuit

| Feature | Source and modeling detail |
| --- | --- |
| Circuit, pit lane, and venue | The centerline and pit lane come from OpenStreetMap. The main dimensions of Grandstands A, B, H, K, and E follow OSM building footprints. The main grandstand wings, H/K canopies, pit building, and paddock buildings reference OSM 3D building parts. |
| Grandstands, seats, and prices | Ticket zones and prices reference Juss Sports' official 2026 Chinese Grand Prix materials. The model uses 0.55 m seat spacing, 0.85 m row spacing, and schematic sections and aisles. Row and seat numbers are generated by the model. |
| Grass stands and runoff | Grass stands F/J and surrounding venue features reference OSM. Grass stand C was located using spectator information and its approximate boundary was traced from satellite imagery. Gravel runoff widths are estimated from corner curvature. |
| Pit building and infield | The pit building footprint comes from OSM. Its garages, floors, and balconies are illustrative, with garage order based on the 2026 final constructors' standings (2027 season order, Pit Entry to Pit Exit: Mercedes through Cadillac). OSM supplies the locations of the infield kart track, restrooms, and supporting facilities. Widths, façades, and interiors are modeled for the scene. |

### Marina Bay Street Circuit

| Feature | Source and modeling detail |
| --- | --- |
| Circuit layout and turns | The centerline uses `sg-2008.geojson` from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) for the 19-turn layout used since 2023. Turn markers combine the official sequence with estimated curve positions. Track width, the start/finish line, and the starting grid are approximate. |
| Grandstand locations and seats | Locations follow Singapore Grand Prix grandstand information and the Circuit Park Map. The model includes Pit, Super Pit, Pit Exit, Turn 1, Turn 2, Chicane @ Turn 2, Turn 3 Premier, Raffles, Republic, Stamford, Padang, Empress, Connaught, Bayfront, Promenade, Marina Bay, plus Paddock Club and Zone 4 Walkabout. Dimensions, entrances, and seat numbering are illustrative. |
| Ticket prices | The project records official adult three-day prices from pages labeled for the 2027 event, in SGD including 9% GST. Consult the official ticketing site for prices and availability. |
| Pit building and pit lane | The footprint and approach routes come from OSM. Garage and pit stop assignments follow the [FIA 2026 pit lane plan](https://www.fia.com/system/files/decision-document/2026_singapore_grand_prix_-_competition_notes_-_pit_lane_v2.pdf#page=2). The entry and exit markings reference [FIA photos from 2025](https://www.fia.com/system/files/decision-document/2025_singapore_grand_prix_-_race_directors_event_notes_.pdf#page=7). Lane widths, marking positions, pit-wall consoles, and interiors are illustrative. |
| City roads and bridges | Road alignments, shared endpoints, shorelines, and surrounding features come from OSM. Gradients, elevations, bridge decks, and piers are simplified for the scene. Esplanade Bridge has separately modeled lanes, walkways, and railings. |
| Landmarks and lighting | The Esplanade concert hall and theatre reference OSM footprints and architectural material from [DP Architects](https://www.dpa.com.sg/projects/esplanade-theatres-on-the-bay/) and [MERO](https://www.mero.com.sg/project_references/esplanade-theatres-on-the-bay-green-mark-gold/). The Merlion, Singapore Flyer, Sands SkyPark, and Gardens by the Bay use map data and published references. Model details and night lighting are approximate. |

## Refresh map data

The repository includes the map inputs and generated data used to run the viewer. Run the commands for the desired circuit in Bash to refresh its OSM data.

```bash
# Shanghai
bash tools/fetch-osm.sh tools/osm-raw
node tools/gen-track.mjs
node tools/gen-osm.mjs

# Singapore
bash tools/fetch-osm-sg.sh
bash tools/fetch-osm-sg-landmarks.sh
node tools/gen-sg.mjs
```

The Singapore generator writes `src/circuits/sg/data.js` and `projection.json` and refreshes the query bounds for features near the bridges.

Silverstone's source data is in `tools/osm-raw-silverstone/`. Run `node tools/gen-silverstone.mjs` and `python -X utf8 tools/gen-silverstone-osm.py` to regenerate the circuit and OSM scene data.

Suzuka's OSM and GSI elevation snapshots are in `tools/osm-raw-suzuka/`. Regenerate the scene data with `python -X utf8 tools/gen-suzuka.py`.

Monza uses the OSM snapshot in `tools/osm-raw-monza/` and the grandstand locations in `src/circuits/monza/stand-layout.json`. Regenerate the site data with `python -X utf8 tools/gen-monza.py`.

Melbourne uses the OSM and centerline snapshot in `tools/osm-raw-melbourne/`. Regenerate `src/circuits/melbourne/map-data.json` and `projection.json` with `python -X utf8 tools/gen-melbourne.py`.

Las Vegas uses the OSM and centerline snapshot in `tools/osm-raw-vegas/`. Regenerate `src/circuits/vegas/map-data.json` and `projection.json` with `python -X utf8 tools/gen-vegas.py`.

Yas Marina uses `tools/osm-raw-ae/venue.osm.gz`. Run `python -X utf8 tools/gen-ae.py` to rebuild `public/circuits/ae/map-data.json`, including the satellite projection and local elevation references.

Red Bull Ring uses the OSM and EU-DEM v1.1 snapshot in `tools/osm-raw-spielberg/`. Regenerate `src/circuits/spielberg/map-data.json`, `terrain-data.json`, and `projection.json` with `python -X utf8 tools/gen-spielberg.py`.

Monaco uses the OSM and EU-DEM v1.1 snapshot in `tools/osm-raw-monaco/`. Regenerate `src/circuits/monaco/map-data.json`, `terrain-data.json`, `far-terrain-data.json`, and `projection.json` with `python -X utf8 tools/gen-monaco.py`.

## Sources and licensing

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the ODbL. Singapore, Monaco, Silverstone, Melbourne, and Las Vegas centerlines reference bacinger/f1-circuits. [MIT license](public/third-party/f1-circuits-LICENSE.md)
- Suzuka uses a flat site with local approaches to the figure-eight overpass. The build data uses Geospatial Information Authority of Japan tiles to identify the upper and lower track segments. [GSI tile catalog](https://maps.gsi.go.jp/development/ichiran.html) · [Content terms](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)
- Red Bull Ring and Circuit de Monaco terrain elevation use Copernicus EU-DEM v1.1 (25 m) via OpenTopoData.
- [Three.js](https://threejs.org/) renders the 3D scene, and Vite provides the development server and build. The opening globe uses [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth, public domain). The satellite basemap uses Esri World Imagery.
- [Ground texture credits](public/tex/SOURCES.md) · [Brand asset credits](public/brand/SOURCES.md) · [Brand asset configuration](public/brand/README.md)

© 2026 yet2meet. All rights reserved. See [LICENSE](LICENSE) for the terms covering the project's source code and models. Third-party content remains under its respective licenses.

This is an unofficial fan project. Spectator information is for reference. Consult the event organizer for official ticket prices, seating, and entry arrangements.
