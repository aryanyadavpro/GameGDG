import { World } from '../sim/World';
import { SurfaceType } from '../sim/Collision';

/**
 * Level 1: DHARMA ASCENT // 01
 * Twisted multi-elevation Ghostrunner-style cyberpunk course across 3 sectors:
 * - Sector 0: Rooftop Neon Alley, Pipe Slide, First Enforcer Swordsman, 90° Right Twin Billboard Wall-Run (+ lower recovery route)
 * - Sector 1: Industrial Dharma Bay, Timed Laser Gates, 2 Swordsmen + Drone, Vertical Launch Shaft, 90° Left S-Curve Canyon, Glass Shatter Dash
 * - Sector 2: Grapple Abyss, Paradox Ghost-Door & Exterior Bypass, Crumbling Catwalks, Laser Corridor, Skyline Wall-Run + Grapple Summit Finale
 */
export function buildNeonArcology(world: World): void {
  world.grid.clear();
  world.enemies.clear();
  world.switchPads.length = 0;
  world.doors.length = 0;
  world.checkpoints.length = 0;
  world.crumblingPlatforms.length = 0;
  world.glassPanels.length = 0;
  world.timedLasers.length = 0;
  world.grappleAnchors.length = 0;
  world.jumpPads.length = 0;
  world.decorBoxes.length = 0;
  world.decorBillboards.length = 0;
  world.decorPuddleGlows.length = 0;
  world.decorVents.length = 0;
  world.decorSteamPipes.length = 0;
  world.decorBarrels.length = 0;
  world.decorCables.length = 0;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 41, posY: 1.1, posZ: -56, yaw: 0 },
    { sectorId: 2, posX: -10, posY: 7.1, posZ: -127, yaw: 0 }
  ];

  // ==================== SECTOR 0: Rooftop Neon Alley -> 90° Right Wall-Run ====================
  // 0A: Spawn Rooftop (x: -5..5, z: -15..+3, top y = 0)
  addTopPlatform(world, 's0_start', 0, 0, -6, 10, 1, 18);
  // Chainlink perimeter fences (Screenshot 1)
  world.decorBoxes.push(
    { x: -4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' },
    { x: 4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' },
    { x: -3.6, y: 0.8, z: -4.5, w: 2.0, h: 1.6, d: 2.6, kind: 'acUnit' },
    { x: 0, y: 0.015, z: -10, w: 0.7, h: 0.02, d: 3.5, kind: 'amberSlot' }
  );
  world.decorBarrels.push(
    { x: 3.9, y: 0, z: -3.5 },
    { x: 4.2, y: 0, z: -4.3 },
    { x: 3.5, y: 0, z: -4.4 }
  );
  world.decorPuddleGlows.push(
    { x: -2.2, y: 0, z: -9.5, w: 3.6, d: 5.5, color: 'red' },
    { x: 1.8, y: 0, z: -12.0, w: 3.2, d: 4.0, color: 'cyan' }
  );

  // Iconic "AD BBQ" & "EN HANCE" neon signs visible directly ahead on start
  world.decorBillboards.push(
    { x: -6.8, y: 5.8, z: -18, w: 5.2, h: 5.2, rotY: Math.PI * 0.14, kind: 'bbq' },
    { x: 11.5, y: 9.5, z: -38, w: 10.0, h: 5.0, rotY: -Math.PI * 0.22, kind: 'enhance' },
    { x: -7.5, y: 6.5, z: -34, w: 4.0, h: 2.0, rotY: Math.PI * 0.25, kind: 'kanjiCyan' }
  );
  world.decorCables.push(
    { x1: -8, y1: 10.5, z1: -6, x2: 8, y2: 11.5, z2: -13, sag: 2.6 },
    { x1: -9, y1: 11.5, z1: -22, x2: 9, y2: 10.0, z2: -29, sag: 2.9 },
    { x1: -8, y1: 12.0, z1: -40, x2: 10, y2: 13.0, z2: -46, sag: 3.1 }
  );

  // 0B: Mid Rooftop after 4.5m jump (z: -33.5..-19.5, top y = 0.4)
  addTopPlatform(world, 's0_mid1', 0, 0.4, -26.5, 9, 1, 14);
  // Slide Pipe Gantry (clearance = 1.25m above floor y=0.4 -> forces slide!)
  addBox(world, 's0_slide_pipe', 0, 2.4, -25.5, 9.4, 1.5, 4.2, 'wall');
  world.decorBoxes.push(
    { x: 0, y: 1.72, z: -23.4, w: 9.4, h: 0.16, d: 0.22, kind: 'curb' },
    { x: -4.2, y: 2.0, z: -25.5, w: 0.4, h: 3.2, d: 0.4, kind: 'pipe' },
    { x: 4.2, y: 2.0, z: -25.5, w: 0.4, h: 3.2, d: 0.4, kind: 'pipe' },
    { x: 0, y: 0.415, z: -25.5, w: 0.8, h: 0.02, d: 5.0, kind: 'amberSlot' }
  );

  // 0C: Enforcer Duel Terrace after 5.0m jump (z: -54.5..-38.5, top y = 0.6)
  addTopPlatform(world, 's0_duel1', 0, 0.6, -46.5, 10, 1, 16);
  world.decorBoxes.push(
    { x: 2.8, y: 0.63, z: -44.5, w: 2.4, h: 0.05, d: 3.4, kind: 'tarp' },
    { x: -3.6, y: 1.15, z: -48.5, w: 1.6, h: 1.1, d: 1.6, kind: 'crate' },
    { x: -4.9, y: 1.35, z: -46.5, w: 0.08, h: 1.5, d: 15.5, kind: 'fence' }
  );
  world.decorBillboards.push(
    { x: 0, y: 5.2, z: -57.5, w: 4.8, h: 2.4, rotY: 0, kind: 'liquor' }
  );
  // First Cyber-Enforcer Swordsman guarding the 90-deg turn!
  world.enemies.addEnemy({
    id: 'e_s0_blade1',
    type: 'swordsman',
    posX: 0,
    posY: 0.6,
    posZ: -48.0,
    yaw: Math.PI,
    sectorId: 0,
    fireOffset: 0
  });

  // 90° RIGHT TURN (+X): Twin Wall-Run Panels + Lower Recovery Catwalk
  // Wall-Run 0R (south face, player runs +X along z=-42.9)
  addBox(world, 's0_wr_right', 15, 3.0, -42.0, 16, 8, 1, 'wallrun');
  // Wall-Run 0L (north face, player runs +X along z=-47.6 after 5m wall-jump)
  addBox(world, 's0_wr_left', 27, 3.5, -48.5, 16, 8, 1, 'wallrun');
  world.decorBillboards.push(
    { x: 15, y: 8.5, z: -41.4, w: 7.0, h: 3.5, rotY: Math.PI, kind: 'kanjiOrange' },
    { x: 27, y: 9.0, z: -49.1, w: 8.0, h: 4.0, rotY: 0, kind: 'enhance' }
  );

  // Lower safety recovery catwalk beneath wall-runs so early drops launch right back up
  addTopPlatform(world, 's0_recovery', 21, -2.0, -45.5, 22, 1, 5);
  world.decorBoxes.push(
    { x: 21, y: -1.98, z: -45.5, w: 18, h: 0.02, d: 0.6, kind: 'amberSlot' }
  );
  world.jumpPads.push({
    id: 'jp_s0_recover',
    posX: 30,
    posY: -1.9,
    posZ: -45.5,
    sizeX: 3.2,
    sizeZ: 3.2,
    speed: 17.5
  });

  // 0D: Turn Left (-Z) Rooftop Landing (x: 35..47, z: -54..-40, top y = 1.0)
  addTopPlatform(world, 's0_end', 41, 1.0, -47, 12, 1, 14);
  world.decorPuddleGlows.push(
    { x: 41, y: 1.0, z: -47, w: 4.0, d: 4.0, color: 'cyan' }
  );

  // ==================== SECTOR 1: Industrial Dharma Bay -> Vertical Shaft -> S-Curve Canyon ====================
  // 1A: Industrial Bay Entry (x: 35..47, z: -74..-54, top y = 1.0)
  addTopPlatform(world, 's1_entry', 41, 1.0, -64, 12, 1, 20);

  // Checkpoint 1 Gate at (41, 3.0, -55)
  world.checkpoints.push({
    id: 'cp_sector1',
    sectorId: 0,
    posX: 41,
    posY: 3.0,
    posZ: -55,
    sizeX: 8,
    sizeY: 4,
    sizeZ: 1.5,
    isReached: false
  });

  // Industrial Dharma Interior Walls & Pipes (Screenshot 2 & 3 atmosphere)
  addBox(world, 's1_wall_west', 34.5, 5.0, -79, 1, 10, 52, 'wall');
  addBox(world, 's1_wall_east', 47.5, 5.0, -79, 1, 10, 52, 'wall');
  addBox(world, 's1_ceil_beam1', 41, 8.8, -60, 12, 1.2, 2.0, 'wall');
  addBox(world, 's1_ceil_beam2', 41, 8.8, -78, 12, 1.2, 2.0, 'wall');
  world.decorVents.push(
    { x: 35.05, y: 6.2, z: -60, rotY: Math.PI * 0.5 },
    { x: 35.05, y: 6.2, z: -67, rotY: Math.PI * 0.5 },
    { x: 46.95, y: 6.2, z: -83, rotY: -Math.PI * 0.5 },
    { x: 46.95, y: 6.2, z: -90, rotY: -Math.PI * 0.5 }
  );
  world.decorSteamPipes.push(
    { x: 35.5, y: 2.2, z: -63 },
    { x: 46.5, y: 2.5, z: -86 }
  );
  world.decorBoxes.push(
    { x: 41, y: 1.02, z: -64, w: 0.7, h: 0.02, d: 16.0, kind: 'amberSlot' },
    { x: 35.4, y: 7.4, z: -79, w: 0.6, h: 0.6, d: 48, kind: 'pipe' },
    { x: 46.6, y: 7.4, z: -79, w: 0.6, h: 0.6, d: 48, kind: 'pipe' }
  );

  // Static High Laser (slide under! bottom at y = 2.35, 1.35m clearance above y = 1.0)
  addKillBox(world, 's1_laser_slide', 41, 4.4, -64, 11.6, 4.1, 0.25);

  // Timed Vertical Laser Gate at z = -70 (1.08s OFF, 0.92s ON)
  addTimedLaser(world, 'tlaser_s1_1', 41, 2.8, -70, 11.6, 3.6, 0.25, 120, 55, 0);

  // 1B: Combat Arena Bay after 3.5m hop (x: 34..48, z: -97.5..-77.5, top y = 1.2)
  addTopPlatform(world, 's1_arena', 41, 1.2, -87.5, 14, 1, 20);
  world.decorBoxes.push(
    { x: 41, y: 1.22, z: -87.5, w: 0.7, h: 0.02, d: 14, kind: 'amberSlot' },
    { x: 37.5, y: 1.85, z: -82, w: 1.6, h: 1.3, d: 1.6, kind: 'crate' },
    { x: 44.5, y: 1.23, z: -91, w: 2.6, h: 0.05, d: 3.2, kind: 'tarp' }
  );
  world.enemies.addEnemy({
    id: 'e_s1_blade1',
    type: 'swordsman',
    posX: 38.0,
    posY: 1.2,
    posZ: -85.0,
    yaw: Math.PI,
    sectorId: 1,
    fireOffset: 0
  });
  world.enemies.addEnemy({
    id: 'e_s1_blade2',
    type: 'swordsman',
    posX: 44.0,
    posY: 1.2,
    posZ: -88.5,
    yaw: Math.PI,
    sectorId: 1,
    fireOffset: 15
  });
  world.enemies.addEnemy({
    id: 'e_s1_drone1',
    type: 'drone',
    posX: 41.0,
    posY: 4.5,
    posZ: -93.0,
    yaw: Math.PI,
    sectorId: 1,
    fireOffset: 24
  });

  // Vertical Launch Shaft (+5.8m up!)
  world.jumpPads.push({
    id: 'jp_s1_lift',
    posX: 41,
    posY: 1.3,
    posZ: -95.5,
    sizeX: 4.0,
    sizeZ: 3.5,
    speed: 20.5
  });

  // 1C: Upper Gantry after launch (x: 35..47, z: -110..-98, top y = 7.0)
  addTopPlatform(world, 's1_upper', 41, 7.0, -104, 12, 1, 12);
  addBox(world, 's1_shaft_back', 41, 8.0, -110.5, 14, 14, 1, 'wall');
  world.decorBillboards.push(
    { x: 41, y: 11.2, z: -109.9, w: 6.5, h: 3.2, rotY: 0, kind: 'kanjiCyan' }
  );

  // 90° LEFT TURN (-X): 3-Wall S-Curve Chasm Canyon (y = 7.0)
  addBox(world, 's1_wr1', 25.5, 9.0, -109.0, 17, 8, 1, 'wallrun');
  addBox(world, 's1_wr2', 13.5, 9.5, -102.5, 17, 8, 1, 'wallrun');
  addBox(world, 's1_wr3', 1.5, 10.0, -109.0, 13, 8, 1, 'wallrun');

  world.decorCables.push(
    { x1: 30, y1: 16, z1: -100, x2: 12, y2: 17, z2: -112, sag: 3.0 },
    { x1: 14, y1: 17, z1: -100, x2: -4, y2: 16, z2: -112, sag: 2.8 }
  );

  // 1D: Mid Ledge after S-Curve (x: -15..-5, z: -112..-100, top y = 7.0)
  addTopPlatform(world, 's1_ledge', -10, 7.0, -106, 10, 1, 12);
  world.enemies.addEnemy({
    id: 'e_s1_blade3',
    type: 'swordsman',
    posX: -10,
    posY: 7.0,
    posZ: -107.0,
    yaw: -Math.PI * 0.5,
    sectorId: 1,
    fireOffset: 10
  });

  // 90° RIGHT TURN (-Z) -> 7.5m Dash Chasm + Breakable Cyan Glass Pane
  addGlassPanel(world, 'glass_s1', -10, 9.2, -116, 9, 4.4, 0.35);

  // ==================== SECTOR 2: Grapple Abyss -> Paradox Switch / Bypass -> Crumbling Bridge -> Summit Finale ====================
  // 2A: Sector 2 Entry Platform (x: -16..-4, z: -137.5..-119.5, top y = 7.0)
  addTopPlatform(world, 's2_entry', -10, 7.0, -128.5, 12, 1, 18);
  world.checkpoints.push({
    id: 'cp_sector2',
    sectorId: 1,
    posX: -10,
    posY: 9.0,
    posZ: -125,
    sizeX: 8,
    sizeY: 4,
    sizeZ: 1.5,
    isReached: false
  });
  world.decorPuddleGlows.push(
    { x: -10, y: 7.0, z: -131, w: 4.5, d: 6.0, color: 'red' }
  );

  // Grapple Anchor over 16m chasm (z = -137.5 to -153.5)
  world.grappleAnchors.push({
    id: 'anchor_s2_1',
    posX: -10,
    posY: 13.5,
    posZ: -147
  });

  // 2B: Paradox Room (x: -17..-3, z: -171.5..-153.5, top y = 8.0)
  addTopPlatform(world, 's2_paradox', -10, 8.0, -162.5, 14, 1, 18);
  world.switchPads.push({
    id: 'pad_A',
    group: 'A',
    posX: -5.5,
    posY: 8.1,
    posZ: -162,
    radius: 1.6,
    isHeld: false
  });

  const doorColIdx = world.grid.addCollider({
    id: 'door_A_col',
    type: 'box',
    minX: -16.5,
    minY: 8.0,
    minZ: -171.0,
    maxX: -3.5,
    maxY: 13.0,
    maxZ: -170.5,
    surface: 'wall'
  });
  world.doors.push({
    id: 'door_A',
    group: 'A',
    posX: -10,
    posY: 10.5,
    posZ: -170.75,
    sizeX: 13,
    sizeY: 5,
    sizeZ: 0.5,
    isOpen: false,
    closeDelayTicks: 0,
    colliderIndex: doorColIdx
  });
  // Framing pillars around Energy Door
  addBox(world, 's2_door_frame_l', -17, 10.5, -170.75, 1, 5, 1, 'wall');
  addBox(world, 's2_door_frame_r', -3, 10.5, -170.75, 1, 5, 1, 'wall');
  addBox(world, 's2_door_frame_top', -10, 13.5, -170.75, 15, 1, 1, 'wall');

  // Solo Exterior Wall-Run + Grapple Bypass around Energy Door (prevents any solo softlock!)
  addBox(world, 's2_bypass_wr', -20.5, 10.0, -170.0, 1, 8, 16, 'wallrun');
  world.grappleAnchors.push({
    id: 'anchor_s2_bypass',
    posX: -16,
    posY: 14.5,
    posZ: -180
  });

  // 2C: Post-Door Deck (x: -17..-3, z: -190..-176, top y = 8.0)
  addTopPlatform(world, 's2_post_door', -10, 8.0, -183, 14, 1, 14);
  world.enemies.addEnemy({
    id: 'e_s2_blade1',
    type: 'swordsman',
    posX: -10,
    posY: 8.0,
    posZ: -184,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 0
  });

  // 90° LEFT TURN (-X): Twin Crumbling Catwalks over the Abyss
  addCrumbling(world, 'crumb1', -22.25, 8.0, -183, 5.5, 0.8, 6);
  addCrumbling(world, 'crumb2', -30.25, 8.0, -183, 5.5, 0.8, 6);

  // 2D: Ambush Terrace (x: -49..-35, z: -190..-176, top y = 8.0)
  addTopPlatform(world, 's2_ambush', -42, 8.0, -183, 14, 1, 14);
  world.decorBoxes.push(
    { x: -45.5, y: 8.03, z: -181, w: 2.5, h: 0.05, d: 3.0, kind: 'tarp' },
    { x: -38.5, y: 8.6, z: -186.5, w: 1.5, h: 1.2, d: 1.5, kind: 'crate' }
  );
  world.enemies.addEnemy({
    id: 'e_s2_blade2',
    type: 'swordsman',
    posX: -41,
    posY: 8.0,
    posZ: -181,
    yaw: -Math.PI * 0.5,
    sectorId: 2,
    fireOffset: 5
  });
  world.enemies.addEnemy({
    id: 'e_s2_drone1',
    type: 'drone',
    posX: -45,
    posY: 11.2,
    posZ: -186,
    yaw: -Math.PI * 0.5,
    sectorId: 2,
    fireOffset: 30
  });

  // 90° RIGHT TURN (-Z): Timed Laser Corridor -> Skyline Launch -> Summit Core
  addTopPlatform(world, 's2_laser_hall', -42, 8.0, -201, 10, 1, 22);
  addBox(world, 's2_hall_w', -47.5, 11.5, -201, 1, 7, 22, 'wall');
  addBox(world, 's2_hall_e', -36.5, 11.5, -201, 1, 7, 22, 'wall');
  world.decorSteamPipes.push(
    { x: -46.5, y: 9.2, z: -199 },
    { x: -37.5, y: 9.2, z: -206 }
  );
  world.decorBoxes.push(
    { x: -42, y: 8.02, z: -201, w: 0.7, h: 0.02, d: 18, kind: 'amberSlot' }
  );
  addTimedLaser(world, 'tlaser_s2_1', -42, 9.8, -197, 9.8, 3.6, 0.25, 110, 50, 0);
  addKillBox(world, 's2_laser_slide', -42, 11.4, -204, 9.8, 4.1, 0.25);

  // Skyline Jump Pad -> High Wall-Run -> Grapple Anchor -> Summit Deck
  world.jumpPads.push({
    id: 'jp_s2_summit',
    posX: -42,
    posY: 8.1,
    posZ: -210,
    sizeX: 3.6,
    sizeZ: 3.6,
    speed: 21.0
  });
  addBox(world, 's2_sky_wr', -36.0, 16.5, -224, 1, 9, 22, 'wallrun');
  world.grappleAnchors.push({
    id: 'anchor_s2_final',
    posX: -42,
    posY: 21.5,
    posZ: -242
  });

  // 2E: Summit Core Deck (x: -50..-34, z: -273..-247, top y = 15.0)
  addTopPlatform(world, 's2_summit', -42, 15.0, -260, 16, 1, 26);
  world.decorBoxes.push(
    { x: -49.9, y: 15.75, z: -260, w: 0.08, h: 1.5, d: 25.5, kind: 'fence' },
    { x: -34.1, y: 15.75, z: -260, w: 0.08, h: 1.5, d: 25.5, kind: 'fence' },
    { x: -42, y: 15.02, z: -260, w: 0.9, h: 0.02, d: 20, kind: 'amberSlot' }
  );
  world.decorBillboards.push(
    { x: -42, y: 22.5, z: -275, w: 12.0, h: 6.0, rotY: 0, kind: 'enhance' }
  );
  world.enemies.addEnemy({
    id: 'e_s2_blade3',
    type: 'swordsman',
    posX: -45.5,
    posY: 15.0,
    posZ: -257,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 0
  });
  world.enemies.addEnemy({
    id: 'e_s2_blade4',
    type: 'swordsman',
    posX: -38.5,
    posY: 15.0,
    posZ: -260,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 18
  });
  world.enemies.addEnemy({
    id: 'e_s2_drone2',
    type: 'drone',
    posX: -42.0,
    posY: 18.2,
    posZ: -265,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 10
  });

  // Goal Portal
  world.goal = {
    posX: -42,
    posY: 17.5,
    posZ: -269,
    radius: 3.0
  };

  // Void kill plane well below entire twisted 3D course
  world.grid.addCollider({
    id: 'kill_void',
    type: 'box',
    minX: -200,
    minY: -45,
    minZ: -360,
    maxX: 200,
    maxY: -18,
    maxZ: 100,
    surface: 'floor',
    isKill: true
  });
}

function addTopPlatform(
  world: World,
  id: string,
  x: number,
  topY: number,
  z: number,
  w: number,
  h: number,
  d: number
): number {
  return addBox(world, id, x, topY - h * 0.5, z, w, h, d, 'floor');
}

function addBox(
  world: World,
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  surface: SurfaceType
): number {
  return world.grid.addCollider({
    id,
    type: 'box',
    minX: x - w * 0.5,
    minY: y - h * 0.5,
    minZ: z - d * 0.5,
    maxX: x + w * 0.5,
    maxY: y + h * 0.5,
    maxZ: z + d * 0.5,
    surface
  });
}

function addKillBox(
  world: World,
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number
): number {
  return world.grid.addCollider({
    id,
    type: 'box',
    minX: x - w * 0.5,
    minY: y - h * 0.5,
    minZ: z - d * 0.5,
    maxX: x + w * 0.5,
    maxY: y + h * 0.5,
    maxZ: z + d * 0.5,
    surface: 'floor',
    isKill: true
  });
}

function addGlassPanel(
  world: World,
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number
): void {
  const idx = addBox(world, id, x, y, z, w, h, d, 'glass');
  world.glassPanels.push({
    id,
    colliderIndex: idx,
    posX: x,
    posY: y,
    posZ: z,
    sizeX: w,
    sizeY: h,
    sizeZ: d,
    isBroken: false
  });
}

function addTimedLaser(
  world: World,
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  period: number,
  onTicks: number,
  offset: number
): void {
  const idx = world.grid.addCollider({
    id,
    type: 'box',
    minX: x - w * 0.5,
    minY: y - h * 0.5,
    minZ: z - d * 0.5,
    maxX: x + w * 0.5,
    maxY: y + h * 0.5,
    maxZ: z + d * 0.5,
    surface: 'floor',
    isKill: true,
    timedPattern: { period, onTicks, offset }
  });
  world.timedLasers.push({
    id,
    colliderIndex: idx,
    posX: x,
    posY: y,
    posZ: z,
    sizeX: w,
    sizeY: h,
    sizeZ: d,
    period,
    onTicks,
    offset,
    isActive: true
  });
}

function addCrumbling(
  world: World,
  id: string,
  x: number,
  topY: number,
  z: number,
  w: number,
  h: number,
  d: number
): void {
  const idx = addBox(world, id, x, topY - h * 0.5, z, w, h, d, 'crumbling');
  world.crumblingPlatforms.push({
    id,
    colliderIndex: idx,
    posX: x,
    posY: topY - h * 0.5,
    posZ: z,
    touchTimer: 0,
    isFallen: false
  });
}
