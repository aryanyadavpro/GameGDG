import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/World';
import { buildNeonArcology } from '../src/levels/levels';
import { BUTTONS, InputFrame } from '../src/input/InputSampler';

function makeFrame(buttons: number, tick: number): InputFrame {
  return {
    tick,
    buttons,
    yaw: 0,
    pitch: 0,
    rawYawI16: 0,
    rawPitchI16: 0
  };
}

describe('Level Integrity & Determinism (Dharma Ascent)', () => {
  it('validates all spawns sit on solid ground with headroom and no nearby hazards/enemies', () => {
    const world = new World();
    buildNeonArcology(world);

    expect(world.sectorSpawns.length).toBeGreaterThanOrEqual(3);
    expect(world.grid.count).toBeLessThan(2000);
    expect(world.enemies.enemies.length).toBeGreaterThanOrEqual(5);
    expect(world.enemies.enemies.length).toBeLessThan(60);

    // Unique collider IDs
    const colIds = new Set<string>();
    for (let i = 0; i < world.grid.count; i++) {
      const c = world.grid.getCollider(i);
      expect(colIds.has(c.id)).toBe(false);
      colIds.add(c.id);
    }

    // Verify every sector spawn sits safely on solid non-kill floor
    for (const sp of world.sectorSpawns) {
      let onFloor = false;
      for (let i = 0; i < world.grid.count; i++) {
        const c = world.grid.getCollider(i);
        if (c.isKill || c.isTrigger) continue;
        if (sp.posX >= c.minX + 1.5 && sp.posX <= c.maxX - 1.5 &&
            sp.posZ >= c.minZ + 1.5 && sp.posZ <= c.maxZ - 1.5 &&
            Math.abs(sp.posY - c.maxY) <= 0.3) {
          onFloor = true;
          break;
        }
      }
      expect(onFloor).toBe(true);

      // No kill box within 3m of spawn
      for (let i = 0; i < world.grid.count; i++) {
        const c = world.grid.getCollider(i);
        if (!c.isKill || c.id === 'kill_void') continue;
        const dx = Math.max(c.minX - sp.posX, 0, sp.posX - c.maxX);
        const dy = Math.max(c.minY - sp.posY, 0, sp.posY - c.maxY);
        const dz = Math.max(c.minZ - sp.posZ, 0, sp.posZ - c.maxZ);
        expect(Math.hypot(dx, dy, dz)).toBeGreaterThan(3.0);
      }

      // No enemy within 6m of spawn
      for (const e of world.enemies.enemies) {
        if (e.sectorId !== sp.sectorId) continue;
        const dist = Math.hypot(e.spawnX - sp.posX, e.spawnZ - sp.posZ);
        expect(dist).toBeGreaterThan(6.0);
      }
    }
  });

  it('produces identical player + enemy simulation over 10000 ticks across two worlds', () => {
    const w1 = new World();
    const w2 = new World();
    buildNeonArcology(w1);
    buildNeonArcology(w2);

    const s1 = w1.getSectorSpawn(0);
    w1.respawnAt(s1.posX, s1.posY, s1.posZ, s1.yaw);
    w2.respawnAt(s1.posX, s1.posY, s1.posZ, s1.yaw);

    const dt = 1 / 60;
    for (let t = 0; t < 10000; t++) {
      const btns =
        t % 90 < 40 ? BUTTONS.FWD :
        t % 90 === 40 ? (BUTTONS.FWD | BUTTONS.JUMP) :
        t % 90 < 65 ? (BUTTONS.FWD | BUTTONS.SLIDE) :
        t % 90 === 70 ? (BUTTONS.FWD | BUTTONS.SLASH) : BUTTONS.FWD;
      const frame = makeFrame(btns, t);
      w1.snapshotPrev();
      w2.snapshotPrev();
      w1.tick(frame, dt);
      w2.tick(frame, dt);
    }

    expect(w1.player.posX).toBe(w2.player.posX);
    expect(w1.player.posY).toBe(w2.player.posY);
    expect(w1.player.posZ).toBe(w2.player.posZ);
    expect(w1.player.deaths).toBe(w2.player.deaths);
    for (let i = 0; i < w1.enemies.enemies.length; i++) {
      expect(w1.enemies.enemies[i].state).toBe(w2.enemies.enemies[i].state);
      expect(w1.enemies.enemies[i].posX).toBe(w2.enemies.enemies[i].posX);
    }
  });
});
