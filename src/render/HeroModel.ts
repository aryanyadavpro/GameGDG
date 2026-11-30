import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Materials } from './Materials';

export interface GeometryPart {
  geo: THREE.BufferGeometry;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export function normalizeGeoForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep uniform attributes (position, normal, uv) so mergeGeometries never mismatches across primitive types
  const attrNames = Object.keys(g.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const name = attrNames[i];
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

export function mergeGeometryParts(parts: GeometryPart[]): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = normalizeGeoForMerge(p.geo);
    if (p.sx !== undefined || p.sy !== undefined || p.sz !== undefined) {
      g.scale(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    }
    if (p.rx) g.rotateX(p.rx);
    if (p.ry) g.rotateY(p.ry);
    if (p.rz) g.rotateZ(p.rz);
    if (p.x || p.y || p.z) g.translate(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  for (let i = 0; i < list.length; i++) list[i].dispose();
  return merged!;
}

function makeBevelPlate(
  halfW: number,
  halfH: number,
  topTaper: number,
  depth: number,
  bevelSize: number = 0.012,
  bevelSegments: number = 3
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const topW = halfW * topTaper;
  shape.moveTo(-halfW, -halfH);
  shape.lineTo(halfW, -halfH);
  shape.lineTo(topW, halfH);
  shape.lineTo(-topW, halfH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments,
    curveSegments: 8
  });
  geo.center();
  return geo;
}

function makeDiamondPlate(
  halfW: number,
  halfH: number,
  depth: number,
  bevelSize: number = 0.010
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, halfH);
  shape.lineTo(halfW, 0.15 * halfH);
  shape.lineTo(halfW * 0.72, -halfH);
  shape.lineTo(-halfW * 0.72, -halfH);
  shape.lineTo(-halfW, 0.15 * halfH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8
  });
  geo.center();
  return geo;
}

function makeCurvedTube(pts: [number, number, number][], radius: number, tubularSegments = 20, radialSegments = 10): THREE.TubeGeometry {
  const vecs: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i++) {
    vecs.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  }
  const curve = new THREE.CatmullRomCurve3(vecs);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

function buildCurvedBlade(len: number, baseHalfW: number, baseThick: number, stations = 36): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const z = -t * len;
    const curveY = t * t * 0.042;
    const tipStart = t > 0.85 ? (t - 0.85) / 0.15 : 0;
    const halfW = baseHalfW * (1.0 - t * 0.18 - tipStart * 0.7);
    const thick = baseThick * (1.0 - t * 0.35 - tipStart * 0.55);

    const spineY = curveY + halfW * 0.88;
    const ridgeY = curveY + halfW * 0.24;
    const edgeY = curveY - halfW * 1.05;

    positions.push(thick * 0.65, spineY, z); uvs.push(t, 1.0);
    positions.push(thick, ridgeY, z); uvs.push(t, 0.58);
    positions.push(0, edgeY, z); uvs.push(t, 0.0);
    positions.push(-thick, ridgeY, z); uvs.push(t, 0.58);
    positions.push(-thick * 0.65, spineY, z); uvs.push(t, 1.0);
  }

  const stride = 5;
  for (let i = 0; i < stations; i++) {
    const a = i * stride;
    const b = (i + 1) * stride;
    for (let k = 0; k < 4; k++) {
      const a0 = a + k;
      const a1 = a + k + 1;
      const b0 = b + k;
      const b1 = b + k + 1;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
    indices.push(a + 4, a, b + 4, a, b, b + 4);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildClothScarf(): THREE.BufferGeometry {
  const segX = 12;
  const segY = 22;
  const width = 0.25;
  const length = 0.64;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const taper = 1.0 - v * 0.22;
    const swallow = v > 0.72 ? (v - 0.72) / 0.28 : 0;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const sx = (u - 0.5) * width * taper;
      const notchOffset = swallow * (1.0 - Math.abs(u - 0.5) * 2.0) * 0.08;
      const sy = -v * length + notchOffset;
      const sz = v * 0.24 + Math.sin(v * Math.PI * 3.0 + u * 2.2) * (0.014 + v * 0.024) + (Math.abs(u - 0.5) * 0.02);
      positions.push(sx, sy, sz);
      uvs.push(u, 1.0 - v);
    }
  }

  const row = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface HeroRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  katanaGroup: THREE.Group;
  scarf: THREE.Mesh;
}

/**
 * High-poly sculpted 3D Ghostrunner Hero character rig:
 * - Lathe-contoured athletic jacket, layered shoulder pauldrons, standing tech collar & rippled cloth scarf
 * - Crimson inner hood cowling & V-cut lapels (TubeGeometry + ExtrudeGeometry)
 * - Anatomically contoured helmet/cyber-mask with beveled visor optic slits & chin louvers
 * - Contoured cyber-arms (rolled sleeve + chrome/red hydraulic prosthetic left arm) & curved forged katana
 * - Sculpted muscular legs with articulated knee guards, gold drop-leg straps & thruster boots
 */
export function createGhostrunnerHero(): HeroRig {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.94;
  root.add(torso);

  // 1. Torso Jacket, Collar, Pauldrons & Under-Armor
  const torsoLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.185, 0.0),
    new THREE.Vector2(0.178, 0.12),
    new THREE.Vector2(0.215, 0.24),
    new THREE.Vector2(0.245, 0.36),
    new THREE.Vector2(0.252, 0.45),
    new THREE.Vector2(0.205, 0.52),
    new THREE.Vector2(0.145, 0.55),
    new THREE.Vector2(0.01, 0.55)
  ];

  const torsoJacketGeo = mergeGeometryParts([
    // Sculpted V-taper main jacket shell
    { geo: new THREE.LatheGeometry(torsoLathePts, 28), x: 0, y: 0.0, z: 0.01, sz: 0.66 },
    // Left & Right front zippered jacket flaps with beveled folds
    { geo: makeBevelPlate(0.088, 0.22, 1.15, 0.055, 0.012, 3), x: -0.145, y: 0.26, z: -0.105, ry: 0.22 },
    { geo: makeBevelPlate(0.088, 0.22, 1.15, 0.055, 0.012, 3), x: 0.145, y: 0.26, z: -0.105, ry: -0.22 },
    // Lower cropped jacket hem wings
    { geo: makeBevelPlate(0.105, 0.085, 0.88, 0.05, 0.010, 3), x: -0.16, y: 0.03, z: 0.08, rx: 0.14, ry: -0.24 },
    { geo: makeBevelPlate(0.105, 0.085, 0.88, 0.05, 0.010, 3), x: 0.16, y: 0.03, z: 0.08, rx: 0.14, ry: 0.24 },
    // Contoured layered shoulder pauldrons & deltoid caps
    { geo: new THREE.SphereGeometry(0.125, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), x: -0.24, y: 0.44, z: 0, rz: 0.48, sy: 0.85 },
    { geo: new THREE.SphereGeometry(0.125, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), x: 0.24, y: 0.44, z: 0, rz: -0.48, sy: 0.85 },
    { geo: makeBevelPlate(0.105, 0.095, 0.75, 0.06, 0.012, 3), x: -0.245, y: 0.47, z: -0.01, ry: Math.PI * 0.5, rx: 0.28 },
    { geo: makeBevelPlate(0.105, 0.095, 0.75, 0.06, 0.012, 3), x: 0.245, y: 0.47, z: -0.01, ry: -Math.PI * 0.5, rx: 0.28 },
    // High-collar cyber jacket rim & upper back air-intake cowl
    { geo: new THREE.TorusGeometry(0.142, 0.030, 12, 26, Math.PI * 1.45), x: 0, y: 0.54, z: 0.01, rx: Math.PI * 0.48, rz: -Math.PI * 0.22 },
    { geo: makeBevelPlate(0.14, 0.12, 0.78, 0.075, 0.012, 3), x: 0, y: 0.41, z: 0.135, rx: -0.15 }
  ]);
  torso.add(new THREE.Mesh(torsoJacketGeo, Materials.heroJacketMat));

  // Undersuit core + 6 segmented beveled abs + tactical utility belt & pouches
  const absParts: GeometryPart[] = [
    { geo: new THREE.CylinderGeometry(0.145, 0.158, 0.48, 24), x: 0, y: 0.24, z: -0.01, sz: 0.72 },
    { geo: new THREE.TorusGeometry(0.175, 0.032, 12, 28), x: 0, y: -0.01, z: 0, rx: Math.PI * 0.5, sz: 0.72 }
  ];
  for (let row = 0; row < 3; row++) {
    const py = 0.09 + row * 0.075;
    absParts.push({ geo: makeBevelPlate(0.044, 0.025, 0.92, 0.028, 0.006, 2), x: -0.052, y: py, z: -0.105 });
    absParts.push({ geo: makeBevelPlate(0.044, 0.025, 0.92, 0.028, 0.006, 2), x: 0.052, y: py, z: -0.105 });
  }
  // Belt hip pouches
  absParts.push(
    { geo: makeBevelPlate(0.048, 0.052, 0.9, 0.042, 0.008, 2), x: -0.175, y: 0.0, z: -0.04, ry: Math.PI * 0.35 },
    { geo: makeBevelPlate(0.048, 0.052, 0.9, 0.042, 0.008, 2), x: 0.175, y: 0.0, z: -0.04, ry: -Math.PI * 0.35 }
  );
  torso.add(new THREE.Mesh(mergeGeometryParts(absParts), Materials.enforcerDarkArmor));

  // Swept Crimson Inner Lapels & Collar Lining
  const torsoRedLiningGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.03, 0.22, -0.132], [-0.11, 0.38, -0.148], [-0.14, 0.54, -0.06]], 0.026, 20, 10) },
    { geo: makeCurvedTube([[0.03, 0.22, -0.132], [0.11, 0.38, -0.148], [0.14, 0.54, -0.06]], 0.026, 20, 10) },
    { geo: new THREE.TorusGeometry(0.118, 0.022, 12, 24, Math.PI * 1.35), x: 0, y: 0.545, z: 0.005, rx: Math.PI * 0.5, rz: -Math.PI * 0.18 }
  ]);
  torso.add(new THREE.Mesh(torsoRedLiningGeo, Materials.hoodCrimsonLining));

  // Contoured Gold Tactical Harness Straps & Machined Chest Clasp
  const torsoGoldHarnessGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.18, 0.48, -0.09], [-0.07, 0.30, -0.138], [0.06, 0.14, -0.132], [0.16, 0.02, -0.10]], 0.017, 22, 10) },
    { geo: makeCurvedTube([[0.18, 0.48, -0.09], [0.07, 0.30, -0.138], [-0.06, 0.14, -0.132], [-0.16, 0.02, -0.10]], 0.017, 22, 10) },
    { geo: makeCurvedTube([[-0.16, 0.48, 0.08], [-0.08, 0.30, 0.145], [0.08, 0.12, 0.14]], 0.016, 18, 10) },
    { geo: makeCurvedTube([[0.16, 0.48, 0.08], [0.08, 0.30, 0.145], [-0.08, 0.12, 0.14]], 0.016, 18, 10) },
    // Machined center chest junction ring & belt buckle
    { geo: new THREE.TorusGeometry(0.036, 0.010, 10, 20), x: 0, y: 0.25, z: -0.142 },
    { geo: makeBevelPlate(0.055, 0.034, 0.9, 0.025, 0.007, 3), x: 0, y: 0.0, z: -0.138 }
  ]);
  torso.add(new THREE.Mesh(torsoGoldHarnessGeo, Materials.heroHarnessGold));

  const torsoInsigniaGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.032, 0.012, 1.0, 0.01, 0.003, 2), x: 0.165, y: 0.36, z: -0.175 },
    { geo: makeBevelPlate(0.022, 0.010, 1.0, 0.01, 0.003, 2), x: 0.165, y: 0.32, z: -0.175 },
    { geo: makeBevelPlate(0.015, 0.038, 1.0, 0.01, 0.003, 2), x: -0.172, y: 0.35, z: -0.175 }
  ]);
  torso.add(new THREE.Mesh(torsoInsigniaGeo, Materials.heroWhiteInsignia));

  // Articulated Cyan Neural Spine Rig (7 stacked vertebral segments)
  const spineParts: GeometryPart[] = [];
  for (let v = 0; v < 7; v++) {
    const vy = 0.07 + v * 0.062;
    const vw = 0.024 + (v > 3 ? (v - 3) * 0.004 : 0);
    spineParts.push({ geo: makeDiamondPlate(vw, 0.022, 0.026, 0.005), x: 0, y: vy, z: 0.148 });
  }
  torso.add(new THREE.Mesh(mergeGeometryParts(spineParts), Materials.playerBoltMat));

  // Dynamic Multi-Fold Rippled Scarf
  const scarf = new THREE.Mesh(buildClothScarf(), Materials.heroJacketMat);
  scarf.position.set(-0.04, 0.48, 0.165);
  scarf.rotation.x = 0.32;
  torso.add(scarf);

  // 2. Head: Sculpted Faceted Cyber-Helmet + Glowing Gold Slit Visor + Draped Crimson-Lined Hood
  const head = new THREE.Group();
  head.position.set(0, 0.64, -0.02);
  torso.add(head);

  const maskGeo = mergeGeometryParts([
    // Sculpted anatomical cranium + cheek/jaw shell
    { geo: new THREE.SphereGeometry(0.132, 28, 22), x: 0, y: 0.025, z: -0.015, sx: 0.86, sy: 1.08, sz: 0.98 },
    // Sharp beveled faceplate cheek blades & chin mandible
    { geo: makeDiamondPlate(0.095, 0.105, 0.085, 0.014), x: 0, y: -0.01, z: -0.092, rx: 0.12 },
    { geo: makeBevelPlate(0.048, 0.045, 0.72, 0.07, 0.010, 3), x: 0, y: -0.095, z: -0.092, rx: 0.22 },
    // Nasal ridge & temple acoustic transducer cylinders
    { geo: makeBevelPlate(0.016, 0.065, 0.65, 0.035, 0.006, 2), x: 0, y: 0.015, z: -0.140 },
    { geo: new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20), x: -0.125, y: 0.0, z: -0.02, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20), x: 0.125, y: 0.0, z: -0.02, rz: Math.PI * 0.5 },
    // Chin respirator louvers (3 vents)
    { geo: makeBevelPlate(0.038, 0.007, 0.9, 0.016, 0.002, 2), x: 0, y: -0.072, z: -0.140 },
    { geo: makeBevelPlate(0.032, 0.007, 0.9, 0.016, 0.002, 2), x: 0, y: -0.092, z: -0.136 }
  ]);
  head.add(new THREE.Mesh(maskGeo, Materials.enforcerDarkArmor));

  const visorGeo = mergeGeometryParts([
    // Beveled angled glowing gold visor lenses (// \) + inner optical slits + brow notch
    { geo: makeBevelPlate(0.011, 0.056, 0.85, 0.018, 0.003, 2), x: -0.046, y: 0.032, z: -0.138, rz: 0.24 },
    { geo: makeBevelPlate(0.011, 0.056, 0.85, 0.018, 0.003, 2), x: 0.046, y: 0.032, z: -0.138, rz: -0.24 },
    { geo: makeBevelPlate(0.008, 0.038, 0.85, 0.018, 0.002, 2), x: -0.018, y: 0.014, z: -0.148, rz: 0.10 },
    { geo: makeBevelPlate(0.008, 0.038, 0.85, 0.018, 0.002, 2), x: 0.018, y: 0.014, z: -0.148, rz: -0.10 },
    { geo: makeDiamondPlate(0.012, 0.016, 0.012, 0.002), x: 0, y: 0.072, z: -0.142 }
  ]);
  head.add(new THREE.Mesh(visorGeo, Materials.heroVisorGold));

  const hoodLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.165, 0.01),
    new THREE.Vector2(0.195, 0.10),
    new THREE.Vector2(0.205, 0.20),
    new THREE.Vector2(0.172, 0.28),
    new THREE.Vector2(0.085, 0.34),
    new THREE.Vector2(0.01, 0.35)
  ];
  const outerHoodGeo = mergeGeometryParts([
    // Smooth draped cowl shell
    { geo: new THREE.LatheGeometry(hoodLathePts, 28), x: 0, y: -0.12, z: 0.035, sz: 1.12, rx: -0.22 },
    // Cowl rear crest cone point
    { geo: new THREE.ConeGeometry(0.138, 0.26, 20), x: 0, y: 0.195, z: 0.105, rx: 0.56 },
    // Draped brow & temple cloth arch folds
    { geo: makeCurvedTube([[-0.168, -0.10, -0.05], [-0.175, 0.05, -0.075], [-0.08, 0.175, -0.082], [0.0, 0.192, -0.085], [0.08, 0.175, -0.082], [0.175, 0.05, -0.075], [0.168, -0.10, -0.05]], 0.032, 28, 12) }
  ]);
  head.add(new THREE.Mesh(outerHoodGeo, Materials.heroJacketMat));

  const innerHoodGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.148, -0.11, -0.035], [-0.154, 0.04, -0.052], [-0.07, 0.155, -0.062], [0.0, 0.170, -0.065], [0.07, 0.155, -0.062], [0.154, 0.04, -0.052], [0.148, -0.11, -0.035]], 0.025, 24, 10) }
  ]);
  head.add(new THREE.Mesh(innerHoodGeo, Materials.hoodCrimsonLining));

  // 3. Right Arm (+X): Muscular Carbon Sleeve, Armored Gauntlet + High-Detail Katana
  const rightArm = new THREE.Group();
  rightArm.position.set(0.30, 0.42, 0);
  const rArmMeshGeo = mergeGeometryParts([
    // Sculpted bicep + elbow cuff + tapered forearm
    { geo: new THREE.CapsuleGeometry(0.068, 0.15, 8, 20), x: 0, y: -0.14, z: 0 },
    { geo: new THREE.TorusGeometry(0.068, 0.015, 10, 20), x: 0, y: -0.25, z: 0, rx: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.066, 0.048, 0.24, 20), x: 0, y: -0.37, z: -0.015 }
  ]);
  rightArm.add(new THREE.Mesh(rArmMeshGeo, Materials.heroJacketMat));

  const rGauntletParts: GeometryPart[] = [
    { geo: makeBevelPlate(0.054, 0.072, 0.85, 0.085, 0.010, 3), x: 0, y: -0.42, z: -0.035 },
    { geo: makeBevelPlate(0.042, 0.045, 0.90, 0.075, 0.008, 3), x: 0.012, y: -0.49, z: -0.045 }
  ];
  for (let f = 0; f < 4; f++) {
    const fz = -0.015 - f * 0.018;
    rGauntletParts.push({ geo: new THREE.CapsuleGeometry(0.011, 0.035, 6, 12), x: -0.018, y: -0.515, z: fz, rz: 0.45 });
  }
  rightArm.add(new THREE.Mesh(mergeGeometryParts(rGauntletParts), Materials.enforcerDarkArmor));

  // High-detail Katana (36-station curved forged blade + cyan hamon edge + spoked tsuba + wrapped tsuka)
  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(0.02, -0.50, -0.06);
  const bladeSpine = new THREE.Mesh(buildCurvedBlade(1.22, 0.023, 0.007, 36), Materials.katanaBlade);
  katanaGroup.add(bladeSpine);
  const bladeEdge = new THREE.Mesh(buildCurvedBlade(1.23, 0.008, 0.0025, 36), Materials.playerBoltMat);
  bladeEdge.position.y = -0.016;
  katanaGroup.add(bladeEdge);

  const tsubaGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.048, 0.048, 0.011, 24), x: 0, y: 0, z: 0, rx: Math.PI * 0.5 },
    { geo: new THREE.TorusGeometry(0.047, 0.005, 10, 28), x: 0, y: 0, z: 0 },
    { geo: makeBevelPlate(0.018, 0.022, 0.9, 0.024, 0.004, 2), x: 0, y: 0, z: -0.015 },
    { geo: new THREE.CylinderGeometry(0.022, 0.020, 0.024, 16), x: 0, y: 0, z: 0.27, rx: Math.PI * 0.5 }
  ]);
  katanaGroup.add(new THREE.Mesh(tsubaGeo, Materials.heroJacketMat));

  const hiltParts: GeometryPart[] = [
    { geo: new THREE.CylinderGeometry(0.017, 0.015, 0.26, 20), x: 0, y: 0, z: 0.13, rx: Math.PI * 0.5 }
  ];
  for (let w = 0; w < 9; w++) {
    hiltParts.push({ geo: new THREE.TorusGeometry(0.017, 0.0045, 8, 16), x: 0, y: 0, z: 0.025 + w * 0.026 });
  }
  katanaGroup.add(new THREE.Mesh(mergeGeometryParts(hiltParts), Materials.tsukaWrap));
  rightArm.add(katanaGroup);
  torso.add(rightArm);

  // 4. Left Arm (-X): Rolled Bicep + Segmented Red Armor Carapace + Chrome Endoskeleton & Fingers
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.30, 0.42, 0);
  const lSleeveGeo = mergeGeometryParts([
    { geo: new THREE.CapsuleGeometry(0.072, 0.14, 8, 20), x: 0, y: -0.11, z: 0 },
    { geo: new THREE.TorusGeometry(0.076, 0.020, 12, 24), x: 0, y: -0.21, z: 0, rx: Math.PI * 0.5 }
  ]);
  leftArm.add(new THREE.Mesh(lSleeveGeo, Materials.heroJacketMat));

  const lRedFrameGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.044, 0.095, 1.15, 0.055, 0.010, 3), x: -0.024, y: -0.34, z: 0.0, ry: Math.PI * 0.5 },
    { geo: makeBevelPlate(0.044, 0.050, 0.85, 0.068, 0.009, 3), x: -0.015, y: -0.48, z: -0.01, ry: Math.PI * 0.5 },
    { geo: new THREE.SphereGeometry(0.048, 16, 12), x: -0.022, y: -0.24, z: 0 }
  ]);
  leftArm.add(new THREE.Mesh(lRedFrameGeo, Materials.enforcerRedArmor));

  const lChromeParts: GeometryPart[] = [
    // Multi-axis elbow rotary joint & forearm skeleton core
    { geo: new THREE.CylinderGeometry(0.044, 0.044, 0.078, 22), x: 0, y: -0.23, z: 0, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.034, 0.028, 0.22, 20), x: 0.006, y: -0.35, z: 0 },
    // Dual hydraulic actuator pistons & wrist gimbal ring
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.23, 14), x: -0.026, y: -0.34, z: -0.032 },
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.23, 14), x: 0.026, y: -0.34, z: 0.032 },
    { geo: new THREE.TorusGeometry(0.036, 0.009, 10, 20), x: 0, y: -0.45, z: -0.005, rx: Math.PI * 0.5 }
  ];
  // 5 Articulated chrome bionic fingers (proximal + distal phalanges)
  for (let f = 0; f < 5; f++) {
    const fz = 0.022 - f * 0.016;
    const isThumb = f === 0;
    const fx = isThumb ? 0.032 : -0.012;
    const fy = isThumb ? -0.505 : -0.535;
    lChromeParts.push(
      { geo: new THREE.SphereGeometry(0.011, 10, 8), x: fx, y: fy + 0.018, z: fz },
      { geo: new THREE.CapsuleGeometry(0.009, 0.034, 6, 10), x: fx, y: fy - 0.008, z: fz, rz: isThumb ? -0.35 : -0.14 },
      { geo: new THREE.ConeGeometry(0.008, 0.032, 10), x: fx + 0.008, y: fy - 0.036, z: fz, rx: Math.PI }
    );
  }
  leftArm.add(new THREE.Mesh(mergeGeometryParts(lChromeParts), Materials.heroChromeMat));
  torso.add(leftArm);

  // 5. Legs & Parkour Cyber-Boots (Sculpted Lathe Muscular Profile + Knee Shields + Drop-Leg Harness)
  const legLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.78),
    new THREE.Vector2(0.062, -0.76),
    new THREE.Vector2(0.068, -0.62),
    new THREE.Vector2(0.082, -0.52), // Muscular calf bulge
    new THREE.Vector2(0.072, -0.40), // Knee recess
    new THREE.Vector2(0.085, -0.24),
    new THREE.Vector2(0.098, -0.06), // Quad upper thigh
    new THREE.Vector2(0.01, 0.0)
  ];

  const legPantsGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(legLathePts, 24), x: 0, y: 0, z: 0, sz: 1.04 },
    { geo: new THREE.TorusGeometry(0.072, 0.014, 10, 20), x: 0, y: -0.74, z: 0, rx: Math.PI * 0.5 },
    // Sculpted upper cyber boot tongue & calf cuff
    { geo: new THREE.CylinderGeometry(0.076, 0.082, 0.14, 20), x: 0, y: -0.79, z: -0.01 }
  ]);

  const legArmorGeo = mergeGeometryParts([
    // Beveled hexagonal patella knee shield & front shin greave
    { geo: makeDiamondPlate(0.062, 0.072, 0.042, 0.010), x: 0, y: -0.42, z: -0.068 },
    { geo: makeBevelPlate(0.052, 0.135, 0.78, 0.042, 0.008, 3), x: 0, y: -0.58, z: -0.064 },
    // Multi-part parkour boot: armored toe cap, arch sole, heel thruster pad
    { geo: makeBevelPlate(0.072, 0.045, 0.80, 0.14, 0.010, 3), x: 0, y: -0.855, z: -0.055 },
    { geo: makeBevelPlate(0.076, 0.025, 0.94, 0.22, 0.006, 2), x: 0, y: -0.885, z: -0.045 },
    { geo: makeBevelPlate(0.064, 0.052, 0.85, 0.065, 0.008, 2), x: 0, y: -0.85, z: 0.055 }
  ]);

  const thighHarnessGeo = mergeGeometryParts([
    { geo: new THREE.TorusGeometry(0.095, 0.016, 10, 24), x: 0, y: -0.17, z: 0, rx: Math.PI * 0.5, rz: 0.08 },
    { geo: new THREE.TorusGeometry(0.088, 0.015, 10, 24), x: 0, y: -0.27, z: 0, rx: Math.PI * 0.5, rz: -0.06 },
    { geo: makeBevelPlate(0.026, 0.032, 0.9, 0.022, 0.005, 2), x: -0.098, y: -0.22, z: 0, ry: Math.PI * 0.5 }
  ]);

  const heelPistonGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.16, 12), x: 0, y: -0.77, z: 0.08, rx: 0.12 },
    { geo: new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), x: -0.068, y: -0.42, z: -0.015, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), x: 0.068, y: -0.42, z: -0.015, rz: Math.PI * 0.5 }
  ]);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.90, 0);
  leftLeg.add(new THREE.Mesh(legPantsGeo, Materials.heroJacketMat));
  leftLeg.add(new THREE.Mesh(legArmorGeo, Materials.enforcerDarkArmor));
  leftLeg.add(new THREE.Mesh(thighHarnessGeo, Materials.heroHarnessGold));
  leftLeg.add(new THREE.Mesh(heelPistonGeo, Materials.heroChromeMat));
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.90, 0);
  rightLeg.add(new THREE.Mesh(legPantsGeo, Materials.heroJacketMat));
  rightLeg.add(new THREE.Mesh(legArmorGeo, Materials.enforcerDarkArmor));
  rightLeg.add(new THREE.Mesh(thighHarnessGeo, Materials.heroHarnessGold));
  rightLeg.add(new THREE.Mesh(heelPistonGeo, Materials.heroChromeMat));
  root.add(rightLeg);

  return {
    root,
    torso,
    head,
    rightArm,
    leftArm,
    leftLeg,
    rightLeg,
    katanaGroup,
    scarf
  };
}

/**
 * Single merged high-detail hooded Cyber-Ninja Ghost silhouette facing -Z
 * (1 draw call per ghost instead of cylinder+sphere placeholders!).
 */
export function createGhostSilhouetteGeo(): THREE.BufferGeometry {
  const ghostTorsoPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.88),
    new THREE.Vector2(0.175, 0.92),
    new THREE.Vector2(0.165, 1.06),
    new THREE.Vector2(0.225, 1.24),
    new THREE.Vector2(0.245, 1.38),
    new THREE.Vector2(0.175, 1.48),
    new THREE.Vector2(0.01, 1.50)
  ];

  const ghostLegPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.072, 0.04),
    new THREE.Vector2(0.062, 0.22),
    new THREE.Vector2(0.078, 0.42),
    new THREE.Vector2(0.088, 0.68),
    new THREE.Vector2(0.092, 0.90),
    new THREE.Vector2(0.01, 0.92)
  ];

  return mergeGeometryParts([
    // Forward-leaning torso & pauldrons
    { geo: new THREE.LatheGeometry(ghostTorsoPts, 20), x: 0, y: 0, z: 0, rx: 0.14, sz: 0.68 },
    { geo: new THREE.SphereGeometry(0.11, 16, 12), x: -0.23, y: 1.38, z: -0.04, sy: 0.8 },
    { geo: new THREE.SphereGeometry(0.11, 16, 12), x: 0.23, y: 1.38, z: -0.04, sy: 0.8 },
    // Hooded head & peaked cowl
    { geo: new THREE.SphereGeometry(0.165, 20, 16), x: 0, y: 1.60, z: -0.06, sz: 1.12 },
    { geo: new THREE.ConeGeometry(0.135, 0.24, 16), x: 0, y: 1.72, z: 0.05, rx: 0.55 },
    // Flowing rear cloak scarf
    { geo: makeBevelPlate(0.11, 0.30, 0.68, 0.018, 0.005, 2), x: 0, y: 1.26, z: 0.22, rx: 0.42 },
    // Dynamic sprint arms + katana held swept back
    { geo: new THREE.CapsuleGeometry(0.062, 0.36, 6, 14), x: -0.28, y: 1.16, z: 0.04, rx: -0.45, rz: 0.18 },
    { geo: new THREE.CapsuleGeometry(0.062, 0.36, 6, 14), x: 0.28, y: 1.14, z: 0.06, rx: 0.55, rz: -0.18 },
    { geo: buildCurvedBlade(1.05, 0.020, 0.006, 18), x: 0.34, y: 0.95, z: 0.26, rx: -2.4, ry: -0.15 },
    // Dynamic mid-stride sprinting legs
    { geo: new THREE.LatheGeometry(ghostLegPts, 16), x: -0.12, y: 0.0, z: -0.08, rx: 0.28 },
    { geo: new THREE.LatheGeometry(ghostLegPts, 16), x: 0.12, y: 0.04, z: 0.10, rx: -0.32 }
  ]);
}
