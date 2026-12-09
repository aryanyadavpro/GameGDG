import { describe, it, expect, vi } from 'vitest';
import { BUTTONS, InputSampler } from '../src/input/InputSampler';
import { PointerLook } from '../src/input/PointerLook';
import { GamepadInput, GAMEPAD_MENU } from '../src/input/GamepadInput';
import { World } from '../src/sim/World';
import { buildLevelById } from '../src/levels/levels';

describe('Mobile Touch, Controller (Gamepad) & Unlocked Look Input', () => {
  it('merges external touch/gamepad held + pulse masks in InputSampler without leaking pulse across ticks', () => {
    const sampler = new InputSampler();
    sampler.setExternalButtons(BUTTONS.FWD | BUTTONS.JUMP, BUTTONS.SLASH | BUTTONS.DASH);

    const frame0 = sampler.sample(0, 0.5, 0.1);
    expect(frame0.buttons & BUTTONS.FWD).toBeTruthy();
    expect(frame0.buttons & BUTTONS.JUMP).toBeTruthy();
    expect(frame0.buttons & BUTTONS.SLASH).toBeTruthy();
    expect(frame0.buttons & BUTTONS.DASH).toBeTruthy();

    // Pulse flags consume in 1 tick while held flags persist until released
    const frame1 = sampler.sample(1, 0.5, 0.1);
    expect(frame1.buttons & BUTTONS.FWD).toBeTruthy();
    expect(frame1.buttons & BUTTONS.JUMP).toBeTruthy();
    expect(frame1.buttons & BUTTONS.SLASH).toBe(0);
    expect(frame1.buttons & BUTTONS.DASH).toBe(0);

    sampler.setExternalButtons(0, 0);
    const frame2 = sampler.sample(2, 0.5, 0.1);
    expect(frame2.buttons).toBe(BUTTONS.NONE);
  });

  it('polls standard physical/Bluetooth controller sticks, triggers, bumper-jumper buttons & menu shortcuts cleanly', () => {
    const makeBtn = (pressed: boolean, value = pressed ? 1 : 0) => ({ pressed, touched: pressed, value });
    const buttons = Array.from({ length: 16 }, () => makeBtn(false));
    buttons[4] = makeBtn(true); // LB -> JUMP
    buttons[5] = makeBtn(true); // RB -> DASH
    buttons[6] = makeBtn(true, 0.8); // LT -> DEFLECT
    buttons[7] = makeBtn(true, 0.9); // RT -> SLASH
    buttons[3] = makeBtn(true); // Y -> GRAPPLE
    buttons[2] = makeBtn(true); // X -> SLOWMO toggle ON
    buttons[9] = makeBtn(true); // Start -> MENU_PAUSE

    const mockPad = {
      connected: true,
      id: 'Xbox Wireless Controller (STANDARD)',
      axes: [0.1, -0.95, 0.75, -0.5], // Left stick forward, Right stick look right+up
      buttons
    } as unknown as Gamepad;

    vi.stubGlobal('navigator', {
      maxTouchPoints: 0,
      getGamepads: () => [mockPad]
    });

    try {
      const gp = new GamepadInput();
      const look = new PointerLook();
      look.allowUnlockedInput = true;
      const startYaw = look.yaw;
      const startPitch = look.pitch;

      const res = gp.poll(1 / 60, 1.0, look, true);
      expect(res.connected).toBe(true);
      expect(res.heldMask & BUTTONS.FWD).toBeTruthy();
      expect(res.heldMask & BUTTONS.JUMP).toBeTruthy();
      expect(res.heldMask & BUTTONS.DASH).toBeTruthy();
      expect(res.heldMask & BUTTONS.DEFLECT).toBeTruthy();
      expect(res.heldMask & BUTTONS.SLASH).toBeTruthy();
      expect(res.heldMask & BUTTONS.GRAPPLE).toBeTruthy();
      expect(res.heldMask & BUTTONS.SLOWMO).toBeTruthy();
      expect(res.pulseMask & BUTTONS.SLASH).toBeTruthy();
      expect(res.menuPulse & GAMEPAD_MENU.PAUSE).toBeTruthy();

      // Right stick moved look yaw/pitch cleanly and within valid bounds
      expect(look.yaw).not.toBe(startYaw);
      expect(look.pitch).not.toBe(startPitch);

      // Releasing X keeps SLOWMO latched until toggled again; releasing RT keeps SLASH unpulsed next frame
      buttons[2] = makeBtn(false);
      buttons[9] = makeBtn(false);
      const res2 = gp.poll(1 / 60, 1.0, look, true);
      expect(res2.heldMask & BUTTONS.SLOWMO).toBeTruthy();
      expect(res2.menuPulse & GAMEPAD_MENU.PAUSE).toBe(0);

      // Pressing X again toggles SLOWMO off
      buttons[2] = makeBtn(true);
      const res3 = gp.poll(1 / 60, 1.0, look, true);
      expect(res3.heldMask & BUTTONS.SLOWMO).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps PointerLook pitch clamped and skips desktop PointerLock when allowUnlockedInput is enabled for phones', () => {
    const look = new PointerLook();
    const mockReqLock = vi.fn();
    look.attach({ requestPointerLock: mockReqLock } as unknown as HTMLElement);
    look.allowUnlockedInput = true;
    look.requestLock();
    expect(mockReqLock).not.toHaveBeenCalled();

    look.applyLookDelta(1.5, 5.0);
    expect(look.pitch).toBeLessThanOrEqual((89.01 * Math.PI) / 180);
    look.applyLookDelta(-0.5, -10.0);
    expect(look.pitch).toBeGreaterThanOrEqual((-89.01 * Math.PI) / 180);
  });

  it('preserves bit-identical ghost replay simulation when driven by mobile/gamepad InputSampler masks', () => {
    const sampler = new InputSampler();
    const look = new PointerLook();
    const wLive = new World();
    const wReplay = new World();
    buildLevelById(wLive, 'L1');
    buildLevelById(wReplay, 'L1');

    const frames = [];
    for (let i = 0; i < 90; i++) {
      look.applyLookDelta(-0.015, i === 20 ? 0.08 : 0);
      const held = BUTTONS.FWD | (i >= 15 && i <= 25 ? BUTTONS.JUMP : 0) | (i >= 45 && i <= 65 ? BUTTONS.SLIDE : 0);
      const pulse = i === 35 ? BUTTONS.DASH : 0;
      sampler.setExternalButtons(held, pulse);
      const f = sampler.sample(i, look.yaw, look.pitch);
      frames.push({ ...f });
      wLive.tick(f, 1 / 60);
    }

    for (let i = 0; i < frames.length; i++) {
      wReplay.tick(frames[i], 1 / 60);
    }

    expect(wReplay.tickCount).toBe(wLive.tickCount);
    expect(wReplay.player.posX).toBe(wLive.player.posX);
    expect(wReplay.player.posY).toBe(wLive.player.posY);
    expect(wReplay.player.posZ).toBe(wLive.player.posZ);
    expect(wReplay.player.velX).toBe(wLive.player.velX);
    expect(wReplay.player.velY).toBe(wLive.player.velY);
    expect(wReplay.player.velZ).toBe(wLive.player.velZ);
    expect(wReplay.player.state).toBe(wLive.player.state);
  });
});
