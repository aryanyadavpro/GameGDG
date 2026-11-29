# 01. Product Requirements Document

## 1. Pitch
**One line:** Ghostrunner in your browser, where every death leaves a ghost of your past self that you can race, and cooperate with.
**30 seconds:** GHOSTLOOP is a one-hit-death first-person parkour-slasher that loads instantly in the browser and runs at a locked 60 FPS. You wall-run, slide, dash, grapple and slice through neon megastructures. Every attempt is recorded and replayed deterministically as a glowing cyan ghost. Ghosts race you as pace-setters and hold switch pads so you can open doors together with your past selves. Type a theme like "frozen server farm" and Gemini generates a new playable level.

## 2. Problem and opportunity
- Fast movement games are rarely playable in the browser because of jank, slow loads and weak feel.
- Time-loop co-op mechanics are usually puzzle-only, never combined with high-speed parkour.
- Judges need to understand the fun in 10 seconds with zero install.

## 3. Target users
| User | Need |
|------|------|
| Hackathon judges | Instant playability, a clear hook, technical depth, polish |
| Speedrun/parkour fans | Tight movement, ghosts to race, leaderboards by time |
| Casual browser players | Short sessions, instant respawn, no install |

## 4. Goals / Non-goals
**Goals:** smooth 60 FPS feel; deterministic ghost replay; 3 handcrafted levels; ghost-cooperation puzzles; optional AI level generation with safe fallback; full UI from the Stitch designs.
**Non-goals:** multiplayer, mobile/touch, gamepad (P2 only), save-to-cloud, user accounts, procedural enemy AI learning, voice acting.

## 5. User stories
- US1: As a player I respawn in under 0.5 s so that dying never breaks my flow.
- US2: As a player I see my previous run as a ghost so that I can beat it.
- US3: As a player I stand on a pad while my ghost opens the door so that I solve puzzles with my past self.
- US4: As a player I type a theme and get a playable level so that content is endless.
- US5: As a judge I click a URL and play within 5 s.
- US6: As a player I tweak sensitivity, FOV and motion effects so that I stay comfortable.
- US7: As a player I compare my run with my best ghost on a results screen.

## 6. Functional requirements
| ID | Requirement | Pri |
|----|-------------|-----|
| FR-01 | FPP controller with run, jump, slide, wall-run, wall-jump, dash, grapple, slow-mo, deflect | P0 |
| FR-02 | One-hit death from any hazard or enemy; respawn at last checkpoint under 0.5 s | P0 |
| FR-03 | Fixed 60 Hz deterministic simulation with render interpolation | P0 |
| FR-04 | Record InputFrames every tick for each attempt | P0 |
| FR-05 | Replay ghosts deterministically; up to 5 per level | P0 |
| FR-06 | Ghost switch pads and ghost doors respond to ghosts | P0 |
| FR-07 | Terrain catalog (19 types) per doc 06 | P0 (core 12), P1 (rest) |
| FR-08 | Enemies: Drone, Sniper, Blade (P0); Turret, Boss Drone (P1) | P0/P1 |
| FR-09 | 3 handcrafted levels with checkpoints and goal portal | P0 |
| FR-10 | Timer, best time, delta vs best ghost | P0 |
| FR-11 | HUD, Main Menu, Death overlay, Level Complete, Pause/Settings | P0 |
| FR-12 | Level Select, Ghost Manager, Codex screens | P1 |
| FR-13 | AI level generator with validator and fallback | P1 |
| FR-14 | Dev tuning panel with live config and JSON export | P1 |
| FR-15 | Settings persisted (sensitivity, FOV, toggles, volume, keybinds) | P0 |
| FR-16 | Best times and ghosts persisted | P0 |
| FR-17 | Tutorial prompts for wall-run, grapple, ghost switch, hazards | P1 |
| FR-18 | Rank/score/flow calculation | P1 |
| FR-19 | Quality presets and dynamic resolution | P0 |
| FR-20 | Gamepad support | P2 |

## 7. Non-functional requirements
| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-01 | Frame rate | 60 FPS locked on integrated GPU laptop; 120/144 Hz supported via interpolation |
| NFR-02 | Frame time | Under 16.6 ms (JS under 6, GPU under 10) |
| NFR-03 | 1% low frame time | Under 20 ms |
| NFR-04 | Initial load | Under 5 s on broadband; under 8 MB transferred (gzip) |
| NFR-05 | Restart/respawn | Restart under 1 s; respawn under 0.5 s perceived |
| NFR-06 | GC | Zero allocations in hot loop; no GC pause over 4 ms during play |
| NFR-07 | Draw calls / triangles | Under 150 / under 500k per frame |
| NFR-08 | Determinism | Replay hash match 100% over 10 consecutive replays |
| NFR-09 | Input latency | Mouse look applied same frame; under 50 ms end-to-end |
| NFR-10 | Browsers | Chrome/Edge latest (P0), Firefox (P1), Safari (P2) |
| NFR-11 | Stability | No crash in a 30-minute session |
| NFR-12 | Accessibility | All screen-shake, FOV kick, roll, bloom effects toggleable |

## 8. Scope (MoSCoW)
- **Must:** FR-01 to FR-06, FR-09 to FR-11, FR-15, FR-16, FR-19.
- **Should:** remaining terrain, Turret, FR-12 to FR-14, FR-17, FR-18.
- **Could:** Boss Drone, AI generator polish, music layering, replay watch mode.
- **Won't:** multiplayer, mobile, accounts.

## 9. Success metrics
- Judge reaches first checkpoint within 60 s of loading.
- Stable 60 FPS in the demo laptop for the full demo.
- Ghost cooperation puzzle solved live on stage.
- Replay hash OK indicator green throughout.

## 10. Risks
| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Movement feels bad | Med | Critical | Vertical slice by hour 12; dev tuning panel; playtest every 4 h |
| Non-deterministic ghosts | Med | High | Rules in `02_determinism_rules`; hash test from day 1 |
| AI generator fails live | High | Low | Fallback level; feature is P1 and never blocks |
| Performance on weak GPU | Med | High | Budgets, presets, dynamic res, early profiling |
| Scope creep | High | High | Cut list in doc 11; feature freeze at H36 |
| Wall-run/camera math bugs | Med | Med | Dedicated spec doc 04 and unit tests |
| Safari/Firefox quirks | Med | Low | Chrome is the demo browser |
