'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getDeskItemById } from '../../lib/study-desk';
import {
  buildVoxelDeskItem,
  buildVoxelDeskLamp,
  disposeNonSharedObjectTree,
  updateDeskAnimatedNodes,
} from './deskItemBuilders';
import { getDeskMatTexture } from './textures';

interface VoxelItemPreviewProps {
  itemId: string;
  size?: number;
  className?: string;
}

/**
 * 単体ボクセルアイテムをターンテーブル回転表示する軽量3Dプレビュー。
 * アンマウント時に WebGLRenderer と非共有リソースを完全破棄する。
 */
export default function VoxelItemPreview({
  itemId,
  size = 160,
  className = '',
}: VoxelItemPreviewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const itemDef = getDeskItemById(itemId);
    if (!itemDef) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(size, size, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 10);

    const hemi = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFF6E8', 1.15);
    key.position.set(1.6, 2.4, 2.0);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#CFE2F7', 0.65);
    rim.position.set(-1.8, 1.4, -1.6);
    scene.add(rim);

    const isWall = (itemDef.slot as string) === 'wall';

    // 控えめな円形ターンテーブル台座（壁掛けアイテムは台座なし）
    const pedestalGeo = new THREE.CylinderGeometry(0.16, 0.175, 0.018, 24);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: '#EAE2D2',
      roughness: 0.88,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.009;
    pedestal.visible = !isWall;
    scene.add(pedestal);

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    unitBoxGeo.userData.shared = true;

    const pivot = new THREE.Group();
    scene.add(pivot);

    let disposed = false;
    const fitCameraToPivot = () => {
      const box = new THREE.Box3().setFromObject(pivot);
      const center = new THREE.Vector3();
      const dims = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(dims);
      const maxDim = Math.max(dims.x, dims.y, dims.z, 0.12);
      const dist = maxDim * 2.55;
      const elevFactor = isWall ? 0.22 : 0.92;
      camera.position.set(
        dist * (isWall ? 0.18 : 0.65),
        center.y + maxDim * elevFactor,
        dist * 0.95
      );
      camera.lookAt(0, center.y, 0);
    };

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const onExternalModelLoaded = () => {
      if (disposed) return;
      fitCameraToPivot();
      if (reduceMotion) renderer.render(scene, camera);
    };

    let animatedNodes: ReturnType<typeof buildVoxelDeskItem>['animatedNodes'] = [];
    if (itemDef.slot === 'mat' && itemDef.matPattern) {
      const matGeo = new THREE.BoxGeometry(0.24, 0.016, 0.155);
      const matTex = getDeskMatTexture(itemDef.matPattern, itemDef.color, itemDef.accentColor);
      const matMat = new THREE.MeshStandardMaterial({
        map: matTex,
        color: '#FFFFFF',
        roughness: 0.86,
      });
      const matMesh = new THREE.Mesh(matGeo, matMat);
      matMesh.position.y = 0.01;
      pivot.add(matMesh);
    } else if (itemDef.slot === 'lamp') {
      const metalMat = new THREE.MeshStandardMaterial({ color: '#536C80', roughness: 0.56, metalness: 0.16 });
      const brassMat = new THREE.MeshStandardMaterial({ color: '#C7AE86', roughness: 0.44, metalness: 0.36 });
      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#FFF9EE',
        emissive: new THREE.Color(itemDef.lightColor || '#FFD699'),
        emissiveIntensity: 0.9,
        roughness: 0.25,
      });
      const built = buildVoxelDeskLamp(
        itemDef.id,
        unitBoxGeo,
        metalMat,
        brassMat,
        bulbMat,
        onExternalModelLoaded
      );
      pivot.add(built.group);
      animatedNodes = built.animatedNodes;
    } else {
      const built = buildVoxelDeskItem(itemDef.id, unitBoxGeo, onExternalModelLoaded);
      pivot.add(built.group);
      animatedNodes = built.animatedNodes;
    }

    // バウンディングボックスから自動で中央・距離フィット
    fitCameraToPivot();

    let rafId = 0;
    let contextLost = false;
    const startMs = performance.now();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const renderFrame = (nowMs: number) => {
      if (disposed || contextLost) return;
      const tSec = (nowMs - startMs) * 0.001;
      if (!reduceMotion) {
        pivot.rotation.y = isWall
          ? 0.16 + Math.sin(tSec * 0.65) * 0.18
          : tSec * 0.55;
        if (animatedNodes.length > 0) {
          updateDeskAnimatedNodes(animatedNodes, tSec);
        }
      } else {
        pivot.rotation.y = isWall ? 0.16 : 0.45;
      }
      renderer.render(scene, camera);
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      disposeNonSharedObjectTree(pivot);
      pedestalGeo.dispose();
      pedestalMat.dispose();
      unitBoxGeo.dispose();
      renderer.dispose();
      if (host.contains(canvas)) host.removeChild(canvas);
    };
  }, [itemId, size]);

  return (
    <div
      ref={hostRef}
      style={{ width: size, height: size }}
      className={`shrink-0 ${className}`}
      aria-label="3Dボクセルアイテムプレビュー"
    />
  );
}
