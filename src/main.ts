import './ui/styles/tokens.css';
import { GameRenderer } from './render/Renderer';
import { FPPCamera } from './render/Camera';
import { CyberKatana } from './render/Katana';
import { GunnerWeapon } from './render/GunnerWeapon';
import { World } from './sim/World';
import { LevelBuilder } from './render/LevelBuilder';
import { PointerLook } from './input/PointerLook';
import { InputSampler } from './input/InputSampler';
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
  const audio = new AudioEngine();
  const hud = new Hud();
  const tutorial = new TutorialSystem(!progress.tutorialDone);
  const seenIntros = new Set<string>();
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
    menuDiffDescEl.textContent = `MODE: ${prof.label} • ${prof.playerMaxHp} HP • ${prof.bossMaxHp} BOSS CORES • +${prof.healAmount} HEAL • 3 BOSS LIVES${prof.label === 'HARD' ? ' • +REINFORCED GUARDS' : ''}`;
    const btns = menuDiffRowEl.querySelectorAll('.menu-diff-btn');
    btns.forEach((b) => {
      const el = b as HTMLElement;
      const d = el.dataset.diff as DifficultyMode;
      const active = d === settings.difficulty;
      const accent = d === 'easy' ? '#22FF9A' : d === 'hard' ? '#FF2848' : '#00F0FF';
      el.style.borderColor = active ? accent : 'rgba(124,141,168,0.4)';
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

  // Start / Level Select Overlay
  const clickOverlay = document.createElement('div');
  clickOverlay.id = 'click-overlay';
  clickOverlay.style.cssText = `
    position: fixed; inset: 0; z-index: 100;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: rgba(4,12,22,0.78);
    font-family: var(--font-head);
  `;
  clickOverlay.innerHTML = `
    <h1 style="font-size: 56px; font-weight: 700; color: #E8F1FF; letter-spacing: 0.15em; text-shadow: -2px 0 #00F0FF, 2px 0 #FF2E88, 0 0 18px rgba(0,240,255,0.6);">GHOSTLOOP</h1>
    <p id="overlay-sub" style="font-family: var(--font-mono); font-size: 13px; color: #00F0FF; letter-spacing: 0.16em; margin-top: 6px;">DHARMA ASCENT // CYBERPUNK PARKOUR-SLASHER</p>
    <div id="menu-diff-row" style="display:flex;gap:8px;margin-top:16px;align-items:center;">
      <button class="menu-diff-btn" data-diff="easy" style="border:1px solid;padding:6px 14px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.12em;">EASY</button>
      <button class="menu-diff-btn" data-diff="normal" style="border:1px solid;padding:6px 14px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.12em;">NORMAL</button>
      <button class="menu-diff-btn" data-diff="hard" style="border:1px solid;padding:6px 14px;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.12em;">HARD</button>
    </div>
    <div id="menu-diff-desc" style="font-family:var(--font-mono);font-size:10px;color:#8CE8FF;letter-spacing:0.08em;margin-top:6px;">MODE: NORMAL</div>
    <div id="menu-hero-row" style="display:flex;gap:10px;margin-top:12px;align-items:center;flex-wrap:wrap;justify-content:center;">
      <button class="menu-hero-btn chamfer" data-hero="blade" style="border:1px solid #00F0FF;background:rgba(0,240,255,0.18);padding:8px 16px;color:#00F0FF;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.10em;">CHARACTER: BLADE (KATANA • INFINITE MELEE)</button>
      <button class="menu-hero-btn chamfer" data-hero="gunner" style="border:1px solid rgba(124,141,168,0.45);background:rgba(10,18,30,0.82);padding:8px 16px;color:#8A9BB8;cursor:pointer;font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.10em;">CHARACTER: GUNNER (RAIL-CARBINE • 28m RANGE • FIND AMMO)</button>
    </div>
    <div id="level-cards" style="display:flex;gap:12px;margin-top:16px;flex-wrap:wrap;justify-content:center;max-width:1160px;"></div>
    <div style="display:flex;gap:14px;margin-top:20px;flex-wrap:wrap;justify-content:center;">
      <button id="engage-btn" class="chamfer" style="border: 1px solid #00F0FF; background: rgba(0,240,255,0.18); padding: 14px 34px; color: #00F0FF; box-shadow: 0 0 16px rgba(0,240,255,0.5); cursor:pointer; font-family:var(--font-head); font-size:18px; font-weight:700; letter-spacing:0.15em;">
        ENGAGE // PLAY SECTOR
      </button>
      <button id="mp-open-btn" class="chamfer" style="border: 1px solid #22FF9A; background: rgba(34,255,154,0.16); padding: 14px 28px; color: #9EFFD4; box-shadow: 0 0 16px rgba(34,255,154,0.35); cursor:pointer; font-family:var(--font-head); font-size:17px; font-weight:700; letter-spacing:0.13em;">
        MULTIPLAYER // CUSTOM ROOM
      </button>
    </div>
    <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap;justify-content:center;">
      <button id="unlock-btn" style="border: 1px solid rgba(230,255,0,0.45); background: rgba(230,255,0,0.08); padding: 6px 14px; color: #E6FF00; cursor:pointer; font-family:var(--font-mono); font-size:11px; letter-spacing:0.1em;">
        UNLOCK 01–04 FREE PLAY (BOSS REQUIRES CLEARING 01–04)
      </button>
      <button id="open-settings-btn" style="border: 1px solid rgba(0,240,255,0.45); background: rgba(0,240,255,0.08); padding: 6px 14px; color: #00F0FF; cursor:pointer; font-family:var(--font-mono); font-size:11px; letter-spacing:0.1em;">
        SETTINGS [ESC]
      </button>
    </div>
    <div style="margin-top: 20px; font-family: var(--font-mono); font-size: 12px; color: #9BB0CE; text-align:center; line-height:1.8;">
      [WASD] MOVE &nbsp;|&nbsp; [SPACE] JUMP / WALL-JUMP &nbsp;|&nbsp; [C] CROUCH / SLIDE &nbsp;|&nbsp; [SHIFT] DASH &nbsp;|&nbsp; [E] GRAPPLE<br/>
      [LMB] KATANA BLOCK / PARRY &nbsp;|&nbsp; [RMB] KATANA ATTACK &nbsp;|&nbsp; [Q] SLOW-MO &nbsp;|&nbsp; [R] RESTART &nbsp;|&nbsp; [N] NEXT MAP &nbsp;|&nbsp; [M] MUTE MUSIC
    </div>
  `;
  document.body.appendChild(clickOverlay);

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
  mpClient.onError = (msg) => mpOverlay.showError(msg);
  mpClient.onRoomChanged = (room) => {
    mpOverlay.renderRoom(room);
    if (room) {
      const activeIds = new Set(room.players.map((p) => p.id));
      remoteRunners.pruneMissing(activeIds);
    } else {
      remoteRunners.clear();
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
    look.requestLock();
    hud.showBanner(`ROOM ${room.code} // ${targetMapId} [${selectedHeroClass.toUpperCase()}]`, '#22FF9A', 2.4);
  };

  overlays = new GameOverlays(settings, {
    onSettingsChanged: (nextSettings) => {
      Object.assign(settings, nextSettings);
      applySettings(settings);
    },
    onResume: () => {
      hasStartedRun = true;
      loop.isPaused = false;
      audio.unlock();
      look.requestLock();
      clickOverlay.style.display = 'none';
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
    },
    onMainMenu: () => {
      hasStartedRun = false;
      if (world.awaitingRespawn) {
        world.confirmRespawn();
      }
      hud.setVisible(true);
      loop.isPaused = true;
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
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
      }
    }
  });
  applySettings(settings);

  function renderLevelButtons() {
    levelCardsEl.innerHTML = '';
    for (let i = 0; i < LEVELS.length; i++) {
      const lvl = LEVELS[i];
      const unlocked = isLevelUnlocked(progress, i);
      const cleared = progress.clearedLevels.includes(lvl.id);
      const selected = currentLevelId === lvl.id;
      const isBoss = i === LEVELS.length - 1;
      const lockText =
        i === 1
          ? 'LOCKED (CLEAR 01)'
          : i === 2
            ? 'LOCKED (CLEAR 02)'
            : i === 3
              ? 'LOCKED (CLEAR 03)'
              : 'BOSS LOCKED (CLEAR 01–04)';
      const badge = unlocked
        ? selected
          ? (cleared ? 'ACTIVE • CLEARED' : 'ACTIVE')
          : (cleared ? 'CLEARED' : isBoss ? 'BOSS UNLOCKED' : 'UNLOCKED')
        : lockText;
      const bestTime = progress.bestTimes?.[lvl.id];
      const bestRank = progress.bestRanks?.[lvl.id];
      const bestStr = bestTime !== undefined ? `BEST ${bestTime.toFixed(2)}s [${bestRank || 'S'}]` : lvl.subtitle;

      const card = document.createElement('button');
      card.className = 'chamfer';
      card.style.cssText = `
        width: 210px; padding: 11px 13px; text-align: left; cursor: ${unlocked ? 'pointer' : 'not-allowed'};
        background: ${selected ? (isBoss ? 'rgba(255,80,24,0.18)' : 'rgba(0,240,255,0.16)') : 'rgba(10,18,30,0.85)'};
        border: 1px solid ${selected ? (isBoss ? '#FF5A18' : '#00F0FF') : unlocked ? (isBoss ? 'rgba(255,90,24,0.65)' : 'rgba(124,141,168,0.45)') : 'rgba(124,141,168,0.2)'};
        color: ${unlocked ? '#E8F1FF' : '#58677E'}; font-family: var(--font-head);
      `;
      card.innerHTML = `
        <div style="font-size:11px;font-weight:700;letter-spacing:0.10em;color:${selected ? (isBoss ? '#FF8040' : '#00F0FF') : unlocked ? (isBoss ? '#FF6A28' : '#E6FF00') : '#58677E'};">
          ${badge}
        </div>
        <div style="font-size:14px;font-weight:700;margin-top:4px;">${lvl.name}</div>
        <div style="font-family:var(--font-mono);font-size:10px;color:${bestTime !== undefined ? '#E6FF00' : '#7C8DA8'};margin-top:4px;">${bestStr}</div>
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

    for (let m = 0; m < MP_LEVELS.length; m++) {
      const mlvl = MP_LEVELS[m];
      const selected = currentLevelId === mlvl.id;
      const card = document.createElement('button');
      card.className = 'chamfer';
      card.style.cssText = `
        width: 265px; padding: 10px 13px; text-align: left; cursor: pointer;
        background: ${selected ? 'rgba(34,255,154,0.18)' : 'rgba(10,20,28,0.88)'};
        border: 1px solid ${selected ? '#22FF9A' : 'rgba(34,255,154,0.42)'};
        color: #E8F1FF; font-family: var(--font-head);
      `;
      card.innerHTML = `
        <div style="font-size:10px;font-weight:700;letter-spacing:0.10em;color:${selected ? '#22FF9A' : '#9EFFD4'};">
          MEGA-MAP • SOLO OR MULTIPLAYER
        </div>
        <div style="font-size:13px;font-weight:700;margin-top:3px;">${mlvl.name}</div>
        <div style="font-family:var(--font-mono);font-size:10px;color:#8CE8C8;margin-top:3px;">${mlvl.subtitle}</div>
      `;
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        isMultiplayerMatch = false;
        switchToLevelId(mlvl.id);
        renderLevelButtons();
      });
      levelCardsEl.appendChild(card);
    }

    unlockBtn.style.display = progress.unlockedAll ? 'none' : 'inline-block';
  }

  let dismissedByEsc = false;

  story = new StoryCinematic(renderer.scene, (mode: StoryMode) => {
    hud.setVisible(true);
    if ((mode === 'intro' || mode === 'gameover') && !dismissedByEsc) {
      loop.isPaused = false;
      if (!look.isLocked) {
        look.requestLock();
        window.setTimeout(() => {
          if (!look.isLocked && !story.isActive && !overlays.isResultsOpen) {
            loop.isPaused = true;
            overlays.showPause();
          }
        }, 80);
      }
    } else {
      dismissedByEsc = false;
      loop.isPaused = true;
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
    }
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
    look.requestLock();
    clickOverlay.style.display = 'none';
    loop.isPaused = false;
    if (!isMultiplayerMatch && !currentLevelId.startsWith('MP') && !seenIntros.has(currentLevelId)) {
      playIntroForLevel(currentLevelId);
    }
  };

  engageBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    isMultiplayerMatch = false;
    engageGame();
  });

  mpOpenBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    clickOverlay.style.display = 'none';
    mpOverlay.setLocalSelection(selectedHeroClass, currentLevelId.startsWith('MP') ? currentLevelId : 'MP1');
    mpOverlay.showLobby();
  });

  // Auto-open Custom Room Join UI when visiting a shared Vercel ?room=CODE invite URL
  const inviteRoomParam = new URLSearchParams(window.location.search).get('room');
  if (inviteRoomParam && inviteRoomParam.trim().length >= 4) {
    clickOverlay.style.display = 'none';
    mpOverlay.prefillJoinCode(inviteRoomParam);
    mpOverlay.showLobby();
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
  });

  look.onLockLost(() => {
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
    } else {
      renderLevelButtons();
      clickOverlay.style.display = 'flex';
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
        hasStartedRun = false;
        world.confirmRespawn();
        hud.setVisible(true);
        loop.isPaused = true;
        renderLevelButtons();
        clickOverlay.style.display = 'flex';
      }
      return;
    }

    if (e.code === 'KeyR') {
      if (overlays.isResultsOpen) overlays.hideResults();
      if (overlays.isPauseOpen) overlays.hidePause();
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
      if (hasStartedRun) {
        loop.isPaused = false;
        look.requestLock();
      }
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
    camera.onResize(window.innerWidth, window.innerHeight);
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
  loop.isPaused = true;
  loop.start();
}

window.addEventListener('DOMContentLoaded', main);
