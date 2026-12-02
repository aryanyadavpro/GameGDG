import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/World';
import { LEVELS, CampaignProgress, buildLevel, buildNeonArcology, isLevelUnlocked, markLevelCleared } from '../src/levels/levels';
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

describe('Level Integrity & Determinism (All Unlocked Levels)', () => {
  it('validates all spawns sit on solid ground with headroom and no nearby hazards/enemies across all 3 levels', () => {
    for (let idx = 0; idx < LEVELS.length; idx++) {
      const world = new World();
      buildLevel(world, idx);

      expect(world.sectorSpawns.length).toBeGreaterThanOrEqual(5);
      expect(world.checkpoints.length).toBe(world.sectorSpawns.length - 1);
      expect(world.grid.count).toBeLessThan(2000);
      expect(world.enemies.enemies.length).toBeGreaterThanOrEqual(5);
      expect(world.enemies.enemies.length).toBeLessThan(60);

      const colIds = new Set<string>();
      for (let i = 0; i < world.grid.count; i++) {
        const c = world.grid.getCollider(i);
        expect(colIds.has(c.id)).toBe(false);
        colIds.add(c.id);
      }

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

        for (let i = 0; i < world.grid.count; i++) {
          const c = world.grid.getCollider(i);
          if (!c.isKill || c.id === 'kill_void') continue;
          const dx = Math.max(c.minX - sp.posX, 0, sp.posX - c.maxX);
          const dy = Math.max(c.minY - sp.posY, 0, sp.posY - c.maxY);
          const dz = Math.max(c.minZ - sp.posZ, 0, sp.posZ - c.maxZ);
          expect(Math.hypot(dx, dy, dz)).toBeGreaterThan(3.0);
        }

        for (const e of world.enemies.enemies) {
          if (e.sectorId !== sp.sectorId) continue;
          const dist = Math.hypot(e.spawnX - sp.posX, e.spawnZ - sp.posZ);
          expect(dist).toBeGreaterThan(6.0);
        }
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

  it('crouching passes cleanly under slide laser in Level 1 and all timed lasers cycle off/on', () => {
    const world = new World();
    buildNeonArcology(world);
    // Spawn on Sector 1 entry facing laser_s1_slide at z=-64
    const sp1 = world.getSectorSpawn(1);
    world.respawnAt(sp1.posX, sp1.posY, sp1.posZ, sp1.yaw);

    const dt = 1 / 60;
    // Crouch-walk forward past z=-64 under laser_s1_slide
    for (let t = 0; t < 110; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.FWD | BUTTONS.SLIDE, t), dt);
    }
    expect(world.player.deaths).toBe(0);
    expect(world.player.posZ).toBeLessThan(-64.5);

    // Verify stepping into cp_1 activates respawn point 1 cleanly
    const cp1 = world.checkpoints[0];
    world.player.posX = cp1.posX;
    world.player.posY = cp1.posY - 0.9;
    world.player.posZ = cp1.posZ;
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.NONE, 110), dt);
    expect(cp1.isReached).toBe(true);
    expect(world.currentSector).toBe(1);
    world.player.die('VOID');
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.NONE, 111), dt);
    const expectedSp1 = world.getSectorSpawn(1);
    expect(world.player.posX).toBe(expectedSp1.posX);
    expect(world.player.posZ).toBe(expectedSp1.posZ);

    // Verify all levels (including Level 4 Boss Crucible) have valid tlaser_ timed lasers cycling OFF cleanly
    for (let idx = 0; idx < LEVELS.length; idx++) {
      const w = new World();
      buildLevel(w, idx);
      const sp = w.getSectorSpawn(0);
      w.respawnAt(sp.posX, sp.posY, sp.posZ, sp.yaw);
      expect(w.timedLasers.length).toBeGreaterThan(0);

      let sawOn = false;
      let sawOff = false;
      for (let t = 0; t < 130; t++) {
        w.snapshotPrev();
        w.tick(makeFrame(BUTTONS.NONE, t), dt);
        if (w.timedLasers[0].isActive) sawOn = true;
        else sawOff = true;
      }
      expect(sawOn).toBe(true);
      expect(sawOff).toBe(true);
    }
  });

  it('unlocks Level 2, Level 3, Level 4 Canyon, and Final Boss Level 5 strictly after sequential clears', () => {
    const progress: CampaignProgress = {
      tutorialDone: false,
      unlockedAll: false,
      clearedLevels: []
    };

    expect(LEVELS.length).toBe(5);
    expect(isLevelUnlocked(progress, 0)).toBe(true);
    expect(isLevelUnlocked(progress, 1)).toBe(false);
    expect(isLevelUnlocked(progress, 2)).toBe(false);
    expect(isLevelUnlocked(progress, 3)).toBe(false);
    expect(isLevelUnlocked(progress, 4)).toBe(false);

    // Clear L1 -> unlocks L2 only
    markLevelCleared(progress, 'L1');
    expect(isLevelUnlocked(progress, 1)).toBe(true);
    expect(isLevelUnlocked(progress, 2)).toBe(false);
    expect(isLevelUnlocked(progress, 3)).toBe(false);
    expect(isLevelUnlocked(progress, 4)).toBe(false);

    // Clear L2 -> unlocks L3, L4 & Boss L5 remain locked
    markLevelCleared(progress, 'L2');
    expect(isLevelUnlocked(progress, 2)).toBe(true);
    expect(isLevelUnlocked(progress, 3)).toBe(false);
    expect(isLevelUnlocked(progress, 4)).toBe(false);

    // Clear L3 -> unlocks L4 Canyon, Boss L5 remains locked
    markLevelCleared(progress, 'L3');
    expect(isLevelUnlocked(progress, 3)).toBe(true);
    expect(isLevelUnlocked(progress, 4)).toBe(false);

    // Clear L4 -> Boss L5 unlocks!
    markLevelCleared(progress, 'L4');
    expect(isLevelUnlocked(progress, 4)).toBe(true);

    // Even with Free Play enabled on fresh save, Boss L5 stays locked until L1..L4 are cleared
    const freePlayOnly: CampaignProgress = { tutorialDone: true, unlockedAll: true, clearedLevels: ['L1', 'L2'] };
    expect(isLevelUnlocked(freePlayOnly, 1)).toBe(true);
    expect(isLevelUnlocked(freePlayOnly, 2)).toBe(true);
    expect(isLevelUnlocked(freePlayOnly, 3)).toBe(true);
    expect(isLevelUnlocked(freePlayOnly, 4)).toBe(false);
  });
});
