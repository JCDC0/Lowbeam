# P27-1: Damage where the car was hit (planned by Claude, 2026-12-25, for 0.57.0)

Jc, 2026-12-25: a crushed car's tail lamps and exhaust move, but their red light and the flames stay where they were; they should match. And under 50 % damage
only the part that was hit should bend (the front from a frontal hit, the back when rear ended), not the whole car.

## Why it is wrong today

- The body bends on the graphics card only (`CRUSH` in `render/psx.js`). The lens and the pipe are part of the body and go along. What is placed by the game does not
  know of it: the glow of the tail lamps (`CarModel.lamps`, `traffic/render.js`), the light trails (`Car.update`, the racers'), the brake, head and indicator flares,
  the headlight beams (`headSpots`), the police light bars, and the exhaust's flames, nitrous jets and smoke (`ExhaustFx._syncTips`).
- A car has four dents: front, rear, one side, roof (`dentBy` in `vehicles/damage.js`). A hit is known by its change of speed alone, so a blow on one corner pushes in
  the whole front. The roof comes down with every hit over 14 m/s, wherever it fell, and every vertex wobbles by the largest dent (`all`). That is why a car looks flattened all over.
- The traffic bends twice as easily as the player's car (22 against 44 m/s for a whole panel).

## What it should do

1. **Zones.** Front left, front right, rear left, rear right, left door side, right door side, roof: seven numbers, 0 to 1. A hit goes to the zone its contact point lies in and
   fades into its neighbors; a blow in the middle of the front takes both front corners. Without a contact point the direction of the push decides, as now.
2. **Damage as a whole** (0 to 1): for the player `1 - hull`, for the traffic the sum of what it has taken, for the police what is gone of their hit points.
   Below 0.5 only the zones that were hit are bent: no roof, no wobble elsewhere, and a zone that was never hit stays as it left the factory. From 0.5 up
   the roof and the neighbors come in step by step, and a wreck (`total`, `breakUp`) is crushed all over as today.
3. **The roof** bends below 0.5 only when it was the roof that was hit (a car that lay on it).
4. **Everything that sits on the body follows it.** One pure function `crushPoint(p, half, zones, out)` in `vehicles/crush.js` with the same numbers as the shader, both built from
   one set of constants. The glows, trails, beams, light bars, flames, jets and smoke ask it for their place each time the damage changes, not each frame.
   A flame also leaves in the direction the bent pipe points.

## Built in this order

1. `vehicles/crush.js` (pure): constants, `crushPoint`, the GLSL made from the same constants. Test: 500 points of a body, many zone sets, the function against the formula of the shader.
2. `damage.js`, `break-up.js`: zones, contact points (`Colliders.resolve` and `contact.js` know them), the 0.5 rule. Every place that reads `dent` (saves, garage repair, tow, `giveBack`).
3. `psx.js`: `aDent` becomes two attributes in the traffic (one more instanced vec4 a car), two uniforms for the player's.
4. Lamps, trails, beams, bars, flames.
5. Look: one car hit in front, behind, on each corner and side at 10, 25 and 50 % damage, then a wreck; lamps on at night, brake, nitrous. All eight player cars and the police.
6. Frame time before and after, in traffic.

## Not in it

A smashed lamp that goes dark, wheels that stand askew, a bent car that steers badly. Ask Jc before adding any of them.
