import * as THREE from 'three';
import { Player } from '../sim/Player';
import { PointerLook } from '../input/PointerLook';
import { PlayerState } from '../sim/PlayerStates';
import { Materials } from './Materials';
import { EventBus } from '../core/EventBus';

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
  private readonly slashDuration = 0.22;
  private isSlashing = false;
  private comboIndex = 0;
  private blockRecoil = 0;
  private parryFlashTimer = 0;
  private readonly cyanEdgeColor = new THREE.Color(0x00d8ff);
  private readonly parryEdgeColor = new THREE.Color(0xffe066);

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

    // 2. Habaki (brass/amber blade collar) & Tsuba (circular guard)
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

    const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.014), habakiMat);
    habaki.position.set(-0.155, -0.004, 0.0);
    this.swordRoot.add(habaki);

    const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.008, 20), darkMetalMat);
    tsuba.rotation.z = Math.PI * 0.5;
    tsuba.position.set(-0.135, 0.0, 0.0);
    this.swordRoot.add(tsuba);

    const tsubaRim = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0022, 6, 24), darkMetalMat);
    tsubaRim.rotation.y = Math.PI * 0.5;
    tsubaRim.position.set(-0.135, 0.0, 0.0);
    this.swordRoot.add(tsubaRim);

    // 3. Tsuka (Diamond-wrapped hilt extending along +X inside hand)
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.25, 10), Materials.tsukaWrap);
    hilt.rotation.z = Math.PI * 0.5;
    hilt.position.set(0.0, 0.0, 0.0);
    this.swordRoot.add(hilt);

    const kashira = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.022, 10), darkMetalMat);
    kashira.rotation.z = Math.PI * 0.5;
    kashira.position.set(0.135, 0.0, 0.0);
    this.swordRoot.add(kashira);

    // 4. Black Armored Cybernetic Right Gauntlet & Articulated Fingers (Screenshot 2)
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

    // Forearm bracer extending toward viewer's bottom-right
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.28, 10), gauntletMat);
    forearm.rotation.set(0.15, 0.25, -Math.PI * 0.42);
    forearm.position.set(0.14, -0.055, 0.11);
    this.handRoot.add(forearm);

    const wristCuff = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.068, 0.085), jointMat);
    wristCuff.position.set(0.055, -0.025, 0.045);
    wristCuff.rotation.y = -0.35;
    this.handRoot.add(wristCuff);

    // Subtle amber wrist LED seam (matching Screenshot 2 gauntlet detail!)
    const wristLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.006, 0.008), wristAccentMat);
    wristLed.position.set(0.045, 0.01, 0.055);
    this.handRoot.add(wristLed);

    // Main armored palm & dorsal plate
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.042, 0.064), gauntletMat);
    palm.position.set(-0.01, 0.006, 0.014);
    this.handRoot.add(palm);

    // 4 segmented armored fingers wrapping over top of hilt
    for (let f = 0; f < 4; f++) {
      const fx = -0.062 + f * 0.025;
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.018), jointMat);
      knuckle.position.set(fx, 0.026, 0.006);
      this.handRoot.add(knuckle);

      const finger = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.024, 0.028), gauntletMat);
      finger.position.set(fx, 0.016, -0.014);
      finger.rotation.x = 0.55;
      this.handRoot.add(finger);

      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.02, 0.016), jointMat);
      tip.position.set(fx, -0.004, -0.024);
      tip.rotation.x = 1.25;
      this.handRoot.add(tip);
    }

    // Thumb braced toward tsuba
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.018), gauntletMat);
    thumb.position.set(-0.072, 0.02, 0.018);
    thumb.rotation.y = 0.35;
    this.handRoot.add(thumb);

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
      this.triggerSlash(p.comboIndex);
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
    // Build smooth 24-station curved shinogi-zukuri blade from x=-0.16 to x=-0.98
    // Broad flat bevel faces +Z (toward viewer) with spine at top (+Y) and razor cutting edge at bottom (-Y)
    const stations = 24;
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
    const stations = 24;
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

  public triggerSlash(comboIndex: number = 0): void {
    this.slashTimer = this.slashDuration;
    this.isSlashing = true;
    this.comboIndex = comboIndex;
    this.slashTrail.rotation.z = comboIndex === 0 ? -0.45 : 2.65;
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

    // 4. Slash swing animation
    if (this.isSlashing && this.slashTimer > 0) {
      this.slashTimer -= safeDt;
      const p = Math.min(1.0, 1.0 - this.slashTimer / this.slashDuration);
      const dir = this.comboIndex === 0 ? 1 : -1;
      targetEdgeOpacity = 0.95;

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
