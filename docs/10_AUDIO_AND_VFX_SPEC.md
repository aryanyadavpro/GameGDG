# 10. Audio and VFX Spec

## 1. Sound event list
| Event | Trigger | Sound | Notes |
|-------|---------|-------|-------|
| footstep | every 0.35 m grounded travel | metal step | surface-variant, pitch +-5% |
| jump | jump start | short whoosh | |
| land | landing, volume by fall speed | thud | |
| slide | slide loop | scrape loop | pitch by speed |
| wallrun | loop while wall-running | rubber-squeal + hum | |
| walljump | wall-jump | kick + whoosh | |
| dash | dash start | sharp air-cut + sub hit | + chromatic pulse |
| dashReady | cooldown ends | tiny blip | |
| grappleFire | E | zap + tether sing | |
| grappleHit | anchor lock | clank | |
| slash | RMB | blade swish | |
| kill | enemy dies | cut + glitch pop | + hit-stop |
| deflect | LMB timed parry | bright ping | |
| blockClash | LMB sustained guard | metallic clash | |
| bolt | enemy fire | charge up, then shot | positional |
| death | player hit | glitch slice + low drop | |
| respawn | spawn | rising sweep | |
| checkpoint | gate | chime | |
| ghostHum | ghost near (positional loop) | soft pad | volume by distance |
| padOn / doorOpen | switch | click + energy open | |
| slowmoIn/Out | Q | time-stretch swoosh | low-pass 800 Hz while active |
| laserHum | hazard loop | buzz | positional, 20 m falloff |
| uiMove/Select/Back | menu | tiny ticks | |
Max 24 concurrent voices; steal oldest of lowest priority. Positional sounds use `PannerNode` (equalpower, cheap).

## 2. Music layering plan
Synthwave 120 to 128 BPM, 4 stems loopable on `AudioContext.currentTime` grid: **Pad** (always), **Bass** (speed over 6 m/s), **Drums** (speed over 12 m/s), **Lead** (over 20 m/s or boss). Crossfade layers over 0.5 s based on smoothed speed. Death: music ducks -12 dB for 0.4 s. Slow-mo: low-pass 800 Hz and pitch 0.85. Menu: pad + bass only. If audio assets are missing, WebAudio synth fallback (oscillator pad) so the demo is never silent.

## 3. VFX list
| VFX | Technique | Cost | Pri |
|-----|-----------|------|-----|
| Speed lines | screen-space overlay (CSS radial or fullscreen quad shader) with intensity by speed | very low | P0 |
| FOV kick | camera fov lerp by speed | none | P0 |
| Dash trail | stretched additive quads + chromatic aberration pulse (post uniform) | low | P0 |
| Grapple tether | single line mesh (thin cylinder or Line2) with scrolling emissive | low | P0 |
| Slash arc | additive crescent mesh, pooled, scale/opacity anim over 4 frames | low | P0 |
| Sparks / kill burst | pooled GPU-instanced particles (points or quads) | low | P0 |
| Ghost shader | fresnel rim + scanline noise, additive, depth-write off, dither fade | low | P0 |
| Bloom | selective, half-res (pmndrs) | medium | P0 |
| Death glitch | post pass: RGB split + horizontal slice offsets + red grade for 0.4 s | low | P0 |
| Vignette | post uniform | very low | P0 |
| Wall-run chevrons | animated UV scroll on the wallrun material | very low | P0 |
| Anchor pulse | emissive sine on ring | very low | P0 |
| Laser beams | additive thin boxes with flicker | low | P1 |
| Rain on windows / skyline | skybox texture + a few animated instanced "traffic" quads | low | P1 |
| Hit-stop | 60 ms freeze of render interpolation and animations; sim keeps ticking | none | P1 |
| Glass shatter | pooled shard instances with simple gravity | low | P1 |
| Time-field bubble | fresnel sphere/box shader | low | P2 |
Rules: no real-time reflections, no per-frame geometry creation, particle systems fully pooled, all VFX read the same quality preset; each VFX respects its accessibility toggle (doc 08).
