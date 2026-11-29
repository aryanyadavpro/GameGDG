# Workflow 01: Bootstrap project
**Goal:** Empty repo to a building, deployable Vite + TS + Three scaffold with core utilities.
**Inputs:** docs 03, 09; rules 00 to 03. **Tasks:** T-001 to T-006.
## Steps
1. `npm create vite` (vanilla-ts); add `three`, `@types/three`, `postprocessing`, `vitest`, `eslint`, `typescript-eslint`.
2. Enable `strict` in tsconfig; add scripts dev/build/preview/test/lint.
3. Create the folder tree from doc 03 section 2 with empty index files.
4. Implement `Config.ts` (doc 04 table, with min/max), `Rng.ts` (xorshift32), `MathUtil.ts` (sin/cos LUT 4096 entries, clamp, lerp), `Hash.ts` (FNV-1a over Float32), `EventBus.ts`, `Pool.ts`.
5. Add tokens.css and font preloads (doc 08).
6. Minimal scene: a cube, fog, renderer with DPR cap; PerfOverlay stub.
7. Add `.gitignore`, `.env.example` (GEMINI_API_KEY), README pointer to `/docs`.
8. Deploy to Vercel; record URL in `docs/00_README.md`.
## Acceptance
- `npm run build` and `npm test` pass; deployed URL loads under 3 s.
- Unit tests for Rng (same seed same sequence), Hash, LUT accuracy (error under 0.001).
## Verify
Run build, test, lint; open preview; confirm no console errors.
