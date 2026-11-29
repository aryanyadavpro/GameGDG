---
name: three-perf-checklist
description: Audit a render, UI or VFX change against GHOSTLOOP performance budgets before finishing a task.
---
# Three.js performance checklist
1. Open the game with PerfOverlay (backtick). Note FPS, frame ms avg/p99, draw calls, triangles, heap.
2. Targets: 60 FPS, p99 under 20 ms, calls under 150, triangles under 500k, heap flat.
3. Record 60 s in the DevTools Memory allocation timeline. A sawtooth means allocation in a hot loop: find it (`new`, literals, closures, string building) and pool or hoist it.
4. Check `renderer.info`: if calls rose, merge static meshes or use InstancedMesh.
5. Confirm no new real-time lights, no per-frame geometry/material creation, no `backdrop-filter` on the HUD.
6. Toggle quality presets Low to Ultra; verify the effect degrades or disables correctly.
7. Report the before/after numbers in the commit message.
