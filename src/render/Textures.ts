import * as THREE from 'three';

/**
 * Deterministic PRNG for procedural canvas textures so visuals stay consistent across boots.
 */
function createSeededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function configureRepeat<T extends THREE.Texture>(tex: T, rx: number, ry: number, srgb: boolean): T {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes a seamless tileable tangent-space normal map from a grayscale height/bump canvas.
 */
function generateNormalMapFromBump(bCtx: CanvasRenderingContext2D, w: number, h: number, strength: number = 2.6): THREE.DataTexture {
  const src = bCtx.getImageData(0, 0, w, h).data;
  const dst = new Uint8Array(w * h * 4);
  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] * (1.0 / 255.0);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = sampleH(x - 1, y);
      const hR = sampleH(x + 1, y);
      const hU = sampleH(x, y - 1);
      const hD = sampleH(x, y + 1);
      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.max(0, Math.min(255, Math.round((dx * invLen * 0.5 + 0.5) * 255)));
      dst[idx + 1] = Math.max(0, Math.min(255, Math.round((dy * invLen * 0.5 + 0.5) * 255)));
      dst[idx + 2] = Math.max(0, Math.min(255, Math.round((invLen * 0.5 + 0.5) * 255)));
      dst[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return configureRepeat(tex, 1, 1, false);
}

function addSurfaceMicroGrain(ctx: CanvasRenderingContext2D, bCtx: CanvasRenderingContext2D, w: number, h: number, seed: number, diffAmp: number, bumpAmp: number): void {
  const rng = createSeededRng(seed);
  const dImg = ctx.getImageData(0, 0, w, h);
  const bImg = bCtx.getImageData(0, 0, w, h);
  const d = dImg.data;
  const b = bImg.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = (rng() - 0.5) * diffAmp;
    d[i] = Math.max(0, Math.min(255, d[i] + g));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + g));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + g));
    const bv = Math.max(0, Math.min(255, b[i] + (rng() - 0.5) * bumpAmp));
    b[i] = bv;
    b[i + 1] = bv;
    b[i + 2] = bv;
  }
  ctx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
}

export class ProceduralTextures {
  // 1. Wet Cracked Dharma Concrete with Mirror-Smooth Puddles + Normal Map
  public static createWetAsphaltTextures(): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    normal: THREE.DataTexture;
  } {
    const size = 512;
    const rng = createSeededRng(104729);

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const diffCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const roughCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bumpCtx = bumpCanvas.getContext('2d')!;

    diffCtx.fillStyle = '#2b3847';
    diffCtx.fillRect(0, 0, size, size);

    roughCtx.fillStyle = '#c8c8c8';
    roughCtx.fillRect(0, 0, size, size);

    bumpCtx.fillStyle = '#808080';
    bumpCtx.fillRect(0, 0, size, size);

    const diffImg = diffCtx.getImageData(0, 0, size, size);
    const roughImg = roughCtx.getImageData(0, 0, size, size);
    const bumpImg = bumpCtx.getImageData(0, 0, size, size);
    const dData = diffImg.data;
    const rData = roughImg.data;
    const bData = bumpImg.data;

    for (let i = 0; i < dData.length; i += 4) {
      const n = (rng() - 0.5) * 26;
      dData[i] = Math.max(20, Math.min(82, 43 + n));
      dData[i + 1] = Math.max(28, Math.min(96, 56 + n));
      dData[i + 2] = Math.max(36, Math.min(112, 71 + n));

      const rn = (rng() - 0.5) * 40;
      const rv = Math.max(135, Math.min(235, 195 + rn));
      rData[i] = rv;
      rData[i + 1] = rv;
      rData[i + 2] = rv;

      const bv = Math.max(95, Math.min(165, 128 + n * 1.4));
      bData[i] = bv;
      bData[i + 1] = bv;
      bData[i + 2] = bv;
    }
    diffCtx.putImageData(diffImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);
    bumpCtx.putImageData(bumpImg, 0, 0);

    // Concrete slab seams & industrial plate lines
    diffCtx.strokeStyle = 'rgba(4, 7, 12, 0.72)';
    diffCtx.lineWidth = 3;
    bumpCtx.strokeStyle = '#383838';
    bumpCtx.lineWidth = 4;
    for (const pos of [0, size * 0.5]) {
      diffCtx.beginPath();
      diffCtx.moveTo(0, pos);
      diffCtx.lineTo(size, pos);
      diffCtx.moveTo(pos, 0);
      diffCtx.lineTo(pos, size);
      diffCtx.stroke();

      bumpCtx.beginPath();
      bumpCtx.moveTo(0, pos);
      bumpCtx.lineTo(size, pos);
      bumpCtx.moveTo(pos, 0);
      bumpCtx.lineTo(pos, size);
      bumpCtx.stroke();
    }

    // Cracks radiating through concrete (like Screenshot 2 & 3)
    diffCtx.strokeStyle = 'rgba(5, 8, 12, 0.68)';
    bumpCtx.strokeStyle = '#2a2a2a';
    for (let c = 0; c < 10; c++) {
      let cx = rng() * size;
      let cy = rng() * size;
      let angle = rng() * Math.PI * 2;
      diffCtx.lineWidth = 1.5;
      bumpCtx.lineWidth = 2.0;
      diffCtx.beginPath();
      bumpCtx.beginPath();
      diffCtx.moveTo(cx, cy);
      bumpCtx.moveTo(cx, cy);
      for (let s = 0; s < 8; s++) {
        angle += (rng() - 0.5) * 0.9;
        cx += Math.cos(angle) * (12 + rng() * 18);
        cy += Math.sin(angle) * (12 + rng() * 18);
        diffCtx.lineTo(cx, cy);
        bumpCtx.lineTo(cx, cy);
      }
      diffCtx.stroke();
      bumpCtx.stroke();
    }

    // Wet mirror puddles with crisp darkened borders
    const puddles = [
      { x: 165, y: 175, rx: 115, ry: 78, rot: 0.32 },
      { x: 375, y: 345, rx: 98, ry: 64, rot: -0.45 },
      { x: 115, y: 405, rx: 76, ry: 48, rot: 0.14 },
      { x: 405, y: 120, rx: 84, ry: 52, rot: 0.72 }
    ];

    for (const p of puddles) {
      diffCtx.save();
      diffCtx.translate(p.x, p.y);
      diffCtx.rotate(p.rot);
      const dGrad = diffCtx.createRadialGradient(0, 0, 8, 0, 0, p.rx);
      dGrad.addColorStop(0, 'rgba(6, 10, 16, 0.88)');
      dGrad.addColorStop(0.76, 'rgba(8, 14, 22, 0.65)');
      dGrad.addColorStop(0.92, 'rgba(4, 6, 10, 0.45)');
      dGrad.addColorStop(1, 'transparent');
      diffCtx.fillStyle = dGrad;
      diffCtx.beginPath();
      diffCtx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      diffCtx.fill();
      diffCtx.restore();

      roughCtx.save();
      roughCtx.translate(p.x, p.y);
      roughCtx.rotate(p.rot);
      const rGrad = roughCtx.createRadialGradient(0, 0, 4, 0, 0, p.rx);
      rGrad.addColorStop(0, '#070707'); // Near-mirror reflection in puddle center
      rGrad.addColorStop(0.78, '#141414');
      rGrad.addColorStop(0.95, '#666666');
      rGrad.addColorStop(1, 'transparent');
      roughCtx.fillStyle = rGrad;
      roughCtx.beginPath();
      roughCtx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      roughCtx.fill();
      roughCtx.restore();

      // Flat calm water surface in bump map
      bumpCtx.save();
      bumpCtx.translate(p.x, p.y);
      bumpCtx.rotate(p.rot);
      bumpCtx.fillStyle = 'rgba(128, 128, 128, 0.9)';
      bumpCtx.beginPath();
      bumpCtx.ellipse(0, 0, p.rx * 0.85, p.ry * 0.85, 0, 0, Math.PI * 2);
      bumpCtx.fill();
      bumpCtx.restore();
    }

    const normalTex = generateNormalMapFromBump(bumpCtx, size, size, 2.8);
    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(diffCanvas), 1, 1, true),
      roughness: configureRepeat(new THREE.CanvasTexture(roughCanvas), 1, 1, false),
      bump: configureRepeat(new THREE.CanvasTexture(bumpCanvas), 1, 1, false),
      normal: normalTex
    };
  }

  // 2. Dharma Industrial Corrugated & Bolted Concrete Wall (Screenshots 2 & 3)
  public static createIndustrialWallTextures(): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    normal: THREE.DataTexture;
    emissive: THREE.CanvasTexture;
  } {
    const size = 512;
    const rng = createSeededRng(73819);

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    const emisCanvas = document.createElement('canvas');
    emisCanvas.width = size;
    emisCanvas.height = size;
    const eCtx = emisCanvas.getContext('2d')!;

    dCtx.fillStyle = '#2d3e4f';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#8e8e8e';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    // Subtle vertical metal/concrete streaking
    for (let x = 0; x < size; x += 2) {
      const shade = Math.floor((rng() - 0.5) * 16);
      dCtx.fillStyle = `rgba(${46 + shade}, ${64 + shade}, ${82 + shade}, 0.42)`;
      dCtx.fillRect(x, 0, 2, size);
    }

    // Corrugated horizontal steel ribs
    for (let y = 0; y < size; y += 32) {
      dCtx.fillStyle = 'rgba(8, 12, 18, 0.5)';
      dCtx.fillRect(0, y, size, 4);
      dCtx.fillStyle = 'rgba(70, 96, 120, 0.16)';
      dCtx.fillRect(0, y + 4, size, 3);

      bCtx.fillStyle = '#484848';
      bCtx.fillRect(0, y, size, 4);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(0, y + 4, size, 5);
    }

    // Heavy vertical structural girder seams & rivets
    for (const gx of [0, 256]) {
      dCtx.fillStyle = '#0f161f';
      dCtx.fillRect(gx, 0, 18, size);
      bCtx.fillStyle = '#d0d0d0';
      bCtx.fillRect(gx, 0, 18, size);
      rCtx.fillStyle = '#585858';
      rCtx.fillRect(gx, 0, 18, size);

      for (let ry = 20; ry < size; ry += 48) {
        dCtx.fillStyle = '#334659';
        dCtx.beginPath();
        dCtx.arc(gx + 9, ry, 3.5, 0, Math.PI * 2);
        dCtx.fill();
        bCtx.fillStyle = '#ffffff';
        bCtx.beginPath();
        bCtx.arc(gx + 9, ry, 3.5, 0, Math.PI * 2);
        bCtx.fill();
      }
    }

    // Warm Amber industrial trim conduit bar + small status light (Screenshot 2 vibe!)
    dCtx.fillStyle = '#c88018';
    dCtx.fillRect(18, 354, size - 18, 8);
    eCtx.fillStyle = '#ff9218';
    eCtx.fillRect(36, 355, 86, 5);
    eCtx.fillRect(300, 355, 86, 5);
    eCtx.fillStyle = '#00d8ff';
    eCtx.fillRect(180, 148, 42, 4);

    const normalTex = generateNormalMapFromBump(bCtx, size, size, 3.0);
    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(diffCanvas), 1, 1, true),
      roughness: configureRepeat(new THREE.CanvasTexture(roughCanvas), 1, 1, false),
      bump: configureRepeat(new THREE.CanvasTexture(bumpCanvas), 1, 1, false),
      normal: normalTex,
      emissive: configureRepeat(new THREE.CanvasTexture(emisCanvas), 1, 1, true)
    };
  }

  // 3. Monolithic Cyber Skyscraper Facade with Cyan/Blue & Warm Lit Windows (Screenshot 1)
  public static createSkyscraperTextures(): {
    diffuse: THREE.CanvasTexture;
    emissive: THREE.CanvasTexture;
  } {
    const w = 512;
    const h = 512;
    const rng = createSeededRng(424242);

    const dCanvas = document.createElement('canvas');
    dCanvas.width = w;
    dCanvas.height = h;
    const dCtx = dCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = w;
    eCanvas.height = h;
    const eCtx = eCanvas.getContext('2d')!;

    dCtx.fillStyle = '#07131e';
    dCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);

    const cols = 16;
    const rows = 32;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      // Dark concrete mechanical floor bands every 8 floors
      if (r % 8 === 0) {
        dCtx.fillStyle = '#0c1c2c';
        dCtx.fillRect(0, r * rh, w, rh);
        if (r % 16 === 0) {
          // Cyan architectural accent band
          eCtx.fillStyle = '#00b8e6';
          eCtx.fillRect(0, r * rh + rh * 0.35, w, 3);
        }
        continue;
      }

      const floorLitBias = rng();
      for (let c = 0; c < cols; c++) {
        if (c % 8 === 0) continue; // Structural vertical column
        const litRoll = rng();
        if (litRoll < 0.42 + floorLitBias * 0.25) {
          const isWarm = rng() < 0.14;
          const isBright = rng() < 0.35;
          const color = isWarm
            ? (isBright ? '#ff9d42' : '#964f24')
            : (isBright ? '#4ce8ff' : '#147294');

          const wx = c * cw + 3;
          const wy = r * rh + 3;
          const ww = cw - 6;
          const wh = rh - 5;

          dCtx.fillStyle = color;
          dCtx.fillRect(wx, wy, ww, wh);
          eCtx.fillStyle = color;
          eCtx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
    };
  }

  // 4. Chainlink Wire Fence (Alpha-tested rooftop perimeter, crisp at all distances)
  public static createChainlinkTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = '#92b0c8';
    ctx.lineWidth = 6;

    const step = 32;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }

    // Top & bottom rail bar
    ctx.fillStyle = '#526a80';
    ctx.fillRect(0, 0, size, 8);
    ctx.fillRect(0, size - 8, size, 8);

    const tex = configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  // 5. Recessed Glowing Amber Floor Slots (Screenshot 3 catwalk detail)
  public static createAmberFloorSlotTexture(): {
    diffuse: THREE.CanvasTexture;
    emissive: THREE.CanvasTexture;
  } {
    const w = 256;
    const h = 64;
    const dCanvas = document.createElement('canvas');
    dCanvas.width = w;
    dCanvas.height = h;
    const dCtx = dCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = w;
    eCanvas.height = h;
    const eCtx = eCanvas.getContext('2d')!;

    dCtx.fillStyle = '#141c24';
    dCtx.fillRect(0, 0, w, h);
    dCtx.fillStyle = '#ffaa28';
    dCtx.fillRect(28, 16, w - 56, h - 32);

    eCtx.fillStyle = '#ff9818';
    eCtx.fillRect(28, 16, w - 56, h - 32);
    eCtx.fillStyle = '#fff0b8';
    eCtx.fillRect(42, 22, w - 84, h - 44);

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
    };
  }

  // 6. Animated Cyan Wall-Run Chevrons (with crisp dark carbon backing)
  public static createWallRunTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#070e18';
    ctx.fillRect(0, 0, w, h);

    // Subtle armored grid ribs
    ctx.strokeStyle = '#102033';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Top and bottom cyan energy rail borders
    ctx.fillStyle = '#00F0FF';
    ctx.fillRect(0, 8, w, 5);
    ctx.fillRect(0, h - 13, w, 5);

    // Glowing cyan forward chevrons (>>>)
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';
    ctx.shadowColor = '#00F0FF';
    ctx.shadowBlur = 16;

    for (let x = 32; x < w; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x + 48, h / 2);
      ctx.lineTo(x, h - 48);
      ctx.stroke();
    }

    return configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true);
  }

  // 7. Katana Blade Steel + Wavy Hamon Edge + Tsuka Wrap (Screenshot 2)
  public static createKatanaBladeTextures(): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    normal: THREE.DataTexture;
  } {
    const w = 512;
    const h = 128;
    const dCanvas = document.createElement('canvas');
    dCanvas.width = w;
    dCanvas.height = h;
    const dCtx = dCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = w;
    rCanvas.height = h;
    const rCtx = rCanvas.getContext('2d')!;

    const bCanvas = document.createElement('canvas');
    bCanvas.width = w;
    bCanvas.height = h;
    const bCtx = bCanvas.getContext('2d')!;

    // Dark folded Damascus charcoal steel spine
    const dGrad = dCtx.createLinearGradient(0, 0, 0, h);
    dGrad.addColorStop(0.0, '#161d28');
    dGrad.addColorStop(0.55, '#2b3646');
    dGrad.addColorStop(0.72, '#9cb2ca');
    dGrad.addColorStop(1.0, '#eef7ff');
    dCtx.fillStyle = dGrad;
    dCtx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    // Subtle wavy hamon temper line & shinogi ridge height
    dCtx.fillStyle = 'rgba(225, 242, 255, 0.88)';
    dCtx.beginPath();
    dCtx.moveTo(0, h);
    bCtx.strokeStyle = '#d4d4d4';
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const y = h * 0.68 + Math.sin(x * 0.08) * 6 + Math.cos(x * 0.21) * 3;
      dCtx.lineTo(x, y);
      if (x === 0) bCtx.moveTo(x, y);
      else bCtx.lineTo(x, y);
    }
    bCtx.stroke();
    dCtx.lineTo(w, h);
    dCtx.closePath();
    dCtx.fill();

    // Fine brushed Damascus layered grain
    dCtx.fillStyle = 'rgba(255,255,255,0.065)';
    bCtx.fillStyle = 'rgba(205,205,205,0.28)';
    for (let y = 0; y < h; y += 2) {
      const wv = Math.sin(y * 0.45) * 0.5 + 0.5;
      if (y % 3 === 0) dCtx.fillRect(0, y, w, 1);
      if (wv > 0.45) bCtx.fillRect(0, y, w, 1);
    }

    // Roughness: dark spine satin (0.32), polished cutting edge mirror (0.06)
    const rGrad = rCtx.createLinearGradient(0, 0, 0, h);
    rGrad.addColorStop(0.0, '#5e5e5e');
    rGrad.addColorStop(0.65, '#424242');
    rGrad.addColorStop(0.85, '#161616');
    rGrad.addColorStop(1.0, '#0d0d0d');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(0, 0, w, h);

    const diff = new THREE.CanvasTexture(dCanvas);
    diff.colorSpace = THREE.SRGBColorSpace;
    diff.anisotropy = 8;
    diff.needsUpdate = true;
    const rough = new THREE.CanvasTexture(rCanvas);
    rough.anisotropy = 8;
    rough.needsUpdate = true;
    const normal = generateNormalMapFromBump(bCtx, w, h, 1.8);
    return { diffuse: diff, roughness: rough, normal };
  }

  public static createTsukaWrapTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, size, size);

    // Braided tsuka-ito diamond criss-cross
    ctx.strokeStyle = '#202632';
    ctx.lineWidth = 10;
    for (let i = -size; i < size * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }

    return configureRepeat(new THREE.CanvasTexture(canvas), 2, 1, true);
  }

  // 8. Industrial Exhaust Vent Fan Grille (Screenshot 2)
  public static createVentGrilleTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#09121a';
    ctx.fillRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.strokeStyle = '#6ec8e8';
    ctx.lineWidth = 5;
    for (let r = 28; r <= 112; r += 28) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Fan blades
    ctx.fillStyle = '#1d3042';
    for (let b = 0; b < 6; b++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((b * Math.PI) / 3);
      ctx.fillRect(-10, 14, 20, 92);
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 9. Reflective Puddle Neon Wash Decal (Screenshot 1 red/pink puddle reflection!)
  public static createPuddleReflectionTexture(hexColor: string): THREE.CanvasTexture {
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, h * 0.48);
    grad.addColorStop(0, hexColor);
    grad.addColorStop(0.55, hexColor + '88');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Horizontal water ripple bands
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 3);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 10. "AD BBQ" Circular Red Neon Sign (Screenshot 1)
  public static createBbqSignTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#08080c';
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;

    ctx.strokeStyle = '#FF2844';
    ctx.lineWidth = 16;
    ctx.shadowColor = '#FF1834';
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.arc(cx, cy, 210, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#FFE8EC';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 210, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#FF2844';
    ctx.fillStyle = '#FF2844';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx - 70, cy - 60);
    ctx.lineTo(cx - 10, cy - 25);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 35, cy - 20, 48, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FF6600';
    ctx.shadowColor = '#FF5500';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 140);
    ctx.bezierCurveTo(cx - 70, cy + 120, cx - 80, cy + 40, cx - 20, cy + 20);
    ctx.bezierCurveTo(cx - 10, cy + 45, cx + 15, cy + 30, cx + 5, cy + 5);
    ctx.bezierCurveTo(cx + 60, cy + 30, cx + 80, cy + 90, cx, cy + 140);
    ctx.fill();

    ctx.font = '900 68px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#FF2844';
    ctx.shadowColor = '#FF1834';
    ctx.shadowBlur = 20;
    ctx.fillText('A', cx - 180, cy - 20);
    ctx.fillText('D', cx - 180, cy + 60);
    ctx.fillText('B', cx + 120, cy - 40);
    ctx.fillText('B', cx + 120, cy + 30);
    ctx.fillText('Q', cx + 120, cy + 100);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 11. "EN HANCE" Pink/Magenta Billboard (Screenshot 1)
  public static createEnhanceBillboardTexture(): THREE.CanvasTexture {
    const w = 768;
    const h = 384;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#180816';
    ctx.fillRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#5a1040');
    grad.addColorStop(0.5, '#921c68');
    grad.addColorStop(1, '#c2247e');
    ctx.fillStyle = grad;
    ctx.fillRect(16, 16, w - 32, h - 32);

    ctx.strokeStyle = '#FFA0D8';
    ctx.lineWidth = 5;
    ctx.shadowColor = '#FF2E88';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.ellipse(170, 190, 95, 130, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeRect(185, 150, 48, 36);
    ctx.fillStyle = '#00F0FF';
    ctx.shadowColor = '#00F0FF';
    ctx.beginPath();
    ctx.arc(209, 168, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(209, 186);
    ctx.lineTo(209, 230);
    ctx.lineTo(165, 260);
    ctx.stroke();

    ctx.font = '900 110px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = '#FF2E88';
    ctx.shadowBlur = 24;
    ctx.fillText('EN', 380, 160);

    ctx.font = '900 92px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#FFC0E4';
    ctx.fillText('HANCE', 380, 270);

    ctx.font = '700 24px monospace';
    ctx.fillStyle = '#00F0FF';
    ctx.shadowColor = '#00F0FF';
    ctx.shadowBlur = 10;
    ctx.fillText('DHARMA CYBERNETICS // v4.2', 380, 320);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let y = 16; y < h - 16; y += 6) {
      ctx.fillRect(16, y, w - 32, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 12. "Cheap Liquor" Cyan Neon Sign
  public static createCheapLiquorTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#050b12';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.font = 'italic 700 68px Georgia, serif';
    ctx.fillStyle = '#00F0FF';
    ctx.shadowColor = '#00F0FF';
    ctx.shadowBlur = 22;
    ctx.fillText('Cheap', 80, 110);
    ctx.fillText('Liquor', 170, 190);

    ctx.fillStyle = '#FFFFFF';
    ctx.shadowBlur = 0;
    ctx.fillText('Cheap', 80, 110);
    ctx.fillText('Liquor', 170, 190);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 13. Kanji Cyberpunk Neon Signs
  public static createKanjiTexture(text1: string, text2: string, color: string = '#00F0FF'): THREE.CanvasTexture {
    const w = 384;
    const h = 192;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#060c14';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.font = '900 48px sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(text1, 36, 76);
    ctx.fillText(text2, 36, 142);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 14. Industrial Hazard Stripes (Yellow & Black diagonal)
  public static createHazardStripes(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#e8b810';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#11141c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.5, 0);
    ctx.lineTo(0, size * 0.5);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(0, size * 0.5);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(size, size * 0.5);
    ctx.lineTo(size, size);
    ctx.lineTo(size * 0.5, size);
    ctx.fill();

    return configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true);
  }

  // 15. Realistic Brushed Gunmetal Armor Plates, Scratches & Ribbed Carbon Weave
  public static createCyberArmorTextures(): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    normal: THREE.DataTexture;
  } {
    const outSize = typeof window !== 'undefined' ? 512 : 256;
    const size = 256;
    const scale = outSize / size;
    const rng = createSeededRng(88317);

    const dCanvas = document.createElement('canvas');
    dCanvas.width = outSize;
    dCanvas.height = outSize;
    const dCtx = dCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = outSize;
    rCanvas.height = outSize;
    const rCtx = rCanvas.getContext('2d')!;

    const bCanvas = document.createElement('canvas');
    bCanvas.width = outSize;
    bCanvas.height = outSize;
    const bCtx = bCanvas.getContext('2d')!;

    dCtx.scale(scale, scale);
    rCtx.scale(scale, scale);
    bCtx.scale(scale, scale);

    dCtx.fillStyle = '#8b9cad';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#747474';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Subtle carbon weave & brushed metal micro-streaks (bright enough for crisp combat silhouette)
    for (let y = 0; y < size; y += 2) {
      const shade = (y % 4 === 0) ? 12 : -10;
      const v = Math.round(138 + shade + (rng() - 0.5) * 14);
      dCtx.fillStyle = `rgb(${v - 4}, ${v + 4}, ${v + 14})`;
      dCtx.fillRect(0, y, size, 1);
      rCtx.fillStyle = (y % 4 === 0) ? '#626262' : '#868686';
      rCtx.fillRect(0, y, size, 1);
    }

    // Precision armor plate seams & bevel highlights
    dCtx.strokeStyle = '#18202a';
    dCtx.lineWidth = 3;
    bCtx.strokeStyle = '#202020';
    bCtx.lineWidth = 4;
    for (const p of [0, 64, 128, 192]) {
      dCtx.strokeRect(p + 2, 2, 60, size - 4);
      bCtx.strokeRect(p + 2, 2, 60, size - 4);
      dCtx.strokeStyle = '#c4d4e4';
      dCtx.lineWidth = 1.5;
      dCtx.beginPath();
      dCtx.moveTo(p + 5, 6);
      dCtx.lineTo(p + 59, 6);
      dCtx.stroke();
      dCtx.strokeStyle = '#18202a';
      dCtx.lineWidth = 3;
    }

    // Metallic battle-wear edge scratches & rivets
    for (let s = 0; s < 38; s++) {
      const x1 = rng() * size;
      const y1 = rng() * size;
      const len = 8 + rng() * 26;
      const ang = (rng() - 0.5) * 1.4;
      dCtx.strokeStyle = 'rgba(185, 204, 222, 0.36)';
      dCtx.lineWidth = 1;
      dCtx.beginPath();
      dCtx.moveTo(x1, y1);
      dCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
      dCtx.stroke();
    }

    for (let rx = 10; rx < size; rx += 64) {
      for (let ry = 12; ry < size; ry += 64) {
        dCtx.fillStyle = '#222830';
        dCtx.fillRect(rx, ry, 3, 3);
        bCtx.fillStyle = '#d0d0d0';
        bCtx.fillRect(rx, ry, 3, 3);
      }
    }

    dCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    addSurfaceMicroGrain(dCtx, bCtx, outSize, outSize, 99123, 10, 16);
    const normal = generateNormalMapFromBump(bCtx, outSize, outSize, 2.4);

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      roughness: configureRepeat(new THREE.CanvasTexture(rCanvas), 1, 1, false),
      bump: configureRepeat(new THREE.CanvasTexture(bCanvas), 1, 1, false),
      normal
    };
  }

  public static createThemedSkyscraperTextures(opts: {
    seed: number;
    baseHex: string;
    bandHex: string;
    primaryGlow: string;
    secondaryGlow: string;
    bandGlow: string;
    mode: 'data' | 'citadel' | 'forge' | 'slums' | 'canyon';
  }): {
    diffuse: THREE.CanvasTexture;
    emissive: THREE.CanvasTexture;
  } {
    const w = 256;
    const h = 512;
    const rng = createSeededRng(opts.seed);

    const dCanvas = document.createElement('canvas');
    dCanvas.width = w;
    dCanvas.height = h;
    const dCtx = dCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = w;
    eCanvas.height = h;
    const eCtx = eCanvas.getContext('2d')!;

    dCtx.fillStyle = opts.baseHex;
    dCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);

    if (opts.mode === 'canyon') {
      // Natural stratified volcanic basalt & sedimentary rock strata with warm iron ore veins (NO building windows!)
      for (let y = 0; y < h; y += 6) {
        const layerTint = rng() < 0.45 ? opts.bandHex : opts.baseHex;
        dCtx.fillStyle = layerTint;
        dCtx.fillRect(0, y, w, 6);
        if (rng() < 0.25) {
          dCtx.fillStyle = 'rgba(12, 8, 6, 0.55)';
          dCtx.fillRect(0, y, w, 2);
        }
      }
      dCtx.strokeStyle = 'rgba(14, 10, 8, 0.42)';
      dCtx.lineWidth = 3;
      for (let f = 0; f < 18; f++) {
        const sx = rng() * w;
        dCtx.beginPath();
        dCtx.moveTo(sx, 0);
        dCtx.lineTo(sx + (rng() - 0.5) * 32, h * 0.5);
        dCtx.lineTo(sx + (rng() - 0.5) * 44, h);
        dCtx.stroke();
      }
      // Faint mineral/solar reflection streaks (very subtle, zero glowing city grids)
      eCtx.fillStyle = opts.bandGlow;
      for (let k = 0; k < 5; k++) {
        const gy = Math.floor(rng() * (h - 24));
        eCtx.fillRect(Math.floor(rng() * 80), gy, 42 + Math.floor(rng() * 80), 2);
      }
      return {
        diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
        emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
      };
    }

    if (opts.mode === 'slums') {
      // Concrete slum facade with stained vertical streaks, shuttered windows, green vent stains & shop glow
      for (let x = 0; x < w; x += 6) {
        dCtx.fillStyle = rng() < 0.5 ? 'rgba(12, 22, 16, 0.35)' : 'rgba(42, 66, 52, 0.25)';
        dCtx.fillRect(x, 0, 6, h);
      }
      for (let r = 0; r < 24; r++) {
        const y = r * (h / 24);
        dCtx.fillStyle = 'rgba(10, 16, 12, 0.65)';
        dCtx.fillRect(0, y, w, 3);
        if (r % 4 === 0) {
          dCtx.fillStyle = opts.bandHex;
          dCtx.fillRect(0, y + 3, w, 14);
        }
        for (let c = 0; c < 6; c++) {
          const wx = c * 42 + 6;
          dCtx.fillStyle = '#0d1511';
          dCtx.fillRect(wx, y + 5, 30, 13);
          if (rng() < 0.34) {
            const glow = rng() < 0.28 ? opts.secondaryGlow : opts.primaryGlow;
            dCtx.fillStyle = glow;
            dCtx.fillRect(wx + 3, y + 7, 24, 9);
            eCtx.fillStyle = glow;
            eCtx.fillRect(wx + 3, y + 7, 24, 9);
          }
        }
      }
      return {
        diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
        emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
      };
    }

    const cols = opts.mode === 'data' ? 12 : opts.mode === 'citadel' ? 10 : 8;
    const rows = 32;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      const bandStride = opts.mode === 'forge' ? 6 : 8;
      if (r % bandStride === 0) {
        dCtx.fillStyle = opts.bandHex;
        dCtx.fillRect(0, r * rh, w, rh);
        eCtx.fillStyle = opts.bandGlow;
        eCtx.fillRect(0, r * rh + rh * 0.35, w, opts.mode === 'forge' ? 4 : 3);
        continue;
      }

      const rowBias = rng();
      for (let c = 0; c < cols; c++) {
        if (opts.mode === 'citadel' && c % 5 === 0) continue;
        if (opts.mode === 'forge' && c % 4 === 0) continue;

        const litThreshold = opts.mode === 'data' ? 0.52 : opts.mode === 'citadel' ? 0.44 : 0.38;
        if (rng() < litThreshold + rowBias * 0.25) {
          const col = rng() < 0.28 ? opts.secondaryGlow : opts.primaryGlow;
          const padX = opts.mode === 'data' ? 4 : 3;
          const padY = opts.mode === 'forge' ? 5 : 3;
          const wx = c * cw + padX;
          const wy = r * rh + padY;
          const ww = Math.max(3, cw - padX * 2);
          const wh = Math.max(3, rh - padY * 2);
          dCtx.fillStyle = col;
          dCtx.fillRect(wx, wy, ww, wh);
          eCtx.fillStyle = col;
          eCtx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    if (opts.mode === 'data') {
      // Vertical cascading optical fiber rails down facade
      for (const lx of [Math.floor(w * 0.25), Math.floor(w * 0.75)]) {
        eCtx.fillStyle = opts.bandGlow;
        eCtx.fillRect(lx, 0, 3, h);
        dCtx.fillStyle = opts.primaryGlow;
        dCtx.fillRect(lx, 0, 3, h);
      }
    }

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
    };
  }

  public static createThemedFloorTextures(opts: {
    baseHex: string;
    plateHex: string;
    seamHex: string;
    glowHex: string;
    mode: 'diamond' | 'hex' | 'grate' | 'slums' | 'shrine' | 'canyon';
  }): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    normal: THREE.DataTexture;
    emissive: THREE.CanvasTexture;
  } {
    const outSize = typeof window !== 'undefined' ? 1024 : 512;
    const size = 256;
    const scale = outSize / size;
    const dCanvas = document.createElement('canvas');
    dCanvas.width = outSize;
    dCanvas.height = outSize;
    const dCtx = dCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = outSize;
    rCanvas.height = outSize;
    const rCtx = rCanvas.getContext('2d')!;

    const bCanvas = document.createElement('canvas');
    bCanvas.width = outSize;
    bCanvas.height = outSize;
    const bCtx = bCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = outSize;
    eCanvas.height = outSize;
    const eCtx = eCanvas.getContext('2d')!;

    dCtx.scale(scale, scale);
    rCtx.scale(scale, scale);
    bCtx.scale(scale, scale);
    eCtx.scale(scale, scale);

    dCtx.fillStyle = opts.baseHex;
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = opts.mode === 'shrine' ? '#1c1c1c' : opts.mode === 'diamond' ? '#565656' : opts.mode === 'canyon' ? '#828282' : '#747474';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    if (opts.mode === 'canyon') {
      // Solar Ash Canyon Viaduct Deck: weathered slate stone & brushed titanium expansion joints with amber guide rails
      const rng = createSeededRng(40499);
      const step = 64;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          dCtx.fillStyle = (x + y) % 128 === 0 ? opts.plateHex : opts.baseHex;
          dCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
          dCtx.strokeStyle = opts.seamHex;
          dCtx.lineWidth = 2.5;
          dCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          bCtx.strokeStyle = '#383838';
          bCtx.lineWidth = 3;
          bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          rCtx.fillStyle = rng() < 0.35 ? '#363636' : '#8c8c8c';
          rCtx.fillRect(x + 6, y + 6, step - 12, step - 12);
        }
      }
      // Titanium center spine strip + warm warning notches
      dCtx.fillStyle = '#2d333b';
      dCtx.fillRect(0, 114, size, 28);
      bCtx.fillStyle = '#b8b8b8';
      bCtx.fillRect(0, 116, size, 24);
      rCtx.fillStyle = '#2a2a2a';
      rCtx.fillRect(0, 116, size, 24);
      eCtx.fillStyle = opts.glowHex;
      for (let gx = 6; gx < size; gx += 32) {
        eCtx.fillRect(gx, 125, 14, 5);
      }
    } else if (opts.mode === 'slums') {
      // Damp alley concrete slabs + metallic drainage trench grates + muddy puddle patches (Reference Image 1)
      const step = 64;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          dCtx.fillStyle = opts.plateHex;
          dCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
          dCtx.strokeStyle = opts.seamHex;
          dCtx.lineWidth = 2;
          dCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          bCtx.strokeStyle = '#363636';
          bCtx.lineWidth = 3;
          bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      // Drainage trench grate strip
      dCtx.fillStyle = '#182420';
      dCtx.fillRect(0, 114, size, 28);
      for (let gx = 4; gx < size; gx += 12) {
        dCtx.fillStyle = '#364d44';
        dCtx.fillRect(gx, 117, 5, 22);
        bCtx.fillStyle = '#c8c8c8';
        bCtx.fillRect(gx, 117, 5, 22);
      }
      // Mirror wet puddle center
      rCtx.fillStyle = '#141414';
      rCtx.beginPath();
      rCtx.ellipse(128, 62, 54, 34, 0.2, 0, Math.PI * 2);
      rCtx.fill();
      eCtx.fillStyle = opts.glowHex;
      eCtx.fillRect(0, 112, size, 2);
    } else if (opts.mode === 'shrine') {
      // High-gloss reflective obsidian shrine tile grid matching Reference Image 4!
      const step = 64;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          dCtx.fillStyle = (x / step + y / step) % 2 === 0 ? opts.plateHex : opts.baseHex;
          dCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
          dCtx.strokeStyle = opts.seamHex;
          dCtx.lineWidth = 2;
          dCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          bCtx.strokeStyle = '#484848';
          bCtx.lineWidth = 2;
          bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      // Subtle sunset gleam reflection seams along tiles
      eCtx.fillStyle = opts.glowHex;
      eCtx.fillRect(0, 127, size, 2);
      eCtx.fillRect(127, 0, 2, size);
    } else if (opts.mode === 'diamond') {
      const step = 64;
      dCtx.strokeStyle = opts.seamHex;
      dCtx.lineWidth = 3;
      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 3;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          dCtx.fillStyle = opts.plateHex;
          dCtx.fillRect(x + 3, y + 3, step - 6, step - 6);
          dCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          bCtx.fillStyle = '#c8c8c8';
          for (let dx = 14; dx < step - 8; dx += 18) {
            for (let dy = 14; dy < step - 8; dy += 18) {
              bCtx.fillRect(x + dx, y + dy, 6, 3);
            }
          }
        }
      }
      eCtx.fillStyle = opts.glowHex;
      eCtx.fillRect(0, 126, size, 3);
    } else if (opts.mode === 'hex') {
      const rad = 28;
      const dx = rad * 1.65;
      const dy = rad * 1.45;
      dCtx.strokeStyle = opts.seamHex;
      dCtx.lineWidth = 2.5;
      bCtx.strokeStyle = '#3c3c3c';
      bCtx.lineWidth = 3;
      eCtx.strokeStyle = opts.glowHex;
      eCtx.lineWidth = 1.5;

      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 7; col++) {
          const cx = col * dx + (row % 2) * (dx * 0.5);
          const cy = row * dy;
          dCtx.beginPath();
          bCtx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = cx + Math.cos(a) * rad * 0.86;
            const py = cy + Math.sin(a) * rad * 0.86;
            if (k === 0) {
              dCtx.moveTo(px, py);
              bCtx.moveTo(px, py);
            } else {
              dCtx.lineTo(px, py);
              bCtx.lineTo(px, py);
            }
          }
          dCtx.closePath();
          bCtx.closePath();
          dCtx.fillStyle = opts.plateHex;
          dCtx.fill();
          dCtx.stroke();
          bCtx.stroke();
          if ((row + col) % 4 === 0) {
            eCtx.fillStyle = opts.glowHex;
            eCtx.fillRect(cx - 5, cy - 1, 10, 2);
          }
        }
      }
      // Bright orange sub-floor grate channel inspired by Reference Image 3
      dCtx.fillStyle = '#18142a';
      dCtx.fillRect(0, 114, size, 28);
      eCtx.fillStyle = '#ff6b1a';
      for (let gx = 4; gx < size; gx += 16) {
        eCtx.fillRect(gx, 118, 6, 20);
      }
    } else {
      // Industrial Forge Iron Grating over glowing molten cracks
      for (let i = 0; i < size; i += 32) {
        dCtx.fillStyle = opts.plateHex;
        dCtx.fillRect(i + 4, 0, 24, size);
        dCtx.fillRect(0, i + 4, size, 24);
        bCtx.fillStyle = '#c2c2c2';
        bCtx.fillRect(i + 4, 0, 24, size);
        rCtx.fillStyle = '#505050';
        rCtx.fillRect(i + 4, 0, 24, size);
      }
      eCtx.strokeStyle = opts.glowHex;
      eCtx.lineWidth = 2.5;
      for (const offset of [48, 176]) {
        eCtx.beginPath();
        eCtx.moveTo(0, offset);
        eCtx.lineTo(96, offset + 18);
        eCtx.lineTo(180, offset - 14);
        eCtx.lineTo(size, offset + 6);
        eCtx.stroke();
      }
    }

    dCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    addSurfaceMicroGrain(dCtx, bCtx, outSize, outSize, opts.mode === 'shrine' ? 505 : 101, 14, 18);
    const normalTex = generateNormalMapFromBump(bCtx, outSize, outSize, opts.mode === 'shrine' ? 1.8 : 2.9);

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      roughness: configureRepeat(new THREE.CanvasTexture(rCanvas), 1, 1, false),
      bump: configureRepeat(new THREE.CanvasTexture(bCanvas), 1, 1, false),
      normal: normalTex,
      emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
    };
  }

  public static createThemedWallTextures(opts: {
    baseHex: string;
    ribHex: string;
    seamHex: string;
    glowPrimary: string;
    glowSecondary: string;
    mode: 'server' | 'citadel' | 'forge' | 'slums' | 'shrine' | 'canyon';
  }): {
    diffuse: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    normal: THREE.DataTexture;
    emissive: THREE.CanvasTexture;
  } {
    const outSize = typeof window !== 'undefined' ? 1024 : 512;
    const size = 256;
    const scale = outSize / size;
    const dCanvas = document.createElement('canvas');
    dCanvas.width = outSize;
    dCanvas.height = outSize;
    const dCtx = dCanvas.getContext('2d')!;

    const rCanvas = document.createElement('canvas');
    rCanvas.width = outSize;
    rCanvas.height = outSize;
    const rCtx = rCanvas.getContext('2d')!;

    const bCanvas = document.createElement('canvas');
    bCanvas.width = outSize;
    bCanvas.height = outSize;
    const bCtx = bCanvas.getContext('2d')!;

    const eCanvas = document.createElement('canvas');
    eCanvas.width = outSize;
    eCanvas.height = outSize;
    const eCtx = eCanvas.getContext('2d')!;

    dCtx.scale(scale, scale);
    rCtx.scale(scale, scale);
    bCtx.scale(scale, scale);
    eCtx.scale(scale, scale);

    dCtx.fillStyle = opts.baseHex;
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = opts.mode === 'canyon' ? '#8c8c8c' : '#707070';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    if (opts.mode === 'canyon') {
      // Ribbed volcanic basalt retain walls & titanium canyon bridge armor (NO building facades!)
      for (let y = 0; y < size; y += 32) {
        dCtx.fillStyle = y % 64 === 0 ? opts.ribHex : opts.baseHex;
        dCtx.fillRect(0, y + 2, size, 26);
        dCtx.fillStyle = opts.seamHex;
        dCtx.fillRect(0, y, size, 2);
        bCtx.fillStyle = y % 64 === 0 ? '#bbbbbb' : '#727272';
        bCtx.fillRect(0, y + 2, size, 26);
      }
      for (const bx of [0, 128]) {
        dCtx.fillStyle = opts.seamHex;
        dCtx.fillRect(bx, 0, 10, size);
        bCtx.fillStyle = '#d4d4d4';
        bCtx.fillRect(bx, 0, 10, size);
      }
      eCtx.fillStyle = opts.glowPrimary;
      eCtx.fillRect(16, 124, 96, 3);
      eCtx.fillRect(144, 124, 96, 3);
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(114, 16, 4, 224);
    } else if (opts.mode === 'slums') {
      // Grimy slum alley panels, recessed slatted windows & rusted pipe trim (Reference Image 1)
      for (let y = 0; y < size; y += 64) {
        dCtx.fillStyle = opts.ribHex;
        dCtx.fillRect(4, y + 4, size - 8, 56);
        dCtx.strokeStyle = opts.seamHex;
        dCtx.lineWidth = 3;
        dCtx.strokeRect(4, y + 4, size - 8, 56);
        bCtx.fillStyle = '#a8a8a8';
        bCtx.fillRect(4, y + 4, size - 8, 56);
      }
      eCtx.fillStyle = opts.glowPrimary;
      eCtx.fillRect(24, 24, 68, 18);
      eCtx.fillRect(148, 152, 68, 18);
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(0, 126, size, 4);
    } else if (opts.mode === 'shrine') {
      // Sculpted dark cyber-shrine pillars & fluted monolith slats (Reference Image 4)
      for (let x = 0; x < size; x += 32) {
        dCtx.fillStyle = x % 64 === 0 ? opts.ribHex : opts.baseHex;
        dCtx.fillRect(x + 2, 0, 26, size);
        bCtx.fillStyle = x % 64 === 0 ? '#bcbcbc' : '#666666';
        bCtx.fillRect(x + 2, 0, 26, size);
      }
      eCtx.fillStyle = opts.glowPrimary;
      eCtx.fillRect(0, 224, size, 4);
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(124, 16, 8, size - 32);
    } else if (opts.mode === 'server') {
      for (let x = 0; x < size; x += 64) {
        dCtx.fillStyle = opts.ribHex;
        dCtx.fillRect(x + 6, 8, 52, size - 16);
        dCtx.strokeStyle = opts.seamHex;
        dCtx.lineWidth = 3;
        dCtx.strokeRect(x + 6, 8, 52, size - 16);
        bCtx.fillStyle = '#b4b4b4';
        bCtx.fillRect(x + 6, 8, 52, size - 16);
        for (let y = 24; y < size - 24; y += 22) {
          dCtx.fillStyle = opts.seamHex;
          dCtx.fillRect(x + 14, y, 36, 6);
          if ((y / 22) % 3 === 0) {
            eCtx.fillStyle = opts.glowPrimary;
            eCtx.fillRect(x + 16, y + 1, 20, 3);
          }
        }
      }
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(0, 124, size, 4);
    } else if (opts.mode === 'citadel') {
      // Heavy bevel blast walls with diagonal structural gussets & chevrons (Reference Image 3)
      for (let y = 0; y < size; y += 64) {
        dCtx.fillStyle = opts.ribHex;
        dCtx.fillRect(0, y + 4, size, 24);
        bCtx.fillStyle = '#c4c4c4';
        bCtx.fillRect(0, y + 4, size, 24);
        dCtx.fillStyle = opts.seamHex;
        dCtx.fillRect(0, y, size, 4);
      }
      dCtx.strokeStyle = opts.seamHex;
      dCtx.lineWidth = 6;
      for (let x = 0; x < size; x += 128) {
        dCtx.beginPath();
        dCtx.moveTo(x + 8, 0);
        dCtx.lineTo(x + 120, size);
        dCtx.stroke();
      }
      eCtx.fillStyle = opts.glowPrimary;
      eCtx.fillRect(16, 60, 80, 4);
      eCtx.fillRect(144, 188, 80, 4);
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(0, 126, size, 3);
    } else {
      // Forge blast furnace plates with ember exhaust slots
      for (let y = 0; y < size; y += 32) {
        dCtx.fillStyle = y % 64 === 0 ? opts.ribHex : opts.baseHex;
        dCtx.fillRect(0, y, size, 28);
        dCtx.fillStyle = opts.seamHex;
        dCtx.fillRect(0, y + 28, size, 4);
        bCtx.fillStyle = '#484848';
        bCtx.fillRect(0, y + 28, size, 4);
      }
      for (const gx of [48, 176]) {
        dCtx.fillStyle = opts.seamHex;
        dCtx.fillRect(gx, 24, 34, size - 48);
        eCtx.fillStyle = opts.glowPrimary;
        eCtx.fillRect(gx + 6, 40, 22, 6);
        eCtx.fillRect(gx + 6, 120, 22, 6);
        eCtx.fillRect(gx + 6, 200, 22, 6);
      }
      eCtx.fillStyle = opts.glowSecondary;
      eCtx.fillRect(0, 192, size, 3);
    }

    dCtx.setTransform(1, 0, 0, 1, 0, 0);
    bCtx.setTransform(1, 0, 0, 1, 0, 0);
    addSurfaceMicroGrain(dCtx, bCtx, outSize, outSize, 707, 14, 18);
    const normalTex = generateNormalMapFromBump(bCtx, outSize, outSize, 2.8);

    return {
      diffuse: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 1, true),
      roughness: configureRepeat(new THREE.CanvasTexture(rCanvas), 1, 1, false),
      bump: configureRepeat(new THREE.CanvasTexture(bCanvas), 1, 1, false),
      normal: normalTex,
      emissive: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true)
    };
  }

  public static createOpenNeonSignTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#09120e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1c3028';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.strokeStyle = '#ff5a2a';
    ctx.shadowColor = '#ff3818';
    ctx.shadowBlur = 24;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.5, 210, 92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '900 104px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#ffdfd0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OPEN', w * 0.5, h * 0.52);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public static createPartsNeonSignTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#061a14';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2cff94';
    ctx.lineWidth = 10;
    ctx.shadowColor = '#00ff88';
    ctx.shadowBlur = 22;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.font = '900 84px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#d8ffe8';
    ctx.textAlign = 'center';
    const letters = ['P', 'A', 'R', 'T', 'S'];
    for (let i = 0; i < letters.length; i++) {
      ctx.fillText(letters[i], w * 0.5, 96 + i * 86);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public static createQuarkBoulevardSignTexture(): THREE.CanvasTexture {
    const w = 768;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0c0820';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#00c8ff');
    grad.addColorStop(0.45, '#5234ff');
    grad.addColorStop(1, '#ff2698');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#0a0616';
    ctx.fillRect(26, 26, w - 52, h - 52);
    ctx.font = '900 108px Impact, "Arial Black", sans-serif';
    ctx.fillStyle = '#ffd8f4';
    ctx.shadowColor = '#ff2896';
    ctx.shadowBlur = 26;
    ctx.fillText('QUARK', 320, 168);
    ctx.fillStyle = '#00f4ff';
    ctx.shadowColor = '#00f4ff';
    ctx.font = '900 66px sans-serif';
    ctx.fillText('九龍', 68, 152);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
}
