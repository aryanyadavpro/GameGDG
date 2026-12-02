import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface LoadedGlbProp {
  primaryGeo: THREE.BufferGeometry;
  primaryMat: THREE.Material;
  accentGeo: THREE.BufferGeometry | null;
  accentMat: THREE.Material | null;
}

export interface LoadedAssetPack {
  models: {
    cyberGenerator: LoadedGlbProp;
    industrialCrate: LoadedGlbProp;
    canyonMonolith: LoadedGlbProp;
    shrineLantern: LoadedGlbProp;
  };
  textures: {
    panelNormal: THREE.Texture | null;
    basaltNormal: THREE.Texture | null;
    damascusRoughness: THREE.Texture | null;
  };
}

function makeFallbackBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h * 0.5, 0);
  return g;
}

function normalizeAndExtractGlb(gltf: GLTF): LoadedGlbProp {
  const meshes: THREE.Mesh[] = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  if (meshes.length === 0) {
    return {
      primaryGeo: makeFallbackBox(1, 1, 1),
      primaryMat: new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.5, metalness: 0.6 }),
      accentGeo: null,
      accentMat: null
    };
  }

  const bakeGeo = (m: THREE.Mesh): THREE.BufferGeometry => {
    const cloned = m.geometry.clone();
    cloned.applyMatrix4(m.matrixWorld);
    return cloned.index ? cloned.toNonIndexed() : cloned;
  };

  const primaryGeo = bakeGeo(meshes[0]);
  const primaryMat = Array.isArray(meshes[0].material) ? meshes[0].material[0] : meshes[0].material;

  let accentGeo: THREE.BufferGeometry | null = null;
  let accentMat: THREE.Material | null = null;
  if (meshes.length > 1) {
    const restGeos: THREE.BufferGeometry[] = [];
    for (let i = 1; i < meshes.length; i++) {
      restGeos.push(bakeGeo(meshes[i]));
    }
    accentGeo = restGeos.length === 1 ? restGeos[0] : mergeGeometries(restGeos, false);
    accentMat = Array.isArray(meshes[1].material) ? meshes[1].material[0] : meshes[1].material;
  }

  return { primaryGeo, primaryMat, accentGeo, accentMat };
}

/**
 * Loads real binary glTF (.glb) 3D props and KTX2 GPU textures from `/assets/`.
 * Falls back synchronously to geometric stubs in headless Node tests so rendering & simulation never block.
 */
export class AssetPipeline {
  private static pack: LoadedAssetPack | null = null;
  private static pending: Promise<LoadedAssetPack> | null = null;
  private static readonly listeners: Array<(pack: LoadedAssetPack) => void> = [];

  private static createFallbackPack(): LoadedAssetPack {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x26323f, roughness: 0.42, metalness: 0.72 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x00e8ff });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 0.9, metalness: 0.12 });
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0x10141e, roughness: 0.34, metalness: 0.76 });
    return {
      models: {
        cyberGenerator: { primaryGeo: makeFallbackBox(1.8, 1.3, 1.2), primaryMat: metalMat, accentGeo: null, accentMat: glowMat },
        industrialCrate: { primaryGeo: makeFallbackBox(1.25, 1.05, 1.25), primaryMat: metalMat, accentGeo: null, accentMat: null },
        canyonMonolith: { primaryGeo: new THREE.DodecahedronGeometry(1.1, 1), primaryMat: rockMat, accentGeo: null, accentMat: null },
        shrineLantern: { primaryGeo: makeFallbackBox(0.7, 2.0, 0.7), primaryMat: lanternMat, accentGeo: null, accentMat: glowMat }
      },
      textures: {
        panelNormal: null,
        basaltNormal: null,
        damascusRoughness: null
      }
    };
  }

  public static getPack(): LoadedAssetPack {
    if (!AssetPipeline.pack) {
      AssetPipeline.pack = AssetPipeline.createFallbackPack();
    }
    return AssetPipeline.pack;
  }

  public static onReady(cb: (pack: LoadedAssetPack) => void): void {
    if (AssetPipeline.pack && AssetPipeline.texturesLoaded(AssetPipeline.pack)) {
      cb(AssetPipeline.pack);
      return;
    }
    AssetPipeline.listeners.push(cb);
  }

  private static texturesLoaded(p: LoadedAssetPack): boolean {
    return p.textures.panelNormal !== null || p.models.cyberGenerator.accentGeo !== null;
  }

  public static async preload(renderer: THREE.WebGLRenderer): Promise<LoadedAssetPack> {
    if (AssetPipeline.pending) return AssetPipeline.pending;
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return AssetPipeline.getPack();
    }

    AssetPipeline.pending = (async () => {
      const ktx2 = new KTX2Loader();
      ktx2.setTranscoderPath('/assets/basis/');
      ktx2.detectSupport(renderer);

      const draco = new DRACOLoader();
      draco.setDecoderPath('/assets/draco/');

      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(draco);
      gltfLoader.setKTX2Loader(ktx2);

      const loadGlbSafe = async (url: string, fallback: LoadedGlbProp): Promise<LoadedGlbProp> => {
        try {
          const gltf = await gltfLoader.loadAsync(url);
          return normalizeAndExtractGlb(gltf);
        } catch {
          return fallback;
        }
      };

      const loadKtx2Safe = async (url: string, repeatX: number, repeatY: number): Promise<THREE.Texture | null> => {
        try {
          const tex = await ktx2.loadAsync(url);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(repeatX, repeatY);
          tex.anisotropy = 8;
          tex.needsUpdate = true;
          return tex;
        } catch {
          return null;
        }
      };

      const base = AssetPipeline.getPack();
      const [cyberGenerator, industrialCrate, canyonMonolith, shrineLantern, panelNormal, basaltNormal, damascusRoughness] =
        await Promise.all([
          loadGlbSafe('/assets/models/cyber_generator.glb', base.models.cyberGenerator),
          loadGlbSafe('/assets/models/industrial_crate.glb', base.models.industrialCrate),
          loadGlbSafe('/assets/models/canyon_monolith.glb', base.models.canyonMonolith),
          loadGlbSafe('/assets/models/shrine_lantern.glb', base.models.shrineLantern),
          loadKtx2Safe('/assets/textures/panel_normal.ktx2', 2, 2),
          loadKtx2Safe('/assets/textures/basalt_normal.ktx2', 2, 2),
          loadKtx2Safe('/assets/textures/damascus_roughness.ktx2', 3, 1)
        ]);

      AssetPipeline.pack = {
        models: { cyberGenerator, industrialCrate, canyonMonolith, shrineLantern },
        textures: { panelNormal, basaltNormal, damascusRoughness }
      };

      for (let i = 0; i < AssetPipeline.listeners.length; i++) {
        AssetPipeline.listeners[i](AssetPipeline.pack);
      }
      AssetPipeline.listeners.length = 0;
      return AssetPipeline.pack;
    })();

    return AssetPipeline.pending;
  }
}
