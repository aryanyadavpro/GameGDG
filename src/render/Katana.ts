import * as THREE from 'three';
import { Player } from '../sim/Player';
import { PointerLook } from '../input/PointerLook';
import { PlayerState, SLASH_STYLE } from '../sim/PlayerStates';
import { Materials } from './Materials';
import { EventBus } from '../core/EventBus';
import { GeometryPart, mergeGeometryParts } from './HeroModel';

/**
 * First-person cyber-katana viewmodel framed horizontally across the lower viewport
 * matching Ghostrunner's iconic silhouette: right cybernetic gauntlet gripping the
 * wrapped tsuka on the bottom-right with the curved forged steel blade gleaming leftward.
 */
export class CyberKatana {
  public readonly group: THREE.Group;
  private readonly swordRoot: THREE.Group;
  private readonly handRoot: THREE.Group;
  private readonly slashTrail: THREE.Mesh;
  private readonly slashTrailMat: THREE.MeshBasicMaterial;
  private readonly edgeGlowMat: THREE.MeshBasicMaterial;

  // Animation state
  private slashTimer = 0;
  private slashDuration = 0.22;
  private isSlashing = false;
  private comboIndex = 0;
  private slashStyle: number = SLASH_STYLE.FOREHAND;
  private blockRecoil = 0;
  private parryFlashTimer = 0;
  private readonly cyanEdgeColor = new THREE.Color(0x00d8ff);
  private readonly parryEdgeColor = new THREE.Color(0xffe066);
  private readonly spinEdgeColor = new THREE.Color(0xffe875);
  private readonly plungeEdgeColor = new THREE.Color(0xff7838);
  private readonly upperEdgeColor = new THREE.Color(0x30ffb8);

  // Sway & bobbing
  private bobTime = 0;
  private prevYaw = 0;
  private prevPitch = 0;
  private swayX = 0;
  private swayY = 0;

  // Idle horizontal Ghostrunner pose (camera local space: gleaming blade across bottom of screen)
  private readonly restPos = new THREE.Vector3(0.24, -0.21, -0.37);
  private readonly restRot = new THREE.Euler(0.16, 0.22, 0.04, 'YXZ');

  // Pre-allocated scratch transforms (zero hot-loop allocations)
  private readonly targetPos = new THREE.Vector3();
  private readonly targetRot = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor() {
    this.group = new THREE.Group();
    this.swordRoot = new THREE.Group();
    this.handRoot = new THREE.Group();
    this.group.add(this.swordRoot);
    this.swordRoot.add(this.handRoot);

    // 1. Curved Shinogi-Zukuri Katana Blade extending along -X
    const bladeGeo = this.buildCurvedBladeGeometry();
    const bladeMesh = new THREE.Mesh(bladeGeo, Materials.katanaBlade);
    this.swordRoot.add(bladeMesh);

    // Subtle energy filament along cutting edge (flares bright on Slash/Dash)
    this.edgeGlowMat = new THREE.MeshBasicMaterial({
      color: 0x00d8ff,
      transparent: true,
      opacity: 0.22
    });
    const edgeFilament = new THREE.Mesh(this.buildEdgeFilamentGeometry(), this.edgeGlowMat);
    this.swordRoot.add(edgeFilament);

    // 2. Habaki (brass/amber blade collar) & Sculpted Tsuba Guard + Pommel (merged darkMetalMat)
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x10151d,
      metalness: 0.88,
      roughness: 0.26
    });
    const habakiMat = new THREE.MeshStandardMaterial({
      color: 0xc28a24,
      metalness: 0.9,
      roughness: 0.22
    });

    const habakiGeo = mergeGeometryParts([
      { geo: new THREE.BoxGeometry(0.030, 0.038, 0.015), x: -0.155, y: -0.004, z: 0.0 },
      { geo: new THREE.CylinderGeometry(0.017, 0.017, 0.010, 20), x: -0.141, y: 0.0, z: 0.0, rz: Math.PI * 0.5 }
    ]);
    this.swordRoot.add(new THREE.Mesh(habakiGeo, habakiMat));

    const darkMetalParts: GeometryPart[] = [
      // Smooth 36-segment tsuba disc + raised rim torus + radial spokes
      { geo: new THREE.CylinderGeometry(0.046, 0.046, 0.008, 36), x: -0.135, y: 0.0, z: 0.0, rz: Math.PI * 0.5 },
      { geo: new THREE.TorusGeometry(0.045, 0.0032, 12, 40), x: -0.135, y: 0.0, z: 0.0, ry: Math.PI * 0.5 },
      { geo: new THREE.TorusGeometry(0.026, 0.0022, 8, 28), x: -0.135, y: 0.0, z: 0.0, ry: Math.PI * 0.5 },
      // Kashira pommel cap + pommel ring
      { geo: new THREE.CylinderGeometry(0.019, 0.017, 0.024, 24), x: 0.135, y: 0.0, z: 0.0, rz: Math.PI * 0.5 },
      { geo: new THREE.TorusGeometry(0.0175, 0.003, 10, 24), x: 0.123, y: 0.0, z: 0.0, ry: Math.PI * 0.5 }
    ];
    for (let sp = 0; sp < 4; sp++) {
      darkMetalParts.push({
        geo: new THREE.BoxGeometry(0.010, 0.084, 0.005),
        x: -0.135, y: 0.0, z: 0.0,
        rx: (sp * Math.PI) / 4
      });
    }
    this.swordRoot.add(new THREE.Mesh(mergeGeometryParts(darkMetalParts), darkMetalMat));

    // 3. Tsuka (24-segment hilt + 11 diamond tsuka-ito cord wrap ridges, merged 1 draw call)
    const hiltParts: GeometryPart[] = [
      { geo: new THREE.CylinderGeometry(0.0175, 0.0155, 0.255, 24), x: 0.0, y: 0.0, z: 0.0, rz: Math.PI * 0.5 }
    ];
    for (let w = 0; w < 11; w++) {
      const wx = -0.11 + w * 0.021;
      hiltParts.push({
        geo: new THREE.TorusGeometry(0.0168 - w * 0.00018, 0.0036, 8, 20),
        x: wx, y: 0.0, z: 0.0,
        ry: Math.PI * 0.5
      });
    }
    this.swordRoot.add(new THREE.Mesh(mergeGeometryParts(hiltParts), Materials.tsukaWrap));

    // 4. High-Detail Cybernetic Right Gauntlet & Articulated Phalanges (merged by material)
    const gauntletMat = new THREE.MeshStandardMaterial({
      color: 0x161b22,
      roughness: 0.36,
      metalness: 0.82
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0x262e3a,
      roughness: 0.45,
      metalness: 0.65
    });
    const wristAccentMat = new THREE.MeshBasicMaterial({ color: 0xff9a1a });

    const gauntletParts: GeometryPart[] = [
      // Contoured 24-seg forearm bracer core + outer dorsal armor plate + thumb armor
      { geo: new THREE.CylinderGeometry(0.043, 0.056, 0.29, 24), x: 0.145, y: -0.058, z: 0.115, rx: 0.15, ry: 0.25, rz: -Math.PI * 0.42 },
      { geo: new THREE.CapsuleGeometry(0.036, 0.15, 8, 18), x: 0.125, y: -0.038, z: 0.122, rx: 0.18, ry: 0.24, rz: -Math.PI * 0.42 },
      // Dorsal armored hand shell + thumb plates
      { geo: new THREE.CapsuleGeometry(0.024, 0.068, 6, 16), x: -0.012, y: 0.008, z: 0.015, rz: Math.PI * 0.5 },
      { geo: new THREE.BoxGeometry(0.098, 0.036, 0.062), x: -0.01, y: 0.006, z: 0.014 },
      { geo: new THREE.CapsuleGeometry(0.011, 0.026, 6, 12), x: -0.072, y: 0.020, z: 0.019, ry: 0.35, rz: Math.PI * 0.45 }
    ];

    const jointParts: GeometryPart[] = [
      // Contoured wrist servo cuff + cooling vent louver ribs + hydraulic forearm tendon piston
      { geo: new THREE.TorusGeometry(0.044, 0.011, 10, 24), x: 0.056, y: -0.025, z: 0.046, ry: Math.PI * 0.36 },
      { geo: new THREE.BoxGeometry(0.078, 0.062, 0.082), x: 0.055, y: -0.025, z: 0.045, ry: -0.35 },
      { geo: new THREE.CylinderGeometry(0.009, 0.009, 0.21, 14), x: 0.132, y: -0.028, z: 0.072, rx: 0.15, ry: 0.25, rz: -Math.PI * 0.42 },
      // Thumb knuckle drum
      { geo: new THREE.CylinderGeometry(0.011, 0.011, 0.018, 14), x: -0.054, y: 0.018, z: 0.026, rx: Math.PI * 0.5 }
    ];
    for (let v = 0; v < 4; v++) {
      jointParts.push({
        geo: new THREE.BoxGeometry(0.014, 0.012, 0.044),
        x: 0.105 + v * 0.022, y: -0.014 - v * 0.007, z: 0.098 + v * 0.016,
        ry: -0.22
      });
    }

    // 4 sculpted articulated fingers (14-seg knuckle drums + proximal + intermediate + tip phalanges)
    for (let f = 0; f < 4; f++) {
      const fx = -0.062 + f * 0.025;
      jointParts.push({ geo: new THREE.CylinderGeometry(0.011, 0.011, 0.022, 14), x: fx, y: 0.025, z: 0.007, rz: Math.PI * 0.5 });
      gauntletParts.push({ geo: new THREE.CapsuleGeometry(0.0095, 0.016, 6, 12), x: fx, y: 0.018, z: -0.012, rx: 0.55 });
      jointParts.push({ geo: new THREE.CylinderGeometry(0.009, 0.009, 0.018, 12), x: fx, y: 0.008, z: -0.022, rz: Math.PI * 0.5 });
      gauntletParts.push({ geo: new THREE.CapsuleGeometry(0.0085, 0.014, 6, 12), x: fx, y: -0.005, z: -0.025, rx: 1.32 });
    }

    this.handRoot.add(new THREE.Mesh(mergeGeometryParts(gauntletParts), gauntletMat));
    this.handRoot.add(new THREE.Mesh(mergeGeometryParts(jointParts), jointMat));

    // Amber wrist diagnostic LED seam & bezel
    const wristLed = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.009), wristAccentMat);
    wristLed.position.set(0.045, 0.011, 0.056);
    this.handRoot.add(wristLed);

    // 5. Slash Crescent Trail Arc (camera-space)
    const trailGeo = new THREE.RingGeometry(0.36, 0.66, 28, 1, -0.3, Math.PI * 0.9);
    this.slashTrailMat = new THREE.MeshBasicMaterial({
      color: 0x60f4ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.slashTrail = new THREE.Mesh(trailGeo, this.slashTrailMat);
    this.slashTrail.position.set(0.0, 0.0, -0.48);
    this.slashTrail.rotation.set(0.18, 0.0, -0.35);
    this.group.add(this.slashTrail);

    this.resetPose();
    this.setupEvents();
  }

  private setupEvents(): void {
    EventBus.on('SlashFired', (p) => {
      this.triggerSlash(p.comboIndex, p.style ?? 0);
    });
    EventBus.on('BlockClashed', () => {
      this.blockRecoil = 1.0;
      this.parryFlashTimer = 0.22;
    });
    EventBus.on('DeflectTriggered', () => {
      this.blockRecoil = 1.0;
      this.parryFlashTimer = 0.32;
    });
    EventBus.on('BossRiposte', () => {
      this.parryFlashTimer = 0.42;
    });
  }

  private buildCurvedBladeGeometry(): THREE.BufferGeometry {
    // Build smooth 48-station curved shinogi-zukuri blade from x=-0.16 to x=-0.98
    // Broad flat bevel faces +Z (toward viewer) with spine at top (+Y) and razor cutting edge at bottom (-Y)
    const stations = 48;
    const len = 0.82;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const x = -0.16 - t * len;
      const curveY = t * t * 0.036;
      const tipStart = t > 0.86 ? (t - 0.86) / 0.14 : 0;
      const halfW = 0.018 * (1.0 - t * 0.18 - tipStart * 0.65);
      const thick = 0.0045 * (1.0 - t * 0.35 - tipStart * 0.5);

      const spineY = curveY + halfW * 0.85;
      const ridgeY = curveY + halfW * 0.22;
      const edgeY = curveY - halfW * 1.05;

      // 0: spine (+Z side) -> v=1.0 maps to top of canvas (dark folded steel spine)
      positions.push(x, spineY, thick * 0.65); uvs.push(t, 1.0);
      // 1: shinogi ridge (+Z camera side)
      positions.push(x, ridgeY, thick); uvs.push(t, 0.58);
      // 2: razor ha cutting edge (bottom) -> v=0.0 maps to bottom of canvas (bright hamon edge)
      positions.push(x, edgeY, 0); uvs.push(t, 0.0);
      // 3: shinogi ridge (-Z far side)
      positions.push(x, ridgeY, -thick); uvs.push(t, 0.58);
      // 4: spine (-Z side)
      positions.push(x, spineY, -thick * 0.65); uvs.push(t, 1.0);
    }

    const stride = 5;
    for (let i = 0; i < stations; i++) {
      const a = i * stride;
      const b = (i + 1) * stride;
      for (let k = 0; k < 4; k++) {
        const a0 = a + k;
        const a1 = a + k + 1;
        const b0 = b + k;
        const b1 = b + k + 1;
        indices.push(a0, b0, a1);
        indices.push(a1, b0, b1);
      }
      // Close top spine back (normal +Y)
      indices.push(a + 4, b + 4, a);
      indices.push(a, b + 4, b);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildEdgeFilamentGeometry(): THREE.BufferGeometry {
    const stations = 48;
    const len = 0.82;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const x = -0.16 - t * len;
      const curveY = t * t * 0.036;
      const tipStart = t > 0.86 ? (t - 0.86) / 0.14 : 0;
      const halfW = 0.018 * (1.0 - t * 0.18 - tipStart * 0.65);
      const edgeY = curveY - halfW * 1.05;

      positions.push(x, edgeY - 0.0012, 0.0012);
      positions.push(x, edgeY + 0.0015, 0.0018);
    }

    for (let i = 0; i < stations; i++) {
      const a = i * 2;
      const b = (i + 1) * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  public resetPose(): void {
    this.swordRoot.position.copy(this.restPos);
    this.swordRoot.rotation.copy(this.restRot);
  }

  public triggerSlash(comboIndex: number = 0, style: number = SLASH_STYLE.FOREHAND): void {
    this.isSlashing = true;
    this.comboIndex = comboIndex;
    this.slashStyle = style;

    if (style === SLASH_STYLE.SPIN_FINISHER) {
      this.slashDuration = 0.30;
      this.slashTimer = 0.30;
      this.slashTrailMat.color.copy(this.spinEdgeColor);
      this.slashTrail.rotation.set(0.12, 0.0, 0.25);
      this.slashTrail.scale.set(1.42, 1.42, 1.0);
    } else if (style === SLASH_STYLE.THRUST) {
      this.slashDuration = 0.24;
      this.slashTimer = 0.24;
      this.slashTrailMat.color.setHex(0x9cf8ff);
      this.slashTrail.rotation.set(Math.PI * 0.48, 0.0, 0.0);
      this.slashTrail.scale.set(0.45, 1.38, 1.0);
    } else if (style === SLASH_STYLE.PLUNGE) {
      this.slashDuration = 0.28;
      this.slashTimer = 0.28;
      this.slashTrailMat.color.copy(this.plungeEdgeColor);
      this.slashTrail.rotation.set(0.08, Math.PI * 0.42, 1.55);
      this.slashTrail.scale.set(1.18, 1.18, 1.0);
    } else if (style === SLASH_STYLE.UPPERCUT) {
      this.slashDuration = 0.22;
      this.slashTimer = 0.22;
      this.slashTrailMat.color.copy(this.upperEdgeColor);
      this.slashTrail.rotation.set(0.24, 0.0, -1.65);
      this.slashTrail.scale.set(1.12, 1.12, 1.0);
    } else {
      this.slashDuration = comboIndex === 1 ? 0.20 : 0.22;
      this.slashTimer = this.slashDuration;
      this.slashTrailMat.color.setHex(0x60f4ff);
      this.slashTrail.rotation.set(0.18, 0.0, comboIndex === 0 ? -0.45 : 2.65);
      this.slashTrail.scale.set(1.0, 1.0, 1.0);
    }
  }

  public update(dt: number, player: Player, look: PointerLook): void {
    const safeDt = Math.min(dt, 0.05);

    // 1. Frame-rate independent mouse sway
    let yawDelta = look.yaw - this.prevYaw;
    if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
    if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const pitchDelta = look.pitch - this.prevPitch;
    this.prevYaw = look.yaw;
    this.prevPitch = look.pitch;

    const swayLerp = 1.0 - Math.exp(-14.0 * safeDt);
    this.swayX = THREE.MathUtils.lerp(this.swayX, THREE.MathUtils.clamp(-yawDelta * 0.9, -0.05, 0.05), swayLerp);
    this.swayY = THREE.MathUtils.lerp(this.swayY, THREE.MathUtils.clamp(pitchDelta * 0.9, -0.04, 0.04), swayLerp);

    // 2. Footstep / breathing bobbing
    const speed = Math.sqrt(player.velX * player.velX + player.velZ * player.velZ);
    if (player.isGrounded && speed > 0.5) {
      const bobFreq = Math.min(13, 5.5 + speed * 0.45);
      this.bobTime += safeDt * bobFreq;
    } else {
      this.bobTime += safeDt * 1.6;
    }

    const bobAmp = player.isGrounded && speed > 0.5 ? Math.min(0.018, speed * 0.0014) : 0.0025;
    const bobX = Math.sin(this.bobTime * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobTime)) * bobAmp * 0.8;

    // 3. Stance blending (zero allocations!)
    this.targetPos.set(
      this.restPos.x + this.swayX + bobX,
      this.restPos.y + this.swayY + bobY,
      this.restPos.z
    );
    this.targetRot.copy(this.restRot);

    let targetEdgeOpacity = 0.08;

    if (this.blockRecoil > 0) {
      this.blockRecoil = Math.max(0, this.blockRecoil - safeDt * 7.5);
    }
    if (this.parryFlashTimer > 0) {
      this.parryFlashTimer = Math.max(0, this.parryFlashTimer - safeDt);
      this.edgeGlowMat.color.copy(this.parryEdgeColor);
    } else {
      this.edgeGlowMat.color.lerp(this.cyanEdgeColor, Math.min(1, safeDt * 12.0));
    }

    if (player.isBlocking) {
      // Diagonal Samurai Katana Block / Parry Guard Pose
      const kick = this.blockRecoil * 0.045;
      this.targetPos.set(0.11 + this.swayX * 0.5, -0.11 + this.swayY * 0.5 - kick * 0.3, -0.30 + kick);
      this.targetRot.set(0.18 - kick * 1.4, 0.28, -0.76 - kick * 0.8, 'YXZ');
      targetEdgeOpacity = 0.82 + this.blockRecoil * 0.18;
    } else if (player.state === PlayerState.Slide) {
      this.targetPos.set(0.22 + this.swayX, -0.27 + this.swayY, -0.34);
      this.targetRot.set(0.32, 0.36, 0.24, 'YXZ');
    } else if (player.state === PlayerState.WallRun) {
      const sideSign = player.wallSide === 'left' ? -1 : 1;
      this.targetPos.set(0.24 + sideSign * 0.04 + this.swayX, -0.18 + this.swayY, -0.39);
      this.targetRot.set(0.14, 0.25 + sideSign * 0.22, -sideSign * 0.28, 'YXZ');
      targetEdgeOpacity = 0.28;
    } else if (player.state === PlayerState.Dash) {
      this.targetPos.set(0.18, -0.16, -0.46);
      this.targetRot.set(0.08, -0.55, 0.12, 'YXZ');
      targetEdgeOpacity = 0.72;
    } else if (speed > 8.5) {
      // Sprinting slight forward tuck
      this.targetPos.y -= 0.015;
      this.targetRot.y += 0.08;
      this.targetRot.x += 0.06;
    }

    // 4. 6-Style Katana Swing Animations (Forehand, Backhand, 360° Spin Finisher, Lightning Thrust, Helm-Splitter Plunge, Rising Uppercut)
    if (this.isSlashing && this.slashTimer > 0) {
      this.slashTimer -= safeDt;
      const p = Math.min(1.0, 1.0 - this.slashTimer / Math.max(0.05, this.slashDuration));
      const style = this.slashStyle;
      targetEdgeOpacity = 0.96;

      if (style === SLASH_STYLE.SPIN_FINISHER) {
        this.edgeGlowMat.color.copy(this.spinEdgeColor);
        if (p < 0.20) {
          this.targetPos.set(0.36, -0.10, -0.30);
          this.targetRot.set(-0.18, -1.35, -0.25, 'YXZ');
        } else if (p < 0.72) {
          const t = (p - 0.20) / 0.52;
          const ease = 1.0 - (1.0 - t) * (1.0 - t);
          this.targetPos.set(
            Math.cos(ease * Math.PI * 1.35) * 0.28,
            THREE.MathUtils.lerp(-0.08, -0.18, ease),
            -0.46 - Math.sin(ease * Math.PI) * 0.14
          );
          this.targetRot.set(
            0.05,
            THREE.MathUtils.lerp(-1.45, Math.PI * 2.1, ease),
            THREE.MathUtils.lerp(-0.22, 0.24, ease),
            'YXZ'
          );
          this.slashTrailMat.opacity = Math.sin(t * Math.PI) * 0.92;
        } else {
          const t = (p - 0.72) / 0.28;
          this.targetPos.lerp(this.restPos, t);
          this.slashTrailMat.opacity = Math.max(0, 0.45 * (1.0 - t));
        }
      } else if (style === SLASH_STYLE.THRUST) {
        this.edgeGlowMat.color.setHex(0x88ffff);
        if (p < 0.18) {
          // Draw hilt tight to right shoulder aiming blade tip straight along -Z crosshair
          this.targetPos.set(0.16, -0.12, -0.24);
          this.targetRot.set(0.02, -Math.PI * 0.48, 0.04, 'YXZ');
        } else if (p < 0.62) {
          const t = (p - 0.18) / 0.44;
          const snap = 1.0 - Math.pow(1.0 - t, 3);
          this.targetPos.set(
            THREE.MathUtils.lerp(0.14, 0.04, snap),
            THREE.MathUtils.lerp(-0.12, -0.07, snap),
            THREE.MathUtils.lerp(-0.24, -0.76, snap)
          );
          this.targetRot.set(0.02, -Math.PI * 0.50 + 0.04, 0.04 + snap * 0.18, 'YXZ');
          this.slashTrailMat.opacity = Math.sin(t * Math.PI) * 0.90;
        } else {
          const t = (p - 0.62) / 0.38;
          this.targetPos.lerp(this.restPos, t);
          this.slashTrailMat.opacity = Math.max(0, 0.35 * (1.0 - t));
        }
      } else if (style === SLASH_STYLE.PLUNGE) {
        this.edgeGlowMat.color.copy(this.plungeEdgeColor);
        if (p < 0.22) {
          // Two-hand high overhead vertical chamber
          this.targetPos.set(0.05, 0.16, -0.32);
          this.targetRot.set(0.0, -Math.PI * 0.46, 1.46, 'YXZ');
        } else if (p < 0.66) {
          const t = (p - 0.22) / 0.44;
          const ease = 1.0 - (1.0 - t) * (1.0 - t);
          this.targetPos.set(
            0.04,
            THREE.MathUtils.lerp(0.14, -0.35, ease),
            THREE.MathUtils.lerp(-0.32, -0.58, ease)
          );
          this.targetRot.set(0.0, -Math.PI * 0.46, THREE.MathUtils.lerp(1.46, -0.96, ease), 'YXZ');
          this.slashTrailMat.opacity = Math.sin(t * Math.PI) * 0.88;
        } else {
          const t = (p - 0.66) / 0.34;
          this.targetPos.lerp(this.restPos, t);
          this.slashTrailMat.opacity = Math.max(0, 0.38 * (1.0 - t));
        }
      } else if (style === SLASH_STYLE.UPPERCUT) {
        this.edgeGlowMat.color.copy(this.upperEdgeColor);
        if (p < 0.18) {
          this.targetPos.set(-0.24, -0.34, -0.34);
          this.targetRot.set(0.32, 0.72, 0.62, 'YXZ');
        } else if (p < 0.64) {
          const t = (p - 0.18) / 0.46;
          const ease = 1.0 - (1.0 - t) * (1.0 - t);
          this.targetPos.set(
            THREE.MathUtils.lerp(-0.24, 0.32, ease),
            THREE.MathUtils.lerp(-0.34, 0.06, ease),
            THREE.MathUtils.lerp(-0.34, -0.52, ease)
          );
          this.targetRot.set(
            THREE.MathUtils.lerp(0.32, -0.38, ease),
            THREE.MathUtils.lerp(0.72, -0.68, ease),
            THREE.MathUtils.lerp(0.62, -0.92, ease),
            'YXZ'
          );
          this.slashTrailMat.opacity = Math.sin(t * Math.PI) * 0.85;
        } else {
          const t = (p - 0.64) / 0.36;
          this.targetPos.lerp(this.restPos, t);
          this.slashTrailMat.opacity = Math.max(0, 0.35 * (1.0 - t));
        }
      } else {
        const dir = this.comboIndex === 0 ? 1 : -1;
        if (p < 0.18) {
          // Quick windup
          this.targetPos.set(0.28 * dir + 0.08, -0.06, -0.32);
          this.targetRot.set(-0.25, -0.45 * dir, -0.75 * dir, 'YXZ');
        } else if (p < 0.62) {
          // Blazing diagonal slice across viewport
          const t = (p - 0.18) / 0.44;
          const ease = 1.0 - (1.0 - t) * (1.0 - t);
          this.targetPos.set(
            THREE.MathUtils.lerp(0.32 * dir, -0.36 * dir, ease),
            THREE.MathUtils.lerp(-0.04, -0.25, ease),
            THREE.MathUtils.lerp(-0.34, -0.52, ease)
          );
          this.targetRot.set(
            THREE.MathUtils.lerp(-0.3, 0.42, ease),
            THREE.MathUtils.lerp(-0.6 * dir, 1.15 * dir, ease),
            THREE.MathUtils.lerp(-0.8 * dir, 0.95 * dir, ease),
            'YXZ'
          );
          this.slashTrailMat.opacity = Math.sin(t * Math.PI) * 0.82;
        } else {
          // Recovery back to horizontal ready pose
          const t = (p - 0.62) / 0.38;
          this.targetPos.lerp(this.restPos, t);
          this.slashTrailMat.opacity = Math.max(0, 0.4 * (1.0 - t));
        }
      }

      if (this.slashTimer <= 0) {
        this.isSlashing = false;
        this.slashTrailMat.opacity = 0;
      }
    }

    const stanceSpeed = (this.isSlashing || player.isBlocking) ? 28.0 : 16.0;
    const posLerp = 1.0 - Math.exp(-stanceSpeed * safeDt);
    const rotLerp = 1.0 - Math.exp(-(this.isSlashing ? 30.0 : player.isBlocking ? 26.0 : 15.0) * safeDt);

    this.swordRoot.position.lerp(this.targetPos, posLerp);
    this.swordRoot.rotation.x = THREE.MathUtils.lerp(this.swordRoot.rotation.x, this.targetRot.x, rotLerp);
    this.swordRoot.rotation.y = THREE.MathUtils.lerp(this.swordRoot.rotation.y, this.targetRot.y, rotLerp);
    this.swordRoot.rotation.z = THREE.MathUtils.lerp(this.swordRoot.rotation.z, this.targetRot.z, rotLerp);
    this.edgeGlowMat.opacity = THREE.MathUtils.lerp(this.edgeGlowMat.opacity, targetEdgeOpacity, 0.25);
  }
}
