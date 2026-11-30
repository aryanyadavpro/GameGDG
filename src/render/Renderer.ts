import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { EventBus } from '../core/EventBus';

const CyberFxShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0 },
    uGlitch: { value: 0 },
    uSlowmo: { value: 0 },
    uSpeedFactor: { value: 0 }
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

      // Subtle clean vignette (never darkens edges or obscures enemies)
      float vig = smoothstep(1.05, 0.38, dist);
      col *= mix(0.88, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class GameRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private fxPass: ShaderPass | null = null;
  private skyMat!: THREE.ShaderMaterial;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;

  private chromaticAmount = 0;
  private glitchAmount = 0;
  private slowmoTarget = 0;
  private slowmoAmount = 0;
  private speedTarget = 0;
  private speedAmount = 0;
  private elapsed = 0;

  public bloomEnabled = true;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x071f32);
    this.scene.fog = new THREE.FogExp2(0x082236, 0.0044);

    this.renderer = new THREE.WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: false
    });

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;

    this.setupSkyDome();
    this.setupNeonEnvMap();
    this.setupLights();
    this.setupResize();
    this.setupEvents();
  }

  public attachCamera(camera: THREE.Camera): void {
    this.scene.add(camera);
    this.initPostProcessing(camera);
  }

  private initPostProcessing(camera: THREE.Camera): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);

    this.renderPass = new RenderPass(this.scene, camera);
    this.composer.addPass(this.renderPass);

    // Clean selective neon bloom (high threshold so concrete, enemies & HUD stay razor sharp)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
      0.26, // subtle bloom strength
      0.20, // tight radius
      0.90  // threshold: only hot emissives bloom
    );
    this.composer.addPass(this.bloomPass);

    this.fxPass = new ShaderPass(CyberFxShader);
    this.composer.addPass(this.fxPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  private setupSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uAbyss: { value: new THREE.Color(0x03080e) },
        uMist: { value: new THREE.Color(0x092a3f) },
        uMid: { value: new THREE.Color(0x051625) },
        uZenith: { value: new THREE.Color(0x02060c) },
        uHorizonBounce: { value: new THREE.Color(0x0a2e42) }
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
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, -1.0, 1.0);
          vec3 col = mix(uAbyss, uMist, smoothstep(-0.35, 0.05, h));
          col = mix(col, uMid, smoothstep(0.05, 0.35, h));
          col = mix(col, uZenith, smoothstep(0.35, 0.85, h));

          float horizonBand = exp(-abs(h - 0.02) * 14.0);
          col += uHorizonBounce * horizonBand;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(sky);
  }

  public setAtmospherePreset(levelId: string): void {
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (levelId === 'L2') {
      this.scene.background = new THREE.Color(0x062436);
      if (fog) { fog.color.setHex(0x072638); fog.density = 0.0042; }
      this.skyMat.uniforms.uMist.value.setHex(0x0a3245);
      this.skyMat.uniforms.uMid.value.setHex(0x051b2c);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x0c3e52);
      this.hemiLight.color.setHex(0x7af2ff);
      this.hemiLight.groundColor.setHex(0x22384c);
      this.keyLight.color.setHex(0xeafcff);
    } else if (levelId === 'L3') {
      this.scene.background = new THREE.Color(0x0a132e);
      if (fog) { fog.color.setHex(0x0b1634); fog.density = 0.0045; }
      this.skyMat.uniforms.uMist.value.setHex(0x132048);
      this.skyMat.uniforms.uMid.value.setHex(0x080f28);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x1f285e);
      this.hemiLight.color.setHex(0x88d4ff);
      this.hemiLight.groundColor.setHex(0x2a2448);
      this.keyLight.color.setHex(0xe8f0ff);
    } else if (levelId === 'L4') {
      this.scene.background = new THREE.Color(0x1c0b10);
      if (fog) { fog.color.setHex(0x220c10); fog.density = 0.0046; }
      this.skyMat.uniforms.uMist.value.setHex(0x3a1416);
      this.skyMat.uniforms.uMid.value.setHex(0x1b0b12);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x641e18);
      this.hemiLight.color.setHex(0xffc6a8);
      this.hemiLight.groundColor.setHex(0x381e24);
      this.keyLight.color.setHex(0xfff0e4);
    } else {
      this.scene.background = new THREE.Color(0x071f32);
      if (fog) { fog.color.setHex(0x082236); fog.density = 0.0044; }
      this.skyMat.uniforms.uMist.value.setHex(0x092a3f);
      this.skyMat.uniforms.uMid.value.setHex(0x051625);
      this.skyMat.uniforms.uHorizonBounce.value.setHex(0x0a2e42);
      this.hemiLight.color.setHex(0x74ecff);
      this.hemiLight.groundColor.setHex(0x263c52);
      this.keyLight.color.setHex(0xeafcff);
    }
  }

  public setSpeedFactor(speed: number): void {
    this.speedTarget = Math.max(0, Math.min(1, (speed - 17.5) / 18.0));
  }

  private setupNeonEnvMap(): void {
    // Generate procedural cyberpunk neon reflections once at load for puddles, katana steel & armor
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x061e2e);

    const panelGeo = new THREE.PlaneGeometry(10, 10);
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00e8ff, side: THREE.DoubleSide });
    const pinkMat = new THREE.MeshBasicMaterial({ color: 0xff2878, side: THREE.DoubleSide });
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xff9820, side: THREE.DoubleSide });
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x55d8ff, side: THREE.DoubleSide });

    const cyanStrip = new THREE.Mesh(panelGeo, cyanMat);
    cyanStrip.position.set(-14, 4, -8);
    cyanStrip.lookAt(0, 0, 0);
    envScene.add(cyanStrip);

    const pinkBillboard = new THREE.Mesh(panelGeo, pinkMat);
    pinkBillboard.position.set(14, 6, -10);
    pinkBillboard.lookAt(0, 0, 0);
    envScene.add(pinkBillboard);

    const amberStrip = new THREE.Mesh(panelGeo, amberMat);
    amberStrip.position.set(0, 3, 14);
    amberStrip.lookAt(0, 0, 0);
    envScene.add(amberStrip);

    const overheadSky = new THREE.Mesh(panelGeo, skyMat);
    overheadSky.scale.set(2.5, 2.5, 1);
    overheadSky.position.set(0, 18, 0);
    overheadSky.rotation.x = Math.PI * 0.5;
    envScene.add(overheadSky);

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 1.45;

    panelGeo.dispose();
    cyanMat.dispose();
    pinkMat.dispose();
    amberMat.dispose();
    skyMat.dispose();
    pmrem.dispose();
  }

  private setupLights(): void {
    // Max 2 real-time lights (Rule 01): Bright clear Dharma skylight + directional key for crisp silhouette visibility
    this.hemiLight = new THREE.HemisphereLight(0x74ecff, 0x263c52, 2.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xeafcff, 2.9);
    this.keyLight.position.set(28, 70, 36);
    this.scene.add(this.keyLight);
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

  private setupResize(): void {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
    });
  }

  public render(camera: THREE.Camera, frameDt: number = 0.016): void {
    this.elapsed += frameDt;
    const decay = Math.exp(-8.0 * frameDt);
    this.chromaticAmount *= decay;
    this.glitchAmount *= Math.exp(-5.5 * frameDt);
    this.slowmoAmount += (this.slowmoTarget - this.slowmoAmount) * (1 - Math.exp(-12.0 * frameDt));
    this.speedAmount += (this.speedTarget - this.speedAmount) * (1 - Math.exp(-10.0 * frameDt));

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }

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
