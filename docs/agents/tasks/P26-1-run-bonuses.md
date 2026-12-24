# P26-1: Run bonuses, the first slice (design by Claude, 2026-12-25)

Jc said yes on 2026-12-25. The ideas are in `P20-roguelike-research.md`; section 0 there holds Jc's decisions. This brief is what gets built now:
12 bonuses, five rarities, a pick of three, heat 1 to 5. Two lanes build the parts, Claude wires them into `src/drive.js` and `src/main.js`.

Rules that hold everywhere: the numbers in `CARS`, `upgrades.js` and `WEAPONS` stay as they are; a bonus is a number laid over them while the run lasts. No real money, no
yen for rolls, no wheels that spin past a prize. Without a run (`mods` absent) every module behaves to the last digit as before, and the tests that exist prove it.

## Part A: the rules (lane A)

### A1. `src/race/run.js` (pure: no three.js, no DOM, no `Math.random`)

```js
export const RARITIES = [
  { id: 'street', name: 'STREET', jp: '一般', color: '#c8d0dc', weight: 54, slope: 0 },
  { id: 'tuned', name: 'TUNED', jp: '調整', color: '#44d97b', weight: 26, slope: 0.35 },
  { id: 'works', name: 'WORKS', jp: 'ワークス', color: '#38b6ff', weight: 12.5, slope: 0.75 },
  { id: 'prototype', name: 'PROTOTYPE', jp: '試作', color: '#c85cff', weight: 5.5, slope: 1.25 },
  { id: 'blackline', name: 'BLACKLINE', jp: '黒線', color: '#ffb43c', weight: 2, slope: 1.8 },
];
```

`BONUSES`: a list of `{ id, name, rarity (0 to 4), max, text(n) }`. `text(n)` says in one line, 44 characters at most, what the bonus does once the player has `n` of it.
`n` below is the number of stacks owned.

| id | name | rarity | max | what it sets in `mods` |
|---|---|---|---|---|
| `coldBottle` | COLD BOTTLE | 0 | 3 | `n2oHeat = 1 - 0.18 n` |
| `capacitor` | QUICK CAPACITOR | 0 | 4 | `charge = 1 + 0.15 n` |
| `streetCut` | STREET CUT | 0 | 4 | `bounty = 1 + 0.15 n` |
| `longBurn` | LONG BURN | 1 | 3 | `turboTime = 0.6 n` (s) |
| `slickTires` | SLICK TIRES | 1 | 3 | `slip = 1 / (1 + 0.45 n)` (share of the grip loss on wet road and oil that is left) |
| `darkBay` | DARK BAY | 1 | 2 | `hide = 1 + 0.35 n` |
| `scavenger` | WRECK SCAVENGER | 2 | 3 | `heal = 0.12 n`, `mend = min(2, n)` (hull and flat tires a police takedown gives back) |
| `empCharge` | EMP OVERCHARGE | 2 | 2 | `empBack = 0.25 + 0.25 n`, `empDamage = 25 n` (0 and 0 without it) |
| `deflector` | SPIKE DEFLECTOR | 2 | 3 | `deflect = n` (spike strips a pursuit that do nothing) |
| `kinetic` | KINETIC CAPACITOR | 3 | 2 | `bars = n`, `overflow = true` |
| `afterburner` | AFTERBURNER | 3 | 1 | `burner = true` |
| `phoenix` | PHOENIX CHASSIS | 4 | 1 | `phoenix = true` |

`noMods()` gives the neutral object: `{ n2oHeat: 1, charge: 1, bounty: 1, turboTime: 0, slip: 1, hide: 1, heal: 0, mend: 0, empBack: 0, empDamage: 0, deflect: 0, bars: 0, overflow: false, burner: false, phoenix: false }`.

`class Run`:
- `new Run(saved = null, seed = 1)`: `saved` is what `save()` gave; anything broken in it (unknown ids, NaN, more than `max`) is dropped, never thrown.
- `mods`: one object for the life of the instance, changed in place, since the car and the arsenal hold on to it.
- `stacks` (`Record<id, number>`), `count` (stacks in all), `luck`, `rerolls` (1 at the start of a run), `waiting` (drafts queued, 2 at most), `offer` (`null` or `{ cards: [{ id, rarity, n }], min }`; `n` is the stacks after picking it).
- `earn(min = 0)`: queues a draft; `min` is a rarity that at least one card must reach. At 2 waiting a further one adds 0.1 luck instead. Returns whether it was queued.
- `open(heat)`: makes the offer for the oldest waiting draft and returns it; the same offer again if one is open. `null` with none waiting.
- `pick(i)`: returns the bonus, adds the stack, updates `mods`, closes the offer. `skip()`: closes it, adds 0.1 luck, returns 5000 (yen). `reroll(heat)`: needs `rerolls > 0`; three new cards by the same rules, no pity counted twice; returns the offer or null.
- `odds(heat)`: the five shares of a card, adding up to 1.
- `payout()`: `1 + min(0.5, 0.05 * count)`, by which a bank at a hideout pays more.
- `reset()`: a new run (`mods` neutral, luck 0, rerolls 1, nothing waiting); the dry spells stay.
- `save()`: a plain object with everything, the open offer included, so that a reload cannot roll again.

Rolling: `G = min(2.5, luck + 0.06 * max(0, heat - 1))`, weight `w * (1 + slope * G)`. Three cards, each its own roll, no bonus twice in an offer, no bonus that is at its `max`. A rarity with nothing left to give falls to the next lower
one that has something, else to the next higher one. With fewer than three left the offer is shorter; with none left `open` returns null and turns the draft into 0.1 luck and nothing waiting.
The rolls come from `makeRng` with a seed made of the run's seed, the number of the draft and of the reroll: the same save always gives the same cards.

Dry spells, counted in drafts and kept from run to run: 4 drafts without a card of WORKS or better make the 5th have one; 9 without PROTOTYPE make the 10th have one; from the 13th without BLACKLINE its weight grows by 1.5 a draft, and the 20th has one. A guaranteed card
takes the place of a random slot, not always the first. Counters go by what was offered, not by what was picked.

### A2. Hooks in the pure modules

The mods hang on the vehicle state as `s.run` and on the arsenal as `arsenal.run`; both may be missing.
1. `src/vehicles/nitrous.js`: the heat times `s.run?.n2oHeat ?? 1`. AFTERBURNER: while `s.run?.burner` and `s.push > 0` the nitrous burns as if held, whatever the key and the bottle say, and takes nothing from the bottle, heats and wears nothing. Read how `stepNitrous` and the physics use `n2oOn` first and do it in one place.
2. `src/vehicles/physics.js`: both places that use `s.oil` take `s.oil * (s.run?.slip ?? 1)`. (The wet is done by the Drive.)
3. `src/weapons/arsenal.js`: `maxBars` (getter: `MAX_BARS + (this.run?.bars ?? 0)`) in `addCharge` and wherever the cap is used, and in the view it gives the HUD; the player's turbo lasts `WEAPONS.turbo.duration + (run.turboTime)`; a player's EMP that hits gives `empBack` bars back and `empDamage` more damage. `reset()` keeps `run`.
4. `src/ui/weapons-hud.js`, `src/weapons/look.js`: the charge row draws as many bars as `maxBars` says, in the same total width.
5. `src/weapons/bridge.js` `applyEarn`: with `s.run?.overflow`, what of `amount` no longer fits the full bottle becomes charge, one to one.
6. `src/race/pursuit.js`: the bounty of each second and of `disable()` times `world.bountyScale` (1 when missing), kept on the pursuit between updates. `src/police/director.js` hands `w.bountyScale` through.
7. `src/vehicles/damage.js`: `crash` does nothing while `s.grace > 0`. Export `rise(s, hull)`: a totaled or dying car whole enough to drive on: hull at `hull`, not totaled, all tires 'ok', engine not blown and not burning, `grace` 3.

### A3. Tests and the bench

`tests/run.test.mjs`: every rule in A1 (the table's numbers, max, no doubles, falling to other rarities, dry spells at exactly 5, 10 and 20, the same cards after save and load, broken saves, `mods` keeping its identity, texts of 44 characters at most) and every hook in A2 with and without mods.
`tools/runbench.mjs`: 4,000 runs of 22 drafts at luck 0, 1 and 2.5 under 20 s; prints the share of each rarity on the cards, drafts an hour with a BLACKLINE, the longest dry spells. The shares without dry spells must be within 0.5 points of `odds()`.

## Part B: the pick (lane B)

### B1. `src/ui/draft.js`: `class DraftView`

`new DraftView(hudRoot)`; DOM, like `src/ui/weapons-hud.js` and `bannerer` in `src/ui/menus.js`: read both and `style.css` first and stay in their look.
- `show(offer, info)`: `offer.cards` as in A1; `info = { bonuses, rarities, stacks, rerolls, keys, skipYen, calm }`. Three slips next to each other in the lower middle of the screen, above the skill lines and below the car: no boxes with rounded corners, no shadows; dark ink
  `rgba(10, 12, 18, 0.88)`, a 2 px rule above and below in the color of the rarity. On a slip: the key (`keys.pick[i]`), the rarity's name in its color and its `jp` in the Japanese face, the bonus's name in `.heavy`, its `text(n)`, and NEW or `x n`. BLACKLINE has a double rule.
  Over them one line: PICK A BONUS; under them: `R REROLL (1)` (dim with none left) and `BACKSPACE SKIP  ¥5,000`, with the keys from `keys`.
- All three come at once, in 0.18 s. Never one after the other, nothing spins.
- `choose(i)`: the slip jumps up 14 px and fades in 0.4 s, the others drop out in 0.12 s. `hide()`: all gone in 0.12 s. `focus(i)` marks a slip for the gamepad and the arrow keys (rules 4 px).
- `badge(waiting, key)`: a small line over the skill lines, `BONUS READY  U`, amber, slowly breathing; empty with 0 waiting.
- `owned(stacks, bonuses, rarities)`: for the pause screen, a list of what the player has (name in the rarity's color, `x n`, text). `src/ui/menus.js`: the pause panel gets a section RUN with that list, the luck and the five shares in per cent (`pause.run(html)`), hidden while the player has none.
- Works at 1280x720, 1600x900, 1920x1080 and 1100x700, with the curved HUD and the pixel HUD on and off (`body.hud-bow`, `body.hud-px`: a new HUD element needs its line in `style.css`, see "The HUD in squares" in ARCHITECTURE.md). Only the two typefaces of the game.

### B2. Sounds in `src/audio/audio.js`

`draft(kind)` through the `effects` channel, made of oscillators and noise like the other small sounds there, quiet (as loud as `cash()`):
`'open'` a mechanical click (high-passed noise at 2,800 Hz, 25 ms); `'reroll'` two clicks 60 ms apart, 5 % higher with each reroll in a row; `'skip'` a soft low click; and one for each rarity id on picking: `street` 220 and 330 Hz triangle, 140 ms; `tuned` 262 to 392 Hz, 200 ms;
`works` 294, 440, 587 Hz one after the other with a 65 Hz thump, 260 ms; `prototype` 330, 494, 659, 988 Hz, 360 ms; `blackline` 110 ms of nothing, a 52 Hz drop, then 294, 440, 587, 740, 880 Hz as a chord, 520 ms.

### B3. A page to look at it, and tests

`tools/draft.html`: the view over a dark picture with buttons for five sample offers (one per rarity mix, one with two cards, one with long texts), the badge, the pause list, and the sounds. It uses sample data of its own in the shape of A1, since `run.js` is made at the same time in the other lane.
`tests/draft.test.mjs`: with a stand-in document (see `tests/banner.test.mjs`): the right texts, keys and colors, two cards, the badge, `choose` and `hide`.

## What Claude does after both (not for the lanes)

`src/drive.js`, `src/main.js`, `src/core/input.js`: when drafts are earned (an escape with 15,000 yen or more; heat 2, 3, 4, 5 for the first time in a run, 5 with a PROTOTYPE; every 6 police cars taken down; first place in a street race; a duel won; a courier job with 75 % of its cargo), the key U and LB + RB, the slow motion, scavenger, deflector, phoenix, the wet, the hiding,
the run's end at a hideout and at a bust, saving, and a hideout that opens in the cooldown.
