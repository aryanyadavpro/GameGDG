# Workflow 12: Playtest and tune
**Goal:** Make the movement and levels feel excellent.
**Inputs:** doc 13 (sections 3, 4), doc 02 sections 9 and 12. **Tasks:** T-113.
## Steps
1. Run the manual playtest checklist; log issues with severity.
2. Run the feel-tuning protocol: one constant at a time, 5 attempts each.
3. Check each level: par vs real clear times, deaths per sector under 8, no unfair hazard.
4. Fix S0 and S1 bugs; re-record shipped demo ghost after tuning.
5. Update Config defaults and `docs/tuning_log.md`.
6. Repeat 3 rounds with a fresh tester each time.
## Acceptance
New player clears L1 sector 0 within 60 s; no S0 or S1 open; determinism tests green after tuning.
## Verify
Determinism hash test, perf overlay during play, tester feedback notes.
