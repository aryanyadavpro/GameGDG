export type SurfaceType = 'floor' | 'wallrun' | 'wall' | 'glass' | 'crumbling';

export interface TimedPattern {
  period: number;
  onTicks: number;
  offset: number;
}

export interface AABBCollider {
  id: string;
  type: 'box';
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  surface: SurfaceType;
  isKill?: boolean;
  isTrigger?: boolean;
  timedPattern?: TimedPattern;
  tags?: string[];
}

export interface WedgeCollider {
  id: string;
  type: 'wedge';
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  dir: '+x' | '-x' | '+z' | '-z';
  surface: SurfaceType;
  isKill?: boolean;
  isTrigger?: boolean;
}

export type Collider = AABBCollider | WedgeCollider;
