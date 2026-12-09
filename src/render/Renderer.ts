import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { EventBus } from '../core/EventBus';
import { AssetPipeline } from './AssetPipeline';
import { Materials } from './Materials';
import { PbrShaders } from './PbrShaders';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

const CyberFxShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uGlitch: { value: 0 },
    uSlowmo: { value: 0 },
    uSpeedFactor: { value: 0 },
    uDitherAmp: { value: 0.012 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromatic;
    uniform float uGlitch;
    uniform float uSlowmo;
    uniform float uSpeedFactor;
    uniform float uDitherAmp;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;
      if (uGlitch > 0.01) {
        float slice = step(0.86, fract(sin(floor(uv.y * 42.0) * 91.7 + uTime * 35.0) * 43758.5));
        uv.x += (slice - 0.5) * 0.06 * uGlitch;
      }

      vec2 dir = uv - vec2(0.5);
      float dist = length(dir);
      float ca = uChromatic * dist * 0.022 + uGlitch * 0.018;

      float r = texture2D(tDiffuse, uv + dir * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dir * ca).b;
      vec3 col = vec3(r, g, b);

      // High-speed cyber wind streaks along outer viewport perimeter (>= 18 m/s)
      if (uSpeedFactor > 0.01 && dist > 0.24) {
        float ang = atan(dir.y, dir.x);
        float rays = sin(ang * 44.0 + floor(uTime * 28.0) * 1.7) * 0.5 + 0.5;
        float streak = smoothstep(0.84, 0.99, rays) * smoothstep(0.28, 0.72, dist);
        col += vec3(0.0, 0.85, 1.0) * streak * uSpeedFactor * 0.42;
      }

      // Slow-mo cyan sensory boost rim tint
      if (uSlowmo > 0.01) {
        float rim = smoothstep(0.32, 0.85, dist) * uSlowmo;
        col = mix(col, vec3(0.05, 0.72, 0.95) * (col.g + 0.25), rim * 0.42);
      }

      // Death red flash
      if (uGlitch > 0.01) {
        col = mix(col, vec3(1.0, 0.12, 0.35), uGlitch * 0.38);
      }

      // Filmic subtle S-curve lift + gradient anti-banding grain
      float grain = fract(sin(dot(uv + vec2(uTime * 0.07, uTime * 0.11), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += grain * uDitherAmp;

      // Subtle clean vignette (never darkens edges or obscures enemies)
      float vig = smoothstep(1.06, 0.38, dist);
      col *= mix(0.89, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class GameRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;

  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private attachedCamera: THREE.Camera | null = null;
  private renderPass: RenderPass | null = null;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fxPass: ShaderPass | null = null;
  private skyMat!: THREE.ShaderMaterial;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private readonly sunOffset = new THREE.Vector3(24, 52, 28);
  private readonly envMapCache: Record<string, THREE.Texture> = {};
  private rainRippleWeight = 1.0;

  private chromaticAmount = 0;
  private glitchAmount = 0;
  private slowmoTarget = 0;
  private slowmoAmount = 0;
  private speedTarget = 0;
  private speedAmount = 0;
  private elapsed = 0;

  public bloomEnabled = true;
  public graphicsQuality: GraphicsQuality = 'ultra';

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x071f32);
    this.scene.fog = new THREE.FogExp2(0x082236, 0.0044);

    this.renderer = new THREE.WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: true
    });

    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.setupSkyDome();
    this.scene.environment = this.getOrBuildLevelEnvMap('L1');
    this.scene.environmentIntensity = 1.55;
    this.setupLights();
    this.setupResize();
    this.setupEvents();

    Materials.ensureAssetTextureBinding();
    void AssetPipeline.preload(this.renderer);
  }

  public attachCamera(camera: THREE.Camera): void {
    this.attachedCamera = camera;
    this.scene.add(camera);
    this.initPostProcessing(camera);
  }

  private getTargetSamples(): number {
    if (!this.renderer.capabilities.isWebGL2) return 0;
    const maxSamples = this.renderer.capabilities.maxSamples || 0;
    const wanted = this.graphicsQuality === 'ultra' ? 4 : this.graphicsQuality === 'high' ? 2 : 0;
    return Math.min(wanted, maxSamples);
  }

  private createComposerTarget(): THREE.WebGLRenderTarget {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const samples = this.getTargetSamples();
    return new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples
    });
  }

  private initPostProcessing(camera: THREE.Camera): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.gtaoPass) {
      this.gtaoPass.dispose();
      this.gtaoPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
    }
    if (this.composerTarget) {
      this.composerTarget.dispose();
    }

    this.composerTarget = this.createComposerTarget();
    this.composer = new EffectComposer(this.renderer, this.composerTarget);

    this.renderPass = new RenderPass(this.scene, camera);
    this.composer.addPass(this.renderPass);

    // Real-time Ground-Truth Ambient Occlusion (Ultra quality only for subtle crevice contact shadows)
    this.gtaoPass = new GTAOPass(
      this.scene,
      camera,
      Math.max(1, Math.floor(w * 0.5)),
      Math.max(1, Math.floor(h * 0.5))
    );
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.52;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.65,
      distanceExponent: 1.8,
      thickness: 0.9,
      distanceFallOff: 1.0,
      scale: 1.0,
      samples: 8
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      rings: 2,
      samples: 8
    });
    this.gtaoPass.enabled = this.graphicsQuality === 'ultra';
    this.composer.addPass(this.gtaoPass);

    // Clean selective HDR neon bloom (high threshold keeps concrete, enemies & UI razor sharp)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
      this.graphicsQuality === 'ultra' ? 0.30 : 0.24,
      0.24,
      0.88
    );
    this.composer.addPass(this.bloomPass);

    this.fxPass = new ShaderPass(CyberFxShader);
    this.composer.addPass(this.fxPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    if (this.graphicsQuality === quality && this.composer) return;
    this.graphicsQuality = quality;
    const rawDpr = window.devicePixelRatio || 1;
    const dpr =
      quality === 'ultra'
        ? Math.min(rawDpr, 2.0)
        : quality === 'high'
          ? Math.min(rawDpr, 1.5)
          : quality === 'medium'
            ? 1.25
            : 1.0;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    const shadowsOn = quality === 'ultra' || quality === 'high';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.keyLight.castShadow = shadowsOn;
    const shadowRes = quality === 'ultra' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== shadowRes) {
      this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    if (this.bloomPass) {
      this.bloomPass.strength = quality === 'ultra' ? 0.30 : quality === 'high' ? 0.25 : 0.18;
    }
    if (this.gtaoPass) {
      this.gtaoPass.enabled = quality === 'ultra';
    }
    if (this.fxPass) {
      this.fxPass.uniforms.uDitherAmp.value = quality === 'low' ? 0.0 : 0.012;
    }
    if (this.attachedCamera) {
      this.initPostProcessing(this.attachedCamera);
    }
  }

  private setupSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(520, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uAbyss: { value: new THREE.Color(0x03080e) },
        uMist: { value: new THREE.Color(0x092a3f) },
        uMid: { value: new THREE.Color(0x051625) },
        uZenith: { value: new THREE.Color(0x02060c) },
        uHorizonBounce: { value: new THREE.Color(0x0a2e42) },
        uSunDir: { value: new THREE.Vector3(0.3, 0.55, -0.75).normalize() },
        uSunColor: { value: new THREE.Color(0x66e8ff) },
        uTime: { value: 0 }
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uAbyss;
        uniform vec3 uMist;
        uniform vec3 uMid;
        uniform vec3 uZenith;
        uniform vec3 uHorizonBounce;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, -1.0, 1.0);
          vec3 col = mix(uAbyss, uMist, smoothstep(-0.35, 0.05, h));
          col = mix(col, uMid, smoothstep(0.05, 0.35, h));
          col = mix(col, uZenith, smoothstep(0.35, 0.85, h));

          float horizonBand = exp(-abs(h - 0.02) * 14.0);
          col += uHorizonBounce * horizonBand;

          // Upper atmospheric cloud/smog strata above horizon
          if (h > -0.05) {
            vec2 skyUv = d.xz / (max(0.18, h + 0.25)) * 1.45 + vec2(uTime * 0.006, -uTime * 0.004);
            float n = vnoise(skyUv) * 0.65 + vnoise(skyUv * 2.3 + 4.1) * 0.35;
            float cloudMask = smoothstep(0.45, 0.85, n) * smoothstep(-0.02, 0.35, h) * (1.0 - smoothstep(0.55, 0.95, h));
            col = mix(col, mix(uMist, uSunColor, 0.22), cloudMask * 0.42);
          }

          // Directional Atmospheric Sun/Moon Scattering Corona
          float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(sunCos, 14.0) * 0.34 + pow(sunCos, 160.0) * 0.85);

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(sky);
  }

  public setAtmospherePreset(rawLevelId: string): void {
    const levelId = Materials.mapVisualThemeId(rawLevelId);
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (levelId === 'L2') {
      // Enclosed Dome Reactor Steel-Cyan Vault
      this.scene.background = new THREE.Color(0x071a29);
      if (fog) { fog.color.setHex(0x091e2f); fog.density = 0.0048; }
      this.skyMat.uniforms.uAbyss.value.setHex(0x03080e);
      this.skyMat.uniforms.uMist.value.setHex(0x0f3247);
      this.skyMat.uniforms.uMid.value.setHex(0x071a2a);
      this.skyMat.uniforms.uZenith.value.setHex(0x030a12);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x164a66);
      this.skyMat.uniforms.uSunDir.value.set(0.25, 0.85, -0.45).normalize();
      this.skyMat.uniforms.uSunColor.value.setHex(0x7ae8ff);
      this.hemiLight.color.setHex(0x88eeff);
      this.hemiLight.groundColor.setHex(0x223446);
      this.keyLight.color.setHex(0xe8f9ff);
      this.keyLight.intensity = 2.95;
      this.sunOffset.set(16, 56, 22);
      this.scene.environmentIntensity = 1.65;
    } else if (levelId === 'L3') {
      // Rain-Soaked Violet-Magenta Cyberpunk Street Canyon
      this.scene.background = new THREE.Color(0x110c2b);
      if (fog) { fog.color.setHex(0x171038); fog.density = 0.0048; }
      this.skyMat.uniforms.uAbyss.value.setHex(0x060414);
      this.skyMat.uniforms.uMist.value.setHex(0x2b144a);
      this.skyMat.uniforms.uMid.value.setHex(0x140d34);
      this.skyMat.uniforms.uZenith.value.setHex(0x08061a);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x581c7a);
      this.skyMat.uniforms.uSunDir.value.set(-0.4, 0.35, -0.84).normalize();
      this.skyMat.uniforms.uSunColor.value.setHex(0xff52c8);
      this.hemiLight.color.setHex(0x94ecff);
      this.hemiLight.groundColor.setHex(0x3a1e4c);
      this.keyLight.color.setHex(0xf2e4ff);
      this.keyLight.intensity = 2.85;
      this.sunOffset.set(-22, 48, 24);
      this.scene.environmentIntensity = 1.6;
    } else if (levelId === 'L4') {
      // NEW Level 4: Solar Ash Basalt Canyon (Warm Golden-Amber Dusk Over Volcanic Gorge — ZERO buildings!)
      this.scene.background = new THREE.Color(0x2a160c);
      if (fog) { fog.color.setHex(0x381e11); fog.density = 0.0040; }
      this.skyMat.uniforms.uAbyss.value.setHex(0x180a06);
      this.skyMat.uniforms.uMist.value.setHex(0xb85828);
      this.skyMat.uniforms.uMid.value.setHex(0x522618);
      this.skyMat.uniforms.uZenith.value.setHex(0x141a2b);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0xff8e36);
      this.skyMat.uniforms.uSunDir.value.set(0.18, 0.22, -0.95).normalize();
      this.skyMat.uniforms.uSunColor.value.setHex(0xffb454);
      this.hemiLight.color.setHex(0xffcba0);
      this.hemiLight.groundColor.setHex(0x332018);
      this.keyLight.color.setHex(0xffdfa8);
      this.keyLight.intensity = 3.25;
      this.sunOffset.set(28, 38, -26);
      this.scene.environmentIntensity = 1.6;
    } else if (levelId === 'L5') {
      // Hel's Crucible Boss Arena: Crimson-Coral Sunset Mirror Shrine
      this.scene.background = new THREE.Color(0x7c2e28);
      if (fog) { fog.color.setHex(0x8a362c); fog.density = 0.0038; }
      this.skyMat.uniforms.uAbyss.value.setHex(0x3d1418);
      this.skyMat.uniforms.uMist.value.setHex(0xf2764e);
      this.skyMat.uniforms.uMid.value.setHex(0xc44236);
      this.skyMat.uniforms.uZenith.value.setHex(0x5e1824);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0xffa458);
      this.skyMat.uniforms.uSunDir.value.set(0.0, 0.16, -0.98).normalize();
      this.skyMat.uniforms.uSunColor.value.setHex(0xffbe68);
      this.hemiLight.color.setHex(0xffbfa0);
      this.hemiLight.groundColor.setHex(0x22283c);
      this.keyLight.color.setHex(0xffe0c4);
      this.keyLight.intensity = 3.15;
      this.sunOffset.set(20, 44, -22);
      this.scene.environmentIntensity = 1.85;
    } else {
      // L1: Damp Emerald Under-Slums Alley Mist
      this.scene.background = new THREE.Color(0x0c211a);
      if (fog) { fog.color.setHex(0x112b21); fog.density = 0.0054; }
      this.skyMat.uniforms.uAbyss.value.setHex(0x050e0a);
      this.skyMat.uniforms.uMist.value.setHex(0x163d2d);
      this.skyMat.uniforms.uMid.value.setHex(0x0a2219);
      this.skyMat.uniforms.uZenith.value.setHex(0x05110d);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x225a42);
      this.skyMat.uniforms.uSunDir.value.set(-0.32, 0.45, -0.83).normalize();
      this.skyMat.uniforms.uSunColor.value.setHex(0x58ffb0);
      this.hemiLight.color.setHex(0x78ffc4);
      this.hemiLight.groundColor.setHex(0x2a3628);
      this.keyLight.color.setHex(0xffebd4);
      this.keyLight.intensity = 2.85;
      this.sunOffset.set(-20, 50, 26);
      this.scene.environmentIntensity = 1.45;
    }

    this.scene.environment = this.getOrBuildLevelEnvMap(levelId);
    this.rainRippleWeight = levelId === 'L1' || levelId === 'L3' ? 1.0 : levelId === 'L5' ? 0.35 : 0.0;
  }

  public setSpeedFactor(speed: number): void {
    this.speedTarget = Math.max(0, Math.min(1, (speed - 17.5) / 18.0));
  }

  private getOrBuildLevelEnvMap(levelId: string): THREE.Texture {
    const key =
      levelId === 'L2' || levelId === 'L3' || levelId === 'L4' || levelId === 'L5'
        ? levelId
        : 'L1';
    if (this.envMapCache[key]) {
      return this.envMapCache[key];
    }

    const palettes: Record<string, { bg: number; a: number; b: number; c: number; top: number }> = {
      L1: { bg: 0x0b1f18, a: 0x2cff92, b: 0xff6e28, c: 0x3cf0a0, top: 0x204d3a },
      L2: { bg: 0x081a28, a: 0x5ce0ff, b: 0xffa628, c: 0x2cb4e8, top: 0x183c54 },
      L3: { bg: 0x120b2c, a: 0x00ecff, b: 0xff34a8, c: 0x9c40ff, top: 0x2e1e5a },
      L4: { bg: 0x2b170e, a: 0xff9a38, b: 0x48e0ff, c: 0xe66828, top: 0x482a1a },
      L5: { bg: 0x4a1a1c, a: 0xffaa58, b: 0xff3c30, c: 0xffcf78, top: 0x843028 }
    };
    const p = palettes[key];

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(p.bg);

    const panelGeo = new THREE.PlaneGeometry(10, 10);
    const matA = new THREE.MeshBasicMaterial({ color: p.a, side: THREE.DoubleSide });
    const matB = new THREE.MeshBasicMaterial({ color: p.b, side: THREE.DoubleSide });
    const matC = new THREE.MeshBasicMaterial({ color: p.c, side: THREE.DoubleSide });
    const matTop = new THREE.MeshBasicMaterial({ color: p.top, side: THREE.DoubleSide });

    const stripA = new THREE.Mesh(panelGeo, matA);
    stripA.position.set(-14, 4, -8);
    stripA.lookAt(0, 0, 0);
    envScene.add(stripA);

    const stripB = new THREE.Mesh(panelGeo, matB);
    stripB.position.set(14, 6, -10);
    stripB.lookAt(0, 0, 0);
    envScene.add(stripB);

    const stripC = new THREE.Mesh(panelGeo, matC);
    stripC.position.set(0, 3, 14);
    stripC.lookAt(0, 0, 0);
    envScene.add(stripC);

    const overheadSky = new THREE.Mesh(panelGeo, matTop);
    overheadSky.scale.set(2.5, 2.5, 1);
    overheadSky.position.set(0, 18, 0);
    overheadSky.rotation.x = Math.PI * 0.5;
    envScene.add(overheadSky);

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.envMapCache[key] = envRT.texture;

    panelGeo.dispose();
    matA.dispose();
    matB.dispose();
    matC.dispose();
    matTop.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  private setupLights(): void {
    // Max 2 real-time lights (Rule 01): Bright clear skylight + single shadow-casting directional sun/rim key
    this.hemiLight = new THREE.HemisphereLight(0x74ecff, 0x263c52, 1.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xeafcff, 3.0);
    this.keyLight.position.set(24, 52, 28);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -28;
    this.keyLight.shadow.camera.right = 28;
    this.keyLight.shadow.camera.top = 28;
    this.keyLight.shadow.camera.bottom = -28;
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 150;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
  }

  private setupEvents(): void {
    EventBus.on('DashStarted', () => {
      this.chromaticAmount = 1.0;
    });
    EventBus.on('PlayerDied', () => {
      this.glitchAmount = 1.0;
    });
    EventBus.on('PlayerDamaged', () => {
      this.glitchAmount = Math.max(this.glitchAmount, 0.65);
    });
    EventBus.on('SlowmoToggled', (p) => {
      this.slowmoTarget = p.active ? 1.0 : 0.0;
    });
  }

  public handleViewportResize(w: number, h: number): void {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    this.renderer.setSize(safeW, safeH);
    if (this.composer) {
      this.composer.setSize(safeW, safeH);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.floor(safeW * 0.5)), Math.max(1, Math.floor(safeH * 0.5)));
    }
    if (this.gtaoPass) {
      this.gtaoPass.setSize(Math.max(1, Math.floor(safeW * 0.5)), Math.max(1, Math.floor(safeH * 0.5)));
    }
  }

  private setupResize(): void {
    window.addEventListener('resize', () => {
      this.handleViewportResize(window.innerWidth, window.innerHeight);
    });
  }

  public render(camera: THREE.Camera, frameDt: number = 0.016): void {
    this.elapsed += frameDt;
    const decay = Math.exp(-8.0 * frameDt);
    this.chromaticAmount *= decay;
    this.glitchAmount *= Math.exp(-5.5 * frameDt);
    this.slowmoAmount += (this.slowmoTarget - this.slowmoAmount) * (1 - Math.exp(-12.0 * frameDt));
    this.speedAmount += (this.speedTarget - this.speedAmount) * (1 - Math.exp(-10.0 * frameDt));

    if (this.skyMat) {
      this.skyMat.uniforms.uTime.value = this.elapsed;
    }

    // Track single shadow-casting light cleanly around quantized camera position (zero shimmer & zero allocs)
    if (this.keyLight.castShadow) {
      const sx = Math.round(camera.position.x);
      const sy = Math.round(camera.position.y);
      const sz = Math.round(camera.position.z);
      this.keyLight.target.position.set(sx, sy, sz);
      this.keyLight.position.set(sx + this.sunOffset.x, sy + this.sunOffset.y, sz + this.sunOffset.z);
      this.keyLight.target.updateMatrixWorld();
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }
    if (this.gtaoPass) {
      this.gtaoPass.camera = camera;
      this.gtaoPass.enabled = this.graphicsQuality === 'ultra';
    }
    PbrShaders.setRainState(this.elapsed, this.rainRippleWeight);

    if (this.fxPass) {
      this.fxPass.uniforms.uTime.value = this.elapsed;
      this.fxPass.uniforms.uChromatic.value = this.chromaticAmount;
      this.fxPass.uniforms.uGlitch.value = this.glitchAmount;
      this.fxPass.uniforms.uSlowmo.value = this.slowmoAmount;
      this.fxPass.uniforms.uSpeedFactor.value = this.speedAmount;
    }

    if (this.composer) {
      if (this.renderPass) {
        this.renderPass.camera = camera;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  public get domElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }
}
