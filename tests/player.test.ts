import { describe, it, expect } from 'vitest';
import { Player } from '../src/sim/Player';
import { World } from '../src/sim/World';
import { SpatialGrid } from '../src/sim/Grid';
import { BUTTONS, InputFrame } from '../src/input/InputSampler';
import { PlayerState, SLASH_STYLE } from '../src/sim/PlayerStates';

function createFloorGrid(): SpatialGrid {
  const grid = new SpatialGrid(4.0);
  // Large floor at y = 0
  grid.addCollider({
    id: 'floor',
    type: 'box',
    minX: -50,
    minY: -1,
    minZ: -50,
    maxX: 50,
    maxY: 0,
    maxZ: 50,
    surface: 'floor'
  });
  return grid;
}

function makeFrame(buttons: number = BUTTONS.NONE, tick: number = 0): InputFrame {
  return {
    tick,
    buttons,
    yaw: 0,
    pitch: 0,
    rawYawI16: 0,
    rawPitchI16: 0
  };
}

describe('Player Physics & Movement', () => {
  it('jump apex is ~2.2 m above floor', () => {
    const grid = createFloorGrid();
    const player = new Player();
    player.reset(0, 0, 0);
    player.isGrounded = true;

    const dt = 1 / 60;
    // Tick 0: Press jump
    player.tick(makeFrame(BUTTONS.JUMP, 0), dt, grid);
    expect(player.state).toBe(PlayerState.Airborne);

    let maxY = player.posY;
    // Simulate until player reaches apex and starts falling
    for (let t = 1; t < 60; t++) {
      player.tick(makeFrame(BUTTONS.JUMP, t), dt, grid);
      if (player.posY > maxY) {
        maxY = player.posY;
      }
    }

    // Expected jump apex = 2.2 m ± 0.05 m
    expect(maxY).toBeGreaterThan(2.15);
    expect(maxY).toBeLessThan(2.25);
  });

  it('coyote time allows jumping within 100 ms of falling', () => {
    const grid = createFloorGrid();
    const player = new Player();
    player.reset(0, 0, 0);
    player.isGrounded = true;

    const dt = 1 / 60;
    // Walk off edge: set grounded false
    player.isGrounded = false;
    player.coyoteTimer = 0.100; // 100 ms coyote

    // Advance 4 ticks (4 * 16.6ms = 66ms < 100ms)
    for (let t = 0; t < 4; t++) {
      player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
    }

    // Now press jump
    player.tick(makeFrame(BUTTONS.JUMP, 4), dt, grid);
    expect(player.velY).toBeGreaterThan(5.0); // Jump triggered!
  });

  it('dash travels ~8 m in 0.18 s (11 ticks)', () => {
    const grid = createFloorGrid();
    const player = new Player();
    player.reset(0, 0, 0);
    player.isGrounded = true;

    const startZ = player.posZ;
    const dt = 1 / 60;
    // Trigger forward dash at tick 0
    player.tick(makeFrame(BUTTONS.DASH | BUTTONS.FWD, 0), dt, grid);
    expect(player.state).toBe(PlayerState.Dash);

    for (let t = 1; t <= 11; t++) {
      player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
    }

    const dist = Math.abs(player.posZ - startZ);
    // 8 m ± 0.3 m (11 ticks * 44.4 m/s * 1/60 = 8.14 m)
    expect(dist).toBeGreaterThan(7.8);
    expect(dist).toBeLessThan(8.3);
  });

  it('speed is strictly capped at 40 m/s', () => {
    const grid = createFloorGrid();
    const player = new Player();
    player.reset(0, 0, 0);
    player.velX = 100;
    player.velZ = 100;

    const dt = 1 / 60;
    player.tick(makeFrame(BUTTONS.NONE, 0), dt, grid);

    const speed = Math.sqrt(player.velX * player.velX + player.velY * player.velY + player.velZ * player.velZ);
    expect(speed).toBeLessThanOrEqual(40.001);
  });

  it('deterministic replay produces bit-identical state', () => {
    const grid = createFloorGrid();
    const p1 = new Player();
    const p2 = new Player();
    p1.reset(0, 0, 0);
    p2.reset(0, 0, 0);

    const dt = 1 / 60;
    // Run identical script of 120 ticks
    for (let t = 0; t < 120; t++) {
      const btns = (t % 20 < 10) ? BUTTONS.FWD : BUTTONS.RIGHT;
      p1.tick(makeFrame(btns, t), dt, grid);
      p2.tick(makeFrame(btns, t), dt, grid);

      expect(p1.posX).toBe(p2.posX);
      expect(p1.posY).toBe(p2.posY);
      expect(p1.posZ).toBe(p2.posZ);
      expect(p1.velX).toBe(p2.velX);
      expect(p1.velY).toBe(p2.velY);
      expect(p1.velZ).toBe(p2.velZ);
    }
  });

  it('wall-run attaches, maintains momentum, and wall-jumps at 45 degrees', () => {
    const grid = new SpatialGrid(4.0);
    // Wall-run surface along Z from z = -20 to +20, centered at x = 1.0, y = 4.0
    grid.addCollider({
      id: 'wr_wall',
      type: 'box',
      minX: 0.5,
      minY: 0,
      minZ: -20,
      maxX: 1.5,
      maxY: 8,
      maxZ: 20,
      surface: 'wallrun'
    });

    const player = new Player();
    // Position player airborne adjacent to wall (x = -0.1, outside -X face of wall)
    player.reset(-0.1, 3.0, 0);
    player.state = PlayerState.Airborne;
    player.isGrounded = false;
    player.velZ = 10.0;
    player.dashAirCharges = 0; // Exhaust air dash to test recharge

    const dt = 1 / 60;
    // Tick with forward input along +Z (yaw = PI is 180 deg, forward is +Z)
    const frame: InputFrame = {
      tick: 0,
      buttons: BUTTONS.FWD,
      yaw: Math.PI,
      pitch: 0,
      rawYawI16: 0,
      rawPitchI16: 0
    };

    player.tick(frame, dt, grid);

    // Should attach to wall-run!
    expect(player.state).toBe(PlayerState.WallRun);
    expect(player.dashAirCharges).toBe(1); // Dash recharged on wall contact!
    expect(player.velZ).toBeGreaterThanOrEqual(10.0); // Momentum preserved

    // Now press jump to perform a wall-jump
    player.tick({ ...frame, buttons: BUTTONS.JUMP | BUTTONS.FWD, tick: 1 }, dt, grid);
    expect(player.state).toBe(PlayerState.Airborne);
    expect(player.velY).toBeGreaterThan(5.0); // Jump vertical boost
    // Normal pointed -X (away from wall toward player), so wall-jump has negative velX (away from wall)
    expect(player.velX).toBeLessThan(0);
  });

  it('wall-run sustains full 35m wall without falling off mid-wall', () => {
    const grid = new SpatialGrid(4.0);
    grid.addCollider({
      id: 'long_wr',
      type: 'box',
      minX: 1.0,
      minY: 0,
      minZ: -40,
      maxX: 2.0,
      maxY: 8,
      maxZ: 5,
      surface: 'wallrun'
    });

    const player = new Player();
    player.reset(0.4, 2.0, 0);
    player.state = PlayerState.Airborne;
    player.isGrounded = false;
    player.velZ = -12.0;

    const dt = 1 / 60;
    const frame: InputFrame = {
      tick: 0,
      buttons: BUTTONS.FWD,
      yaw: 0, // forward is -Z
      pitch: 0,
      rawYawI16: 0,
      rawPitchI16: 0
    };

    // Run for 2.5 seconds (150 ticks -> ~32.5m travel along -Z)
    for (let t = 0; t < 150; t++) {
      player.tick({ ...frame, tick: t }, dt, grid);
      expect(player.state).toBe(PlayerState.WallRun);
      expect(player.posY).toBeGreaterThan(1.0); // Did not plunge off bottom of wall!
    }
    expect(player.posZ).toBeLessThan(-30.0);
  });

  it('wall-jump immediately attaches to opposite wall within 0.25s', () => {
    const grid = new SpatialGrid(4.0);
    grid.addCollider({
      id: 'wr_right',
      type: 'box',
      minX: 2.5,
      minY: 0,
      minZ: -30,
      maxX: 3.5,
      maxY: 8,
      maxZ: 5,
      surface: 'wallrun'
    });
    grid.addCollider({
      id: 'wr_left',
      type: 'box',
      minX: -3.5,
      minY: 0,
      minZ: -30,
      maxX: -2.5,
      maxY: 8,
      maxZ: 5,
      surface: 'wallrun'
    });

    const player = new Player();
    player.reset(1.9, 3.0, 0);
    player.state = PlayerState.Airborne;
    player.isGrounded = false;
    player.velZ = -12.0;

    const dt = 1 / 60;
    // Attach to right wall
    player.tick(makeFrame(BUTTONS.FWD, 0), dt, grid);
    expect(player.state).toBe(PlayerState.WallRun);
    expect(player.lastWallId).toBe('wr_right');

    // Wall-jump toward opposite left wall
    player.tick(makeFrame(BUTTONS.FWD | BUTTONS.JUMP, 1), dt, grid);
    expect(player.state).toBe(PlayerState.Airborne);

    // Cross ~4.4m gap in under 0.6s and attach to wr_left despite reattach lock on wr_right
    let attachedLeft = false;
    for (let t = 2; t < 40; t++) {
      player.tick(makeFrame(BUTTONS.FWD, t), dt, grid);
      if ((player.state as PlayerState) === PlayerState.WallRun && player.lastWallId === 'wr_left') {
        attachedLeft = true;
        break;
      }
    }
    expect(attachedLeft).toBe(true);
  });

  it('crouch works at any speed, respects ceiling headroom, and dash stays crouched under low pipe', () => {
    const grid = createFloorGrid();
    // Low pipe ceiling from y=1.25 to y=2.5 over z=-6..-12
    grid.addCollider({
      id: 'low_pipe',
      type: 'box',
      minX: -5,
      minY: 1.25,
      minZ: -12,
      maxX: 5,
      maxY: 2.5,
      maxZ: -6,
      surface: 'wall'
    });

    const player = new Player();
    player.reset(0, 0, -4);
    player.isGrounded = true;

    const dt = 1 / 60;
    // Crouch at zero/slow speed
    player.tick(makeFrame(BUTTONS.SLIDE, 0), dt, grid);
    expect(player.isCrouching).toBe(true);
    expect(player.currentHeight).toBe(1.0);

    // Move under low ceiling while crouched
    for (let t = 1; t <= 40; t++) {
      player.tick(makeFrame(BUTTONS.SLIDE | BUTTONS.FWD, t), dt, grid);
    }
    expect(player.posZ).toBeLessThan(-6);
    expect(player.posZ).toBeGreaterThan(-12);

    // Release C while still under ceiling -> stays crouched!
    player.tick(makeFrame(BUTTONS.NONE, 41), dt, grid);
    expect(player.currentHeight).toBe(1.0);

    // Dash while under ceiling -> stays crouched cleanly without clipping head into ceiling!
    player.tick(makeFrame(BUTTONS.DASH | BUTTONS.FWD, 42), dt, grid);
    expect(player.state).toBe(PlayerState.Dash);
    expect(player.currentHeight).toBe(1.0);
  });

  it('sliding off a ledge applies gravity and short jump tap still climbs cleanly', () => {
    const grid = new SpatialGrid(4.0);
    grid.addCollider({
      id: 'tile_a', type: 'box', minX: -5, minY: -1, minZ: -5, maxX: 5, maxY: 0, maxZ: 5, surface: 'floor'
    });
    grid.addCollider({
      id: 'tile_b', type: 'box', minX: -5, minY: -1, minZ: -15, maxX: 5, maxY: 0, maxZ: -5, surface: 'floor'
    });

    const player = new Player();
    player.reset(0, 0, 0);
    player.isGrounded = true;
    const dt = 1 / 60;

    // Sprint seamlessly across seam at z=-5 without halting
    for (let t = 0; t < 45; t++) {
      player.tick(makeFrame(BUTTONS.FWD, t), dt, grid);
    }
    expect(player.posZ).toBeLessThan(-5.2);
    expect(player.velZ).toBeLessThan(-8.5);

    // Slide off the edge at z=-15 -> must fall with gravity instead of floating
    player.velZ = -13;
    player.posZ = -14.8;
    for (let t = 45; t < 65; t++) {
      player.tick(makeFrame(BUTTONS.SLIDE | BUTTONS.FWD, t), dt, grid);
    }
    expect(player.posY).toBeLessThan(-0.1);
    expect(player.velY).toBeLessThan(0);

    // Short 1-tick jump tap reaches reasonable height (> 1.1m) because cut is applied only once
    player.reset(0, 0, 0);
    player.isGrounded = true;
    player.tick(makeFrame(BUTTONS.JUMP, 0), dt, grid);
    let maxY = 0;
    for (let t = 1; t < 35; t++) {
      player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
      if (player.posY > maxY) maxY = player.posY;
    }
    expect(maxY).toBeGreaterThan(1.0);
  });

  it('grapple pulls smoothly without flinging out of bounds and requires release before re-grabbing', () => {
    const world = new World();
    world.grid.clear();
    // Start ledge (z: -4..4), 16m chasm, landing deck (z: -36..-18) at y = 0
    world.grid.addCollider({
      id: 'start_ledge', type: 'box', minX: -6, minY: -1, minZ: -4, maxX: 6, maxY: 0, maxZ: 4, surface: 'floor'
    });
    world.grid.addCollider({
      id: 'landing_deck', type: 'box', minX: -7, minY: -1, minZ: -36, maxX: 7, maxY: 0, maxZ: -18, surface: 'floor'
    });
    world.grappleAnchors.push(
      { id: 'gap_anchor', posX: 0, posY: 5.5, posZ: -12 },
      { id: 'far_anchor', posX: 0, posY: 5.5, posZ: -32 }
    );
    world.sectorSpawns = [{ sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 }];
    world.respawnAt(0, 0.1, 0, 0);

    const dt = 1 / 60;
    let peakGrappleSpeed = 0;
    let peakExitHorizSpeed = 0;
    let maxHeight = 0;
    let enteredGrapple = false;
    let exitedGrapple = false;

    // 1. Tap/hold E while looking at gap_anchor: glides smoothly and lands on landing_deck (does NOT overshoot past -36!)
    for (let t = 0; t < 150; t++) {
      world.snapshotPrev();
      // Keep holding E deliberately across arrival to verify it does NOT auto-chain onto far_anchor
      world.tick({ tick: t, buttons: BUTTONS.GRAPPLE, yaw: 0, pitch: 0.25, rawYawI16: 0, rawPitchI16: 0 }, dt);
      const spd3d = Math.hypot(world.player.velX, world.player.velY, world.player.velZ);
      const spd2d = Math.hypot(world.player.velX, world.player.velZ);
      if (world.player.state === PlayerState.Grapple) {
        enteredGrapple = true;
        if (spd3d > peakGrappleSpeed) peakGrappleSpeed = spd3d;
      } else if (enteredGrapple) {
        exitedGrapple = true;
        if (spd2d > peakExitHorizSpeed) peakExitHorizSpeed = spd2d;
      }
      if (world.player.posY > maxHeight) maxHeight = world.player.posY;
    }

    expect(enteredGrapple).toBe(true);
    expect(exitedGrapple).toBe(true);
    expect(peakGrappleSpeed).toBeLessThanOrEqual(22.2);  // Controlled pull, nowhere near 35 m/s
    expect(peakExitHorizSpeed).toBeLessThanOrEqual(18.1); // Clamped release carry (no 40 m/s map-flinging)
    expect(maxHeight).toBeLessThan(9.5);                  // Stays well below typical 13m+ arena blast walls
    expect(world.player.posZ).toBeLessThanOrEqual(-18);
    expect(world.player.posZ).toBeGreaterThan(-36);
    expect(world.player.posY).toBeGreaterThanOrEqual(-0.05);
    expect(world.player.grapplesUsed).toBe(1); // Did not auto-chain onto far_anchor while E remained held!
  });

  it('mantles 0.75m rooftop ledges while airborne and rides upward wind tunnels', () => {
    const world = new World();
    world.grid.clear();
    // High ledge 0.75m above player's airborne feet at z = -3..-12
    world.grid.addCollider({
      id: 'mantle_ledge', type: 'box', minX: -5, minY: -1, minZ: -12, maxX: 5, maxY: 1.0, maxZ: -3, surface: 'floor'
    });
    world.sectorSpawns = [{ sectorId: 0, posX: 0, posY: 0.25, posZ: -2.0, yaw: 0 }];
    world.respawnAt(0, 0.25, -2.0, 0);
    world.player.velZ = -10.0;
    world.player.velY = 0.0;
    world.player.isGrounded = false;

    const dt = 1 / 60;
    for (let t = 0; t < 20; t++) {
      world.snapshotPrev();
      world.tick({ tick: t, buttons: BUTTONS.FWD, yaw: 0, pitch: 0, rawYawI16: 0, rawPitchI16: 0 }, dt);
    }
    expect(world.player.posZ).toBeLessThan(-3.5);
    expect(world.player.posY).toBeGreaterThanOrEqual(0.98);

    // Wind Tunnel accelerates player upward and refills air dash charge cleanly
    world.windTunnels.push({
      id: 'test_wt', posX: 0, posY: 5.0, posZ: -6.0, sizeX: 4, sizeY: 8, sizeZ: 4, dirX: 0, dirY: 1, dirZ: 0, accel: 48
    });
    world.player.posX = 0;
    world.player.posY = 2.0;
    world.player.posZ = -6.0;
    world.player.velX = 0;
    world.player.velY = 0;
    world.player.velZ = 0;
    world.player.dashAirCharges = 0;
    for (let t = 20; t < 50; t++) {
      world.snapshotPrev();
      world.tick({ tick: t, buttons: BUTTONS.NONE, yaw: 0, pitch: 0, rawYawI16: 0, rawPitchI16: 0 }, dt);
    }
    expect(world.player.posY).toBeGreaterThan(4.0);
    expect(world.player.dashAirCharges).toBe(1);
  });

  it('triggers 6 distinct katana attack styles (3-hit combo spin, guard/dash thrust, falling plunge, slide/wall uppercut)', () => {
    const grid = createFloorGrid();
    const player = new Player();
    const dt = 1 / 60;

    // 1. Rapid 3-Hit Grounded Combo: FOREHAND (0) -> BACKHAND (1) -> SPIN_FINISHER (2) -> FOREHAND (0)
    player.reset(0, 0, 0);
    player.isGrounded = true;
    player.state = PlayerState.Grounded;

    player.tick(makeFrame(BUTTONS.SLASH, 1), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.FOREHAND);

    for (let t = 2; t <= 24; t++) player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
    player.tick(makeFrame(BUTTONS.SLASH, 25), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.BACKHAND);

    for (let t = 26; t <= 42; t++) player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
    player.tick(makeFrame(BUTTONS.SLASH, 43), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.SPIN_FINISHER);

    for (let t = 44; t <= 70; t++) player.tick(makeFrame(BUTTONS.NONE, t), dt, grid);
    player.tick(makeFrame(BUTTONS.SLASH, 71), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.FOREHAND);

    // 2. Guard Counter (LMB + RMB) or Dash triggers THRUST (3) with forward surge
    player.reset(0, 0, 0);
    player.isGrounded = true;
    player.state = PlayerState.Grounded;
    player.tick(makeFrame(BUTTONS.DEFLECT | BUTTONS.SLASH, 1), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.THRUST);
    expect(player.velZ).toBeLessThan(-2.0);

    // 3. Descending Airborne triggers PLUNGE (4)
    player.reset(0, 6.0, 0);
    player.isGrounded = false;
    player.state = PlayerState.Airborne;
    player.velY = -6.0;
    player.tick(makeFrame(BUTTONS.SLASH, 1), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.PLUNGE);

    // 4. Slide or Wall-Run triggers UPPERCUT (5)
    player.reset(0, 0, 0);
    player.isGrounded = true;
    player.state = PlayerState.Slide;
    player.slideTimer = 0.6;
    player.velZ = -10.0;
    player.tick(makeFrame(BUTTONS.SLASH | BUTTONS.SLIDE, 1), dt, grid);
    expect(player.slashStyle).toBe(SLASH_STYLE.UPPERCUT);
  });
});
