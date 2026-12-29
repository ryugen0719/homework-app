import * as THREE from 'three';
import {
  getDeskItemById,
  getRoomStatusPreset,
  serializeDeskPublicConfig,
  type DeskLevel,
  type DeskRoomStatus,
} from '../../lib/study-desk';
import {
  buildDeskUpgradeStructure,
  buildVoxelDeskItem,
  buildVoxelDeskLamp,
  disposeNonSharedObjectTree,
  type DeskAnimatedNode,
} from './deskItemBuilders';
import {
  buildSelfCafeCounter,
  createSoftBoxGeometry,
} from './geometryBuilders';
import { getDeskMatTexture } from './textures';
import type { StudyRoomMember } from './types';

export const FLOOR_2_Y = 2.25;
export const WING_MIN_X = -0.85;
export const WING_MIN_Z = -4.30;
export const WING_MAX_Z = -0.15;
export const ALCOVE_MAX_X = 0.90;
export const CUBICLE_W = 1.45;
export const CUBICLE_D = 2.45;
export const GALLERY_WALK_Z = -0.95;

export const STAIR_X = -0.22;
export const STAIR_W = 0.94;
export const STAIR_Z_START = 2.85;
export const STAIR_Z_END = -0.35;
export const STAIR_STEPS = 14;

export interface PersonalStairWaypoint {
  x: number;
  y: number;
  z: number;
  onStairs?: boolean;
}

export interface PersonalRoomRuntime {
  studentId: string;
  isMe: boolean;
  displayName: string;
  floorY: number;
  isAlcove: boolean;
  worldCenter: THREE.Vector3;
  seatWorldPos: THREE.Vector3;
  standWorldPos: THREE.Vector3;
  seatY: number;
  seatRotY: number;
  roomGroup: THREE.Group;
  deskCustomGroup: THREE.Group;
  deskLevelGroup: THREE.Group;
  lampContainer: THREE.Group;
  lampBulbMat: THREE.MeshStandardMaterial;
  deskMatMeshMat: THREE.MeshStandardMaterial;
  nameplateCanvas: HTMLCanvasElement;
  nameplateTex: THREE.CanvasTexture;
  statusCanvas: HTMLCanvasElement;
  statusTex: THREE.CanvasTexture;
  animatedDecorNodes: DeskAnimatedNode[];
  lastSig: string;
  tabletopSurfaceY: number;
}

export interface PersonalAnnexResult {
  annexGroup: THREE.Group;
  rooms: PersonalRoomRuntime[];
  hitboxes: THREE.Mesh[];
  annexCenter: THREE.Vector3;
  pilotiCenter: THREE.Vector3;
  stairCenter: THREE.Vector3;
  stairWaypoints: PersonalStairWaypoint[];
  doorWorldX: number;
  doorThresholdZ: number;
  doorInnerZ: number;
  doorPivot: THREE.Group;
  bulletinBoardPos: THREE.Vector3;
  galleryWalkZ: number;
  wingMinX: number;
  wingMaxX: number;
  wingMinZ: number;
  wingMaxZ: number;
  disposables: THREE.CanvasTexture[];
  backWallFadeRefs: THREE.Object3D[];
  leftWallFadeRefs: THREE.Object3D[];
}

function drawRoomNameplate(
  canvas: HTMLCanvasElement,
  displayName: string,
  level: DeskLevel,
  accentColor: string,
  isMe: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = isMe ? '#24364B' : '#FAF5EB';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accentColor || '#627586';
  ctx.fillRect(0, 0, 12, h);

  ctx.fillStyle = isMe ? '#F8FAFC' : '#1E293B';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(displayName.slice(0, 6), 22, h / 2 + 1);

  const badgeText = `Lv.${level}`;
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  const badgeW = 64;
  const badgeH = 34;
  const bx = w - badgeW - 12;
  const by = (h - badgeH) / 2;
  ctx.fillStyle = level >= 4 ? '#E5BD67' : level >= 3 ? '#7D9984' : '#627586';
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, badgeH, 8);
  ctx.fill();
  ctx.fillStyle = level >= 4 ? '#1E293B' : '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, bx + badgeW / 2, h / 2 + 1);
}

function resolveStatusDisplay(
  member: StudyRoomMember | undefined,
  roomStatus: DeskRoomStatus | null | undefined
): { label: string; bgColor: string; textColor: string } {
  if (member?.status === 'running' && member.studySpot === 'personal') {
    return {
      label: '📚 個室で勉強中',
      bgColor: '#285240',
      textColor: '#ECFDF5',
    };
  }
  if (member?.status === 'running') {
    return {
      label: '✏️ 1F大机で勉強中',
      bgColor: '#314D6A',
      textColor: '#EFF6FF',
    };
  }
  if (member?.status === 'paused') {
    return {
      label: '☕ ラウンジ休憩',
      bgColor: '#7A572A',
      textColor: '#FFFBEB',
    };
  }
  if (roomStatus && roomStatus.text) {
    const presetMeta = getRoomStatusPreset(roomStatus.preset);
    const emoji = presetMeta?.emoji || '📌';
    return {
      label: `${emoji} ${roomStatus.text}`,
      bgColor: presetMeta?.color || '#627586',
      textColor: '#FFFFFF',
    };
  }
  return {
    label: '空室',
    bgColor: '#E8DFCE',
    textColor: '#525E6B',
  };
}

function drawStatusPlaque(
  canvas: HTMLCanvasElement,
  member: StudyRoomMember | undefined,
  roomStatus: DeskRoomStatus | null | undefined
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const st = resolveStatusDisplay(member, roomStatus);

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = st.bgColor;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 16);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 14);
  ctx.stroke();

  ctx.fillStyle = st.textColor;
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(st.label.slice(0, 11), w / 2, h / 2 + 1);
}

/**
 * 角丸コンクリートプランター植えのローポリ有機フィカスツリー（Voxel×Low-Poly融合）
 */
function buildCourtyardFicusTree(
  scale: number,
  planterMat: THREE.Material,
  soilMat: THREE.Material,
  trunkMat: THREE.Material,
  leafMatA: THREE.Material,
  leafMatB: THREE.Material,
  leafMatC: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // 角丸コンクリート／ストーンプランター
  const planter = new THREE.Mesh(
    createSoftBoxGeometry(0.46, 0.36, 0.46, 0.024),
    planterMat
  );
  planter.position.y = 0.18;
  planter.castShadow = true;
  planter.receiveShadow = true;
  g.add(planter);

  // 土（天面からわずかに上、内側に絞って共面ゼロ）
  const soil = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.022, 0.38), soilMat);
  soil.position.y = 0.368;
  g.add(soil);

  // テーパー幹＋2本枝（有機的ローポリ円柱）
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.62, 8), trunkMat);
  trunk.position.y = 0.67;
  trunk.castShadow = true;
  g.add(trunk);

  const branchL = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.028, 0.28, 6), trunkMat);
  branchL.position.set(-0.08, 0.88, 0.04);
  branchL.rotation.set(0.18, 0, 0.48);
  branchL.castShadow = true;
  g.add(branchL);

  const branchR = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.028, 0.26, 6), trunkMat);
  branchR.position.set(0.08, 0.86, -0.05);
  branchR.rotation.set(-0.18, 0, -0.44);
  branchR.castShadow = true;
  g.add(branchR);

  // 多層ローポリ有機ファセット樹冠（9 lobes × Dodecahedron / Icosahedron）
  const geoDode = new THREE.DodecahedronGeometry(1, 0);
  const geoIco = new THREE.IcosahedronGeometry(1, 0);
  const clusters: Array<[number, number, number, number, number, number, number, THREE.Material, boolean]> = [
    [0, 1.14, 0, 0.30, 0.24, 0.28, 0.15, leafMatA, true],
    [-0.19, 1.02, 0.13, 0.21, 0.18, 0.20, -0.35, leafMatB, false],
    [0.21, 1.05, -0.10, 0.22, 0.19, 0.20, 0.42, leafMatB, true],
    [0.09, 1.33, 0.08, 0.21, 0.17, 0.20, -0.22, leafMatC, false],
    [-0.12, 1.29, -0.11, 0.19, 0.16, 0.19, 0.28, leafMatA, true],
    [0.02, 1.46, -0.02, 0.15, 0.13, 0.15, 0.08, leafMatC, false],
    [0.15, 0.96, 0.17, 0.16, 0.14, 0.16, -0.18, leafMatA, true],
    [-0.16, 1.07, -0.17, 0.16, 0.14, 0.15, 0.34, leafMatB, false],
    [0.0, 0.96, -0.18, 0.15, 0.13, 0.15, -0.42, leafMatC, true],
  ];
  for (const [cx, cy, cz, sx, sy, sz, rot, mat, useDode] of clusters) {
    const m = new THREE.Mesh(useDode ? geoDode : geoIco, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(cx, cy, cz);
    m.rotation.set(rot * 0.4, rot, rot * 0.25);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * L字2層ディオラマ（中央14段オープン階段 ＋ 1Fピロティ中庭 ＋ 2F個人ルーム階）を構築する。
 *
 * 厳格な非重複設計（Z-fighting / 法線不整合 / 黒い折れゼロ）：
 * - 1Fスラブは StudyRoom3D の Block A (x<=0.85, z>=-1.60) と完全に排他分割：
 *     - North Connector : x ∈ [-0.85, +0.85], z ∈ [-4.30, -1.60]
 *     - East Piloti     : x ∈ [+0.85, wingMaxX], z ∈ [-4.30, -0.15]
 * - 2Fスラブは 4本フレームのスレート青ファサード (h=0.24m) の内側にインセットして共面を完全排除。
 */
export function buildPersonalRoomsAnnex(params: {
  members: StudyRoomMember[];
  mainMaxX: number;
  mainMinZ: number;
  floorTopMat: THREE.Material;
  wallColor: string;
  wallTrimColor: string;
  tableTopMat: THREE.Material;
  tableFrameMat: THREE.Material;
  lampMetalMat: THREE.Material;
  lampBrassMat: THREE.Material;
  mugMat: THREE.Material;
  plantLeafMatA: THREE.Material;
  plantLeafMatB: THREE.Material;
  stemMat: THREE.Material;
  rugTex: THREE.Texture;
  birchTex: THREE.Texture;
  woodDeckTex: THREE.Texture;
  woodBumpTex: THREE.Texture;
  plasterBumpTex: THREE.Texture;
  contactShadowTex: THREE.Texture;
  bulletinTex: THREE.Texture;
  unitBoxGeo: THREE.BufferGeometry;
  hitboxMat: THREE.Material;
  isDark: boolean;
  registerBackFade: <T extends THREE.Material>(m: T) => T;
  registerLeftFade: <T extends THREE.Material>(m: T) => T;
}): PersonalAnnexResult {
  const {
    members,
    mainMaxX,
    mainMinZ,
    floorTopMat,
    wallColor,
    wallTrimColor,
    tableTopMat,
    tableFrameMat,
    lampMetalMat,
    lampBrassMat,
    mugMat,
    plantLeafMatA,
    plantLeafMatB,
    stemMat,
    rugTex,
    birchTex,
    woodDeckTex,
    woodBumpTex,
    plasterBumpTex,
    contactShadowTex,
    bulletinTex,
    unitBoxGeo,
    hitboxMat,
    isDark,
    registerBackFade,
    registerLeftFade,
  } = params;

  const annexGroup = new THREE.Group();
  const rooms: PersonalRoomRuntime[] = [];
  const hitboxes: THREE.Mesh[] = [];
  const disposables: THREE.CanvasTexture[] = [];
  const backWallFadeRefs: THREE.Object3D[] = [];
  const leftWallFadeRefs: THREE.Object3D[] = [];

  const count = Math.max(1, members.length);
  const rowCount = Math.max(4, count - 1);
  const wingMinX = WING_MIN_X;
  const wingMaxX = ALCOVE_MAX_X + rowCount * CUBICLE_W;
  const wingMinZ = WING_MIN_Z;
  const wingMaxZ = WING_MAX_Z;
  const wingW = wingMaxX - wingMinX;
  const wingD = wingMaxZ - wingMinZ;
  const wingCenterX = (wingMinX + wingMaxX) / 2;
  const wingCenterZ = (wingMinZ + wingMaxZ) / 2;

  const wallT = 0.10;
  const fasciaH = 0.24;
  const fasciaT = 0.10;
  const f2SoffitY = FLOOR_2_Y - fasciaH;

  // ── 共通PBRマテリアル（Wood / Concrete / Metal / Glass / Foliage） ──
  const birchMat = new THREE.MeshStandardMaterial({
    color: '#E2CCA9',
    map: birchTex,
    bumpMap: woodBumpTex,
    bumpScale: 0.014,
    roughness: 0.78,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: '#E8D8BC',
    map: woodDeckTex,
    bumpMap: woodBumpTex,
    bumpScale: 0.018,
    roughness: 0.82,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#627586',
    roughness: 0.42,
    metalness: 0.34,
  });
  const lWingMat = new THREE.MeshStandardMaterial({
    color: '#748899',
    bumpMap: plasterBumpTex,
    bumpScale: 0.010,
    roughness: 0.78,
    metalness: 0.06,
  });
  const dividerMat = new THREE.MeshStandardMaterial({
    color: '#D5DDD5',
    bumpMap: plasterBumpTex,
    bumpScale: 0.010,
    roughness: 0.90,
  });
  const innerWallMat = new THREE.MeshStandardMaterial({
    color: wallColor,
    bumpMap: plasterBumpTex,
    bumpScale: 0.012,
    roughness: 0.90,
  });
  const planterMat = new THREE.MeshStandardMaterial({
    color: '#D8D4CC',
    bumpMap: plasterBumpTex,
    bumpScale: 0.016,
    roughness: 0.90,
  });
  const leafMatC = new THREE.MeshStandardMaterial({
    color: '#9CB89E',
    roughness: 0.82,
  });
  const glassRailMat = new THREE.MeshPhysicalMaterial({
    color: '#DCEAF8',
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 0.85,
    clearcoatRoughness: 0.10,
    depthWrite: false,
  });
  const contactAoMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const addContactAo = (x: number, y: number, z: number, sx: number, sz: number) => {
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), contactAoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(x, y + 0.004, z);
    annexGroup.add(ao);
  };

  // ── 1. 排他分割された1F床スラブ（Block A と共面・重複ゼロ） ──
  // 1a. North Connector: x ∈ [wingMinX, mainMaxX], z ∈ [wingMinZ, mainMinZ]
  const connW = mainMaxX - wingMinX;
  const connD = mainMinZ - wingMinZ;
  const connSlab = new THREE.Mesh(new THREE.BoxGeometry(connW, 0.28, connD), floorTopMat);
  connSlab.position.set((wingMinX + mainMaxX) / 2, -0.14, (wingMinZ + mainMinZ) / 2);
  connSlab.receiveShadow = true;
  annexGroup.add(connSlab);

  // 1b. East Piloti Slab: x ∈ [mainMaxX, wingMaxX], z ∈ [wingMinZ, wingMaxZ]
  const eastW = wingMaxX - mainMaxX;
  const eastSlab = new THREE.Mesh(new THREE.BoxGeometry(eastW, 0.28, wingD), floorTopMat);
  eastSlab.position.set((mainMaxX + wingMaxX) / 2, -0.14, wingCenterZ);
  eastSlab.receiveShadow = true;
  annexGroup.add(eastSlab);

  // ── 2. 階段下の構造コア壁 ＋ 窪んだ木製玄関ドア（doorPivot） ──
  const coreZStart = wingMinZ + wallT;
  const coreZEnd = -0.45;
  const coreD = coreZEnd - coreZStart;
  const coreW = mainMaxX - wingMinX;
  const coreWall = new THREE.Mesh(
    new THREE.BoxGeometry(coreW, f2SoffitY, coreD),
    innerWallMat
  );
  coreWall.position.set(
    (wingMinX + mainMaxX) / 2,
    f2SoffitY / 2,
    (coreZStart + coreZEnd) / 2
  );
  coreWall.castShadow = true;
  coreWall.receiveShadow = true;
  annexGroup.add(coreWall);

  // ドア（階段右側 x = +0.55, z = -0.44、階段右ささら桁 x = +0.25 と完全非干渉）
  const doorWorldX = 0.54;
  const doorThresholdZ = coreZEnd + 0.04;
  const doorInnerZ = doorThresholdZ + 0.52;
  const doorW = 0.50;
  const doorH = 1.68;

  const doorFrameMat = new THREE.MeshStandardMaterial({ color: '#4E6070', roughness: 0.72 });
  const doorFrameBack = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.08, doorH + 0.05, 0.05),
    doorFrameMat
  );
  doorFrameBack.position.set(doorWorldX, doorH / 2 + 0.01, coreZEnd + 0.025);
  annexGroup.add(doorFrameBack);

  const doorPivot = new THREE.Group();
  // フレーム前面 (-0.400) より +2mm 手前から扉面を配置してめり込み・Z-fightingゼロ
  doorPivot.position.set(doorWorldX - doorW / 2, 0.01, coreZEnd + 0.072);
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 0.02, doorH - 0.02, 0.04),
    new THREE.MeshStandardMaterial({ color: '#586A7A', roughness: 0.64 })
  );
  doorLeaf.position.set((doorW - 0.02) / 2, (doorH - 0.02) / 2, 0);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);

  const doorHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.14, 0.035),
    lampBrassMat
  );
  doorHandle.position.set(doorW - 0.10, 0.86, 0.032);
  doorPivot.add(doorHandle);
  annexGroup.add(doorPivot);

  // ── 3. 1Fピロティ中庭（ウッドデッキ・背面壁＋掲示板・鉄骨柱6本・フィカス3本・ベンチ2脚・カフェ） ──
  // 背面壁（x ∈ [mainMaxX, wingMaxX]、coreWallと非重複）
  const pilotiBackWallMat = registerBackFade(
    new THREE.MeshStandardMaterial({
      color: wallColor,
      bumpMap: plasterBumpTex,
      bumpScale: 0.012,
      roughness: 0.90,
    })
  );
  const pilotiBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(eastW, f2SoffitY, wallT),
    pilotiBackWallMat
  );
  pilotiBackWall.position.set((mainMaxX + wingMaxX) / 2, f2SoffitY / 2, wingMinZ + wallT / 2);
  pilotiBackWall.receiveShadow = true;
  pilotiBackWall.castShadow = true;
  annexGroup.add(pilotiBackWall);
  backWallFadeRefs.push(pilotiBackWall);

  // 週間目標掲示板（ピロティ背面壁にマウント・裏板＋前面PlaneでZ-fightingゼロ）
  const boardX = 2.45;
  const boardY = 1.24;
  const boardZ = wingMinZ + wallT + 0.035;
  const boardFrameMat = registerBackFade(
    new THREE.MeshStandardMaterial({ color: '#E2CCA9', map: birchTex, roughness: 0.78 })
  );
  const boardFrame = new THREE.Mesh(
    createSoftBoxGeometry(1.42, 0.86, 0.048, 0.014),
    boardFrameMat
  );
  boardFrame.position.set(boardX, boardY, boardZ);
  annexGroup.add(boardFrame);
  backWallFadeRefs.push(boardFrame);

  const boardFaceMat = registerBackFade(
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: bulletinTex,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 0.74), boardFaceMat);
  boardFace.position.set(boardX, boardY, boardZ + 0.032);
  annexGroup.add(boardFace);
  backWallFadeRefs.push(boardFace);

  // すのこウッドデッキ（y ∈ [0.006, 0.056]）
  const deckXMin = mainMaxX + 0.02;
  const deckXMax = wingMaxX - 0.04;
  const deckZMin = wingMinZ + wallT + 0.02;
  const deckZMax = wingMaxZ - 0.04;
  const deckW = deckXMax - deckXMin;
  const deckD = deckZMax - deckZMin;
  const deckTopY = 0.056;
  const pilotiDeck = new THREE.Mesh(
    new THREE.BoxGeometry(deckW, 0.05, deckD),
    woodDeckMat
  );
  pilotiDeck.position.set((deckXMin + deckXMax) / 2, 0.031, (deckZMin + deckZMax) / 2);
  pilotiDeck.receiveShadow = true;
  annexGroup.add(pilotiDeck);

  // スレート青ピロティ鉄骨柱（6本以上・deckTopY から fascia底 f2SoffitY まで厳密接地）
  const colH = f2SoffitY - deckTopY;
  const colGeo = new THREE.BoxGeometry(0.15, colH, 0.15);
  const colXs = [mainMaxX + 0.16, 3.80, wingMaxX - 0.12];
  if (wingMaxX > 7.8) {
    colXs.splice(2, 0, (3.80 + wingMaxX - 0.12) / 2);
  }
  const colZs = [wingMinZ + 0.24, wingMaxZ - 0.12];
  for (const cx of colXs) {
    for (const cz of colZs) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, deckTopY + colH / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      annexGroup.add(col);
    }
  }

  // ローポリ有機フィカスツリー3本（角丸コンクリートプランター＋接地AO）
  const soilMat = new THREE.MeshStandardMaterial({ color: '#5A4A3A', roughness: 0.95 });
  const treeXs = [1.26, 3.92, wingMaxX - 0.56];
  if (wingMaxX > 7.8) {
    treeXs.splice(2, 0, (3.92 + wingMaxX - 0.56) / 2);
  }
  treeXs.forEach((tx, ti) => {
    const scale = ti === 1 ? 0.96 : 1.06;
    const tree = buildCourtyardFicusTree(
      scale,
      planterMat,
      soilMat,
      stemMat,
      plantLeafMatA,
      plantLeafMatB,
      leafMatC
    );
    tree.position.set(tx, deckTopY, -0.58);
    annexGroup.add(tree);
    addContactAo(tx, deckTopY, -0.58, 0.78 * scale, 0.78 * scale);
  });

  // すのこ木製ベンチ2脚＋接地AO
  const buildBench = (lenX: number, depZ: number) => {
    const bg = new THREE.Group();
    const seatTop = new THREE.Mesh(
      createSoftBoxGeometry(lenX, 0.055, depZ, 0.015),
      birchMat
    );
    seatTop.position.y = 0.38;
    seatTop.castShadow = true;
    seatTop.receiveShadow = true;
    bg.add(seatTop);
    const legOff = Math.max(lenX, depZ) * 0.36;
    const isAlongX = lenX >= depZ;
    for (const off of [-legOff, legOff]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? 0.07 : depZ * 0.82, 0.352, isAlongX ? depZ * 0.82 : 0.07),
        steelMat
      );
      leg.position.set(isAlongX ? off : 0, 0.176, isAlongX ? 0 : off);
      leg.castShadow = true;
      bg.add(leg);
    }
    return bg;
  };
  const benchLeft = buildBench(0.42, 1.18);
  benchLeft.position.set(1.52, deckTopY, -1.85);
  annexGroup.add(benchLeft);
  addContactAo(1.52, deckTopY, -1.85, 0.70, 1.48);

  const benchRight = buildBench(1.16, 0.42);
  benchRight.position.set(wingMaxX - 1.75, deckTopY, -0.96);
  annexGroup.add(benchRight);
  addContactAo(wingMaxX - 1.75, deckTopY, -0.96, 1.46, 0.70);

  // セルフ・カフェカウンター（ピロティ右奥コーナー＋接地AO）
  const cafeCounter = buildSelfCafeCounter(
    birchMat,
    steelMat,
    lampBrassMat,
    mugMat,
    (m) => m
  );
  cafeCounter.position.set(wingMaxX - 0.56, deckTopY, -2.55);
  annexGroup.add(cafeCounter);
  addContactAo(wingMaxX - 0.56, deckTopY, -2.55, 0.78, 1.54);

  // ── 4. 中央14段ストレート・オープン階段（手前 z=+2.85 → 奥 z=-0.35, y=2.25） ──
  const stairRunZ = STAIR_Z_START - STAIR_Z_END; // 3.20m
  const stepRise = FLOOR_2_Y / (STAIR_STEPS + 1);
  const stepRun = stairRunZ / STAIR_STEPS;
  const beamLen = Math.hypot(stairRunZ, FLOOR_2_Y);
  // 右手系確認：Z軸方向に沿うボックスが -Z 側で高くなるため rotation.x は正 (+atan2)
  const beamAngle = Math.atan2(FLOOR_2_Y, stairRunZ);
  const stairMidZ = (STAIR_Z_START + STAIR_Z_END) / 2;

  const stringerGeo = new THREE.BoxGeometry(0.056, 0.11, beamLen);
  for (const sxOff of [-STAIR_W / 2 + 0.06, STAIR_W / 2 - 0.06]) {
    const stringer = new THREE.Mesh(stringerGeo, steelMat);
    stringer.position.set(STAIR_X + sxOff, FLOOR_2_Y / 2 - 0.08, stairMidZ);
    stringer.rotation.x = beamAngle;
    stringer.castShadow = true;
    annexGroup.add(stringer);
  }

  const treadGeo = createSoftBoxGeometry(STAIR_W, 0.044, stepRun + 0.03, 0.01);
  const balusterGeo = new THREE.BoxGeometry(0.022, 0.78, 0.022);
  const balusterInst = new THREE.InstancedMesh(balusterGeo, steelMat, STAIR_STEPS * 2);
  balusterInst.castShadow = true;
  const balDummy = new THREE.Object3D();
  let balIdx = 0;
  for (let s = 0; s < STAIR_STEPS; s += 1) {
    const sz = STAIR_Z_START - (s + 0.5) * stepRun;
    const sy = (s + 1) * stepRise;
    const tread = new THREE.Mesh(treadGeo, birchMat);
    tread.position.set(STAIR_X, sy, sz);
    tread.castShadow = true;
    tread.receiveShadow = true;
    annexGroup.add(tread);

    // 縦手すり子（InstancedMesh 最適化・両側全段）
    for (const sxOff of [-STAIR_W / 2 + 0.015, STAIR_W / 2 - 0.015]) {
      balDummy.position.set(STAIR_X + sxOff, sy + 0.39, sz);
      balDummy.rotation.set(0, 0, 0);
      balDummy.scale.set(1, 1, 1);
      balDummy.updateMatrix();
      balusterInst.setMatrixAt(balIdx, balDummy.matrix);
      balIdx += 1;
    }
  }
  balusterInst.instanceMatrix.needsUpdate = true;
  balusterInst.computeBoundingSphere();
  annexGroup.add(balusterInst);

  // 両側の斜めハンドレール
  const handrailGeo = new THREE.BoxGeometry(0.042, 0.036, beamLen + 0.14);
  for (const sxOff of [-STAIR_W / 2 + 0.015, STAIR_W / 2 - 0.015]) {
    const rail = new THREE.Mesh(handrailGeo, steelMat);
    rail.position.set(STAIR_X + sxOff, FLOOR_2_Y / 2 + 0.76, stairMidZ);
    rail.rotation.x = beamAngle;
    rail.castShadow = true;
    annexGroup.add(rail);
  }

  // ── 5. 2Fスラブ（4本スレート青ファサード枠＋内側インセット床で共面ゼロ） ──
  const frontFascia = new THREE.Mesh(
    new THREE.BoxGeometry(wingW, fasciaH, fasciaT),
    steelMat
  );
  frontFascia.position.set(wingCenterX, FLOOR_2_Y - fasciaH / 2, wingMaxZ - fasciaT / 2);
  frontFascia.castShadow = true;
  frontFascia.receiveShadow = true;
  annexGroup.add(frontFascia);

  const backFascia = new THREE.Mesh(
    new THREE.BoxGeometry(wingW, fasciaH, fasciaT),
    steelMat
  );
  backFascia.position.set(wingCenterX, FLOOR_2_Y - fasciaH / 2, wingMinZ + fasciaT / 2);
  backFascia.receiveShadow = true;
  annexGroup.add(backFascia);

  const sideFasciaD = wingD - fasciaT * 2;
  const leftFascia = new THREE.Mesh(
    new THREE.BoxGeometry(fasciaT, fasciaH, sideFasciaD),
    steelMat
  );
  leftFascia.position.set(wingMinX + fasciaT / 2, FLOOR_2_Y - fasciaH / 2, wingCenterZ);
  leftFascia.receiveShadow = true;
  annexGroup.add(leftFascia);

  const rightFascia = new THREE.Mesh(
    new THREE.BoxGeometry(fasciaT, fasciaH, sideFasciaD),
    steelMat
  );
  rightFascia.position.set(wingMaxX - fasciaT / 2, FLOOR_2_Y - fasciaH / 2, wingCenterZ);
  rightFascia.castShadow = true;
  rightFascia.receiveShadow = true;
  annexGroup.add(rightFascia);

  // 2Fクリーム床スラブ（4本ファサードの内側にぴったり収め、Z-fightingゼロ）
  const innerFloorW = wingW - fasciaT * 2;
  const innerFloorD = wingD - fasciaT * 2;
  const f2FloorSlab = new THREE.Mesh(
    new THREE.BoxGeometry(innerFloorW, fasciaH - 0.02, innerFloorD),
    floorTopMat
  );
  f2FloorSlab.position.set(wingCenterX, FLOOR_2_Y - (fasciaH - 0.02) / 2, wingCenterZ);
  f2FloorSlab.receiveShadow = true;
  annexGroup.add(f2FloorSlab);

  // 2Fフロントガラス＆スレート手すり（階段開口部を避けて左右2分割）
  const railZ = wingMaxZ - 0.06;
  const railH = 0.78;
  const addGalleryRailSegment = (x0: number, x1: number) => {
    const segW = x1 - x0;
    if (segW < 0.08) return;
    const cx = (x0 + x1) / 2;
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(segW - 0.04, railH - 0.08, 0.026),
      glassRailMat
    );
    glass.position.set(cx, FLOOR_2_Y + (railH - 0.08) / 2 + 0.02, railZ);
    annexGroup.add(glass);

    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(segW, 0.036, 0.046),
      steelMat
    );
    topRail.position.set(cx, FLOOR_2_Y + railH, railZ);
    annexGroup.add(topRail);

    const posts = Math.max(2, Math.round(segW / 1.45) + 1);
    for (let i = 0; i < posts; i += 1) {
      const px = x0 + (i / (posts - 1)) * segW;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, railH, 0.036), steelMat);
      post.position.set(px, FLOOR_2_Y + railH / 2, railZ);
      annexGroup.add(post);
    }
  };
  addGalleryRailSegment(wingMinX + 0.14, STAIR_X - STAIR_W / 2 - 0.02);
  addGalleryRailSegment(STAIR_X + STAIR_W / 2 + 0.02, wingMaxX - 0.06);

  // 右端リターン手すり
  const returnZ0 = -1.75;
  const returnZ1 = railZ - 0.03;
  const returnD = returnZ1 - returnZ0;
  const returnX = wingMaxX - 0.06;
  const returnGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.026, railH - 0.08, returnD - 0.04),
    glassRailMat
  );
  returnGlass.position.set(returnX, FLOOR_2_Y + (railH - 0.08) / 2 + 0.02, (returnZ0 + returnZ1) / 2);
  annexGroup.add(returnGlass);
  const returnTop = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.036, returnD), steelMat);
  returnTop.position.set(returnX, FLOOR_2_Y + railH, (returnZ0 + returnZ1) / 2);
  annexGroup.add(returnTop);

  // ── 6. 2F外壁（左壁と背面壁は角で完全に排他接続） ──
  const f2WallH = 1.88;
  const f2LeftWallMat = registerLeftFade(
    new THREE.MeshStandardMaterial({
      color: wallColor,
      bumpMap: plasterBumpTex,
      bumpScale: 0.012,
      roughness: 0.90,
    })
  );
  const f2LeftTrimMat = registerLeftFade(
    new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 })
  );
  const f2LeftWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, f2WallH, wingD),
    f2LeftWallMat
  );
  f2LeftWall.position.set(wingMinX + wallT / 2, FLOOR_2_Y + f2WallH / 2, wingCenterZ);
  f2LeftWall.receiveShadow = true;
  f2LeftWall.castShadow = true;
  annexGroup.add(f2LeftWall);
  leftWallFadeRefs.push(f2LeftWall);

  const f2LeftCap = new THREE.Mesh(
    new THREE.BoxGeometry(wallT + 0.02, 0.05, wingD),
    f2LeftTrimMat
  );
  f2LeftCap.position.set(wingMinX + wallT / 2, FLOOR_2_Y + f2WallH + 0.025, wingCenterZ);
  annexGroup.add(f2LeftCap);
  leftWallFadeRefs.push(f2LeftCap);

  // 背面壁は x = wingMinX + wallT から開始（左壁と角重複ゼロ）
  const f2BackW = wingW - wallT;
  const f2BackWallMat = registerBackFade(
    new THREE.MeshStandardMaterial({
      color: wallColor,
      bumpMap: plasterBumpTex,
      bumpScale: 0.012,
      roughness: 0.90,
    })
  );
  const f2BackTrimMat = registerBackFade(
    new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 })
  );
  const f2BackWall = new THREE.Mesh(
    new THREE.BoxGeometry(f2BackW, f2WallH, wallT),
    f2BackWallMat
  );
  f2BackWall.position.set(wingMinX + wallT + f2BackW / 2, FLOOR_2_Y + f2WallH / 2, wingMinZ + wallT / 2);
  f2BackWall.receiveShadow = true;
  f2BackWall.castShadow = true;
  annexGroup.add(f2BackWall);
  backWallFadeRefs.push(f2BackWall);

  const f2BackCap = new THREE.Mesh(
    new THREE.BoxGeometry(f2BackW, 0.05, wallT + 0.02),
    f2BackTrimMat
  );
  f2BackCap.position.set(wingMinX + wallT + f2BackW / 2, FLOOR_2_Y + f2WallH + 0.025, wingMinZ + wallT / 2);
  annexGroup.add(f2BackCap);
  backWallFadeRefs.push(f2BackCap);

  // ── 7. 2F個人ルーム（Room 1 アルコーブ ＋ Rooms 2–5+ 列個室） ──
  const tabletopSurfaceY = 0.74;
  const deskGeo = createSoftBoxGeometry(1.24, 0.052, 0.74, 0.014);
  const deskMatGeo = new THREE.BoxGeometry(0.84, 0.012, 0.48);
  const legGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.71, 8);
  const chairSeatGeo = createSoftBoxGeometry(0.40, 0.044, 0.38, 0.012);
  const chairBackGeo = createSoftBoxGeometry(0.40, 0.26, 0.044, 0.012);
  const chairLegGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.38, 8);
  const backingMat = new THREE.MeshStandardMaterial({ color: '#E8DFCE', roughness: 0.80 });
  const dividerH = 1.46;
  const lWingH = 0.94;
  const lWingW = 0.70;
  const lWingD = 0.08;
  const cubicleCenterZ = (wingMinZ + wallT + (-1.75)) / 2; // -2.975
  const cubicleFrontZ = -1.75;
  const divStartZ = wingMinZ + wallT + 0.002;
  const divEndZ = cubicleFrontZ - lWingD / 2 - 0.004;
  const divLen = divEndZ - divStartZ;

  // 仕切り壁（Room 2〜last の左端＆右端・フェード登録しない内部壁）
  for (let dIdx = 0; dIdx <= rowCount; dIdx += 1) {
    const dx = ALCOVE_MAX_X + dIdx * CUBICLE_W;
    const isLast = dIdx === rowCount;
    // 最右端以外でメンバー数超える余分スロットはスキップ
    if (dIdx > Math.max(4, count - 1) && !isLast) continue;
    const divMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, dividerH, divLen),
      dividerMat
    );
    divMesh.position.set(dx, FLOOR_2_Y + dividerH / 2, (divStartZ + divEndZ) / 2);
    divMesh.castShadow = true;
    divMesh.receiveShadow = true;
    annexGroup.add(divMesh);

    const divCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.036, divLen),
      birchMat
    );
    divCap.position.set(dx, FLOOR_2_Y + dividerH + 0.018, (divStartZ + divEndZ) / 2);
    annexGroup.add(divCap);
  }

  // Room 1 奥のミニ木製本棚（参考画像どおりの生活感）
  const alcoveShelf = new THREE.Group();
  alcoveShelf.position.set(0.28, FLOOR_2_Y, wingMinZ + wallT + 0.22);
  const aShelfBody = new THREE.Mesh(createSoftBoxGeometry(0.92, 0.72, 0.28, 0.012), birchMat);
  aShelfBody.position.y = 0.36;
  aShelfBody.castShadow = true;
  aShelfBody.receiveShadow = true;
  alcoveShelf.add(aShelfBody);
  const aShelfBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.24, 0.04),
    new THREE.MeshStandardMaterial({ color: '#5D7082', roughness: 0.85 })
  );
  aShelfBack.position.set(0, 0.48, 0.13);
  alcoveShelf.add(aShelfBack);
  const miniColors = ['#5D7082', '#8FA893', '#C98A63', '#E2D6BE'];
  for (let b = 0; b < 4; b += 1) {
    const bk = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.20, 0.18),
      new THREE.MeshStandardMaterial({ color: miniColors[b], roughness: 0.82 })
    );
    bk.position.set(-0.26 + b * 0.14, 0.82, 0);
    alcoveShelf.add(bk);
  }
  annexGroup.add(alcoveShelf);

  members.forEach((member, idx) => {
    const isAlcove = idx === 0;
    const roomGroup = new THREE.Group();

    let roomCenterX = 0;
    let roomCenterZ = cubicleCenterZ;
    let seatWorldPos: THREE.Vector3;
    let standWorldPos: THREE.Vector3;
    let seatRotY = 0;

    if (isAlcove) {
      roomCenterX = 0.06;
      roomCenterZ = -2.86;
      roomGroup.position.set(roomCenterX, FLOOR_2_Y, roomCenterZ);
      // ローカル -Z が左外壁 (-X) を向くよう +90°回転
      roomGroup.rotation.y = Math.PI / 2;
      seatRotY = Math.PI / 2;
      seatWorldPos = new THREE.Vector3(roomCenterX - 0.06, FLOOR_2_Y, roomCenterZ);
      standWorldPos = new THREE.Vector3(0.46, FLOOR_2_Y, -1.35);
    } else {
      const colIdx = idx - 1;
      roomCenterX = ALCOVE_MAX_X + colIdx * CUBICLE_W + CUBICLE_W / 2;
      roomCenterZ = cubicleCenterZ;
      roomGroup.position.set(roomCenterX, FLOOR_2_Y, roomCenterZ);
      seatRotY = 0;
      seatWorldPos = new THREE.Vector3(roomCenterX, FLOOR_2_Y, roomCenterZ - 0.06);
      standWorldPos = new THREE.Vector3(roomCenterX + 0.34, FLOOR_2_Y, -1.35);
    }
    annexGroup.add(roomGroup);

    // 2F個人ルームのラグ（+0.005m浮かし＋polygonOffsetでZ-fightingゼロ）
    const rugMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#D6E2EC' : '#DBE2DC',
      map: rugTex,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.008, 1.56),
      rugMat
    );
    rug.position.set(0, 0.006, -0.08);
    rug.receiveShadow = true;
    roomGroup.add(rug);

    // 象徴的なスレート青L字フロント低壁（Rooms 2–5+ の左半分・右半分は完全オープン入口）
    const npCanvas = document.createElement('canvas');
    npCanvas.width = 256;
    npCanvas.height = 64;
    drawRoomNameplate(
      npCanvas,
      member.displayName,
      member.deskConfig?.level ?? 1,
      member.isMe ? '#3B82F6' : member.color || '#627586',
      member.isMe
    );
    const npTex = new THREE.CanvasTexture(npCanvas);
    npTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(npTex);

    const stCanvas = document.createElement('canvas');
    stCanvas.width = 320;
    stCanvas.height = 72;
    drawStatusPlaque(stCanvas, member, member.deskConfig?.roomStatus);
    const stTex = new THREE.CanvasTexture(stCanvas);
    stTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(stTex);

    const npFaceMat = new THREE.MeshBasicMaterial({
      map: npTex,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const stFaceMat = new THREE.MeshBasicMaterial({
      map: stTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    if (isAlcove) {
      // Room 1: 左外壁 (+X面) 上部に裏板付きでマウント
      const npBack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.014), backingMat);
      npBack.position.set(0, 1.48, -0.80);
      roomGroup.add(npBack);
      const npMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.145), npFaceMat);
      npMesh.position.set(0, 1.48, -0.785);
      roomGroup.add(npMesh);

      const stBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.15, 0.014), backingMat);
      stBack.position.set(0, 1.24, -0.80);
      roomGroup.add(stBack);
      const stMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.138), stFaceMat);
      stMesh.position.set(0, 1.24, -0.785);
      roomGroup.add(stMesh);
    } else {
      const lWingZ = cubicleFrontZ - cubicleCenterZ; // +1.225
      const lWingX = -CUBICLE_W / 2 + lWingW / 2 + 0.03; // -0.345
      const halfWall = new THREE.Mesh(
        new THREE.BoxGeometry(lWingW, lWingH, lWingD),
        lWingMat
      );
      halfWall.position.set(lWingX, lWingH / 2, lWingZ);
      halfWall.castShadow = true;
      halfWall.receiveShadow = true;
      roomGroup.add(halfWall);

      const halfCap = new THREE.Mesh(
        new THREE.BoxGeometry(lWingW + 0.02, 0.034, lWingD + 0.02),
        birchMat
      );
      halfCap.position.set(lWingX, lWingH + 0.017, lWingZ);
      roomGroup.add(halfCap);

      // ネームプレート（スレート青ハーフウォール正面 +Z）
      const npBack = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.16, 0.014), backingMat);
      npBack.position.set(lWingX, 0.72, lWingZ + lWingD / 2 + 0.010);
      roomGroup.add(npBack);
      const npMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), npFaceMat);
      npMesh.position.set(lWingX, 0.72, lWingZ + lWingD / 2 + 0.022);
      roomGroup.add(npMesh);

      // 3D木製ステータス掛札（プレート直下に配置）
      const stBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.15, 0.014), backingMat);
      stBack.position.set(lWingX, 0.46, lWingZ + lWingD / 2 + 0.010);
      roomGroup.add(stBack);
      const stMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.132), stFaceMat);
      stMesh.position.set(lWingX, 0.46, lWingZ + lWingD / 2 + 0.022);
      roomGroup.add(stMesh);

      // 左仕切り壁に掛けたミニ壁掛けシェルフ（参考画像のディテール）
      const miniShelf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.54), birchMat);
      miniShelf.position.set(-CUBICLE_W / 2 + 0.12, 1.06, -0.35);
      roomGroup.add(miniShelf);
      for (let mb = 0; mb < 2; mb += 1) {
        const mbk = new THREE.Mesh(
          new THREE.BoxGeometry(0.10, 0.14, 0.07),
          new THREE.MeshStandardMaterial({
            color: mb === 0 ? '#627586' : '#8FA893',
            roughness: 0.82,
          })
        );
        mbk.position.set(-CUBICLE_W / 2 + 0.12, 1.145, -0.44 + mb * 0.10);
        roomGroup.add(mbk);
      }
    }

    // 専用バーチ勉強デスク
    const deskZ = -0.64;
    const deskTop = new THREE.Mesh(deskGeo, tableTopMat);
    deskTop.position.set(0, tabletopSurfaceY - 0.026, deskZ);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    roomGroup.add(deskTop);

    for (const [lx, lz] of [
      [-0.54, deskZ - 0.28],
      [0.54, deskZ - 0.28],
      [-0.54, deskZ + 0.28],
      [0.54, deskZ + 0.28],
    ]) {
      const leg = new THREE.Mesh(legGeo, tableFrameMat);
      leg.position.set(lx, 0.355, lz);
      leg.castShadow = true;
      roomGroup.add(leg);
    }

    // デスクマット（天板上面 +0.008m 離して共面防止）
    const deskMatMeshMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#DCE8EF' : '#D4E0DA',
      roughness: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const deskMatMesh = new THREE.Mesh(deskMatGeo, deskMatMeshMat);
    deskMatMesh.position.set(0, tabletopSurfaceY + 0.008, deskZ + 0.05);
    deskMatMesh.receiveShadow = true;
    roomGroup.add(deskMatMesh);

    // 北欧チェア
    const chairLocalZ = -0.06;
    const chair = new THREE.Group();
    chair.position.set(0, 0, chairLocalZ);
    const cSeat = new THREE.Mesh(chairSeatGeo, tableTopMat);
    cSeat.position.y = 0.38;
    cSeat.castShadow = true;
    chair.add(cSeat);
    const cBack = new THREE.Mesh(chairBackGeo, tableTopMat);
    cBack.position.set(0, 0.56, 0.17);
    cBack.rotation.x = 0.08;
    cBack.castShadow = true;
    chair.add(cBack);
    for (const [cx, cz] of [
      [-0.15, -0.14],
      [0.15, -0.14],
      [-0.15, 0.14],
      [0.15, 0.14],
    ]) {
      const cl = new THREE.Mesh(chairLegGeo, lampMetalMat);
      cl.position.set(cx, 0.19, cz);
      chair.add(cl);
    }
    roomGroup.add(chair);

    // 装備5スロット＆Lv.1〜4成長構造物用アンカー（仕切り壁・背壁と完全非干渉）
    const deskAnchor = new THREE.Group();
    deskAnchor.position.set(0.12, 0, 0.40);
    roomGroup.add(deskAnchor);

    const deskCustomGroup = new THREE.Group();
    deskAnchor.add(deskCustomGroup);
    const deskLevelGroup = new THREE.Group();
    deskAnchor.add(deskLevelGroup);

    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF9EE',
      emissive: new THREE.Color('#FFDEA8'),
      emissiveIntensity: isDark ? 0.95 : 0.42,
      roughness: 0.26,
    });
    const lampContainer = new THREE.Group();
    lampContainer.position.set(-0.62, tabletopSurfaceY, -1.16);
    lampContainer.rotation.y = -0.18;
    deskAnchor.add(lampContainer);

    // クリック訪問用ヒットボックス
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(isAlcove ? 1.50 : CUBICLE_W - 0.12, dividerH, CUBICLE_D - 0.20),
      hitboxMat
    );
    hit.position.set(0, dividerH / 2, 0);
    hit.userData.personalRoomStudentId = member.studentId;
    roomGroup.add(hit);
    hitboxes.push(hit);

    const runtime: PersonalRoomRuntime = {
      studentId: member.studentId,
      isMe: member.isMe,
      displayName: member.displayName,
      floorY: FLOOR_2_Y,
      isAlcove,
      worldCenter: new THREE.Vector3(roomCenterX, FLOOR_2_Y + 0.88, roomCenterZ - 0.08),
      seatWorldPos,
      standWorldPos,
      seatY: FLOOR_2_Y + 0.405,
      seatRotY,
      roomGroup,
      deskCustomGroup,
      deskLevelGroup,
      lampContainer,
      lampBulbMat,
      deskMatMeshMat,
      nameplateCanvas: npCanvas,
      nameplateTex: npTex,
      statusCanvas: stCanvas,
      statusTex: stTex,
      animatedDecorNodes: [],
      lastSig: '',
      tabletopSurfaceY,
    };

    rebuildPersonalRoomCustomization(
      runtime,
      member,
      unitBoxGeo,
      lampMetalMat,
      lampBrassMat,
      isDark
    );
    rooms.push(runtime);
  });

  // 14段ストレート階段の歩行ウェイポイント（下 → 中 → 上）
  const stairWaypoints: PersonalStairWaypoint[] = [
    { x: STAIR_X, y: 0, z: STAIR_Z_START + 0.34 },
    { x: STAIR_X, y: FLOOR_2_Y * 0.25, z: STAIR_Z_START - stairRunZ * 0.25, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y * 0.50, z: STAIR_Z_START - stairRunZ * 0.50, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y * 0.75, z: STAIR_Z_START - stairRunZ * 0.75, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y, z: STAIR_Z_END - 0.42, onStairs: true },
  ];

  return {
    annexGroup,
    rooms,
    hitboxes,
    annexCenter: new THREE.Vector3(wingCenterX, FLOOR_2_Y + 0.72, -2.15),
    pilotiCenter: new THREE.Vector3((mainMaxX + wingMaxX) / 2, 0.95, -2.15),
    stairCenter: new THREE.Vector3(STAIR_X, FLOOR_2_Y * 0.5, stairMidZ),
    stairWaypoints,
    doorWorldX,
    doorThresholdZ,
    doorInnerZ,
    doorPivot,
    bulletinBoardPos: new THREE.Vector3(boardX, boardY, boardZ),
    galleryWalkZ: GALLERY_WALK_Z,
    wingMinX,
    wingMaxX,
    wingMinZ,
    wingMaxZ,
    disposables,
    backWallFadeRefs,
    leftWallFadeRefs,
  };
}

/**
 * 個人ルーム内の装備5スロット＋デスク成長Lv.1〜4＋3Dステータス掛札を即時差し替える
 */
export function rebuildPersonalRoomCustomization(
  room: PersonalRoomRuntime,
  member: StudyRoomMember | undefined,
  unitBoxGeo: THREE.BufferGeometry,
  lampMetalMat: THREE.Material,
  lampBrassMat: THREE.Material,
  isDark: boolean
): void {
  const cfg = member?.deskConfig;
  const level: DeskLevel = cfg?.level ?? 1;
  const eq = cfg?.equipped || {};
  const liveStatusSig = `${member?.status || 'idle'}:${member?.studySpot || 'communal'}`;
  const sig = `${serializeDeskPublicConfig(cfg)}:${liveStatusSig}:${isDark ? 1 : 0}:${member?.displayName || room.displayName}`;
  if (sig === room.lastSig) return;
  room.lastSig = sig;

  while (room.deskCustomGroup.children.length > 0) {
    const ch = room.deskCustomGroup.children[0];
    disposeNonSharedObjectTree(ch);
    room.deskCustomGroup.remove(ch);
  }
  while (room.deskLevelGroup.children.length > 0) {
    const ch = room.deskLevelGroup.children[0];
    disposeNonSharedObjectTree(ch);
    room.deskLevelGroup.remove(ch);
  }
  while (room.lampContainer.children.length > 0) {
    const ch = room.lampContainer.children[0];
    disposeNonSharedObjectTree(ch);
    room.lampContainer.remove(ch);
  }
  room.animatedDecorNodes = [];

  // ネームプレート更新
  drawRoomNameplate(
    room.nameplateCanvas,
    member?.displayName || room.displayName,
    level,
    room.isMe ? '#3B82F6' : member?.color || '#627586',
    room.isMe
  );
  room.nameplateTex.needsUpdate = true;

  // 3Dステータス掛札更新
  drawStatusPlaque(room.statusCanvas, member, cfg?.roomStatus);
  room.statusTex.needsUpdate = true;

  // 1. デスクマット
  const matItem = eq.mat ? getDeskItemById(eq.mat) : undefined;
  if (matItem && matItem.matPattern) {
    room.deskMatMeshMat.map = getDeskMatTexture(
      matItem.matPattern,
      matItem.color,
      matItem.accentColor
    );
    room.deskMatMeshMat.color.set('#FFFFFF');
    room.deskMatMeshMat.needsUpdate = true;
  } else {
    room.deskMatMeshMat.map = null;
    room.deskMatMeshMat.color.set(room.isMe ? '#DCE8EF' : '#D4E0DA');
    room.deskMatMeshMat.needsUpdate = true;
  }

  // 2. デスクランプ
  const lampBuilt = buildVoxelDeskLamp(
    eq.lamp,
    unitBoxGeo,
    lampMetalMat,
    lampBrassMat,
    room.lampBulbMat
  );
  room.lampContainer.add(lampBuilt.group);
  room.lampBulbMat.emissive.set(lampBuilt.lightColor);
  const isStudyingHere = member?.status === 'running' && member.studySpot === 'personal';
  room.lampBulbMat.emissiveIntensity = isStudyingHere
    ? 1.05
    : isDark
      ? 0.72
      : 0.30;
  room.animatedDecorNodes.push(...lampBuilt.animatedNodes);

  // 3. デスク成長構造物 (Lv.1〜4)
  const upgrade = buildDeskUpgradeStructure(
    level,
    unitBoxGeo,
    room.tabletopSurfaceY,
    isDark
  );
  room.deskLevelGroup.add(upgrade.group);

  // 4. 左の小物
  if (eq.leftProp) {
    const leftBuilt = buildVoxelDeskItem(eq.leftProp, unitBoxGeo);
    leftBuilt.group.position.set(-0.48, room.tabletopSurfaceY, -0.78);
    room.deskCustomGroup.add(leftBuilt.group);
    room.animatedDecorNodes.push(...leftBuilt.animatedNodes);
  }

  // 5. 右の小物
  if (eq.rightProp) {
    const rightBuilt = buildVoxelDeskItem(eq.rightProp, unitBoxGeo);
    rightBuilt.group.position.set(0.32, room.tabletopSurfaceY, -0.74);
    room.deskCustomGroup.add(rightBuilt.group);
    room.animatedDecorNodes.push(...rightBuilt.animatedNodes);
  }

  // 6. シンボル飾り（Lv.3以上は棚上）
  if (eq.symbol) {
    const symBuilt = buildVoxelDeskItem(eq.symbol, unitBoxGeo);
    symBuilt.group.position.set(
      -0.26,
      room.tabletopSurfaceY + upgrade.symbolOffsetY,
      upgrade.symbolOffsetY > 0 ? -1.26 : -1.22
    );
    room.deskCustomGroup.add(symBuilt.group);
    room.animatedDecorNodes.push(...symBuilt.animatedNodes);
  }
}
