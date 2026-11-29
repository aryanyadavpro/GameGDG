# 13. Test and QA Plan

## 1. Unit tests (Vitest, headless sim)
| Area | Test | Pass |
|------|------|------|
| Jump | apex height | 2.2 m +/- 0.05 |
| Coyote/buffer | jump 6 ticks after leaving edge works, 8 ticks fails; buffered press 7 ticks before landing works | exact tick counts |
| Dash | distance and duration | 8 m +/- 0.1, 11 ticks |
| Wall-run | max duration | 150 ticks, never more |
| Slide | duration, headroom stand-up | |
| Speed cap | no state exceeds 40 m/s | |
| Grapple | reaches anchor, release boost | |
| Slow-mo | energy tick budget (54) and recharge | |
| Collision | no tunnelling at 40 m/s into 0.1 m wall | |
| Codec | encode/decode round trip equals input for random streams, edge escapes | |
| Determinism | same input twice gives identical hashes for 10,000 ticks | |
| Replay | recorded run replays with hash trail match | |
| Validator | each bad-level fixture rejected with the right error | |
| Generator repair | bad JSON fixtures repaired | |
| Scoring | rank thresholds | |

## 2. Integration tests
Level load + build for each level; full bot run along a scripted input for L1 reaches the goal; ghost pad opens door only when held; save/load settings and ghost IDB round trip; AI offline template produces a valid level for 50 random seeds.

## 3. Manual playtest checklist (each build)
- [ ] First 60 s: judge reaches checkpoint 1 without instructions
- [ ] WASD, mouse feels immediate; no drift after releasing keys
- [ ] Jump edge feel (coyote) forgiving; buffered jump works
- [ ] Wall-run attaches intuitively, timer arc matches
- [ ] Dash direction correct, recharges on landing
- [ ] Grapple picks the intended anchor
- [ ] Death to respawn feels instant; R works
- [ ] Ghost appears next attempt and moves identically
- [ ] Ghost opens door while player passes
- [ ] Pause/resume keeps pointer lock handling sane
- [ ] Settings persist after reload
- [ ] No console errors; no visible hitch for 5 minutes

## 4. Feel-tuning protocol
1. Record one clean 30-s parkour route as a ghost; use it as the benchmark.
2. Change **one** constant at a time in the TuningPanel (gravity, accel, wallRunSpeed, dashExitSpeed, coyote).
3. Playtest 5 attempts; log "snappier / same / worse".
4. Keep a `docs/tuning_log.md` of final values; commit them to Config.
5. Re-record ghosts after tuning (old ghosts are stale by configHash).

## 5. Browser compatibility matrix
| Browser | Pointer lock raw | WebGL2 | Audio | Target |
|---------|-----------------|--------|-------|--------|
| Chrome latest | yes | yes | yes | P0 (demo) |
| Edge latest | yes | yes | yes | P0 |
| Firefox latest | partial (no unadjusted) | yes | yes | P1 |
| Safari latest | limited | yes | needs user gesture | P2, document known issues |

## 6. Bug triage
| Severity | Definition | Action |
|----------|------------|--------|
| S0 | crash, softlock, ghost divergence, below 30 FPS | stop and fix now |
| S1 | feel bug, wrong terrain behaviour, major visual glitch | fix this block |
| S2 | cosmetic, minor UI | fix if time |
| S3 | nice to have | backlog |
Use a GitHub issue list or a shared doc: ID, severity, steps, owner, status.

## 7. Pre-demo smoke test (10 minutes, run on the demo machine)
1. Open the production URL in a fresh Chrome profile (cache empty). Load under 5 s.
2. Click Play, enter pointer lock, run L1 sector 0.
3. Die 3 times; confirm ghosts appear and replay hash shows OK.
4. Clear L2 sector 1 using the ghost pad.
5. Open Settings, change FOV, reload, confirm it persisted.
6. Open the Generator, generate once online, once with network off (offline template).
7. Check PerfOverlay: 60 FPS, heap flat.
8. Fullscreen on the projector resolution; audio levels check.
9. Backup: confirm `dist.zip` runs from `npx serve` offline and the backup video plays.
