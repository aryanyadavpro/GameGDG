import * as THREE from 'three';
import { World } from '../../sim/World';
import { MathUtil } from '../../core/MathUtil';
import { Config } from '../../core/Config';
import { EventBus } from '../../core/EventBus';

export class Hud {
  public root: HTMLElement;

  private levelBadgeEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private speedValEl!: HTMLElement;
  private speedBarEl!: HTMLElement;
  private stateEl!: HTMLElement;
  private wallTimerEl!: HTMLElement;
  private slowmoBarEl!: HTMLElement;
  private dashPipEl!: HTMLElement;
  private dashTimerEl!: HTMLElement;
  private blockCardEl!: HTMLElement;
  private blockStatusEl!: HTMLElement;
  private attackStatusEl!: HTMLElement;
  private grappleStatusEl!: HTMLElement;
  private grappleDistEl!: HTMLElement;
  private grappleBracketEl!: HTMLElement;
  private sectorLabelEl!: HTMLElement;
  private cpLabelEl!: HTMLElement;
  private cpBarContainerEl!: HTMLElement;
  private cpSegments: HTMLElement[] = [];
  private prevTotalSectors = -1;
  private objectiveSubEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private bossHudEl!: HTMLElement;
  private bossHpFillEl!: HTMLElement;
  private bossPostureFillEl!: HTMLElement;
  private bossPhaseBadgeEl!: HTMLElement;
  private bossLivesLabelEl!: HTMLElement;
  private hpLabelEl!: HTMLElement;
  private hpBarEl!: HTMLElement;
  private ammoCardEl!: HTMLElement;
  private ammoValEl!: HTMLElement;
  private blockTitleEl!: HTMLElement;
  private attackTitleEl!: HTMLElement;

  // Preallocated projection vector for 3D grapple [E] indicator
  private readonly grappleProj = new THREE.Vector3();

  private prevSpeedStr = '';
  private prevStateStr = '';
  private prevTimerStr = '';
  private prevWallRunStr = '';
  private prevDashStr = '';
  private prevAttackStr = '';
  private prevBlockStr = '';
  private prevSlowmoPct = '';
  private prevSector = -1;
  private prevHp = -1;
  private prevMaxHp = -1;
  private prevBossHp = -1;
  private prevBossMaxHp = -1;
  private prevBossPosture = -1;
  private prevBossPhase = -1;
  private prevBossBroken = false;
  private prevBossLives = -1;
  private prevBossVisible = false;
  private prevInBossFight = false;
  private prevGrappleVisible = false;
  private prevGrappleDist = '';
  private prevAmmoKey = '';
  private prevHeroClass = '';
  private useTouchLabels = false;
  private bannerTimer = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'hud-root';
    this.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;display:flex;flex-direction:column;justify-content:space-between;padding:18px 24px;font-family:var(--font-ui);color:var(--text);';
    this.createDom();
    this.setupEvents();
  }

  private setupEvents(): void {
    EventBus.on('CheckpointReached', (p) => {
      this.showBanner(`RESPAWN POINT ${p.sectorId} SAVED`, '#00F0FF', 1.6);
    });
    EventBus.on('EnemyKilled', (p) => {
      if (p.wasParry) {
        this.showBanner('PARRY SLAY', '#E6FF00', 1.0);
      }
    });
    EventBus.on('DeflectTriggered', () => {
      this.showBanner('DEFLECTED', '#00F0FF', 0.9);
    });
    EventBus.on('BlockClashed', () => {
      this.showBanner('BLOCKED', '#FFAA20', 0.8);
    });
    EventBus.on('BossAttackTelegraph', (p) => {
      if (p.kind === 2) {
        this.showBanner('UNBLOCKABLE SHOCKWAVE // JUMP [SPACE] OR GRAB [E]!', '#FF1E40', 1.45);
      } else if (p.kind === 0) {
        this.showBanner('HALBERD CHARGE // [LMB] TIMED PARRY!', '#FFAA20', 1.15);
      } else if (p.kind === 4) {
        this.showBanner('THERMAL SWEEP BEAM // [C] SLIDE UNDER OR USE PYLON COVER!', '#FF3058', 1.45);
      }
    });
    EventBus.on('BossEntryStarted', () => {
      this.showBanner('WARNING // HEL-WARDEN DROP POD INBOUND', '#FF3850', 0.85);
    });
    EventBus.on('BossEntryImpact', () => {
      this.showBanner('HEL-WARDEN DESCENDS // KHAZ-09', '#FF5A18', 2.1);
    });
    EventBus.on('BossPhase2', () => {
      this.showBanner('PHASE II MELTDOWN // THERMAL OVERDRIVE ACTIVE!', '#FF2838', 2.4);
    });
    EventBus.on('BossPostureBroken', () => {
      this.showBanner('POSTURE BROKEN // STRIKE NOW FOR 3x EXECUTION!', '#FFE040', 1.85);
    });
    EventBus.on('BossDamaged', (p) => {
      if (p.hp > 0) {
        this.showBanner(`CORE BREACHED // ${p.hp}/${p.maxHp} REMAINING`, '#FF7A28', 1.25);
      }
    });
    EventBus.on('BossRiposte', (p) => {
      if (p.dmg >= 3) {
        this.showBanner('EXECUTION x3 // MASSIVE CORE SHATTER!', '#FFE040', 1.65);
      } else {
        this.showBanner('RIPOSTE x2 // DOUBLE CORE BREACH!', '#00F0FF', 1.45);
      }
    });
    EventBus.on('HealthPickedUp', (p) => {
      this.showBanner(`+${p.amount} SUIT REPAIR // ${p.hp} HP`, '#22FF9A', 1.2);
    });
    EventBus.on('BossDefeated', () => {
      this.showBanner('DREAD WARDEN DESTROYED // ENTER EXTRACTION PORTAL', '#00F0FF', 3.5);
    });
    EventBus.on('PlayerDamaged', (p) => {
      this.showBanner(`HIT // ${p.cause} (${p.hp}/${p.maxHp} HP)`, '#FF7A28', 1.15);
    });
    EventBus.on('PlayerDied', (p) => {
      this.showBanner(`RESPAWN // ${p.cause}`, '#FF4088', 1.5);
    });
    EventBus.on('SectorCleared', (p) => {
      this.showBanner(`SECTOR CLEARED // ${p.time.toFixed(2)}s [RANK ${p.rank}]`, '#00F0FF', 3.5);
    });
    EventBus.on('GunEmpty', () => {
      this.showBanner('AMMO EMPTY // LOCATE AMMO CRATE IN LEVEL', '#FFB822', 1.45);
    });
    EventBus.on('AmmoPickedUp', (p) => {
      this.showBanner(`+${p.amount} RAIL AMMO (${p.ammo}/${p.maxAmmo})`, '#FFB822', 1.25);
    });
  }

  public setLevelTitle(title: string): void {
    this.levelBadgeEl.textContent = title;
    this.prevBossHp = -1;
    this.prevBossPosture = -1;
    this.prevBossPhase = -1;
    this.prevBossBroken = false;
    this.prevBossVisible = false;
    this.bossHudEl.style.display = 'none';
  }

  public showBanner(msg: string, color: string = '#00F0FF', duration: number = 1.6): void {
    this.bannerEl.textContent = msg;
    this.bannerEl.style.color = color;
    this.bannerEl.style.borderColor = color;
    this.bannerEl.style.opacity = '1';
    this.bannerTimer = duration;
  }

  private createDom(): void {
    this.root.innerHTML = `
      <!-- TOP BAR (Clean Ghostrunner HUD — no obstructing overlays) -->
      <header style="display:flex;align-items:flex-start;justify-content:space-between;position:relative;">
        <div class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(0,240,255,0.4);padding:6px 14px;">
          <span id="hud-level-badge" style="font-family:var(--font-head);font-size:13px;font-weight:700;color:var(--cyan);letter-spacing:0.14em;">01 // DHARMA ROOFTOPS</span>
        </div>

        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
          <div class="chamfer" style="background:rgba(8,14,24,0.62);border:1px solid rgba(124,141,168,0.35);padding:4px 20px;text-align:center;">
            <div id="hud-timer" style="font-family:var(--font-mono);font-size:24px;font-weight:700;letter-spacing:-0.02em;">00:00.00</div>
          </div>
          <div id="hud-banner" style="background:rgba(6,12,22,0.86);border:1px solid #00F0FF;padding:4px 14px;font-family:var(--font-mono);font-size:12px;font-weight:700;letter-spacing:0.12em;opacity:0;transition:opacity 0.15s;"></div>
          <div id="boss-hud" class="chamfer" style="display:none;background:rgba(16,8,10,0.86);border:1px solid #FF5520;padding:6px 16px;width:380px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-family:var(--font-head);font-size:11px;font-weight:700;letter-spacing:0.12em;margin-bottom:4px;">
              <span style="color:#FF7838;">HEL-WARDEN // <span id="boss-phase-badge" style="color:#FFAA44;">PHASE I</span></span>
              <span id="boss-lives-label" style="font-family:var(--font-mono);color:#FFAA44;">3/3 LIVES</span>
            </div>
            <div id="boss-hp-bar" style="height:8px;background:rgba(60,28,28,0.8);border:1px solid rgba(255,85,32,0.45);width:100%;overflow:hidden;">
              <div id="boss-hp-fill" style="height:100%;width:100%;background:#FF5516;transition:width 0.14s ease-out;"></div>
            </div>
            <div id="boss-posture-bar" style="height:4px;margin-top:4px;background:rgba(48,36,12,0.85);border:1px solid rgba(255,208,48,0.35);width:100%;overflow:hidden;">
              <div id="boss-posture-fill" style="height:100%;width:0%;background:#FFD030;transition:width 0.10s ease-out;"></div>
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;">
          <div id="hud-sector-box" class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(124,141,168,0.35);padding:7px 12px;width:210px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;font-weight:600;">
              <span style="color:var(--text-dim);" id="hud-sector-label">SECTOR 1/3</span>
              <span style="font-family:var(--font-mono);color:var(--yellow);" id="hud-cp-label">CP 1/3</span>
            </div>
            <div id="cp-bar" style="display:grid;grid-template-columns:repeat(3, 1fr);gap:4px;">
              <div class="cp-seg" style="height:5px;background:var(--cyan);"></div>
              <div class="cp-seg" style="height:5px;background:var(--steel);"></div>
              <div class="cp-seg" style="height:5px;background:var(--steel);"></div>
            </div>
          </div>

          <div id="hud-whisper-box" style="background:linear-gradient(90deg, rgba(0,175,230,0.22), rgba(0,175,230,0.04));border-left:2px solid #00F0FF;padding:5px 12px;width:230px;">
            <div style="font-family:var(--font-head);font-size:12px;font-weight:700;color:#E8F1FF;letter-spacing:0.05em;">&gt;: Whisper in your head</div>
            <div id="hud-obj-sub" style="font-family:var(--font-mono);font-size:10px;color:#8CE8FF;margin-top:1px;">Ascend Dharma Rooftops</div>
          </div>
        </div>
      </header>

      <!-- CENTER HUD: Minimal Clean Reticle + World-Projected [E] Grapple Bracket -->
      <main style="position:fixed;inset:0;pointer-events:none;">
        <!-- World-Projected Yellow Grapple Reticle with crisp [E] Prompt -->
        <div id="grapple-bracket" style="position:fixed;top:0;left:0;display:none;flex-direction:column;align-items:center;gap:4px;will-change:transform;">
          <div style="width:42px;height:42px;border:2px solid #E6FF00;background:rgba(10,16,8,0.65);display:flex;align-items:center;justify-content:center;">
            <span id="grapple-key-glyph" style="font-family:var(--font-head);font-size:20px;font-weight:700;color:#E6FF00;">E</span>
          </div>
          <span id="grapple-dist" style="font-family:var(--font-mono);font-size:11px;font-weight:700;color:#E6FF00;background:rgba(5,10,16,0.85);padding:1px 6px;border:1px solid rgba(230,255,0,0.5);">[E] GRAB • 14m</span>
        </div>

        <!-- Crisp minimal center dot crosshair -->
        <div style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:16px;height:16px;display:flex;align-items:center;justify-content:center;">
          <span style="width:4px;height:4px;background:#E8F1FF;border:1px solid rgba(0,240,255,0.8);"></span>
        </div>
      </main>

      <!-- BOTTOM BAR (Compact low-profile telemetry + unified single healthbar) -->
      <footer id="hud-footer" style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;">
        <div id="hud-left-stack" style="display:flex;flex-direction:column;align-items:flex-start;gap:6px;">
          <div id="hp-card" class="chamfer" style="background:rgba(8,14,24,0.72);border:1px solid rgba(0,240,255,0.55);padding:6px 12px;width:240px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;font-weight:700;letter-spacing:0.12em;margin-bottom:5px;">
              <span style="color:var(--cyan);">HEALTH</span>
              <span id="hud-hp-label" style="font-family:var(--font-mono);color:var(--cyan);">150 / 150</span>
            </div>
            <div style="height:8px;background:rgba(18,28,44,0.92);border:1px solid rgba(0,240,255,0.28);width:100%;overflow:hidden;">
              <div id="hp-bar" style="height:100%;width:100%;background:var(--cyan);transition:width 0.12s ease-out;"></div>
            </div>
          </div>

          <div id="ammo-card" class="chamfer" style="display:none;background:rgba(20,14,6,0.72);border:1px solid #FFB822;padding:6px 10px;width:128px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:700;margin-bottom:3px;">
              <span style="color:#FFB822;">AMMO</span>
              <span style="font-family:var(--font-mono);color:#9EE8FF;">28m RNG</span>
            </div>
            <span id="ammo-val" style="font-family:var(--font-mono);font-size:11px;font-weight:700;color:#FFE29A;">8 / 16</span>
          </div>

          <div class="desktop-key-cards" style="display:flex;align-items:flex-end;gap:8px;">
            <div id="block-card" class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(0,240,255,0.45);padding:6px 10px;width:102px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:600;margin-bottom:3px;">
              <span id="block-title" style="color:var(--cyan);">BLOCK</span>
              <span style="font-family:var(--font-mono);color:var(--cyan);">[LMB]</span>
            </div>
            <span id="block-status" style="font-family:var(--font-mono);font-size:11px;color:var(--text);">GUARD</span>
          </div>

          <div class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(255,46,136,0.45);padding:6px 10px;width:104px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:600;margin-bottom:3px;">
              <span id="attack-title" style="color:var(--magenta);">ATTACK</span>
              <span style="font-family:var(--font-mono);color:var(--magenta);">[RMB]</span>
            </div>
            <span id="attack-status" style="font-family:var(--font-mono);font-size:11px;color:var(--text);">READY</span>
          </div>

          <div class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(0,240,255,0.45);padding:6px 10px;width:102px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:600;margin-bottom:3px;">
              <span style="color:var(--cyan);">DASH</span>
              <span style="font-family:var(--font-mono);color:var(--text);">[SHIFT]</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="width:7px;height:7px;background:var(--cyan);" id="dash-pip"></span>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--text);" id="dash-timer">READY</span>
            </div>
          </div>

          <div class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(230,255,0,0.45);padding:6px 10px;width:104px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:600;margin-bottom:3px;">
              <span style="color:var(--yellow);">GRAPPLE</span>
              <span style="font-family:var(--font-mono);color:var(--yellow);">[E]</span>
            </div>
            <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-dim);" id="grapple-status">SCAN</span>
          </div>

          <div class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(124,141,168,0.35);padding:6px 10px;width:102px;">
            <div style="display:flex;justify-content:space-between;font-size:10px;font-weight:600;margin-bottom:5px;">
              <span>SLOW-MO</span>
              <span style="font-family:var(--font-mono);color:var(--cyan);">[Q]</span>
            </div>
            <div style="height:5px;background:var(--steel);width:100%;overflow:hidden;">
              <div id="slowmo-bar" style="height:100%;background:var(--cyan);width:100%;"></div>
            </div>
          </div>
          </div>
        </div>

        <!-- Bottom-Right Compact Speed & State -->
        <div id="hud-speed-card" class="chamfer" style="background:rgba(8,14,24,0.58);border:1px solid rgba(0,240,255,0.35);padding:8px 12px;width:230px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="font-family:var(--font-mono);font-size:20px;font-weight:700;color:var(--cyan);"><span id="hud-speed-val">0.0</span> <span style="font-size:11px;color:var(--text-dim);">m/s</span></span>
            <span id="hud-state" style="font-family:var(--font-head);font-size:11px;font-weight:700;color:var(--cyan);border:1px solid rgba(0,240,255,0.5);padding:1px 6px;">GROUNDED</span>
          </div>
          <div style="height:4px;background:var(--steel);width:100%;margin-bottom:4px;">
            <div id="hud-speed-bar" style="height:100%;background:var(--cyan);width:0%;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-dim);">
            <span>WALL-RUN</span>
            <span style="font-family:var(--font-mono);color:var(--cyan);" id="hud-wall-timer">4.0 s</span>
          </div>
        </div>
      </footer>
    `;

    document.body.appendChild(this.root);

    this.levelBadgeEl = document.getElementById('hud-level-badge')!;
    this.timerEl = document.getElementById('hud-timer')!;
    this.speedValEl = document.getElementById('hud-speed-val')!;
    this.speedBarEl = document.getElementById('hud-speed-bar')!;
    this.stateEl = document.getElementById('hud-state')!;
    this.wallTimerEl = document.getElementById('hud-wall-timer')!;
    this.slowmoBarEl = document.getElementById('slowmo-bar')!;
    this.dashPipEl = document.getElementById('dash-pip')!;
    this.dashTimerEl = document.getElementById('dash-timer')!;
    this.blockCardEl = document.getElementById('block-card')!;
    this.blockTitleEl = document.getElementById('block-title')!;
    this.blockStatusEl = document.getElementById('block-status')!;
    this.attackTitleEl = document.getElementById('attack-title')!;
    this.attackStatusEl = document.getElementById('attack-status')!;
    this.ammoCardEl = document.getElementById('ammo-card')!;
    this.ammoValEl = document.getElementById('ammo-val')!;
    this.grappleStatusEl = document.getElementById('grapple-status')!;
    this.grappleDistEl = document.getElementById('grapple-dist')!;
    this.grappleBracketEl = document.getElementById('grapple-bracket')!;
    this.sectorLabelEl = document.getElementById('hud-sector-label')!;
    this.cpLabelEl = document.getElementById('hud-cp-label')!;
    this.objectiveSubEl = document.getElementById('hud-obj-sub')!;
    this.bannerEl = document.getElementById('hud-banner')!;
    this.bossHudEl = document.getElementById('boss-hud')!;
    this.bossHpFillEl = document.getElementById('boss-hp-fill')!;
    this.bossPostureFillEl = document.getElementById('boss-posture-fill')!;
    this.bossPhaseBadgeEl = document.getElementById('boss-phase-badge')!;
    this.bossLivesLabelEl = document.getElementById('boss-lives-label')!;
    this.hpLabelEl = document.getElementById('hud-hp-label')!;
    this.hpBarEl = document.getElementById('hp-bar')!;
    this.cpBarContainerEl = document.getElementById('cp-bar')!;
    this.cpSegments = Array.from(this.root.querySelectorAll('.cp-seg'));
  }

  public flush(world: World, frameDt: number = 0.016, camera?: THREE.Camera): void {
    const player = world.player;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= frameDt;
      if (this.bannerTimer <= 0) {
        this.bannerEl.style.opacity = '0';
      }
    }

    const totalSecs = world.tickCount / 60.0;
    const mins = Math.floor(totalSecs / 60);
    const secs = (totalSecs % 60).toFixed(2);
    const timerStr = `${mins.toString().padStart(2, '0')}:${secs.padStart(5, '0')}`;
    if (timerStr !== this.prevTimerStr) {
      this.timerEl.textContent = timerStr;
      this.prevTimerStr = timerStr;
    }

    const speed = MathUtil.len3D(player.velX, player.velY, player.velZ);
    const speedStr = speed.toFixed(1);
    if (speedStr !== this.prevSpeedStr) {
      this.speedValEl.textContent = speedStr;
      const pct = Math.min(100, (speed / Config.speedCap) * 100);
      this.speedBarEl.style.width = `${pct.toFixed(1)}%`;
      this.prevSpeedStr = speedStr;
    }

    const stateDisplay = player.isCrouching && player.state === 'GROUNDED' ? 'CROUCH' : player.state;
    if (stateDisplay !== this.prevStateStr) {
      this.stateEl.textContent = stateDisplay;
      this.prevStateStr = stateDisplay;
    }

    const wallRemaining = player.state === 'WALL-RUN' ? Math.max(0, Config.wallRunMax - player.wallRunTimer).toFixed(1) : Config.wallRunMax.toFixed(1);
    const wallStr = `${wallRemaining} s`;
    if (wallStr !== this.prevWallRunStr) {
      this.wallTimerEl.textContent = wallStr;
      this.prevWallRunStr = wallStr;
    }

    const dashStr = player.dashCooldownTimer <= 0 ? (player.dashAirCharges > 0 || player.isGrounded ? 'READY' : 'AIR 0') : player.dashCooldownTimer.toFixed(1) + 's';
    if (dashStr !== this.prevDashStr) {
      this.dashTimerEl.textContent = dashStr;
      this.dashPipEl.style.opacity = dashStr === 'READY' ? '1' : '0.25';
      this.prevDashStr = dashStr;
    }

    const blockStr = player.isBlocking ? (player.blockHeldTicks <= 14 ? 'PARRY!' : 'BLOCKING') : 'GUARD';
    if (blockStr !== this.prevBlockStr) {
      this.blockStatusEl.textContent = blockStr;
      this.blockCardEl.style.borderColor = player.isBlocking ? '#E6FF00' : 'rgba(0,240,255,0.45)';
      this.blockStatusEl.style.color = player.isBlocking ? '#E6FF00' : '#E8F1FF';
      this.prevBlockStr = blockStr;
    }

    if (player.heroClass !== this.prevHeroClass) {
      this.prevHeroClass = player.heroClass;
      const isGunner = player.heroClass === 'gunner';
      this.ammoCardEl.style.display = isGunner ? 'block' : 'none';
      this.blockTitleEl.textContent = isGunner ? 'BRACE' : 'BLOCK';
      this.attackTitleEl.textContent = isGunner ? 'RAIL SHOT' : 'ATTACK';
    }

    if (player.heroClass === 'gunner') {
      const ammoKey = `${player.ammo}/${player.maxAmmo}`;
      if (ammoKey !== this.prevAmmoKey) {
        this.prevAmmoKey = ammoKey;
        this.ammoValEl.textContent = `${ammoKey} • 28m`;
        this.ammoValEl.style.color = player.ammo === 0 ? '#FF4066' : player.ammo <= 3 ? '#FFB822' : '#FFE29A';
        this.ammoCardEl.style.borderColor = player.ammo === 0 ? '#FF4066' : '#FFB822';
      }
    }

    const attackStr = player.heroClass === 'gunner'
      ? (player.ammo <= 0 ? 'EMPTY' : player.slashRecoveryTimer <= 0 ? 'READY' : 'CYCLE')
      : (player.slashRecoveryTimer <= 0 ? 'READY' : 'SLASH');
    if (attackStr !== this.prevAttackStr) {
      this.attackStatusEl.textContent = attackStr;
      this.prevAttackStr = attackStr;
    }

    const maxEnergy = Math.round(Config.slowmoEnergy * Config.tickRate * Config.slowmoScale);
    const energyPct = `${Math.round((player.slowmoEnergyTicks / maxEnergy) * 100)}%`;
    if (energyPct !== this.prevSlowmoPct) {
      this.slowmoBarEl.style.width = energyPct;
      this.prevSlowmoPct = energyPct;
    }

    const totalSectors = Math.max(1, world.sectorSpawns.length);
    if (totalSectors !== this.prevTotalSectors) {
      this.prevTotalSectors = totalSectors;
      this.prevSector = -1;
      this.cpBarContainerEl.style.gridTemplateColumns = `repeat(${totalSectors}, 1fr)`;
      let html = '';
      for (let i = 0; i < totalSectors; i++) {
        html += '<div class="cp-seg" style="height:5px;background:var(--steel);"></div>';
      }
      this.cpBarContainerEl.innerHTML = html;
      this.cpSegments = Array.from(this.cpBarContainerEl.querySelectorAll('.cp-seg'));
    }

    if (world.currentSector !== this.prevSector) {
      this.prevSector = world.currentSector;
      const sNum = world.currentSector + 1;
      this.sectorLabelEl.textContent = `RESPAWN ${sNum}/${totalSectors}`;
      this.cpLabelEl.textContent = `CP ${sNum}/${totalSectors}`;
      for (let i = 0; i < this.cpSegments.length; i++) {
        this.cpSegments[i].style.background = i <= world.currentSector ? 'var(--cyan)' : 'var(--steel)';
      }
    }

    if (player.hp !== this.prevHp || player.maxHp !== this.prevMaxHp) {
      this.prevHp = player.hp;
      this.prevMaxHp = player.maxHp;
      const pct = Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100));
      this.hpLabelEl.textContent = `${player.hp} / ${player.maxHp}`;
      const hpColor = pct > 50 ? 'var(--cyan)' : pct > 25 ? '#FFAA20' : '#FF2848';
      this.hpLabelEl.style.color = hpColor;
      this.hpBarEl.style.width = `${pct.toFixed(1)}%`;
      this.hpBarEl.style.background = hpColor;
    }

    const inBossFight = world.isInBossFight();
    const boss = world.enemies.getActiveBoss();
    const livesLeft = Math.max(0, 3 - world.bossFightDeaths);
    const subStr = inBossFight
      ? (livesLeft === 1 ? 'Boss Arena • FINAL LIFE' : `Boss Arena • ${livesLeft}/3 Lives`)
      : world.levelId === 'L4'
        ? (this.prevSector <= 1 ? 'Scale Basalt Approaches' : this.prevSector <= 3 ? 'Cross Suspension Spans' : 'Breach Turbine Ridge')
        : world.levelId === 'L5'
          ? 'Ascend Crimson Crucible'
          : (this.prevSector <= 1 ? 'Ascend Dharma Rooftops' : this.prevSector <= 3 ? 'Breach Industrial Shaft' : 'Clear Reactor Summit');
    if (this.objectiveSubEl.textContent !== subStr) {
      this.objectiveSubEl.textContent = subStr;
      this.objectiveSubEl.style.color = inBossFight ? (livesLeft === 1 ? '#FF2848' : '#FFAA44') : '#8CE8FF';
    }

    const showBossHud = boss !== null && boss.hp > 0 && inBossFight;
    if (showBossHud !== this.prevBossVisible) {
      this.prevBossVisible = showBossHud;
      this.bossHudEl.style.display = showBossHud ? 'block' : 'none';
    }
    if (inBossFight) {
      if (!this.prevInBossFight) {
        this.prevInBossFight = true;
        this.prevBossLives = -1;
      } else if (livesLeft < this.prevBossLives && livesLeft > 0) {
        this.showBanner(
          livesLeft === 1 ? 'FINAL BOSS LIFE // 1/3 REMAINING!' : `BOSS LIFE LOST // ${livesLeft}/3 REMAINING`,
          '#FF2848',
          2.0
        );
      }
      if (livesLeft !== this.prevBossLives) {
        this.prevBossLives = livesLeft;
        this.bossLivesLabelEl.textContent = livesLeft === 1 ? '1/3 FINAL LIFE' : `${livesLeft}/3 LIVES`;
        this.bossLivesLabelEl.style.color = livesLeft === 1 ? '#FF2848' : '#FFAA44';
      }
    } else {
      this.prevInBossFight = false;
    }
    if (boss && (boss.hp !== this.prevBossHp || boss.maxHp !== this.prevBossMaxHp)) {
      this.prevBossHp = boss.hp;
      this.prevBossMaxHp = boss.maxHp;
      const bossPct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
      this.bossHpFillEl.style.width = `${bossPct.toFixed(1)}%`;
    }
    if (boss && (boss.posture !== this.prevBossPosture || boss.postureBroken !== this.prevBossBroken)) {
      this.prevBossPosture = boss.posture;
      this.prevBossBroken = boss.postureBroken;
      const posturePct = boss.postureBroken
        ? 100
        : Math.max(0, Math.min(100, (boss.posture / Math.max(1, boss.maxPosture)) * 100));
      this.bossPostureFillEl.style.width = `${posturePct.toFixed(1)}%`;
      this.bossPostureFillEl.style.background = boss.postureBroken ? '#00F0FF' : '#FFD030';
    }
    if (boss && boss.phase !== this.prevBossPhase) {
      this.prevBossPhase = boss.phase;
      this.bossPhaseBadgeEl.textContent = boss.phase >= 2 ? 'PHASE II // MELTDOWN' : 'PHASE I';
      this.bossPhaseBadgeEl.style.color = boss.phase >= 2 ? '#FF2838' : '#FFAA44';
    }

    // World-projected Yellow [E] Grapple Lock-on Reticle right over the 3D anchor
    if (player.hasGrappleTarget && camera) {
      this.grappleProj.set(player.grappleAnchorX, player.grappleAnchorY, player.grappleAnchorZ);
      this.grappleProj.project(camera);
      const inFront = this.grappleProj.z < 1.0;

      if (inFront) {
        const sx = MathUtil.clamp((this.grappleProj.x * 0.5 + 0.5) * window.innerWidth, 64, window.innerWidth - 64);
        const sy = MathUtil.clamp((-this.grappleProj.y * 0.5 + 0.5) * window.innerHeight, 64, window.innerHeight - 64);
        if (!this.prevGrappleVisible) {
          this.grappleBracketEl.style.display = 'flex';
          this.grappleStatusEl.textContent = 'PRESS E';
          this.grappleStatusEl.style.color = 'var(--yellow)';
          this.prevGrappleVisible = true;
        }
        this.grappleBracketEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;

        const dx = player.grappleAnchorX - player.posX;
        const dy = player.grappleAnchorY - (player.posY + player.eyeHeight);
        const dz = player.grappleAnchorZ - player.posZ;
        const dist = `${this.useTouchLabels ? 'GRAB' : '[E] GRAB'} • ${Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz))}m`;
        if (dist !== this.prevGrappleDist) {
          this.grappleDistEl.textContent = dist;
          this.prevGrappleDist = dist;
        }
      } else if (this.prevGrappleVisible) {
        this.grappleBracketEl.style.display = 'none';
        this.prevGrappleVisible = false;
      }
    } else if (this.prevGrappleVisible) {
      this.grappleBracketEl.style.display = 'none';
      this.grappleStatusEl.textContent = 'SCAN';
      this.grappleStatusEl.style.color = 'var(--text-dim)';
      this.prevGrappleVisible = false;
    }
  }

  public setTouchLabels(enabled: boolean): void {
    if (this.useTouchLabels === enabled) return;
    this.useTouchLabels = enabled;
    this.prevGrappleDist = '';
    const glyph = document.getElementById('grapple-key-glyph');
    if (glyph) glyph.textContent = enabled ? '+' : 'E';
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'flex' : 'none';
  }
}
