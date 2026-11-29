# Workflow 03: Player controller (ground, jump, slide)
**Goal:** Deterministic kinematic controller with collision on a greybox room.
**Inputs:** docs 04 (sections 2 to 7, 9), 03 section 7. **Tasks:** T-020 to T-024, T-030 (partial).
## Steps
1. `Collision.ts` + `Grid.ts`: AABB and wedge colliders, uniform grid 4 m, `query(aabb)` without allocation.
2. Axis-separated sweep with substeps (max 0.3 m per substep), skin 0.01 m.
3. `Player.ts` + `PlayerStates.ts`: states Grounded, Airborne, Slide, Dead; integration order per doc 04 section 2.
4. Ground movement (accel, friction, momentum bleed), ground probe, slopes, step-up, snap-to-ground.
5. Jump with coyote, buffer, variable height; air control limited add.
6. Slide with headroom check.
7. Render: capsule placeholder, greybox room from a hand-written JSON.
## Acceptance
- Jump apex 2.2 m +/- 0.05; coyote and buffer exact in ticks; no jitter on slopes or steps; no tunnelling at 40 m/s.
## Verify
Vitest tests for each point above; 5 minutes of manual play on greybox; determinism test (scripted input hash twice).
