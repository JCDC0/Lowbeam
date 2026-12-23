# P13-2: Fire, smoke, oil and parts that come off (0.25.0, Helium lane 2)

Jc: "instead of a dead engine car's exhaust bursts into flames and spill multitudes of oil and smoke, can cause roads to be slippery" and "Revamp also exhaust and nitrous decal than just cones of blue and yellow, add proper smoke as well."
Read `docs/agents/ARCHITECTURE.md` first (Conventions, Cars and driving, Motion and hits). The look is Need for Speed: Most Wanted (2005) and Rivals: filtered, soft, bright cores, no flat triangles, no cones. The orchestrator writes the rules of damage; you build what is seen and two small pure models.

**Your files:** `src/vehicles/exhaust-fx.js`, `src/traffic/damage-fx.js`, and new: `src/render/puffs.js`, `src/world/oil.js`, `src/world/oil-view.js`, `src/traffic/debris.js`, `src/traffic/debris-view.js`, `tools/fire.html` (a viewer), and their tests. **Not yours** (being changed now): `src/drive.js`, `src/vehicles/{physics,thermal,exhaust,car,models}.js`, `src/traffic/{sim,render,bodies}.js`, `src/render/psx.js`. Make your side work when a value is missing, and write the lines you need elsewhere in your report.

## 1. One particle system (`render/puffs.js`)

Move `Puffs` out of `damage-fx.js` and make it the only one; `exhaust-fx.js` uses it too (its own Points clouds go). Better particles, still one draw call a pool:

- **Smoke** is lit: the sprite is a soft billow from three octaves of value noise in the fragment shader (turned by the puff's seed and drifting with its age), shaded as a ball (a normal from the sprite's position against the key light's direction and the sky's color, uniforms the materials already have in `psxUniforms`), its edge eaten away by the noise as it ages instead of only fading. Smoke near a fire takes orange from below for its first 15 %. It stretches along its speed when it moves over 6 m/s against the camera. Soft where it meets the ground: fade out by height over the last 0.25 m (each puff carries its ground height).
- **Fire** is a flame, not a glowing ball: additive sprites taller than wide, tongue shaped by noise that scrolls upward, white-yellow at the bottom through orange to dark red at the tips, 0.35 to 0.6 s, a few embers (points) that rise and die.
- Wind: everything drifts with one slow wind vector (1.2 m/s). Pools: smoke 420, fire 220, embers 80. The step stays under 0.6 ms with all of them alive.

## 2. The exhaust and the nitrous

From the numbers in `s.fx` (`exhaust.js`): `flame`, `sparks`, `smoke`, `n2o`, `pops`, and new ones I add: `fire` 0 to 1 (the engine burns: flames from the pipes that do not stop) and `heat` 0 to 1 (hot gas at full load).

- **Backfire** (`flame`): a burst from each pipe in 0.1 s: a white-hot ball at the tip, a ragged orange tongue 0.4 to 0.9 m long made of 4 to 6 overlapping soft sprites thrown backward, a wisp of grey smoke after it, and a flash on the ground (a small additive quad under the bumper).
- **Nitrous** (`n2o`): a jet: a thin white core, a blue sheath with **shock diamonds** (three to four brighter knots along it that shiver in place), violet at the end, 0.9 to 1.6 m, longer with speed; its light on the road under the car; pale blue mist behind that spreads and is gone in 0.5 s. The first 0.15 s is a wider burst. Two pipes give two jets. Build it as camera-facing ribbons with a shader, not as fins.
- **Sparks** as streaks (a line along the velocity, 0.15 to 0.4 m) that bounce once on the ground.
- **Smoke**: thin and grey for a hurt engine, dense and black with `fire`.
- **`fire`**: flames out of every pipe without a pause, licking up the rear, smoke 14 puffs a second, embers.

## 3. Burning cars (`damage-fx.js`)

- `update(dt, agents, focus)`: today only police units smoke and burn. Any agent with `destroyed` or `totaled` burns now, the player too (`focus.totaled`, `focus.dead` for the engine alone: smoke and small flames from under the hood). A burning car: fire from the engine and through the windows for the first 12 s, then low flames and thick black smoke that leans with the wind, 25 s in all by the car's `wreckAge`. The two nearest fires throw a flickering orange light: export `fires` (up to 2 of `{ x, y, z, power }`) and the orchestrator puts them into the light pools.
- `burst(x, y, z)`: a fuel explosion when a car goes up: a fireball of 14 flame sprites in 0.35 s that turns into a rolling black cloud, 20 embers, a ring of dust on the ground, a flash. Not larger than 7 m.
- `glass(x, y, z, vx, vz, n)`: bright little shards that scatter and fall. `scrape(x, y, z, vx, vz)`: a sheet of spark streaks for a rim on the road.

## 4. Oil

`src/world/oil.js`, pure:

```js
export const OIL = { max: 220, life: 55, dry: 12, merge: 0.6 };
export class OilSlicks {
  drop(x, y, z, r, amount = 1);   // a splash of radius r (0.3 to 2.6 m); one within `merge` of its radius grows instead
  at(x, z, y);                     // 0 to 1: how much oil is under a point (y within 1.5 m), fast: a 6 m grid
  step(dt);                        // ages; the last `dry` seconds it thins to nothing
  clear(); get list(); version;
}
```

`oil-view.js`: one instanced mesh of flat decals 2 cm over the road, following its slope (`groundAt` for the four corners once when a slick is dropped), black-brown, irregular (noise at the edge, so no slick is a disc, and neighbours flow into one another), strongly mirroring the sky and the nearest lamps (look at how `wet` does it in `psx.js` and use the same uniforms), with a faint rainbow at a flat angle. It must not flicker against the road's own decals (`polygonOffset` as the skid marks have it).

## 5. Parts

`src/traffic/debris.js`, pure: `class Debris { wheel(p, v, spin, r, w); part(kind, p, v, spin); step(dt, groundAt, hitWorld); clear(); get list() }`, a pool of 60, each `{ kind, x, y, z, qx, qy, qz, qw, r, w, age, fade }`. `kind`: `'wheel' | 'bumper' | 'hood' | 'door' | 'mirror' | 'scrap'`.
A **wheel** rolls: it keeps its speed, leans, curves toward its lean, bounces (0.55 up, 0.8 along), wobbles as it slows and falls flat like a coin, all in 3 to 8 s. The others tumble, bounce twice, slide with friction 0.6 and lie still. Walls through `hitWorld(x, z, r, y)` (returns `{ nx, nz, depth }` or null) push and turn them back. Gone after 25 s (fade 1 s). Nothing sinks in or hovers: rest on `groundAt(x, z, y)`.
`debris-view.js`: one instanced draw call a kind; the wheel with a tire, a rim and spokes (reuse `spokedWheel` of `vehicles/bodies`), the panels bent sheets of 30 to 80 triangles in the car's paint (`color`).

## Done when

- `tools/fire.html` shows on a dark road, one after another with keys 1 to 8: backfire, nitrous, a hurt engine, an engine on fire, a burning car, the explosion, oil under a street lamp, a wheel that rolls away and falls. No browser is needed from you, the orchestrator looks at it; it must load without errors under `node tools/devserver.mjs`.
- Pure tests for `oil.js` (merge, `at`, drying, the pool's limit) and `debris.js` (a wheel comes to rest flat on the ground within 9 s, never under it; a wall turns it back; the pool's limit). `npm test` and `npm run check` pass. Do not commit. Write a report: what you did, what differs from this and why, the lines you need elsewhere, the measured cost of a step.
