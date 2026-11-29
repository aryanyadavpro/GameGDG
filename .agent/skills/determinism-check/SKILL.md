---
name: determinism-check
description: Verify that sim changes keep record and replay identical (ghost safety).
---
# Determinism check
1. Grep `src/sim` and `src/ghost` for forbidden APIs: `Math.random`, `Date`, `performance.now`, `Math.sin|cos|tan|atan2|pow|exp`, `three`, `window`, `document`.
2. Run `npm test -- determinism`. It runs 10,000 ticks twice and compares per-60-tick hashes, then records and replays through `Replayer`.
3. If it fails, bisect: disable systems one by one (order in docs/03 section 5) until hashes match, then fix the offending code (unstable sort, uninitialised state, unseeded random, float from render side).
4. Confirm yaw/pitch are quantized before the sim sees them.
5. If you changed Config defaults, expect existing ghosts to become stale (configHash); re-record the demo ghost.
