'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import * as THREE from 'three';
import { ArrowLeft, Sparkles, X } from 'lucide-react';
import {
  ALL_CHEST_CATEGORIES,
  DESK_ITEMS,
  DESK_LEVEL_META,
  DESK_SLOTS,
  getCategoryColor,
  getCategoryLabel,
  getUnlockConditionLabel,
  type DeskChestCategory,
  type DeskItemDef,
  type DeskLevel,
  type DeskSlotId,
} from '../../lib/study-desk';
import {
  buildDeskUpgradeStructure,
  disposeNonSharedObjectTree,
} from '../../components/study-room/deskItemBuilders';
import { useVoxelThumbnails } from '../../components/study-room/voxelThumbnailCache';
import PublicMobileTabBar from '../../components/PublicMobileTabBar';

const VoxelItemPreview = dynamic(
  () => import('../../components/study-room/VoxelItemPreview'),
  { ssr: false }
);

function renderSnapshot(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  pivot: THREE.Group,
  unitBoxGeo: THREE.BufferGeometry,
  buildFn: (group: THREE.Group) => void,
  angleY = 0.58,
  elevFactor = 0.82
): string {
  while (pivot.children.length > 0) {
    const ch = pivot.children[0];
    disposeNonSharedObjectTree(ch);
    pivot.remove(ch);
  }
  const inner = new THREE.Group();
  buildFn(inner);
  pivot.add(inner);
  pivot.rotation.set(0, angleY, 0);

  const box = new THREE.Box3().setFromObject(inner);
  const center = new THREE.Vector3();
  const dims = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(dims);
  const maxDim = Math.max(dims.x, dims.y, dims.z, 0.14);
  const dist = maxDim * 2.45;
  camera.position.set(dist * 0.52, center.y + maxDim * elevFactor, dist * 0.96);
  camera.lookAt(0, center.y, 0);

  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
}

export default function DeskGalleryClient() {
  const [categoryFilter, setCategoryFilter] = useState<DeskChestCategory | 'all'>('all');
  const [slotFilter, setSlotFilter] = useState<DeskSlotId | 'all'>('all');
  const [selectedItem, setSelectedItem] = useState<DeskItemDef | null>(null);
  const thumbs = useVoxelThumbnails(true);
  const [levelThumbs, setLevelThumbs] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    const size = 240;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }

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

    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const nextLevelThumbs: Record<number, string> = {};
      for (const lv of [1, 2, 3, 4] as DeskLevel[]) {
        nextLevelThumbs[lv] = renderSnapshot(
          renderer,
          scene,
          camera,
          pivot,
          unitBoxGeo,
          (g) => {
            const topGeo = new THREE.BoxGeometry(0.92, 0.04, 0.76);
            const topMat = new THREE.MeshStandardMaterial({ color: '#E1D3B9', roughness: 0.82 });
            const topMesh = new THREE.Mesh(topGeo, topMat);
            topMesh.position.set(-0.18, -0.02, -1.16);
            g.add(topMesh);

            const built = buildDeskUpgradeStructure(lv, unitBoxGeo, 0, false);
            g.add(built.group);
          },
          0.35,
          0.72
        );
      }
      setLevelThumbs(nextLevelThumbs);

      while (pivot.children.length > 0) {
        const ch = pivot.children[0];
        disposeNonSharedObjectTree(ch);
        pivot.remove(ch);
      }
      unitBoxGeo.dispose();
      renderer.dispose();
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      while (pivot.children.length > 0) {
        const ch = pivot.children[0];
        disposeNonSharedObjectTree(ch);
        pivot.remove(ch);
      }
      unitBoxGeo.dispose();
      renderer.dispose();
    };
  }, []);

  const filteredItems = useMemo(() => {
    return DESK_ITEMS.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (slotFilter !== 'all' && item.slot !== slotFilter) return false;
      return true;
    });
  }, [categoryFilter, slotFilter]);

  const progressCount = Object.keys(thumbs).length;

  return (
    <div className="min-h-screen bg-[#F2F5F8] dark:bg-[#161F2D] pb-24 md:pb-10 text-slate-900 dark:text-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#1D293B]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-white/10 px-3 py-1.5 text-xs font-bold hover:opacity-80 transition-opacity"
            >
              <ArrowLeft size={14} className="shrink-0" />
              <span>戻る</span>
            </Link>
            <div>
              <h1 className="m-0 text-base font-extrabold tracking-tight">
                自習室ボクセル小物ギャラリー（全{DESK_ITEMS.length}種）
              </h1>
              <p className="m-0 text-[11px] text-slate-500 dark:text-slate-400">
                クリックすると回転する3Dプレビューで拡大確認できます
                {progressCount < DESK_ITEMS.length ? ` · 描画中 ${progressCount}/${DESK_ITEMS.length}` : ''}
              </p>
            </div>
          </div>
          <span className="text-xs font-bold font-numbers px-2.5 py-1 rounded-full bg-[#536C80]/12 text-[#536C80] dark:bg-[#DCE8EF]/15 dark:text-[#DCE8EF]">
            表示中 {filteredItems.length}件
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-8">
        {/* フィルター */}
        <section className="rounded-3xl bg-white dark:bg-[#1D293B] border border-slate-200/80 dark:border-white/10 p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">教科:</span>
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
              }`}
            >
              すべて
            </button>
            {ALL_CHEST_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                    active ? 'text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                  }`}
                  style={active ? { backgroundColor: getCategoryColor(cat) } : undefined}
                >
                  {getCategoryLabel(cat)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">枠:</span>
            <button
              type="button"
              onClick={() => setSlotFilter('all')}
              className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                slotFilter === 'all'
                  ? 'bg-[#536C80] text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
              }`}
            >
              すべて
            </button>
            {DESK_SLOTS.map((slot) => {
              const active = slotFilter === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSlotFilter(slot.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#536C80] text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                  }`}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 全アイテム一覧グリッド */}
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {filteredItems.map((item) => {
            const catColor = getCategoryColor(item.category);
            const slotMeta = DESK_SLOTS.find((s) => s.id === item.slot);
            const thumb = thumbs[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedItem(item)}
                className="group text-left rounded-2xl bg-white dark:bg-[#1D293B] border border-slate-200/80 dark:border-white/10 p-3 flex flex-col gap-2 hover:border-[#536C80]/60 hover:shadow-md transition-all cursor-pointer"
              >
                <div className="relative aspect-square w-full rounded-xl bg-[#EEF2F6] dark:bg-white/5 overflow-hidden flex items-center justify-center">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={item.name}
                      className="h-full w-full object-contain group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400 animate-pulse">
                      読込中…
                    </span>
                  )}
                  <span
                    className="absolute top-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow-xs"
                    style={{ backgroundColor: catColor }}
                  >
                    {getCategoryLabel(item.category)}
                  </span>
                  {item.rarity !== 'milestone' && (
                    <span
                      className={`absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold ${
                        item.rarity === 'special'
                          ? 'bg-amber-400 text-slate-900'
                          : 'bg-slate-800/80 text-white'
                      }`}
                    >
                      <Sparkles size={9} />
                      {item.rarity === 'special' ? 'SP' : 'レア'}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="m-0 text-xs font-extrabold truncate">{item.name}</p>
                  <p className="m-0 mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                    {slotMeta?.shortLabel} · {getUnlockConditionLabel(item)}
                  </p>
                </div>
              </button>
            );
          })}
        </section>

        {/* デスク成長 Lv.1〜Lv.4 プレビュー */}
        <section className="space-y-3">
          <h2 className="m-0 text-sm font-extrabold">デスク成長段階（Lv.1〜Lv.4）</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {([1, 2, 3, 4] as DeskLevel[]).map((lv) => {
              const meta = DESK_LEVEL_META[lv];
              const minLabel = lv === 1 ? '0分〜' : lv === 2 ? '60分〜' : lv === 3 ? '300分〜' : '600分〜';
              return (
                <div
                  key={lv}
                  className="rounded-2xl bg-white dark:bg-[#1D293B] border border-slate-200/80 dark:border-white/10 p-3 space-y-2"
                >
                  <div className="aspect-[4/3] w-full rounded-xl bg-[#EEF2F6] dark:bg-white/5 overflow-hidden flex items-center justify-center">
                    {levelThumbs[lv] ? (
                      <img src={levelThumbs[lv]} alt={`デスク Lv.${lv}`} className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-400 animate-pulse">読込中…</span>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold">Lv.{lv} {meta.name}</span>
                      <span className="text-[10px] font-bold font-numbers text-slate-500">{minLabel}</span>
                    </div>
                    <p className="m-0 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {meta.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* 単体3D回転プレビューモーダル */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedItem.name}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1D293B] border border-slate-200 dark:border-white/12 p-5 shadow-2xl space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end -mb-3">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="閉じる"
                className="grid size-8 place-items-center rounded-xl bg-slate-100 dark:bg-white/10 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mx-auto flex justify-center rounded-2xl bg-[#EEF2F6] dark:bg-white/6 p-3">
              <VoxelItemPreview itemId={selectedItem.id} size={230} />
            </div>
            <div>
              <span
                className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white mb-1"
                style={{ backgroundColor: getCategoryColor(selectedItem.category) }}
              >
                {getCategoryLabel(selectedItem.category)} · {DESK_SLOTS.find((s) => s.id === selectedItem.slot)?.label}
              </span>
              <h3 className="m-0 text-base font-extrabold">{selectedItem.name}</h3>
              <p className="m-0 mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedItem.description}
              </p>
              <p className="m-0 mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                解放条件: {getUnlockConditionLabel(selectedItem)}
              </p>
              <p className="m-0 mt-0.5 text-[10px] font-mono text-slate-400">
                ID: {selectedItem.id}
              </p>
            </div>
          </div>
        </div>
      )}

      <PublicMobileTabBar active="gallery" />
    </div>
  );
}
