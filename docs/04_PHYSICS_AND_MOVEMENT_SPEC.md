# 04. Physics and Movement Spec

All values live in `src/core/Config.ts` and are hot-tunable from the dev panel. Units: meters, seconds. Sim runs at fixed DT = 1/60. **Config values are read at level start (and by the tuning panel); changing them mid-run invalidates ghosts (flag the level as "tuned").**

## 1. Tunable constants
| Key | Default | Min | Max | Unit | Notes |
|-----|---------|-----|-----|------|-------|
| tickRate | 60 | fixed | fixed | Hz | never changes |
| gravity | 25 | 10 | 50 | m/s2 | |
| runSpeed | 9 | 5 | 14 | m/s | target ground speed |
| sprintMax | 14 | 9 | 20 | m/s | momentum cap on ground from chains |
| speedCap | 40 | 20 | 60 | m/s | hard clamp, all states |
| groundAccel | 70 | 30 | 150 | m/s2 | |
| groundFriction | 12 | 4 | 30 | 1/s | applied when no input |
| airAccel | 18 | 5 | 40 | m/s2 | air control; never reduces speed above run speed along motion |
| jumpHeight | 2.2 | 1 | 4 | m | v0 = sqrt(2 g h) = 10.49 |
| coyoteTime | 0.100 | 0 | 0.2 | s | |
| jumpBuffer | 0.120 | 0 | 0.2 | s | |
| capsuleRadius | 0.35 | | | m | |
| standHeight / slideHeight | 1.8 / 1.0 | | | m | eye 1.6 / 0.8 |
| stepHeight | 0.4 | 0.2 | 0.6 | m | |
| slopeLimit | 50 | 30 | 70 | deg | |
| slideMax | 1.2 | 0.5 | 2 | s | |
| slideMinSpeed | 6 | 3 | 9 | m/s | to start |
| slideFriction | 2.5 | 0 | 8 | 1/s | |
| slideBoost | 1.1 | 1 | 1.3 | x | on start, once |
| wallRunMax | 4.0 | 1 | 5 | s | |
| wallRunGravityScale | 0.04 | 0 | 0.5 | x | gentle wall glide |
| wallRunMinSpeed | 4.5 | 3 | 9 | m/s | to attach |
| wallRunSpeed | 13 | 8 | 18 | m/s | along wall, held |
| wallRunStick | 6 | 2 | 12 | m/s | push into wall |
| wallJumpAngle | 45 | 30 | 60 | deg | away from wall |
| wallJumpSpeed | 12 | 8 | 15 | m/s | |
| wallRunReattachLock | 0.25 | 0 | 1 | s | same wall |
| dashDistance | 8 | 4 | 14 | m | |
| dashTime | 0.18 | 0.1 | 0.3 | s | speed = 44.4 m/s during dash |
| dashCooldown | 1.5 | 0.5 | 4 | s | |
| dashAirCharges | 1 | 1 | 3 | | recharge on land or wall contact |
| dashExitSpeed | 0.6 | 0.3 | 1 | x of pre-dash speed (min 9) | |
| grappleRange | 30 | 15 | 50 | m | |
| grapplePull | 35 | 20 | 60 | m/s | |
| grappleReleaseBoost | 1.15 | 1 | 1.4 | x | speed kept on release |
| grappleCooldown | 0.3 | 0 | 2 | s | |
| slowmoScale | 0.3 | 0.1 | 0.6 | x | accumulator scale |
| slowmoEnergy | 3 | 1 | 6 | s (real time) | |
| slowmoRecharge | 0.5 | 0.2 | 2 | energy/s idle | = 1 s per 2 s |
| slashReach | 2.2 | 1.5 | 3.5 | m | |
| slashArc | 100 | 60 | 140 | deg | |
| slashRecovery | 0.35 | 0.2 | 0.8 | s | |
| deflectWindow | 0.150 | 0.08 | 0.3 | s | from slash start |
| jumpPadSpeed | 15 | 10 | 25 | m/s | |
| windAccel | 40 | 20 | 60 | m/s2 | |
| zipSpeed | 20 | 10 | 30 | m/s | |

## 2. Integration order per tick (`Player.tick`)
```
1. read InputFrame -> wishDir (yaw only, flatten), buttons
2. update timers (coyote, buffer, cooldowns, state timers) by DT
3. state transition checks (priority: Dead > Dash > Grapple > WallRun > Slide > Airborne/Grounded)
4. apply state forces (gravity, accel, friction, wall stick, grapple pull)
5. clamp speed to speedCap
6. move & collide (axis-separated sweep, substeps)
7. ground/wall probes -> set contact flags
8. terrain/hazard overlaps (kill volumes, pads, anchors)
9. emit events
```

## 3. Ground movement
```
wish = normalize(forward*fwdInput + right*strafeInput) * runSpeed
if grounded:
  if inputMag > 0: vel.xz = approach(vel.xz, wish, groundAccel*DT)   // overshoot allowed if |vel| > runSpeed: only change direction, apply friction down to sprintMax
  else:            vel.xz *= max(0, 1 - groundFriction*DT)
  if |vel.xz| > sprintMax: vel.xz *= 1 - 3*DT   // bleed excess, only on ground
```
Momentum: speed above runSpeed from slides/wall-jumps/dash is preserved in the air (no drag) and bleeds only on the ground.

## 4. Air control
```
if inputMag > 0:
  a = airAccel*DT
  // add accel along wish, but never add speed beyond max(runSpeed, currentSpeedAlongWish)
  cur = dot(vel.xz, wishDir); add = clamp(runSpeed - cur, 0, a)
  vel.xz += wishDir*add
```
This is a Quake-style limited add; allows turning without bleeding speed.

## 5. Jump, coyote, buffer
```
if jumpPressed: bufferTimer = jumpBuffer
if grounded: coyoteTimer = coyoteTime else coyoteTimer -= DT
if bufferTimer > 0 and coyoteTimer > 0:
  vel.y = sqrt(2*g*jumpHeight); bufferTimer = coyoteTimer = 0; state = Airborne
Variable jump: if jump released while vel.y > 0: vel.y *= 0.5 (once)
```

## 6. Ground check, slopes, steps
- Ground probe: box sweep down 0.08 m below feet. Normal.y >= cos(slopeLimit) = grounded.
- Slopes: project velocity onto the plane while grounded; keep speed magnitude. Sliding down steep slopes (over limit): treat as airborne.
- Step-up & Ledge Mantle: if horizontal move hits an obstacle whose top is within `stepHeight` (`0.4 m`) while grounded, or within `0.88 m` (`mantleReach`) while airborne pressing `FWD`/`JUMP` (`velY >= -5.5`, standing headroom clear), cleanly step/mantle up onto `maxY` while preserving horizontal momentum.
- **Anti-jitter:** snap-to-ground when previously grounded and drop under 0.2 m; skin width 0.01 m; sort colliders by id for stable resolve order; resolve axes in the fixed order X, Z, Y.

## 7. Move and collide
```
speedStep = |vel| * DT
n = ceil(speedStep / 0.3); sub = DT/n
for i in 0..n: for axis in [X, Z, Y]:
   pos[axis] += vel[axis]*sub
   for c in grid.query(playerAABB):
      if overlap: push out along axis; vel[axis] = 0 (except moving-platform carry)
```
Colliders flagged `kill` do not push out; they set `dead`. Wedge ramps resolved by height query on the wedge's plane.

## 8. Wall detection and wall-run
Raycasts from chest height (y + 1.0), 4 horizontal directions relative to yaw plus 2 diagonals, length radius + 0.25.
**Attach rules:** airborne, not grounded, W held (or velocity into wall), horizontal speed >= wallRunMinSpeed, wall flag `runnable`, wall normal.y within +/-0.2, `wallRunReattachLock` elapsed for that wall id, wallRunTimer < wallRunMax.
**While running:**
```
along = normalize(cross(wallNormal, up)) with sign matching velocity
vel.xz = along * max(currentSpeed, wallRunSpeed)  // direction locked to wall tangent
vel.xz += -wallNormal.xz * wallRunStick * DT   // light push keeps contact
vel.y += -gravity * wallRunGravityScale * DT; vel.y = max(vel.y, -3)
wallRunTimer += DT
```
**Detach:** timer >= max, W released, no wall hit for 3 consecutive ticks (grace 0.05 s), grounded, wall ends, or wall-jump.
**Wall-jump:** let `a = wallJumpAngle` (45 deg) measured from the wall plane. Horizontal velocity = `(wallNormal.xz * sin(a) + along * cos(a)) * wallJumpSpeed`; `vel.y = sqrt(2*g*jumpHeight) * 0.9`. Refills the dash charge and sets the reattach lock for that wall id.
**Camera roll:** target roll = +-6 deg toward wall side (render only).

## 9. Slide
Start: C pressed, grounded, speed >= slideMinSpeed. Collider height 1.0; velocity boosted once by slideBoost (not above sprintMax x 1.2). Per tick: `vel.xz *= 1 - slideFriction*DT`, on slopes add gravity component. End: timer >= slideMax, speed < 4, C released (if ceiling clearance >= standHeight; otherwise stay crouched), or jump (slide-jump keeps speed, +10% jump). Standing up needs a headroom check (box 1.8 m).

## 10. Dash
Start: Shift, charges > 0, cooldown elapsed. Direction: wish direction if input else view forward (flattened if grounded; full 3D look direction in air). Per tick: `vel = dir * (dashDistance/dashTime)`, gravity off, state Dash, duration dashTime. Sub-stepped collision so it never tunnels. Passing through enemies: kill them (check capsule sweep). Breaks glass. Exit: `vel = dir * max(preDashSpeed, runSpeed) * dashExitSpeed`, clamped by speedCap; cooldown starts. Air charge: consumed in air; recharged on landing or wall contact. Ground dash has no charge cost, only cooldown.

## 11. Grapple
Target selection each tick: among anchors within range and LOS (ray not blocked, cone `dot > 0.55`), choose the closest aligned target. On fresh `[E]` press: lock anchor, state Grapple, rope rigid.
```
dir = normalize(anchor - eyePos)
arrivalScale = dist < 5.0 ? clamp(0.62 + ((dist - 2.0) / 3.0) * 0.38, 0.62, 1.0) : 1.0
desired = dir * grapplePull * arrivalScale   // grapplePull = 22 m/s
vel = approach(vel, desired, 80 * DT)        // responsive glide, controlled deceleration
if dist < 2.2 or (hold >= 0.14s && E released) or jump or passedAnchor or time >= 1.6s: release
on release: horizontal vel clamped [16.5, 18.0] m/s, velY clamped [6.8, 8.2] ([7.0, 9.2] on jump cancel)
```
Rope is a visual line only (no swing physics) = predictable and deterministic. Cooldown 0.45 s. Requires releasing `[E]` after grapple exit before attaching to a new anchor so players never accidentally chain-fling out of bounds.

## 12. Slow-mo and time scale (determinism-safe)
Slow-mo changes only `world.timeScale` (accumulator multiplier). Energy is an **integer tick budget**: 3 s of real time at 0.3x equals `3 * 60 * 0.3 = 54` sim ticks, so `energyMax = round(slowmoEnergy * tickRate * slowmoScale)`. While Q (`SLOWMO`) is held, 1 tick is drained per sim tick (the player sees a 3 s real-time bar). While not held and idle, recharge 1 tick per 2 sim ticks, which gives roughly 1 s of bar per 2 s idle at normal speed. Integer counters keep record and replay identical. Time-dilation fields: entities inside run their tick every other tick (0.5x) using per-entity tick parity, never a float dt.

## 13. Slash, Block, and Deflect
Attack (`RMB`, `SLASH`): on press if recovery elapsed (with 100 ms buffer), open a hit arc (`slashActiveTicks = 6`, `deflectWindow = 9` ticks): check enemies/projectiles/glass within `slashReach` and `slashArc` of look direction. Block/Parry (`LMB`, `DEFLECT`): raises katana guard; timed press (`blockHeldTicks <= 14`) parries sword strikes (killing attacker) and reflects plasma bolts at 1.5x speed, while sustained hold blocks strikes and destroys incoming bolts safely. Hit-stop is render/time-scale only (60 ms freeze of rendering and animation, sim continues so ghosts stay in sync; use a brief visual freeze, not a sim pause).

## 14. Kill volumes and hazards
Hazard AABB overlap with player box (shrunk by 0.05 m for fairness) = `dead`. Laser grids: per-beam segment test (capsule vs line distance < 0.12). Timed hazards use `tick % period` (integer). Void: `pos.y < level.voidY`. Death freezes the player, emits `PlayerDied{cause,tick}`, recorder closes the ghost, respawn after 24 ticks (0.4 s) of death overlay or on R.

## 15. Moving platforms
Platform updates before the player. Rider = player whose ground collider is that platform: `pos += platform.delta` before the player moves, and add platform velocity on jump-off.

## 16. Edge cases
- Dash into a corner: dash ends early, velocity zero, no stuck state (min 1 tick).
- Wall-run on a convex corner: stop attaching when normal changes by more than 25 deg between ticks.
- Grapple on a moving platform anchor: track anchor world pos per tick.
- Simultaneous wall contact both sides: pick the side with the higher dot(velocity, along).
- Respawn inside a moving platform: spawn points are static.
- Speed cap hit during grapple + dash: clamp after state forces, before collide.
- NaN guard: if any vel component is not finite, reset to zero and log (debug build asserts).
- Frame hitches: loop clamps 0.1 s; sim catches up at most 6 ticks per frame, drops the rest.

## 17. Unit-test targets (doc 13)
Jump apex = 2.2 m +/-0.05; dash distance = 8 m +/-0.1; wall-run time <= 2.5 s; speed never > cap; identical inputs give identical 10,000-tick hash.
