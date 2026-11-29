# Workflow 04: Wall-run, wall-jump, dash, grapple, slow-mo
**Goal:** The full Ghostrunner movement kit, tuned and tested.
**Inputs:** docs 04 (sections 8, 10 to 13, 16), 02 section 4. **Tasks:** T-025 to T-029, T-031, T-030.
## Steps
1. Wall detection raycasts and attach rules; wall-run state with timer, gravity scale, stick force; camera roll hook.
2. Wall-jump at 45 degrees; dash charge refill; reattach lock.
3. Dash (sub-stepped, charges, cooldown, exit speed, glass break and enemy kill hooks).
4. Grapple: target cone selection, LOS check, pull, release boost, tether data for VFX.
5. Slow-mo integer tick budget and `timeScale`.
6. Dev TuningPanel (backtick): sliders bound to Config, reset, copy JSON, flags level as tuned.
7. Add `docs/tuning_log.md`.
## Acceptance
- Wall-run never exceeds 150 ticks; dash covers 8 m +/- 0.1 in 11 ticks; grapple reaches anchors at 30 m; speed never exceeds 40 m/s.
- A route chaining run > wall-run > wall-jump > dash > grapple is completable by a human in under 15 s.
## Verify
Tests for edge cases in doc 04 section 16; playtest per doc 13 section 4; determinism hash still green.
