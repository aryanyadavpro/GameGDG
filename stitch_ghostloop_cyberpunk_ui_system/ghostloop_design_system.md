---
name: "GHOSTLOOP Design System"
description: "Cold, sharp, high-speed cyberpunk parkour HUD and tactical interface system with 45-degree chamfered panels, translucent dark glass, and high-contrast neon telemetry."
---

## Overview

GHOSTLOOP is a first-person cyberpunk parkour-slasher HUD and menu system. The aesthetic is cold, sharp, high-speed, and minimal—inspired by *Ghostrunner*, *Mirror's Edge*, *Tron Legacy*, and *Blade Runner 2049* tactical overlays. Every interface sits as a translucent tactical layer over a rain-soaked, fog-heavy megastructure cityscape. Hard 45-degree chamfered edges, thin 1px glowing borders, corner brackets `[ ]`, subtle scanlines, and crisp monospaced telemetry replace all soft, rounded, or ornamental UI patterns.

## Colors

The palette anchors on an obsidian void (`#05070D`) and translucent deep-navy panels (`#0B1220` at 70% opacity with `12px` backdrop blur). Three high-energy neon accents carry strict semantic meaning:

- **Primary / Player / Ghost (`#00F0FF`):** Electric cyan for active player state, wall-run surfaces, ghost trails, ghost switches, and primary navigation focus.
- **Danger / Enemy / Hazard (`#FF2E88`):** Hot magenta for lethal hazards (laser grids, electric floors, crushers, kill voids), enemy lock-on, and death overlays.
- **Success / Best / Grapple (`#E6FF00`):** Acid yellow for personal bests, grapple anchors, zip-lines, checkpoint gates, and sector clear states.
- **Neutral Surface Steel (`#2A3547`):** Walkable/slidable structural geometry and inactive hardware surfaces.

Every accent carries a soft neon glow (`0 0 12px` at 60% opacity).

```yaml
colors:
  primary: "#00F0FF"
  on-primary: "#05070D"
  secondary: "#FF2E88"
  on-secondary: "#05070D"
  tertiary: "#E6FF00"
  on-tertiary: "#05070D"
  surface: "#05070D"
  on-surface: "#E8F1FF"
  surface-container: "#0B1220"
  on-surface-container: "#E8F1FF"
  surface-steel: "#2A3547"
  on-surface-steel: "#E8F1FF"
  on-surface-variant: "#7C8DA8"
  outline: "#7C8DA8"
  danger: "#FF2E88"
  on-danger: "#05070D"
  success: "#E6FF00"
  on-success: "#05070D"
```

## Typography

Three Google Fonts establish clear hierarchy across display titles, tactical UI controls, and real-time physics telemetry:

- **Headings (`Chakra Petch`):** Bold, uppercase, `0.15em` letter-spacing. Large titles feature subtle cyan/magenta chromatic aberration.
- **UI Text (`Rajdhani`):** Medium weight (`500`/`600`), compact, crisp legibility over translucent HUD panels.
- **Data & Timers (`JetBrains Mono`):** Used for all speeds, timestamps, frame rates, coordinates, and terminal logs with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Chakra Petch"
    fontSize: 56px
    fontWeight: 700
    lineHeight: 62px
    letterSpacing: 0.15em
  display-lg-mobile:
    fontFamily: "Chakra Petch"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: 0.12em
  display-md:
    fontFamily: "Chakra Petch"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 46px
    letterSpacing: 0.15em
  display-md-mobile:
    fontFamily: "Chakra Petch"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: 0.12em
  headline-lg:
    fontFamily: "Chakra Petch"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: 0.15em
  headline-md:
    fontFamily: "Chakra Petch"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: 0.15em
  headline-sm:
    fontFamily: "Chakra Petch"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0.15em
  title-md:
    fontFamily: "Rajdhani"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0.04em
  body-lg:
    fontFamily: "Rajdhani"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: 0.02em
  body-md:
    fontFamily: "Rajdhani"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.02em
  label-lg:
    fontFamily: "Chakra Petch"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.15em
  label-sm:
    fontFamily: "Rajdhani"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.08em
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.02em
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0em
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.02em
```

## Layout & Spacing

Designed for **1920x1080 desktop 16:9** viewports as full-bleed HUD overlays and tactical menus. Screens use a 12-column CSS Grid with `16px`–`24px` gutters and `32px` outer safe margins so the 3D cityscape remains visible behind translucent panels.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Depth is achieved through **translucent glassmorphism** (`rgba(11, 18, 32, 0.70)` with `backdrop-filter: blur(12px)`), **1px glowing borders**, and **layered scanline/grain overlays**. Key panels feature `[ ]` corner brackets and thin diagonal hazard-stripe accents. Drop shadows are never soft or muddy; only crisp `0 0 12px` neon edge glows at 60% opacity are used.

## Shapes

Strict **hard-edged geometry**: `0px` border-radius everywhere. No rounded, pill, or friendly shapes. Panels and buttons use **45-degree chamfered corners** (`clip-path: polygon(...)`). Primary action buttons are chamfered, cyan-outlined, and **skewed `-10deg`** (`transform: skewX(-10deg)` with counter-skewed inner text).

```yaml
rounded:
  none: 0px
  sm: 0px
  DEFAULT: 0px
  md: 0px
  lg: 0px
  full: 0px
```

## Motion & Micro-interaction

Mechanical, instantaneous feedback. Hover and focus transitions snap in `80ms`–`120ms`. Glitch slices and scanlines animate via `transform` and `opacity` only.

```yaml
motion:
  state-change:
    duration: 90ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-exit:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-in
```

## Voice & Content Strategy

Terse, tactical, machine-precise. All headings, buttons, and telemetry tags are **UPPERCASE**. Actions name exact outcomes (`DEPLOY`, `GENERATE`, `INSTANT RESTART`, `SAVE AS CHALLENGE GHOST`). Numbers always use `tabular-nums` and exact SI units (`m/s`, `m/s2`, `ms`, `s`, `Hz`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Slider** → `@components/slider.html` — `slider-continuous`, `slider-discrete`, `slider-range`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
- **Tooltip** → `@components/tooltip.html` — `tooltip-standard`, `tooltip-dismissible`

## Do's and Don'ts

- **DO** use 45-degree chamfered corners, `1px` glowing borders, corner brackets `[ ]`, and diagonal hazard stripes.
- **DO** keep all panels translucent (`#0B1220` at 70% opacity + `12px` backdrop blur) over the 3D neon cityscape.
- **DON'T** use any `rounded-*` border radius (`border-radius: 0px` strictly).
- **DON'T** use warm, friendly, or soft UI patterns.
