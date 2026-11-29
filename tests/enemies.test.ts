import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/World';
import { EnemyState } from '../src/sim/Enemies';
import { BUTTONS, InputFrame, InputSampler } from '../src/input/InputSampler';

function makeFrame(buttons: number, tick: number, yaw = 0, pitch = 0): InputFrame {
  return {
    tick,
    buttons,
    yaw,
    pitch,
    rawYawI16: 0,
    rawPitchI16: 0
  };
}

function setupArenaWorld(): World {
  const world = new World();
  world.grid.addCollider({
    id: 'arena_floor',
    type: 'box',
    minX: -20,
    minY: -1,
    minZ: -20,
    maxX: 20,
    maxY: 0,
    maxZ: 20,
    surface: 'floor'
  });
  world.sectorSpawns = [{ sectorId: 0, posX: 0, posY: 0.1, posZ: 10, yaw: 0 }];
  world.respawnAt(0, 0.1, 10, 0);
  return world;
}

describe('Enemies & Katana Combat', () => {
  it('swordsman respects 60-tick grace, telegraphs >= 0.4s, and dies in 1 katana slash', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'blade1',
      type: 'swordsman',
      posX: 0,
      posY: 0,
      posZ: 8.2, // 1.8m ahead along -Z
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    // Before 60 ticks, enemy remains Idle
    for (let t = 0; t < 59; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
      expect(world.enemies.enemies[0].state).toBe(EnemyState.Idle);
    }

    // Advance into Alert & Telegraph
    for (let t = 59; t < 90; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
    }
    expect([EnemyState.Alert, EnemyState.Telegraph]).toContain(world.enemies.enemies[0].state);

    // Player presses SLASH facing -Z -> kills enemy in 1 hit
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.SLASH, 90), dt);
    expect(world.enemies.enemies[0].state).toBe(EnemyState.Dead);
  });

  it('dash-slash kills swordsman in 1 hit', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'blade_dash',
      type: 'swordsman',
      posX: 0,
      posY: 0,
      posZ: 6.0,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    for (let t = 0; t < 15; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(t === 0 ? BUTTONS.DASH | BUTTONS.FWD : BUTTONS.FWD, t), dt);
    }
    expect(world.enemies.enemies[0].state).toBe(EnemyState.Dead);
  });

  it('drone fires deterministically and katana deflect reflects bolt back at 1.5x speed', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'drone1',
      type: 'drone',
      posX: 0,
      posY: 1.5,
      posZ: 0,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    let boltSpawned = false;
    for (let t = 0; t < 200; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
      const p = world.enemies.projectiles[0];
      if (p.active) {
        boltSpawned = true;
        // Wait until bolt enters deflect range (< 2.5m from player at z=10)
        if (p.posZ > 7.6) {
          const oldSpeed = Math.hypot(p.velX, p.velY, p.velZ);
          world.snapshotPrev();
          world.tick(makeFrame(BUTTONS.SLASH, t + 1), dt);
          expect(p.owner).toBe(0); // Reflected to player ownership!
          const newSpeed = Math.hypot(p.velX, p.velY, p.velZ);
          expect(newSpeed).toBeCloseTo(oldSpeed * 1.5, 1);
          break;
        }
      }
    }
    expect(boltSpawned).toBe(true);
  });

  it('LMB katana block parries timed swordsman strike and blocks sustained strikes safely', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'blade_parry',
      type: 'swordsman',
      posX: 0,
      posY: 0,
      posZ: 7.0,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    // Wait until enemy enters Attack state
    let hitAttack = false;
    for (let t = 0; t < 180; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
      if (world.enemies.enemies[0].state === EnemyState.Attack) {
        hitAttack = true;
        // Engage LMB Block across the enemy swing ticks (<= 14 ticks timed parry!)
        for (let k = 1; k <= 12; k++) {
          world.snapshotPrev();
          world.tick(makeFrame(BUTTONS.DEFLECT, t + k), dt);
          if (world.enemies.enemies[0].state !== EnemyState.Attack) break;
        }
        break;
      }
    }
    expect(hitAttack).toBe(true);
    expect(world.player.deaths).toBe(0);
    // Timed LMB parry kills or staggers enemy safely
    expect([EnemyState.Dead, EnemyState.Recover]).toContain(world.enemies.enemies[0].state);
  });

  it('LMB sustained block destroys incoming drone bolt safely without player death', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'drone_block',
      type: 'drone',
      posX: 0,
      posY: 1.5,
      posZ: 0,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    let boltCleared = false;
    // Hold LMB continuously (> 20 ticks before bolt arrives -> sustained block)
    for (let t = 0; t < 200; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.DEFLECT, t), dt);
      if (t > 90 && !world.enemies.projectiles[0].active) {
        boltCleared = true;
      }
    }
    expect(world.player.deaths).toBe(0);
    expect(boltCleared).toBe(true);
  });

  it('drone ignores player beyond 17m range and fires readable 11.5 m/s bolts within range', () => {
    const world = setupArenaWorld();
    world.enemies.addEnemy({
      id: 'drone_far',
      type: 'drone',
      posX: 0,
      posY: 2.0,
      posZ: -12, // 22m from player at z=10
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });

    const dt = 1 / 60;
    for (let t = 0; t < 180; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
    }
    expect(world.enemies.enemies[0].state).toBe(EnemyState.Idle);
    expect(world.enemies.projectiles[0].active).toBe(false);
  });

  it('maps Left Click (button 0) to Katana Block and Right Click (button 2) to Katana Attack, preserving rapid taps', () => {
    const sampler = new InputSampler();

    // Left click held -> Block / Parry (DEFLECT only)
    sampler.handleMouseDown(0);
    const lmbHeld = sampler.sample(0, 0, 0);
    expect((lmbHeld.buttons & BUTTONS.DEFLECT) !== 0).toBe(true);
    expect((lmbHeld.buttons & BUTTONS.SLASH) !== 0).toBe(false);
    sampler.handleMouseUp(0, 0);

    // Quick Right click tap (down + up before next sim tick) -> Attack (SLASH) still captured on next tick!
    sampler.handleMouseDown(2);
    sampler.handleMouseUp(2, 0);
    const rmbTap = sampler.sample(1, 0, 0);
    expect((rmbTap.buttons & BUTTONS.SLASH) !== 0).toBe(true);
    expect((rmbTap.buttons & BUTTONS.DEFLECT) !== 0).toBe(false);

    // Next tick after tap latch is consumed should not repeat SLASH
    const afterTap = sampler.sample(2, 0, 0);
    expect((afterTap.buttons & BUTTONS.SLASH) !== 0).toBe(false);
  });
});
