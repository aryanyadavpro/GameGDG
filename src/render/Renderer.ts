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
    uSlowmo: { value: 0 }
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

  private chromaticAmount = 0;
  private glitchAmount = 0;
  private slowmoTarget = 0;
  private slowmoAmount = 0;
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
    const skyMat = new THREE.ShaderMaterial({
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
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, -1.0, 1.0);
          vec3 abyss = vec3(0.012, 0.032, 0.055);
          vec3 mist = vec3(0.035, 0.165, 0.245);
          vec3 mid = vec3(0.018, 0.085, 0.145);
          vec3 zenith = vec3(0.006, 0.022, 0.048);

          vec3 col = mix(abyss, mist, smoothstep(-0.35, 0.05, h));
          col = mix(col, mid, smoothstep(0.05, 0.35, h));
          col = mix(col, zenith, smoothstep(0.35, 0.85, h));

          // Subtle magenta/cyan city horizon bounce
          float horizonBand = exp(-abs(h - 0.02) * 14.0);
          col += vec3(0.04, 0.18, 0.26) * horizonBand;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);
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
    const hemi = new THREE.HemisphereLight(0x74ecff, 0x263c52, 2.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xeafcff, 2.9);
    keyLight.position.set(28, 70, 36);
    this.scene.add(keyLight);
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

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }

    if (this.fxPass) {
      this.fxPass.uniforms.uTime.value = this.elapsed;
      this.fxPass.uniforms.uChromatic.value = this.chromaticAmount;
      this.fxPass.uniforms.uGlitch.value = this.glitchAmount;
      this.fxPass.uniforms.uSlowmo.value = this.slowmoAmount;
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
