# Workflow 10: AI level generator
**Goal:** Theme text to a validated, playable level with guaranteed fallback.
**Inputs:** doc 07, doc 06 sections 6 and 8. **Tasks:** T-100 to T-103.
## Steps
1. `api/generate-level.ts`: serverless proxy, Gemini with `responseMimeType` JSON and `responseSchema`, 10 s timeout, key from env.
2. `prompt.ts`: system + user templates, room catalog injection, theme sanitization (80 chars).
3. `repair.ts`: parse/strip fences/retry once, schema check, room repairs.
4. `generator.ts`: assemble rooms by connectors, spacer insertion, run validator, up to 3 repair swaps.
5. Offline template generator seeded by theme hash; `fallback.json`.
6. Generator screen: staged streaming log, blueprint canvas, validation badge, PLAY/REGENERATE/SAVE.
7. Rate-limit client (1 per 5 s); cache the last good level.
## Acceptance
- 50 random seeds produce valid levels offline; invalid output never reaches play; failure shows the backup message and loads a level in under 13 s.
## Verify
Doc 07 test cases 1 to 10; network-off test.
