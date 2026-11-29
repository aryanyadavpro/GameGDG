# 12. Task Breakdown

Priority: P0 must ship, P1 should, P2 nice. Size: S under 45 min, M 45-90 min, L 90-180 min. Each task fits one agent session. Owner: A/B/C per doc 11.
Definition of Done (all tasks): builds with no TS errors; `npm test` green; no hot-loop allocations; PerfOverlay shows 60 FPS; committed with a message `type(scope): summary`; the relevant doc updated if behaviour changed.

## Epic E0: Setup
| ID | Task | Pri | Size | Deps | Own |
|----|------|-----|------|------|-----|
| T-001 | Vite + TS strict + Three + ESLint + Vitest scaffold | P0 | S | | A |
| T-002 | Config.ts with all constants (doc 04 table) | P0 | S | T-001 | A |
| T-003 | Rng, MathUtil (LUT trig), Hash utilities + tests | P0 | S | T-001 | A |
| T-004 | EventBus + Pool utilities | P0 | S | T-001 | A |
| T-005 | tokens.css, fonts, base UI shell | P0 | S | T-001 | B |
| T-006 | Vercel deploy + preview URL | P0 | S | T-001 | C |

## Epic E1: Loop, camera, input
| T-010 | Fixed-step Loop with accumulator + alpha | P0 | M | T-001 | A |
| T-011 | PointerLook + InputSampler (quantized yaw/pitch, bitmask) | P0 | M | T-010 | A |
| T-012 | FPP Camera with interpolation + live look | P0 | M | T-010,T-011 | A |
| T-013 | Renderer setup, fog, emissive materials, resize, DPR cap | P0 | M | T-001 | B |
| T-014 | PerfOverlay (FPS, ms, calls, heap) | P0 | S | T-013 | B |
| T-015 | Pause on visibility/pointer-lock loss | P0 | S | T-011 | A |

## Epic E2: Player controller
| T-020 | Colliders + grid + AABB sweep collision | P0 | L | T-010 | A |
| T-021 | Ground movement, friction, accel, ground probe, slopes, step-up | P0 | L | T-020 | A |
| T-022 | Jump with coyote + buffer + variable height | P0 | M | T-021 | A |
| T-023 | Air control (limited add) | P0 | S | T-022 | A |
| T-024 | Slide with headroom check | P0 | M | T-021 | A |
| T-025 | Wall detection raycasts + wall-run | P0 | L | T-022 | A |
| T-026 | Wall-jump + dash charge refill | P0 | M | T-025 | A |
| T-027 | Dash (sub-stepped, charges, cooldown) | P0 | M | T-022 | A |
| T-028 | Grapple (target pick, pull, release boost) | P0 | L | T-022 | A |
| T-029 | Slow-mo integer budget + timeScale | P1 | M | T-010 | A |
| T-030 | Player state machine unit tests (jump apex, dash dist, wall-run time, speed cap) | P0 | M | T-021..T-028 | A |
| T-031 | Dev TuningPanel (live config, JSON copy) | P1 | M | T-002 | B |

## Epic E3: Levels
| T-040 | Level schema + validator (schema, counts, ids) | P0 | M | T-001 | C |
| T-041 | LevelBuilder: JSON to merged/instanced meshes | P0 | L | T-013,T-040 | C |
| T-042 | Collider build from JSON + moving platforms | P0 | M | T-020,T-040 | C |
| T-043 | Greybox R01-R06 + L1 sector 0-1 | P0 | L | T-041 | C |
| T-044 | Checkpoints, sector reset, goal portal, respawn <0.5 s | P0 | M | T-042 | A |
| T-045 | Terrain behaviours: wallrun, anchor, jumpPad, crumbling, glass, killVoid | P0 | L | T-042 | A |
| T-046 | Hazards: laser, electric, crusher (timed by tick) | P1 | M | T-045 | A |
| T-047 | L1 full greybox + par time | P0 | M | T-043 | C |
| T-048 | L2 and L3 greybox | P0 | L | T-047 | C |
| T-049 | Neon dressing pass (materials, skybox, lights) | P1 | L | T-047 | B |

## Epic E4: Ghosts
| T-060 | Recorder + Codec (delta/RLE) + round-trip tests | P0 | L | T-011 | A |
| T-061 | Replayer + GhostSim (ghostMode player) | P0 | L | T-060 | A |
| T-062 | Replay hash check + divergence handling + determinism test | P0 | M | T-061 | A |
| T-063 | Ghost pad/door logic (any/all, close delay) | P0 | M | T-061,T-045 | A |
| T-064 | GhostStore IndexedDB + 5-ghost cap + stale detection | P0 | M | T-060 | A |
| T-065 | Ghost shader + roles visuals | P0 | M | T-061 | B |
| T-066 | L2 ghost-puzzle sector tuned and playable | P0 | M | T-063,T-048 | C |
| T-067 | Pace-setter delta vs best ghost on HUD | P1 | S | T-061 | B |

## Epic E5: Combat
| T-070 | Slash + hit arc + hit-stop visual | P0 | M | T-022 | A |
| T-071 | Enemy base (state machine, LOS, telegraph) | P0 | M | T-020 | A |
| T-072 | Drone + Projectile pool + deflect | P0 | L | T-071,T-070 | A |
| T-073 | Sniper + Blade | P0 | L | T-071 | A |
| T-074 | Turret | P1 | S | T-071 | A |
| T-075 | Boss Drone | P2 | L | T-072 | A |

## Epic E6: UI
| T-080 | HUD (timer, speed, abilities, state tag, loop row) | P0 | L | T-005 | B |
| T-081 | Main Menu + Pause + Settings (persisted) | P0 | L | T-005 | B |
| T-082 | Death overlay | P0 | M | T-044 | B |
| T-083 | Level Complete + ghost comparison + rank | P0 | L | T-044 | B |
| T-084 | Level Select + Ghost Manager | P1 | L | T-064 | B |
| T-085 | Contextual tutorial prompts | P1 | M | T-045 | B |
| T-086 | Codex screens | P2 | L | T-005 | B |

## Epic E7: VFX / Audio
| T-090 | AudioEngine + SFX pool + core SFX | P0 | M | T-004 | B |
| T-091 | Speed lines, FOV kick, camera roll, bloom | P0 | M | T-013 | B |
| T-092 | Dash trail, grapple tether, slash arc, sparks | P0 | L | T-027,T-028,T-070 | B |
| T-093 | Death glitch + respawn sweep | P0 | S | T-082 | B |
| T-094 | Music stems layered by speed | P1 | M | T-090 | B |

## Epic E8: AI generator
| T-100 | Prompt + schema + serverless proxy | P1 | M | T-006 | C |
| T-101 | Validate/repair + room assembler | P1 | L | T-040 | C |
| T-102 | Offline template generator + fallback.json | P1 | M | T-101 | C |
| T-103 | Generator screen + streaming log + blueprint | P1 | L | T-101,T-005 | B |

## Epic E9: Perf, QA, demo
| T-110 | Quality presets + dynamic resolution | P0 | M | T-014 | B |
| T-111 | Shader warm-up, pool pre-warm, GC audit | P0 | M | T-092 | A |
| T-112 | Perf test pass (doc 09 section 10) | P0 | M | T-111 | C |
| T-113 | Playtest + tune loop (3 rounds) | P0 | L | T-048 | C |
| T-114 | Smoke test script + browser matrix | P0 | M | T-112 | C |
| T-115 | Demo script rehearsal + backup video + offline dist.zip | P0 | M | T-114 | C |
