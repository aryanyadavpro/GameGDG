# Rule 00: Project context (always on)
GHOSTLOOP is a Ghostrunner-style first-person parkour-slasher for desktop browsers.
- Stack: TypeScript (strict), Vite, Three.js (WebGL2), pmndrs/postprocessing, Web Audio, vanilla TS UI overlay, Vitest.
- Collision: custom kinematic controller vs static AABB/wedge colliders with a uniform grid. Do NOT add Rapier or other physics engines.
- Signature feature: every attempt is recorded as an InputFrame stream and replayed deterministically as a ghost.
- **Read the relevant doc in `/docs` before coding.** If code and docs disagree, stop and ask, or update the doc in the same commit.
- Scope discipline: build only what the current workflow asks. No extra features, no refactors outside the task.
- Folder ownership and boundaries: see `docs/03_TECH_ARCHITECTURE.md` section 2 and `docs/11_IMPLEMENTATION_PLAN.md` section 7.
- Priority when in conflict: smoothness and feel > determinism > working demo > feature count > polish.
