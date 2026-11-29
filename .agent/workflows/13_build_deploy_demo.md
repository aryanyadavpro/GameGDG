# Workflow 13: Build, deploy and demo prep
**Goal:** A production URL, an offline backup and a rehearsed demo.
**Inputs:** doc 14, doc 13 section 7, doc 03 section 16. **Tasks:** T-114, T-115.
## Steps
1. Production build; set env vars on Vercel; deploy; verify HTTPS and compression.
2. Create `dist.zip` and test `npx serve dist` offline.
3. Ship a preset `demo.ghost` for the puzzle sector.
4. Run the pre-demo smoke test on the demo machine and resolution.
5. Record the 60-s backup video (storyboard in doc 14).
6. Add `public/CREDITS.txt` from the asset log; update README with URL, controls and credits.
7. Rehearse the 3-minute script three times, including each fallback.
## Acceptance
Smoke test passes; backup video and offline build ready; README complete.
## Verify
Cold-cache load under 5 s; full demo run without touching dev tools.
