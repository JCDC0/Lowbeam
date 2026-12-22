# P2-1: Weapons, the rules (Claude's design; an agy lane builds it)

Phase 2 of the overhaul: gadgets in the line of Need for Speed Rivals, not guns. This brief is the pure
rules: `src/weapons/arsenal.js` and `tests/arsenal.test.mjs`. The effects, the HUD and the wiring into the
Drive are P2-2 and P2-3.

## The player's side

Two slots, one weapon in each, chosen in the garage. The start is EMP and SHOCKWAVE. Every weapon runs on the
same charge, which the driving earns (`charge` from `nitrous-earn.js`): 1.0 of charge is one bar, the player
holds up to 3 bars and starts a drive with 1.

| Weapon | Cost | Use |
|---|---|---|
| EMP | 1 bar | Locks on to one unit ahead, then kills its electrics |
| SHOCKWAVE | 1 bar | Throws everything near the car away from it, at once |
| STUN MINE | 0.5 bar | Drops one mine behind the car |

- **EMP.** Pressing starts the lock on the nearest unit within 90 m and 18 degrees of the car's heading, with a
  clear line. It takes 0.9 s, and a target may leave the cone for 0.35 s without breaking it. Locked: it
  fires by itself and pays. No target or a broken lock: nothing is paid, and the slot rests 0.6 s. The hit
  unit coasts for 3.5 s: no throttle, no brake, half its steering, lights and siren dead, 30 hit points
  lost. A helicopter is a target at heat 3 and up within 120 m: it loses the player for 6 s.
- **SHOCKWAVE.** Radius 22 m, at once. A car within it gets a push straight away from the player of
  14 m/s at the bumper falling in a straight line to 4 m/s at the edge, times (1500 / its mass) held
  between 0.5 and 1.4, a spin of up to 2.5 rad/s to the side it already leans, and 45 hit points lost at the
  bumper falling to 10. Civilians get 40 % of the push and no damage. Rest 1.5 s.
- **STUN MINE.** Lies 4 m behind the car, armed after 0.6 s, for 25 s, at most 4 at a time (a fifth removes
  the first). Goes off when a unit or a racer comes within 2.6 m: that car spins at 4 rad/s, keeps 35 % of its
  speed and loses 35 hit points; others within 6 m lose 15. The player's own mines do not see the player
  or civilians. Rest 0.4 s.

## The police's side

| Heat | They use | Rules |
|---|---|---|
| 3 | EMP, from unmarked units | one lock at a time in the whole chase, 14 s apart |
| 4 | the same, and stun mines from units in the front slots | mines at least 9 s apart, two lying at most |
| 5 | the same, and SHOCKWAVE from Rhinos | from a side or bumper slot, 16 s apart |

- A police EMP lock takes 1.8 s, from behind, within 60 m and 14 degrees, with a clear line. The player is
  told from its first moment (`threat: { kind: 'emp', progress, from }`). It breaks when the player leaves the
  cone or the line for 0.3 s, or fires a SHOCKWAVE. A hit: 1.6 s with 40 % throttle, gauges and HUD
  flickering, no nitrous, no weapons. Steering and brakes always work.
- A police mine is seen (a blinking light, `mines` in the view) and takes 50 % of the player's speed with a
  small twist of 0.6 rad/s. Never placed closer than 45 m ahead of the player, or 1.2 s of driving.
- A Rhino's shockwave shows 0.7 s of charging light first, radius 12 m, a push of 6 m/s.
- After any police weapon has hit, none of them may start for 5 s. None in the first 10 s of a pursuit, in
  cooldown or in a rally.

## The module

```js
export const WEAPONS   // the player's three, every number above
export const POLICE_WEAPONS
export class Arsenal {
  constructor({ slots = ['emp', 'shockwave'], rand = Math.random } = {})
  reset()                       // a new drive: 1 bar, no mines, nothing resting
  setSlots(a, b)                // two different ids
  earn(charge)                  // from NitrousEarn, capped at 3 bars
  step(dt, scene)               // returns { effects, view }
}
```

`scene`: `{ player: { x, z, yaw, vx, vz, speed }, fire: [bool, bool], cars: [{ id, x, z, vx, vz, yaw, mass,
unit, racer, kind, slot, clear }], helis: [{ id, x, z, clear }], heat, chase, chaseTime, rally }`. `fire` is
true on the step a slot's key goes down. `slot` is the unit's swarm slot (`bumper`, `door`, `front`, `row`)
or null. `clear` is a clear line to the player.

`effects`, each applied by the Drive on that step: `{ type: 'stall', id, time }`, `{ type: 'push', id, dvx,
dvz, spin, damage }`, `{ type: 'slow', id, keep, spin, damage }`, `{ type: 'damage', id, damage }`,
`{ type: 'heliBlind', id, time }`, `{ type: 'playerStall', time }`, `{ type: 'playerPush', dvx, dvz }`,
`{ type: 'playerSlow', keep, spin }`, and for the eye and ear `{ type: 'fx', kind, x, z, by }`.

`view`: `{ bars, slots: [{ id, ready, rest, lock: { id, progress } | null }], threat, mines: [{ x, z, armed,
by }], stalled }`.

No clock, no three.js, no DOM; the same steps with the same `rand` give the same result.

## Tests

Each number above on its own: the cost, the rest, the lock's cone, range, time, grace and clear line, the auto
fire, nothing paid without a target; the push by distance and by mass, civilians; mine arming, life, count,
trigger and splash; charge capped at 3; the two slots fire apart. The police: who, when, how far apart, the 5
s of peace, the first 10 s, cooldown, rally; the threat shown from its first step; the shockwave breaking a
lock; no mine nearer than 45 m or 1.2 s; the player's steering never touched by a stall. The same result with
steps of 1/30 and 1/120 to within one step of time.
