# Rule 01: Performance (hard rules)
1. Fixed timestep 60 Hz sim with accumulator; render interpolated by alpha. Never use variable dt in `sim/`.
2. **No allocations in the hot loop** (tick, render, HUD flush): no `new`, object/array literals, closures, spread, `.map/.filter/.forEach` with lambdas, template strings, `Array.from`.
3. Use module-level scratch vectors, typed arrays and indexed `for` loops.
4. Pool everything transient: bullets, particles, shards, decals, events, ghosts.
5. Budgets: under 150 draw calls, under 500k triangles, 16.6 ms frame (6 JS / 10 GPU). Check `renderer.info` after any render change.
6. Merge static geometry by material; use InstancedMesh for repeated parts; max 2 real-time lights; at most one low-res shadow map.
7. Respawn never reloads assets; it resets pooled state.
8. UI: update DOM only when values change, once per frame; animate with `transform`/`opacity`; no layout reads in the loop; no `backdrop-filter` on the HUD.
9. Warm up shaders and pools at load.
10. Run the `three-perf-checklist` skill before finishing any render or UI task.
