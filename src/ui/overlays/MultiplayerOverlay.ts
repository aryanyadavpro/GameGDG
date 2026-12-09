import { HeroClass } from '../../sim/PlayerStates';
import { LevelDescriptor } from '../../levels/levels';
import { MultiplayerClient, TransportKind } from '../../net/MultiplayerClient';
import { RoomMode, RoomSnapshot } from '../../net/Protocol';

export interface MultiplayerOverlayHandlers {
  onCloseLobby: () => void;
  onClassOrMapChanged: (heroClass: HeroClass, mapId: string) => void;
}

/**
 * Custom Room Multiplayer Lobby + Live In-Match Scoreboard.
 * - Zero `backdrop-filter` per Rule 04 performance budget.
 * - Supports Create Room (5-char code), Join by Code, Independent Per-Player Map Selection,
 *   Blade / Gunner hero picker, Race / Co-op / Duel modes, and live sector/kill standings.
 */
export class MultiplayerOverlay {
  public readonly lobbyRoot: HTMLElement;
  public readonly matchHudRoot: HTMLElement;

  private readonly client: MultiplayerClient;
  private readonly levels: readonly LevelDescriptor[];
  private readonly handlers: MultiplayerOverlayHandlers;

  private statusBadgeEl!: HTMLElement;
  private errorBoxEl!: HTMLElement;
  private inProgressModalEl!: HTMLElement;
  private inProgressMsgEl!: HTMLElement;
  private entryPanelEl!: HTMLElement;
  private roomPanelEl!: HTMLElement;
  private roomCodeBadgeEl!: HTMLElement;
  private rosterListEl!: HTMLElement;
  private leaderboardRowsEl!: HTMLElement;
  private leaderboardMetaEl!: HTMLElement;

  private nameInputEl!: HTMLInputElement;
  private codeInputEl!: HTMLInputElement;
  private myClassSelectEl!: HTMLSelectElement;
  private myMapSelectEl!: HTMLSelectElement;
  private hostModeSelectEl!: HTMLSelectElement;
  private independentChkEl!: HTMLInputElement;
  private startMatchBtnEl!: HTMLButtonElement;
  private readyBtnEl!: HTMLButtonElement;
  private returnLobbyBtnEl!: HTMLButtonElement;

  private localClass: HeroClass = 'blade';
  private localMapId = 'MP1';
  private createMode: RoomMode = 'race';
  private createIndependent = true;
  private pendingJoinCode = '';

  constructor(
    client: MultiplayerClient,
    levels: readonly LevelDescriptor[],
    initialClass: HeroClass,
    initialMapId: string,
    handlers: MultiplayerOverlayHandlers
  ) {
    this.client = client;
    this.levels = levels;
    this.localClass = initialClass;
    this.localMapId = initialMapId;
    this.handlers = handlers;

    this.lobbyRoot = document.createElement('div');
    this.lobbyRoot.id = 'mp-lobby-overlay';
    this.lobbyRoot.className = 'gl-scrollable-overlay';
    this.lobbyRoot.style.cssText =
      'position:fixed;inset:0;z-index:135;display:none;align-items:center;justify-content:center;background:rgba(4,8,16,0.90);font-family:var(--font-head);color:#E8F1FF;';

    this.matchHudRoot = document.createElement('div');
    this.matchHudRoot.id = 'mp-match-hud';
    this.matchHudRoot.style.cssText =
      'position:fixed;top:116px;right:24px;z-index:55;display:none;pointer-events:none;width:270px;background:rgba(6,12,22,0.82);border:1px solid rgba(0,240,255,0.45);padding:8px 10px;font-family:var(--font-mono);';

    this.buildLobbyDom();
    this.buildMatchHudDom();
    document.body.appendChild(this.lobbyRoot);
    document.body.appendChild(this.matchHudRoot);
  }

  private renderMapOptions(selectedId: string): string {
    return this.levels
      .map((lvl) => {
        const tag = lvl.id.startsWith('MP') ? 'MEGA' : 'SOLO';
        const shortName = lvl.name.replace(/^MP\d+\s*\/\/\s*|\d+\s*\/\/\s*/, '');
        const sel = lvl.id === selectedId ? 'selected' : '';
        return `<option value="${lvl.id}" ${sel}>[${tag}] ${lvl.id} · ${shortName}</option>`;
      })
      .join('');
  }

  private buildLobbyDom(): void {
    const mapOpts = this.renderMapOptions(this.localMapId);
    this.lobbyRoot.innerHTML = `
      <div class="chamfer gl-modal-card" style="width:min(760px,94vw);background:rgba(8,15,28,0.98);border:1px solid #00F0FF;padding:18px 20px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(0,240,255,0.22);padding-bottom:10px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:10px;color:#00F0FF;letter-spacing:0.16em;">CUSTOM ROOM MULTIPLAYER</div>
            <div style="font-size:22px;font-weight:700;letter-spacing:0.10em;">MULTIPLAYER LOBBY</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span id="mp-status-badge" style="font-family:var(--font-mono);font-size:11px;padding:4px 9px;border:1px solid #00F0FF;color:#00F0FF;background:rgba(0,240,255,0.12);">CONNECTING</span>
            <button id="mp-close-btn" class="chamfer" style="padding:7px 14px;border:1px solid #FF2E88;background:rgba(255,46,136,0.16);color:#FFD6E8;font-family:var(--font-head);font-weight:700;cursor:pointer;">BACK</button>
          </div>
        </div>

        <div id="mp-error-box" style="display:none;background:rgba(60,12,22,0.92);border:1px solid #FF2848;padding:8px 12px;font-family:var(--font-mono);font-size:12px;color:#FFC8D4;"></div>

        <!-- Step 1: Personal Setup -->
        <div class="gl-mp-setup-grid" style="display:grid;grid-template-columns:1fr 1fr 1.35fr;gap:10px;background:rgba(12,22,38,0.82);padding:10px 12px;border:1px solid rgba(124,141,168,0.28);">
          <div>
            <label style="font-family:var(--font-mono);font-size:10px;color:#9EE8FF;">YOUR NAME</label>
            <input id="mp-name-input" type="text" maxlength="16" value="GHOST-01" style="width:100%;margin-top:4px;padding:7px 9px;background:#08101D;border:1px solid rgba(0,240,255,0.45);color:#E8F1FF;font-family:var(--font-mono);font-size:12px;" />
          </div>
          <div>
            <label style="font-family:var(--font-mono);font-size:10px;color:#E6FF00;">CHARACTER</label>
            <select id="mp-class-select" style="width:100%;margin-top:4px;padding:7px 8px;background:#08101D;border:1px solid rgba(230,255,0,0.55);color:#E6FF00;font-family:var(--font-mono);font-size:12px;font-weight:700;">
              <option value="blade">BLADE · Katana</option>
              <option value="gunner">GUNNER · 28m Gun</option>
            </select>
          </div>
          <div>
            <label style="font-family:var(--font-mono);font-size:10px;color:#22FF9A;">YOUR MAP</label>
            <select id="mp-map-select" style="width:100%;margin-top:4px;padding:7px 8px;background:#08101D;border:1px solid rgba(34,255,154,0.55);color:#9EFFD4;font-family:var(--font-mono);font-size:12px;font-weight:700;">
              ${mapOpts}
            </select>
          </div>
        </div>

        <!-- Step 2: Create or Join -->
        <div id="mp-entry-panel" class="gl-mp-entry-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <div style="background:rgba(12,24,42,0.82);border:1px solid rgba(0,240,255,0.45);padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:15px;font-weight:700;color:#00F0FF;letter-spacing:0.08em;">CREATE ROOM</div>
              <select id="mp-create-mode" style="width:100%;padding:7px 8px;background:#08101D;border:1px solid rgba(0,240,255,0.45);color:#E8F1FF;font-family:var(--font-mono);font-size:12px;">
                <option value="race">Mode: Race (Fastest Time)</option>
                <option value="coop">Mode: Co-op (Shared Pads & Boss)</option>
                <option value="duel">Mode: Duel (PvP Combat)</option>
              </select>
              <label style="display:flex;align-items:center;gap:7px;padding:6px 8px;background:#08101D;border:1px solid rgba(34,255,154,0.35);cursor:pointer;font-family:var(--font-mono);font-size:11px;color:#9EFFD4;">
                <input id="mp-create-indep" type="checkbox" checked />
                <span>Allow each player to pick own map</span>
              </label>
            </div>
            <button id="mp-create-btn" class="chamfer" style="padding:11px;border:1px solid #00F0FF;background:rgba(0,240,255,0.20);color:#00F0FF;font-family:var(--font-head);font-size:14px;font-weight:700;letter-spacing:0.12em;cursor:pointer;">+ CREATE ROOM</button>
          </div>

          <div style="background:rgba(12,24,42,0.82);border:1px solid rgba(230,255,0,0.45);padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
            <div>
              <div style="font-size:15px;font-weight:700;color:#E6FF00;letter-spacing:0.08em;">JOIN ROOM</div>
              <input id="mp-code-input" type="text" maxlength="6" placeholder="ROOM CODE" style="width:100%;margin-top:10px;padding:10px 12px;background:#08101D;border:1px solid #E6FF00;color:#E6FF00;font-family:var(--font-mono);font-size:18px;font-weight:700;letter-spacing:0.25em;text-align:center;text-transform:uppercase;" />
            </div>
            <button id="mp-join-btn" class="chamfer" style="padding:11px;border:1px solid #E6FF00;background:rgba(230,255,0,0.18);color:#E6FF00;font-family:var(--font-head);font-size:14px;font-weight:700;letter-spacing:0.12em;cursor:pointer;">JOIN ROOM</button>
          </div>
        </div>

        <!-- Active Room Roster -->
        <div id="mp-room-panel" style="display:none;flex-direction:column;gap:12px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;background:rgba(0,240,255,0.08);border:1px solid rgba(0,240,255,0.45);padding:10px 14px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="font-family:var(--font-mono);font-size:11px;color:#9BB0CE;">CODE:</span>
              <span id="mp-room-code" style="font-family:var(--font-mono);font-size:22px;font-weight:700;color:#E6FF00;letter-spacing:0.22em;">-----</span>
              <button id="mp-copy-code-btn" class="chamfer" style="padding:5px 10px;border:1px solid #00F0FF;background:rgba(0,240,255,0.14);color:#00F0FF;font-family:var(--font-mono);font-size:11px;cursor:pointer;">COPY CODE</button>
              <button id="mp-copy-link-btn" class="chamfer" style="padding:5px 10px;border:1px solid #22FF9A;background:rgba(34,255,154,0.14);color:#9EFFD4;font-family:var(--font-mono);font-size:11px;cursor:pointer;">COPY INVITE</button>
            </div>
            <div style="display:flex;align-items:center;gap:10px;font-family:var(--font-mono);font-size:11px;">
              <select id="mp-host-mode" style="padding:5px 8px;background:#08101D;border:1px solid rgba(0,240,255,0.45);color:#E8F1FF;font-family:var(--font-mono);font-size:11px;">
                <option value="race">Race</option>
                <option value="coop">Co-op</option>
                <option value="duel">Duel (PvP)</option>
              </select>
              <label style="display:flex;align-items:center;gap:5px;color:#9EFFD4;cursor:pointer;">
                <input id="mp-host-indep" type="checkbox" checked />
                <span>Free Map Pick</span>
              </label>
            </div>
          </div>

          <div id="mp-roster-list" style="display:flex;flex-direction:column;gap:6px;"></div>

          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button id="mp-leave-btn" class="chamfer" style="padding:10px 16px;border:1px solid rgba(255,40,72,0.65);background:rgba(255,40,72,0.14);color:#FFB8C6;font-family:var(--font-head);font-weight:700;cursor:pointer;">LEAVE</button>
            <button id="mp-return-btn" class="chamfer" style="display:none;padding:10px 16px;border:1px solid #00F0FF;background:rgba(0,240,255,0.14);color:#00F0FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">LOBBY</button>
            <button id="mp-ready-btn" class="chamfer" style="padding:10px 18px;border:1px solid #E6FF00;background:rgba(230,255,0,0.18);color:#E6FF00;font-family:var(--font-head);font-weight:700;cursor:pointer;">READY</button>
            <button id="mp-start-btn" class="chamfer" style="padding:10px 22px;border:1px solid #22FF9A;background:rgba(34,255,154,0.22);color:#9EFFD4;font-family:var(--font-head);font-size:15px;font-weight:700;letter-spacing:0.12em;cursor:pointer;">START MATCH</button>
          </div>
        </div>
      </div>

      <div id="mp-inprogress-modal" style="position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;background:rgba(4,8,16,0.88);padding:20px;">
        <div class="chamfer" style="width:min(460px,92vw);background:#091322;border:1px solid #FFB822;padding:22px 24px;display:flex;flex-direction:column;gap:14px;">
          <div style="font-family:var(--font-mono);font-size:10px;color:#FFB822;letter-spacing:0.16em;">MATCH ALERT // ACTIVE SESSION</div>
          <div style="font-size:20px;font-weight:700;color:#FFE28A;letter-spacing:0.08em;">ROOM IS CURRENTLY PLAYING</div>
          <div id="mp-inprogress-msg" style="font-family:var(--font-mono);font-size:12px;line-height:1.55;color:#DCE8FA;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:4px;">
            <button id="mp-inprog-cancel-btn" class="chamfer" style="padding:9px 14px;border:1px solid rgba(124,141,168,0.55);background:rgba(124,141,168,0.14);color:#C4D4EB;font-family:var(--font-head);font-weight:700;cursor:pointer;">CANCEL</button>
            <button id="mp-inprog-create-btn" class="chamfer" style="padding:9px 14px;border:1px solid #00F0FF;background:rgba(0,240,255,0.16);color:#00F0FF;font-family:var(--font-head);font-weight:700;cursor:pointer;">CREATE NEW ROOM</button>
            <button id="mp-inprog-join-btn" class="chamfer" style="padding:9px 16px;border:1px solid #FFB822;background:rgba(255,184,34,0.22);color:#FFE28A;font-family:var(--font-head);font-weight:700;cursor:pointer;">JOIN MID-MATCH</button>
          </div>
        </div>
      </div>
    `;

    this.statusBadgeEl = this.lobbyRoot.querySelector('#mp-status-badge')!;
    this.errorBoxEl = this.lobbyRoot.querySelector('#mp-error-box')!;
    this.inProgressModalEl = this.lobbyRoot.querySelector('#mp-inprogress-modal')!;
    this.inProgressMsgEl = this.lobbyRoot.querySelector('#mp-inprogress-msg')!;
    this.entryPanelEl = this.lobbyRoot.querySelector('#mp-entry-panel')!;
    this.roomPanelEl = this.lobbyRoot.querySelector('#mp-room-panel')!;
    this.roomCodeBadgeEl = this.lobbyRoot.querySelector('#mp-room-code')!;
    this.rosterListEl = this.lobbyRoot.querySelector('#mp-roster-list')!;
    this.nameInputEl = this.lobbyRoot.querySelector('#mp-name-input')!;
    this.codeInputEl = this.lobbyRoot.querySelector('#mp-code-input')!;
    this.myClassSelectEl = this.lobbyRoot.querySelector('#mp-class-select')!;
    this.myMapSelectEl = this.lobbyRoot.querySelector('#mp-map-select')!;
    this.hostModeSelectEl = this.lobbyRoot.querySelector('#mp-host-mode')!;
    this.independentChkEl = this.lobbyRoot.querySelector('#mp-host-indep')!;
    this.startMatchBtnEl = this.lobbyRoot.querySelector('#mp-start-btn')!;
    this.readyBtnEl = this.lobbyRoot.querySelector('#mp-ready-btn')!;
    this.returnLobbyBtnEl = this.lobbyRoot.querySelector('#mp-return-btn')!;

    this.myClassSelectEl.value = this.localClass;
    this.myMapSelectEl.value = this.localMapId;

    this.lobbyRoot.querySelector('#mp-close-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideLobby();
      this.handlers.onCloseLobby();
    });

    const createModeEl = this.lobbyRoot.querySelector('#mp-create-mode') as HTMLSelectElement;
    const createIndepEl = this.lobbyRoot.querySelector('#mp-create-indep') as HTMLInputElement;
    createModeEl.addEventListener('change', () => {
      this.createMode = createModeEl.value as RoomMode;
    });
    createIndepEl.addEventListener('change', () => {
      this.createIndependent = createIndepEl.checked;
    });

    this.nameInputEl.addEventListener('change', () => {
      this.client.updatePlayer({ name: this.nameInputEl.value });
    });

    this.myClassSelectEl.addEventListener('change', () => {
      this.localClass = this.myClassSelectEl.value === 'gunner' ? 'gunner' : 'blade';
      this.handlers.onClassOrMapChanged(this.localClass, this.localMapId);
      this.client.updatePlayer({ heroClass: this.localClass });
    });

    this.myMapSelectEl.addEventListener('change', () => {
      this.localMapId = this.myMapSelectEl.value;
      this.handlers.onClassOrMapChanged(this.localClass, this.localMapId);
      this.client.updatePlayer({ mapId: this.localMapId });
    });

    this.lobbyRoot.querySelector('#mp-create-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearError();
      this.client.createRoom({
        name: this.nameInputEl.value || 'RUNNER',
        heroClass: this.localClass,
        mapId: this.localMapId,
        mode: this.createMode,
        allowIndependentMaps: this.createIndependent
      });
    });

    this.lobbyRoot.querySelector('#mp-join-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearError();
      const code = this.codeInputEl.value.trim().toUpperCase();
      if (code.length < 4) {
        this.showError('Please enter a valid 5-character Room Code.');
        return;
      }
      this.client.joinRoom({
        code,
        name: this.nameInputEl.value || 'RUNNER',
        heroClass: this.localClass,
        mapId: this.localMapId
      });
    });

    this.lobbyRoot.querySelector('#mp-copy-code-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      const code = this.roomCodeBadgeEl.textContent || '';
      if (code && navigator.clipboard) {
        void navigator.clipboard.writeText(code);
      }
    });

    const copyLinkBtn = this.lobbyRoot.querySelector('#mp-copy-link-btn') as HTMLButtonElement;
    copyLinkBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const code = this.roomCodeBadgeEl.textContent || '';
      if (code && navigator.clipboard) {
        const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
        void navigator.clipboard.writeText(shareUrl);
        copyLinkBtn.textContent = 'COPIED ✓';
        window.setTimeout(() => {
          copyLinkBtn.textContent = 'COPY INVITE';
        }, 1600);
      }
    });

    this.hostModeSelectEl.addEventListener('change', () => {
      this.client.updateRoomSettings({ mode: this.hostModeSelectEl.value as RoomMode });
    });
    this.independentChkEl.addEventListener('change', () => {
      this.client.updateRoomSettings({ allowIndependentMaps: this.independentChkEl.checked });
    });

    this.readyBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const me = this.client.room?.players.find((p) => p.id === this.client.selfId);
      this.client.updatePlayer({ ready: !(me?.ready ?? false) });
    });

    this.startMatchBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.client.startMatch();
    });

    this.returnLobbyBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.client.returnToLobby();
    });

    this.lobbyRoot.querySelector('#mp-leave-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearError();
      this.client.leaveRoom();
    });

    this.lobbyRoot.querySelector('#mp-inprog-cancel-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideInProgressModal();
    });

    this.lobbyRoot.querySelector('#mp-inprog-create-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideInProgressModal();
      this.clearError();
      this.client.createRoom({
        name: this.nameInputEl.value || 'RUNNER',
        heroClass: this.localClass,
        mapId: this.localMapId,
        mode: this.createMode,
        allowIndependentMaps: this.createIndependent
      });
    });

    this.lobbyRoot.querySelector('#mp-inprog-join-btn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      const code = (this.pendingJoinCode || this.codeInputEl.value).trim().toUpperCase();
      this.hideInProgressModal();
      this.clearError();
      if (code.length < 4) {
        this.showError('Please enter a valid 5-character Room Code.');
        return;
      }
      this.client.joinRoom({
        code,
        name: this.nameInputEl.value || 'RUNNER',
        heroClass: this.localClass,
        mapId: this.localMapId,
        forceJoinPlaying: true
      });
    });
  }

  private buildMatchHudDom(): void {
    this.matchHudRoot.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(0,240,255,0.28);padding-bottom:4px;margin-bottom:5px;">
        <span style="font-size:10px;font-weight:700;color:#00F0FF;letter-spacing:0.12em;">SQUAD ROOM</span>
        <span id="mp-hud-meta" style="font-size:10px;color:#E6FF00;font-weight:700;">-----</span>
      </div>
      <div id="mp-hud-rows" style="display:flex;flex-direction:column;gap:3px;font-size:10px;"></div>
    `;
    this.leaderboardMetaEl = this.matchHudRoot.querySelector('#mp-hud-meta')!;
    this.leaderboardRowsEl = this.matchHudRoot.querySelector('#mp-hud-rows')!;
  }

  public showLobby(): void {
    this.client.connect();
    this.lobbyRoot.style.display = 'flex';
  }

  public hideLobby(): void {
    this.hideInProgressModal();
    this.lobbyRoot.style.display = 'none';
  }

  public isLobbyOpen(): boolean {
    return this.lobbyRoot.style.display !== 'none';
  }

  public setLocalSelection(heroClass: HeroClass, mapId: string): void {
    this.localClass = heroClass;
    this.localMapId = mapId;
    this.myClassSelectEl.value = heroClass;
    this.myMapSelectEl.value = mapId;
  }

  public showError(msg: string, code?: string, roomCode?: string): void {
    this.errorBoxEl.textContent = msg;
    this.errorBoxEl.style.display = 'block';
    if (code === 'IN_PROGRESS') {
      this.pendingJoinCode = (roomCode || this.codeInputEl.value || '').trim().toUpperCase();
      this.inProgressMsgEl.textContent =
        msg ||
        `Room ${this.pendingJoinCode || '-----'} is currently under playing. You can join mid-match now or create a new room.`;
      this.inProgressModalEl.style.display = 'flex';
    }
  }

  public hideInProgressModal(): void {
    this.inProgressModalEl.style.display = 'none';
  }

  public clearError(): void {
    this.errorBoxEl.style.display = 'none';
    this.hideInProgressModal();
  }

  public prefillJoinCode(code: string): void {
    this.codeInputEl.value = code.trim().toUpperCase().slice(0, 6);
  }

  public updateTransportStatus(transport: TransportKind, pingMs: number): void {
    if (transport === 'websocket' || transport === 'cloud-p2p') {
      this.statusBadgeEl.textContent = `ONLINE • ${pingMs || 1}ms`;
      this.statusBadgeEl.style.color = '#22FF9A';
      this.statusBadgeEl.style.borderColor = '#22FF9A';
    } else if (transport === 'cloud-relay') {
      const okDb = this.client.cloudStorage === 'mongodb';
      this.statusBadgeEl.textContent = okDb ? `ONLINE • ${pingMs || 1}ms` : `TEMP ROOMS • ${pingMs || 1}ms`;
      this.statusBadgeEl.style.color = okDb ? '#22FF9A' : '#FFB822';
      this.statusBadgeEl.style.borderColor = okDb ? '#22FF9A' : '#FFB822';
    } else if (transport === 'broadcast') {
      this.statusBadgeEl.textContent = 'LOCAL • 1ms';
      this.statusBadgeEl.style.color = '#E6FF00';
      this.statusBadgeEl.style.borderColor = '#E6FF00';
    } else if (transport === 'connecting') {
      this.statusBadgeEl.textContent = 'LINKING...';
      this.statusBadgeEl.style.color = '#00F0FF';
      this.statusBadgeEl.style.borderColor = '#00F0FF';
    } else {
      this.statusBadgeEl.textContent = 'OFFLINE';
      this.statusBadgeEl.style.color = '#9BB0CE';
      this.statusBadgeEl.style.borderColor = 'rgba(124,141,168,0.4)';
    }
  }

  public renderRoom(room: RoomSnapshot | null): void {
    if (!room) {
      this.entryPanelEl.style.display = 'grid';
      this.roomPanelEl.style.display = 'none';
      this.matchHudRoot.style.display = 'none';
      this.roomCodeBadgeEl.textContent = '-----';
      return;
    }

    this.hideInProgressModal();
    this.clearError();
    this.codeInputEl.value = '';
    this.entryPanelEl.style.display = 'none';
    this.roomPanelEl.style.display = 'flex';
    this.roomCodeBadgeEl.textContent = room.code;

    const isHost = room.hostId === this.client.selfId;
    this.hostModeSelectEl.value = room.mode;
    this.hostModeSelectEl.disabled = !isHost;
    this.independentChkEl.checked = room.allowIndependentMaps;
    this.independentChkEl.disabled = !isHost;
    this.myMapSelectEl.disabled = !room.allowIndependentMaps && !isHost;
    this.startMatchBtnEl.style.display = isHost ? 'inline-block' : 'none';
    this.returnLobbyBtnEl.style.display = isHost && room.state === 'playing' ? 'inline-block' : 'none';

    const me = room.players.find((p) => p.id === this.client.selfId);
    this.readyBtnEl.textContent = me?.ready ? 'READY ✓' : 'READY UP';

    this.rosterListEl.innerHTML = room.players
      .map((p) => {
        const hex = '#' + p.trimHex.toString(16).padStart(6, '0');
        const mapLabel = this.levels.find((l) => l.id === p.mapId)?.id || p.mapId;
        const roleBadge = p.heroClass === 'gunner' ? 'RAIL-GUNNER (28m)' : 'CYBER-BLADE';
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:rgba(12,20,34,0.88);border-left:4px solid ${hex};border-top:1px solid rgba(124,141,168,0.2);">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="font-weight:700;color:${hex};">${p.name}</span>
              ${p.isHost ? '<span style="font-family:var(--font-mono);font-size:10px;background:rgba(230,255,0,0.18);color:#E6FF00;padding:1px 6px;">HOST</span>' : ''}
              ${p.id === this.client.selfId ? '<span style="font-family:var(--font-mono);font-size:10px;color:#00F0FF;">(YOU)</span>' : ''}
            </div>
            <div style="display:flex;align-items:center;gap:12px;font-family:var(--font-mono);font-size:11px;">
              <span style="color:#E8F1FF;">${roleBadge}</span>
              <span style="color:#9EFFD4;border:1px solid rgba(34,255,154,0.4);padding:1px 7px;">MAP: ${mapLabel}</span>
              <span style="color:${p.ready ? '#22FF9A' : '#9BB0CE'};font-weight:700;">${p.ready ? 'READY' : 'WAIT'}</span>
            </div>
          </div>
        `;
      })
      .join('');

    if (room.state === 'playing') {
      this.matchHudRoot.style.display = 'block';
      this.leaderboardMetaEl.textContent = `${room.code} • ${room.mode.toUpperCase()} • ${this.client.pingMs || 1}ms`;
      const sorted = [...room.players].sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (b.sector !== a.sector) return b.sector - a.sector;
        return b.kills - a.kills;
      });
      this.leaderboardRowsEl.innerHTML = sorted
        .map((p) => {
          const hex = '#' + p.trimHex.toString(16).padStart(6, '0');
          const stat = p.finished ? `${p.finishTime.toFixed(1)}s` : `S${p.sector + 1} • ${p.kills}K`;
          const cls = p.heroClass === 'gunner' ? 'GUN' : 'BLD';
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;border-left:2px solid ${hex};padding-left:5px;">
              <span style="color:${hex};">${p.name.slice(0, 9)} [${cls}]</span>
              <span style="color:#9BB0CE;">${p.mapId} • ${stat}</span>
            </div>
          `;
        })
        .join('');
    } else {
      this.matchHudRoot.style.display = 'none';
    }
  }
}
