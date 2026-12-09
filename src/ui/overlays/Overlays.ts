import { DifficultyMode } from '../../core/Config';
import { GraphicsQuality } from '../../render/Renderer';
import { MobilePlatform } from '../MobilePlatform';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export interface GameSettings {
  difficulty: DifficultyMode;
  graphicsQuality: GraphicsQuality;
  sensitivityScale: number;
  fov: number;
  musicVol: number;
  sfxVol: number;
  narrationEnabled: boolean;
  bloomEnabled: boolean;
  touchControlsMode: TouchControlsMode;
}

export interface ClearStatsPayload {
  levelId: string;
  levelName: string;
  time: number;
  parTime: number;
  score: number;
  flowPct: number;
  deaths: number;
  rank: string;
  isNewBest: boolean;
  bestTime: number;
  hasNextLevel: boolean;
}

export interface DeathScreenPayload {
  cause: string;
  isBossFight: boolean;
  bossLivesLeft: number;
  sector: number;
  deaths: number;
}

const SETTINGS_KEY = 'ghostloop_settings_v1';

export function loadGameSettings(): GameSettings {
  const defaultGfx: GraphicsQuality = MobilePlatform.isTouchDevice() ? 'high' : 'ultra';
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<GameSettings>;
      const diff: DifficultyMode = p.difficulty === 'easy' || p.difficulty === 'hard' ? p.difficulty : 'normal';
      const gfx: GraphicsQuality =
        p.graphicsQuality === 'low' || p.graphicsQuality === 'medium' || p.graphicsQuality === 'high' || p.graphicsQuality === 'ultra'
          ? p.graphicsQuality
          : defaultGfx;
      const touchMode: TouchControlsMode =
        p.touchControlsMode === 'on' || p.touchControlsMode === 'off' ? p.touchControlsMode : 'auto';
      return {
        difficulty: diff,
        graphicsQuality: gfx,
        sensitivityScale: typeof p.sensitivityScale === 'number' ? Math.max(0.3, Math.min(2.5, p.sensitivityScale)) : 1.0,
        fov: typeof p.fov === 'number' ? Math.max(85, Math.min(115, p.fov)) : 95,
        musicVol: typeof p.musicVol === 'number' ? Math.max(0, Math.min(1, p.musicVol)) : 0.85,
        sfxVol: typeof p.sfxVol === 'number' ? Math.max(0, Math.min(1, p.sfxVol)) : 0.85,
        narrationEnabled: p.narrationEnabled !== false,
        bloomEnabled: p.bloomEnabled !== false,
        touchControlsMode: touchMode
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    difficulty: 'normal',
    graphicsQuality: defaultGfx,
    sensitivityScale: 1.0,
    fov: 95,
    musicVol: 0.85,
    sfxVol: 0.85,
    narrationEnabled: true,
    bloomEnabled: true,
    touchControlsMode: 'auto'
  };
}

export function saveGameSettings(s: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage errors
  }
}

export class GameOverlays {
  public readonly resultsRoot: HTMLElement;
  public readonly pauseRoot: HTMLElement;
  public readonly deathRoot: HTMLElement;

  private readonly settings: GameSettings;
  private readonly onSettingsChanged: (s: GameSettings) => void;
  private deathOpenedAt = 0;

  constructor(
    initialSettings: GameSettings,
    handlers: {
      onSettingsChanged: (s: GameSettings) => void;
      onResume: () => void;
      onRespawn: () => void;
      onRestart: () => void;
      onMainMenu: () => void;
      onNextLevel: () => void;
      onToggleFullscreen?: () => void;
    }
  ) {
    this.settings = { ...initialSettings };
    this.onSettingsChanged = handlers.onSettingsChanged;

    // 1. End-of-Sector Results & Rank Card (Levels 01-03)
    this.resultsRoot = document.createElement('div');
    this.resultsRoot.id = 'results-overlay';
    this.resultsRoot.className = 'gl-scrollable-overlay';
    this.resultsRoot.style.cssText = 'position:fixed;inset:0;z-index:115;display:none;align-items:center;justify-content:center;background:rgba(4,9,18,0.82);font-family:var(--font-head);color:#E8F1FF;';
    this.resultsRoot.innerHTML = `
      <div class="chamfer gl-modal-card" style="width:min(460px,94vw);background:rgba(9,16,28,0.96);border:1px solid #00F0FF;padding:20px 22px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-family:var(--font-mono);font-size:11px;color:#00F0FF;letter-spacing:0.18em;">SECTOR COMPLETE</div>
            <div id="res-level-name" style="font-size:22px;font-weight:700;letter-spacing:0.08em;margin-top:2px;">01 // DHARMA ROOFTOPS</div>
          </div>
          <div id="res-rank-box" class="chamfer" style="background:rgba(0,240,255,0.14);border:1px solid #00F0FF;padding:8px 16px;text-align:center;">
            <div style="font-family:var(--font-mono);font-size:10px;color:#7C8DA8;">RANK</div>
            <div id="res-rank-val" style="font-size:32px;font-weight:700;color:#E6FF00;line-height:1;">S</div>
          </div>
        </div>
        <div id="res-best-badge" style="display:none;font-family:var(--font-mono);font-size:11px;font-weight:700;color:#E6FF00;letter-spacing:0.14em;background:rgba(230,255,0,0.10);border:1px solid rgba(230,255,0,0.45);padding:4px 10px;text-align:center;">
          NEW PERSONAL BEST RECORDED — GHOST SAVED
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-family:var(--font-mono);font-size:12px;">
          <div style="background:rgba(16,26,44,0.85);padding:8px 10px;border-left:2px solid #00F0FF;">
            <div style="font-size:10px;color:#7C8DA8;">CLEAR TIME (PAR <span id="res-par">90</span>s)</div>
            <div id="res-time" style="font-size:16px;font-weight:700;color:#E8F1FF;margin-top:2px;">00.00s</div>
          </div>
          <div style="background:rgba(16,26,44,0.85);padding:8px 10px;border-left:2px solid #E6FF00;">
            <div style="font-size:10px;color:#7C8DA8;">BEST TIME</div>
            <div id="res-best" style="font-size:16px;font-weight:700;color:#E6FF00;margin-top:2px;">00.00s</div>
          </div>
          <div style="background:rgba(16,26,44,0.85);padding:8px 10px;border-left:2px solid #00F0FF;">
            <div style="font-size:10px;color:#7C8DA8;">FLOW SPEED (>= 12 m/s)</div>
            <div id="res-flow" style="font-size:16px;font-weight:700;color:#00F0FF;margin-top:2px;">0%</div>
          </div>
          <div style="background:rgba(16,26,44,0.85);padding:8px 10px;border-left:2px solid #FF2E88;">
            <div style="font-size:10px;color:#7C8DA8;">DEATHS / SCORE</div>
            <div id="res-score" style="font-size:16px;font-weight:700;color:#E8F1FF;margin-top:2px;">0 // 0</div>
          </div>
        </div>
        <div style="display:flex;gap:10px;margin-top:6px;">
          <button id="res-next-btn" class="chamfer" style="flex:1;padding:11px;border:1px solid #00F0FF;background:rgba(0,240,255,0.18);color:#00F0FF;font-family:var(--font-head);font-weight:700;letter-spacing:0.12em;cursor:pointer;">NEXT MAP [N]</button>
          <button id="res-replay-btn" class="chamfer" style="flex:1;padding:11px;border:1px solid #E6FF00;background:rgba(230,255,0,0.14);color:#E6FF00;font-family:var(--font-head);font-weight:700;letter-spacing:0.12em;cursor:pointer;">REPLAY GHOST</button>
          <button id="res-menu-btn" class="chamfer" style="padding:11px 14px;border:1px solid rgba(124,141,168,0.5);background:rgba(14,22,36,0.9);color:#9BB0CE;font-family:var(--font-head);font-weight:700;cursor:pointer;">MENU</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.resultsRoot);

    document.getElementById('res-next-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideResults();
      handlers.onNextLevel();
    });
    document.getElementById('res-replay-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideResults();
      handlers.onRestart();
    });
    document.getElementById('res-menu-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideResults();
      handlers.onMainMenu();
    });

    // 2. Pause & Settings Modal
    this.pauseRoot = document.createElement('div');
    this.pauseRoot.id = 'pause-overlay';
    this.pauseRoot.className = 'gl-scrollable-overlay';
    this.pauseRoot.style.cssText = 'position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;background:rgba(4,9,18,0.82);font-family:var(--font-head);color:#E8F1FF;';
    this.pauseRoot.innerHTML = `
      <div class="chamfer gl-modal-card" style="width:min(440px,94vw);background:rgba(9,16,28,0.96);border:1px solid #00F0FF;padding:18px 20px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(0,240,255,0.22);padding-bottom:10px;gap:8px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:10px;color:#00F0FF;letter-spacing:0.18em;">SYSTEM // PAUSED</div>
            <div style="font-size:20px;font-weight:700;letter-spacing:0.12em;">SETTINGS</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="pause-fullscreen-btn" type="button" class="chamfer" style="border:1px solid rgba(230,255,0,0.6);background:rgba(230,255,0,0.12);color:#E6FF00;padding:6px 10px;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">FULL</button>
            <button id="pause-close-btn" type="button" class="chamfer" style="border:1px solid #00F0FF;background:rgba(0,240,255,0.15);color:#00F0FF;padding:6px 14px;font-family:var(--font-head);font-weight:700;cursor:pointer;">RESUME</button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;font-family:var(--font-mono);font-size:12px;">
          <div>
            <div style="margin-bottom:5px;">DIFFICULTY MODE</div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
              <button type="button" class="diff-opt chamfer" data-diff="easy" style="padding:7px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#E8F1FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">EASY</button>
              <button type="button" class="diff-opt chamfer" data-diff="normal" style="padding:7px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#E8F1FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">NORMAL</button>
              <button type="button" class="diff-opt chamfer" data-diff="hard" style="padding:7px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#E8F1FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">HARD</button>
            </div>
          </div>
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="display:flex;justify-content:space-between;"><span>LOOK SENSITIVITY (MOUSE / TOUCH / PAD)</span><span id="set-sens-val" style="color:#00F0FF;">1.0x</span></span>
            <input id="set-sens" type="range" min="0.3" max="2.5" step="0.1" value="${this.settings.sensitivityScale}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="display:flex;justify-content:space-between;"><span>FIELD OF VIEW</span><span id="set-fov-val" style="color:#00F0FF;">95°</span></span>
            <input id="set-fov" type="range" min="85" max="115" step="1" value="${this.settings.fov}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="display:flex;justify-content:space-between;"><span>MUSIC VOLUME</span><span id="set-mus-val" style="color:#00F0FF;">85%</span></span>
            <input id="set-mus" type="range" min="0" max="1" step="0.05" value="${this.settings.musicVol}" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="display:flex;justify-content:space-between;"><span>SFX VOLUME</span><span id="set-sfx-val" style="color:#00F0FF;">85%</span></span>
            <input id="set-sfx" type="range" min="0" max="1" step="0.05" value="${this.settings.sfxVol}" />
          </label>
          <div style="display:flex;flex-direction:column;gap:5px;">
            <span>GRAPHICS REALISM PRESET</span>
            <div style="display:flex;gap:6px;">
              <button class="gfx-opt chamfer" data-gfx="low" style="flex:1;padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">LOW</button>
              <button class="gfx-opt chamfer" data-gfx="medium" style="flex:1;padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">MEDIUM</button>
              <button class="gfx-opt chamfer" data-gfx="high" style="flex:1;padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">HIGH</button>
              <button class="gfx-opt chamfer" data-gfx="ultra" style="flex:1;padding:6px 4px;border:1px solid #00F0FF;background:rgba(0,240,255,0.16);color:#00F0FF;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">ULTRA</button>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            <span>TOUCH VIRTUAL CONTROLLER</span>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
              <button type="button" class="touch-opt chamfer" data-touch="auto" style="padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">AUTO</button>
              <button type="button" class="touch-opt chamfer" data-touch="on" style="padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">ALWAYS ON</button>
              <button type="button" class="touch-opt chamfer" data-touch="off" style="padding:6px 4px;border:1px solid rgba(124,141,168,0.45);background:rgba(16,26,44,0.85);color:#9BB0CE;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;">OFF</button>
            </div>
          </div>
          <div style="display:flex;gap:12px;margin-top:4px;">
            <label style="flex:1;display:flex;align-items:center;justify-content:space-between;background:rgba(16,26,44,0.85);padding:8px 10px;border:1px solid rgba(0,240,255,0.28);cursor:pointer;">
              <span>VOICE NARRATION</span>
              <input id="set-narr" type="checkbox" ${this.settings.narrationEnabled ? 'checked' : ''} />
            </label>
            <label style="flex:1;display:flex;align-items:center;justify-content:space-between;background:rgba(16,26,44,0.85);padding:8px 10px;border:1px solid rgba(0,240,255,0.28);cursor:pointer;">
              <span>NEON BLOOM</span>
              <input id="set-bloom" type="checkbox" ${this.settings.bloomEnabled ? 'checked' : ''} />
            </label>
          </div>
        </div>

        <div style="display:flex;gap:10px;margin-top:6px;">
          <button id="pause-restart-btn" class="chamfer" style="flex:1;padding:10px;border:1px solid #E6FF00;background:rgba(230,255,0,0.12);color:#E6FF00;font-family:var(--font-head);font-weight:700;cursor:pointer;">RESTART MAP</button>
          <button id="pause-menu-btn" class="chamfer" style="flex:1;padding:10px;border:1px solid rgba(124,141,168,0.55);background:rgba(14,22,36,0.9);color:#E8F1FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">MAIN MENU</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.pauseRoot);

    // 3. Killed / Flatlined Death Screen Modal (never use backdrop-filter)
    this.deathRoot = document.createElement('div');
    this.deathRoot.id = 'death-overlay';
    this.deathRoot.className = 'gl-scrollable-overlay';
    this.deathRoot.style.cssText = 'position:fixed;inset:0;z-index:118;display:none;align-items:center;justify-content:center;background:rgba(16,4,9,0.84);background-image:repeating-linear-gradient(0deg,rgba(255,34,64,0.06) 0px,rgba(255,34,64,0.06) 1px,transparent 1px,transparent 4px);font-family:var(--font-head);color:#E8F1FF;';
    this.deathRoot.innerHTML = `
      <div class="chamfer gl-modal-card" style="width:min(480px,94vw);background:rgba(12,6,14,0.96);border:1px solid #FF2848;box-shadow:0 0 28px rgba(255,40,72,0.35);padding:20px 22px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,40,72,0.3);padding-bottom:10px;">
          <span style="font-family:var(--font-mono);font-size:11px;font-weight:700;color:#FF5A72;letter-spacing:0.18em;">CRITICAL SIGNAL LOSS // FLATLINED</span>
          <span id="death-sector-tag" style="font-family:var(--font-mono);font-size:11px;color:#00F0FF;letter-spacing:0.12em;">SECTOR 01</span>
        </div>
        <div style="text-align:center;padding:6px 0;">
          <div style="font-size:34px;font-weight:700;color:#FF2848;letter-spacing:0.14em;text-shadow:-2px 0 #00F0FF,2px 0 #FF2E88;">YOU DIED</div>
          <div style="font-family:var(--font-mono);font-size:12px;color:#FFD0D8;margin-top:6px;">
            ELIMINATED BY: <span id="death-cause-val" style="color:#FFAA20;font-weight:700;">HAZARD</span>
          </div>
        </div>
        <div id="death-status-box" style="background:rgba(28,12,20,0.88);border-left:3px solid #FF2848;padding:10px 12px;font-family:var(--font-mono);">
          <div id="death-lives-title" style="font-size:13px;font-weight:700;color:#FFAA20;letter-spacing:0.10em;">CHECKPOINT READY</div>
          <div id="death-lives-sub" style="font-size:11px;color:#9BB0CE;margin-top:3px;">RESPAWN AT LAST SAVED CHECKPOINT</div>
        </div>
        <div style="display:flex;gap:10px;margin-top:6px;">
          <button id="death-respawn-btn" class="chamfer" style="flex:1;padding:12px 16px;border:1px solid #FF2848;background:rgba(255,40,72,0.22);color:#FFE8EE;font-family:var(--font-head);font-size:15px;font-weight:700;letter-spacing:0.14em;cursor:pointer;">RESPAWN [SPACE / R]</button>
          <button id="death-menu-btn" class="chamfer" style="padding:12px 16px;border:1px solid rgba(124,141,168,0.55);background:rgba(14,22,36,0.9);color:#9BB0CE;font-family:var(--font-head);font-size:13px;font-weight:700;letter-spacing:0.1em;cursor:pointer;">MAIN MENU</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.deathRoot);

    document.getElementById('death-respawn-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideDeath();
      handlers.onRespawn();
    });
    document.getElementById('death-menu-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideDeath();
      handlers.onMainMenu();
    });

    this.bindSettingsControls(handlers);
    this.syncLabels();
  }

  private bindSettingsControls(handlers: { onResume: () => void; onRestart: () => void; onMainMenu: () => void; onToggleFullscreen?: () => void }): void {
    const sensEl = document.getElementById('set-sens') as HTMLInputElement;
    const fovEl = document.getElementById('set-fov') as HTMLInputElement;
    const musEl = document.getElementById('set-mus') as HTMLInputElement;
    const sfxEl = document.getElementById('set-sfx') as HTMLInputElement;
    const narrEl = document.getElementById('set-narr') as HTMLInputElement;
    const bloomEl = document.getElementById('set-bloom') as HTMLInputElement;
    const diffBtns = Array.from(this.pauseRoot.querySelectorAll('.diff-opt')) as HTMLButtonElement[];
    const gfxBtns = Array.from(this.pauseRoot.querySelectorAll('.gfx-opt')) as HTMLButtonElement[];
    const touchBtns = Array.from(this.pauseRoot.querySelectorAll('.touch-opt')) as HTMLButtonElement[];

    for (let i = 0; i < diffBtns.length; i++) {
      diffBtns[i].addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = (diffBtns[i].dataset.diff || 'normal') as DifficultyMode;
        this.settings.difficulty = mode;
        saveGameSettings(this.settings);
        this.syncLabels();
        this.onSettingsChanged({ ...this.settings });
      });
    }

    for (let i = 0; i < gfxBtns.length; i++) {
      gfxBtns[i].addEventListener('click', (e) => {
        e.stopPropagation();
        const q = (gfxBtns[i].dataset.gfx || 'ultra') as GraphicsQuality;
        this.settings.graphicsQuality = q;
        saveGameSettings(this.settings);
        this.syncLabels();
        this.onSettingsChanged({ ...this.settings });
      });
    }

    for (let i = 0; i < touchBtns.length; i++) {
      touchBtns[i].addEventListener('click', (e) => {
        e.stopPropagation();
        const tm = (touchBtns[i].dataset.touch || 'auto') as TouchControlsMode;
        this.settings.touchControlsMode = tm;
        saveGameSettings(this.settings);
        this.syncLabels();
        this.onSettingsChanged({ ...this.settings });
      });
    }

    document.getElementById('pause-fullscreen-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (handlers.onToggleFullscreen) {
        handlers.onToggleFullscreen();
      } else {
        void MobilePlatform.toggleFullscreen();
      }
    });

    const emitChange = () => {
      this.settings.sensitivityScale = parseFloat(sensEl.value);
      this.settings.fov = parseInt(fovEl.value, 10);
      this.settings.musicVol = parseFloat(musEl.value);
      this.settings.sfxVol = parseFloat(sfxEl.value);
      this.settings.narrationEnabled = narrEl.checked;
      this.settings.bloomEnabled = bloomEl.checked;
      saveGameSettings(this.settings);
      this.syncLabels();
      this.onSettingsChanged({ ...this.settings });
    };

    sensEl.addEventListener('input', emitChange);
    fovEl.addEventListener('input', emitChange);
    musEl.addEventListener('input', emitChange);
    sfxEl.addEventListener('input', emitChange);
    narrEl.addEventListener('change', emitChange);
    bloomEl.addEventListener('change', emitChange);

    document.getElementById('pause-close-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hidePause();
      handlers.onResume();
    });
    document.getElementById('pause-restart-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hidePause();
      handlers.onRestart();
    });
    document.getElementById('pause-menu-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hidePause();
      handlers.onMainMenu();
    });
  }

  public setDifficulty(mode: DifficultyMode): void {
    this.settings.difficulty = mode;
    saveGameSettings(this.settings);
    this.syncLabels();
  }

  private syncLabels(): void {
    document.getElementById('set-sens-val')!.textContent = `${this.settings.sensitivityScale.toFixed(1)}x`;
    document.getElementById('set-fov-val')!.textContent = `${this.settings.fov}°`;
    document.getElementById('set-mus-val')!.textContent = `${Math.round(this.settings.musicVol * 100)}%`;
    document.getElementById('set-sfx-val')!.textContent = `${Math.round(this.settings.sfxVol * 100)}%`;

    const diffBtns = this.pauseRoot.querySelectorAll('.diff-opt');
    diffBtns.forEach((btn) => {
      const el = btn as HTMLElement;
      const d = el.dataset.diff as DifficultyMode;
      const active = d === this.settings.difficulty;
      const accent = d === 'easy' ? '#22FF9A' : d === 'hard' ? '#FF2848' : '#00F0FF';
      el.style.borderColor = active ? accent : 'rgba(124,141,168,0.45)';
      el.style.color = active ? accent : '#9BB0CE';
      el.style.background = active ? (d === 'easy' ? 'rgba(34,255,154,0.16)' : d === 'hard' ? 'rgba(255,40,72,0.18)' : 'rgba(0,240,255,0.16)') : 'rgba(16,26,44,0.85)';
    });

    const gfxBtns = this.pauseRoot.querySelectorAll('.gfx-opt');
    gfxBtns.forEach((btn) => {
      const el = btn as HTMLElement;
      const g = el.dataset.gfx as GraphicsQuality;
      const active = g === this.settings.graphicsQuality;
      const accent = g === 'ultra' ? '#E6FF00' : g === 'high' ? '#00F0FF' : '#9BB0CE';
      el.style.borderColor = active ? accent : 'rgba(124,141,168,0.45)';
      el.style.color = active ? accent : '#9BB0CE';
      el.style.background = active ? (g === 'ultra' ? 'rgba(230,255,0,0.16)' : g === 'high' ? 'rgba(0,240,255,0.16)' : 'rgba(124,141,168,0.20)') : 'rgba(16,26,44,0.85)';
    });

    const touchBtns = this.pauseRoot.querySelectorAll('.touch-opt');
    touchBtns.forEach((btn) => {
      const el = btn as HTMLElement;
      const t = el.dataset.touch as TouchControlsMode;
      const active = t === this.settings.touchControlsMode;
      el.style.borderColor = active ? '#22FF9A' : 'rgba(124,141,168,0.45)';
      el.style.color = active ? '#22FF9A' : '#9BB0CE';
      el.style.background = active ? 'rgba(34,255,154,0.16)' : 'rgba(16,26,44,0.85)';
    });
  }

  public setFullscreenLabel(isFullscreen: boolean): void {
    const btn = document.getElementById('pause-fullscreen-btn');
    if (btn) btn.textContent = isFullscreen ? 'EXIT FULL' : 'FULLSCREEN';
  }

  public showResults(stats: ClearStatsPayload): void {
    document.getElementById('res-level-name')!.textContent = stats.levelName;
    document.getElementById('res-rank-val')!.textContent = stats.rank;
    document.getElementById('res-par')!.textContent = `${stats.parTime}`;
    document.getElementById('res-time')!.textContent = `${stats.time.toFixed(2)}s`;
    document.getElementById('res-best')!.textContent = `${stats.bestTime.toFixed(2)}s`;
    document.getElementById('res-flow')!.textContent = `${stats.flowPct}%`;
    document.getElementById('res-score')!.textContent = `${stats.deaths} // ${stats.score}`;
    document.getElementById('res-best-badge')!.style.display = stats.isNewBest ? 'block' : 'none';
    document.getElementById('res-next-btn')!.style.display = stats.hasNextLevel ? 'block' : 'none';
    this.resultsRoot.style.display = 'flex';
  }

  public hideResults(): void {
    this.resultsRoot.style.display = 'none';
  }

  public showPause(): void {
    this.pauseRoot.style.display = 'flex';
  }

  public hidePause(): void {
    this.pauseRoot.style.display = 'none';
  }

  public get isPauseOpen(): boolean {
    return this.pauseRoot.style.display === 'flex';
  }

  public get isResultsOpen(): boolean {
    return this.resultsRoot.style.display === 'flex';
  }

  public showDeath(info: DeathScreenPayload): void {
    this.deathOpenedAt = performance.now();
    document.getElementById('death-sector-tag')!.textContent = `SECTOR 0${info.sector + 1}`;
    document.getElementById('death-cause-val')!.textContent = info.cause;

    const statusBox = document.getElementById('death-status-box')!;
    const titleEl = document.getElementById('death-lives-title')!;
    const subEl = document.getElementById('death-lives-sub')!;

    if (info.isBossFight) {
      const isLast = info.bossLivesLeft <= 1;
      statusBox.style.borderLeftColor = isLast ? '#FF2848' : '#FFAA20';
      titleEl.style.color = isLast ? '#FF2848' : '#FFAA20';
      titleEl.textContent = isLast
        ? 'FINAL BOSS LIFE // 1 OF 3 REMAINING'
        : `BOSS ARENA // ${info.bossLivesLeft} OF 3 LIVES REMAINING`;
      subEl.textContent = isLast
        ? 'ONE MORE DEATH RESTARTS HEL\'S CRUCIBLE FROM SECTOR 01'
        : 'DODGE SHOCKWAVES WITH [SPACE] OR [E] • HEAL CELLS ACTIVE IN ARENA';
    } else {
      statusBox.style.borderLeftColor = '#00F0FF';
      titleEl.style.color = '#00F0FF';
      titleEl.textContent = 'CHECKPOINT LOCKED // FREE RESPAWN';
      subEl.textContent = `SECTOR ${info.sector + 1} READY • RUN DEATHS: ${info.deaths}`;
    }

    this.deathRoot.style.display = 'flex';
  }

  public hideDeath(): void {
    this.deathRoot.style.display = 'none';
  }

  public get isDeathOpen(): boolean {
    return this.deathRoot.style.display === 'flex';
  }

  public get isDeathConfirmReady(): boolean {
    return performance.now() - this.deathOpenedAt >= 320;
  }
}
