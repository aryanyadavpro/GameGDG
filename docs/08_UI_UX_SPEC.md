# 08. UI / UX Spec

## 1. Screen to component map (13 Stitch screens)
| # | Screen | Component file | Pri | Notes |
|---|--------|----------------|-----|-------|
| 1 | Main Menu | `ui/screens/MainMenu.ts` | P0 | 3D canyon background is the live game scene with a slow camera orbit |
| 2 | In-Game HUD | `ui/hud/Hud.ts` | P0 | Minimal; DOM updated once per frame |
| 3 | Death/Respawn | `ui/screens/Death.ts` | P0 | Shows for 24 ticks or until R |
| 4 | Level Complete + Ghost Comparison | `ui/screens/Complete.ts` | P0/P1 | Route map drawn on a 2D canvas |
| 5 | Level Select | `ui/screens/LevelSelect.ts` | P1 | 3 levels + generated card |
| 6 | AI Level Generator | `ui/screens/Generator.ts` | P1 | Blueprint on 2D canvas |
| 7 | Pause + Settings | `ui/screens/Pause.ts`, `Settings.ts` | P0 | |
| 8 | Terrain Codex | `ui/screens/CodexTerrain.ts` | P2 | Data-driven from terrain table |
| 9 | Movement Codex | `ui/screens/CodexMovement.ts` | P2 | Values read live from Config |
| 10 | Enemy/Hazard Codex | `ui/screens/CodexEnemies.ts` | P2 | |
| 11 | Training overlays | `ui/hud/Prompts.ts` | P1 | Contextual prompt system |
| 12 | Ghost Manager | `ui/screens/GhostManager.ts` | P1 | |
| 13 | Dev Tuning Panel | `debug/TuningPanel.ts` | P1 | Toggle with backtick |
Exports from Stitch live in `/design/<screen>.(html|png)`. The agent reads these as visual references and converts to components using the tokens below; it must not paste raw exported HTML into the app.

## 2. Design tokens (`ui/styles/tokens.css`)
```css
:root{
  --bg:#05070D; --panel:rgba(11,18,32,.70); --steel:#2A3547;
  --cyan:#00F0FF; --magenta:#FF2E88; --yellow:#E6FF00;
  --text:#E8F1FF; --text-dim:#7C8DA8;
  --glow-cyan:0 0 12px rgba(0,240,255,.6);
  --glow-magenta:0 0 12px rgba(255,46,136,.6);
  --glow-yellow:0 0 12px rgba(230,255,0,.6);
  --font-head:"Chakra Petch",sans-serif; --font-ui:"Rajdhani",sans-serif; --font-mono:"JetBrains Mono",monospace;
  --cut:12px; /* chamfer size */
  --t-snap:120ms;
}
.chamfer{clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));}
```
Glow via `box-shadow`/`text-shadow` on **static** elements only; for animated glows use opacity on a pre-rendered pseudo-element (cheap).
`backdrop-filter: blur(12px)` is **expensive**: use only on menu/pause panels, never on the HUD. HUD panels use a flat translucent fill.

## 3. Component inventory
Button (primary/ghost), Toggle, Slider (segmented), Dropdown, KeybindChip, StatCard, SegmentedBar, Badge/Tag, Tooltip, DataTable, Panel (chamfered + corner brackets), LevelCard, GhostCard, TerrainIcon set (SVG sprite, 19 icons), AbilityFrame (cooldown ring via conic-gradient or SVG stroke-dashoffset), RankBadge, Toast, PromptBubble.

## 4. Screen flow
```mermaid
stateDiagram-v2
  [*] --> Boot
  Boot --> MainMenu
  MainMenu --> LevelSelect: NEW RUN / LEVEL SELECT
  MainMenu --> Generator: GENERATE LEVEL
  MainMenu --> Codex
  MainMenu --> Settings
  LevelSelect --> Loading: DEPLOY
  Generator --> Loading: PLAY
  Loading --> Playing
  Playing --> Dead: hit
  Dead --> Playing: respawn
  Playing --> Paused: ESC / pointer lock lost
  Paused --> Playing: RESUME
  Paused --> Settings
  Paused --> MainMenu: QUIT
  Playing --> Complete: goal
  Complete --> LevelSelect
  Complete --> Playing: RETRY
  Complete --> GhostManager
```

## 5. HUD update strategy (performance)
- HUD DOM built once; each element has a cached reference. A `HudState` plain object is written by the sim bridge; `Hud.flush()` runs once per frame and only touches elements whose value **changed** (compare against last rendered value).
- Timer text updated at 20 Hz max (every third frame at 60 FPS), other values at 10 Hz; bars and arcs via `transform: scaleX()` / CSS variables (no layout).
- Use `transform` and `opacity` only for animation; `will-change: transform` on speed lines and bars only. No `top/left/width` animation, no layout reads in the frame loop.
- Speed lines: one fixed-position canvas or CSS radial mask with opacity bound to speed.
- Fonts preloaded (`<link rel=preload>`), `font-display: swap`.

## 6. Navigation
Menus: arrow keys / W,S + Enter / Esc, and mouse hover. Pointer lock released on any menu screen, requested on Playing. Click-to-resume overlay if lock is lost. Focus rings: 2 px cyan outline. All interactive elements reachable by Tab outside gameplay.

## 7. Accessibility and motion safety
Settings toggles: Screen Shake, FOV Kick, Camera Roll, Head Bob, Speed Lines, Chromatic Aberration, Bloom intensity, Flashing/Glitch effects (reduces death glitch to a fade), Reduced Motion (turns all off in one switch, also honours `prefers-reduced-motion`). Colour: danger is also communicated by shape (hazard stripes) not colour alone. Subtitles not needed (no speech). Text min 14 px at 1080p equivalent.

## 8. Responsive scaling
Design canvas 1920x1080. UI root uses a CSS variable `--ui-scale = min(vw/1920, vh/1080)` applied with `transform: scale()` from the center for HUD elements anchored to corners. Other aspect ratios: keep safe margins 3% from edges; ultrawide centers the HUD cluster within a 16:9 safe area; below 1280x720 shows a "window too small" hint and drops decorative scanlines.

## 9. State to UI event mapping
| Event | UI reaction |
|-------|-------------|
| PlayerDied | show Death overlay, cause icon, increment counters |
| CheckpointReached | segment fill, split toast |
| GhostSaved | ghost icon row animation |
| DashStarted/Ready | ability ring |
| LevelComplete | open Complete screen after 600 ms slow-mo |
| PromptTrigger | show contextual prompt |
