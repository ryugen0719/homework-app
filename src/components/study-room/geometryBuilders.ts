import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  getOutfitAccentColor,
  getSkinToneHex,
  getSkinToneShade,
  resolveAvatarConfig,
  type VoxelAvatarConfig,
} from '../../lib/avatar-config';

function disposeObjectTreeLocal(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m);
      } else if (obj.material) {
        materials.add(obj.material);
      }
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

/**
 * 角に適度な丸み（面取り）を持つ軽量ソフトローポリ直方体ジオメトリ。
 * - RoundedBoxGeometry を使用して常に外向き解析法線＆正常UVを保証（黒い折れ・法線不整合を根絶）
 * - 薄い板（r < 0.002）は BoxGeometry を返して退化三角形を完全防止
 */
export function createSoftBoxGeometry(
  w: number,
  h: number,
  d: number,
  radius = 0.018
): THREE.BufferGeometry {
  const safeW = Math.max(0.006, w);
  const safeH = Math.max(0.006, h);
  const safeD = Math.max(0.006, d);
  const maxR = Math.min(safeW, safeH, safeD) * 0.42;
  const r = Math.min(radius, maxR);
  if (r < 0.002) {
    return new THREE.BoxGeometry(safeW, safeH, safeD);
  }
  return new RoundedBoxGeometry(safeW, safeH, safeD, 2, r);
}

/**
 * LatheGeometry による陶器マグカップ（高台・胴膨らみ・厚みのある口縁）
 * - 原点 y = 0 が接地底面、高さ約 0.088m
 */
export function createLatheMugGeometry(scale = 1): THREE.LatheGeometry {
  const s = Math.max(0.2, scale);
  const pts = [
    new THREE.Vector2(0.002 * s, 0),
    new THREE.Vector2(0.028 * s, 0),
    new THREE.Vector2(0.031 * s, 0.008 * s),
    new THREE.Vector2(0.036 * s, 0.022 * s),
    new THREE.Vector2(0.039 * s, 0.056 * s),
    new THREE.Vector2(0.041 * s, 0.082 * s),
    new THREE.Vector2(0.038 * s, 0.088 * s),
    new THREE.Vector2(0.033 * s, 0.086 * s),
    new THREE.Vector2(0.031 * s, 0.072 * s),
    new THREE.Vector2(0.029 * s, 0.016 * s),
    new THREE.Vector2(0.002 * s, 0.014 * s),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * LatheGeometry による柔らかなリネン製テーパーシェード（建築照明）
 * - 中心 y = 0、高さ約 0.29m
 */
export function createLatheLampShadeGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.228, -0.145),
    new THREE.Vector2(0.220, -0.090),
    new THREE.Vector2(0.198, 0.010),
    new THREE.Vector2(0.175, 0.095),
    new THREE.Vector2(0.160, 0.145),
    new THREE.Vector2(0.152, 0.145),
    new THREE.Vector2(0.167, 0.095),
    new THREE.Vector2(0.190, 0.010),
    new THREE.Vector2(0.212, -0.090),
    new THREE.Vector2(0.220, -0.145),
    new THREE.Vector2(0.228, -0.145),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

/**
 * ソフトローポリ・デスクランプ（全関節が隙間なく接続・10〜12分割で造形統一）
 */
export function buildDeskLamp(
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const lamp = new THREE.Group();

  // 段付き円形ベース（ソフトローポリ）
  const baseBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.102, 0.112, 0.026, 12),
    metalMat
  );
  baseBottom.position.y = 0.013;
  baseBottom.castShadow = true;
  baseBottom.receiveShadow = true;
  lamp.add(baseBottom);

  const baseTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.084, 0.018, 12),
    accentMat
  );
  baseTop.position.y = 0.032;
  baseTop.castShadow = true;
  lamp.add(baseTop);

  // 下部ピボット（ベース中央から少し奥へ傾ける）
  const basePivot = new THREE.Group();
  basePivot.position.set(0, 0.04, 0);
  basePivot.rotation.z = 0.22;
  lamp.add(basePivot);

  const lowerLen = 0.25;
  const lowerArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.016, lowerLen, 8),
    metalMat
  );
  lowerArm.position.y = lowerLen / 2;
  lowerArm.castShadow = true;
  basePivot.add(lowerArm);

  // 肘ジョイント
  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(0, lowerLen, 0);
  elbowPivot.rotation.z = -1.04;
  elbowPivot.rotation.x = 0.28;
  basePivot.add(elbowPivot);

  const elbowJoint = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.028, 10),
    accentMat
  );
  elbowJoint.rotation.x = Math.PI / 2;
  elbowJoint.castShadow = true;
  elbowPivot.add(elbowJoint);

  const upperLen = 0.26;
  const upperArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.014, upperLen, 8),
    metalMat
  );
  upperArm.position.y = upperLen / 2;
  upperArm.castShadow = true;
  elbowPivot.add(upperArm);

  // 手首ジョイント & 柔らかいベルシェード
  const headPivot = new THREE.Group();
  headPivot.position.set(0, upperLen, 0);
  headPivot.rotation.z = 0.82;
  headPivot.rotation.x = -0.14;
  elbowPivot.add(headPivot);

  const wristCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.034, 0.042, 10),
    accentMat
  );
  wristCap.castShadow = true;
  headPivot.add(wristCap);

  const shadeOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.12, 0.118, 12, 1, false),
    metalMat
  );
  shadeOuter.position.y = -0.068;
  shadeOuter.castShadow = true;
  headPivot.add(shadeOuter);

  const shadeRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.118, 0.124, 0.014, 12),
    accentMat
  );
  shadeRim.position.y = -0.124;
  headPivot.add(shadeRim);

  const bulb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.04, 1),
    bulbMat
  );
  bulb.position.y = -0.114;
  headPivot.add(bulb);

  return lamp;
}

/**
 * 図書室ソフトローポリ・2層シェードペンダントライト（12分割・ビーム懸架）
 */
export function buildPendantLamp(
  rodH: number,
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  shadeMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.038, 0.036, 10),
    metalMat
  );
  canopy.position.y = rodH - 0.018;
  group.add(canopy);

  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, rodH, 8),
    metalMat
  );
  rod.position.y = rodH / 2;
  group.add(rod);

  const socketCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.058, 0.075, 10),
    accentMat
  );
  socketCap.position.y = 0.095;
  group.add(socketCap);

  const upperShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.275, 0.108, 12),
    shadeMat
  );
  upperShade.position.y = 0.025;
  group.add(upperShade);

  const lowerShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.195, 0.054, 12),
    shadeMat
  );
  lowerShade.position.y = -0.026;
  group.add(lowerShade);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.276, 0.28, 0.014, 12),
    accentMat
  );
  rim.position.y = -0.028;
  group.add(rim);

  const bulb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.055, 1),
    bulbMat
  );
  bulb.position.y = -0.048;
  group.add(bulb);

  return group;
}

/**
 * 休憩スペース用・ソフトローポリフロアスタンドランプ（12分割・マット質感）
 */
export function buildFloorLamp(
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  shadeMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const baseBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.175, 0.192, 0.036, 12),
    metalMat
  );
  baseBottom.position.y = 0.018;
  baseBottom.castShadow = true;
  baseBottom.receiveShadow = true;
  group.add(baseBottom);

  const baseCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.078, 0.042, 10),
    accentMat
  );
  baseCollar.position.y = 0.046;
  group.add(baseCollar);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.022, 1.38, 8),
    metalMat
  );
  pole.position.y = 0.74;
  pole.castShadow = true;
  group.add(pole);

  const midRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.036, 10),
    accentMat
  );
  midRing.position.y = 1.06;
  group.add(midRing);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.08, 10),
    accentMat
  );
  neck.position.y = 1.38;
  group.add(neck);

  const shade = new THREE.Mesh(
    createLatheLampShadeGeometry(),
    shadeMat
  );
  shade.position.y = 1.52;
  shade.castShadow = true;
  group.add(shade);

  const topRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168, 0.172, 0.014, 12),
    accentMat
  );
  topRing.position.y = 1.665;
  group.add(topRing);

  const botRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.232, 0.236, 0.014, 12),
    accentMat
  );
  botRing.position.y = 1.375;
  group.add(botRing);

  const bulb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.052, 1),
    bulbMat
  );
  bulb.position.y = 1.41;
  group.add(bulb);

  return group;
}

/**
 * ソフトローポリ観葉植物（硬い立方体を抑えた丸みある鉢＆多面体リーフ）
 */
export function buildVoxelPlant(
  scale: number,
  potMat: THREE.Material,
  leafMatA: THREE.Material,
  leafMatB: THREE.Material,
  stemMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.30, 10), potMat);
  pot.position.y = 0.15;
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.205, 0.045, 10), potMat);
  rim.position.y = 0.305;
  rim.castShadow = true;
  g.add(rim);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.168, 0.018, 10), stemMat);
  soil.position.y = 0.295;
  g.add(soil);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.42, 7), stemMat);
  stem.position.y = 0.50;
  stem.castShadow = true;
  g.add(stem);

  const leafGeoA = new THREE.DodecahedronGeometry(1, 0);
  const leafGeoB = new THREE.IcosahedronGeometry(1, 0);
  const leafClusters: Array<[number, number, number, number, number, number, number, THREE.Material, boolean]> = [
    [0, 0.68, 0, 0.24, 0.19, 0.22, 0.2, leafMatA, true],
    [-0.17, 0.60, 0.10, 0.15, 0.13, 0.15, -0.35, leafMatB, false],
    [0.16, 0.74, -0.08, 0.17, 0.14, 0.16, 0.4, leafMatB, true],
    [-0.08, 0.85, -0.09, 0.14, 0.13, 0.14, 0.15, leafMatA, false],
    [0.08, 0.90, 0.07, 0.15, 0.13, 0.14, -0.25, leafMatA, true],
  ];
  for (const [lx, ly, lz, sx, sy, sz, rotY, mat, useDode] of leafClusters) {
    const m = new THREE.Mesh(useDode ? leafGeoA : leafGeoB, mat);
    m.position.set(lx, ly, lz);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rotY * 0.4, rotY, rotY * 0.25);
    m.castShadow = true;
    g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

const TROUSER_COLORS = ['#334155', '#475569', '#2E3A4D', '#3F4A59', '#3B4252'];
const SHOE_COLORS = ['#1E293B', '#334155', '#3E342E', '#243044'];

export const STANDING_HIP_Y = 0.72;

export interface VoxelAvatarRig {
  group: THREE.Group;
  pelvisPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  ponytailPivot: THREE.Group | null;
  leftShoulderPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  heldPen: THREE.Object3D;
  heldMug: THREE.Object3D;
}

export interface SharedAvatarAssets {
  unitBoxGeo: THREE.BoxGeometry;
  collarMat: THREE.MeshStandardMaterial;
  sockMat: THREE.MeshStandardMaterial;
  soleMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  eyeIrisMat: THREE.MeshStandardMaterial;
  blushMat: THREE.MeshStandardMaterial;
  glassesMat: THREE.MeshStandardMaterial;
  mugMat: THREE.MeshStandardMaterial;
  mugLiquidMat: THREE.MeshStandardMaterial;
  beltMat: THREE.MeshStandardMaterial;
}

export function createSharedAvatarAssets(): SharedAvatarAssets {
  return {
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    collarMat: new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.86 }),
    sockMat: new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.88 }),
    soleMat: new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.72 }),
    eyeMat: new THREE.MeshStandardMaterial({ color: '#1D222B', roughness: 0.75 }),
    eyeIrisMat: new THREE.MeshStandardMaterial({ color: '#9C5424', roughness: 0.72 }),
    blushMat: new THREE.MeshStandardMaterial({
      color: '#F2A794',
      roughness: 0.90,
      transparent: true,
      opacity: 0.72,
    }),
    glassesMat: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.25 }),
    mugMat: new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.38, metalness: 0.04 }),
    mugLiquidMat: new THREE.MeshStandardMaterial({ color: '#6B442A', roughness: 0.22 }),
    beltMat: new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.62 }),
  };
}

function addVoxelBox(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  castShadow = false
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * 関節可動式の建築ボクセルフィギュア（原点 y = 0 が足裏接地平面・前方は -Z）。
 * 1つの共有 BoxGeometry と共有ディテールマテリアルでモバイル軽量性を維持しつつ、
 * 4種の服装・髪型・スニーカー・ミニマルな目元/頬・ペン/マグカップ小物を備える。
 */
export function buildMiniatureAvatar(
  isMe: boolean,
  seedIndex: number,
  defaultSkinMat: THREE.Material,
  sharedAssets?: SharedAvatarAssets,
  avatarConfig?: VoxelAvatarConfig
): VoxelAvatarRig {
  const assets = sharedAssets ?? createSharedAvatarAssets();
  const geo = assets.unitBoxGeo;
  const group = new THREE.Group();

  const resolved = resolveAvatarConfig(avatarConfig, isMe, seedIndex);
  const outfitStyle = resolved.outfitStyle;
  const hairStyle = resolved.hairStyle;
  const skinMat =
    resolved.skinTone === 'light'
      ? defaultSkinMat
      : new THREE.MeshStandardMaterial({
          color: getSkinToneHex(resolved.skinTone),
          roughness: 0.88,
          metalness: 0.0,
        });
  const skinShadeMat = new THREE.MeshStandardMaterial({
    color: getSkinToneShade(resolved.skinTone),
    roughness: 0.90,
    metalness: 0.0,
  });

  const torsoMat = new THREE.MeshStandardMaterial({ color: resolved.outfitColor, roughness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: getOutfitAccentColor(resolved.outfitColor),
    roughness: 0.64,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: TROUSER_COLORS[Math.abs(seedIndex) % TROUSER_COLORS.length],
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: SHOE_COLORS[Math.abs(seedIndex) % SHOE_COLORS.length],
    roughness: 0.66,
  });
  const hairBaseColor = new THREE.Color(resolved.hairColor);
  const hairMat = new THREE.MeshStandardMaterial({
    color: resolved.hairColor,
    roughness: 0.86,
  });
  const hairHighlightMat = new THREE.MeshStandardMaterial({
    color: hairBaseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.14),
    roughness: 0.84,
  });
  const hairShadeMat = new THREE.MeshStandardMaterial({
    color: hairBaseColor.clone().lerp(new THREE.Color('#000000'), 0.16),
    roughness: 0.88,
  });

  // 1. 骨盤ピボット（立位で y = 0.72m → 足裏が正確に y = 0.000m）
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, STANDING_HIP_Y, 0);
  group.add(pelvisPivot);

  addVoxelBox(pelvisPivot, geo, trouserMat, 0.33, 0.11, 0.22, 0, 0.015, 0, false);
  addVoxelBox(pelvisPivot, geo, assets.beltMat, 0.342, 0.028, 0.228, 0, 0.062, 0, false);

  // 2. 2関節脚（太もも L=0.28 + すね/靴 L=0.44 = 0.72m）
  const makeLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.088, 0, 0);
    pelvisPivot.add(hipPivot);

    addVoxelBox(hipPivot, geo, trouserMat, 0.132, 0.29, 0.142, 0, -0.14, 0, true);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);

    addVoxelBox(kneePivot, geo, trouserMat, 0.116, 0.32, 0.120, 0, -0.16, 0, true);
    addVoxelBox(kneePivot, geo, assets.sockMat, 0.110, 0.055, 0.114, 0, -0.34, 0, false);
    addVoxelBox(kneePivot, geo, shoeMat, 0.128, 0.065, 0.215, 0, -0.395, -0.036, false);
    addVoxelBox(kneePivot, geo, shoeMat, 0.124, 0.032, 0.075, 0, -0.365, -0.095, false);
    addVoxelBox(kneePivot, geo, assets.soleMat, 0.134, 0.025, 0.224, 0, -0.4275, -0.036, false);

    return { hipPivot, kneePivot };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // 3. 胴体ピボット（4種の服装バリエーション）
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.065, 0);
  pelvisPivot.add(torsoPivot);

  addVoxelBox(torsoPivot, geo, torsoMat, 0.37, 0.39, 0.22, 0, 0.20, 0, true);
  addVoxelBox(torsoPivot, geo, assets.collarMat, 0.355, 0.032, 0.212, 0, 0.015, 0, false);
  addVoxelBox(torsoPivot, geo, torsoMat, 0.40, 0.07, 0.21, 0, 0.365, 0, false);
  addVoxelBox(torsoPivot, geo, assets.collarMat, 0.18, 0.05, 0.17, 0, 0.405, -0.005, false);

  if (outfitStyle === 0) {
    // パーカー（カンガルーポケット＋背面フード＋紐）
    addVoxelBox(torsoPivot, geo, accentMat, 0.22, 0.10, 0.024, 0, 0.10, -0.115, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.24, 0.10, 0.075, 0, 0.36, 0.12, false);
    addVoxelBox(torsoPivot, geo, assets.collarMat, 0.012, 0.09, 0.012, -0.042, 0.32, -0.116, false);
    addVoxelBox(torsoPivot, geo, assets.collarMat, 0.012, 0.09, 0.012, 0.042, 0.32, -0.116, false);
  } else if (outfitStyle === 1) {
    // カーディガン＋白シャツ前立て＋小ポケット
    addVoxelBox(torsoPivot, geo, assets.collarMat, 0.09, 0.34, 0.018, 0, 0.21, -0.108, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.075, 0.06, 0.016, -0.11, 0.11, -0.112, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.075, 0.06, 0.016, 0.11, 0.11, -0.112, false);
  } else if (outfitStyle === 2) {
    // クルーネックニット（胸ライン＋裾リブ）
    addVoxelBox(torsoPivot, geo, accentMat, 0.376, 0.065, 0.226, 0, 0.24, 0, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.376, 0.036, 0.226, 0, 0.038, 0, false);
  } else {
    // ブレザー／ジャケット（ラペル＋胸ポケット＋リボン/タイ）
    addVoxelBox(torsoPivot, geo, assets.collarMat, 0.07, 0.17, 0.016, 0, 0.29, -0.108, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.055, 0.16, 0.02, -0.062, 0.285, -0.112, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.055, 0.16, 0.02, 0.062, 0.285, -0.112, false);
    addVoxelBox(torsoPivot, geo, accentMat, 0.032, 0.11, 0.02, 0, 0.295, -0.118, false);
    addVoxelBox(torsoPivot, geo, assets.collarMat, 0.06, 0.02, 0.018, 0.105, 0.27, -0.112, false);
  }

  // 首
  addVoxelBox(torsoPivot, geo, skinMat, 0.105, 0.075, 0.105, 0, 0.44, 0, false);

  // 4. 頭部ピボット（MagicaVoxel 厳密グリッド造形: v=0.038, 8×7×7 顔・2トーン縦長目・段差ヘア）
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.465, 0);
  torsoPivot.add(headPivot);

  const v = 0.038;
  const hv = (
    gx: number,
    gy: number,
    gz: number,
    gw: number,
    gh: number,
    gd: number,
    mat: THREE.Material,
    cast = false
  ) => addVoxelBox(headPivot, geo, mat, gw * v, gh * v, gd * v, gx * v, gy * v, gz * v, cast);

  // 頭ブロック（8v × 7v × 7v）
  hv(0, 3.5, 0, 8, 7, 7, skinMat, true);
  // ボクセル耳（1v × 2v × 1v）
  hv(-4.5, 2.5, 0.5, 1, 2, 1, skinShadeMat);
  hv(4.5, 2.5, 0.5, 1, 2, 1, skinShadeMat);

  // 特徴的な2ボクセル縦長・2トーン目元（上：チャコール瞳、下：温かなアンバー虹彩）
  hv(-1.5, 3.5, -3.55, 1, 1, 0.28, assets.eyeMat);
  hv(-1.5, 2.5, -3.55, 1, 1, 0.28, assets.eyeIrisMat);
  hv(1.5, 3.5, -3.55, 1, 1, 0.28, assets.eyeMat);
  hv(1.5, 2.5, -3.55, 1, 1, 0.28, assets.eyeIrisMat);

  // ボクセル頬チーク
  hv(-2.5, 1.55, -3.52, 1, 0.85, 0.22, assets.blushMat);
  hv(2.5, 1.55, -3.52, 1, 0.85, 0.22, assets.blushMat);

  // グリッド整列ボクセル眼鏡（髪型・服装と独立して ON/OFF 可能）
  if (resolved.glasses) {
    for (const side of [-1, 1]) {
      const cx = side * 1.5;
      hv(cx, 4.3, -3.82, 2.4, 0.32, 0.32, assets.glassesMat);
      hv(cx, 1.7, -3.82, 2.4, 0.32, 0.32, assets.glassesMat);
      hv(cx - 1.04, 3.0, -3.82, 0.32, 2.6, 0.32, assets.glassesMat);
      hv(cx + 1.04, 3.0, -3.82, 0.32, 2.6, 0.32, assets.glassesMat);
      // テンプル（つる）
      hv(side * 4.15, 3.2, -1.6, 0.3, 0.32, 4.2, assets.glassesMat);
    }
    hv(0, 3.2, -3.82, 1.0, 0.32, 0.32, assets.glassesMat);
  }

  let ponytailPivot: THREE.Group | null = null;
  if (hairStyle === 0) {
    // パート分けショート（段差ボクセルキャップ＋ハイライト束＋非対称前髪）
    hv(0, 7.0, 0.25, 9, 2, 8, hairMat, true);
    hv(-0.5, 8.5, 0.0, 6, 1, 5, hairMat, true);
    hv(-1.0, 9.0, -0.5, 4, 1, 3, hairHighlightMat);
    // 非対称前髪
    hv(-2.0, 5.5, -4.0, 4, 2, 1, hairMat);
    hv(-2.5, 6.0, -4.12, 2, 1, 0.5, hairHighlightMat);
    hv(0.5, 6.0, -4.0, 1, 1, 1, hairMat);
    hv(2.5, 5.5, -4.0, 3, 2, 1, hairMat);
    hv(3.0, 4.5, -4.0, 1, 1, 1, hairShadeMat);
    // もみあげ（段差）
    hv(-4.25, 4.5, -2.0, 1, 3, 2, hairMat);
    hv(4.25, 4.5, -2.0, 1, 3, 2, hairMat);
    // 後ろ髪
    hv(0, 4.5, 3.8, 9, 5, 1.2, hairMat);
    hv(0, 1.5, 3.7, 8, 1.6, 1.1, hairShadeMat);
  } else if (hairStyle === 1) {
    // ボブ／ミディアム（斜め流し前髪＋厚みのあるサイドカーテン）
    hv(0, 7.0, 0.25, 9.2, 2, 8.2, hairMat, true);
    hv(-1.5, 8.3, 0.0, 4, 1, 5, hairHighlightMat, true);
    hv(2.0, 8.2, 0.2, 3, 1, 4, hairMat);
    // 斜め前髪（右中央にちょこんとおでこ抜け）
    hv(-2.5, 5.3, -4.0, 3, 2.5, 1, hairMat);
    hv(-0.2, 5.8, -4.0, 2, 1.5, 1, hairHighlightMat);
    hv(2.5, 5.4, -4.0, 3, 2.2, 1, hairMat);
    // ボブの厚いサイドカーテン
    hv(-4.3, 3.2, -0.6, 1.2, 6, 4.5, hairMat);
    hv(4.3, 3.2, -0.6, 1.2, 6, 4.5, hairMat);
    hv(-4.3, 4.8, -2.5, 1.0, 2.2, 1.0, hairHighlightMat);
    hv(4.3, 4.8, -2.5, 1.0, 2.2, 1.0, hairHighlightMat);
    // 後ろ髪
    hv(0, 3.2, 3.8, 9.4, 6.5, 1.4, hairMat);
    hv(0, 0.4, 3.7, 8.8, 1.2, 1.2, hairShadeMat);
  } else if (hairStyle === 2) {
    // レイヤードショート（多段トップ束＋段差生え際＋段差サイド）
    hv(0, 7.0, 0.2, 9, 2, 8, hairMat, true);
    hv(-0.5, 8.4, -0.2, 5, 1, 4, hairMat, true);
    hv(1.2, 8.9, 0.6, 3, 1, 3, hairHighlightMat, true);
    hv(-2.0, 8.4, 1.0, 2.5, 0.8, 2.5, hairHighlightMat);
    // 段差生え際バング
    hv(-2.5, 5.7, -4.0, 3, 1.5, 1, hairMat);
    hv(2.5, 5.7, -4.0, 3, 1.5, 1, hairMat);
    hv(0, 6.1, -4.0, 2, 1, 1, hairHighlightMat);
    // 段差テンプルもみあげ
    hv(-4.2, 4.2, -2.0, 1, 4, 2, hairMat);
    hv(-4.2, 2.2, -2.5, 1, 2, 1, hairShadeMat);
    hv(4.2, 4.2, -2.0, 1, 4, 2, hairMat);
    hv(4.2, 2.2, -2.5, 1, 2, 1, hairShadeMat);
    // 後ろ髪レイヤー
    hv(0, 4.2, 3.8, 9, 5.2, 1.2, hairMat);
    hv(0, 1.2, 3.7, 7.8, 1.5, 1.1, hairShadeMat);
  } else {
    // ポニーテール（センター分け前髪＋ロングサイドロック＋揺れ段差テール）
    hv(0, 7.0, 0.25, 9, 2, 8, hairMat, true);
    hv(-1.8, 8.2, 0.0, 3.2, 0.8, 4.5, hairHighlightMat);
    hv(1.8, 8.2, 0.0, 3.2, 0.8, 4.5, hairHighlightMat);
    // センター分けバング
    hv(-2.5, 5.4, -4.0, 3, 2.2, 1, hairMat);
    hv(2.5, 5.4, -4.0, 3, 2.2, 1, hairMat);
    hv(-3.2, 4.2, -3.9, 1, 1.4, 0.9, hairShadeMat);
    hv(3.2, 4.2, -3.9, 1, 1.4, 0.9, hairShadeMat);
    // 長めサイドロック
    hv(-4.2, 3.5, -2.2, 1, 5, 1.5, hairMat);
    hv(4.2, 3.5, -2.2, 1, 5, 1.5, hairMat);
    // 後ろ髪
    hv(0, 4.2, 3.8, 9, 5.2, 1.2, hairMat);
    hv(0, 1.4, 3.7, 8, 1.4, 1.1, hairShadeMat);

    ponytailPivot = new THREE.Group();
    ponytailPivot.position.set(0, 4.5 * v, 4.4 * v);
    addVoxelBox(ponytailPivot, geo, accentMat, 2.0 * v, 1.2 * v, 1.2 * v, 0, 0, 0.4 * v, false);
    addVoxelBox(ponytailPivot, geo, hairMat, 2.5 * v, 4.8 * v, 2.0 * v, 0, -2.3 * v, 1.4 * v, true);
    addVoxelBox(ponytailPivot, geo, hairHighlightMat, 1.6 * v, 2.4 * v, 0.9 * v, -0.3 * v, -1.6 * v, 2.1 * v, false);
    addVoxelBox(ponytailPivot, geo, hairShadeMat, 1.9 * v, 2.2 * v, 1.6 * v, 0, -5.2 * v, 1.7 * v, false);
    headPivot.add(ponytailPivot);
  }

  // 5. 2関節腕（上腕 L=0.185 + 前腕/手 L=0.185）
  const makeArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.232, 0.355, 0);
    torsoPivot.add(shoulderPivot);

    addVoxelBox(shoulderPivot, geo, torsoMat, 0.094, 0.195, 0.096, 0, -0.092, 0, true);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.185, 0);
    shoulderPivot.add(elbowPivot);

    addVoxelBox(elbowPivot, geo, torsoMat, 0.086, 0.145, 0.088, 0, -0.072, 0, false);
    addVoxelBox(elbowPivot, geo, assets.collarMat, 0.090, 0.022, 0.092, 0, -0.142, 0, false);
    addVoxelBox(elbowPivot, geo, skinMat, 0.076, 0.076, 0.080, 0, -0.175, -0.005, false);

    return { shoulderPivot, elbowPivot };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // 勉強中のペン（右前腕）
  const heldPen = new THREE.Group();
  heldPen.position.set(-0.028, -0.182, -0.032);
  heldPen.rotation.set(0.45, 0, 0.22);
  addVoxelBox(heldPen, geo, accentMat, 0.018, 0.018, 0.15, 0, 0, -0.04, false);
  addVoxelBox(heldPen, geo, assets.collarMat, 0.014, 0.014, 0.032, 0, 0, -0.125, false);
  rightArm.elbowPivot.add(heldPen);

  // 休憩中のマグカップ（右前腕）
  const heldMug = new THREE.Group();
  heldMug.position.set(-0.018, -0.185, -0.045);
  heldMug.rotation.set(-Math.PI / 2, 0, 0);
  addVoxelBox(heldMug, geo, assets.mugMat, 0.074, 0.082, 0.074, 0, 0, 0, false);
  addVoxelBox(heldMug, geo, assets.mugLiquidMat, 0.058, 0.012, 0.058, 0, 0.038, 0, false);
  addVoxelBox(heldMug, geo, assets.mugMat, 0.016, 0.046, 0.028, 0.044, 0, 0, false);
  heldMug.visible = false;
  rightArm.elbowPivot.add(heldMug);

  return {
    group,
    pelvisPivot,
    torsoPivot,
    headPivot,
    ponytailPivot,
    leftShoulderPivot: leftArm.shoulderPivot,
    leftElbowPivot: leftArm.elbowPivot,
    rightShoulderPivot: rightArm.shoulderPivot,
    rightElbowPivot: rightArm.elbowPivot,
    leftHipPivot: leftLeg.hipPivot,
    leftKneePivot: leftLeg.kneePivot,
    rightHipPivot: rightLeg.hipPivot,
    rightKneePivot: rightLeg.kneePivot,
    heldPen,
    heldMug,
  };
}

const MUG_COLORS = ['#FFFFFF', '#DBEAFE', '#D1FAE5', '#FDE68A', '#E2E8F0'];
const STICKY_COLORS = ['#FEF08A', '#BAE6FD', '#BBF7D0', '#FED7AA'];

/**
 * 席ごとに少しずつ異なる小物（マグの色、ペン立て、電卓、付箋、ミニサボテン等）を配置
 * すべてテーブル奥行き内 (z ∈ [-0.58, -1.40]) に厳密に収める。
 */
export function buildSeatProps(
  seatGroup: THREE.Group,
  seedIndex: number,
  isMe: boolean,
  tabletopSurfaceY: number,
  lampMetalMat: THREE.Material,
  plantLeafMat: THREE.Material
): void {
  const mugColor = isMe ? '#EFF6FF' : MUG_COLORS[seedIndex % MUG_COLORS.length];
  const mugMat = new THREE.MeshStandardMaterial({
    color: mugColor,
    roughness: 0.36,
    metalness: 0.04,
  });

  // 陶器のマグカップ（少しだけ席ごとに位置と向きに揺らぎ）
  const mugJitterX = ((seedIndex % 3) - 1) * 0.03;
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.105, 12), mugMat);
  mug.position.set(-0.50 + mugJitterX, tabletopSurfaceY + 0.053, -0.72);
  mug.castShadow = true;
  seatGroup.add(mug);

  // コーヒー／お茶の水面
  const drink = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 0.01, 10),
    new THREE.MeshBasicMaterial({ color: seedIndex % 2 === 0 ? '#6F4E37' : '#85A374' })
  );
  drink.position.set(-0.50 + mugJitterX, tabletopSurfaceY + 0.098, -0.72);
  seatGroup.add(drink);

  // 席ごとの個性アクセサリー
  const variant = seedIndex % 4;
  if (variant === 0) {
    // ペン立て＋カラフルな2本のペン
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.115, 10), lampMetalMat);
    cup.position.set(-0.34, tabletopSurfaceY + 0.058, -1.24);
    cup.castShadow = true;
    seatGroup.add(cup);
    const p1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.16, 0.016),
      new THREE.MeshStandardMaterial({ color: isMe ? '#2563EB' : '#059669' })
    );
    p1.position.set(-0.35, tabletopSurfaceY + 0.11, -1.24);
    p1.rotation.z = 0.22;
    seatGroup.add(p1);
    const p2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.145, 0.016),
      new THREE.MeshStandardMaterial({ color: '#F59E0B' })
    );
    p2.position.set(-0.32, tabletopSurfaceY + 0.10, -1.23);
    p2.rotation.z = -0.25;
    seatGroup.add(p2);
  } else if (variant === 1) {
    // スリムな電卓
    const calc = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.02, 0.20),
      new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.6 })
    );
    calc.position.set(-0.34, tabletopSurfaceY + 0.01, -1.22);
    calc.rotation.y = 0.18;
    calc.castShadow = true;
    seatGroup.add(calc);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.024, 0.055),
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.4 })
    );
    screen.position.set(-0.345, tabletopSurfaceY + 0.012, -1.275);
    screen.rotation.y = 0.18;
    seatGroup.add(screen);
  } else if (variant === 2) {
    // ミニ付箋ブロック
    const sticky = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.028, 0.11),
      new THREE.MeshStandardMaterial({
        color: STICKY_COLORS[seedIndex % STICKY_COLORS.length],
        roughness: 0.88,
      })
    );
    sticky.position.set(-0.36, tabletopSurfaceY + 0.014, -1.22);
    sticky.rotation.y = -0.24;
    sticky.castShadow = true;
    seatGroup.add(sticky);
  } else {
    // 小さな卓上サボテン／グリーン
    const miniPot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.044, 0.085, 8),
      new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 })
    );
    miniPot.position.set(-0.34, tabletopSurfaceY + 0.043, -1.24);
    miniPot.castShadow = true;
    seatGroup.add(miniPot);
    const sprout = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.068), plantLeafMat);
    sprout.position.set(-0.34, tabletopSurfaceY + 0.11, -1.24);
    sprout.castShadow = true;
    seatGroup.add(sprout);
  }
}

export interface BookStackVisualRuntime {
  topDropGroup: THREE.Group | null;
  topDropTargetY: number;
  goalSparkles: THREE.Points | null;
  goalSparkleBaseY: Float32Array | null;
  hitbox: THREE.Mesh | null;
  stackTopPos: THREE.Vector3;
}

/**
 * 勉強時間に応じた「本＋プリント束」の山を再構築する。
 * テーブル奥行き (z ∈ [-0.44, -1.58]) に対して十分な余裕を持って配置し、空中はみ出しを完全にゼロ化。
 */
export function rebuildBookStack(
  container: THREE.Group,
  count: number,
  isMe: boolean,
  goalReached: boolean,
  isDark: boolean,
  tableTopSurfaceY: number,
  options?: {
    animateTopCount?: number;
    studentId?: string;
    softParticleTex?: THREE.Texture;
  }
): BookStackVisualRuntime {
  while (container.children.length > 0) {
    const child = container.children[0];
    disposeObjectTreeLocal(child);
    container.remove(child);
  }
  const emptyResult: BookStackVisualRuntime = {
    topDropGroup: null,
    topDropTargetY: 0,
    goalSparkles: null,
    goalSparkleBaseY: null,
    hitbox: null,
    stackTopPos: new THREE.Vector3(0.44, tableTopSurfaceY, -1.12),
  };
  if (count <= 0) return emptyResult;

  const paperPalette = isDark
    ? ['#EAE4D8', '#E2DACB', '#F0EBDD']
    : ['#FAF6EE', '#F0EBDD', '#E8DFCE'];
  const bookPalette = isMe
    ? isDark
      ? ['#6A8AA3', '#829E91', '#536C80', '#DCE8EF', '#9BB2C2']
      : ['#536C80', '#7090A8', '#829E91', '#DCE8EF', '#9BB2C2']
    : isDark
      ? ['#829E91', '#C48F65', '#6B8599', '#B87B6C', '#9BB2C2']
      : ['#829E91', '#C48F65', '#536C80', '#B87B6C', '#DCE8EF'];
  const tabPalette = ['#FDE047', '#86EFAC', '#F9A8D4', '#93C5FD'];

  // テーブル内側へしっかり収まる3つの山（中央寄りにゆったりレイアウト）
  const piles: Array<{ x: number; z: number; h: number }> = [
    { x: 0.44, z: -1.12, h: tableTopSurfaceY },
    { x: 0.06, z: -1.30, h: tableTopSurfaceY },
    { x: 0.64, z: -0.82, h: tableTopSurfaceY },
  ];

  const jitter = (idx: number, seed: number) => Math.sin(idx * 12.9898 + seed * 78.233) * 0.5;

  const animateTopCount = Math.min(3, Math.max(0, Math.min(count, options?.animateTopCount ?? 0)));
  const staticCount = count - animateTopCount;

  // InstancedMesh で冊数上限なしでも 2 ドローコール（表紙/紙束 + ページ側面）に統合
  const unitGeo = new THREE.BoxGeometry(1, 1, 1);
  const coverMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.76,
    metalness: 0.03,
  });
  const pagesMat = new THREE.MeshStandardMaterial({
    color: '#FFFEFC',
    roughness: 0.92,
  });

  const coversMesh = staticCount > 0 ? new THREE.InstancedMesh(unitGeo, coverMat, staticCount) : null;
  if (coversMesh) {
    coversMesh.castShadow = true;
    coversMesh.receiveShadow = true;
  }

  let topDropGroup: THREE.Group | null = null;
  if (animateTopCount > 0) {
    topDropGroup = new THREE.Group();
    container.add(topDropGroup);
  }

  const pageMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const goldBandMat =
    count >= 12 || goalReached
      ? new THREE.MeshStandardMaterial({
          color: '#E5B043',
          roughness: 0.3,
          metalness: 0.62,
        })
      : null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < count; i += 1) {
    let pileIdx = 0;
    if (i < 5) pileIdx = 0;
    else if (i < 9) pileIdx = 1;
    else if (i < 13) pileIdx = 2;
    else pileIdx = i % 3;

    const pile = piles[pileIdx];
    const isPaperBundle = i % 3 === 1 || (pileIdx === 2 && i % 2 === 0);

    const w = isPaperBundle ? 0.28 : 0.25 + Math.abs(jitter(i, 1)) * 0.04;
    const d = isPaperBundle ? 0.21 : 0.18 + Math.abs(jitter(i, 2)) * 0.03;
    const h = isPaperBundle ? 0.022 : 0.048 + (i % 2) * 0.008;

    const color = isPaperBundle
      ? paperPalette[i % paperPalette.length]
      : bookPalette[i % bookPalette.length];

    const ox = jitter(i, 3) * 0.022;
    const oz = jitter(i, 4) * 0.018;
    const rotY = jitter(i, 5) * 0.13;
    const bx = pile.x + ox;
    const py = pile.h + h / 2;
    const bz = pile.z + oz;

    minX = Math.min(minX, bx - w / 2);
    maxX = Math.max(maxX, bx + w / 2);
    minZ = Math.min(minZ, bz - d / 2);
    maxZ = Math.max(maxZ, bz + d / 2);

    const isAnimatedTop = i >= staticCount && topDropGroup !== null;

    if (isAnimatedTop && topDropGroup) {
      const bookMat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.76,
        metalness: 0.03,
      });
      const bookMesh = new THREE.Mesh(unitGeo, bookMat);
      bookMesh.position.set(bx, py, bz);
      bookMesh.rotation.set(0, rotY, 0);
      bookMesh.scale.set(w, h, d);
      bookMesh.castShadow = true;
      bookMesh.receiveShadow = true;
      topDropGroup.add(bookMesh);

      if (!isPaperBundle) {
        const pageMesh = new THREE.Mesh(unitGeo, pagesMat);
        pageMesh.position.set(
          bx + Math.cos(rotY) * 0.012,
          py,
          bz - Math.sin(rotY) * 0.012
        );
        pageMesh.rotation.set(0, rotY, 0);
        pageMesh.scale.set(w - 0.012, h * 0.72, d - 0.02);
        topDropGroup.add(pageMesh);
      }
    } else if (coversMesh) {
      dummy.position.set(bx, py, bz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      coversMesh.setMatrixAt(i, dummy.matrix);
      coversMesh.setColorAt(i, tmpColor.set(color));

      if (!isPaperBundle) {
        const pageMat4 = new THREE.Matrix4();
        dummy.position.set(
          bx + Math.cos(rotY) * 0.012,
          py,
          bz - Math.sin(rotY) * 0.012
        );
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(w - 0.012, h * 0.72, d - 0.02);
        dummy.updateMatrix();
        pageMat4.copy(dummy.matrix);
        pageMatrices.push(pageMat4);
      }
    }

    // 3冊〜: 本の小口からちょこんと覗くカラフルな付箋タブ（最大6個まで）
    if (count >= 3 && !isPaperBundle && i % 2 === 0 && i < 12) {
      const tabParent = isAnimatedTop && topDropGroup ? topDropGroup : container;
      const tabMat = new THREE.MeshStandardMaterial({
        color: tabPalette[i % tabPalette.length],
        roughness: 0.85,
      });
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.026), tabMat);
      const sideSign = i % 4 === 0 ? 1 : -1;
      const localOffX = sideSign * (w * 0.5 + 0.01);
      const localOffZ = jitter(i, 7) * (d * 0.55);
      tab.position.set(
        bx + Math.cos(rotY) * localOffX + Math.sin(rotY) * localOffZ,
        py + 0.003,
        bz - Math.sin(rotY) * localOffX + Math.cos(rotY) * localOffZ
      );
      tab.rotation.y = rotY;
      tabParent.add(tab);
    }

    // 12冊〜: 背表紙に金箔風の帯アクセント（達成感のあるプレミアム装丁）
    if (count >= 12 && goldBandMat && !isPaperBundle && i % 4 === 0 && i < 20) {
      const bandParent = isAnimatedTop && topDropGroup ? topDropGroup : container;
      const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 1.03, d * 1.03), goldBandMat);
      band.position.set(bx, py, bz);
      band.rotation.y = rotY;
      bandParent.add(band);
    }

    pile.h += h + 0.002;
  }

  if (coversMesh) {
    coversMesh.instanceMatrix.needsUpdate = true;
    if (coversMesh.instanceColor) coversMesh.instanceColor.needsUpdate = true;
    coversMesh.computeBoundingSphere();
    container.add(coversMesh);
  }

  if (pageMatrices.length > 0) {
    const pagesMesh = new THREE.InstancedMesh(unitGeo, pagesMat, pageMatrices.length);
    pagesMesh.castShadow = false;
    pagesMesh.receiveShadow = false;
    for (let i = 0; i < pageMatrices.length; i += 1) {
      pagesMesh.setMatrixAt(i, pageMatrices[i]);
    }
    pagesMesh.instanceMatrix.needsUpdate = true;
    pagesMesh.computeBoundingSphere();
    container.add(pagesMesh);
  }

  // 一番高い山を特定
  let tallestPile = piles[0];
  for (let p = 1; p < piles.length; p += 1) {
    if (piles[p].h > tallestPile.h) tallestPile = piles[p];
  }
  const stackTopPos = new THREE.Vector3(tallestPile.x, tallestPile.h, tallestPile.z);

  // 6冊〜（90分以上）: 最上段に小さな木製鉛筆＆メモ付箋を添える
  if (count >= 6) {
    const topperParent = topDropGroup ?? container;
    const memoMat = new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      roughness: 0.88,
    });
    const memo = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.006, 0.085), memoMat);
    memo.position.set(tallestPile.x - 0.03, tallestPile.h + 0.004, tallestPile.z + 0.02);
    memo.rotation.y = -0.22;
    topperParent.add(memo);

    const pencilGroup = new THREE.Group();
    pencilGroup.position.set(tallestPile.x + 0.035, tallestPile.h + 0.011, tallestPile.z - 0.015);
    pencilGroup.rotation.y = 0.58;

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: '#E09F3E', roughness: 0.72 })
    );
    shaft.rotation.z = Math.PI / 2;
    pencilGroup.add(shaft);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.007, 0.024, 6),
      new THREE.MeshStandardMaterial({ color: '#EAD3B3', roughness: 0.85 })
    );
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.092;
    pencilGroup.add(tip);

    const eraser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0072, 0.0072, 0.018, 6),
      new THREE.MeshStandardMaterial({ color: '#F48FB1', roughness: 0.82 })
    );
    eraser.rotation.z = Math.PI / 2;
    eraser.position.x = -0.089;
    pencilGroup.add(eraser);

    topperParent.add(pencilGroup);
  }

  // 週間目標達成のご褒美：ゴールドのミニブックエンド＆栞＆きらめきパーティクル
  let goalSparkles: THREE.Points | null = null;
  let goalSparkleBaseY: Float32Array | null = null;

  if (goalReached && goldBandMat) {
    const bookendBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.14), goldBandMat);
    bookendBase.position.set(piles[0].x + 0.19, tableTopSurfaceY + 0.007, piles[0].z);
    container.add(bookendBase);

    const bookendWall = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.21, 0.12), goldBandMat);
    bookendWall.position.set(piles[0].x + 0.18, tableTopSurfaceY + 0.105, piles[0].z);
    bookendWall.castShadow = true;
    container.add(bookendWall);

    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.11), goldBandMat);
    ribbon.position.set(piles[0].x - 0.03, piles[0].h + 0.006, piles[0].z + 0.07);
    ribbon.rotation.y = 0.28;
    container.add(ribbon);

    const sparkleCount = 10;
    const positions = new Float32Array(sparkleCount * 3);
    const baseYs = new Float32Array(sparkleCount);
    for (let s = 0; s < sparkleCount; s += 1) {
      const ang = (s / sparkleCount) * Math.PI * 2 + 0.35;
      const rad = 0.14 + (s % 3) * 0.09;
      const baseY = tableTopSurfaceY + 0.08 + (s % 4) * 0.065;
      positions[s * 3] = tallestPile.x + Math.cos(ang) * rad;
      positions[s * 3 + 1] = baseY;
      positions[s * 3 + 2] = tallestPile.z + Math.sin(ang) * rad;
      baseYs[s] = baseY;
    }
    const sparkleGeo = new THREE.BufferGeometry();
    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sparkleMat = new THREE.PointsMaterial({
      color: '#FFE08A',
      size: 0.095,
      map: options?.softParticleTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    goalSparkles = new THREE.Points(sparkleGeo, sparkleMat);
    goalSparkles.renderOrder = 25;
    container.add(goalSparkles);
    goalSparkleBaseY = baseYs;
  }

  // ホバー／タップ用ヒットボックス（本の山全体をタイトに包む）
  const maxStackH = Math.max(0.14, tallestPile.h - tableTopSurfaceY + 0.04);
  const hbW = Math.max(0.32, maxX - minX + 0.08);
  const hbD = Math.max(0.28, maxZ - minZ + 0.08);
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(hbW, maxStackH, hbD),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.set(
    (minX + maxX) / 2,
    tableTopSurfaceY + maxStackH / 2,
    (minZ + maxZ) / 2
  );
  hitbox.userData = {
    bookStackStudentId: options?.studentId || '',
    bookStackCount: count,
  };
  container.add(hitbox);

  return {
    topDropGroup,
    topDropTargetY: 0,
    goalSparkles,
    goalSparkleBaseY,
    hitbox,
    stackTopPos,
  };
}

/**
 * 小上がり境界の両面オープン・グリッド本棚（抜け感のある空間仕切り）
 */
export function buildLowBookshelfDivider(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  leafMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const depthX = 0.28;
  const widthZ = 1.96;
  const height = 0.86;
  const t = 0.038;

  // 外枠（ソフト面取り天板・底板・前後側板）
  const top = new THREE.Mesh(createSoftBoxGeometry(depthX, t, widthZ, 0.014), woodMat);
  top.position.y = height - t / 2;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  const bot = new THREE.Mesh(new THREE.BoxGeometry(depthX, t, widthZ), woodMat);
  bot.position.y = t / 2;
  bot.castShadow = true;
  bot.receiveShadow = true;
  group.add(bot);

  for (const sz of [-widthZ / 2 + t / 2, widthZ / 2 - t / 2]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(depthX, height, t), woodMat);
    side.position.set(0, height / 2, sz);
    side.castShadow = true;
    side.receiveShadow = true;
    group.add(side);
  }

  // 中棚1段＋縦仕切り2枚（3列×2段のグリッド棚）
  const midShelf = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.01, t * 0.85, widthZ - t * 2), woodMat);
  midShelf.position.y = height * 0.5;
  midShelf.castShadow = true;
  midShelf.receiveShadow = true;
  group.add(midShelf);

  for (const dz of [-widthZ / 6, widthZ / 6]) {
    const vDiv = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.01, height - t * 2, t * 0.82), woodMat);
    vDiv.position.set(0, height / 2, dz);
    vDiv.castShadow = true;
    group.add(vDiv);
  }

  // 下部スチールフレームの控えめな蹴込みライン
  const trimBar = new THREE.Mesh(new THREE.BoxGeometry(depthX + 0.012, 0.02, widthZ + 0.012), frameMat);
  trimBar.position.y = 0.01;
  group.add(trimBar);

  // 各グリッドにミニ洋書を配置（After School Library パレット・InstancedMesh で1ドローコール化）
  const bookColors = ['#536C80', '#829E91', '#C48F65', '#DCE8EF', '#9BB2C2', '#B87B6C', '#E8DFCE'];
  const shelfYs = [t, height * 0.5 + t * 0.42];
  const cellCenters = [-widthZ / 3, 0, widthZ / 3];
  const bookEntries: Array<{ y: number; z: number; h: number; w: number; color: string }> = [];

  shelfYs.forEach((sy, rowIdx) => {
    cellCenters.forEach((cz, colIdx) => {
      if (rowIdx === 1 && colIdx === 1) {
        // 中央上段は抜け感＋小さなオブジェ
        const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.13, 12), frameMat);
        vase.position.set(0, sy + 0.065, cz);
        group.add(vase);
        return;
      }
      const n = 3 + ((rowIdx + colIdx) % 2);
      let bz = cz - 0.14;
      for (let b = 0; b < n; b += 1) {
        const bw = 0.05 + (b % 2) * 0.014;
        const bh = 0.21 + ((rowIdx * 3 + colIdx + b) % 3) * 0.032;
        bookEntries.push({
          y: sy + bh / 2,
          z: bz,
          h: bh,
          w: bw,
          color: bookColors[(rowIdx * 3 + colIdx * 2 + b) % bookColors.length],
        });
        bz += bw + 0.014;
      }
    });
  });

  if (bookEntries.length > 0) {
    const bookGeo = new THREE.BoxGeometry(1, 1, 1);
    const bookMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.78 });
    const inst = new THREE.InstancedMesh(bookGeo, bookMat, bookEntries.length);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    bookEntries.forEach((entry, idx) => {
      dummy.position.set(0, entry.y, entry.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.2, entry.h, entry.w);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, tmpColor.set(entry.color));
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = false;
    group.add(inst);
  }

  // 天板上の小さな鉢植え
  const potMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.72 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.10, 14), potMat);
  pot.position.set(0, height + 0.05, -widthZ * 0.30);
  pot.castShadow = true;
  group.add(pot);

  const leafCluster = new THREE.Mesh(new THREE.DodecahedronGeometry(0.088, 0), leafMat);
  leafCluster.position.set(0, height + 0.145, -widthZ * 0.30);
  leafCluster.scale.set(1.0, 0.85, 1.0);
  leafCluster.castShadow = true;
  group.add(leafCluster);

  return group;
}

/**
 * くり抜き大窓の外壁側に取り付けるミニ張り出しベランダ
 */
export function buildCantileverBalcony(
  width: number,
  deckMat: THREE.Material,
  railMat: THREE.Material,
  potMat: THREE.Material,
  leafMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const depth = 0.56;
  const slabH = 0.075;
  const railH = 0.62;

  // ウッドデッキスラブ
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, slabH, depth), deckMat);
  deck.position.set(0, -slabH / 2, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // 下側の控えめな構造サポートブラケット
  for (const bx of [-width * 0.38, width * 0.38]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, depth * 0.72), railMat);
    bracket.position.set(bx, -slabH - 0.06, depth * 0.12);
    group.add(bracket);
  }

  // 外側トップ手すり & 両サイド手すり
  const backZ = -depth / 2 + 0.025;
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.032, 0.036), railMat);
  topRail.position.set(0, railH, backZ);
  group.add(topRail);

  for (const sx of [-width / 2 + 0.02, width / 2 - 0.02]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, depth), railMat);
    sideRail.position.set(sx, railH, 0);
    group.add(sideRail);

    const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.032, railH, 0.032), railMat);
    endPost.position.set(sx, railH / 2, backZ);
    group.add(endPost);
  }

  // 繊細な縦格子バラスター
  const postCount = Math.max(6, Math.floor(width / 0.42));
  for (let i = 1; i < postCount; i += 1) {
    const px = -width / 2 + (i / postCount) * width;
    const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.016, railH, 0.016), railMat);
    baluster.position.set(px, railH / 2, backZ);
    group.add(baluster);
  }

  // ミニマルな屋外プランター（左右2鉢）
  for (const px of [-width * 0.34, width * 0.36]) {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), potMat);
    planter.position.set(px, 0.09, -depth * 0.18);
    planter.castShadow = true;
    group.add(planter);

    for (const ox of [-0.11, 0.0, 0.11]) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.095, 0), leafMat);
      bush.position.set(px + ox, 0.23 + (ox === 0 ? 0.04 : 0), -depth * 0.18);
      bush.castShadow = true;
      group.add(bush);
    }
  }

  return group;
}

/**
 * 窓外の建築模型風ミニマルツリー
 */
export function buildArchitecturalTree(
  scale: number,
  trunkMat: THREE.Material,
  foliageMatA: THREE.Material,
  foliageMatB: THREE.Material,
  sharedCanopyGeo?: THREE.BufferGeometry,
  sharedTrunkGeo?: THREE.BufferGeometry
): THREE.Group {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(
    sharedTrunkGeo ?? new THREE.CylinderGeometry(0.06, 0.088, 1.05, 8),
    trunkMat
  );
  trunk.scale.set(scale, scale, scale);
  trunk.position.y = 0.52 * scale;
  group.add(trunk);

  // 建築模型風の柔らかな多層クラウン（尖った円錐より自然で豊かな佇まい）
  const canopyGeo = sharedCanopyGeo ?? new THREE.SphereGeometry(1, 10, 8);
  const puffs: Array<[number, number, number, number, number, number, THREE.Material]> = [
    [0, 1.48, 0, 0.62, 0.52, 0.54, foliageMatA],
    [-0.36, 1.32, 0.08, 0.44, 0.38, 0.40, foliageMatB],
    [0.34, 1.36, -0.06, 0.42, 0.36, 0.38, foliageMatA],
    [-0.12, 1.82, -0.04, 0.40, 0.35, 0.36, foliageMatB],
    [0.16, 1.78, 0.06, 0.34, 0.30, 0.32, foliageMatA],
  ];
  puffs.forEach(([px, py, pz, sx, sy, sz, mat]) => {
    const puff = new THREE.Mesh(canopyGeo, mat);
    puff.scale.set(sx * scale, sy * scale, sz * scale);
    puff.position.set(px * scale, py * scale, pz * scale);
    group.add(puff);
  });

  return group;
}

/**
 * 建築コンター風の立体山並み（THREE.Shape + ExtrudeGeometry）
 */
export function buildMountainRidge(
  width: number,
  baseHeight: number,
  peakAmp: number,
  seed: number,
  mat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const halfW = width / 2;
  const steps = 42;

  shape.moveTo(-halfW, -6.0);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = -halfW + t * width;
    const h =
      baseHeight +
      Math.sin(t * Math.PI * 2.1 + seed) * peakAmp * 0.55 +
      Math.sin(t * Math.PI * 4.7 + seed * 1.9) * peakAmp * 0.30 +
      Math.sin(t * Math.PI * 9.3 + seed * 0.7) * peakAmp * 0.15;
    shape.lineTo(x, h);
  }
  shape.lineTo(halfW, -6.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.12);

  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);
  return group;
}

/**
 * 本物の3D三日月（外円と内円の交差からくり抜いた立体メッシュ）
 */
export function buildCrescentMoon3D(radius: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  // 外側円弧と内側くり抜き円弧で滑らかな三日月を形成
  const innerR = radius * 0.84;
  const offsetX = radius * 0.42;
  const offsetY = radius * 0.16;
  const dist = Math.hypot(offsetX, offsetY);

  // 2円の交点を算出
  const a = (radius * radius - innerR * innerR + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, radius * radius - a * a));
  const midX = (a * offsetX) / dist;
  const midY = (a * offsetY) / dist;

  const p1x = midX + (h * -offsetY) / dist;
  const p1y = midY + (h * offsetX) / dist;
  const p2x = midX - (h * -offsetY) / dist;
  const p2y = midY - (h * offsetX) / dist;

  const outerStart = Math.atan2(p1y, p1x);
  const outerEnd = Math.atan2(p2y, p2x);
  const innerStart = Math.atan2(p2y - offsetY, p2x - offsetX);
  const innerEnd = Math.atan2(p1y - offsetY, p1x - offsetX);

  shape.absarc(0, 0, radius, outerStart, outerEnd, false);
  shape.absarc(offsetX, offsetY, innerR, innerStart, innerEnd, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: false,
    curveSegments: 28,
  });
  geo.translate(0, 0, -0.04);

  return new THREE.Mesh(geo, mat);
}

/**
 * 手前壁に沿う「集中ソロブース（仕切り付きキャレルデスク）」
 * - ローカル +Z が壁側（背面）、-Z が室内側（スツール・ノート側）
 */
export function buildSoloStudyBooths(
  count: number,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  trimMat: THREE.Material,
  ledMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const unitW = 1.12;
  const totalW = count * unitW;
  const depth = 0.62;
  const divH = 1.34;
  const deskY = 0.74;
  const shelfY = 1.16;
  const panelT = 0.042;

  // 背面パネル（壁側にぴったり接地）
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(totalW, divH, panelT), trimMat);
  backPanel.position.set(0, divH / 2, depth / 2 - panelT / 2);
  backPanel.receiveShadow = true;
  group.add(backPanel);

  // 仕切り側板（count + 1枚）
  for (let i = 0; i <= count; i += 1) {
    const px = -totalW / 2 + i * unitW;
    const div = new THREE.Mesh(new THREE.BoxGeometry(panelT, divH, depth), trimMat);
    div.position.set(px, divH / 2, 0);
    div.castShadow = true;
    div.receiveShadow = true;
    group.add(div);
  }

  // 通し天板デスク（角丸面取り）＋上部ミニ棚＋手元間接LEDライン
  const deskTop = new THREE.Mesh(createSoftBoxGeometry(totalW, 0.052, depth - 0.02, 0.014), woodMat);
  deskTop.position.set(0, deskY, -0.01);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  group.add(deskTop);

  const upperShelf = new THREE.Mesh(createSoftBoxGeometry(totalW, 0.036, 0.26, 0.01), woodMat);
  upperShelf.position.set(0, shelfY, depth / 2 - 0.14);
  upperShelf.castShadow = true;
  group.add(upperShelf);

  const notePageMat = registerMat(new THREE.MeshStandardMaterial({ color: '#FAF6EE', roughness: 0.92 }));
  const pinboardMat = registerMat(new THREE.MeshStandardMaterial({ color: '#829E91', roughness: 0.92 }));
  const stoolSeatMat = registerMat(new THREE.MeshStandardMaterial({ color: '#DCE8EF', roughness: 0.88 }));
  const bookPalette = ['#536C80', '#829E91', '#C48F65'];

  for (let i = 0; i < count; i += 1) {
    const cx = -totalW / 2 + (i + 0.5) * unitW;

    // 背面セージグリーン吸音ピンボード（集中ブースの図書室らしさ）
    const pinboard = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.14, 0.34, 0.018), pinboardMat);
    pinboard.position.set(cx, deskY + 0.22, depth / 2 - panelT - 0.008);
    group.add(pinboard);

    // 棚下タスクLEDライン
    const led = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.22, 0.014, 0.028), ledMat);
    led.position.set(cx, shelfY - 0.022, depth / 2 - 0.16);
    group.add(led);

    // 控えめなノート＋ペン
    const nb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.22), notePageMat);
    nb.position.set(cx - 0.04, deskY + 0.033, -0.02);
    group.add(nb);

    // 棚上の小さな本スタック（統一パレット）
    const bMat = registerMat(new THREE.MeshStandardMaterial({ color: bookPalette[i % bookPalette.length], roughness: 0.8 }));
    const sBook = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.15), bMat);
    sBook.position.set(cx - 0.30, shelfY + 0.098, depth / 2 - 0.14);
    group.add(sBook);

    // メイン椅子とテイストを揃えた木製スツール（室内側 -Z）
    const stool = new THREE.Group();
    stool.position.set(cx + (i === 1 ? 0.08 : -0.04), 0, -0.46);
    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.038, 10), woodMat);
    sBase.position.y = 0.445;
    sBase.castShadow = true;
    stool.add(sBase);
    const sSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.168, 0.026, 10), stoolSeatMat);
    sSeat.position.y = 0.474;
    sSeat.castShadow = true;
    stool.add(sSeat);
    for (let li = 0; li < 4; li += 1) {
      const ang = (li / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.013, 0.44, 6), frameMat);
      leg.position.set(Math.cos(ang) * 0.11, 0.22, Math.sin(ang) * 0.11);
      stool.add(leg);
    }
    group.add(stool);
  }

  return group;
}

export interface EntranceDoorParts {
  group: THREE.Group;
  doorPivot: THREE.Group;
}

/**
 * 手前壁右寄りの「エントランスドア（開閉ピボット付き）＋掲示板＋スリム木製ロッカー」
 * - ローカル +Z が壁側、-Z が室内側
 */
export function buildEntranceDoorCorner(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  trimMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): EntranceDoorParts {
  const group = new THREE.Group();
  const doorW = 0.92;
  const doorH = 2.16;

  // ドア枠（上・左右）
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.12, 0.075, 0.09), frameMat);
  topFrame.position.set(0, doorH + 0.02, 0);
  group.add(topFrame);
  for (const sx of [-doorW / 2 - 0.03, doorW / 2 + 0.03]) {
    const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH + 0.05, 0.09), frameMat);
    sideFrame.position.set(sx, doorH / 2, 0);
    group.add(sideFrame);
  }

  // 左蝶番基準の開閉ピボット（入退室時に室内側へスイング開閉）
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-doorW / 2, 0, 0);
  group.add(doorPivot);

  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.055), woodMat);
  doorLeaf.position.set(doorW / 2, doorH / 2, 0);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  doorPivot.add(doorLeaf);

  const glassSlit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 0.062), glassMat);
  glassSlit.position.set(doorW / 2 + 0.20, 1.24, 0);
  doorPivot.add(glassSlit);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.024, 0.055), frameMat);
  handle.position.set(doorW / 2 - 0.30, 0.98, -0.04);
  doorPivot.add(handle);

  // 左隣：ミニマル掲示板＋図書室パレットのメモカード3枚
  const board = new THREE.Mesh(createSoftBoxGeometry(0.68, 0.56, 0.036, 0.012), trimMat);
  board.position.set(-0.92, 1.48, -0.015);
  group.add(board);
  const memoColors = ['#F0EBDD', '#DCE8EF', '#D4E0DA'];
  memoColors.forEach((c, idx) => {
    const memoMat = registerMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }));
    const memo = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.19, 0.012), memoMat);
    memo.position.set(-1.10 + idx * 0.18, 1.50 + (idx === 1 ? -0.04 : 0.03), -0.034);
    memo.rotation.z = (idx - 1) * 0.06;
    group.add(memo);
  });

  // 右隣：スリムな2段木製ロッカー
  const lockerX = 0.84;
  const lockerBody = new THREE.Mesh(createSoftBoxGeometry(0.46, 1.38, 0.36, 0.016), woodMat);
  lockerBody.position.set(lockerX, 0.69, -0.18);
  lockerBody.castShadow = true;
  lockerBody.receiveShadow = true;
  group.add(lockerBody);
  const lockerGap = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.018, 0.37), frameMat);
  lockerGap.position.set(lockerX, 0.69, -0.18);
  group.add(lockerGap);
  for (const hy of [0.56, 1.20]) {
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.028), frameMat);
    knob.position.set(lockerX - 0.14, hy, -0.37);
    group.add(knob);
  }

  return { group, doorPivot };
}

/**
 * 右壁手前の「セルフ・カフェカウンター（ドリンクバー）」
 * - ローカル +X が壁側、-X が室内側
 */
export function buildSelfCafeCounter(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  accentMat: THREE.Material,
  mugMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const widthZ = 1.24;
  const depthX = 0.48;
  const height = 0.88;

  // キャビネット本体＋白木天板
  const cabinetMat = registerMat(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.86 }));
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.04, height - 0.045, widthZ - 0.04), cabinetMat);
  cabinet.position.set(0.01, (height - 0.045) / 2, 0);
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  group.add(cabinet);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(depthX + 0.03, 0.048, widthZ), woodMat);
  counterTop.position.set(0, height - 0.024, 0);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  group.add(counterTop);

  // ミニマルなコーヒーマシン
  const brewerBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.22), frameMat);
  brewerBase.position.set(0.04, height + 0.02, -0.26);
  brewerBase.castShadow = true;
  group.add(brewerBase);
  const brewerBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.20), frameMat);
  brewerBody.position.set(0.10, height + 0.17, -0.26);
  brewerBody.castShadow = true;
  group.add(brewerBody);
  const carafeMat = registerMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.28, metalness: 0.18 }));
  const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.12, 12), carafeMat);
  carafe.position.set(-0.02, height + 0.10, -0.26);
  group.add(carafe);

  // 重ねたマグカップ＆トレー（LatheGeometry陶器プロファイル）
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.36), accentMat);
  tray.position.set(-0.02, height + 0.008, 0.22);
  group.add(tray);
  const mugGeo = createLatheMugGeometry(1.0);
  for (const [mz, my] of [
    [0.14, height + 0.016],
    [0.26, height + 0.016],
    [0.20, height + 0.104],
  ]) {
    const mug = new THREE.Mesh(mugGeo, mugMat);
    mug.position.set(-0.02, my, mz);
    mug.castShadow = true;
    group.add(mug);
  }

  // ダークスレートのミニマルなカフェメニューボード（白木フレーム＋幾何学メニューライン）
  const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.44, 0.64), woodMat);
  menuFrame.position.set(depthX / 2 - 0.016, 1.50, -0.02);
  group.add(menuFrame);
  const slateMat = registerMat(new THREE.MeshStandardMaterial({ color: '#2F4152', roughness: 0.88 }));
  const menuFace = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), slateMat);
  menuFace.rotation.y = -Math.PI / 2;
  menuFace.position.set(depthX / 2 - 0.036, 1.50, -0.02);
  group.add(menuFace);
  const chalkMat = registerMat(new THREE.MeshBasicMaterial({ color: '#E8E3D5' }));
  const accentChalkMat = registerMat(new THREE.MeshBasicMaterial({ color: '#D4B47A' }));
  const titleBar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.24), accentChalkMat);
  titleBar.position.set(depthX / 2 - 0.039, 1.60, -0.02);
  group.add(titleBar);
  for (let row = 0; row < 3; row += 1) {
    const ry = 1.52 - row * 0.068;
    const labelBar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.24 - (row % 2) * 0.05), chalkMat);
    labelBar.position.set(depthX / 2 - 0.039, ry, 0.06);
    group.add(labelBar);
    const priceBar = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.07), accentChalkMat);
    priceBar.position.set(depthX / 2 - 0.039, ry, -0.18);
    group.add(priceBar);
  }

  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, widthZ - 0.14), accentMat);
  rail.position.set(depthX / 2 - 0.025, 1.18, 0);
  group.add(rail);

  return group;
}

export interface DistantTownscapeParts {
  group: THREE.Group;
  trainGroup: THREE.Group;
  beaconMesh: THREE.Mesh;
}

/**
 * 窓の外に広がる3D街並み・高架鉄道（走るミニ電車）・遠方ランドマークタワー
 */
export function buildDistantTownscape(
  bodyMat: THREE.Material,
  roofMat: THREE.Material,
  windowGlowMat: THREE.Material,
  bridgeMat: THREE.Material,
  towerMat: THREE.Material,
  beaconMat: THREE.Material,
  trainBodyMat: THREE.Material,
  trainWindowMat: THREE.Material
): DistantTownscapeParts {
  const group = new THREE.Group();

  // 決定的な疑似乱数で自然な街並みを配置
  const rand = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // 1) 谷間に並ぶ多様な建築シルエット（InstancedMesh で一括バッチ描画）
  const dummy = new THREE.Object3D();
  const bodyMatrices: THREE.Matrix4[] = [];
  const capMatrices: THREE.Matrix4[] = [];
  const windowMatrices: THREE.Matrix4[] = [];

  let cursorX = -12.6;
  let idx = 0;
  while (cursorX < 12.6) {
    const r1 = rand(idx * 3 + 1);
    const r2 = rand(idx * 3 + 2);
    const r3 = rand(idx * 3 + 3);

    const bw = 0.34 + r1 * 0.44;
    const bd = 0.28 + r2 * 0.24;
    const isTower = r3 > 0.78;
    const isHouse = r3 < 0.36;
    const bh = isTower
      ? 0.92 + r1 * 0.62
      : isHouse
        ? 0.32 + r2 * 0.22
        : 0.52 + r2 * 0.44;
    const bz = (r2 - 0.5) * 0.55;
    const baseY = -1.18;

    dummy.position.set(cursorX + bw / 2, baseY + bh / 2, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    bodyMatrices.push(dummy.matrix.clone());

    if (isHouse) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(bw * 0.72, 0.22, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(cursorX + bw / 2, baseY + bh + 0.11, bz);
      group.add(roof);
    } else if (isTower) {
      dummy.position.set(cursorX + bw / 2, baseY + bh + 0.06, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bw * 0.55, 0.12, bd * 0.55);
      dummy.updateMatrix();
      capMatrices.push(dummy.matrix.clone());
      if (r1 > 0.55) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.26, 6), towerMat);
        ant.position.set(cursorX + bw / 2 + bw * 0.12, baseY + bh + 0.24, bz);
        group.add(ant);
      }
    } else {
      dummy.position.set(cursorX + bw / 2, baseY + bh + 0.015, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bw + 0.02, 0.03, bd + 0.02);
      dummy.updateMatrix();
      capMatrices.push(dummy.matrix.clone());
    }

    // 建物正面（+Z）の小さな灯る窓グリッド
    const cols = Math.max(2, Math.floor(bw / 0.14));
    const rows = Math.max(2, Math.floor((bh - 0.12) / 0.15));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const litRoll = rand(idx * 37 + r * 11 + c * 5);
        if (litRoll < 0.56) continue;
        const wx = cursorX + ((c + 0.5) / cols) * (bw - 0.08) + 0.04;
        const wy = baseY + 0.14 + r * 0.145;
        if (wy > baseY + bh - 0.08) continue;
        dummy.position.set(wx, wy, bz + bd / 2 + 0.006);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        windowMatrices.push(dummy.matrix.clone());
      }
    }

    cursorX += bw + 0.07 + r2 * 0.18;
    idx += 1;
  }

  if (bodyMatrices.length > 0) {
    const bldgInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bodyMat, bodyMatrices.length);
    for (let i = 0; i < bodyMatrices.length; i += 1) bldgInst.setMatrixAt(i, bodyMatrices[i]);
    bldgInst.instanceMatrix.needsUpdate = true;
    bldgInst.computeBoundingSphere();
    group.add(bldgInst);
  }
  if (capMatrices.length > 0) {
    const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), roofMat, capMatrices.length);
    for (let i = 0; i < capMatrices.length; i += 1) capInst.setMatrixAt(i, capMatrices[i]);
    capInst.instanceMatrix.needsUpdate = true;
    capInst.computeBoundingSphere();
    group.add(capInst);
  }
  if (windowMatrices.length > 0) {
    const winInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.052, 0.068),
      windowGlowMat,
      windowMatrices.length
    );
    for (let i = 0; i < windowMatrices.length; i += 1) winInst.setMatrixAt(i, windowMatrices[i]);
    winInst.instanceMatrix.needsUpdate = true;
    winInst.computeBoundingSphere();
    group.add(winInst);
  }

  // 2) 谷間を横切る高架鉄道＆橋脚
  const bridgeY = -0.58;
  const bridgeZ = 0.42;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 0.055, 0.14), bridgeMat);
  deck.position.set(0, bridgeY, bridgeZ);
  group.add(deck);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(28, 0.036, 0.02), bridgeMat);
  parapet.position.set(0, bridgeY + 0.042, bridgeZ + 0.065);
  group.add(parapet);

  const pierPositions: number[] = [];
  for (let px = -12.0; px <= 12.0; px += 1.65) {
    pierPositions.push(px);
  }
  const pierInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.11, 0.72, 0.12),
    bridgeMat,
    pierPositions.length
  );
  pierPositions.forEach((px, pIdx) => {
    dummy.position.set(px, bridgeY - 0.38, bridgeZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierInst.setMatrixAt(pIdx, dummy.matrix);
  });
  pierInst.instanceMatrix.needsUpdate = true;
  pierInst.computeBoundingSphere();
  group.add(pierInst);

  // 3) 高架の上を静かに走る3両編成のシルエット電車（温かい車内灯付き）
  const trainGroup = new THREE.Group();
  trainGroup.position.set(-10, bridgeY + 0.082, bridgeZ + 0.01);
  const carGeo = new THREE.BoxGeometry(0.50, 0.11, 0.09);
  const trainWinInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.068, 0.044),
    trainWindowMat,
    12
  );
  let twIdx = 0;
  for (let car = 0; car < 3; car += 1) {
    const cx = (car - 1) * 0.56;
    const carBody = new THREE.Mesh(carGeo, trainBodyMat);
    carBody.position.set(cx, 0, 0);
    trainGroup.add(carBody);

    for (let w = 0; w < 4; w += 1) {
      const wx = cx - 0.165 + w * 0.11;
      dummy.position.set(wx, 0.008, 0.048);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trainWinInst.setMatrixAt(twIdx, dummy.matrix);
      twIdx += 1;
    }
  }
  trainWinInst.instanceMatrix.needsUpdate = true;
  trainWinInst.computeBoundingSphere();
  trainGroup.add(trainWinInst);
  group.add(trainGroup);

  // 4) 遠方のスリムなランドマークタワー（窓中央の抜けに見える位置・展望デッキ＋点滅航空灯）
  const towerGroup = new THREE.Group();
  towerGroup.position.set(-1.65, -0.95, -0.58);
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.18, 0.78, 8), towerMat);
  tBase.position.y = 0.39;
  towerGroup.add(tBase);
  const tObs = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.12, 12), towerMat);
  tObs.position.y = 0.80;
  towerGroup.add(tObs);
  const tObsGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.04, 12), windowGlowMat);
  tObsGlow.position.y = 0.80;
  towerGroup.add(tObsGlow);
  const tSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.048, 0.72, 8), towerMat);
  tSpire.position.y = 1.22;
  towerGroup.add(tSpire);
  const beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), beaconMat);
  beaconMesh.position.y = 1.60;
  towerGroup.add(beaconMesh);
  group.add(towerGroup);

  return { group, trainGroup, beaconMesh };
}
