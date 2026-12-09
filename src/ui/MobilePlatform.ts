/**
 * Mobile viewport, fullscreen API, orientation lock, and device capability helpers.
 */
export class MobilePlatform {
  private static readonly listeners: Array<() => void> = [];
  private static initialized = false;

  public static isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints > 0 : false;
    return coarse || maxTouch || 'ontouchstart' in window;
  }

  public static isCompactViewport(): boolean {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= 920 || window.innerHeight <= 540;
  }

  public static isFullscreenSupported(): boolean {
    if (typeof document === 'undefined') return false;
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    return Boolean(docEl.requestFullscreen || docEl.webkitRequestFullscreen);
  }

  public static isFullscreen(): boolean {
    if (typeof document === 'undefined') return false;
    const d = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(document.fullscreenElement || d.webkitFullscreenElement);
  }

  public static isStandalonePwa(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = navigator as Navigator & { standalone?: boolean };
    const mqFullscreen = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: fullscreen)').matches;
    const mqStandalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    return Boolean(nav.standalone || mqFullscreen || mqStandalone);
  }

  public static async enterFullscreenAndLandscape(): Promise<boolean> {
    if (typeof document === 'undefined') return false;
    let entered = this.isFullscreen();
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!entered) {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
          entered = true;
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
          entered = true;
        }
      }
    } catch {
      // Browsers may reject fullscreen outside direct gesture or on iPhone Safari
    }

    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: 'landscape' | 'portrait') => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Graceful fallback on iOS/desktop browsers where orientation lock is unsupported
    }

    this.syncBodyClasses();
    return entered || this.isStandalonePwa();
  }

  public static async exitFullscreen(): Promise<void> {
    if (typeof document === 'undefined') return;
    try {
      const orientation = screen.orientation as ScreenOrientation & { unlock?: () => void };
      if (orientation && typeof orientation.unlock === 'function') {
        orientation.unlock();
      }
    } catch {
      // ignore
    }
    try {
      const d = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (d.webkitFullscreenElement && d.webkitExitFullscreen) {
        await d.webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
    this.syncBodyClasses();
  }

  public static async toggleFullscreen(): Promise<boolean> {
    if (this.isFullscreen()) {
      await this.exitFullscreen();
      return false;
    }
    return this.enterFullscreenAndLandscape();
  }

  public static syncBodyClasses(): void {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('is-touch-device', this.isTouchDevice());
    document.body.classList.toggle('is-compact-viewport', this.isCompactViewport());
    document.body.classList.toggle('is-fullscreen', this.isFullscreen() || this.isStandalonePwa());
  }

  public static onViewportChange(cb: () => void): void {
    this.listeners.push(cb);
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const notify = () => {
      this.syncBodyClasses();
      for (let i = 0; i < this.listeners.length; i++) {
        this.listeners[i]();
      }
    };

    window.addEventListener('resize', notify);
    window.addEventListener('orientationchange', notify);
    document.addEventListener('fullscreenchange', notify);
    document.addEventListener('webkitfullscreenchange', notify);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', notify);
    }
    this.syncBodyClasses();
  }
}
