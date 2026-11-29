import { MathUtil } from '../core/MathUtil';

export class PointerLook {
  public yaw = 0;   // Radians
  public pitch = 0; // Radians
  public sensitivity = 0.0022; // Radians per mouse pixel
  public isLocked = false;
  
  private targetElement: HTMLElement | null = null;
  private onLockLostCallbacks: (() => void)[] = [];

  constructor() {}

  public attach(element: HTMLElement): void {
    this.targetElement = element;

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

      this.yaw = MathUtil.normalizeAngle(this.yaw - e.movementX * this.sensitivity);
      
      const pitchDelta = e.movementY * this.sensitivity;
      const maxPitch = MathUtil.degToRad(89.0);
      this.pitch = MathUtil.clamp(this.pitch - pitchDelta, -maxPitch, maxPitch);
    });
  }

  public requestLock(): void {
    if (this.targetElement && !this.isLocked) {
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
