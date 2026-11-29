# 11. Implementation Plan

Assumes **48 h** and **3 people** (A engine/gameplay, B UI/VFX/audio, C levels/AI/tools/QA). Real build time about 36 h. If your time or team differs, scale the block lengths but keep the order and the gates.

## 1. Strategy
- **Vertical slice first:** by H12, one greybox room is playable with move, wall-run and dash at 60 FPS, with the loop, camera and input solid.
- **Feel before features.** Tune movement before adding enemies, AI or polish.
- **Always shippable:** `main` builds and runs at every gate. Deploy to Vercel at H8 and keep redeploying.
- Smoothness > determinism > working demo > feature count > polish extras.

## 2. Phases and milestones
| Block | Hours | A (engine) | B (UI/VFX/audio) | C (levels/AI/QA) | Gate |
|-------|-------|-----------|------------------|------------------|------|
| 0 Setup | H0-3 | Bootstrap Vite+TS, loop, Config, Rng (WF01) | Tokens.css, fonts, UI shell, design exports in /design | Level schema, validator skeleton, prefab stubs | Repo builds, empty scene at 60 FPS |
| 1 Core feel | H3-12 | Camera, input, controller, jump, slide (WF02-03) | HUD v1 (speed, timer), main menu, pause | Greybox room R01-R04, level loader (WF05) | **Vertical slice at H12** |
| 2 Movement+ | H12-20 | Wall-run, wall-jump, dash, grapple (WF04), tuning panel | Death overlay, settings, audio engine + core SFX | L1 greybox complete, checkpoints | L1 clear end-to-end |
| 3 Ghosts | H20-28 | Recorder, codec, replayer, hash test (WF06) | Ghost shader, ghost HUD row, results screen | Ghost pads/doors, L2 greybox | **Ghost demo works H28** |
| 4 Combat | H26-32 | Enemies, slash, deflect (WF07) | VFX pass (slash, dash, grapple, kill), music stems | L3 greybox, hazards | Full L1-L3 playable |
| 5 Polish + AI | H32-40 | Performance pass (WF11) | UI from Stitch finish, Level select, Ghost manager (WF08/09) | AI generator + fallback (WF10) | **Feature freeze H36**, perf gate H40 |
| 6 Tune + demo | H40-48 | Bug fixing, determinism soak | Demo capture, polish | Playtest, tune (WF12), deploy + demo script (WF13) | Release candidate H44, demo rehearsal H46 |
Hours are real hours from kickoff; sleep in shifts (one person always awake H20-H34).

## 3. Critical path
Loop > Input > Controller > Collision > Wall-run/Dash > Level loader > Recorder/Replayer > Ghost pads > L2 puzzle > Demo. Everything else hangs off this; AI generator, Codex, music layering, Boss are off the path.

## 4. Cut list (drop in this order when behind)
1. Codex screens (8, 9, 10)
2. Boss Drone and L3 boss arena (replace with a Blade gauntlet)
3. AI generator (keep the offline template mode only, or cut entirely)
4. Ghost Manager screen (keep automatic roles)
5. Music stem layering (single loop)
6. Turret, crusher, wind tunnel, time-field terrain
7. Replay watch mode, challenge ghosts
8. Dynamic resolution (keep presets)
**Never cut:** fixed-step loop, instant respawn, ghost record/replay, ghost pad puzzle, HUD, L1+L2.

## 5. Risk register
| Risk | Trigger | Response |
|------|---------|----------|
| Movement not fun at H12 | playtest says floaty/sticky | stop features, tune 3 h, compare to reference |
| Wall-run bugs | jitter, sticking | fall back to simple wall-run (no corner handling), unit tests |
| Ghost divergence | hash fails | audit forbidden APIs, check quantization, freeze config |
| Perf below 60 FPS | PerfOverlay p99 over 20 ms | lower preset defaults, cut post FX, merge geometry |
| AI API fails | any | offline template + fallback level |
| Merge conflicts | multiple agents | folder ownership, small PRs |
| Fatigue | H30+ | rotate rest, no new features after H36 |

## 6. Feature freeze and demo prep
- **H36 feature freeze:** only bug fixes, tuning, perf, polish.
- **H40 perf gate:** pass doc 09 checklist or reduce defaults.
- **H44 release candidate:** deploy to production URL, backup `dist.zip`.
- **H44-46:** run smoke test (doc 13), record backup demo video (60 s).
- **H46-48:** rehearse demo script 3 times; do not push code in the last 90 minutes except hotfixes.

## 7. Folder ownership (merge-conflict avoidance)
A: `src/core`, `src/sim`, `src/input`, `src/ghost`. B: `src/ui`, `src/render/vfx`, `src/audio`, `src/debug`. C: `src/levels`, `src/ai`, `api`, `tests`, `docs`. Shared files (Config, EventBus) change only through small PRs reviewed by A.
