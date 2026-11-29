# Rule 04: Design tokens and terrain visual language
## Colors
bg #05070D | panel rgba(11,18,32,.70) | steel #2A3547 | cyan #00F0FF (player, ghost, wall-run, switch) | magenta #FF2E88 (danger, enemy, kill) | yellow #E6FF00 (grapple, best, checkpoint, opportunity) | text #E8F1FF | dim #7C8DA8.
## Type
Headings Chakra Petch bold uppercase 0.15em tracking | UI Rajdhani medium | numbers JetBrains Mono.
## Shape
Chamfered 45-degree corners (clip-path), 1 px glowing borders, corner brackets on key panels, hazard stripes, scanlines. No rounded corners.
## Terrain language (3D materials must match)
floor: steel + cyan edge lines | wall-run: cyan chevron stripes animated along travel | non-runnable wall: plain dark + grey X | grapple anchor: yellow ring with pulse | zipline: yellow cable | jump pad: cyan arrow grate | wind tunnel: translucent cyan streaks | moving platform: steel + yellow/black edges | crumbling: cracked + orange-magenta glow | glass: pale cyan pane | laser/electric/crusher/void: magenta + warning stripes (void pure black with magenta rim) | ghost pad/door: cyan ring/barrier | time field: violet-cyan bubble | checkpoint: yellow arch + scan beam | goal: cyan-white ring with yellow glow.
**Meaning is fixed:** yellow = opportunity, magenta = death, cyan = player and ghost systems. Never swap them.
Tokens live in `src/ui/styles/tokens.css` and `src/render/Materials.ts`; reuse, never hardcode new colors.
