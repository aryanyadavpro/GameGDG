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

  // Gameplay Terrain Materials (Rule 04)
  public static readonly laserMagenta = new THREE.MeshBasicMaterial({
    color: 0xff3090,
    transparent: true,
    opacity: 0.9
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
    color: 0xff2848
  });

  public static readonly crumblingPlatform = new THREE.MeshStandardMaterial({
    color: 0x2e2226,
    emissive: 0xff4422,
    emissiveIntensity: 0.55,
    roughness: 0.75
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

  // Realistic Armor PBR + Cyber-Legion Materials (Soldiers, Drones & Hel-Warden Boss)
  private static readonly armorPbr = ProceduralTextures.createCyberArmorTextures();
  public static readonly enforcerDarkArmor = new THREE.MeshStandardMaterial({
    color: 0x9aa9b8,
    map: Materials.armorPbr.diffuse,
    roughnessMap: Materials.armorPbr.roughness,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.035,
    roughness: 0.56,
    metalness: 0.80,
    envMapIntensity: 1.5
  });

  public static readonly ribbedCableMetal = new THREE.MeshStandardMaterial({
    color: 0x2a313a,
    roughnessMap: Materials.armorPbr.roughness,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.04,
    roughness: 0.42,
    metalness: 0.84,
    envMapIntensity: 1.35
  });

  public static readonly tatteredMantle = new THREE.MeshStandardMaterial({
    color: 0x454f59,
    roughness: 0.92,
    metalness: 0.08,
    side: THREE.DoubleSide
  });

  public static readonly enforcerRedArmor = new THREE.MeshStandardMaterial({
    color: 0x8f2222,
    map: Materials.armorPbr.diffuse,
    bumpMap: Materials.armorPbr.bump,
    bumpScale: 0.025,
    emissive: 0x2c0604,
    emissiveIntensity: 0.55,
    roughness: 0.48,
    metalness: 0.58,
    envMapIntensity: 1.25
  });

  public static readonly enforcerYellowAccent = new THREE.MeshStandardMaterial({
    color: 0xcfa018,
    roughness: 0.46,
    metalness: 0.42
  });

  public static readonly enforcerVisorGlow = new THREE.MeshBasicMaterial({
    color: 0xff6a1a
  });

  public static readonly enforcerCrimsonTrim = new THREE.MeshBasicMaterial({
    color: 0xff3b18
  });

  public static readonly bossFurnaceCore = new THREE.MeshBasicMaterial({
    color: 0xff5a16
  });

  public static readonly bossMoltenHeart = new THREE.MeshBasicMaterial({
    color: 0xff9c38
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
