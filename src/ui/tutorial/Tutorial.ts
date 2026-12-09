import { World } from '../../sim/World';
import { PlayerState } from '../../sim/PlayerStates';

interface BasicKeyHint {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  keys: string[];
  label: string;
}

/**
 * Minimal first-time-only key hint popups.
 * Automatically disables permanently once first run completes or is unlocked.
 */
export class TutorialSystem {
  public root: HTMLElement;
  public isEnabled = true;
  private isTouchLayout = false;
  private currentId: string | null = null;
  private readonly seen = new Set<string>();

  private readonly hints: BasicKeyHint[] = [
    {
      id: 'h_move',
      minX: -6, maxX: 6, minZ: -16, maxZ: 4,
      keys: ['W A S D', 'SPACE'],
      label: 'MOVE & JUMP'
    },
    {
      id: 'h_crouch',
      minX: -6, maxX: 6, minZ: -33, maxZ: -19,
      keys: ['C'],
      label: 'CROUCH / SLIDE UNDER'
    },
    {
      id: 'h_combat',
      minX: -6, maxX: 6, minZ: -54, maxZ: -38,
      keys: ['LMB', 'RMB'],
      label: 'LMB BLOCK / PARRY  •  RMB ATTACK'
    },
    {
      id: 'h_wallrun',
      minX: 6, maxX: 35, minZ: -51, maxZ: -41,
      keys: ['W', 'SPACE'],
      label: 'HOLD W ON WALL  •  SPACE TO WALL-JUMP'
    },
    {
      id: 'h_dash',
      minX: -16, maxX: -4, minZ: -119, maxZ: -101,
      keys: ['SHIFT'],
      label: 'DASH OVER CHASM & SHATTER GLASS'
    },
    {
      id: 'h_grapple',
      minX: -17, maxX: -3, minZ: -153, maxZ: -131,
      keys: ['E'],
      label: 'GRAPPLE YELLOW ANCHOR'
    },
    {
      id: 'h_slowmo',
      minX: 34, maxX: 48, minZ: -76, maxZ: -58,
      keys: ['Q'],
      label: 'SLOW-MO SENSORY BOOST'
    }
  ];

  constructor(enabled: boolean = true) {
    this.isEnabled = enabled;
    this.root = document.createElement('div');
    this.root.id = 'tutorial-root';
    this.root.style.cssText = `
      position: fixed;
      bottom: 96px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: none;
      z-index: 60;
      opacity: 0;
      transition: opacity 0.16s ease-out;
    `;
    document.body.appendChild(this.root);
  }

  public setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
    if (!enabled) {
      this.currentId = null;
      this.root.style.opacity = '0';
    }
  }

  public setTouchLayout(enabled: boolean): void {
    if (this.isTouchLayout === enabled) return;
    this.isTouchLayout = enabled;
    this.root.style.top = enabled ? 'calc(96px + var(--safe-top))' : '';
    this.root.style.bottom = enabled ? 'auto' : '96px';
  }

  public update(world: World): void {
    if (!this.isEnabled) return;

    const px = world.player.posX;
    const pz = world.player.posZ;
    const st = world.player.state;

    // Auto-dismiss once the action is performed
    if (st === PlayerState.Slide || world.player.isCrouching) this.seen.add('h_crouch');
    if (st === PlayerState.WallRun) this.seen.add('h_wallrun');
    if (st === PlayerState.Dash) this.seen.add('h_dash');
    if (st === PlayerState.Grapple) this.seen.add('h_grapple');
    if (world.player.isBlocking || world.player.slashActiveTicks > 0) this.seen.add('h_combat');
    if (world.isSlowmoActive) this.seen.add('h_slowmo');

    let active: BasicKeyHint | null = null;
    for (let i = 0; i < this.hints.length; i++) {
      const h = this.hints[i];
      if (this.seen.has(h.id)) continue;
      if (px >= h.minX && px <= h.maxX && pz >= h.minZ && pz <= h.maxZ) {
        active = h;
        break;
      }
    }

    if (!active) {
      if (this.currentId !== null) {
        this.currentId = null;
        this.root.style.opacity = '0';
      }
      return;
    }

    if (this.currentId !== active.id) {
      this.currentId = active.id;
      let keysHtml = '';
      for (let i = 0; i < active.keys.length; i++) {
        keysHtml += `<span style="border:1px solid #00F0FF;background:rgba(0,240,255,0.14);color:#00F0FF;padding:2px 8px;font-family:var(--font-mono);font-size:12px;font-weight:700;margin-right:6px;">${active.keys[i]}</span>`;
      }
      this.root.innerHTML = `
        <div class="chamfer" style="background:rgba(5,12,22,0.86);border:1px solid rgba(0,240,255,0.65);padding:8px 16px;display:flex;align-items:center;gap:8px;white-space:nowrap;">
          ${keysHtml}
          <span style="font-family:var(--font-head);font-size:13px;font-weight:700;letter-spacing:0.12em;color:#E8F1FF;">${active.label}</span>
        </div>
      `;
      this.root.style.opacity = '1';
    }
  }
}
