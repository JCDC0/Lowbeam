# P30-1: Jc's playtest of 0.64 (2026-12-26): cases, prestige, turbo, cockpit

What Jc said after playing, and how it is built. This wins over P29-1 where the two differ.

| # | Jc | Built as |
|---|---|---|
| 1 | Boxes favor items; runs with high nitrous and defense and not one weapon | An unarmed player always gets a weapon. While a slot is empty about four in ten boxes hold one, and never more than two items come in a row. With five weapons one box in six |
| 2 | Some upgrades make no sense without the weapon they boost | An item names what it `needs`; it is in no box until the player has it |
| 3 | Banking clears heat and weapons: undo it, bank, then drive on or save and quit | The bank pays out and changes nothing else: weapons, items and heat stay. Holding the key in a hideout saves and quits to the menu. A run ends with a bust, or by leaving a pursuit |
| 4 | A prestige system to invest winnings in better cars; no blacklist, just fierce police and races | A car whose five garage parts are full can be raised in PRESTIGE, rank 1 to 10, for yen. Each rank betters all five for good. Nothing is reset. Yen still buys no boxes and no luck |
| 5 | Nitrous works on an empty bottle at speed | A bottle that ran dry gives nothing until 15 % is back |
| 6 | The turbo makes hardly a sound and only pushes | The three acts below |
| 7 | The turbo may be a short strong burst or a long one | Two weapons: TURBO SHOT and TURBO LONG |
| 8 | The wheel becomes a briefcase opening as in CS:GO | A case opens and a row of cards runs past a marker, slows down and stops |
| 9 | Better box models, close to ULTRAKILL, never blocky or cube-like, and so for all models to come | Five new models; the rule is in ARCHITECTURE.md, Conventions |
| 10 | The cockpit camera a little back, to see the top and half of the wheel | Upper half of the wheel in the picture, in every car |

## The turbo, in three acts

1. **Wind-up** (`charge`). The model for the ear is the turbo of Hot Pursuit (2010) and Rivals: a turbine that spools up, air drawn in, in a large room (reverb). At levels 1 and 2 it sounds and looks broken: the engine coughs, thick dark smoke and oil come out of the exhaust, the car all but loses power. The player should think they were sold scrap. From level 3 on it is clean.
2. **Burst** (`burst`). A bang of air, the engine roars, long hot flames (white to orange) stand out of the exhaust, the view stretches. SHOT is short and brutal, LONG milder and long.
3. **Cut** (`tired`). It ends suddenly: the flames go out, the turbine whines down, the engine is weak for a while.

## Shapes: "close to ULTRAKILL, never blocky"

Heavy industrial machines with a silhouette one knows at once: chamfered and tapered bodies, six or eight sides or round where a cube would be the easy way, ribs, clamps, pipes, vents, worn dark metal, and a strong light from within in one color. Few triangles are fine, a box with smaller boxes on it is not. Our own designs, no copies of that game's models.
