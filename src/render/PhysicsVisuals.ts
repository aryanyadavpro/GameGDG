import * as THREE from 'three';
import { SpatialGrid } from '../sim/Grid';

export interface ClothOptions {
  cols: number;
  rows: number;
  topWidth: number;
  bottomWidth: number;
  length: number;
  taperNotch?: number;
  backCurveZ?: number;
  minBackZ?: number;
}

/**
 * Zero-allocation Verlet cloth particle-spring simulator for Hero Scarf and Hel-Warden Mantle.
 * Row 0 vertices remain pinned to the character collar/pauldron mount.
 */
export class VerletClothSimulator {
  public readonly geometry: THREE.BufferGeometry;
  public readonly cols: number;
  public readonly rows: number;
  public readonly count: number;

  private readonly curr: Float32Array;
  private readonly prev: Float32Array;
  private readonly rest: Float32Array;
  private readonly pinned: Uint8Array;
  private readonly edgeA: Int32Array;
  private readonly edgeB: Int32Array;
  private readonly edgeLen: Float32Array;
  private readonly edgeCount: number;
  private readonly minBackZ: number;
  private gustTime = 0;

  constructor(opts: ClothOptions) {
    this.cols = opts.cols;
    this.rows = opts.rows;
    const stride = opts.cols + 1;
    this.count = stride * (opts.rows + 1);
    this.minBackZ = opts.minBackZ ?? 0.03;

    this.curr = new Float32Array(this.count * 3);
    this.prev = new Float32Array(this.count * 3);
    this.rest = new Float32Array(this.count * 3);
    this.pinned = new Uint8Array(this.count);

    const uvs = new Float32Array(this.count * 2);
    const notch = opts.taperNotch ?? 0.08;
    const backCurveZ = opts.backCurveZ ?? 0.22;

    for (let iy = 0; iy <= opts.rows; iy++) {
      const v = iy / opts.rows;
      const widthAtV = opts.topWidth * (1.0 - v) + opts.bottomWidth * v;
      const swallow = v > 0.72 ? (v - 0.72) / 0.28 : 0;
      for (let ix = 0; ix <= opts.cols; ix++) {
        const u = ix / opts.cols;
        const idx = iy * stride + ix;
        const i3 = idx * 3;
        const sx = (u - 0.5) * widthAtV;
        const sy = -v * opts.length + swallow * (1.0 - Math.abs(u - 0.5) * 2.0) * notch;
        const sz = Math.max(this.minBackZ, v * backCurveZ + Math.abs(u - 0.5) * 0.025);

        this.curr[i3] = sx;
        this.curr[i3 + 1] = sy;
        this.curr[i3 + 2] = sz;
        this.prev[i3] = sx;
        this.prev[i3 + 1] = sy;
        this.prev[i3 + 2] = sz;
        this.rest[i3] = sx;
        this.rest[i3 + 1] = sy;
        this.rest[i3 + 2] = sz;
        this.pinned[idx] = iy === 0 ? 1 : 0;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = 1.0 - v;
      }
    }

    const indices: number[] = [];
    const eA: number[] = [];
    const eB: number[] = [];
    const eL: number[] = [];

    const addConstraint = (a: number, b: number) => {
      const ax = this.rest[a * 3];
      const ay = this.rest[a * 3 + 1];
      const az = this.rest[a * 3 + 2];
      const bx = this.rest[b * 3];
      const by = this.rest[b * 3 + 1];
      const bz = this.rest[b * 3 + 2];
      const dist = Math.hypot(bx - ax, by - ay, bz - az);
      if (dist > 1e-5) {
        eA.push(a);
        eB.push(b);
        eL.push(dist);
      }
    };

    for (let iy = 0; iy <= opts.rows; iy++) {
      for (let ix = 0; ix <= opts.cols; ix++) {
        const a = iy * stride + ix;
        if (ix < opts.cols) addConstraint(a, a + 1);
        if (iy < opts.rows) addConstraint(a, a + stride);
        if (ix < opts.cols && iy < opts.rows) {
          addConstraint(a, a + stride + 1);
          addConstraint(a + 1, a + stride);
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    this.edgeCount = eA.length;
    this.edgeA = new Int32Array(eA);
    this.edgeB = new Int32Array(eB);
    this.edgeLen = new Float32Array(eL);

    this.geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.curr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);
    this.geometry.computeVertexNormals();
  }

  public reset(): void {
    this.curr.set(this.rest);
    this.prev.set(this.rest);
    this.gustTime = 0;
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  public step(dt: number, windX: number, windY: number, windZ: number, gravity: number = -11.5): void {
    const safeDt = Math.max(0.001, Math.min(dt, 0.033));
    const dtSq = safeDt * safeDt;
    const damping = 0.945;
    this.gustTime += safeDt;

    const stride = this.cols + 1;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      if (this.pinned[i]) {
        this.curr[i3] = this.rest[i3];
        this.curr[i3 + 1] = this.rest[i3 + 1];
        this.curr[i3 + 2] = this.rest[i3 + 2];
        this.prev[i3] = this.rest[i3];
        this.prev[i3 + 1] = this.rest[i3 + 1];
        this.prev[i3 + 2] = this.rest[i3 + 2];
        continue;
      }

      const row = Math.floor(i / stride);
      const col = i % stride;
      const flutter = Math.sin(this.gustTime * 9.5 + row * 0.65 + col * 0.45) * (0.8 + row * 0.22);
      const liftZ = Math.cos(this.gustTime * 6.2 + row * 0.48) * (0.45 + row * 0.14);

      const cx = this.curr[i3];
      const cy = this.curr[i3 + 1];
      const cz = this.curr[i3 + 2];

      const vx = (cx - this.prev[i3]) * damping;
      const vy = (cy - this.prev[i3 + 1]) * damping;
      const vz = (cz - this.prev[i3 + 2]) * damping;

      this.prev[i3] = cx;
      this.prev[i3 + 1] = cy;
      this.prev[i3 + 2] = cz;

      this.curr[i3] = cx + vx + (windX + flutter) * dtSq;
      this.curr[i3 + 1] = cy + vy + (gravity + windY) * dtSq;
      this.curr[i3 + 2] = cz + vz + (windZ + liftZ) * dtSq;
    }

    // Distance constraint relaxation + backplane collision clamp (zero allocations)
    for (let iter = 0; iter < 4; iter++) {
      for (let e = 0; e < this.edgeCount; e++) {
        const a = this.edgeA[e];
        const b = this.edgeB[e];
        const a3 = a * 3;
        const b3 = b * 3;

        const dx = this.curr[b3] - this.curr[a3];
        const dy = this.curr[b3 + 1] - this.curr[a3 + 1];
        const dz = this.curr[b3 + 2] - this.curr[a3 + 2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1e-6) continue;

        const diff = (dist - this.edgeLen[e]) / dist;
        const pinA = this.pinned[a];
        const pinB = this.pinned[b];
        if (pinA && pinB) continue;

        if (pinA) {
          this.curr[b3] -= dx * diff;
          this.curr[b3 + 1] -= dy * diff;
          this.curr[b3 + 2] -= dz * diff;
        } else if (pinB) {
          this.curr[a3] += dx * diff;
          this.curr[a3 + 1] += dy * diff;
          this.curr[a3 + 2] += dz * diff;
        } else {
          const half = 0.5 * diff;
          this.curr[a3] += dx * half;
          this.curr[a3 + 1] += dy * half;
          this.curr[a3 + 2] += dz * half;
          this.curr[b3] -= dx * half;
          this.curr[b3 + 1] -= dy * half;
          this.curr[b3 + 2] -= dz * half;
        }
      }

      // Keep hanging cloth outside character torso backplane
      for (let i = stride; i < this.count; i++) {
        const i3 = i * 3;
        const rowFrac = Math.floor(i / stride) / this.rows;
        const backPlane = this.minBackZ + rowFrac * 0.04;
        if (this.curr[i3 + 2] < backPlane) {
          this.curr[i3 + 2] = backPlane;
        }
      }
    }

    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

export interface TwoBoneIkOutput {
  hipX: number;
  kneeX: number;
  ankleX: number;
}

/**
 * Zero-allocation analytical Law-of-Cosines two-bone IK solver for articulated human & Boss legs.
 * Matching rig convention: +hipX swings knee forward toward -Z, -kneeX bends shin backward, ankleX stabilizes boot slope.
 */
export function solveTwoBoneLegIK(
  thighLen: number,
  shinLen: number,
  forwardOffset: number,
  verticalDrop: number,
  footSlopePitch: number,
  out: TwoBoneIkOutput
): void {
  const drop = Math.max(0.08, verticalDrop);
  const rawDist = Math.hypot(forwardOffset, drop);
  const minDist = Math.abs(thighLen - shinLen) + 0.03;
  const maxDist = thighLen + shinLen - 0.005;
  const d = Math.max(minDist, Math.min(maxDist, rawDist));

  const cosKnee = Math.max(-0.999, Math.min(0.999, (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen)));
  const interiorKnee = Math.acos(cosKnee);
  const kneeBend = Math.PI - interiorKnee;

  const cosHipTri = Math.max(-0.999, Math.min(0.999, (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d)));
  const hipOffset = Math.acos(cosHipTri);
  const targetAngle = Math.atan2(forwardOffset, drop);

  out.hipX = targetAngle + hipOffset;
  out.kneeX = -kneeBend;
  out.ankleX = -(out.hipX + out.kneeX) + footSlopePitch;
}

/**
 * Samples solid collider floor height directly below `(x, y + 0.45, z)` without allocating.
 */
export function sampleFloorHeightBelow(grid: SpatialGrid, x: number, refY: number, z: number, maxDrop: number = 18.0): number {
  const minY = refY - maxDrop;
  const maxY = refY + 0.45;
  grid.query(x - 0.14, minY, z - 0.14, x + 0.14, maxY, z + 0.14);
  let bestY = minY;
  for (let i = 0; i < grid.queryCount; i++) {
    const col = grid.getCollider(grid.queryResults[i]);
    if (col.isTrigger || col.isKill || col.surface === 'glass') continue;
    if (x >= col.minX - 0.04 && x <= col.maxX + 0.04 && z >= col.minZ - 0.04 && z <= col.maxZ + 0.04) {
      if (col.maxY <= refY + 0.48 && col.maxY > bestY) {
        bestY = col.maxY;
      }
    }
  }
  return bestY;
}
