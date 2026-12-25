# P28-1: Cabins, detailed dials, rounder cars (planned by Claude, 2026-12-25, after 0.57.0)

Jc, 2026-12-25: see the steering wheel better than half of it, since the cabins look awkwardly angled toward the player and not neatly settled on the dashboard;
detailed speedometers that suit each car; no blocky look on any type of car. Seen the same day in all eight cabins and in `tools/bodies.html`.

## Part A: the cabin (0.58.0)

What is wrong today (`vehicles/cockpit.js`):

- The wheel is hung from the picture and not from the car: its place is worked out from the camera so that the rim's top lies just under the binnacle (`BINNACLE.wheelGap`),
  0.2 m in front of the eye. So its lower half is always cut off by the picture's edge.
- The binnacle faces the eye (`podFrame`), not the car. It stands on the dash like a separate box, and the dash slopes toward the player.
- Rims are a few flat pieces (the Rampart's wood shows it most), the vents and stalks are boxes.

What it should be:

1. The dash, binnacle, column and wheel are built in the car's own frame, as in a real car: the column comes out of the dash under the binnacle, the wheel stands square on it,
   tilted 20 to 28 degrees (more in the Rampart), 0.36 to 0.38 m across, 0.38 to 0.48 m ahead of the eye.
2. The binnacle grows out of the dash with a hood in one line with the pad. Its dials are read through the upper half of the wheel.
3. The camera sits farther back and looks a little down, so that at 16:9 at least 80 % of the wheel is in the picture, hub and both lower spokes included. Try the eye first,
   the lens second (the cockpit's own field of view). The road must still show from 8 m ahead at most (5 m today), and no part may stand before the road above the hood.
4. Round parts: rims of 40 by 12 pieces, round vents, stalks and knobs; stitching as texture, not as loose blocks. At most 9,000 triangles a cabin.
5. Gloved hands on the wheel are NOT in it: ask Jc first.

`tests/cockpit.test.mjs` holds today's exact places (`BASELINE`): replace them by the rules above (share of the wheel in the picture, wheel square on its column, binnacle square to the car, the view of the road).
Draw one car first (Hayate), show Jc the picture, then the other seven.

## Part B: detailed speedometers (0.58.0, with part A)

`vehicles/dash.js` has a style for each car (`DASHES`), but a dial is a disc with a few marks, a speed scale to 360 in every car, and small print that cannot be read.

- A scale of its own for each car: speed to what the car reaches, rounded up; the tach to its own redline, with the red arc where its red begins.
- Marks in three lengths, a bezel ring, a needle with hub and shadow, glass with a faint shine, the maker's lettering, trip and odometer that count (kept per car), warning lamps in the dial, a light of its own at night.
- By car: Hayate white tach in the middle with a shift light; Rampart cream dials in chrome with a clock; Vespera a big yellow tach; Tsurugi a screen with a rev bar that changes in drive, race and pursuit;
  Hikari 1984 tubes with a rev curve; Hachi orange on black with a digital clock; Senko a tach that runs to 9 and above; Suzaku three dials with boost.
- The canvas at twice the size, painted 30 times a second only while the cabin is seen. Under 0.5 ms more.
- **To settle with Jc:** the HUD's speedometer is one for all cars, because Jc chose it (2026-12-23, "scrap the current specific hud for each car", and layout A on 2026-12-24). This part changes the
  dials in the cabin only. In the cockpit view the HUD's one could then go away, since the car's own can be read.

## Part C: no blocky cars (0.59.0)

What is seen today: the everyday cars have rounded sides but hard folds at the roof, the pillars and the windscreen, flat glass and flat lamps; the vans, trucks, buses and the police cars are flat boxes with a bevel.

1. `vehicles/bodies/fleet.js` (22 kinds and racers, one code for all): more stations over the roof and round the corners, glass that bulges, soft normals over folds under 40 degrees and a small bevel on the others,
   round arches with a lip, lamps with depth (reflector, lens), mirrors and bumpers as rounded bodies. From 4,000 to 4,700 triangles today to 7,000 at most near; the present body from 60 m on.
2. Vans, trucks, buses, ambulance, fire engine, garbage truck, tanker, kei truck: bodies of their own in the same way instead of the outside models: rounded cab, curved windscreen, corner posts, wheels with tires.
3. The police: cruiser, unmarked, interceptor, Rhino and Charger by the same measure, light bars with round ends.
4. The eight player cars: look at each up close (arches, bumpers, cabin glass) and mend what is still flat.
5. The square pixels of the picture stay (Jc chose them, PIXEL PICTURE in Settings); this is about shapes only.
6. Check: every kind from four sides beside today's, frame time in heavy traffic before and after (at most 0.5 ms more), dents (P27) still sit right.

## Order

P27 (0.57.0) first: it changes how a body bends, and part C's bodies must bend by it. Then A with B, then C.
