# Workflow 09: VFX, audio and juice
**Goal:** Make movement feel great without hurting performance.
**Inputs:** doc 10, doc 09, doc 08 section 7. **Tasks:** T-090 to T-094.
## Steps
1. `AudioEngine`: context resume on gesture, buffer decode at load, voice pool 24, buses, low-pass for slow-mo, synth fallback.
2. Implement the SFX list (doc 10 section 1) wired to EventBus.
3. Camera juice: FOV kick, wall-run roll, minimal bob, shake; each toggleable.
4. VFX: speed lines, dash trail + chromatic pulse, grapple tether, slash arc, sparks, death glitch, bloom; all pooled.
5. Music stems with speed-driven layering.
6. Hit-stop visual freeze.
## Acceptance
- All effects respect toggles and quality presets; frame time cost under 1.5 ms combined on High; zero new allocations per frame.
## Verify
`three-perf-checklist` skill; toggle each setting; run the motion-safety check (Reduced Motion disables all motion effects).
