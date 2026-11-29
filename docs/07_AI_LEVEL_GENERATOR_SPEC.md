# 07. AI Level Generator Spec (P1; must never break the demo)

## 1. User flow
1. Player opens GENERATE LEVEL, types a theme or taps a chip, sets Difficulty / Length / Enemy Density / Ghost Puzzles / Terrain Mix.
2. Click GENERATE. Streaming-style log starts immediately (client-side staged messages).
3. Client sends request to `/api/generate-level` (timeout 12 s).
4. Result is validated and repaired. Blueprint preview renders. Badge shows `PATH VALID | 0 SOFTLOCKS | EST. CLEAR mm:ss`.
5. PLAY loads the level. REGENERATE re-asks with a new seed. SAVE stores in localStorage.
6. On any failure: show `GENERATION FAILED - LOADING BACKUP SECTOR`, load `fallback.json` or the nearest cached generated level. The player never sees an error screen.

## 2. Important design rule
Gemini does **not** write geometry. It returns a high-level **level spec** (room sequence, theme, hazards, enemy types). The game assembles geometry from the prefab library (doc 06), so output is always playable-shaped.

## 3. JSON output schema (Gemini response)
```json
{
  "name": "string, max 40 chars",
  "theme": { "palette": "cyan|magenta|amber|violet", "fogDensity": 0.01-0.03, "mood": "string" },
  "sectors": [
    { "rooms": ["R01","R04","R06","R16"], "enemies": [{"room":1,"type":"drone"}], "hazards": [{"room":2,"type":"laserGrid"}] }
  ],
  "ghostPuzzle": { "enabled": true, "sector": 1 },
  "par": 120,
  "narration": "one sentence"
}
```
Constraints: exactly 3 sectors; 3 to 6 rooms each; every sector ends with `R16`; allowed room IDs only R01 to R16 (R15 only in the last sector); enemy types: drone, sniper, blade, turret; hazard types: laserGrid, electricFloor, crusher, crumbling.
Use Gemini `responseMimeType: "application/json"` with `responseSchema` to enforce structure.

## 4. Prompt template
**System:** You are a level designer for GHOSTLOOP, a Ghostrunner-style parkour game. You only output JSON matching the schema. You never output geometry. Rules: sectors teach one mechanic then combine; do not place two hazard rooms back-to-back at difficulty below 0.5; the first room of sector 0 is always R01 or R16; include at most one sniper per sector; room R10 appears only if ghostPuzzle.enabled and only in the sector named.
**User:** Theme: "{theme}". Difficulty: {0..1}. Length: {short|medium|long} (rooms per sector 3/4/6). Enemy density: {0..1}. Ghost puzzles: {bool}. Preferred terrain: {list}. Room catalog: {id: name: teaches, one line each}. Seed: {int}.

## 5. Validation and repair
1. Parse JSON; strip code fences; on failure retry once with "return only valid JSON".
2. Schema check (types, enums, counts).
3. Repair: unknown room > replace with R01; missing R16 > append; R15 in non-final sector > replace with R08; too many enemies > truncate to density cap; invalid hazard room index > drop.
4. Assemble: chain rooms by connectors, offset each room so `out` meets next `in`; auto-insert R01 spacer if bounds overlap.
5. Run the level validator (doc 06 section 8).
6. If reachability fails: swap the failing room for a safer one (R01/R02) and re-run, max 3 iterations; else fallback.

## 6. Reachability solver
Coarse **movement graph search**: nodes = (room entry, charges state); edges allowed per room by a table of "ability needs" (e.g., R06 needs dash or grapple; R04 needs speed >= 6; R07 needs grapple; R11 needs wind). The player always has all abilities except where a room is flagged locked-by-design, so rooms are reachable by construction if connectors align. Then run a **headless bot check (P2)**: scripted input along the checkpoint path, assert it reaches the gate in the sim under 2x `par`.

## 7. Difficulty / length / density mapping
| Slider | Mapping |
|--------|---------|
| Difficulty 0..1 | hazard rooms per sector = round(0..2), timed hazard period 180..90 ticks, drone fire rate 2.4..1.4 s |
| Length | rooms per sector 3 / 4 / 6 |
| Enemy density 0..1 | enemies per combat room = 0..4 |
| Ghost puzzles | include R10 in sector 1 |
| `par` | sum of room par table x 1.15 |

## 8. Timeout and fallback
Client timeout 12 s; server timeout 10 s; 1 retry only on JSON parse failure. Fallback chain: last successful generated level (cached) > `fallback.json`. A generated level that fails validation is never played.

## 9. Safety checks
Theme text capped at 80 characters, stripped of control characters, placed in the user message as data only. Output never executed or injected as HTML; `name` and `narration` rendered with `textContent`. Moderation: if the API flags the theme, use a neutral theme. Rate limit client to 1 request per 5 s.

## 10. API key handling
`GEMINI_API_KEY` is a server env var read only in `api/generate-level.ts`. The client never sees it. For local dev, a `.env.local` file is allowed and git-ignored. If no key is configured, the screen still works using offline template generation (deterministic from the seed and theme hash), so the demo never depends on network.

## 11. Latency-hiding UX
The terminal log advances through staged messages on a timer while the request runs (`parsing theme...`, `assembling rooms...`, `placing terrain...`, `placing enemies...`, `validating reachable path...`). Blueprint draws room-by-room after the response arrives (about 80 ms per room). Show a segmented progress bar and scanning line.

## 12. Test cases
| # | Case | Expected |
|---|------|----------|
| 1 | Valid theme, valid JSON | Level plays |
| 2 | Invalid JSON | Retry, then fallback |
| 3 | Unknown room id | Repaired to R01 |
| 4 | Missing R16 | Appended |
| 5 | Timeout | Fallback in under 13 s |
| 6 | No API key | Offline template level |
| 7 | Prompt injection in theme | Ignored; schema enforced |
| 8 | Overlapping rooms | Spacer inserted |
| 9 | Unreachable room | Swapped, revalidated |
| 10 | 10 rapid clicks | Rate-limited |
