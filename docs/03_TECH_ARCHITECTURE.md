# 03. Technical Architecture

## 1. Stack decisions
| Area | Decision | Why |
|------|----------|-----|
| Language | TypeScript (strict) | Catch bugs fast; agents produce safer code |
| Bundler | Vite | Instant HMR, small output, easy deploy |
| Renderer | Three.js (latest stable, WebGLRenderer) | Required; WebGL2 is the most compatible. Skip WebGPU for risk |
| Post FX | pmndrs/postprocessing (selective bloom, chromatic aberration, vignette) | Merges passes into fewer draws |
| Collision | **Custom kinematic capsule vs static AABB/wedge colliders** with a uniform-grid broadphase. `three-mesh-bvh` only for raycasts (grapple, LOS) | Deterministic, fast, predictable; levels are box-based so AABB suffices. **Rapier is NOT used**: WASM adds size and load time, and its cross-browser determinism is a risk for ghosts |
| Architecture | Light component-based entities with typed arrays for hot data; no heavy ECS lib | Minimal overhead, easy for agents |
| Audio | Web Audio API, pre-decoded buffers, voice pool | Low latency |
| UI | HTML/CSS overlay + vanilla TS components (no framework) | Zero runtime cost; state pushed via event bus once per frame |
| Persistence | localStorage (settings), IndexedDB (ghosts, binary) | Simple and robust |
| AI | Gemini API via serverless proxy (Vercel function) with env key; local `.env` client key allowed in dev only | Key never shipped to the browser in production |
| Hosting | Vercel (primary), Netlify/GitHub Pages (backup) | One-command deploy |
| Tests | Vitest (sim, determinism, validator), Playwright smoke (P2) | Sim is pure TS, easy to test headless |

## 2. Folder structure
```
src/
  main.ts                 // boot, wiring
  core/
    Game.ts               // state machine: Boot, Menu, Loading, Playing, Paused, Dead, Complete
    Loop.ts               // fixed-step accumulator + render loop
    Config.ts             // tunable constants (see doc 04 table)
    EventBus.ts           // typed pub/sub, preallocated payloads
    Pool.ts               // generic object pool
    Rng.ts                // seeded xorshift32
    MathUtil.ts           // sin/cos LUT, clamp, lerp (no Math.sin in sim)
    Hash.ts               // FNV-1a over state floats
  sim/                    // PURE, no three.js, no DOM. Deterministic.
    World.ts              // owns entities, colliders, tick()
    Player.ts, PlayerStates.ts
    Collision.ts, Grid.ts, Raycast.ts
    Enemies/*.ts, Projectiles.ts
    Terrain/*.ts          // one file per terrain behaviour
    GhostSim.ts           // a Player instance driven by recorded input
    Checkpoints.ts, Scoring.ts
  input/
    InputSampler.ts       // keys/mouse -> InputFrame
    PointerLook.ts        // pointer lock, raw mouse, per-render-frame look
  render/
    Renderer.ts, Camera.ts (FPP + interpolation + juice)
    LevelBuilder.ts       // JSON -> meshes (instanced/merged)
    Materials.ts          // neon emissive materials, ghost shader
    Post.ts, Vfx/*.ts, Decals.ts
  audio/ AudioEngine.ts, Sfx.ts, Music.ts
  ghost/ Recorder.ts, Codec.ts, Replayer.ts, GhostStore.ts
  levels/ schema.ts, validator.ts, prefabs/*.json, levels/*.json, fallback.json
  ai/ generator.ts, prompt.ts, repair.ts, solver.ts
  ui/ screens/*.ts, components/*.ts, hud/Hud.ts, styles/tokens.css
  save/ Save.ts
  debug/ PerfOverlay.ts, TuningPanel.ts, DebugDraw.ts
tests/ sim.test.ts, determinism.test.ts, validator.test.ts
api/generate-level.ts     // serverless proxy
public/ models, textures(ktx2), audio, fonts
```
**Boundary rule:** `sim/` imports nothing from `render/`, `ui/`, `audio/`, DOM or three. Render reads sim state; sim emits events.

## 3. Module diagram
```mermaid
flowchart LR
  Input[InputSampler] --> Loop
  Loop[Loop: fixed step] --> Sim[sim/World]
  Sim --> Events[EventBus]
  Sim --> State[(Prev/Curr state buffers)]
  State --> Render[render/Camera+Level]
  Events --> Audio
  Events --> UI[HUD/Screens]
  Events --> Vfx
  Rec[Recorder] --- Input
  Rec --> Store[GhostStore IDB]
  Store --> Replayer --> Sim
  Level[levels JSON] --> Sim
  Level --> Render
  AI[ai/generator] --> Level
```

## 4. Game loop (fixed step + interpolation)
```ts
const DT = 1 / 60;
let acc = 0, last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  let frameTime = Math.min((now - last) / 1000, 0.1); // clamp spiral of death
  last = now;
  acc += frameTime * world.timeScale;       // slow-mo scales accumulator, NOT dt
  input.applyLook();                        // mouse look applied per render frame
  while (acc >= DT) {
    const f = input.sample(world.tick);     // fills a preallocated InputFrame
    recorder.push(f);
    world.snapshotPrev();                   // copy curr -> prev (typed arrays)
    world.tick(f, DT);                      // fixed DT always
    acc -= DT;
  }
  const alpha = acc / DT;
  camera.update(world, alpha, input.look);  // interpolate pos; look is live
  renderer.render(alpha);
  ui.flush();                               // at most once per frame
}
```
Slow-mo: `world.timeScale = 0.3` makes fewer ticks per real second. The sim never sees variable dt, so determinism holds. Ghosts replay the same tick count, so they are slowed identically.

## 5. Entities and ECS
- Entity = integer id + component arrays in structure-of-arrays form (`Float32Array` for pos/vel, `Uint8Array` for flags). Pooled; `alive` flag, never `new` in tick.
- Systems are plain functions executed in a **fixed order**: Input > Player > Ghosts > MovingPlatforms > Enemies > Projectiles > Hazards > Switches/Doors > Checkpoints > Events.

## 6. Player state machine
```mermaid
stateDiagram-v2
  [*] --> Grounded
  Grounded --> Airborne: leave ground / jump
  Grounded --> Slide: C + speed > 6
  Slide --> Grounded: timeout / release
  Slide --> Airborne: jump / edge
  Airborne --> WallRun: wall contact + W + speed > 6
  WallRun --> Airborne: timeout 2.5s / release / wall ends
  WallRun --> Airborne: wall-jump
  Airborne --> Grapple: E + anchor in range
  Grapple --> Airborne: release / reach / jump
  Airborne --> Dash: Shift + charge
  Grounded --> Dash: Shift + cooldown ok
  Dash --> Airborne: 0.18s end
  Grounded --> Dead: hit
  Airborne --> Dead: hit
  WallRun --> Dead: hit
  Dead --> Grounded: respawn
```

## 7. Collision approach
- Colliders: axis-aligned boxes and wedge ramps, stored in a **uniform grid (cell 4 m)** built at level load. Static only, except moving platforms (kinematic AABBs updated in system order, carry velocity applied to riders).
- Player: capsule approximated as a vertical box swept with axis-separated resolution (X, Z, then Y), max 3 substeps when speed x DT exceeds 0.3 m. Details in doc 04.
- Raycasts (grapple, LOS, wall detection): ray vs grid AABBs, own implementation; BVH only for render-side picking if needed.

## 8. Camera
Position = interpolated player eye (`lerp(prev, curr, alpha)`). Orientation = live yaw/pitch from `PointerLook` (not tick-bound). Additive juice layer: FOV kick, roll, bob, shake, each smoothed with exponential damping using real frame dt (render side only, not recorded).

## 9. Input
`PointerLook`: `requestPointerLock({unadjustedMovement:true})`, fallback without option; on `pointerlockchange` loss, pause game. `InputSampler` builds `InputFrame {buttons:u16, yaw:f32, pitch:f32}` per tick from current key state and the live look angles. Keybinds remappable from save data. Buttons bitmask: FWD=1, BACK=2, LEFT=4, RIGHT=8, JUMP=16, SLIDE=32, DASH=64, SLASH=128, GRAPPLE=256, SLOWMO=512, DEFLECT=1024.

## 10. Event bus
Typed events (`PlayerDied`, `CheckpointReached`, `DashStarted`, `Kill`, `LevelComplete`, `GhostSaved`...). Event payload objects come from pools; consumers must not retain them.

## 11. Asset pipeline
Modular boxes and instanced kit pieces generated in code first. GLB models (if any) compressed with `gltf-transform` (meshopt + KTX2). Textures: KTX2/Basis, atlas, max 1024. Fonts: self-hosted woff2 subsets. Audio: ogg/mp3, decoded at load.

## 12. Memory and pooling
Preallocated pools: bullets 64, particles 2048 (GPU-instanced), decals 64, ghosts 5, shards 128. No `new` / array literals / closures / spread in `tick()` or `render()`. Vectors: module-level scratch objects.

## 13. Rendering pipeline
Static level merged by material into few meshes; repeated kit parts as InstancedMesh. One baked-looking lighting rig: emissive materials + one low-res directional shadow map (optional on High) + fog. Bloom threshold selective via emissive layer. Dynamic resolution (doc 09).

## 14. Audio engine
`AudioContext` resumed on first click. Buffers pre-decoded. Voice pool of 24. Master > music bus + sfx bus (+ low-pass node for slow-mo). Music stems synced by `AudioContext.currentTime`.

## 15. Save system
```
settings: {sens, fov, toggles{shake,blur,ghosts,speedLines,physHud,roll,fovKick}, quality, vol{master,music,sfx}, binds{}}
progress: {levels:{id:{bestTime,bestScore,rank,deaths}}, tutorialSeen:{}}
ghosts (IndexedDB): key level:sector:slot -> ArrayBuffer (see doc 05)
```
Versioned with a `schema` number; migrate or reset on mismatch.

## 16. Build and deploy
`npm run dev`, `npm run build` (Vite, esbuild minify, manual chunks: three, game), `npm run preview`, `npm test`. Deploy to Vercel (`vercel --prod`); set `GEMINI_API_KEY` env var for `api/generate-level.ts`. Enable gzip/brotli (default on Vercel). Backup: `dist/` zipped on a USB stick for offline demo.
