import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { KTX2Exporter } from 'three/examples/jsm/exporters/KTX2Exporter.js';

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReaderPolyfill {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (typeof this.onloadend === 'function') this.onloadend();
      });
    }
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const modelsDir = path.join(rootDir, 'public', 'assets', 'models');
const texDir = path.join(rootDir, 'public', 'assets', 'textures');

fs.mkdirSync(modelsDir, { recursive: true });
fs.mkdirSync(texDir, { recursive: true });

function prepGeo(rawGeo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.5 + pos.getZ(i) * 0.5;
    uv[i * 2 + 1] = pos.getY(i) * 0.5 + pos.getZ(i) * 0.25;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.scale(sx, sy, sz);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  if (x || y || z) geo.translate(x, y, z);
  geo.computeVertexNormals();
  return geo;
}

function makeBeveledBox(w, h, d, bevel = 0.03) {
  const hw = w * 0.5 - bevel;
  const hh = h * 0.5 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh);
  s.lineTo(-hw, hh);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.02, d - bevel * 2),
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 4
  });
  geo.center();
  return geo;
}

function buildCyberGenerator() {
  const frameParts = [
    prepGeo(makeBeveledBox(1.85, 0.18, 1.25, 0.03), { y: 0.09 }),
    prepGeo(makeBeveledBox(1.55, 1.25, 0.92, 0.04), { y: 0.78 }),
    prepGeo(new THREE.CylinderGeometry(0.32, 0.34, 1.38, 18), { x: -0.45, y: 0.85, rz: Math.PI * 0.5 }),
    prepGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.96, 16), { x: 0.52, y: 1.05, z: 0.16, rz: 0 }),
    prepGeo(new THREE.CylinderGeometry(0.11, 0.11, 1.32, 12), { x: 0.52, y: 0.88, z: -0.28 })
  ];
  for (let i = 0; i < 6; i++) {
    frameParts.push(
      prepGeo(new THREE.BoxGeometry(0.05, 0.92, 0.98), { x: -0.62 + i * 0.16, y: 0.82 })
    );
  }
  const coreParts = [
    prepGeo(new THREE.TorusGeometry(0.36, 0.045, 10, 24), { x: -0.15, y: 0.85, ry: Math.PI * 0.5 }),
    prepGeo(new THREE.TorusGeometry(0.36, 0.045, 10, 24), { x: 0.15, y: 0.85, ry: Math.PI * 0.5 }),
    prepGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), { x: 0.52, y: 1.56, z: 0.16 })
  ];

  const group = new THREE.Group();
  group.name = 'CyberGenerator';
  const bodyMesh = new THREE.Mesh(
    mergeGeometries(frameParts, false),
    new THREE.MeshStandardMaterial({ color: 0x26323f, metalness: 0.78, roughness: 0.36 })
  );
  bodyMesh.name = 'Chassis';
  const trimMesh = new THREE.Mesh(
    mergeGeometries(coreParts, false),
    new THREE.MeshStandardMaterial({ color: 0x00e8ff, emissive: 0x00b8d8, emissiveIntensity: 1.1, metalness: 0.4, roughness: 0.2 })
  );
  trimMesh.name = 'ReactorCoils';
  group.add(bodyMesh, trimMesh);
  return group;
}

function buildIndustrialCrate() {
  const parts = [
    prepGeo(makeBeveledBox(1.22, 1.04, 1.22, 0.04), { y: 0.52 }),
    prepGeo(makeBeveledBox(1.30, 0.14, 1.30, 0.025), { y: 1.01 }),
    prepGeo(makeBeveledBox(1.30, 0.14, 1.30, 0.025), { y: 0.07 }),
    prepGeo(new THREE.BoxGeometry(0.92, 0.14, 1.28), { y: 0.52 }),
    prepGeo(new THREE.BoxGeometry(1.28, 0.14, 0.92), { y: 0.52 }),
    prepGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.26, 10), { y: 0.52, rx: Math.PI * 0.5, rz: Math.PI * 0.25 })
  ];
  const group = new THREE.Group();
  group.name = 'IndustrialCrate';
  const crateMesh = new THREE.Mesh(
    mergeGeometries(parts, false),
    new THREE.MeshStandardMaterial({ color: 0x2e3640, metalness: 0.52, roughness: 0.58 })
  );
  crateMesh.name = 'CrateShell';
  group.add(crateMesh);
  return group;
}

function buildCanyonMonolith() {
  const displace = (geo, seed, amp) => {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const strata = Math.sin(py * 4.5 + seed) * 0.12 + Math.cos(px * 2.3 - pz * 2.1 + seed) * amp;
      const scale = Math.max(0.45, 1.0 + strata);
      pos.setXYZ(i, px * scale, py, pz * scale);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const rocks = [
    prepGeo(displace(new THREE.DodecahedronGeometry(1.15, 2), 1.3, 0.24), { y: 1.15, sx: 1.35, sy: 2.05, sz: 1.15 }),
    prepGeo(displace(new THREE.DodecahedronGeometry(0.85, 2), 4.7, 0.22), { x: 1.1, y: 0.65, z: 0.45, sx: 1.1, sy: 1.35, sz: 1.0, rz: -0.18 }),
    prepGeo(displace(new THREE.DodecahedronGeometry(0.75, 2), 8.2, 0.20), { x: -0.95, y: 0.52, z: -0.5, sx: 1.15, sy: 1.1, sz: 0.95, rz: 0.22 })
  ];
  const group = new THREE.Group();
  group.name = 'CanyonMonolith';
  const rockMesh = new THREE.Mesh(
    mergeGeometries(rocks, false),
    new THREE.MeshStandardMaterial({ color: 0x3b2c26, metalness: 0.12, roughness: 0.90 })
  );
  rockMesh.name = 'BasaltCluster';
  group.add(rockMesh);
  return group;
}

function buildShrineLantern() {
  const ironParts = [
    prepGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.28, 6), { y: 0.14 }),
    prepGeo(new THREE.CylinderGeometry(0.12, 0.16, 1.05, 6), { y: 0.78 }),
    prepGeo(new THREE.CylinderGeometry(0.34, 0.24, 0.16, 6), { y: 1.36 }),
    prepGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 6), { x: -0.22, y: 1.62, z: 0 }),
    prepGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 6), { x: 0.22, y: 1.62, z: 0 }),
    prepGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 6), { x: 0, y: 1.62, z: 0.22 }),
    prepGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 6), { x: 0, y: 1.62, z: -0.22 }),
    prepGeo(new THREE.ConeGeometry(0.62, 0.34, 6), { y: 1.94 }),
    prepGeo(new THREE.SphereGeometry(0.11, 10, 8), { y: 2.16 })
  ];
  const flamePart = prepGeo(new THREE.OctahedronGeometry(0.16, 1), { y: 1.62 });

  const group = new THREE.Group();
  group.name = 'ShrineLantern';
  const ironMesh = new THREE.Mesh(
    mergeGeometries(ironParts, false),
    new THREE.MeshStandardMaterial({ color: 0x10141e, metalness: 0.78, roughness: 0.32 })
  );
  ironMesh.name = 'LanternFrame';
  const coreMesh = new THREE.Mesh(
    flamePart,
    new THREE.MeshStandardMaterial({ color: 0xffb242, emissive: 0xff7828, emissiveIntensity: 1.5, metalness: 0.1, roughness: 0.25 })
  );
  coreMesh.name = 'LanternCore';
  group.add(ironMesh, coreMesh);
  return group;
}

function makeNormalKtx2Data(size, heightFn, strength = 2.6) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x / size, y / size);
    }
  }
  const rgba = new Uint8Array(size * size * 4);
  const s = (x, y) => heights[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (s(x - 1, y) - s(x + 1, y)) * strength;
      const dy = (s(x, y - 1) - s(x, y + 1)) * strength;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
      const i = (y * size + x) * 4;
      rgba[i] = Math.max(0, Math.min(255, Math.round((dx * inv * 0.5 + 0.5) * 255)));
      rgba[i + 1] = Math.max(0, Math.min(255, Math.round((dy * inv * 0.5 + 0.5) * 255)));
      rgba[i + 2] = Math.max(0, Math.min(255, Math.round((inv * 0.5 + 0.5) * 255)));
      rgba[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeDamascusRoughnessData(size) {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const fold = Math.sin(u * 42.0 + Math.sin(v * 26.0) * 1.9 + Math.cos(u * 14.0 - v * 18.0) * 1.1);
      const val = Math.max(0, Math.min(255, Math.round(48 + (fold * 0.5 + 0.5) * 86)));
      const i = (y * size + x) * 4;
      rgba[i] = val;
      rgba[i + 1] = val;
      rgba[i + 2] = val;
      rgba[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

async function exportGlb(object3D, outPath) {
  const exporter = new GLTFExporter();
  const ab = await exporter.parseAsync(object3D, { binary: true });
  fs.writeFileSync(outPath, Buffer.from(ab));
  console.log('Generated GLB:', path.basename(outPath), ab.byteLength, 'bytes');
}

async function exportKtx2(dataTex, outPath) {
  const exporter = new KTX2Exporter();
  const bytes = await exporter.parse(dataTex);
  fs.writeFileSync(outPath, Buffer.from(bytes));
  console.log('Generated KTX2:', path.basename(outPath), bytes.byteLength, 'bytes');
}

async function run() {
  await exportGlb(buildCyberGenerator(), path.join(modelsDir, 'cyber_generator.glb'));
  await exportGlb(buildIndustrialCrate(), path.join(modelsDir, 'industrial_crate.glb'));
  await exportGlb(buildCanyonMonolith(), path.join(modelsDir, 'canyon_monolith.glb'));
  await exportGlb(buildShrineLantern(), path.join(modelsDir, 'shrine_lantern.glb'));

  const panelNormal = makeNormalKtx2Data(256, (u, v) => {
    const gx = Math.abs((u * 4) % 1 - 0.5) > 0.47 ? -0.45 : 0.25;
    const gy = Math.abs((v * 4) % 1 - 0.5) > 0.47 ? -0.45 : 0.25;
    const micro = Math.sin(u * 80) * Math.cos(v * 80) * 0.04;
    return 0.5 + Math.min(gx, gy) + micro;
  }, 2.4);
  await exportKtx2(panelNormal, path.join(texDir, 'panel_normal.ktx2'));

  const basaltNormal = makeNormalKtx2Data(256, (u, v) => {
    const strata = Math.sin(v * Math.PI * 16.0 + Math.sin(u * Math.PI * 4.0) * 1.4) * 0.28;
    const cleave = Math.cos(u * Math.PI * 10.0 - v * Math.PI * 6.0) * 0.14;
    return 0.5 + strata + cleave;
  }, 3.2);
  await exportKtx2(basaltNormal, path.join(texDir, 'basalt_normal.ktx2'));

  const damascusRough = makeDamascusRoughnessData(256);
  await exportKtx2(damascusRough, path.join(texDir, 'damascus_roughness.ktx2'));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
