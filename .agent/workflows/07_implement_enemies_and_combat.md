# Workflow 07: Enemies and combat
**Goal:** Slash, deflect and enemies (Drone, Sniper, Blade; Turret P1; Boss P2).
**Inputs:** doc 02 sections 5 and 8, doc 04 section 13. **Tasks:** T-070 to T-075.
## Steps
1. Slash hit arc over 3 ticks; reach 2.2 m, arc 100 degrees; hit-stop as a visual-only effect.
2. Enemy base: state machine Idle > Alert > Telegraph > Attack > Recover > Dead, LOS via grid raycast, activation delay 60 ticks after respawn.
3. Projectile pool (64), deflect window 9 ticks, reflected bolts kill owners.
4. Drone, Sniper (0.8 s laser telegraph), Blade (0.5 s crouch then dash).
5. Dash-kill and glass-break integration.
6. Enemy fire timing from `sectorTick` plus `fireOffset` (deterministic).
7. Turret, then Boss Drone if time allows.
## Acceptance
- All enemies die in 1 hit; telegraphs never under 0.4 s; behaviour identical across restarts; no allocations while firing.
## Verify
Tests for deflect window, timing determinism; manual play of each enemy.
