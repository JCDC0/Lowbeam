# P14-1: Upgrades in the garage (0.28.0, Helium lane)

Money buys repairs, fuel and fines today and nothing else. The garage gets a TUNING page: five parts a car, three levels each, bought with yen and kept. Read `docs/agents/ARCHITECTURE.md` first. The design is settled: build it, do not redesign it.

**Your files:** `src/vehicles/upgrades.js` (new, pure), `src/ui/garage.js`, the garage part of `style.css`, `src/main.js`, `src/vehicles/{damage,nitrous,nitrous-earn}.js`, `src/drive.js` **only** where section 3 says so, `tests/upgrades.test.mjs` (new) and the tests your change touches. **Not yours** (the orchestrator is changing them now): everything else in `src/drive.js`, `src/render/*`, `src/world/*`, `src/traffic/*`, `src/audio/*`, `docs/*`, `package*.json`.

## 1. The parts (`src/vehicles/upgrades.js`)

`UPGRADES`, in this order. Levels 1, 2, 3; level 0 is the car as it is.

| id | Name | Line under it | What it does at 1 / 2 / 3 | Price at 1 / 2 / 3 (yen) |
|---|---|---|---|---|
| `engine` | ENGINE | MORE TORQUE | `engine.peakTorque` x 1.05 / 1.10 / 1.16 | 15,000 / 40,000 / 90,000 |
| `tires` | TIRES | GRIP, HARDER TO SHRED | `tire.mu` and `tire.rearMu` x 1.02 / 1.04 / 1.06, `brake` x 1.03 / 1.06 / 1.10; a flat wears through from 20 / 23 / 27 m/s instead of 17 | 12,000 / 32,000 / 75,000 |
| `armor` | ARMOR | TAKES MORE HITS | hull lost to a hit x 0.85 / 0.70 / 0.55 | 12,000 / 35,000 / 80,000 |
| `nitrous` | NITROUS | A BIGGER BOTTLE | the bottle flows 9.5 / 11 / 13 s instead of 8 | 10,000 / 28,000 / 60,000 |
| `skills` | SKILLS | CHARGE FASTER | weapon charge earned x 1.15 / 1.30 / 1.50 | 14,000 / 36,000 / 80,000 |

- `tuned(spec, levels)` returns a new spec (the given one is never changed): copies of `engine`, `tire` with the numbers above, `brake`, and a field `tune: { wear, armor, bottle, charge }` holding the four numbers the car's rules read (17, 1, 8, 1 at level 0). With every level 0 the numbers equal the plain car's.
- `savedUpgrades()` and `saveUpgrades(all)`: `store` key `upgrades`, `{ [carId]: { [partId]: level } }`. What comes out is cleaned: unknown cars and parts dropped, levels whole numbers from 0 to 3, anything broken reads as 0. This file may import `store`.
- `buy(all, carId, partId, money)` is pure: `{ ok, all, money, cost }`; not `ok` at level 3 or with too little money, and then nothing changes.
- `barsOf(spec, levels)`: the three garage bars; ENGINE adds 0.4 a level to acceleration and 0.3 to top speed, TIRES 0.4 a level to handling, at most 10, rounded as now.
- The traffic's racers and the police that wear a player car's body keep the plain specs.

## 2. The page (`src/ui/garage.js`, `style.css`)

- The card gets a tab line under the car's name: `CAR` and `TUNING`, the current one bright with a 2 px amber line under it, the other at 50 %. **T** or the gamepad's Y (action `camera`) switches, so does a click. The money (`¥ 1,234,567`) stands at the right end of that line on both pages.
- TUNING replaces the blurb, bars, spec and paint by five rows, each 44 px high: the name (13 px, bold), the line under it (9 px, 60 %), three pips on the right (12 by 4 px, 3 px apart, filled amber for levels owned, outlined for the rest), and the price of the next level under the pips, white if it can be paid, red if not, `MAX` in green at level 3. The three bars stay above the rows, and show in lighter amber what the chosen part's next level would add.
- Up and down choose a row (the chosen one has a 2 px amber line at its left and a slightly lighter ground), Enter or a click on a chosen row buys, a click on another chooses it. Left and right still change the car, on either page. On TUNING, Enter never starts the drive; the hint line at the bottom changes with the page (`T TUNING`, `ENTER BUY`, `ESC BACK`; Esc goes back to CAR first).
- Buying: the money counts down over 0.4 s, the new pip flashes white once, `audio.ui('select')`; not possible: the price shakes 4 px twice and `audio.ui('error')`. Garage has no audio of its own today: return the event from `update` (`'bought' | 'refused'`) and let `main.js` play it.
- On the title screen and in the menu behind it nothing changes. Only the two typefaces of the game, no em dashes, everything with keyboard, mouse and gamepad.

## 3. In the game

- `main.js` gives `drive.start` the tuned spec. The money is one number: `drive.money` when a drive exists, else `store` `money` (default `ECONOMY.startMoney`); after buying write both. If a part is bought while a drive is paused, it counts from the next start of a drive: say so on the card in 9 px, `FITTED AT THE NEXT START`.
- `Drive.start` sets `state.tune = spec.tune` on the vehicle state after the car is made (this one line in `drive.js` is yours); `crash` and `stepTires` in `damage.js` and the bottle in `nitrous.js` read `state.tune` or `spec.tune` with today's numbers when it is missing. The skill charge: where `applyEarn` is called in `drive.js`, multiply `charge` by `spec.tune.charge` (this line is yours too).
- Anything that shows or compares the car by `spec` identity must still work with the copy (search for `CARS.indexOf`, `=== spec`): compare by `id`.

## 4. Tests (`tests/upgrades.test.mjs`)

Level 0 equals the plain car; every level is at least as good as the one before in what it changes and changes nothing else; prices rise; `buy` with too little money, at level 3, and in the normal case; broken saved data; a full hit takes less hull with armor and a car with ENGINE 3 reaches 100 km/h sooner than plain but no more than 0.6 s sooner (use `stepVehicle` as other tests do); the bottle lasts its seconds; `node tools/sim.mjs` still reads the plain cars.

**Done** when `npm run check` and `npm test` pass and the page works with keys, mouse and pad.
