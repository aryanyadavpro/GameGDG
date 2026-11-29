# Rule 02: Determinism (required for ghosts)
Same start state + same InputFrame stream = same result, always.

## Forbidden in `src/sim/**` and `src/ghost/**`
`Math.random`, `Date.now`, `new Date`, `performance.now`, `requestAnimationFrame` timing, `Math.sin/cos/tan/atan2/pow/exp` (use `MathUtil` LUT or polynomial versions), `Array.prototype.sort` without a total-order comparator (use stable id tie-breaks), iteration over `Set`/`Map` where order matters (use arrays), any import of `three`, DOM or `window`, float values from the render side (camera roll, shake), localStorage reads mid-tick.

## Required
- Fixed DT = 1/60 constant; slow-mo only scales the accumulator.
- Seeded `Rng` (xorshift32) seeded by `levelSeed ^ sectorId`; call order fixed.
- Systems run in the fixed order of `docs/03` section 5; entities iterate by ascending id.
- Yaw/pitch are quantized to i16 in `InputSampler` and the live player uses the dequantized values.
- Timers are integer tick counters, not float seconds, where they affect outcomes.
- Config changes mid-run mark the level "tuned" and invalidate ghosts (configHash).
- Every sim change must keep `tests/determinism.test.ts` green.
