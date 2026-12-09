import './ui/styles/tokens.css';
import { GameRenderer } from './render/Renderer';
import { FPPCamera } from './render/Camera';
import { CyberKatana } from './render/Katana';
import { GunnerWeapon } from './render/GunnerWeapon';
import { World } from './sim/World';
import { LevelBuilder } from './render/LevelBuilder';
import { PointerLook } from './input/PointerLook';
import { InputSampler } from './input/InputSampler';
import { GamepadInput, GAMEPAD_MENU } from './input/GamepadInput';
import { TouchController } from './ui/controls/TouchController';
import { MobilePlatform } from './ui/MobilePlatform';
import { AudioEngine } from './audio/AudioEngine';
import { Hud } from './ui/hud/Hud';
import { TutorialSystem } from './ui/tutorial/Tutorial';
import { GameLoop } from './core/Loop';
import { EventBus } from './core/EventBus';
import { Config, DIFFICULTY_PROFILES, DifficultyMode } from './core/Config';
import { MathUtil } from './core/MathUtil';
import { HeroClass } from './sim/PlayerStates';
import {
  LEVELS,
  CampaignProgress,
  buildLevelById,
  findLevelById,
  getAllPlayableLevels,
  isLevelUnlocked,
  markLevelCleared
} from './levels/levels';
import { MP_LEVELS } from './levels/multiplayerLevels';
import { MultiplayerClient } from './net/MultiplayerClient';
import { RemoteRunnerRenderer } from './render/RemoteRunnerRenderer';
import { MultiplayerOverlay } from './ui/overlays/MultiplayerOverlay';
import { StoryCinematic, StoryMode } from './render/StoryCinematic';
import { GameOverlays, GameSettings, loadGameSettings } from './ui/overlays/Overlays';

const STORAGE_KEY = 'ghostloop_progress_v2';

function loadProgress(): CampaignProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('ghostloop_progress_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CampaignProgress>;
      return {
        tutorialDone: parsed.tutorialDone === true,
        unlockedAll: parsed.unlockedAll === true,
        clearedLevels: Array.isArray(parsed.clearedLevels) ? parsed.clearedLevels : [],
        bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
        bestRanks: parsed.bestRanks && typeof parsed.bestRanks === 'object' ? parsed.bestRanks : {}
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { tutorialDone: false, unlockedAll: false, clearedLevels: [], bestTimes: {}, bestRanks: {} };
}

function saveProgress(state: CampaignProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

function main() {
  const progress = loadProgress();
  const settings = loadGameSettings();
  let currentLevelIdx = 0;
  let currentLevelId = LEVELS[0].id;
  let selectedHeroClass: HeroClass = 'blade';
  let hasStartedRun = false;
  let isMultiplayerMatch = false;

  // 1. Core Systems Initialization
  const renderer = new GameRenderer();
  renderer.setGraphicsQuality(settings.graphicsQuality);
  document.body.appendChild(renderer.domElement);

  const camera = new FPPCamera();
  const katana = new CyberKatana();
  camera.camera.add(katana.group);
  const gunnerWeapon = new GunnerWeapon(renderer.scene);
  camera.camera.add(gunnerWeapon.group);
  renderer.attachCamera(camera.camera);

  const world = new World();
  world.deferRespawnOnDeath = true;
  world.player.heroClass = selectedHeroClass;
  const levelBuilder = new LevelBuilder(renderer.scene);
  const remoteRunners = new RemoteRunnerRenderer();
  renderer.scene.add(remoteRunners.group);
  const mpClient = new MultiplayerClient();
  const look = new PointerLook();
  const input = new InputSampler();
  const gamepad = new GamepadInput();
  const audio = new AudioEngine();
  const hud = new Hud();
  const tutorial = new TutorialSystem(!progress.tutorialDone);
  const seenIntros = new Set<string>();
  let touchController!: TouchController;
  let story: StoryCinematic;
  let loop: GameLoop;

  let lastShotPacketTick = -999;
  let lastShotEndX = 0;
  let lastShotEndY = 0;
  let lastShotEndZ = 0;

  const applySettings = (s: GameSettings) => {
    look.sensitivity = 0.0022 * s.sensitivityScale;
    camera.baseFov = s.fov;
    audio.setVolumes(s.musicVol, s.sfxVol);
    audio.setNarrationEnabled(s.narrationEnabled);
    renderer.bloomEnabled = s.bloomEnabled;
    renderer.setGraphicsQuality(s.graphicsQuality);
    world.applyDifficulty(s.difficulty);
    if (overlays) {
      overlays.setDifficulty(s.difficulty);
    }
    syncMenuDifficulty();
  };

  let overlays!: GameOverlays;
  let menuDiffRowEl: HTMLElement | null = null;
  let menuDiffDescEl: HTMLElement | null = null;

  const syncMenuDifficulty = () => {
    if (!menuDiffRowEl || !menuDiffDescEl) return;
    const prof = DIFFICULTY_PROFILES[settings.difficulty];
    menuDiffDescEl.textContent = `${prof.playerMaxHp} HP · ${prof.bossMaxHp} Boss Cores · +${prof.healAmount} Heal${prof.label === 'HARD' ? ' · Extra Guards' : ''}`;
    const btns = menuDiffRowEl.querySelectorAll('.menu-diff-btn');
    btns.forEach((b) => {
      const el = b as HTMLElement;
      const d = el.dataset.diff as DifficultyMode;
      const active = d === settings.difficulty;
      const accent = d === 'easy' ? '#22FF9A' : d === 'hard' ? '#FF2848' : '#00F0FF';
      el.style.borderColor = active ? accent : 'rgba(124,141,168,0.35)';
      el.style.color = active ? accent : '#8A9BB8';
      el.style.background = active ? (d === 'easy' ? 'rgba(34,255,154,0.16)' : d === 'hard' ? 'rgba(255,40,72,0.18)' : 'rgba(0,240,255,0.16)') : 'rgba(10,18,30,0.82)';
    });
  };
  applySettings(settings);

  const playIntroForLevel = (id: string) => {
    const sp = world.getSectorSpawn(0);
    seenIntros.add(id);
    story.startIntro(id, sp.posX, sp.posY - 0.1, sp.posZ, sp.yaw);
  };

  const switchToLevelId = (id: string, triggerIntro: boolean = false) => {
    const desc = findLevelById(id) ?? LEVELS[0];
    currentLevelId = desc.id;
    const soloIdx = LEVELS.findIndex((l) => l.id === desc.id);
    if (soloIdx >= 0) currentLevelIdx = soloIdx;
    if (overlays) {
      overlays.hideDeath();
    }
    hud.setVisible(true);
    world.player.heroClass = selectedHeroClass;
    buildLevelById(world, desc.id, settings.difficulty);
    renderer.setAtmospherePreset(desc.id);
    levelBuilder.build(world);
    const sp = world.getSectorSpawn(0);
    world.respawnAt(sp.posX, sp.posY, sp.posZ, sp.yaw);
    world.player.heroClass = selectedHeroClass;
    hud.setLevelTitle(desc.name);
    renderer.renderer.compile(renderer.scene, camera.camera);
    if (triggerIntro && !isMultiplayerMatch && !desc.id.startsWith('MP') && !seenIntros.has(desc.id)) {
      playIntroForLevel(desc.id);
    }
  };

  const switchLevel = (idx: number, triggerIntro: boolean = false) => {
    currentLevelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
    switchToLevelId(LEVELS[currentLevelIdx].id, triggerIntro);
  };

  // 2. Build Initial Level
  switchLevel(0);

  // 3. Pointer Lock & Right-Click Menu Prevention
  look.attach(renderer.domElement);
  const preventContextMenu = (e: Event) => e.preventDefault();
  window.addEventListener('contextmenu', preventContextMenu, { capture: true });
  document.addEventListener('contextmenu', preventContextMenu, { capture: true });
  renderer.domElement.addEventListener('contextmenu', preventContextMenu);

  EventBus.on('PlayerSpawned', (p) => {
    look.yaw = p.yaw;
    look.pitch = 0;
  });

  EventBus.on('GunShotFired', (p) => {
    gunnerWeapon.triggerShot(p.originX, p.originY, p.originZ, p.endX, p.endY, p.endZ, p.hit);
    lastShotPacketTick = world.tickCount;
    lastShotEndX = p.endX;
    lastShotEndY = p.endY;
    lastShotEndZ = p.endZ;
    if (mpClient.room?.mode === 'duel') {
      const sinY = MathUtil.sin(look.yaw);
      const cosY = MathUtil.cos(look.yaw);
      const cosP = MathUtil.cos(look.pitch);
      const sinP = MathUtil.sin(look.pitch);
      const dx = -sinY * cosP;
      const dy = sinP;
      const dz = -cosY * cosP;
      const hitTarget = remoteRunners.raycastDuelTarget(
        p.originX,
        p.originY,
        p.originZ,
        dx,
        dy,
        dz,
        Config.gunMaxRange,
        world.grid,
        currentLevelId
      );
      if (hitTarget) {
        mpClient.sendPvpHit(hitTarget, 50, 'gunner', 0);
      }
    }
  });

  EventBus.on('GunEmpty', () => {
    gunnerWeapon.triggerEmpty();
  });

  EventBus.on('SlashFired', (p) => {
    if (world.player.heroClass === 'gunner') {
      gunnerWeapon.triggerBash();
    }
    if (mpClient.room?.mode === 'duel') {
      const fwdX = -MathUtil.sin(look.yaw);
      const fwdZ = -MathUtil.cos(look.yaw);
      const targets = remoteRunners.findDuelSlashTargets(
        world.player.posX,
        world.player.posY,
        world.player.posZ,
        fwdX,
        fwdZ,
        currentLevelId
      );
      for (let t = 0; t < targets.length; t++) {
        mpClient.sendPvpHit(targets[t], world.player.heroClass === 'gunner' ? 35 : 55, world.player.heroClass, p.style);
      }
    }
  });

  EventBus.on('BossDamaged', (p) => {
    if (mpClient.room?.mode === 'coop') {
      mpClient.sendBossHit(currentLevelId, p.id, p.hp, p.maxHp);
    }
  });

  // Sequential level clear progression (01 -> 02 -> 03 -> 04 -> 05 Boss), PB records, & MP Finish
  EventBus.on('SectorCleared', (p) => {
    const lvl = findLevelById(currentLevelId) ?? LEVELS[currentLevelIdx];
    const bestTimes = progress.bestTimes || (progress.bestTimes = {});
    const bestRanks = progress.bestRanks || (progress.bestRanks = {});
    const prevBest = bestTimes[lvl.id];
    const isNewBest = prevBest === undefined || p.time < prevBest;
    if (isNewBest) {
      bestTimes[lvl.id] = p.time;
      bestRanks[lvl.id] = p.rank;
    }

    if (mpClient.room) {
      mpClient.sendFinished(p.time, world.enemies.getKilledCount(), world.player.deaths, lvl.id);
    }

    if (!lvl.id.startsWith('MP')) {
      markLevelCleared(progress, lvl.id);
      saveProgress(progress);
      tutorial.setEnabled(false);
    } else {
      saveProgress(progress);
    }
    renderLevelButtons();

    if (lvl.id === 'L5' && !isMultiplayerMatch) {
      clickOverlay.style.display = 'none';
      overlays.hidePause();
      overlays.hideResults();
      look.exitLock();
      loop.isPaused = false;
      story.startOutro(0, 10.0, -172.0, {
        time: p.time,
        rank: p.rank,
        deaths: world.player.deaths
      });
    } else {
      loop.isPaused = true;
      look.exitLock();
      overlays.showResults({
        levelId: lvl.id,
        levelName: lvl.name,
        time: p.time,
        parTime: world.parTimeSec,
        score: p.score,
        flowPct: p.flowPct,
        deaths: p.deaths,
        rank: p.rank,
        isNewBest,
        bestTime: bestTimes[lvl.id],
        hasNextLevel: !lvl.id.startsWith('MP') && isLevelUnlocked(progress, (currentLevelIdx + 1) % LEVELS.length)
      });
    }
    syncInputModeUi();
  });

  // Trigger dramatic Death Screen whenever killed (before checkpoint respawn)
  EventBus.on('PlayerDeathScreen', (p) => {
    if (story.isActive) return;
    hud.setVisible(false);
    overlays.hidePause();
    overlays.hideResults();
    overlays.showDeath(p);
    loop.isPaused = true;
    look.exitLock();
    syncInputModeUi();
  });

  // Trigger dramatic Game Over sequence on 3rd Boss Fight Death & restart Boss level from Sector 01
  EventBus.on('BossGameOver', () => {
    overlays.hideDeath();
    hud.setVisible(true);
    const sp0 = world.getSectorSpawn(0);
    story.startGameOver(sp0.posX, sp0.posY - 0.1, sp0.posZ, sp0.yaw);
  });

  // PerfOverlay toggled with Backtick (`)
  const perfBox = document.createElement('div');
  perfBox.style.cssText = 'position:fixed;top:12px;left:12px;z-index:200;background:rgba(5,10,18,0.88);border:1px solid #00F0FF;padding:8px 12px;font-family:var(--font-mono);font-size:11px;color:#00F0FF;display:none;pointer-events:none;line-height:1.45;';
  document.body.appendChild(perfBox);
  let perfVisible = false;
  let perfAccum = 0;
  let avgFrameMs = 16.6;
  let avgSimMs = 0.2;

  // Start / Level Select Overlay (Clean viewport-fitted cockpit menu)
  const clickOverlay = document.createElement('div');
  clickOverlay.id = 'click-overlay';
  clickOverlay.className = 'gl-scrollable-overlay';
  clickOverlay.style.cssText = `
    position: fixed; inset: 0; z-index: 100;
    display: flex; align-items: center; justify-content: center;
    background: rgba(4,10,18,0.82);
    font-family: var(--font-head);
  `;
  clickOverlay.innerHTML = `
    <div id="click-overlay-card" class="chamfer gl-modal-card" style="width:min(920px,95vw);background:rgba(8,15,28,0.94);border:1px solid rgba(0,240,255,0.45);padding:20px 24px;display:flex;flex-direction:column;gap:14px;">
      <!-- Header -->
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid rgba(0,240,255,0.22);padding-bottom:10px;">
        <div>
          <h1 class="gl-menu-title" style="margin:0;font-size:38px;line-height:1;font-weight:700;color:#E8F1FF;letter-spacing:0.16em;text-shadow:-2px 0 #00F0FF,2px 0 #FF2E88;">GHOSTLOOP</h1>
          <div id="overlay-sub" style="font-family:var(--font-mono);font-size:11px;color:#8CE8FF;letter-spacing:0.14em;margin-top:4px;">PARKOUR · COMBAT · MULTIPLAYER</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span id="menu-ctrl-badge" style="display:none;border:1px solid #22FF9A;background:rgba(34,255,154,0.14);padding:6px 10px;color:#22FF9A;font-family:var(--font-mono);font-size:10px;font-weight:700;">CONTROLLER READY</span>
          <button id="menu-fs-btn" type="button" class="chamfer" style="border:1px solid rgba(0,240,255,0.55);background:rgba(0,240,255,0.14);padding:7px 10px;color:#9EE8FF;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">FULLSCREEN</button>
          <button id="unlock-btn" type="button" class="chamfer" style="border:1px solid rgba(230,255,0,0.5);background:rgba(230,255,0,0.10);padding:7px 10px;color:#E6FF00;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">UNLOCK ALL</button>
          <button id="open-settings-btn" type="button" class="chamfer" style="border:1px solid rgba(0,240,255,0.45);background:rgba(0,240,255,0.10);padding:7px 10px;color:#00F0FF;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">SETTINGS</button>
        </div>
      </div>

      <!-- Loadout Row: Hero + Difficulty -->
      <div class="gl-menu-grid-2" style="display:grid;grid-template-columns:1.2fr 1fr;gap:12px;">
        <div style="background:rgba(12,22,38,0.75);border:1px solid rgba(124,141,168,0.28);padding:10px 12px;">
          <div style="font-family:var(--font-mono);font-size:10px;color:#9BB0CE;letter-spacing:0.12em;margin-bottom:8px;">CHARACTER</div>
          <div id="menu-hero-row" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="menu-hero-btn chamfer" data-hero="blade" style="border:1px solid #00F0FF;background:rgba(0,240,255,0.16);padding:8px 10px;text-align:left;color:#00F0FF;cursor:pointer;font-family:var(--font-mono);">
              <div style="font-size:12px;font-weight:700;">BLADE</div>
              <div style="font-size:10px;opacity:0.85;margin-top:2px;">Katana · Infinite</div>
            </button>
            <button class="menu-hero-btn chamfer" data-hero="gunner" style="border:1px solid rgba(124,141,168,0.35);background:rgba(10,18,30,0.82);padding:8px 10px;text-align:left;color:#8A9BB8;cursor:pointer;font-family:var(--font-mono);">
              <div style="font-size:12px;font-weight:700;">GUNNER</div>
              <div style="font-size:10px;opacity:0.85;margin-top:2px;">28m Rail · Ammo</div>
            </button>
          </div>
        </div>

        <div style="background:rgba(12,22,38,0.75);border:1px solid rgba(124,141,168,0.28);padding:10px 12px;display:flex;flex-direction:column;justify-content:space-between;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <span style="font-family:var(--font-mono);font-size:10px;color:#9BB0CE;letter-spacing:0.12em;">DIFFICULTY</span>
            <span id="menu-diff-desc" style="font-family:var(--font-mono);font-size:10px;color:#8CE8FF;">150 HP</span>
          </div>
          <div id="menu-diff-row" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            <button class="menu-diff-btn chamfer" data-diff="easy" style="border:1px solid;padding:9px 6px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">EASY</button>
            <button class="menu-diff-btn chamfer" data-diff="normal" style="border:1px solid;padding:9px 6px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">NORMAL</button>
            <button class="menu-diff-btn chamfer" data-diff="hard" style="border:1px solid;padding:9px 6px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;">HARD</button>
          </div>
        </div>
      </div>

      <!-- Map Tabs + Single Row Grid -->
      <div>
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <button id="tab-campaign-btn" class="chamfer" style="padding:6px 14px;border:1px solid #00F0FF;background:rgba(0,240,255,0.16);color:#00F0FF;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">CAMPAIGN (01–05)</button>
          <button id="tab-mega-btn" class="chamfer" style="padding:6px 14px;border:1px solid rgba(124,141,168,0.35);background:rgba(10,18,30,0.82);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">MEGA-MAPS (MP1–MP3)</button>
        </div>
        <div id="level-cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;"></div>
      </div>

      <!-- Primary Actions -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <button id="engage-btn" class="chamfer" style="border:1px solid #00F0FF;background:rgba(0,240,255,0.20);padding:13px 16px;color:#00F0FF;cursor:pointer;font-family:var(--font-head);font-size:17px;font-weight:700;letter-spacing:0.14em;">
          PLAY SOLO
        </button>
        <button id="mp-open-btn" class="chamfer" style="border:1px solid #22FF9A;background:rgba(34,255,154,0.16);padding:13px 16px;color:#9EFFD4;cursor:pointer;font-family:var(--font-head);font-size:17px;font-weight:700;letter-spacing:0.14em;">
          MULTIPLAYER ROOMS
        </button>
      </div>

      <!-- Concise Controls Strip -->
      <div id="menu-controls-hint" style="font-family:var(--font-mono);font-size:11px;color:#7C93B4;text-align:center;border-top:1px solid rgba(124,141,168,0.2);padding-top:10px;line-height:1.45;">
        WASD Move · SPACE Jump / Wall-Run · C Slide · SHIFT Dash · E Grapple · LMB Block · RMB Attack · Q Slow-Mo
      </div>
    </div>
  `;
  document.body.appendChild(clickOverlay);
  const menuFsBtn = document.getElementById('menu-fs-btn')!;
  const menuCtrlBadge = document.getElementById('menu-ctrl-badge')!;
  const menuControlsHintEl = document.getElementById('menu-controls-hint')!;

  let activeMapTab: 'campaign' | 'mega' = 'campaign';
  const tabCampaignBtn = document.getElementById('tab-campaign-btn')!;
  const tabMegaBtn = document.getElementById('tab-mega-btn')!;
  const syncMapTabs = () => {
    const isCamp = activeMapTab === 'campaign';
    tabCampaignBtn.style.borderColor = isCamp ? '#00F0FF' : 'rgba(124,141,168,0.35)';
    tabCampaignBtn.style.color = isCamp ? '#00F0FF' : '#9BB0CE';
    tabCampaignBtn.style.background = isCamp ? 'rgba(0,240,255,0.16)' : 'rgba(10,18,30,0.82)';
    tabMegaBtn.style.borderColor = !isCamp ? '#22FF9A' : 'rgba(124,141,168,0.35)';
    tabMegaBtn.style.color = !isCamp ? '#22FF9A' : '#9BB0CE';
    tabMegaBtn.style.background = !isCamp ? 'rgba(34,255,154,0.16)' : 'rgba(10,18,30,0.82)';
  };
  tabCampaignBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    activeMapTab = 'campaign';
    syncMapTabs();
    renderLevelButtons();
  });
  tabMegaBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    activeMapTab = 'mega';
    syncMapTabs();
    renderLevelButtons();
  });

  menuDiffRowEl = document.getElementById('menu-diff-row')!;
  menuDiffDescEl = document.getElementById('menu-diff-desc')!;
  menuDiffRowEl.querySelectorAll('.menu-diff-btn').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const d = (btn as HTMLElement).dataset.diff as DifficultyMode;
      settings.difficulty = d;
      applySettings(settings);
    });
  });
  syncMenuDifficulty();

  const levelCardsEl = document.getElementById('level-cards')!;
  const engageBtn = document.getElementById('engage-btn')!;
  const mpOpenBtn = document.getElementById('mp-open-btn')!;
  const unlockBtn = document.getElementById('unlock-btn')!;
  const openSettingsBtn = document.getElementById('open-settings-btn')!;
  const menuHeroRowEl = document.getElementById('menu-hero-row')!;

  const mpOverlay = new MultiplayerOverlay(mpClient, getAllPlayableLevels(), selectedHeroClass, 'MP1', {
    onCloseLobby: () => {
      clickOverlay.style.display = 'flex';
    },
    onClassOrMapChanged: (heroClass, mapId) => {
      selectedHeroClass = heroClass;
      world.player.heroClass = heroClass;
      syncMenuHero();
      if (!hasStartedRun && mapId) {
        switchToLevelId(mapId, false);
        renderLevelButtons();
      }
    }
  });

  const syncMenuHero = () => {
    menuHeroRowEl.querySelectorAll('.menu-hero-btn').forEach((btn) => {
      const el = btn as HTMLElement;
      const cls = el.dataset.hero as HeroClass;
      const active = cls === selectedHeroClass;
      const accent = cls === 'gunner' ? '#FFB822' : '#00F0FF';
      el.style.borderColor = active ? accent : 'rgba(124,141,168,0.4)';
      el.style.color = active ? accent : '#8A9BB8';
      el.style.background = active ? (cls === 'gunner' ? 'rgba(255,184,34,0.18)' : 'rgba(0,240,255,0.16)') : 'rgba(10,18,30,0.82)';
    });
  };
  menuHeroRowEl.querySelectorAll('.menu-hero-btn').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      selectedHeroClass = (btn as HTMLElement).dataset.hero === 'gunner' ? 'gunner' : 'blade';
      world.player.heroClass = selectedHeroClass;
      syncMenuHero();
      mpOverlay.setLocalSelection(selectedHeroClass, currentLevelId.startsWith('MP') ? currentLevelId : 'MP1');
    });
  });
  syncMenuHero();

  mpClient.onStatusChanged = (transport, ping) => mpOverlay.updateTransportStatus(transport, ping);
  mpClient.onError = (msg, code, roomCode) => mpOverlay.showError(msg, code, roomCode);
  mpClient.onRoomChanged = (room) => {
    mpOverlay.renderRoom(room);
    if (room) {
      const activeIds = new Set(room.players.map((p) => p.id));
      remoteRunners.pruneMissing(activeIds);
    } else {
      remoteRunners.clear();
      for (let i = 0; i < 6; i++) {
        world.setRemoteRunnerSlot(i, false, 0, 0, 0);
      }
      isMultiplayerMatch = false;
    }
  };
  mpClient.onRemoteState = (pkt) => {
    remoteRunners.ingestState(pkt);
  };
  mpClient.onPvpDamage = (pkt) => {
    const hurt = world.applyExternalDamage(pkt.dmg, `ELIMINATED BY ${pkt.attackerName}`, pkt.weapon === 'blade');
    if (hurt) {
      audio.playDamageHit();
      hud.showBanner(`HIT BY ${pkt.attackerName} (-${pkt.dmg} HP)`, '#FF3058', 1.2);
    } else {
      audio.playBlockClash();
      hud.showBanner(`PARRIED ${pkt.attackerName}!`, '#E6FF00', 0.9);
    }
  };
  mpClient.onBossSync = (pkt) => {
    if (pkt.mapId !== currentLevelId) return;
    const boss = world.enemies.getActiveBoss();
    if (boss && pkt.hp < boss.hp) {
      boss.hp = Math.max(0, pkt.hp);
      if (boss.hp === 0 && boss.hurtCooldownTicks === 0) {
        boss.hurtCooldownTicks = 1;
      }
    }
  };
  mpClient.onMatchStart = (room) => {
    isMultiplayerMatch = true;
    const me = room.players.find((p) => p.id === mpClient.selfId);
    if (me) {
      selectedHeroClass = me.heroClass;
    }
    const targetMapId = room.allowIndependentMaps && me?.mapId ? me.mapId : room.mapId;
    syncMenuHero();
    mpOverlay.hideLobby();
    mpOverlay.renderRoom(room);
    overlays.hidePause();
    overlays.hideResults();
    overlays.hideDeath();
    clickOverlay.style.display = 'none';
    hasStartedRun = true;
    switchToLevelId(targetMapId, false);
    loop.isPaused = false;
    audio.unlock();
    if (MobilePlatform.isTouchDevice()) {
      void MobilePlatform.enterFullscreenAndLandscape();
    }
    look.requestLock();
    syncInputModeUi();
    hud.showBanner(`ROOM ${room.code} // ${targetMapId} [${selectedHeroClass.toUpperCase()}]`, '#22FF9A', 2.4);
  };

  const exitMultiplayerSession = () => {
    if (mpClient.room) {
      mpClient.leaveRoom();
    }
    remoteRunners.clear();
    for (let i = 0; i < 6; i++) {
      world.setRemoteRunnerSlot(i, false, 0, 0, 0);
    }
    isMultiplayerMatch = false;
  };

  const shouldShowTouchControls = (): boolean => {
    if (settings.touchControlsMode === 'on') return true;
    if (settings.touchControlsMode === 'off') return false;
    return MobilePlatform.isTouchDevice() && !gamepad.connected;
  };

  const isGameplayActive = (): boolean =>
    hasStartedRun &&
    !loop?.isPaused &&
    !story?.isActive &&
    !overlays?.isResultsOpen &&
    !overlays?.isDeathOpen &&
    !overlays?.isPauseOpen &&
    !mpOverlay.isLobbyOpen() &&
    clickOverlay.style.display === 'none';

  const syncInputModeUi = () => {
    const touchActive = shouldShowTouchControls();
    const gpActive = gamepad.connected;
    look.allowUnlockedInput = touchActive || gpActive || MobilePlatform.isTouchDevice();
    touchController.setVisible(touchActive && isGameplayActive());
    hud.setTouchLabels(touchActive);
    tutorial.setTouchLayout(touchActive);
    document.body.classList.toggle('has-touch-controls', touchActive);
    document.body.classList.toggle('has-gamepad', gpActive);
    const fsActive = MobilePlatform.isFullscreen() || MobilePlatform.isStandalonePwa();
    overlays.setFullscreenLabel(fsActive);
    menuFsBtn.textContent = fsActive ? 'EXIT FS' : 'FULLSCREEN';
    menuCtrlBadge.style.display = gpActive ? 'inline-block' : 'none';
    menuControlsHintEl.textContent = gpActive
      ? 'CONTROLLER // L-Stick Move · R-Stick Aim · LB/A Jump · RB Dash · B Slide · Y Grab · LT Block · RT Attack · X Slow-Mo'
      : touchActive
        ? 'TOUCH // Left Stick Move · Right Swipe Look · SLASH/FIRE Drag-to-Aim · Tap Slide/Slow to Toggle · Fullscreen in Top Strip'
        : 'WASD Move · SPACE Jump / Wall-Run · C Slide · SHIFT Dash · E Grapple · LMB Block · RMB Attack · Q Slow-Mo';
  };

  const respawnToActiveCheckpoint = () => {
    if (overlays.isResultsOpen) overlays.hideResults();
    if (overlays.isPauseOpen) overlays.hidePause();
    if (overlays.isDeathOpen) overlays.hideDeath();
    if (world.awaitingRespawn) {
      world.confirmRespawn();
    }
    if (world.isLevelComplete) {
      world.isLevelComplete = false;
      world.currentSector = 0;
      world.tickCount = 0;
      world.highFlowTicks = 0;
      world.levelDeaths = 0;
      world.bossFightDeaths = 0;
      for (const cp of world.checkpoints) cp.isReached = false;
    }
    const sp = world.getSectorSpawn(world.currentSector);
    world.respawnAt(sp.posX, sp.posY, sp.posZ, sp.yaw);
    hud.setVisible(true);
    if (hasStartedRun) {
      loop.isPaused = false;
      look.requestLock();
    }
    syncInputModeUi();
  };

  overlays = new GameOverlays(settings, {
    onSettingsChanged: (nextSettings) => {
      Object.assign(settings, nextSettings);
      applySettings(settings);
      syncInputModeUi();
    },
    onToggleFullscreen: () => {
      void MobilePlatform.toggleFullscreen().then(() => syncInputModeUi());
    },
    onResume: () => {
      hasStartedRun = true;
      loop.isPaused = false;
      audio.unlock();
      if (MobilePlatform.isTouchDevice()) {
        void MobilePlatform.enterFullscreenAndLandscape();
      }
      look.requestLock();
      clickOverlay.style.display = 'none';
      syncInputModeUi();
    },
    onRespawn: () => {
      hasStartedRun = true;
      overlays.hideDeath();
      world.confirmRespawn();
      hud.setVisible(true);
      clickOverlay.style.display = 'none';
      loop.isPaused = false;
      audio.unlock();
      look.requestLock();
      syncInputModeUi();
    },
    onRestart: () => {
      hasStartedRun = true;
      world.isLevelComplete = false;
      world.currentSector = 0;
      world.tickCount = 0;
      world.highFlowTicks = 0;
      world.levelDeaths = 0;
      world.bossFightDeaths = 0;
      for (const cp of world.checkpoints) cp.isReached = false;
      const sp = world.getSectorSpawn(0);
      world.respawnAt(sp.posX, sp.posY, sp.posZ, sp.yaw);
      clickOverlay.style.display = 'none';
      loop.isPaused = false;
      audio.unlock();
      look.requestLock();
      syncInputModeUi();
    },
    onMainMenu: () => {
      exitMultiplayerSession();
      hasStartedRun = false;
      if (world.awaitingRespawn) {
        world.confirmRespawn();
      }
      hud.setVisible(true);
      loop.isPaused = true;
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
      syncInputModeUi();
    },
    onNextLevel: () => {
      const nextIdx = (currentLevelIdx + 1) % LEVELS.length;
      if (isLevelUnlocked(progress, nextIdx)) {
        hasStartedRun = true;
        clickOverlay.style.display = 'none';
        loop.isPaused = false;
        audio.unlock();
        look.requestLock();
        switchLevel(nextIdx, true);
        renderLevelButtons();
        syncInputModeUi();
      }
    }
  });
  touchController = new TouchController(look, {
    onPause: () => {
      if (!hasStartedRun || story.isActive) return;
      loop.isPaused = true;
      overlays.showPause();
      syncInputModeUi();
    },
    onToggleFullscreen: () => {
      void MobilePlatform.toggleFullscreen().then(() => syncInputModeUi());
    },
    onRespawn: () => {
      respawnToActiveCheckpoint();
    }
  });
  applySettings(settings);
  syncInputModeUi();

  MobilePlatform.onViewportChange(() => {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    renderer.handleViewportResize(vw, vh);
    camera.onResize(vw, vh);
    syncInputModeUi();
  });

  function renderLevelButtons() {
    levelCardsEl.innerHTML = '';
    if (currentLevelId.startsWith('MP') && activeMapTab !== 'mega') {
      activeMapTab = 'mega';
    }
    syncMapTabs();

    if (activeMapTab === 'campaign') {
      for (let i = 0; i < LEVELS.length; i++) {
        const lvl = LEVELS[i];
        const unlocked = isLevelUnlocked(progress, i);
        const cleared = progress.clearedLevels.includes(lvl.id);
        const selected = currentLevelId === lvl.id;
        const isBoss = i === LEVELS.length - 1;
        const badge = !unlocked
          ? (isBoss ? 'LOCKED · 01–04' : 'LOCKED')
          : selected
            ? 'SELECTED'
            : cleared
              ? 'CLEARED ✓'
              : isBoss
                ? 'BOSS'
                : 'READY';
        const bestTime = progress.bestTimes?.[lvl.id];
        const bestRank = progress.bestRanks?.[lvl.id];
        const subText = bestTime !== undefined ? `${bestTime.toFixed(2)}s [${bestRank || 'S'}]` : lvl.subtitle;

        const card = document.createElement('button');
        card.className = 'chamfer';
        card.style.cssText = `
          padding: 11px 12px; text-align: left; cursor: ${unlocked ? 'pointer' : 'not-allowed'};
          background: ${selected ? (isBoss ? 'rgba(255,80,24,0.20)' : 'rgba(0,240,255,0.16)') : 'rgba(12,20,34,0.85)'};
          border: 1px solid ${selected ? (isBoss ? '#FF5A18' : '#00F0FF') : unlocked ? 'rgba(124,141,168,0.35)' : 'rgba(124,141,168,0.18)'};
          color: ${unlocked ? '#E8F1FF' : '#58677E'}; font-family: var(--font-head);
        `;
        card.innerHTML = `
          <div style="font-size:10px;font-weight:700;letter-spacing:0.10em;color:${selected ? (isBoss ? '#FF8040' : '#00F0FF') : unlocked ? (isBoss ? '#FF6A28' : '#E6FF00') : '#58677E'};">
            ${badge}
          </div>
          <div style="font-size:13px;font-weight:700;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${lvl.name}</div>
          <div style="font-family:var(--font-mono);font-size:10px;color:${bestTime !== undefined ? '#E6FF00' : '#7C8DA8'};margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${subText}</div>
        `;
        if (unlocked) {
          card.addEventListener('click', (ev) => {
            ev.stopPropagation();
            isMultiplayerMatch = false;
            switchLevel(i);
            renderLevelButtons();
          });
        }
        levelCardsEl.appendChild(card);
      }
    } else {
      for (let m = 0; m < MP_LEVELS.length; m++) {
        const mlvl = MP_LEVELS[m];
        const selected = currentLevelId === mlvl.id;
        const card = document.createElement('button');
        card.className = 'chamfer';
        card.style.cssText = `
          padding: 12px 14px; text-align: left; cursor: pointer;
          background: ${selected ? 'rgba(34,255,154,0.18)' : 'rgba(12,22,32,0.88)'};
          border: 1px solid ${selected ? '#22FF9A' : 'rgba(34,255,154,0.38)'};
          color: #E8F1FF; font-family: var(--font-head);
        `;
        card.innerHTML = `
          <div style="font-size:10px;font-weight:700;letter-spacing:0.10em;color:${selected ? '#22FF9A' : '#9EFFD4'};">
            ${selected ? 'SELECTED MEGA-MAP' : '7 SECTORS · 36+ ENEMIES'}
          </div>
          <div style="font-size:14px;font-weight:700;margin-top:4px;">${mlvl.name}</div>
          <div style="font-family:var(--font-mono);font-size:10px;color:#8CE8C8;margin-top:4px;">${mlvl.subtitle}</div>
        `;
        card.addEventListener('click', (ev) => {
          ev.stopPropagation();
          isMultiplayerMatch = false;
          switchToLevelId(mlvl.id);
          renderLevelButtons();
        });
        levelCardsEl.appendChild(card);
      }
    }

    unlockBtn.style.display = progress.unlockedAll ? 'none' : 'inline-block';
  }

  let dismissedByEsc = false;

  story = new StoryCinematic(renderer.scene, (mode: StoryMode) => {
    hud.setVisible(true);
    if ((mode === 'intro' || mode === 'gameover') && !dismissedByEsc) {
      loop.isPaused = false;
      if (!look.isLocked && !look.allowUnlockedInput) {
        look.requestLock();
        window.setTimeout(() => {
          if (!look.isLocked && !look.allowUnlockedInput && !story.isActive && !overlays.isResultsOpen) {
            loop.isPaused = true;
            overlays.showPause();
            syncInputModeUi();
          }
        }, 80);
      }
    } else {
      dismissedByEsc = false;
      loop.isPaused = true;
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
    }
    syncInputModeUi();
  });

  renderLevelButtons();

  const engageGame = () => {
    hasStartedRun = true;
    world.player.heroClass = selectedHeroClass;
    if (world.isLevelComplete) {
      switchToLevelId(currentLevelId);
    }
    overlays.hideResults();
    overlays.hidePause();
    overlays.hideDeath();
    mpOverlay.hideLobby();
    hud.setVisible(true);
    audio.unlock();
    if (MobilePlatform.isTouchDevice()) {
      void MobilePlatform.enterFullscreenAndLandscape();
    }
    look.requestLock();
    clickOverlay.style.display = 'none';
    loop.isPaused = false;
    if (!isMultiplayerMatch && !currentLevelId.startsWith('MP') && !seenIntros.has(currentLevelId)) {
      playIntroForLevel(currentLevelId);
    }
    syncInputModeUi();
  };

  engageBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    exitMultiplayerSession();
    engageGame();
  });

  mpOpenBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    clickOverlay.style.display = 'none';
    mpOverlay.setLocalSelection(selectedHeroClass, currentLevelId.startsWith('MP') ? currentLevelId : 'MP1');
    mpOverlay.showLobby();
    syncInputModeUi();
  });

  menuFsBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    void MobilePlatform.toggleFullscreen().then(() => syncInputModeUi());
  });

  // Auto-open Custom Room Join UI when visiting a shared Vercel ?room=CODE invite URL
  const inviteRoomParam = new URLSearchParams(window.location.search).get('room');
  if (inviteRoomParam && inviteRoomParam.trim().length >= 4) {
    clickOverlay.style.display = 'none';
    mpOverlay.prefillJoinCode(inviteRoomParam);
    mpOverlay.showLobby();
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // ignore URL cleanup failures
    }
  }

  unlockBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    progress.unlockedAll = true;
    progress.tutorialDone = true;
    saveProgress(progress);
    tutorial.setEnabled(false);
    renderLevelButtons();
  });

  openSettingsBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    overlays.showPause();
    syncInputModeUi();
  });

  look.onLockLost(() => {
    if (look.allowUnlockedInput) {
      return;
    }
    if (story.isActive) {
      if (story.mode === 'intro' || story.mode === 'gameover') {
        dismissedByEsc = true;
        story.stop();
      }
      return;
    }
    if (overlays.isResultsOpen || overlays.isDeathOpen || mpOverlay.isLobbyOpen() || clickOverlay.style.display === 'flex') {
      return;
    }
    if (hasStartedRun) {
      loop.isPaused = true;
      overlays.showPause();
      syncInputModeUi();
    } else {
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
      syncInputModeUi();
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (story.isActive) {
      if (e.code === 'Escape' || e.code === 'Space') {
        story.stop();
      }
      return;
    }

    if (overlays.isDeathOpen) {
      if ((e.code === 'Space' || e.code === 'KeyR' || e.code === 'Enter') && !e.repeat && overlays.isDeathConfirmReady) {
        e.preventDefault();
        overlays.hideDeath();
        world.confirmRespawn();
        hud.setVisible(true);
        loop.isPaused = false;
        audio.unlock();
        look.requestLock();
      } else if (e.code === 'Escape') {
        overlays.hideDeath();
        exitMultiplayerSession();
        hasStartedRun = false;
        world.confirmRespawn();
        hud.setVisible(true);
        loop.isPaused = true;
        renderLevelButtons();
        clickOverlay.style.display = 'flex';
        syncInputModeUi();
      }
      return;
    }

    if (e.code === 'Escape') {
      if (overlays.isPauseOpen) {
        overlays.hidePause();
        if (hasStartedRun) {
          loop.isPaused = false;
          look.requestLock();
        }
        syncInputModeUi();
      } else if (isGameplayActive() && look.allowUnlockedInput) {
        loop.isPaused = true;
        overlays.showPause();
        syncInputModeUi();
      }
      return;
    }

    if (e.code === 'KeyR') {
      respawnToActiveCheckpoint();
    } else if (e.code === 'KeyN') {
      const nextIdx = (currentLevelIdx + 1) % LEVELS.length;
      if (isLevelUnlocked(progress, nextIdx)) {
        overlays.hideResults();
        overlays.hidePause();
        loop.isPaused = false;
        switchLevel(nextIdx, true);
        renderLevelButtons();
        if (hasStartedRun) look.requestLock();
      }
    } else if (e.code === 'Digit1') {
      switchLevel(0, look.isLocked);
    } else if (e.code === 'Digit2' && isLevelUnlocked(progress, 1)) {
      switchLevel(1, look.isLocked);
    } else if (e.code === 'Digit3' && isLevelUnlocked(progress, 2)) {
      switchLevel(2, look.isLocked);
    } else if (e.code === 'Digit4' && isLevelUnlocked(progress, 3)) {
      switchLevel(3, look.isLocked);
    } else if (e.code === 'Digit5' && isLevelUnlocked(progress, 4)) {
      switchLevel(4, look.isLocked);
    } else if (e.code === 'KeyB') {
      renderer.bloomEnabled = !renderer.bloomEnabled;
    } else if (e.code === 'KeyM') {
      const muted = audio.toggleMuteMusic();
      hud.showBanner(muted ? 'MUSIC MUTED' : 'AMBIENT SYNTH ACTIVE', '#00F0FF', 1.1);
    } else if (e.code === 'Backquote') {
      perfVisible = !perfVisible;
      perfBox.style.display = perfVisible ? 'block' : 'none';
    }
  });

  window.addEventListener('resize', () => {
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    camera.onResize(vw, vh);
  });

  loop = new GameLoop(
    world,
    input,
    look,
    camera,
    katana,
    renderer,
    levelBuilder,
    hud,
    tutorial,
    (frameMs, simMs) => {
      if (!perfVisible) return;
      perfAccum += frameMs;
      avgFrameMs = avgFrameMs * 0.9 + frameMs * 0.1;
      avgSimMs = avgSimMs * 0.9 + simMs * 0.1;
      if (perfAccum >= 250) {
        const fps = Math.round(1000 / Math.max(1, avgFrameMs));
        const info = renderer.renderer.info.render;
        perfBox.textContent =
          `FPS: ${fps} | FRAME: ${avgFrameMs.toFixed(2)}ms | SIM: ${avgSimMs.toFixed(2)}ms\n` +
          `CALLS: ${info.calls} | TRIS: ${info.triangles} | POS: (${world.player.posX.toFixed(1)}, ${world.player.posY.toFixed(1)}, ${world.player.posZ.toFixed(1)})`;
        perfBox.style.whiteSpace = 'pre';
        perfAccum = 0;
      }
    },
    story,
    audio,
    (frameTime) => {
      gunnerWeapon.update(frameTime * world.timeScale, world.player);
      remoteRunners.update(frameTime, currentLevelId, world);
      if (mpClient.room) {
        const recentShot = world.tickCount - lastShotPacketTick <= 2;
        const p = world.player;
        mpClient.sendPlayerState({
          x: p.posX,
          y: p.posY,
          z: p.posZ,
          vx: p.velX,
          vy: p.velY,
          vz: p.velZ,
          yaw: look.yaw,
          pitch: look.pitch,
          pState: p.state,
          wallSide: p.wallSide,
          sector: world.currentSector,
          hp: p.hp,
          kills: world.enemies.getKilledCount(),
          deaths: p.deaths,
          heroClass: p.heroClass,
          mapId: currentLevelId,
          slashing: p.slashActiveTicks > 0,
          slashStyle: p.slashStyle,
          blocking: p.isBlocking,
          shooting: recentShot,
          shotEndX: lastShotEndX,
          shotEndY: lastShotEndY,
          shotEndZ: lastShotEndZ
        });
      }
    }
  );

  let prevGpConnected = false;
  const stepSelectedMenuMap = (delta: number) => {
    if (activeMapTab === 'mega') {
      const idx = MP_LEVELS.findIndex((m) => m.id === currentLevelId);
      const next = (Math.max(0, idx) + delta + MP_LEVELS.length) % MP_LEVELS.length;
      switchToLevelId(MP_LEVELS[next].id);
      renderLevelButtons();
    } else {
      let next = (currentLevelIdx + delta + LEVELS.length) % LEVELS.length;
      for (let tries = 0; tries < LEVELS.length; tries++) {
        if (isLevelUnlocked(progress, next)) break;
        next = (next + delta + LEVELS.length) % LEVELS.length;
      }
      if (isLevelUnlocked(progress, next)) {
        switchLevel(next);
        renderLevelButtons();
      }
    }
  };

  loop.onBeforeFrame = (frameDt) => {
    const playing = isGameplayActive();
    const gp = gamepad.poll(frameDt, settings.sensitivityScale, look, playing);
    if (gp.connected !== prevGpConnected) {
      prevGpConnected = gp.connected;
      syncInputModeUi();
    }

    const tc = touchController.sample();
    input.setExternalButtons(tc.heldMask | gp.heldMask, tc.pulseMask | gp.pulseMask);
    touchController.updateVisuals(
      world,
      settings.sensitivityScale,
      MobilePlatform.isFullscreen() || MobilePlatform.isStandalonePwa()
    );

    const mp = gp.menuPulse;
    if (mp !== GAMEPAD_MENU.NONE) {
      if (story.isActive) {
        if ((mp & (GAMEPAD_MENU.CONFIRM | GAMEPAD_MENU.BACK | GAMEPAD_MENU.PAUSE)) !== 0) {
          story.stop();
        }
      } else if (overlays.isDeathOpen && overlays.isDeathConfirmReady) {
        if ((mp & (GAMEPAD_MENU.CONFIRM | GAMEPAD_MENU.ALT)) !== 0) {
          overlays.hideDeath();
          world.confirmRespawn();
          hud.setVisible(true);
          loop.isPaused = false;
          audio.unlock();
          syncInputModeUi();
        } else if ((mp & GAMEPAD_MENU.BACK) !== 0) {
          overlays.hideDeath();
          exitMultiplayerSession();
          hasStartedRun = false;
          world.confirmRespawn();
          hud.setVisible(true);
          loop.isPaused = true;
          renderLevelButtons();
          clickOverlay.style.display = 'flex';
          syncInputModeUi();
        }
      } else if (overlays.isResultsOpen) {
        if ((mp & GAMEPAD_MENU.CONFIRM) !== 0) {
          overlays.hideResults();
          const nextIdx = (currentLevelIdx + 1) % LEVELS.length;
          if (!currentLevelId.startsWith('MP') && isLevelUnlocked(progress, nextIdx)) {
            hasStartedRun = true;
            clickOverlay.style.display = 'none';
            loop.isPaused = false;
            switchLevel(nextIdx, true);
            renderLevelButtons();
          } else {
            respawnToActiveCheckpoint();
          }
          syncInputModeUi();
        } else if ((mp & GAMEPAD_MENU.ALT) !== 0) {
          overlays.hideResults();
          respawnToActiveCheckpoint();
        } else if ((mp & GAMEPAD_MENU.BACK) !== 0) {
          overlays.hideResults();
          exitMultiplayerSession();
          hasStartedRun = false;
          loop.isPaused = true;
          renderLevelButtons();
          clickOverlay.style.display = 'flex';
          syncInputModeUi();
        }
      } else if (overlays.isPauseOpen) {
        if ((mp & (GAMEPAD_MENU.PAUSE | GAMEPAD_MENU.BACK)) !== 0) {
          overlays.hidePause();
          loop.isPaused = false;
          syncInputModeUi();
        } else if ((mp & GAMEPAD_MENU.ALT) !== 0) {
          overlays.hidePause();
          respawnToActiveCheckpoint();
        } else if ((mp & GAMEPAD_MENU.RESTART) !== 0) {
          overlays.hidePause();
          exitMultiplayerSession();
          hasStartedRun = false;
          loop.isPaused = true;
          renderLevelButtons();
          clickOverlay.style.display = 'flex';
          syncInputModeUi();
        }
      } else if (clickOverlay.style.display === 'flex' && !mpOverlay.isLobbyOpen()) {
        if ((mp & (GAMEPAD_MENU.CONFIRM | GAMEPAD_MENU.PAUSE)) !== 0) {
          exitMultiplayerSession();
          engageGame();
        } else if ((mp & GAMEPAD_MENU.CLASS) !== 0) {
          selectedHeroClass = selectedHeroClass === 'blade' ? 'gunner' : 'blade';
          world.player.heroClass = selectedHeroClass;
          syncMenuHero();
        } else if ((mp & GAMEPAD_MENU.LEFT) !== 0) {
          stepSelectedMenuMap(-1);
        } else if ((mp & GAMEPAD_MENU.RIGHT) !== 0) {
          stepSelectedMenuMap(1);
        }
      } else if (playing) {
        if ((mp & GAMEPAD_MENU.PAUSE) !== 0) {
          loop.isPaused = true;
          overlays.showPause();
          syncInputModeUi();
        } else if ((mp & GAMEPAD_MENU.RESTART) !== 0) {
          respawnToActiveCheckpoint();
        }
      }
    }
  };
  loop.isPaused = true;
  loop.start();
}

window.addEventListener('DOMContentLoaded', main);
