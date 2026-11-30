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
Player has a scaled single healthbar (`200 HP` Easy / `150 HP` Normal / `100 HP` Hard), absorbing enemy shots/strikes (`PLASMA BOLT` = 25 HP, `ENFORCER BLADE` = 34 HP, `WARDEN HALBERD` = 34 HP, Unblockable Boss `SHOCKWAVE SLAM` / `CRUSH SLAM` = 60 HP, scaled by `0.70x` / `1.00x` / `1.40x`) with a `0.67s` invulnerability grace period. Reaching any checkpoint or respawning restores full HP, and regenerative Suit Repair Cells spawn around the Boss Arena. Whenever killed (except on the 3rd Boss Fight Game Over), the **Death Screen (`YOU DIED // ELIMINATED BY ...`)** pauses with a death-collapse camera until `[SPACE / R]` or clicking `RESPAWN`. Outside Boss Fights, dying respawns indefinitely at the current checkpoint; **inside an active Boss Fight**, the player has **3 Lives** (Deaths #1 and #2 show the Death Screen with remaining Boss Lives and respawn at the Boss Arena gate with full HP; Death #3 triggers **Game Over** cutscene + Level 04 Sector 01 restart).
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
| Hel-Warden Boss (`boss`) | Triple-skull armored colossus; enters Arena via dramatic sky-drop slam (`BossEntryImpact`), then strictly cycles 4 attacks: Twin-Volley Siege Cannon Spread (3 -> 5 bolts), Unblockable Jump Shockwave Slam (1 in 4 moves), 3-Shot Aimed Crimson Plasma Lance Barrage, and Rocket-Lunge Thermal Halberd Cleave | 0.46 s – 0.67 s | `6 / 8 / 10` Furnace Cores (Easy/Normal/Hard; Phase 2 Enrage at `<= 50%` HP); LMB Timed Parry on Halberd/bolts staggers open for **x2 Riposte** (`RMB`); Jump (`Space`) or Grapple Grab (`E`) required to dodge Unblockable Crimson Shockwave Rings; **3-Life Spawn Rule** (3rd Boss Fight death triggers Game Over restart; unlimited respawns outside Boss Fight); defeating Boss activates Extraction Portal |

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

## 12. Difficulty curve & Modes
Players can select **EASY**, **NORMAL**, or **HARD** on the Main Menu or Pause/Settings menu (`ghostloop_settings_v1`):
- **EASY**: `200 HP`, `6` Boss Furnace Cores, `+50 HP` repair cells (`7s` respawn), `0.70x` enemy damage, `0.82x` projectile speed.
- **NORMAL**: `150 HP`, `8` Boss Furnace Cores, `+35 HP` repair cells (`10s` respawn), `1.00x` enemy damage, `1.00x` projectile speed.
- **HARD**: `100 HP`, `10` Boss Furnace Cores, `+25 HP` repair cells (`14s` respawn), `1.40x` enemy damage, `1.18x` projectile speed.

L1 par 90 s, L2 par 150 s, L3/L4 par 90–200 s.

## 13. Tutorial plan
Contextual prompts shown on first encounter (never blocking): wall-run, wall-jump, dash, grapple, ghost switch, deflect, hazard warning. Prompts auto-dismiss on success, tracked in save data.

## 14. Game-feel / juice list
FOV kick (+0 to +14 degrees by speed), wall-run camera roll (up to 6 degrees), minimal head bob (off while sprinting in air), speed lines above 20 m/s, hit-stop 60 ms, slash arc, dash chromatic aberration pulse, death glitch + red shift, ghost shimmer, bloom on emissives. All toggleable. Details in doc 10.

## 15. Audio (summary; see doc 10)
Synthwave bed that gains layers with speed; whoosh scaled by speed; distinct slash, deflect, dash, grapple, ghost-hum sounds; low-pass filter when slow-mo.
