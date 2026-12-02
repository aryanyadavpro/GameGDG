import { World } from '../sim/World';
import {
  LevelDescriptor,
  resetWorldForLevel,
  addTopPlatform,
  addBox,
  addGlassPanel,
  addBossPylon,
  addTimedLaser,
  addCrumbling
} from './levels';

/**
 * MP1 // HYPERION SKY-SPIRE (Megacity Neon Canyon Theme)
 * Sprawling 7-sector branching Mega-Map (~360m path), dual Upper/Lower viaduct split,
 * wind lift shafts, switch-pad gate, crumbling skyline steps, 40 enemies & 12 ammo crates.
 */
export function buildHyperionSkySpire(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'MP1';
  world.parTimeSec = 175;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 4.1, posZ: -60, yaw: -Math.PI * 0.5 },
    { sectorId: 2, posX: 64, posY: 8.1, posZ: -60, yaw: 0 },
    { sectorId: 3, posX: 64, posY: 14.1, posZ: -148, yaw: Math.PI * 0.5 },
    { sectorId: 4, posX: -16, posY: 16.1, posZ: -148, yaw: 0 },
    { sectorId: 5, posX: -16, posY: 18.1, posZ: -238, yaw: 0 },
    { sectorId: 6, posX: 0, posY: 22.1, posZ: -304, yaw: 0 }
  ];

  // SECTOR 0: Dual-lane Skyway Plaza -> Jump Pad Hub
  addTopPlatform(world, 'mp1_s0_start', 0, 0, -14, 14, 2, 48);
  addBox(world, 'mp1_s0_slide_bar', -3.5, 2.55, -18, 6.5, 2.6, 1.4, 'wall');
  addTopPlatform(world, 'mp1_s0_east_rail', 4.8, 2.2, -20, 4.2, 2.2, 16);
  addTopPlatform(world, 'mp1_s1_hub', 0, 4, -56, 16, 2, 18);

  world.jumpPads.push({ id: 'mp1_jp0', posX: 0, posY: 0.1, posZ: -35.5, sizeX: 4, sizeZ: 4, speed: 17.5 });
  world.checkpoints.push({ id: 'mp1_cp1', sectorId: 0, posX: 0, posY: 6.5, posZ: -60, sizeX: 15, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp1_am0', posX: -4.8, posY: 1.35, posZ: -12, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp1_am1', posX: 4.8, posY: 3.55, posZ: -20, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp1_e0', type: 'swordsman', posX: -3.2, posY: 0, posZ: -24, yaw: Math.PI, sectorId: 0, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_e1', type: 'swordsman', posX: 3.2, posY: 0, posZ: -29, yaw: Math.PI, sectorId: 0, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp1_d0', type: 'drone', posX: 0, posY: 3.6, posZ: -32, yaw: Math.PI, sectorId: 0, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp1_sn0', type: 'sniper', posX: 4.8, posY: 4.0, posZ: -57, yaw: Math.PI, sectorId: 0, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp1_t0', type: 'turret', posX: -4.8, posY: 4.0, posZ: -54, yaw: Math.PI, sectorId: 0, fireOffset: 24 });

  // SECTOR 1: Eastbound Twin Wall-Run Chasm + Glass Sky-Bridge -> X=+64
  addTopPlatform(world, 'mp1_s1_mid', 32, 6, -60, 14, 2, 12);
  addTopPlatform(world, 'mp1_s1_safe', 32, 2.5, -60, 48, 1.5, 6.5);
  addBox(world, 'mp1_s1_wr1', 17, 7.6, -65.2, 18, 7.5, 1.2, 'wallrun');
  addBox(world, 'mp1_s1_wr2', 47, 8.6, -54.8, 18, 7.5, 1.2, 'wallrun');
  addGlassPanel(world, 'mp1_glass1', 32, 8.0, -60, 0.4, 4.0, 10.5);
  addTopPlatform(world, 'mp1_s2_hub', 64, 8, -62, 16, 2, 20);

  world.jumpPads.push({ id: 'mp1_jp1_low', posX: 42, posY: 2.6, posZ: -60, sizeX: 4, sizeZ: 4, speed: 18.0 });
  world.checkpoints.push({ id: 'mp1_cp2', sectorId: 1, posX: 64, posY: 10.5, posZ: -60, sizeX: 12, sizeY: 5, sizeZ: 14, isReached: false });
  world.ammoPickups.push(
    { id: 'mp1_am2', posX: 60.5, posY: 9.35, posZ: -62, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp1_e2', type: 'swordsman', posX: 29, posY: 6, posZ: -60, yaw: -Math.PI * 0.5, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_d1', type: 'drone', posX: 44, posY: 10.2, posZ: -60, yaw: -Math.PI * 0.5, sectorId: 1, fireOffset: 15 });
  world.enemies.addEnemy({ id: 'mp1_t1', type: 'turret', posX: 59, posY: 8, posZ: -56, yaw: -Math.PI * 0.5, sectorId: 1, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp1_e3', type: 'swordsman', posX: 66, posY: 8, posZ: -65, yaw: Math.PI, sectorId: 1, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp1_d2', type: 'drone', posX: 64, posY: 11.4, posZ: -69, yaw: Math.PI, sectorId: 1, fireOffset: 26 });

  // SECTOR 2: Branching Upper Grapple Catwalk (East) vs Lower Laser Conduit (West)
  addTopPlatform(world, 'mp1_s2_split', 64, 8, -76, 28, 2, 12);
  // West Lower Laser Lane
  addTopPlatform(world, 'mp1_s2_west', 54, 8, -108, 10, 2, 56);
  addTimedLaser(world, 'mp1_las1', 54, 9.8, -94, 9.6, 3.6, 0.35, 110, 55, 0);
  addTimedLaser(world, 'mp1_las2', 54, 9.8, -114, 9.6, 3.6, 0.35, 110, 55, 55);
  world.jumpPads.push({ id: 'mp1_jp2_w', posX: 54, posY: 8.1, posZ: -133, sizeX: 4, sizeZ: 4, speed: 19.5 });
  // East Upper Grapple Sky-Rail
  addTopPlatform(world, 'mp1_s2_east_pad', 74, 12, -108, 10, 2, 34);
  world.grappleAnchors.push(
    { id: 'mp1_a1', posX: 74, posY: 16.5, posZ: -86 },
    { id: 'mp1_a2', posX: 74, posY: 18.0, posZ: -129 }
  );
  // Convergence Plaza S3
  addTopPlatform(world, 'mp1_s3_hub', 64, 14, -146, 28, 2, 22);
  world.checkpoints.push({ id: 'mp1_cp3', sectorId: 2, posX: 64, posY: 16.5, posZ: -148, sizeX: 22, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp1_am3', posX: 54, posY: 9.35, posZ: -102, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp1_am4', posX: 74, posY: 13.35, posZ: -110, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp1_hp0', posX: 54, posY: 9.4, posZ: -122, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp1_e4', type: 'swordsman', posX: 54, posY: 8, posZ: -89, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_t2', type: 'turret', posX: 51.5, posY: 8, posZ: -108, yaw: Math.PI, sectorId: 2, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp1_sn1', type: 'sniper', posX: 74, posY: 12, posZ: -101, yaw: Math.PI, sectorId: 2, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp1_d3', type: 'drone', posX: 74, posY: 15.6, posZ: -115, yaw: Math.PI, sectorId: 2, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp1_e5', type: 'swordsman', posX: 59, posY: 14, posZ: -141, yaw: Math.PI, sectorId: 2, fireOffset: 6 });
  world.enemies.addEnemy({ id: 'mp1_e6', type: 'swordsman', posX: 69, posY: 14, posZ: -143, yaw: Math.PI, sectorId: 2, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp1_d4', type: 'drone', posX: 64, posY: 17.5, posZ: -145, yaw: Math.PI, sectorId: 2, fireOffset: 30 });

  // SECTOR 3: Westbound Viaduct + Security Gate + Wind Lift -> X=-16
  addTopPlatform(world, 'mp1_s3_bridge', 32, 14, -148, 44, 2, 14);
  const doorIdx = addBox(world, 'mp1_door1', 18, 16.5, -148, 1.2, 5.0, 13.6, 'wall');
  world.switchPads.push({ id: 'mp1_pad1', group: 'mp1_d1', posX: 30, posY: 14.05, posZ: -144.0, radius: 2.2, isHeld: false });
  world.doors.push({ id: 'mp1_door1', group: 'mp1_d1', colliderIndex: doorIdx, posX: 18, posY: 16.5, posZ: -148, sizeX: 1.2, sizeY: 5.0, sizeZ: 13.6, isOpen: false, closeDelayTicks: 0 });
  addTopPlatform(world, 'mp1_s3_wind_pad', 2, 14, -148, 14, 2, 14);
  world.windTunnels.push({ id: 'mp1_wind1', posX: 2, posY: 17.5, posZ: -148, sizeX: 7.0, sizeY: 8.5, sizeZ: 7.0, dirX: -0.42, dirY: 1.0, dirZ: 0, accel: 52 });
  addTopPlatform(world, 'mp1_s4_hub', -16, 16, -148, 18, 2, 20);
  world.checkpoints.push({ id: 'mp1_cp4', sectorId: 3, posX: -16, posY: 18.5, posZ: -148, sizeX: 16, sizeY: 5, sizeZ: 16, isReached: false });

  world.ammoPickups.push(
    { id: 'mp1_am5', posX: 38, posY: 15.35, posZ: -151, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp1_am6', posX: -19, posY: 17.35, posZ: -152, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp1_hp1', posX: -12, posY: 17.4, posZ: -145, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp1_e7', type: 'swordsman', posX: 40, posY: 14, posZ: -148, yaw: Math.PI * 0.5, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_t3', type: 'turret', posX: 24, posY: 14, posZ: -143.5, yaw: Math.PI * 0.5, sectorId: 3, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp1_d5', type: 'drone', posX: 18, posY: 17.5, posZ: -151, yaw: Math.PI * 0.5, sectorId: 3, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp1_e8', type: 'swordsman', posX: -12, posY: 16, posZ: -147, yaw: Math.PI * 0.5, sectorId: 3, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp1_sn2', type: 'sniper', posX: -20, posY: 16, posZ: -153, yaw: Math.PI * 0.5, sectorId: 3, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp1_d6', type: 'drone', posX: -16, posY: 19.6, posZ: -150, yaw: Math.PI, sectorId: 3, fireOffset: 28 });

  // SECTOR 4: Crumbling Rooftop Steps & Sniper Relay Decks -> Z=-238
  addCrumbling(world, 'mp1_cr0', -16, 16, -166, 9, 1.4, 12);
  addTopPlatform(world, 'mp1_s4_relay1', -16, 17, -184, 16, 2, 16);
  addCrumbling(world, 'mp1_cr1', -16, 17, -200, 9, 1.4, 12);
  addTopPlatform(world, 'mp1_s4_relay2', -16, 18, -218, 16, 2, 16);
  addTopPlatform(world, 'mp1_s5_hub', -16, 18, -238, 20, 2, 18);
  world.checkpoints.push({ id: 'mp1_cp5', sectorId: 4, posX: -16, posY: 20.5, posZ: -238, sizeX: 18, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp1_am7', posX: -12.5, posY: 18.35, posZ: -182, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp1_am8', posX: -19.5, posY: 19.35, posZ: -234, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp1_d7', type: 'drone', posX: -16, posY: 20.4, posZ: -172, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_sn3', type: 'sniper', posX: -11, posY: 17, posZ: -185, yaw: Math.PI, sectorId: 4, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp1_e9', type: 'swordsman', posX: -19, posY: 17, posZ: -183, yaw: Math.PI, sectorId: 4, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp1_t4', type: 'turret', posX: -20.5, posY: 18, posZ: -216, yaw: Math.PI, sectorId: 4, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'mp1_e10', type: 'swordsman', posX: -13, posY: 18, posZ: -219, yaw: Math.PI, sectorId: 4, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp1_d8', type: 'drone', posX: -16, posY: 21.6, posZ: -234, yaw: Math.PI, sectorId: 4, fireOffset: 30 });

  // SECTOR 5: Sky-Bridge Chasm -> Hyperion Citadel Approach (X=0, Z=-304)
  addTopPlatform(world, 'mp1_s5_mid', -8, 19, -264, 14, 2, 16);
  addBox(world, 'mp1_s5_wr1', -14.8, 22.0, -252, 1.2, 7.5, 16, 'wallrun');
  world.jumpPads.push({ id: 'mp1_jp5', posX: -8, posY: 19.1, posZ: -270, sizeX: 4, sizeZ: 4, speed: 18.5 });
  world.grappleAnchors.push({ id: 'mp1_a3', posX: -4, posY: 25.5, posZ: -282 });
  addTopPlatform(world, 'mp1_s6_ante', 0, 22, -296, 24, 2, 24);
  world.checkpoints.push({ id: 'mp1_cp6', sectorId: 5, posX: 0, posY: 24.5, posZ: -304, sizeX: 22, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp1_am9', posX: 4.5, posY: 23.35, posZ: -296, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp1_hp2', posX: -5.5, posY: 23.4, posZ: -296, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp1_e11', type: 'swordsman', posX: -8, posY: 19, posZ: -263, yaw: Math.PI, sectorId: 5, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_d9', type: 'drone', posX: -5, posY: 23.2, posZ: -278, yaw: Math.PI, sectorId: 5, fireOffset: 15 });
  world.enemies.addEnemy({ id: 'mp1_e12', type: 'swordsman', posX: -4, posY: 22, posZ: -290, yaw: Math.PI, sectorId: 5, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp1_t5', type: 'turret', posX: 7.5, posY: 22, posZ: -294, yaw: Math.PI, sectorId: 5, fireOffset: 22 });
  world.enemies.addEnemy({ id: 'mp1_sn4', type: 'sniper', posX: -8.5, posY: 22, posZ: -299, yaw: Math.PI, sectorId: 5, fireOffset: 18 });

  // SECTOR 6: Grand Citadel Extraction Garrison Deck
  addTopPlatform(world, 'mp1_s6_arena', 0, 22, -332, 30, 2, 50);
  addBox(world, 'mp1_s6_pilL', -8, 24.0, -326, 2.2, 4.0, 2.2, 'wall');
  addBox(world, 'mp1_s6_pilR', 8, 24.0, -326, 2.2, 4.0, 2.2, 'wall');
  addBox(world, 'mp1_s6_pilL2', -8, 24.0, -340, 2.2, 4.0, 2.2, 'wall');
  addBox(world, 'mp1_s6_pilR2', 8, 24.0, -340, 2.2, 4.0, 2.2, 'wall');

  world.ammoPickups.push(
    { id: 'mp1_am10', posX: -10.5, posY: 23.35, posZ: -326, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 },
    { id: 'mp1_am11', posX: 10.5, posY: 23.35, posZ: -340, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp1_hp3', posX: 0, posY: 23.4, posZ: -320, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp1_e13', type: 'swordsman', posX: -5, posY: 22, posZ: -318, yaw: Math.PI, sectorId: 6, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp1_e14', type: 'swordsman', posX: 5, posY: 22, posZ: -322, yaw: Math.PI, sectorId: 6, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp1_e15', type: 'swordsman', posX: 0, posY: 22, posZ: -332, yaw: Math.PI, sectorId: 6, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp1_d10', type: 'drone', posX: -6, posY: 25.5, posZ: -330, yaw: Math.PI, sectorId: 6, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp1_d11', type: 'drone', posX: 6, posY: 25.5, posZ: -336, yaw: Math.PI, sectorId: 6, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp1_t6', type: 'turret', posX: -11, posY: 22, posZ: -342, yaw: Math.PI, sectorId: 6, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp1_sn5', type: 'sniper', posX: 11, posY: 22, posZ: -344, yaw: Math.PI, sectorId: 6, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp1_e16', type: 'swordsman', posX: 0, posY: 22, posZ: -346, yaw: Math.PI, sectorId: 6, fireOffset: 14 });

  world.goal = { posX: 0, posY: 24.5, posZ: -353, radius: 3.4 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -320, minY: -50, minZ: -520, maxX: 320, maxY: -18, maxZ: 140, surface: 'floor', isKill: true
  });
}

/**
 * MP2 // INFERNO BASALT LABYRINTH (Zero-Building Volcanic Canyon Theme)
 * Sprawling 7-sector zigzag canyon with lava-gorge suspension decks, crumbling stone bridges,
 * thermal updraft vents, dual canyon branches, 36 enemies & 10 ammo crates.
 */
export function buildInfernoBasaltLabyrinth(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'MP2';
  world.parTimeSec = 180;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 4.1, posZ: -64, yaw: 0 },
    { sectorId: 2, posX: -48, posY: 8.1, posZ: -116, yaw: 0 },
    { sectorId: 3, posX: 0, posY: 12.1, posZ: -186, yaw: 0 },
    { sectorId: 4, posX: 48, posY: 15.1, posZ: -248, yaw: 0 },
    { sectorId: 5, posX: 0, posY: 18.1, posZ: -302, yaw: 0 },
    { sectorId: 6, posX: 0, posY: 20.1, posZ: -332, yaw: 0 }
  ];

  // SECTOR 0: Canyon Rim Viaduct -> Jump Pad Mesa
  addTopPlatform(world, 'mp2_s0_start', 0, 0, -18, 16, 2, 52);
  addCrumbling(world, 'mp2_cr0', 0, 1.5, -50, 10, 1.4, 10);
  addTopPlatform(world, 'mp2_s1_mesa', 0, 4, -64, 16, 2, 16);
  world.jumpPads.push({ id: 'mp2_jp0', posX: 0, posY: 0.1, posZ: -41, sizeX: 4, sizeZ: 4, speed: 17.5 });
  world.checkpoints.push({ id: 'mp2_cp1', sectorId: 0, posX: 0, posY: 6.5, posZ: -64, sizeX: 16, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp2_am0', posX: 3.5, posY: 1.35, posZ: -12, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp2_am1', posX: -3.5, posY: 5.35, posZ: -61, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp2_e0', type: 'swordsman', posX: -3, posY: 0, posZ: -24, yaw: Math.PI, sectorId: 0, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_d0', type: 'drone', posX: 3, posY: 3.6, posZ: -30, yaw: Math.PI, sectorId: 0, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp2_e1', type: 'swordsman', posX: 0, posY: 0, posZ: -36, yaw: Math.PI, sectorId: 0, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp2_sn0', type: 'sniper', posX: 5, posY: 4, posZ: -66, yaw: Math.PI, sectorId: 0, fireOffset: 10 });

  // SECTOR 1: West Diagonal Basalt Canyon -> (-48, 8, -116)
  addTopPlatform(world, 'mp2_s1_step', -24, 6, -90, 16, 2, 18);
  addBox(world, 'mp2_s1_wr1', -18, 9.0, -76, 1.4, 7.5, 16, 'wallrun');
  world.grappleAnchors.push({ id: 'mp2_a0', posX: -36, posY: 13.5, posZ: -102 });
  addTopPlatform(world, 'mp2_s2_mesa', -48, 8, -116, 18, 2, 20);
  world.checkpoints.push({ id: 'mp2_cp2', sectorId: 1, posX: -48, posY: 10.5, posZ: -116, sizeX: 16, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp2_am2', posX: -20, posY: 7.35, posZ: -92, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp2_am3', posX: -44, posY: 9.35, posZ: -119, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp2_hp0', posX: -52, posY: 9.4, posZ: -113, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp2_e2', type: 'swordsman', posX: -22, posY: 6, posZ: -88, yaw: Math.PI, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_t0', type: 'turret', posX: -27, posY: 6, posZ: -93, yaw: Math.PI, sectorId: 1, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'mp2_d1', type: 'drone', posX: -35, posY: 10.5, posZ: -104, yaw: Math.PI, sectorId: 1, fireOffset: 22 });
  world.enemies.addEnemy({ id: 'mp2_e3', type: 'swordsman', posX: -48, posY: 8, posZ: -118, yaw: Math.PI, sectorId: 1, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp2_d2', type: 'drone', posX: -50, posY: 11.4, posZ: -120, yaw: Math.PI, sectorId: 1, fireOffset: 26 });

  // SECTOR 2: Bifurcated Gorge (West Lava-Pipe Bridge vs East Canyon Cliff) -> (0, 12, -186)
  addTopPlatform(world, 'mp2_s2_w', -48, 10, -150, 12, 2, 42);
  addTopPlatform(world, 'mp2_s2_e', -18, 11, -150, 12, 2, 42);
  world.jumpPads.push(
    { id: 'mp2_jp2_w', posX: -48, posY: 10.1, posZ: -168, sizeX: 4, sizeZ: 4, speed: 19.0 },
    { id: 'mp2_jp2_e', posX: -18, posY: 11.1, posZ: -168, sizeX: 4, sizeZ: 4, speed: 18.0 }
  );
  world.windTunnels.push({ id: 'mp2_wind0', posX: -33, posY: 11.5, posZ: -135, sizeX: 8, sizeY: 8, sizeZ: 8, dirX: 0.45, dirY: 1.0, dirZ: -0.35, accel: 48 });
  addTopPlatform(world, 'mp2_s3_mesa', 0, 12, -186, 32, 2, 22);
  world.checkpoints.push({ id: 'mp2_cp3', sectorId: 2, posX: 0, posY: 14.5, posZ: -186, sizeX: 28, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp2_am4', posX: -48, posY: 11.35, posZ: -152, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp2_am5', posX: -18, posY: 12.35, posZ: -152, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp2_e4', type: 'swordsman', posX: -48, posY: 10, posZ: -146, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_t1', type: 'turret', posX: -51, posY: 10, posZ: -158, yaw: Math.PI, sectorId: 2, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp2_sn1', type: 'sniper', posX: -15, posY: 11, posZ: -154, yaw: Math.PI, sectorId: 2, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp2_d3', type: 'drone', posX: -18, posY: 14.5, posZ: -162, yaw: Math.PI, sectorId: 2, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp2_e5', type: 'swordsman', posX: -4, posY: 12, posZ: -184, yaw: Math.PI, sectorId: 2, fireOffset: 6 });
  world.enemies.addEnemy({ id: 'mp2_e6', type: 'swordsman', posX: 4, posY: 12, posZ: -188, yaw: Math.PI, sectorId: 2, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp2_d4', type: 'drone', posX: 0, posY: 15.6, posZ: -186, yaw: Math.PI, sectorId: 2, fireOffset: 28 });

  // SECTOR 3: Eastward Thermal Gorges -> (+48, 15, -248)
  addTopPlatform(world, 'mp2_s3_step', 24, 14, -216, 16, 2, 18);
  addCrumbling(world, 'mp2_cr1', 12, 13, -201, 10, 1.4, 10);
  world.grappleAnchors.push({ id: 'mp2_a1', posX: 36, posY: 19.5, posZ: -230 });
  addTopPlatform(world, 'mp2_s4_mesa', 48, 15, -248, 18, 2, 20);
  world.checkpoints.push({ id: 'mp2_cp4', sectorId: 3, posX: 48, posY: 17.5, posZ: -248, sizeX: 16, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp2_am6', posX: 28, posY: 15.35, posZ: -216, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp2_am7', posX: 44, posY: 16.35, posZ: -245, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp2_hp1', posX: 52, posY: 16.4, posZ: -250, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp2_e7', type: 'swordsman', posX: 22, posY: 14, posZ: -216, yaw: Math.PI, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_e7b', type: 'swordsman', posX: 26, posY: 14, posZ: -219, yaw: Math.PI, sectorId: 3, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp2_d5', type: 'drone', posX: 26, posY: 17.5, posZ: -222, yaw: Math.PI, sectorId: 3, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp2_t2', type: 'turret', posX: 52, posY: 15, posZ: -244, yaw: Math.PI, sectorId: 3, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp2_e8', type: 'swordsman', posX: 45, posY: 15, posZ: -250, yaw: Math.PI, sectorId: 3, fireOffset: 22 });
  world.enemies.addEnemy({ id: 'mp2_e8b', type: 'swordsman', posX: 49, posY: 15, posZ: -246, yaw: Math.PI, sectorId: 3, fireOffset: 6 });
  world.enemies.addEnemy({ id: 'mp2_sn2', type: 'sniper', posX: 51, posY: 15, posZ: -254, yaw: Math.PI, sectorId: 3, fireOffset: 14 });

  // SECTOR 4: Magma Chasm Wall-Run Return -> (0, 18, -302)
  addTopPlatform(world, 'mp2_s4_bridge', 24, 17, -276, 16, 2, 18);
  addBox(world, 'mp2_s4_wr1', 18, 20.0, -290, 1.4, 7.5, 16, 'wallrun');
  world.jumpPads.push({ id: 'mp2_jp4', posX: 24, posY: 17.1, posZ: -282, sizeX: 4, sizeZ: 4, speed: 18.0 });
  addTopPlatform(world, 'mp2_s5_mesa', 0, 18, -302, 24, 2, 22);
  world.checkpoints.push({ id: 'mp2_cp5', sectorId: 4, posX: 0, posY: 20.5, posZ: -302, sizeX: 22, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp2_am8', posX: 24, posY: 18.35, posZ: -274, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp2_e9', type: 'swordsman', posX: 24, posY: 17, posZ: -275, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_e9b', type: 'swordsman', posX: 21, posY: 17, posZ: -279, yaw: Math.PI, sectorId: 4, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp2_d6', type: 'drone', posX: 16, posY: 20.8, posZ: -286, yaw: Math.PI, sectorId: 4, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'mp2_e10', type: 'swordsman', posX: -4, posY: 18, posZ: -299, yaw: Math.PI, sectorId: 4, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp2_e10b', type: 'swordsman', posX: 4, posY: 18, posZ: -299, yaw: Math.PI, sectorId: 4, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp2_sn3', type: 'sniper', posX: 6, posY: 18, posZ: -305, yaw: Math.PI, sectorId: 4, fireOffset: 20 });

  // SECTOR 5 -> SECTOR 6: Obsidian Summit Arena (Z=-315 -> -368)
  addTopPlatform(world, 'mp2_s6_step', 0, 20, -332, 20, 2, 24);
  world.checkpoints.push({ id: 'mp2_cp6', sectorId: 5, posX: 0, posY: 22.5, posZ: -332, sizeX: 18, sizeY: 5, sizeZ: 3.0, isReached: false });
  addTopPlatform(world, 'mp2_s6_arena', 0, 20, -358, 32, 2, 34);
  addBox(world, 'mp2_rock_l', -9, 22, -352, 2.5, 4.0, 2.5, 'wall');
  addBox(world, 'mp2_rock_r', 9, 22, -352, 2.5, 4.0, 2.5, 'wall');

  world.ammoPickups.push(
    { id: 'mp2_am9', posX: -11, posY: 21.35, posZ: -350, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 },
    { id: 'mp2_am10', posX: 11, posY: 21.35, posZ: -364, amount: 8, collected: false, respawnTicks: 420, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp2_hp2', posX: 0, posY: 21.4, posZ: -346, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp2_e11', type: 'swordsman', posX: -5, posY: 20, posZ: -328, yaw: Math.PI, sectorId: 5, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp2_d7', type: 'drone', posX: 5, posY: 23.5, posZ: -334, yaw: Math.PI, sectorId: 5, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp2_t3', type: 'turret', posX: -9, posY: 20, posZ: -346, yaw: Math.PI, sectorId: 6, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp2_t4', type: 'turret', posX: 9, posY: 20, posZ: -346, yaw: Math.PI, sectorId: 6, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp2_e12', type: 'swordsman', posX: -6, posY: 20, posZ: -354, yaw: Math.PI, sectorId: 6, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp2_e13', type: 'swordsman', posX: 6, posY: 20, posZ: -358, yaw: Math.PI, sectorId: 6, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp2_d8', type: 'drone', posX: -5, posY: 23.6, posZ: -362, yaw: Math.PI, sectorId: 6, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp2_d9', type: 'drone', posX: 5, posY: 23.6, posZ: -362, yaw: Math.PI, sectorId: 6, fireOffset: 28 });
  world.enemies.addEnemy({ id: 'mp2_sn4', type: 'sniper', posX: -12, posY: 20, posZ: -368, yaw: Math.PI, sectorId: 6, fireOffset: 6 });
  world.enemies.addEnemy({ id: 'mp2_sn5', type: 'sniper', posX: 12, posY: 20, posZ: -368, yaw: Math.PI, sectorId: 6, fireOffset: 22 });

  world.goal = { posX: 0, posY: 22.5, posZ: -372, radius: 3.5 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -320, minY: -50, minZ: -520, maxX: 320, maxY: -18, maxZ: 140, surface: 'floor', isKill: true
  });
}

/**
 * MP3 // OMEGA CRUCIBLE SANCTUARY (Cybervoid Shrine Theme + Omega Warden Boss Arena)
 * 7-sector crimson shrine gauntlet with bifurcated colonnade wings, grapple torii spans,
 * 40+ enemies, 12 ammo crates, and final Omega Warden Boss Arena with 4 destructible pylons!
 */
export function buildOmegaCrucibleSanctuary(world: World): void {
  resetWorldForLevel(world);
  world.levelId = 'MP3';
  world.parTimeSec = 195;

  world.sectorSpawns = [
    { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 },
    { sectorId: 1, posX: 0, posY: 4.1, posZ: -58, yaw: 0 },
    { sectorId: 2, posX: 0, posY: 8.1, posZ: -116, yaw: 0 },
    { sectorId: 3, posX: 0, posY: 12.1, posZ: -182, yaw: 0 },
    { sectorId: 4, posX: 0, posY: 14.1, posZ: -236, yaw: 0 },
    { sectorId: 5, posX: 0, posY: 16.1, posZ: -282, yaw: 0 },
    { sectorId: 6, posX: 0, posY: 18.1, posZ: -312, yaw: 0 }
  ];

  // SECTOR 0: Torii Gate Causeway
  addTopPlatform(world, 'mp3_s0_start', 0, 0, -18, 16, 2, 50);
  world.jumpPads.push({ id: 'mp3_jp0', posX: 0, posY: 0.1, posZ: -41, sizeX: 4, sizeZ: 4, speed: 17.5 });
  addTopPlatform(world, 'mp3_s1_deck', 0, 4, -58, 16, 2, 20);
  world.checkpoints.push({ id: 'mp3_cp1', sectorId: 0, posX: 0, posY: 6.5, posZ: -58, sizeX: 15, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp3_am0', posX: -3.5, posY: 1.35, posZ: -14, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp3_am1', posX: 3.5, posY: 5.35, posZ: -58, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp3_e0', type: 'swordsman', posX: -3.5, posY: 0, posZ: -22, yaw: Math.PI, sectorId: 0, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_e1', type: 'swordsman', posX: 3.5, posY: 0, posZ: -28, yaw: Math.PI, sectorId: 0, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp3_d0', type: 'drone', posX: 0, posY: 3.6, posZ: -34, yaw: Math.PI, sectorId: 0, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp3_sn0', type: 'sniper', posX: -5, posY: 4, posZ: -61, yaw: Math.PI, sectorId: 0, fireOffset: 8 });

  // SECTOR 1: Twin Shrine Wall-Run Colonnade
  addTopPlatform(world, 'mp3_s1_mid', 0, 6, -88, 12, 2, 16);
  addBox(world, 'mp3_s1_wrL', -7.2, 8.5, -75, 1.2, 7.5, 16, 'wallrun');
  addBox(world, 'mp3_s1_wrR', 7.2, 10.5, -102, 1.2, 7.5, 16, 'wallrun');
  addTopPlatform(world, 'mp3_s2_deck', 0, 8, -116, 28, 2, 18);
  world.checkpoints.push({ id: 'mp3_cp2', sectorId: 1, posX: 0, posY: 10.5, posZ: -116, sizeX: 24, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp3_am2', posX: 3, posY: 7.35, posZ: -88, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp3_e2', type: 'swordsman', posX: 0, posY: 6, posZ: -88, yaw: Math.PI, sectorId: 1, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_d1', type: 'drone', posX: 0, posY: 9.8, posZ: -94, yaw: Math.PI, sectorId: 1, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp3_t0', type: 'turret', posX: -7, posY: 8, posZ: -114, yaw: Math.PI, sectorId: 1, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp3_e3', type: 'swordsman', posX: 7, posY: 8, posZ: -118, yaw: Math.PI, sectorId: 1, fireOffset: 8 });

  // SECTOR 2: Bifurcated Shrine Gardens (West Glass Pavilion vs East Grapple Pagoda)
  addTopPlatform(world, 'mp3_s2_w', -22, 10, -150, 12, 2, 44);
  addGlassPanel(world, 'mp3_glassW', -22, 12.0, -150, 11.4, 4.0, 0.4);
  addTopPlatform(world, 'mp3_s2_e', 22, 10, -150, 12, 2, 44);
  world.grappleAnchors.push(
    { id: 'mp3_a_e1', posX: 22, posY: 16.5, posZ: -138 },
    { id: 'mp3_a_e2', posX: 22, posY: 17.5, posZ: -162 }
  );
  world.jumpPads.push(
    { id: 'mp3_jp2_w', posX: -22, posY: 10.1, posZ: -169, sizeX: 4, sizeZ: 4, speed: 18.0 },
    { id: 'mp3_jp2_e', posX: 22, posY: 10.1, posZ: -169, sizeX: 4, sizeZ: 4, speed: 18.0 }
  );
  addTopPlatform(world, 'mp3_s3_deck', 0, 12, -184, 34, 2, 20);
  world.checkpoints.push({ id: 'mp3_cp3', sectorId: 2, posX: 0, posY: 14.5, posZ: -182, sizeX: 30, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp3_am3', posX: -22, posY: 11.35, posZ: -144, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp3_am4', posX: 22, posY: 11.35, posZ: -156, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp3_hp0', posX: 0, posY: 13.4, posZ: -180, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp3_e4', type: 'swordsman', posX: -22, posY: 10, posZ: -140, yaw: Math.PI, sectorId: 2, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_d2', type: 'drone', posX: -22, posY: 13.5, posZ: -156, yaw: Math.PI, sectorId: 2, fireOffset: 15 });
  world.enemies.addEnemy({ id: 'mp3_sn1', type: 'sniper', posX: 22, posY: 10, posZ: -148, yaw: Math.PI, sectorId: 2, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp3_t1', type: 'turret', posX: 25, posY: 10, posZ: -160, yaw: Math.PI, sectorId: 2, fireOffset: 22 });
  world.enemies.addEnemy({ id: 'mp3_e5', type: 'swordsman', posX: -6, posY: 12, posZ: -182, yaw: Math.PI, sectorId: 2, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp3_e6', type: 'swordsman', posX: 6, posY: 12, posZ: -186, yaw: Math.PI, sectorId: 2, fireOffset: 18 });

  // SECTOR 3: Crumbling Shrine Bridge -> Wind Ascent -> S4
  addCrumbling(world, 'mp3_cr0', 0, 12.5, -202, 10, 1.4, 12);
  addTopPlatform(world, 'mp3_s3_wind', 0, 13, -218, 14, 2, 14);
  world.windTunnels.push({ id: 'mp3_wind0', posX: 0, posY: 16.5, posZ: -218, sizeX: 7, sizeY: 8.5, sizeZ: 7, dirX: 0, dirY: 1, dirZ: -0.35, accel: 50 });
  addTopPlatform(world, 'mp3_s4_deck', 0, 14, -236, 20, 2, 18);
  world.checkpoints.push({ id: 'mp3_cp4', sectorId: 3, posX: 0, posY: 16.5, posZ: -236, sizeX: 18, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp3_am5', posX: -4, posY: 14.35, posZ: -218, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp3_am6', posX: 4, posY: 15.35, posZ: -234, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.enemies.addEnemy({ id: 'mp3_d3', type: 'drone', posX: 0, posY: 16.5, posZ: -206, yaw: Math.PI, sectorId: 3, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_e7b', type: 'swordsman', posX: -3, posY: 13, posZ: -215, yaw: Math.PI, sectorId: 3, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp3_t2', type: 'turret', posX: -5, posY: 14, posZ: -234, yaw: Math.PI, sectorId: 3, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp3_e7', type: 'swordsman', posX: 4, posY: 14, posZ: -236, yaw: Math.PI, sectorId: 3, fireOffset: 20 });
  world.enemies.addEnemy({ id: 'mp3_e7c', type: 'swordsman', posX: 0, posY: 14, posZ: -239, yaw: Math.PI, sectorId: 3, fireOffset: 4 });
  world.enemies.addEnemy({ id: 'mp3_sn2', type: 'sniper', posX: -6, posY: 14, posZ: -240, yaw: Math.PI, sectorId: 3, fireOffset: 14 });

  // SECTOR 4 & 5: Crucible Vanguard & Antechamber -> S6 Boss Threshold
  addTopPlatform(world, 'mp3_s4_bridge', 0, 15, -260, 14, 2, 28);
  addTimedLaser(world, 'mp3_las0', 0, 16.8, -258, 13.6, 3.6, 0.35, 110, 55, 0);
  addTopPlatform(world, 'mp3_s5_ante', 0, 16, -284, 20, 2, 20);
  world.checkpoints.push({ id: 'mp3_cp5', sectorId: 4, posX: 0, posY: 18.5, posZ: -282, sizeX: 18, sizeY: 5, sizeZ: 3.0, isReached: false });
  world.jumpPads.push({ id: 'mp3_jp5', posX: 0, posY: 16.1, posZ: -292, sizeX: 4, sizeZ: 4, speed: 17.5 });
  addTopPlatform(world, 'mp3_s6_gate', 0, 18, -308, 18, 2, 16);
  world.checkpoints.push({ id: 'mp3_cp6', sectorId: 5, posX: 0, posY: 20.5, posZ: -312, sizeX: 18, sizeY: 5, sizeZ: 3.0, isReached: false });

  world.ammoPickups.push(
    { id: 'mp3_am7', posX: -4.5, posY: 17.35, posZ: -284, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 },
    { id: 'mp3_am8', posX: 4.5, posY: 19.35, posZ: -310, amount: 8, collected: false, respawnTicks: 480, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp3_hp1', posX: 5.5, posY: 17.4, posZ: -280, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({ id: 'mp3_e8', type: 'swordsman', posX: -3, posY: 15, posZ: -254, yaw: Math.PI, sectorId: 4, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_e8b', type: 'swordsman', posX: 3, posY: 15, posZ: -263, yaw: Math.PI, sectorId: 4, fireOffset: 14 });
  world.enemies.addEnemy({ id: 'mp3_e9', type: 'swordsman', posX: 4, posY: 16, posZ: -282, yaw: Math.PI, sectorId: 4, fireOffset: 10 });
  world.enemies.addEnemy({ id: 'mp3_e9b', type: 'swordsman', posX: -4, posY: 16, posZ: -286, yaw: Math.PI, sectorId: 4, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp3_d4', type: 'drone', posX: -4, posY: 19.5, posZ: -286, yaw: Math.PI, sectorId: 4, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp3_t3', type: 'turret', posX: 6.5, posY: 16, posZ: -288, yaw: Math.PI, sectorId: 4, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp3_e10', type: 'swordsman', posX: -4, posY: 18, posZ: -306, yaw: Math.PI, sectorId: 5, fireOffset: 8 });
  world.enemies.addEnemy({ id: 'mp3_e10b', type: 'swordsman', posX: 4, posY: 18, posZ: -308, yaw: Math.PI, sectorId: 5, fireOffset: 16 });
  world.enemies.addEnemy({ id: 'mp3_e10c', type: 'swordsman', posX: 0, posY: 18, posZ: -304, yaw: Math.PI, sectorId: 5, fireOffset: 24 });
  world.enemies.addEnemy({ id: 'mp3_d5', type: 'drone', posX: 4, posY: 21.5, posZ: -310, yaw: Math.PI, sectorId: 5, fireOffset: 20 });

  // SECTOR 6: OMEGA CRUCIBLE BOSS SANCTUARY (40x50m Arena + 4 Pylons + Boss Overlord)
  addTopPlatform(world, 'mp3_s6_arena', 0, 18, -338, 40, 2, 50);
  addBossPylon(world, 'mp3_pyl_fl', -10, 18, -326, 2.2, 4.0, 2.2);
  addBossPylon(world, 'mp3_pyl_fr', 10, 18, -326, 2.2, 4.0, 2.2);
  addBossPylon(world, 'mp3_pyl_bl', -10, 18, -350, 2.2, 4.0, 2.2);
  addBossPylon(world, 'mp3_pyl_br', 10, 18, -350, 2.2, 4.0, 2.2);

  world.grappleAnchors.push(
    { id: 'mp3_arena_gL', posX: -12, posY: 24.5, posZ: -338 },
    { id: 'mp3_arena_gR', posX: 12, posY: 24.5, posZ: -338 },
    { id: 'mp3_arena_gC', posX: 0, posY: 25.0, posZ: -352 }
  );

  world.ammoPickups.push(
    { id: 'mp3_am9', posX: -15, posY: 19.4, posZ: -324, amount: 8, collected: false, respawnTicks: 360, cooldownTicks: 0 },
    { id: 'mp3_am10', posX: 15, posY: 19.4, posZ: -324, amount: 8, collected: false, respawnTicks: 360, cooldownTicks: 0 },
    { id: 'mp3_am11', posX: -15, posY: 19.4, posZ: -352, amount: 8, collected: false, respawnTicks: 360, cooldownTicks: 0 },
    { id: 'mp3_am12', posX: 15, posY: 19.4, posZ: -352, amount: 8, collected: false, respawnTicks: 360, cooldownTicks: 0 }
  );
  world.healthPickups.push(
    { id: 'mp3_hp2', posX: -16.5, posY: 19.4, posZ: -338, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 },
    { id: 'mp3_hp3', posX: 16.5, posY: 19.4, posZ: -338, amount: 35, collected: false, respawnTicks: 540, cooldownTicks: 0 }
  );

  world.enemies.addEnemy({
    id: 'boss_omega_warden',
    type: 'boss',
    posX: 0,
    posY: 18.0,
    posZ: -340,
    yaw: Math.PI,
    sectorId: 6,
    fireOffset: 0,
    dropEntry: true
  });
  world.enemies.addEnemy({ id: 'mp3_g_l', type: 'swordsman', posX: -13, posY: 18, posZ: -338, yaw: Math.PI, sectorId: 6, fireOffset: 0 });
  world.enemies.addEnemy({ id: 'mp3_g_r', type: 'swordsman', posX: 13, posY: 18, posZ: -338, yaw: Math.PI, sectorId: 6, fireOffset: 12 });
  world.enemies.addEnemy({ id: 'mp3_g_d1', type: 'drone', posX: -11, posY: 22, posZ: -346, yaw: Math.PI, sectorId: 6, fireOffset: 18 });
  world.enemies.addEnemy({ id: 'mp3_g_d2', type: 'drone', posX: 11, posY: 22, posZ: -346, yaw: Math.PI, sectorId: 6, fireOffset: 28 });

  world.goal = { posX: 0, posY: 20.6, posZ: -359, radius: 3.5 };
  world.grid.addCollider({
    id: 'kill_void', type: 'box', minX: -320, minY: -50, minZ: -520, maxX: 320, maxY: -18, maxZ: 140, surface: 'floor', isKill: true
  });
}

export const MP_LEVELS: readonly LevelDescriptor[] = [
  {
    id: 'MP1',
    name: 'MP01 // HYPERION SKY-SPIRE',
    subtitle: '360m Branching Megacity • Twin Viaducts • 40+ Hostiles',
    build: buildHyperionSkySpire
  },
  {
    id: 'MP2',
    name: 'MP02 // INFERNO BASALT LABYRINTH',
    subtitle: 'Volcanic Canyon Gorge • Dual Bridges • Updraft Vents',
    build: buildInfernoBasaltLabyrinth
  },
  {
    id: 'MP3',
    name: 'MP03 // OMEGA CRUCIBLE SANCTUARY',
    subtitle: 'Grand Shrine Gauntlet & Omega Warden Boss Showdown',
    build: buildOmegaCrucibleSanctuary
  }
];
