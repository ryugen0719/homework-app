import * as THREE from 'three';
import {
  getDeskItemById,
  serializeDeskPublicConfig,
  type DeskLevel,
} from '../../lib/study-desk';
import {
  buildDeskUpgradeStructure,
  buildVoxelDeskItem,
  buildVoxelDeskLamp,
  disposeNonSharedObjectTree,
  type DeskAnimatedNode,
} from './deskItemBuilders';
import { createSoftBoxGeometry } from './geometryBuilders';
import { getDeskMatTexture } from './textures';
import type { StudyRoomMember } from './types';

export const PERSONAL_ROOM_W = 2.02;
export const PERSONAL_ROOM_D = 1.92;
export const PERSONAL_ROOM_H = 1.88;
export const PERSONAL_ANNEX_GAP = 1.05;

export interface PersonalRoomRuntime {
  studentId: string;
  isMe: boolean;
  displayName: string;
  worldCenter: THREE.Vector3;
  roomGroup: THREE.Group;
  deskCustomGroup: THREE.Group;
  deskLevelGroup: THREE.Group;
  lampContainer: THREE.Group;
  lampBulbMat: THREE.MeshStandardMaterial;
  deskMatMeshMat: THREE.MeshStandardMaterial;
  nameplateCanvas: HTMLCanvasElement;
  nameplateTex: THREE.CanvasTexture;
  animatedDecorNodes: DeskAnimatedNode[];
  lastSig: string;
  tabletopSurfaceY: number;
}

export interface PersonalAnnexResult {
  annexGroup: THREE.Group;
  rooms: PersonalRoomRuntime[];
  hitboxes: THREE.Mesh[];
  annexCenter: THREE.Vector3;
  annexWidth: number;
  annexMaxX: number;
  disposables: THREE.CanvasTexture[];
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

  // 左アクセント帯
  ctx.fillStyle = accentColor || '#536C80';
  ctx.fillRect(0, 0, 14, h);

  // 名前
  ctx.fillStyle = isMe ? '#F8FAFC' : '#1E293B';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(displayName.slice(0, 8), 26, h / 2 + 1);

  // Lvバッジ
  const badgeText = `Lv.${level}`;
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  const badgeW = 68;
  const badgeH = 34;
  const bx = w - badgeW - 14;
  const by = (h - badgeH) / 2;
  ctx.fillStyle = level >= 4 ? '#E5BD67' : level >= 3 ? '#829E91' : '#536C80';
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, badgeH, 8);
  ctx.fill();
  ctx.fillStyle = level >= 4 ? '#1E293B' : '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, bx + badgeW / 2, h / 2 + 1);
}

/**
 * 本館（みんなの自習室）の右隣 (+X) に配置する「個人ルーム棟（1F最大3室＋2F最大2室）」を構築する。
 * すべての部屋が前面 (+Z) 開放のドールハウス建築模型スタイルになっており、
 * クラス全員が互いの個人スペースを見渡したりクリックで訪問できる。
 */
export function buildPersonalRoomsAnnex(params: {
  members: StudyRoomMember[];
  platformW: number;
  loungeCenterZ: number;
  floorTopMat: THREE.Material;
  floorEdgeMat: THREE.Material;
  wallColor: string;
  wallTrimColor: string;
  tableTopMat: THREE.Material;
  tableFrameMat: THREE.Material;
  lampMetalMat: THREE.Material;
  lampBrassMat: THREE.Material;
  rugTex: THREE.Texture;
  unitBoxGeo: THREE.BufferGeometry;
  hitboxMat: THREE.Material;
  isDark: boolean;
}): PersonalAnnexResult {
  const {
    members,
    platformW,
    loungeCenterZ,
    floorTopMat,
    floorEdgeMat,
    wallColor,
    wallTrimColor,
    tableTopMat,
    tableFrameMat,
    lampMetalMat,
    lampBrassMat,
    rugTex,
    unitBoxGeo,
    hitboxMat,
    isDark,
  } = params;

  const annexGroup = new THREE.Group();
  const rooms: PersonalRoomRuntime[] = [];
  const hitboxes: THREE.Mesh[] = [];
  const disposables: THREE.CanvasTexture[] = [];

  const count = Math.max(1, members.length);
  const colsFirstFloor = Math.min(3, count);
  const hasSecondFloor = count > 3;

  const annexW = colsFirstFloor * PERSONAL_ROOM_W + 0.32;
  const annexD = PERSONAL_ROOM_D + 0.56;
  const annexStartX = platformW / 2 + PERSONAL_ANNEX_GAP;
  const annexCenterX = annexStartX + annexW / 2;
  const annexCenterZ = loungeCenterZ;

  // 本館と個人ルーム棟を繋ぐウッドデッキ渡り廊下
  const bridgeW = PERSONAL_ANNEX_GAP + 0.16;
  const bridge = new THREE.Mesh(
    createSoftBoxGeometry(bridgeW, 0.16, 1.32, 0.02),
    tableTopMat
  );
  bridge.position.set(platformW / 2 + PERSONAL_ANNEX_GAP / 2, -0.08, annexCenterZ + 0.2);
  bridge.receiveShadow = true;
  bridge.castShadow = true;
  annexGroup.add(bridge);

  // 渡り廊下の手すり（奥側のみ）
  const bridgeRail = new THREE.Mesh(
    new THREE.BoxGeometry(bridgeW - 0.08, 0.04, 0.04),
    tableFrameMat
  );
  bridgeRail.position.set(platformW / 2 + PERSONAL_ANNEX_GAP / 2, 0.56, annexCenterZ - 0.42);
  annexGroup.add(bridgeRail);
  for (const px of [-0.36, 0.36]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.56, 0.036), tableFrameMat);
    post.position.set(platformW / 2 + PERSONAL_ANNEX_GAP / 2 + px, 0.28, annexCenterZ - 0.42);
    annexGroup.add(post);
  }

  // 個人ルーム棟のベース床台座（本館と同じ2段建築エッジ）
  const baseSlab = new THREE.Mesh(
    new THREE.BoxGeometry(annexW, 0.28, annexD),
    floorTopMat
  );
  baseSlab.position.set(annexCenterX, -0.14, annexCenterZ);
  baseSlab.receiveShadow = true;
  annexGroup.add(baseSlab);

  const baseLip = new THREE.Mesh(
    new THREE.BoxGeometry(annexW - 0.16, 0.14, annexD - 0.16),
    floorEdgeMat
  );
  baseLip.position.set(annexCenterX, -0.35, annexCenterZ);
  annexGroup.add(baseLip);

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.90 });
  const trimMat = new THREE.MeshStandardMaterial({ color: wallTrimColor, roughness: 0.84 });
  const deskGeo = createSoftBoxGeometry(1.42, 0.056, 0.78, 0.016);
  const deskMatGeo = createSoftBoxGeometry(0.92, 0.012, 0.52, 0.006);
  const legGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.72, 8);
  const chairSeatGeo = createSoftBoxGeometry(0.42, 0.048, 0.40, 0.014);
  const chairBackGeo = createSoftBoxGeometry(0.42, 0.28, 0.048, 0.014);
  const chairLegGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.40, 8);
  const wallT = 0.08;
  const tabletopSurfaceY = 0.75;

  // 2Fスラブ＆外階段（4名以上のとき）
  if (hasSecondFloor) {
    const f2Count = count - 3;
    const f2W = f2Count * PERSONAL_ROOM_W + 0.16;
    const f2StartX = annexStartX + 0.16;
    const f2Slab = new THREE.Mesh(
      createSoftBoxGeometry(f2W, 0.12, annexD - 0.12, 0.016),
      floorTopMat
    );
    f2Slab.position.set(f2StartX + f2W / 2 - 0.08, PERSONAL_ROOM_H + 0.06, annexCenterZ);
    f2Slab.castShadow = true;
    f2Slab.receiveShadow = true;
    annexGroup.add(f2Slab);

    // 2Fへの外階段（1F右外壁の外側に独立配置してどの個室とも干渉させない）
    const stairX = annexStartX + annexW + 0.36;
    const steps = 6;
    for (let s = 0; s < steps; s += 1) {
      const sy = (s + 1) * (PERSONAL_ROOM_H / (steps + 1));
      const sz = annexCenterZ + 0.64 - s * 0.22;
      const tread = new THREE.Mesh(
        createSoftBoxGeometry(0.56, 0.055, 0.20, 0.01),
        tableTopMat
      );
      tread.position.set(stairX, sy, sz);
      tread.castShadow = true;
      tread.receiveShadow = true;
      annexGroup.add(tread);
    }
    // 2F踊り場＆渡り廊下（外階段トップ → 2F各部屋前へ接続）
    const landingW = annexW - f2W + 0.62;
    const landing = new THREE.Mesh(
      createSoftBoxGeometry(landingW, 0.09, 0.68, 0.014),
      floorTopMat
    );
    landing.position.set(
      f2StartX + f2W + landingW / 2 - 0.12,
      PERSONAL_ROOM_H + 0.045,
      annexCenterZ - 0.56
    );
    landing.castShadow = true;
    landing.receiveShadow = true;
    annexGroup.add(landing);
  }

  members.forEach((member, idx) => {
    const floorIdx = idx < 3 ? 0 : 1;
    const colIdx = idx < 3 ? idx : idx - 3;
    const floorY = floorIdx === 0 ? 0 : PERSONAL_ROOM_H + 0.12;
    const roomCenterX =
      annexStartX + 0.16 + colIdx * PERSONAL_ROOM_W + PERSONAL_ROOM_W / 2;
    const roomCenterZ = annexCenterZ;

    const roomGroup = new THREE.Group();
    roomGroup.position.set(roomCenterX, floorY, roomCenterZ);
    annexGroup.add(roomGroup);

    // 背面壁 (-Z)
    const backW = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W, PERSONAL_ROOM_H, wallT),
      wallMat
    );
    backW.position.set(0, PERSONAL_ROOM_H / 2, -PERSONAL_ROOM_D / 2 + wallT / 2);
    backW.receiveShadow = true;
    backW.castShadow = true;
    roomGroup.add(backW);

    // 左壁 (-X)
    const leftW = new THREE.Mesh(
      new THREE.BoxGeometry(wallT, PERSONAL_ROOM_H, PERSONAL_ROOM_D),
      wallMat
    );
    leftW.position.set(-PERSONAL_ROOM_W / 2 + wallT / 2, PERSONAL_ROOM_H / 2, 0);
    leftW.receiveShadow = true;
    leftW.castShadow = true;
    roomGroup.add(leftW);

    // 右端の部屋のみ右壁 (+X) を立てて綺麗に閉じる
    const isRightmostOnFloor =
      (floorIdx === 0 && colIdx === colsFirstFloor - 1) ||
      (floorIdx === 1 && colIdx === count - 4);
    if (isRightmostOnFloor) {
      const rightW = new THREE.Mesh(
        new THREE.BoxGeometry(wallT, PERSONAL_ROOM_H, PERSONAL_ROOM_D),
        wallMat
      );
      rightW.position.set(PERSONAL_ROOM_W / 2 - wallT / 2, PERSONAL_ROOM_H / 2, 0);
      rightW.receiveShadow = true;
      rightW.castShadow = true;
      roomGroup.add(rightW);
    }

    // 上部笠木トリム
    const topTrim = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W + 0.02, 0.05, wallT + 0.03),
      trimMat
    );
    topTrim.position.set(0, PERSONAL_ROOM_H + 0.025, -PERSONAL_ROOM_D / 2 + wallT / 2);
    roomGroup.add(topTrim);

    // 個室ラグ（メンバーのテーマカラー寄りの柔らかな色調）
    const rugMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#D6E4EE' : '#DDE4DF',
      map: rugTex,
      roughness: 0.96,
    });
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(PERSONAL_ROOM_W - 0.34, 0.012, PERSONAL_ROOM_D - 0.38),
      rugMat
    );
    rug.position.set(0, 0.006, 0.04);
    rug.receiveShadow = true;
    roomGroup.add(rug);

    // 背面壁上部の木製ネームプレート（名前＋Lv.X）
    const npCanvas = document.createElement('canvas');
    npCanvas.width = 256;
    npCanvas.height = 64;
    const initLevel: DeskLevel = member.deskConfig?.level ?? 1;
    drawRoomNameplate(
      npCanvas,
      member.displayName,
      initLevel,
      member.isMe ? '#3B82F6' : member.color || '#536C80',
      member.isMe
    );
    const npTex = new THREE.CanvasTexture(npCanvas);
    npTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(npTex);

    const npMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.23),
      new THREE.MeshBasicMaterial({ map: npTex })
    );
    npMesh.position.set(0, PERSONAL_ROOM_H - 0.22, -PERSONAL_ROOM_D / 2 + wallT + 0.012);
    roomGroup.add(npMesh);

    // 専用バーチ勉強デスク（背面壁に寄せて配置）
    const deskZ = -0.36;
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

    // 北欧チェア（デスク手前に配置）
    const chair = new THREE.Group();
    chair.position.set(0, 0, deskZ + 0.62);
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

    // 装飾・成長・ランプ用の動的コンテナ（デスク座標オフセット済み）
    const deskAnchor = new THREE.Group();
    // 既存 deskItemBuilders の座標系 (z ≈ -0.66..-1.39) を個人デスク (deskZ = -0.36) へ合わせるため +0.62 平行移動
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
      new THREE.BoxGeometry(PERSONAL_ROOM_W - 0.12, PERSONAL_ROOM_H - 0.1, PERSONAL_ROOM_D - 0.1),
      hitboxMat
    );
    hit.position.set(0, PERSONAL_ROOM_H / 2, 0);
    hit.userData.personalRoomStudentId = member.studentId;
    roomGroup.add(hit);
    hitboxes.push(hit);

    const runtime: PersonalRoomRuntime = {
      studentId: member.studentId,
      isMe: member.isMe,
      displayName: member.displayName,
      worldCenter: new THREE.Vector3(roomCenterX, floorY + 0.92, roomCenterZ - 0.16),
      roomGroup,
      deskCustomGroup,
      deskLevelGroup,
      lampContainer,
      lampBulbMat,
      deskMatMeshMat,
      nameplateCanvas: npCanvas,
      nameplateTex: npTex,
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

  return {
    annexGroup,
    rooms,
    hitboxes,
    annexCenter: new THREE.Vector3(
      annexCenterX,
      hasSecondFloor ? PERSONAL_ROOM_H * 0.85 : 0.92,
      annexCenterZ
    ),
    annexWidth: annexW,
    annexMaxX: annexStartX + annexW,
    disposables,
  };
}

/**
 * 個人ルーム内の装備5スロット＋デスク成長Lv.1〜4を WebGL 再生成なしで即時差し替える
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
  const sig = `${serializeDeskPublicConfig(cfg)}:${isDark ? 1 : 0}:${member?.displayName || room.displayName}`;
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
  room.lampBulbMat.emissiveIntensity = isDark ? 0.95 : 0.42;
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
