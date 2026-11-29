# Workflow 11: Performance pass
**Goal:** Meet every budget in doc 09.
**Inputs:** doc 09 (all). **Tasks:** T-110 to T-112.
## Steps
1. Measure baseline with PerfOverlay on the weakest device for L1, L2, L3.
2. GC audit: heap allocation timeline for 60 s; fix every sawtooth source.
3. Draw call and triangle audit via `renderer.info`; merge/instance as needed.
4. Quality presets (doc 09 section 5) and first-run benchmark; dynamic resolution (section 6).
5. Shader warm-up and pool pre-warm at load.
6. Bundle audit: tree-shake three, split chunks, compress assets (meshopt, KTX2), check gzip size under 8 MB.
7. Run the doc 09 section 10 checklist; record results in `docs/perf_report.md`.
## Acceptance
All checklist rows pass; p99 frame under 20 ms; heap flat; restart under 1 s.
## Verify
Re-run the checklist after any change; compare against the report.
