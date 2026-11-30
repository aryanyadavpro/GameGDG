export interface GameSettings {
  sensitivityScale: number;
  fov: number;
  musicVol: number;
  sfxVol: number;
  narrationEnabled: boolean;
  bloomEnabled: boolean;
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

const SETTINGS_KEY = 'ghostloop_settings_v1';

export function loadGameSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<GameSettings>;
      return {
        sensitivityScale: typeof p.sensitivityScale === 'number' ? Math.max(0.3, Math.min(2.5, p.sensitivityScale)) : 1.0,
        fov: typeof p.fov === 'number' ? Math.max(85, Math.min(115, p.fov)) : 95,
        musicVol: typeof p.musicVol === 'number' ? Math.max(0, Math.min(1, p.musicVol)) : 0.85,
        sfxVol: typeof p.sfxVol === 'number' ? Math.max(0, Math.min(1, p.sfxVol)) : 0.85,
        narrationEnabled: p.narrationEnabled !== false,
        bloomEnabled: p.bloomEnabled !== false
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    sensitivityScale: 1.0,
    fov: 95,
    musicVol: 0.85,
    sfxVol: 0.85,
    narrationEnabled: true,
    bloomEnabled: true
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

  private readonly settings: GameSettings;
  private readonly onSettingsChanged: (s: GameSettings) => void;

  constructor(
    initialSettings: GameSettings,
    handlers: {
      onSettingsChanged: (s: GameSettings) => void;
      onResume: () => void;
      onRestart: () => void;
      onMainMenu: () => void;
      onNextLevel: () => void;
    }
  ) {
    this.settings = { ...initialSettings };
    this.onSettingsChanged = handlers.onSettingsChanged;

    // 1. End-of-Sector Results & Rank Card (Levels 01-03)
    this.resultsRoot = document.createElement('div');
    this.resultsRoot.id = 'results-overlay';
    this.resultsRoot.style.cssText = 'position:fixed;inset:0;z-index:115;display:none;align-items:center;justify-content:center;background:rgba(4,9,18,0.82);font-family:var(--font-head);color:#E8F1FF;';
    this.resultsRoot.innerHTML = `
      <div class="chamfer" style="width:460px;background:rgba(9,16,28,0.96);border:1px solid #00F0FF;padding:24px 28px;display:flex;flex-direction:column;gap:14px;">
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
    this.pauseRoot.style.cssText = 'position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;background:rgba(4,9,18,0.82);font-family:var(--font-head);color:#E8F1FF;';
    this.pauseRoot.innerHTML = `
      <div class="chamfer" style="width:420px;background:rgba(9,16,28,0.96);border:1px solid #00F0FF;padding:24px 26px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(0,240,255,0.22);padding-bottom:10px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:10px;color:#00F0FF;letter-spacing:0.18em;">SYSTEM // PAUSED</div>
            <div style="font-size:22px;font-weight:700;letter-spacing:0.12em;">SETTINGS</div>
          </div>
          <button id="pause-close-btn" class="chamfer" style="border:1px solid #00F0FF;background:rgba(0,240,255,0.15);color:#00F0FF;padding:6px 14px;font-family:var(--font-head);font-weight:700;cursor:pointer;">RESUME</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;font-family:var(--font-mono);font-size:12px;">
          <label style="display:flex;flex-direction:column;gap:4px;">
            <span style="display:flex;justify-content:space-between;"><span>MOUSE SENSITIVITY</span><span id="set-sens-val" style="color:#00F0FF;">1.0x</span></span>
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

    this.bindSettingsControls(handlers);
    this.syncLabels();
  }

  private bindSettingsControls(handlers: { onResume: () => void; onRestart: () => void; onMainMenu: () => void }): void {
    const sensEl = document.getElementById('set-sens') as HTMLInputElement;
    const fovEl = document.getElementById('set-fov') as HTMLInputElement;
    const musEl = document.getElementById('set-mus') as HTMLInputElement;
    const sfxEl = document.getElementById('set-sfx') as HTMLInputElement;
    const narrEl = document.getElementById('set-narr') as HTMLInputElement;
    const bloomEl = document.getElementById('set-bloom') as HTMLInputElement;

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

  private syncLabels(): void {
    document.getElementById('set-sens-val')!.textContent = `${this.settings.sensitivityScale.toFixed(1)}x`;
    document.getElementById('set-fov-val')!.textContent = `${this.settings.fov}°`;
    document.getElementById('set-mus-val')!.textContent = `${Math.round(this.settings.musicVol * 100)}%`;
    document.getElementById('set-sfx-val')!.textContent = `${Math.round(this.settings.sfxVol * 100)}%`;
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
}
