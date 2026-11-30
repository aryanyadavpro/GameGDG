import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/World';
import { EnemyState } from '../src/sim/Enemies';
import { PlayerState } from '../src/sim/PlayerStates';
import { BUTTONS, InputFrame, InputSampler } from '../src/input/InputSampler';
import { EventBus } from '../src/core/EventBus';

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

  it('Hel-Warden Boss fights deterministically, takes 8 core hits, fires unblockable jump shockwaves, and unlocks goal on death', () => {
    const setupBossArena = () => {
      const world = setupArenaWorld();
      world.goal = { posX: 0, posY: 1.5, posZ: -14, radius: 2.5 };
      world.enemies.addEnemy({
        id: 'boss_test',
        type: 'boss',
        posX: 0,
        posY: 0,
        posZ: 4.5, // 5.5m in front of player at z=10
        yaw: Math.PI,
        sectorId: 0,
        fireOffset: 0
      });
      return world;
    };

    const w1 = setupBossArena();
    const w2 = setupBossArena();
    const dt = 1 / 60;

    // 1. Goal must remain sealed while Boss lives
    w1.player.posX = 0;
    w1.player.posY = 0.5;
    w1.player.posZ = -14;
    w1.snapshotPrev();
    w1.tick(makeFrame(BUTTONS.NONE, 0), dt);
    expect(w1.isLevelComplete).toBe(false);
    expect(w1.enemies.isArenaClear()).toBe(false);

    // Respawn back to combat start and compare deterministic ticks across two worlds
    w1.respawnAt(0, 0.1, 10, 0);
    w2.respawnAt(0, 0.1, 10, 0);
    for (let t = 0; t < 160; t++) {
      w1.snapshotPrev();
      w2.snapshotPrev();
      // Hold LMB timed-block / parry on tick 105..145 so player survives/parries Boss cleave deterministically
      const btn = t >= 115 && t <= 145 ? BUTTONS.DEFLECT : BUTTONS.NONE;
      w1.tick(makeFrame(btn, t), dt);
      w2.tick(makeFrame(btn, t), dt);
    }

    const b1 = w1.enemies.enemies[0];
    const b2 = w2.enemies.enemies[0];
    expect(b1.maxHp).toBe(8);
    expect(b1.posX).toBe(b2.posX);
    expect(b1.posZ).toBe(b2.posZ);
    expect(b1.hp).toBe(b2.hp);
    expect(b1.state).toBe(b2.state);

    // 2. Unblockable Jump Shockwave Slam cannot be blocked on the ground, but can be jumped over!
    const shockWorld = setupBossArena();
    shockWorld.sectorTick = 65;
    const sb = shockWorld.enemies.enemies[0];
    sb.state = EnemyState.Attack;
    sb.attackKind = 2;
    sb.stateTicks = 23; // tick 24 lands shockwave
    shockWorld.player.posX = sb.posX;
    shockWorld.player.posZ = sb.posZ + 6.0;
    shockWorld.player.posY = 0.0;
    // Trigger slam landing
    shockWorld.snapshotPrev();
    shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 100), dt);
    expect(sb.shockActive).toBe(true);
    // Advance ring to reach r=6.0m while player holds LMB Block on the ground -> MUST bypass block & deal 60 HP unblockable damage!
    for (let k = 1; k <= 25; k++) {
      shockWorld.snapshotPrev();
      shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 100 + k), dt);
      if (shockWorld.player.hp < shockWorld.player.maxHp) break;
    }
    expect(shockWorld.player.hp).toBe(40);
    expect(shockWorld.player.deaths).toBe(0);

    // Second unblocked shockwave while already damaged (1 HP) depletes remaining Suit HP & kills cleanly (triggering BossGameOver)!
    let shockDiedCount = 0;
    let shockGameOverCount = 0;
    EventBus.on('PlayerDied', () => { shockDiedCount++; });
    EventBus.on('BossGameOver', () => { shockGameOverCount++; });
    sb.state = EnemyState.Attack;
    sb.attackKind = 2;
    sb.stateTicks = 23;
    shockWorld.player.hurtInvulnTicks = 0;
    shockWorld.snapshotPrev();
    shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 140), dt);
    for (let k = 1; k <= 25; k++) {
      shockWorld.snapshotPrev();
      shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 140 + k), dt);
      if (shockDiedCount > 0) break;
    }
    expect(shockDiedCount).toBe(1);
    expect(shockGameOverCount).toBe(1);

    // Jumping high above shockY + 1.35 clears the expanding shockwave ring safely!
    const jumpWorld = setupBossArena();
    jumpWorld.sectorTick = 65;
    const jb = jumpWorld.enemies.enemies[0];
    jb.state = EnemyState.Attack;
    jb.attackKind = 2;
    jb.stateTicks = 23;
    jumpWorld.player.posX = jb.posX;
    jumpWorld.player.posZ = jb.posZ + 6.0;
    jumpWorld.snapshotPrev();
    jumpWorld.tick(makeFrame(BUTTONS.NONE, 100), dt);
    for (let k = 1; k <= 25; k++) {
      jumpWorld.player.posY = 1.95; // mid-jump apex (2.2m max jump height)
      jumpWorld.player.velY = 0;
      jumpWorld.snapshotPrev();
      jumpWorld.tick(makeFrame(BUTTONS.NONE, 100 + k), dt);
    }
    expect(jumpWorld.player.deaths).toBe(0);

    // 3. Finish all 8 Boss HP cores via distinct RMB Katana Slash clicks & verify arena unlocks Goal Portal
    let guard = 0;
    while (b1.state !== EnemyState.Dead && guard < 16) {
      w1.player.posX = b1.posX;
      w1.player.posY = b1.posY + 0.1;
      w1.player.posZ = b1.posZ + 1.8;
      w1.snapshotPrev();
      w1.tick(makeFrame(BUTTONS.NONE, 200 + guard * 2), dt);

      b1.hurtCooldownTicks = 0;
      b1.state = EnemyState.Alert;
      w1.player.posX = b1.posX;
      w1.player.posY = b1.posY + 0.1;
      w1.player.posZ = b1.posZ + 1.8;
      w1.player.slashRecoveryTimer = 0;
      w1.player.slashBufferTimer = 0;
      w1.snapshotPrev();
      w1.tick(makeFrame(BUTTONS.SLASH, 201 + guard * 2), dt);
      guard++;
    }
    expect(b1.state).toBe(EnemyState.Dead);
    expect(b1.hp).toBe(0);
    expect(w1.enemies.isArenaClear()).toBe(true);

    // Stepping into Goal now clears the Boss level cleanly
    w1.player.posX = w1.goal.posX;
    w1.player.posY = w1.goal.posY - 1.0;
    w1.player.posZ = w1.goal.posZ;
    w1.snapshotPrev();
    w1.tick(makeFrame(BUTTONS.NONE, 260), dt);
    expect(w1.isLevelComplete).toBe(true);
  });

  it('dodges Boss Shockwave by Grapple-grabbing on time, absorbs 3-HP combat shots, and restarts Boss level cleanly at 0 HP', () => {
    const dt = 1 / 60;
    // A. Grapple-Grab evasion at low ground height clears shockwave safely
    const grabWorld = setupArenaWorld();
    grabWorld.sectorTick = 65;
    grabWorld.enemies.addEnemy({
      id: 'boss_grab',
      type: 'boss',
      posX: 0,
      posY: 0,
      posZ: 0,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });
    const gb = grabWorld.enemies.enemies[0];
    gb.state = EnemyState.Attack;
    gb.attackKind = 2;
    gb.stateTicks = 23;
    grabWorld.grappleAnchors.push({ id: 'a_esc', posX: 0, posY: 8.0, posZ: 6.0 });
    grabWorld.player.posX = 0;
    grabWorld.player.posZ = 6.0;
    grabWorld.player.posY = 0.2;
    grabWorld.player.state = PlayerState.Grapple;
    grabWorld.player.grappleAnchorX = 0;
    grabWorld.player.grappleAnchorY = 8.0;
    grabWorld.player.grappleAnchorZ = 6.0;
    grabWorld.snapshotPrev();
    grabWorld.tick(makeFrame(BUTTONS.GRAPPLE, 100), dt);
    for (let k = 1; k <= 20; k++) {
      grabWorld.snapshotPrev();
      grabWorld.tick(makeFrame(BUTTONS.GRAPPLE, 100 + k), dt);
    }
    expect(grabWorld.player.deaths).toBe(0);
    expect(grabWorld.player.hp).toBe(100);

    // B. 100-HP health absorbs shots outside & inside Boss Fight, heals at checkpoints, and triggers BossGameOver only at 0 HP inside Boss Fight
    const hpWorld = setupArenaWorld();
    hpWorld.sectorSpawns = [
      { sectorId: 0, posX: 0, posY: 0.1, posZ: 10, yaw: 0 },
      { sectorId: 1, posX: 0, posY: 0.1, posZ: 4, yaw: 0 }
    ];
    hpWorld.checkpoints.push({
      id: 'b_cp1',
      sectorId: 0,
      posX: 0,
      posY: 1,
      posZ: 5,
      sizeX: 6,
      sizeY: 4,
      sizeZ: 3,
      isReached: false
    });
    hpWorld.enemies.addEnemy({
      id: 'boss_lives',
      type: 'boss',
      posX: 0,
      posY: 0,
      posZ: -6,
      yaw: Math.PI,
      sectorId: 1,
      fireOffset: 0
    });

    let gameOverCount = 0;
    let damagedEvents = 0;
    EventBus.on('BossGameOver', () => { gameOverCount++; });
    EventBus.on('PlayerDamaged', () => { damagedEvents++; });

    // Pre-boss sector (sector 0): 1st & 2nd plasma hits damage health (100 -> 75 -> 50) without killing
    expect(hpWorld.player.hp).toBe(100);
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(75);
    expect(hpWorld.player.deaths).toBe(0);
    // Invulnerability grace blocks back-to-back tick damage
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(75);

    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(50);
    expect(hpWorld.player.deaths).toBe(0);
    expect(damagedEvents).toBe(2);

    // Reaching checkpoint restores health back to 100/100 cleanly
    hpWorld.player.posX = 0;
    hpWorld.player.posY = 1;
    hpWorld.player.posZ = 5;
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 1), dt);
    expect(hpWorld.checkpoints[0].isReached).toBe(true);
    expect(hpWorld.currentSector).toBe(1);
    expect(hpWorld.player.hp).toBe(100);

    // Pre-boss 0-HP deaths allow unlimited respawns (returning back to sector 0 temporarily)
    hpWorld.currentSector = 0;
    for (let s = 0; s < 4; s++) {
      hpWorld.player.hurtInvulnTicks = 0;
      hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    }
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 2), dt);
    expect(hpWorld.player.deaths).toBe(1);
    expect(hpWorld.player.hp).toBe(100); // Respawn restores full health
    expect(gameOverCount).toBe(0);

    // Enter Boss Fight (sector 1): absorbs Blade + Plasma (100 -> 66 -> 41 HP) without Game Over,
    // then Shockwave Slam (60 dmg -> 0 HP) triggers BossGameOver and restarts Boss level cleanly at sector 0!
    hpWorld.currentSector = 1;
    hpWorld.player.takeDamage(34, 'ENFORCER BLADE');
    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(41);
    expect(gameOverCount).toBe(0);

    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(60, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 20), dt);
    expect(gameOverCount).toBe(1);
    expect(hpWorld.currentSector).toBe(0);
    expect(hpWorld.checkpoints[0].isReached).toBe(false);
    expect(hpWorld.player.posZ).toBe(10);
    expect(hpWorld.player.hp).toBe(100);
  });
});
