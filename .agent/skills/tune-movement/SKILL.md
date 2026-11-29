---
name: tune-movement
description: Tune movement constants safely using the dev panel, a benchmark ghost and a log.
---
# Tune movement
1. Record a benchmark route (30 s) as a ghost before changing anything.
2. Open TuningPanel (backtick). Change exactly one constant (see docs/04 section 1 for ranges).
3. Play 5 attempts of the same route; note snappier / same / worse; check the speed cap and wall-run timer still behave.
4. Keep changes inside min/max. If a change needs a value outside the range, update the doc and the unit tests in the same commit.
5. Commit the winning values to `Config.ts` and append them to `docs/tuning_log.md` with a one-line reason.
6. Run `npm test` (jump apex, dash distance, wall-run time) and `determinism-check`; re-record ghosts because configHash changed.
