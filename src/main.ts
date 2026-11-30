import './ui/styles/tokens.css';
import { GameRenderer } from './render/Renderer';
import { FPPCamera } from './render/Camera';
import { CyberKatana } from './render/Katana';
import { World } from './sim/World';
import { LevelBuilder } from './render/LevelBuilder';
import { PointerLook } from './input/PointerLook';
import { InputSampler } from './input/InputSampler';
import { AudioEngine } from './audio/AudioEngine';
import { Hud } from './ui/hud/Hud';
import { TutorialSystem } from './ui/tutorial/Tutorial';
import { GameLoop } from './core/Loop';
import { EventBus } from './core/EventBus';
import { DIFFICULTY_PROFILES, DifficultyMode } from './core/Config';
import { LEVELS, CampaignProgress, buildLevel, isLevelUnlocked, markLevelCleared } from './levels/levels';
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
  let hasStartedRun = false;

  // 1. Core Systems Initialization
  const renderer = new GameRenderer();
  document.body.appendChild(renderer.domElement);

  const camera = new FPPCamera();
  const katana = new CyberKatana();
  camera.camera.add(katana.group);
  renderer.attachCamera(camera.camera);

  const world = new World();
  world.deferRespawnOnDeath = true;
  const levelBuilder = new LevelBuilder(renderer.scene);
  const look = new PointerLook();
  const input = new InputSampler();
  const audio = new AudioEngine();
  const hud = new Hud();
  const tutorial = new TutorialSystem(!progress.tutorialDone);
  const seenIntros = new Set<string>();
  let story: StoryCinematic;
  let loop: GameLoop;

  const applySettings = (s: GameSettings) => {
    look.sensitivity = 0.0022 * s.sensitivityScale;
    camera.baseFov = s.fov;
    audio.setVolumes(s.musicVol, s.sfxVol);
    audio.setNarrationEnabled(s.narrationEnabled);
    renderer.bloomEnabled = s.bloomEnabled;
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
    menuDiffDescEl.textContent = `MODE: ${prof.label} • ${prof.playerMaxHp} HP • ${prof.bossMaxHp} BOSS CORES • +${prof.healAmount} HEAL • 3 BOSS LIVES`;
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

  const playIntroForLevel = (idx: number) => {
    const lvl = LEVELS[idx];
    const sp = world.getSectorSpawn(0);
    seenIntros.add(lvl.id);
    story.startIntro(lvl.id, sp.posX, sp.posY - 0.1, sp.posZ, sp.yaw);
  };

  const switchLevel = (idx: number, triggerIntro: boolean = false) => {
    currentLevelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
    if (overlays) {
      overlays.hideDeath();
    }
    hud.setVisible(true);
    buildLevel(world, currentLevelIdx, settings.difficulty);
    renderer.setAtmospherePreset(LEVELS[currentLevelIdx].id);
    levelBuilder.build(world);
    const sp = world.getSectorSpawn(0);
    world.respawnAt(sp.posX, sp.posY, sp.posZ, sp.yaw);
    hud.setLevelTitle(LEVELS[currentLevelIdx].name);
    renderer.renderer.compile(renderer.scene, camera.camera);
    if (triggerIntro && !seenIntros.has(LEVELS[currentLevelIdx].id)) {
      playIntroForLevel(currentLevelIdx);
    }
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

  // Sequential level clear progression (01 -> 02 -> 03 -> 04 Boss), PB records, & Story finale
  EventBus.on('SectorCleared', (p) => {
    const lvl = LEVELS[currentLevelIdx];
    const bestTimes = progress.bestTimes || (progress.bestTimes = {});
    const bestRanks = progress.bestRanks || (progress.bestRanks = {});
    const prevBest = bestTimes[lvl.id];
    const isNewBest = prevBest === undefined || p.time < prevBest;
    if (isNewBest) {
      bestTimes[lvl.id] = p.time;
      bestRanks[lvl.id] = p.rank;
    }

    markLevelCleared(progress, lvl.id);
    saveProgress(progress);
    tutorial.setEnabled(false);
    renderLevelButtons();

    if (currentLevelIdx === LEVELS.length - 1) {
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
        hasNextLevel: isLevelUnlocked(progress, (currentLevelIdx + 1) % LEVELS.length)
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
    <div id="level-cards" style="display:flex;gap:12px;margin-top:18px;flex-wrap:wrap;justify-content:center;max-width:920px;"></div>
    <button id="engage-btn" class="chamfer" style="margin-top: 24px; border: 1px solid #00F0FF; background: rgba(0,240,255,0.18); padding: 14px 36px; color: #00F0FF; box-shadow: 0 0 16px rgba(0,240,255,0.5); cursor:pointer; font-family:var(--font-head); font-size:18px; font-weight:700; letter-spacing:0.15em;">
      ENGAGE // PLAY SECTOR
    </button>
    <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap;justify-content:center;">
      <button id="unlock-btn" style="border: 1px solid rgba(230,255,0,0.45); background: rgba(230,255,0,0.08); padding: 6px 14px; color: #E6FF00; cursor:pointer; font-family:var(--font-mono); font-size:11px; letter-spacing:0.1em;">
        UNLOCK 01–03 FREE PLAY (BOSS REQUIRES CLEARING 01–03)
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
  const unlockBtn = document.getElementById('unlock-btn')!;
  const openSettingsBtn = document.getElementById('open-settings-btn')!;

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

  function renderLevelButtons() {
    levelCardsEl.innerHTML = '';
    for (let i = 0; i < LEVELS.length; i++) {
      const lvl = LEVELS[i];
      const unlocked = isLevelUnlocked(progress, i);
      const cleared = progress.clearedLevels.includes(lvl.id);
      const selected = i === currentLevelIdx;
      const isBoss = i === LEVELS.length - 1;
      const lockText = i === 1 ? 'LOCKED (CLEAR 01)' : i === 2 ? 'LOCKED (CLEAR 02)' : 'BOSS LOCKED (CLEAR 01–03)';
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
        width: 210px; padding: 12px 14px; text-align: left; cursor: ${unlocked ? 'pointer' : 'not-allowed'};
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
          switchLevel(i);
          renderLevelButtons();
        });
      }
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
    if (world.isLevelComplete) {
      switchLevel(currentLevelIdx);
    }
    overlays.hideResults();
    overlays.hidePause();
    overlays.hideDeath();
    hud.setVisible(true);
    audio.unlock();
    look.requestLock();
    clickOverlay.style.display = 'none';
    loop.isPaused = false;
    if (!seenIntros.has(LEVELS[currentLevelIdx].id)) {
      playIntroForLevel(currentLevelIdx);
    }
  };

  engageBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    engageGame();
  });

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
    if (overlays.isResultsOpen || overlays.isDeathOpen || clickOverlay.style.display === 'flex') {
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
    audio
  );
  loop.isPaused = true;
  loop.start();
}

window.addEventListener('DOMContentLoaded', main);
