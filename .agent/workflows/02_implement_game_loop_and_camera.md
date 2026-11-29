# Workflow 02: Game loop, input and camera
**Goal:** Fixed-step loop with interpolation, pointer-lock input and a smooth FPP camera.
**Inputs:** docs 03 (sections 4, 8, 9), 09 section 8. **Tasks:** T-010 to T-015.
## Steps
1. `Loop.ts`: accumulator, DT 1/60, frame clamp 0.1 s, max 6 catch-up ticks, `timeScale`, alpha, single rAF.
2. `World` stub with `snapshotPrev()`, `tick(frame,DT)` and a placeholder player position.
3. `PointerLook.ts`: request lock with `unadjustedMovement`, fallback, sensitivity from settings, pitch clamp +-89 degrees, lock-loss event.
4. `InputSampler.ts`: key map from save binds, buttons bitmask, quantized yaw/pitch i16, fills a preallocated InputFrame.
5. `Camera.ts`: interpolated eye position, live look, FOV from settings; juice hooks stubbed.
6. Pause on `visibilitychange` and lock loss; click-to-resume overlay.
7. PerfOverlay: FPS, frame ms avg/p99, ticks per frame.
## Acceptance
- Mouse look has no perceptible lag; constant tick rate verified (60 ticks/s) at 60, 120 and 144 Hz.
- Motion is smooth at 144 Hz (no judder); no allocations in the loop (heap flat for 2 min).
## Verify
Tests: loop produces exactly N ticks for N/60 s of simulated frames; quantize/dequantize round trip. Manual: wiggle mouse, hold keys, check overlay.
