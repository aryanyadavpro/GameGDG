import { World } from '../sim/World';
import { SurfaceType } from '../sim/Collision';
import { DifficultyMode } from '../core/Config';
import { MP_LEVELS } from './multiplayerLevels';

export interface LevelDescriptor {
  id: string;
  name: string;
  subtitle: string;
  build: (world: World) => void;
}

export interface CampaignProgress {
  tutorialDone: boolean;
  unlockedAll: boolean;
  clearedLevels: string[];
  bestTimes?: Record<string, number>;
  bestRanks?: Record<string, string>;
}

export function isLevelUnlocked(progress: CampaignProgress, levelIndex: number): boolean {
  if (levelIndex <= 0) return true;
  if (levelIndex === 1) return progress.unlockedAll || progress.clearedLevels.includes('L1');
  if (levelIndex === 2) return progress.unlockedAll || progress.clearedLevels.includes('L2');
  if (levelIndex === 3) return progress.unlockedAll || progress.clearedLevels.includes('L3');
  if (levelIndex === 4) {
    return (
      progress.clearedLevels.includes('L1') &&
      progress.clearedLevels.includes('L2') &&
      progress.clearedLevels.includes('L3') &&
      progress.clearedLevels.includes('L4')
    );
  }
  return false;
}

export function markLevelCleared(progress: CampaignProgress, levelId: string): void {
  if (!progress.clearedLevels.includes(levelId)) {
    progress.clearedLevels.push(levelId);
  }
  progress.tutorialDone = true;
}

export function resetWorldForLevel(world: World): void {
  world.grid.clear();
  world.enemies.clear();
  world.switchPads.length = 0;
  world.doors.length = 0;
  world.checkpoints.length = 0;
  world.crumblingPlatforms.length = 0;
  world.glassPanels.length = 0;
  world.bossPylons.length = 0;
  world.timedLasers.length = 0;
  world.grappleAnchors.length = 0;
  world.jumpPads.length = 0;
  world.windTunnels.length = 0;
  world.healthPickups.length = 0;
  world.ammoPickups.length = 0;
  world.decorBoxes.length = 0;
  world.decorBillboards.length = 0;
  world.decorPuddleGlows.length = 0;
  world.decorVents.length = 0;
  world.decorSteamPipes.length = 0;
  world.decorBarrels.length = 0;
  world.decorCables.length = 0;
  world.currentSector = 0;
  world.tickCount = 0;
  world.highFlowTicks = 0;
  world.parTimeSec = 90;
  world.levelId = 'L1';
  world.levelDeaths = 0;
  world.bossFightDeaths = 0;
  world.awaitingRespawn = false;
  world.player.deaths = 0;
  world.isLevelComplete = false;
}

/**
 * Level 1: DHARMA ROOFTOPS // 01
 */
export function buildNeonArcology(world: World): void {
  resetWorldForLevel(world);

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 0.7, posZ: -51.5, yaw: -Math.PI * 0.5 },
    { sectorId: 2, posX: 41, posY: 1.1, posZ: -56.5, yaw: 0 },
    { sectorId: 3, posX: 41, posY: 7.1, posZ: -103.5, yaw: Math.PI * 0.5 },
    { sectorId: 4, posX: -10, posY: 7.1, posZ: -126.0, yaw: 0 },
    { sectorId: 5, posX: -10, posY: 8.1, posZ: -178.5, yaw: 0 },
    { sectorId: 6, posX: -42, posY: 15.1, posZ: -249.5, yaw: 0 }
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
    { x: -4.9, y: 1.35, z: -46.5, w: 0.08, h: 1.5, d: 15.5, kind: 'fence' },
    { x: 0, y: 1.35, z: -54.4, w: 9.8, h: 1.5, d: 0.08, kind: 'fence' }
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
    posZ: -45.0,
    yaw: Math.PI,
    sectorId: 0,
    fireOffset: 0
  });
  world.enemies.addEnemy({
    id: 'hard_l1_e0',
    type: 'swordsman',
    posX: -2.8,
    posY: 0.6,
    posZ: -48.0,
    yaw: Math.PI,
    sectorId: 0,
    fireOffset: 10,
    hardOnly: true
  });
  world.enemies.addEnemy({
    id: 'hard_l1_d0',
    type: 'drone',
    posX: 3.2,
    posY: 3.8,
    posZ: -46.0,
    yaw: Math.PI,
    sectorId: 0,
    fireOffset: 18,
    hardOnly: true
  });

  // Respawn Point 1 right before 90-deg Wall-Run
  world.checkpoints.push({
    id: 'cp_1',
    sectorId: 0,
    posX: 0,
    posY: 3.1,
    posZ: -51.5,
    sizeX: 10,
    sizeY: 5,
    sizeZ: 2.5,
    isReached: false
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

  // Respawn Point 2 at Industrial Bay entry
  world.checkpoints.push({
    id: 'cp_sector1',
    sectorId: 1,
    posX: 41,
    posY: 3.5,
    posZ: -55.5,
    sizeX: 12,
    sizeY: 5,
    sizeZ: 2.5,
    isReached: false
  });

  // Industrial Dharma Interior Walls & Pipes (stop west wall at z=-98 so upper deck exits cleanly left!)
  addBox(world, 's1_wall_west', 34.5, 5.0, -75.5, 1, 10, 45, 'wall');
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
    { x: 35.4, y: 7.4, z: -75.5, w: 0.6, h: 0.6, d: 44, kind: 'pipe' },
    { x: 46.6, y: 7.4, z: -79, w: 0.6, h: 0.6, d: 48, kind: 'pipe' }
  );

  // Static High Laser (crouch/slide under! bottom at y = 2.45 -> generous 1.45m clearance above y = 1.0)
  addKillBox(world, 'laser_s1_slide', 41, 4.45, -64, 11.6, 4.0, 0.25);

  // Timed Vertical Laser Gate at z = -70 (1.3s OFF window, 0.7s ON)
  addTimedLaser(world, 'tlaser_s1_1', 41, 2.8, -70, 11.6, 3.6, 0.25, 120, 42, 0);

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
    sectorId: 2,
    fireOffset: 0
  });
  world.enemies.addEnemy({
    id: 'e_s1_blade2',
    type: 'swordsman',
    posX: 44.0,
    posY: 1.2,
    posZ: -88.5,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 15
  });
  world.enemies.addEnemy({
    id: 'e_s1_drone1',
    type: 'drone',
    posX: 41.0,
    posY: 4.5,
    posZ: -93.0,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 24
  });
  world.enemies.addEnemy({
    id: 'hard_l1_e1',
    type: 'swordsman',
    posX: 41.0,
    posY: 1.2,
    posZ: -91.0,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 8,
    hardOnly: true
  });
  world.enemies.addEnemy({
    id: 'hard_l1_sn1',
    type: 'sniper',
    posX: 45.5,
    posY: 1.2,
    posZ: -95.0,
    yaw: Math.PI,
    sectorId: 2,
    fireOffset: 20,
    hardOnly: true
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
  // Respawn Point 3 right before S-Curve Canyon
  world.checkpoints.push({
    id: 'cp_3',
    sectorId: 2,
    posX: 41,
    posY: 9.5,
    posZ: -101.0,
    sizeX: 12,
    sizeY: 5,
    sizeZ: 3.0,
    isReached: false
  });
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
    sectorId: 3,
    fireOffset: 10
  });
  world.enemies.addEnemy({
    id: 'hard_l1_d1',
    type: 'drone',
    posX: -13.0,
    posY: 10.2,
    posZ: -108.5,
    yaw: -Math.PI * 0.5,
    sectorId: 3,
    fireOffset: 18,
    hardOnly: true
  });

  // 90° RIGHT TURN (-Z) -> 7.5m Dash Chasm + Breakable Cyan Glass Pane
  addGlassPanel(world, 'glass_s1', -10, 9.2, -116, 9, 4.4, 0.35);

  // ==================== SECTOR 4: Grapple Abyss -> Paradox Switch / Bypass ====================
  // 2A: Sector 4 Entry Platform (x: -16..-4, z: -137.5..-119.5, top y = 7.0)
  addTopPlatform(world, 's2_entry', -10, 7.0, -128.5, 12, 1, 18);
  world.checkpoints.push({
    id: 'cp_sector2',
    sectorId: 3,
    posX: -10,
    posY: 9.5,
    posZ: -124.0,
    sizeX: 12,
    sizeY: 5,
    sizeZ: 2.5,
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
  world.checkpoints.push({
    id: 'cp_5',
    sectorId: 4,
    posX: -10,
    posY: 10.5,
    posZ: -178.0,
    sizeX: 14,
    sizeY: 5,
    sizeZ: 2.5,
    isReached: false
  });
  world.enemies.addEnemy({
    id: 'e_s2_blade1',
    type: 'swordsman',
    posX: -10,
    posY: 8.0,
    posZ: -186.5,
    yaw: Math.PI,
    sectorId: 5,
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
    sectorId: 5,
    fireOffset: 5
  });
  world.enemies.addEnemy({
    id: 'e_s2_drone1',
    type: 'drone',
    posX: -45,
    posY: 11.2,
    posZ: -186,
    yaw: -Math.PI * 0.5,
    sectorId: 5,
    fireOffset: 30
  });
  world.enemies.addEnemy({
    id: 'hard_l1_e2',
    type: 'swordsman',
    posX: -38.5,
    posY: 8.0,
    posZ: -185.0,
    yaw: -Math.PI * 0.5,
    sectorId: 5,
    fireOffset: 16,
    hardOnly: true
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
  addTimedLaser(world, 'tlaser_s2_1', -42, 9.8, -197, 9.8, 3.6, 0.25, 110, 40, 0);
  addKillBox(world, 'laser_s2_slide', -42, 11.45, -204, 9.8, 4.0, 0.25);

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
  world.checkpoints.push({
    id: 'cp_6',
    sectorId: 5,
    posX: -42,
    posY: 17.5,
    posZ: -249.5,
    sizeX: 16,
    sizeY: 5,
    sizeZ: 2.5,
    isReached: false
  });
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
    sectorId: 6,
    fireOffset: 0
  });
  world.enemies.addEnemy({
    id: 'e_s2_blade4',
    type: 'swordsman',
    posX: -38.5,
    posY: 15.0,
    posZ: -260,
    yaw: Math.PI,
    sectorId: 6,
    fireOffset: 18
  });
  world.enemies.addEnemy({
    id: 'e_s2_drone2',
    type: 'drone',
    posX: -42.0,
    posY: 18.2,
    posZ: -265,
    yaw: Math.PI,
    sectorId: 6,
    fireOffset: 10
  });
  world.enemies.addEnemy({
    id: 'hard_l1_t1',
    type: 'turret',
    posX: -36.5,
    posY: 15.0,
    posZ: -263.5,
    yaw: Math.PI,
    sectorId: 6,
    fireOffset: 22,
    hardOnly: true
  });
  world.enemies.addEnemy({
    id: 'hard_l1_d2',
    type: 'drone',
    posX: -47.0,
    posY: 18.4,
    posZ: -266.0,
    yaw: Math.PI,
    sectorId: 6,
    fireOffset: 30,
    hardOnly: true
  });

  world.ammoPickups.push(
    { id: 'l1_am0', posX: 2.6, posY: 1.35, posZ: -7.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l1_am1', posX: 43.2, posY: 2.35, posZ: -59.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l1_am2', posX: -7.8, posY: 8.35, posZ: -130.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l1_am3', posX: -39.8, posY: 16.35, posZ: -253.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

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

export function addTopPlatform(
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

export function addBox(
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

export function addKillBox(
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

export function addGlassPanel(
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

export function addBossPylon(
  world: World,
  id: string,
  x: number,
  floorY: number,
  z: number,
  w: number = 2.0,
  h: number = 3.6,
  d: number = 2.0
): void {
  const cy = floorY + h * 0.5;
  const idx = addBox(world, id, x, cy, z, w, h, d, 'wall');
  world.bossPylons.push({
    id,
    colliderIndex: idx,
    posX: x,
    posY: cy,
    posZ: z,
    sizeX: w,
    sizeY: h,
    sizeZ: d,
    isDestroyed: false
  });
}

export function addTimedLaser(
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

export function addCrumbling(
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

/**
 * Level 2: NEON SPINE // 02
 * High-altitude cyberpunk skybridges, 4-wall twisted canyons, dual laser corridors, and swordsman ambushes.
 */
export function buildNeonSpine(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'L2';
  world.parTimeSec = 150;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: -28, posY: 4.1, posZ: -51.5, yaw: 0 },
    { sectorId: 2, posX: -28, posY: 4.1, posZ: -98.0, yaw: 0 },
    { sectorId: 3, posX: 16, posY: 9.1, posZ: -121.0, yaw: 0 },
    { sectorId: 4, posX: 16, posY: 9.1, posZ: -160.5, yaw: 0 }
  ];

  // SECTOR 0: Rapid Rooftop Sprint -> 90° Left Canyon -> Vertical Jump Pad
  addTopPlatform(world, 'l2_s0_start', 0, 0, -6, 10, 1, 18);
  world.decorBoxes.push(
    { x: -4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' },
    { x: 4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' },
    { x: 0, y: 0.015, z: -9, w: 0.7, h: 0.02, d: 5.0, kind: 'amberSlot' }
  );
  world.decorBillboards.push(
    { x: -8, y: 6.0, z: -20, w: 9.0, h: 4.5, rotY: Math.PI * 0.2, kind: 'enhance' },
    { x: 7, y: 5.0, z: -32, w: 4.8, h: 4.8, rotY: -Math.PI * 0.18, kind: 'bbq' }
  );
  world.decorPuddleGlows.push({ x: -1.8, y: 0, z: -10, w: 3.5, d: 5.0, color: 'red' });

  // Crumbling step + Sword Duel platform
  addCrumbling(world, 'l2_crumb0', 0, 0.2, -19.5, 6, 0.8, 6);
  addTopPlatform(world, 'l2_s0_duel', 0, 0.4, -33, 12, 1, 16);
  world.enemies.addEnemy({ id: 'l2_e1', type: 'swordsman', posX: -2, posY: 0.4, posZ: -32, yaw: Math.PI, sectorId: 0, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l2_e2', type: 'swordsman', posX: 2.5, posY: 0.4, posZ: -36, yaw: Math.PI, sectorId: 0, fireOffset: 15 });
  world.enemies.addEnemy({ id: 'hard_l2_d1', type: 'drone', posX: 0.0, posY: 3.8, posZ: -37.5, yaw: Math.PI, sectorId: 0, fireOffset: 22, hardOnly: true });

  // 90° LEFT TURN (-X) through twin parallel wall-runs
  addBox(world, 'l2_wr1', -12.5, 3.0, -39.0, 14, 8, 1, 'wallrun');
  addBox(world, 'l2_wr2', -22.5, 4.0, -32.5, 14, 8, 1, 'wallrun');
  addTopPlatform(world, 'l2_s0_pad_land', -28, 1.0, -40, 10, 1, 12);
  world.jumpPads.push({ id: 'l2_jp0', posX: -28, posY: 1.1, posZ: -44, sizeX: 3.5, sizeZ: 3.5, speed: 17.5 });

  // Elevated Sector 1 entry (top y = 4.0)
  addTopPlatform(world, 'l2_s1_entry', -28, 4.0, -58, 12, 1, 24);
  world.checkpoints.push({ id: 'l2_cp1', sectorId: 0, posX: -28, posY: 6.5, posZ: -50, sizeX: 12, sizeY: 5, sizeZ: 2.5, isReached: false });

  // SECTOR 1: Timed Laser Bay -> Glass Shatter Dash -> 90° Right Grapple Sweep
  addBox(world, 'l2_s1_w1', -34.5, 7.5, -72, 1, 7, 32, 'wall');
  addBox(world, 'l2_s1_w2', -21.5, 7.5, -72, 1, 7, 32, 'wall');
  addTimedLaser(world, 'tlaser_l2_1', -28, 5.8, -73, 12, 3.6, 0.25, 100, 38, 0);
  addKillBox(world, 'laser_l2_slide', -28, 7.45, -81, 12, 4.0, 0.25);
  addTopPlatform(world, 'l2_s1_hall', -28, 4.0, -78, 12, 1, 18);
  world.enemies.addEnemy({ id: 'hard_l2_e1', type: 'swordsman', posX: -28.0, posY: 4.0, posZ: -84.5, yaw: Math.PI, sectorId: 1, fireOffset: 8, hardOnly: true });

  // Dash across 7.5m chasm through breakable glass onto Drone/Blade deck
  addGlassPanel(world, 'l2_glass1', -28, 6.2, -91, 10, 4.4, 0.35);
  addTopPlatform(world, 'l2_s1_deck', -28, 4.0, -104, 14, 1, 18);
  world.checkpoints.push({ id: 'l2_cp2', sectorId: 1, posX: -28, posY: 6.5, posZ: -97.5, sizeX: 14, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.enemies.addEnemy({ id: 'l2_e3', type: 'swordsman', posX: -26, posY: 4.0, posZ: -106, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l2_e4', type: 'drone', posX: -31, posY: 7.5, posZ: -109, yaw: Math.PI, sectorId: 2, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'hard_l2_e2', type: 'swordsman', posX: -24.5, posY: 4.0, posZ: -109.5, yaw: Math.PI, sectorId: 2, fireOffset: 10, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l2_t1', type: 'turret', posX: -32.0, posY: 4.0, posZ: -110.5, yaw: Math.PI, sectorId: 2, fireOffset: 28, hardOnly: true });

  // 90° RIGHT TURN (+X) via Grapple + Wall-Run Chain up to y = 9.0
  world.grappleAnchors.push({ id: 'l2_a1', posX: -12, posY: 11.5, posZ: -106 });
  addBox(world, 'l2_wr3', 0, 9.5, -102, 16, 8, 1, 'wallrun');
  world.grappleAnchors.push({ id: 'l2_a2', posX: 12, posY: 14.0, posZ: -112 });
  addTopPlatform(world, 'l2_s2_entry', 16, 9.0, -126, 12, 1, 22);
  world.checkpoints.push({ id: 'l2_cp3', sectorId: 2, posX: 16, posY: 11.5, posZ: -119, sizeX: 12, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.enemies.addEnemy({ id: 'hard_l2_e3', type: 'swordsman', posX: 16.0, posY: 9.0, posZ: -133.0, yaw: Math.PI, sectorId: 3, fireOffset: 0, hardOnly: true });

  // SECTOR 3-4: Twin Crumbling Chasm -> Summit Gauntlet
  addCrumbling(world, 'l2_crumb1', 16, 9.0, -142.5, 6, 0.8, 6);
  addCrumbling(world, 'l2_crumb2', 16, 9.0, -151.5, 6, 0.8, 6);
  addTopPlatform(world, 'l2_s2_summit', 16, 9.0, -172, 16, 1, 28);
  world.checkpoints.push({ id: 'l2_cp4', sectorId: 3, posX: 16, posY: 11.5, posZ: -160, sizeX: 16, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.decorBoxes.push(
    { x: 16, y: 9.02, z: -172, w: 0.9, h: 0.02, d: 22, kind: 'amberSlot' },
    { x: 8.1, y: 9.75, z: -172, w: 0.08, h: 1.5, d: 27, kind: 'fence' },
    { x: 23.9, y: 9.75, z: -172, w: 0.08, h: 1.5, d: 27, kind: 'fence' }
  );
  world.enemies.addEnemy({ id: 'l2_e5', type: 'swordsman', posX: 13, posY: 9.0, posZ: -168, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l2_e6', type: 'swordsman', posX: 19, posY: 9.0, posZ: -172, yaw: Math.PI, sectorId: 4, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'l2_e7', type: 'drone', posX: 16, posY: 12.4, posZ: -176, yaw: Math.PI, sectorId: 4, fireOffset: 28 });
  world.enemies.addEnemy({ id: 'l2_sniper', type: 'sniper', posX: 21.5, posY: 9.0, posZ: -178.5, yaw: Math.PI, sectorId: 4, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'hard_l2_e4', type: 'swordsman', posX: 16.0, posY: 9.0, posZ: -177.5, yaw: Math.PI, sectorId: 4, fireOffset: 6, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l2_d2', type: 'drone', posX: 11.0, posY: 12.4, posZ: -174.0, yaw: Math.PI, sectorId: 4, fireOffset: 36, hardOnly: true });

  world.ammoPickups.push(
    { id: 'l2_am0', posX: 2.5, posY: 1.35, posZ: -12.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l2_am1', posX: -25.5, posY: 5.35, posZ: -101.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l2_am2', posX: 18.2, posY: 10.35, posZ: -164.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.goal = { posX: 16, posY: 11.5, posZ: -183, radius: 3.0 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -200, minY: -45, minZ: -360, maxX: 200, maxY: -18, maxZ: 100, surface: 'floor', isKill: true
  });
}

/**
 * Level 3: CORE CITADEL // 03
 * Vertical shaft climbs, switchback wall-run canyons, chained grapples, and final Enforcer Citadel.
 */
export function buildCoreCitadel(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'L3';
  world.parTimeSec = 200;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 6.1, posZ: -19.5, yaw: 0 },
    { sectorId: 2, posX: 0, posY: 12.1, posZ: -61.5, yaw: 0 },
    { sectorId: 3, posX: 28, posY: 16.1, posZ: -110.5, yaw: 0 },
    { sectorId: 4, posX: 28, posY: 16.1, posZ: -172.5, yaw: 0 }
  ];

  // SECTOR 0: Dual Vertical Lift Shaft (+6m -> +12m!)
  addTopPlatform(world, 'l3_s0_start', 0, 0, -6, 10, 1, 18);
  world.decorBoxes.push({ x: 0, y: 0.015, z: -8, w: 0.7, h: 0.02, d: 6.0, kind: 'amberSlot' });
  world.decorBillboards.push({ x: 7, y: 7.0, z: -20, w: 9.0, h: 4.5, rotY: -Math.PI * 0.25, kind: 'kanjiOrange' });
  world.jumpPads.push({ id: 'l3_jp1', posX: 0, posY: 0.1, posZ: -13, sizeX: 4, sizeZ: 4, speed: 20.5 });

  // Mid Shaft Deck (top y = 6.0) + Respawn Point 1 + Swordsman + Wind Tunnel Lift Alternate Route
  addTopPlatform(world, 'l3_s0_mid', 0, 6.0, -25, 12, 1, 16);
  world.checkpoints.push({ id: 'l3_cp1', sectorId: 0, posX: 0, posY: 8.5, posZ: -19.0, sizeX: 12, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.enemies.addEnemy({ id: 'l3_e1', type: 'swordsman', posX: 0, posY: 6.0, posZ: -26, yaw: Math.PI, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'hard_l3_d1', type: 'drone', posX: -3.5, posY: 9.4, posZ: -29.0, yaw: Math.PI, sectorId: 1, fireOffset: 16, hardOnly: true });
  world.jumpPads.push({ id: 'l3_jp2', posX: 0, posY: 6.1, posZ: -31, sizeX: 4, sizeZ: 4, speed: 20.5 });
  world.windTunnels.push({ id: 'l3_wind1', posX: 4.0, posY: 9.8, posZ: -34.5, sizeX: 4.0, sizeY: 7.6, sizeZ: 4.5, dirX: 0, dirY: 1, dirZ: -0.25, accel: 48 });

  // High Shaft Deck (top y = 12.0) -> Breakable Glass -> Respawn Point 2
  addTopPlatform(world, 'l3_s0_high', 0, 12.0, -44, 12, 1, 16);
  addGlassPanel(world, 'l3_glass0', 0, 14.2, -55, 10, 4.4, 0.35);
  addTopPlatform(world, 'l3_s1_entry', 0, 12.0, -68, 12, 1, 20);
  world.checkpoints.push({ id: 'l3_cp2', sectorId: 1, posX: 0, posY: 14.5, posZ: -60, sizeX: 12, sizeY: 5, sizeZ: 2.5, isReached: false });

  // SECTOR 2: S-Curve Laser + Wall-Run Switchback (+X) -> Respawn Point 3
  addTimedLaser(world, 'tlaser_l3_1', 0, 13.8, -73, 11, 3.6, 0.25, 95, 36, 0);
  addBox(world, 'l3_wr1', 10, 14.5, -84, 16, 8, 1, 'wallrun');
  addBox(world, 'l3_wr2', 19, 16.5, -77.5, 16, 8, 1, 'wallrun');
  world.grappleAnchors.push({ id: 'l3_a1', posX: 28, posY: 22.0, posZ: -94 });
  addTopPlatform(world, 'l3_s2_entry', 28, 16.0, -118, 14, 1, 28);
  world.checkpoints.push({ id: 'l3_cp3', sectorId: 2, posX: 28, posY: 18.5, posZ: -109, sizeX: 14, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.enemies.addEnemy({ id: 'hard_l3_e1', type: 'swordsman', posX: 25.0, posY: 16.0, posZ: -124.0, yaw: Math.PI, sectorId: 2, fireOffset: 0, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l3_e2', type: 'swordsman', posX: 31.0, posY: 16.0, posZ: -127.0, yaw: Math.PI, sectorId: 2, fireOffset: 14, hardOnly: true });

  // SECTOR 3: Citadel Bridge -> Respawn Point 4 -> Final Citadel
  addTopPlatform(world, 'l3_s2_bridge', 28, 16.0, -142, 10, 1, 16);
  addKillBox(world, 'laser_l3_slide', 28, 19.45, -140, 10, 4.0, 0.25);
  world.enemies.addEnemy({ id: 'l3_e2', type: 'swordsman', posX: 26, posY: 16.0, posZ: -145, yaw: Math.PI, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l3_turret1', type: 'turret', posX: 24.5, posY: 16.0, posZ: -148.2, yaw: Math.PI, sectorId: 3, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'l3_e3', type: 'drone', posX: 31, posY: 19.5, posZ: -148, yaw: Math.PI, sectorId: 3, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'hard_l3_e3', type: 'swordsman', posX: 29.5, posY: 16.0, posZ: -147.0, yaw: Math.PI, sectorId: 3, fireOffset: 12, hardOnly: true });

  world.grappleAnchors.push({ id: 'l3_a2', posX: 28, posY: 23.0, posZ: -162 });
  addTopPlatform(world, 'l3_s2_citadel', 28, 16.0, -184, 18, 1, 28);
  world.checkpoints.push({ id: 'l3_cp4', sectorId: 3, posX: 28, posY: 18.5, posZ: -172, sizeX: 18, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.decorBoxes.push(
    { x: 28, y: 16.02, z: -184, w: 1.0, h: 0.02, d: 24, kind: 'amberSlot' },
    { x: 19.1, y: 16.75, z: -184, w: 0.08, h: 1.5, d: 27, kind: 'fence' },
    { x: 36.9, y: 16.75, z: -184, w: 0.08, h: 1.5, d: 27, kind: 'fence' }
  );
  world.enemies.addEnemy({ id: 'l3_e4', type: 'swordsman', posX: 24, posY: 16.0, posZ: -180, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l3_e5', type: 'swordsman', posX: 32, posY: 16.0, posZ: -182, yaw: Math.PI, sectorId: 4, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'l3_e6', type: 'swordsman', posX: 28, posY: 16.0, posZ: -187, yaw: Math.PI, sectorId: 4, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'l3_e7', type: 'drone', posX: 28, posY: 19.5, posZ: -190, yaw: Math.PI, sectorId: 4, fireOffset: 30 });
  world.enemies.addEnemy({ id: 'l3_sniper1', type: 'sniper', posX: 33.5, posY: 16.0, posZ: -191.5, yaw: Math.PI, sectorId: 4, fireOffset: 15 });
  world.enemies.addEnemy({ id: 'hard_l3_t1', type: 'turret', posX: 22.0, posY: 16.0, posZ: -189.0, yaw: Math.PI, sectorId: 4, fireOffset: 24, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l3_e4', type: 'swordsman', posX: 25.5, posY: 16.0, posZ: -191.5, yaw: Math.PI, sectorId: 4, fireOffset: 8, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l3_d2', type: 'drone', posX: 33.0, posY: 19.5, posZ: -186.0, yaw: Math.PI, sectorId: 4, fireOffset: 14, hardOnly: true });

  world.ammoPickups.push(
    { id: 'l3_am0', posX: 2.4, posY: 1.35, posZ: -6.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l3_am1', posX: -2.2, posY: 13.35, posZ: -64.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l3_am2', posX: 30.5, posY: 17.35, posZ: -175.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.goal = { posX: 28, posY: 18.5, posZ: -195, radius: 3.0 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -200, minY: -45, minZ: -360, maxX: 200, maxY: -18, maxZ: 100, surface: 'floor', isKill: true
  });
}

/**
 * Level 4: SOLAR ASH CANYON // 04 (ZERO BUILDINGS — Natural Basalt Cliffs, Suspension Viaduct & Accelerated Combat!)
 */
export function buildSolarAshCanyon(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'L4';
  world.parTimeSec = 190;
  world.enemies.levelShotScale = 1.24;
  world.enemies.fastEnemyCadence = true;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 3.1, posZ: -55.0, yaw: 0 },
    { sectorId: 2, posX: -26, posY: 7.1, posZ: -93.0, yaw: 0 },
    { sectorId: 3, posX: 18, posY: 12.1, posZ: -142.0, yaw: 0 },
    { sectorId: 4, posX: 18, posY: 15.1, posZ: -184.0, yaw: 0 }
  ];

  // SECTOR 0: Canyon Rim Viaduct -> Crumbling Basalt Slab -> Fast Drone Mesa
  addTopPlatform(world, 'l4c_s0_start', 0, 0, -8, 12, 1, 22);
  world.decorBoxes.push(
    { x: 0, y: 0.015, z: -8, w: 0.85, h: 0.02, d: 18, kind: 'amberSlot' },
    { x: -5.9, y: 0.75, z: -8, w: 0.08, h: 1.5, d: 21.5, kind: 'fence' },
    { x: 5.9, y: 0.75, z: -8, w: 0.08, h: 1.5, d: 21.5, kind: 'fence' }
  );
  world.decorPuddleGlows.push(
    { x: -2.4, y: 0, z: -12, w: 3.4, d: 5.0, color: 'red' },
    { x: 2.6, y: 0, z: -14, w: 3.0, d: 4.5, color: 'cyan' }
  );

  addCrumbling(world, 'l4c_crumb0', 0, 0.5, -24.5, 6, 0.8, 6);
  addTopPlatform(world, 'l4c_s0_mesa', 0, 1.0, -39, 14, 1, 16);
  world.decorBoxes.push(
    { x: -5.0, y: 1.7, z: -36.5, w: 1.8, h: 1.4, d: 1.8, kind: 'crate' },
    { x: 0, y: 1.02, z: -39, w: 0.75, h: 0.02, d: 12, kind: 'amberSlot' }
  );
  world.enemies.addEnemy({ id: 'l4c_e1', type: 'swordsman', posX: -2.5, posY: 1.0, posZ: -37.5, yaw: Math.PI, sectorId: 0, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4c_d1', type: 'drone', posX: 3.5, posY: 4.4, posZ: -40.5, yaw: Math.PI, sectorId: 0, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'hard_l4c_d0', type: 'drone', posX: -3.5, posY: 4.4, posZ: -43.5, yaw: Math.PI, sectorId: 0, fireOffset: 24, hardOnly: true });
  world.jumpPads.push({ id: 'l4c_jp1', posX: 0, posY: 1.1, posZ: -45.0, sizeX: 4, sizeZ: 4, speed: 18.5 });

  // SECTOR 1: Suspended Basalt Span + Timed Laser + Monolith Wall-Run Turn (-X)
  addTopPlatform(world, 'l4c_s1_span', 0, 3.0, -61, 14, 1, 20);
  world.checkpoints.push({ id: 'l4c_cp1', sectorId: 0, posX: 0, posY: 5.5, posZ: -55.0, sizeX: 14, sizeY: 5, sizeZ: 2.5, isReached: false });
  addTimedLaser(world, 'tlaser_l4c_1', 0, 4.8, -62.5, 12, 3.6, 0.25, 88, 34, 0);
  world.decorCables.push(
    { x1: -7.5, y1: 12.5, z1: -52, x2: 7.5, y2: 12.5, z2: -60, sag: 2.2 },
    { x1: -7.5, y1: 12.5, z1: -62, x2: 7.5, y2: 12.5, z2: -70, sag: 2.2 }
  );
  world.enemies.addEnemy({ id: 'l4c_e2', type: 'swordsman', posX: 2.5, posY: 3.0, posZ: -67.5, yaw: Math.PI, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4c_d2', type: 'drone', posX: -3.5, posY: 6.4, posZ: -68.5, yaw: Math.PI, sectorId: 1, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'hard_l4c_t1', type: 'turret', posX: 4.5, posY: 3.0, posZ: -69.5, yaw: Math.PI, sectorId: 1, fireOffset: 22, hardOnly: true });

  // Smooth diagonal Canyon Bridge + outer Z-aligned wallrun panel + Grapple Anchor (zero path-blocking walls!)
  addTopPlatform(world, 'l4c_s1_bridge', -13, 5.0, -80, 9, 1, 9);
  addBox(world, 'l4c_wr1', -19.5, 8.5, -80, 1, 8, 16, 'wallrun');
  world.grappleAnchors.push({ id: 'l4c_a1', posX: -14, posY: 11.5, posZ: -80 });

  // SECTOR 2: High Tension Canyon Deck -> Slide Laser -> Glass Barrier -> Sniper Overlook
  addTopPlatform(world, 'l4c_s2_deck', -26, 7.0, -101, 14, 1, 24);
  world.checkpoints.push({ id: 'l4c_cp2', sectorId: 1, posX: -26, posY: 9.5, posZ: -93.0, sizeX: 14, sizeY: 5, sizeZ: 2.5, isReached: false });
  addKillBox(world, 'laser_l4c_slide', -26, 10.45, -101.5, 13.6, 4.0, 0.25);
  addGlassPanel(world, 'l4c_glass1', -26, 9.2, -109.5, 11, 4.4, 0.35);
  world.decorBoxes.push(
    { x: -26, y: 7.02, z: -101, w: 0.9, h: 0.02, d: 20, kind: 'amberSlot' },
    { x: -32.9, y: 7.75, z: -101, w: 0.08, h: 1.5, d: 23.5, kind: 'fence' },
    { x: -19.1, y: 7.75, z: -101, w: 0.08, h: 1.5, d: 23.5, kind: 'fence' }
  );
  world.enemies.addEnemy({ id: 'l4c_e3', type: 'swordsman', posX: -23.0, posY: 7.0, posZ: -105.5, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4c_d3', type: 'drone', posX: -29.5, posY: 10.4, posZ: -106.5, yaw: Math.PI, sectorId: 2, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'l4c_sn1', type: 'sniper', posX: -21.5, posY: 7.0, posZ: -111.5, yaw: Math.PI, sectorId: 2, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'hard_l4c_e1', type: 'swordsman', posX: -29.5, posY: 7.0, posZ: -110.5, yaw: Math.PI, sectorId: 2, fireOffset: 8, hardOnly: true });

  // 2-Stage Canyon Viaduct Slingshot (+X to +18 via mid stepping deck + parallel flank wallrun & grapple)
  world.jumpPads.push({ id: 'l4c_jp2', posX: -26, posY: 7.1, posZ: -112.0, sizeX: 4, sizeZ: 4, speed: 18.5 });
  addTopPlatform(world, 'l4c_s2_mid', -6, 9.5, -124, 12, 1, 12);
  addBox(world, 'l4c_wr2', 9.5, 14.0, -131, 1, 8, 16, 'wallrun');
  world.grappleAnchors.push({ id: 'l4c_a2', posX: 6, posY: 16.8, posZ: -131 });

  // SECTOR 3: Canyon Relay Viaduct + Thermal Updraft Lift
  addTopPlatform(world, 'l4c_s3_relay', 18, 12.0, -150, 16, 1, 24);
  world.checkpoints.push({ id: 'l4c_cp3', sectorId: 2, posX: 18, posY: 14.5, posZ: -142.0, sizeX: 16, sizeY: 5, sizeZ: 2.5, isReached: false });
  addTimedLaser(world, 'tlaser_l4c_2', 18, 13.8, -149.0, 15, 3.6, 0.25, 84, 34, 24);
  world.decorSteamPipes.push(
    { x: 11, y: 12.2, z: -146 },
    { x: 25, y: 12.2, z: -158 }
  );
  world.enemies.addEnemy({ id: 'l4c_e4', type: 'swordsman', posX: 15.0, posY: 12.0, posZ: -153.5, yaw: Math.PI, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4c_turret1', type: 'turret', posX: 22.0, posY: 12.0, posZ: -155.5, yaw: Math.PI, sectorId: 3, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'l4c_d4', type: 'drone', posX: 17.5, posY: 15.4, posZ: -158.0, yaw: Math.PI, sectorId: 3, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'hard_l4c_d2', type: 'drone', posX: 23.0, posY: 15.6, posZ: -157.5, yaw: Math.PI, sectorId: 3, fireOffset: 8, hardOnly: true });

  world.windTunnels.push({ id: 'l4c_wind1', posX: 18, posY: 15.0, posZ: -166.0, sizeX: 5.5, sizeY: 8.0, sizeZ: 5.5, dirX: 0, dirY: 1, dirZ: -0.35, accel: 50 });
  world.grappleAnchors.push({ id: 'l4c_a3', posX: 18, posY: 20.5, posZ: -173.0 });

  // SECTOR 4: Final Canyon Apex Overlook
  addTopPlatform(world, 'l4c_s4_apex', 18, 15.0, -197, 18, 1, 34);
  world.checkpoints.push({ id: 'l4c_cp4', sectorId: 3, posX: 18, posY: 17.5, posZ: -184.0, sizeX: 18, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.healthPickups.push({ id: 'l4c_hp_1', posX: 12.0, posY: 16.4, posZ: -194.0, amount: 35, collected: false, respawnTicks: 0, cooldownTicks: 0 });
  world.decorBoxes.push(
    { x: 18, y: 15.02, z: -197, w: 1.1, h: 0.02, d: 30, kind: 'amberSlot' },
    { x: 9.1, y: 15.75, z: -197, w: 0.08, h: 1.5, d: 33.5, kind: 'fence' },
    { x: 26.9, y: 15.75, z: -197, w: 0.08, h: 1.5, d: 33.5, kind: 'fence' }
  );
  world.enemies.addEnemy({ id: 'l4c_e5', type: 'swordsman', posX: 14.5, posY: 15.0, posZ: -195.0, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4c_e6', type: 'swordsman', posX: 21.5, posY: 15.0, posZ: -198.0, yaw: Math.PI, sectorId: 4, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'l4c_d5', type: 'drone', posX: 18.0, posY: 18.6, posZ: -201.0, yaw: Math.PI, sectorId: 4, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'l4c_sn2', type: 'sniper', posX: 23.5, posY: 15.0, posZ: -206.0, yaw: Math.PI, sectorId: 4, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'hard_l4c_d3', type: 'drone', posX: 12.5, posY: 18.6, posZ: -204.5, yaw: Math.PI, sectorId: 4, fireOffset: 28, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4c_t2', type: 'turret', posX: 13.0, posY: 15.0, posZ: -206.5, yaw: Math.PI, sectorId: 4, fireOffset: 18, hardOnly: true });

  world.ammoPickups.push(
    { id: 'l4c_am0', posX: 2.6, posY: 1.35, posZ: -12.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l4c_am1', posX: -23.5, posY: 8.35, posZ: -96.5, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l4c_am2', posX: 20.5, posY: 16.35, posZ: -188.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.goal = { posX: 18, posY: 17.6, posZ: -210.5, radius: 3.2 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -200, minY: -45, minZ: -360, maxX: 200, maxY: -18, maxZ: 100, surface: 'floor', isKill: true
  });
}

/**
 * Level 5: HEL'S CRUCIBLE // 05 (FINAL BOSS FIGHT)
 * Unlocks after clearing 01, 02, 03, and 04 sequentially.
 */
export function buildHelsCrucible(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'L5';
  world.parTimeSec = 240;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 2.1, posZ: -33.5, yaw: 0 },
    { sectorId: 2, posX: 0, posY: 6.1, posZ: -83.5, yaw: 0 },
    { sectorId: 3, posX: 0, posY: 10.1, posZ: -121.5, yaw: 0 },
    { sectorId: 4, posX: 0, posY: 10.1, posZ: -148.5, yaw: 0 }
  ];

  // SECTOR 0: Forged Approach -> Wall-run Climb to Reactor Deck
  addTopPlatform(world, 'l4_s0_start', 0, 0, -6, 10, 1, 18);
  world.decorBoxes.push(
    { x: 0, y: 0.015, z: -7, w: 0.8, h: 0.02, d: 7, kind: 'amberSlot' },
    { x: -4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' },
    { x: 4.9, y: 0.75, z: -6, w: 0.08, h: 1.5, d: 17.5, kind: 'fence' }
  );
  world.decorBillboards.push(
    { x: -12, y: 9.0, z: -24, w: 9.0, h: 4.5, rotY: Math.PI * 0.2, kind: 'kanjiOrange' },
    { x: 13, y: 12.0, z: -65, w: 11.0, h: 5.5, rotY: -Math.PI * 0.2, kind: 'enhance' }
  );
  addBox(world, 'l4_wr1', 6, 3.5, -23, 1, 7, 18, 'wallrun');

  // SECTOR 1: Timed Laser Catwalk + Respawn 1
  addTopPlatform(world, 'l4_s1_run', 0, 2.0, -40, 12, 1, 18);
  world.checkpoints.push({ id: 'l4_cp1', sectorId: 0, posX: 0, posY: 4.5, posZ: -33.5, sizeX: 12, sizeY: 5, sizeZ: 2.5, isReached: false });
  addTimedLaser(world, 'tlaser_l4_1', 0, 3.8, -40, 11, 3.6, 0.25, 92, 36, 0);
  world.enemies.addEnemy({ id: 'l4_e1', type: 'swordsman', posX: 0, posY: 2.0, posZ: -45, yaw: Math.PI, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'hard_l4_e1', type: 'swordsman', posX: -3.5, posY: 2.0, posZ: -44.5, yaw: Math.PI, sectorId: 1, fireOffset: 10, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4_d1', type: 'drone', posX: 3.5, posY: 5.4, posZ: -46.5, yaw: Math.PI, sectorId: 1, fireOffset: 18, hardOnly: true });
  world.jumpPads.push({ id: 'l4_jp1', posX: 0, posY: 2.1, posZ: -47.5, sizeX: 4, sizeZ: 4, speed: 18.5 });

  // SECTOR 2: Glass Breach -> Grapple -> Bridge -> Respawn 2
  addGlassPanel(world, 'l4_glass1', 0, 6.2, -57, 10, 4.4, 0.35);
  world.grappleAnchors.push({ id: 'l4_a1', posX: 0, posY: 10.5, posZ: -67 });
  addTopPlatform(world, 'l4_s2_bridge', 0, 6.0, -89, 14, 1, 16);
  world.checkpoints.push({ id: 'l4_cp2', sectorId: 1, posX: 0, posY: 8.5, posZ: -83.5, sizeX: 14, sizeY: 5, sizeZ: 2.5, isReached: false });
  addKillBox(world, 'laser_l4_slide', 0, 9.45, -89.5, 13.6, 4.0, 0.25);
  world.enemies.addEnemy({ id: 'l4_e2', type: 'swordsman', posX: -2.5, posY: 6.0, posZ: -94, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4_e3', type: 'drone', posX: 3.5, posY: 9.4, posZ: -95.5, yaw: Math.PI, sectorId: 2, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'hard_l4_e2', type: 'swordsman', posX: 3.0, posY: 6.0, posZ: -93.5, yaw: Math.PI, sectorId: 2, fireOffset: 10, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4_t1', type: 'turret', posX: -4.5, posY: 6.0, posZ: -94.5, yaw: Math.PI, sectorId: 2, fireOffset: 24, hardOnly: true });
  world.jumpPads.push({ id: 'l4_jp2', posX: 0, posY: 6.1, posZ: -95.5, sizeX: 4, sizeZ: 4, speed: 19.5 });

  // SECTOR 3: Twin Wall-Run Gatehouse -> Respawn 3
  addBox(world, 'l4_wr2', -8.5, 10.0, -108, 1, 7, 18, 'wallrun');
  addBox(world, 'l4_wr3', 8.5, 10.0, -108, 1, 7, 18, 'wallrun');
  addTopPlatform(world, 'l4_s3_ante', 0, 10.0, -127, 16, 1, 16);
  world.checkpoints.push({ id: 'l4_cp3', sectorId: 2, posX: 0, posY: 12.5, posZ: -121.5, sizeX: 16, sizeY: 5, sizeZ: 2.5, isReached: false });
  world.enemies.addEnemy({ id: 'l4_e4', type: 'swordsman', posX: -3.0, posY: 10.0, posZ: -130.5, yaw: Math.PI, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'l4_e5', type: 'drone', posX: 3.5, posY: 13.5, posZ: -132.5, yaw: Math.PI, sectorId: 3, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'l4_turret1', type: 'turret', posX: -4.5, posY: 10.0, posZ: -133.5, yaw: Math.PI, sectorId: 3, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'hard_l4_e3', type: 'swordsman', posX: 3.2, posY: 10.0, posZ: -131.5, yaw: Math.PI, sectorId: 3, fireOffset: 8, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4_sn1', type: 'sniper', posX: 5.0, posY: 10.0, posZ: -133.5, yaw: Math.PI, sectorId: 3, fireOffset: 16, hardOnly: true });

  // SECTOR 4: HEL'S CRUCIBLE — FINAL BOSS ARENA
  world.grappleAnchors.push({ id: 'l4_a_gate', posX: 0, posY: 15.0, posZ: -139.5 });
  addTopPlatform(world, 'l4_s4_crucible', 0, 10.0, -164, 36, 1, 40);
  world.checkpoints.push({ id: 'l4_cp4', sectorId: 3, posX: 0, posY: 12.5, posZ: -148.5, sizeX: 18, sizeY: 5, sizeZ: 2.5, isReached: false });

  // Arena blast walls & interior wall-run flank rails (open central skyline overlook for Story & Extraction Vista)
  addBox(world, 'l4_arena_wL', -19.0, 16.0, -164, 1.8, 14, 42, 'wall');
  addBox(world, 'l4_arena_wR', 19.0, 16.0, -164, 1.8, 14, 42, 'wall');
  addBox(world, 'l4_arena_wBackL', -12.5, 16.5, -185.0, 13, 15, 2.0, 'wall');
  addBox(world, 'l4_arena_wBackR', 12.5, 16.5, -185.0, 13, 15, 2.0, 'wall');
  addBox(world, 'l4_arena_wrL', -17.6, 13.5, -164, 0.8, 6.5, 28, 'wallrun');
  addBox(world, 'l4_arena_wrR', 17.6, 13.5, -164, 0.8, 6.5, 28, 'wallrun');

  world.grappleAnchors.push(
    { id: 'l4_arena_gF', posX: 0, posY: 17.5, posZ: -154 },
    { id: 'l4_arena_gL', posX: -10.5, posY: 17.5, posZ: -164 },
    { id: 'l4_arena_gR', posX: 10.5, posY: 17.5, posZ: -164 },
    { id: 'l4_arena_gC', posX: 0, posY: 18.0, posZ: -176 }
  );
  world.healthPickups.push(
    { id: 'l4_hp_ante', posX: 5.2, posY: 11.4, posZ: -126, amount: 35, collected: false, respawnTicks: 0, cooldownTicks: 0 },
    { id: 'l4_hp_L', posX: -14.8, posY: 11.4, posZ: -164, amount: 35, collected: false, respawnTicks: 600, cooldownTicks: 0 },
    { id: 'l4_hp_R', posX: 14.8, posY: 11.4, posZ: -164, amount: 35, collected: false, respawnTicks: 600, cooldownTicks: 0 },
    { id: 'l4_hp_F', posX: -8.5, posY: 11.4, posZ: -152.5, amount: 35, collected: false, respawnTicks: 600, cooldownTicks: 0 },
    { id: 'l4_hp_B', posX: 8.5, posY: 11.4, posZ: -177.5, amount: 35, collected: false, respawnTicks: 600, cooldownTicks: 0 }
  );

  world.decorBoxes.push(
    { x: 0, y: 10.02, z: -164, w: 1.4, h: 0.02, d: 34, kind: 'amberSlot' },
    { x: -9, y: 10.02, z: -164, w: 0.6, h: 0.02, d: 28, kind: 'amberSlot' },
    { x: 9, y: 10.02, z: -164, w: 0.6, h: 0.02, d: 28, kind: 'amberSlot' },
    { x: -13.5, y: 10.8, z: -158, w: 2.2, h: 1.6, d: 2.2, kind: 'crate' },
    { x: 13.5, y: 10.8, z: -170, w: 2.2, h: 1.6, d: 2.2, kind: 'crate' }
  );
  world.decorPuddleGlows.push(
    { x: -5, y: 10.0, z: -160, w: 7.0, d: 9.0, color: 'red' },
    { x: 6, y: 10.0, z: -168, w: 7.0, d: 9.0, color: 'red' }
  );
  world.decorSteamPipes.push(
    { x: -17.5, y: 10.2, z: -154 },
    { x: 17.5, y: 10.2, z: -154 },
    { x: -17.5, y: 10.2, z: -174 },
    { x: 17.5, y: 10.2, z: -174 }
  );

  // Destructible Cover Coolant Pylons (block projectiles & sweeping laser; shattered by Boss Lunge / Shockwave!)
  addBossPylon(world, 'boss_pylon_fl', -8.8, 10.0, -157.5);
  addBossPylon(world, 'boss_pylon_fr', 8.8, 10.0, -157.5);
  addBossPylon(world, 'boss_pylon_bl', -8.8, 10.0, -170.5);
  addBossPylon(world, 'boss_pylon_br', 8.8, 10.0, -170.5);

  // FINAL BOSS: HEL-WARDEN COLOSSUS (Dramatic sky-drop impact upon Arena Entry)
  world.enemies.addEnemy({
    id: 'boss_hel_warden',
    type: 'boss',
    posX: 0,
    posY: 10.0,
    posZ: -168.5,
    yaw: Math.PI,
    sectorId: 4,
    fireOffset: 0,
    dropEntry: true
  });
  // Hard-mode Sentinel Flank Guards inside Hel's Crucible
  world.enemies.addEnemy({ id: 'hard_l4_e4', type: 'swordsman', posX: -13.5, posY: 10.0, posZ: -173.5, yaw: Math.PI, sectorId: 4, fireOffset: 6, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4_e5', type: 'swordsman', posX: 13.5, posY: 10.0, posZ: -173.5, yaw: Math.PI, sectorId: 4, fireOffset: 18, hardOnly: true });
  world.enemies.addEnemy({ id: 'hard_l4_d2', type: 'drone', posX: -13.5, posY: 13.5, posZ: -176.5, yaw: Math.PI, sectorId: 4, fireOffset: 28, hardOnly: true });

  world.ammoPickups.push(
    { id: 'l5_am0', posX: 2.6, posY: 3.35, posZ: -37.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l5_am1', posX: -2.6, posY: 11.35, posZ: -125.0, amount: 8, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'l5_am_L', posX: -12.5, posY: 11.4, posZ: -158.0, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 },
    { id: 'l5_am_R', posX: 12.5, posY: 11.4, posZ: -170.0, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 }
  );

  // Extraction Goal Portal (Sealed until Warden Boss falls!)
  world.goal = { posX: 0, posY: 12.6, posZ: -181.5, radius: 3.4 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -200, minY: -45, minZ: -360, maxX: 200, maxY: -18, maxZ: 100, surface: 'floor', isKill: true
  });
}

export const LEVELS: readonly LevelDescriptor[] = [
  { id: 'L1', name: '01 // DHARMA UNDER-SLUMS', subtitle: 'Alley Slums, Pipe Slide & Wall-Run Chasm', build: buildNeonArcology },
  { id: 'L2', name: '02 // DOME SPINE', subtitle: 'Enclosed Reactor Vault & Laser Hall', build: buildNeonSpine },
  { id: 'L3', name: '03 // NEON BOULEVARD', subtitle: 'Rain Street Canyon & Enforcer Citadel', build: buildCoreCitadel },
  { id: 'L4', name: '04 // SOLAR ASH CANYON', subtitle: 'Basalt Mag-Bridge • Accelerated Combat', build: buildSolarAshCanyon },
  { id: 'L5', name: "05 // HEL'S CRUCIBLE", subtitle: 'Cybervoid Shrine & Dread Warden Boss', build: buildHelsCrucible }
];

export function buildLevel(world: World, levelIndex: number, difficulty: DifficultyMode = 'normal'): void {
  const safeIdx = Math.max(0, Math.min(LEVELS.length - 1, levelIndex));
  LEVELS[safeIdx].build(world);
  world.levelId = LEVELS[safeIdx].id;
  world.applyDifficulty(difficulty);
}

export function getAllPlayableLevels(): readonly LevelDescriptor[] {
  return [...LEVELS, ...MP_LEVELS];
}

export function findLevelById(id: string): LevelDescriptor | undefined {
  for (let i = 0; i < LEVELS.length; i++) {
    if (LEVELS[i].id === id) return LEVELS[i];
  }
  for (let i = 0; i < MP_LEVELS.length; i++) {
    if (MP_LEVELS[i].id === id) return MP_LEVELS[i];
  }
  return undefined;
}

export function buildLevelById(world: World, levelId: string, difficulty: DifficultyMode = 'normal'): boolean {
  const desc = findLevelById(levelId);
  if (!desc) return false;
  desc.build(world);
  world.levelId = desc.id;
  world.applyDifficulty(difficulty);
  return true;
}

