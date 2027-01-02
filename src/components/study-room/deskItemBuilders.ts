import * as THREE from 'three';
import { getDeskItemById, type DeskLevel } from '../../lib/study-desk';
import { buildDeskLamp } from './geometryBuilders';
import {
  getCachedNormalizedModelClone,
  loadNormalizedModelClone,
} from './modelAssetLoader';
import {
  createVoxelBuildContext,
  getVoxelItemBuilder,
  getVoxelLampBuilder,
  registerVoxelItemBuilders,
  type DeskAnimatedNode,
} from './deskItemRegistry';
import './deskItemPack2';

export type { DeskAnimatedNode };

/**
 * 共有リソース (userData.shared === true) を除外して安全に破棄する
 */
export function disposeNonSharedObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry && !obj.geometry.userData?.shared) {
        geometries.add(obj.geometry);
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (!m.userData?.shared) {
          materials.add(m);
        }
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

/**
 * ボクセル部品配置用ヘルパー
 */
function vx(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  options?: { rx?: number; ry?: number; rz?: number; cast?: boolean }
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  if (options?.rx) mesh.rotation.x = options.rx;
  if (options?.ry) mesh.rotation.y = options.ry;
  if (options?.rz) mesh.rotation.z = options.rz;
  mesh.castShadow = options?.cast ?? true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeMat(
  color: string,
  opts?: { roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; transparent?: boolean; opacity?: number }
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.78,
    metalness: opts?.metalness ?? 0.04,
    ...(opts?.emissive
      ? {
          emissive: new THREE.Color(opts.emissive),
          emissiveIntensity: opts.emissiveIntensity ?? 0.45,
        }
      : {}),
    ...(opts?.transparent ? { transparent: true, opacity: opts.opacity ?? 0.72 } : {}),
  });
}

function collectAnimatedNodes(root: THREE.Object3D): DeskAnimatedNode[] {
  const nodes: DeskAnimatedNode[] = [];
  root.traverse((obj) => {
    const kind = obj.userData?.animateKind as DeskAnimatedNode['kind'] | undefined;
    if (!kind) return;
    nodes.push({
      object: obj,
      kind,
      baseX: obj.position.x,
      baseY: obj.position.y,
      baseZ: obj.position.z,
      speed: typeof obj.userData.animSpeed === 'number' ? obj.userData.animSpeed : 1,
      amp: typeof obj.userData.animAmp === 'number' ? obj.userData.animAmp : 0.015,
      phase: typeof obj.userData.animPhase === 'number' ? obj.userData.animPhase : 0,
    });
  });
  return nodes;
}

/**
 * 共通アニメーション更新（StudyRoom3D / VoxelItemPreview 両用）
 */
export function updateDeskAnimatedNodes(nodes: DeskAnimatedNode[], tSec: number): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    const spd = n.speed ?? 1;
    const amp = n.amp ?? 0.015;
    const ph = n.phase ?? 0;
    if (n.kind === 'spin-y') {
      n.object.rotation.y = tSec * spd + ph;
    } else if (n.kind === 'spin-slow') {
      n.object.rotation.y = tSec * 0.45 * spd + ph;
      n.object.rotation.x = Math.sin(tSec * 0.6 + ph) * 0.08;
    } else if (n.kind === 'orbit') {
      n.object.rotation.y = tSec * spd + ph;
    } else if (n.kind === 'bob') {
      n.object.position.y = (n.baseY ?? 0) + Math.sin(tSec * spd * 1.8 + ph) * amp;
    } else if (n.kind === 'swim') {
      const ang = tSec * spd * 1.2 + ph;
      n.object.position.x = (n.baseX ?? 0) + Math.sin(ang) * amp;
      n.object.position.z = (n.baseZ ?? 0) + Math.cos(ang) * amp * 0.5;
      n.object.rotation.y = Math.cos(ang) > 0 ? 0 : Math.PI;
    } else if (n.kind === 'wiggle') {
      n.object.rotation.z = Math.sin(tSec * spd * 2.4 + ph) * amp;
    } else if (n.kind === 'cradle-left') {
      // ニュートンのゆりかご（左端球）：半周期だけ外側（-X方向 = 負のZ回転）へ振り上げ、衝突時は0で停止
      const s = Math.sin(tSec * spd * 2.4 + ph);
      n.object.rotation.z = s > 0 ? -s * amp : 0;
    } else if (n.kind === 'cradle-right') {
      // ニュートンのゆりかご（右端球）：逆の半周期だけ外側（+X方向 = 正のZ回転）へ振り上げ、衝突時は0で停止
      const s = Math.sin(tSec * spd * 2.4 + ph);
      n.object.rotation.z = s < 0 ? -s * amp : 0;
    } else if (n.kind === 'pulse') {
      const mesh = n.object as THREE.Mesh;
      const mat = mesh.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.emissiveIntensity = 0.45 + (Math.sin(tSec * spd * 2.1 + ph) * 0.5 + 0.5) * 0.45;
      }
    }
  }
}

/**
 * 全38種の小物・シンボル飾りをハイクオリティな多層ボクセル造形で構築する
 * 原点 y = 0 が接地面。
 */
export function buildVoxelDeskItem(
  itemId: string,
  unitBoxGeo: THREE.BufferGeometry,
  onModelLoaded?: () => void
): { group: THREE.Group; animatedNodes: DeskAnimatedNode[] } {
  const g = new THREE.Group();
  const box = unitBoxGeo;

  // 外部 .glb (Draco可) / .vox モデルが指定されている場合は優先ロード（未ロード時は既存プロシージャルで即描画）
  const itemDef = getDeskItemById(itemId);
  if (itemDef?.model) {
    const cached = getCachedNormalizedModelClone(itemDef.model);
    if (cached) {
      g.add(cached);
      return { group: g, animatedNodes: collectAnimatedNodes(g) };
    }
    const modelSpec = itemDef.model;
    void loadNormalizedModelClone(modelSpec).then((loaded) => {
      if (!loaded || !g.parent) return;
      while (g.children.length > 0) {
        const ch = g.children[0];
        disposeNonSharedObjectTree(ch);
        g.remove(ch);
      }
      g.add(loaded);
      onModelLoaded?.();
    });
  }

  // 拡張レジストリに登録されたカスタムビルダーを優先実行（新アイテム追加時の拡張ポイント）
  const registered = getVoxelItemBuilder(itemId);
  if (registered) {
    const ctx = createVoxelBuildContext(unitBoxGeo);
    registered(g, ctx);
    return { group: g, animatedNodes: collectAnimatedNodes(g) };
  }

  const woodDark = makeMat('#664C3A', { roughness: 0.86 });
  const woodMid = makeMat('#9B7553', { roughness: 0.82 });
  const woodLight = makeMat('#D9C3A3', { roughness: 0.80 });
  const brass = makeMat('#CFA85E', { roughness: 0.36, metalness: 0.52 });
  const gold = makeMat('#E5BD67', { roughness: 0.30, metalness: 0.58 });
  const cream = makeMat('#F5EFE4', { roughness: 0.82 });
  const slate = makeMat('#4A5B6E', { roughness: 0.68, metalness: 0.14 });
  const glass = makeMat('#DCEEF5', { roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.42 });

  switch (itemId) {
    // ────────── 国語 ──────────
    case 'jp_left_fountain_pen': {
      // 木製トレイ＋藍のインク瓶＋斜め立て万年筆
      vx(g, box, woodLight, 0.18, 0.014, 0.12, 0, 0.007, 0);
      vx(g, box, makeMat('#243B64', { roughness: 0.34, metalness: 0.1 }), 0.068, 0.056, 0.068, -0.036, 0.042, -0.006);
      vx(g, box, makeMat('#1D2F52', { roughness: 0.4 }), 0.044, 0.014, 0.044, -0.036, 0.077, -0.006);
      vx(g, box, brass, 0.038, 0.018, 0.038, -0.036, 0.093, -0.006);
      vx(g, box, cream, 0.048, 0.024, 0.004, -0.036, 0.042, 0.030);
      // ペンスタンド＆万年筆
      vx(g, box, woodDark, 0.044, 0.024, 0.044, 0.046, 0.026, 0.010);
      const pen = new THREE.Group();
      pen.position.set(0.046, 0.038, 0.010);
      pen.rotation.z = -0.34;
      vx(pen, box, makeMat('#1F2D45', { roughness: 0.42 }), 0.018, 0.135, 0.018, 0, 0.072, 0);
      vx(pen, box, gold, 0.020, 0.014, 0.020, 0, 0.028, 0);
      vx(pen, box, gold, 0.012, 0.024, 0.008, 0, 0.008, 0);
      vx(pen, box, gold, 0.006, 0.045, 0.008, 0.012, 0.11, 0);
      g.add(pen);
      break;
    }
    case 'jp_sym_sakura_bonsai': {
      // 陶鉢＋幹の曲がり＋3層の淡い桜花クラスター＋散り花弁
      vx(g, box, makeMat('#4F5D66', { roughness: 0.84 }), 0.18, 0.056, 0.14, 0, 0.028, 0);
      vx(g, box, makeMat('#657680', { roughness: 0.82 }), 0.196, 0.014, 0.156, 0, 0.058, 0);
      vx(g, box, makeMat('#5A4636', { roughness: 0.94 }), 0.16, 0.012, 0.12, 0, 0.062, 0);
      // 曲がった幹と枝
      vx(g, box, woodDark, 0.036, 0.075, 0.036, -0.02, 0.095, 0);
      vx(g, box, woodDark, 0.028, 0.085, 0.028, 0.008, 0.155, 0.006, { rz: -0.35 });
      vx(g, box, woodDark, 0.022, 0.062, 0.022, -0.036, 0.145, -0.012, { rz: 0.45 });
      vx(g, box, woodDark, 0.022, 0.055, 0.022, 0.050, 0.185, 0.008, { rz: -0.58 });
      // 桜の花冠（3色グラデーション）
      const pink1 = makeMat('#F2B8C6', { roughness: 0.84 });
      const pink2 = makeMat('#E899AD', { roughness: 0.84 });
      const pink3 = makeMat('#FAE0E6', { roughness: 0.82 });
      vx(g, box, pink2, 0.13, 0.052, 0.11, -0.048, 0.188, -0.01);
      vx(g, box, pink1, 0.095, 0.040, 0.085, -0.052, 0.222, -0.014);
      vx(g, box, pink1, 0.145, 0.056, 0.125, 0.045, 0.222, 0.012);
      vx(g, box, pink3, 0.105, 0.040, 0.095, 0.038, 0.262, 0.008);
      vx(g, box, pink2, 0.088, 0.036, 0.080, 0.098, 0.198, -0.01);
      // 鉢土に落ちた花びら
      vx(g, box, pink3, 0.016, 0.006, 0.016, 0.045, 0.070, 0.032, { cast: false });
      vx(g, box, pink1, 0.014, 0.006, 0.014, -0.055, 0.070, 0.024, { cast: false });
      break;
    }
    case 'jp_rare_daruma': {
      // 座布団＋赤い丸だるま＋金眉・目・腹模様
      vx(g, box, makeMat('#5D4778', { roughness: 0.9 }), 0.13, 0.016, 0.13, 0, 0.008, 0);
      const red = makeMat('#C74040', { roughness: 0.62 });
      vx(g, box, red, 0.096, 0.086, 0.092, 0, 0.059, 0);
      vx(g, box, red, 0.080, 0.024, 0.078, 0, 0.108, 0);
      vx(g, box, cream, 0.068, 0.044, 0.012, 0, 0.074, 0.044);
      // 眉と目（片目黒入りで願掛け感）
      const ink = makeMat('#1F242C', { roughness: 0.6 });
      vx(g, box, ink, 0.022, 0.008, 0.006, -0.018, 0.086, 0.051);
      vx(g, box, ink, 0.022, 0.008, 0.006, 0.018, 0.086, 0.051);
      vx(g, box, ink, 0.014, 0.014, 0.006, -0.016, 0.072, 0.051);
      vx(g, box, cream, 0.014, 0.014, 0.005, 0.016, 0.072, 0.051);
      // 金の腹飾り
      vx(g, box, gold, 0.052, 0.010, 0.006, 0, 0.036, 0.046);
      vx(g, box, gold, 0.024, 0.016, 0.006, 0, 0.026, 0.046);
      break;
    }
    case 'jp_rare_crane': {
      // 台座＋白と金箔の立体折り鶴
      vx(g, box, woodDark, 0.14, 0.022, 0.12, 0, 0.011, 0);
      vx(g, box, brass, 0.014, 0.062, 0.014, 0, 0.053, 0);
      const crane = new THREE.Group();
      crane.position.set(0, 0.095, 0);
      crane.userData.animateKind = 'bob';
      crane.userData.animAmp = 0.012;
      crane.userData.animSpeed = 1.0;
      vx(crane, box, cream, 0.048, 0.042, 0.066, 0, 0, 0);
      vx(crane, box, gold, 0.092, 0.010, 0.048, -0.058, 0.018, -0.004, { rz: 0.42 });
      vx(crane, box, gold, 0.092, 0.010, 0.048, 0.058, 0.018, -0.004, { rz: -0.42 });
      vx(crane, box, cream, 0.016, 0.078, 0.018, 0, 0.040, 0.040, { rx: 0.32 });
      vx(crane, box, gold, 0.014, 0.014, 0.032, 0, 0.074, 0.062, { rx: 0.15 });
      vx(crane, box, cream, 0.016, 0.078, 0.018, 0, 0.038, -0.042, { rx: -0.42 });
      g.add(crane);
      break;
    }

    // ────────── 数学 ──────────
    case 'ma_right_calc': {
      // 傾き台付き関数電卓
      const calc = new THREE.Group();
      calc.position.set(0, 0.016, 0);
      calc.rotation.x = -0.22;
      vx(calc, box, makeMat('#425468', { roughness: 0.62 }), 0.125, 0.022, 0.165, 0, 0, 0);
      vx(calc, box, makeMat('#A8CADB', { roughness: 0.35, emissive: '#62A3C4', emissiveIntensity: 0.18 }), 0.098, 0.008, 0.042, 0, 0.013, -0.046);
      const keyLight = makeMat('#E8EEF2', { roughness: 0.7 });
      const keyBlue = makeMat('#4A86B8', { roughness: 0.65 });
      const keyAmber = makeMat('#D99A4E', { roughness: 0.65 });
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          const mat = c === 3 ? (r === 2 ? keyAmber : keyBlue) : keyLight;
          vx(calc, box, mat, 0.018, 0.010, 0.018, -0.036 + c * 0.024, 0.014, 0.004 + r * 0.026, { cast: false });
        }
      }
      g.add(calc);
      break;
    }
    case 'ma_sym_polyhedron': {
      // 真鍮台座＋回転する正多面体フレーム模型
      vx(g, box, woodDark, 0.15, 0.028, 0.15, 0, 0.014, 0);
      vx(g, box, brass, 0.022, 0.085, 0.022, 0, 0.070, 0);
      const poly = new THREE.Group();
      poly.position.set(0, 0.175, 0);
      poly.userData.animateKind = 'spin-slow';
      poly.userData.animSpeed = 0.8;
      const blueMat = makeMat('#4B82B8', { roughness: 0.34, metalness: 0.18 });
      const coreMat = makeMat('#A8D4F5', { roughness: 0.25, emissive: '#6AB0E8', emissiveIntensity: 0.35 });
      vx(poly, box, blueMat, 0.095, 0.095, 0.095, 0, 0, 0, { rx: 0.62, ry: 0.78 });
      vx(poly, box, brass, 0.125, 0.016, 0.125, 0, 0, 0, { rx: 0.62, ry: 0.78 });
      vx(poly, box, coreMat, 0.048, 0.048, 0.048, 0, 0, 0, { rx: 0.78, ry: 0.78 });
      g.add(poly);
      break;
    }
    case 'ma_rare_abacus': {
      // 欅枠のミニそろばん
      vx(g, box, woodDark, 0.19, 0.022, 0.088, 0, 0.011, 0);
      vx(g, box, woodMid, 0.176, 0.010, 0.012, 0, 0.025, -0.014);
      const bead = makeMat('#E3CBA3', { roughness: 0.56 });
      const rod = makeMat('#664D3B', { roughness: 0.7 });
      for (let i = 0; i < 6; i += 1) {
        const bx = -0.068 + i * 0.027;
        vx(g, box, rod, 0.006, 0.008, 0.068, bx, 0.022, 0, { cast: false });
        vx(g, box, bead, 0.018, 0.016, 0.014, bx, 0.026, -0.028, { cast: false });
        const offsetZ = i % 2 === 0 ? 0.010 : 0.024;
        vx(g, box, bead, 0.018, 0.016, 0.014, bx, 0.026, offsetZ, { cast: false });
      }
      break;
    }
    case 'ma_rare_cube': {
      // 知的な3×3カラー立体パズルキューブ
      vx(g, box, slate, 0.12, 0.016, 0.12, 0, 0.008, 0);
      const cubeGroup = new THREE.Group();
      cubeGroup.position.set(0, 0.088, 0);
      cubeGroup.rotation.set(0.35, 0.62, 0.25);
      const cPalette = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#F8FAFC', '#6366F1'];
      vx(cubeGroup, box, makeMat('#1E293B', { roughness: 0.65 }), 0.098, 0.098, 0.098, 0, 0, 0);
      let k = 0;
      for (let ix = -1; ix <= 1; ix += 2) {
        for (let iy = -1; iy <= 1; iy += 2) {
          vx(cubeGroup, box, makeMat(cPalette[(k++) % 6]), 0.042, 0.042, 0.008, ix * 0.023, iy * 0.023, 0.049, { cast: false });
          vx(cubeGroup, box, makeMat(cPalette[(k++) % 6]), 0.042, 0.008, 0.042, ix * 0.023, 0.049, iy * 0.023, { cast: false });
          vx(cubeGroup, box, makeMat(cPalette[(k++) % 6]), 0.008, 0.042, 0.042, 0.049, ix * 0.023, iy * 0.023, { cast: false });
        }
      }
      g.add(cubeGroup);
      break;
    }

    // ────────── 英語 ──────────
    case 'en_left_dictionary': {
      // 金押し背表紙の厚い革装英和辞典（2冊積み）
      const green = makeMat('#2B5D4A', { roughness: 0.72 });
      const burgundy = makeMat('#7A3642', { roughness: 0.74 });
      vx(g, box, green, 0.16, 0.052, 0.12, 0, 0.026, 0);
      vx(g, box, cream, 0.146, 0.038, 0.106, 0.006, 0.026, 0, { cast: false });
      vx(g, box, gold, 0.008, 0.010, 0.10, -0.078, 0.038, 0, { cast: false });
      vx(g, box, gold, 0.008, 0.010, 0.10, -0.078, 0.014, 0, { cast: false });
      vx(g, box, burgundy, 0.138, 0.042, 0.105, 0.008, 0.073, -0.004, { ry: 0.18 });
      vx(g, box, cream, 0.124, 0.028, 0.092, 0.012, 0.073, -0.004, { ry: 0.18, cast: false });
      vx(g, box, gold, 0.040, 0.006, 0.028, 0.008, 0.096, -0.004, { ry: 0.18, cast: false });
      break;
    }
    case 'en_sym_phonebox': {
      // ロンドン赤色電話ボックス（台座＋格子窓＋ドーム屋根）
      const red = makeMat('#B83B3B', { roughness: 0.62 });
      vx(g, box, makeMat('#5A6470', { roughness: 0.85 }), 0.15, 0.020, 0.15, 0, 0.010, 0);
      vx(g, box, red, 0.104, 0.195, 0.104, 0, 0.118, 0);
      const winGlow = makeMat('#FFF2CC', { roughness: 0.4, emissive: '#FFD68A', emissiveIntensity: 0.32 });
      vx(g, box, winGlow, 0.074, 0.124, 0.108, 0, 0.128, 0, { cast: false });
      vx(g, box, winGlow, 0.108, 0.124, 0.074, 0, 0.128, 0, { cast: false });
      // 格子桟
      vx(g, box, red, 0.010, 0.132, 0.112, 0, 0.128, 0, { cast: false });
      vx(g, box, red, 0.112, 0.132, 0.010, 0, 0.128, 0, { cast: false });
      vx(g, box, red, 0.112, 0.010, 0.112, 0, 0.128, 0, { cast: false });
      // 屋根
      vx(g, box, red, 0.116, 0.024, 0.116, 0, 0.226, 0);
      vx(g, box, red, 0.092, 0.024, 0.092, 0, 0.248, 0);
      vx(g, box, gold, 0.024, 0.016, 0.024, 0, 0.266, 0);
      break;
    }
    case 'en_rare_owl': {
      // 丸眼鏡の賢者フクロウ（止まり木付き）
      vx(g, box, woodDark, 0.11, 0.026, 0.10, 0, 0.013, 0);
      const brown = makeMat('#7B624B', { roughness: 0.86 });
      const belly = makeMat('#EDE2CF', { roughness: 0.88 });
      const eyeBg = makeMat('#FFFDF5', { roughness: 0.5 });
      const eyeInk = makeMat('#222831', { roughness: 0.5 });
      vx(g, box, brown, 0.088, 0.106, 0.078, 0, 0.078, 0);
      vx(g, box, belly, 0.056, 0.064, 0.012, 0, 0.062, 0.036, { cast: false });
      // 耳羽
      vx(g, box, brown, 0.022, 0.026, 0.024, -0.034, 0.140, 0);
      vx(g, box, brown, 0.022, 0.026, 0.024, 0.034, 0.140, 0);
      // 丸眼鏡風アイフレーム
      vx(g, box, brass, 0.032, 0.032, 0.008, -0.018, 0.108, 0.039, { cast: false });
      vx(g, box, brass, 0.032, 0.032, 0.008, 0.018, 0.108, 0.039, { cast: false });
      vx(g, box, eyeBg, 0.022, 0.022, 0.009, -0.018, 0.108, 0.040, { cast: false });
      vx(g, box, eyeBg, 0.022, 0.022, 0.009, 0.018, 0.108, 0.040, { cast: false });
      vx(g, box, eyeInk, 0.010, 0.010, 0.010, -0.018, 0.108, 0.042, { cast: false });
      vx(g, box, eyeInk, 0.010, 0.010, 0.010, 0.018, 0.108, 0.042, { cast: false });
      // くちばし
      vx(g, box, gold, 0.016, 0.016, 0.018, 0, 0.092, 0.045, { cast: false });
      break;
    }
    case 'en_rare_bigben': {
      // 石造りのミニ時計塔
      const stone = makeMat('#C8B899', { roughness: 0.86 });
      const stoneDark = makeMat('#8C785E', { roughness: 0.84 });
      vx(g, box, stoneDark, 0.14, 0.024, 0.14, 0, 0.012, 0);
      vx(g, box, stone, 0.088, 0.155, 0.088, 0, 0.100, 0);
      vx(g, box, stone, 0.102, 0.068, 0.102, 0, 0.210, 0);
      const face = makeMat('#FFF6D6', { roughness: 0.4, emissive: '#FFDF91', emissiveIntensity: 0.35 });
      vx(g, box, face, 0.056, 0.050, 0.106, 0, 0.210, 0, { cast: false });
      vx(g, box, face, 0.106, 0.050, 0.056, 0, 0.210, 0, { cast: false });
      vx(g, box, stoneDark, 0.084, 0.040, 0.084, 0, 0.264, 0);
      vx(g, box, stoneDark, 0.048, 0.048, 0.048, 0, 0.304, 0);
      vx(g, box, gold, 0.014, 0.044, 0.014, 0, 0.348, 0);
      break;
    }

    // ────────── 理科 ──────────
    case 'sc_right_flask': {
      // 三角フラスコ（層状ボクセルガラス＋ミント液体）＋ミニ試験管
      const liquid = makeMat('#5CC7B8', { roughness: 0.32, emissive: '#47B5A5', emissiveIntensity: 0.28 });
      vx(g, box, woodLight, 0.15, 0.012, 0.11, 0, 0.006, 0);
      vx(g, box, liquid, 0.092, 0.036, 0.092, -0.02, 0.030, 0);
      vx(g, box, glass, 0.096, 0.048, 0.096, -0.02, 0.036, 0);
      vx(g, box, glass, 0.068, 0.038, 0.068, -0.02, 0.079, 0);
      vx(g, box, glass, 0.038, 0.052, 0.038, -0.02, 0.124, 0);
      vx(g, box, makeMat('#8C6A50', { roughness: 0.9 }), 0.034, 0.018, 0.034, -0.02, 0.154, 0);
      // 隣の試験管
      vx(g, box, makeMat('#9B7EDE', { roughness: 0.32, emissive: '#8966D6', emissiveIntensity: 0.24 }), 0.022, 0.056, 0.022, 0.046, 0.040, 0.01);
      vx(g, box, glass, 0.026, 0.098, 0.026, 0.046, 0.061, 0.01);
      break;
    }
    case 'sc_sym_microscope': {
      // クラシックなミニ顕微鏡
      vx(g, box, slate, 0.14, 0.024, 0.16, 0, 0.012, 0);
      vx(g, box, slate, 0.044, 0.145, 0.046, 0, 0.094, -0.048);
      vx(g, box, slate, 0.096, 0.014, 0.088, 0, 0.092, 0.008);
      vx(g, box, makeMat('#AEE6E0', { roughness: 0.25, emissive: '#78CFC6', emissiveIntensity: 0.25 }), 0.064, 0.006, 0.040, 0, 0.102, 0.014, { cast: false });
      vx(g, box, brass, 0.036, 0.018, 0.056, 0, 0.154, -0.020);
      const tube = new THREE.Group();
      tube.position.set(0, 0.165, 0.012);
      tube.rotation.x = 0.24;
      vx(tube, box, cream, 0.042, 0.118, 0.042, 0, 0.018, 0);
      vx(tube, box, brass, 0.032, 0.028, 0.032, 0, 0.088, 0);
      vx(tube, box, brass, 0.024, 0.032, 0.024, 0, -0.048, 0);
      g.add(tube);
      break;
    }
    case 'sc_rare_crystal': {
      // 光る紫結晶クラスター
      vx(g, box, makeMat('#424857', { roughness: 0.9 }), 0.13, 0.026, 0.13, 0, 0.013, 0);
      const c1 = makeMat('#9E7FE3', { roughness: 0.24, emissive: '#8763D6', emissiveIntensity: 0.55 });
      const c2 = makeMat('#C7B2FA', { roughness: 0.20, emissive: '#B193F7', emissiveIntensity: 0.60 });
      const mainCrystal = vx(g, box, c1, 0.044, 0.138, 0.044, 0, 0.092, 0, { rz: 0.08 });
      mainCrystal.userData.animateKind = 'pulse';
      mainCrystal.userData.animSpeed = 0.9;
      vx(g, box, c2, 0.032, 0.098, 0.032, -0.032, 0.068, 0.016, { rz: 0.36, rx: 0.15 });
      vx(g, box, c1, 0.030, 0.082, 0.030, 0.034, 0.058, -0.012, { rz: -0.42, rx: -0.18 });
      vx(g, box, c2, 0.024, 0.060, 0.024, 0.016, 0.048, 0.032, { rx: 0.35 });
      break;
    }
    case 'sc_rare_orrery': {
      // ミニ太陽系儀（惑星が公転アニメーション）
      vx(g, box, woodDark, 0.16, 0.026, 0.16, 0, 0.013, 0);
      vx(g, box, brass, 0.018, 0.086, 0.018, 0, 0.068, 0);
      const sun = vx(
        g,
        box,
        makeMat('#F5C45E', { roughness: 0.3, emissive: '#F5B53B', emissiveIntensity: 0.68 }),
        0.046,
        0.046,
        0.046,
        0,
        0.132,
        0
      );
      sun.userData.animateKind = 'pulse';
      sun.userData.animSpeed = 0.8;

      const ring1 = new THREE.Group();
      ring1.position.set(0, 0.132, 0);
      ring1.userData.animateKind = 'orbit';
      ring1.userData.animSpeed = 0.9;
      vx(ring1, box, brass, 0.072, 0.008, 0.008, 0.036, 0, 0, { cast: false });
      vx(ring1, box, makeMat('#64B5F6', { roughness: 0.4 }), 0.026, 0.026, 0.026, 0.072, 0.008, 0);
      g.add(ring1);

      const ring2 = new THREE.Group();
      ring2.position.set(0, 0.146, 0);
      ring2.userData.animateKind = 'orbit';
      ring2.userData.animSpeed = -0.55;
      ring2.userData.animPhase = 2.1;
      vx(ring2, box, brass, 0.105, 0.008, 0.008, -0.052, 0, 0, { cast: false });
      vx(ring2, box, makeMat('#E58B65', { roughness: 0.5 }), 0.030, 0.030, 0.030, -0.105, 0.008, 0);
      g.add(ring2);
      break;
    }

    // ────────── 地歴・公民 ──────────
    case 'so_left_compass': {
      // 真鍮ケースの旅するコンパス
      vx(g, box, brass, 0.118, 0.026, 0.118, 0, 0.013, 0);
      vx(g, box, cream, 0.094, 0.008, 0.094, 0, 0.028, 0, { cast: false });
      const needle = new THREE.Group();
      needle.position.set(0, 0.036, 0);
      needle.userData.animateKind = 'wiggle';
      needle.userData.animAmp = 0.18;
      needle.userData.animSpeed = 0.55;
      vx(needle, box, makeMat('#C94A3E', { roughness: 0.5 }), 0.012, 0.008, 0.038, 0, 0, -0.019, { cast: false });
      vx(needle, box, slate, 0.012, 0.008, 0.038, 0, 0, 0.019, { cast: false });
      g.add(needle);
      vx(g, box, gold, 0.016, 0.012, 0.016, 0, 0.038, 0, { cast: false });
      break;
    }
    case 'so_sym_globe': {
      // アンティーク地球儀（回転アニメーション）
      vx(g, box, woodDark, 0.145, 0.026, 0.145, 0, 0.013, 0);
      vx(g, box, brass, 0.022, 0.056, 0.022, 0, 0.054, 0);
      vx(g, box, brass, 0.17, 0.016, 0.016, 0, 0.155, 0, { rz: 0.4 });
      vx(g, box, brass, 0.016, 0.16, 0.016, -0.072, 0.142, 0);
      const spherePivot = new THREE.Group();
      spherePivot.position.set(0, 0.155, 0);
      spherePivot.rotation.z = 0.28;
      spherePivot.userData.animateKind = 'spin-y';
      spherePivot.userData.animSpeed = 0.35;
      const sea = makeMat('#4A82A8', { roughness: 0.46 });
      const land = makeMat('#7BAA7E', { roughness: 0.72 });
      vx(spherePivot, box, sea, 0.118, 0.118, 0.118, 0, 0, 0);
      // 大陸ボクセルパッチ
      vx(spherePivot, box, land, 0.044, 0.052, 0.010, -0.018, 0.016, 0.058, { cast: false });
      vx(spherePivot, box, land, 0.038, 0.034, 0.010, 0.026, -0.018, 0.058, { cast: false });
      vx(spherePivot, box, land, 0.010, 0.046, 0.048, 0.058, 0.012, -0.012, { cast: false });
      vx(spherePivot, box, land, 0.042, 0.038, 0.010, 0.012, 0.022, -0.058, { cast: false });
      g.add(spherePivot);
      break;
    }
    case 'so_rare_pyramid': {
      // 段差の美しい砂岩ピラミッド＆黄金キャップ
      const sand = makeMat('#DFC089', { roughness: 0.88 });
      const sandDark = makeMat('#C9A66E', { roughness: 0.90 });
      vx(g, box, sandDark, 0.17, 0.024, 0.17, 0, 0.012, 0);
      vx(g, box, sand, 0.136, 0.030, 0.136, 0, 0.039, 0);
      vx(g, box, sandDark, 0.102, 0.030, 0.102, 0, 0.069, 0);
      vx(g, box, sand, 0.068, 0.030, 0.068, 0, 0.099, 0);
      vx(g, box, gold, 0.036, 0.030, 0.036, 0, 0.129, 0);
      break;
    }
    case 'so_rare_rocket': {
      // レトロ白＆朱色の探検ミニロケット
      const red = makeMat('#C94E3E', { roughness: 0.56 });
      vx(g, box, slate, 0.13, 0.020, 0.13, 0, 0.010, 0);
      vx(g, box, cream, 0.068, 0.132, 0.068, 0, 0.102, 0);
      vx(g, box, red, 0.052, 0.038, 0.052, 0, 0.186, 0);
      vx(g, box, red, 0.026, 0.036, 0.026, 0, 0.222, 0);
      // 窓
      vx(g, box, makeMat('#7EC8E3', { roughness: 0.25, emissive: '#5FB7D9', emissiveIntensity: 0.3 }), 0.028, 0.028, 0.072, 0, 0.126, 0, { cast: false });
      // フィン
      vx(g, box, red, 0.022, 0.054, 0.020, -0.044, 0.062, 0);
      vx(g, box, red, 0.022, 0.054, 0.020, 0.044, 0.062, 0);
      vx(g, box, makeMat('#F5B53B', { roughness: 0.4, emissive: '#F59E0B', emissiveIntensity: 0.45 }), 0.036, 0.022, 0.036, 0, 0.028, 0, { cast: false });
      break;
    }

    // ────────── 情報・資格 ──────────
    case 'in_left_keyboard': {
      // ミニメカニカルキーボード
      const body = makeMat('#5A6D80', { roughness: 0.62 });
      const capW = makeMat('#F2F5F8', { roughness: 0.72 });
      const capC = makeMat('#4FAAD6', { roughness: 0.64 });
      vx(g, box, body, 0.20, 0.022, 0.095, 0, 0.011, 0, { rx: -0.10 });
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 6; c += 1) {
          const isAccent = (r === 2 && c === 5) || (r === 0 && c === 0);
          vx(
            g,
            box,
            isAccent ? capC : capW,
            0.024,
            0.012,
            0.020,
            -0.074 + c * 0.0295,
            0.026 + (r === 0 ? 0.002 : r === 2 ? -0.002 : 0),
            -0.026 + r * 0.026,
            { cast: false }
          );
        }
      }
      break;
    }
    case 'in_sym_retropc': {
      // 一体型レトロミニPC（グリーン発光画面）
      const beige = makeMat('#E5DEC9', { roughness: 0.74 });
      const screen = makeMat('#3C8F78', { roughness: 0.30, emissive: '#4DC4A4', emissiveIntensity: 0.48 });
      vx(g, box, beige, 0.165, 0.155, 0.135, 0, 0.088, -0.012);
      vx(g, box, makeMat('#33414F', { roughness: 0.6 }), 0.132, 0.096, 0.010, 0, 0.104, 0.054, { cast: false });
      const scrMesh = vx(g, box, screen, 0.118, 0.080, 0.008, 0, 0.104, 0.058, { cast: false });
      scrMesh.userData.animateKind = 'pulse';
      scrMesh.userData.animSpeed = 0.7;
      // スリット＆フロッピードライブ
      vx(g, box, makeMat('#4B5563', { roughness: 0.6 }), 0.058, 0.008, 0.008, 0.036, 0.034, 0.058, { cast: false });
      vx(g, box, beige, 0.165, 0.016, 0.048, 0, 0.008, 0.068);
      break;
    }
    case 'in_rare_robot': {
      // 勉強相棒ミニロボ（光る目＋揺れるアンテナ）
      const body = makeMat('#6D8FAD', { roughness: 0.56, metalness: 0.22 });
      const visor = makeMat('#243447', { roughness: 0.35 });
      const glow = makeMat('#7DE8F5', { roughness: 0.2, emissive: '#62D8EB', emissiveIntensity: 0.65 });
      vx(g, box, slate, 0.036, 0.022, 0.048, -0.026, 0.011, 0);
      vx(g, box, slate, 0.036, 0.022, 0.048, 0.026, 0.011, 0);
      vx(g, box, body, 0.088, 0.072, 0.066, 0, 0.058, 0);
      vx(g, box, glow, 0.034, 0.018, 0.008, 0, 0.062, 0.034, { cast: false });
      // 頭部
      vx(g, box, body, 0.106, 0.074, 0.082, 0, 0.132, 0);
      vx(g, box, visor, 0.086, 0.044, 0.010, 0, 0.132, 0.040, { cast: false });
      vx(g, box, glow, 0.018, 0.018, 0.008, -0.022, 0.134, 0.044, { cast: false });
      vx(g, box, glow, 0.018, 0.018, 0.008, 0.022, 0.134, 0.044, { cast: false });
      // 揺れるアンテナ
      const ant = new THREE.Group();
      ant.position.set(0, 0.168, 0);
      ant.userData.animateKind = 'wiggle';
      ant.userData.animAmp = 0.18;
      ant.userData.animSpeed = 1.2;
      vx(ant, box, brass, 0.008, 0.038, 0.008, 0, 0.019, 0, { cast: false });
      vx(ant, box, glow, 0.020, 0.020, 0.020, 0, 0.044, 0, { cast: false });
      g.add(ant);
      break;
    }
    case 'in_rare_arcade': {
      // レトロミニゲーム筐体
      const cab = makeMat('#394D6E', { roughness: 0.62 });
      const trim = makeMat('#F59E0B', { roughness: 0.56 });
      vx(g, box, cab, 0.125, 0.21, 0.125, 0, 0.105, -0.010);
      vx(g, box, trim, 0.129, 0.032, 0.132, 0, 0.194, -0.008);
      const scr = vx(g, box, makeMat('#3DD6C8', { roughness: 0.25, emissive: '#2CC4B5', emissiveIntensity: 0.52 }), 0.092, 0.068, 0.008, 0, 0.136, 0.052, { cast: false });
      scr.userData.animateKind = 'pulse';
      scr.userData.animSpeed = 1.3;
      // コントロールパネル＆ジョイスティック
      vx(g, box, slate, 0.125, 0.022, 0.060, 0, 0.088, 0.058);
      vx(g, box, makeMat('#EF4444', { roughness: 0.5 }), 0.018, 0.026, 0.018, -0.032, 0.110, 0.066, { cast: false });
      vx(g, box, makeMat('#22C55E', { roughness: 0.5 }), 0.016, 0.010, 0.016, 0.018, 0.102, 0.066, { cast: false });
      vx(g, box, trim, 0.016, 0.010, 0.016, 0.040, 0.102, 0.066, { cast: false });
      break;
    }

    // ────────── 課題・宿題 ──────────
    case 'hw_right_sticky': {
      // パステル付箋タワー
      const s1 = makeMat('#F7C6D5', { roughness: 0.88 });
      const s2 = makeMat('#FAF09B', { roughness: 0.88 });
      const s3 = makeMat('#B8E5FA', { roughness: 0.88 });
      const s4 = makeMat('#C1F0CF', { roughness: 0.88 });
      vx(g, box, woodLight, 0.14, 0.014, 0.14, 0, 0.007, 0);
      vx(g, box, s2, 0.10, 0.028, 0.10, 0, 0.028, 0, { ry: 0.06 });
      vx(g, box, s3, 0.095, 0.028, 0.095, 0.004, 0.056, -0.002, { ry: -0.14 });
      vx(g, box, s1, 0.090, 0.028, 0.090, -0.004, 0.084, 0.004, { ry: 0.18 });
      vx(g, box, s4, 0.084, 0.024, 0.084, 0.002, 0.110, -0.002, { ry: -0.08 });
      break;
    }
    case 'hw_sym_hourglass': {
      // 木枠の砂時計
      const sand = makeMat('#DDA96E', { roughness: 0.72 });
      vx(g, box, woodDark, 0.125, 0.018, 0.125, 0, 0.009, 0);
      vx(g, box, woodDark, 0.125, 0.018, 0.125, 0, 0.215, 0);
      for (const [px, pz] of [[-0.046, -0.046], [0.046, -0.046], [-0.046, 0.046], [0.046, 0.046]]) {
        vx(g, box, brass, 0.010, 0.20, 0.010, px, 0.112, pz);
      }
      // ガラス球＆琥珀の砂
      vx(g, box, glass, 0.072, 0.068, 0.072, 0, 0.054, 0);
      vx(g, box, sand, 0.060, 0.042, 0.060, 0, 0.039, 0, { cast: false });
      vx(g, box, glass, 0.024, 0.044, 0.024, 0, 0.112, 0);
      vx(g, box, glass, 0.072, 0.068, 0.072, 0, 0.170, 0);
      vx(g, box, sand, 0.056, 0.028, 0.056, 0, 0.152, 0, { cast: false });
      break;
    }
    case 'hw_rare_shiba': {
      // 応援ミニ豆柴（赤い首輪＆くるん尻尾）
      const tan = makeMat('#D19256', { roughness: 0.86 });
      const collar = makeMat('#C94747', { roughness: 0.65 });
      const eyeInk = makeMat('#232830', { roughness: 0.6 });
      vx(g, box, tan, 0.074, 0.062, 0.096, 0, 0.042, -0.006);
      vx(g, box, cream, 0.052, 0.046, 0.018, 0, 0.038, 0.038, { cast: false });
      // 足
      vx(g, box, tan, 0.022, 0.024, 0.024, -0.022, 0.012, 0.028);
      vx(g, box, tan, 0.022, 0.024, 0.024, 0.022, 0.012, 0.028);
      // 首輪＋鈴
      vx(g, box, collar, 0.078, 0.014, 0.074, 0, 0.076, 0.014);
      vx(g, box, gold, 0.016, 0.016, 0.016, 0, 0.066, 0.054, { cast: false });
      // 頭＆耳
      vx(g, box, tan, 0.084, 0.074, 0.076, 0, 0.114, 0.016);
      vx(g, box, cream, 0.048, 0.030, 0.022, 0, 0.098, 0.050, { cast: false });
      vx(g, box, tan, 0.022, 0.028, 0.018, -0.030, 0.158, 0.012);
      vx(g, box, tan, 0.022, 0.028, 0.018, 0.030, 0.158, 0.012);
      vx(g, box, eyeInk, 0.012, 0.012, 0.006, -0.018, 0.118, 0.055, { cast: false });
      vx(g, box, eyeInk, 0.012, 0.012, 0.006, 0.018, 0.118, 0.055, { cast: false });
      vx(g, box, eyeInk, 0.014, 0.010, 0.008, 0, 0.104, 0.062, { cast: false });
      // くるん尻尾
      const tail = vx(g, box, tan, 0.022, 0.048, 0.026, 0, 0.082, -0.056, { rx: 0.42 });
      tail.userData.animateKind = 'wiggle';
      tail.userData.animAmp = 0.24;
      tail.userData.animSpeed = 1.6;
      break;
    }
    case 'hw_rare_flag': {
      // 目標達成ゴールフラッグ台座
      vx(g, box, woodDark, 0.13, 0.024, 0.13, 0, 0.012, 0);
      vx(g, box, brass, 0.014, 0.22, 0.014, -0.036, 0.130, 0);
      vx(g, box, gold, 0.028, 0.028, 0.028, -0.036, 0.246, 0);
      const pennant = new THREE.Group();
      pennant.position.set(-0.028, 0.205, 0);
      pennant.userData.animateKind = 'wiggle';
      pennant.userData.animAmp = 0.08;
      pennant.userData.animSpeed = 1.1;
      vx(pennant, box, makeMat('#CF4B5D', { roughness: 0.72 }), 0.108, 0.060, 0.012, 0.054, 0, 0);
      vx(pennant, box, gold, 0.024, 0.024, 0.016, 0.052, 0, 0, { cast: false });
      g.add(pennant);
      break;
    }

    // ────────── その他 ──────────
    case 'ot_left_mug': {
      // 木製コースター＋クリーム色のラテマグ
      vx(g, box, woodMid, 0.135, 0.014, 0.135, 0, 0.007, 0);
      vx(g, box, cream, 0.092, 0.086, 0.092, 0, 0.057, 0);
      vx(g, box, makeMat('#8B5E3C', { roughness: 0.5 }), 0.072, 0.008, 0.072, 0, 0.098, 0, { cast: false });
      vx(g, box, cream, 0.030, 0.010, 0.030, 0, 0.100, 0, { cast: false });
      // ハンドル
      vx(g, box, cream, 0.024, 0.048, 0.018, 0.056, 0.058, 0);
      break;
    }
    case 'ot_sym_bookstack': {
      // ミニブックエンド本棚
      vx(g, box, woodMid, 0.20, 0.018, 0.13, 0, 0.009, 0);
      vx(g, box, woodDark, 0.018, 0.145, 0.12, -0.090, 0.082, 0);
      vx(g, box, woodDark, 0.018, 0.145, 0.12, 0.090, 0.082, 0);
      const colors = ['#536C80', '#829E91', '#C48F65', '#B87B6C', '#6B7F94'];
      const heights = [0.118, 0.132, 0.108, 0.126, 0.112];
      let bx = -0.064;
      for (let i = 0; i < 5; i += 1) {
        const bw = 0.028;
        vx(g, box, makeMat(colors[i], { roughness: 0.78 }), bw, heights[i], 0.098, bx, 0.018 + heights[i] / 2, 0);
        bx += bw + 0.004;
      }
      break;
    }
    case 'ot_rare_blackcat': {
      // まどろみ黒猫（丸まりシルエット＋金色の目）
      const cat = makeMat('#2E3440', { roughness: 0.84 });
      const goldEye = makeMat('#EBCB8B', { roughness: 0.4 });
      vx(g, box, makeMat('#DCE6DF', { roughness: 0.94 }), 0.14, 0.014, 0.13, 0, 0.007, 0);
      vx(g, box, cat, 0.098, 0.058, 0.084, 0, 0.043, -0.004);
      vx(g, box, cat, 0.072, 0.060, 0.064, 0.016, 0.088, 0.022);
      vx(g, box, cat, 0.018, 0.024, 0.018, -0.006, 0.128, 0.022);
      vx(g, box, cat, 0.018, 0.024, 0.018, 0.038, 0.128, 0.022);
      vx(g, box, goldEye, 0.014, 0.008, 0.006, 0.004, 0.094, 0.055, { cast: false });
      vx(g, box, goldEye, 0.014, 0.008, 0.006, 0.028, 0.094, 0.055, { cast: false });
      // しっぽ
      vx(g, box, cat, 0.066, 0.018, 0.022, -0.018, 0.024, 0.042);
      break;
    }
    case 'ot_rare_terrace': {
      // ガラスのテラリウム
      vx(g, box, woodDark, 0.14, 0.020, 0.14, 0, 0.010, 0);
      vx(g, box, makeMat('#688A6B', { roughness: 0.92 }), 0.106, 0.026, 0.106, 0, 0.033, 0);
      vx(g, box, makeMat('#82B386', { roughness: 0.82 }), 0.036, 0.046, 0.036, -0.020, 0.066, 0.008);
      vx(g, box, makeMat('#A2C99A', { roughness: 0.80 }), 0.028, 0.034, 0.028, 0.022, 0.058, -0.012);
      vx(g, box, glass, 0.126, 0.118, 0.126, 0, 0.079, 0);
      vx(g, box, brass, 0.130, 0.010, 0.130, 0, 0.140, 0);
      break;
    }

    // ────────── スペシャル宝箱 ──────────
    case 'sp_aquarium': {
      // ミニ卓上アクアリウム（熱帯魚が遊泳！）
      const water = makeMat('#4FAEC9', { roughness: 0.22, emissive: '#3CA0BD', emissiveIntensity: 0.30, transparent: true, opacity: 0.62 });
      vx(g, box, woodDark, 0.19, 0.022, 0.12, 0, 0.011, 0);
      vx(g, box, makeMat('#D9C7A3', { roughness: 0.92 }), 0.168, 0.016, 0.098, 0, 0.030, 0, { cast: false });
      vx(g, box, makeMat('#5CA375', { roughness: 0.8 }), 0.018, 0.062, 0.018, -0.056, 0.068, -0.018, { cast: false });
      vx(g, box, makeMat('#76BA8E', { roughness: 0.8 }), 0.016, 0.048, 0.016, -0.036, 0.060, -0.024, { cast: false });
      const fish = new THREE.Group();
      fish.position.set(0.01, 0.088, 0.004);
      fish.userData.animateKind = 'swim';
      fish.userData.animAmp = 0.045;
      fish.userData.animSpeed = 0.9;
      vx(fish, box, makeMat('#F59A4E', { roughness: 0.5 }), 0.032, 0.020, 0.014, 0, 0, 0, { cast: false });
      vx(fish, box, cream, 0.010, 0.018, 0.015, 0.002, 0, 0, { cast: false });
      vx(fish, box, makeMat('#F59A4E', { roughness: 0.5 }), 0.012, 0.016, 0.008, -0.022, 0, 0, { cast: false });
      g.add(fish);
      vx(g, box, water, 0.172, 0.106, 0.102, 0, 0.090, 0, { cast: false });
      vx(g, box, slate, 0.184, 0.016, 0.114, 0, 0.148, 0);
      break;
    }
    case 'sp_bonsai_gold': {
      // 金葉のミラクル盆栽
      vx(g, box, makeMat('#2E3A4A', { roughness: 0.72 }), 0.18, 0.054, 0.14, 0, 0.027, 0);
      vx(g, box, gold, 0.194, 0.012, 0.154, 0, 0.058, 0);
      vx(g, box, woodDark, 0.036, 0.080, 0.036, -0.018, 0.098, 0);
      vx(g, box, woodDark, 0.026, 0.090, 0.026, 0.014, 0.160, 0.004, { rz: -0.38 });
      vx(g, box, woodDark, 0.022, 0.060, 0.022, -0.038, 0.148, -0.010, { rz: 0.48 });
      const goldLeaf = makeMat('#F0C75E', { roughness: 0.34, metalness: 0.42, emissive: '#D9A436', emissiveIntensity: 0.22 });
      const amberLeaf = makeMat('#D99B38', { roughness: 0.42, metalness: 0.32 });
      vx(g, box, amberLeaf, 0.125, 0.050, 0.105, -0.050, 0.188, -0.008);
      vx(g, box, goldLeaf, 0.142, 0.054, 0.122, 0.042, 0.222, 0.008);
      vx(g, box, goldLeaf, 0.098, 0.038, 0.092, 0.038, 0.260, 0.004);
      break;
    }
    case 'sp_armillary': {
      // 黄金の天球儀（2重回転リング）
      vx(g, box, makeMat('#2B3B52', { roughness: 0.62 }), 0.16, 0.026, 0.16, 0, 0.013, 0);
      vx(g, box, gold, 0.022, 0.072, 0.022, 0, 0.062, 0);
      const outer = new THREE.Group();
      outer.position.set(0, 0.172, 0);
      outer.userData.animateKind = 'spin-slow';
      outer.userData.animSpeed = 0.65;
      vx(outer, box, gold, 0.155, 0.014, 0.014, 0, 0.072, 0, { cast: false });
      vx(outer, box, gold, 0.155, 0.014, 0.014, 0, -0.072, 0, { cast: false });
      vx(outer, box, gold, 0.014, 0.155, 0.014, -0.072, 0, 0, { cast: false });
      vx(outer, box, gold, 0.014, 0.155, 0.014, 0.072, 0, 0, { cast: false });
      g.add(outer);

      const inner = new THREE.Group();
      inner.position.set(0, 0.172, 0);
      inner.rotation.z = 0.55;
      inner.userData.animateKind = 'spin-y';
      inner.userData.animSpeed = -0.9;
      vx(inner, box, brass, 0.115, 0.012, 0.012, 0, 0.052, 0, { cast: false });
      vx(inner, box, brass, 0.115, 0.012, 0.012, 0, -0.052, 0, { cast: false });
      vx(inner, box, brass, 0.012, 0.115, 0.012, 0, 0, 0.052, { cast: false });
      vx(inner, box, brass, 0.012, 0.115, 0.012, 0, 0, -0.052, { cast: false });
      g.add(inner);

      const core = vx(
        g,
        box,
        makeMat('#7BDFF2', { roughness: 0.2, emissive: '#58C4DC', emissiveIntensity: 0.58 }),
        0.044,
        0.044,
        0.044,
        0,
        0.172,
        0
      );
      core.userData.animateKind = 'pulse';
      core.userData.animSpeed = 0.85;
      break;
    }
    case 'sp_dragon': {
      // 本棚の守りミニドラゴン（翡翠色の翼＆金角）
      const jade = makeMat('#4C9C84', { roughness: 0.62 });
      const jadeLight = makeMat('#7BC4AC', { roughness: 0.68 });
      // 本の台座
      vx(g, box, makeMat('#536C80', { roughness: 0.78 }), 0.17, 0.036, 0.13, 0, 0.018, 0);
      vx(g, box, cream, 0.156, 0.022, 0.116, 0.004, 0.018, 0, { cast: false });
      // 胴体
      vx(g, box, jade, 0.088, 0.072, 0.078, 0, 0.072, 0);
      vx(g, box, gold, 0.046, 0.052, 0.012, 0, 0.068, 0.038, { cast: false });
      // 頭＆角
      vx(g, box, jade, 0.072, 0.058, 0.070, 0, 0.132, 0.022);
      vx(g, box, gold, 0.014, 0.036, 0.014, -0.022, 0.172, 0.012, { rx: -0.35 });
      vx(g, box, gold, 0.014, 0.036, 0.014, 0.022, 0.172, 0.012, { rx: -0.35 });
      vx(g, box, makeMat('#FFF2A6', { roughness: 0.3, emissive: '#FFD65C', emissiveIntensity: 0.5 }), 0.014, 0.012, 0.008, -0.018, 0.136, 0.058, { cast: false });
      vx(g, box, makeMat('#FFF2A6', { roughness: 0.3, emissive: '#FFD65C', emissiveIntensity: 0.5 }), 0.014, 0.012, 0.008, 0.018, 0.136, 0.058, { cast: false });
      // 翼（揺れアニメーション）
      const wingL = new THREE.Group();
      wingL.position.set(-0.044, 0.095, -0.018);
      wingL.userData.animateKind = 'wiggle';
      wingL.userData.animAmp = 0.14;
      wingL.userData.animSpeed = 1.0;
      vx(wingL, box, jadeLight, 0.068, 0.052, 0.012, -0.034, 0.016, 0, { rz: 0.35 });
      g.add(wingL);

      const wingR = new THREE.Group();
      wingR.position.set(0.044, 0.095, -0.018);
      wingR.userData.animateKind = 'wiggle';
      wingR.userData.animAmp = -0.14;
      wingR.userData.animSpeed = 1.0;
      vx(wingR, box, jadeLight, 0.068, 0.052, 0.012, 0.034, 0.016, 0, { rz: -0.35 });
      g.add(wingR);
      break;
    }

    // ────────── フォールバック（万一マット/ランプIDをプレビューに渡された場合） ──────────
    default: {
      if (itemId.includes('_mat_')) {
        vx(g, box, makeMat('#DCE8EF', { roughness: 0.88 }), 0.22, 0.016, 0.15, 0, 0.008, 0);
      } else {
        vx(g, box, brass, 0.10, 0.02, 0.10, 0, 0.01, 0);
        vx(g, box, slate, 0.06, 0.12, 0.06, 0, 0.08, 0);
      }
      break;
    }
  }

  return { group: g, animatedNodes: collectAnimatedNodes(g) };
}

/**
 * デフォルトランプまたは全9種のカスタムボクセルデスクランプを構築
 */
export function buildVoxelDeskLamp(
  lampItemId: string | null | undefined,
  unitBoxGeo: THREE.BufferGeometry,
  defaultMetalMat: THREE.Material,
  defaultBrassMat: THREE.Material,
  bulbMat: THREE.MeshStandardMaterial,
  onModelLoaded?: () => void
): { group: THREE.Group; lightColor: string; animatedNodes: DeskAnimatedNode[] } {
  if (!lampItemId) {
    return {
      group: buildDeskLamp(defaultMetalMat, defaultBrassMat, bulbMat),
      lightColor: '#FFD7A4',
      animatedNodes: [],
    };
  }

  const g = new THREE.Group();
  const box = unitBoxGeo;

  const lampDef = getDeskItemById(lampItemId);
  if (lampDef?.model) {
    const lampLightColor = lampDef.lightColor || '#FFD7A4';
    const cached = getCachedNormalizedModelClone(lampDef.model);
    if (cached) {
      g.add(cached);
      return { group: g, lightColor: lampLightColor, animatedNodes: collectAnimatedNodes(g) };
    }
    const modelSpec = lampDef.model;
    void loadNormalizedModelClone(modelSpec).then((loaded) => {
      if (!loaded || !g.parent) return;
      while (g.children.length > 0) {
        const ch = g.children[0];
        disposeNonSharedObjectTree(ch);
        g.remove(ch);
      }
      g.add(loaded);
      onModelLoaded?.();
    });
  }

  // 拡張レジストリに登録されたカスタムランプビルダーを優先実行
  const registeredLamp = getVoxelLampBuilder(lampItemId);
  if (registeredLamp) {
    const ctx = createVoxelBuildContext(unitBoxGeo);
    const customLightColor = registeredLamp(g, ctx, bulbMat);
    return { group: g, lightColor: customLightColor, animatedNodes: collectAnimatedNodes(g) };
  }

  let lightColor = '#FFD7A4';

  switch (lampItemId) {
    case 'jp_lamp_andon': {
      lightColor = '#FFD699';
      const wood = makeMat('#6E523D', { roughness: 0.84 });
      vx(g, box, wood, 0.18, 0.026, 0.18, 0, 0.013, 0);
      // 4本柱
      for (const [px, pz] of [[-0.072, -0.072], [0.072, -0.072], [-0.072, 0.072], [0.072, 0.072]]) {
        vx(g, box, wood, 0.018, 0.30, 0.018, px, 0.17, pz);
      }
      vx(g, box, wood, 0.17, 0.018, 0.17, 0, 0.32, 0);
      // 和紙コア（bulbMatで点灯連動）
      vx(g, box, bulbMat, 0.125, 0.24, 0.125, 0, 0.18, 0, { cast: false });
      break;
    }
    case 'ma_lamp_drafter': {
      lightColor = '#E3F0FF';
      const steel = makeMat('#3B5670', { roughness: 0.5, metalness: 0.3 });
      const joint = makeMat('#D9C398', { roughness: 0.4, metalness: 0.4 });
      vx(g, box, steel, 0.19, 0.024, 0.15, 0, 0.012, 0);
      vx(g, box, steel, 0.026, 0.24, 0.026, -0.04, 0.14, -0.02, { rz: 0.18 });
      vx(g, box, joint, 0.044, 0.036, 0.044, -0.06, 0.26, -0.02);
      vx(g, box, steel, 0.22, 0.024, 0.024, 0.04, 0.30, 0.01, { rz: 0.25 });
      vx(g, box, steel, 0.16, 0.056, 0.11, 0.12, 0.31, 0.03);
      vx(g, box, bulbMat, 0.13, 0.014, 0.08, 0.12, 0.278, 0.03, { cast: false });
      break;
    }
    case 'en_lamp_bankers': {
      lightColor = '#FFF0C2';
      const brass = makeMat('#CBA65E', { roughness: 0.36, metalness: 0.52 });
      const green = makeMat('#22694B', { roughness: 0.36, metalness: 0.12 });
      vx(g, box, brass, 0.18, 0.028, 0.13, 0, 0.014, 0);
      vx(g, box, brass, 0.028, 0.27, 0.028, 0, 0.16, -0.01);
      vx(g, box, green, 0.22, 0.068, 0.11, 0, 0.31, 0.02);
      vx(g, box, bulbMat, 0.18, 0.022, 0.075, 0, 0.272, 0.02, { cast: false });
      break;
    }
    case 'sc_lamp_crystal': {
      lightColor = '#DFD4FF';
      const base = makeMat('#4A5366', { roughness: 0.65, metalness: 0.2 });
      const tube = makeMat('#9E82DE', { roughness: 0.24, metalness: 0.08 });
      vx(g, box, base, 0.15, 0.032, 0.15, 0, 0.016, 0);
      vx(g, box, tube, 0.088, 0.024, 0.088, 0, 0.044, 0);
      vx(g, box, bulbMat, 0.068, 0.23, 0.068, 0, 0.172, 0, { cast: false });
      vx(g, box, makeMat('#C7B9F0', { roughness: 0.28 }), 0.092, 0.026, 0.092, 0, 0.30, 0);
      vx(g, box, makeMat('#876FD1', { roughness: 0.26 }), 0.054, 0.032, 0.054, 0, 0.328, 0);
      break;
    }
    case 'so_lamp_amber': {
      lightColor = '#FFCA8A';
      const bronze = makeMat('#664C3A', { roughness: 0.6, metalness: 0.24 });
      const amber = makeMat('#C9823C', { roughness: 0.44 });
      vx(g, box, bronze, 0.16, 0.026, 0.16, 0, 0.013, 0);
      vx(g, box, bronze, 0.030, 0.24, 0.030, 0, 0.14, 0);
      vx(g, box, amber, 0.21, 0.072, 0.21, 0, 0.27, 0);
      vx(g, box, amber, 0.15, 0.042, 0.15, 0, 0.325, 0);
      vx(g, box, bulbMat, 0.14, 0.020, 0.14, 0, 0.228, 0, { cast: false });
      break;
    }
    case 'in_lamp_ledbar': {
      lightColor = '#DCF4FF';
      const dark = makeMat('#334D66', { roughness: 0.48, metalness: 0.26 });
      const accent = makeMat('#6ECFF2', { roughness: 0.32 });
      vx(g, box, dark, 0.18, 0.020, 0.12, 0, 0.010, -0.02);
      vx(g, box, dark, 0.024, 0.34, 0.024, -0.05, 0.18, -0.04);
      vx(g, box, dark, 0.32, 0.024, 0.048, 0.09, 0.34, 0.02);
      vx(g, box, accent, 0.32, 0.008, 0.052, 0.09, 0.354, 0.02, { cast: false });
      vx(g, box, bulbMat, 0.28, 0.012, 0.032, 0.09, 0.326, 0.02, { cast: false });
      break;
    }
    case 'hw_lamp_coral': {
      lightColor = '#FFE0D4';
      const coral = makeMat('#D9788A', { roughness: 0.56 });
      const cream = makeMat('#F5EFE4', { roughness: 0.72 });
      vx(g, box, cream, 0.16, 0.024, 0.16, 0, 0.012, 0);
      vx(g, box, coral, 0.026, 0.22, 0.026, 0, 0.13, 0);
      vx(g, box, coral, 0.20, 0.072, 0.20, 0, 0.26, 0);
      vx(g, box, coral, 0.14, 0.038, 0.14, 0, 0.312, 0);
      vx(g, box, bulbMat, 0.13, 0.020, 0.13, 0, 0.218, 0, { cast: false });
      break;
    }
    case 'ot_lamp_nordic': {
      lightColor = '#FFEBCD';
      const oak = makeMat('#D1B997', { roughness: 0.78 });
      const linen = makeMat('#F7F1E4', { roughness: 0.88 });
      vx(g, box, oak, 0.15, 0.024, 0.15, 0, 0.012, 0);
      vx(g, box, oak, 0.028, 0.22, 0.028, 0, 0.13, 0);
      vx(g, box, linen, 0.18, 0.13, 0.18, 0, 0.28, 0);
      vx(g, box, bulbMat, 0.12, 0.026, 0.12, 0, 0.208, 0, { cast: false });
      break;
    }
    case 'sp_lamp_aurora': {
      lightColor = '#D6FFF7';
      const base = makeMat('#243447', { roughness: 0.44, metalness: 0.3 });
      const prismA = makeMat('#65D6C5', { roughness: 0.22, emissive: '#4DC4B2', emissiveIntensity: 0.42 });
      const prismB = makeMat('#A98EF2', { roughness: 0.22, emissive: '#8E70DE', emissiveIntensity: 0.42 });
      vx(g, box, base, 0.16, 0.028, 0.16, 0, 0.014, 0);
      const spinner = new THREE.Group();
      spinner.position.set(0, 0.21, 0);
      spinner.userData.animateKind = 'spin-slow';
      spinner.userData.animSpeed = 0.7;
      vx(spinner, box, bulbMat, 0.072, 0.19, 0.072, 0, 0, 0, { cast: false });
      vx(spinner, box, prismA, 0.098, 0.082, 0.022, 0, 0.02, 0.044, { ry: 0.3, cast: false });
      vx(spinner, box, prismB, 0.098, 0.082, 0.022, 0, -0.02, -0.044, { ry: -0.3, cast: false });
      g.add(spinner);
      vx(g, box, makeMat('#E5BD67', { roughness: 0.3, metalness: 0.55 }), 0.088, 0.016, 0.088, 0, 0.32, 0);
      break;
    }
    default: {
      return {
        group: buildDeskLamp(defaultMetalMat, defaultBrassMat, bulbMat),
        lightColor: '#FFD7A4',
        animatedNodes: [],
      };
    }
  }

  return { group: g, lightColor, animatedNodes: collectAnimatedNodes(g) };
}

/**
 * デスク成長レベル (Lv.1〜4) に応じた卓上構造物を構築する
 */
export function buildDeskUpgradeStructure(
  level: DeskLevel,
  unitBoxGeo: THREE.BufferGeometry,
  tabletopSurfaceY: number,
  isDark: boolean
): { group: THREE.Group; symbolOffsetY: number } {
  const g = new THREE.Group();
  const box = unitBoxGeo;
  const woodLight = makeMat('#DCC8AA', { roughness: 0.78 });
  const woodMid = makeMat('#C4AD8D', { roughness: 0.80 });
  const frameMat = makeMat('#536C80', { roughness: 0.60, metalness: 0.16 });
  const brass = makeMat('#CFA85E', { roughness: 0.4, metalness: 0.42 });

  if (level >= 2) {
    // Lv.2: 木製ペントレイ＆ミニメモクリップスタンド
    vx(g, box, woodLight, 0.24, 0.018, 0.085, 0.02, tabletopSurfaceY + 0.009, -1.04);
    vx(g, box, makeMat('#536C80', { roughness: 0.6 }), 0.11, 0.010, 0.014, 0.01, tabletopSurfaceY + 0.020, -1.045, { ry: 0.08, cast: false });
    vx(g, box, makeMat('#C9A86A', { roughness: 0.5 }), 0.09, 0.010, 0.012, 0.03, tabletopSurfaceY + 0.020, -1.028, { ry: -0.05, cast: false });
    // メモクリップ
    vx(g, box, woodMid, 0.038, 0.028, 0.038, -0.06, tabletopSurfaceY + 0.014, -1.04);
    vx(g, box, brass, 0.008, 0.065, 0.008, -0.06, tabletopSurfaceY + 0.056, -1.04, { cast: false });
    vx(g, box, makeMat('#FFF7DC', { roughness: 0.9 }), 0.052, 0.044, 0.006, -0.06, tabletopSurfaceY + 0.082, -1.04, { ry: 0.12, cast: false });
  }

  let symbolOffsetY = 0;
  if (level >= 3) {
    // Lv.3: 卓上2段ミニシェルフ（シンボル飾りが棚天板に昇格）
    const sx = -0.26;
    const sz = -1.26;
    const sw = 0.44;
    const sh = 0.24;
    const sd = 0.22;
    vx(g, box, woodLight, sw, 0.022, sd, sx, tabletopSurfaceY + sh - 0.011, sz);
    vx(g, box, woodMid, sw, 0.018, sd, sx, tabletopSurfaceY + 0.009, sz);
    vx(g, box, frameMat, 0.020, sh, sd - 0.01, sx - sw / 2 + 0.01, tabletopSurfaceY + sh / 2, sz);
    vx(g, box, frameMat, 0.020, sh, sd - 0.01, sx + sw / 2 - 0.01, tabletopSurfaceY + sh / 2, sz);
    // 棚の中に収まるミニ本3冊
    const bookColors = ['#536C80', '#829E91', '#C48F65'];
    for (let i = 0; i < 3; i += 1) {
      vx(
        g,
        box,
        makeMat(bookColors[i], { roughness: 0.8 }),
        0.042,
        0.14 + (i % 2) * 0.025,
        0.15,
        sx - 0.11 + i * 0.052,
        tabletopSurfaceY + 0.018 + (0.14 + (i % 2) * 0.025) / 2,
        sz
      );
    }
    symbolOffsetY = sh;
  }

  if (level >= 4) {
    // Lv.4: 背面ミニ有孔ボード＆ウォーム間接照明LEDバー
    const bx = -0.26;
    const bz = -1.39;
    vx(g, box, frameMat, 0.56, 0.34, 0.022, bx, tabletopSurfaceY + 0.39, bz);
    vx(g, box, makeMat('#E6DCCB', { roughness: 0.86 }), 0.51, 0.29, 0.012, bx, tabletopSurfaceY + 0.39, bz + 0.012);
    // ミニポストカード＆付箋ピン
    vx(g, box, makeMat('#DCE8EF', { roughness: 0.85 }), 0.13, 0.10, 0.008, bx - 0.13, tabletopSurfaceY + 0.42, bz + 0.022, { cast: false });
    vx(g, box, makeMat('#F9E395', { roughness: 0.88 }), 0.085, 0.085, 0.008, bx + 0.11, tabletopSurfaceY + 0.40, bz + 0.022, { rz: -0.08, cast: false });
    vx(g, box, makeMat('#E899AD', { roughness: 0.7 }), 0.018, 0.018, 0.012, bx - 0.13, tabletopSurfaceY + 0.46, bz + 0.028, { cast: false });
    vx(g, box, brass, 0.018, 0.018, 0.012, bx + 0.11, tabletopSurfaceY + 0.435, bz + 0.028, { cast: false });
    // 間接照明LEDバー
    vx(
      g,
      box,
      makeMat('#FFF4D6', {
        roughness: 0.3,
        emissive: '#FFD28A',
        emissiveIntensity: isDark ? 0.95 : 0.38,
      }),
      0.48,
      0.018,
      0.020,
      bx,
      tabletopSurfaceY + 0.568,
      bz + 0.020,
      { cast: false }
    );
  }

  return { group: g, symbolOffsetY };
}

/**
 * 拡張レジストリ登録ビルダー群（高精細リファイン済み6種）
 * 将来追加するアイテムも同様に registerVoxelItemBuilders({ ... }) で別ファイルから追加可能。
 */
registerVoxelItemBuilders({
  // ── 関数電卓（液晶を上側・手前向きに正しく傾斜＋接地ウェッジ台座） ──
  ma_right_calc: (g, { vx, makeMat }) => {
    const body = makeMat('#3B4C5E', { roughness: 0.58 });
    const bezel = makeMat('#2B3947', { roughness: 0.54 });
    const screen = makeMat('#A9CEDE', {
      roughness: 0.30,
      emissive: '#64A6C4',
      emissiveIntensity: 0.22,
    });
    const solar = makeMat('#222B35', { roughness: 0.42, metalness: 0.2 });
    const keyNum = makeMat('#EDF2F6', { roughness: 0.68 });
    const keyFn = makeMat('#5A6E82', { roughness: 0.65 });
    const keyOp = makeMat('#4A86B8', { roughness: 0.60 });
    const keyEq = makeMat('#D99443', { roughness: 0.58 });

    // 奥側を支える接地ウェッジ脚（y=0 にピタリ接地）
    vx(g, bezel, 0.114, 0.036, 0.044, 0, 0.018, -0.052);

    // 本体（+rx で奥側 -Z の画面を上へ、手前 +Z のキーを下へ正傾斜）
    const calc = new THREE.Group();
    calc.position.set(0, 0.032, 0);
    calc.rotation.x = 0.26;

    vx(calc, body, 0.128, 0.020, 0.172, 0, 0, 0);
    // 液晶ベゼル＆ディスプレイ（上部 -Z）
    vx(calc, bezel, 0.108, 0.008, 0.052, 0, 0.011, -0.050, { cast: false });
    vx(calc, screen, 0.094, 0.006, 0.034, 0, 0.015, -0.046, { cast: false });
    // ソーラーパネル帯（最上端 -Z）
    vx(calc, solar, 0.036, 0.006, 0.010, 0.032, 0.014, -0.072, { cast: false });

    // 関数キー行（上段）
    for (let c = 0; c < 4; c += 1) {
      vx(calc, keyFn, 0.020, 0.008, 0.012, -0.039 + c * 0.026, 0.013, -0.012, { cast: false });
    }
    // テンキー＆演算キー（3行×4列、手前側 +Z）
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        const mat = c === 3 ? (r === 2 ? keyEq : keyOp) : keyNum;
        vx(
          calc,
          mat,
          0.020,
          0.010,
          0.018,
          -0.039 + c * 0.026,
          0.014,
          0.012 + r * 0.026,
          { cast: false }
        );
      }
    }
    g.add(calc);
  },

  // ── ルービックキューブ（全6面 3×3 タイル＋専用コーナー台座） ──
  ma_rare_cube: (g, { vx, makeMat, palette }) => {
    // コーナークレードル台座（y=0 接地）
    const stand = makeMat('#323E4D', { roughness: 0.62, metalness: 0.15 });
    vx(g, stand, 0.118, 0.016, 0.118, 0, 0.008, 0);
    vx(g, stand, 0.076, 0.018, 0.076, 0, 0.022, 0);
    vx(g, palette.brass, 0.080, 0.006, 0.080, 0, 0.016, 0, { cast: false });

    // 3×3×3 ルービックキューブ本体（3面がよく見えるコーナー角度）
    const cube = new THREE.Group();
    cube.position.set(0, 0.098, 0);
    cube.rotation.set(0.46, 0.74, 0.24);

    const blackCore = makeMat('#1A1F28', { roughness: 0.56 });
    const size = 0.106;
    vx(cube, blackCore, size, size, size, 0, 0, 0);

    const C = {
      W: makeMat('#F8FAFC', { roughness: 0.42 }),
      Y: makeMat('#FACC15', { roughness: 0.42 }),
      R: makeMat('#DC2626', { roughness: 0.42 }),
      O: makeMat('#F97316', { roughness: 0.42 }),
      B: makeMat('#2563EB', { roughness: 0.42 }),
      G: makeMat('#16A34A', { roughness: 0.42 }),
    };

    // ほどよくスクランブルされたリアルな6面配色（3×3 = 9タイル/面）
    const faces: Record<'pz' | 'nz' | 'px' | 'nx' | 'py' | 'ny', (keyof typeof C)[]> = {
      pz: ['R', 'W', 'R', 'B', 'R', 'Y', 'R', 'G', 'O'],
      px: ['B', 'B', 'Y', 'W', 'B', 'G', 'O', 'B', 'R'],
      py: ['W', 'Y', 'W', 'G', 'W', 'R', 'W', 'O', 'B'],
      nz: ['O', 'G', 'O', 'Y', 'O', 'W', 'B', 'O', 'G'],
      nx: ['G', 'R', 'G', 'O', 'G', 'B', 'Y', 'G', 'W'],
      ny: ['Y', 'B', 'Y', 'R', 'Y', 'W', 'G', 'Y', 'O'],
    };

    const step = 0.033;
    const tile = 0.0285;
    const thick = 0.006;
    const half = size / 2 + thick * 0.35;

    for (let r = -1; r <= 1; r += 1) {
      for (let c = -1; c <= 1; c += 1) {
        const idx = (r + 1) * 3 + (c + 1);
        vx(cube, C[faces.pz[idx]], tile, tile, thick, c * step, r * step, half, { cast: false });
        vx(cube, C[faces.nz[idx]], tile, tile, thick, c * step, r * step, -half, { cast: false });
        vx(cube, C[faces.px[idx]], thick, tile, tile, half, r * step, c * step, { cast: false });
        vx(cube, C[faces.nx[idx]], thick, tile, tile, -half, r * step, c * step, { cast: false });
        vx(cube, C[faces.py[idx]], tile, thick, tile, c * step, half, r * step, { cast: false });
        vx(cube, C[faces.ny[idx]], tile, thick, tile, c * step, -half, r * step, { cast: false });
      }
    }

    g.add(cube);
  },

  // ── 木製ミニそろばん（中空欅枠・9桁・五珠1＋一珠4・定位点・傾斜スタンド） ──
  ma_rare_abacus: (g, { vx, makeMat, palette }) => {
    const keyaki = makeMat('#5A3D2B', { roughness: 0.76 });
    const keyakiTrim = makeMat('#75513A', { roughness: 0.74 });
    const bamboo = makeMat('#D6BE96', { roughness: 0.62 });
    const beadLight = makeMat('#D4A36A', { roughness: 0.50 });
    const beadDark = makeMat('#B8844A', { roughness: 0.52 });

    // 背面スタンド脚（y=0 にピタリ接地）
    vx(g, keyaki, 0.016, 0.044, 0.026, -0.078, 0.022, -0.044);
    vx(g, keyaki, 0.016, 0.044, 0.026, 0.078, 0.022, -0.044);
    vx(g, keyakiTrim, 0.172, 0.010, 0.014, 0, 0.016, -0.044);

    // そろばん本体（見やすく手前向きに傾斜）
    const body = new THREE.Group();
    body.position.set(0, 0.036, 0.004);
    body.rotation.x = 0.34;

    const frameW = 0.216;
    const frameD = 0.112;
    const railH = 0.020;
    const railT = 0.014;

    // 4辺の中空木枠（上・下・左・右）
    vx(body, keyaki, frameW, railH, railT, 0, 0, -frameD / 2 + railT / 2);
    vx(body, keyaki, frameW, railH, railT, 0, 0, frameD / 2 - railT / 2);
    vx(body, keyaki, railT, railH, frameD - railT * 2, -frameW / 2 + railT / 2, 0, 0);
    vx(body, keyaki, railT, railH, frameD - railT * 2, frameW / 2 - railT / 2, 0, 0);

    // 四隅の真鍮金具
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        vx(
          body,
          palette.brass,
          0.018,
          railH + 0.002,
          0.018,
          sx * (frameW / 2 - 0.007),
          0,
          sz * (frameD / 2 - 0.007),
          { cast: false }
        );
      }
    }

    // 梁（五珠と一珠を分ける横木）＋象牙風の定位点（3桁ごと）
    const beamZ = -0.017;
    vx(body, keyakiTrim, frameW - railT * 2, 0.014, 0.010, 0, 0.002, beamZ);

    // 9桁の竹軸＋五珠1＋一珠4（算盤らしい計算状態のバリエーション）
    const rodCount = 9;
    const spanX = frameW - railT * 2 - 0.022;
    const innerSpanZ = frameD - railT * 2;
    // 各桁の数値（0〜9）で五珠・一珠の位置をリアルに表現
    const digits = [1, 5, 3, 7, 2, 8, 4, 6, 9];

    for (let i = 0; i < rodCount; i += 1) {
      const rx = -spanX / 2 + (i / (rodCount - 1)) * spanX;
      vx(body, bamboo, 0.0038, 0.0038, innerSpanZ, rx, 0, 0, { cast: false });

      if (i === 1 || i === 4 || i === 7) {
        vx(body, palette.cream, 0.0055, 0.003, 0.0055, rx, 0.010, beamZ, { cast: false });
      }

      const d = digits[i];
      const hasFive = d >= 5;
      const ones = d % 5;

      // 五珠（梁の上側：hasFive=true で梁側、false で上枠側）
      const upperZ = hasFive ? beamZ - 0.011 : -frameD / 2 + railT + 0.009;
      vx(body, beadDark, 0.0155, 0.011, 0.0095, rx, 0.001, upperZ, { cast: false });
      vx(body, beadLight, 0.011, 0.014, 0.0065, rx, 0.001, upperZ, { cast: false });

      // 一珠4個（梁の下側：上位 ones 個を梁側へ、残りを下枠側へ配置）
      const lowerTopStart = beamZ + 0.011;
      const lowerBotStart = frameD / 2 - railT - 0.008;
      const beadPitch = 0.0105;
      for (let b = 0; b < 4; b += 1) {
        const isUp = b < ones;
        const bz = isUp
          ? lowerTopStart + b * beadPitch
          : lowerBotStart - (3 - b) * beadPitch;
        const bMat = (i + b) % 2 === 0 ? beadLight : beadDark;
        vx(body, bMat, 0.0155, 0.0105, 0.009, rx, 0.001, bz, { cast: false });
        vx(body, beadLight, 0.0105, 0.0135, 0.006, rx, 0.001, bz, { cast: false });
      }
    }

    g.add(body);
  },

  // ── アンティーク地球儀（立体ボクセル球＋真鍮C字子午線アーチ＋23.4°地軸回転） ──
  so_sym_globe: (g, { vx, makeMat, addVoxelSphere, palette }) => {
    const sea = makeMat('#457CA3', { roughness: 0.44 });
    const landA = makeMat('#7AA87B', { roughness: 0.72 });
    const landB = makeMat('#C9B97E', { roughness: 0.74 });
    const ice = makeMat('#EBF3F8', { roughness: 0.62 });

    // 2段の木製ターン台座＋真鍮ネック
    vx(g, palette.woodDark, 0.142, 0.018, 0.142, 0, 0.009, 0);
    vx(g, palette.woodMid, 0.106, 0.014, 0.106, 0, 0.025, 0);
    vx(g, palette.brass, 0.036, 0.012, 0.036, 0, 0.038, 0);
    vx(g, palette.brass, 0.020, 0.036, 0.020, 0, 0.062, 0);

    // 地球儀中心高さ
    const cy = 0.156;
    const arcR = 0.082;
    const tiltZ = -0.38; // 約22度の地軸傾き

    // 湾曲した真鍮C字子午線アーチ（南極〜左側〜北極を滑らかに包む・浮遊ゼロ）
    const arcGroup = new THREE.Group();
    arcGroup.position.set(0, cy, 0);
    arcGroup.rotation.z = tiltZ;
    const arcSegs = 9;
    for (let i = 0; i <= arcSegs; i += 1) {
      const ang = -Math.PI / 2 - (i / arcSegs) * Math.PI; // -90°(下) → -180°(左) → -270°(上)
      const ax = Math.cos(ang) * arcR;
      const ay = Math.sin(ang) * arcR;
      vx(arcGroup, palette.brass, 0.012, 0.032, 0.012, ax, ay, 0, {
        rz: ang,
        cast: false,
      });
    }
    // 北極・南極の軸ピン（アーチと地球儀を繋ぐ）
    vx(arcGroup, palette.gold, 0.010, 0.168, 0.010, 0, 0, 0, { cast: false });
    vx(arcGroup, palette.gold, 0.022, 0.014, 0.022, 0, arcR + 0.006, 0, { cast: false });
    g.add(arcGroup);

    // アーチ最下端と台座ネックを繋ぐ接続ブラケット
    vx(g, palette.brass, 0.032, 0.016, 0.018, -0.012, 0.080, 0);

    // 回転する立体ボクセル地球
    const tiltPivot = new THREE.Group();
    tiltPivot.position.set(0, cy, 0);
    tiltPivot.rotation.z = tiltZ;
    const spinPivot = new THREE.Group();
    spinPivot.userData.animateKind = 'spin-y';
    spinPivot.userData.animSpeed = 0.35;

    addVoxelSphere(spinPivot, sea, 0.124, 0, 0, 0);
    // 両極の氷冠
    vx(spinPivot, ice, 0.056, 0.010, 0.056, 0, 0.060, 0, { cast: false });
    vx(spinPivot, ice, 0.056, 0.010, 0.056, 0, -0.060, 0, { cast: false });
    // 大陸ボクセル群（全周4面に立体配置）
    vx(spinPivot, landA, 0.044, 0.046, 0.012, -0.016, 0.016, 0.058, { cast: false });
    vx(spinPivot, landB, 0.028, 0.028, 0.012, 0.024, -0.018, 0.058, { cast: false });
    vx(spinPivot, landA, 0.012, 0.044, 0.050, 0.058, 0.010, -0.006, { cast: false });
    vx(spinPivot, landB, 0.012, 0.030, 0.032, -0.058, -0.006, 0.010, { cast: false });
    vx(spinPivot, landA, 0.046, 0.036, 0.012, 0.010, 0.018, -0.058, { cast: false });
    vx(spinPivot, landB, 0.030, 0.024, 0.012, -0.022, -0.022, -0.058, { cast: false });

    tiltPivot.add(spinPivot);
    g.add(tiltPivot);
  },

  // ── ミニ太陽系儀（3重軌道リング＋太陽＋地球/月・火星・環付き土星） ──
  sc_rare_orrery: (g, { vx, makeMat, addVoxelRing, addVoxelSphere, palette }) => {
    // 2段ウォルナット台座＋真鍮ギア装飾＋中央支柱
    vx(g, palette.woodDark, 0.168, 0.018, 0.168, 0, 0.009, 0);
    vx(g, palette.woodMid, 0.132, 0.012, 0.132, 0, 0.024, 0);
    vx(g, palette.brass, 0.072, 0.008, 0.072, 0, 0.034, 0);
    vx(g, palette.brass, 0.022, 0.088, 0.022, 0, 0.080, 0);

    // 水平の3重真鍮軌道トラックリング（十字スポークで中央支柱と接続）
    const trackY = 0.076;
    addVoxelRing(g, palette.brass, 0.058, 0.006, 14, 'xz');
    const r1Mesh = g.children.slice(-14);
    r1Mesh.forEach((m) => { m.position.y = trackY; });

    addVoxelRing(g, palette.brass, 0.090, 0.006, 16, 'xz');
    const r2Mesh = g.children.slice(-16);
    r2Mesh.forEach((m) => { m.position.y = trackY; });

    addVoxelRing(g, palette.brass, 0.120, 0.006, 18, 'xz');
    const r3Mesh = g.children.slice(-18);
    r3Mesh.forEach((m) => { m.position.y = trackY; });

    // トラックを支える十字スポーク
    vx(g, palette.brass, 0.240, 0.006, 0.008, 0, trackY, 0, { cast: false });
    vx(g, palette.brass, 0.008, 0.006, 0.240, 0, trackY, 0, { cast: false });

    // 中央の太陽（立体ボクセル球＋パルス発光）
    const sunMat = makeMat('#F7C654', {
      roughness: 0.28,
      emissive: '#F5A623',
      emissiveIntensity: 0.72,
    });
    const sunGroup = new THREE.Group();
    sunGroup.position.set(0, 0.142, 0);
    addVoxelSphere(sunGroup, sunMat, 0.044, 0, 0, 0);
    if (sunGroup.children[0]) {
      sunGroup.children[0].userData.animateKind = 'pulse';
      sunGroup.children[0].userData.animSpeed = 0.85;
    }
    g.add(sunGroup);

    // 軌道1：地球＋ミニ月（アーム＆ピンで完全接続）
    const orbit1 = new THREE.Group();
    orbit1.position.set(0, 0.094, 0);
    orbit1.userData.animateKind = 'orbit';
    orbit1.userData.animSpeed = 0.85;
    vx(orbit1, palette.gold, 0.058, 0.006, 0.006, 0.029, 0, 0, { cast: false });
    vx(orbit1, palette.gold, 0.006, 0.044, 0.006, 0.058, 0.022, 0, { cast: false });
    addVoxelSphere(orbit1, makeMat('#4A9BE0', { roughness: 0.4 }), 0.024, 0.058, 0.048, 0);
    vx(orbit1, makeMat('#74B87E', { roughness: 0.6 }), 0.010, 0.012, 0.026, 0.058, 0.050, 0, { cast: false });
    vx(orbit1, palette.cream, 0.008, 0.008, 0.008, 0.076, 0.056, 0.006, { cast: false });
    g.add(orbit1);

    // 軌道2：火星
    const orbit2 = new THREE.Group();
    orbit2.position.set(0, 0.086, 0);
    orbit2.userData.animateKind = 'orbit';
    orbit2.userData.animSpeed = -0.58;
    orbit2.userData.animPhase = 2.0;
    vx(orbit2, palette.gold, 0.090, 0.006, 0.006, -0.045, 0, 0, { cast: false });
    vx(orbit2, palette.gold, 0.006, 0.056, 0.006, -0.090, 0.028, 0, { cast: false });
    addVoxelSphere(orbit2, makeMat('#D96F4E', { roughness: 0.52 }), 0.022, -0.090, 0.060, 0);
    g.add(orbit2);

    // 軌道3：環付き土星
    const orbit3 = new THREE.Group();
    orbit3.position.set(0, 0.078, 0);
    orbit3.userData.animateKind = 'orbit';
    orbit3.userData.animSpeed = 0.38;
    orbit3.userData.animPhase = 4.2;
    vx(orbit3, palette.gold, 0.120, 0.006, 0.006, 0.060, 0, 0, { cast: false });
    vx(orbit3, palette.gold, 0.006, 0.064, 0.006, 0.120, 0.032, 0, { cast: false });
    const saturn = new THREE.Group();
    saturn.position.set(0.120, 0.068, 0);
    addVoxelSphere(saturn, makeMat('#E6C98A', { roughness: 0.48 }), 0.028, 0, 0, 0);
    const satRing = new THREE.Group();
    satRing.rotation.set(0.38, 0, 0.25);
    addVoxelRing(satRing, palette.brass, 0.026, 0.0045, 10, 'xz');
    saturn.add(satRing);
    orbit3.add(saturn);
    g.add(orbit3);
  },

  // ── 黄金の天球儀（多角形ボクセルリング多層構造＋水平子午線＋回転黄道環） ──
  sp_armillary: (g, { vx, makeMat, addVoxelRing, addVoxelSphere, palette }) => {
    const navy = makeMat('#243650', { roughness: 0.58 });
    const brightGold = makeMat('#F0C860', { roughness: 0.28, metalness: 0.62 });

    // 2段ネイビー＆ゴールド台座＋支柱
    vx(g, navy, 0.156, 0.020, 0.156, 0, 0.010, 0);
    vx(g, palette.gold, 0.132, 0.008, 0.132, 0, 0.024, 0);
    vx(g, navy, 0.104, 0.014, 0.104, 0, 0.034, 0);
    vx(g, palette.gold, 0.024, 0.056, 0.024, 0, 0.066, 0);

    const cy = 0.178;

    // 固定：外周子午線リング（XY面 16分割・台座支柱に直結）＋頂点フィニアル
    const outerFrame = new THREE.Group();
    outerFrame.position.set(0, cy, 0);
    addVoxelRing(outerFrame, palette.gold, 0.092, 0.011, 16, 'xy');
    // 水平の固定赤道リング（XZ面 16分割）
    addVoxelRing(outerFrame, palette.brass, 0.098, 0.009, 16, 'xz');
    // 頂点の金飾り
    vx(outerFrame, brightGold, 0.016, 0.028, 0.016, 0, 0.106, 0, { cast: false });
    vx(outerFrame, brightGold, 0.026, 0.010, 0.026, 0, 0.096, 0, { cast: false });
    g.add(outerFrame);

    // 回転1：斜め黄道リング（14分割・黄金＋星座スタッド）
    const ecliptic = new THREE.Group();
    ecliptic.position.set(0, cy, 0);
    ecliptic.rotation.set(0.42, 0, 0.22);
    ecliptic.userData.animateKind = 'spin-slow';
    ecliptic.userData.animSpeed = 0.6;
    addVoxelRing(ecliptic, brightGold, 0.074, 0.012, 14, 'xz');
    g.add(ecliptic);

    // 回転2：内側経線リング（12分割・逆回転）
    const innerRing = new THREE.Group();
    innerRing.position.set(0, cy, 0);
    innerRing.userData.animateKind = 'spin-y';
    innerRing.userData.animSpeed = -0.85;
    addVoxelRing(innerRing, palette.brass, 0.058, 0.009, 12, 'yz');
    g.add(innerRing);

    // 斜めの天軸ロッド＆中央に輝く星核
    vx(g, brightGold, 0.008, 0.184, 0.008, 0, cy, 0, { rz: -0.36, cast: false });
    const starCore = new THREE.Group();
    starCore.position.set(0, cy, 0);
    const coreMat = makeMat('#7DE3F5', {
      roughness: 0.20,
      emissive: '#56C7DE',
      emissiveIntensity: 0.65,
    });
    addVoxelSphere(starCore, coreMat, 0.032, 0, 0, 0);
    if (starCore.children[0]) {
      starCore.children[0].userData.animateKind = 'pulse';
      starCore.children[0].userData.animSpeed = 0.9;
    }
    g.add(starCore);
  },
});
