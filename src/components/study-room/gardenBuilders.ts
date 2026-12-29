import * as THREE from 'three';
import { createSoftBoxGeometry } from './geometryBuilders';
import type { StudyRoomTimeMode, StudyRoomTimePreset } from './types';

export interface SurroundingGardenParams {
  mainMinX: number;
  mainMaxX: number;
  mainMinZ: number;
  mainMaxZ: number;
  wingMinX: number;
  wingMaxX: number;
  wingMinZ: number;
  wingMaxZ: number;
  frontStepX: number;
  plinthMat: THREE.Material;
  isDark: boolean;
}

export interface SurroundingGardenResult {
  group: THREE.Group;
  updateColors: (preset: StudyRoomTimePreset, colorAlpha: number) => void;
  updateAmbient: (
    tSec: number,
    preset: StudyRoomTimePreset,
    prefersReducedMotion: boolean
  ) => void;
  gardenBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}

interface GardenPalette {
  lawn: string;
  lawnSide: string;
  leafDeep: string;
  leafMid: string;
  leafLime: string;
  cypressDeep: string;
  cypressMid: string;
  blossomPink: string;
  blossomCream: string;
  flowerYellow: string;
  flowerPink: string;
  flowerWhite: string;
  trunk: string;
  pebble: string;
  shadowOpacity: number;
}

const GARDEN_PALETTES: Record<StudyRoomTimeMode, GardenPalette> = {
  dawn: {
    lawn: '#82AB72',
    lawnSide: '#668C58',
    leafDeep: '#477854',
    leafMid: '#639864',
    leafLime: '#87B874',
    cypressDeep: '#35604A',
    cypressMid: '#4C7E5F',
    blossomPink: '#F5B5C5',
    blossomCream: '#FFF0E6',
    flowerYellow: '#F2C65A',
    flowerPink: '#F09BB4',
    flowerWhite: '#FFF3E8',
    trunk: '#785D47',
    pebble: '#DCD3C5',
    shadowOpacity: 0.24,
  },
  morning: {
    lawn: '#8EBC74',
    lawnSide: '#709B59',
    leafDeep: '#4E8857',
    leafMid: '#69A367',
    leafLime: '#8BC277',
    cypressDeep: '#386B4E',
    cypressMid: '#4E885F',
    blossomPink: '#F8BDD0',
    blossomCream: '#FFF8EE',
    flowerYellow: '#F7CC4D',
    flowerPink: '#F593B4',
    flowerWhite: '#FFFBF0',
    trunk: '#7E6149',
    pebble: '#E5DDD0',
    shadowOpacity: 0.26,
  },
  day: {
    lawn: '#8BB872',
    lawnSide: '#6F9958',
    leafDeep: '#4E8857',
    leafMid: '#69A367',
    leafLime: '#87BC76',
    cypressDeep: '#35664B',
    cypressMid: '#4A825C',
    blossomPink: '#F7B7CC',
    blossomCream: '#FFF6EB',
    flowerYellow: '#F7C948',
    flowerPink: '#F48FB1',
    flowerWhite: '#FFF8E7',
    trunk: '#7D6048',
    pebble: '#E3DACE',
    shadowOpacity: 0.28,
  },
  sunset: {
    lawn: '#88A662',
    lawnSide: '#69854B',
    leafDeep: '#4B7647',
    leafMid: '#6B9455',
    leafLime: '#9AB868',
    cypressDeep: '#365A3F',
    cypressMid: '#4E774E',
    blossomPink: '#F6AEAC',
    blossomCream: '#FFE9D1',
    flowerYellow: '#F7BC43',
    flowerPink: '#EF8B9C',
    flowerWhite: '#FFEED8',
    trunk: '#7A563E',
    pebble: '#E2D0BA',
    shadowOpacity: 0.30,
  },
  evening: {
    lawn: '#406149',
    lawnSide: '#2E4735',
    leafDeep: '#2C4E3D',
    leafMid: '#3C664C',
    leafLime: '#517E5D',
    cypressDeep: '#224034',
    cypressMid: '#305543',
    blossomPink: '#B07B8E',
    blossomCream: '#C8B8BE',
    flowerYellow: '#BA9B4D',
    flowerPink: '#B5748D',
    flowerWhite: '#D2CCC4',
    trunk: '#4E3E33',
    pebble: '#7B8288',
    shadowOpacity: 0.22,
  },
  night: {
    lawn: '#35543E',
    lawnSide: '#263D2D',
    leafDeep: '#244133',
    leafMid: '#325641',
    leafLime: '#446D50',
    cypressDeep: '#1C342B',
    cypressMid: '#284639',
    blossomPink: '#8E667A',
    blossomCream: '#A69AA4',
    flowerYellow: '#9A8245',
    flowerPink: '#936076',
    flowerWhite: '#B2B0AC',
    trunk: '#40342C',
    pebble: '#636D76',
    shadowOpacity: 0.18,
  },
};

function pseudoRandom(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * 柔らかい放射グラデーションの接地シャドウテクスチャを生成する。
 */
function createSoftDiscShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.06,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(20, 34, 24, 0.72)');
    grad.addColorStop(0.55, 'rgba(20, 34, 24, 0.28)');
    grad.addColorStop(1, 'rgba(20, 34, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 3本の傾斜ブレードを束ねた有機的なローポリ草むらクラスタジオメトリ。
 */
function createGrassClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const blades: Array<{ angle: number; tilt: number; height: number; width: number; ox: number; oz: number }> = [
    { angle: 0.0, tilt: 0.06, height: 0.22, width: 0.052, ox: -0.025, oz: 0.015 },
    { angle: 2.09, tilt: 0.08, height: 0.18, width: 0.048, ox: 0.028, oz: 0.012 },
    { angle: 4.18, tilt: 0.07, height: 0.20, width: 0.046, ox: 0.0, oz: -0.028 },
  ];

  for (const b of blades) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const hw = b.width * 0.5;

    // ベース左右
    const x0 = b.ox - cos * hw;
    const z0 = b.oz - sin * hw;
    const x1 = b.ox + cos * hw;
    const z1 = b.oz + sin * hw;

    // 先端（外側へわずかに傾く）
    const tx = b.ox + sin * b.tilt;
    const tz = b.oz - cos * b.tilt;
    const ty = b.height;

    // 表面・裏面（DoubleSide不要で軽量＆正しい法線）
    positions.push(x0, 0, z0, x1, 0, z1, tx, ty, tz);
    positions.push(x1, 0, z1, x0, 0, z0, tx, ty, tz);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建物周囲のL字型サマーメドウガーデンを構築する。
 * - 3矩形の完全排他分割（Z-fightingゼロ）
 * - 3種類のローポリ樹木（テーパーサイプレス／多層ブロードリーフオーク／花木）
 * - 3トーンの有機的な低木クラスター20株
 * - InstancedMesh 草むらクラスタ80+株 ＆ 野花・花びらドット
 * - 接地ソフトシャドウディスク・飛び石3枚・小石
 */
export function buildSurroundingGarden(
  params: SurroundingGardenParams
): SurroundingGardenResult {
  const {
    mainMinX,
    mainMaxX,
    mainMinZ,
    mainMaxZ,
    wingMinX,
    wingMaxX,
    wingMinZ,
    wingMaxZ,
    frontStepX,
    plinthMat,
    isDark,
  } = params;

  const group = new THREE.Group();
  group.name = 'surroundingGarden';

  const gardenPad = 1.65;
  const gardenTopY = -0.53;
  const gardenBotY = -0.70;
  const trimBotY = -0.82;

  const gardenMinX = mainMinX - gardenPad;
  const gardenMaxX = wingMaxX + gardenPad;
  const gardenMinZ = wingMinZ - gardenPad;
  const gardenMaxZ = mainMaxZ + gardenPad;

  const initPal = isDark ? GARDEN_PALETTES.night : GARDEN_PALETTES.day;

  // ── マテリアル群 ──
  const lawnMat = new THREE.MeshStandardMaterial({
    color: initPal.lawn,
    roughness: 0.93,
  });
  const lawnSideMat = new THREE.MeshStandardMaterial({
    color: initPal.lawnSide,
    roughness: 0.96,
  });
  const leafDeepMat = new THREE.MeshStandardMaterial({
    color: initPal.leafDeep,
    roughness: 0.87,
  });
  const leafMidMat = new THREE.MeshStandardMaterial({
    color: initPal.leafMid,
    roughness: 0.85,
  });
  const leafLimeMat = new THREE.MeshStandardMaterial({
    color: initPal.leafLime,
    roughness: 0.83,
  });
  const cypressDeepMat = new THREE.MeshStandardMaterial({
    color: initPal.cypressDeep,
    roughness: 0.89,
  });
  const cypressMidMat = new THREE.MeshStandardMaterial({
    color: initPal.cypressMid,
    roughness: 0.86,
  });
  const blossomPinkMat = new THREE.MeshStandardMaterial({
    color: initPal.blossomPink,
    roughness: 0.82,
  });
  const blossomCreamMat = new THREE.MeshStandardMaterial({
    color: initPal.blossomCream,
    roughness: 0.84,
  });
  const flowerYellowMat = new THREE.MeshStandardMaterial({
    color: initPal.flowerYellow,
    roughness: 0.78,
  });
  const flowerPinkMat = new THREE.MeshStandardMaterial({
    color: initPal.flowerPink,
    roughness: 0.78,
  });
  const flowerWhiteMat = new THREE.MeshStandardMaterial({
    color: initPal.flowerWhite,
    roughness: 0.80,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: initPal.trunk,
    roughness: 0.93,
  });
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: initPal.pebble,
    roughness: 0.90,
  });

  const shadowDiscTex = createSoftDiscShadowTexture();
  const shadowDiscMat = new THREE.MeshBasicMaterial({
    map: shadowDiscTex,
    transparent: true,
    opacity: initPal.shadowOpacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const shadowDiscGeo = new THREE.PlaneGeometry(1, 1);
  const addShadowDisc = (x: number, z: number, radiusX: number, radiusZ: number) => {
    const disc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    disc.rotation.x = -Math.PI / 2;
    disc.scale.set(radiusX * 2, radiusZ * 2, 1);
    disc.position.set(x, gardenTopY + 0.004, z);
    group.add(disc);
  };

  // ── 1. 排他分割されたL字型芝生 ＋ 玄関前アプローチ芝生エプロン ＋ 下段モス縁取り（Z-fightingゼロ） ──
  const apronHalfW = 1.15;
  const apronDepth = 1.00;
  const trimOverhang = 0.08;
  const addGardenTier = (pad: number, topY: number, botY: number, mat: THREE.Material) => {
    const h = topY - botY;
    const cy = (topY + botY) / 2;
    const addRect = (x0: number, x1: number, z0: number, z1: number) => {
      if (x1 - x0 <= 0.01 || z1 - z0 <= 0.01) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), mat);
      m.position.set((x0 + x1) / 2, cy, (z0 + z1) / 2);
      m.receiveShadow = true;
      group.add(m);
    };
    // SW: Block A 前面エリア
    addRect(mainMinX - pad, mainMaxX + pad, wingMaxZ + pad, mainMaxZ + pad);
    // MW: 背面壁と wingMaxZ+pad の間の左側帯
    addRect(mainMinX - pad, wingMinX - pad, mainMinZ - pad, wingMaxZ + pad);
    // NE: Block B ウイング全体
    addRect(wingMinX - pad, wingMaxX + pad, wingMinZ - pad, wingMaxZ + pad);
    // 玄関ステップ前のアプローチ芝生エプロン（SW矩形の前面縁に排他接続）
    const extraHalfW = pad - gardenPad;
    addRect(
      frontStepX - apronHalfW - extraHalfW,
      frontStepX + apronHalfW + extraHalfW,
      mainMaxZ + pad,
      mainMaxZ + gardenPad + apronDepth + extraHalfW
    );
  };
  addGardenTier(gardenPad, gardenTopY, gardenBotY, lawnMat);
  addGardenTier(gardenPad + trimOverhang, gardenBotY, trimBotY, lawnSideMat);

  // ── 2. 玄関ステップ前のクリーム砂飛び石（3枚）＋ 装飾小石（すべて芝生／エプロン内に厳密配置） ──
  const stoneZCenters = [
    mainMaxZ + 1.61, // [1.44, 1.78] — 3段目(1.38)と非干渉
    mainMaxZ + 2.00, // [1.83, 2.17]
    mainMaxZ + 2.38, // [2.21, 2.55] — エプロン前縁(2.65)の内側
  ];
  for (let stIdx = 0; stIdx < stoneZCenters.length; stIdx += 1) {
    const stone = new THREE.Mesh(
      createSoftBoxGeometry(0.76, 0.036, 0.34, 0.012),
      plinthMat
    );
    stone.position.set(
      frontStepX + (stIdx % 2 === 0 ? -0.07 : 0.08),
      gardenTopY + 0.021,
      stoneZCenters[stIdx]
    );
    stone.rotation.y = (stIdx - 1) * 0.04;
    stone.receiveShadow = true;
    group.add(stone);
  }

  const pebbleGeo = new THREE.DodecahedronGeometry(0.065, 0);
  const pebbles: Array<[number, number, number, number, number]> = [
    [frontStepX - 1.52, mainMaxZ + 0.92, 1.3, 0.55, 1.0],
    [frontStepX - 1.34, mainMaxZ + 1.12, 0.9, 0.50, 0.8],
    [frontStepX - 0.64, mainMaxZ + 1.58, 0.85, 0.45, 0.7],
    [frontStepX + 0.60, mainMaxZ + 1.56, 1.15, 0.52, 0.9],
    [frontStepX + 0.68, mainMaxZ + 1.98, 0.75, 0.42, 0.75],
    [frontStepX + 1.48, mainMaxZ + 0.86, 1.2, 0.55, 0.95],
    [frontStepX + 1.66, mainMaxZ + 1.08, 0.8, 0.48, 0.7],
    [frontStepX - 0.66, mainMaxZ + 2.16, 0.9, 0.48, 0.85],
    [frontStepX + 0.64, mainMaxZ + 2.38, 1.0, 0.50, 0.78],
  ];
  for (const [px, pz, sx, sy, sz] of pebbles) {
    const pb = new THREE.Mesh(pebbleGeo, pebbleMat);
    pb.position.set(px, gardenTopY + 0.022 * sy, pz);
    pb.scale.set(sx, sy, sz);
    pb.rotation.y = pseudoRandom(px * 13.7 + pz * 7.3) * Math.PI;
    pb.receiveShadow = true;
    pb.castShadow = true;
    group.add(pb);
  }

  // ── 3. 3種類のローポリ樹木（10本・正面視界100%開放） ──
  const trunkGeo = new THREE.CylinderGeometry(0.068, 0.115, 1.10, 7);
  const branchGeo = new THREE.CylinderGeometry(0.028, 0.044, 0.42, 6);
  const cypressConeGeo = new THREE.ConeGeometry(1, 1, 7);
  const dodeGeo = new THREE.DodecahedronGeometry(1, 0);
  const icoGeo = new THREE.IcosahedronGeometry(1, 0);

  // 種1: 細長テーパー・サイプレス／パイン
  const buildCypressTree = (scale: number, rotY: number) => {
    const tg = new THREE.Group();
    const tr = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.088, 0.72, 7),
      trunkMat
    );
    tr.position.y = 0.36;
    tr.castShadow = true;
    tr.receiveShadow = true;
    tg.add(tr);

    const tiers: Array<[number, number, number, number, THREE.Material]> = [
      [0.92, 0.44, 0.92, 0.0, cypressDeepMat],
      [1.36, 0.36, 0.80, 0.45, cypressMidMat],
      [1.76, 0.28, 0.68, 0.92, cypressDeepMat],
      [2.10, 0.18, 0.56, 1.38, leafLimeMat],
    ];
    for (const [cy, rad, h, ry, mat] of tiers) {
      const cone = new THREE.Mesh(cypressConeGeo, mat);
      cone.position.y = cy;
      cone.scale.set(rad, h, rad);
      cone.rotation.y = ry;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tg.add(cone);
    }
    tg.rotation.y = rotY;
    tg.scale.setScalar(scale);
    return tg;
  };

  // 種2: 多層ブロードリーフ・オーク（明るいライムのハイライト樹冠付き）
  const buildOakTree = (scale: number, rotY: number) => {
    const tg = new THREE.Group();
    const tr = new THREE.Mesh(trunkGeo, trunkMat);
    tr.position.y = 0.55;
    tr.castShadow = true;
    tr.receiveShadow = true;
    tg.add(tr);

    const b1 = new THREE.Mesh(branchGeo, trunkMat);
    b1.position.set(-0.14, 0.92, 0.06);
    b1.rotation.set(0.18, 0, 0.52);
    b1.castShadow = true;
    tg.add(b1);

    const b2 = new THREE.Mesh(branchGeo, trunkMat);
    b2.position.set(0.15, 0.90, -0.05);
    b2.rotation.set(-0.16, 0, -0.48);
    b2.castShadow = true;
    tg.add(b2);

    const lobes: Array<[number, number, number, number, number, number, THREE.Material, boolean]> = [
      [0, 1.36, 0, 0.54, 0.44, 0.50, leafDeepMat, true],
      [-0.33, 1.22, 0.22, 0.36, 0.29, 0.34, leafMidMat, false],
      [0.34, 1.26, -0.18, 0.38, 0.31, 0.35, leafMidMat, true],
      [0.08, 1.68, 0.09, 0.34, 0.27, 0.32, leafLimeMat, false],
      [-0.22, 1.56, -0.14, 0.28, 0.24, 0.27, leafLimeMat, true],
      [0.18, 1.14, 0.28, 0.26, 0.22, 0.25, leafDeepMat, false],
    ];
    for (const [lx, ly, lz, sx, sy, sz, mat, useDode] of lobes) {
      const lm = new THREE.Mesh(useDode ? dodeGeo : icoGeo, mat);
      lm.position.set(lx, ly, lz);
      lm.scale.set(sx, sy, sz);
      lm.rotation.set(lx * 0.4, lz * 0.8, 0.15);
      lm.castShadow = true;
      lm.receiveShadow = true;
      tg.add(lm);
    }
    tg.rotation.y = rotY;
    tg.scale.setScalar(scale);
    return tg;
  };

  // 種3: やさしい花咲くアクセントツリー（ピンク＆クリーム）
  const buildFloweringTree = (scale: number, rotY: number) => {
    const tg = new THREE.Group();
    const tr = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.092, 0.98, 7),
      trunkMat
    );
    tr.position.y = 0.49;
    tr.castShadow = true;
    tr.receiveShadow = true;
    tg.add(tr);

    const b1 = new THREE.Mesh(branchGeo, trunkMat);
    b1.position.set(0.11, 0.84, 0.08);
    b1.rotation.set(0.28, 0, -0.46);
    b1.castShadow = true;
    tg.add(b1);

    const lobes: Array<[number, number, number, number, number, number, THREE.Material, boolean]> = [
      [0, 1.28, 0, 0.46, 0.36, 0.44, blossomPinkMat, true],
      [-0.28, 1.16, 0.18, 0.31, 0.25, 0.30, blossomCreamMat, false],
      [0.30, 1.20, -0.14, 0.32, 0.25, 0.31, blossomPinkMat, false],
      [0.08, 1.54, 0.06, 0.28, 0.22, 0.27, blossomCreamMat, true],
      [-0.16, 1.46, -0.16, 0.23, 0.19, 0.22, blossomPinkMat, false],
    ];
    for (const [lx, ly, lz, sx, sy, sz, mat, useDode] of lobes) {
      const lm = new THREE.Mesh(useDode ? dodeGeo : icoGeo, mat);
      lm.position.set(lx, ly, lz);
      lm.scale.set(sx, sy, sz);
      lm.rotation.set(lx * 0.35, ly * 0.4, -0.12);
      lm.castShadow = true;
      lm.receiveShadow = true;
      tg.add(lm);
    }
    tg.rotation.y = rotY;
    tg.scale.setScalar(scale);
    return tg;
  };

  type TreeSpec = {
    kind: 'cypress' | 'oak' | 'flower';
    x: number;
    z: number;
    scale: number;
    rotY: number;
    shadowR: number;
  };

  // 正面 interior 視界を100%開放しつつL字外縁を彩る10本
  const treeSpecs: TreeSpec[] = [
    // 西辺（窓の後ろ・左手外縁）
    { kind: 'oak', x: mainMinX - 0.98, z: 4.18, scale: 1.04, rotY: 0.4, shadowR: 0.72 },
    { kind: 'cypress', x: mainMinX - 1.06, z: 1.85, scale: 1.08, rotY: 0.9, shadowR: 0.48 },
    { kind: 'flower', x: mainMinX - 0.98, z: -0.45, scale: 0.96, rotY: 1.3, shadowR: 0.62 },
    { kind: 'oak', x: mainMinX - 0.94, z: -2.68, scale: 1.18, rotY: 2.1, shadowR: 0.80 },
    // 北西・北辺
    { kind: 'cypress', x: -5.45, z: mainMinZ - 0.94, scale: 1.12, rotY: 0.5, shadowR: 0.50 },
    { kind: 'oak', x: -2.18, z: mainMinZ - 0.96, scale: 0.98, rotY: 1.8, shadowR: 0.68 },
    { kind: 'cypress', x: 1.85, z: wingMinZ - 0.95, scale: 1.14, rotY: 2.4, shadowR: 0.52 },
    // 北東・東辺
    { kind: 'oak', x: wingMaxX + 0.98, z: -4.25, scale: 1.16, rotY: 0.7, shadowR: 0.78 },
    { kind: 'cypress', x: wingMaxX + 0.95, z: -1.15, scale: 1.02, rotY: 1.5, shadowR: 0.46 },
    // 右手前アクセント花木（エントランス脇の控えめな彩り）
    { kind: 'flower', x: mainMaxX + 1.02, z: 4.48, scale: 0.90, rotY: -0.6, shadowR: 0.58 },
  ];

  for (const spec of treeSpecs) {
    const tree =
      spec.kind === 'cypress'
        ? buildCypressTree(spec.scale, spec.rotY)
        : spec.kind === 'oak'
          ? buildOakTree(spec.scale, spec.rotY)
          : buildFloweringTree(spec.scale, spec.rotY);
    tree.position.set(spec.x, gardenTopY, spec.z);
    group.add(tree);
    addShadowDisc(spec.x, spec.z, spec.shadowR, spec.shadowR);
  }

  // ── 4. 3トーン有機的な低木（20株） ──
  const shrubLeafMats = [leafDeepMat, leafMidMat, leafLimeMat];
  const shrubs: Array<[number, number, number]> = [
    // 西辺
    [mainMinX - 0.86, 5.45, 0.92],
    [mainMinX - 0.82, 2.92, 0.82],
    [mainMinX - 0.84, 0.72, 0.88],
    [mainMinX - 0.88, -1.62, 0.98],
    // 手前（Block A 前縁・玄関ステップを避ける）
    [-6.65, mainMaxZ + 0.96, 0.90],
    [-5.02, mainMaxZ + 1.04, 0.80],
    [-3.22, mainMaxZ + 0.94, 0.74],
    [-2.22, mainMaxZ + 1.04, 0.64],
    [1.30, mainMaxZ + 0.98, 0.82],
    // 内角・東寄り中庭縁
    [2.16, 3.12, 0.84],
    [2.24, 1.88, 0.76],
    [3.28, wingMaxZ + 0.92, 0.96],
    [4.48, wingMaxZ + 1.04, 0.72],
    [5.68, wingMaxZ + 0.96, 0.88],
    [7.42, wingMaxZ + 0.92, 0.94],
    // 東辺
    [wingMaxX + 0.86, -2.72, 1.00],
    [wingMaxX + 0.90, -5.25, 0.82],
    // 北辺
    [4.95, wingMinZ - 0.86, 0.92],
    [7.15, wingMinZ - 0.88, 0.76],
    [-3.85, mainMinZ - 0.86, 0.84],
  ];

  shrubs.forEach(([sx, sz, sc], idx) => {
    const sg = new THREE.Group();
    const mainMat = shrubLeafMats[idx % 3];
    const subMat = shrubLeafMats[(idx + 1) % 3];

    const mainPuff = new THREE.Mesh(dodeGeo, mainMat);
    mainPuff.position.set(0, 0.17 * sc, 0);
    mainPuff.scale.set(0.32 * sc, 0.22 * sc, 0.28 * sc);
    mainPuff.rotation.y = pseudoRandom(idx * 5.1) * Math.PI;
    mainPuff.castShadow = true;
    mainPuff.receiveShadow = true;
    sg.add(mainPuff);

    const sideSign = idx % 2 === 0 ? 1 : -1;
    const subPuff = new THREE.Mesh(icoGeo, subMat);
    subPuff.position.set(sideSign * 0.20 * sc, 0.12 * sc, -sideSign * 0.08 * sc);
    subPuff.scale.set(0.21 * sc, 0.16 * sc, 0.19 * sc);
    subPuff.rotation.y = pseudoRandom(idx * 9.7) * Math.PI;
    subPuff.castShadow = true;
    subPuff.receiveShadow = true;
    sg.add(subPuff);

    sg.position.set(sx, gardenTopY, sz);
    group.add(sg);
    addShadowDisc(sx + sideSign * 0.05 * sc, sz, 0.42 * sc, 0.36 * sc);
  });

  // ── L字芝生内外判定ヘルパー ──
  const isInsideGardenL = (x: number, z: number) => {
    const inSW =
      x >= mainMinX - gardenPad + 0.22 &&
      x <= mainMaxX + gardenPad - 0.22 &&
      z >= wingMaxZ + gardenPad - 0.05 &&
      z <= mainMaxZ + gardenPad - 0.22;
    const inMW =
      x >= mainMinX - gardenPad + 0.22 &&
      x <= wingMinX - gardenPad + 0.05 &&
      z >= mainMinZ - gardenPad + 0.22 &&
      z <= wingMaxZ + gardenPad + 0.05;
    const inNE =
      x >= wingMinX - gardenPad + 0.22 &&
      x <= wingMaxX + gardenPad - 0.22 &&
      z >= wingMinZ - gardenPad + 0.22 &&
      z <= wingMaxZ + gardenPad - 0.22;
    return inSW || inMW || inNE;
  };

  const isBlockedByBuildingOrSteps = (x: number, z: number) => {
    const insideBlockA =
      x > mainMinX - 0.46 &&
      x < mainMaxX + 0.46 &&
      z > mainMinZ - 0.46 &&
      z < mainMaxZ + 0.46;
    const insideBlockB =
      x > wingMinX - 0.46 &&
      x < wingMaxX + 0.46 &&
      z > wingMinZ - 0.46 &&
      z < wingMaxZ + 0.46;
    const insideSteps =
      x > frontStepX - 1.75 &&
      x < frontStepX + 1.75 &&
      z > mainMaxZ &&
      z < mainMaxZ + 2.95;
    return insideBlockA || insideBlockB || insideSteps;
  };

  // ── 5. InstancedMesh 草ブレードクラスタ（84株・疑似乱数ジッター） ──
  const grassGeo = createGrassClusterGeometry();
  const grassTarget = 84;
  const grassInst = new THREE.InstancedMesh(grassGeo, leafMidMat, grassTarget);
  const dummy = new THREE.Object3D();
  let placedGrass = 0;
  for (let k = 0; k < 720 && placedGrass < grassTarget; k += 1) {
    const rx = gardenMinX + 0.26 + pseudoRandom(k * 3.1 + 1.7) * (gardenMaxX - gardenMinX - 0.52);
    const rz = gardenMinZ + 0.26 + pseudoRandom(k * 3.7 + 2.3) * (gardenMaxZ - gardenMinZ - 0.52);
    if (!isInsideGardenL(rx, rz) || isBlockedByBuildingOrSteps(rx, rz)) continue;
    const angle = pseudoRandom(k * 5.3 + 4.1) * Math.PI * 2;
    const sc = 0.72 + pseudoRandom(k * 7.9 + 6.3) * 0.68;
    dummy.position.set(rx, gardenTopY, rz);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(sc, sc * (0.85 + pseudoRandom(k * 11.3) * 0.38), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placedGrass, dummy.matrix);
    placedGrass += 1;
  }
  grassInst.count = placedGrass;
  grassInst.instanceMatrix.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  // ── 6. InstancedMesh 小さな野花・花びらドット（低木＆芝生縁に寄り添う3色） ──
  const flowerGeo = new THREE.IcosahedronGeometry(0.044, 0);
  const flowerBuckets: Array<Array<[number, number, number]>> = [[], [], []];

  // 低木のそばに小さな花クラスターを添える
  shrubs.forEach(([sx, sz, sc], idx) => {
    const count = idx % 2 === 0 ? 3 : 2;
    for (let f = 0; f < count; f += 1) {
      const ang = pseudoRandom(idx * 17.3 + f * 4.7) * Math.PI * 2;
      const dist = 0.32 * sc + pseudoRandom(idx * 13.1 + f * 8.9) * 0.28;
      const fx = sx + Math.cos(ang) * dist;
      const fz = sz + Math.sin(ang) * dist;
      if (!isInsideGardenL(fx, fz) || isBlockedByBuildingOrSteps(fx, fz)) continue;
      const fScale = 0.78 + pseudoRandom(idx * 23.7 + f * 6.1) * 0.56;
      const bucket = (idx + f) % 3;
      flowerBuckets[bucket].push([fx, fz, fScale]);
    }
  });

  // 芝生エッジにも数輪ずつ散らす
  for (let k = 0; k < 220; k += 1) {
    const fx = gardenMinX + 0.32 + pseudoRandom(k * 19.3 + 31.1) * (gardenMaxX - gardenMinX - 0.64);
    const fz = gardenMinZ + 0.32 + pseudoRandom(k * 29.7 + 17.9) * (gardenMaxZ - gardenMinZ - 0.64);
    if (!isInsideGardenL(fx, fz) || isBlockedByBuildingOrSteps(fx, fz)) continue;
    const bucket = k % 3;
    if (flowerBuckets[bucket].length >= 32) continue;
    const fScale = 0.72 + pseudoRandom(k * 37.1) * 0.55;
    flowerBuckets[bucket].push([fx, fz, fScale]);
  }

  const flowerMats = [flowerYellowMat, flowerPinkMat, flowerWhiteMat];
  flowerBuckets.forEach((pts, bIdx) => {
    if (pts.length === 0) return;
    const inst = new THREE.InstancedMesh(flowerGeo, flowerMats[bIdx], pts.length);
    pts.forEach(([fx, fz, sc], i) => {
      dummy.position.set(fx, gardenTopY + 0.036 * sc, fz);
      dummy.rotation.set(0, pseudoRandom(i * 7.7 + bIdx * 3.3) * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.15, sc * 0.68, sc * 1.15);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // ── 7. 遊び心：昼の蝶（3羽・パステル8の字飛行）＆ 夜のホタル（14匹・やわらかな明滅） ──
  interface ButterflyRuntime {
    root: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
  }
  const butterflyWingGeo = new THREE.PlaneGeometry(0.11, 0.08);
  const butterflyBodyMat = new THREE.MeshBasicMaterial({ color: '#4A3F35' });
  const butterflyColors = ['#FFE07A', '#A9DCFF', '#FFB8D2'];
  const butterflyCenters: Array<[number, number, number, number, number, number]> = [
    [frontStepX + 1.45, gardenTopY + 1.05, mainMaxZ + 1.15, 0.85, 0.55, 0.72],
    [wingMaxX + 0.55, gardenTopY + 1.35, -2.55, 0.65, 0.88, 0.64],
    [mainMinX - 0.55, gardenTopY + 1.25, 2.25, 0.58, 0.92, 0.58],
  ];
  const butterflies: ButterflyRuntime[] = butterflyCenters.map(
    ([cx, cy, cz, rx, rz, speed], i) => {
      const root = new THREE.Group();
      const wingMat = new THREE.MeshBasicMaterial({
        color: butterflyColors[i % butterflyColors.length],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isDark ? 0 : 0.95,
      });
      const wingL = new THREE.Mesh(butterflyWingGeo, wingMat);
      wingL.position.x = -0.05;
      wingL.rotation.x = -Math.PI / 2;
      root.add(wingL);

      const wingR = new THREE.Mesh(butterflyWingGeo, wingMat);
      wingR.position.x = 0.05;
      wingR.rotation.x = -Math.PI / 2;
      root.add(wingR);

      const bBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.09, 5),
        butterflyBodyMat
      );
      bBody.rotation.x = Math.PI / 2;
      root.add(bBody);

      root.position.set(cx, cy, cz);
      root.visible = !isDark;
      group.add(root);

      return {
        root,
        wingL,
        wingR,
        cx,
        cy,
        cz,
        rx,
        rz,
        speed,
        phase: i * 2.1,
      };
    }
  );

  interface FireflyRuntime {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    bx: number;
    by: number;
    bz: number;
    phase: number;
    freq: number;
  }
  const fireflyGeo = new THREE.SphereGeometry(0.036, 6, 5);
  const fireflies: FireflyRuntime[] = [];
  for (let i = 0; i < 14; i += 1) {
    const sh = shrubs[(i * 3) % shrubs.length];
    const ang = pseudoRandom(i * 11.7 + 2.3) * Math.PI * 2;
    const dist = 0.25 + pseudoRandom(i * 7.3 + 5.1) * 0.45;
    const bx = sh[0] + Math.cos(ang) * dist;
    const by = gardenTopY + 0.48 + pseudoRandom(i * 13.9) * 0.72;
    const bz = sh[1] + Math.sin(ang) * dist;
    const mat = new THREE.MeshBasicMaterial({
      color: '#FFE58F',
      transparent: true,
      opacity: isDark ? 0.65 : 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(fireflyGeo, mat);
    mesh.position.set(bx, by, bz);
    mesh.visible = isDark;
    group.add(mesh);
    fireflies.push({
      mesh,
      mat,
      bx,
      by,
      bz,
      phase: pseudoRandom(i * 19.1) * Math.PI * 2,
      freq: 1.4 + pseudoRandom(i * 23.3) * 1.1,
    });
  }

  const updateAmbient = (
    tSec: number,
    preset: StudyRoomTimePreset,
    prefersReducedMotion: boolean
  ) => {
    const nightMode = preset.mode === 'evening' || preset.mode === 'night' || preset.isDarkSurface;
    const showButterflies = !nightMode && !prefersReducedMotion;
    const showFireflies = nightMode;

    for (const bf of butterflies) {
      bf.root.visible = showButterflies;
      if (!showButterflies) continue;
      const u = tSec * bf.speed + bf.phase;
      const nx = bf.cx + Math.sin(u) * bf.rx;
      const nz = bf.cz + Math.sin(u * 2.0) * 0.5 * bf.rz;
      const ny = bf.cy + Math.sin(u * 1.7 + 0.6) * 0.24;
      const dx = Math.cos(u) * bf.rx;
      const dz = Math.cos(u * 2.0) * bf.rz;
      bf.root.position.set(nx, ny, nz);
      bf.root.rotation.y = Math.atan2(dx, dz);
      const flap = Math.sin(tSec * 14.0 + bf.phase) * 0.72;
      bf.wingL.rotation.z = flap;
      bf.wingR.rotation.z = -flap;
    }

    for (const ff of fireflies) {
      ff.mesh.visible = showFireflies;
      if (!showFireflies) continue;
      if (prefersReducedMotion) {
        ff.mesh.position.set(ff.bx, ff.by, ff.bz);
        ff.mat.opacity = 0.55;
      } else {
        const u = tSec * 0.8 + ff.phase;
        ff.mesh.position.set(
          ff.bx + Math.sin(u * 0.9) * 0.18,
          ff.by + Math.sin(u * 1.3) * 0.14,
          ff.bz + Math.cos(u * 0.75) * 0.18
        );
        const pulse = 0.22 + 0.72 * (0.5 + 0.5 * Math.sin(tSec * ff.freq + ff.phase));
        ff.mat.opacity = preset.mode === 'night' ? pulse : pulse * 0.78;
      }
    }
  };

  // ── 6時間帯モードのスムーズ補間 ──
  const tmpColor = new THREE.Color();
  const updateColors = (preset: StudyRoomTimePreset, colorAlpha: number) => {
    const pal = GARDEN_PALETTES[preset.mode] ?? (preset.isDarkSurface ? GARDEN_PALETTES.night : GARDEN_PALETTES.day);
    lawnMat.color.lerp(tmpColor.set(pal.lawn), colorAlpha);
    lawnSideMat.color.lerp(tmpColor.set(pal.lawnSide), colorAlpha);
    leafDeepMat.color.lerp(tmpColor.set(pal.leafDeep), colorAlpha);
    leafMidMat.color.lerp(tmpColor.set(pal.leafMid), colorAlpha);
    leafLimeMat.color.lerp(tmpColor.set(pal.leafLime), colorAlpha);
    cypressDeepMat.color.lerp(tmpColor.set(pal.cypressDeep), colorAlpha);
    cypressMidMat.color.lerp(tmpColor.set(pal.cypressMid), colorAlpha);
    blossomPinkMat.color.lerp(tmpColor.set(pal.blossomPink), colorAlpha);
    blossomCreamMat.color.lerp(tmpColor.set(pal.blossomCream), colorAlpha);
    flowerYellowMat.color.lerp(tmpColor.set(pal.flowerYellow), colorAlpha);
    flowerPinkMat.color.lerp(tmpColor.set(pal.flowerPink), colorAlpha);
    flowerWhiteMat.color.lerp(tmpColor.set(pal.flowerWhite), colorAlpha);
    trunkMat.color.lerp(tmpColor.set(pal.trunk), colorAlpha);
    pebbleMat.color.lerp(tmpColor.set(pal.pebble), colorAlpha);
    shadowDiscMat.opacity += (pal.shadowOpacity - shadowDiscMat.opacity) * colorAlpha;
  };

  return {
    group,
    updateColors,
    updateAmbient,
    gardenBounds: {
      minX: gardenMinX,
      maxX: gardenMaxX,
      minZ: gardenMinZ,
      maxZ: mainMaxZ + gardenPad + apronDepth + trimOverhang,
    },
  };
}
