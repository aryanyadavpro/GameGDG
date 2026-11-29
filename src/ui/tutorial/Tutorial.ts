import { World } from '../../sim/World';
import { PlayerState } from '../../sim/PlayerStates';

export interface TutorialStep {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  tag: string;
  keyChips: string[];
  instruction: string;
  tip: string;
  accent: 'cyan' | 'yellow' | 'magenta';
  isCompleted: boolean;
}

export class TutorialSystem {
  public root: HTMLElement;
  private currentStepId: string | null = null;

  private readonly steps: TutorialStep[] = [
    {
      id: 'step_move',
      minX: -6, maxX: 6,
      minZ: -14, maxZ: 4,
      tag: 'DHARMA ROOFTOPS // KINETICS',
      keyChips: ['W', 'A', 'S', 'D', 'SPACE'],
      instruction: 'SPRINT ACROSS ROOFTOP AND JUMP CHASM',
      tip: 'PRESS [SPACE] AT LEDGE FOR 2.2M APEX. COYOTE GRACE: 100 MS.',
      accent: 'cyan',
      isCompleted: false
    },
    {
      id: 'step_slide',
      minX: -6, maxX: 6,
      minZ: -33, maxZ: -19,
      tag: 'LOW CLEARANCE // CONDUIT',
      keyChips: ['C'],
      instruction: 'PRESS [C] WHILE RUNNING TO SLIDE UNDER PIPE GANTRY',
      tip: 'SLIDE PROFILES TO 1.0M HEIGHT AND BOOSTS MOMENTUM.',
      accent: 'cyan',
      isCompleted: false
    },
    {
      id: 'step_slash',
      minX: -6, maxX: 6,
      minZ: -54, maxZ: -38,
      tag: 'COMBAT // ENFORCER BLADE',
      keyChips: ['LMB', 'SHIFT'],
      instruction: 'STRIKE WITH KATANA [LMB] OR DASH-SLASH [SHIFT] THROUGH ENFORCER',
      tip: 'TIMED [LMB] DURING ENEMY RED TELEGRAPH PARRIES FOR INSTANT KILL.',
      accent: 'magenta',
      isCompleted: false
    },
    {
      id: 'step_wallrun',
      minX: 6, maxX: 35,
      minZ: -51, maxZ: -41,
      tag: '90° TURN // WALL-RUN CHAIN',
      keyChips: ['W', 'SPACE'],
      instruction: 'HOLD [W] TO WALL-RUN // [SPACE] TO WALL-JUMP TO OPPOSITE PANEL',
      tip: 'WALL CONTACT REFILLS AIR-DASH [SHIFT] AND CARRIES YOU CLEANLY.',
      accent: 'cyan',
      isCompleted: false
    },
    {
      id: 'step_lasers',
      minX: 34, maxX: 48,
      minZ: -76, maxZ: -58,
      tag: 'SECTOR 01 // DHARMA BAY',
      keyChips: ['C', 'RMB'],
      instruction: 'SLIDE UNDER STATIC LASER // TIME THE PULSING GATE',
      tip: 'HOLD [RMB] FOR SENSORY BOOST (0.3X SLOW-MO) TO READ PATTERNS.',
      accent: 'magenta',
      isCompleted: false
    },
    {
      id: 'step_dash_glass',
      minX: -16, maxX: -4,
      minZ: -119, maxZ: -101,
      tag: 'SHATTER // 7.5M CHASM',
      keyChips: ['SHIFT'],
      instruction: 'DASH [SHIFT] OVER CHASM AND SHATTER THE CYAN GLASS WALL',
      tip: 'DASH REACHES 8M AND SLICES THROUGH GLASS AND ENEMIES.',
      accent: 'yellow',
      isCompleted: false
    },
    {
      id: 'step_grapple',
      minX: -17, maxX: -3,
      minZ: -153, maxZ: -131,
      tag: 'TETHER // ABYSS CROSSING',
      keyChips: ['E', 'SPACE'],
      instruction: 'AIM AT YELLOW ANCHOR AND HOLD [E] TO GRAPPLE ACROSS',
      tip: 'PRESS [SPACE] TO RELEASE WITH A 1.15X LAUNCH BOOST.',
      accent: 'yellow',
      isCompleted: false
    },
    {
      id: 'step_ghost_door',
      minX: -22, maxX: -2,
      minZ: -172, maxZ: -154,
      tag: 'PARADOX ENGINE // DUAL ROUTE',
      keyChips: ['PAD', 'E'],
      instruction: 'USE GHOST PAD TO HOLD DOOR — OR WALL-RUN LEFT EXTERIOR BYPASS',
      tip: 'PAST RECORDED GHOSTS HOLD SWITCHES WHILE YOU SPRINT THROUGH.',
      accent: 'cyan',
      isCompleted: false
    }
  ];

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'tutorial-root';
    this.root.style.cssText = `
      position: fixed;
      bottom: 122px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: none;
      z-index: 60;
      transition: opacity 0.2s ease-out;
      opacity: 0;
    `;
    document.body.appendChild(this.root);
  }

  public update(world: World): void {
    const px = world.player.posX;
    const pz = world.player.posZ;
    const state = world.player.state;

    for (let i = 0; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (s.id === 'step_slide' && state === PlayerState.Slide) s.isCompleted = true;
      else if (s.id === 'step_wallrun' && state === PlayerState.WallRun) s.isCompleted = true;
      else if (s.id === 'step_grapple' && state === PlayerState.Grapple) s.isCompleted = true;
    }

    let activeStep: TutorialStep | null = null;
    for (let i = 0; i < this.steps.length; i++) {
      const s = this.steps[i];
      if (px >= s.minX && px <= s.maxX && pz >= s.minZ && pz <= s.maxZ) {
        activeStep = s;
        break;
      }
    }

    if (!activeStep) {
      if (this.currentStepId !== null) {
        this.currentStepId = null;
        this.root.style.opacity = '0';
      }
      return;
    }

    if (this.currentStepId !== activeStep.id) {
      this.currentStepId = activeStep.id;
      this.renderStep(activeStep);
    }
  }

  private renderStep(step: TutorialStep): void {
    const color = step.accent === 'yellow' ? '#E6FF00' : step.accent === 'magenta' ? '#FF2E88' : '#00F0FF';
    const glow = step.accent === 'yellow' ? 'var(--glow-yellow)' : step.accent === 'magenta' ? 'var(--glow-magenta)' : 'var(--glow-cyan)';

    let keyChipsHtml = '';
    for (let i = 0; i < step.keyChips.length; i++) {
      keyChipsHtml += `<span style="background:rgba(255,255,255,0.08);border:1px solid ${color};padding:2px 7px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:#E8F1FF;margin-right:6px;">[${step.keyChips[i]}]</span>`;
    }

    this.root.innerHTML = `
      <div class="chamfer" style="
        background: rgba(8, 16, 28, 0.88);
        border: 1px solid ${color};
        box-shadow: ${glow};
        padding: 12px 24px;
        min-width: 440px;
        max-width: 600px;
        text-align: center;
      ">
        <div style="font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.16em;color:${color};margin-bottom:4px;">${step.tag}</div>
        <div style="font-family:var(--font-head);font-size:16px;font-weight:700;color:#E8F1FF;letter-spacing:0.10em;margin-bottom:4px;">
          ${keyChipsHtml} ${step.instruction}
        </div>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-dim);">${step.tip}</div>
      </div>
    `;
    this.root.style.opacity = '1';
  }
}
