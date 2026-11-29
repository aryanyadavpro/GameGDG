# 14. Demo and Judging

## 1. Three-minute demo script
| Time | Beat | Say | Do |
|------|------|-----|----|
| 0:00-0:15 | Hook | "This is Ghostrunner in your browser. One hit kills you, and every death leaves a ghost." | Page already loaded on the menu; click NEW RUN |
| 0:15-0:50 | Movement | "Wall-run, dash, grapple, all at a locked 60 FPS." | L1 sector 1: wall-run > wall-jump > dash > grapple; show PerfOverlay briefly |
| 0:50-1:10 | Instant death | "Die and you respawn in under half a second." | Touch a laser on purpose |
| 1:10-1:30 | Ghost race | "Your last attempt is now a ghost, recorded as inputs and replayed deterministically." | Race the ghost; show delta on the HUD |
| 1:30-2:15 | Ghost co-op | "Now I team up with my past self." | L2 sector 1: record a run on the pad, replay, ghost holds the pad, walk through the door |
| 2:15-2:30 | Combat | "Deflect bullets, one-hit kills." | Drone deflect, Blade dash-slash |
| 2:30-2:50 | AI | "Type any theme and Gemini builds a level." | Generate "frozen server farm", play 5 seconds. If it stalls, fallback is automatic |
| 2:50-3:00 | Close | "Smooth by design: fixed-step deterministic sim, zero-GC loop, ghosts from input recording. Play it at ghostloop.vercel.app." | Show the results screen with the ghost comparison |

## 2. 60-second video storyboard
0-5 s title glitch, "EVERY DEATH LEAVES A GHOST." 5-20 s fast wall-run/dash montage with speed lines. 20-30 s death + ghost appears. 30-42 s ghost holds pad, door opens, player passes. 42-50 s AI generator typing a theme, blueprint, play. 50-57 s results screen + rank S. 57-60 s URL + team name. Capture at 1080p60 (OBS), music from the game.

## 3. Fallback plans
| Failure | Plan |
|---------|------|
| WiFi dies | Run local `dist` via `npx serve`; AI uses offline template |
| Gemini fails | Automatic fallback; say "Offline template" and continue |
| Game stutters | Switch to Low preset (hotkey F2) |
| Ghost puzzle fails live | Use the pre-recorded saved ghost (shipped as a preset `demo.ghost`) and restart sector |
| Pointer lock glitch | Click canvas; press Esc and resume |
| Total failure | Play the 60-s backup video |
| Audio missing | Continue; synth fallback pad plays |
Always keep one second browser tab with the game loaded and warmed.

## 4. Judging-criteria mapping
| Criterion | Evidence |
|-----------|----------|
| Innovation | Ghost co-op with your past self + time-loop in a parkour-slasher; AI level assembly |
| Technical depth | Deterministic fixed-step sim, input-recording replay with hash verification, custom kinematic controller, zero-GC loop, dynamic resolution |
| Polish/feel | 60 FPS, juice, FOV kick, glitch death, synthwave layers, Stitch-designed UI |
| Completeness | 3 levels, tutorial prompts, settings, saves, results, deployed URL |
| Theme fit | Time/loop/ghost (adapt line to the actual theme) |
| Use of Google tech | Gemini level generator, Stitch for UI design, Antigravity agent workflows |

## 5. Talking points
- "Ghosts are not video. They are the same game code fed your recorded inputs. That is why they can press switches."
- "The sim is 60 Hz fixed and deterministic; rendering is interpolated so it feels smooth at 144 Hz."
- "No allocations in the game loop, so no garbage-collection stutters."
- "Gemini never writes geometry; it picks rooms from a library, then a validator guarantees playability."
- "We built it with Antigravity agents following written specs and rules."

## 6. Q&A prep
| Question | Answer |
|----------|--------|
| Why not Rapier/Unity? | Needed deterministic, fast, tiny load; box-based levels fit a custom controller |
| How do you guarantee determinism? | Fixed tick, seeded RNG, LUT trig, quantized input, hash checks every 60 ticks |
| What if the AI makes an impossible level? | Validator + repair + fallback; geometry comes from vetted prefabs |
| Performance on weak laptops? | Presets and dynamic resolution; budgets in the performance plan |
| What would you add next? | Shared ghost links, daily challenge seed, gamepad, level editor |
| How did you use AI in development? | Spec-first docs, Antigravity workflows, one workflow per session, tests as guard rails |
