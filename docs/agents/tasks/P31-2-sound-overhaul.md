# P31-2: The sounds nobody has touched yet (Claude's design; an agy lane builds it, next round)

Jc, 2026-12-26: "revamp sounds that we havent covered, like the random buzzing of firelights, and to also improve sound explosions by adding more variety. Explosion
sound effects must also match relative to distance, if its far and not in sight its muffled and a bit quiet than the current loud sound regardless of where it is. Add
also better sounds to the current weapons and items, with turbo also kept in mind."

House rules, from Jc's earlier words: no bare sine, square or triangle for a noise ("sounds like a drum beat", "like tin cans"). Shaped noise and noise through narrow
resonances, written sample by sample in a pure module with a seed, as `damage-samples.js`, `contact-samples.js` and `turbo-samples.js` do. The turbo (`turbo-sounds.js`) is the measure of quality.

1. **The buzzing.** In `audio.js`, `amb.town` is a 100 Hz saw and a 120 Hz square ("neon"), `amb.pad` two sines, all the time and everywhere in a town. Out with all
   four. In their place: a town bed of soft filtered noise (far traffic, air), and a lamp's hum only within 14 m of a shop sign or a vending machine: noise through resonances at 100, 200 and
   300 Hz (Q 30), 20 dB under the engine at idle, that crackles now and then (every 3 to 9 s, 60 ms). The crickets' four sines become noise through resonances at the same pitches.
2. **Explosions.** Six in place of what is there, by size and by kind: `car` (three), `tank` (fuel, a second whoomp 0.18 s later), `small` (mine, engine), `heavy` (truck, breaker). Each with its own body,
   fireball roll and tail; never the same twice in a row, rate 0.92 to 1.08.
3. **How far and whether seen.** One rule in a pure `src/audio/hearing.js`: `heardAt(d, seen, size)` gives `{ gain, tone, late, room }`.
   Gain: 1 to 8 m, then `(8 / d)^1.15`, out at 700 m. Tone: 16 kHz at 0 m, 6 kHz at 60, 1.6 kHz at 200, 500 Hz at 500. Not seen (a building, a hill or a deck between, asked of `clearLine` and the terrain once
   when it goes off): gain times 0.45, tone times 0.3, `room` 0.5. `late`: `d / 343` s. `room` grows from 0.1 near to 0.6 far (the turbo's convolver, shared). Used by explosions, crashes, sirens' windows and
   shots of others. The player's own are always near.
4. **Weapons.** Each with a wind-up, a hit and a tail where it has them: EMP (a rising crackle while it locks, a tearing discharge, then the target's electrics dying: relays, a sagging whine),
   shockwave (air pulled in for 0.2 s, a pressure slam, windows rattle after it), mine (a magnet clunk, its arming tick, a blast of `small`), CHAIN ARC (the EMP's
   discharge again and again, each jump farther to the side it is on), RADIO BURST (static that opens like a door), GHOST SIGNAL (a radio voice with no words, backwards), SCRAP STORM (panels torn and thrown), OIL TRAIL (a gulping pour),
   HEAT DUMP (a valve that shrieks, then steam), JAMMER (a wash of noise that beats). What the police and racers fire sounds from where they are.
5. **Items and cases.** The lid of a case (two latches, a hiss), the ticks of the row (a small ratchet, lower for higher rarities), five stops by rarity without triangle waves, take, leave. SHIELD, PHOENIX, TIRE CREW, SPIKE
   DEFLECTOR and FIELD WELDER get a short sound each when they work.
6. **Loudness.** Measure as the turbo was: the discharge of an EMP 6 dB under the burst of a turbo, a car's explosion at 10 m as loud as now, at 100 m 14 dB less, at 300 m a dull thud.

## The numbers

`N(f, q)` is white noise through a resonance at `f` Hz with that `q`; `LP`, `HP` a filter; `A/D` attack and decay to a third in ms; `a > b` slides. Levels in dB against the peak of the
turbo's burst. Pitches wander by 1 to 2 % at 7 to 13 Hz, or they ring like tin. `k` is the seed's spread: every length times 0.9 to 1.1, every pitch times 0.95 to 1.05.

| Sound | Built of | Length | Level |
|---|---|---|---|
| `car` blast 1 | crack HP 1800, A 0.3 D 14; body LP 4200 > 300, D 190; roll LP 700 with swells every 40 to 120 ms, D 900; dirt from 0.45 s | 3.4 s | -1 |
| `car` blast 2 | two cracks 38 ms apart; body LP 2600 > 220, D 260; glass HP 5200 grains, 90 a second, falling for 0.9 s | 3.0 s | -1 |
| `car` blast 3 | body first (A 9 ms), the crack 25 ms after it; long roll LP 480, D 1300; metal N(610, 9), N(940, 8), N(1510, 10) at -16 | 4.0 s | -1 |
| `tank` | as blast 1 at 0.85 of its pitch, then at 0.18 s a whoomp LP 240, A 60 D 420, and flames LP 1100 beating at 11 Hz for 1.6 s | 4.6 s | 0 |
| `small` | crack HP 2600, D 9; body LP 5200 > 700, D 70; grit HP 3000 for 0.4 s | 0.9 s | -6 |
| `heavy` | body LP 1500 > 110, A 5 D 480; three later thuds LP 160 at 0.3, 0.55 and 0.95 s; steel N(290, 7), N(455, 8), N(720, 9), D 700 | 5.2 s | 0 |
| EMP, locking | crackle: grains of HP 2400, 6 a second > 60 a second over the lock, each 3 ms | the lock | -20 > -12 |
| EMP, discharge | tear HP 1500 > 6500 in 60 ms chopped at 140 Hz; slap LP 900, D 40; N(2100, 5) > N(500, 5) in 260 ms | 0.5 s | -6 |
| EMP, target | four relays (HP 3000, 2 ms) in 0.4 s; whine N(1400, 24) > N(180, 24) in 900 ms | 1.0 s | -13 |
| Shockwave | draw: HP 700 rising for 0.2 s, cut 15 ms before the slam; slam LP 320, A 2 D 210, and LP 90, D 420; rattle N(1900, 6), N(2700, 6), 24 hits a second, 0.5 s | 1.3 s | -3 |
| Mine | clunk N(420, 6), N(1150, 7), D 45; arming: three HP 3400 ticks, 0.16 s apart; then `small` | - | -14, -20, -6 |
| CHAIN ARC, each jump | the EMP's discharge at 1.0, 1.08, 1.16 and so on of its pitch, 80 ms apart, panned to its car, 2 dB less each | 0.3 s | -8 |
| RADIO BURST | static HP 900 opening LP 600 > 9000 in 90 ms, gated by a random square of 20 to 50 Hz, closing in 0.5 s; slap LP 500 | 0.8 s | -7 |
| GHOST SIGNAL | noise through three vowels backwards, N(700, 9), N(1100, 10), N(2500, 11) > N(300, 9), N(2200, 10), N(3000, 11), swelling and cut; radio BP 400 to 3400 | 1.1 s | -13 |
| SCRAP STORM | tear HP 1200 with 30 to 90 Hz roughness, 0.2 s; five panels N(340..900, 7), D 130, 45 ms apart; air LP 1800, 0.4 s | 0.9 s | -6 |
| OIL TRAIL | gulps N(240 > 420, 5), A 15 D 60, seven a second; pour LP 900 under it | while it pours | -15 |
| HEAT DUMP | valve N(3100, 14), N(4650, 12) for 0.25 s; steam HP 1600 > 700, D 900; thump LP 140 | 1.6 s | -5 |
| JAMMER | HP 500 noise in two copies that beat at 3 and 4.3 Hz, left against right | while it runs | -19 |
| Case: lid | two latches N(1700, 8), N(2600, 9), D 18, 90 ms apart; hiss HP 2500, D 160 | 0.35 s | -14 |
| Case: a card | N(f, 7), D 9; `f` 2300, 2050, 1800, 1550, 1300 by rarity | 20 ms | -22 |
| Case: it stops | slam LP 260, D 90, and a plate N(f, 18), N(1.5 f, 18), N(2.02 f, 20), D 250, 420, 650, 1000, 1700 by rarity; `f` 520, 440, 370, 310, 260; the two rarest go through the room | - | -12 to -5 |
| Take, leave | a bolt shot home N(900, 7), N(380, 6), 55 ms apart; a lid dropped LP 400, D 60 | 0.2 s | -15 |
| SHIELD | glass bell of noise N(1250, 26), N(1900, 24), N(2950, 22), D 480, with the hit LP 300 under it | 0.8 s | -9 |
| PHOENIX | the `tank` backwards for 0.5 s, then `car` blast 3 | 4.5 s | -2 |
| TIRE CREW | compressor: LP 1300 chopped at 26 Hz rising to 34 while it fills, 0.7 s, then a cap N(1500, 8) | 0.8 s | -15 |
| SPIKE DEFLECTOR | three steel glances N(1650, 12), N(2480, 12), 30 ms apart | 0.3 s | -12 |
| FIELD WELDER | arc: HP 2000 chopped at 100 Hz with dropouts, 0.4 s, when it begins and every 5 s | 0.4 s | -21 |

All samples come from one new pure module `src/audio/weapon-samples.js` (and `damage-samples.js` for the blasts), are made in the browser's idle time after the first key press, a few
milliseconds at a time, and are played by `src/audio/weapon-sounds.js`, which uses the turbo's room. `tools/render-weapons.mjs` writes them all as WAVs, `tests/weapon-sounds.test.mjs` holds lengths, levels
(1 dB), no direct current, no `NaN`, and that no two blasts of a kind are alike. Files: those, `audio.js`, `damage-samples.js`, `damage-sounds.js`, `contact-sounds.js` (distance only), `hearing.js` with `tests/hearing.test.mjs`,
and in `src/drive.js` only the calls to `audio`.
