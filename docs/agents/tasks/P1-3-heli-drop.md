# P1-3: Helicopters that drop police cars (AGY 1, version 0.13.3)

Jc (2026-12-23): have helicopters drop off police cars. After P1-2, on the same lane. The models come from
P1-4; until they are merged, draw the carrier with the `heli` model and leave the sling out.

Read `src/police/heli.js` (`Heli.fly`, `Skyline`), `src/police/heli-view.js`, `src/police/roadblock.js`
(`planRoadblock`: how it finds a spot on the road ahead) and your own `src/police/dispatch.js` first.

## Files

`src/police/carrier.js` (new, pure), `src/police/carrier-view.js` (new), `src/police/director.js`,
`src/police/dispatch.js`, `src/traffic/sim.js`, `src/world/world.js` (only the list of models it loads),
`src/drive.js` (the police parts and the banners in `policeEvent`), `tests/carrier.test.mjs` (new), and the
version, changelog and guide files.

## What the player sees

A big cargo helicopter comes in low over the road ahead with a cruiser hanging under it. It slows,
lowers the car onto the road, lets go and climbs away. The car lands with a bounce and dust, lights and
siren on, and comes at the player. The whole thing is seen from the driving seat, so it has to happen in
front of them and quickly.

## The carrier (`carrier.js`)

- `planDrop(ctx)`: where to put the car, or null. It follows the player's road ahead and takes the point
  they reach about 10 s from now at their present speed, 200 to 550 m on. The spot has to be:
  - open sky: no deck, bridge, gantry, canopy or portal over it (use the cover the searchlight uses);
  - low surroundings: `skyline.at` no more than 15 m above the road there, so not between towers;
  - straight and flat enough to land on: under 6 % grade, no junction patch, no toll plaza, no ramp;
  - clear: no car within 20 m along the lane when the car goes down, and no roadblock within 150 m.
- States: `inbound`, `lowering`, `release`, `outbound`, `gone`. It appears beyond the fog, ahead of the
  drop spot, so the player never sees it pop in. It uses `Heli.fly`'s movement: share the code, do not copy
  it. It hovers 26 m over the road with `clear` lowered for the carrier only.
- Times: from the order to the release 12 s or less, of which lowering takes 2.5 s.
- If the player turns off or stops so the spot is no longer on their road ahead, it picks a new spot once.
  If that fails, it flies off with its car and the car goes back to the pool.
- It does not search, has no fuel clock, carries no searchlight, and does not count as one of the pursuit
  helicopters in the HUD.

## The car

- A new agent mode, `slung`: placed by the carrier, swinging slightly, solid to nothing, seen by no
  detection rule, not counted by the roster, silent siren, light bar on. Check every place in
  `src/` that tests `mode === 'parked'` or `'wreck'`; list in the report what you decided for each.
- On release it falls the last half meter, then becomes a normal chasing unit (`drive`, `free`, pursuit
  `chase`) facing the player, and `unitSpawned()` takes it from the pool.
- Kinds: a cruiser at heat 3, an interceptor or a Rhino at 4 and 5.

## When

- From heat 3, only while the player is being chased, not in cooldown, during a resupply minute or during a
  rally. One carrier at a time.
- Not in the first 15 s of a pursuit. Then about every 60 s at heat 3, 45 s at 4 and 30 s at 5, counted
  from the last carrier leaving.
- If `planDrop` finds nothing, try again after 3 s.
- Banner on the order: AIR DROP AHEAD, tone `bad`. No banner if the carrier has to turn back.

## Drawing (`carrier-view.js`)

- The P1-4 models: `heli_cargo`, `heli_cargo_rotor` twice (the two rotors turn opposite ways), `heli_sling`.
  Their fixed points are in the docstring of `tools/blender/heli_cargo.py`; copy them to `carrier.js`.
- The cables are lines from the hook to the sling's four corners (`psxLine`).
- Dust where the car lands: reuse the puffs in `damage-fx.js` if a call from the outside is enough.
- The rotor is heard through `rotorSound`: the nearest helicopter wins, the carrier included.

## Done when

- Tests, pure: each rule of `planDrop` on its own; order to release in 12 s or less at 25, 50 and 70 m/s;
  the new spot, once; the turn back returns the car to the pool; a slung car is never hit, seen or counted;
  the times between drops; none below heat 3.
- `tools/chasebench.mjs` at heat 5: at least one drop a minute on both Route 1 routes, and P1-2's targets
  still met.
- On Route 1 and on a coast road, a series of six screenshots from the chase camera from the carrier's
  arrival to the car coming at the player.
- Never lands on a car, on the median or off the carriageway: 200 planned drops across the island, checked
  in a test.
- `npm test` and `npm run check` pass.
