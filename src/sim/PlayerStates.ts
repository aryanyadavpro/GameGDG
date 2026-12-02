export enum PlayerState {
  Grounded = 'GROUNDED',
  Airborne = 'AIRBORNE',
  Slide = 'SLIDE',
  WallRun = 'WALL-RUN',
  Dash = 'DASH',
  Grapple = 'GRAPPLING',
  Dead = 'DEAD'
}

export const SLASH_STYLE = {
  FOREHAND: 0,
  BACKHAND: 1,
  SPIN_FINISHER: 2,
  THRUST: 3,
  PLUNGE: 4,
  UPPERCUT: 5
} as const;

export type HeroClass = 'blade' | 'gunner';

export type SlashStyle = (typeof SLASH_STYLE)[keyof typeof SLASH_STYLE];
