import { MathUtil } from '../core/MathUtil';

export class PointerLook {
  public yaw = 0;   // Radians
  public pitch = 0; // Radians
  public sensitivity = 0.0022; // Radians per mouse pixel
  public isLocked = false;
  public allowUnlockedInput = false;
  
  private targetElement: HTMLElement | null = null;
  private onLockLostCallbacks: (() => void)[] = [];

  constructor() {}

  public attach(element: HTMLElement): void {
    this.targetElement = element;
    if (typeof document === 'undefined') return;

    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.targetElement;
      if (!this.isLocked) {
        for (const cb of this.onLockLostCallbacks) {
          cb();
        }
      }
    });

    document.addEventListener('mousemove', (e: MouseEvent) => {
      if (!this.isLocked) return;

      this.applyLookDelta(-e.movementX * this.sensitivity, -e.movementY * this.sensitivity);
    });
  }

  public applyLookDelta(deltaYawRad: number, deltaPitchRad: number): void {
    this.yaw = MathUtil.normalizeAngle(this.yaw + deltaYawRad);
    const maxPitch = MathUtil.degToRad(89.0);
    this.pitch = MathUtil.clamp(this.pitch + deltaPitchRad, -maxPitch, maxPitch);
  }

  public requestLock(): void {
    if (this.allowUnlockedInput) return;
    if (this.targetElement && !this.isLocked && typeof this.targetElement.requestPointerLock === 'function') {
      try {
        // Prefer unadjustedMovement where supported
        const promise = (this.targetElement as any).requestPointerLock({
          unadjustedMovement: true
        });
        if (promise && promise.catch) {
          promise.catch(() => {
            this.targetElement?.requestPointerLock();
          });
        }
      } catch {
        this.targetElement.requestPointerLock();
      }
    }
  }

  public exitLock(): void {
    if (document.exitPointerLock && this.isLocked) {
      document.exitPointerLock();
    }
  }

  public onLockLost(cb: () => void): void {
    this.onLockLostCallbacks.push(cb);
  }
}
