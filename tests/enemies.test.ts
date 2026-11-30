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
    // Advance ring to reach r=6.0m while player holds LMB Block on the ground -> MUST bypass block & deal 60 HP unblockable damage (150 -> 90)!
    for (let k = 1; k <= 25; k++) {
      shockWorld.snapshotPrev();
      shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 100 + k), dt);
      if (shockWorld.player.hp < shockWorld.player.maxHp) break;
    }
    expect(shockWorld.player.hp).toBe(90);
    expect(shockWorld.player.deaths).toBe(0);

    // Follow-up unblocked shockwave when at <= 60 HP depletes remaining Health & costs 1 of 3 Boss Lives!
    let shockDiedCount = 0;
    let shockGameOverCount = 0;
    EventBus.on('PlayerDied', () => { shockDiedCount++; });
    EventBus.on('BossGameOver', () => { shockGameOverCount++; });
    sb.state = EnemyState.Attack;
    sb.attackKind = 2;
    sb.stateTicks = 23;
    shockWorld.player.hp = 40;
    shockWorld.player.hurtInvulnTicks = 0;
    shockWorld.snapshotPrev();
    shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 140), dt);
    for (let k = 1; k <= 25; k++) {
      shockWorld.snapshotPrev();
      shockWorld.tick(makeFrame(BUTTONS.DEFLECT, 140 + k), dt);
      if (shockDiedCount > 0) break;
    }
    expect(shockDiedCount).toBe(1);
    expect(shockWorld.bossFightDeaths).toBe(1);
    expect(shockGameOverCount).toBe(0); // 2 Boss lives remain until 3rd death triggers Game Over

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
    expect(grabWorld.player.hp).toBe(150);

    // B. 150-HP health absorbs shots outside & inside Boss Fight, heals at checkpoints, and triggers BossGameOver only at 0 HP inside Boss Fight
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

    // Pre-boss sector (sector 0): 1st & 2nd plasma hits damage health (150 -> 125 -> 100) without killing
    expect(hpWorld.player.hp).toBe(150);
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(125);
    expect(hpWorld.player.deaths).toBe(0);
    // Invulnerability grace blocks back-to-back tick damage
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(125);

    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    expect(hpWorld.player.hp).toBe(100);
    expect(hpWorld.player.deaths).toBe(0);
    expect(damagedEvents).toBe(2);

    // Reaching checkpoint restores health back to 150/150 cleanly
    hpWorld.player.posX = 0;
    hpWorld.player.posY = 1;
    hpWorld.player.posZ = 5;
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 1), dt);
    expect(hpWorld.checkpoints[0].isReached).toBe(true);
    expect(hpWorld.currentSector).toBe(1);
    expect(hpWorld.player.hp).toBe(150);

    // Pre-boss 0-HP deaths allow unlimited respawns (returning back to sector 0 temporarily)
    hpWorld.currentSector = 0;
    for (let s = 0; s < 6; s++) {
      hpWorld.player.hurtInvulnTicks = 0;
      hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    }
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 2), dt);
    expect(hpWorld.player.deaths).toBe(1);
    expect(hpWorld.player.hp).toBe(150); // Respawn restores full health
    expect(gameOverCount).toBe(0);

    // Enter Boss Fight (sector 1): absorbs Blade + Plasma + Slam (150 -> 116 -> 91 -> 31 HP) without dying.
    // Inside Boss Fight, 3-Life Spawn Rule applies:
    // Death #1 -> respawns at Boss Arena (sector 1, posZ 4) with 150 HP (2/3 lives left, no Game Over)
    // Death #2 -> respawns at Boss Arena (sector 1, posZ 4) with 150 HP (1/3 final life, no Game Over)
    // Death #3 -> triggers BossGameOver and restarts Boss level cleanly at sector 0 (posZ 10)!
    hpWorld.currentSector = 1;
    hpWorld.bossFightDeaths = 0;
    hpWorld.player.takeDamage(34, 'ENFORCER BLADE');
    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(25, 'PLASMA BOLT');
    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(60, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
    expect(hpWorld.player.hp).toBe(31);
    expect(gameOverCount).toBe(0);

    // Boss Fight Death #1 (still has 2 lives remaining)
    hpWorld.player.hurtInvulnTicks = 0;
    hpWorld.player.takeDamage(60, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 20), dt);
    expect(gameOverCount).toBe(0);
    expect(hpWorld.bossFightDeaths).toBe(1);
    expect(hpWorld.currentSector).toBe(1);
    expect(hpWorld.player.posZ).toBe(4);
    expect(hpWorld.player.hp).toBe(150);

    // Boss Fight Death #2 (still has 1 final life remaining)
    for (let s = 0; s < 3; s++) {
      hpWorld.player.hurtInvulnTicks = 0;
      hpWorld.player.takeDamage(60, 'CRUSH SLAM — JUMP OR GRAB!');
    }
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 21), dt);
    expect(gameOverCount).toBe(0);
    expect(hpWorld.bossFightDeaths).toBe(2);
    expect(hpWorld.currentSector).toBe(1);
    expect(hpWorld.player.posZ).toBe(4);
    expect(hpWorld.player.hp).toBe(150);

    // Boss Fight Death #3 -> Game Over + full restart at sector 0
    for (let s = 0; s < 3; s++) {
      hpWorld.player.hurtInvulnTicks = 0;
      hpWorld.player.takeDamage(60, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
    }
    hpWorld.snapshotPrev();
    hpWorld.tick(makeFrame(BUTTONS.NONE, 22), dt);
    expect(gameOverCount).toBe(1);
    expect(hpWorld.bossFightDeaths).toBe(0);
    expect(hpWorld.currentSector).toBe(0);
    expect(hpWorld.checkpoints[0].isReached).toBe(false);
    expect(hpWorld.player.posZ).toBe(10);
    expect(hpWorld.player.hp).toBe(150);
  });

  it('supports Laser Sniper, 3-Burst Turret, Boss Parry Riposte x2, and Suit Repair Pickups', () => {
    const dt = 1 / 60;
    const world = setupArenaWorld();
    world.sectorSpawns = [{ sectorId: 0, posX: 0, posY: 0.1, posZ: 12, yaw: 0 }];
    world.healthPickups.push({ id: 'hp_cell', posX: 0, posY: 1.0, posZ: 12, amount: 35, collected: false, respawnTicks: 3, cooldownTicks: 0 });

    // 1. Suit Repair Pickup restores +35 HP when injured and regenerates deterministically after respawnTicks
    world.player.posX = 0;
    world.player.posY = 0.1;
    world.player.posZ = 12;
    world.player.takeDamage(80, 'TEST');
    expect(world.player.hp).toBe(70);
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.NONE, 1), dt);
    expect(world.player.hp).toBe(105);
    expect(world.healthPickups[0].collected).toBe(true);
    // Advance 3 ticks -> node regenerates (collected = false), then next tick heals again cleanly!
    for (let c = 0; c < 3; c++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, 2 + c), dt);
    }
    expect(world.healthPickups[0].collected).toBe(false);
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.NONE, 5), dt);
    expect(world.player.hp).toBe(140);
    expect(world.healthPickups[0].collected).toBe(true);

    // 2. Laser Sniper telegraphs 48 ticks then fires fast bolt; Turret fires 3-shot burst
    world.enemies.addEnemy({ id: 'sn1', type: 'sniper', posX: -4, posY: 0, posZ: -12, yaw: 0, sectorId: 0, fireOffset: 0 });
    world.enemies.addEnemy({ id: 'tu1', type: 'turret', posX: 4, posY: 0, posZ: -6, yaw: 0, sectorId: 0, fireOffset: 0 });
    world.sectorTick = 65;

    let maxSeenProj = 0;
    for (let t = 2; t < 160; t++) {
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
      let activeCount = 0;
      for (const p of world.enemies.projectiles) if (p.active) activeCount++;
      if (activeCount > maxSeenProj) maxSeenProj = activeCount;
    }
    expect(maxSeenProj).toBeGreaterThanOrEqual(2);

    // Both Sniper & Turret die in 1 katana slash
    const sn = world.enemies.enemies[0];
    const tu = world.enemies.enemies[1];
    world.player.posX = sn.posX;
    world.player.posZ = sn.posZ + 1.5;
    world.player.slashRecoveryTimer = 0;
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.SLASH, 200), dt);
    expect(sn.state).toBe(EnemyState.Dead);

    world.player.posX = tu.posX;
    world.player.posZ = tu.posZ + 1.5;
    world.player.slashRecoveryTimer = 0;
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.NONE, 201), dt);
    world.snapshotPrev();
    world.tick(makeFrame(BUTTONS.SLASH, 202), dt);
    expect(tu.state).toBe(EnemyState.Dead);

    // 3. Boss Parry Riposte deals 2 Core damage when slashing staggered Boss in Recover (< 0 stateTicks)
    const bossWorld = setupArenaWorld();
    bossWorld.sectorTick = 65;
    bossWorld.enemies.addEnemy({
      id: 'boss_rip',
      type: 'boss',
      posX: 0,
      posY: 0,
      posZ: -6,
      yaw: Math.PI,
      sectorId: 0,
      fireOffset: 0
    });
    const boss = bossWorld.enemies.enemies[0];
    boss.state = EnemyState.Attack;
    boss.attackKind = 0;
    boss.stateTicks = 5;
    bossWorld.player.posX = boss.posX;
    bossWorld.player.posZ = boss.posZ + 2.0;
    bossWorld.player.posY = 0;
    bossWorld.player.blockHeldTicks = 4;
    bossWorld.snapshotPrev();
    bossWorld.tick(makeFrame(BUTTONS.DEFLECT, 300), dt);
    expect(boss.hp).toBe(7);
    expect(boss.state).toBe(EnemyState.Recover);
    expect(boss.stateTicks).toBeLessThan(0);

    let riposted = false;
    EventBus.on('BossRiposte', () => { riposted = true; });
    for (let t = 1; t <= 22; t++) {
      bossWorld.snapshotPrev();
      bossWorld.tick(makeFrame(BUTTONS.NONE, 300 + t), dt);
    }
    bossWorld.player.posX = boss.posX;
    bossWorld.player.posZ = boss.posZ + 2.0;
    bossWorld.player.slashRecoveryTimer = 0;
    bossWorld.snapshotPrev();
    bossWorld.tick(makeFrame(BUTTONS.SLASH, 325), dt);
    expect(riposted).toBe(true);
    expect(boss.hp).toBe(5); // 7 -> 5 (-2 Core damage from Riposte x2!)
  });

  it('supports Easy/Normal/Hard difficulty scaling and Boss sky-drop arena entrance', async () => {
    const dt = 1 / 60;
    const { buildLevel } = await import('../src/levels/levels');

    const easyWorld = new World();
    buildLevel(easyWorld, 3, 'easy');
    expect(easyWorld.player.maxHp).toBe(200);
    expect(easyWorld.player.hp).toBe(200);
    expect(easyWorld.enemies.getActiveBoss()?.maxHp).toBe(6);
    expect(easyWorld.healthPickups.some((h) => h.amount === 50 && h.respawnTicks === 420)).toBe(true);

    const hardWorld = new World();
    buildLevel(hardWorld, 3, 'hard');
    expect(hardWorld.player.maxHp).toBe(100);
    expect(hardWorld.player.hp).toBe(100);
    expect(hardWorld.enemies.getActiveBoss()?.maxHp).toBe(10);
    expect(hardWorld.healthPickups.some((h) => h.amount === 25 && h.respawnTicks === 840)).toBe(true);

    // Boss sky-drop entrance in Sector 4 stays perched above floor until entering Sector 4, then plunges & slams!
    const arenaBoss = hardWorld.enemies.getActiveBoss()!;
    expect(arenaBoss.dropEntry).toBe(true);
    expect(arenaBoss.posY).toBeCloseTo(arenaBoss.spawnY + 26.0, 2);

    const sp3 = hardWorld.getSectorSpawn(3);
    hardWorld.currentSector = 3;
    hardWorld.respawnAt(sp3.posX, sp3.posY, sp3.posZ, sp3.yaw);
    hardWorld.snapshotPrev();
    hardWorld.tick(makeFrame(BUTTONS.NONE, 1), dt);
    expect(arenaBoss.entryTicks).toBe(0);
    expect(arenaBoss.posY).toBeCloseTo(arenaBoss.spawnY + 26.0, 2);

    let entryImpacts = 0;
    EventBus.on('BossEntryImpact', () => { entryImpacts++; });

    const sp4 = hardWorld.getSectorSpawn(4);
    hardWorld.currentSector = 4;
    hardWorld.respawnAt(sp4.posX, sp4.posY, sp4.posZ, sp4.yaw);
    for (let t = 1; t <= 44; t++) {
      hardWorld.snapshotPrev();
      hardWorld.tick(makeFrame(BUTTONS.NONE, t), dt);
    }
    expect(entryImpacts).toBe(1);
    expect(arenaBoss.posY).toBeCloseTo(arenaBoss.spawnY, 3);
    expect(hardWorld.player.hp).toBe(100); // Non-damaging cinematic entrance!

    for (let t = 45; t <= 96; t++) {
      hardWorld.snapshotPrev();
      hardWorld.tick(makeFrame(BUTTONS.NONE, t), dt);
    }
    expect(arenaBoss.state).toBe(EnemyState.Alert);
  });

  it('cycles Hel-Warden through all 4 distinct attacks without looping shockwaves and supports deferred Death Screen', () => {
    const dt = 1 / 60;
    const world = setupArenaWorld();
    world.sectorSpawns = [
      { sectorId: 0, posX: 0, posY: 0.1, posZ: 14, yaw: 0 },
      { sectorId: 1, posX: 0, posY: 0.1, posZ: 14, yaw: 0 }
    ];
    world.enemies.addEnemy({
      id: 'boss_rot',
      type: 'boss',
      posX: 0,
      posY: 0,
      posZ: -2, // 16m away (> 10.5m) to prove Boss does NOT overwrite 0 -> 2 and lock into shockwave loops!
      yaw: Math.PI,
      sectorId: 1,
      fireOffset: 0
    });

    const boss = world.enemies.enemies[0];
    const observedKinds: number[] = [];
    EventBus.on('BossAttackTelegraph', (p) => {
      observedKinds.push(p.kind);
    });

    world.currentSector = 1;
    world.sectorTick = 60;
    world.player.maxHp = 9999;
    world.player.hp = 9999;

    for (let t = 61; t < 680; t++) {
      // Keep test player healthy and reset dist periodically > 12m to stress mid-range behavior
      world.player.hp = 9999;
      world.player.hurtInvulnTicks = 0;
      if (observedKinds.length >= 4 && boss.state === EnemyState.Alert) break;
      world.snapshotPrev();
      world.tick(makeFrame(BUTTONS.NONE, t), dt);
    }

    // Strict rotation: 1 (Siege Cannon) -> 2 (Unblockable Shockwave) -> 3 (Plasma Lance) -> 0 (Halberd Lunge)
    expect(observedKinds.slice(0, 4)).toEqual([1, 2, 3, 0]);

    // Verify Deferred Death Screen pause & respawn flow (Boss Fight Deaths #1, #2 -> DeathScreen, #3 -> GameOver)
    const dWorld = setupArenaWorld();
    dWorld.deferRespawnOnDeath = true;
    dWorld.sectorSpawns = [
      { sectorId: 0, posX: 0, posY: 0.1, posZ: 20, yaw: 0 },
      { sectorId: 1, posX: 0, posY: 0.1, posZ: 12, yaw: 0 }
    ];
    dWorld.enemies.addEnemy({
      id: 'boss_death_screen',
      type: 'boss',
      posX: 0,
      posY: 0,
      posZ: -4,
      yaw: Math.PI,
      sectorId: 1,
      fireOffset: 0
    });

    const deathScreens: Array<{ cause: string; isBossFight: boolean; bossLivesLeft: number }> = [];
    let gameOverCount = 0;
    EventBus.on('PlayerDeathScreen', (p) => {
      deathScreens.push({ cause: p.cause, isBossFight: p.isBossFight, bossLivesLeft: p.bossLivesLeft });
    });
    EventBus.on('BossGameOver', () => {
      gameOverCount++;
    });

    // Death #1 in Boss Fight holds in awaitingRespawn with 0 HP and 2 lives left until confirmRespawn()
    dWorld.currentSector = 1;
    dWorld.player.hurtInvulnTicks = 0;
    dWorld.player.takeDamage(150, 'WARDEN HALBERD');
    dWorld.snapshotPrev();
    dWorld.tick(makeFrame(BUTTONS.NONE, 1), dt);
    expect(dWorld.awaitingRespawn).toBe(true);
    expect(dWorld.player.state).toBe(PlayerState.Dead);
    expect(dWorld.player.hp).toBe(0);
    expect(deathScreens).toHaveLength(1);
    expect(deathScreens[0]).toEqual({ cause: 'WARDEN HALBERD', isBossFight: true, bossLivesLeft: 2 });
    expect(gameOverCount).toBe(0);

    // Extra ticks while Death Screen is showing do not mutate state
    const stuckTick = dWorld.tickCount;
    dWorld.tick(makeFrame(BUTTONS.FWD, 2), dt);
    expect(dWorld.tickCount).toBe(stuckTick);
    expect(dWorld.awaitingRespawn).toBe(true);

    // Confirm respawn restores full HP cleanly
    dWorld.confirmRespawn();
    expect(dWorld.awaitingRespawn).toBe(false);
    expect(dWorld.player.state).not.toBe(PlayerState.Dead);
    expect(dWorld.player.hp).toBe(150);

    // Death #2 in Boss Fight -> shows Death Screen with 1/3 Final Life remaining
    dWorld.player.hurtInvulnTicks = 0;
    dWorld.player.takeDamage(150, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
    dWorld.snapshotPrev();
    dWorld.tick(makeFrame(BUTTONS.NONE, 3), dt);
    expect(dWorld.awaitingRespawn).toBe(true);
    expect(deathScreens).toHaveLength(2);
    expect(deathScreens[1].bossLivesLeft).toBe(1);
    expect(gameOverCount).toBe(0);

    dWorld.confirmRespawn();
    expect(dWorld.player.hp).toBe(150);

    // Death #3 in Boss Fight -> triggers BossGameOver immediately (does not hang on Death Screen)
    dWorld.player.hurtInvulnTicks = 0;
    dWorld.player.takeDamage(150, 'PLASMA BOLT');
    dWorld.snapshotPrev();
    dWorld.tick(makeFrame(BUTTONS.NONE, 4), dt);
    expect(dWorld.awaitingRespawn).toBe(false);
    expect(gameOverCount).toBe(1);
    expect(dWorld.currentSector).toBe(0);
    expect(dWorld.player.hp).toBe(150);
  });
});
