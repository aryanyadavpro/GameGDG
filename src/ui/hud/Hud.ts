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
  private speedLinesEl!: HTMLElement;
  private sectorLabelEl!: HTMLElement;
  private cpLabelEl!: HTMLElement;
  private cpSegments: HTMLElement[] = [];
  private objectiveSubEl!: HTMLElement;
  private bannerEl!: HTMLElement;

  private prevSpeedStr = '';
  private prevStateStr = '';
  private prevTimerStr = '';
  private prevWallRunStr = '';
  private prevDashStr = '';
  private prevAttackStr = '';
  private prevBlockStr = '';
  private prevSlowmoPct = '';
  private prevSector = -1;
  private prevDeaths = -1;
  private prevGrappleVisible = false;
  private prevGrappleDist = '';
  private bannerTimer = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'hud-root';
    this.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;display:flex;flex-direction:column;justify-content:space-between;padding:24px 32px;font-family:var(--font-ui);color:var(--text);';
    this.createDom();
    this.setupEvents();
  }

  private setupEvents(): void {
    EventBus.on('CheckpointReached', (p) => {
      this.showBanner(`SECTOR 0${p.sectorId + 1} // CHECKPOINT LOCKED`, '#E6FF00');
    });
    EventBus.on('EnemyKilled', (p) => {
      if (p.wasParry) {
        this.showBanner('PARRY COUNTER // INSTANT SLAY', '#E6FF00');
      }
    });
    EventBus.on('DeflectTriggered', () => {
      this.showBanner('PERFECT PARRY // DEFLECTED', '#00F0FF');
    });
    EventBus.on('BlockClashed', () => {
      this.showBanner('STRIKE BLOCKED', '#FFAA20', 0.9);
    });
    EventBus.on('PlayerDied', (p) => {
      this.showBanner(`TERMINATED // ${p.cause}`, '#FF2E88', 1.6);
    });
    EventBus.on('SectorCleared', (p) => {
      this.showBanner(`SECTOR CLEARED // ${p.time.toFixed(2)}s [RANK ${p.rank}] // PRESS [N] NEXT MAP OR [R] REPLAY`, '#00F0FF', 8.0);
    });
  }

  public setLevelTitle(title: string): void {
    this.levelBadgeEl.textContent = title;
  }

  public showBanner(msg: string, color: string = '#00F0FF', duration: number = 2.0): void {
    this.bannerEl.textContent = msg;
    this.bannerEl.style.color = color;
    this.bannerEl.style.borderColor = color;
    this.bannerEl.style.opacity = '1';
    this.bannerTimer = duration;
  }

  private createDom(): void {
    this.root.innerHTML = `
      <div id="hud-vignette" style="position:fixed;inset:0;pointer-events:none;background:radial-gradient(circle at center, transparent 54%, rgba(4,12,22,0.68) 100%);"></div>
      <svg id="hud-speed-lines" style="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;" viewBox="0 0 1920 1080" preserveAspectRatio="none">
        <line x1="0" y1="120" x2="300" y2="300" stroke="#00F0FF" stroke-width="1.5"></line>
        <line x1="0" y1="940" x2="280" y2="760" stroke="#00F0FF" stroke-width="1.5"></line>
        <line x1="1920" y1="140" x2="1620" y2="320" stroke="#00F0FF" stroke-width="1.5"></line>
        <line x1="1920" y1="920" x2="1640" y2="750" stroke="#00F0FF" stroke-width="1.5"></line>
      </svg>

      <!-- TOP BAR -->
      <header style="display:flex;align-items:flex-start;justify-content:space-between;position:relative;">
        <!-- Top-Left: Map Title & Loop -->
        <div class="chamfer" style="background:var(--panel);border:1px solid var(--cyan);padding:8px 16px;box-shadow:var(--glow-cyan);">
          <span id="hud-level-badge" style="font-family:var(--font-head);font-size:14px;font-weight:700;color:var(--cyan);letter-spacing:0.15em;">01 // DHARMA ROOFTOPS</span>
        </div>

        <!-- Top-Center: Timer -->
        <div class="chamfer" style="background:rgba(5,11,19,0.88);border:1px solid rgba(124,141,168,0.4);padding:6px 28px;text-align:center;">
          <div id="hud-timer" style="font-family:var(--font-mono);font-size:32px;font-weight:700;letter-spacing:-0.02em;">00:00.00</div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--cyan);letter-spacing:0.12em;">60 HZ DETERMINISTIC</div>
        </div>

        <!-- Top-Right: Sector Progress + Objective -->
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:10px;">
          <div class="chamfer" style="background:var(--panel);border:1px solid rgba(124,141,168,0.4);padding:10px 16px;width:250px;">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;font-weight:600;">
              <span style="color:var(--text-dim);" id="hud-sector-label">SECTOR 1/3</span>
              <span style="font-family:var(--font-mono);color:var(--yellow);" id="hud-cp-label">CP 1/3</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:4px;">
              <div class="cp-seg" style="height:7px;background:var(--cyan);box-shadow:var(--glow-cyan);"></div>
              <div class="cp-seg" style="height:7px;background:var(--steel);"></div>
              <div class="cp-seg" style="height:7px;background:var(--steel);"></div>
            </div>
          </div>

          <div style="background:linear-gradient(90deg, rgba(0,180,235,0.28), rgba(0,180,235,0.06));border-left:3px solid #00F0FF;padding:7px 14px;width:260px;">
            <div style="font-family:var(--font-head);font-size:13px;font-weight:700;color:#E8F1FF;letter-spacing:0.06em;">&gt;: Whisper in your head</div>
            <div id="hud-obj-sub" style="font-family:var(--font-mono);font-size:11px;color:#8CE8FF;margin-top:2px;">Ascend Dharma Rooftops</div>
          </div>
        </div>
      </header>

      <!-- CENTER HUD: Reticle & Grapple Bracket -->
      <main style="position:relative;flex:1;display:flex;align-items:center;justify-content:center;">
        <div id="hud-banner" class="chamfer" style="position:absolute;top:16%;background:rgba(5,12,22,0.9);border:1px solid #00F0FF;padding:8px 22px;font-family:var(--font-head);font-size:16px;font-weight:700;letter-spacing:0.15em;opacity:0;transition:opacity 0.2s;"></div>

        <div id="grapple-bracket" style="position:absolute;top:38%;left:52%;display:none;align-items:center;gap:8px;">
          <div style="width:34px;height:34px;border:2px solid var(--yellow);box-shadow:var(--glow-yellow);display:flex;align-items:center;justify-content:center;">
            <div style="width:10px;height:10px;border:1px solid var(--yellow);transform:rotate(45deg);"></div>
          </div>
          <span id="grapple-dist" style="font-family:var(--font-mono);font-size:12px;color:var(--yellow);background:rgba(5,7,13,0.85);padding:2px 6px;border:1px solid rgba(230,255,0,0.5);">24 m</span>
        </div>

        <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
          <span style="width:4px;height:4px;background:var(--cyan);box-shadow:var(--glow-cyan);"></span>
          <span style="position:absolute;top:4px;width:1px;height:7px;background:var(--cyan);"></span>
          <span style="position:absolute;bottom:4px;width:1px;height:7px;background:var(--cyan);"></span>
          <span style="position:absolute;left:4px;height:1px;width:7px;background:var(--cyan);"></span>
          <span style="position:absolute;right:4px;height:1px;width:7px;background:var(--cyan);"></span>
        </div>
      </main>

      <!-- BOTTOM BAR -->
      <footer style="display:flex;align-items:flex-end;justify-content:space-between;gap:20px;">
        <div style="display:flex;align-items:flex-end;gap:10px;">
          <div id="block-card" class="chamfer" style="background:var(--panel);border:1px solid rgba(0,240,255,0.65);padding:9px 11px;width:116px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;margin-bottom:5px;">
              <span style="color:var(--cyan);">BLOCK</span>
              <span style="font-family:var(--font-mono);color:var(--cyan);">[LMB]</span>
            </div>
            <span id="block-status" style="font-family:var(--font-mono);font-size:12px;color:var(--text);">GUARD</span>
          </div>

          <div class="chamfer" style="background:var(--panel);border:1px solid rgba(255,46,136,0.6);padding:9px 11px;width:118px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;margin-bottom:5px;">
              <span style="color:var(--magenta);">ATTACK</span>
              <span style="font-family:var(--font-mono);color:var(--magenta);">[RMB]</span>
            </div>
            <span id="attack-status" style="font-family:var(--font-mono);font-size:12px;color:var(--text);">READY</span>
          </div>

          <div class="chamfer" style="background:var(--panel);border:1px solid var(--cyan);padding:9px 11px;width:116px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;margin-bottom:5px;">
              <span style="color:var(--cyan);">DASH</span>
              <span style="font-family:var(--font-mono);color:var(--text);">[SHIFT]</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="width:9px;height:9px;background:var(--cyan);box-shadow:var(--glow-cyan);" id="dash-pip"></span>
              <span style="font-family:var(--font-mono);font-size:12px;color:var(--text);" id="dash-timer">READY</span>
            </div>
          </div>

          <div class="chamfer" style="background:var(--panel);border:1px solid rgba(230,255,0,0.6);padding:9px 11px;width:118px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;margin-bottom:5px;">
              <span style="color:var(--yellow);">GRAPPLE</span>
              <span style="font-family:var(--font-mono);color:var(--yellow);">[E]</span>
            </div>
            <span style="font-family:var(--font-mono);font-size:12px;color:var(--text-dim);" id="grapple-status">SCANNING</span>
          </div>

          <div class="chamfer" style="background:var(--panel);border:1px solid rgba(124,141,168,0.4);padding:9px 11px;width:118px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;margin-bottom:6px;">
              <span>SLOW-MO</span>
              <span style="font-family:var(--font-mono);color:var(--cyan);">[Q]</span>
            </div>
            <div style="height:6px;background:var(--steel);width:100%;overflow:hidden;">
              <div id="slowmo-bar" style="height:100%;background:var(--cyan);width:100%;box-shadow:var(--glow-cyan);"></div>
            </div>
          </div>
        </div>

        <!-- Bottom-Right Physics Telemetry -->
        <div class="chamfer" style="background:var(--panel);border:1px solid rgba(0,240,255,0.5);padding:12px 14px;width:300px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
            <div>
              <span style="display:block;font-size:10px;font-weight:600;color:var(--text-dim);">SPEED</span>
              <span style="font-family:var(--font-mono);font-size:24px;font-weight:700;color:var(--cyan);"><span id="hud-speed-val">0.0</span> <span style="font-size:13px;color:var(--text-dim);">m/s</span></span>
            </div>
            <div style="text-align:right;">
              <span style="display:block;font-size:10px;font-weight:600;color:var(--text-dim);">STATE</span>
              <span id="hud-state" style="font-family:var(--font-head);font-size:13px;font-weight:700;color:var(--cyan);background:rgba(0,240,255,0.15);border:1px solid var(--cyan);padding:2px 8px;">GROUNDED</span>
            </div>
          </div>

          <div style="position:relative;height:5px;background:var(--steel);width:100%;margin-bottom:8px;">
            <div id="hud-speed-bar" style="height:100%;background:var(--cyan);box-shadow:var(--glow-cyan);width:0%;"></div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid rgba(124,141,168,0.2);padding-top:6px;">
            <span style="font-size:11px;font-weight:600;color:var(--text-dim);">WALL-RUN</span>
            <span style="font-family:var(--font-mono);font-size:11px;color:var(--cyan);" id="hud-wall-timer">4.0 s</span>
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
    this.blockStatusEl = document.getElementById('block-status')!;
    this.attackStatusEl = document.getElementById('attack-status')!;
    this.grappleStatusEl = document.getElementById('grapple-status')!;
    this.grappleDistEl = document.getElementById('grapple-dist')!;
    this.grappleBracketEl = document.getElementById('grapple-bracket')!;
    this.speedLinesEl = document.getElementById('hud-speed-lines')!;
    this.sectorLabelEl = document.getElementById('hud-sector-label')!;
    this.cpLabelEl = document.getElementById('hud-cp-label')!;
    this.objectiveSubEl = document.getElementById('hud-obj-sub')!;
    this.bannerEl = document.getElementById('hud-banner')!;
    this.cpSegments = Array.from(this.root.querySelectorAll('.cp-seg'));
  }

  public flush(world: World, frameDt: number = 0.016): void {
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
      this.speedLinesEl.style.opacity = (Math.max(0, (speed - 11) / 29.0) * 0.65).toFixed(2);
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
      this.blockCardEl.style.borderColor = player.isBlocking ? '#E6FF00' : 'rgba(0,240,255,0.65)';
      this.blockStatusEl.style.color = player.isBlocking ? '#E6FF00' : '#E8F1FF';
      this.prevBlockStr = blockStr;
    }

    const attackStr = player.slashRecoveryTimer <= 0 ? 'READY' : 'SLASH';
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

    if (world.currentSector !== this.prevSector) {
      this.prevSector = world.currentSector;
      const sNum = world.currentSector + 1;
      this.sectorLabelEl.textContent = `SECTOR ${sNum}/3`;
      this.cpLabelEl.textContent = `CP ${sNum}/3`;
      this.objectiveSubEl.textContent =
        sNum === 1 ? 'Ascend Dharma Rooftops' : sNum === 2 ? 'Breach Industrial Shaft' : 'Clear Reactor Summit';
      for (let i = 0; i < this.cpSegments.length; i++) {
        this.cpSegments[i].style.background = i <= world.currentSector ? 'var(--cyan)' : 'var(--steel)';
      }
    }

    if (player.deaths !== this.prevDeaths) {
      this.prevDeaths = player.deaths;
    }

    if (player.hasGrappleTarget) {
      if (!this.prevGrappleVisible) {
        this.grappleBracketEl.style.display = 'flex';
        this.grappleStatusEl.textContent = 'LOCKED';
        this.grappleStatusEl.style.color = 'var(--yellow)';
        this.prevGrappleVisible = true;
      }
      const dx = player.grappleAnchorX - player.posX;
      const dy = player.grappleAnchorY - (player.posY + player.eyeHeight);
      const dz = player.grappleAnchorZ - player.posZ;
      const dist = `${Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz))} m`;
      if (dist !== this.prevGrappleDist) {
        this.grappleDistEl.textContent = dist;
        this.prevGrappleDist = dist;
      }
    } else if (this.prevGrappleVisible) {
      this.grappleBracketEl.style.display = 'none';
      this.grappleStatusEl.textContent = 'SCANNING';
      this.grappleStatusEl.style.color = 'var(--text-dim)';
      this.prevGrappleVisible = false;
    }
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'flex' : 'none';
  }
}
