# Workflow 06: Ghost recording and replay
**Goal:** Record every attempt, replay deterministically, ghost pads and doors work.
**Inputs:** doc 05 (all), rule 02. **Tasks:** T-060 to T-067.
## Steps
1. `Recorder.ts`: push InputFrame per tick into a preallocated buffer (grow in chunks at level load, never mid-run).
2. `Codec.ts`: header, delta + RLE, hash trailer; round-trip tests.
3. `GhostSim.ts` / `Replayer.ts`: pooled Player instances in ghostMode, driven by frames at `sectorTick`.
4. Hash every 60 ticks, divergence detection, "REPLAY HASH MATCH" debug value.
5. `GhostStore.ts`: IndexedDB, 5-ghost cap, stale detection by levelHash/configHash.
6. Ghost pad/door logic (any/all, 6-tick close delay).
7. Ghost shader (fresnel + scanlines), role visuals, HUD ghost row and delta vs pace-setter.
8. Make L2 sector 1 the ghost puzzle.
## Acceptance
- 10 consecutive replays have matching hashes; ghosts open doors reliably; ghost cap policy works; size under 25 KB per 150 s.
## Verify
Determinism and codec tests, live scripted bot test, manual puzzle clear.
