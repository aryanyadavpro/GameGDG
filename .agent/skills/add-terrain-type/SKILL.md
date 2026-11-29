---
name: add-terrain-type
description: Add a new terrain object (collision, behaviour, visuals, schema, validation, codex entry).
---
# Add a terrain type
1. Define the schema entry in `docs/06_LEVEL_AND_TERRAIN_SPEC.md` section 3 (fields, collision, kills, ghost interaction, visual).
2. Add the type to `levels/schema.ts` and `validator.ts` (required fields, limits).
3. Implement behaviour in `src/sim/Terrain/<Type>.ts`: pure, tick-based, deterministic; register in the system order (docs/03 section 5).
4. Add rendering in `LevelBuilder.ts` using the colors from rule 04; use instancing for repeats.
5. Hook events (sound, VFX) through the EventBus; no direct audio/render calls from sim.
6. Add a unit test (behaviour and determinism) and one greybox fixture level.
7. Add a Codex entry (icon + stats) and update `docs/02_GDD.md` section 7 table.
