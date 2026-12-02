import { Collider } from './Collision';

/**
 * 4-meter uniform spatial grid for fast static/dynamic collider queries.
 * Fully preallocated with zero allocations in query calls.
 */
export class SpatialGrid {
  public readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, number[]>();
  private readonly colliders: Collider[] = [];
  
  // Reusable query buffer
  public readonly queryResults: number[] = new Array(256);
  public queryCount = 0;
  
  // Hash deduplication set
  private readonly seenSet = new Set<number>();

  constructor(cellSize: number = 4.0) {
    this.cellSize = cellSize;
    this.invCellSize = 1.0 / cellSize;
  }

  private cellHash(cx: number, cy: number, cz: number): number {
    return ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) | 0;
  }

  public clear(): void {
    this.cells.clear();
    this.colliders.length = 0;
  }

  public addCollider(col: Collider): number {
    const idx = this.colliders.length;
    this.colliders.push(col);

    const minCx = Math.floor(col.minX * this.invCellSize);
    const maxCx = Math.floor(col.maxX * this.invCellSize);
    const minCy = Math.floor(col.minY * this.invCellSize);
    const maxCy = Math.floor(col.maxY * this.invCellSize);
    const minCz = Math.floor(col.minZ * this.invCellSize);
    const maxCz = Math.floor(col.maxZ * this.invCellSize);

    for (let x = minCx; x <= maxCx; x++) {
      for (let y = minCy; y <= maxCy; y++) {
        for (let z = minCz; z <= maxCz; z++) {
          const hash = this.cellHash(x, y, z);
          let list = this.cells.get(hash);
          if (!list) {
            list = [];
            this.cells.set(hash, list);
          }
          list.push(idx);
        }
      }
    }

    return idx;
  }

  /**
   * Deterministic raycast against solid (non-trigger, non-kill) colliders.
   * Returns true if the segment from (ox,oy,oz) to (tx,ty,tz) is blocked by a solid wall/floor.
   * Zero allocations.
   */
  public isLineBlocked(ox: number, oy: number, oz: number, tx: number, ty: number, tz: number): boolean {
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const rMinX = ox < tx ? ox : tx;
    const rMaxX = ox > tx ? ox : tx;
    const rMinY = oy < ty ? oy : ty;
    const rMaxY = oy > ty ? oy : ty;
    const rMinZ = oz < tz ? oz : tz;
    const rMaxZ = oz > tz ? oz : tz;

    for (let i = 0; i < this.colliders.length; i++) {
      const col = this.colliders[i];
      if (col.isTrigger || col.isKill || col.surface === 'glass') continue;
      if (rMaxX < col.minX || rMinX > col.maxX ||
          rMaxY < col.minY || rMinY > col.maxY ||
          rMaxZ < col.minZ || rMinZ > col.maxZ) {
        continue;
      }

      // Slab intersection on t in [0.02, 0.98]
      let tMin = 0.02;
      let tMax = 0.98;

      if (Math.abs(dx) < 1e-6) {
        if (ox < col.minX || ox > col.maxX) continue;
      } else {
        const inv = 1.0 / dx;
        let t1 = (col.minX - ox) * inv;
        let t2 = (col.maxX - ox) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(dy) < 1e-6) {
        if (oy < col.minY || oy > col.maxY) continue;
      } else {
        const inv = 1.0 / dy;
        let t1 = (col.minY - oy) * inv;
        let t2 = (col.maxY - oy) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-6) {
        if (oz < col.minZ || oz > col.maxZ) continue;
      } else {
        const inv = 1.0 / dz;
        let t1 = (col.minZ - oz) * inv;
        let t2 = (col.maxZ - oz) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      return true;
    }

    return false;
  }

  /**
   * Deterministic solid raycast distance along normalized (dx, dy, dz) up to maxDist.
   * Stops cleanly at walls/floors/pylons so Gunner shots never pierce geometry.
   * Zero allocations.
   */
  public raycastSolidDist(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    const tx = ox + dx * maxDist;
    const ty = oy + dy * maxDist;
    const tz = oz + dz * maxDist;
    const rMinX = ox < tx ? ox : tx;
    const rMaxX = ox > tx ? ox : tx;
    const rMinY = oy < ty ? oy : ty;
    const rMaxY = oy > ty ? oy : ty;
    const rMinZ = oz < tz ? oz : tz;
    const rMaxZ = oz > tz ? oz : tz;

    let bestT = 1.0;
    const segX = tx - ox;
    const segY = ty - oy;
    const segZ = tz - oz;

    for (let i = 0; i < this.colliders.length; i++) {
      const col = this.colliders[i];
      if (col.isTrigger || col.isKill || col.surface === 'glass') continue;
      if (
        rMaxX < col.minX || rMinX > col.maxX ||
        rMaxY < col.minY || rMinY > col.maxY ||
        rMaxZ < col.minZ || rMinZ > col.maxZ
      ) {
        continue;
      }

      let tMin = 0.0;
      let tMax = bestT;

      if (Math.abs(segX) < 1e-6) {
        if (ox < col.minX || ox > col.maxX) continue;
      } else {
        const inv = 1.0 / segX;
        let t1 = (col.minX - ox) * inv;
        let t2 = (col.maxX - ox) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(segY) < 1e-6) {
        if (oy < col.minY || oy > col.maxY) continue;
      } else {
        const inv = 1.0 / segY;
        let t1 = (col.minY - oy) * inv;
        let t2 = (col.maxY - oy) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(segZ) < 1e-6) {
        if (oz < col.minZ || oz > col.maxZ) continue;
      } else {
        const inv = 1.0 / segZ;
        let t1 = (col.minZ - oz) * inv;
        let t2 = (col.maxZ - oz) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (tMin >= 0.0 && tMin < bestT) {
        bestT = tMin;
      }
    }

    return bestT * maxDist;
  }

  public getCollider(idx: number): Collider {
    return this.colliders[idx];
  }

  public get count(): number {
    return this.colliders.length;
  }

  /**
   * Query colliders overlapping box [minX..maxX, minY..maxY, minZ..maxZ].
   * Populates queryResults up to queryCount without heap allocation.
   */
  public query(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): void {
    this.queryCount = 0;
    this.seenSet.clear();

    const minCx = Math.floor(minX * this.invCellSize);
    const maxCx = Math.floor(maxX * this.invCellSize);
    const minCy = Math.floor(minY * this.invCellSize);
    const maxCy = Math.floor(maxY * this.invCellSize);
    const minCz = Math.floor(minZ * this.invCellSize);
    const maxCz = Math.floor(maxZ * this.invCellSize);

    for (let x = minCx; x <= maxCx; x++) {
      for (let y = minCy; y <= maxCy; y++) {
        for (let z = minCz; z <= maxCz; z++) {
          const hash = this.cellHash(x, y, z);
          const list = this.cells.get(hash);
          if (list) {
            for (let i = 0; i < list.length; i++) {
              const colIdx = list[i];
              if (!this.seenSet.has(colIdx)) {
                this.seenSet.add(colIdx);
                const col = this.colliders[colIdx];
                // Broadphase AABB overlap check
                if (maxX >= col.minX && minX <= col.maxX &&
                    maxY >= col.minY && minY <= col.maxY &&
                    maxZ >= col.minZ && minZ <= col.maxZ) {
                  if (this.queryCount < this.queryResults.length) {
                    this.queryResults[this.queryCount++] = colIdx;
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
