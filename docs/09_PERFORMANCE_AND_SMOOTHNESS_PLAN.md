# 09. Performance and Smoothness Plan

## 1. Budget table
| Resource | Budget | Measure with |
|----------|--------|--------------|
| Frame time total | 16.6 ms (6 ms JS, 10 ms GPU) | PerfOverlay, DevTools |
| Sim tick | under 1.5 ms | `performance.now` around tick |
| Render CPU (three) | under 3 ms | renderer.info + timing |
| UI flush | under 0.5 ms | timing |
| Draw calls | under 150 | `renderer.info.render.calls` |
| Triangles | under 500k | `renderer.info.render.triangles` |
| Textures | under 64 MB GPU | `renderer.info.memory` |
| JS heap growth | 0 over 5 min | DevTools Memory |
| GC pause | under 4 ms | Performance panel |
| Download size | under 8 MB gz | build report |

## 2. Profiling workflow
1. In-game PerfOverlay (` key): FPS, frame ms (avg, p99), sim ms, draw calls, triangles, heap MB, dynamic-res scale, tick catch-up count.
2. Chrome DevTools Performance: record 10 s of play; look for long tasks over 8 ms, GC events, layout/style recalcs.
3. Memory: allocation timeline for 60 s; expect a flat line, any sawtooth = allocation in the hot loop.
4. Spector.js: inspect draw calls, redundant state changes, overdraw.
5. Test on the weakest target device (integrated GPU) at 1080p and a 4K display.

## 3. GC-avoidance rules (hot loop = tick + render + HUD flush)
- No `new`, no `{}`/`[]` literals, no closures/arrow functions created, no spread/rest, no `.map/.filter/.forEach` with lambdas, no string concatenation or template strings, no `Array.from`.
- Use module-level scratch `Vector3`/numbers, typed arrays and indexed loops.
- Pools for bullets, particles, shards, decals, events; reset in place.
- Strings for HUD built only when the value changes.
- Never `console.log` in the hot loop in production.

## 4. Asset optimisation pipeline
Geometry: modular boxes + InstancedMesh; merge static meshes by material (BufferGeometryUtils.mergeGeometries); GLB through `gltf-transform optimize --compress meshopt --texture-compress ktx2`. Textures: KTX2/Basis, power of two, max 1024, atlas for kit pieces; emissive via small textures or vertex colors. Neon look through emissive + bloom, not many lights (max 2 real lights). Fonts subset to Latin. Audio: 96 kbps ogg, short loops.

## 5. Quality presets
| Setting | Low | Med | High | Ultra |
|---------|-----|-----|------|-------|
| Render scale | 0.6 to 0.75 dyn | 0.75 to 1 dyn | 1 dyn (min 0.8) | 1 fixed |
| Pixel ratio cap | 1 | 1.25 | 1.5 | 2 |
| Bloom | off (emissive only) | half-res | half-res | full-res |
| Chromatic aberration | off | pulse only | on | on |
| Shadows | off | off | 1024 map | 2048 map |
| Fog | on | on | on | on |
| Particles max | 512 | 1024 | 2048 | 4096 |
| Visible ghosts | 2 | 3 | 5 | 5 |
| Antialias | off (FXAA in post if cheap) | FXAA | SMAA | SMAA |
| Draw distance | 120 m | 180 m | 260 m | 400 m |
Default: auto-pick at first run by a 3-second benchmark (average frame time) then adjust dynamic res.

## 6. Dynamic resolution algorithm
```
every 30 frames: avg = mean(frameMs over last 30)
if avg > 17.5 and scale > minScale:  scale = max(minScale, scale - 0.05)
elif avg < 13.5 and scale < maxScale: scale = min(maxScale, scale + 0.025)
apply: renderer.setPixelRatio(basePR*scale) only when |delta| >= 0.05, with a 2 s cooldown
```
Never change scale during dash or slow-mo transitions. Hysteresis prevents oscillation.

## 7. Loading strategy
Boot: tiny HTML shell + inline CSS loading bar. Load order: core JS (under 400 KB gz three tree-shaken) > UI fonts > first level JSON + textures > audio (lazy, after first interaction). Level data embedded in the JS chunk for L1. Other levels lazy-fetched during L1 play. `await renderer.compileAsync()` (or warm-up render of every material off-screen) during load to avoid first-use shader hitches. Pre-warm particle and ghost pools.

## 8. Input latency measures
Mouse look applied per rendered frame with raw movement; `PointerLock unadjustedMovement`; no CSS backdrop-filter over the canvas during play; `desynchronized: true` canvas context hint where available; present frames via `requestAnimationFrame` only; avoid `setTimeout` loops; disable page scroll/context menu/selection; prefer `renderer.setAnimationLoop` once.

## 9. Smoothness techniques checklist
- [ ] Fixed 60 Hz sim + interpolated render
- [ ] Frame time clamp 0.1 s, max 6 catch-up ticks
- [ ] Instant respawn without asset reload
- [ ] Shader warm-up at load
- [ ] No visible texture streaming
- [ ] Hit-stop is visual only
- [ ] Tab-visibility pause (pause on `visibilitychange`)
- [ ] Display refresh independence tested at 60/120/144 Hz

## 10. Performance test checklist and thresholds
| Test | Pass |
|------|------|
| 5 min play L3, no stalls | p99 frame under 20 ms |
| Memory flat | heap growth under 5 MB / 5 min |
| 100 restarts in a row | no memory growth, restart under 1 s |
| 5 ghosts active | sim under 1.5 ms |
| Low preset on iGPU | 60 FPS held |
| 144 Hz monitor | smooth, no judder |
| Cold load on throttled "Fast 3G" | usable bar, game starts under 20 s (not a hard target) |
Fail = fix before feature work continues.
