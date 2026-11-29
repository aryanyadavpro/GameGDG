---
name: add-enemy-type
description: Add a new enemy with state machine, telegraph, deterministic timing, visuals and tests.
---
# Add an enemy type
1. Spec it in `docs/02_GDD.md` section 8: behaviour, telegraph (at least 0.4 s), attack, weakness, 1-hit death.
2. Implement in `src/sim/Enemies/<Name>.ts` using the base state machine Idle > Alert > Telegraph > Attack > Recover > Dead. Timing from `sectorTick` + `fireOffset` only.
3. Use pooled projectiles; no allocation while firing.
4. Respect the 60-tick activation delay after respawn and the placement rules in docs/06 section 4.
5. Add a mesh/material with magenta threat language (rule 04) and a telegraph VFX.
6. Add sounds (charge, fire, death) through EventBus events.
7. Tests: deflect window, deterministic fire ticks across two runs, dies in one hit. Add to the Enemy Codex.
