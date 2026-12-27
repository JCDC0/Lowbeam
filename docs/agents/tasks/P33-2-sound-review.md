# P33-2: What the review found in the sound of 0.68.0

Nine findings, all confirmed by a second reader. One lane, one branch. Every number here is the design; do not redesign.
Files: `src/audio/{audio,tunes,turbo-sounds,damage-sounds,damage-samples,tune-samples,weapon-sounds}.js`, `src/traffic/{blasts,damage-fx}.js`, `tools/mix.html`, their tests.

1. **Room that pumps** (`makeRoom` in `audio.js`). `was = Infinity` makes the first ramp fast (12 ms) even when the bed has to rise, so a small request right after a deep one cuts its recovery off.
   Keep the last level asked for on the instance (1 at the start). A target below it uses 0.012, one above it 0.12, one equal to it needs no new ramp unless a scheduled one was cancelled: then use 0.12.
   Test with a stub param: 10 dB for 0.55 s, then 2 dB at 0.56 s ramps with 0.12.
2. **Two owners of one gain.** `Tunes.play` and `TurboSounds.play` both cancel and write `bus.musicDuck.gain` and `bus.engineIn.gain`. Give the tunes two gains of their own, `bus.musicTune` in series with `musicDuck` and `bus.engineTune` in series with `engineIn`; the turbo keeps the old ones.
   Test: a tune, then the turbo's end, on the same stubs: the tune's two gains still hold their ducked level.
3. **A pause during a tune.** `Tunes.stop(t)`: fades the voice in 0.05 s, brings both of its gains back to 1 (0.1 s constant), and ends the room it asked for. Call it from `setMode` when the new mode has `fx` 0. A tune that is already over does nothing. Test it.
4. **The double explosion is heard before it is seen.** In the body `double` the big blast comes 0.35 s after the first pop, whatever the pitch the take is played at (the picture's second stage is at 0.35 s, `RECIPES.double`): divide the gap in the sample by nothing, play the pop and the big blast as two scheduled parts. Test the time between them at the lowest and the highest rate.
5. **Never the last two again.** `planBlast` and `lastShape` in `damage-fx.js` avoid only the last shape. Keep the last two and avoid both. Test the whole chain over 40 blasts with a seeded random: shape, `SHAPE_BODY`, body played; no body comes twice within three, and the shapes map to different bodies.
6. **The page stops while a tune is made** (`tune-samples.js`). The last loops (tanh and fade, scaling, tape stop, door mix) run over a whole channel between two yields, 10 to 30 ms. Yield every `PIECE` samples there as the other loops do. Test that no more than `PIECE` samples are worked on between two yields.
7. **Louder than it need be in quiet** (`MIX` in `weapon-sounds.js`). `play()` adds the whole boost always, which is meant for a pursuit. Scale it: all of it in a pursuit, a third of it otherwise (the audio system knows its mood; pass it as one number, `loud` 0 or 1). The rally's `beepCount` and `beepGo` get a third too.
   The parity test measures what `play()` really puts out, boost included, with a stub graph.
8. **`tools/mix.html`** prints ok against lower limits than the design. Use 9 dB for every weapon, 8 for every item, 1.5 for a hidden blast. Keep the lower ones for the ghost, the dropped mine (6) and the welder (4) and say beside them why: they are quiet on purpose. Add rows for `tesla`, `phoenix`, `won`, `busted` and `threatTick`.
