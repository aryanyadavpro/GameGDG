# 02. Game Design Document

## 1. Pillars
1. **Flow above all.** Never punish with load times; death is a free retry.
2. **One hit, fair deaths.** Everything that kills is telegraphed and visible.
3. **Past selves are tools.** The ghost is a teammate, rival and tutor.
4. **Readable speed.** Terrain language is consistent so players decide in a glance.

## 2. Core loop
Spawn at checkpoint > read route > execute movement chain > die or reach next checkpoint > (die) ghost recorded and instant respawn > (goal) results and ghost comparison > next level.
Session length: 60 to 150 s per sector attempt.

## 3. Moment-to-moment
Player sprints, wall-runs along striped walls, kicks off with wall-jump, dashes across gaps, grapples to yellow anchors, slices drones, deflects bolts with perfect timing, uses slow-mo to plan an air route. Ghosts appear as cyan translucent runners.

## 4. Movement summary (full math in doc 04)
| Ability | Key | Rule |
|---------|-----|------|
| Run | WASD | 9 m/s base, momentum up to 14 m/s, cap 40 m/s |
| Jump | Space | 2.2 m, coyote 100 ms, buffer 120 ms, no double jump |
| Slide | C | Up to 1.2 s, keeps momentum, fits 1 m gaps |
| Wall-run | Hold W near striped wall in air | Up to 2.5 s, gravity -85% |
| Wall-jump | Space on wall | 45 degrees away from wall |
| Dash | Shift | 8 m in 0.18 s, 1 air charge, 1.5 s cooldown; recharges on land or wall contact |
| Grapple | E | 30 m range, 22 m/s controlled pull + bounded arc onto platforms |
| Katana Block / Parry | LMB | Guard against strikes & bolts; timed LMB parries enemy swings / reflects bolts at 1.5x speed |
| Katana Attack (Slash) | RMB | Short arc, kills in 1 hit, 0.35 s recovery, deflects bolts cleanly |
| Sensory Boost | Q (hold) | 0.3x time, 3 s energy, recharge 1 s per 2 s idle |
| Restart | R | Back to last checkpoint |

## 5. Combat
Player has a **150 HP (`HEALTH 150 / 150`)** single healthbar, absorbing enemy shots/strikes (`PLASMA BOLT` = 25 HP, `ENFORCER BLADE` = 34 HP, `WARDEN HALBERD` = 34 HP, Unblockable Boss `SHOCKWAVE SLAM` / `CRUSH SLAM` = 60 HP) with a `0.67s` invulnerability grace period. Reaching any checkpoint or respawning restores `150 / 150` HP, and regenerative `+35 HP` Suit Repair Cells (`10 s` cooldown) spawn around the Boss Arena. Losing all 150 HP (or hitting a lethal hazard/void) triggers a checkpoint respawn outside Boss Fights, or triggers **Game Over** + Level 04 Sector 01 restart inside an active Boss Fight.
All standard enemies die in 1 hit (`2.2 m` reach, `100-degree` arc, dash-slash, or deflected bolts). Hit-stop 60 ms on kill.

## 6. Ghost system rules (summary; see doc 05)
- Each attempt (death or clear) records one ghost; max 5 stored per level (oldest non-best dropped).
- Ghost roles: **Race** (compare time), **Puzzle Helper** (holds pads), **Pace-Setter** (best ghost, shows target pace).
- Ghosts never kill, are never killed, and do not collide with the player.
- Ghosts replay from the start of the **sector** they were recorded in.
- Ghost doors open only while at least one pad (player or ghost) is held.

## 7. Terrain catalog
| Terrain | Behaviour | Kills | Ghost interacts |
|---------|-----------|-------|-----------------|
| Standard floor | Walkable | No | Yes |
| Wall-run surface | Runnable 2.5 s | No | Yes |
| Non-runnable wall | Blocks, no run | No | Yes |
| Grapple anchor | Attach target, 30 m | No | Yes (recorded grapple) |
| Zip-line | Auto-slide, 20 m/s | No | Yes |
| Jump pad | Launch 3.5 m up | No | Yes |
| Wind tunnel | Upward force 40 m/s2 | No | Yes |
| Moving platform | Carries player | No | Yes |
| Crumbling platform | Shakes warning & falls 0.6 s after touch | No | Yes |
| Breakable glass | Shatters on dash/slash | No | Yes |
| Laser grid | Instant kill (static/timed + 0.4 s pre-warn, blood red) | Yes | No (ignored) |
| Suit Repair Cell | Restores +35 HP (regenerates in 10 s inside Boss Arena) | No | No |
| Electric floor | Instant kill | Yes | No |
| Crusher/piston | Instant kill, timed | Yes | No |
| Kill void | Instant kill below Y limit | Yes | No |
| Ghost switch pad | Held by player/ghost | No | Yes |
| Ghost door | Open while a pad held | Blocks | Yes |
| Time-dilation field | 0.5x tick rate for entities inside | No | Yes |
| Checkpoint gate | Sets respawn | No | No |
| Goal portal | Ends level | No | No |

## 8. Enemy catalog
| Enemy | Behaviour | Telegraph | Weakness |
|-------|-----------|-----------|----------|
| Drone | Floats, fires plasma bolt every 1.8 s | 0.4 s charge glow | Deflect, slash |
| Sniper | Static perched unit, locks crimson sight beam then fires 22.5 m/s shot | 0.8 s laser sight | Dash kill, grapple in, deflect |
| Blade | Dashes at player when within 12 m | 0.5 s crouch | Deflect his strike (150 ms), slash |
| Turret | Fixed armored pedestal, 3-shot plasma burst | 0.6 s spin-up | Slash, dash, deflect |
| Hel-Warden Boss (`boss`) | Triple-skull armored colossus; cycles Thermal Halberd Cleave, Cannon Spread (3 -> 5 bolts), Unblockable Jump Shockwave Slam & Crush Leap | 0.50 s – 0.70 s | 8 Furnace Core HP (Phase 2 Enrage <= 4 HP); LMB Timed Parry staggers open for **x2 Riposte** (`RMB`); Jump (`Space`) or Grapple Grab (`E`) required to dodge Unblockable Crimson Shockwave Rings (60 HP); 0 HP inside Boss Fight triggers Game Over restart (unlimited respawns elsewhere); defeating Boss activates Extraction Portal |

AI state machine for all: `Idle > Alert > Telegraph > Attack > Recover > (Dead)`. Detection by line-of-sight and range; no pathfinding needed (Blade uses straight dash plus waypoints).

## 9. Level design principles
- Every sector introduces one idea, tests it, then combines it.
- Sightline to the next anchor/wall at every decision point.
- Warm accent (yellow) always means opportunity; magenta always means danger.
- Max 30 s between checkpoints in tutorial, 45 s later.
- Kill-fairness: every hazard must be visible 1.2 s of travel before reaching it.

## 10. Levels
**L1 NEON ARCOLOGY 01 (Tutorial, ~90 s, 3 sectors)**
1. Run/jump gaps > slide under barrier > checkpoint.
2. First striped wall-run (6 m) > wall-jump > dash a 6 m gap > checkpoint.
3. Grapple over a void > one Drone (deflect lesson) > goal portal.

**L2 DATA SPINE 02 (Mid, ~150 s, 3 sectors, ghost puzzle intro)**
1. Chained wall-runs on two parallel walls with a crumbling platform.
2. Ghost pad + ghost door: player records an attempt standing on pad A, then replays; ghost holds pad while player passes.
3. Laser grids (timed) + Sniper tower, grapple zip-line finale.

**L3 CORE BREACH 03 (Final/Boss, ~200 s, 3 sectors)**
1. Vertical wind-tunnel climb with Blades.
2. Two ghost pads simultaneously (ghost + player), crusher corridor.
3. Boss Drone arena with reflect phase, then goal portal.

**L4 HEL'S CRUCIBLE 04 (Final Boss, unlocks after clearing 01 -> 02 -> 03 sequentially)**
1. Forged cyber-approach gauntlet into the Crucible.
2. **Hel-Warden Boss** fight arena with wall-run rails & grapple anchors; defeating Boss opens final Extraction Portal & triggers 3D Story Ending animation.

## 11. Scoring
```
parTime      = level.par (seconds)
timeScore    = clamp(parTime / time, 0, 1.5) * 6000
deathPenalty = min(deaths * 100, 2000)
flowScore    = flow(0..1) * 3000
score        = max(0, timeScore + flowScore - deathPenalty)
flow         = ticksAtSpeed>=12 / totalTicks
Rank: S >= 8500, A >= 7000, B >= 5000, C >= 3000, D otherwise
```

## 12. Difficulty curve
L1 par 90 s (deaths 3 to 8 typical), L2 par 150 s, L3 par 200 s. No difficulty setting; the AI generator maps Difficulty slider to hazard density.

## 13. Tutorial plan
Contextual prompts shown on first encounter (never blocking): wall-run, wall-jump, dash, grapple, ghost switch, deflect, hazard warning. Prompts auto-dismiss on success, tracked in save data.

## 14. Game-feel / juice list
FOV kick (+0 to +14 degrees by speed), wall-run camera roll (up to 6 degrees), minimal head bob (off while sprinting in air), speed lines above 20 m/s, hit-stop 60 ms, slash arc, dash chromatic aberration pulse, death glitch + red shift, ghost shimmer, bloom on emissives. All toggleable. Details in doc 10.

## 15. Audio (summary; see doc 10)
Synthwave bed that gains layers with speed; whoosh scaled by speed; distinct slash, deflect, dash, grapple, ghost-hum sounds; low-pass filter when slow-mo.
