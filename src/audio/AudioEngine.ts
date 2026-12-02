import { EventBus } from '../core/EventBus';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padSubOsc: OscillatorNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private isMusicPlaying = false;
  private isMusicMuted = false;
  private isNarrationDucked = false;
  private musicVolumeScale = 0.85;
  private sfxVolumeScale = 0.85;
  private narrationEnabled = true;
  private musicInterval: any = null;
  private cachedDeepVoice: SpeechSynthesisVoice | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private phraseTimers: number[] = [];
  private narrationToken = 0;
  private readonly narrationFinishedPayload: Record<string, never> = {};

  constructor() {
    this.initVoiceSelection();
    this.setupEvents();
  }

  private selectBestDeepVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      const n = v.name.toLowerCase();
      const langEn = v.lang.toLowerCase().startsWith('en') ? 40 : 0;
      const isNeural = /natural|neural|online/i.test(n) ? 100 : /google uk english male/i.test(n) ? 80 : 0;
      const isDeepMale = /andrew|brian|guy|christopher|steffan|eric|davis|tony|roger|daniel|alex|ryan|mark|george|male|baritone/i.test(n) ? 45 : 0;
      const avoidDavid = /david|zira|hazel|helena|sabina/i.test(n) ? -25 : 0;
      return langEn + isNeural + isDeepMale + avoidDavid;
    };
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;

    let best = voices[0];
    let bestScore = -999;
    for (let i = 0; i < voices.length; i++) {
      const s = scoreVoice(voices[i]);
      if (s > bestScore) {
        bestScore = s;
        best = voices[i];
      }
    }
    this.cachedDeepVoice = best;
  }

  private initVoiceSelection(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.selectBestDeepVoice();
    window.speechSynthesis.addEventListener('voiceschanged', () => this.selectBestDeepVoice());
  }

  private initCtx(): void {
    if (this.ctx) return;
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) return;

    this.ctx = new AudioCtxClass();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.80;

    this.filterNode = this.ctx.createBiquadFilter();
    this.filterNode.type = 'lowpass';
    this.filterNode.frequency.value = 22000;

    // Ultra-warm sub lowpass on ambient drone so background never buzzes or fatigues ears
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 260;
    this.musicFilter.Q.value = 0.7;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.isMusicMuted ? 0 : 0.24 * this.musicVolumeScale;

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.56 * this.sfxVolumeScale;

    this.sfxGain.connect(this.filterNode);
    this.musicFilter.connect(this.musicGain);
    this.musicGain.connect(this.filterNode);
    this.filterNode.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
  }

  public unlock(): void {
    this.initCtx();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (!this.isMusicPlaying) {
      this.startMusic();
    }
  }

  private setupEvents(): void {
    EventBus.on('JumpStarted', () => this.playJump());
    EventBus.on('SlashFired', (p) => this.playSlash(p.style ?? 0));
    EventBus.on('EnemyKilled', () => this.playKill());
    EventBus.on('DeflectTriggered', () => this.playDeflect());
    EventBus.on('BlockClashed', () => this.playBlockClash());
    EventBus.on('BossAttackTelegraph', () => this.playBossTelegraph());
    EventBus.on('BossShockwaveSlam', () => this.playBossShockwaveSlam());
    EventBus.on('BossEntryStarted', () => this.playBossEntryApproach());
    EventBus.on('BossEntryImpact', () => this.playBossShockwaveSlam());
    EventBus.on('BossDamaged', () => this.playBossDamaged());
    EventBus.on('BossPhase2', () => this.playBossShockwaveSlam());
    EventBus.on('BossPostureBroken', () => this.playBossRiposte());
    EventBus.on('BossDefeated', () => this.playBossDefeated());
    EventBus.on('GlassBroken', () => this.playGlass());
    EventBus.on('PylonDestroyed', () => this.playGlass());
    EventBus.on('SlowmoToggled', (p) => this.setSlowmo(p.active));
    EventBus.on('DashStarted', () => this.playDash());
    EventBus.on('WallRunStarted', () => this.playWallRun());
    EventBus.on('SlideStarted', () => this.playSlide());
    EventBus.on('GrappleAttached', () => this.playGrapple());
    EventBus.on('PlayerDamaged', () => this.playDamageHit());
    EventBus.on('HealthPickedUp', () => this.playHealthPickup());
    EventBus.on('GunShotFired', () => this.playGunshot());
    EventBus.on('GunEmpty', () => this.playDryFire());
    EventBus.on('AmmoPickedUp', () => this.playAmmoPickup());
    EventBus.on('BossRiposte', () => this.playBossRiposte());
    EventBus.on('PlayerDied', () => this.playDeath());
    EventBus.on('CheckpointReached', () => this.playCheckpoint());
    EventBus.on('SectorCleared', () => this.playVictory());
    EventBus.on('NarrationCue', (p) => this.speakNarration(p.text));
    EventBus.on('NarrationStop', () => this.stopNarration());
  }

  public playSlash(style: number = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (style === 2) {
      // 360° Tsukikage Spin Finisher: deep circular whoosh + metallic ring
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(115, t + 0.18);
      gain.gain.setValueAtTime(0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.20);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.21);

      const ring = this.ctx.createOscillator();
      const rg = this.ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1420, t);
      ring.frequency.exponentialRampToValueAtTime(860, t + 0.15);
      rg.gain.setValueAtTime(0.18, t);
      rg.gain.exponentialRampToValueAtTime(0.01, t + 0.16);
      ring.connect(rg);
      rg.connect(this.sfxGain);
      ring.start(t);
      ring.stop(t + 0.17);
    } else if (style === 3) {
      // Lightning Piercing Thrust: sharp high-velocity air snap
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1680, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.08);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.10);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.11);
    } else if (style === 4) {
      // Plunging Helm-Splitter: heavy vertical overhead cleave
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(490, t);
      osc.frequency.exponentialRampToValueAtTime(88, t + 0.16);
      gain.gain.setValueAtTime(0.35, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.19);
    } else if (style === 5) {
      // Rising Crescent Uppercut: ascending bright slash sweep
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(1240, t + 0.10);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.13);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(style === 1 ? 1080 : 950, t);
      osc.frequency.exponentialRampToValueAtTime(style === 1 ? 260 : 220, t + 0.09);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  public playKill(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.14);
    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playDeflect(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, t);
    osc.frequency.exponentialRampToValueAtTime(2240, t + 0.08);
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.22);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.23);
  }

  public playBlockClash(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1120, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.09);
    gain.gain.setValueAtTime(0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playBossTelegraph(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(72, t + 0.35);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.38);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  public playBossEntryApproach(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.72);
    gain.gain.setValueAtTime(0.04, t);
    gain.gain.linearRampToValueAtTime(0.45, t + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.76);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.78);
  }

  public playBossShockwaveSlam(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.48);
    gain.gain.setValueAtTime(0.75, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.50);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  public playBossDamaged(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.24);
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public playBossDefeated(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.85);
    gain.gain.setValueAtTime(0.75, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.9);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.92);
  }

  public playGlass(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2100, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.16);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.17);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  public playGunshot(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(240, t);
    sub.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    subGain.gain.setValueAtTime(0.55, t);
    subGain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.13);

    const coil = this.ctx.createOscillator();
    const coilGain = this.ctx.createGain();
    coil.type = 'triangle';
    coil.frequency.setValueAtTime(2400, t);
    coil.frequency.exponentialRampToValueAtTime(560, t + 0.08);
    coilGain.gain.setValueAtTime(0.32, t);
    coilGain.gain.exponentialRampToValueAtTime(0.01, t + 0.09);
    coil.connect(coilGain);
    coilGain.connect(this.sfxGain);
    coil.start(t);
    coil.stop(t + 0.10);
  }

  public playDryFire(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.035);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  public playAmmoPickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + 0.11);
    gain.gain.setValueAtTime(0.40, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playJump(): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    const t = this.ctx.currentTime;
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(380, t + 0.12);

    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playDash(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    // Sub hit
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(90, t);
    subOsc.frequency.exponentialRampToValueAtTime(30, t + 0.18);
    subGain.gain.setValueAtTime(0.8, t);
    subGain.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    subOsc.connect(subGain);
    subGain.connect(this.sfxGain);
    subOsc.start(t);
    subOsc.stop(t + 0.19);

    // Sharp air cut noise
    const noiseOsc = this.ctx.createOscillator();
    const noiseGain = this.ctx.createGain();
    noiseOsc.type = 'sawtooth';
    noiseOsc.frequency.setValueAtTime(800, t);
    noiseOsc.frequency.exponentialRampToValueAtTime(120, t + 0.15);
    noiseGain.gain.setValueAtTime(0.4, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
    noiseOsc.connect(noiseGain);
    noiseGain.connect(this.sfxGain);
    noiseOsc.start(t);
    noiseOsc.stop(t + 0.16);
  }

  public playWallRun(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.linearRampToValueAtTime(440, t + 0.1);

    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  public playSlide(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(60, t + 0.25);

    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  public playGrapple(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(1200, t + 0.1);

    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.18);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playDamageHit(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(72, t + 0.16);
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playDeath(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.4);

    gain.gain.setValueAtTime(0.9, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.45);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.46);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.sfxGain) return;
    const notes = [440, 554, 659, 880];
    const t = this.ctx.currentTime;
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t + i * 0.06);
      gain.gain.setValueAtTime(0.3, t + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.01, t + i * 0.06 + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.32);
    }
  }

  public playVictory(): void {
    if (!this.ctx || !this.sfxGain) return;
    const notes = [523, 659, 783, 1046];
    const t = this.ctx.currentTime;
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t + i * 0.1);
      gain.gain.setValueAtTime(0.4, t + i * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.01, t + i * 0.1 + 0.5);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + i * 0.1);
      osc.stop(t + i * 0.1 + 0.52);
    }
  }

  public playHealthPickup(): void {
    if (!this.ctx || !this.sfxGain) return;
    const notes = [587.33, 880.0];
    const t = this.ctx.currentTime;
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t + i * 0.06);
      gain.gain.setValueAtTime(0.32, t + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.01, t + i * 0.06 + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.25);
    }
  }

  public playBossRiposte(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.26);
    gain.gain.setValueAtTime(0.65, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.28);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  public setSlowmo(active: boolean): void {
    if (!this.filterNode || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (active) {
      this.filterNode.frequency.exponentialRampToValueAtTime(800, t + 0.08);
    } else {
      this.filterNode.frequency.exponentialRampToValueAtTime(22000, t + 0.08);
    }
  }

  public setVolumes(musicVol: number, sfxVol: number): void {
    this.musicVolumeScale = Math.max(0, Math.min(1, musicVol));
    this.sfxVolumeScale = Math.max(0, Math.min(1, sfxVol));
    this.applyMusicVolume();
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(0.56 * this.sfxVolumeScale, this.ctx.currentTime, 0.05);
    }
  }

  public setNarrationEnabled(enabled: boolean): void {
    this.narrationEnabled = enabled;
    if (!enabled) {
      this.stopNarration();
    }
  }

  public updateDynamicMix(speed: number, isBossPhase2: boolean): void {
    if (!this.ctx || !this.musicFilter) return;
    const speedFactor = Math.max(0, Math.min(1, (speed - 10.0) / 22.0));
    const targetHz = 250 + speedFactor * 160 + (isBossPhase2 ? 90 : 0);
    this.musicFilter.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.25);
  }

  private applyMusicVolume(): void {
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const base = this.isNarrationDucked ? 0.07 : 0.24;
    const target = this.isMusicMuted ? 0.0 : base * this.musicVolumeScale;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(target, t, 0.25);
  }

  public toggleMuteMusic(): boolean {
    this.isMusicMuted = !this.isMusicMuted;
    this.applyMusicVolume();
    return this.isMusicMuted;
  }

  private clearPhraseTimers(): void {
    for (let i = 0; i < this.phraseTimers.length; i++) {
      clearTimeout(this.phraseTimers[i]);
    }
    this.phraseTimers.length = 0;
  }

  public speakNarration(rawText: string): void {
    this.clearPhraseTimers();
    this.narrationToken++;
    const token = this.narrationToken;
    if (!this.narrationEnabled) {
      this.isNarrationDucked = false;
      this.applyMusicVolume();
      EventBus.emit('NarrationFinished', this.narrationFinishedPayload);
      return;
    }
    this.isNarrationDucked = true;
    this.applyMusicVolume();

    // Soft moody sub-bass breath under narrator line
    if (this.ctx && this.sfxGain) {
      const t = this.ctx.currentTime;
      const bedOsc = this.ctx.createOscillator();
      const bedGain = this.ctx.createGain();
      bedOsc.type = 'sine';
      bedOsc.frequency.setValueAtTime(55.0, t);
      bedOsc.frequency.exponentialRampToValueAtTime(43.65, t + 1.8);
      bedGain.gain.setValueAtTime(0.001, t);
      bedGain.gain.linearRampToValueAtTime(0.09, t + 0.35);
      bedGain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
      bedOsc.connect(bedGain);
      bedGain.connect(this.sfxGain);
      bedOsc.start(t);
      bedOsc.stop(t + 1.95);
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.isNarrationDucked = false;
      this.applyMusicVolume();
      EventBus.emit('NarrationFinished', this.narrationFinishedPayload);
      return;
    }
    if (!this.cachedDeepVoice) {
      this.selectBestDeepVoice();
    }
    const synth = window.speechSynthesis;
    synth.cancel();

    const cleaned = rawText
      .replace(/G-71/g, 'G seventy one')
      .replace(/KHAZ-09/g, 'Khaz zero nine')
      .replace(/GHOSTLOOP/gi, 'Ghost Loop')
      .replace(/["“”]/g, '')
      .trim();

    // Break into natural emotional clauses separated by dramatic silence pauses
    const phrases = cleaned
      .split(/\s*\.\.\.\s*|\s*[.]\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (phrases.length === 0) {
      this.isNarrationDucked = false;
      this.applyMusicVolume();
      EventBus.emit('NarrationFinished', this.narrationFinishedPayload);
      return;
    }

    const isNeural = this.cachedDeepVoice
      ? /natural|neural|online|google uk/i.test(this.cachedDeepVoice.name)
      : false;
    const basePitch = isNeural ? 0.80 : 0.74;

    const finishNarration = () => {
      if (this.narrationToken !== token) return;
      this.activeUtterance = null;
      this.isNarrationDucked = false;
      this.applyMusicVolume();
      EventBus.emit('NarrationFinished', this.narrationFinishedPayload);
    };

    const speakNext = (idx: number) => {
      if (this.narrationToken !== token) return;
      if (idx >= phrases.length) {
        finishNarration();
        return;
      }

      const utter = new SpeechSynthesisUtterance(phrases[idx]);
      if (this.cachedDeepVoice) {
        utter.voice = this.cachedDeepVoice;
      }
      // Subtle inflection contrast across clauses: slightly slower & lower on heavier lines
      const heavy = idx === 0 || idx === phrases.length - 1;
      utter.pitch = heavy ? basePitch - 0.04 : basePitch;
      utter.rate = heavy ? 0.84 : 0.90;
      utter.volume = 1.0;

      this.activeUtterance = utter;
      utter.onend = () => {
        if (this.narrationToken !== token) return;
        const timerId = window.setTimeout(() => speakNext(idx + 1), idx < phrases.length - 1 ? 260 : 60);
        this.phraseTimers.push(timerId);
      };
      utter.onerror = () => {
        finishNarration();
      };
      if (synth.paused) synth.resume();
      if (this.activeUtterance) {
        synth.speak(this.activeUtterance);
      }
    };

    // Short delay after synth.cancel() prevents Chromium dropping back-to-back speech
    const startTimerId = window.setTimeout(() => speakNext(0), 45);
    this.phraseTimers.push(startTimerId);
  }

  public stopNarration(): void {
    this.narrationToken++;
    this.clearPhraseTimers();
    this.activeUtterance = null;
    this.isNarrationDucked = false;
    this.applyMusicVolume();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  private startMusic(): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain || this.isMusicPlaying) return;
    this.isMusicPlaying = true;
    const now = this.ctx.currentTime;

    // 1. Subtle Whisper-Soft Nocturnal Air Bed (minimal static wash)
    const rainLen = Math.floor(this.ctx.sampleRate * 2.5);
    const rainBuf = this.ctx.createBuffer(1, rainLen, this.ctx.sampleRate);
    const ch = rainBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < rainLen; i++) {
      const white = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      lastOut = (lastOut + 0.028 * ((white - 0.5) * 2)) / 1.028;
      ch[i] = lastOut;
    }
    const rainFade = Math.floor(this.ctx.sampleRate * 0.1);
    for (let i = 0; i < rainFade; i++) {
      const f = i / rainFade;
      ch[i] *= f;
      ch[rainLen - 1 - i] *= f;
    }

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 520;
    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0.05;

    this.rainSource = this.ctx.createBufferSource();
    this.rainSource.buffer = rainBuf;
    this.rainSource.loop = true;
    this.rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.musicGain);
    this.rainSource.start(now);

    // 2. Warm Melodic Lo-Fi Synthwave Pad Bed (Am9 -> Fmaj7 -> Dm9 -> Em7)
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.18;
    padGain.connect(this.musicFilter);

    this.padSubOsc = this.ctx.createOscillator();
    this.padSubOsc.type = 'sine';
    this.padSubOsc.frequency.setValueAtTime(55.0, now); // A1 deep warm bass root
    this.padSubOsc.connect(padGain);
    this.padSubOsc.start(now);

    this.padOscA = this.ctx.createOscillator();
    this.padOscA.type = 'triangle';
    this.padOscA.frequency.setValueAtTime(110.0, now); // A2
    this.padOscA.connect(padGain);
    this.padOscA.start(now);

    this.padOscB = this.ctx.createOscillator();
    this.padOscB.type = 'sine';
    this.padOscB.frequency.setValueAtTime(164.81, now); // E3 fifth
    this.padOscB.connect(padGain);
    this.padOscB.start(now);

    // Gentle filtered synthwave bass-pluck arpeggio (rounded sine+triangle notes, zero buzz)
    const chords = [
      { sub: 55.00, root: 110.00, fifth: 164.81, arp: [220.00, 261.63, 329.63, 392.00] }, // Am7/9
      { sub: 43.65, root: 87.31,  fifth: 130.81, arp: [174.61, 220.00, 261.63, 329.63] }, // Fmaj7
      { sub: 73.42, root: 146.83, fifth: 220.00, arp: [196.00, 220.00, 293.66, 349.23] }, // Dm9
      { sub: 41.20, root: 82.41,  fifth: 123.47, arp: [164.81, 196.00, 246.94, 293.66] }  // Em7
    ];

    let beat = 0;
    this.musicInterval = setInterval(() => {
      if (!this.ctx || !this.musicFilter || this.isMusicMuted) return;
      const t = this.ctx.currentTime;
      const barIdx = Math.floor(beat / 8) % chords.length;
      const c = chords[barIdx];

      if (beat % 8 === 0) {
        this.padSubOsc?.frequency.setTargetAtTime(c.sub, t, 0.45);
        this.padOscA?.frequency.setTargetAtTime(c.root, t, 0.45);
        this.padOscB?.frequency.setTargetAtTime(c.fifth, t, 0.45);
      }

      // Soft melodic pluck on quarter beats + subtle offbeat bass pulse
      if (beat % 2 === 0 || beat % 8 === 5) {
        const noteHz = beat % 4 === 0 ? c.root : c.arp[(beat >> 1) % c.arp.length];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = beat % 4 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(noteHz, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(beat % 4 === 0 ? 0.14 : 0.08, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(g);
        g.connect(this.musicFilter);
        osc.start(t);
        osc.stop(t + 0.36);
      }
      beat++;
    }, 312);
  }

  public dispose(): void {
    this.stopNarration();
    if (this.musicInterval) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    this.rainSource?.stop();
    this.padOscA?.stop();
    this.padOscB?.stop();
    this.padSubOsc?.stop();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }
}
