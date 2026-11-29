import './ui/styles/tokens.css';
import { GameRenderer } from './render/Renderer';
import { FPPCamera } from './render/Camera';
import { CyberKatana } from './render/Katana';
import { World } from './sim/World';
import { LevelBuilder } from './render/LevelBuilder';
import { PointerLook } from './input/PointerLook';
import { InputSampler } from './input/InputSampler';
import { AudioEngine } from './audio/AudioEngine';
import { Hud } from './ui/hud/Hud';
import { TutorialSystem } from './ui/tutorial/Tutorial';
import { GameLoop } from './core/Loop';
import { EventBus } from './core/EventBus';
import { buildNeonArcology } from './levels/levels';

function main() {
  // 1. Core Systems Initialization
  const renderer = new GameRenderer();
  document.body.appendChild(renderer.domElement);

  const camera = new FPPCamera();
  const katana = new CyberKatana();
  camera.camera.add(katana.group);
  renderer.attachCamera(camera.camera);

  const world = new World();
  const levelBuilder = new LevelBuilder(renderer.scene);
  const look = new PointerLook();
  const input = new InputSampler();
  const audio = new AudioEngine();
  const hud = new Hud();
  const tutorial = new TutorialSystem();

  // 2. Build Twisted Level 1: Dharma Ascent
  buildNeonArcology(world);
  levelBuilder.build(world);

  // 3. Attach Pointer Lock & Prevent Right-Click Menu for Slow-Mo
  look.attach(renderer.domElement);
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  EventBus.on('PlayerSpawned', (p) => {
    look.yaw = p.yaw;
    look.pitch = 0;
  });

  // Lightweight PerfOverlay toggled with Backtick (`)
  const perfBox = document.createElement('div');
  perfBox.style.cssText = 'position:fixed;top:12px;left:12px;z-index:200;background:rgba(5,10,18,0.88);border:1px solid #00F0FF;padding:8px 12px;font-family:var(--font-mono);font-size:11px;color:#00F0FF;display:none;pointer-events:none;line-height:1.45;';
  document.body.appendChild(perfBox);
  let perfVisible = false;
  let perfAccum = 0;
  let avgFrameMs = 16.6;
  let avgSimMs = 0.2;

  const navBar = document.getElementById('ui-nav-bar');

  // Click overlay to engage pointer lock & audio
  const clickOverlay = document.createElement('div');
  clickOverlay.id = 'click-overlay';
  clickOverlay.style.cssText = `
    position: fixed; inset: 0; z-index: 100;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: rgba(4,12,22,0.72);
    cursor: pointer; font-family: var(--font-head);
  `;
  clickOverlay.innerHTML = `
    <h1 style="font-size: 56px; font-weight: 700; color: #E8F1FF; letter-spacing: 0.15em; text-shadow: -2px 0 #00F0FF, 2px 0 #FF2E88, 0 0 18px rgba(0,240,255,0.6);">GHOSTLOOP</h1>
    <p style="font-family: var(--font-mono); font-size: 13px; color: #00F0FF; letter-spacing: 0.18em; margin-top: 8px;">DHARMA ASCENT // EVERY DEATH LEAVES A GHOST.</p>
    <div class="chamfer" style="margin-top: 28px; border: 1px solid #00F0FF; background: rgba(0,240,255,0.16); padding: 14px 32px; color: #00F0FF; box-shadow: 0 0 16px rgba(0,240,255,0.5);">
      <span style="font-size: 18px; font-weight: 700; letter-spacing: 0.15em;">CLICK TO ENGAGE // LOCK MOUSE</span>
    </div>
    <div style="margin-top: 22px; font-family: var(--font-mono); font-size: 12px; color: #9BB0CE; text-align:center; line-height:1.8;">
      [WASD] MOVE &nbsp;|&nbsp; [SPACE] JUMP / WALL-JUMP &nbsp;|&nbsp; [SHIFT] DASH &nbsp;|&nbsp; [C] SLIDE &nbsp;|&nbsp; [E] GRAPPLE<br/>
      [LMB] KATANA SLASH / PARRY &nbsp;|&nbsp; [RMB] SLOW-MO &nbsp;|&nbsp; [R] RESTART &nbsp;|&nbsp; [B] BLOOM &nbsp;|&nbsp; [\`] PERF
    </div>
  `;
  document.body.appendChild(clickOverlay);

  clickOverlay.addEventListener('click', () => {
    audio.unlock();
    look.requestLock();
    clickOverlay.style.display = 'none';
    if (navBar) navBar.style.display = 'none';
  });

  look.onLockLost(() => {
    clickOverlay.style.display = 'flex';
    if (navBar) navBar.style.display = 'flex';
  });

  // Keyboard shortcuts: [R] Restart sector, [B] Toggle bloom, [`] PerfOverlay
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR') {
      if (world.isLevelComplete) {
        world.isLevelComplete = false;
        world.currentSector = 0;
        world.tickCount = 0;
        for (const cp of world.checkpoints) cp.isReached = false;
      }
      const spawn = world.getSectorSpawn(world.currentSector);
      world.respawnAt(spawn.posX, spawn.posY, spawn.posZ, spawn.yaw);
    } else if (e.code === 'KeyB') {
      renderer.bloomEnabled = !renderer.bloomEnabled;
    } else if (e.code === 'Backquote') {
      perfVisible = !perfVisible;
      perfBox.style.display = perfVisible ? 'block' : 'none';
    }
  });

  window.addEventListener('resize', () => {
    camera.onResize(window.innerWidth, window.innerHeight);
  });

  // 4. Spawn & Warm-Up Compile
  const spawn = world.getSectorSpawn(0);
  world.respawnAt(spawn.posX, spawn.posY, spawn.posZ, spawn.yaw);
  renderer.renderer.compile(renderer.scene, camera.camera);

  const loop = new GameLoop(
    world,
    input,
    look,
    camera,
    katana,
    renderer,
    levelBuilder,
    hud,
    tutorial,
    (frameMs, simMs) => {
      if (!perfVisible) return;
      perfAccum += frameMs;
      avgFrameMs = avgFrameMs * 0.9 + frameMs * 0.1;
      avgSimMs = avgSimMs * 0.9 + simMs * 0.1;
      if (perfAccum >= 250) {
        const fps = Math.round(1000 / Math.max(1, avgFrameMs));
        const info = renderer.renderer.info.render;
        perfBox.textContent =
          `FPS: ${fps} | FRAME: ${avgFrameMs.toFixed(2)}ms | SIM: ${avgSimMs.toFixed(2)}ms\n` +
          `CALLS: ${info.calls} | TRIS: ${info.triangles} | POS: (${world.player.posX.toFixed(1)}, ${world.player.posY.toFixed(1)}, ${world.player.posZ.toFixed(1)})`;
        perfBox.style.whiteSpace = 'pre';
        perfAccum = 0;
      }
    }
  );
  loop.start();
}

window.addEventListener('DOMContentLoaded', main);
