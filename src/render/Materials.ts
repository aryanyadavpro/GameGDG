import * as THREE from 'three';
import { ProceduralTextures } from './Textures';

export class Materials {
  // Wet Cracked Concrete / Rooftop Asphalt with Mirror Puddles
  private static readonly wetPbr = ProceduralTextures.createWetAsphaltTextures();
  public static readonly wetAsphalt = new THREE.MeshStandardMaterial({
    map: Materials.wetPbr.diffuse,
    roughnessMap: Materials.wetPbr.roughness,
    bumpMap: Materials.wetPbr.bump,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.25,
    envMapIntensity: 1.4
  });

  public static readonly steelPlatform = Materials.wetAsphalt;

  // Dharma Industrial Corrugated & Bolted Walls
  private static readonly wallPbr = ProceduralTextures.createIndustrialWallTextures();
  public static readonly steelDark = new THREE.MeshStandardMaterial({
    map: Materials.wallPbr.diffuse,
    roughnessMap: Materials.wallPbr.roughness,
    bumpMap: Materials.wallPbr.bump,
    bumpScale: 0.06,
    emissive: 0xffffff,
    emissiveMap: Materials.wallPbr.emissive,
    emissiveIntensity: 0.95,
    roughness: 0.72,
    metalness: 0.55,
    envMapIntensity: 1.0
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

  // Katana Materials
  private static readonly katanaPbr = ProceduralTextures.createKatanaBladeTextures();
  public static readonly katanaBlade = new THREE.MeshStandardMaterial({
    map: Materials.katanaPbr.diffuse,
    roughnessMap: Materials.katanaPbr.roughness,
    metalness: 0.94,
    roughness: 0.28,
    envMapIntensity: 2.2
  });

  public static readonly tsukaWrap = new THREE.MeshStandardMaterial({
    map: ProceduralTextures.createTsukaWrapTexture(),
    roughness: 0.82,
    metalness: 0.15
  });

  // Realistic Armor PBR + Cyber-Legion Materials (Soldiers, Drones, Boss & Hero)
  private static readonly armorPbr = ProceduralTextures.createCyberArmorTextures();
  public static readonly enforcerDarkArmor = new THREE.MeshStandardMaterial({
    color: 0xd4e2f0,
    map: Materials.armorPbr.diffuse,
    roughnessMap: Materials.armorPbr.roughness,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.04,
    emissive: 0x182838,
    emissiveIntensity: 0.52,
    roughness: 0.44,
    metalness: 0.44,
    envMapIntensity: 1.55
  });

  public static readonly ribbedCableMetal = new THREE.MeshStandardMaterial({
    color: 0x627385,
    roughnessMap: Materials.armorPbr.roughness,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.045,
    emissive: 0x101824,
    emissiveIntensity: 0.42,
    roughness: 0.38,
    metalness: 0.54,
    envMapIntensity: 1.4
  });

  public static readonly tatteredMantle = new THREE.MeshStandardMaterial({
    color: 0x768594,
    emissive: 0x141b24,
    emissiveIntensity: 0.38,
    roughness: 0.86,
    metalness: 0.1,
    side: THREE.DoubleSide
  });

  public static readonly enforcerRedArmor = new THREE.MeshStandardMaterial({
    color: 0xc8322c,
    map: Materials.armorPbr.diffuse,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.03,
    emissive: 0x480c08,
    emissiveIntensity: 0.68,
    roughness: 0.44,
    metalness: 0.44,
    envMapIntensity: 1.35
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

  // Ghostrunner Poster Hero Materials (Jack Silhouette: Dark Jacket, Crimson Hood Lining, Gold Mask, Chrome Arm)
  public static readonly heroJacketMat = new THREE.MeshStandardMaterial({
    color: 0x3a4350,
    map: Materials.armorPbr.diffuse,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.03,
    emissive: 0x101822,
    emissiveIntensity: 0.44,
    roughness: 0.58,
    metalness: 0.28
  });

  public static readonly hoodCrimsonLining = new THREE.MeshStandardMaterial({
    color: 0xb41e2e,
    emissive: 0x3a060d,
    emissiveIntensity: 0.55,
    roughness: 0.72,
    metalness: 0.12,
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
