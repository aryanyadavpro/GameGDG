import * as THREE from 'three';
import { ProceduralTextures } from './Textures';
import { PbrShaders } from './PbrShaders';
import { AssetPipeline, LoadedAssetPack } from './AssetPipeline';

export interface LevelMaterialTheme {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  skyscraper: THREE.MeshStandardMaterial;
  beaconColor: number;
  holoColor: number;
}

export class Materials {
  // Wet Cracked Concrete / Rooftop Asphalt with Physical Clearcoat Water Film + Rain Ripples + Normal Map
  private static readonly wetPbr = ProceduralTextures.createWetAsphaltTextures();
  public static readonly wetAsphalt = (() => {
    const m = new THREE.MeshPhysicalMaterial({
      map: Materials.wetPbr.diffuse,
      roughnessMap: Materials.wetPbr.roughness,
      normalMap: Materials.wetPbr.normal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.88,
      metalness: 0.28,
      clearcoat: 0.65,
      clearcoatRoughness: 0.09,
      ior: 1.48,
      specularIntensity: 1.0,
      envMapIntensity: 1.55
    });
    PbrShaders.applyWetFloorRealism(m, 0.24);
    return m;
  })();

  public static readonly steelPlatform = Materials.wetAsphalt;

  // Dharma Industrial Corrugated & Bolted Walls
  private static readonly wallPbr = ProceduralTextures.createIndustrialWallTextures();
  public static readonly steelDark = new THREE.MeshPhysicalMaterial({
    map: Materials.wallPbr.diffuse,
    roughnessMap: Materials.wallPbr.roughness,
    normalMap: Materials.wallPbr.normal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    emissive: 0xffffff,
    emissiveMap: Materials.wallPbr.emissive,
    emissiveIntensity: 0.95,
    roughness: 0.64,
    metalness: 0.60,
    clearcoat: 0.16,
    clearcoatRoughness: 0.35,
    envMapIntensity: 1.25
  });

  // Dark Structural Trim / Pipes / Cables
  public static readonly darkMetalPipe = new THREE.MeshStandardMaterial({
    color: 0x16212c,
    roughness: 0.42,
    metalness: 0.78,
    envMapIntensity: 1.15
  });

  // Monolithic Mega-City Skyscraper Facade
  private static readonly skyPbr = ProceduralTextures.createSkyscraperTextures();
  public static readonly skyscraper = new THREE.MeshStandardMaterial({
    map: Materials.skyPbr.diffuse,
    emissive: 0xffffff,
    emissiveMap: Materials.skyPbr.emissive,
    emissiveIntensity: 1.15,
    roughness: 0.55,
    metalness: 0.4
  });

  // Chainlink Rooftop Fence
  public static readonly chainlink = new THREE.MeshStandardMaterial({
    map: ProceduralTextures.createChainlinkTexture(),
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.45,
    metalness: 0.75
  });

  // Recessed Amber Floor Light Slots (Screenshot 3)
  private static readonly amberPbr = ProceduralTextures.createAmberFloorSlotTexture();
  public static readonly amberFloorSlot = new THREE.MeshStandardMaterial({
    map: Materials.amberPbr.diffuse,
    emissive: 0xffaa33,
    emissiveMap: Materials.amberPbr.emissive,
    emissiveIntensity: 1.65,
    roughness: 0.3,
    metalness: 0.5
  });

  // Yellow Industrial Tarp (Screenshot 3 prop)
  public static readonly yellowTarp = new THREE.MeshStandardMaterial({
    color: 0x98b01a,
    roughness: 0.78,
    metalness: 0.05
  });

  // Animated Wall-Run Chevrons (cyan rule 04)
  public static readonly wallRunTex = ProceduralTextures.createWallRunTexture();
  public static readonly cyanWallRun = new THREE.MeshStandardMaterial({
    color: 0x051a24,
    map: Materials.wallRunTex,
    emissive: 0x00f0ff,
    emissiveMap: Materials.wallRunTex,
    emissiveIntensity: 1.35,
    roughness: 0.25,
    metalness: 0.5
  });

  // Hazard Stripes
  public static readonly hazardStripes = new THREE.MeshStandardMaterial({
    map: ProceduralTextures.createHazardStripes(),
    roughness: 0.45,
    metalness: 0.25
  });

  // Breakable Glass Pane
  public static readonly breakableGlass = new THREE.MeshStandardMaterial({
    color: 0x70ecff,
    emissive: 0x00a8cc,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.38,
    roughness: 0.08,
    metalness: 0.9,
    side: THREE.DoubleSide
  });

  // Neon Signs & Billboards (bright enough for selective bloom)
  public static readonly bbqSign = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createBbqSignTexture(),
    side: THREE.DoubleSide
  });

  public static readonly enhanceBillboard = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createEnhanceBillboardTexture(),
    side: THREE.DoubleSide
  });

  public static readonly cheapLiquor = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createCheapLiquorTexture(),
    side: THREE.DoubleSide
  });

  public static readonly kanjiSign1 = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createKanjiTexture('電脳', '九龍区', '#00F0FF'),
    side: THREE.DoubleSide
  });

  public static readonly kanjiSign2 = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createKanjiTexture('危険', '立ち入り', '#FF4422'),
    side: THREE.DoubleSide
  });

  public static readonly openNeonSign = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createOpenNeonSignTexture(),
    side: THREE.DoubleSide
  });

  public static readonly partsNeonSign = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createPartsNeonSignTexture(),
    side: THREE.DoubleSide
  });

  public static readonly quarkSign = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createQuarkBoulevardSignTexture(),
    side: THREE.DoubleSide
  });

  public static readonly slumGreenPipeMat = new THREE.MeshStandardMaterial({
    color: 0x264838,
    roughness: 0.42,
    metalness: 0.68,
    envMapIntensity: 1.35
  });

  public static readonly toriiShrineIronMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0e18,
    roughness: 0.32,
    metalness: 0.78,
    clearcoat: 0.42,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.65
  });

  public static readonly shrineGoldOrbMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a
  });

  public static readonly barrelFlameMat = new THREE.MeshBasicMaterial({
    color: 0xff7c24
  });

  public static readonly domeCeilingSteel = new THREE.MeshPhysicalMaterial({
    color: 0x1e2c3a,
    roughness: 0.52,
    metalness: 0.70,
    clearcoat: 0.14,
    clearcoatRoughness: 0.32,
    envMapIntensity: 1.25
  });

  public static readonly domeLightStripMat = new THREE.MeshBasicMaterial({
    color: 0x92f0ff
  });

  public static readonly canyonBasaltMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b2c26,
    roughness: 0.88,
    metalness: 0.16,
    normalScale: new THREE.Vector2(1.25, 1.25),
    envMapIntensity: 0.9
  });

  public static readonly canyonSuspensionSteelMat = new THREE.MeshPhysicalMaterial({
    color: 0x262d36,
    roughness: 0.40,
    metalness: 0.80,
    clearcoat: 0.18,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.45
  });

  // Reflective Neon Puddle Glows
  public static readonly puddleGlowRed = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createPuddleReflectionTexture('#ff244c'),
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  public static readonly puddleGlowCyan = new THREE.MeshBasicMaterial({
    map: ProceduralTextures.createPuddleReflectionTexture('#00e8ff'),
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  // Exhaust Fan Grille
  public static readonly ventGrille = new THREE.MeshStandardMaterial({
    map: ProceduralTextures.createVentGrilleTexture(),
    emissive: 0x22a8d8,
    emissiveMap: ProceduralTextures.createVentGrilleTexture(),
    emissiveIntensity: 0.65,
    roughness: 0.4,
    metalness: 0.7
  });

  // Gameplay Terrain Materials (Rule 04 — Blood-Red Laser Hazards)
  public static readonly laserMagenta = new THREE.MeshBasicMaterial({
    color: 0xb80812,
    transparent: true,
    opacity: 0.94
  });

  public static readonly grappleYellow = new THREE.MeshStandardMaterial({
    color: 0x333300,
    emissive: 0xe6ff00,
    emissiveIntensity: 1.5,
    roughness: 0.2
  });

  public static readonly jumpPadCyan = new THREE.MeshStandardMaterial({
    color: 0x062230,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.6
  });

  public static readonly ghostPadCyan = new THREE.MeshStandardMaterial({
    color: 0x003344,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.3
  });

  public static readonly ghostDoorCyan = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.42,
    wireframe: true
  });

  public static readonly checkpointYellow = new THREE.MeshBasicMaterial({
    color: 0xe6ff00,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  public static readonly checkpointActiveCyan = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  public static readonly checkpointActiveFrame = new THREE.MeshStandardMaterial({
    color: 0x003344,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.4,
    roughness: 0.2
  });

  public static readonly goalRing = new THREE.MeshBasicMaterial({
    color: 0x00f0ff
  });

  public static readonly goalLockedRing = new THREE.MeshBasicMaterial({
    color: 0x55121d
  });

  public static readonly portalVortexMat = new THREE.MeshBasicMaterial({
    color: 0x38f8ff,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  public static readonly portalBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x00e8ff,
    transparent: true,
    opacity: 0.20,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  public static readonly portalLockBarrierMat = new THREE.MeshBasicMaterial({
    color: 0xff1e40,
    transparent: true,
    opacity: 0.52,
    wireframe: true
  });

  public static readonly crumblingPlatform = new THREE.MeshStandardMaterial({
    color: 0x2e2226,
    emissive: 0xff4422,
    emissiveIntensity: 0.55,
    roughness: 0.75
  });

  public static readonly crumbWarning = new THREE.MeshStandardMaterial({
    color: 0x5c1418,
    emissive: 0xff2810,
    emissiveIntensity: 1.85,
    roughness: 0.45
  });

  public static readonly laserPreWarn = new THREE.MeshBasicMaterial({
    color: 0x7d0409,
    transparent: true,
    opacity: 0.40
  });

  public static readonly windTunnelCyan = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  public static readonly healthPickupGreen = new THREE.MeshBasicMaterial({
    color: 0x22ff9a,
    transparent: true,
    opacity: 0.92
  });

  public static readonly ammoPickupAmber = new THREE.MeshBasicMaterial({
    color: 0xffb822,
    transparent: true,
    opacity: 0.94
  });

  // Katana Materials (Physical Damascus Folded Steel + Clearcoat + Edge Iridescence)
  private static readonly katanaPbr = ProceduralTextures.createKatanaBladeTextures();
  public static readonly katanaBlade = new THREE.MeshPhysicalMaterial({
    map: Materials.katanaPbr.diffuse,
    roughnessMap: Materials.katanaPbr.roughness,
    normalMap: Materials.katanaPbr.normal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    metalness: 0.96,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.10,
    iridescence: 0.44,
    iridescenceIOR: 1.42,
    envMapIntensity: 2.35
  });

  public static readonly tsukaWrap = new THREE.MeshPhysicalMaterial({
    map: ProceduralTextures.createTsukaWrapTexture(),
    roughness: 0.82,
    metalness: 0.15,
    sheen: 0.62,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0x28323e)
  });

  // Realistic Armor PBR + Cyber-Legion Materials (Soldiers, Drones, Boss & Hero)
  private static readonly armorPbr = ProceduralTextures.createCyberArmorTextures();
  public static readonly enforcerDarkArmor = new THREE.MeshPhysicalMaterial({
    color: 0xd4e2f0,
    map: Materials.armorPbr.diffuse,
    roughnessMap: Materials.armorPbr.roughness,
    normalMap: Materials.armorPbr.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    emissive: 0x182838,
    emissiveIntensity: 0.52,
    roughness: 0.42,
    metalness: 0.48,
    clearcoat: 0.32,
    clearcoatRoughness: 0.26,
    ior: 1.5,
    envMapIntensity: 1.6
  });

  public static readonly ribbedCableMetal = new THREE.MeshPhysicalMaterial({
    color: 0x627385,
    roughnessMap: Materials.armorPbr.roughness,
    normalMap: Materials.armorPbr.normal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    emissive: 0x101824,
    emissiveIntensity: 0.42,
    roughness: 0.36,
    metalness: 0.58,
    clearcoat: 0.25,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.45
  });

  public static readonly tatteredMantle = new THREE.MeshPhysicalMaterial({
    color: 0x768594,
    emissive: 0x141b24,
    emissiveIntensity: 0.38,
    roughness: 0.84,
    metalness: 0.08,
    sheen: 0.78,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color(0x9fb0c2),
    side: THREE.DoubleSide
  });

  public static readonly enforcerRedArmor = new THREE.MeshPhysicalMaterial({
    color: 0xc8322c,
    map: Materials.armorPbr.diffuse,
    normalMap: Materials.armorPbr.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    emissive: 0x480c08,
    emissiveIntensity: 0.68,
    roughness: 0.42,
    metalness: 0.46,
    clearcoat: 0.35,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.4
  });

  public static readonly enforcerYellowAccent = new THREE.MeshStandardMaterial({
    color: 0xf0b820,
    emissive: 0x3b2800,
    emissiveIntensity: 0.45,
    roughness: 0.44,
    metalness: 0.35
  });

  public static readonly enforcerVisorGlow = new THREE.MeshBasicMaterial({
    color: 0xff8028
  });

  public static readonly enforcerCrimsonTrim = new THREE.MeshBasicMaterial({
    color: 0xff4022
  });

  public static readonly bossFurnaceCore = new THREE.MeshBasicMaterial({
    color: 0xff621a
  });

  public static readonly bossMoltenHeart = new THREE.MeshBasicMaterial({
    color: 0xffb242
  });

  public static readonly unblockableShockMat = new THREE.MeshBasicMaterial({
    color: 0xff1638,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide
  });

  public static readonly unblockableFloorAuraMat = new THREE.MeshBasicMaterial({
    color: 0xff1838,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // Ghostrunner Poster Hero Materials (Physical Fabric Sheen + Gold Mask + Chrome Arm)
  public static readonly heroJacketMat = new THREE.MeshPhysicalMaterial({
    color: 0x3a4350,
    map: Materials.armorPbr.diffuse,
    normalMap: Materials.armorPbr.normal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    emissive: 0x101822,
    emissiveIntensity: 0.44,
    roughness: 0.62,
    metalness: 0.24,
    sheen: 0.82,
    sheenRoughness: 0.46,
    sheenColor: new THREE.Color(0x6e85a0)
  });

  public static readonly hoodCrimsonLining = new THREE.MeshPhysicalMaterial({
    color: 0xb41e2e,
    emissive: 0x3a060d,
    emissiveIntensity: 0.55,
    roughness: 0.72,
    metalness: 0.10,
    sheen: 0.85,
    sheenRoughness: 0.44,
    sheenColor: new THREE.Color(0xff5268),
    side: THREE.DoubleSide
  });

  public static readonly heroScarfMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c3440,
    map: Materials.armorPbr.diffuse,
    normalMap: Materials.armorPbr.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    emissive: 0x101822,
    emissiveIntensity: 0.36,
    roughness: 0.72,
    metalness: 0.14,
    sheen: 0.88,
    sheenRoughness: 0.44,
    sheenColor: new THREE.Color(0x6e85a0),
    side: THREE.DoubleSide
  });

  public static readonly heroHarnessGold = new THREE.MeshStandardMaterial({
    color: 0xe6a822,
    emissive: 0x3a2604,
    emissiveIntensity: 0.48,
    roughness: 0.42,
    metalness: 0.45
  });

  public static readonly heroChromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0e0ee,
    emissive: 0x1c2836,
    emissiveIntensity: 0.36,
    roughness: 0.26,
    metalness: 0.80
  });

  public static readonly heroVisorGold = new THREE.MeshBasicMaterial({
    color: 0xffd84a
  });

  public static readonly heroWhiteInsignia = new THREE.MeshBasicMaterial({
    color: 0xeaf4ff
  });

  public static readonly enemyBoltMat = new THREE.MeshBasicMaterial({
    color: 0xff4098
  });

  public static readonly boltCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff
  });

  public static readonly playerBoltMat = new THREE.MeshBasicMaterial({
    color: 0x00f8ff
  });

  // Volumetric Cyan Light Shaft
  public static readonly lightShaftCyan = new THREE.MeshBasicMaterial({
    color: 0x38d8ff,
    transparent: true,
    opacity: 0.075,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  public static readonly ghostRunnerCyan = Materials.createGhostMaterial(0x00f0ff);
  public static readonly ghostRunnerGold = Materials.createGhostMaterial(0xe6ff00);

  private static readonly levelThemeCache: Record<string, LevelMaterialTheme> = {};

  public static mapVisualThemeId(levelId: string): 'L1' | 'L2' | 'L3' | 'L4' | 'L5' {
    if (levelId === 'MP1') return 'L3';
    if (levelId === 'MP2') return 'L4';
    if (levelId === 'MP3') return 'L5';
    if (levelId === 'L2' || levelId === 'L3' || levelId === 'L4' || levelId === 'L5') {
      return levelId;
    }
    return 'L1';
  }

  public static getLevelTheme(levelId: string): LevelMaterialTheme {
    const key = Materials.mapVisualThemeId(levelId);
    if (Materials.levelThemeCache[key]) {
      return Materials.levelThemeCache[key];
    }

    const specs = {
      L1: {
        // Damp Emerald Under-Slums Alley
        sky: { seed: 101901, baseHex: '#15241e', bandHex: '#1f362c', primaryGlow: '#44ffa0', secondaryGlow: '#ff6c2c', bandGlow: '#28c474', mode: 'slums' as const },
        floor: { baseHex: '#202e29', plateHex: '#283932', seamHex: '#0d1612', glowHex: '#22c468', mode: 'slums' as const },
        wall: { baseHex: '#24352e', ribHex: '#2f453c', seamHex: '#0f1814', glowPrimary: '#3cf296', glowSecondary: '#ff7028', mode: 'slums' as const },
        beaconColor: 0x2cff92,
        holoColor: 0x2cff92,
        floorRoughness: 0.72,
        floorMetalness: 0.34,
        floorEnv: 1.45
      },
      L2: {
        // Enclosed Dome Reactor Maintenance Vault
        sky: { seed: 202602, baseHex: '#0a1c28', bandHex: '#142e40', primaryGlow: '#6ce8ff', secondaryGlow: '#ffaa38', bandGlow: '#2ec8f0', mode: 'data' as const },
        floor: { baseHex: '#212d38', plateHex: '#2a3846', seamHex: '#0d141c', glowHex: '#4cd8ff', mode: 'diamond' as const },
        wall: { baseHex: '#1c2c3a', ribHex: '#273c4e', seamHex: '#0c151f', glowPrimary: '#62e0ff', glowSecondary: '#ff9c2a', mode: 'server' as const },
        beaconColor: 0x48e0ff,
        holoColor: 0x48e0ff,
        floorRoughness: 0.52,
        floorMetalness: 0.46,
        floorEnv: 1.6
      },
      L3: {
        // Rain-Soaked Violet-Cyan Cyberpunk Street Canyon
        sky: { seed: 303903, baseHex: '#100c26', bandHex: '#1d1642', primaryGlow: '#c252ff', secondaryGlow: '#ff34a8', bandGlow: '#00ecff', mode: 'citadel' as const },
        floor: { baseHex: '#18162c', plateHex: '#221f3c', seamHex: '#0a0916', glowHex: '#a448ff', mode: 'hex' as const },
        wall: { baseHex: '#1d1938', ribHex: '#2b2450', seamHex: '#0b0819', glowPrimary: '#ff44b2', glowSecondary: '#00ecff', mode: 'citadel' as const },
        beaconColor: 0xc24eff,
        holoColor: 0xff40b8,
        floorRoughness: 0.54,
        floorMetalness: 0.48,
        floorEnv: 1.65
      },
      L4: {
        // Solar Ash Canyon & Suspension Mag-Rail Viaduct (ZERO buildings!)
        sky: { seed: 404114, baseHex: '#33241d', bandHex: '#473025', primaryGlow: '#ff9838', secondaryGlow: '#48e6ff', bandGlow: '#d96e2a', mode: 'canyon' as const },
        floor: { baseHex: '#242930', plateHex: '#30363f', seamHex: '#101418', glowHex: '#ff9030', mode: 'canyon' as const },
        wall: { baseHex: '#382a24', ribHex: '#4b362c', seamHex: '#16100d', glowPrimary: '#ff9030', glowSecondary: '#44dcff', mode: 'canyon' as const },
        beaconColor: 0xff9a34,
        holoColor: 0xff8a2c,
        floorRoughness: 0.62,
        floorMetalness: 0.52,
        floorEnv: 1.6
      },
      L5: {
        // Hel's Crucible: Cybervoid Crimson Sunset Mirror Shrine
        sky: { seed: 404904, baseHex: '#220b0e', bandHex: '#3b1418', primaryGlow: '#ff9648', secondaryGlow: '#ff4a34', bandGlow: '#ff7038', mode: 'forge' as const },
        floor: { baseHex: '#0a1420', plateHex: '#122030', seamHex: '#05080f', glowHex: '#ff8a42', mode: 'shrine' as const },
        wall: { baseHex: '#18141c', ribHex: '#241c28', seamHex: '#09070c', glowPrimary: '#ff783a', glowSecondary: '#ff4838', mode: 'shrine' as const },
        beaconColor: 0xffaa44,
        holoColor: 0xff6e38,
        floorRoughness: 0.22,
        floorMetalness: 0.68,
        floorEnv: 2.1
      }
    }[key];

    const skyTex = ProceduralTextures.createThemedSkyscraperTextures(specs.sky);
    const flTex = ProceduralTextures.createThemedFloorTextures(specs.floor);
    const wlTex = ProceduralTextures.createThemedWallTextures(specs.wall);

    const floorMat = new THREE.MeshPhysicalMaterial({
      map: flTex.diffuse,
      roughnessMap: flTex.roughness,
      normalMap: flTex.normal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      emissive: 0xffffff,
      emissiveMap: flTex.emissive,
      emissiveIntensity: 0.82,
      roughness: specs.floorRoughness,
      metalness: specs.floorMetalness,
      clearcoat: key === 'L1' || key === 'L3' || key === 'L5' ? 0.78 : key === 'L2' ? 0.25 : 0.12,
      clearcoatRoughness: key === 'L5' ? 0.05 : 0.09,
      ior: 1.48,
      specularIntensity: 1.0,
      envMapIntensity: specs.floorEnv
    });
    if (key === 'L1' || key === 'L3' || key === 'L5') {
      PbrShaders.applyWetFloorRealism(floorMat, key === 'L5' ? 0.14 : 0.28);
    }

    const theme: LevelMaterialTheme = {
      floor: floorMat,
      wall: new THREE.MeshPhysicalMaterial({
        map: wlTex.diffuse,
        roughnessMap: wlTex.roughness,
        normalMap: wlTex.normal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        emissive: 0xffffff,
        emissiveMap: wlTex.emissive,
        emissiveIntensity: 0.92,
        roughness: 0.62,
        metalness: 0.56,
        clearcoat: key === 'L4' ? 0.06 : 0.2,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1.25
      }),
      skyscraper: new THREE.MeshStandardMaterial({
        map: skyTex.diffuse,
        emissive: 0xffffff,
        emissiveMap: skyTex.emissive,
        emissiveIntensity: key === 'L4' ? 0.55 : 1.18,
        roughness: key === 'L4' ? 0.86 : 0.52,
        metalness: key === 'L4' ? 0.14 : 0.44
      }),
      beaconColor: specs.beaconColor,
      holoColor: specs.holoColor
    };

    Materials.levelThemeCache[key] = theme;
    return theme;
  }

  private static ktxHookRegistered = false;
  public static ensureAssetTextureBinding(): void {
    if (Materials.ktxHookRegistered) return;
    Materials.ktxHookRegistered = true;
    AssetPipeline.onReady((pack: LoadedAssetPack) => {
      if (pack.textures.panelNormal) {
        Materials.domeCeilingSteel.normalMap = pack.textures.panelNormal;
        Materials.domeCeilingSteel.normalScale.set(1.1, 1.1);
        Materials.domeCeilingSteel.needsUpdate = true;
        Materials.canyonSuspensionSteelMat.normalMap = pack.textures.panelNormal;
        Materials.canyonSuspensionSteelMat.needsUpdate = true;
      }
      if (pack.textures.basaltNormal) {
        Materials.canyonBasaltMat.normalMap = pack.textures.basaltNormal;
        Materials.canyonBasaltMat.needsUpdate = true;
      }
      if (pack.textures.damascusRoughness) {
        Materials.katanaBlade.roughnessMap = pack.textures.damascusRoughness;
        Materials.katanaBlade.needsUpdate = true;
      }
    });
  }

  // Ghost holographic runner shader
  public static createGhostMaterial(tintHex: number = 0x00f0ff): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(tintHex) },
        uTime: { value: 0 }
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vec3 normal = normalize(vNormal);
          vec3 viewDir = normalize(vViewPosition);
          float fresnel = pow(1.0 - abs(dot(viewDir, normal)), 2.5);
          float scanline = sin(gl_FragCoord.y * 0.4 + uTime * 4.0) * 0.15 + 0.85;
          gl_FragColor = vec4(uColor, (fresnel * 0.75 + 0.15) * scanline);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
  }
}
