import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Materials } from './Materials';

interface BonePart {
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

function normalizeGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function mergeParts(parts: BonePart[]): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = normalizeGeo(p.geo);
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
 * Builds the 3D Ghostrunner Hero silhouette inspired by the uploaded cover artwork:
 * - Sculpted dark cyber-hood with deep crimson interior collar lining
 * - Faceted black cyber mask with glowing vertical-slashed gold visor grooves
 * - Cropped tactical jacket with golden chest harness straps & white shoulder markings
 * - Sleek carbon right cyber-arm wielding Katana + exposed red-chrome skeletal left arm
 */
export function createGhostrunnerHero(): HeroRig {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  torso.position.y = 0.94;
  root.add(torso);

  // 1. Torso Jacket, Under-Armor, Gold Chest Harness & White Tactical Patches
  const torsoJacketGeo = mergeParts([
    { geo: new THREE.BoxGeometry(0.46, 0.50, 0.28), x: 0, y: 0.25, z: 0.01 },
    { geo: new THREE.BoxGeometry(0.18, 0.48, 0.14), x: -0.17, y: 0.26, z: -0.11, ry: 0.14 },
    { geo: new THREE.BoxGeometry(0.18, 0.48, 0.14), x: 0.17, y: 0.26, z: -0.11, ry: -0.14 },
    { geo: new THREE.BoxGeometry(0.24, 0.24, 0.10), x: -0.22, y: 0.44, z: 0, rz: 0.2 },
    { geo: new THREE.BoxGeometry(0.24, 0.24, 0.10), x: 0.22, y: 0.44, z: 0, rz: -0.2 }
  ]);
  torso.add(new THREE.Mesh(torsoJacketGeo, Materials.heroJacketMat));

  const underChestGeo = mergeParts([
    { geo: new THREE.BoxGeometry(0.24, 0.46, 0.22), x: 0, y: 0.24, z: -0.02 },
    { geo: new THREE.BoxGeometry(0.36, 0.14, 0.24), x: 0, y: -0.02, z: 0 }
  ]);
  torso.add(new THREE.Mesh(underChestGeo, Materials.enforcerDarkArmor));

  const torsoRedLiningGeo = mergeParts([
    // Flared red-lined jacket lapels framing the upper chest V
    { geo: new THREE.BoxGeometry(0.10, 0.26, 0.06), x: -0.13, y: 0.42, z: -0.15, rz: -0.25 },
    { geo: new THREE.BoxGeometry(0.10, 0.26, 0.06), x: 0.13, y: 0.42, z: -0.15, rz: 0.25 }
  ]);
  torso.add(new THREE.Mesh(torsoRedLiningGeo, Materials.hoodCrimsonLining));

  const torsoGoldHarnessGeo = mergeParts([
    // Crisscross yellow-gold chest harness straps & belt buckle (cover art detail)
    { geo: new THREE.BoxGeometry(0.055, 0.48, 0.04), x: 0, y: 0.26, z: -0.13, rz: 0.56 },
    { geo: new THREE.BoxGeometry(0.055, 0.48, 0.04), x: 0, y: 0.26, z: -0.13, rz: -0.56 },
    { geo: new THREE.BoxGeometry(0.10, 0.07, 0.05), x: 0, y: 0.02, z: -0.14 }
  ]);
  torso.add(new THREE.Mesh(torsoGoldHarnessGeo, Materials.heroHarnessGold));

  const torsoInsigniaGeo = mergeParts([
    // White tactical sleeve/pocket stripes + glowing cyan spine strip
    { geo: new THREE.BoxGeometry(0.075, 0.09, 0.02), x: 0.16, y: 0.34, z: -0.19 },
    { geo: new THREE.BoxGeometry(0.03, 0.07, 0.02), x: -0.17, y: 0.34, z: -0.19 }
  ]);
  torso.add(new THREE.Mesh(torsoInsigniaGeo, Materials.heroWhiteInsignia));

  const spineNode = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.40, 0.04), Materials.playerBoltMat);
  spineNode.position.set(0, 0.25, 0.16);
  torso.add(spineNode);

  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.03), Materials.heroJacketMat);
  scarf.position.set(-0.04, 0.38, 0.20);
  scarf.rotation.x = 0.32;
  torso.add(scarf);

  // 2. Head: Black Faceted Cyber Mask + Vertical Gold Visor Slashes + Crimson-Lined Deep Hood
  const head = new THREE.Group();
  head.position.set(0, 0.64, -0.02);
  torso.add(head);

  const maskGeo = mergeParts([
    { geo: new THREE.DodecahedronGeometry(0.138, 0), x: 0, y: 0.02, z: -0.02, sx: 0.88, sy: 1.12, sz: 0.98 },
    { geo: new THREE.BoxGeometry(0.11, 0.09, 0.12), x: 0, y: -0.08, z: -0.06, rx: 0.2 }
  ]);
  head.add(new THREE.Mesh(maskGeo, Materials.enforcerDarkArmor));

  const visorGeo = mergeParts([
    // Iconic diagonal vertical glowing gold visor grooves on mask (// \)
    { geo: new THREE.BoxGeometry(0.018, 0.11, 0.03), x: -0.045, y: 0.03, z: -0.135, rz: 0.22 },
    { geo: new THREE.BoxGeometry(0.018, 0.11, 0.03), x: 0.045, y: 0.03, z: -0.135, rz: -0.22 },
    { geo: new THREE.BoxGeometry(0.014, 0.075, 0.03), x: -0.014, y: 0.01, z: -0.145, rz: 0.08 },
    { geo: new THREE.BoxGeometry(0.014, 0.075, 0.03), x: 0.014, y: 0.01, z: -0.145, rz: -0.08 }
  ]);
  head.add(new THREE.Mesh(visorGeo, Materials.heroVisorGold));

  const outerHoodGeo = mergeParts([
    { geo: new THREE.SphereGeometry(0.195, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), x: 0, y: 0.04, z: 0.03, rx: -0.25 },
    { geo: new THREE.BoxGeometry(0.36, 0.30, 0.24), x: 0, y: -0.02, z: 0.06 },
    { geo: new THREE.ConeGeometry(0.14, 0.24, 4), x: 0, y: 0.21, z: 0.07, rx: 0.45 }
  ]);
  head.add(new THREE.Mesh(outerHoodGeo, Materials.heroJacketMat));

  const innerHoodGeo = mergeParts([
    // Deep crimson cloth hood interior visible framing the mask
    { geo: new THREE.BoxGeometry(0.04, 0.26, 0.16), x: -0.16, y: 0.01, z: -0.02, rz: -0.1 },
    { geo: new THREE.BoxGeometry(0.04, 0.26, 0.16), x: 0.16, y: 0.01, z: -0.02, rz: 0.1 },
    { geo: new THREE.BoxGeometry(0.30, 0.05, 0.16), x: 0, y: 0.16, z: -0.03, rx: 0.2 }
  ]);
  head.add(new THREE.Mesh(innerHoodGeo, Materials.hoodCrimsonLining));

  // 3. Right Arm (+X): Sleek Dark Carbon Sleeve + Cyber Katana
  const rightArm = new THREE.Group();
  rightArm.position.set(0.30, 0.42, 0);
  const rArmMeshGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.08, 0.072, 0.28, 8), x: 0, y: -0.14, z: 0 },
    { geo: new THREE.CylinderGeometry(0.068, 0.055, 0.26, 8), x: 0, y: -0.38, z: -0.02 }
  ]);
  rightArm.add(new THREE.Mesh(rArmMeshGeo, Materials.heroJacketMat));
  const rGauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.12), Materials.enforcerDarkArmor);
  rGauntlet.position.set(0, -0.45, -0.04);
  rightArm.add(rGauntlet);

  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(0.02, -0.50, -0.06);
  const bladeSpine = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.042, 1.18), Materials.katanaBlade);
  bladeSpine.position.set(0, 0, -0.58);
  katanaGroup.add(bladeSpine);
  const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.016, 1.20), Materials.playerBoltMat);
  bladeEdge.position.set(0, -0.02, -0.58);
  katanaGroup.add(bladeEdge);
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 12), Materials.heroJacketMat);
  tsuba.rotation.x = Math.PI * 0.5;
  katanaGroup.add(tsuba);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.26, 8), Materials.tsukaWrap);
  hilt.rotation.x = Math.PI * 0.5;
  hilt.position.z = 0.13;
  katanaGroup.add(hilt);
  rightArm.add(katanaGroup);
  torso.add(rightArm);

  // 4. Left Arm (-X): Rolled Dark Jacket Bicep + Exposed Red & Chrome Skeletal Prosthetic Forearm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.30, 0.42, 0);
  const lUpperJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.075, 0.24, 8), Materials.heroJacketMat);
  lUpperJacket.position.y = -0.12;
  leftArm.add(lUpperJacket);

  const lRedFrameGeo = mergeParts([
    { geo: new THREE.BoxGeometry(0.075, 0.22, 0.085), x: 0, y: -0.34, z: 0 },
    { geo: new THREE.BoxGeometry(0.09, 0.10, 0.08), x: 0, y: -0.49, z: -0.01 }
  ]);
  leftArm.add(new THREE.Mesh(lRedFrameGeo, Materials.enforcerRedArmor));

  const lChromeStrutsGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.022, 0.022, 0.26, 6), x: -0.03, y: -0.34, z: -0.03 },
    { geo: new THREE.CylinderGeometry(0.022, 0.022, 0.26, 6), x: 0.03, y: -0.34, z: 0.03 },
    { geo: new THREE.BoxGeometry(0.08, 0.08, 0.10), x: 0, y: -0.24, z: 0 },
    { geo: new THREE.ConeGeometry(0.015, 0.09, 4), x: -0.025, y: -0.56, z: -0.03, rx: Math.PI },
    { geo: new THREE.ConeGeometry(0.015, 0.09, 4), x: 0.02, y: -0.56, z: -0.03, rx: Math.PI }
  ]);
  leftArm.add(new THREE.Mesh(lChromeStrutsGeo, Materials.heroChromeMat));
  torso.add(leftArm);

  // 5. Legs with Gold Drop-Leg Thigh Harnesses
  const legPantsGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.09, 0.075, 0.44, 8), x: 0, y: -0.22, z: 0 },
    { geo: new THREE.BoxGeometry(0.13, 0.42, 0.15), x: 0, y: -0.64, z: 0 },
    { geo: new THREE.BoxGeometry(0.15, 0.10, 0.24), x: 0, y: -0.84, z: -0.04 }
  ]);
  const thighHarnessGeo = mergeParts([
    { geo: new THREE.BoxGeometry(0.16, 0.05, 0.18), x: 0, y: -0.22, z: 0 }
  ]);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.90, 0);
  leftLeg.add(new THREE.Mesh(legPantsGeo, Materials.heroJacketMat));
  leftLeg.add(new THREE.Mesh(thighHarnessGeo, Materials.heroHarnessGold));
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.90, 0);
  rightLeg.add(new THREE.Mesh(legPantsGeo, Materials.heroJacketMat));
  rightLeg.add(new THREE.Mesh(thighHarnessGeo, Materials.heroHarnessGold));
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
