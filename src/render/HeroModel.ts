import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Materials } from './Materials';
import { HeroClass } from '../sim/PlayerStates';
import { VerletClothSimulator, solveTwoBoneLegIK, sampleFloorHeightBelow } from './PhysicsVisuals';
import { SpatialGrid } from '../sim/Grid';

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
  color?: [number, number, number];
}

export function normalizeGeoForMerge(geo: THREE.BufferGeometry, keepColor: boolean = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep uniform attributes (position, normal, uv[, color]) so mergeGeometries never mismatches across primitive types
  const attrNames = Object.keys(g.attributes);
  for (let i = 0; i < attrNames.length; i++) {
    const name = attrNames[i];
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(keepColor && name === 'color')) {
      g.deleteAttribute(name);
    }
  }
  return g;
}

export function mergeGeometryParts(parts: GeometryPart[]): THREE.BufferGeometry {
  let hasColors = false;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].color !== undefined) {
      hasColors = true;
      break;
    }
  }

  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = normalizeGeoForMerge(p.geo, hasColors);
    if (hasColors) {
      const col = p.color;
      if (col !== undefined || !g.getAttribute('color')) {
        const count = g.getAttribute('position').count;
        const arr = new Float32Array(count * 3);
        const r = col ? col[0] : 1;
        const gr = col ? col[1] : 1;
        const b = col ? col[2] : 1;
        for (let v = 0; v < count; v++) {
          const i3 = v * 3;
          arr[i3] = r;
          arr[i3 + 1] = gr;
          arr[i3 + 2] = b;
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
      }
    }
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

export interface HeroRig {
  root: THREE.Group;
  torso: THREE.Group;
  upperTorso: THREE.Group;
  head: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  katanaGroup: THREE.Group;
  gunGroup?: THREE.Group;
  scarf: THREE.Mesh;
  scarfCloth: VerletClothSimulator;
}

/**
 * High-poly articulated 3D Ghostrunner Hero character rig:
 * - Pelvis -> Waist/UpperTorso -> Head + Multi-segment Elbows, Knees & Ankles
 * - Lathe-contoured athletic jacket, layered shoulder pauldrons, tech collar & rippled scarf
 * - Crimson inner hood cowling & V-cut lapels (TubeGeometry + ExtrudeGeometry)
 * - Anatomically contoured helmet/cyber-mask with beveled visor optic slits & chin louvers
 * - Articulated cyber-arms (upper bicep + elbow gimbal + forearm/hands + curved katana)
 * - Sculpted muscular legs with independent thigh, knee hinge, shin greave & ankle boot joints
 */
export function createGhostrunnerHero(): HeroRig {
  const root = new THREE.Group();
  // Pelvis root sits at hip height (0.94m)
  const torso = new THREE.Group();
  torso.position.y = 0.94;
  root.add(torso);

  // Pelvis core, tactical utility belt & hip pouches (stay anchored to pelvis during waist twist)
  const pelvisGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.148, 0.160, 0.14, 24), x: 0, y: 0.01, z: 0, sz: 0.74 },
    { geo: new THREE.TorusGeometry(0.175, 0.032, 12, 28), x: 0, y: 0.0, z: 0, rx: Math.PI * 0.5, sz: 0.72 },
    { geo: makeBevelPlate(0.048, 0.052, 0.9, 0.042, 0.008, 2), x: -0.175, y: 0.0, z: -0.04, ry: Math.PI * 0.35 },
    { geo: makeBevelPlate(0.048, 0.052, 0.9, 0.042, 0.008, 2), x: 0.175, y: 0.0, z: -0.04, ry: -Math.PI * 0.35 }
  ]);
  torso.add(new THREE.Mesh(pelvisGeo, Materials.enforcerDarkArmor));

  const beltBuckleGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.055, 0.034, 0.9, 0.025, 0.007, 3), x: 0, y: 0.0, z: -0.138 }
  ]);
  torso.add(new THREE.Mesh(beltBuckleGeo, Materials.heroHarnessGold));

  // Articulated Upper Torso / Waist Twist Pivot (+0.06m above pelvis)
  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.06;
  torso.add(upperTorso);

  const torsoLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.04),
    new THREE.Vector2(0.175, 0.0),
    new THREE.Vector2(0.185, 0.10),
    new THREE.Vector2(0.220, 0.20),
    new THREE.Vector2(0.246, 0.31),
    new THREE.Vector2(0.252, 0.39),
    new THREE.Vector2(0.205, 0.46),
    new THREE.Vector2(0.145, 0.49),
    new THREE.Vector2(0.01, 0.49)
  ];

  const torsoJacketGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(torsoLathePts, 28), x: 0, y: 0.0, z: 0.01, sz: 0.66 },
    { geo: makeBevelPlate(0.088, 0.22, 1.15, 0.055, 0.012, 3), x: -0.145, y: 0.20, z: -0.105, ry: 0.22 },
    { geo: makeBevelPlate(0.088, 0.22, 1.15, 0.055, 0.012, 3), x: 0.145, y: 0.20, z: -0.105, ry: -0.22 },
    { geo: makeBevelPlate(0.105, 0.085, 0.88, 0.05, 0.010, 3), x: -0.16, y: -0.03, z: 0.08, rx: 0.14, ry: -0.24 },
    { geo: makeBevelPlate(0.105, 0.085, 0.88, 0.05, 0.010, 3), x: 0.16, y: -0.03, z: 0.08, rx: 0.14, ry: 0.24 },
    { geo: new THREE.SphereGeometry(0.125, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), x: -0.24, y: 0.38, z: 0, rz: 0.48, sy: 0.85 },
    { geo: new THREE.SphereGeometry(0.125, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), x: 0.24, y: 0.38, z: 0, rz: -0.48, sy: 0.85 },
    { geo: makeBevelPlate(0.105, 0.095, 0.75, 0.06, 0.012, 3), x: -0.245, y: 0.41, z: -0.01, ry: Math.PI * 0.5, rx: 0.28 },
    { geo: makeBevelPlate(0.105, 0.095, 0.75, 0.06, 0.012, 3), x: 0.245, y: 0.41, z: -0.01, ry: -Math.PI * 0.5, rx: 0.28 },
    { geo: new THREE.TorusGeometry(0.142, 0.030, 12, 26, Math.PI * 1.45), x: 0, y: 0.48, z: 0.01, rx: Math.PI * 0.48, rz: -Math.PI * 0.22 },
    { geo: makeBevelPlate(0.14, 0.12, 0.78, 0.075, 0.012, 3), x: 0, y: 0.35, z: 0.135, rx: -0.15 }
  ]);
  upperTorso.add(new THREE.Mesh(torsoJacketGeo, Materials.heroJacketMat));

  // Upper Undersuit Core & 6-Pack Segmented Abs
  const absParts: GeometryPart[] = [
    { geo: new THREE.CylinderGeometry(0.145, 0.146, 0.42, 24), x: 0, y: 0.21, z: -0.01, sz: 0.72 }
  ];
  for (let row = 0; row < 3; row++) {
    const py = 0.03 + row * 0.075;
    absParts.push({ geo: makeBevelPlate(0.044, 0.025, 0.92, 0.028, 0.006, 2), x: -0.052, y: py, z: -0.105 });
    absParts.push({ geo: makeBevelPlate(0.044, 0.025, 0.92, 0.028, 0.006, 2), x: 0.052, y: py, z: -0.105 });
  }
  upperTorso.add(new THREE.Mesh(mergeGeometryParts(absParts), Materials.enforcerDarkArmor));

  const torsoRedLiningGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.03, 0.16, -0.132], [-0.11, 0.32, -0.148], [-0.14, 0.48, -0.06]], 0.026, 20, 10) },
    { geo: makeCurvedTube([[0.03, 0.16, -0.132], [0.11, 0.32, -0.148], [0.14, 0.48, -0.06]], 0.026, 20, 10) },
    { geo: new THREE.TorusGeometry(0.118, 0.022, 12, 24, Math.PI * 1.35), x: 0, y: 0.485, z: 0.005, rx: Math.PI * 0.5, rz: -Math.PI * 0.18 }
  ]);
  upperTorso.add(new THREE.Mesh(torsoRedLiningGeo, Materials.hoodCrimsonLining));

  const torsoGoldHarnessGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.18, 0.42, -0.09], [-0.07, 0.24, -0.138], [0.06, 0.08, -0.132], [0.16, -0.04, -0.10]], 0.017, 22, 10) },
    { geo: makeCurvedTube([[0.18, 0.42, -0.09], [0.07, 0.24, -0.138], [-0.06, 0.08, -0.132], [-0.16, -0.04, -0.10]], 0.017, 22, 10) },
    { geo: makeCurvedTube([[-0.16, 0.42, 0.08], [-0.08, 0.24, 0.145], [0.08, 0.06, 0.14]], 0.016, 18, 10) },
    { geo: makeCurvedTube([[0.16, 0.42, 0.08], [0.08, 0.24, 0.145], [-0.08, 0.06, 0.14]], 0.016, 18, 10) },
    { geo: new THREE.TorusGeometry(0.036, 0.010, 10, 20), x: 0, y: 0.19, z: -0.142 }
  ]);
  upperTorso.add(new THREE.Mesh(torsoGoldHarnessGeo, Materials.heroHarnessGold));

  const torsoInsigniaGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.032, 0.012, 1.0, 0.01, 0.003, 2), x: 0.165, y: 0.30, z: -0.175 },
    { geo: makeBevelPlate(0.022, 0.010, 1.0, 0.01, 0.003, 2), x: 0.165, y: 0.26, z: -0.175 },
    { geo: makeBevelPlate(0.015, 0.038, 1.0, 0.01, 0.003, 2), x: -0.172, y: 0.29, z: -0.175 }
  ]);
  upperTorso.add(new THREE.Mesh(torsoInsigniaGeo, Materials.heroWhiteInsignia));

  const spineParts: GeometryPart[] = [];
  for (let v = 0; v < 7; v++) {
    const vy = 0.01 + v * 0.062;
    const vw = 0.024 + (v > 3 ? (v - 3) * 0.004 : 0);
    spineParts.push({ geo: makeDiamondPlate(vw, 0.022, 0.026, 0.005), x: 0, y: vy, z: 0.148 });
  }
  upperTorso.add(new THREE.Mesh(mergeGeometryParts(spineParts), Materials.playerBoltMat));

  const scarfCloth = new VerletClothSimulator({
    cols: 8,
    rows: 14,
    topWidth: 0.25,
    bottomWidth: 0.19,
    length: 0.66,
    taperNotch: 0.08,
    backCurveZ: 0.18,
    minBackZ: 0.025
  });
  const scarf = new THREE.Mesh(scarfCloth.geometry, Materials.heroScarfMat);
  scarf.position.set(-0.04, 0.42, 0.165);
  scarf.rotation.x = 0.22;
  upperTorso.add(scarf);

  // 2. Head: Sculpted Faceted Cyber-Helmet + Glowing Gold Slit Visor + Draped Crimson-Lined Hood
  const head = new THREE.Group();
  head.position.set(0, 0.58, -0.02);
  upperTorso.add(head);

  const maskGeo = mergeGeometryParts([
    { geo: new THREE.SphereGeometry(0.132, 28, 22), x: 0, y: 0.025, z: -0.015, sx: 0.86, sy: 1.08, sz: 0.98 },
    { geo: makeDiamondPlate(0.095, 0.105, 0.085, 0.014), x: 0, y: -0.01, z: -0.092, rx: 0.12 },
    { geo: makeBevelPlate(0.048, 0.045, 0.72, 0.07, 0.010, 3), x: 0, y: -0.095, z: -0.092, rx: 0.22 },
    { geo: makeBevelPlate(0.016, 0.065, 0.65, 0.035, 0.006, 2), x: 0, y: 0.015, z: -0.140 },
    { geo: new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20), x: -0.125, y: 0.0, z: -0.02, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20), x: 0.125, y: 0.0, z: -0.02, rz: Math.PI * 0.5 },
    { geo: makeBevelPlate(0.038, 0.007, 0.9, 0.016, 0.002, 2), x: 0, y: -0.072, z: -0.140 },
    { geo: makeBevelPlate(0.032, 0.007, 0.9, 0.016, 0.002, 2), x: 0, y: -0.092, z: -0.136 }
  ]);
  head.add(new THREE.Mesh(maskGeo, Materials.enforcerDarkArmor));

  const visorGeo = mergeGeometryParts([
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
    { geo: new THREE.LatheGeometry(hoodLathePts, 28), x: 0, y: -0.12, z: 0.035, sz: 1.12, rx: -0.22 },
    { geo: new THREE.ConeGeometry(0.138, 0.26, 20), x: 0, y: 0.195, z: 0.105, rx: 0.56 },
    { geo: makeCurvedTube([[-0.168, -0.10, -0.05], [-0.175, 0.05, -0.075], [-0.08, 0.175, -0.082], [0.0, 0.192, -0.085], [0.08, 0.175, -0.082], [0.175, 0.05, -0.075], [0.168, -0.10, -0.05]], 0.032, 28, 12) }
  ]);
  head.add(new THREE.Mesh(outerHoodGeo, Materials.heroJacketMat));

  const innerHoodGeo = mergeGeometryParts([
    { geo: makeCurvedTube([[-0.148, -0.11, -0.035], [-0.154, 0.04, -0.052], [-0.07, 0.155, -0.062], [0.0, 0.170, -0.065], [0.07, 0.155, -0.062], [0.154, 0.04, -0.052], [0.148, -0.11, -0.035]], 0.025, 24, 10) }
  ]);
  head.add(new THREE.Mesh(innerHoodGeo, Materials.hoodCrimsonLining));

  // 3. Right Arm (+X): Muscular Shoulder/Bicep -> True Elbow Hinge -> Forearm/Gauntlet -> Katana
  const rightArm = new THREE.Group();
  rightArm.position.set(0.30, 0.36, 0);
  const rUpperGeo = mergeGeometryParts([
    { geo: new THREE.CapsuleGeometry(0.068, 0.15, 8, 20), x: 0, y: -0.13, z: 0 },
    { geo: new THREE.SphereGeometry(0.056, 16, 12), x: 0, y: -0.24, z: 0 }
  ]);
  rightArm.add(new THREE.Mesh(rUpperGeo, Materials.heroJacketMat));

  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.24, 0);
  rightArm.add(rightElbow);

  const rForeSleeveGeo = mergeGeometryParts([
    { geo: new THREE.TorusGeometry(0.066, 0.015, 10, 20), x: 0, y: -0.01, z: 0, rx: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.064, 0.046, 0.24, 20), x: 0, y: -0.13, z: -0.015 }
  ]);
  rightElbow.add(new THREE.Mesh(rForeSleeveGeo, Materials.heroJacketMat));

  const rGauntletParts: GeometryPart[] = [
    { geo: makeBevelPlate(0.054, 0.072, 0.85, 0.085, 0.010, 3), x: 0, y: -0.18, z: -0.035 },
    { geo: makeBevelPlate(0.042, 0.045, 0.90, 0.075, 0.008, 3), x: 0.012, y: -0.25, z: -0.045 }
  ];
  for (let f = 0; f < 4; f++) {
    const fz = -0.015 - f * 0.018;
    rGauntletParts.push({ geo: new THREE.CapsuleGeometry(0.011, 0.035, 6, 12), x: -0.018, y: -0.275, z: fz, rz: 0.45 });
  }
  rightElbow.add(new THREE.Mesh(mergeGeometryParts(rGauntletParts), Materials.enforcerDarkArmor));

  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(0.02, -0.26, -0.06);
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
  rightElbow.add(katanaGroup);
  upperTorso.add(rightArm);

  // 4. Left Arm (-X): Rolled Bicep -> True Elbow Hinge -> Segmented Red Armor & Chrome Prosthetic Hand
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.30, 0.36, 0);
  const lSleeveGeo = mergeGeometryParts([
    { geo: new THREE.CapsuleGeometry(0.072, 0.14, 8, 20), x: 0, y: -0.11, z: 0 },
    { geo: new THREE.TorusGeometry(0.076, 0.020, 12, 24), x: 0, y: -0.21, z: 0, rx: Math.PI * 0.5 }
  ]);
  leftArm.add(new THREE.Mesh(lSleeveGeo, Materials.heroJacketMat));

  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.23, 0);
  leftArm.add(leftElbow);

  const lRedFrameGeo = mergeGeometryParts([
    { geo: new THREE.SphereGeometry(0.048, 16, 12), x: -0.022, y: -0.01, z: 0 },
    { geo: makeBevelPlate(0.044, 0.095, 1.15, 0.055, 0.010, 3), x: -0.024, y: -0.11, z: 0.0, ry: Math.PI * 0.5 },
    { geo: makeBevelPlate(0.044, 0.050, 0.85, 0.068, 0.009, 3), x: -0.015, y: -0.25, z: -0.01, ry: Math.PI * 0.5 }
  ]);
  leftElbow.add(new THREE.Mesh(lRedFrameGeo, Materials.enforcerRedArmor));

  const lChromeParts: GeometryPart[] = [
    { geo: new THREE.CylinderGeometry(0.044, 0.044, 0.078, 22), x: 0, y: 0, z: 0, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.034, 0.028, 0.22, 20), x: 0.006, y: -0.12, z: 0 },
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.23, 14), x: -0.026, y: -0.11, z: -0.032 },
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.23, 14), x: 0.026, y: -0.11, z: 0.032 },
    { geo: new THREE.TorusGeometry(0.036, 0.009, 10, 20), x: 0, y: -0.22, z: -0.005, rx: Math.PI * 0.5 }
  ];
  for (let f = 0; f < 5; f++) {
    const fz = 0.022 - f * 0.016;
    const isThumb = f === 0;
    const fx = isThumb ? 0.032 : -0.012;
    const fy = isThumb ? -0.275 : -0.305;
    lChromeParts.push(
      { geo: new THREE.SphereGeometry(0.011, 10, 8), x: fx, y: fy + 0.018, z: fz },
      { geo: new THREE.CapsuleGeometry(0.009, 0.034, 6, 10), x: fx, y: fy - 0.008, z: fz, rz: isThumb ? -0.35 : -0.14 },
      { geo: new THREE.ConeGeometry(0.008, 0.032, 10), x: fx + 0.008, y: fy - 0.036, z: fz, rx: Math.PI }
    );
  }
  leftElbow.add(new THREE.Mesh(mergeGeometryParts(lChromeParts), Materials.heroChromeMat));
  upperTorso.add(leftArm);

  // 5. Legs & Parkour Cyber-Boots (Thigh -> Knee Hinge -> Shin -> Ankle Hinge -> Boot)
  const thighLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.45),
    new THREE.Vector2(0.070, -0.42),
    new THREE.Vector2(0.085, -0.24),
    new THREE.Vector2(0.098, -0.06),
    new THREE.Vector2(0.01, 0.0)
  ];
  const thighPantsGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(thighLathePts, 24), x: 0, y: 0, z: 0, sz: 1.04 },
    { geo: new THREE.SphereGeometry(0.072, 18, 12), x: 0, y: -0.42, z: 0 }
  ]);
  const thighHarnessGeo = mergeGeometryParts([
    { geo: new THREE.TorusGeometry(0.095, 0.016, 10, 24), x: 0, y: -0.17, z: 0, rx: Math.PI * 0.5, rz: 0.08 },
    { geo: new THREE.TorusGeometry(0.088, 0.015, 10, 24), x: 0, y: -0.27, z: 0, rx: Math.PI * 0.5, rz: -0.06 },
    { geo: makeBevelPlate(0.026, 0.032, 0.9, 0.022, 0.005, 2), x: -0.098, y: -0.22, z: 0, ry: Math.PI * 0.5 }
  ]);

  const shinLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.39),
    new THREE.Vector2(0.064, -0.36),
    new THREE.Vector2(0.070, -0.22),
    new THREE.Vector2(0.082, -0.11),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.01, 0.02)
  ];
  const shinPantsGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(shinLathePts, 22), x: 0, y: 0, z: 0, sz: 1.04 },
    { geo: new THREE.TorusGeometry(0.072, 0.014, 10, 20), x: 0, y: -0.34, z: 0, rx: Math.PI * 0.5 },
    { geo: new THREE.SphereGeometry(0.056, 14, 10), x: 0, y: -0.41, z: 0 }
  ]);
  const shinArmorGeo = mergeGeometryParts([
    { geo: makeDiamondPlate(0.062, 0.072, 0.042, 0.010), x: 0, y: 0.01, z: -0.068 },
    { geo: makeBevelPlate(0.052, 0.135, 0.78, 0.042, 0.008, 3), x: 0, y: -0.17, z: -0.064 }
  ]);
  const shinChromeGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.16, 12), x: 0, y: -0.35, z: 0.08, rx: 0.12 },
    { geo: new THREE.CylinderGeometry(0.024, 0.024, 0.032, 14), x: -0.068, y: 0, z: -0.015, rz: Math.PI * 0.5 },
    { geo: new THREE.CylinderGeometry(0.024, 0.024, 0.032, 14), x: 0.068, y: 0, z: -0.015, rz: Math.PI * 0.5 }
  ]);

  const bootArmorGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.074, 0.080, 0.11, 20), x: 0, y: 0.03, z: -0.01 },
    { geo: makeBevelPlate(0.072, 0.045, 0.80, 0.14, 0.010, 3), x: 0, y: -0.015, z: -0.055 },
    { geo: makeBevelPlate(0.076, 0.025, 0.94, 0.22, 0.006, 2), x: 0, y: -0.045, z: -0.045 },
    { geo: makeBevelPlate(0.064, 0.052, 0.85, 0.065, 0.008, 2), x: 0, y: -0.01, z: 0.055 }
  ]);

  const buildArticulatedLeg = (hipX: number) => {
    const leg = new THREE.Group();
    leg.position.set(hipX, 0.90, 0);
    leg.add(new THREE.Mesh(thighPantsGeo, Materials.heroJacketMat));
    leg.add(new THREE.Mesh(thighHarnessGeo, Materials.heroHarnessGold));

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    knee.add(new THREE.Mesh(shinPantsGeo, Materials.heroJacketMat));
    knee.add(new THREE.Mesh(shinArmorGeo, Materials.enforcerDarkArmor));
    knee.add(new THREE.Mesh(shinChromeGeo, Materials.heroChromeMat));

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.42, 0);
    ankle.add(new THREE.Mesh(bootArmorGeo, Materials.enforcerDarkArmor));
    knee.add(ankle);

    leg.add(knee);
    root.add(leg);
    return { leg, knee, ankle };
  };

  const leftBuilt = buildArticulatedLeg(-0.13);
  const rightBuilt = buildArticulatedLeg(0.13);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    root,
    torso,
    upperTorso,
    head,
    rightArm,
    rightElbow,
    leftArm,
    leftElbow,
    leftLeg: leftBuilt.leg,
    leftKnee: leftBuilt.knee,
    leftAnkle: leftBuilt.ankle,
    rightLeg: rightBuilt.leg,
    rightKnee: rightBuilt.knee,
    rightAnkle: rightBuilt.ankle,
    katanaGroup,
    scarf,
    scarfCloth
  };
}

/**
 * High-poly articulated 3D Tactical Rail-Gunner Hero rig:
 * - Same real-human multi-jointed pelvis -> waist -> head + elbows + knees + ankles silhouette
 * - Ballistic plated breastplate, ammo mag-pouches, dual-optic rangefinder helmet & asymmetric cape
 * - High-detail two-hand Rail Carbine with cyan coil rails & muzzle compensator
 */
export function createGunnerHero(): HeroRig {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.94;
  root.add(torso);

  const pelvisGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.155, 0.165, 0.15, 22), x: 0, y: 0.01, z: 0, sz: 0.78 },
    { geo: new THREE.TorusGeometry(0.18, 0.032, 12, 24), x: 0, y: 0.0, z: 0, rx: Math.PI * 0.5, sz: 0.74 },
    { geo: makeBevelPlate(0.056, 0.072, 0.92, 0.048, 0.008, 2), x: -0.185, y: -0.01, z: -0.03, ry: Math.PI * 0.38 },
    { geo: makeBevelPlate(0.056, 0.072, 0.92, 0.048, 0.008, 2), x: 0.185, y: -0.01, z: -0.03, ry: -Math.PI * 0.38 }
  ]);
  torso.add(new THREE.Mesh(pelvisGeo, Materials.enforcerDarkArmor));

  const magBeltGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.045, 0.058, 0.9, 0.035, 0.006, 2), x: -0.10, y: 0.03, z: -0.135 },
    { geo: makeBevelPlate(0.045, 0.058, 0.9, 0.035, 0.006, 2), x: 0.10, y: 0.03, z: -0.135 },
    { geo: makeBevelPlate(0.055, 0.048, 0.9, 0.042, 0.006, 2), x: 0.0, y: 0.03, z: 0.135 }
  ]);
  torso.add(new THREE.Mesh(magBeltGeo, Materials.heroHarnessGold));

  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.08;
  torso.add(upperTorso);

  const jacketPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.03),
    new THREE.Vector2(0.165, 0.03),
    new THREE.Vector2(0.195, 0.16),
    new THREE.Vector2(0.245, 0.30),
    new THREE.Vector2(0.268, 0.41),
    new THREE.Vector2(0.220, 0.49),
    new THREE.Vector2(0.130, 0.52),
    new THREE.Vector2(0.01, 0.50)
  ];
  const chestVestGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(jacketPts, 28), x: 0, y: 0, z: 0, sz: 0.72 },
    { geo: makeBevelPlate(0.155, 0.195, 0.85, 0.068, 0.010, 3), x: 0, y: 0.29, z: -0.145 },
    { geo: makeBevelPlate(0.145, 0.175, 0.85, 0.062, 0.010, 3), x: 0, y: 0.28, z: 0.145 },
    { geo: makeBevelPlate(0.088, 0.070, 0.85, 0.095, 0.008, 2), x: -0.26, y: 0.40, z: 0, rz: 0.24 },
    { geo: makeBevelPlate(0.088, 0.070, 0.85, 0.095, 0.008, 2), x: 0.26, y: 0.40, z: 0, rz: -0.24 }
  ]);
  upperTorso.add(new THREE.Mesh(chestVestGeo, Materials.heroJacketMat));

  const torsoAmmoRigGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.042, 0.056, 0.9, 0.032, 0.006, 2), x: -0.09, y: 0.25, z: -0.18 },
    { geo: makeBevelPlate(0.042, 0.056, 0.9, 0.032, 0.006, 2), x: 0.09, y: 0.25, z: -0.18 },
    { geo: new THREE.CylinderGeometry(0.036, 0.040, 0.24, 16), x: -0.09, y: 0.30, z: 0.19 },
    { geo: new THREE.CylinderGeometry(0.036, 0.040, 0.24, 16), x: 0.09, y: 0.30, z: 0.19 }
  ]);
  upperTorso.add(new THREE.Mesh(torsoAmmoRigGeo, Materials.ammoPickupAmber));

  // Tactical Shoulder Mantle (Verlet simulated for authentic running flutter)
  const scarfCloth = new VerletClothSimulator({
    cols: 7,
    rows: 12,
    topWidth: 0.24,
    bottomWidth: 0.28,
    length: 0.68,
    taperNotch: 0.06,
    backCurveZ: 0.16,
    minBackZ: 0.025
  });
  const scarf = new THREE.Mesh(scarfCloth.geometry, Materials.heroScarfMat);
  scarf.position.set(0.0, 0.46, 0.14);
  upperTorso.add(scarf);

  // Articulated Head + Dual-Optic Rangefinder Helmet
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  const helmetGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.072, 0.086, 0.11, 20), x: 0, y: -0.04, z: 0 },
    { geo: new THREE.SphereGeometry(0.142, 24, 18), x: 0, y: 0.10, z: -0.01, sy: 1.08, sz: 1.16 },
    { geo: makeBevelPlate(0.112, 0.088, 0.88, 0.098, 0.012, 3), x: 0, y: 0.045, z: -0.095 },
    { geo: makeBevelPlate(0.034, 0.055, 0.9, 0.145, 0.008, 2), x: 0, y: 0.22, z: -0.02 }
  ]);
  head.add(new THREE.Mesh(helmetGeo, Materials.enforcerDarkArmor));

  const visorGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.102, 0.032, 0.9, 0.042, 0.005, 2), x: 0, y: 0.115, z: -0.142 },
    { geo: new THREE.CylinderGeometry(0.026, 0.026, 0.048, 16), x: -0.068, y: 0.12, z: -0.155, rx: Math.PI * 0.5 }
  ]);
  head.add(new THREE.Mesh(visorGeo, Materials.ammoPickupAmber));
  upperTorso.add(head);

  // Arms
  const armUpperGeo = mergeGeometryParts([
    { geo: new THREE.CapsuleGeometry(0.066, 0.15, 8, 18), x: 0, y: -0.13, z: 0 },
    { geo: new THREE.SphereGeometry(0.055, 14, 10), x: 0, y: -0.24, z: 0 }
  ]);
  const armForeGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.058, 0.044, 0.24, 18), x: 0, y: -0.13, z: -0.015 },
    { geo: makeBevelPlate(0.048, 0.072, 0.88, 0.078, 0.008, 2), x: 0, y: -0.18, z: -0.032 }
  ]);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.30, 0.36, 0);
  rightArm.add(new THREE.Mesh(armUpperGeo, Materials.heroJacketMat));
  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.24, 0);
  rightElbow.add(new THREE.Mesh(armForeGeo, Materials.enforcerDarkArmor));
  rightArm.add(rightElbow);
  upperTorso.add(rightArm);

  // High-detail Two-Hand Rail-Carbine attached to right forearm
  const gunGroup = new THREE.Group();
  gunGroup.position.set(-0.04, -0.24, -0.16);
  const gunBodyGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.046, 0.062, 0.92, 0.36, 0.008, 3), x: 0, y: 0, z: -0.10 },
    { geo: makeBevelPlate(0.028, 0.095, 0.9, 0.068, 0.005, 2), x: 0, y: -0.11, z: -0.12, rx: 0.22 },
    { geo: new THREE.CylinderGeometry(0.022, 0.025, 0.56, 18), x: 0, y: 0.015, z: -0.44, rx: Math.PI * 0.5 },
    { geo: makeBevelPlate(0.030, 0.042, 0.88, 0.14, 0.006, 2), x: 0, y: 0.075, z: -0.10 }
  ]);
  gunGroup.add(new THREE.Mesh(gunBodyGeo, Materials.heroChromeMat));
  const gunCoilsGeo = mergeGeometryParts([
    { geo: makeBevelPlate(0.036, 0.016, 0.9, 0.34, 0.003, 2), x: 0, y: 0.036, z: -0.34 },
    { geo: makeBevelPlate(0.018, 0.055, 0.9, 0.055, 0.004, 2), x: 0, y: -0.09, z: -0.12, rx: 0.22 }
  ]);
  gunGroup.add(new THREE.Mesh(gunCoilsGeo, Materials.playerBoltMat));
  rightElbow.add(gunGroup);

  const katanaGroup = new THREE.Group();
  katanaGroup.visible = false;
  rightElbow.add(katanaGroup);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.30, 0.36, 0);
  leftArm.add(new THREE.Mesh(armUpperGeo, Materials.heroJacketMat));
  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.24, 0);
  leftElbow.add(new THREE.Mesh(armForeGeo, Materials.enforcerDarkArmor));
  leftArm.add(leftElbow);
  upperTorso.add(leftArm);

  // Articulated Legs & Boots (thigh -> knee -> shin -> ankle boot)
  const gThighPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.42),
    new THREE.Vector2(0.082, -0.39),
    new THREE.Vector2(0.098, -0.20),
    new THREE.Vector2(0.105, -0.04),
    new THREE.Vector2(0.01, 0.0)
  ];
  const gShinPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.43),
    new THREE.Vector2(0.072, -0.40),
    new THREE.Vector2(0.068, -0.22),
    new THREE.Vector2(0.084, -0.08),
    new THREE.Vector2(0.072, 0.01),
    new THREE.Vector2(0.01, 0.02)
  ];
  const gThighGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(gThighPts, 20), x: 0, y: 0, z: 0 },
    { geo: makeBevelPlate(0.048, 0.115, 0.88, 0.072, 0.008, 2), x: 0, y: -0.20, z: -0.055 }
  ]);
  const gShinGeo = mergeGeometryParts([
    { geo: new THREE.LatheGeometry(gShinPts, 20), x: 0, y: 0, z: 0 },
    { geo: new THREE.SphereGeometry(0.068, 16, 12), x: 0, y: -0.01, z: -0.025 }
  ]);
  const gBootGeo = mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.074, 0.082, 0.11, 18), x: 0, y: 0.03, z: -0.01 },
    { geo: makeBevelPlate(0.072, 0.046, 0.85, 0.15, 0.010, 3), x: 0, y: -0.015, z: -0.055 },
    { geo: makeBevelPlate(0.078, 0.024, 0.94, 0.22, 0.006, 2), x: 0, y: -0.045, z: -0.045 }
  ]);

  const buildGunnerLeg = (hipX: number) => {
    const leg = new THREE.Group();
    leg.position.set(hipX, 0.90, 0);
    leg.add(new THREE.Mesh(gThighGeo, Materials.heroJacketMat));
    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    knee.add(new THREE.Mesh(gShinGeo, Materials.enforcerDarkArmor));
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.42, 0);
    ankle.add(new THREE.Mesh(gBootGeo, Materials.heroChromeMat));
    knee.add(ankle);
    leg.add(knee);
    root.add(leg);
    return { leg, knee, ankle };
  };

  const lLeg = buildGunnerLeg(-0.13);
  const rLeg = buildGunnerLeg(0.13);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    root,
    torso,
    upperTorso,
    head,
    rightArm,
    rightElbow,
    leftArm,
    leftElbow,
    leftLeg: lLeg.leg,
    leftKnee: lLeg.knee,
    leftAnkle: lLeg.ankle,
    rightLeg: rLeg.leg,
    rightKnee: rLeg.knee,
    rightAnkle: rLeg.ankle,
    katanaGroup,
    gunGroup,
    scarf,
    scarfCloth
  };
}

export interface ArticulatedGhostRig {
  root: THREE.Group;
  torso: THREE.Group;
  upperTorso: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  meshes: THREE.Mesh[];
}

export interface SharedGhostPartGeos {
  pelvisGeo: THREE.BufferGeometry;
  chestHeadGeo: THREE.BufferGeometry;
  upperArmGeo: THREE.BufferGeometry;
  forearmLeftGeo: THREE.BufferGeometry;
  forearmKatanaGeo: THREE.BufferGeometry;
  forearmCarbineGeo: THREE.BufferGeometry;
  visorAccentGeo: THREE.BufferGeometry;
  thighGeo: THREE.BufferGeometry;
  shinBootGeo: THREE.BufferGeometry;
}

let cachedGhostGeos: SharedGhostPartGeos | null = null;

export function getSharedGhostPartGeos(): SharedGhostPartGeos {
  if (cachedGhostGeos) return cachedGhostGeos;

  const torsoLathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.175, 0.04),
    new THREE.Vector2(0.220, 0.24),
    new THREE.Vector2(0.245, 0.39),
    new THREE.Vector2(0.175, 0.48),
    new THREE.Vector2(0.01, 0.50)
  ];
  const thighPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.44),
    new THREE.Vector2(0.072, -0.41),
    new THREE.Vector2(0.088, -0.22),
    new THREE.Vector2(0.095, -0.04),
    new THREE.Vector2(0.01, 0.0)
  ];
  const shinPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.48),
    new THREE.Vector2(0.072, -0.44),
    new THREE.Vector2(0.064, -0.24),
    new THREE.Vector2(0.080, -0.10),
    new THREE.Vector2(0.070, 0.01),
    new THREE.Vector2(0.01, 0.02)
  ];

  cachedGhostGeos = {
    pelvisGeo: mergeGeometryParts([
      { geo: new THREE.CylinderGeometry(0.145, 0.155, 0.14, 16), x: 0, y: 0.0, z: 0, sz: 0.72 }
    ]),
    chestHeadGeo: mergeGeometryParts([
      { geo: new THREE.LatheGeometry(torsoLathePts, 18), x: 0, y: 0, z: 0, sz: 0.68 },
      { geo: new THREE.SphereGeometry(0.11, 14, 10), x: -0.23, y: 0.40, z: 0, sy: 0.8 },
      { geo: new THREE.SphereGeometry(0.11, 14, 10), x: 0.23, y: 0.40, z: 0, sy: 0.8 },
      { geo: new THREE.SphereGeometry(0.165, 18, 14), x: 0, y: 0.62, z: -0.02, sz: 1.12 },
      { geo: new THREE.ConeGeometry(0.135, 0.24, 14), x: 0, y: 0.75, z: 0.09, rx: 0.55 },
      { geo: makeBevelPlate(0.11, 0.30, 0.68, 0.018, 0.005, 2), x: 0, y: 0.28, z: 0.20, rx: 0.35 }
    ]),
    upperArmGeo: mergeGeometryParts([
      { geo: new THREE.CapsuleGeometry(0.062, 0.16, 6, 12), x: 0, y: -0.12, z: 0 },
      { geo: new THREE.SphereGeometry(0.052, 10, 8), x: 0, y: -0.23, z: 0 }
    ]),
    forearmLeftGeo: mergeGeometryParts([
      { geo: new THREE.CapsuleGeometry(0.052, 0.18, 6, 12), x: 0, y: -0.13, z: 0 }
    ]),
    forearmKatanaGeo: mergeGeometryParts([
      { geo: new THREE.CapsuleGeometry(0.052, 0.18, 6, 12), x: 0, y: -0.13, z: 0 },
      { geo: buildCurvedBlade(1.08, 0.022, 0.006, 16), x: 0.02, y: -0.25, z: -0.06 }
    ]),
    forearmCarbineGeo: mergeGeometryParts([
      { geo: new THREE.CapsuleGeometry(0.052, 0.18, 6, 12), x: 0, y: -0.13, z: 0 },
      { geo: makeBevelPlate(0.044, 0.060, 0.9, 0.34, 0.006, 2), x: -0.02, y: -0.22, z: -0.22 },
      { geo: new THREE.CylinderGeometry(0.022, 0.024, 0.44, 10), x: -0.02, y: -0.21, z: -0.44, rx: Math.PI * 0.5 }
    ]),
    visorAccentGeo: mergeGeometryParts([
      { geo: makeBevelPlate(0.11, 0.036, 0.9, 0.045, 0.004, 2), x: 0, y: 0.62, z: -0.17 },
      { geo: makeBevelPlate(0.11, 0.032, 0.9, 0.024, 0.004, 2), x: 0, y: 0.30, z: -0.17 }
    ]),
    thighGeo: mergeGeometryParts([
      { geo: new THREE.LatheGeometry(thighPts, 14), x: 0, y: 0, z: 0 },
      { geo: new THREE.SphereGeometry(0.070, 12, 8), x: 0, y: -0.42, z: 0 }
    ]),
    shinBootGeo: mergeGeometryParts([
      { geo: new THREE.LatheGeometry(shinPts, 14), x: 0, y: 0, z: 0 },
      { geo: makeBevelPlate(0.072, 0.036, 0.85, 0.18, 0.008, 2), x: 0, y: -0.45, z: -0.05 }
    ])
  };
  return cachedGhostGeos;
}

export function createArticulatedGhostRig(material: THREE.Material): ArticulatedGhostRig {
  const geos = getSharedGhostPartGeos();
  const meshes: THREE.Mesh[] = [];
  const addM = (geo: THREE.BufferGeometry, parent: THREE.Group) => {
    const m = new THREE.Mesh(geo, material);
    parent.add(m);
    meshes.push(m);
    return m;
  };

  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.92;
  root.add(torso);
  addM(geos.pelvisGeo, torso);

  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.06;
  torso.add(upperTorso);
  addM(geos.chestHeadGeo, upperTorso);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.38, 0);
  addM(geos.upperArmGeo, leftArm);
  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.23, 0);
  addM(geos.forearmLeftGeo, leftElbow);
  leftArm.add(leftElbow);
  upperTorso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.38, 0);
  addM(geos.upperArmGeo, rightArm);
  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.23, 0);
  addM(geos.forearmKatanaGeo, rightElbow);
  rightArm.add(rightElbow);
  upperTorso.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.125, 0.90, 0);
  addM(geos.thighGeo, leftLeg);
  const leftKnee = new THREE.Group();
  leftKnee.position.set(0, -0.42, 0);
  addM(geos.shinBootGeo, leftKnee);
  leftLeg.add(leftKnee);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.125, 0.90, 0);
  addM(geos.thighGeo, rightLeg);
  const rightKnee = new THREE.Group();
  rightKnee.position.set(0, -0.42, 0);
  addM(geos.shinBootGeo, rightKnee);
  rightLeg.add(rightKnee);
  root.add(rightLeg);

  return {
    root, torso, upperTorso,
    leftArm, leftElbow, rightArm, rightElbow,
    leftLeg, leftKnee, rightLeg, rightKnee,
    meshes
  };
}

/**
 * Lightweight articulated remote multiplayer runner (~9 meshes sharing cached geometries).
 * Renders either the Cyber-Katana Blade Assassin or the Tactical Rail-Gunner with custom team trim.
 */
export function createRemoteRunnerRig(heroClass: HeroClass, trimHex: number): ArticulatedGhostRig {
  const geos = getSharedGhostPartGeos();
  const bodyMat = Materials.heroJacketMat;
  const trimMat = new THREE.MeshBasicMaterial({ color: trimHex });
  const meshes: THREE.Mesh[] = [];
  const addM = (geo: THREE.BufferGeometry, parent: THREE.Group, mat: THREE.Material = bodyMat) => {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    meshes.push(m);
    return m;
  };

  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.92;
  root.add(torso);
  addM(geos.pelvisGeo, torso, Materials.enforcerDarkArmor);

  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.06;
  torso.add(upperTorso);
  addM(geos.chestHeadGeo, upperTorso, bodyMat);
  addM(geos.visorAccentGeo, upperTorso, trimMat);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.38, 0);
  addM(geos.upperArmGeo, leftArm, bodyMat);
  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.23, 0);
  addM(geos.forearmLeftGeo, leftElbow, Materials.enforcerDarkArmor);
  leftArm.add(leftElbow);
  upperTorso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.38, 0);
  addM(geos.upperArmGeo, rightArm, bodyMat);
  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.23, 0);
  addM(heroClass === 'gunner' ? geos.forearmCarbineGeo : geos.forearmKatanaGeo, rightElbow, trimMat);
  rightArm.add(rightElbow);
  upperTorso.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.125, 0.90, 0);
  addM(geos.thighGeo, leftLeg, bodyMat);
  const leftKnee = new THREE.Group();
  leftKnee.position.set(0, -0.42, 0);
  addM(geos.shinBootGeo, leftKnee, Materials.enforcerDarkArmor);
  leftLeg.add(leftKnee);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.125, 0.90, 0);
  addM(geos.thighGeo, rightLeg, bodyMat);
  const rightKnee = new THREE.Group();
  rightKnee.position.set(0, -0.42, 0);
  addM(geos.shinBootGeo, rightKnee, Materials.enforcerDarkArmor);
  rightLeg.add(rightKnee);
  root.add(rightLeg);

  return {
    root, torso, upperTorso,
    leftArm, leftElbow, rightArm, rightElbow,
    leftLeg, leftKnee, rightLeg, rightKnee,
    meshes
  };
}

export interface ArticulatedHumanBones {
  torso: THREE.Group;
  upperTorso: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle?: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle?: THREE.Group;
}

/**
 * Shared zero-allocation kinematic solver for realistic human locomotion, jumping, sliding & wall-running.
 * Right-handed conventions facing -Z:
 *  - thigh +rx = forward kick, knee -rx = backward knee flex (<= 0)
 *  - arm +rx = forward swing, elbow +rx = forward elbow bend (>= 0)
 *  - torso -rx = forward lean
 */
export function solveHumanLocomotionPose(
  rig: ArticulatedHumanBones,
  gaitPhase: number,
  speedNorm: number,
  isAirborne: boolean,
  isSliding: boolean,
  velY: number,
  wallSide: 'left' | 'right' | null,
  pelvisBaseY: number = 0.94
): void {
  const s = Math.max(0, Math.min(1.4, speedNorm));

  if (isSliding) {
    rig.torso.position.y = pelvisBaseY - 0.34;
    rig.torso.rotation.set(0.42, -0.25, 0.14);
    rig.upperTorso.rotation.set(0.12, 0.28, -0.08);
    rig.leftLeg.rotation.set(1.22, 0.08, -0.08);
    rig.leftKnee.rotation.x = -0.22;
    rig.rightLeg.rotation.set(0.32, -0.1, 0.12);
    rig.rightKnee.rotation.x = -1.35;
    if (rig.leftAnkle) rig.leftAnkle.rotation.x = -0.45;
    if (rig.rightAnkle) rig.rightAnkle.rotation.x = 0.5;
    rig.leftArm.rotation.set(-0.55, 0, -0.42);
    rig.leftElbow.rotation.x = 0.85;
    rig.rightArm.rotation.set(-0.42, -0.25, 0.32);
    rig.rightElbow.rotation.x = 0.55;
    return;
  }

  if (isAirborne && wallSide === null) {
    const rise = Math.max(-1, Math.min(1, velY * 0.12));
    rig.torso.position.y = pelvisBaseY + 0.04;
    rig.torso.rotation.set(-0.24 - rise * 0.08, 0, 0);
    rig.upperTorso.rotation.set(-0.18, 0.18, 0);
    rig.leftLeg.rotation.set(0.88 + rise * 0.22, 0, -0.04);
    rig.leftKnee.rotation.x = -1.35;
    rig.rightLeg.rotation.set(-0.36 + rise * 0.12, 0, 0.04);
    rig.rightKnee.rotation.x = -0.78;
    if (rig.leftAnkle) rig.leftAnkle.rotation.x = 0.35;
    if (rig.rightAnkle) rig.rightAnkle.rotation.x = -0.25;
    rig.leftArm.rotation.set(0.95, 0.15, -0.35);
    rig.leftElbow.rotation.x = 1.15;
    rig.rightArm.rotation.set(-0.65, -0.22, 0.25);
    rig.rightElbow.rotation.x = 0.85;
    return;
  }

  // Grounded or Wall-Run athletic gait cycle
  const sinP = Math.sin(gaitPhase);
  const cosP = Math.cos(gaitPhase);
  const absDouble = Math.abs(sinP);
  const moveMix = Math.min(1.0, s);

  const strideAmp = 0.88 * s;
  const lThighX = sinP * strideAmp + 0.12 * moveMix;
  const rThighX = -sinP * strideAmp + 0.12 * moveMix;

  // Knee bends most aggressively on swing recovery (cosP > 0 for L, < 0 for R) and cushions heel-strike
  const lSwing = Math.max(0, cosP);
  const rSwing = Math.max(0, -cosP);
  const lPlant = Math.max(0, sinP) * 0.28;
  const rPlant = Math.max(0, -sinP) * 0.28;

  const lKneeX = -(0.10 + (lSwing * 1.18 + lPlant) * moveMix);
  const rKneeX = -(0.10 + (rSwing * 1.18 + rPlant) * moveMix);

  const bobY = (-0.065 + (1.0 - absDouble) * 0.062) * moveMix + Math.sin(gaitPhase * 0.3) * 0.012 * (1 - moveMix);
  const wallTiltZ = wallSide === 'left' ? -0.34 : wallSide === 'right' ? 0.34 : 0;

  rig.torso.position.y = pelvisBaseY + bobY;
  rig.torso.rotation.set(-0.08 - 0.24 * moveMix, -sinP * 0.11 * moveMix, wallTiltZ);
  rig.upperTorso.rotation.set(-0.06 - 0.16 * moveMix, sinP * 0.22 * moveMix, sinP * 0.05 * moveMix);

  rig.leftLeg.rotation.set(lThighX, 0, -0.025);
  rig.leftKnee.rotation.x = lKneeX;
  if (rig.leftAnkle) {
    rig.leftAnkle.rotation.x = -(lThighX + lKneeX) * 0.72 - Math.max(0, -sinP) * 0.38 * moveMix;
  }

  rig.rightLeg.rotation.set(rThighX, 0, 0.025);
  rig.rightKnee.rotation.x = rKneeX;
  if (rig.rightAnkle) {
    rig.rightAnkle.rotation.x = -(rThighX + rKneeX) * 0.72 - Math.max(0, sinP) * 0.38 * moveMix;
  }

  // Opposite arm pump with crisp athletic elbow bend + trailing katana stance
  const lArmX = (-sinP * 0.95 * moveMix) + 0.18;
  const rArmX = (sinP * 0.48 * moveMix) - 0.24 * moveMix + 0.12;
  rig.leftArm.rotation.set(lArmX, -0.08, -0.16);
  rig.leftElbow.rotation.x = 0.52 + (0.68 + Math.max(0, -sinP) * 0.45) * moveMix;

  rig.rightArm.rotation.set(rArmX, -0.18, 0.18);
  rig.rightElbow.rotation.x = 0.48 + (0.55 + Math.max(0, sinP) * 0.35) * moveMix;
}

const SCRATCH_IK_L = { hipX: 0, kneeX: 0, ankleX: 0 };
const SCRATCH_IK_R = { hipX: 0, kneeX: 0, ankleX: 0 };

/**
 * Zero-allocation Two-Bone Analytical Foot-Plant IK adjusting pelvis drop and knee flex
 * when a character stands or walks across stepped slabs, ramps, or uneven ledges.
 */
export function applyHumanoidFootPlantIK(
  rig: ArticulatedHumanBones,
  worldX: number,
  worldY: number,
  worldZ: number,
  yaw: number,
  grid: SpatialGrid,
  basePelvisY: number = 0.92,
  blendWeight: number = 1.0,
  thighLen: number = 0.42,
  shinLen: number = 0.42
): void {
  const bw = Math.max(0, Math.min(1, blendWeight));
  if (bw <= 0.01) return;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const hipHalfX = 0.135;

  const lx = worldX - cosY * hipHalfX;
  const lz = worldZ + sinY * hipHalfX;
  const rx = worldX + cosY * hipHalfX;
  const rz = worldZ - sinY * hipHalfX;

  const groundL = sampleFloorHeightBelow(grid, lx, worldY, lz, 1.4);
  const groundR = sampleFloorHeightBelow(grid, rx, worldY, rz, 1.4);

  const deltaL = Math.max(-0.38, Math.min(0.38, groundL - worldY));
  const deltaR = Math.max(-0.38, Math.min(0.38, groundR - worldY));
  const lowestFoot = Math.min(deltaL, deltaR);
  const pelvisY = basePelvisY + lowestFoot;
  rig.torso.position.y = THREE.MathUtils.lerp(rig.torso.position.y, pelvisY, bw);

  const dropL = Math.max(0.28, pelvisY - deltaL - 0.08);
  const dropR = Math.max(0.28, pelvisY - deltaR - 0.08);

  solveTwoBoneLegIK(thighLen, shinLen, 0.05, dropL, 0, SCRATCH_IK_L);
  solveTwoBoneLegIK(thighLen, shinLen, 0.05, dropR, 0, SCRATCH_IK_R);

  rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, SCRATCH_IK_L.hipX, bw);
  rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, SCRATCH_IK_L.kneeX, bw);
  if (rig.leftAnkle) {
    rig.leftAnkle.rotation.x = THREE.MathUtils.lerp(rig.leftAnkle.rotation.x, SCRATCH_IK_L.ankleX, bw);
  }

  rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, SCRATCH_IK_R.hipX, bw);
  rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, SCRATCH_IK_R.kneeX, bw);
  if (rig.rightAnkle) {
    rig.rightAnkle.rotation.x = THREE.MathUtils.lerp(rig.rightAnkle.rotation.x, SCRATCH_IK_R.ankleX, bw);
  }
}

/**
 * Single merged high-detail hooded Cyber-Ninja Ghost silhouette facing -Z
 * (kept for static silhouette / geometry verification).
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
