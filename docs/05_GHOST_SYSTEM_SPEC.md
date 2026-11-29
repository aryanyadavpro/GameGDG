# 05. Ghost System Spec

## 1. Principle
A ghost is the **same sim code** (`Player` + world rules) fed a recorded `InputFrame` stream, starting from the exact same state. Nothing is baked as positions. This keeps ghosts interacting with pads, doors and moving platforms correctly.

## 2. InputFrame
| Field | Type | Notes |
|-------|------|-------|
| buttons | u16 | bitmask (doc 03 section 9) |
| yaw | f32 -> quantized i16 | 0..65535 maps 0..2pi |
| pitch | f32 -> quantized i16 | -pi/2..pi/2 maps full i16 |
**The sim must use the quantized-then-dequantized yaw/pitch even for the live player** so record and replay see identical numbers. (Quantize in `InputSampler`.)

## 3. Recording format (binary, little endian)
Header (24 bytes): magic `GLG1` (4), version u16, tickRate u16, levelHash u32, sectorId u16, startTick u32, tickCount u32, configHash u32, resultFlags u8, reserved.
Body: RLE of frames. Each run: `count u8 (1..255)`, `buttons u16`, `dyaw i8 | escape`, `dpitch i8 | escape`.
- yaw/pitch stored as **delta vs previous frame** in quantized units; if |delta| > 127, emit escape byte `0x80` followed by absolute i16.
- A run repeats while buttons unchanged and deltas are zero.
**Size estimate:** raw 6 B/tick x 60 x 150 s = 54 KB. Delta + RLE typically 2 to 3 B per tick, about 20 KB per 150 s. 5 ghosts x 3 sectors x 20 KB = 300 KB max per level. Fine for IndexedDB.
Checkpoint trailer: replay hash every 60 ticks (u32) for divergence detection, plus final state hash.

## 4. Deterministic replay design
- Start state = full player state snapshot at sector start (checkpoint): pos, vel, state, timers, charges, energy. The checkpoint stores it; the ghost header stores `startTick`.
- Replayer feeds frame `i` at world tick `startTick + i`. The world has a **ghost slot list**; each ghost is a `Player` instance in `ghostMode` (no kill, no collisions with the player, but reads terrain colliders and triggers switch pads).
- Pooled `Player` objects (5). Tick order: Player, then ghosts 0..4 (fixed).
- World-wide time scale affects ghosts identically (accumulator).
- Enemies and hazards are deterministic functions of tick and seeded RNG (`Rng` seeded by `levelSeed ^ sectorId`). Randomness is consumed in a fixed order.
- Dynamic world state (doors, crumbling platforms) is reset to the sector-start state on every respawn.

## 5. Tick sync
Sector clock starts at 0 on sector entry. Both live player and ghosts use `sectorTick`. Restart resets `sectorTick` to 0 and re-seeds RNG. Time-dilation fields use per-entity tick parity from `sectorTick`.

## 6. Ghost-world interaction
- **Switch pad:** `held = playerOnPad || any ghost on pad`. Overlap checked each tick in system order. Door open if any linked pad held. Door state changes are tick-quantized with a 6-tick close delay (0.1 s) to avoid flicker.
- Ghosts ignore hazards and enemies (they can pass lasers); this keeps replays valid even after enemies die differently. **Design rule:** puzzles requiring a ghost to be safe use this fact; a ghost that would have died never dies on replay (it plays the full recording).
- Ghost kills do not count; enemies are not affected by ghosts.
- Ghosts do not block the player (no collision), but are visible and tagged.

## 7. Ghost roles
| Role | Behaviour | UI |
|------|-----------|----|
| Race | Plays from sector start; HUD shows delta vs it | Cyan ghost, tag GHOST 03 |
| Puzzle Helper | Plays; counted for pads/doors | Cyan with ring |
| Pace-Setter | Best-time clear ghost; faint yellow trail ahead | Yellow-tinted |
Default role: best clear = Pace-Setter; others = Puzzle Helper. Changeable in Ghost Manager.

## 8. Five-ghost cap policy
Keep per level+sector at most 5. When adding the 6th: drop the oldest that is neither best-clear nor pinned. Pinned/challenge ghosts survive. Deaths and clears both create ghosts; only clears can be pace-setter.

## 9. Storage
IndexedDB store `ghosts`, key `levelId:sectorId:slot`, value `{meta, buffer}`. `meta`: time, deathCause, role, active, createdAt, levelHash. If `levelHash` or `configHash` differ from the current build, the ghost is marked **stale** and disabled (never silently replayed).

## 10. Divergence detection
Every 60 ticks compare hash of the ghost's player state with the stored trailer hash. On mismatch: mark ghost `diverged`, fade it out, log `ghost.diverged` with tick, and show a debug warning. This is also the determinism test.

## 11. Hash check test
`tests/determinism.test.ts`: headless world, run recorded input of 10,000 ticks twice, assert identical per-60-tick hashes. A second test records from a live scripted bot and replays through `Replayer`. In-game debug indicator "REPLAY HASH MATCH: OK" reads the last comparison.

## 12. Failure modes
| Failure | Cause | Handling |
|---------|-------|----------|
| Hash mismatch | forbidden API in sim, config tuned | disable ghost, warn |
| Stale ghost | level or config edited | mark stale, offer delete |
| Corrupt buffer | IDB issue | try/catch, discard |
| Cross-browser trig diffs | Math.sin differences | use LUT trig in sim only |
| Slow replay on weak device | 5 extra players | players are cheap, but cap render of ghosts to 3 shown at once on Low preset |
