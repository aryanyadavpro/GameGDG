# AGENTS.md: GHOSTLOOP entry point

Browser FPP cyberpunk parkour-slasher. Three.js + TypeScript + Vite. Deterministic 60 Hz sim, interpolated render, ghost replays of past runs.

## Read first
1. `/docs/00_README.md` (index, assumptions, glossary)
2. `/.agent/rules/*` (always on)
3. The doc named in your workflow file

## Where things are
- Specs: `/docs` (physics = 04, ghosts = 05, levels = 06, perf = 09)
- Workflows: `/.agent/workflows/NN_*.md` (run in order, one per session)
- Skills: `/.agent/skills/*/SKILL.md`
- UI references: `/design`

## Commands
```
npm install
npm run dev        # Vite dev server
npm run build      # production build
npm run preview    # serve build
npm test           # Vitest (sim, determinism, validator)
npm run lint       # ESLint + tsc --noEmit
```

## Non-negotiables
- `src/sim` is pure and deterministic: no three, DOM, Math.random, Date.now, performance.now, Math.sin/cos (use LUT).
- No allocations in tick/render/HUD flush.
- Priority: smoothness and feel > determinism > working demo > feature count > polish.
- Never break `main`; run tests before commit.

## Definition of done
Builds without TS errors, tests green, 60 FPS in PerfOverlay, no new hot-loop allocations, determinism test still passing, docs updated if behaviour changed, small commit `type(scope): summary`.
