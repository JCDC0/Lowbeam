# P20: Roguelike Run Bonuses, Dopamine RNG, and Heat 6-10 Research & Design

Status: research and design by a Gemini Neon lane (2026-12-24), no code edited; not decided, Jc wants the game polished first. The claims behind the links were not checked a second time.
Written against 0.41.0. Since 0.42.0 a bust costs 10,000 yen a heat level (`fineFor`), not the bounty and 30,000, and the evade bar takes `6 + 2 * heat` seconds, which works at any heat: the bug named in section 6, point 4, and in the risks no longer exists, and the evade column there needs new numbers.
Hard invariants from the owner:
- The five cars (`src/vehicles/specs.js`), their base speed and strength (`src/vehicles/upgrades.js`), and the five skills (`src/weapons/arsenal.js`) stay as they are.
- Run bonuses layer on top during a run through a transient `RunMods` object and never change a car's base speed or strength permanently.
- Zero real money, zero gambling look or feel, zero new map required (built on the existing island, hideouts, chases, races, duels, jobs, and breakers).
- Note on missing doc: `docs/agents/tasks/P19-2-chase-rules.md` is not present in this worktree; current chase rules were read directly from `docs/agents/ARCHITECTURE.md`, `src/police/director.js`, `src/race/pursuit.js`, `src/race/world-chase.js`, and `src/traffic/sim.js`.
- Estimates and play-pace assumptions are marked `(guess)`.

---

## 0. Decided by Jc (2026-12-24), above anything below

- Banking at a hideout ends the run. Garages only repair.
- Hideouts are shut while the police are on the player (`pursuit`, `evading`) and open in the cooldown, when nobody has them in sight: a door that can be seen shut and open, and the minimap's badge says the same. Reaching one in the cooldown is the way out. (Read from "keep them close when under pursuit, and open when in cooldown".)
- Heat always starts at 1 and climbs; 10 is only the new top. No drive begins at 6 to 10 and nothing has to be unlocked.
- Every heat level has its own color, one gradient that tells how bad it is, on the badge, the ring, the banner and the map. Proposal: 1 `#ffe9a8`, 2 `#ffd166`, 3 `#ffb43c`, 4 `#ff922e`, 5 `#ff6a2b`, 6 `#ff4a3c`, 7 `#f02a48`, 8 `#d81b6a`, 9 `#b01ae0`, 10 a white core that pulses in `#ff2bd6`.
- Won races, won duels and clean courier jobs (75 % of the cargo left) earn picks as well as pursuits.
- Blackline: one or two an hour, unless Jc says otherwise after playing it.

---

## 1. What the Research Says

### Copy These
- **Choice-of-3 + 5 color-coded rarities with clear scaling (Megabonk):** Megabonk level-ups offer 3 options across 5 color-coded tiers (Common green `1x`, Uncommon blue `1.2x`, Rare magenta/purple `1.4x`, Epic red/purple `1.6x`, Legendary yellow `2x`), where Common rolls 1-2 stats and higher tiers always roll 2 stats ([Megabonk Steam Guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3576905235); [Megabonk Rarity Guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3571240516)). Luck raises higher-tier weights without ever deleting Commons from the pool, and Reroll/Banish let players steer builds ([Megabonk.org](https://megabonk.org/database/tomes/luck-tome); [Reddit pool analysis](https://www.reddit.com/r/MegabonkOfficial/comments/1ocz08c/what_are_the_odds_of_a_common_item_with_this_luck/)). Run-altering chase items like the Anvil (adding an extra stat line to future upgrades) create memorable spikes ([RogueRanker](https://rogueranker.com/megabonk-items/)).
- **Soft-capped Luck + progression gating (Brotato & Hades):** Brotato gates higher tiers by wave (Tier 2 at Wave 2, Tier 3 at Wave 4, Tier 4 at Wave 8) and lets Luck scale odds up to a soft cap around ~290 Luck so late runs feel rich without collapsing into all-max drops ([Spells & Guns](https://brotato.wiki.spellsandguns.com/Luck); [Brotato Shop Waves](https://brotato.wiki.spellsandguns.com/Shop)). Hades rolls top-down (Legendary/Duo ~10-12% when prerequisites are met, then Epic, Rare, Common) so unlocking synergies visibly raises ceiling excitement ([Hades Boon Mechanics](https://www.reddit.com/r/HadesTheGame/comments/llznpb/a_mostly_complete_guide_to_boon_choices_and/)).
- **Hyperbolic stacking for defensive stats (Risk of Rain 2):** Small chests drop 79.2% Common, 19.8% Uncommon, 0.99% Legendary ([RoR2 Items](https://roritems.com/en/chest-opening)). Defensive items like Tougher Times use hyperbolic stacking `1 - 1 / (1 + base * n)` (15% base -> ~13% at 1 stack, 60% at 10 stacks) so defense approaches but never reaches invulnerability ([RoR2 Stacking](https://roritems.com/en/stacking/hyperbolic); [LB Product Guide](https://game.lb-product.com/en/games/risk-of-rain-2/guides/risk-of-rain-2_item-strategy)).
- **Short sensory reward breaks & pitch escalation (Vampire Survivors & Balatro):** Vampire Survivors evaluates chests top-down (5 -> 3 -> 1 items scaled by `Base * Luck`) and uses a brief pause + audio stinger as a dopamine punctuation beat ([Note.com VS formula](https://note.com/neo_magical/n/ncfdd8178abac?hl=en); [VS Chest Discussion](https://www.reddit.com/r/VampireSurvivors/comments/zvh9wg/does_anyone_else_use_the_treasure_chest_animation/)). Balatro pairs clean 70/25/5 Joker odds with ascending pitch shifts on repeated actions so every click feels tactile ([Balatro Wiki](https://balatrogame.fandom.com/wiki/Jokers)).
- **Voluntary push-your-luck banking (NFS Heat & Rivals, Pacific Drive):** Players praise NFS Heat's voluntary night-risk loop, NFS Rivals' Speed Points safehouse banking, and Pacific Drive's extraction-driving runs for genuine adrenaline when deciding whether to bank now or push one more chase ([GameGrin NFS Heat](https://www.gamegrin.com/reviews/need-for-speed-heat-review/); [EGM NFS Rivals](https://egmnow.com/egm-review-need-for-speed-rivals/); [PC Gamer Pacific Drive](https://www.pcgamer.com/pacific-drive-review/)).
- **Tamed variance via PRD and pity timers:** Midbrain dopamine tracks Reward Prediction Error (unexpected rewards spike, expected ones stay flat, missing expected ones dip) ([Harvard RPE](https://www.hms.harvard.edu/bss/neuro/bornlab/nb204/papers/Schultz_AnnRevPsych_2006.pdf); [NIH RPE](https://pmc.ncbi.nlm.nih.gov/articles/PMC13189776/)). Pseudo-Random Distribution (Dota 2: a 25% proc starts near ~8.5% and climbs on each miss) and soft/hard pity ceilings (Hearthstone 40-pack guarantee; Genshin Impact 0.6% base, soft pity ~75, hard pity 90) keep rare drops exciting while preventing brutal dry spells ([CyberScore PRD](https://cyberscore.live/en/glossary/pseudo-random-distribution/); [Plarium Pity](https://plarium.com/en/glossary/pity-system/); [HoYoLAB](https://www.hoyolab.com/article/260980)).

### Avoid These
- **Mandatory punishment & cheap cop rubber-banding (NFS Unbound/Heat/Rivals):** Players hated NFS Unbound's rigid calendar locking early weak cars into "all risk, no reward" busts, cheap rubber-banding cops, and losing an hour of play to one sudden wreck or traffic spawn ([NFS Unbound early grind](https://www.reddit.com/r/needforspeed/comments/14do5z9/unbound_is_not_heat_v2_and_i_stripped_myself_of/); [GTPlanet Unbound](https://www.gtplanet.net/need-for-speed-unbound-review-20221207/); [Cop AI complaints](https://www.reddit.com/r/NFSHeat/comments/1denwfl/this_is_exactly_what_i_hate_the_most_about_this/)). Keep Lowbeam's opt-in freedom: you can cruise, race, or bank anytime.
- **Unfair RNG eclipsing driving skill (Forza Eliminator, Road Redemption, Death Roads):** Players resent Forza Horizon's Eliminator when a random spawn hands an opponent a supercar, or Road Redemption / Death Roads when poor RNG cards or sudden random skids end a strong run unfairly ([Eliminator RNG](https://www.reddit.com/r/ForzaHorizon/comments/1v9mi5p/eliminator_is_the_worst_gamemode_ever/); [Road Redemption Steam](https://steamcommunity.com/sharedfiles/filedetails/?id=2589094960); [Death Roads Review](https://gideonsgaming.com/death-roads-tournament-review/)). In Lowbeam, bonuses must amplify driving choices, never inject random loss-of-control penalties or turn baseline Heat 1-5 unwinnable.
- **Manufactured near-misses and gambling dark patterns:** Variable-ratio schedules (Ferster & Skinner) paired with slot-machine near-misses activate reward circuits (striatum/insula) on losses as if they were wins, driving compulsive chasing ([NIH Clark et al. 2009](https://pmc.ncbi.nlm.nih.gov/articles/PMC2861872/); Berkeley Near-Miss (link lost)). Lootbox studies (Zendle & Cairns; Close & Lloyd / GambleAware) and dark-pattern catalogs (Zagal et al.) pinpoint what crosses into exploitation: paid random pulls, obfuscated currencies, FOMO countdowns, and spinning-wheel theater ([PLOS ONE](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206767); [GambleAware](https://www.gambleaware.org/media/aswow4lr/gaming_and_gambling_report_final_0.pdf); [DiGRA Dark Patterns](https://dl.digra.org/index.php/dl/article/view/889/889)).

### Keeping Lowbeam Strictly Non-Gambling
1. **Zero money and zero yen-bought lootboxes:** Bonuses are earned strictly by driving feats on the road; you can never buy a random roll with yen or real currency.
2. **Zero spinning wheels or fake near-misses:** All 3 cards stamp in simultaneously. No reel animation ever rolls past a Legendary card to land on a Common.
3. **Full math transparency:** Pause/build HUD shows live Luck, exact rarity percentages, and pity counters (`7/10`), killing superstition.
4. **No duds + Skip value:** Every Common helps; skipping any draft always awards a flat yen stipend + `+0.10` run Luck.
5. **No daily timers or FOMO:** Runs start and end on the player's own clock.

---

## 2. The Run: Start, End, Kept vs Lost, and Fit with `BountyBank`

Lowbeam already has an extraction loop in `src/race/bank.js` (`BountyBank`) and `Drive.bankBounty()` (`src/drive.js`): escaping pursuits piles yen into `atRisk`, each unbanked escape steps up `STREAK` (`1x` to `3x`), stopping at one of the 10 hideouts pays out `atRisk` and wipes heat, and getting busted wipes `atRisk`, levies a `bounty + 30,000` yen fine, and wipes heat.

**Recommended run boundary: "One Outing" (Hideout-to-Hideout / Until Bank or Bust).**
- **Run Start:** Leaving any garage or hideout onto the road starts an Outing at Heat `0`, `atRisk = 0`, `RunMods = empty`, `Luck = 0`, `Rerolls = 1`.
- **During the Run:** Run bonuses stack across pursuits, Heat-Ups, street races, duels, and courier jobs as long as you stay out on the road. You may still visit gas stations (`fuel`, `nitrous` refill, quick hull/tire service if allowed) and drive through garages to repair without banking, OR keep garages as "repair-only" pit stops while hideouts are the cash-out points.
- **Run End (Cash-Out at a Hideout):** Stopping at a hideout (`speed < 3 m/s`, not in pursuit) cashes out `BountyBank.carried` **plus a Build Bonus** (`+5%` per bonus collected, capped at `+50%` `(guess)`), clears Heat to `0`, and **resets `RunMods` to empty** so the next outing starts fresh. This prevents infinite low-heat farming before tackling Heat 10, and creates the exact Rivals/Heat tension: *Bank my 180,000 yen safely and give up my god-build, or push into Heat 8 while this build is online?*
- **Run End (Bust or Quit Mid-Pursuit):** Identical to existing `Drive.settle()` and bust handling: `atRisk` is lost, fine is paid, Heat wipes to `0`, and all `RunMods` are wiped.
- **What is ALWAYS kept (permanent in `store`):** Banked yen (`money`), owned cars (`CARS`), permanent garage upgrades (`src/vehicles/upgrades.js`), rap sheet / high scores, and unlocked cosmetics/milestones.
- **What is ALWAYS lost on run end:** Active `RunMods` stack, run Luck, run Rerolls, unbanked `atRisk` (paid out on hideout cash-out, forfeited on bust), and current Heat level.
- **Optional safety valve for chill cruising:** If `RunMods` has 0 bonuses and `atRisk === 0`, stopping at a hideout does nothing extra; players who just want to cruise or do street races at Heat 0 are never forced into chases.
- **Refresh / reload handling:** Persist active `RunMods`, `luck`, `rerolls`, and pity counters in `src/core/store.js` alongside `atRisk` (so an accidental tab refresh does not delete a 30-minute build), while locking draft offers to a deterministic seed per draft index so refreshing during a draft cannot scum-reroll cards.

| State Bucket | On Hideout Cash-Out | On Bust / Mid-Pursuit Quit | Saved Across Sessions (`store.js`) |
| :--- | :--- | :--- | :--- |
| Banked yen (`money`), cars (`CARS`), garage parts (`upgrades.js`), rap sheet | Kept (+ payout & Build Bonus) | Kept (- `bounty + 30k` fine) | Yes (permanent) |
| `BountyBank` (`atRisk`, `escapes`) | Converted to `money`, reset to `0` | Lost (`0`) | Yes (until cash-out or bust) |
| `RunMods` (active bonuses, Luck, Rerolls) | Reset to empty (`+5%`/bonus cash kicker, cap `+50%` `(guess)`) | Lost (reset to empty) | Yes (until cash-out or bust) |
| Heat level (`Heat.value`) | Wiped to `0` | Wiped to `0` | Resets to `0` on fresh session |
| Pity counters (`worksPity`, `protoPity`, `blacklinePity`) | Kept across outings (anti-drought fairness) | Kept across outings | Yes |

---

## 3. Picking Bonuses at 200 km/h Without Breaking Flow

### Triggers (When a Draft Earns)
Queue a **Bonus Draft** (max 2 queued, FIFO) on concrete driving events:
1. **Heat-Up** (reaching Heat 2, 3, 4, 5, 6, 7, 8, 9, 10 for the first time in the current run: max 9 per run).
2. **Pursuit Escape** (once per escape when pursuit reaches `escaped` and bounty >= 15,000 yen `(guess)`).
3. **Pursuit Combat Milestone** (every 6 police takedowns or 2 pursuit breakers collapsed in a run).
4. **Side-Event Victory** (1st place in a street race, winning a duel, or finishing a courier job with cargo >= 75% intact).

### Three Pick Interfaces Compared

| Approach | How it works at 200 km/h | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **A. Hard Freeze Modal** | Instant `dt = 0` full-screen card overlay the moment a trigger fires. | Zero crash risk; easy to read all text. | Jarring at 200 km/h; breaks drift/steering muscle memory; sudden pop-up mid-apex feels like a lag spike. |
| **B. Live-Speed Strip** | Small 3-slot bar at top of HUD; player taps `6/7/8` or `J/K/L` while driving at full speed. | Zero slowdown; pure flow. | High crash risk on mountain hairpins or Heat 8 traffic; unreadable in 360-line pixel HUD; gamepad has zero free buttons while driving (`src/core/input.js`). |
| **C. Queued Brief Slow-Mo on `Drive.coast` (Recommended)** | Trigger queues a pulsing HUD badge (`BONUS READY [U] / [LB+RB]`) and auto-opens only on calm beats (escape, race win, courier finish) or immediately when the player taps the open key. Opens a compact 3-card visor band while `timeScale` eases to `0.12` and existing `holdRoad` (`src/vehicles/road-hold.js`) steers safely down the lane. | Reuses proven `Drive.coast` + `TakedownShot` ramp; player picks in `1.5-3.0 s` without crashing; zero new driving-time button conflicts because overlay intercepts keys/pad during slow-mo; works cleanly in chases. | Adds a 2-second slow-mo dip when triggered manually during a chase (mitigated by keeping camera forward and capping slow-mo duration). |

### Recommended Spec (Option C Details)
- **Auto-open vs player-triggered:** On `escaped`, street race finish, duel win, or courier drop, the draft opens automatically after a `0.4 s` beat. **During an active pursuit** (Heat-Up or 6-takedown milestone), it queues as a glowing badge (`BONUS READY [U]`) above the weapon arc so it NEVER steals control mid-corner; the player taps `U` (keyboard) or `LB + RB` (gamepad) on a straightaway, or it auto-opens the instant they escape.
- **Controls while draft overlay is open** (intercepts driving/weapon binds for `1.5-3.0 s` while `holdRoad` drives):
  - **Keyboard:** `1` / `2` / `3` for instant pick (or `A`/`D` / `Left`/`Right` + `Enter`), `R` to Reroll, `Backspace` to Skip (+yen & +0.10 Luck).
  - **Gamepad:** `D-pad Left` / `Up` / `Right` for instant pick (or `LB`/`RB` + `A`), `Y` to Reroll, `B` to Skip.
  - **Input guard:** `0.22 s` lockout after cards appear so a held weapon key (`1/2/3`) at the moment of trigger never accidentally insta-picks card 1.
- **What happens in a chase:** World simulation runs at `0.12x` time scale under `Drive.coast` (`src/vehicles/road-hold.js` already brakes for bends and traffic ahead); bust-bar tick (`Pursuit.bust`) pauses during the draft window; slow-mo hard-caps at `5.0 s` real time (after 5 s it holds the draft open only if `Esc` paused, or auto-closes back to queue if the player ignores it). Upon pick, `timeScale` ramps back from `0.35` to `1.0` over `0.45 s` (matching `TakedownShot.back`).
- **Beat timing & input safety:** `0.18 s` slow-mo ease-in -> `0.22 s` input lockout (prevents accidental picks if holding weapon `1/2/3`) -> `1.5-2.5 s` player decision `(guess)` -> `0.45 s` smooth speed ramp back to `1.0x` (~`2.4-3.4 s` total disruption). Driving-time `src/core/input.js` bindings (`W/A/S/D`, `Space`, `E/Q`, `N`, `1-5`/`Z/X/V/B/T`, `G/C/R/F/H/Tab/Esc`; gamepad `RT/LT`, `L-stick`, `A/B/X/Y`, `D-pad`, `LB/RB`, `L3/R3`) remain untouched while driving: `U` (keyboard) and simultaneous `LB + RB` chord (gamepad) are completely free to open a queued draft on demand.

---

## 4. Five Rarities, Luck, Pity, and 1-Hour Arithmetic

Colors are tuned for Lowbeam's dark asphalt and pixel HUD (`src/ui/pixel-hud.js`). Tier 5 uses Most Wanted amber-gold instead of red because `#ff3b2f` is reserved for the bust bar, police strobes, and critical hull (<30%).

| Tier | Name | JP Tag | Color (Hex) | Base Weight (`w`) | Luck Slope (`k`) | Base Card % (`G=0`) | Mid-Run % (`G=1.0`) | Capped % (`G=2.5`) |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| 1 | **Street** | 一般 | `#c8d0dc` | `54.0` | `0.00` | `54.00%` | `41.88%` | `31.33%` |
| 2 | **Tuned** | 調整 | `#44d97b` | `26.0` | `0.35` | `26.00%` | `27.22%` | `28.28%` |
| 3 | **Works** | ワークス | `#38b6ff` | `12.5` | `0.75` | `12.50%` | `16.96%` | `20.85%` |
| 4 | **Prototype** | 試作 | `#c85cff` | `5.5` | `1.25` | `5.50%` | `9.60%` | `13.16%` |
| 5 | **Blackline** | 黒線 | `#ffb43c` | `2.0` | `1.80` | `2.00%` | `4.34%` | `6.38%` |

### Luck & Heat Formula
- `G = min(2.5, runLuck + max(0, heatLevel - 1) * 0.06)` (Heat 1 adds `0`, Heat 5 adds `+0.24`, Heat 10 adds `+0.54`; capped at `2.5` so Street stays >= 31% per card and Blackline never becomes mundane).
- For each tier `i`, effective weight is `W_i = w_i * (1 + k_i * G)`, normalized across all 5 tiers. Street (`k = 0`) is never deleted, matching Megabonk.
- Within a single 3-card draft, duplicate bonus IDs are disallowed, and maxed/capped bonuses are removed from the eligible pool.

### Pity & Milestone Rules (Reset when offered, shown visibly in pause/build HUD)
- **Works+ Hard Pity:** After `4` consecutive drafts with zero T3+ cards offered, draft `5` forces card 1 to roll from `{T3, T4, T5}`.
- **Prototype+ Hard Pity:** After `9` consecutive drafts with zero T4+ cards offered, draft `10` forces card 1 to roll from `{T4, T5}`.
- **Blackline Soft + Hard Pity:** After `12` drafts without seeing a T5 card, each next draft adds `+1.5` flat weight to `W_5` per slot; at draft `20` without a T5 seen, card 1 is guaranteed T5.
- **Heat Milestones:** Reaching Heat `5` guarantees >=1 T4+ card in that draft; reaching Heat `10` guarantees >=1 T5 card.

### One-Hour Play Arithmetic
Play-pace assumption `(guess)`: an active player earns **~22 drafts per hour** (1 draft every ~2.7 minutes across 2-3 outings = **66 cards viewed/hour**).
- **Base Luck (`G = 0`, 22 drafts / 66 cards):** Raw expected cards seen = `35.6` Street, `17.2` Tuned, `8.3` Works, `3.6` Prototype, `1.3` Blackline. Per-draft chance of seeing >=1 Blackline is `1 - 0.98^3 = 5.88%` (`1.29` raw drafts/hr); soft+hard pity at 13..20 guarantees **>=1 Blackline/hr** (expected `~1.6` drafts/hr `(guess)`). Chance of >=1 Prototype+ per draft is `1 - 0.925^3 = 20.85%` (`4.59` drafts/hr).
- **Mid-Run (`G = 1.0`, e.g. Heat 5 + Luck `0.76`):** Expected cards seen = `27.6` Street, `18.0` Tuned, `11.2` Works, `6.3` Prototype, `2.9` Blackline. Per-draft chance of >=1 Blackline = `1 - (1 - 0.0434)^3 = 12.47%` (`~2.7` drafts/hr); >=1 Prototype+ = `36.26%` (`~8.0` drafts/hr).
- **Capped Luck (`G = 2.5`, Heat 9-10 + Luck build):** Expected cards seen = `20.7` Street, `18.7` Tuned, `13.8` Works, `8.7` Prototype, `4.2` Blackline. Per-draft chance of >=1 Blackline = `17.95%` (`~3.95` drafts/hr, about 1 every 15 minutes); >=1 Prototype+ = `47.92%` (`~10.5` drafts/hr).

| Benchmark (`G`) | P(>=1 Works+ in 3 cards) | P(>=1 Prototype+ in 3 cards) | P(>=1 Blackline in 3 cards) | Expected Drafts w/ Blackline per Hour (22 drafts, pre-pity) |
| :--- | ---: | ---: | ---: | ---: |
| Base (`G = 0.0`, Heat 1, Luck 0) | `48.80%` | `20.85%` | `5.88%` | `1.29` (floor `>= 1` via 20-draft hard pity) |
| Mid-Run (`G = 1.0`, Heat 5, Luck 0.76) | `67.01%` | `36.26%` | `12.47%` | `2.74` |
| Capped (`G = 2.5`, Heat 10, high Luck) | `78.82%` | `47.92%` | `17.95%` | `3.95` |

*Sample 25-minute outing (`9` drafts, climbing Heat 1 -> Heat 7 `(guess)`):* typical picked build ends with `2-3` Street, `2-3` Tuned, `2` Works, `1-2` Prototype (guaranteed >=1 at Heat 5), and `0-1` Blackline (rising to `1-2` if pushing to Heat 10).

---

## 5. Bonus Catalog (42 Bonuses, 18 Playstyle-Changers, 10 Synergy Pairs)

All bonuses live in a transient `RunMods` overlay reset at run end. **Zero bonuses permanently alter `CARS` specs or `upgrades.js` parts.** Playstyle-changing bonuses (not plain `%` stat bumps) are tagged `[PLAY]`.

| # | Name | Rarity | Exact Effect | Stacking & Cap | Existing File & Value Hooked |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | Cold Bottle | Street | Nitrous heat gain `-18%` (`2.6` -> `2.13` C/s) | Linear, cap 3 (`-54%`) | `src/vehicles/nitrous.js` (`NITROUS.heat`) |
| 2 | Deep Sump | Street | Thermal engine damage rate `-20%` (`0.18`) | Hyperbolic `1/(1+0.25n)`, cap 4 (`-50%`) | `src/vehicles/thermal.js` (`DAMAGE_RATE`) |
| 3 | Slipstream Tap | Street | Draft nitrous earn `+35%`, delay `-0.25 s` | Linear, cap 3 (`+105%`, `0.25 s` min) | `src/vehicles/nitrous-earn.js` (`EARN.draftRate`, `draftDelay`) |
| 4 | Thread the Needle | Street | Near-miss nitrous `+0.03`, side window `+0.5 m` | Linear, cap 3 (`+0.09`, `3.5 m`) | `src/vehicles/nitrous-earn.js` (`nearMissAmount`), `src/weapons/bridge.js` (`NEAR_MISS_SIDE`) |
| 5 | Quick Capacitor | Street | Weapon charge earn `+15%` (on `tune.charge`) | Linear, cap 4 (`+60%`) | `src/drive.js` (`spec.tune.charge` earn scale) |
| 6 | Reinforced Sidewall | Street | Flat tire life `+250 m`, flat grip penalty `-25%` | Linear, cap 3 (`+750 m`, grip `0.90`) | `src/vehicles/damage.js` (`TIRE.last`, `TIRE.flat.grip`) |
| 7 | Cold Eyes | Street | Police patrol/search sight range `-10%` | Hyperbolic, cap 3 (`-23%`) | `src/police/director.js` (`PATROL_RANGE`, `CONE_RANGE`) |
| 8 | Hot Wire | Street | Engine start `-0.20 s`, taken EMP stall `-18%` | Linear, cap 3 (`0.10 s` min, `-54%`) | `src/drive.js` (`START_TIME`), `src/weapons/arsenal.js` (`POLICE_WEAPONS.emp.stallTime`) |
| 9 | Street Cut | Street | Pursuit bounty tick & kill bounty `+15%` | Linear, cap 4 (`+60%`) | `src/race/pursuit.js` (`BOUNTY_BASE`, `BOUNTY_HEAT`, `disable`) |
| 10 | Lucky Charm | Street | Run Luck `+0.22` | Linear, cap 5 (`+1.10`) | `src/rogue/run.js` (`RunMods.luck`) |
| 11 | Wide Cone EMP | Tuned | EMP cone `+6 deg` (`18` -> `24`), lock `-0.18 s` | Linear, cap 3 (`36 deg`, `0.36 s`) | `src/weapons/arsenal.js` (`WEAPONS.emp.coneDeg`, `lockTime`) |
| 12 | Heavy Pulse | Tuned | Shockwave radius `+4 m`, near damage `+12` | Linear, cap 3 (`34 m`, `81` dmg) | `src/weapons/arsenal.js` (`WEAPONS.shockwave.radius`, `damageNear`) |
| 13 | Twin Dropper | Tuned | Max live stun mines `+2`, arm time `-0.15 s` | Linear, cap 3 (`10` mines, `0.15 s`) | `src/weapons/arsenal.js` (`WEAPONS.mine.maxCount`, `armTime`) |
| 14 | Long Burn | Tuned | Turbo duration `+0.6 s`, rest `-0.35 s` | Linear, cap 3 (`4.4 s`, `0.95 s`) | `src/weapons/arsenal.js` (`WEAPONS.turbo.duration`, `rest`) |
| 15 | Broadband Jammer | Tuned | Jammer duration `+2.5 s`, `JAM_SIGHT` `-0.10` | Linear, cap 3 (`16.5 s`, `0.30` min) | `src/weapons/arsenal.js` (`WEAPONS.jammer.duration`), `src/drive.js` (`JAM_SIGHT`) |
| 16 | Slick Tires | Tuned | Wet asphalt & oil grip loss `-30%` | Hyperbolic, cap 3 (`-55%` loss) | `src/vehicles/surfaces.js` (`wetGrip`), `src/vehicles/physics.js` (`s.oil`) |
| 17 | Breaker Striker | Tuned | Breaker `SPEED_KEEP` `0.88` -> `0.94`, pay `+4k` | Linear, cap 2 (`0.98`, `+8,000` yen) | `src/world/breakers.js` (`SPEED_KEEP`, `BREAKER_BOUNTY`) |
| 18 | Dark Bay | Tuned | Hide evade/cool rate `+35%`, bay sight `-30%` | Linear, cap 2 (`+70%`, `-60%`) | `src/drive.js` (`HIDE`, `DARK_SEEN.bay`) |
| 19 | Courier Rush | Tuned | Cargo strain/bump `-25%`, job & race pay `+25%` | Linear, cap 3 (`-75%` wear, `+75%` pay) | `src/race/job.js` (`JOB`), `src/race/street-race.js` (`JOIN.prizes`) |
| 20 | Oncoming Fever `[PLAY]` | Tuned | Wrong-way >120 km/h: 2x n2o earn + `+0.18` bar/s | Linear, cap 2 (3x n2o, `+0.36` bar/s) | `src/vehicles/nitrous-earn.js` (`oncomingRate`), `src/drive.js` |
| 21 | Wreck Scavenger `[PLAY]` | Works | Police takedown heals `+12%` hull + 1 flat tire | Linear, cap 3 (`+36%` hull, 2 flats) | `src/drive.js` (takedown), `src/vehicles/damage.js` (`s.hull`, `s.tires`) |
| 22 | Oil-Slick Purge `[PLAY]` | Works | Holding Nitrous >=0.5 s drops oil slick every `1.8 s` | Linear, cap 2 (every `1.1 s`) | `src/vehicles/nitrous.js`, `src/world/oil.js` (`OIL`) |
| 23 | EMP Overcharge `[PLAY]` | Works | EMP hit refunds `0.5` weapon bar + `+25` damage | Linear, cap 2 (`0.75` bar, `+50` dmg) | `src/weapons/arsenal.js` (`WEAPONS.emp`) |
| 24 | Blast Shove `[PLAY]` | Works | Shockwave push `+50%`, chain credit `4 s` -> `7 s` | Linear, cap 2 (`+90%`, `10 s`) | `src/weapons/arsenal.js` (`pushNear`), `src/traffic/sim.js` (`TAKEDOWN_CREDIT_WINDOW`) |
| 25 | Cluster Mines `[PLAY]` | Works | Stun Mine drops 2 mines in 2.8 m V for `0.5` bar | Cap 2 (stack 2 adds `+3 m` splash) | `src/weapons/arsenal.js` (`WEAPONS.mine`) |
| 26 | Shadow Ambush `[PLAY]` | Works | Engine off (`G`) in cover: `+0.45` bar/s, `+0.15` n2o/s, 2x cool | Cap 2 (`+0.80` bar/s, `+0.28` n2o/s) | `src/drive.js` (`HIDE.silent`), `src/vehicles/thermal.js` |
| 27 | Spike Deflector | Works | Blocks 1 spike strip per pursuit (or 90 s CD) | Linear, cap 3 (3 charges) | `src/police/roadblock.js` (`hitSpikes`), `src/vehicles/damage.js` (`spikeTires`) |
| 28 | Combo Escalator | Works | Combo window `+2.0 s`; each step `+25%` pay, `+0.25` bar | Linear, cap 2 (`+4.0 s`, `+45%` pay) | `src/police/director.js` (`TAKEDOWN_COMBO_TIME`, `takedownBanner`) |
| 29 | Loaded Dice | Works | `+1` Reroll per draft and Run Luck `+0.40` | Linear, cap 2 (`+2` rerolls, `+0.80` Luck) | `src/rogue/run.js` (`RunMods.rerolls`, `luck`) |
| 30 | Chain Lightning EMP `[PLAY]` | Prototype | EMP arcs to 2 nearby cops in `18 m` (`65%` dmg, `2 s` stall) | Cap 2 (4 cops, `24 m`) | `src/weapons/arsenal.js` (`WEAPONS.emp` hit resolver) |
| 31 | Afterburner Surge `[PLAY]` | Prototype | Firing Turbo (`4`) also runs zero-heat, zero-wear Nitrous | Unique (cap 1) | `src/drive.js` (`TURBO_PUSH`), `src/vehicles/nitrous.js` (`stepNitrous`) |
| 32 | Phantom Jam `[PLAY]` | Prototype | Jammer fizzles cop mines/EMP in `28 m`; evade fills `50%` under helis | Unique (cap 1) | `src/weapons/arsenal.js` (`jammer`, `POLICE_WEAPONS`), `src/race/pursuit.js` |
| 33 | Kinetic Capacitor `[PLAY]` | Prototype | Max weapon bars `3` -> `4`; full-bottle n2o overflow feeds charge | Cap 2 (max `5` bars) | `src/weapons/arsenal.js` (`MAX_BARS`), `src/vehicles/nitrous-earn.js` (`charge`) |
| 34 | Air-Strike Counter | Prototype | EMP heli range `+70 m`, blind `+5 s`; first heli blind queues draft | Unique (cap 1) | `src/weapons/arsenal.js` (`heliRange`, `heliBlindTime`), `src/police/hunter.js` |
| 35 | Bounty Gambler `[PLAY]` | Prototype | Hull damage taken `+30%`, but `STREAK` adds `+0.75x`/step & `+0.55` Luck | Unique (cap 1) | `src/vehicles/damage.js` (`crash`), `src/race/bank.js` (`STREAK`) |
| 36 | Breaker Magnet | Prototype | Breakers emit `30 m` free Shockwave & respawn in `120 s` (was `240`) | Unique (cap 1) | `src/world/breakers.js` (`FALL.back`), `src/weapons/arsenal.js` |
| 37 | Redline Overdrive `[PLAY]` | Blackline | Near-limiter n2o (`>=0.88` redline): `0` wear, `+35%` n2o torque (over-rev still blows) | Unique (cap 1) | `src/vehicles/nitrous.js` (`NITROUS.torque`, `limiterDamage`) |
| 38 | Phoenix Chassis `[PLAY]` | Blackline | Once/run: lethal hit triggers free Shockwave, `45%` hull, 4 ok tires, `3 s` grace | Unique (cap 1) | `src/vehicles/damage.js` (`crash`, `total`), `src/weapons/arsenal.js` |
| 39 | Ghost Slipstream `[PLAY]` | Blackline | >200 km/h oncoming/draft: `45%` side-graze deflection + `+0.18` n2o/s & `+0.25` bar/s | Unique (cap 1) | `src/vehicles/nitrous-earn.js`, `src/vehicles/contact.js`, `src/drive.js` |
| 40 | EMP Minefield `[PLAY]` | Blackline | Stun Mines fire `16 m` mini-EMP (`2.2 s` stall, `20` dmg) + `+50%` ram damage vs stunned | Unique (cap 1) | `src/weapons/arsenal.js` (`WEAPONS.mine`), `src/police/units.js` (`DAMAGE.k`) |
| 41 | Blackline Contract `[PLAY]` | Blackline | Every 5th pursuit takedown queues a Works+ draft + `+1` Reroll + `2x` kill bounty | Unique (cap 1) | `src/police/director.js` (takedown count), `src/rogue/run.js` |
| 42 | Zero-Friction Escape `[PLAY]` | Blackline | Entering `evading` jumps bar to `0.35`, disables heli mines in `40 m`; escape adds `+0.35` Luck & full n2o | Unique (cap 1) | `src/race/pursuit.js` (`evade`), `src/weapons/arsenal.js` (`HELI_MINE`) |

### Ten Named Synergy Pairs
1. **Grid Shutdown (`#30` Chain Lightning EMP + `#23` EMP Overcharge):** Multi-target EMP arcs stall entire chasing packs while refunding half to three-quarters of a bar per shot.
2. **Shock-Trap Trail (`#25` Cluster Mines + `#40` EMP Minefield):** Twin V-spread mines detonate with 16 m mini-EMPs, turning fast Interceptors into slow `+50%` ram-damage targets.
3. **Greased Highway (`#22` Oil-Slick Purge + `#16` Slick Tires):** Nitrous lays a continuous oil wake while your own car keeps traction if you loop back over slicks.
4. **Clean Rocket (`#31` Afterburner Surge + `#37` Redline Overdrive):** Hitting Turbo (`4`) fires zero-heat, high-torque redline nitrous automatically without frying the engine.
5. **Brawler Sustain (`#21` Wreck Scavenger + `#24` Blast Shove + `#28` Combo Escalator):** Massive shockwave shoves slam packs into walls for chain kills that heal hull, mend tires, and refill bars.
6. **Wrong-Way Dynamo (`#20` Oncoming Fever + `#39` Ghost Slipstream + `#33` Kinetic Capacitor):** High-speed oncoming runs overfill nitrous straight into a 4-5 bar weapon pool while deflecting side scrapes.
7. **Midnight Ghost (`#18` Dark Bay + `#26` Shadow Ambush + `#32` Phantom Jam):** Jam helicopters, duck into a bay, kill the engine (`G`), recharge full bars/nitrous at 2x cooling, and vanish.
8. **Insured High-Roller (`#35` Bounty Gambler + `#38` Phoenix Chassis):** Take the `+30%` damage risk for massive `BountyBank` streak multipliers and Luck, backed by one lethal-hit safety net.
9. **Demolition Loop (`#17` Breaker Striker + `#36` Breaker Magnet):** Blast through pursuit breakers at 94-98% speed to fire a free 30 m shockwave collapse every 2 minutes.
10. **Apex Snowball (`#41` Blackline Contract + `#29` Loaded Dice):** Every 5th takedown hands out a guaranteed Works+ draft plus rerolls, turning aggressive Heat 7-10 survival into a self-fueling engine.

---

## 6. Heat 6 to 10 (Within the ~30 Police Car Frame Budget)

`ARCHITECTURE.md` measures `WorldChases` column mode at 30 units (~1.4 ms/step CPU) and `src/traffic/render.js` already allocates `max = 34` per police unit kind (`MAX_FLARE_CARS = 60`, `MAX_SHADOWS = 64`). To stay safely within ~30 total police cars on screen, **cap the player pursuit roster at 16 -> 20 units** and make `WorldChases` enforce a shared cap `activePursuitUnits + besideUnits <= 30` (dropping `CHASE.beside` to `0` at Heat 10). Differentiate Heat 6-10 by **tactics, counter-tech, elite skins on existing meshes (0 new draw calls), air pressure, pay, and atmosphere**, not raw swarm spam.

| Heat | Codename | Player Roster | World `beside` | New Units / Tactics / Air / Roadblocks | Pay & Look |
| :- | :--- | :-: | :-: | :--- | :--- |
| **6** | Task Force | 16 | 8 | Only 1 plain cruiser left; black-livery Chargers & Interceptors (`hp` +15%). Chargers actively PIT rear quarters; cop EMP lock `1.8 -> 1.4 s`; 100% spiked Rhino roadblocks with 1-lane gap; carrier drops every `20 s`. | `1.6x` bounty mult; cooler night shift with stronger red/blue bar glare (`stage.js`). |
| **7** | Air Superiority | 17 | 7 | **Armored Rhino** variant (`hp: 340`, shockwave CD `12 s`). Dual-hunter heli rotation (1 stalks while 1 drops 8-mine corridor, always leaving 1 clear lane); carrier performs running expressway Interceptor drops 75 m ahead. | `2.1x` bounty mult; tighter volumetric searchlight shafts & rotor rain/dust wash (`screen-fx.js`). |
| **8** | Counter-Tech | 18 | 5 | Interceptors gain **Counter-Jammer** pulse (blurs minimap & adds `+0.35 s` to player EMP lock within `25 m` unless jammed). Staggered double roadblocks (decoy cruiser block + Rhino spike wall `140 m` later); carrier twin-drops (Charger + Rhino). | `2.8x` bounty mult; brief HUD edge glitch when Counter-Jammer fires; dual-tone yelp siren layer (`siren.js`). |
| **9** | Lockdown | 19 | 3 | Zero plain cruisers (all Fast, Muscle, Heavy, Interceptor). Coordinated box-in pacing (`SWARM_SLOTS` front/side hold speed to set up Rhino shockwaves); open-cover hide bonus `-25%` (underground bays stay full strength). | `3.7x` bounty mult + Heat 9 bonus drop; storm weather bias (`weather.js`) + red-tinted horizon haze. |
| **10** | Redline | 20 | 0 | **Ace Interceptor** squad leader (`top: 360`, `hp: 200`, gold-accent strobe, EMP + turbo burst) + 19 elite units + 3 helis (9-mine hunter passes). Roadblock Chargers peel out to chase as you pass. Escaping pays a **Blackline Draft** + `+1.5x` run cash-out kicker. | `5.0x` bounty mult; crimson rim vignette, deeper contrast grade, pulsing white-core crimson `10 HEAT` badge. |

**How bonuses keep pace `(guess)`:** Enemy effective toughness and tactical pressure roughly `1.7x-2.2x` from Heat 5 to Heat 10, while a player reaching Heat 8-10 after 25-40 minutes holds ~10-14 bonuses (expanded weapon bars, EMP arcs/refunds, wreck healing, shockwave/mine synergies) yielding `2.0x-2.8x` tactical uptime without breaking corner physics via permanent top-speed inflation.

### Proposed Concrete Heat 1-10 Scaling Curves (Paste-Ready Targets)

| Heat | `roster` | `beside` | `ASSIGNED` | `backupInterval` | `evadeFactor` (`pursuit.js`) | Open Cooldown | `CARRIER.every` | `HUNTER` mines / break | Bounty Mult |
| :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| 1 | 3 | 3 | 10 | 1.50 s | 5.0 | 17 s | off | off | 1.0x |
| 2 | 6 | 5 | 20 | 1.28 s | 4.0 | 20 s | off | off | 1.0x |
| 3 | 8 | 7 | 35 | 1.05 s | 3.0 | 23 s | 60 s | 5 / 5.0 s | 1.0x |
| 4 | 11 | 9 | 50 | 0.83 s | 2.0 | 26 s | 45 s | 6 / 3.5 s | 1.0x |
| 5 | 14 | 12 | 60 | 0.60 s | 1.0 | 29 s | 24 s | 7 / 2.5 s | 1.0x |
| 6 | 16 | 8 | 70 | 0.56 s | 0.88 | 30 s | 20 s | 7 / 2.3 s | 1.6x |
| 7 | 17 | 7 | 80 | 0.53 s | 0.78 | 31 s | 18 s | 8 / 2.1 s | 2.1x |
| 8 | 18 | 5 | 95 | 0.50 s | 0.70 | 32 s | 16 s | 8 / 2.0 s | 2.8x |
| 9 | 19 | 3 | 110 | 0.47 s | 0.62 | 33 s | 15 s | 9 / 1.9 s | 3.7x |
| 10 | 20 | 0 | 130 | 0.45 s | 0.55 | 34 s | 14 s | 9 / 1.8 s | 5.0x |

### Exhaustive Audit: Every 5-Entry Heat Table & Heat-5 Clamp in the Codebase
1. `src/police/heat.js` (L26): `HEAT_MAX = 5` -> raise to `10` (also review `HEAT_STEP = 150` so reaching Heat 10 takes ~18-22 min of pursuit `(guess)`, not 25+ min, e.g. faster progression via takedowns/infractions).
2. `src/police/units.js` (L67-75, L121): `roster(heat)` clamp `Math.min(5, ...)` and 5-case `switch` -> extend to 10 cases; `helisFor(heat)` `Math.min(3, ...)` stays capped at 3 helis (budget) while changing role mix (spotter/hunter/carrier) at Heat 6-10.
3. `src/police/director.js` (L55, L76, L87, L196, plus `update`/`begin`/`dispatchResupply`/`stepRoadblock`): `ASSIGNED_BY_HEAT = [0, 10, 20, 35, 50, 60]` needs indices `6..10` (e.g. `70, 80, 95, 110, 130`); `backupInterval` clamp at `5` -> table down to `0.45 s` at 10; `holdingSpeed`/`closingSpeed` binary `heat >= 4` -> smooth capped table (keep `CLOSING_CAP <= 1.38` so cops never rubber-band unfairly); three `Math.min(5, ...)` clamps and `level >= 5` roadblock checks -> extend to 10.
4. `src/race/pursuit.js` (L103, L137, L161, L175): `setHeat()` `clamp(heat, 0, 5)` -> `0..10`. **CRITICAL BUG at L161:** `const rate = EVADE_BASE * (6 - this.heat) * Math.min(HIDE_EVADE, this.hide)` evaluates to `0` at Heat 6 and **negative** at Heat 7-10 (making escape impossible!). Replace `(6 - this.heat)` with a 10-entry positive table keeping Heat 1-5 exact (`[5, 4, 3, 2, 1.0, 0.88, 0.78, 0.70, 0.62, 0.55]`). Also replace linear `COOLDOWN_TIME + COOLDOWN_HEAT * this.heat` (would hit 44 s open at Heat 10) with a capped curve (`34 s` max open) and `BOUNTY_BASE + BOUNTY_HEAT * this.heat` with the Heat 6-10 multiplier table.
5. `src/police/hunter.js` (L40, L44, `minesForHeat`, `breakMinForHeat`, `pickStalkWait`, `stepHunter`): `HUNTER.minesByHeat` `{3:5, 4:6, 5:7}` and `breakMinByHeat` `{3:5, 4:3.5, 5:2.5}` plus `Math.min(5, ...)` clamps -> extend to `6..10` (up to `9` mines, `1.8 s` break min).
6. `src/police/carrier.js` (L36, `DropSchedule.update`): `CARRIER.every` `{3:60, 4:45, 5:24}` and `Math.min(5, ...)` clamp -> extend `6..10` (`20, 18, 16, 15, 14 s`).
7. `src/race/world-chase.js` (L52-55, `chasePace`, `trySpawn`, `step`): `CHASE.units` (5), `CHASE.weights` (5), `CHASE.beside` (5), `clamp(heat, 1, 5)`, and `if (chase.heat < 5)` -> extend to 10 entries with `beside` tapering down to `0` at Heat 10 and total units capped at `30`.
8. `src/ui/pursuit.js` (L16, `layoutPursuit`): JSDoc `heat: 1 | 2 | 3 | 4 | 5` and `Math.min(5, view.heat || 1)` -> extend to `1..10`; add color shift on Heat 6-10 badge.
9. `src/ui/minimap.js` (L470): `const progress = level >= 5 ? 1 : ...` pins the amber heat ring full at Heat 5 -> change `5` to `HEAT_MAX` (`10`) and tint ring amber-to-crimson on Heat 6-10.
10. `src/drive.js`: roadblock unit check `this.police.level >= 5 ? 'police-heavy' : 'police'` and Heat 6-10 unit variant dispatch / HUD passing.
11. `src/weapons/arsenal.js` (L94, L106, L120): `POLICE_WEAPONS` gates at `minHeat: 3, 4, 5` -> add Heat 6-10 cooldown/lock scaling and Heat 8 Counter-Jammer config.
12. `src/traffic/sim.js` & `tools/chasebench.mjs`: `TrafficSim.pursuitSpeed` (`1.1 + 0.05 * h` would hit `1.6x` at Heat 10 -> cap at `1.38x`); verify `SWARM_SLOTS` (23 slots fits 20-unit Heat 10 roster); extend `tools/chasebench.mjs` `HEATS = [3, 5]` to `[3, 5, 6, 8, 10]`. (Note: `src/race/bank.js` `STREAK` also has 5 entries; keep 5 escape steps or add steps 6-7 only if desired.)

---

## 7. The Moment of the Reward (Lowbeam Visual & Audio Feel)

Stay strictly inside Lowbeam's existing look: **NFS Most Wanted 2005 street-ink aesthetic, ~360-line pixel picture (`uPixel` + `body.hud-px` SVG filter), curved visor HUD (`.bow-*`), and only the two loaded typefaces (`Lowbeam Display` / Michroma and `M PLUS 1p` in `src/render/fonts.js`)**.

- **Layout (No Generic Web Boxes):** Three narrow horizontal-rule slips float in the center-lower band inside `#hud` (matching `menus.js` `bannerer` two-rule style and `pursuit.js` boxless ethos): flat dark ink (`rgba(10, 12, 18, 0.88)`), a crisp 2 px top/bottom rarity bar (`#c8d0dc` / `#44d97b` / `#38b6ff` / `#c85cff` / `#ffb43c`), no soft drop shadows so `#hud-px` square pixels snap cleanly. Each slip shows: `[1]` key/pad glyph + rarity tag in `Lowbeam Display`, 2-kanji tier stamp (`試作`, `黒線`) + crisp 1-line numeric effect in `M PLUS 1p`, and a synergy glow dot if it pairs with an owned bonus.
- **Slow Motion & Camera:** On open, `timeScale` eases from `1.0 -> 0.12` over `0.18 s` while `Drive.coast` (`holdRoad`) keeps the car centered on the road; camera FOV narrows slightly (`50 -> 45 deg`, softer than `TakedownShot`'s `41 deg` so traffic ahead stays legible). On pick, the chosen slip stamps upward with a `hud-motion.js` punch, the other two drop out in `0.12 s`, and `timeScale` ramps `0.35 -> 1.0` over `0.45 s`.
- **Light & Post-Pass (`src/render/stage.js`):** Brief `0.25 s` rarity-tinted radial edge glow and `+0.10` exposure pulse on pick (for Blackline, a `0.12 s` warm-gold bloom kick + subtle horizontal scanline flash). Never use full-screen whiteout during a chase.
- **Web Audio Synth (`src/audio/audio.js` & `soundtrack.js`):** Pure synthesized tones (zero sample downloads). On open: `180 ms` low-pass duck on engine and sirens (`1200 Hz`) + crisp mechanical solenoid click (high-passed noise burst `2800 Hz`, `25 ms`). Reroll plays a mechanical ratchet click pitched up `+5%` per consecutive reroll (tactile like Balatro, never a slot-machine jingle).

| Rarity | Audio Signature (`src/audio/audio.js`) | Visual Accent (`stage.js` + `#hud-px`) |
| :--- | :--- | :--- |
| **Street** | Solenoid click + muted power fifth (`220 / 330 Hz`, triangle, `140 ms`) | Crisp `#c8d0dc` 2 px top/bottom rules, no bloom kick |
| **Tuned** | Rising fifth (`262 -> 392 Hz`, filtered saw + triangle, `200 ms`) | `#44d97b` rules + `0.15 s` edge sheen |
| **Works** | Tight 3-note arpeggio (`294 -> 440 -> 587 Hz`) + `65 Hz` sub thump (`260 ms`) | `#38b6ff` rules + `0.20 s` cool rim glow & `hud-motion` punch |
| **Prototype** | 4-note ascending synth sweep (`330 -> 494 -> 659 -> 988 Hz`) + high-pass shimmer (`360 ms`) | `#c85cff` rules + `0.25 s` violet vignette pulse & `+0.08` exposure |
| **Blackline** | `110 ms` breath silence -> `52 Hz` sub drop + 5-note gold chord (`294/440/587/740/880 Hz`) + turbo flutter (`520 ms`) | `#ffb43c` double rule + `0.12 s` warm-gold bloom kick & scanline tick |

```text
  ===================== BONUS DROP  //  HEAT 6  =====================
  [1] WORKS     ワークス    |  [2] PROTOTYPE  試作 *   |  [3] STREET  一般
  EMP OVERCHARGE            |  CHAIN LIGHTNING EMP     |  COLD BOTTLE
  EMP hit: +0.5 bar, +25dmg |  EMP arcs 2 cops (18m)   |  N2O heat -18%
  -------------------------------------------------------------------
         [R / Y] REROLL (1)    * SYNERGY    [BKSP / B] SKIP (+¥5k, +0.10 LUCK)
```

---

## 8. Risks, Failure Modes, and Automated Balance Testing

### What Could Ruin It
1. **Unkillable Snowball vs Heat 10 Brick Wall:** Additive defensive stacking makes the player immune to damage, OR Heat 8-10 rubber-banding/evade math makes escape mathematically impossible (`pursuit.js` L161 bug). *Guard:* hyperbolic caps on all defense/sight reductions, hard speed cap `<= 1.38x` on police catch-up, and positive evade floor at Heat 10.
2. **Dead-Build / Synergy Trap:** Player picks 6 unrelated Street cards and hits a wall at Heat 7. *Guard:* every bonus stands on its own without requiring a combo; rerolls + Skip (+Luck) + synergy tag highlights prevent blind picks.
3. **Mid-Corner Disruption:** Auto-popping a modal on a Touge hairpin or mid-roadblock kills the player. *Guard:* never auto-open during an active pursuit; queue the badge and require manual trigger (`U` / `LB+RB`) or escape.
4. **Frame-Rate Drop Past 30 Police Cars:** Heat 6-10 + ambient `WorldChases` + 3 helis + mines could blow past the CPU/GPU budget on mid-tier hardware. *Guard:* enforce `pursuitUnits + worldChaseUnits <= 30`, keep 3 helis max, reuse existing meshes/instanced pools with palette tinting.
5. **Garage Upgrades Feeling Obsolete:** If run bonuses dwarf permanent parts, earning yen loses purpose. *Guard:* permanent `upgrades.js` stay the reliable floor (always active from second 0 of every run, including Heat 0-3 and races); run bonuses multiply off `spec.tune` rather than replacing it.
6. **Gambling Feel Creep:** Adding yen-paid rerolls or reel animations would break the non-gambling promise. *Guard:* keep rerolls strictly skill-earned (`1` free/run + bonuses + milestones) and stamp all 3 cards simultaneously.

### Headless Balance Test Script (`tools/roguelikebench.mjs`)
Modeled directly on `tools/chasebench.mjs` and `tools/sim.mjs` (pure Node, deterministic `makeRng`, zero browser needed):
1. **Monte Carlo Rarity & Pity Harness:** Simulate `10,000` 1-hour runs (22 drafts/run) at `G = 0`, `G = 1.0`, `G = 2.5`; assert observed tier shares match Section 4 within `+-0.5%`, max Blackline drought `<= 20` drafts, max Prototype+ drought `<= 10`, and zero duplicate/capped rolls.
2. **Stacking & Invariant Fuzz:** Apply random 15-bonus builds to `RunMods` and verify: `CARS` base specs & `upgrades.js` are never mutated; effective incoming damage reduction never exceeds `65%`; weapon cooldowns stay `>= 0.15 s`; evade rate at Heat 10 stays strictly `> 0`.
3. **Heat 6-10 Chase Simulation:** Extend `tools/chasebench.mjs` with `HEATS = [3, 5, 6, 8, 10]`, measuring: max simultaneous active police units (`<= 30`), mean/p95 step ms (`<= 4.0 ms`), escape feasibility time at Heat 10, and survival rate with 0 bonuses vs a typical 10-bonus build.

---

## 9. Small-Step Build Order & Owner Decisions

### Incremental Build Order (Each Step Ships & Tests Clean)
1. **Step 1 (Playable Vertical Slice):** Add pure `src/rogue/run.js` (`RunMods`, 12 starter bonuses spanning all 5 rarities, Luck/pity roller) + wire 3-card `Drive.coast` slow-mo draft on Pursuit Escape and Heat-Up (`1/2/3`, `R`, `Backspace` + gamepad) + reset on hideout cash-out / bust. *Playable on its own on existing Heat 1-5.*
2. **Step 2 (Full 42-Bonus Pool & Synergy Hooks):** Expand to all 42 bonuses, hook remaining modules (`oil.js`, `breakers.js`, `job.js`, `bank.js`, `thermal.js`, `contact.js`), add Skip (+yen/+Luck), synergy highlight dots, and pause-screen build/odds/pity readout.
3. **Step 3 (Juice & Audio/Visual Polish):** Add rarity-scaled Web Audio synth stingers (`audio.js`), `stage.js` rim glow/bloom kick, `hud-motion.js` punch, and `#hud-px` crisp styling.
4. **Step 4 (Heat 6-10 Core & Bug Fix):** Fix `pursuit.js` L161 evade formula, raise `HEAT_MAX` to 10, extend all 12 audited tables/clamps (`units.js`, `director.js`, `hunter.js`, `carrier.js`, `world-chase.js`, `minimap.js`, `ui/pursuit.js`, `traffic/sim.js`), enforce the 30-unit combined cap.
5. **Step 5 (Heat 6-10 Distinct Identity & Tuning):** Add Armored Rhino, Ace Interceptor, Counter-Jammer pulse, dual-hunter cadence, staggered roadblocks, storm/crimson atmosphere shifts, and run `tools/roguelikebench.mjs` + extended `tools/chasebench.mjs` to lock balance numbers.

### Questions Only the Owner Can Answer (With Recommendations)
1. **Should banking at a hideout ALWAYS end the run (resetting run bonuses) or offer two choices ("Bank & End Run" vs "Repair Only & Keep Driving")?**
   *Recommendation:* Hideouts cash out `atRisk` + Build Bonus and end the run (resetting `RunMods` and Heat), while Garages/Gas Stations let you repair/refuel mid-run without resetting bonuses. That keeps the push-your-luck cash-out choice crystal clear.
2. **Do you want Heat 6-10 available from the first outing, or unlocked after surviving one Heat 5 escape?**
   *Recommendation:* Available immediately in any outing (no meta-lockout), with a dramatic banner shift at Heat 6 ("TASK FORCE DEPLOYED") so veteran players can push straight to 10 on day one.
3. **Should bonus drafts pause the pursuit timer and weapon recharge completely, or let `0.12x` slow-mo tick gently while pausing only the bust bar?**
   *Recommendation:* Run `0.12x` slow-mo under `Drive.coast` with the bust bar frozen, because slight motion keeps the 200 km/h fantasy alive while remaining 100% safe.
4. **How rare should Blackline (Tier 5) feel: roughly 1-2 per hour (current math) or rarer (~1 every 2 hours)?**
   *Recommendation:* Keep `~1.5-2.0` per hour at base Luck (rising to `~3-4/hr` on Luck builds) with the 20-draft hard pity; browser play sessions are often 20-45 minutes `(guess)`, so players should experience at least one wild Blackline spike in a single sitting.
5. **Should street races, duels, and courier jobs earn drafts too, or only police pursuits?**
   *Recommendation:* Include 1st-place races, duel wins, and clean (>=75% cargo) courier jobs at 1 draft each so players can warm up a starter build before picking a fight with Heat 6-10 cops.

## Jc's additions of 2026-12-25 (for the roguelike, not to be started yet)

- **The car keeps its condition.** Leaving through the main menu gives a whole car and a full tank for free today. That stays until the
  roguelike; then hull, tires, engine, fuel and nitrous are saved with the run, and a car comes back as it was left.
- **Unlocks with a currency of their own.** A second, rarer currency beside the yen buys things that stay from run to run: which bonuses can
  turn up, slots, cars, liveries. Proposal: it is earned in play only (first escape at a new heat, a blackline, a run banked at heat 5 or
  more), it survives a bust, and the five cars' numbers stay as they are. Open for Jc: its name, what it buys first, and whether it is ever
  sold for real money (only a question once there is a mobile version).
