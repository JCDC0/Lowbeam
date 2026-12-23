# P12-1: Helicopters that hunt and drop on the move (0.24.0, Helium lane 1)

Jc: "revamp helicopters, one can chase and deploy mines so heavily low, another drops police down, note that they move fast and dont stop at one point, they can drop mid chase, but keep the one where they drop vehicles with a pulley."
Read `docs/agents/ARCHITECTURE.md` first (Conventions). Look: Need for Speed Rivals' and Hot Pursuit's helicopters: low, fast, always moving, a threat and not a lamp in the sky.

The rule over everything here: **in a pursuit no helicopter ever stands still.** Its ground speed is never under 16 m/s from the end of takeoff until it goes home to land, whatever the player does, a stopped player included.

## 1. Roles

`Heli` gets `role: 'hunter' | 'spotter'` (constructor option, default `'spotter'`). Drive builds: slot 0 hunter, slot 1 spotter, slot 2 hunter. `helisFor` stays (1 at heat 3, 2 at 4, 3 at 5), so heat 3 brings the hunter, heat 5 two of them.
`HELI.maxSpeed` 75 to 100, `accel` 9 to 16, `yawRate` 1.0 to 1.6 in chase. Fuel, refueling, EMP blindness, the searchlight and `spot.sees` keep working for both roles; from low down the hunter's light needs no more than the clear line it needs now.

**Spotter**: as now, but it weaves instead of holding a point: its station moves on a slow figure of eight, 40 m wide and 24 m along the player's heading, 9 s a round. With the player under 12 m/s it circles them at 38 m radius and 20 m/s.

**Hunter** (`stepHunter` in a new pure module `src/police/hunter.js`): a cycle of phases, `phase` readable for the view, the HUD and tests.

| Phase | What it does | Ends |
|---|---|---|
| `stalk` | 26 m behind the player and 14 m to one side, 15 m over the road, weaving 8 m side to side every 3.2 s | after 3 to 5 s (heat 5: 2 to 3.5) when a run is possible |
| `pass` | overtakes 9 m beside the player's line at the player's speed + 26 m/s, nose down | 55 to 80 m ahead (1.6 s of the player's speed, held to that range) |
| `run` | flies along the ROAD ahead of the player, 9 m over it, at the player's speed + 4 (never under 18), and drops mines (section 2) | the line is laid |
| `break` | climbs and banks away to the side with the lower skyline, a wide turn (60 m radius) back round behind | behind the player again; at least 5 s (heat 3), 3.5 s (heat 4), 2.5 s (heat 5) since the run |

- The run follows the road, not the player's heading: walk the lanes ahead as `carrier.js` does (`walkForward`, `straightNext`); share the walk, do not copy it. Off the roads, or with no lane within 12 m, it keeps to `stalk`.
- Height: over the road, not over the 32 m skyline, only where the corridor is free: `solid(x, z, y)` false at -7, 0 and +7 m across at its own height, now and 1.2 s ahead, and `covered` false. Where it is not (a deck, a gantry, a tower street) it climbs to the skyline floor `fly` uses today and calls the run off; it must never pass through a deck, a roof, a pylon or a hill.
  Climbing may use 18 m/s, descending 12.
- With the player under 12 m/s it circles at 30 m radius, 18 m/s and 14 m up, and throws one mine on the road 12 to 18 m ahead of the player every 2.5 s.
- Banking and nose angles come from the acceleration as now, but larger for the hunter: up to 0.75 rad of roll, 0.45 of pitch.
- Blinded by the player's EMP it breaks off at once and runs no line for 6 s.

## 2. The mines

- Five a run at heat 3, six at 4, seven at 5, one every 0.28 s, thrown to alternating lanes of the player's side of the road. **There is always a way through:** at any place along the road one lane of the player's side stays free of mines (on a one-lane road mines lie at the edge, 1.5 m or more of road free beside them), and the free lane does not change within 25 m.
- They are the police's stun mines (`_policeMines` in `src/weapons/arsenal.js`): add a public `Arsenal.addPoliceMine({ x, z, y, from })`, and give the police list room for them (a cap of 24 for the helicopter's, the front slot's cap untouched). They fall for 0.55 s from the helicopter (drawn), arm 0.35 s after they land, live 11 s,
  and push and slow the player as the police mine does with the stall cut to 0.6 of its time. After one hit the player is safe from the next for 2.5 s. They hit traffic and police not at all.
- Falling and lying mines are drawn by `WeaponEffects` with a blinking red light; keep the draw call limit. The drop has the mine sound; one warning on the first run of a pursuit: the banner `HELICOPTER MINES` in tone `bad`.

## 3. The drop helicopter

`Carrier` keeps the winch, the slung car and its swing, and gets two ways to drop. `DropSchedule` stays; at heat 5 `every` goes from 30 to 24.

- **Running drop** (new, used when the player drives over 22 m/s on a road that is straight enough): it comes in from behind and to the side at the player's speed + 30, up to 105 m/s, car on the cable, overtakes, and settles over the player's road 60 to 95 m ahead (1.8 s of the player's speed) **at the player's speed**, following the road's bends. There it winds the car down over 1.6 s,
  still flying, until it hangs 0.5 m over the lane beside the player's, and lets go while both are moving: the car leaves with 0.92 of the player's speed **facing the same way as the player**, lands (the 0.12 m bounce that is there), and is a chasing unit in front of them from that frame. Then the carrier pulls up and away as now.
  The road under it must be free: no deck, no junction, no toll plaza, no bend under 90 m radius, no car within 14 m of the landing place for the next 1.5 s, else it holds its place (moving) for up to 8 s and then gives up, the car kept.
- **Ahead drop** (the present one, when the player is slower, or the road bends): kept, but it no longer hovers and waits. It flies a loop of 45 m radius at 24 m/s beside the spot with the car hanging until the player is within `lowerRange`, then comes along the road toward the spot at 12 m/s, winding the car down on the way, and releases on the spot without stopping. The car faces the player as now.
- `spawnDropped` in `src/traffic/sim.js` takes the speed and the yaw for the running drop (`speed` in the event). The event keeps its shape and gets `speed`.
- `onRoute`, `replan`, the abort, the pool (`assigned`) and the civil cars cleared from the spot stay as they are.

## 4. Seen and heard

- `HeliView` takes the model by role: `heli_hunter`, `heli_hunter_rotor`, `heli_hunter_tail` when they are in `world.models`, else the present `heli` parts. An Opus lane makes that model; its part places come as `HUNTER_PARTS` in `heli.js`, beside `HELI_PARTS`: put the same numbers there for now.
- Low over the road, 16 m or less, it raises dust in the dry (`damageFx.dust`, at most 12 particles a second) and its rotor is louder: the volume by distance is there, add 25 % for the hunter.
- `policeMarkers()` in `drive.js`: helicopters get `type: 'hunter' | 'spotter' | 'carrier'`. The orchestrator draws the minimap icons from it.

## Files

Yours: `src/police/{heli,hunter,heli-view,carrier,carrier-view,dispatch,units}.js`, `src/weapons/{arsenal,effects,bridge}.js` for the mines, in `src/drive.js` only the helicopter, carrier and marker lines, in `src/traffic/sim.js` only `spawnDropped`, tests.
Not yours: the rest of `sim.js`, `src/ui`, `src/race`, `src/world`, `style.css`, the docs, version numbers.

## Checks

- Pure tests on made-up roads and on the island: over 60 s with the player at 0, 15, 40 and 70 m/s no helicopter in a chase is under 16 m/s after its first 3 s; the hunter lays a line within 14 s of arriving; every line leaves its free lane; it is over the ground, under no deck and in no roof at every step on `c1-f`, `chuo` and `yama` of Kuroshio;
  a running drop lands its car moving, 45 to 110 m ahead, facing the player's way; the ahead drop never has the carrier under 10 m/s before it lets go.
- Frame rates of 30 and 144 agree within 15 % on the time of the first mine.
- The tests that describe the old hovering change with it; say which.
