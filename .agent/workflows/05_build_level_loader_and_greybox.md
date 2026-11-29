# Workflow 05: Level loader and greybox levels
**Goal:** JSON levels become collision + meshes, with checkpoints, sectors, respawn and terrain behaviours.
**Inputs:** doc 06 (all), doc 04 section 14 to 15. **Tasks:** T-040 to T-048.
## Steps
1. `schema.ts` + `validator.ts` (doc 06 sections 2, 8).
2. `LevelBuilder.ts`: merge static boxes by material, InstancedMesh for repeated kit parts, grey material with cyan edge lines.
3. Build colliders and moving platforms from JSON.
4. Checkpoint gates, sector reset of dynamic state, goal portal, respawn under 0.5 s without asset reload.
5. Terrain behaviours: wall-run surface, anchors, jump pad, crumbling, glass, kill void; then lasers, electric floor, crusher (tick-based timing).
6. Prefab room JSONs R01 to R16; greybox L1 then L2, L3.
7. Record par times.
## Acceptance
- L1 completable; restart under 1 s; 100 restarts without memory growth; validator rejects bad fixtures.
## Verify
Validator tests, integration test loading every level, manual clear of L1.
