# Workflow 08: Build UI from Stitch designs
**Goal:** Convert the Stitch screens into performant HTML/CSS components wired to game state.
**Inputs:** `/design/*`, docs 08 and 09 (UI sections), rule 04. **Tasks:** T-080 to T-086.
## Steps
1. Read `/design` exports as visual references only; do not paste raw exported HTML.
2. Build shared components: Panel (chamfer + brackets), Button, Toggle, Slider, Chip, Badge, SegmentedBar, TerrainIcon sprite.
3. HUD with change-detection flush (doc 08 section 5); timer 20 Hz, other values 10 Hz.
4. Main Menu, Pause + Settings (persist to save), Death overlay, Level Complete with ghost comparison canvas.
5. Level Select, Ghost Manager, contextual prompts; Codex screens last.
6. Screen router per the flow diagram; pointer lock handling per screen.
7. Accessibility toggles and Reduced Motion.
## Acceptance
- UI matches the designs; HUD adds under 0.5 ms per frame; no layout thrash; every screen navigable by keyboard; settings persist.
## Verify
Compare screenshots to `/design`; Chrome Performance recording during play shows no layout/recalc spikes from the HUD.
