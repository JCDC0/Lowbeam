# The bug board

Jc's call (2026-10-10): clean first, then the game's plans. Every bug, patch and rough edge that Jc, the
agents or a bench has found goes on this board with one owner, until all of them are clear and the
gates at the bottom hold. New game features wait; a feature already half built (B5) goes on.

Rules:
- One line per bug, one owner, the owner's file rules apply (`README.md`). Say what you fixed and what
  proves it in your commit and its changelog entry, and move the line to "Clear" with the version.
- A bug without a place cannot be fixed: Jc's reports should come with a screenshot and the coordinates
  from F3. Where we can, a bench finds them instead (the gates).
- Fix the cause in the generator or the rule, then add the audit or test that would have caught it.

## Open

| ID | Bug | Where | Owner | State |
|---|---|---|---|---|
| W-01 | The steepest streets climbed 12.6 % over 10 m (minato-b88 off the Sotokan ring): a town street's profile is capped at 9.8 % (`capStreetGrade` in `roads.js`; 10 % is the Road Structure Ordinance's limit for a 40 km/h road), the worst now 9.80 %; `tests/island/street-grade.test.mjs` holds it. Seam audit 108, placement 0, clipbench all zeros, unchanged | 0.12.53 |
| X-03 | The GPS route had no turn cost and staircased through side streets: `routeTo` charges 8 m a turn or exit (`GPS_TURN_COST`, as the traffic router's `TURN_COST`); the Ginza to police HQ route goes from 24 lanes and 33 turns to 11 lanes and 9 turns, and 21 m shorter. Open question left: why the zero-cost search had missed the shorter route | 0.12.50 |
| R-03 | Zebra crossings at odd angles across turning lanes under the Kurogane Line: six zebras on the island (two at the Ginza pair under the deck, where the dori junctions with ginza-b8 and ginza-a19 stand 12 m apart) reached over another road's carriageway outside their junction; now left out, every zebra checked square to its road and off other roads (`tests/island/zebra-angles.test.mjs`) | 0.12.55 |
| H-01 | Pursuit HUD half built: the reinforcement timer, the "seen" fade-in rule and the helicopter fuel pump had no data. B5 part 2 (finished by OpenCode from Hermes's parked work) feeds `resupply`, `seen` and `heliFuel` through `pursuitView()` | 0.12.52 |
| R-01 | Roads clip through each other at some merges and junctions instead of joining cleanly (seams, overlaps, z-fighting) | `world/roads.js`, `junctions.js`, `merge.js`, `build-roads` | Claude | 0.12.51 (the junction rework): seam audit 658 to 108, the kogyo crossing cleared; left: 59 walk and 32 overlap faults, mostly streets meeting `sotokan`, `r18` or `west` at a shallow angle where the 20 m reach cap stops the patch short, 6 holes, 11 steps |
| R-02 | Floor symbols missing: lane arrows, stop words, merge and exit markings, bus and speed marks | `world/markings.js`, road textures | Claude | to plan after R-01 (zebras and stop lines exist); a first 止まれ texture from the Gemini app is in `G:\My Drive\Lowbeam\from-gemini\tomare_256.png` (wants a transparent background) |
| P-02 | 424 ways into a crossing lost their own signal pole in 0.10.36 (no corner with room for it); the lights still work, but the driver coming up has no head over the lane | `world/signals.js` | Claude | a near-side pole, or an arm long enough from the far corner |
| R-04 | Where the side streets meet the Sotokan ring the map shows small jogs: the streets bend to meet the ring instead of joining it cleanly (Jc's map screenshots) | `world/citygen.js`, `junctions.js` | Claude | 0.12.51 keeps each street's patch, stop line and zebra on its own approach; the jogs are the streets' own paths bending to the ring (`citygen.js`), still open |
| M-01 | Cars' mirrors broken (which cars, which view, which part: needs a screenshot) | `vehicles/bodies/*`, `models.js`, `cockpit.js` | Claude | needs a spot; check each car in `tools/bodies.html` |
| M-02 | Hand-scripted models look poor: replace with outside low poly models that load clean (the plan below) | `tools/import-glb.mjs`, `assets/models/`, `traffic/kinds.js` | CCC | twenty civilian kinds are outside CC0 models now (0.10.38, 0.10.39, 0.10.43: Kenney's Car Kit, rgsdev's pack, KayKit's City Builder Bits and Cosmo's Low Poly Cars, eight of them new kinds); the kei truck and tanker have no CC0 source (Gemini's search, 2026-10-14) |
| H-02 | HUD changes take too long to land: the sketches were misread more than once | `ui/pursuit.js`, `ui/hud.js` | Claude | process: a mock page of the HUD is checked against Jc's drawing before every commit (gate 5); the first one is `tools/hud.html` (0.12.54, the unit counts in Teko with a thin line), waiting for Jc to pass it |
| T-04 | Junction turns the strict turn test names as exceptions: 14 that clip a static shape at 7 junctions (Ginza and Dori, Kitae, Hama, Nishi) and 18 that leave the carriageway at 10 junctions (side streets meeting `r18`, `west` and `east`) | `traffic/net.js` (`buildTurn`), `world/junctions.js` (the patch) | Claude | 0.12.51: the 8 clipping turns are gone (`CLIP_EXCEPTIONS` empty) and the 18 that left the carriageway are 4 (shin-b46 to r18, nishi-b331 to west, west to nishi-a346, east to minato-a103, up to 0.21 m), corners where the ground does not count the paved patch as road |
| T-03 | Stakeout cars would glow: `stepParked` lights the tail lamps and the headlamp flares show | `traffic/sim.js`, `traffic/render.js` | CCC | waits on B5 part 3 |
| X-02 | Nothing has been checked at real frame rates on a gaming desktop | all | Jc, then Claude | needs Jc: F3 numbers on 8041 |

## Clear

| ID | Bug | Version |
|---|---|---|
| T-01 | Civilian stalls on static geometry (71 at 0.10.92, 123 before 0.9.45): the toll plaza islands left a semi 2.43 m of a lane (each plaza now widens its carriageways outward, the islands between the lanes), the Kurogane Line's portal legs stood in the Ginza cross streets (now 2.5 m clear of every other carriageway and of the crossings), and an exit was a 7.4 m sideways jog that swung a tanker into the `c3-ramp-ex` rail (now a 30 m move). The node 82 signal pole no longer stalls anything. `node tools/clipbench.mjs`: 0 clips, 0 off the road, 0 stalls, 0 wrecks; `node tools/propaudit.mjs`: 0 | 0.10.48 |
| D-01 | Roadblock barrier faults from G7 review tested and cleared: trafficVoices skips barrier engine audio; hard hits knock and flatten without yaw spin; civilian target excludes barriers and parked units in update and populate; traffic brakes to full stop before barrier and slow car below 6 m/s closing stops at upright barrier | 0.9.44 |
| T-06 | Vehicles over 12 m (semi) kept off Kurogane Line ramps (c3-ramp-*); tested that 7.4 m ramp width supports up to 10.5 m bus and 9 m tanker/trucks with zero carriageway departures, while 16 m rigid semi swept 0.237 m outside the lane | 0.9.43 |
| T-05 | node tools/clipbench.mjs world-caused wrecks at 0: clipbench prints kind, lane, s and cause on world wreck; changeSafe expands toll plaza buffer to 110 m and probes trajectory points against hitWorld to eliminate toll booth island collisions | 0.9.42 |
| M-03 | Traffic tail lamps half lit and their flares off the lamps (Jc, the SUV and the truck in the 0.10.38 shots): the converter took one triangle of each lamp's quad (its two shades, 3 and 8 degrees of hue, straddled the tail test), and the taxi's roof sign pulled the head lamp flares onto the windshield. Now a lamp's neighbors of the same hue join it, and the flares use only the lamps in the front and back quarters | 0.10.39 |
| X-01 | GPS route test uses bounded A* expansion count instead of wall-clock milliseconds; passby audio test uses windowed RMS over 10 ms instead of single-sample noise | 0.9.40 |
| T-02 | Hikari 300ZR added to RIVALS (rv-hikari); 6-seed racer average 205.9 km/h (> 180 km/h) and civilian lane reversal rate 2.3 % (< 10 %) | 0.9.39 |
| F-01 | The game froze, the picture stopped while the music and the engine went on: a helicopter with no target crashed the frame loop (`Heli.light`); the loop now survives a faulting frame | 0.10.31 |
| P-01 | Signal poles in the road (Jc's screenshots: in junctions, one dead ahead, one under the Kurogane Line deck): 92 of 2,709 stood where cars drive, because a pole kept 1.3 m from a lane's center line (inside a 3 m lane) and the road check asked only the nearest road at any height. Now 0.6 m from the edge of every lane and every curve through a crossing, at the pole's height, with an independent test | 0.10.36 |
| N-04 | The Tab map and the main menu still named the old valley (KIRIGAOKA TACTICAL MAP, KIRIGAOKA TOWN, LAKE KIRIGAOKA, KIRIGAOKA RIDGE, KIRIGAOKA TACTICAL RALLY); the map's labels are the island's own areas now | 0.10.36 |
| N-01 | Minimap: police arrows did not point where the cars drive and their sight turned with the player's car; the sight was a 70 m cone where the director uses 150 m all round | 0.10.34 |
| N-02 | Civilians drove through static shapes and off the carriageway (15 clips, 10 off the road); now 0 and 0, never wrecked by the world, the cost of the probes 3.6 % | 0.9.34 to 0.9.37 |
| N-03 | `tests/devserver.test.mjs` failed in any folder not named exactly Lowbeam (a worktree) | 0.10.32 |

## The gates: what "clean" means

1. `npm test` and `npm run check` green, and `node tools/clipbench.mjs` at 0 clips, 0 off the road and 0
   stalls (or a short list Jc agrees).
2. Placement audit at 0: no pole, lamp, sign, vending machine, tree or building on a carriageway, deck or
   junction (`node tools/propaudit.mjs`, 0.10.45; at 0 since 0.10.48, and the test holds it there).
3. Road seam audit at 0: no two road surfaces overlap or leave a gap at a merge, junction or ramp mouth
   (`node tools/seamaudit.mjs`, 0.10.46; 658 at first; 108 left since 0.12.51: 59 sidewalks across a
   carriageway, 32 carriageway overlaps, 6 holes, 11 steps at patch edges).
4. A screenshot tour: a fixed set of camera spots (every district, each junction type, each merge, the
   toll plazas, both viaducts, the Kurogane Line, the pass) that Jc has looked at and passed.
5. The HUD against Jc's drawing: a mock page with the drawing beside it, passed before the commit.
6. Models: every car and prop in the game loads clean in `tools/props.html` (`__props.check()` at 0
   problems: normals, size, symmetry, parts that float, a mirror on each side of a car).

## Plan: outside models (M-02)

Free low poly models that load clean, instead of hand scripted ones, in this order:
1. Civilians first (G6: the fourteen kinds remade and seven new). Candidates, all CC0 (no credit
   needed, any use): Kenney's Car Kit (over 40 vehicles, glTF, OBJ, FBX), Quaternius's low poly cars and
   public transport (FBX, OBJ, Blend), OpenGameArt's free low poly vehicles pack (police cars among them).
   Each needs its license read on its own page when we take it.
2. One import script, `tools/import-glb.mjs` (0.10.37, Node, no Blender): reads the .glb, gives each
   triangle a flat color from the palette texture and a flat normal, sorts the parts by hue and place
   (`paint` tinted per car, `glass`, `lamp` at the front, `tail` at the back, `tire`, `rim`, `plate`,
   `trim`, `under`) with one color each, and scales the model to its traffic kind's length, width and
   height. The cars come out of one pipeline, so they match.
3. A source list, `assets/models/SOURCES.md`: every outside model with its origin, author and license, for
   the shipping milestone.
4. A one-car trial before anything else: one Kenney or Quaternius sedan through the script into the game
   as a civilian, looked at in `tools/props.html` and on the road. If Jc likes it, the rest follow.
5. The five hero cars (Hayate, Rampart, Vespera, Tsurugi, Hikari) stay as they are until the trial says
   an outside model can match their shapes; free packs give clean generic cars, not those particular ones.
   Other sources (Sketchfab, Poly Pizza, `generate_3d` in the Blender MCP) have mixed licenses and quality
   and are judged one model at a time. The trial for them is `C10-hero-cars.md` (2026-10-14): Cosmo's free
   cars for the Hayate, the Rampart and the Vespera, Gemini 4 Argon for the Tsurugi and the Hikari.

## Plan: roads and props (R-01, R-02, P-01)

No outside road generator is a drop-in for this island (a loop expressway with viaducts, ramps,
overpasses and a lane net for the traffic). The ones worth reading: libOpenDRIVE (C++, builds road and lane
meshes from OpenDRIVE files, has a WebAssembly build and JavaScript bindings), OSM2World (builds 3D from
OpenStreetMap data, glTF out) and CARLA's OpenDRIVE mesher. Each wants the layout in its own format, and
none gives us our traffic lanes. So the fix stays in our own code, with audits that prove it:
1. The seam audit (gate 3) and the placement audit (gate 2) as tools, then fix what they find.
2. Junction patches by the standard method (sort the arms by angle, offset each pair of edges, join them
   with arcs), checked against what `junctions.js` does now; merge and ramp mouths blended by the same
   rule, with their markings.
3. Props by rules, not luck: every lamp, pole, sign, signal and vending machine gets a clear zone around
   the carriageway and the decks, and a test that fails when one is inside it.
4. After the bug-bash, breakable props (a feature, not a bug): lamp posts, signal poles, signs, bollards
   and vending machines that tip or bend when hit and stay down, with sparks.
