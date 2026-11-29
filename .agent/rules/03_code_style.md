# Rule 03: Code style
- TypeScript `strict: true`, `noImplicitAny`, `noUncheckedIndexedAccess` off in hot paths only if justified in a comment. No `any` without a comment.
- Naming: files `PascalCase.ts` for classes, `camelCase.ts` for utilities; constants `UPPER_SNAKE` or `Config.camelCase`; units in names where unclear (`dashTimeSec`).
- Boundaries: `sim` imports only from `core` and `sim`; `render/ui/audio` read sim state and listen to events; never the reverse. `ai` and `levels` do not import `render`.
- Prefer small pure functions in `sim`; no classes with hidden global state.
- Magic numbers go to `Config.ts` (gameplay) or `tokens.css` (UI).
- Commits: `type(scope): summary` with types feat, fix, perf, refactor, test, docs, chore. Example: `feat(player): add wall-run attach rules`.
- PR/commit size: under about 400 changed lines per commit, one workflow task per commit.
- Tests live in `/tests`, named `*.test.ts`. Add or update a test for every sim behaviour.
- Comments explain why, not what. Remove dead code and console logs before commit.
