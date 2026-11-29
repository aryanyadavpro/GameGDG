# GHOSTLOOP: Documentation Index

> First-person cyberpunk parkour-slasher for the browser (Three.js + TypeScript + Vite).
> Every death leaves a ghost. Ghosts replay your past runs deterministically and cooperate with you.

## Assumptions (change in 11_IMPLEMENTATION_PLAN.md if wrong)
- Time limit: **48 h** (about 36 h of real build time after sleep/meals)
- Team: **3 people**: A = engine/gameplay, B = UI/VFX/audio, C = levels/AI/tools/QA
- Theme: none. Tech: Three.js, TypeScript, Vite. Gemini API for the optional level generator.
- Priority order when requirements conflict: **smoothness and feel > determinism > working demo > feature count > polish extras**

## Reading order
| # | Doc | Read when |
|---|-----|-----------|
| 01 | PRD | Everyone, first |
| 02 | GDD | Everyone |
| 03 | TECH_ARCHITECTURE | Before writing any code |
| 04 | PHYSICS_AND_MOVEMENT_SPEC | A, before workflow 03/04 |
| 05 | GHOST_SYSTEM_SPEC | A, before workflow 06 |
| 06 | LEVEL_AND_TERRAIN_SPEC | C, A |
| 07 | AI_LEVEL_GENERATOR_SPEC | C |
| 08 | UI_UX_SPEC | B |
| 09 | PERFORMANCE_AND_SMOOTHNESS_PLAN | Everyone; re-read before polish |
| 10 | AUDIO_AND_VFX_SPEC | B |
| 11 | IMPLEMENTATION_PLAN | Everyone; the schedule |
| 12 | TASK_BREAKDOWN | Feed tasks to agents |
| 13 | TEST_AND_QA_PLAN | C |
| 14 | DEMO_AND_JUDGING | Everyone, last 6 h |
| 15 | ASSET_AND_LICENSE_LOG | Anyone adding assets |

## Agent workflow
1. Open the repo in Antigravity. Agents auto-load `/.agent/rules/*` and `AGENTS.md`.
2. Run workflows from `/.agent/workflows/` **in numeric order, one per agent session**. Say: `start workflow 01`.
3. After each workflow, run its **Verify** step and commit. Never start the next workflow on a red build.
4. Use `/.agent/skills/*` for repeatable jobs (add terrain, add enemy, tune movement, perf check, determinism check).

## Glossary
| Term | Meaning |
|------|---------|
| Tick | One fixed simulation step (1/60 s) |
| Alpha | Interpolation factor between previous and current sim state for rendering |
| InputFrame | Per-tick struct: button bitmask + yaw + pitch. This is what ghosts record |
| Ghost | A recorded InputFrame stream replayed through the same sim code |
| Sector | A level section ending in a checkpoint gate |
| Flow | Percentage of run time spent moving at 12 m/s or more |
| Greybox | Untextured box-only level used to test movement before art |
| Sensory Boost | The slow-mo ability (0.3x) |
| Replay hash | Hash of player state every 60 ticks, used to prove determinism |

## Repo layout (target)
```
/docs  /design  /.agent  /AGENTS.md
/src (see 03_TECH_ARCHITECTURE.md)  /public  /tests
```
