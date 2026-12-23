# P14-2: The Blacklist (0.29.0, Helium lane), Kuroshio only

Eight named racers, each with a car, a road of their own and a rank. Beat them from 8 up to 1. It is Most Wanted's ladder (2005) on the duel the game already has (`src/race/duel.js`, `Drive.startDuel/stepDuel/endDuel`). Read `docs/agents/ARCHITECTURE.md` first. The design is settled: build it, do not redesign it.

**Your files:** `src/race/blacklist.js` (new, pure), `src/race/duel.js`, `src/ui/blacklist.js` (new: the page), `src/ui/{menus,map,minimap,hud}.js` where section 4 says so, `style.css` (new rules at the end), `src/drive.js` (the duel, the prompt for H, and one call a frame), `src/traffic/sim.js` (one spawn method and what a boss needs), `src/main.js` (the page's state), `tests/blacklist.test.mjs` (new) and tests your change touches. Leave everything else, `docs/*` and `package*.json` alone.

## 1. The eight (`BLACKLIST` in `src/race/blacklist.js`)

| Rank | Name | Japanese | Car (racer kind or player car's body) | Road (id) | Place name shown | Pace | Needs: duels or races won / bounty banked | Prize (yen) |
|---|---|---|---|---|---|---|---|---|
| 8 | RENJI "SPARK" MORI | 森 蓮司 | Hoshi Kei-S | `hama` | HAMA COAST ROAD | 0.96 | 0 / 0 | 25,000 |
| 7 | AOI TACHIBANA | 橘 葵 | Kagero Hot-GT | `tani` | TANI VALLEY ROAD | 0.99 | 1 / 20,000 | 40,000 |
| 6 | "DOZER" KUMA | 熊 | Rampart 440 | `minato` | MINATO-DORI | 1.02 | 2 / 60,000 | 60,000 |
| 5 | SHIORI HAYASE | 早瀬 栞 | Kagero Lancer-X | `kuro` | TOUGE PASS | 1.05 | 4 / 120,000 | 80,000 |
| 4 | THE TWINS: KAI | 双子 海 | Halden Drifter | `unkai` | UNKAI SKYLINE | 1.08 | 6 / 200,000 | 110,000 |
| 3 | THE TWINS: RIKU | 双子 陸 | Kagero Aristo VIP | `misaki` | MISAKI CAPE ROAD | 1.11 | 8 / 320,000 | 140,000 |
| 2 | "GHOST" SAEKI | 佐伯 | Hikari 300ZR | `c1-r` | KUROSHIO EXPRESSWAY | 1.14 | 11 / 480,000 | 200,000 |
| 1 | KUROSHIO NO ONI | 黒潮の鬼 | Tsurugi Wedge | `c1-f` | KUROSHIO EXPRESSWAY | 1.18 | 15 / 700,000 | 500,000 |

Use the kinds that exist (look them up by name in `kinds.js`; if a name differs, take the nearest and say so). Each has one paint of their own (you choose from the kind's paints, all eight different at a glance) and one weapon for life as other racers do. `Pace` multiplies `racerPace` for them.

- `savedBlacklist()` / save: `store` key `blacklist`, `{ beaten: string[] }`, cleaned on reading. Won duels are the sum of `duelWins`; add a count `raceWins` in `store` for street races the player finishes in the first three (one line where the prize is paid); banked bounty is `rapSheet.bounty`.
- `nextRival(state)`: the lowest rank not beaten. `ready(rival, totals)`: whether the needs are met, and `lacks(rival, totals)`: what is missing, in words (`2 MORE WINS`, `¥40,000 MORE BOUNTY`).

## 2. Where they are

Only the next one is in the world, and only when ready. When the player is on or within 200 m of their road, not in a pursuit, duel, race or rally, and none is about, they come onto that road out of sight 200 to 400 m ahead, driving the player's way at 70 % of their pace (`TrafficSim.spawnBoss(...)`, built like `spawnRival`, with `boss: rank` on the agent). They are not counted among the five racers, are never chosen for street races or racer chases, are not chased by patrols, and are taken away unseen when the player is 600 m off for 10 s.

## 3. The duel

- Within 60 m (ahead or behind), H starts it, on any road: the prompt reads `H  CHALLENGE #5 SHIORI HAYASE`. It uses `Duel` and its gauges, with these differences: the boss drives a planned route of 3 to 5 km that starts on their road (use the route planning and progress of `src/race/street-race.js`; do not write a second one), the gap is the difference of progress along that route, a driver more than 60 m off the route loses gauge at the worst rate, and at the route's end the one ahead wins.
- The minimap draws the route as it does in a joined race. Lose, and they drive on and can be challenged again after 20 s. A wrecked boss has lost; a totaled or busted player has.
- Won: the banner `#5 IS YOURS`, sub `SHIORI HAYASE   +¥80,000`, tone good, 4 s; the prize is paid once, the rank is saved as beaten; after rank 1 the banner is `KUROSHIO IS YOURS`.
- When a rival becomes ready (after a win or a bank), a banner once: `BLACKLIST #5`, sub `SHIORI HAYASE WAITS ON TOUGE PASS`.

## 4. The page and the map

- The main menu and the pause menu get `BLACKLIST` (after GARAGE). A full screen page in the style of the garage's card and the menu: eight rows from 1 at the top to 8, each 58 px high: the rank in 26 px bold, the name in 15 px bold with the Japanese small beside it, the car and the road in 10 px at 60 %; at the right `BEATEN` in green, or for the next one what is missing or `WAITING ON TOUGE PASS` in amber, and nothing for the ones above it, whose names show as `? ? ?` until the one below them is beaten. A beaten row is crossed by a thin red line, as on the list in the film. Up, down, Esc, mouse and gamepad.
- When the next rival is ready, the map screen and the minimap show their road's middle as a round badge with the rank, amber; a click sets the way there as for other places.
- Only the game's two typefaces; no em dashes.

## 5. Tests

The table is sound (ranks 8 to 1, needs, prizes and paces rising, every road exists in the Kuroshio layout, every kind exists); needs and words; broken saved data; the next rival after wins; a boss spawns on their road out of sight and is not counted as a racer nor picked for a race or chase; a duel along a route is won by lead at the end, by the gauge, and lost off the route; the prize is paid once.

**Done** when `npm run check` and `npm test` pass and everything works with keys, mouse and pad.
