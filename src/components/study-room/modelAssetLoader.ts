'use client';

import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildMesh as buildVoxMesh, VOXLoader } from 'three/examples/jsm/loaders/VOXLoader.js';
import type { ExternalModelShadingMode, ExternalModelSpec } from '../../lib/study-desk';
import type { StudyRoomTimeMode } from './types';

export interface AnchorTransform {
  name: string;
  position: THREE.Vector3;
  rotationY: number;
}

export interface ExternalRoomShellAnchors {
  seats: AnchorTransform[];
  lounges: AnchorTransform[];
  personalRooms: AnchorTransform[];
  stairs: AnchorTransform[];
  door: AnchorTransform | null;
  windowPortal: AnchorTransform | null;
  raceBoard: AnchorTransform | null;
  bulletinBoard: AnchorTransform | null;
  clock: AnchorTransform | null;
}

export interface ExternalRoomShellResult {
  group: THREE.Group;
  anchors: ExternalRoomShellAnchors;
  bakedTintMats: THREE.MeshBasicMaterial[];
}

interface CachedModelEntry {
  template: THREE.Group;
  shadingMode: ExternalModelShadingMode;
}

let sharedGltfLoader: GLTFLoader | null = null;
let sharedDracoLoader: DRACOLoader | null = null;
let sharedVoxLoader: VOXLoader | null = null;

const templateCache = new Map<string, CachedModelEntry>();
const inflightCache = new Map<string, Promise<CachedModelEntry | null>>();
const warnedUrls = new Set<string>();

const BAKED_TINT_BY_TIME: Record<StudyRoomTimeMode, string> = {
  dawn: '#F3E4E0',
  morning: '#FCF9F4',
  day: '#FFFFFF',
  sunset: '#FFE0C2',
  evening: '#A8B8D0',
  night: '#7E90AE',
};

export function getBakedTintHexForTimeMode(mode: StudyRoomTimeMode): string {
  return BAKED_TINT_BY_TIME[mode] ?? '#FFFFFF';
}

function getModelFormat(spec: ExternalModelSpec): 'glb' | 'vox' {
  if (spec.format) return spec.format;
  return spec.url.toLowerCase().split('?')[0].endsWith('.vox') ? 'vox' : 'glb';
}

function getCacheKey(spec: ExternalModelSpec): string {
  const format = getModelFormat(spec);
  const mode = spec.shadingMode ?? 'pbr';
  const scalePart = spec.scale ?? '';
  const heightPart = spec.targetHeight ?? '';
  const offY = spec.offsetY ?? 0;
  const rotY = spec.rotationY ?? 0;
  const cast = spec.castShadow === false ? 0 : 1;
  const recv = spec.receiveShadow === false ? 0 : 1;
  return `${spec.url}|${format}|${mode}|${scalePart}|${heightPart}|${offY}|${rotY}|${cast}|${recv}`;
}

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/draco/');
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(sharedDracoLoader);
  }
  return sharedGltfLoader;
}

function getVoxLoader(): VOXLoader {
  if (!sharedVoxLoader) {
    sharedVoxLoader = new VOXLoader();
  }
  return sharedVoxLoader;
}

function markTextureShared(tex: THREE.Texture | null | undefined, isColor: boolean): void {
  if (!tex) return;
  tex.userData.shared = true;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
}

function applyShadingAndSharedFlags(
  root: THREE.Object3D,
  spec: ExternalModelSpec
): void {
  const mode: ExternalModelShadingMode = spec.shadingMode ?? 'pbr';
  const castShadow = mode === 'baked' ? (spec.castShadow ?? false) : (spec.castShadow ?? true);
  const receiveShadow = mode === 'baked' ? false : (spec.receiveShadow ?? true);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;

    if (obj.geometry) {
      obj.geometry.userData.shared = true;
    }

    const srcMats = Array.isArray(obj.material)
      ? obj.material
      : obj.material
        ? [obj.material]
        : [];

    const nextMats = srcMats.map((mat) => {
      if (mode === 'baked') {
        const std = mat as THREE.MeshStandardMaterial;
        const map = std.map ?? null;
        markTextureShared(map, true);
        const bakedMat = new THREE.MeshBasicMaterial({
          color: '#FFFFFF',
          map,
          vertexColors: Boolean(std.vertexColors),
          transparent: Boolean(std.transparent),
          opacity: typeof std.opacity === 'number' ? std.opacity : 1,
        });
        bakedMat.userData.shared = true;
        bakedMat.userData.bakedTintMat = true;
        return bakedMat;
      }

      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        markTextureShared(mat.map, true);
        markTextureShared(mat.emissiveMap, true);
        markTextureShared(mat.roughnessMap, false);
        markTextureShared(mat.metalnessMap, false);
        markTextureShared(mat.normalMap, false);
        markTextureShared(mat.aoMap, false);
        if (mat.roughness > 0.98 && !mat.roughnessMap) {
          mat.roughness = 0.86;
        }
        mat.userData.shared = true;
        return mat;
      }

      mat.userData.shared = true;
      return mat;
    });

    if (nextMats.length === 1) obj.material = nextMats[0];
    else if (nextMats.length > 1) obj.material = nextMats;
  });
}

function normalizeModelTemplate(
  rawRoot: THREE.Object3D,
  spec: ExternalModelSpec,
  skipAutoGroundAndCenter = false
): THREE.Group {
  const wrapper = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(rawRoot);
  wrapper.add(inner);

  applyShadingAndSharedFlags(inner, spec);

  if (!skipAutoGroundAndCenter) {
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    let uniformScale = spec.scale ?? 1;
    if (!spec.scale && spec.targetHeight && size.y > 1e-5) {
      uniformScale = spec.targetHeight / size.y;
    }

    inner.scale.setScalar(uniformScale);
    inner.position.set(
      -center.x * uniformScale,
      -box.min.y * uniformScale + (spec.offsetY ?? 0),
      -center.z * uniformScale
    );
  } else if (spec.scale || spec.offsetY) {
    if (spec.scale) inner.scale.setScalar(spec.scale);
    if (spec.offsetY) inner.position.y += spec.offsetY;
  }

  if (spec.rotationY) {
    wrapper.rotation.y = spec.rotationY;
  }

  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function cloneFromTemplate(entry: CachedModelEntry): {
  group: THREE.Group;
  bakedTintMats: THREE.MeshBasicMaterial[];
} {
  const clone = entry.template.clone(true);
  const bakedTintMats: THREE.MeshBasicMaterial[] = [];

  if (entry.shadingMode === 'baked') {
    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      const clonedMats = mats.map((m) => {
        if (m instanceof THREE.MeshBasicMaterial && m.userData?.bakedTintMat) {
          const perInstance = m.clone();
          // テクスチャは共有したまま、tintカラー変更のためマテリアル本体のみ個別管理
          perInstance.userData.shared = false;
          perInstance.userData.bakedTintMat = true;
          bakedTintMats.push(perInstance);
          return perInstance;
        }
        return m;
      });
      if (clonedMats.length === 1) obj.material = clonedMats[0];
      else if (clonedMats.length > 1) obj.material = clonedMats;
    });
  }

  return { group: clone, bakedTintMats };
}

async function fetchModelTemplate(
  spec: ExternalModelSpec,
  skipAutoGroundAndCenter = false
): Promise<CachedModelEntry | null> {
  if (typeof window === 'undefined') return null;

  const key = skipAutoGroundAndCenter ? `shell|${getCacheKey(spec)}` : getCacheKey(spec);
  const existing = templateCache.get(key);
  if (existing) return existing;

  const inflight = inflightCache.get(key);
  if (inflight) return inflight;

  const format = getModelFormat(spec);
  const mode: ExternalModelShadingMode = spec.shadingMode ?? 'pbr';

  const promise = (async (): Promise<CachedModelEntry | null> => {
    try {
      let rawRoot: THREE.Object3D;
      if (format === 'vox') {
        const loader = getVoxLoader();
        const result = await loader.loadAsync(spec.url);
        const voxGroup = new THREE.Group();
        if (result.chunks && result.chunks.length > 0) {
          for (const chunk of result.chunks) {
            const mesh = buildVoxMesh(chunk);
            voxGroup.add(mesh);
          }
        } else if (result.scene) {
          voxGroup.add(result.scene);
        }
        rawRoot = voxGroup;
      } else {
        const loader = getGltfLoader();
        const gltf = await loader.loadAsync(spec.url);
        rawRoot = gltf.scene;
      }

      const template = normalizeModelTemplate(rawRoot, spec, skipAutoGroundAndCenter);
      const entry: CachedModelEntry = { template, shadingMode: mode };
      templateCache.set(key, entry);
      return entry;
    } catch (err) {
      if (!warnedUrls.has(spec.url)) {
        warnedUrls.add(spec.url);
        console.warn(`[modelAssetLoader] Failed to load model "${spec.url}". Falling back to procedural geometry.`, err);
      }
      return null;
    } finally {
      inflightCache.delete(key);
    }
  })();

  inflightCache.set(key, promise);
  return promise;
}

/**
 * キャッシュ済みの外部モデルクローンを同期取得する（未ロード時は null）
 */
export function getCachedNormalizedModelClone(spec: ExternalModelSpec): THREE.Group | null {
  const entry = templateCache.get(getCacheKey(spec));
  if (!entry) return null;
  return cloneFromTemplate(entry).group;
}

/**
 * 外部3Dモデル（.glb Draco可 / .vox）を非同期ロードし、接地・スケール正規化済みのクローンを返す。
 * 読み込み失敗時は例外を投げず null を返す（既存プロシージャルモデルへ安全フォールバック）。
 */
export async function loadNormalizedModelClone(
  spec: ExternalModelSpec
): Promise<THREE.Group | null> {
  const entry = await fetchModelTemplate(spec, false);
  if (!entry) return null;
  return cloneFromTemplate(entry).group;
}

function parseIndexedAnchor(
  list: Array<{ index: number; anchor: AnchorTransform }>,
  name: string,
  prefix: string,
  obj: THREE.Object3D
): boolean {
  if (!name.startsWith(prefix)) return false;
  const suffix = name.slice(prefix.length);
  const idx = Number.parseInt(suffix, 10);
  if (!Number.isFinite(idx)) return false;

  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  obj.getWorldPosition(worldPos);
  obj.getWorldQuaternion(worldQuat);
  euler.setFromQuaternion(worldQuat, 'YXZ');

  list.push({
    index: idx,
    anchor: {
      name,
      position: worldPos,
      rotationY: euler.y,
    },
  });
  return true;
}

function extractAnchor(obj: THREE.Object3D): AnchorTransform {
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  obj.getWorldPosition(worldPos);
  obj.getWorldQuaternion(worldQuat);
  euler.setFromQuaternion(worldQuat, 'YXZ');
  return {
    name: obj.name,
    position: worldPos,
    rotationY: euler.y,
  };
}

/**
 * 建物シェル用 .glb を読み込み、Blender 側の Empty アンカー（Anchor_*）を自動抽出する。
 */
export async function loadExternalRoomShell(
  spec: ExternalModelSpec
): Promise<ExternalRoomShellResult | null> {
  const entry = await fetchModelTemplate(spec, true);
  if (!entry) return null;

  const { group, bakedTintMats } = cloneFromTemplate(entry);
  group.updateMatrixWorld(true);

  const seatsRaw: Array<{ index: number; anchor: AnchorTransform }> = [];
  const loungesRaw: Array<{ index: number; anchor: AnchorTransform }> = [];
  const personalRaw: Array<{ index: number; anchor: AnchorTransform }> = [];
  const stairsRaw: Array<{ index: number; anchor: AnchorTransform }> = [];

  const anchors: ExternalRoomShellAnchors = {
    seats: [],
    lounges: [],
    personalRooms: [],
    stairs: [],
    door: null,
    windowPortal: null,
    raceBoard: null,
    bulletinBoard: null,
    clock: null,
  };

  group.traverse((obj) => {
    const name = obj.name || '';
    if (!name.startsWith('Anchor_')) return;

    if (parseIndexedAnchor(seatsRaw, name, 'Anchor_Seat_', obj)) return;
    if (parseIndexedAnchor(loungesRaw, name, 'Anchor_Lounge_', obj)) return;
    if (parseIndexedAnchor(personalRaw, name, 'Anchor_PersonalRoom_', obj)) return;
    if (parseIndexedAnchor(stairsRaw, name, 'Anchor_Stair_', obj)) return;

    if (name === 'Anchor_Door') anchors.door = extractAnchor(obj);
    else if (name === 'Anchor_WindowPortal') anchors.windowPortal = extractAnchor(obj);
    else if (name === 'Anchor_RaceBoard') anchors.raceBoard = extractAnchor(obj);
    else if (name === 'Anchor_BulletinBoard') anchors.bulletinBoard = extractAnchor(obj);
    else if (name === 'Anchor_Clock') anchors.clock = extractAnchor(obj);
  });

  const byIndex = (a: { index: number }, b: { index: number }) => a.index - b.index;
  anchors.seats = seatsRaw.sort(byIndex).map((x) => x.anchor);
  anchors.lounges = loungesRaw.sort(byIndex).map((x) => x.anchor);
  anchors.personalRooms = personalRaw.sort(byIndex).map((x) => x.anchor);
  anchors.stairs = stairsRaw.sort(byIndex).map((x) => x.anchor);

  return { group, anchors, bakedTintMats };
}
