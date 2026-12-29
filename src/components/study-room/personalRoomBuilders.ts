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
  buildVoxelPlant,
  createSoftBoxGeometry,
} from './geometryBuilders';
import { getDeskMatTexture } from './textures';
import type { StudyRoomMember } from './types';

export const STAIR_BAY_W = 2.08;
export const FLOOR_2_Y = 2.10;
export const PERSONAL_ROOM_W = 2.04;
export const PERSONAL_ROOM_D = 1.88;
export const REAR_ROOM_WALL_H = 1.78;
export const FRONT_ROOM_WALL_H = 1.38;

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
  worldCenter: THREE.Vector3;
  seatWorldPos: THREE.Vector3;
  standWorldPos: THREE.Vector3;
  seatY: number;
  seatRotY: number;
  isFrontRow: boolean;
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
  stairCenter: THREE.Vector3;
  portalWorldX: number;
  portalWorldZ: number;
  stairBottomWp: PersonalStairWaypoint;
  stairMidWp: PersonalStairWaypoint;
  stairTopWp: PersonalStairWaypoint;
  galleryWalkZ: number;
  annexWidth: number;
  annexMaxX: number;
  disposables: THREE.CanvasTexture[];
  backWallFadeRefs: THREE.Object3D[];
  frontWallFadeRefs: THREE.Object3D[];
  rightWallFadeRefs: THREE.Object3D[];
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

  ctx.fillStyle = isMe ? '#24364B' : '#FAF6EE';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accentColor || '#536C80';
  ctx.fillRect(0, 0, 12, h);

  ctx.fillStyle = isMe ? '#F8FAFC' : '#1E293B';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(displayName.slice(0, 7), 22, h / 2 + 1);

  const badgeText = `Lv.${level}`;
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  const badgeW = 66;
  const badgeH = 34;
  const bx = w - badgeW - 12;
  const by = (h - badgeH) / 2;
  ctx.fillStyle = level >= 4 ? '#E5BD67' : level >= 3 ? '#829E91' : '#536C80';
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
): { label: string; bgColor: string; textColor: string; dotColor: string } {
  if (member?.status === 'running' && member.studySpot === 'personal') {
    return {
      label: '📚 個室で勉強中',
      bgColor: '#1E4638',
      textColor: '#ECFDF5',
      dotColor: '#34D399',
    };
  }
  if (member?.status === 'running') {
    return {
      label: '✏️ 1F大机で勉強中',
      bgColor: '#243E5C',
      textColor: '#EFF6FF',
      dotColor: '#60A5FA',
    };
  }
  if (member?.status === 'paused') {
    return {
      label: '☕ ラウンジ休憩',
      bgColor: '#5C4321',
      textColor: '#FFFBEB',
      dotColor: '#FBBF24',
    };
  }
  if (roomStatus && roomStatus.text) {
    const presetMeta = getRoomStatusPreset(roomStatus.preset);
    const emoji = presetMeta?.emoji || '📌';
    return {
      label: `${emoji} ${roomStatus.text}`,
      bgColor: presetMeta?.color || '#536C80',
      textColor: '#FFFFFF',
      dotColor: '#FFFFFF',
    };
  }
  return {
    label: '空室',
    bgColor: '#E8E2D5',
    textColor: '#57606A',
    dotColor: '#9CA3AF',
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
  ctx.roundRect(4, 4, w - 8, h - 8, 18);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 16);
  ctx.stroke();

  ctx.fillStyle = st.textColor;
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(st.label.slice(0, 12), w / 2, h / 2 + 1);
}

/**
 * 横ずらし2層＋中央オープン階段＋1Fピロティ中庭＋2F個人ルーム階（全5室）を構築する。
 *
 * 断面・平面構成：
 * - x = platformW/2 .. platformW/2 + STAIR_BAY_W : 中央階段室（1Fポータル → 踊り場付きオープン階段9段 → 2Fギャラリー）
 * - x = platformW/2 + STAIR_BAY_W .. annexMaxX :
 *     - 1F (y = 0)        : ピロティ中庭テラス（鉄骨ピロティ柱6本・ウッドデッキ・植栽・ベンチ・カフェカウンター）
 *     - 2F (y = 2.10m)    : 個人ルーム階（奥列3室 + 手前列2室低背板1.38m + 手前ガラス手すりギャラリー）
 */
export function buildPersonalRoomsAnnex(params: {
  members: StudyRoomMember[];
  platformW: number;
  platformD: number;
  portalCenterZ: number;
  floorTopMat: THREE.Material;
  floorEdgeMat: THREE.Material;
  wallColor: string;
  wallTrimColor: string;
  tableTopMat: THREE.Material;
  tableFrameMat: THREE.Material;
  lampMetalMat: THREE.Material;
  lampBrassMat: THREE.Material;
  mugMat: THREE.Material;
  plantPotMat: THREE.Material;
  plantLeafMatA: THREE.Material;
  plantLeafMatB: THREE.Material;
  stemMat: THREE.Material;
  rugTex: THREE.Texture;
  birchTex: THREE.Texture;
  unitBoxGeo: THREE.BufferGeometry;
  hitboxMat: THREE.Material;
  isDark: boolean;
  registerBackFade: <T extends THREE.Material>(m: T) => T;
  registerFrontFade: <T extends THREE.Material>(m: T) => T;
  registerRightFade: <T extends THREE.Material>(m: T) => T;
}): PersonalAnnexResult {
  const {
    members,
    platformW,
    platformD,
    portalCenterZ,
    floorTopMat,
    floorEdgeMat,
    wallColor,
    wallTrimColor,
    tableTopMat,
    tableFrameMat,
    lampMetalMat,
    lampBrassMat,
    mugMat,
    plantPotMat,
    plantLeafMatA,
    plantLeafMatB,
    stemMat,
    rugTex,
    birchTex,
    unitBoxGeo,
    hitboxMat,
    isDark,
    registerBackFade,
    registerFrontFade,
    registerRightFade,
  } = params;

  const annexGroup = new THREE.Group();
  const rooms: PersonalRoomRuntime[] = [];
  const hitboxes: THREE.Mesh[] = [];
  const disposables: THREE.CanvasTexture[] = [];
  const backWallFadeRefs: THREE.Object3D[] = [];
  const frontWallFadeRefs: THREE.Object3D[] = [];
  const rightWallFadeRefs: THREE.Object3D[] = [];

  const count = Math.max(1, members.length);
  const rearCount = Math.min(3, count);
  const deckW = Math.max(2, rearCount) * PERSONAL_ROOM_W + 0.44;
  const annexW = STAIR_BAY_W + deckW;
  const annexStartX = platformW / 2;
  const deckStartX = annexStartX + STAIR_BAY_W;
  const annexCenterX = annexStartX + annexW / 2;
  const deckCenterX = deckStartX + deckW / 2;
  const annexMaxX = annexStartX + annexW;

  // ── 1. 本館と完全連続する1F床台座（隙間ゼロ・統一2段エッジ） ──
  const baseSlab = new THREE.Mesh(
    new THREE.BoxGeometry(annexW, 0.28, platformD),
    floorTopMat
  );
  baseSlab.position.set(annexCenterX, -0.14, 0);
  baseSlab.receiveShadow = true;
  annexGroup.add(baseSlab);

  const baseLip = new THREE.Mesh(
    new THREE.BoxGeometry(annexW - 0.16, 0.15, platformD - 0.16),
    floorEdgeMat
  );
  baseLip.position.set(annexCenterX, -0.355, 0);
  annexGroup.add(baseLip);

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.91 });
  const trimMat = new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#536C80',
    roughness: 0.56,
    metalness: 0.24,
  });
  const glassRailMat = new THREE.MeshStandardMaterial({
    color: '#DCEBFA',
    transparent: true,
    opacity: 0.28,
    roughness: 0.20,
    metalness: 0.10,
    depthWrite: false,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: '#E0D0B4',
    map: birchTex,
    roughness: 0.78,
  });

  // ── 2. 中央オープン階段（1Fポータル → 右方向へ9段上昇 → 踊り場 → 2Fギャラリー直結） ──
  const stairZ = portalCenterZ;
  const stairWidth = 0.92;
  const stairRunStartX = annexStartX + 0.42;
  const stairRunEndX = deckStartX + 0.22;
  const totalRun = stairRunEndX - stairRunStartX;
  const steps = 9;
  const stepRise = FLOOR_2_Y / (steps + 1);
  const stepRun = totalRun / steps;

  // スレート鉄骨の双子ささら桁（斜め構造ビーム）
  const beamLen = Math.hypot(totalRun, FLOOR_2_Y);
  const beamAngle = Math.atan2(FLOOR_2_Y, totalRun);
  const stringerGeo = new THREE.BoxGeometry(beamLen, 0.09, 0.06);
  for (const szOff of [-stairWidth / 2 + 0.08, stairWidth / 2 - 0.08]) {
    const stringer = new THREE.Mesh(stringerGeo, steelMat);
    stringer.position.set(
      (stairRunStartX + stairRunEndX) / 2,
      FLOOR_2_Y / 2 - 0.06,
      stairZ + szOff
    );
    stringer.rotation.z = beamAngle;
    stringer.castShadow = true;
    annexGroup.add(stringer);
  }

  // バーチ材のオープン踏み板（9段）＋手すり支柱
  const treadGeo = createSoftBoxGeometry(Math.max(0.24, stepRun + 0.04), 0.048, stairWidth, 0.01);
  const balusterGeo = new THREE.BoxGeometry(0.022, 0.78, 0.022);
  for (let s = 0; s < steps; s += 1) {
    const sx = stairRunStartX + (s + 0.5) * stepRun;
    const sy = (s + 1) * stepRise;
    const tread = new THREE.Mesh(treadGeo, woodDeckMat);
    tread.position.set(sx, sy, stairZ);
    tread.castShadow = true;
    tread.receiveShadow = true;
    annexGroup.add(tread);

    // 手すり縦桟（1段おき）
    if (s % 2 === 0 || s === steps - 1) {
      for (const szOff of [-stairWidth / 2 + 0.02, stairWidth / 2 - 0.02]) {
        const bal = new THREE.Mesh(balusterGeo, steelMat);
        bal.position.set(sx, sy + 0.39, stairZ + szOff);
        annexGroup.add(bal);
      }
    }
  }

  // 斜めトップハンドレール（両側）
  const handrailGeo = new THREE.BoxGeometry(beamLen + 0.14, 0.036, 0.044);
  for (const szOff of [-stairWidth / 2 + 0.02, stairWidth / 2 - 0.02]) {
    const rail = new THREE.Mesh(handrailGeo, woodDeckMat);
    rail.position.set(
      (stairRunStartX + stairRunEndX) / 2,
      FLOOR_2_Y / 2 + 0.76,
      stairZ + szOff
    );
    rail.rotation.z = beamAngle;
    annexGroup.add(rail);
  }

  // 階段下の小さな屋内プランターコーナー（空間を無駄なく活かす建築ディテール）
  const underStairPlant = buildVoxelPlant(
    1.15,
    plantPotMat,
    plantLeafMatA,
    plantLeafMatB,
    stemMat
  );
  underStairPlant.position.set(stairRunEndX - 0.25, 0, stairZ - 1.35);
  annexGroup.add(underStairPlant);

  // ── 3. 右側1Fピロティ中庭テラス（鉄骨柱6本・ウッドデッキ・ベンチ・移設カフェカウンター） ──
  const pilotiDeck = new THREE.Mesh(
    createSoftBoxGeometry(deckW - 0.36, 0.06, platformD - 1.0, 0.015),
    woodDeckMat
  );
  pilotiDeck.position.set(deckCenterX, 0.03, 0);
  pilotiDeck.receiveShadow = true;
  annexGroup.add(pilotiDeck);

  // 2Fスラブを支えるスレート鉄骨ピロティ柱（2列 × 3本 = 6本）
  const colGeo = new THREE.BoxGeometry(0.14, FLOOR_2_Y, 0.14);
  const colXs = [deckStartX + 0.20, deckCenterX, annexMaxX - 0.24];
  const colZs = [-platformD / 2 + 0.42, platformD / 2 - 0.42];
  for (const cx of colXs) {
    for (const cz of colZs) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, FLOOR_2_Y / 2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      annexGroup.add(col);
    }
  }
  // ピロティ梁（桁）
  for (const cz of colZs) {
    const girder = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.14, 0.14), steelMat);
    girder.position.set(deckCenterX, FLOOR_2_Y - 0.07, cz);
    annexGroup.add(girder);
  }

  // ピロティ中庭の観葉植物2鉢＆ウッドベンチ2脚
  const courtyardPlant1 = buildVoxelPlant(
    1.55,
    plantPotMat,
    plantLeafMatA,
    plantLeafMatB,
    stemMat
  );
  courtyardPlant1.position.set(deckStartX + 1.0, 0.06, -1.65);
  annexGroup.add(courtyardPlant1);

  const courtyardPlant2 = buildVoxelPlant(
    1.28,
    plantPotMat,
    plantLeafMatA,
    plantLeafMatB,
    stemMat
  );
  courtyardPlant2.position.set(annexMaxX - 1.15, 0.06, -2.15);
  annexGroup.add(courtyardPlant2);

  for (const bx of [deckCenterX - 0.85, deckCenterX + 0.65]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0.06, -0.35);
    const bSeat = new THREE.Mesh(createSoftBoxGeometry(1.18, 0.06, 0.44, 0.015), tableTopMat);
    bSeat.position.y = 0.40;
    bSeat.castShadow = true;
    bSeat.receiveShadow = true;
    bench.add(bSeat);
    for (const lx of [-0.46, 0.46]) {
      const bLeg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.36), steelMat);
      bLeg.position.set(lx, 0.19, 0);
      bench.add(bLeg);
    }
    annexGroup.add(bench);
  }

  // 本館から移設したセルフ・カフェカウンター（ピロティ右奥コーナー）
  const cafeCounter = buildSelfCafeCounter(
    woodDeckMat,
    steelMat,
    lampBrassMat,
    mugMat,
    (m) => m
  );
  cafeCounter.position.set(annexMaxX - 0.56, 0.06, 0.85);
  annexGroup.add(cafeCounter);

  // ── 4. 右側2F「個人ルーム階」床スラブ＆手前ギャラリー廊下（y = FLOOR_2_Y） ──
  const f2SlabThick = 0.14;
  const f2Slab = new THREE.Mesh(
    createSoftBoxGeometry(deckW, f2SlabThick, platformD, 0.02),
    floorTopMat
  );
  f2Slab.position.set(deckCenterX, FLOOR_2_Y - f2SlabThick / 2, 0);
  f2Slab.castShadow = true;
  f2Slab.receiveShadow = true;
  annexGroup.add(f2Slab);

  const f2EdgeTrim = new THREE.Mesh(
    new THREE.BoxGeometry(deckW + 0.04, 0.06, platformD + 0.04),
    steelMat
  );
  f2EdgeTrim.position.set(deckCenterX, FLOOR_2_Y - f2SlabThick - 0.01, 0);
  annexGroup.add(f2EdgeTrim);

  // 2F手前エッジのガラス＆スレート手すり（階段入口の幅だけ開放）
  const railZ = platformD / 2 - 0.12;
  const railH = 0.82;
  const frontGlass = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 0.4, railH - 0.08, 0.03),
    glassRailMat
  );
  frontGlass.position.set(deckCenterX, FLOOR_2_Y + (railH - 0.08) / 2, railZ);
  annexGroup.add(frontGlass);
  const frontTopRail = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 0.2, 0.04, 0.05),
    woodDeckMat
  );
  frontTopRail.position.set(deckCenterX, FLOOR_2_Y + railH, railZ);
  annexGroup.add(frontTopRail);
  for (let p = 0; p <= 4; p += 1) {
    const px = deckStartX + 0.16 + (p / 4) * (deckW - 0.32);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, railH, 0.04), steelMat);
    post.position.set(px, FLOOR_2_Y + railH / 2, railZ);
    annexGroup.add(post);
  }

  // 2F外壁（本館の4面スマートカットアウェイに完全登録）
  const wallT = 0.10;
  const f2WallH = 2.15;
  const backWallMat = registerBackFade(
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.91 })
  );
  const backTrimMat = registerBackFade(
    new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 })
  );
  const f2BackWall = new THREE.Mesh(
    new THREE.BoxGeometry(deckW, f2WallH, wallT),
    backWallMat
  );
  f2BackWall.position.set(deckCenterX, FLOOR_2_Y + f2WallH / 2, -platformD / 2 + wallT / 2);
  f2BackWall.receiveShadow = true;
  f2BackWall.castShadow = true;
  annexGroup.add(f2BackWall);
  backWallFadeRefs.push(f2BackWall);

  // 背面高窓スリット（光が入る北欧デザインアクセント）
  const clerestoryMat = registerBackFade(
    new THREE.MeshStandardMaterial({
      color: isDark ? '#3A5378' : '#BCE0FA',
      emissive: new THREE.Color(isDark ? '#1D2D4A' : '#CFEAFF'),
      emissiveIntensity: isDark ? 0.35 : 0.45,
      roughness: 0.25,
    })
  );
  const clerestory = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 0.72, 0.26, 0.04),
    clerestoryMat
  );
  clerestory.position.set(deckCenterX, FLOOR_2_Y + f2WallH - 0.26, -platformD / 2 + wallT + 0.01);
  annexGroup.add(clerestory);
  backWallFadeRefs.push(clerestory);

  const f2BackCap = new THREE.Mesh(
    new THREE.BoxGeometry(deckW + 0.04, 0.06, wallT + 0.04),
    backTrimMat
  );
  f2BackCap.position.set(deckCenterX, FLOOR_2_Y + f2WallH + 0.03, -platformD / 2 + wallT / 2);
  annexGroup.add(f2BackCap);
  backWallFadeRefs.push(f2BackCap);

  // 2F最右外壁（rightWallFadeMats に登録して斜め右カメラから自然に透過）
  const rightWallMat = registerRightFade(
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.91 })
  );
  const rightTrimMat = registerRightFade(
    new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 })
  );
  const f2RightWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, f2WallH, platformD),
    rightWallMat
  );
  f2RightWall.position.set(annexMaxX - wallT / 2, FLOOR_2_Y + f2WallH / 2, 0);
  f2RightWall.receiveShadow = true;
  annexGroup.add(f2RightWall);
  rightWallFadeRefs.push(f2RightWall);

  const f2RightCap = new THREE.Mesh(
    new THREE.BoxGeometry(wallT + 0.04, 0.06, platformD + 0.04),
    rightTrimMat
  );
  f2RightCap.position.set(annexMaxX - wallT / 2, FLOOR_2_Y + f2WallH + 0.03, 0);
  annexGroup.add(f2RightCap);
  rightWallFadeRefs.push(f2RightCap);

  // 2F左側の低い手すり（階段到着口から奥側を安全に囲む）
  const leftGuard = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, railH, platformD * 0.62),
    glassRailMat
  );
  leftGuard.position.set(deckStartX + 0.04, FLOOR_2_Y + railH / 2, -platformD * 0.16);
  annexGroup.add(leftGuard);
  const leftGuardRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.04, platformD * 0.62),
    woodDeckMat
  );
  leftGuardRail.position.set(deckStartX + 0.04, FLOOR_2_Y + railH, -platformD * 0.16);
  annexGroup.add(leftGuardRail);

  // 2F天井ルーバー梁（手前ではなく背面寄りに軽く渡し視線を邪魔しない）
  for (let i = 0; i < 4; i += 1) {
    const lx = deckStartX + 0.5 + (i / 3) * (deckW - 1.0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.8), tableTopMat);
    beam.position.set(lx, FLOOR_2_Y + f2WallH + 0.04, -platformD / 2 + 1.0);
    annexGroup.add(beam);
    backWallFadeRefs.push(beam);
  }

  // 未使用 warn 回避用の参照
  void registerFrontFade;

  // ── 5. 2F個人ルーム5室（奥列3室 + 手前列2室・低背板1.38mで遮蔽ゼロ） ──
  const deskGeo = createSoftBoxGeometry(1.42, 0.056, 0.78, 0.016);
  const deskMatGeo = createSoftBoxGeometry(0.92, 0.012, 0.52, 0.006);
  const legGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.72, 8);
  const chairSeatGeo = createSoftBoxGeometry(0.42, 0.048, 0.40, 0.014);
  const chairBackGeo = createSoftBoxGeometry(0.42, 0.28, 0.048, 0.014);
  const chairLegGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.40, 8);
  const tabletopSurfaceY = 0.75;
  const galleryWalkZ = platformD / 2 - 0.68;

  const rearRowZ = -platformD / 2 + wallT + PERSONAL_ROOM_D / 2 + 0.04;
  const frontRowZ = 1.06; // 奥列と Δz ≈ 3.4m 離れて視線完全クリア

  members.forEach((member, idx) => {
    const isFrontRow = idx >= 3;
    const colIdx = isFrontRow ? idx - 3 : idx;
    const roomCenterX =
      deckStartX + 0.22 + colIdx * PERSONAL_ROOM_W + PERSONAL_ROOM_W / 2;
    const roomCenterZ = isFrontRow ? frontRowZ : rearRowZ;
    const partH = isFrontRow ? FRONT_ROOM_WALL_H : REAR_ROOM_WALL_H;

    const roomGroup = new THREE.Group();
    roomGroup.position.set(roomCenterX, FLOOR_2_Y, roomCenterZ);
    annexGroup.add(roomGroup);

    // 背面パーティション（手前列は低背板 1.38m で奥列の視線を完全に抜く）
    const backPart = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W, partH, 0.06),
      wallMat
    );
    backPart.position.set(0, partH / 2, -PERSONAL_ROOM_D / 2 + 0.03);
    backPart.receiveShadow = true;
    backPart.castShadow = true;
    roomGroup.add(backPart);

    const backCap = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W + 0.02, 0.038, 0.09),
      woodDeckMat
    );
    backCap.position.set(0, partH + 0.019, -PERSONAL_ROOM_D / 2 + 0.03);
    roomGroup.add(backCap);

    // 側面仕切りパーティション（左側、右端のみ右側も）
    const leftPart = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, partH, isFrontRow ? 1.15 : PERSONAL_ROOM_D - 0.16),
      trimMat
    );
    leftPart.position.set(
      -PERSONAL_ROOM_W / 2 + 0.028,
      partH / 2,
      isFrontRow ? -0.34 : -0.06
    );
    leftPart.receiveShadow = true;
    leftPart.castShadow = true;
    roomGroup.add(leftPart);

    const isLastInRow = isFrontRow
      ? colIdx === count - 4
      : colIdx === rearCount - 1;
    if (isLastInRow) {
      const rightPart = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, partH, isFrontRow ? 1.15 : PERSONAL_ROOM_D - 0.16),
        trimMat
      );
      rightPart.position.set(
        PERSONAL_ROOM_W / 2 - 0.028,
        partH / 2,
        isFrontRow ? -0.34 : -0.06
      );
      rightPart.receiveShadow = true;
      roomGroup.add(rightPart);
    }

    // ラグ
    const rugMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#D6E4EE' : '#DDE4DF',
      map: rugTex,
      roughness: 0.96,
    });
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W - 0.30, 0.012, PERSONAL_ROOM_D - 0.34),
      rugMat
    );
    rug.position.set(0, 0.006, 0.02);
    rug.receiveShadow = true;
    roomGroup.add(rug);

    // 木製ネームプレート（名前 + Lv.X）
    const npCanvas = document.createElement('canvas');
    npCanvas.width = 256;
    npCanvas.height = 64;
    drawRoomNameplate(
      npCanvas,
      member.displayName,
      member.deskConfig?.level ?? 1,
      member.isMe ? '#3B82F6' : member.color || '#536C80',
      member.isMe
    );
    const npTex = new THREE.CanvasTexture(npCanvas);
    npTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(npTex);

    const npMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.215),
      new THREE.MeshBasicMaterial({ map: npTex })
    );
    npMesh.position.set(
      -0.36,
      isFrontRow ? partH - 0.18 : partH - 0.16,
      -PERSONAL_ROOM_D / 2 + 0.068
    );
    roomGroup.add(npMesh);

    // 3D木製ステータス掛札（🍽️ ご飯中 / 🚶 外出中 / 📚 個室で勉強中 など）
    const stCanvas = document.createElement('canvas');
    stCanvas.width = 320;
    stCanvas.height = 72;
    drawStatusPlaque(stCanvas, member, member.deskConfig?.roomStatus);
    const stTex = new THREE.CanvasTexture(stCanvas);
    stTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(stTex);

    const stMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.20),
      new THREE.MeshBasicMaterial({ map: stTex, transparent: true })
    );
    stMesh.position.set(
      0.44,
      isFrontRow ? partH - 0.18 : partH - 0.16,
      -PERSONAL_ROOM_D / 2 + 0.068
    );
    roomGroup.add(stMesh);

    // 専用バーチ勉強デスク
    const deskZ = -0.34;
    const deskTop = new THREE.Mesh(deskGeo, tableTopMat);
    deskTop.position.set(0, tabletopSurfaceY - 0.028, deskZ);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    roomGroup.add(deskTop);

    for (const [lx, lz] of [
      [-0.62, deskZ - 0.30],
      [0.62, deskZ - 0.30],
      [-0.62, deskZ + 0.30],
      [0.62, deskZ + 0.30],
    ]) {
      const leg = new THREE.Mesh(legGeo, tableFrameMat);
      leg.position.set(lx, 0.36, lz);
      leg.castShadow = true;
      roomGroup.add(leg);
    }

    // デスクマット
    const deskMatMeshMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#DCE8EF' : '#D4E0DA',
      roughness: 0.92,
    });
    const deskMatMesh = new THREE.Mesh(deskMatGeo, deskMatMeshMat);
    deskMatMesh.position.set(0, tabletopSurfaceY + 0.006, deskZ + 0.04);
    deskMatMesh.receiveShadow = true;
    roomGroup.add(deskMatMesh);

    // 北欧チェア（デスク手前・アバター着席基準）
    const chairLocalZ = deskZ + 0.56;
    const chair = new THREE.Group();
    chair.position.set(0, 0, chairLocalZ);
    const cSeat = new THREE.Mesh(chairSeatGeo, tableTopMat);
    cSeat.position.y = 0.40;
    cSeat.castShadow = true;
    chair.add(cSeat);
    const cBack = new THREE.Mesh(chairBackGeo, tableTopMat);
    cBack.position.set(0, 0.60, 0.18);
    cBack.rotation.x = 0.08;
    cBack.castShadow = true;
    chair.add(cBack);
    for (const [cx, cz] of [
      [-0.16, -0.15],
      [0.16, -0.15],
      [-0.16, 0.15],
      [0.16, 0.15],
    ]) {
      const cl = new THREE.Mesh(chairLegGeo, lampMetalMat);
      cl.position.set(cx, 0.20, cz);
      chair.add(cl);
    }
    roomGroup.add(chair);

    // 装飾・成長・ランプ用コンテナ
    const deskAnchor = new THREE.Group();
    deskAnchor.position.set(0.10, 0, 0.62);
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
      new THREE.BoxGeometry(PERSONAL_ROOM_W - 0.10, partH, PERSONAL_ROOM_D - 0.10),
      hitboxMat
    );
    hit.position.set(0, partH / 2, 0);
    hit.userData.personalRoomStudentId = member.studentId;
    roomGroup.add(hit);
    hitboxes.push(hit);

    const seatWorldPos = new THREE.Vector3(roomCenterX, FLOOR_2_Y, roomCenterZ + chairLocalZ);
    const standWorldPos = new THREE.Vector3(
      roomCenterX,
      FLOOR_2_Y,
      roomCenterZ + PERSONAL_ROOM_D / 2 + 0.10
    );

    const runtime: PersonalRoomRuntime = {
      studentId: member.studentId,
      isMe: member.isMe,
      displayName: member.displayName,
      floorY: FLOOR_2_Y,
      worldCenter: new THREE.Vector3(roomCenterX, FLOOR_2_Y + 0.88, roomCenterZ - 0.12),
      seatWorldPos,
      standWorldPos,
      seatY: FLOOR_2_Y + 0.425,
      seatRotY: 0, // ローカル -Z がデスク向き
      isFrontRow,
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

  // 手前列が2室以下の場合、右端スロットに観葉植物＋ベンチの2Fグリーンテラスを配置
  if (count === 5 || count === 4) {
    const emptyCol = count === 5 ? 2 : 1;
    const tx = deckStartX + 0.22 + emptyCol * PERSONAL_ROOM_W + PERSONAL_ROOM_W / 2;
    const greenNook = buildVoxelPlant(
      1.35,
      plantPotMat,
      plantLeafMatA,
      plantLeafMatB,
      stemMat
    );
    greenNook.position.set(tx, FLOOR_2_Y, frontRowZ - 0.2);
    annexGroup.add(greenNook);
  }

  return {
    annexGroup,
    rooms,
    hitboxes,
    annexCenter: new THREE.Vector3(deckCenterX, FLOOR_2_Y + 0.92, -0.35),
    stairCenter: new THREE.Vector3((stairRunStartX + stairRunEndX) / 2, FLOOR_2_Y * 0.55, stairZ),
    portalWorldX: annexStartX - 0.10,
    portalWorldZ: portalCenterZ,
    stairBottomWp: { x: stairRunStartX - 0.16, y: 0, z: stairZ },
    stairMidWp: {
      x: (stairRunStartX + stairRunEndX) / 2,
      y: FLOOR_2_Y * 0.5,
      z: stairZ,
      onStairs: true,
    },
    stairTopWp: { x: stairRunEndX + 0.16, y: FLOOR_2_Y, z: stairZ, onStairs: true },
    galleryWalkZ,
    annexWidth: annexW,
    annexMaxX,
    disposables,
    backWallFadeRefs,
    frontWallFadeRefs,
    rightWallFadeRefs,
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
    room.isMe ? '#3B82F6' : member?.color || '#536C80',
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
