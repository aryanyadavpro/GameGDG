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
| Katana Block / Parry | LMB | Guard against strikes & bolts; timed LMB parries enemy swings / reflects bolts at 1.5x speed; `LMB + RMB` performs a **Guard Counter Thrust** |
| Katana Attack (Slash) | RMB | 6 combat sword actions: 3-hit combo (**Forehand → Reverse Backhand → 360° Spin Finisher** `150°` wide cleave), **Lightning Thrust** (Dash / Grapple / `LMB+RMB`, `+0.95 m` reach), **Plunging Helm-Splitter** (descending mid-air overhead chop), and **Rising Crescent Uppercut** (Slide / Wall-Run upward sweep); kills standard foes in 1 hit and deflects bolts |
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
 | Hel-Warden Boss (`boss`) | Articulated multi-joint triple-skull armored colossus (`pelvis -> waist -> chest -> elbows/knees/ankles` + solid collision capsule); enters Arena via dramatic sky-drop slam (`BossEntryImpact`), opens with Twin-Volley Siege Cannon Spread (3 -> 5 bolts), Unblockable Jump Shockwave Slam, 3-Shot Aimed Crimson Plasma Lance Barrage, and Rocket-Lunge Thermal Halberd Cleave, then switches to distance-aware anti-repeat AI. At `<= 50%` HP triggers **Phase 2 Meltdown** (radially shoving nearby targets, upgrading Halberd Lunge into a **2-Hit Combo**, and unlocking the **Sweeping Thermal Beam** dodgeable by Sliding `[C]` or using cover) | 0.46 s – 0.67 s | `6 / 8 / 10` Furnace Cores (Easy/Normal/Hard) + **Posture Gauge (`0–100`)** filled by slashes, blocks, and parries; filling Posture triggers a **Posture Break (`BossPostureBroken`)** kneel stun for a **3x Core Execution**, while Timed LMB Parry on Halberd/bolts opens a **2x Riposte**; Jump (`Space`) or Grapple (`E`) dodges Unblockable Shockwaves; **4 Destructible Coolant Pylons** in Crucible block bolts/beams until shattered by Boss Halberd Lunges or Shockwaves; **3-Life Spawn Rule**; defeating Boss opens Extraction Portal |

AI state machine for all: `Idle > Alert > Telegraph > Attack > Recover > (Dead)`. Solid player-vs-enemy cylinder separation prevents clipping inside meshes; detection by line-of-sight and range.

## 9. Level design principles & Biomes
- Every sector introduces one idea, tests it, then combines it.
- Sightline to the next anchor/wall at every decision point.
- Warm accent (yellow) always means opportunity; magenta/blood-red always means danger.
- Max 30 s between checkpoints in tutorial, 45 s later.
- Kill-fairness: every hazard must be visible 1.2 s of travel before reaching it.
- **Distinct Per-Level Atmospheres**: **L1** Emerald Under-Slums back-alley (tight tenement hab-blocks, tin alley awnings, overhead green pipes, burning drums, `OPEN`/`PARTS` neon); **L2** Dome Zone Reactor Vault (enclosed ceiling trusses & bulkhead bays, glowing dome strip lights, dual exhaust turbines, crisp skylight shafts); **L3** Neon Dharma Boulevard (close violet-cyan megatowers, 6 overhead `QUARK` skybridges, warm sub-floor grate strips); **L4** Solar Ash Canyon (ZERO buildings — stratified basalt cliff walls, obsidian spires, steel suspension pylons & cables, desert wind turbines); **L5** Cybervoid Sunset Shrine (warm coral-crimson horizon, glossy slate tiles, monumental Cyber-Torii gates with golden orbs, distant terraced Cyber-Pagodas).

## 10. Levels
**L1 NEON ARCOLOGY 01 (Tutorial, ~90 s, 7 sectors)**
1. Run/jump gaps > slide under barrier > checkpoint.
2. First striped wall-run (6 m) > wall-jump > dash a 6 m gap > checkpoint.
3. Grapple over a void > Drones/Enforcers (deflect lesson) > goal portal.

**L2 DATA SPINE 02 (Mid, ~150 s, 5 sectors, ghost puzzle intro)**
1. Chained wall-runs inside enclosed Reactor Dome trusses with a crumbling platform.
2. Ghost pad + ghost door: player records an attempt standing on pad A, then replays; ghost holds pad while player passes.
3. Laser grids (timed) + Sniper tower, grapple zip-line finale.

**L3 CORE BREACH 03 (City Citadel, ~180 s, 5 sectors)**
1. Vertical wind-tunnel climb through Neon Dharma skybridges with Blades.
2. Two ghost pads simultaneously (ghost + player), crusher corridor.
3. High-speed boulevard gauntlets & elevated turrets, then goal portal.

**L4 SOLAR ASH CANYON 04 (Wilderness Canyon Gauntlet, ~190 s, 5 sectors, zero buildings)**
1. Natural volcanic basalt cliff ledges, obsidian spires, steel suspension pylons, and rotating wind turbines under golden solar ash haze.
2. Accelerated enemy & drone combat cadence (`1.24x` projectile velocity, faster cadence matching Hard mode reflexes even on Normal) across long grapple & wall-run canyon spans.

**L5 HEL'S CRUCIBLE 05 (Final Boss, unlocks after clearing 01 -> 02 -> 03 -> 04 sequentially)**
1. Cybervoid Crimson Sunset Shrine Torii approach gauntlet into the Crucible.
2. **Hel-Warden Boss** fight arena with wall-run rails, grapple anchors, regenerative Suit Repair Cells, and 4 destructible Coolant Pylons; defeating Boss opens final Extraction Portal & triggers 3D Story Ending animation.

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

## 12. Difficulty curve & Modes & Graphics Realism
Players can select **EASY**, **NORMAL**, or **HARD** on the Main Menu or Pause/Settings menu (`ghostloop_settings_v1`):
- **EASY**: `200 HP`, `6` Boss Furnace Cores, `+50 HP` repair cells (`7s` respawn), `0.70x` enemy damage, `0.82x` projectile speed.
- **NORMAL**: `150 HP`, `8` Boss Furnace Cores, `+35 HP` repair cells (`10s` respawn), `1.00x` enemy damage, `1.00x` projectile speed.
- **HARD**: `100 HP`, `10` Boss Furnace Cores, `+25 HP` repair cells (`14s` respawn), `1.40x` enemy damage, `1.18x` projectile speed, and **reinforced guard squads (`+6 to +8` extra guards across L1–L5, including Crucible flankers)**.
  - *Boss Arena Jump Entry*: leaping/grappling across the L5 Sector 3 chasm (`z <= -138`) immediately opens an overhead Orbital Warp Portal + Drop Beam (`BossEntryStarted`) and plunges Hel-Warden down in a two-hand Halberd slam (`BossEntryImpact`) with ground fissure & halberd flourish.
- **ULTRA REALISM PRESETS & PBR ASSETS (`LOW` / `MEDIUM` / `HIGH` / `ULTRA`, default `ULTRA`)**: Selectable in `[ESC]` Pause Settings; `ULTRA` enables `4× MSAA` `HalfFloatType` `EffectComposer`, **Ground-Truth Ambient Occlusion (`GTAOPass`)**, `2048×2048` `PCFSoftShadowMap` directional shadows (within the 2 real-time light budget), `1024×1024` micro-grained `MeshPhysicalMaterial` clearcoat puddles with animated raindrop ripple normals (`PbrShaders`), sheen cloth & iridescent Damascus katana steel, pre-generated binary `.glb` instanced props (`cyber_generator`, `industrial_crate`, `canyon_monolith`, `shrine_lantern`) + `.ktx2` detail maps (`AssetPipeline`), per-level HDR `PMREMGenerator` environment lighting, multi-octave cloud/solar-corona `SkyDome`, and filmic dithering.
- **COMBAT PHYSICAL REALISM (`PhysicsVisuals` / `EnemyRenderer`)**: Zero-allocation **Verlet Cloth Simulation** on the Hero Scarf and Hel-Warden Tattered Mantle, analytical **Two-Bone Foot-Plant IK** across stepped ledges/crouch squats, and **Physical Katana-Slice Ragdoll Knockback** with floor collision bounces across Swordsmen, Snipers, Drones, and dismembered Turret heads (render-layer only, keeping `src/sim/` 100% deterministic).

L1 par 90 s, L2 par 150 s, L3–L5 par 180–200 s.

## 13. Tutorial plan
Contextual prompts shown on first encounter (never blocking): wall-run, wall-jump, dash, grapple, ghost switch, deflect, hazard warning. Prompts auto-dismiss on success, tracked in save data.

## 14. Game-feel / juice list
FOV kick (+0 to +14 degrees by speed), wall-run camera roll (up to 6 degrees), minimal head bob (off while sprinting in air), speed lines above 20 m/s, hit-stop 60 ms, slash arc, dash chromatic aberration pulse, death glitch + red shift, ghost shimmer, bloom on emissives. All toggleable. Details in doc 10.

## 15. Audio (summary; see doc 10)
Synthwave bed that gains layers with speed; whoosh scaled by speed; distinct slash, deflect, railgun shot, dry-fire click, ammo pickup, dash, grapple, ghost-hum sounds; low-pass filter when slow-mo.

## 16. Playable Characters, Mega-Maps & Custom Room Multiplayer
- **Two Playable Articulated Characters (`HeroClass = 'blade' | 'gunner'`)**:
  - **Blade (`blade`)**: Sculpted Cyber-Katana Assassin (`createGhostrunnerHero`) with 6 sword combat actions (`Forehand`, `Backhand`, `360° Spin Finisher`, `Lightning Thrust`, `Plunge`, `Uppercut`), unlimited melee durability, projectile deflection, and `[LMB]` Guard/Parry.
  - **Gunner (`gunner`)**: Articulated Tactical Rail-Carbine Operative (`createGunnerHero` + FPP `GunnerWeapon`) with hitscan rail shots strictly capped at **`28.0 m`** max range (blocked by walls via `SpatialGrid.raycastSolidDist`) and limited magazine pool (`8` starting ammo, `16` max). Reaching `0` ammo emits `GunEmpty` dry-fire clicks until the runner collects glowing Amber **Ammo Supply Crates (`AmmoPickup`)** placed across L1–L5 and MP1–MP3 (`[LMB]` Brace / `[LMB+RMB]` close Rifle-Butt Bash fallback).
- **Multiplayer Mega-Maps (`MP_LEVELS`: `MP1`, `MP2`, `MP3`)**:
  - Expanded 7-sector branching courses (~360m paths) with twin viaducts, wind updraft shafts, switch-pad doors, 32–40+ dense hostiles, and 10–12 respawning Ammo Crates:
    - **`MP1` // HYPERION SKY-SPIRE** (Neon Boulevard twin-viaduct megacity skyline)
    - **`MP2` // INFERNO BASALT LABYRINTH** (Zero-building volcanic basalt canyon gorge & updraft vents)
    - **`MP3` // OMEGA CRUCIBLE SANCTUARY** (Crimson Torii Shrine + 4-pylon Omega Warden Boss Arena)
- **Custom Room Multiplayer (`server/roomHub.mjs`, `server/mongoStore.mjs`, `api/room.mjs`, `MultiplayerClient`, `RemoteRunnerRenderer`)**:
  - **MongoDB Persistence (`rooms` & `leaderboard` collections)**: Official `mongodb` Node driver (`MONGODB_URI` + `MONGODB_DB_NAME`, default `ghostloop`) with connection-pooled Vercel support, `3600 s` TTL expiration index on `rooms`, atomic `findOneAndUpdate` concurrent player/signal queue sync, match completion leaderboard persistence, and automatic in-memory fallback when `MONGODB_URI` is unset.
  - **Local / Dedicated WS**: Zero-dependency RFC 6455 WebSocket Room Hub attached onto Vite (`/ws-mp`) + standalone `npm run server` (also configurable via `VITE_MP_WS_URL` or UI URL override), persisted to MongoDB.
  - **Vercel Serverless + WebRTC Cloud**: Built-in `/api/room` Vercel Serverless Function (`api/room.mjs` backed by MongoDB) paired with browser-to-browser **WebRTC P2P DataChannel Mesh** and automatic HTTPS state relay fallback, plus shareable `?room=CODE` invite URLs.
  - Supports **Create Room** (5-char room code), **Join by Code**, **Per-Player Independent Map Selection** (every runner can pick their own map in the lobby or race/co-op on the same Mega-Map), **Race / Co-op (switch pads + Boss HP sync) / Duel (PvP damage)** modes, articulated remote runner IK + tracers, and automatic host migration.
