'use client';

import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { DESK_ITEMS, type DeskItemDef } from '../../lib/study-desk';
import {
  buildVoxelDeskItem,
  buildVoxelDeskLamp,
  disposeNonSharedObjectTree,
} from './deskItemBuilders';
import { getCachedNormalizedModelClone, loadNormalizedModelClone } from './modelAssetLoader';
import { getDeskMatTexture } from './textures';

/**
 * 全アイテムの3Dボクセルサムネイルを単一オフスクリーン WebGL で1度だけ生成し、
 * セッション全体（DeskCustomizeDrawer / DeskGalleryClient）で共有キャッシュするモジュール。
 */
const thumbCache = new Map<string, string>();
const listeners = new Set<() => void>();
let isGenerating = false;

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function renderItemThumb(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  pivot: THREE.Group,
  unitBoxGeo: THREE.BufferGeometry,
  metalMat: THREE.Material,
  brassMat: THREE.Material,
  item: DeskItemDef
): string {
  while (pivot.children.length > 0) {
    const ch = pivot.children[0];
    disposeNonSharedObjectTree(ch);
    pivot.remove(ch);
  }

  const isWall = (item.slot as string) === 'wall';

  const inner = new THREE.Group();
  const pedGeo = new THREE.CylinderGeometry(0.145, 0.155, 0.014, 20);
  const pedMat = new THREE.MeshStandardMaterial({ color: '#EAE2D2', roughness: 0.9 });
  const ped = new THREE.Mesh(pedGeo, pedMat);
  ped.position.y = -0.007;
  ped.visible = !isWall;
  inner.add(ped);

  if (item.slot === 'mat' && item.matPattern) {
    const matGeo = new THREE.BoxGeometry(0.24, 0.016, 0.155);
    const matTex = getDeskMatTexture(item.matPattern, item.color, item.accentColor);
    const matMat = new THREE.MeshStandardMaterial({
      map: matTex,
      color: '#FFFFFF',
      roughness: 0.86,
    });
    const matMesh = new THREE.Mesh(matGeo, matMat);
    matMesh.position.y = 0.008;
    inner.add(matMesh);
  } else if (item.slot === 'lamp') {
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF9EE',
      emissive: new THREE.Color(item.lightColor || '#FFD699'),
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const built = buildVoxelDeskLamp(item.id, unitBoxGeo, metalMat, brassMat, bulbMat);
    inner.add(built.group);
  } else {
    const built = buildVoxelDeskItem(item.id, unitBoxGeo);
    inner.add(built.group);
  }

  pivot.add(inner);
  pivot.rotation.set(0, isWall ? 0.16 : item.slot === 'mat' ? 0.28 : 0.55, 0);

  const box = new THREE.Box3().setFromObject(inner);
  const center = new THREE.Vector3();
  const dims = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(dims);
  const maxDim = Math.max(dims.x, dims.y, dims.z, 0.14);
  const dist = maxDim * 2.45;
  const elevFactor = isWall ? 0.22 : item.slot === 'mat' ? 1.55 : 0.78;
  camera.position.set(
    dist * (isWall ? 0.18 : 0.52),
    center.y + maxDim * elevFactor,
    dist * 0.96
  );
  camera.lookAt(0, center.y, 0);

  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
}

export function ensureVoxelThumbnailsGenerated(): void {
  if (typeof window === 'undefined') return;
  if (isGenerating || thumbCache.size >= DESK_ITEMS.length) return;

  const missing = DESK_ITEMS.filter((item) => !thumbCache.has(item.id));
  if (missing.length === 0) return;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
  } catch {
    return;
  }

  isGenerating = true;
  const size = 200;
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 10);
  scene.add(new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 1.4));
  const key = new THREE.DirectionalLight('#FFF7EA', 1.2);
  key.position.set(1.6, 2.5, 2.1);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#CFE2F7', 0.7);
  rim.position.set(-1.8, 1.4, -1.6);
  scene.add(rim);

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  unitBoxGeo.userData.shared = true;
  const pivot = new THREE.Group();
  scene.add(pivot);

  const metalMat = new THREE.MeshStandardMaterial({
    color: '#536C80',
    roughness: 0.56,
    metalness: 0.16,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#C7AE86',
    roughness: 0.44,
    metalness: 0.36,
  });

  let idx = 0;
  let cleanedUp = false;
  let contextLost = false;
  const externalModelItems = missing.filter(
    (item) => item.model && !getCachedNormalizedModelClone(item.model)
  );
  const cleanupThumbPipeline = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
    while (pivot.children.length > 0) {
      const ch = pivot.children[0];
      disposeNonSharedObjectTree(ch);
      pivot.remove(ch);
    }
    metalMat.dispose();
    brassMat.dispose();
    unitBoxGeo.dispose();
    renderer.dispose();
    isGenerating = false;
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    cleanupThumbPipeline();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

  const runBatch = () => {
    if (contextLost || cleanedUp) {
      cleanupThumbPipeline();
      return;
    }
    let batchFailed = false;
    try {
      const end = Math.min(missing.length, idx + 8);
      for (; idx < end; idx += 1) {
        const item = missing[idx];
        const url = renderItemThumb(
          renderer,
          scene,
          camera,
          pivot,
          unitBoxGeo,
          metalMat,
          brassMat,
          item
        );
        thumbCache.set(item.id, url);
      }
      notifyListeners();
    } catch {
      batchFailed = true;
    } finally {
      if (batchFailed || contextLost || cleanedUp) {
        cleanupThumbPipeline();
      }
    }

    if (batchFailed || contextLost || cleanedUp) return;

    if (idx < missing.length) {
      window.requestAnimationFrame(runBatch);
    } else if (externalModelItems.length > 0) {
      // 外部 .glb / .vox が指定されているアイテムはロード完了後にサムネイルを自動再生成
      void Promise.all(
        externalModelItems.map(async (item) => {
          if (!item.model || contextLost || cleanedUp) return;
          const loaded = await loadNormalizedModelClone(item.model);
          if (!loaded) return;
          disposeNonSharedObjectTree(loaded);
          if (contextLost || cleanedUp) return;
          const url = renderItemThumb(
            renderer,
            scene,
            camera,
            pivot,
            unitBoxGeo,
            metalMat,
            brassMat,
            item
          );
          thumbCache.set(item.id, url);
        })
      )
        .catch(() => undefined)
        .finally(() => {
          notifyListeners();
          cleanupThumbPipeline();
        });
    } else {
      cleanupThumbPipeline();
    }
  };

  window.requestAnimationFrame(runBatch);
}

/**
 * 全アイテムの3Dボクセルサムネイルマップをリアクティブに取得するフック
 */
export function useVoxelThumbnails(enabled = true): Record<string, string> {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);
    ensureVoxelThumbnailsGenerated();
    return () => {
      listeners.delete(onUpdate);
    };
  }, [enabled]);

  const out: Record<string, string> = {};
  thumbCache.forEach((url, id) => {
    out[id] = url;
  });
  return out;
}
