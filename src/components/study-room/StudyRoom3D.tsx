'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Coffee } from 'lucide-react';
import StudentAvatar from '../StudentAvatar';
import { formatTimerClock } from '../../hooks/useLiveTimer';
import { formatDuration } from '../../lib/format-duration';
import { serializeAvatarConfig } from '../../lib/avatar-config';
import type { ExternalModelSpec } from '../../lib/study-desk';
import {
  updateDeskAnimatedNodes,
} from './deskItemBuilders';
import { buildSurroundingGarden } from './gardenBuilders';
import {
  getBakedTintHexForTimeMode,
  loadExternalRoomShell,
  type ExternalRoomShellAnchors,
} from './modelAssetLoader';
import {
  buildPersonalRoomsAnnex,
  rebuildPersonalRoomCustomization,
  updatePersonalRoomEditMarkers,
  updatePersonalRoomPopIns,
  STAIR_X,
  STAIR_Z_END,
  STAIR_Z_START,
  FLOOR_2_Y,
  type PersonalRoomItemHitboxData,
  type PersonalRoomRuntime,
} from './personalRoomBuilders';
import {
  buildArchitecturalTree,
  buildCrescentMoon3D,
  buildDeskLamp,
  buildDistantTownscape,
  buildFloorLamp,
  buildMiniatureAvatar,
  buildMountainRidge,
  createLatheMugGeometry,
  createSharedAvatarAssets,
  createSoftBoxGeometry,
  rebuildBookStack,
  STANDING_HIP_Y,
  type BookStackVisualRuntime,
  type VoxelAvatarRig,
} from './geometryBuilders';
import {
  createBirchWoodTexture,
  createClockFaceTexture,
  createContactShadowTexture,
  createDioramaPlaqueTexture,
  createFabricBumpTexture,
  createFloorRoughnessTexture,
  createFloorTexture,
  createLibraryBulletinTexture,
  createNotebookPageTexture,
  createPlasterBumpTexture,
  createRaceBoardTexture,
  createRadialGlowTexture,
  createRugTexture,
  createSoftParticleTexture,
  createSunbeamTexture,
  createWoodBumpTexture,
  createWoodDeckTexture,
  createWoodRoughnessTexture,
  updateLibraryBulletinTexture,
  updateRaceBoardTexture,
  type LibraryBulletinData,
  type LibraryRaceBoardData,
} from './textures';
import {
  computeBookStackCount,
  computeRoomLayout,
  getJstClockParts,
  getStickyNotePalette,
  selectDisplayRoomMembers,
  TIME_PRESETS,
  type CommunalSeatPosition,
  type StudyRoomMember,
  type StudyRoomTimeMode,
  type StudyRoomWeatherData,
} from './types';
import {
  getCategoryLabel,
  getDeskSlotMeta,
  getStudySpotLabel,
  isRestSpot,
  type DeskSlotId,
  type StudySpot,
} from '../../lib/study-desk';

export type EditorCameraAngle = 'front' | 'iso' | 'top';

export type FpvAnchorId = 'here' | 'myroom' | 'table' | 'lounge' | 'courtyard';

export type CameraPresetId =
  | 'overview'
  | 'personal'
  | 'myroom'
  | 'race'
  | 'board'
  | 'table'
  | 'lounge'
  | 'window'
  | 'piloti'
  | 'booths';

export interface ZoomCommand {
  seq: number;
  action: 'in' | 'out' | 'reset' | 'preset';
  preset?: CameraPresetId;
}

interface StudyRoom3DProps {
  members: StudyRoomMember[];
  timeMode: StudyRoomTimeMode;
  autoRotate?: boolean;
  enterTrigger: number;
  focusedStudentId: string | null;
  onSelectStudent: (studentId: string | null) => void;
  focusedPersonalRoomId?: string | null;
  onSelectPersonalRoom?: (studentId: string | null) => void;
  zoomCommand: ZoomCommand;
  enableDof?: boolean;
  dofLite?: boolean;
  paused?: boolean;
  compact?: boolean;
  customizingDesk?: boolean;
  selectedEditSlot?: DeskSlotId | null;
  onSelectEditSlot?: (slot: DeskSlotId) => void;
  editorAngleCommand?: { seq: number; angle: EditorCameraAngle } | null;
  firstPersonMode?: boolean;
  fpvAnchorCommand?: { seq: number; anchor: FpvAnchorId } | null;
  onCameraStateChange?: (state: { isModified: boolean }) => void;
  weather?: StudyRoomWeatherData | null;
  boardSummary?: LibraryBulletinData;
  raceBoardData?: LibraryRaceBoardData;
  onClickRaceBoard?: () => void;
  onClickMyBubble?: () => void;
  onMoveSpot?: (spot: StudySpot) => void;
  onInspectItem?: (itemId: string, meta?: { ownerName?: string; slotLabel?: string }) => void;
  canControl?: boolean;
  onWebGLUnsupported?: () => void;
  externalShell?: ExternalModelSpec | null;
}

type AvatarZone = 'desk' | 'personal' | 'lounge' | 'courtyard';

type AvatarActivity =
  | 'seated-desk'
  | 'seated-lounge'
  | 'standing-up'
  | 'turning'
  | 'walking'
  | 'sitting-down'
  | 'leaving-stand'
  | 'leaving-walk';

interface WalkWaypoint {
  x: number;
  y: number;
  z: number;
  onStairs?: boolean;
}

interface DeskRuntime {
  studentId: string;
  isMe: boolean;
  seedIndex: number;
  seat: CommunalSeatPosition;
  bookStackGroup: THREE.Group;
  bookStackRuntime: BookStackVisualRuntime;
  bookDropProgress: number;
  bookWobbleTimer: number;
  bookBurstGroup: THREE.Group;
  bookBurstTimer: number;
  bookBurstVelocities: THREE.Vector3[];
  chairGroup: THREE.Group;
  avatarGroup: THREE.Group;
  rig: VoxelAvatarRig;
  lampBulbMat: THREE.MeshStandardMaterial;
  lampPoolMat: THREE.MeshBasicMaterial;
  lampWorldPos: THREE.Vector3;
  accentStripMat: THREE.MeshStandardMaterial;
  deskMatMeshMat: THREE.MeshStandardMaterial;
  lampIntensity: number;
  prevStatus: 'idle' | 'running' | 'paused';
  lastBookCount: number;
  lastGoalReached: boolean;
  lastIsDark: boolean;
  currentAvatarX: number;
  currentAvatarY: number;
  currentAvatarZ: number;
  currentAvatarRotY: number;
  currentGroundY: number;
  currentSeatY: number;
  avatarInitialized: boolean;
  leaving: boolean;
  activity: AvatarActivity;
  currentZone: AvatarZone;
  targetZone: AvatarZone;
  waypoints: WalkWaypoint[];
  waypointIdx: number;
  finalGoalX: number;
  finalGoalZ: number;
  finalGoalRotY: number;
  finalSeatY: number;
  finalGroundY: number;
  sitBlend: number;
  walkPhase: number;
  walkSpeedBlend: number;
  lastTransform: string;
  lastZIndex: string;
  lastOpacity: string;
}

function getStandPosForZone(
  zone: AvatarZone,
  seat: CommunalSeatPosition,
  loungeSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardDeckY: number,
  pr: { standWorldPos: THREE.Vector3; floorY: number } | undefined
): WalkWaypoint {
  if (zone === 'personal' && pr) {
    return { x: pr.standWorldPos.x, y: pr.floorY, z: pr.standWorldPos.z };
  }
  if (zone === 'lounge') {
    return {
      x: loungeSlot.x - Math.sin(loungeSlot.rotationY) * 0.50,
      y: 0,
      z: loungeSlot.z - Math.cos(loungeSlot.rotationY) * 0.50,
    };
  }
  if (zone === 'courtyard') {
    return {
      x: courtyardSlot.x - Math.sin(courtyardSlot.rotationY) * 0.48,
      y: courtyardDeckY,
      z: courtyardSlot.z - Math.cos(courtyardSlot.rotationY) * 0.48,
    };
  }
  return {
    x: seat.x + Math.sin(seat.rotationY) * 0.58,
    y: 0,
    z: seat.z + Math.cos(seat.rotationY) * 0.58,
  };
}

/**
 * 家具・柱・壁を一切すり抜けない屋内 corridor ノードベースの4ゾーン歩行経路を生成する。
 * 歩行中の再ルート時は livePos を渡し、現在地（2F/階段/中庭/1Fロビー）から滑らかに切り替える。
 */
function buildFourZonePath(
  fromZone: AvatarZone,
  toZone: AvatarZone,
  seat: CommunalSeatPosition,
  loungeSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardDeckY: number,
  pr: { standWorldPos: THREE.Vector3; doorwayWorldPos: THREE.Vector3; floorY: number } | undefined,
  stairWaypoints: WalkWaypoint[],
  galleryWalkZ: number,
  livePos?: { x: number; y: number; z: number }
): WalkWaypoint[] {
  const toStand = getStandPosForZone(toZone, seat, loungeSlot, courtyardSlot, courtyardDeckY, pr);
  if (!livePos && fromZone === toZone) return [toStand];

  const path: WalkWaypoint[] = [];
  const spineX = -0.85;
  const backAisleZ = -0.85;
  const midAisleZ = 3.05;
  const southAisleZ = 5.25;
  const stairBottom: WalkWaypoint = { x: STAIR_X, y: 0, z: STAIR_Z_START + 0.55 };
  const stairTop: WalkWaypoint = { x: STAIR_X, y: FLOOR_2_Y, z: galleryWalkZ };

  // 階段Waypointの重複除去（onStairs: true を厳密に保持）
  const cleanStairUp = stairWaypoints.filter(
    (wp, idx, arr) =>
      idx === 0 ||
      Math.hypot(wp.x - arr[idx - 1].x, wp.z - arr[idx - 1].z) > 0.05
  );
  const cleanStairDown = [...cleanStairUp].reverse();

  // 1) 現在位置 / 出発ゾーンの種別判定（mid-walk rerouting 対応）
  let effectiveFrom: AvatarZone = fromZone;
  if (livePos) {
    if (livePos.y > 1.55) {
      effectiveFrom = 'personal';
    } else if (
      Math.abs(livePos.x - STAIR_X) < 0.72 &&
      livePos.z <= STAIR_Z_START + 0.2 &&
      livePos.z >= STAIR_Z_END - 0.2 &&
      livePos.y > 0.18
    ) {
      // 階段の途中から再ルート：上り／下りの目標に応じてそのまま抜ける
      if (toZone === 'personal' && pr) {
        const remainingUp = cleanStairUp.filter((wp) => wp.z < livePos.z - 0.05);
        return [
          ...remainingUp,
          stairTop,
          { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: galleryWalkZ },
          { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: pr.doorwayWorldPos.z },
          toStand,
        ];
      }
      const remainingDown = cleanStairDown.filter((wp) => wp.z > livePos.z + 0.05);
      path.push(...remainingDown, stairBottom, { x: spineX, y: 0, z: 4.30 });
      effectiveFrom = 'desk';
    } else if (livePos.x > 1.35) {
      effectiveFrom = 'courtyard';
    } else {
      effectiveFrom = 'desk';
    }
  }

  // 1b) 1F 屋内メイン背骨 (spineX = -0.85) まで安全に出る
  if (!livePos) {
    const fromStand = getStandPosForZone(fromZone, seat, loungeSlot, courtyardSlot, courtyardDeckY, pr);
    if (effectiveFrom === 'personal' && pr) {
      path.push(
        fromStand,
        { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: pr.doorwayWorldPos.z },
        { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: galleryWalkZ },
        stairTop,
        ...cleanStairDown,
        stairBottom,
        { x: spineX, y: 0, z: 4.30 }
      );
    } else if (effectiveFrom === 'desk') {
      path.push(fromStand);
      if (seat.side === 'back') {
        path.push({ x: -2.45, y: 0, z: backAisleZ }, { x: spineX, y: 0, z: backAisleZ });
      } else {
        path.push({ x: -2.65, y: 0, z: midAisleZ }, { x: spineX, y: 0, z: midAisleZ });
      }
    } else if (effectiveFrom === 'lounge') {
      // 右向きの後ろソファはコーヒーテーブル東へ直線脱出、左ソファは南側通路を迂回
      if (loungeSlot.rotationY === -Math.PI / 2) {
        path.push(
          fromStand,
          { x: -2.70, y: 0, z: southAisleZ },
          { x: spineX, y: 0, z: southAisleZ },
          { x: spineX, y: 0, z: 4.05 }
        );
      } else {
        path.push(fromStand, { x: spineX, y: 0, z: 4.05 });
      }
    } else if (effectiveFrom === 'courtyard') {
      // 中庭 -> 階段下の高い屋内廊下を通って 1F ロビーへ（絶対に外周ガーデンに出ない）
      path.push(
        fromStand,
        { x: 2.55, y: courtyardDeckY, z: -2.55 },
        { x: 1.75, y: courtyardDeckY, z: -1.95 },
        { x: 0.42, y: 0, z: -1.05 },
        { x: spineX, y: 0, z: -1.05 }
      );
    }
  } else if (path.length === 0) {
    // livePos からの短い脱出ノード
    if (effectiveFrom === 'personal' && pr) {
      path.push(
        { x: livePos.x, y: FLOOR_2_Y, z: galleryWalkZ },
        stairTop,
        ...cleanStairDown,
        stairBottom,
        { x: spineX, y: 0, z: 4.30 }
      );
    } else if (effectiveFrom === 'courtyard') {
      path.push(
        { x: 2.55, y: courtyardDeckY, z: -2.55 },
        { x: 1.75, y: courtyardDeckY, z: -1.95 },
        { x: 0.42, y: 0, z: -1.05 },
        { x: spineX, y: 0, z: -1.05 }
      );
    } else {
      path.push({ x: spineX, y: 0, z: Math.max(-1.05, Math.min(southAisleZ, livePos.z)) });
    }
  }

  // 2) 1F メイン背骨から目的地へアプローチ
  if (toZone === 'personal' && pr) {
    path.push(
      { x: spineX, y: 0, z: 4.30 },
      stairBottom,
      ...cleanStairUp,
      stairTop,
      { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: galleryWalkZ },
      { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: pr.doorwayWorldPos.z },
      toStand
    );
    return path;
  }

  if (toZone === 'courtyard') {
    // 階段下の高い屋内廊下（z = -1.05）からピロティ中庭へ
    path.push(
      { x: spineX, y: 0, z: -1.05 },
      { x: 0.42, y: 0, z: -1.05 },
      { x: 1.75, y: courtyardDeckY, z: -1.95 },
      { x: 2.55, y: courtyardDeckY, z: -2.55 },
      toStand
    );
    return path;
  }

  if (toZone === 'lounge') {
    if (loungeSlot.rotationY === -Math.PI / 2) {
      path.push(
        { x: spineX, y: 0, z: 4.05 },
        { x: spineX, y: 0, z: southAisleZ },
        { x: -2.70, y: 0, z: southAisleZ },
        toStand
      );
    } else {
      path.push({ x: spineX, y: 0, z: 4.05 }, toStand);
    }
    return path;
  }

  // toZone === 'desk'
  if (seat.side === 'back') {
    path.push({ x: spineX, y: 0, z: backAisleZ }, { x: -2.45, y: 0, z: backAisleZ }, toStand);
  } else {
    path.push({ x: spineX, y: 0, z: midAisleZ }, { x: -2.65, y: 0, z: midAisleZ }, toStand);
  }
  return path;
}

function buildDoorWalkPath(
  direction: 'enter' | 'leave',
  zone: AvatarZone,
  seat: CommunalSeatPosition,
  loungeSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardSlot: { x: number; z: number; rotationY: number; seatY: number },
  courtyardDeckY: number,
  pr: { standWorldPos: THREE.Vector3; doorwayWorldPos: THREE.Vector3; floorY: number } | undefined,
  stairWaypoints: WalkWaypoint[],
  galleryWalkZ: number,
  doorX: number,
  doorInnerZ: number,
  doorThresholdZ: number
): WalkWaypoint[] {
  const doorExit: WalkWaypoint = { x: doorX, y: 0, z: doorThresholdZ };
  const doorInner: WalkWaypoint = { x: doorX, y: 0, z: doorInnerZ };
  const zoneStand = getStandPosForZone(zone, seat, loungeSlot, courtyardSlot, courtyardDeckY, pr);
  const spineX = -0.85;
  const cleanStairUp = stairWaypoints.filter(
    (wp, idx, arr) =>
      idx === 0 ||
      Math.hypot(wp.x - arr[idx - 1].x, wp.z - arr[idx - 1].z) > 0.05
  );
  const cleanStairDown = [...cleanStairUp].reverse();

  if (direction === 'enter') {
    const path: WalkWaypoint[] = [doorInner, { x: spineX, y: 0, z: -1.05 }];
    if (zone === 'personal' && pr) {
      path.push(
        { x: spineX, y: 0, z: 4.30 },
        { x: STAIR_X, y: 0, z: STAIR_Z_START + 0.55 },
        ...cleanStairUp,
        { x: STAIR_X, y: FLOOR_2_Y, z: galleryWalkZ },
        { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: galleryWalkZ },
        { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: pr.doorwayWorldPos.z },
        zoneStand
      );
    } else if (zone === 'lounge') {
      if (loungeSlot.rotationY === -Math.PI / 2) {
        path.push({ x: spineX, y: 0, z: 5.25 }, { x: -2.70, y: 0, z: 5.25 }, zoneStand);
      } else {
        path.push({ x: spineX, y: 0, z: 4.05 }, zoneStand);
      }
    } else if (zone === 'courtyard') {
      path.push(
        { x: 0.42, y: 0, z: -1.05 },
        { x: 1.75, y: courtyardDeckY, z: -1.95 },
        { x: 2.55, y: courtyardDeckY, z: -2.55 },
        zoneStand
      );
    } else {
      path.push(
        { x: spineX, y: 0, z: seat.side === 'back' ? -0.85 : 3.05 },
        zoneStand
      );
    }
    return path;
  }

  const leavePath: WalkWaypoint[] = [];
  if (zone === 'personal' && pr) {
    leavePath.push(
      zoneStand,
      { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: pr.doorwayWorldPos.z },
      { x: pr.doorwayWorldPos.x, y: FLOOR_2_Y, z: galleryWalkZ },
      { x: STAIR_X, y: FLOOR_2_Y, z: galleryWalkZ },
      ...cleanStairDown,
      { x: STAIR_X, y: 0, z: STAIR_Z_START + 0.55 },
      { x: spineX, y: 0, z: 4.30 }
    );
  } else if (zone === 'courtyard') {
    leavePath.push(
      zoneStand,
      { x: 2.55, y: courtyardDeckY, z: -2.55 },
      { x: 1.75, y: courtyardDeckY, z: -1.95 },
      { x: 0.42, y: 0, z: -1.05 }
    );
  } else if (zone === 'lounge') {
    leavePath.push(zoneStand, { x: spineX, y: 0, z: 4.05 });
  } else {
    leavePath.push(zoneStand, { x: spineX, y: 0, z: seat.side === 'back' ? -0.85 : 3.05 });
  }
  leavePath.push({ x: spineX, y: 0, z: -1.05 }, doorInner, doorExit);
  return leavePath;
}

function getDeskSeatWorldPos(seat: CommunalSeatPosition): { x: number; z: number } {
  // 椅子 (local z = -0.10) の座面中央にぴたりと一致させる
  const offset = -0.10;
  return {
    x: seat.x + Math.sin(seat.rotationY) * offset,
    z: seat.z + Math.cos(seat.rotationY) * offset,
  };
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - ((-2 * c + 2) ** 3) / 2;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry && !obj.geometry.userData?.shared) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) {
          if (!m.userData?.shared) materials.add(m);
        }
      } else if (obj.material && !obj.material.userData?.shared) {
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
 * 建築模型風・フルブリード3D自習室ディオラマ。
 * - 透過 WebGL + 時間帯別アトリエ背景グラデーション
 * - 左壁〜右柱に渡した天井梁から吊るされるペンダントライト（浮遊ゼロ）
 * - 北欧バーチ材の大きな共有テーブル＋正確な奥行き配置の本＆プリントの山（はみ出しゼロ）
 * - 壁透過時は本棚・本・時計・窓・額縁すべてを協調フェード（ポップ現象ゼロ）
 * - 窓の流れる雲・瞬く星・斜めの差し込み光・放射グラデ光溜まり・円形ソフト粒子・湯気
 * - すね・靴・首・髪キャップ付きの建築フィギュア（座面高へ厳密接地）
 * - isolate z-0 で頭上ネームタグを完全隔離（HUD/ヘッダー/シートへ絶対に被らない）
 */
export default function StudyRoom3D({
  members,
  timeMode,
  autoRotate,
  enterTrigger,
  focusedStudentId,
  onSelectStudent,
  focusedPersonalRoomId = null,
  onSelectPersonalRoom,
  zoomCommand,
  enableDof = false,
  dofLite = false,
  paused = false,
  compact = false,
  customizingDesk = false,
  selectedEditSlot = null,
  onSelectEditSlot,
  editorAngleCommand = null,
  firstPersonMode = false,
  fpvAnchorCommand = null,
  onCameraStateChange,
  weather = null,
  boardSummary,
  raceBoardData,
  onClickRaceBoard,
  onClickMyBubble,
  onMoveSpot,
  onInspectItem,
  canControl = false,
  onWebGLUnsupported,
  externalShell = null,
}: StudyRoom3DProps) {
  const displayMembers = useMemo(() => selectDisplayRoomMembers(members), [members]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const badgeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const hoverLabelRef = useRef<HTMLDivElement | null>(null);
  const hoverPrimaryRef = useRef<HTMLSpanElement | null>(null);
  const hoverSubRef = useRef<HTMLSpanElement | null>(null);
  const [tappedItem, setTappedItem] = useState<{
    id?: string;
    name: string;
    sub: string;
    ownerName?: string;
    slotLabel?: string;
  } | null>(null);
  const tappedItemTimerRef = useRef<number | null>(null);

  const clearTappedItem = () => {
    if (tappedItemTimerRef.current !== null) {
      window.clearTimeout(tappedItemTimerRef.current);
      tappedItemTimerRef.current = null;
    }
    setTappedItem(null);
  };

  const showTappedItem = (
    id: string | undefined,
    name: string,
    sub: string,
    ownerName?: string,
    slotLabel?: string
  ) => {
    setTappedItem({ id, name, sub, ownerName, slotLabel });
    if (tappedItemTimerRef.current !== null) {
      window.clearTimeout(tappedItemTimerRef.current);
    }
    tappedItemTimerRef.current = window.setTimeout(() => {
      tappedItemTimerRef.current = null;
      setTappedItem(null);
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (tappedItemTimerRef.current !== null) {
        window.clearTimeout(tappedItemTimerRef.current);
      }
    };
  }, []);

  const membersRef = useRef<StudyRoomMember[]>(displayMembers);
  const onMoveSpotRef = useRef(onMoveSpot);
  const canControlRef = useRef<boolean>(canControl);
  const timeModeRef = useRef<StudyRoomTimeMode>(timeMode);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const enableDofRef = useRef<boolean>(enableDof);
  const dofLiteRef = useRef<boolean>(dofLite);
  const pausedRef = useRef<boolean>(paused);
  const customizingDeskRef = useRef<boolean>(customizingDesk);
  const firstPersonModeRef = useRef<boolean>(firstPersonMode);
  const selectedEditSlotRef = useRef<DeskSlotId | null>(selectedEditSlot);
  const onSelectEditSlotRef = useRef(onSelectEditSlot);
  const onCameraStateChangeRef = useRef(onCameraStateChange);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const weatherRef = useRef<StudyRoomWeatherData | null>(weather);
  const boardSummaryRef = useRef<LibraryBulletinData | undefined>(boardSummary);
  const updateBulletinRef = useRef<((data: LibraryBulletinData) => void) | null>(null);
  const raceBoardDataRef = useRef<LibraryRaceBoardData | undefined>(raceBoardData);
  const updateRaceBoardRef = useRef<((data: LibraryRaceBoardData) => void) | null>(null);
  const onClickRaceBoardRef = useRef(onClickRaceBoard);
  const focusedIdRef = useRef<string | null>(focusedStudentId);
  const onSelectStudentRef = useRef(onSelectStudent);
  const focusedPersonalRoomIdRef = useRef<string | null>(focusedPersonalRoomId);
  const onSelectPersonalRoomRef = useRef(onSelectPersonalRoom);
  const onWebGLUnsupportedRef = useRef(onWebGLUnsupported);

  useEffect(() => {
    pausedRef.current = paused;
    syncLoopRef.current?.();
  }, [paused]);

  useEffect(() => {
    customizingDeskRef.current = customizingDesk;
    syncLoopRef.current?.();
  }, [customizingDesk]);

  useEffect(() => {
    firstPersonModeRef.current = firstPersonMode;
    syncLoopRef.current?.();
  }, [firstPersonMode]);

  const fpvAnchorQueueRef = useRef<{ seq: number; anchor: FpvAnchorId } | null>(null);
  const lastFpvAnchorSeqRef = useRef<number>(fpvAnchorCommand?.seq ?? 0);
  useEffect(() => {
    if (fpvAnchorCommand && fpvAnchorCommand.seq !== lastFpvAnchorSeqRef.current) {
      lastFpvAnchorSeqRef.current = fpvAnchorCommand.seq;
      fpvAnchorQueueRef.current = fpvAnchorCommand;
      syncLoopRef.current?.();
    }
  }, [fpvAnchorCommand]);

  useEffect(() => {
    selectedEditSlotRef.current = selectedEditSlot;
  }, [selectedEditSlot]);

  useEffect(() => {
    onSelectEditSlotRef.current = onSelectEditSlot;
  }, [onSelectEditSlot]);

  useEffect(() => {
    onCameraStateChangeRef.current = onCameraStateChange;
  }, [onCameraStateChange]);

  const editorAngleQueueRef = useRef<{ seq: number; angle: EditorCameraAngle } | null>(null);
  const lastEditorAngleSeqRef = useRef<number>(editorAngleCommand?.seq ?? 0);
  useEffect(() => {
    if (editorAngleCommand && editorAngleCommand.seq !== lastEditorAngleSeqRef.current) {
      lastEditorAngleSeqRef.current = editorAngleCommand.seq;
      editorAngleQueueRef.current = editorAngleCommand;
      syncLoopRef.current?.();
    }
  }, [editorAngleCommand]);

  useEffect(() => {
    weatherRef.current = weather;
  }, [weather]);

  useEffect(() => {
    boardSummaryRef.current = boardSummary;
    if (boardSummary) {
      updateBulletinRef.current?.(boardSummary);
    }
  }, [boardSummary]);

  useEffect(() => {
    raceBoardDataRef.current = raceBoardData;
    if (raceBoardData) {
      updateRaceBoardRef.current?.(raceBoardData);
    }
  }, [raceBoardData]);

  useEffect(() => {
    onClickRaceBoardRef.current = onClickRaceBoard;
  }, [onClickRaceBoard]);

  useEffect(() => {
    enableDofRef.current = enableDof;
  }, [enableDof]);

  useEffect(() => {
    dofLiteRef.current = dofLite;
  }, [dofLite]);

  useEffect(() => {
    membersRef.current = displayMembers;
  }, [displayMembers]);

  useEffect(() => {
    onMoveSpotRef.current = onMoveSpot;
  }, [onMoveSpot]);

  useEffect(() => {
    canControlRef.current = canControl;
  }, [canControl]);

  useEffect(() => {
    timeModeRef.current = timeMode;
  }, [timeMode]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    focusedIdRef.current = focusedStudentId;
  }, [focusedStudentId]);

  useEffect(() => {
    onSelectStudentRef.current = onSelectStudent;
  }, [onSelectStudent]);

  useEffect(() => {
    focusedPersonalRoomIdRef.current = focusedPersonalRoomId;
    syncLoopRef.current?.();
  }, [focusedPersonalRoomId]);

  useEffect(() => {
    onSelectPersonalRoomRef.current = onSelectPersonalRoom;
  }, [onSelectPersonalRoom]);

  useEffect(() => {
    onWebGLUnsupportedRef.current = onWebGLUnsupported;
  }, [onWebGLUnsupported]);

  const zoomQueueRef = useRef<ZoomCommand | null>(null);
  const lastZoomSeqRef = useRef<number>(zoomCommand.seq);
  useEffect(() => {
    if (zoomCommand.seq !== lastZoomSeqRef.current) {
      lastZoomSeqRef.current = zoomCommand.seq;
      zoomQueueRef.current = zoomCommand;
    }
  }, [zoomCommand]);

  const enterAnimRef = useRef<{ active: boolean; startMs: number; studentId: string | null }>({
    active: false,
    startMs: 0,
    studentId: null,
  });
  const lastEnterTriggerRef = useRef<number>(enterTrigger);

  useEffect(() => {
    if (enterTrigger > lastEnterTriggerRef.current) {
      lastEnterTriggerRef.current = enterTrigger;
      const me = membersRef.current.find((m) => m.isMe);
      enterAnimRef.current = {
        active: true,
        startMs: performance.now(),
        studentId: me?.studentId ?? null,
      };
    }
  }, [enterTrigger]);

  const layoutKey = useMemo(
    () =>
      displayMembers
        .map((m) => `${m.studentId}:${m.isMe ? 1 : 0}:${serializeAvatarConfig(m.avatarConfig)}`)
        .join('|'),
    [displayMembers]
  );

  const externalShellKey = externalShell
    ? `${externalShell.url}|${externalShell.format ?? ''}|${externalShell.shadingMode ?? 'pbr'}|${externalShell.scale ?? ''}|${externalShell.offsetY ?? 0}|${externalShell.rotationY ?? 0}`
    : '';

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const currentMembers = membersRef.current;
    const layout = computeRoomLayout(currentMembers.length);
    const initPreset = TIME_PRESETS[timeModeRef.current];
    const isLite =
      typeof window !== 'undefined' &&
      !window.matchMedia('(pointer: fine) and (min-width: 768px)').matches;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isLite || dpr < 2,
        alpha: true,
        stencil: true,
        powerPreference: isLite ? 'low-power' : 'default',
        precision: isLite ? 'mediump' : 'highp',
      });
    } catch {
      onWebGLUnsupportedRef.current?.();
      return;
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(initPreset.sceneBg, 72, 160);
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(dpr, isLite ? 1.4 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isLite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initPreset.isDarkSurface ? 1.04 : 1.12;

    // ArchViz スタジオ環境IBL（PMREMGenerator + RoomEnvironment）で金属・ガラス・木目に上品な反射
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity = initPreset.isDarkSurface ? 0.30 : 0.54;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.setAttribute('aria-hidden', 'true');
    container.innerHTML = '';
    container.appendChild(canvas);

    // 動的テクスチャ群（アンマウント時に一括破棄）
    const floorTex = createFloorTexture();
    const floorRoughnessTex = createFloorRoughnessTexture();
    const birchTex = createBirchWoodTexture();
    const woodRoughnessTex = createWoodRoughnessTexture();
    const woodDeckTex = createWoodDeckTexture();
    const woodBumpTex = createWoodBumpTexture();
    const plasterBumpTex = createPlasterBumpTexture();
    const fabricBumpTex = createFabricBumpTexture();
    const dioramaPlaqueTex = createDioramaPlaqueTexture();
    const rugTex = createRugTexture();
    const notebookTex = createNotebookPageTexture();
    const clockFaceTex = createClockFaceTexture();
    const glowPoolTex = createRadialGlowTexture();
    const softParticleTex = createSoftParticleTexture();
    const sunbeamTex = createSunbeamTexture();
    const initialBulletin: LibraryBulletinData = boardSummaryRef.current ?? {
      groupName: 'クラス自習室',
      totalMinutes: currentMembers.reduce((sum, m) => sum + (m.studyMinutes || 0), 0),
      goalMinutes: Math.max(120, currentMembers.length * 120),
      activeCount: currentMembers.filter((m) => m.status !== 'idle').length,
      memberCount: currentMembers.length,
    };
    const { canvas: bulletinCanvas, texture: bulletinTex } = createLibraryBulletinTexture(initialBulletin);
    const initialRaceBoard: LibraryRaceBoardData = raceBoardDataRef.current ?? {
      title: 'クラスレース',
      periodLabel: '今週',
      goalLabel: '',
      goalRatio: 1,
      entries: [...currentMembers]
        .sort((a, b) => a.rank - b.rank || b.studyPoints - a.studyPoints || b.studyMinutes - a.studyMinutes)
        .slice(0, 5)
        .map((m) => {
          const maxMin = Math.max(60, ...currentMembers.map((x) => x.studyMinutes || 0));
          return {
            studentId: m.studentId,
            displayName: m.displayName,
            color: m.color || '#6E8EA8',
            rank: m.rank,
            isTied: m.isTied,
            metricLabel: `${m.studyMinutes}分`,
            progressRatio: Math.min(1, (m.studyMinutes || 0) / maxMin),
            isMe: m.isMe,
            status: m.status,
            goalReached: m.goalReached,
          };
        }),
    };
    const { canvas: raceBoardCanvas, texture: raceBoardTex } = createRaceBoardTexture(initialRaceBoard);
    const contactShadowTex = createContactShadowTexture();
    updateBulletinRef.current = (data: LibraryBulletinData) => {
      updateLibraryBulletinTexture(bulletinCanvas, bulletinTex, data);
    };
    updateRaceBoardRef.current = (data: LibraryRaceBoardData) => {
      updateRaceBoardTexture(raceBoardCanvas, raceBoardTex, data);
    };

    const texturesToDispose = [
      floorTex,
      floorRoughnessTex,
      birchTex,
      woodRoughnessTex,
      woodDeckTex,
      woodBumpTex,
      plasterBumpTex,
      fabricBumpTex,
      dioramaPlaqueTex,
      rugTex,
      notebookTex,
      clockFaceTex,
      glowPoolTex,
      softParticleTex,
      sunbeamTex,
      bulletinTex,
      raceBoardTex,
      contactShadowTex,
    ];

    const { mainBounds, table, lounge } = layout;
    const { minX: mainMinX, maxX: mainMaxX, minZ: mainMinZ, maxZ: mainMaxZ } = mainBounds;
    const CAMERA_FOV = 30;
    const FPV_FOV = 62;
    const ORBIT_NEAR = 0.2;
    const FPV_NEAR = 0.08;
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, ORBIT_NEAR, 200);

    // 3点ライティング（環境光は澄んだ陰影を保ち、夜は多灯ウォーム照明で明るく演出）
    const hemiLight = new THREE.HemisphereLight(
      initPreset.hemiSky,
      initPreset.hemiGround,
      initPreset.hemiIntensity
    );
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(initPreset.dirColor, initPreset.dirIntensity);
    const initLowSun = initPreset.mode === 'dawn' || initPreset.mode === 'sunset';
    dirLight.position.set(
      initLowSun ? -13.5 : -11.5,
      initLowSun ? 9.2 : 14.5,
      initLowSun ? 7.2 : 8.5
    );
    const dirLightPosTarget = dirLight.position.clone();
    dirLight.target.position.set(0.5, 1.0, -0.3);
    scene.add(dirLight.target);
    dirLight.castShadow = true;
    const shadowSize = isLite ? 1024 : 2048;
    dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 45;
    const shadowBound = 11.5;
    dirLight.shadow.camera.left = -shadowBound;
    dirLight.shadow.camera.right = shadowBound;
    dirLight.shadow.camera.top = shadowBound;
    dirLight.shadow.camera.bottom = -shadowBound;
    dirLight.shadow.bias = -0.00025;
    dirLight.shadow.normalBias = 0.035;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(initPreset.fillColor, initPreset.fillIntensity);
    fillLight.position.set(-9, 6.5, -5);
    fillLight.castShadow = false;
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(
      initPreset.isDarkSurface ? '#BBD2F2' : '#FFEAD4',
      initPreset.isDarkSurface ? 0.28 : 0.44
    );
    rimLight.position.set(11, 9.5, -10);
    rimLight.castShadow = false;
    scene.add(rimLight);

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    // 外部建物シェル (.glb) および baked マテリアル夜間tint補正リスト
    let sceneDisposed = false;
    const bakedTintMats = new Set<THREE.MeshBasicMaterial>();
    const collectBakedTintMats = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (m instanceof THREE.MeshBasicMaterial && m.userData?.bakedTintMat) {
            bakedTintMats.add(m);
          }
        }
      });
    };
    const externalShellContainer = new THREE.Group();
    roomGroup.add(externalShellContainer);
    let activeShellAnchors: ExternalRoomShellAnchors | null = null;
    const onExternalItemLoaded = () => {
      if (sceneDisposed) return;
      for (let i = 0; i < personalRooms.length; i += 1) {
        collectBakedTintMats(personalRooms[i].deskCustomGroup);
        collectBakedTintMats(personalRooms[i].lampContainer);
      }
      shadowDirty = true;
    };

    // 協調フェード用マテリアル登録リスト（4面壁すべて透過時のポップ現象を根絶）
    const backWallFadeMats: THREE.Material[] = [];
    const leftWallFadeMats: THREE.Material[] = [];
    const registerFadeMat = <T extends THREE.Material>(list: THREE.Material[], mat: T): T => {
      list.push(mat);
      return mat;
    };
    const applyWallFade = (
      mats: THREE.Material[],
      opacity: number,
      wasTransparent: boolean
    ): boolean => {
      const shouldBeTransparent = opacity < 0.995;
      if (shouldBeTransparent !== wasTransparent) {
        for (let i = 0; i < mats.length; i += 1) {
          mats[i].transparent = shouldBeTransparent;
          mats[i].depthWrite = !shouldBeTransparent;
          mats[i].needsUpdate = true;
        }
      }
      if (shouldBeTransparent || wasTransparent) {
        const nextOp = shouldBeTransparent ? opacity : 1;
        for (let i = 0; i < mats.length; i += 1) {
          mats[i].opacity = nextOp;
        }
      }
      return shouldBeTransparent;
    };
    const makeStencilMat = <T extends THREE.Material>(mat: T): T => {
      mat.transparent = true;
      if ('fog' in mat) (mat as { fog: boolean }).fog = false;
      mat.stencilWrite = true;
      mat.stencilRef = 1;
      mat.stencilFunc = THREE.EqualStencilFunc;
      mat.stencilFuncMask = 0xff;
      mat.stencilWriteMask = 0x00;
      return mat;
    };

    // 共通PBRマテリアル（Wood / Concrete / Metal / Fabric / Ceramic）
    const floorTopMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.floorTop,
      map: floorTex,
      bumpMap: woodBumpTex,
      bumpScale: 0.014,
      roughnessMap: floorRoughnessTex,
      roughness: 0.78,
      metalness: 0,
      clearcoat: 0.20,
      clearcoatRoughness: 0.40,
    });
    const floorEdgeMat = new THREE.MeshStandardMaterial({
      color: initPreset.floorEdge,
      roughness: 0.9,
    });
    const studyRugMat = new THREE.MeshStandardMaterial({
      color: initPreset.studyRug,
      map: rugTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.016,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const loungeRugMat = new THREE.MeshStandardMaterial({
      color: initPreset.loungeRug,
      map: rugTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.016,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // After School Library PBR マテリアル統一
    const tableTopMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.tableTop,
      map: birchTex,
      bumpMap: woodBumpTex,
      bumpScale: 0.020,
      roughnessMap: woodRoughnessTex,
      roughness: 0.68,
      metalness: 0.0,
      clearcoat: 0.34,
      clearcoatRoughness: 0.26,
    });
    const tableEdgeMat = new THREE.MeshStandardMaterial({
      color: initPreset.tableEdge,
      roughness: 0.62,
      metalness: 0.04,
    });
    const tableFrameMat = new THREE.MeshStandardMaterial({
      color: initPreset.tableFrame,
      roughness: 0.34,
      metalness: 0.52,
      envMapIntensity: 1.2,
    });
    const dividerMat = new THREE.MeshStandardMaterial({
      color: initPreset.divider,
      roughness: 0.86,
    });
    const lampMetalMat = new THREE.MeshStandardMaterial({
      color: '#536C80',
      roughness: 0.30,
      metalness: 0.62,
      envMapIntensity: 1.25,
    });
    const lampBrassMat = new THREE.MeshStandardMaterial({
      color: '#C9A86A',
      roughness: 0.24,
      metalness: 0.85,
      envMapIntensity: 1.45,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      color: '#FAF8F2',
      map: notebookTex,
      roughness: 0.92,
    });
    const skinCubeMat = new THREE.MeshStandardMaterial({
      color: '#FAF6F2',
      roughness: 0.84,
    });
    const sofaMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.sofa,
      bumpMap: fabricBumpTex,
      bumpScale: 0.024,
      roughness: 0.94,
      sheen: 0.68,
      sheenRoughness: 0.70,
      sheenColor: new THREE.Color('#D8EAE0'),
    });
    const sofaCushionMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.cushion,
      bumpMap: fabricBumpTex,
      bumpScale: 0.024,
      roughness: 0.95,
      sheen: 0.72,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color('#E2F0E8'),
    });
    const coffeeTableMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.coffeeTable,
      map: birchTex,
      bumpMap: woodBumpTex,
      bumpScale: 0.020,
      roughnessMap: woodRoughnessTex,
      roughness: 0.68,
      metalness: 0.0,
      clearcoat: 0.34,
      clearcoatRoughness: 0.26,
    });
    const plantLeafMatA = new THREE.MeshStandardMaterial({
      color: '#829E91',
      roughness: 0.84,
    });
    const plantLeafMatB = new THREE.MeshStandardMaterial({
      color: '#678276',
      roughness: 0.86,
    });
    const stemMat = new THREE.MeshStandardMaterial({
      color: '#8F755B',
      roughness: 0.92,
    });
    const mugMat = new THREE.MeshPhysicalMaterial({
      color: '#FAF8F2',
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
    });

    // 1. Block A 1F本館ベース床スラブ（Block B North/East スラブと完全排他分割・重複ゼロ）
    const mainW = mainMaxX - mainMinX;
    const mainD = mainMaxZ - mainMinZ;
    const mainCenterX = (mainMinX + mainMaxX) / 2;
    const mainCenterZ = (mainMinZ + mainMaxZ) / 2;

    const floorSlab = new THREE.Mesh(
      new THREE.BoxGeometry(mainW, 0.28, mainD),
      floorTopMat
    );
    floorSlab.position.set(mainCenterX, -0.14, mainCenterZ);
    floorSlab.receiveShadow = true;
    roomGroup.add(floorSlab);

    // 建築模型らしい2段クリーム砂プリンス台座＆スタジオフロア（L字3分割はAnnex生成直後に構築）
    const plinthMat = new THREE.MeshStandardMaterial({
      color: initPreset.isDarkSurface ? '#445A6F' : '#F1DFC2',
      bumpMap: plasterBumpTex,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.0,
    });
    const plinthLowerMat = new THREE.MeshPhysicalMaterial({
      color: initPreset.isDarkSurface ? '#263344' : '#4E3B2E',
      bumpMap: woodBumpTex,
      bumpScale: 0.018,
      roughness: 0.64,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: initPreset.isDarkSurface ? '#3E556B' : '#47627A',
      roughness: 0.40,
      metalness: 0.30,
    });

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: initPreset.isDarkSurface ? 0.62 : 0.42,
      depthWrite: false,
    });
    const contactShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(18.5, 14.5),
      contactShadowMat
    );
    contactShadowPlane.rotation.x = -Math.PI / 2;
    contactShadowPlane.position.set(0.55, -0.525, -0.2);
    contactShadowPlane.renderOrder = -2;
    roomGroup.add(contactShadowPlane);

    const studioFloorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCenterColor: { value: new THREE.Color(initPreset.isDarkSurface ? '#425870' : '#E2E7EC') },
        uEdgeColor: { value: new THREE.Color(initPreset.sceneBg) },
        uOpacity: { value: initPreset.isDarkSurface ? 0.42 : 0.55 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCenterColor;
        uniform vec3 uEdgeColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length((vUv - 0.5) * 2.0);
          float alpha = (1.0 - smoothstep(0.18, 0.96, d)) * uOpacity;
          vec3 col = mix(uCenterColor, uEdgeColor, smoothstep(0.15, 0.85, d));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const studioFloorDisc = new THREE.Mesh(new THREE.CircleGeometry(22, 48), studioFloorMat);
    studioFloorDisc.rotation.x = -Math.PI / 2;
    studioFloorDisc.position.set(0.55, -0.535, -0.2);
    studioFloorDisc.renderOrder = -3;
    roomGroup.add(studioFloorDisc);

    // 控えめな建築グリッド線（Block A 内側・+0.008m 浮かし）
    const gridPoints: number[] = [];
    const gStep = 0.95;
    for (let x = mainMinX + 0.35; x <= mainMaxX - 0.2; x += gStep) {
      gridPoints.push(x, 0.008, mainMinZ + 0.35, x, 0.008, mainMaxZ - 0.2);
    }
    for (let z = mainMinZ + 0.35; z <= mainMaxZ - 0.2; z += gStep) {
      gridPoints.push(mainMinX + 0.35, 0.008, z, mainMaxX - 0.2, 0.008, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: initPreset.gridColor,
      transparent: true,
      opacity: initPreset.gridOpacity,
    });
    roomGroup.add(new THREE.LineSegments(gridGeo, gridMat));

    // 大テーブルエリアマット（y=+0.005m浮かし＋polygonOffsetでZ-fightingゼロ）
    const studyRug = new THREE.Mesh(
      new THREE.BoxGeometry(table.width + 0.72, 0.008, table.depth + 1.05),
      studyRugMat
    );
    studyRug.position.set(table.centerX, 0.008, table.centerZ);
    studyRug.receiveShadow = true;
    roomGroup.add(studyRug);

    // 1Fラウンジ（フラット・elevation = 0、参考画像 media_1798528828669_c5ad5804.jpg 一致）
    const deckH = lounge.elevation;
    const loungeDeckW = lounge.width;
    const loungeDeckD = lounge.depth;

    // セージグリーンラウンジの織りラグ（+0.008m浮かし・polygonOffsetでZ-fightingゼロ）
    const loungeRug = new THREE.Mesh(
      new THREE.BoxGeometry(loungeDeckW + 0.12, 0.008, loungeDeckD + 0.12),
      loungeRugMat
    );
    loungeRug.position.set(lounge.centerX, 0.008, lounge.centerZ);
    loungeRug.receiveShadow = true;
    roomGroup.add(loungeRug);

    // 2. 1F L字外壁（左壁 -X に3枚大開口パノラマ窓、背面壁 -Z に本棚・時計・レース板）
    const wallH = 3.10;
    const wallThick = 0.18;

    const backWallMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: initPreset.wallColor,
        bumpMap: plasterBumpTex,
        bumpScale: 0.012,
        roughness: 0.92,
      })
    );
    const backTrimMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.wallTrim, roughness: 0.84 })
    );
    const backInnerMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableFrame, roughness: 0.82 })
    );

    const leftWallMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: initPreset.wallColor,
        bumpMap: plasterBumpTex,
        bumpScale: 0.012,
        roughness: 0.92,
      })
    );
    const leftTrimMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#47627A', roughness: 0.40, metalness: 0.30 })
    );

    // 左壁 (-X)：スレート青枠の3枚大開口パノラマ窓
    const leftWallX = mainMinX + wallThick / 2;
    const leftWallGroup = new THREE.Group();
    leftWallGroup.position.set(leftWallX, 0, mainCenterZ);
    roomGroup.add(leftWallGroup);

    // 窓ローカル座標系（windowWorldRoot）：rotation.y = +Math.PI/2 でローカル -Z が屋外 (-X)、+Z が室内 (+X)
    const winW = 5.60;
    const winH = 2.15;
    const winY = 1.62;
    const winCenterZ = 1.65;
    const winBottom = winY - winH / 2;
    const winTop = winY + winH / 2;
    const winLeftWorldZ = winCenterZ - winW / 2;
    const winRightWorldZ = winCenterZ + winW / 2;

    // 4枚排他パネル（左袖壁・右袖壁・窓下腰壁・窓上垂れ壁）
    const addLeftWallPanel = (lenZ: number, h: number, worldZ: number, cy: number) => {
      if (lenZ <= 0.01 || h <= 0.01) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(wallThick, h, lenZ), leftTrimMat);
      m.position.set(0, cy, worldZ - mainCenterZ);
      m.receiveShadow = true;
      m.castShadow = true;
      leftWallGroup.add(m);
    };
    addLeftWallPanel(winLeftWorldZ - mainMinZ, wallH, (mainMinZ + winLeftWorldZ) / 2, wallH / 2);
    addLeftWallPanel(mainMaxZ - winRightWorldZ, wallH, (winRightWorldZ + mainMaxZ) / 2, wallH / 2);
    addLeftWallPanel(winW, winBottom, winCenterZ, winBottom / 2);
    addLeftWallPanel(winW, wallH - winTop, winCenterZ, (winTop + wallH) / 2);

    // 縦マリオン2本（窓台天面 winBottom+0.052 〜 窓上枠の間に厳密配置し重複ゼロ）
    const mullionH = winH - 0.058;
    for (const mzOff of [-winW / 6, winW / 6]) {
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, mullionH, 0.055),
        leftTrimMat
      );
      mullion.position.set(0.01, winBottom + 0.056 + mullionH / 2, winCenterZ + mzOff - mainCenterZ);
      mullion.castShadow = true;
      leftWallGroup.add(mullion);
    }

    // 窓下の明るいバーチ材ウィンドウシル（winBottom上端に接地し共面Z-fightingゼロ）
    const winSillMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: initPreset.tableTop,
        map: birchTex,
        bumpMap: woodBumpTex,
        bumpScale: 0.012,
        roughness: 0.68,
      })
    );
    const wfBot = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.14, 0.052, winW + 0.02),
      winSillMat
    );
    wfBot.position.set(0.06, winBottom + 0.028, winCenterZ - mainCenterZ);
    wfBot.receiveShadow = true;
    leftWallGroup.add(wfBot);

    const leftCap = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.02, 0.05, mainD),
      leftTrimMat
    );
    leftCap.position.set(0, wallH + 0.025, 0);
    leftWallGroup.add(leftCap);

    // --- 窓座標ルート（ローカル Z = 0 が左窓面、+Z が室内側、-Z が屋外） ---
    const windowWorldRoot = new THREE.Group();
    windowWorldRoot.position.set(leftWallX, 0, winCenterZ);
    windowWorldRoot.rotation.y = Math.PI / 2;
    roomGroup.add(windowWorldRoot);
    const winX = 0;
    const backWallZ = 0;

    // ステンシルポータルマスク（3枚窓の開口のみ屋外3D風景を描画）
    const portalMaskMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 1,
      colorWrite: false,
      depthWrite: false,
      depthTest: true,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    const windowPortalMask = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), portalMaskMat);
    windowPortalMask.position.set(0, winY, -0.02);
    windowPortalMask.renderOrder = 10;
    windowWorldRoot.add(windowPortalMask);

    const getExteriorColors = (p: typeof initPreset) => {
      if (p.mode === 'night') {
        return {
          farMtn: '#1D2E4B',
          midMtn: '#142238',
          treeA: '#122230',
          treeB: '#18303D',
          trunk: '#2A2B36',
          cloud: '#32466B',
          cloudOp: 0.0,
          starOp: 0.92,
          moonOp: 1.0,
          sunOp: 0.0,
        };
      }
      if (p.mode === 'evening') {
        return {
          farMtn: '#34476C',
          midMtn: '#21304E',
          treeA: '#1B3438',
          treeB: '#264647',
          trunk: '#3A343A',
          cloud: '#6F6D8E',
          cloudOp: 0.16,
          starOp: 0.65,
          moonOp: 0.9,
          sunOp: 0.0,
        };
      }
      if (p.mode === 'sunset') {
        return {
          farMtn: '#9D627E',
          midMtn: '#68476E',
          treeA: '#314D4A',
          treeB: '#486B5D',
          trunk: '#4E3D3A',
          cloud: '#FFD8B4',
          cloudOp: 0.76,
          starOp: 0.0,
          moonOp: 0.0,
          sunOp: 0.95,
        };
      }
      if (p.mode === 'dawn') {
        return {
          farMtn: '#8CA3C9',
          midMtn: '#627DA6',
          treeA: '#3E6E64',
          treeB: '#558C7D',
          trunk: '#69574C',
          cloud: '#FFEDE6',
          cloudOp: 0.70,
          starOp: 0.0,
          moonOp: 0.0,
          sunOp: 0.78,
        };
      }
      return {
        farMtn: '#7FA5D1',
        midMtn: '#5B84B3',
        treeA: '#2F8260',
        treeB: '#4CA37B',
        trunk: '#755B46',
        cloud: '#FFFFFF',
        cloudOp: 0.78,
        starOp: 0.0,
        moonOp: 0.0,
        sunOp: p.mode === 'morning' ? 0.65 : 0.0,
      };
    };

    const initExt = getExteriorColors(initPreset);
    const exteriorGroup = new THREE.Group();
    const farSkyGroup = new THREE.Group();
    const farTerrainGroup = new THREE.Group();
    exteriorGroup.add(farSkyGroup);
    exteriorGroup.add(farTerrainGroup);
    windowWorldRoot.add(exteriorGroup);

    // 1) 空気感たっぷりの空シェーダー（3段グラデ＋地平線グロウ＋夜の淡い天の川）
    const getHorizonGlowHex = (p: typeof initPreset) => {
      if (p.mode === 'sunset') return '#FFAD70';
      if (p.mode === 'dawn') return '#FFCBB3';
      if (p.mode === 'evening') return '#6C739C';
      if (p.mode === 'night') return '#3C5482';
      return '#E8F4FF';
    };
    const extSkyMat = makeStencilMat(
      new THREE.ShaderMaterial({
        depthTest: true,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color(initPreset.skyTop) },
          uMid: { value: new THREE.Color(initPreset.skyMid) },
          uBottom: { value: new THREE.Color(initPreset.skyBottom) },
          uHorizonGlow: { value: new THREE.Color(getHorizonGlowHex(initPreset)) },
          uGlowPos: { value: new THREE.Vector2(0.48, 0.49) },
          uNightFactor: { value: initPreset.isDarkSurface ? 1.0 : 0.0 },
          uElevationShift: { value: 0.0 },
          uOpacity: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uBottom;
          uniform vec3 uHorizonGlow;
          uniform vec2 uGlowPos;
          uniform float uNightFactor;
          uniform float uElevationShift;
          uniform float uOpacity;
          varying vec2 vUv;

          float hash21(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
          }

          void main() {
            // カメラ仰角に応じた縦シフトで、俯瞰・目線どちらでも青空〜地平線を窓内に収める
            float sy = clamp(vUv.y + uElevationShift, 0.0, 1.0);
            vec3 col = sy > 0.50
              ? mix(uMid, uTop, smoothstep(0.50, 0.60, sy))
              : mix(uBottom, uMid, smoothstep(0.42, 0.50, sy));

            // 地平線付近の柔らかな大気グロウ
            vec2 gDist = (vec2(vUv.x, sy) - uGlowPos) * vec2(1.4, 8.5);
            float hGlow = exp(-dot(gDist, gDist) * 4.5);
            col = mix(col, uHorizonGlow, hGlow * mix(0.32, 0.28, uNightFactor));

            // 夜・深夜限定の淡く滑らかな斜めの天の川帯（ブロック状ノイズを完全除去）
            float band = exp(-pow((sy - (vUv.x * 0.12 + 0.47)) * 28.0, 2.0));
            float wisp = 0.65 + 0.35 * sin(vUv.x * 34.0 + sy * 42.0);
            col += vec3(0.44, 0.58, 0.88) * band * wisp * uNightFactor * 0.24;

            gl_FragColor = vec4(col, uOpacity);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const extSky = new THREE.Mesh(new THREE.PlaneGeometry(56, 32), extSkyMat);
    extSky.position.set(0, 1.45, backWallZ - 4.4);
    extSky.renderOrder = 11;
    exteriorGroup.add(extSky);

    // 2) 2層の瞬く星空 ＋ たまに流れる静かな流れ星（窓の視線高さ y = 1.1..3.0）
    const starCount = 130;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      starPositions[i * 3] = (Math.random() - 0.5) * 20;
      starPositions[i * 3 + 1] = 1.15 + Math.random() * 1.9;
      starPositions[i * 3 + 2] = backWallZ - 3.0 - Math.random() * 0.4;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = makeStencilMat(
      new THREE.PointsMaterial({
        color: '#FFF6D8',
        map: softParticleTex,
        size: 0.14,
        opacity: initExt.starOp,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const extStars = new THREE.Points(starGeo, starMat);
    extStars.renderOrder = 12;
    farSkyGroup.add(extStars);

    const microStarCount = 150;
    const microStarPos = new Float32Array(microStarCount * 3);
    for (let i = 0; i < microStarCount; i += 1) {
      microStarPos[i * 3] = (Math.random() - 0.5) * 22;
      microStarPos[i * 3 + 1] = 1.2 + Math.random() * 2.0;
      microStarPos[i * 3 + 2] = backWallZ - 3.35 - Math.random() * 0.3;
    }
    const microStarGeo = new THREE.BufferGeometry();
    microStarGeo.setAttribute('position', new THREE.BufferAttribute(microStarPos, 3));
    const microStarMat = makeStencilMat(
      new THREE.PointsMaterial({
        color: '#DCE9FF',
        map: softParticleTex,
        size: 0.08,
        opacity: initExt.starOp * 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const extMicroStars = new THREE.Points(microStarGeo, microStarMat);
    extMicroStars.renderOrder = 12;
    farSkyGroup.add(extMicroStars);

    // 静かな流れ星（約14秒に一度、晴れた夜空を斜めに横切る）
    const meteorPos = new Float32Array([0, 0, backWallZ - 3.8, -0.7, 0.35, backWallZ - 3.8]);
    const meteorGeo = new THREE.BufferGeometry();
    meteorGeo.setAttribute('position', new THREE.BufferAttribute(meteorPos, 3));
    const meteorMat = makeStencilMat(
      new THREE.LineBasicMaterial({
        color: '#FFF9E8',
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const extMeteor = new THREE.Line(meteorGeo, meteorMat);
    extMeteor.renderOrder = 12;
    extMeteor.visible = false;
    farSkyGroup.add(extMeteor);

    // 3) 本物の3D三日月＋2重ハロー（exteriorGroup直下に配置しカメラ視線レイで窓上部に正確配置）
    const moonMat = makeStencilMat(
      new THREE.MeshBasicMaterial({
        color: '#FFF4C8',
        opacity: initExt.moonOp,
        depthTest: true,
        depthWrite: false,
      })
    );
    const moonHaloMat = makeStencilMat(
      new THREE.MeshBasicMaterial({
        color: '#FFE9A8',
        map: glowPoolTex,
        opacity: initExt.moonOp * 0.42,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const moonOuterHaloMat = makeStencilMat(
      new THREE.MeshBasicMaterial({
        color: '#B8D4FF',
        map: glowPoolTex,
        opacity: initExt.moonOp * 0.20,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const moonGroup = new THREE.Group();
    moonGroup.position.set(winX + winW * 0.33, winY + 0.39, backWallZ - 3.55);
    const moonMesh = buildCrescentMoon3D(0.16, moonMat);
    moonMesh.renderOrder = 12;
    moonGroup.add(moonMesh);
    const moonHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), moonHaloMat);
    moonHalo.position.z = -0.05;
    moonHalo.renderOrder = 12;
    moonGroup.add(moonHalo);
    const moonOuterHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.50, 1.50), moonOuterHaloMat);
    moonOuterHalo.position.z = -0.08;
    moonOuterHalo.renderOrder = 12;
    moonGroup.add(moonOuterHalo);
    exteriorGroup.add(moonGroup);

    // 4) 太陽ディスク＋ハロー（朝・夕方：exteriorGroup直下）
    const sunMat = makeStencilMat(
      new THREE.MeshBasicMaterial({
        color: '#FFF6D6',
        opacity: initExt.sunOp,
        depthTest: true,
        depthWrite: false,
      })
    );
    const sunHaloMat = makeStencilMat(
      new THREE.MeshBasicMaterial({
        color: '#FFD08A',
        map: glowPoolTex,
        opacity: initExt.sunOp * 0.50,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const sunGroup = new THREE.Group();
    sunGroup.position.set(winX - winW * 0.32, winY + 0.34, backWallZ - 3.55);
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), sunMat);
    sunDisc.renderOrder = 12;
    sunGroup.add(sunDisc);
    const sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), sunHaloMat);
    sunHalo.position.z = -0.05;
    sunHalo.renderOrder = 12;
    sunGroup.add(sunHalo);
    exteriorGroup.add(sunGroup);

    // 5) 上下に陰影を持つ立体ボリューム雲（2層6クラスター）
    const getCloudColors = (p: typeof initPreset) => {
      if (p.mode === 'night') return { top: '#5D7399', bottom: '#23324D' };
      if (p.mode === 'evening') return { top: '#9E8DA8', bottom: '#3A4366' };
      if (p.mode === 'sunset') return { top: '#FFF0D8', bottom: '#C98A82' };
      if (p.mode === 'dawn') return { top: '#FFF5F0', bottom: '#C5B0CC' };
      return { top: '#FFFFFF', bottom: '#B8CDE6' };
    };
    const initCloudCols = getCloudColors(initPreset);
    const cloudMat = makeStencilMat(
      new THREE.ShaderMaterial({
        depthTest: true,
        depthWrite: false,
        uniforms: {
          uTopColor: { value: new THREE.Color(initCloudCols.top) },
          uBottomColor: { value: new THREE.Color(initCloudCols.bottom) },
          uOpacity: { value: initExt.cloudOp },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalY;
          void main() {
            vNormalY = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTopColor;
          uniform vec3 uBottomColor;
          uniform float uOpacity;
          varying vec3 vNormalY;
          void main() {
            float t = smoothstep(-0.65, 0.75, vNormalY.y);
            vec3 col = mix(uBottomColor, uTopColor, t);
            gl_FragColor = vec4(col, uOpacity);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const cloudClusters: Array<{ group: THREE.Group; baseX: number; speed: number }> = [];
    const sharedCloudGeo = new THREE.SphereGeometry(1, isLite ? 8 : 10, isLite ? 6 : 8);
    const cloudSpecs = [
      { x: -6.8, y: 1.88, z: -2.35, s: 0.90, spd: 0.22 },
      { x: -3.4, y: 1.72, z: -2.75, s: 0.78, spd: 0.14 },
      { x: -0.4, y: 1.96, z: -2.30, s: 0.98, spd: 0.26 },
      { x: 3.2, y: 1.76, z: -2.70, s: 0.82, spd: 0.16 },
      { x: 6.4, y: 1.84, z: -2.35, s: 0.76, spd: 0.20 },
      { x: -5.2, y: 1.68, z: -2.75, s: 0.70, spd: 0.12 },
    ];
    cloudSpecs.forEach((cs) => {
      const cg = new THREE.Group();
      for (const [ox, oy, rx, ry] of [
        [0, 0, 0.78, 0.25],
        [-0.44, -0.06, 0.46, 0.19],
        [0.46, -0.05, 0.50, 0.20],
        [0.12, 0.15, 0.40, 0.17],
        [-0.18, 0.12, 0.34, 0.15],
      ]) {
        const puff = new THREE.Mesh(sharedCloudGeo, cloudMat);
        puff.scale.set(rx * cs.s, ry * cs.s, 0.24 * cs.s);
        puff.position.set(ox * cs.s, oy * cs.s, 0);
        puff.renderOrder = 13;
        cg.add(puff);
      }
      cg.position.set(cs.x, cs.y, backWallZ + cs.z);
      farSkyGroup.add(cg);
      cloudClusters.push({ group: cg, baseX: cs.x, speed: cs.spd });
    });

    // 6) 大気遠近シェーダー付き3層立体山並み（谷霧＋斜面トーン＋稜線リム）
    const createMountainShaderMat = (
      baseHex: string,
      rimHex: string,
      mistHex: string,
      minY: number,
      maxY: number,
      opacity = 1.0
    ) =>
      makeStencilMat(
        new THREE.ShaderMaterial({
          depthTest: true,
          depthWrite: true,
          uniforms: {
            uBaseColor: { value: new THREE.Color(baseHex) },
            uRimColor: { value: new THREE.Color(rimHex) },
            uMistColor: { value: new THREE.Color(mistHex) },
            uMinY: { value: minY },
            uMaxY: { value: maxY },
            uOpacity: { value: opacity },
          },
          vertexShader: /* glsl */ `
            varying vec3 vLocalPos;
            void main() {
              vLocalPos = position;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uBaseColor;
            uniform vec3 uRimColor;
            uniform vec3 uMistColor;
            uniform float uMinY;
            uniform float uMaxY;
            uniform float uOpacity;
            varying vec3 vLocalPos;
            void main() {
              float hT = clamp((vLocalPos.y - uMinY) / max(0.01, uMaxY - uMinY), 0.0, 1.0);
              float facet = 0.055 * sin(vLocalPos.x * 1.9 + vLocalPos.y * 2.4);
              vec3 col = mix(uMistColor, uBaseColor, smoothstep(0.0, 0.72, hT));
              col += facet;
              float rim = smoothstep(0.76, 1.0, hT);
              col = mix(col, uRimColor, rim * 0.62);
              gl_FragColor = vec4(col, uOpacity);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `,
        })
      );

    const getMountainPalette = (p: typeof initPreset) => {
      if (p.mode === 'night') {
        return {
          ultraBase: '#203352', ultraRim: '#4A6896', ultraMist: '#2E466E',
          farBase: '#182A45', farRim: '#3B5882', farMist: '#243A5E',
          midBase: '#111E33', midRim: '#2B4266', midMist: '#192942',
          water: '#162742', glint: '#A8C6F2',
          townBody: '#162338', townRoof: '#101B2C', townWin: '#FFE09E',
          townBridge: '#1E2D45', townTower: '#233552', trainBody: '#0D1726', trainWin: '#FFF2C6',
        };
      }
      if (p.mode === 'evening') {
        return {
          ultraBase: '#3E5278', ultraRim: '#8C7E9E', ultraMist: '#5D658C',
          farBase: '#2C3E61', farRim: '#6B6E94', farMist: '#414F75',
          midBase: '#1D2B47', midRim: '#4B5B7D', midMist: '#2C3C5E',
          water: '#243554', glint: '#FFD39E',
          townBody: '#24334F', townRoof: '#1B273E', townWin: '#FFD994',
          townBridge: '#2D3E5E', townTower: '#34476B', trainBody: '#152036', trainWin: '#FFF0C2',
        };
      }
      if (p.mode === 'sunset') {
        return {
          ultraBase: '#B0708D', ultraRim: '#FFC48E', ultraMist: '#E8A092',
          farBase: '#85557D', farRim: '#F2A37E', farMist: '#C28088',
          midBase: '#563D63', midRim: '#C48184', midMist: '#8A607A',
          water: '#785478', glint: '#FFD99E',
          townBody: '#4D3B58', townRoof: '#382B42', townWin: '#FFE099',
          townBridge: '#463752', townTower: '#5C486A', trainBody: '#2A2136', trainWin: '#FFF0BF',
        };
      }
      if (p.mode === 'dawn') {
        return {
          ultraBase: '#94A9CE', ultraRim: '#FFDCC8', ultraMist: '#D8DFEB',
          farBase: '#728CB5', farRim: '#EBC8C2', farMist: '#B0C0D9',
          midBase: '#526D96', midRim: '#B4BBD4', midMist: '#8296B8',
          water: '#92ACD0', glint: '#FFEDE0',
          townBody: '#7184A3', townRoof: '#576887', townWin: '#FFE6AD',
          townBridge: '#637594', townTower: '#7286A3', trainBody: '#41506B', trainWin: '#FFF3CC',
        };
      }
      return {
        ultraBase: '#95B9DE', ultraRim: '#EBF5FF', ultraMist: '#D6E8FF',
        farBase: '#6C9AD0', farRim: '#D0E7FF', farMist: '#B0D0EE',
        midBase: '#4B7BB0', midRim: '#A1C7E8', midMist: '#81ABD4',
        water: '#66A3DB', glint: '#FFFFFF',
        townBody: '#C2D1E3', townRoof: '#7F97B5', townWin: '#90B1D4',
        townBridge: '#A9BACF', townTower: '#90A8C4', trainBody: '#3F5A7A', trainWin: '#E8F2FC',
      };
    };

    const initMtn = getMountainPalette(initPreset);
    const ultraFarMtnMat = createMountainShaderMat(initMtn.ultraBase, initMtn.ultraRim, initMtn.ultraMist, -0.45, 1.05, 0.86);
    const ultraFarMountain = buildMountainRidge(64, 0.26, 0.64, 2.9, ultraFarMtnMat);
    ultraFarMountain.position.set(0, 1.38, backWallZ - 2.55);
    ultraFarMountain.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 13;
    });
    farTerrainGroup.add(ultraFarMountain);

    const farMtnMat = createMountainShaderMat(initMtn.farBase, initMtn.farRim, initMtn.farMist, -0.55, 0.62, 1.0);
    const farMountain = buildMountainRidge(52, 0.02, 0.48, 1.4, farMtnMat);
    farMountain.position.set(0, 1.32, backWallZ - 2.15);
    farMountain.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 14;
    });
    farTerrainGroup.add(farMountain);

    const midMtnMat = createMountainShaderMat(initMtn.midBase, initMtn.midRim, initMtn.midMist, -0.75, 0.22, 1.0);
    const midMountain = buildMountainRidge(44, -0.22, 0.36, 4.1, midMtnMat);
    midMountain.position.set(0, 1.24, backWallZ - 1.70);
    midMountain.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 15;
    });
    farTerrainGroup.add(midMountain);

    // 7) 谷間をきらめく遠景の川・湖面
    const waterMat = makeStencilMat(
      new THREE.ShaderMaterial({
        depthTest: true,
        depthWrite: false,
        uniforms: {
          uWaterColor: { value: new THREE.Color(initMtn.water) },
          uGlintColor: { value: new THREE.Color(initMtn.glint) },
          uTime: { value: 0 },
          uOpacity: { value: 0.92 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uWaterColor;
          uniform vec3 uGlintColor;
          uniform float uTime;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float ripple = sin(vUv.x * 58.0 + uTime * 1.4) * sin(vUv.y * 32.0 - uTime * 0.9);
            float glint = smoothstep(0.62, 0.95, ripple) * smoothstep(0.05, 0.5, vUv.y) * smoothstep(0.95, 0.5, vUv.y);
            vec3 col = mix(uWaterColor, uGlintColor, glint * 0.65);
            gl_FragColor = vec4(col, uOpacity);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const extWater = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.42), waterMat);
    extWater.position.set(0, 0.94, backWallZ - 1.55);
    extWater.renderOrder = 15;
    exteriorGroup.add(extWater);

    // 8) 3D 街並み・高架鉄道（走る3両ミニ電車）・遠方ランドマークタワー
    const townBodyMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.townBody, opacity: 1, depthTest: true, depthWrite: true }));
    const townRoofMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.townRoof, opacity: 1, depthTest: true, depthWrite: true }));
    const townWinMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.townWin, opacity: initPreset.isDarkSurface ? 0.92 : initPreset.mode === 'sunset' ? 0.62 : 0.38, depthTest: true, depthWrite: false }));
    const townBridgeMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.townBridge, opacity: 1, depthTest: true, depthWrite: true }));
    const townTowerMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.townTower, opacity: 1, depthTest: true, depthWrite: true }));
    const townBeaconMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: '#FF6B6B', opacity: initPreset.isDarkSurface ? 0.95 : 0.25, depthTest: true, depthWrite: false }));
    const trainBodyMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.trainBody, opacity: 1, depthTest: true, depthWrite: true }));
    const trainWinMat = makeStencilMat(new THREE.MeshBasicMaterial({ color: initMtn.trainWin, opacity: initPreset.isDarkSurface ? 0.96 : initPreset.mode === 'sunset' ? 0.78 : 0.55, depthTest: true, depthWrite: false }));

    const townscape = buildDistantTownscape(
      townBodyMat,
      townRoofMat,
      townWinMat,
      townBridgeMat,
      townTowerMat,
      townBeaconMat,
      trainBodyMat,
      trainWinMat
    );
    townscape.group.position.set(0, 1.54, backWallZ - 1.35);
    townscape.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 15;
    });
    townscape.trainGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 16;
    });
    townscape.beaconMesh.renderOrder = 16;
    exteriorGroup.add(townscape.group);

    // 9) 近景の建築模型ツリー群（風で静かに揺れる・街とタワーを避けて両脇をフレーミング）
    const extTrunkMat = makeStencilMat(
      new THREE.MeshBasicMaterial({ color: initExt.trunk, opacity: 1, depthTest: true, depthWrite: true })
    );
    const extLeafMatA = makeStencilMat(
      new THREE.MeshBasicMaterial({ color: initExt.treeA, opacity: 1, depthTest: true, depthWrite: true })
    );
    const extLeafMatB = makeStencilMat(
      new THREE.MeshBasicMaterial({ color: initExt.treeB, opacity: 1, depthTest: true, depthWrite: true })
    );
    const extTrees: THREE.Group[] = [];
    const sharedTreeCanopyGeo = new THREE.SphereGeometry(1, isLite ? 8 : 10, isLite ? 6 : 8);
    const sharedTreeTrunkGeo = new THREE.CylinderGeometry(0.06, 0.088, 1.05, 8);
    const treePlacements = [
      { x: -6.8, z: -0.95, s: 0.88 },
      { x: -4.9, z: -0.90, s: 0.94 },
      { x: -0.2, z: -0.95, s: 0.72 },
      { x: 1.4, z: -1.05, s: 0.88 },
      { x: 3.1, z: -0.92, s: 0.98 },
      { x: 5.2, z: -1.02, s: 0.86 },
    ];
    treePlacements.forEach((tp) => {
      const tree = buildArchitecturalTree(
        tp.s,
        extTrunkMat,
        extLeafMatA,
        extLeafMatB,
        sharedTreeCanopyGeo,
        sharedTreeTrunkGeo
      );
      tree.position.set(tp.x, -0.22, backWallZ + tp.z);
      tree.traverse((o) => {
        if (o instanceof THREE.Mesh) o.renderOrder = 16;
      });
      exteriorGroup.add(tree);
      extTrees.push(tree);
    });

    // 9) 天気連動：雨粒（LineSegments）＆雪（Points）— 窓の視線高さ y = 0.5..3.4
    const rainCount = 220;
    const rainPositions = new Float32Array(rainCount * 6);
    const rainSeeds = new Float32Array(rainCount);
    const rainLen = 0.34;
    const rainSlant = 0.08;
    for (let i = 0; i < rainCount; i += 1) {
      const rx = (Math.random() - 0.5) * 16;
      const ry = 0.4 + Math.random() * 3.0;
      const rz = backWallZ - 0.65 - Math.random() * 1.9;
      rainSeeds[i] = 0.8 + Math.random() * 0.55;
      rainPositions[i * 6 + 0] = rx;
      rainPositions[i * 6 + 1] = ry;
      rainPositions[i * 6 + 2] = rz;
      rainPositions[i * 6 + 3] = rx - rainSlant;
      rainPositions[i * 6 + 4] = ry - rainLen;
      rainPositions[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = makeStencilMat(
      new THREE.LineBasicMaterial({
        color: '#DCEBFF',
        opacity: 0,
        depthTest: true,
        depthWrite: false,
      })
    );
    const extRain = new THREE.LineSegments(rainGeo, rainMat);
    extRain.visible = false;
    extRain.renderOrder = 16;
    exteriorGroup.add(extRain);

    const snowCount = 110;
    const snowPositions = new Float32Array(snowCount * 3);
    const snowSeeds = new Float32Array(snowCount);
    for (let i = 0; i < snowCount; i += 1) {
      snowPositions[i * 3 + 0] = (Math.random() - 0.5) * 16;
      snowPositions[i * 3 + 1] = 0.4 + Math.random() * 3.0;
      snowPositions[i * 3 + 2] = backWallZ - 0.65 - Math.random() * 2.0;
      snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = makeStencilMat(
      new THREE.PointsMaterial({
        color: '#F1F6FC',
        map: softParticleTex,
        size: 0.14,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
      })
    );
    const extSnow = new THREE.Points(snowGeo, snowMat);
    extSnow.visible = false;
    extSnow.renderOrder = 16;
    exteriorGroup.add(extSnow);

    // 極薄ガラス反射パネル（ステンシル描画のあと renderOrder = 17・backWallFadeMats から除外して白化を防止）
    const winGlassSheenMat = new THREE.MeshBasicMaterial({
      color: '#DCEBFA',
      transparent: true,
      opacity: 0.05,
      depthWrite: false,
    });
    const winGlassSheen = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), winGlassSheenMat);
    winGlassSheen.position.set(0, winY, 0.04);
    winGlassSheen.renderOrder = 17;
    windowWorldRoot.add(winGlassSheen);

    // パノラマ3枚窓から室内へ差し込む3本のボリューメトリック光シャフト＋床面ライトプール
    const sunbeamMat = new THREE.MeshBasicMaterial({
      color: initPreset.sunbeamColor,
      map: sunbeamTex,
      transparent: true,
      opacity: initPreset.sunbeamOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const sunbeamCrossMat = new THREE.MeshBasicMaterial({
      color: initPreset.sunbeamColor,
      map: sunbeamTex,
      transparent: true,
      opacity: initPreset.sunbeamOpacity * 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const sunFloorPoolMat = new THREE.MeshBasicMaterial({
      color: initPreset.sunbeamColor,
      map: glowPoolTex,
      transparent: true,
      opacity: initPreset.sunbeamOpacity * 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const sunbeamGroup = new THREE.Group();
    const sunFloorPoolGroup = new THREE.Group();
    const paneOffsets = [-winW / 3, 0, winW / 3];
    const shaftWidth = winW * 0.285;
    const baseShaftLen = 4.25;
    const sunShaftAnchors: THREE.Group[] = [];
    const sunFloorPools: THREE.Mesh[] = [];
    const sharedShaftGeo = new THREE.PlaneGeometry(shaftWidth, baseShaftLen);
    const sharedPoolPlaneGeo = new THREE.PlaneGeometry(shaftWidth * 1.18, 2.35);

    for (let i = 0; i < paneOffsets.length; i += 1) {
      const paneX = paneOffsets[i];
      // 上端を窓開口（winY + winH*0.36）に厳密固定するピボット構造
      const anchor = new THREE.Group();
      anchor.position.set(paneX, winY + winH * 0.34, wallThick / 2 + 0.04);

      const mainShaft = new THREE.Mesh(sharedShaftGeo, sunbeamMat);
      mainShaft.position.set(0, -baseShaftLen * 0.5, 0);
      mainShaft.renderOrder = 20;
      anchor.add(mainShaft);

      // 斜め方向から見ても立体感を保つ薄い交差リボン
      const crossShaft = new THREE.Mesh(sharedShaftGeo, sunbeamCrossMat);
      crossShaft.position.set(0, -baseShaftLen * 0.5, 0);
      crossShaft.rotation.y = Math.PI * 0.20;
      crossShaft.renderOrder = 20;
      anchor.add(crossShaft);

      sunbeamGroup.add(anchor);
      sunShaftAnchors.push(anchor);

      // 1F床（y = 0.016）に落ちる柔らかな窓枠光溜まり
      const floorPool = new THREE.Mesh(sharedPoolPlaneGeo, sunFloorPoolMat);
      floorPool.rotation.x = -Math.PI / 2;
      floorPool.rotation.z = -0.10;
      floorPool.position.set(paneX + 0.22, 0.016, 2.15);
      floorPool.renderOrder = 19;
      sunFloorPoolGroup.add(floorPool);
      sunFloorPools.push(floorPool);
    }

    let sunBeamAngleBlend = initLowSun ? 1 : 0;
    const applySunbeamGeometry = (lowSunBlend: number) => {
      // high sun (day/morning): steeper shorter shafts; low sun (dawn/sunset): long dramatic golden shafts
      const rotX = -THREE.MathUtils.lerp(0.96, 1.18, lowSunBlend);
      const rotZ = THREE.MathUtils.lerp(0.08, 0.14, lowSunBlend);
      const lenScale = THREE.MathUtils.lerp(0.95, 1.24, lowSunBlend);
      const poolZ = THREE.MathUtils.lerp(2.05, 2.95, lowSunBlend);
      const poolScaleY = THREE.MathUtils.lerp(0.92, 1.38, lowSunBlend);
      const poolXShift = THREE.MathUtils.lerp(0.18, 0.34, lowSunBlend);
      for (let i = 0; i < sunShaftAnchors.length; i += 1) {
        const anchor = sunShaftAnchors[i];
        anchor.rotation.set(rotX, 0, rotZ);
        anchor.scale.set(1, lenScale, 1);
        const pool = sunFloorPools[i];
        pool.position.x = paneOffsets[i] + poolXShift;
        pool.position.z = poolZ;
        pool.scale.set(1, poolScaleY, 1);
      }
    };
    applySunbeamGeometry(sunBeamAngleBlend);
    windowWorldRoot.add(sunbeamGroup);
    windowWorldRoot.add(sunFloorPoolGroup);

    // 背面壁（z = mainMinZ + wallThick / 2, x ∈ [mainMinX + wallThick, -1.10]・左壁と角重複ゼロ）
    const backWallXStart = mainMinX + wallThick;
    const backWallXEnd = -1.10;
    const backWallW = backWallXEnd - backWallXStart;
    const backWallGroup = new THREE.Group();
    backWallGroup.position.set(0, 0, mainMinZ + wallThick / 2);
    roomGroup.add(backWallGroup);

    const backWallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(backWallW, wallH, wallThick),
      backWallMat
    );
    backWallMesh.position.set(backWallXStart + backWallW / 2, wallH / 2, 0);
    backWallMesh.receiveShadow = true;
    backWallMesh.castShadow = true;
    backWallGroup.add(backWallMesh);

    const backCap = new THREE.Mesh(
      new THREE.BoxGeometry(backWallW, 0.05, wallThick + 0.02),
      backTrimMat
    );
    backCap.position.set(backWallXStart + backWallW / 2, wallH + 0.025, 0);
    backWallGroup.add(backCap);

    // 背面壁左：背の高い木製本棚（1.5倍スケール・側板内側に棚板を厳密インセット）
    const shelfW = 2.10;
    const shelfH = 2.48;
    const shelfSideT = 0.055;
    const shelfCenterX = -5.65;
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(shelfCenterX, 0, wallThick / 2 + 0.18);
    backWallGroup.add(shelfGroup);

    const shelfWoodMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: initPreset.tableTop,
        map: birchTex,
        bumpMap: woodBumpTex,
        bumpScale: 0.014,
        roughness: 0.78,
      })
    );
    const shelfBack = new THREE.Mesh(new THREE.BoxGeometry(shelfW - shelfSideT * 2, shelfH, 0.04), backInnerMat);
    shelfBack.position.set(0, shelfH / 2, -0.13);
    shelfGroup.add(shelfBack);
    for (const sx of [-shelfW / 2 + shelfSideT / 2, shelfW / 2 - shelfSideT / 2]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(shelfSideT, shelfH, 0.30), shelfWoodMat);
      side.position.set(sx, shelfH / 2, 0);
      side.castShadow = true;
      side.receiveShadow = true;
      shelfGroup.add(side);
    }
    const innerShelfW = shelfW - shelfSideT * 2 - 0.004;
    // 下部キャビネット扉パネル（前面から少し浮かせてZ-fighting防止）
    const cabBody = new THREE.Mesh(new THREE.BoxGeometry(innerShelfW, 0.42, 0.27), shelfWoodMat);
    cabBody.position.set(0, 0.21, 0.005);
    shelfGroup.add(cabBody);

    const shelfBookColors = ['#627586', '#8FA893', '#C48F65', '#DCE8EF', '#9BB2C2', '#B87B6C', '#E8DFCE'];
    const shelfBookRecords: Array<{ x: number; y: number; bw: number; bh: number; color: string; tilt?: number }> = [];
    for (let row = 0; row < 4; row += 1) {
      const py = 0.46 + row * 0.40;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(innerShelfW, 0.036, 0.28), shelfWoodMat);
      plank.position.set(0, py, 0);
      plank.castShadow = true;
      shelfGroup.add(plank);

      if (row < 3) {
        let bx = -innerShelfW / 2 + 0.12;
        let bIdx = row * 7;
        while (bx < innerShelfW / 2 - 0.14) {
          if (bIdx % 5 === 4) bx += 0.10;
          const bw = 0.056 + ((bIdx * 3) % 3) * 0.012;
          const bh = 0.20 + ((bIdx * 5) % 4) * 0.028;
          const tilt = bIdx % 7 === 3 ? 0.12 : bIdx % 9 === 5 ? -0.09 : 0;
          shelfBookRecords.push({
            x: bx,
            y: py + 0.018 + bh / 2,
            bw,
            bh,
            color: shelfBookColors[bIdx % shelfBookColors.length],
            tilt,
          });
          bx += bw + 0.016;
          bIdx += 1;
        }
      }
    }
    const topPlank = new THREE.Mesh(new THREE.BoxGeometry(shelfW, 0.04, 0.30), shelfWoodMat);
    topPlank.position.set(0, shelfH + 0.02, 0);
    topPlank.castShadow = true;
    shelfGroup.add(topPlank);

    if (shelfBookRecords.length > 0) {
      const shelfBooksMat = registerFadeMat(
        backWallFadeMats,
        new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.84 })
      );
      const shelfBooksInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        shelfBooksMat,
        shelfBookRecords.length
      );
      const sDummy = new THREE.Object3D();
      const sColor = new THREE.Color();
      shelfBookRecords.forEach((rec, i) => {
        sDummy.position.set(rec.x, rec.y, 0.015);
        sDummy.rotation.set(0, 0, rec.tilt || 0);
        sDummy.scale.set(rec.bw, rec.bh, 0.18);
        sDummy.updateMatrix();
        shelfBooksInst.setMatrixAt(i, sDummy.matrix);
        shelfBooksInst.setColorAt(i, sColor.set(rec.color));
      });
      shelfBooksInst.instanceMatrix.needsUpdate = true;
      if (shelfBooksInst.instanceColor) shelfBooksInst.instanceColor.needsUpdate = true;
      shelfBooksInst.castShadow = false;
      shelfBooksInst.receiveShadow = false;
      shelfGroup.add(shelfBooksInst);
    }

    let shelfWashLight: THREE.PointLight | null = null;
    if (!isLite) {
      shelfWashLight = new THREE.PointLight('#FFD9A6', initPreset.shelfWashBoost, 4.2, 2);
      shelfWashLight.position.set(shelfCenterX, 1.85, mainMinZ + wallThick + 0.65);
      shelfWashLight.castShadow = false;
      roomGroup.add(shelfWashLight);
    }

    // 背面壁：実時刻壁掛け時計（本棚上・参考画像どおりの位置）
    const clockGroup = new THREE.Group();
    clockGroup.position.set(-5.65, 2.76, wallThick / 2 + 0.036);
    backWallGroup.add(clockGroup);

    const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.048, 16), shelfWoodMat);
    clockRim.rotation.x = Math.PI / 2;
    clockGroup.add(clockRim);
    const clockFaceMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FAF8F2',
        map: clockFaceTex,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.20, 20),
      clockFaceMat
    );
    clockFace.position.z = 0.028;
    clockGroup.add(clockFace);
    const clockHandMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#627586', roughness: 0.72 })
    );
    const hourHandPivot = new THREE.Group();
    hourHandPivot.position.z = 0.038;
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.105, 0.01), clockHandMat);
    hourHand.position.y = 0.048;
    hourHandPivot.add(hourHand);
    clockGroup.add(hourHandPivot);
    const minHandPivot = new THREE.Group();
    minHandPivot.position.z = 0.048;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.145, 0.01), clockHandMat);
    minHand.position.y = 0.068;
    minHandPivot.add(minHand);
    clockGroup.add(minHandPivot);

    // 背面壁右：クリック可能なクラスレース状況ボード（裏板＋前面PlaneでZ-fightingゼロ）
    const wbGroup = new THREE.Group();
    wbGroup.position.set(-3.35, 1.72, wallThick / 2 + 0.034);
    backWallGroup.add(wbGroup);
    const wbFrame = new THREE.Mesh(
      createSoftBoxGeometry(1.56, 0.96, 0.052, 0.014),
      shelfWoodMat
    );
    wbFrame.castShadow = true;
    wbGroup.add(wbFrame);
    const wbFaceMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: raceBoardTex,
        roughness: 0.76,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const wbFace = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.84), wbFaceMat);
    wbFace.position.z = 0.034;
    wbGroup.add(wbFace);

    // 3Dホワイトボード・マーカートレイ（赤・青・緑のミニマーカー＋黒板消し）
    const markerTray = new THREE.Mesh(
      createSoftBoxGeometry(0.92, 0.032, 0.088, 0.006),
      shelfWoodMat
    );
    markerTray.position.set(0, -0.495, 0.056);
    markerTray.castShadow = true;
    markerTray.receiveShadow = true;
    wbGroup.add(markerTray);

    const markerSpecs: Array<{ x: number; color: string; rotZ: number }> = [
      { x: -0.26, color: '#E04F5F', rotZ: Math.PI / 2 - 0.04 },
      { x: -0.10, color: '#2F80ED', rotZ: Math.PI / 2 + 0.05 },
      { x: 0.06, color: '#27AE60', rotZ: Math.PI / 2 - 0.03 },
    ];
    const markerBodyGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.115, 8);
    const markerCapGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.032, 8);
    const markerWhiteMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.42 })
    );
    for (const ms of markerSpecs) {
      const mGrp = new THREE.Group();
      mGrp.position.set(ms.x, -0.468, 0.066);
      mGrp.rotation.set(0.08, 0, ms.rotZ);
      const body = new THREE.Mesh(markerBodyGeo, markerWhiteMat);
      mGrp.add(body);
      const capMat = registerFadeMat(
        backWallFadeMats,
        new THREE.MeshStandardMaterial({ color: ms.color, roughness: 0.36 })
      );
      const cap = new THREE.Mesh(markerCapGeo, capMat);
      cap.position.y = 0.045;
      mGrp.add(cap);
      wbGroup.add(mGrp);
    }
    const eraserFeltMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.92 })
    );
    const eraserGripMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#47627A', roughness: 0.65 })
    );
    const eraser = new THREE.Group();
    eraser.position.set(0.28, -0.462, 0.066);
    eraser.rotation.y = -0.06;
    const eFelt = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.022, 0.052), eraserFeltMat);
    eraser.add(eFelt);
    const eGrip = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.018, 0.052), eraserGripMat);
    eGrip.position.y = 0.020;
    eraser.add(eGrip);
    wbGroup.add(eraser);

    // 3. 1F大机（スッキリ開放的な北欧バーチ共有テーブル・中央仕切り/天井梁なし）
    const tableGroup = new THREE.Group();
    tableGroup.position.set(table.centerX, 0, table.centerZ);
    roomGroup.add(tableGroup);

    const tabletopThickness = 0.068;
    const tabletopSurfaceY = table.topY + tabletopThickness / 2;

    const mainTop = new THREE.Mesh(
      createSoftBoxGeometry(table.width, tabletopThickness, table.depth, 0.020),
      tableTopMat
    );
    mainTop.position.set(0, table.topY, 0);
    mainTop.castShadow = true;
    mainTop.receiveShadow = true;
    tableGroup.add(mainTop);

    const legH = table.topY - tabletopThickness / 2;
    const legGeo = new THREE.CylinderGeometry(0.036, 0.026, legH, 8);
    const lxOff = table.width / 2 - 0.22;
    const lzOff = table.depth / 2 - 0.18;
    for (const [lx, lz] of [
      [-lxOff, -lzOff],
      [lxOff, -lzOff],
      [-lxOff, lzOff],
      [lxOff, lzOff],
    ]) {
      const leg = new THREE.Mesh(legGeo, tableTopMat);
      leg.position.set(lx, legH / 2, lz);
      leg.castShadow = true;
      tableGroup.add(leg);
    }

    // 大机の下に柔らかな接地AO
    const tableAo = new THREE.Mesh(
      new THREE.PlaneGeometry(table.width + 0.55, table.depth + 0.55),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    tableAo.rotation.x = -Math.PI / 2;
    tableAo.position.set(0, 0.015, 0);
    tableGroup.add(tableAo);

    // 夜間ソフトテーブル照明（天井梁や吊り下げコードなし）
    const pendantShadeMats: THREE.MeshStandardMaterial[] = [];
    const pendantBulbMats: THREE.MeshStandardMaterial[] = [];
    const pendantLights: THREE.PointLight[] = [];
    const centerTableLight = new THREE.PointLight('#FFD7A0', initPreset.pendantGlow * 1.15, 7.2, 1.8);
    centerTableLight.position.set(table.centerX, 2.05, table.centerZ);
    centerTableLight.castShadow = false;
    pendantLights.push(centerTableLight);
    roomGroup.add(centerTableLight);

    // 4 & 5. 1F手前中央オープン・セージグリーン・ラウンジ（参考画像一致・フラット床・2脚直交ソファ）
    const loungeGroup = new THREE.Group();
    loungeGroup.position.set(lounge.centerX, 0, lounge.centerZ);
    roomGroup.add(loungeGroup);

    // 奥ソファ（+Z向き・x ∈ [-0.88, +1.28], z ∈ [-0.98, -0.34]）
    const backWingBase = new THREE.Mesh(createSoftBoxGeometry(2.16, 0.25, 0.64, 0.024), sofaMat);
    backWingBase.position.set(0.20, 0.125, -0.66);
    backWingBase.castShadow = true;
    backWingBase.receiveShadow = true;
    loungeGroup.add(backWingBase);
    const backWingRest = new THREE.Mesh(createSoftBoxGeometry(2.16, 0.48, 0.16, 0.024), sofaMat);
    backWingRest.position.set(0.20, 0.39, -0.90);
    backWingRest.castShadow = true;
    loungeGroup.add(backWingRest);
    const backWingCushion = new THREE.Mesh(createSoftBoxGeometry(2.08, 0.11, 0.48, 0.026), sofaCushionMat);
    backWingCushion.position.set(0.20, 0.305, -0.58);
    backWingCushion.castShadow = true;
    loungeGroup.add(backWingCushion);

    // 左ソファ（+X向き・奥ソファと完全非重複：x ∈ [-1.14, -0.50], z ∈ [-0.30, +1.08]）
    const sideWingBase = new THREE.Mesh(createSoftBoxGeometry(0.64, 0.25, 1.38, 0.024), sofaMat);
    sideWingBase.position.set(-0.82, 0.125, 0.39);
    sideWingBase.castShadow = true;
    sideWingBase.receiveShadow = true;
    loungeGroup.add(sideWingBase);
    const sideWingRest = new THREE.Mesh(createSoftBoxGeometry(0.16, 0.48, 1.38, 0.024), sofaMat);
    sideWingRest.position.set(-1.06, 0.39, 0.39);
    sideWingRest.castShadow = true;
    loungeGroup.add(sideWingRest);
    const sideWingCushion = new THREE.Mesh(createSoftBoxGeometry(0.48, 0.11, 1.28, 0.026), sofaCushionMat);
    sideWingCushion.position.set(-0.74, 0.305, 0.39);
    sideWingCushion.castShadow = true;
    loungeGroup.add(sideWingCushion);

    // 淡色スロークッション2個
    const pillowGeo = createSoftBoxGeometry(0.25, 0.25, 0.11, 0.028);
    const pillow1 = new THREE.Mesh(
      pillowGeo,
      new THREE.MeshStandardMaterial({ color: '#EAE2D2', roughness: 0.92 })
    );
    pillow1.position.set(-0.46, 0.48, -0.72);
    pillow1.rotation.set(-0.18, 0.32, 0);
    loungeGroup.add(pillow1);
    const pillow2 = new THREE.Mesh(
      pillowGeo,
      new THREE.MeshStandardMaterial({ color: '#DCE8EF', roughness: 0.92 })
    );
    pillow2.position.set(1.02, 0.48, -0.72);
    pillow2.rotation.set(-0.18, -0.24, 0);
    loungeGroup.add(pillow2);

    // ローテーブル＆トレー＆マグカップ＋柔らかな湯気
    const coffee = new THREE.Group();
    coffee.position.set(0.26, 0, 0.36);
    const cTop = new THREE.Mesh(createSoftBoxGeometry(1.12, 0.052, 0.62, 0.018), coffeeTableMat);
    cTop.position.y = 0.36;
    cTop.castShadow = true;
    cTop.receiveShadow = true;
    coffee.add(cTop);
    for (const [lx, lz] of [
      [-0.44, -0.22],
      [0.44, -0.22],
      [-0.44, 0.22],
      [0.44, 0.22],
    ]) {
      const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.017, 0.334, 8), tableTopMat);
      cLeg.position.set(lx, 0.167, lz);
      cLeg.castShadow = true;
      coffee.add(cLeg);
    }
    const coffeeMugGeo = createLatheMugGeometry(1.05);
    const cup1 = new THREE.Mesh(coffeeMugGeo, mugMat);
    cup1.position.set(-0.16, 0.386, -0.02);
    cup1.castShadow = true;
    coffee.add(cup1);
    const cup2 = new THREE.Mesh(coffeeMugGeo, mugMat);
    cup2.position.set(0.14, 0.386, 0.06);
    cup2.castShadow = true;
    coffee.add(cup2);
    const coffeeAo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.88),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    coffeeAo.rotation.x = -Math.PI / 2;
    coffeeAo.position.set(0, 0.015, 0);
    coffee.add(coffeeAo);

    const steamPuffs: THREE.Mesh[] = [];
    const steamMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      map: softParticleTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let s = 0; s < 3; s += 1) {
      const puff = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), steamMat);
      puff.position.set(-0.16, 0.54 + s * 0.09, -0.02);
      puff.visible = false;
      puff.renderOrder = 20;
      coffee.add(puff);
      steamPuffs.push(puff);
    }
    loungeGroup.add(coffee);

    // フロアスタンドランプ（ソファ左奥角）
    const floorLampGroup = new THREE.Group();
    floorLampGroup.position.set(lounge.centerX - 1.32, 0, lounge.centerZ - 0.82);
    const flShadeMat = new THREE.MeshStandardMaterial({
      color: '#F7EFE2',
      emissive: new THREE.Color('#FFD298'),
      emissiveIntensity: Math.max(0.10, initPreset.pendantGlow * 0.42),
      roughness: 0.68,
    });
    const flBulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF9EE',
      emissive: new THREE.Color('#FFDEA8'),
      emissiveIntensity: Math.max(0.24, initPreset.pendantGlow * 1.25),
      roughness: 0.24,
    });
    const floorLampMesh = buildFloorLamp(lampMetalMat, lampBrassMat, flShadeMat, flBulbMat);
    floorLampGroup.add(floorLampMesh);
    const loungeLampLight = new THREE.PointLight('#FFD399', initPreset.loungeLampBoost, 6.2, 2);
    loungeLampLight.position.set(lounge.centerX - 1.20, 1.48, lounge.centerZ - 0.65);
    loungeLampLight.castShadow = false;
    roomGroup.add(loungeLampLight);
    roomGroup.add(floorLampGroup);

    // 6. 各メンバーの席・個性小物・本の山・椅子・接地フィギュア（埃のように見える浮遊光点は撤去）
    const desks: DeskRuntime[] = [];
    const hitboxes: THREE.Mesh[] = [];
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    const clockHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.14), hitboxMat);
    clockHitbox.position.set(0, 0, 0.04);
    clockHitbox.userData.pokeClock = true;
    clockGroup.add(clockHitbox);
    hitboxes.push(clockHitbox);

    // 到着ハッピー・エモート演出用キラキラ粒子プール
    interface EmotePuff {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      age: number;
      active: boolean;
      baseX: number;
      baseY: number;
      baseZ: number;
      vx: number;
      vy: number;
      vz: number;
    }
    const emotePuffs: EmotePuff[] = [];
    const emoteGeo = new THREE.PlaneGeometry(0.16, 0.16);
    const emoteColors = ['#FACC15', '#34D399', '#60A5FA', '#F472B6'];
    for (let ep = 0; ep < 16; ep += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: emoteColors[ep % emoteColors.length],
        map: softParticleTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(emoteGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 28;
      roomGroup.add(mesh);
      emotePuffs.push({ mesh, mat, age: 0, active: false, baseX: 0, baseY: 0, baseZ: 0, vx: 0, vy: 0, vz: 0 });
    }
    const spawnArrivalEmote = (wx: number, wy: number, wz: number) => {
      let spawned = 0;
      for (let i = 0; i < emotePuffs.length && spawned < 4; i += 1) {
        const p = emotePuffs[i];
        if (p.active) continue;
        const ang = (spawned / 4) * Math.PI * 2 + Math.random() * 0.6;
        p.active = true;
        p.age = 0;
        p.baseX = wx;
        p.baseY = wy + 0.85;
        p.baseZ = wz;
        p.vx = Math.cos(ang) * 0.42;
        p.vy = 0.72 + spawned * 0.10;
        p.vz = Math.sin(ang) * 0.42;
        p.mesh.position.set(p.baseX, p.baseY, p.baseZ);
        p.mesh.visible = true;
        spawned += 1;
      }
    };
    let clockWobbleTimer = 0;

    const raceBoardHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 1.00, 0.14),
      hitboxMat
    );
    raceBoardHitbox.position.set(0, 0, 0.04);
    raceBoardHitbox.userData.openRaceSheet = true;
    wbGroup.add(raceBoardHitbox);
    hitboxes.push(raceBoardHitbox);

    // 1F大机の直接タップ移動ヒットボックス
    const tableMoveHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(table.width + 0.40, 1.15, table.depth + 0.40),
      hitboxMat
    );
    tableMoveHitbox.position.set(table.centerX, 0.58, table.centerZ);
    tableMoveHitbox.userData.moveSpot = 'communal';
    roomGroup.add(tableMoveHitbox);
    hitboxes.push(tableMoveHitbox);

    // 1Fソファラウンジの直接タップ移動ヒットボックス
    const loungeMoveHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(lounge.width + 0.20, 0.95, lounge.depth + 0.20),
      hitboxMat
    );
    loungeMoveHitbox.position.set(lounge.centerX, 0.48, lounge.centerZ);
    loungeMoveHitbox.userData.moveSpot = 'lounge';
    roomGroup.add(loungeMoveHitbox);
    hitboxes.push(loungeMoveHitbox);
    const sharedDeskMatGeo = new THREE.BoxGeometry(0.72, 0.010, 0.42);
    const sharedStripGeo = new THREE.BoxGeometry(0.88, 0.010, 0.036);
    const sharedNbCoverGeo = new THREE.BoxGeometry(0.38, 0.016, 0.26);
    const sharedPageGeo = new THREE.BoxGeometry(0.17, 0.008, 0.23);
    const sharedPoolGeo = new THREE.PlaneGeometry(0.96, 0.96);
    const sharedChairSeatGeo = createSoftBoxGeometry(0.44, 0.056, 0.42, 0.016);
    const sharedChairBackGeo = createSoftBoxGeometry(0.44, 0.28, 0.050, 0.014);
    const sharedChairLegGeo = new THREE.CylinderGeometry(0.020, 0.015, 0.41, 8);
    const sharedHitboxGeo = new THREE.BoxGeometry(1.02, 1.45, 1.05);
    const sharedAvatarAssets = createSharedAvatarAssets();
    const sharedVoxelUnitGeo = new THREE.BoxGeometry(1, 1, 1);
    sharedVoxelUnitGeo.userData.shared = true;

    // デスクランプ用 PointLight プール（デスクトップは最大4灯、柔らかく広げて白飛びを防止）
    const deskLampLightPool: THREE.PointLight[] = [];
    if (!isLite) {
      const poolSize = Math.min(4, Math.max(1, currentMembers.length));
      for (let lp = 0; lp < poolSize; lp += 1) {
        const pl = new THREE.PointLight('#FFD7A4', 0, 2.8, 1.6);
        pl.castShadow = false;
        roomGroup.add(pl);
        deskLampLightPool.push(pl);
      }
    }

    currentMembers.forEach((member, idx) => {
      const seat = layout.seats[idx];
      if (!seat) return;

      const seatGroup = new THREE.Group();
      seatGroup.position.set(seat.x, 0, seat.z);
      seatGroup.rotation.y = seat.rotationY;
      roomGroup.add(seatGroup);

      // デスクマット（+0.008m 離し＋polygonOffsetでZ-fightingゼロ）
      const deskMatMeshMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#DCE8EF' : '#D4E0DA',
        roughness: 0.94,
        transparent: true,
        opacity: member.status === 'running' ? 0.92 : 0.52,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const deskMat = new THREE.Mesh(sharedDeskMatGeo, deskMatMeshMat);
      deskMat.position.set(0, tabletopSurfaceY + 0.008, -0.66);
      deskMat.receiveShadow = true;
      seatGroup.add(deskMat);

      // 席前のアクセントライン
      const accentStripMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#627586' : '#8FA893',
        roughness: 0.68,
        transparent: true,
        opacity: member.status === 'running' ? 0.92 : 0.38,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const strip = new THREE.Mesh(sharedStripGeo, accentStripMat);
      strip.position.set(0, tabletopSurfaceY + 0.006, -0.42);
      seatGroup.add(strip);

      // 開いたノート（各層の底面を下の天面から厳密分離）
      const notebookCoverMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#627586' : '#8FA893',
        roughness: 0.86,
      });
      const nbCover = new THREE.Mesh(sharedNbCoverGeo, notebookCoverMat);
      nbCover.position.set(-0.02, tabletopSurfaceY + 0.022, -0.64);
      seatGroup.add(nbCover);
      const pgL = new THREE.Mesh(sharedPageGeo, paperMat);
      pgL.position.set(-0.11, tabletopSurfaceY + 0.036, -0.64);
      seatGroup.add(pgL);
      const pgR = new THREE.Mesh(sharedPageGeo, paperMat);
      pgR.position.set(0.07, tabletopSurfaceY + 0.036, -0.64);
      seatGroup.add(pgR);

      // 1F大机はスッキリ標準席（カスタム装飾＆Lv成長は2F個人ルーム専用）
      const lampX = -0.34;
      const lampZ = -0.88;
      const lampBulbMat = new THREE.MeshStandardMaterial({
        color: '#FFF9EE',
        emissive: new THREE.Color('#FFDEA8'),
        emissiveIntensity: 0,
        roughness: 0.26,
      });
      const stdLamp = buildDeskLamp(lampMetalMat, lampBrassMat, lampBulbMat);
      stdLamp.position.set(lampX, tabletopSurfaceY, lampZ);
      stdLamp.rotation.y = -0.18;
      seatGroup.add(stdLamp);

      // 境界が滑らかに溶ける放射グラデーション光溜まり（polygonOffsetで共面チラつきゼロ）
      const lampPoolMat = new THREE.MeshBasicMaterial({
        map: glowPoolTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const pool = new THREE.Mesh(sharedPoolGeo, lampPoolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lampX + 0.28, tabletopSurfaceY + 0.014, lampZ + 0.22);
      pool.renderOrder = 20;
      seatGroup.add(pool);

      const localLampPos = new THREE.Vector3(lampX + 0.24, tabletopSurfaceY + 0.44, lampZ + 0.18);
      const lampWorldPos = localLampPos
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), seat.rotationY)
        .add(new THREE.Vector3(seat.x, 0, seat.z));

      // 本・プリントの山（テーブル奥行き内へ厳密配置）
      const bookStackGroup = new THREE.Group();
      seatGroup.add(bookStackGroup);
      const initBookCount = computeBookStackCount(member.studyMinutes);
      const bookStackRuntime = rebuildBookStack(
        bookStackGroup,
        initBookCount,
        member.isMe,
        member.goalReached,
        initPreset.isDarkSurface,
        tabletopSurfaceY,
        {
          studentId: member.studentId,
          softParticleTex,
        }
      );

      // 新刊追加／タップ時の軽量スパークルバースト粒子
      const bookBurstGroup = new THREE.Group();
      bookBurstGroup.visible = false;
      const burstColors = ['#FDE047', '#FFE08A', '#86EFAC', '#93C5FD', '#F9A8D4', '#FFFFFF'];
      const bookBurstVelocities: THREE.Vector3[] = [];
      for (let b = 0; b < 8; b += 1) {
        const spMat = new THREE.SpriteMaterial({
          map: softParticleTex,
          color: burstColors[b % burstColors.length],
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sp = new THREE.Sprite(spMat);
        sp.scale.set(0.085, 0.085, 1);
        bookBurstGroup.add(sp);
        bookBurstVelocities.push(new THREE.Vector3());
      }
      seatGroup.add(bookBurstGroup);

      // 北欧チェア（木製座面＋ファブリッククッション＋傾斜背もたれ＋テーパー脚）
      const chairGroup = new THREE.Group();
      chairGroup.position.set(0, 0, member.status === 'running' ? -0.10 : -0.18);
      seatGroup.add(chairGroup);

      const cSeat = new THREE.Mesh(sharedChairSeatGeo, tableTopMat);
      cSeat.position.set(0, 0.435, 0);
      cSeat.castShadow = true;
      cSeat.receiveShadow = true;
      chairGroup.add(cSeat);

      const cCushion = new THREE.Mesh(
        new THREE.BoxGeometry(0.40, 0.024, 0.37),
        tableFrameMat
      );
      // 座面上面 (0.435 + 0.028 = 0.463) から +2mm 浮かせて共面Z-fightingゼロ
      cCushion.position.set(0, 0.477, -0.005);
      cCushion.receiveShadow = true;
      chairGroup.add(cCushion);

      const cBack = new THREE.Mesh(sharedChairBackGeo, tableTopMat);
      cBack.position.set(0, 0.65, 0.21);
      cBack.rotation.x = 0.09;
      cBack.castShadow = true;
      chairGroup.add(cBack);

      for (const [cx, cz] of [
        [-0.19, -0.17],
        [0.19, -0.17],
        [-0.19, 0.17],
        [0.19, 0.17],
      ]) {
        const cLeg = new THREE.Mesh(sharedChairLegGeo, lampMetalMat);
        cLeg.position.set(cx, 0.212, cz);
        chairGroup.add(cLeg);
      }

      // クリック判定用ヒットボックス
      const hitbox = new THREE.Mesh(sharedHitboxGeo, hitboxMat);
      hitbox.position.set(0, 0.78, -0.52);
      hitbox.userData.studentId = member.studentId;
      seatGroup.add(hitbox);
      hitboxes.push(hitbox);

      // 関節可動式の建築ボクセルフィギュア（共有ジオメトリ＆ディテールマテリアル）
      const rig = buildMiniatureAvatar(
        member.isMe,
        idx,
        skinCubeMat,
        sharedAvatarAssets,
        member.avatarConfig
      );
      rig.group.visible = member.status !== 'idle';
      roomGroup.add(rig.group);

      const initSeatPos = getDeskSeatWorldPos(seat);
      const initIsLounge = member.status === 'paused' && member.studySpot !== 'courtyard';
      const initIsCourtyard = member.status === 'paused' && member.studySpot === 'courtyard';
      const initZone: AvatarZone = initIsCourtyard
        ? 'courtyard'
        : initIsLounge
          ? 'lounge'
          : member.status === 'running' && member.studySpot === 'personal'
            ? 'personal'
            : 'desk';
      const initSlot = layout.lounge.slots[idx % layout.lounge.slots.length];
      const initPosX = initIsLounge ? initSlot.x : initSeatPos.x;
      const initPosZ = initIsLounge ? initSlot.z : initSeatPos.z;
      const initRotY = initIsLounge ? initSlot.rotationY : seat.rotationY;
      const initGroundY = initIsLounge ? deckH : 0;
      const initSeatY = initIsLounge ? initSlot.seatY : 0.478;
      if (member.status !== 'idle') {
        rig.group.position.set(initPosX, initGroundY, initPosZ);
        rig.group.rotation.y = initRotY;
      }
      const runtime: DeskRuntime = {
        studentId: member.studentId,
        isMe: member.isMe,
        seedIndex: idx,
        seat,
        bookStackGroup,
        bookStackRuntime,
        bookDropProgress: 1,
        bookWobbleTimer: 0,
        bookBurstGroup,
        bookBurstTimer: 0,
        bookBurstVelocities,
        chairGroup,
        avatarGroup: rig.group,
        rig,
        lampBulbMat,
        lampPoolMat,
        lampWorldPos,
        accentStripMat,
        deskMatMeshMat,
        lampIntensity: member.status === 'running' && member.studySpot !== 'personal' ? 1 : 0,
        prevStatus: member.status,
        lastBookCount: initBookCount,
        lastGoalReached: member.goalReached,
        lastIsDark: initPreset.isDarkSurface,
        currentAvatarX: initPosX,
        currentAvatarY: initGroundY,
        currentAvatarZ: initPosZ,
        currentAvatarRotY: initRotY,
        currentGroundY: initGroundY,
        currentSeatY: initSeatY,
        avatarInitialized: member.status !== 'idle',
        leaving: false,
        activity: initIsLounge || initIsCourtyard ? 'seated-lounge' : 'seated-desk',
        currentZone: initZone,
        targetZone: initZone,
        waypoints: [],
        waypointIdx: 0,
        finalGoalX: initPosX,
        finalGoalZ: initPosZ,
        finalGoalRotY: initRotY,
        finalSeatY: initSeatY,
        finalGroundY: initGroundY,
        sitBlend: 1,
        walkPhase: idx * 1.4,
        walkSpeedBlend: 0,
        lastTransform: '',
        lastZIndex: '',
        lastOpacity: '',
      };
      desks.push(runtime);
    });

    // 7. L字2層「中央14段階段＋1Fピロティ中庭＋2F個人ルーム階」を構築
    const personalAnnex = buildPersonalRoomsAnnex({
      members: currentMembers,
      mainMaxX,
      mainMinZ,
      floorTopMat,
      wallColor: initPreset.wallColor,
      wallTrimColor: initPreset.wallTrim,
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
      unitBoxGeo: sharedVoxelUnitGeo,
      hitboxMat,
      isDark: initPreset.isDarkSurface,
      registerBackFade: (m) => registerFadeMat(backWallFadeMats, m),
      registerLeftFade: (m) => registerFadeMat(leftWallFadeMats, m),
    });
    roomGroup.add(personalAnnex.annexGroup);
    hitboxes.push(...personalAnnex.hitboxes);
    texturesToDispose.push(...personalAnnex.disposables);
    const personalRooms = personalAnnex.rooms;

    // 初期装備に baked 外部モデルがある場合の夜間tint登録
    for (let i = 0; i < personalRooms.length; i += 1) {
      collectBakedTintMats(personalRooms[i].deskCustomGroup);
      collectBakedTintMats(personalRooms[i].lampContainer);
    }

    // 外部建物シェル (.glb) が指定されている場合のみ非同期ロード＆Emptyアンカー抽出
    if (externalShell?.url) {
      void loadExternalRoomShell(externalShell).then((loaded) => {
        if (!loaded || sceneDisposed) return;
        while (externalShellContainer.children.length > 0) {
          const ch = externalShellContainer.children[0];
          disposeObjectTree(ch);
          externalShellContainer.remove(ch);
        }
        externalShellContainer.add(loaded.group);
        activeShellAnchors = loaded.anchors;
        for (const bm of loaded.bakedTintMats) {
          bakedTintMats.add(bm);
        }
        // Anchor_WindowPortal / Anchor_RaceBoard / Anchor_BulletinBoard が指定されていれば追従
        if (activeShellAnchors.windowPortal) {
          windowWorldRoot.position.copy(activeShellAnchors.windowPortal.position);
          windowWorldRoot.rotation.y = activeShellAnchors.windowPortal.rotationY;
        }
        if (activeShellAnchors.raceBoard) {
          wbGroup.position.copy(activeShellAnchors.raceBoard.position);
          wbGroup.rotation.y = activeShellAnchors.raceBoard.rotationY;
        }
        if (activeShellAnchors.clock) {
          clockGroup.position.copy(activeShellAnchors.clock.position);
          clockGroup.rotation.y = activeShellAnchors.clock.rotationY;
        }
        shadowDirty = true;
      });
    }
    const {
      doorWorldX,
      doorThresholdZ,
      doorInnerZ,
      doorPivot,
      wingMinX,
      wingMaxX,
      wingMinZ,
      wingMaxZ,
    } = personalAnnex;

    // 7b. L字2段クリーム砂プリンス台座（各段3矩形の完全排他分割・重複/Z-fightingゼロ）
    const addPlinthTier = (pad: number, topY: number, botY: number, mat: THREE.Material) => {
      const h = topY - botY;
      const cy = (topY + botY) / 2;
      const addRect = (x0: number, x1: number, z0: number, z1: number) => {
        if (x1 - x0 <= 0.01 || z1 - z0 <= 0.01) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), mat);
        m.position.set((x0 + x1) / 2, cy, (z0 + z1) / 2);
        m.receiveShadow = true;
        roomGroup.add(m);
      };
      // SW: Block A front area
      addRect(mainMinX - pad, mainMaxX + pad, wingMaxZ + pad, mainMaxZ + pad);
      // MW: left mid strip between rear wall and wingMaxZ+pad
      addRect(mainMinX - pad, wingMinX - pad, mainMinZ - pad, wingMaxZ + pad);
      // NE: full Block B footprint
      addRect(wingMinX - pad, wingMaxX + pad, wingMinZ - pad, wingMaxZ + pad);
    };
    addPlinthTier(0.36, -0.28, -0.39, plinthMat);
    addPlinthTier(0.26, -0.39, -0.52, plinthLowerMat);

    // 真鍮製ミニチュア・スケールプレート（SCALE 1:24 · STUDY ROOM）
    const plaqueBacking = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.15, 0.02),
      lampBrassMat
    );
    plaqueBacking.position.set(mainMaxX - 1.25, -0.455, mainMaxZ + 0.268);
    roomGroup.add(plaqueBacking);
    const plaqueFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.135),
      new THREE.MeshBasicMaterial({ map: dioramaPlaqueTex })
    );
    plaqueFace.position.set(mainMaxX - 1.25, -0.455, mainMaxZ + 0.280);
    roomGroup.add(plaqueFace);

    // 7c. スレート青の外周エッジ縁取り（スラブ外側に非重複配置してZ-fightingゼロ）
    const curbT = 0.08;
    const curbTop = 0.05;
    const curbBot = -0.28;
    const curbH = curbTop - curbBot;
    const curbY = (curbTop + curbBot) / 2;
    const addCurbBar = (x0: number, x1: number, z0: number, z1: number) => {
      if (x1 - x0 <= 0.005 || z1 - z0 <= 0.005) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, curbH, z1 - z0), rimMat);
      m.position.set((x0 + x1) / 2, curbY, (z0 + z1) / 2);
      m.receiveShadow = true;
      roomGroup.add(m);
    };
    // 手前縁 (+Z) Block A
    addCurbBar(mainMinX - curbT, mainMaxX + curbT, mainMaxZ, mainMaxZ + curbT);
    // 右下縁 (+X) Block A
    addCurbBar(mainMaxX, mainMaxX + curbT, wingMaxZ, mainMaxZ);
    // ピロティ手前縁 (+Z) Block B
    addCurbBar(mainMaxX + curbT, wingMaxX + curbT, wingMaxZ, wingMaxZ + curbT);
    // ピロティ右縁 (+X) Block B
    addCurbBar(wingMaxX, wingMaxX + curbT, wingMinZ, wingMaxZ);

    // 7d. 前面ワイド玄関ステップ（3段・Block A 正面から下りるクリーム砂の階段）
    const frontStepW = 2.90;
    const frontStepX = -0.45;
    for (let s = 0; s < 3; s += 1) {
      const stepTop = -0.28 - s * 0.085;
      const stepBot = -0.54;
      const stepZ = mainMaxZ + 0.36 + s * 0.34 + 0.17;
      const st = new THREE.Mesh(
        new THREE.BoxGeometry(frontStepW, stepTop - stepBot, 0.34),
        s % 2 === 0 ? plinthMat : plinthLowerMat
      );
      st.position.set(frontStepX, (stepTop + stepBot) / 2, stepZ);
      st.receiveShadow = true;
      st.castShadow = true;
      roomGroup.add(st);
    }

    // 7e. 建物周囲のL字型メドウガーデン（gardenBuilders.ts に委譲・3樹種・低木20・草むら・野生の花・飛び石）
    const surroundingGarden = buildSurroundingGarden({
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
      isDark: initPreset.isDarkSurface,
    });
    roomGroup.add(surroundingGarden.group);
    const {
      minX: gardenMinX,
      maxX: gardenMaxX,
      minZ: gardenMinZ,
      maxZ: gardenMaxZ,
    } = surroundingGarden.gardenBounds;

    // 7f. 3D直接タップ用の控えめなホバーハイライト枠（4スポット分・普段は非表示）
    const makeHoverRing = (w: number, d: number, colorHex: string, x: number, y: number, z: number) => {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const borderT = 0.10;
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(w - borderT, d - borderT),
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.renderOrder = 25;
      grp.add(fill);
      const ringBars: Array<[number, number, number, number]> = [
        [0, -d / 2 + borderT / 2, w, borderT],
        [0, d / 2 - borderT / 2, w, borderT],
        [-w / 2 + borderT / 2, 0, borderT, d - borderT * 2],
        [w / 2 - borderT / 2, 0, borderT, d - borderT * 2],
      ];
      for (const [bx, bz, bw, bd] of ringBars) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), mat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(bx, 0.002, bz);
        bar.renderOrder = 26;
        grp.add(bar);
      }
      grp.visible = false;
      roomGroup.add(grp);
      return { group: grp, borderMat: mat, fillMat: fill.material as THREE.MeshBasicMaterial };
    };
    const myPersonalRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
    const cyBounds = personalAnnex.courtyardHighlightBounds;
    const hoverRings: Record<StudySpot, { group: THREE.Group; borderMat: THREE.MeshBasicMaterial; fillMat: THREE.MeshBasicMaterial }> = {
      communal: makeHoverRing(table.width + 0.55, table.depth + 0.55, '#3B82F6', table.centerX, 0.028, table.centerZ),
      lounge: makeHoverRing(lounge.width + 0.25, lounge.depth + 0.25, '#10B981', lounge.centerX, 0.028, lounge.centerZ),
      courtyard: makeHoverRing(
        cyBounds.maxX - cyBounds.minX,
        cyBounds.maxZ - cyBounds.minZ,
        '#10B981',
        (cyBounds.minX + cyBounds.maxX) / 2,
        cyBounds.y,
        (cyBounds.minZ + cyBounds.maxZ) / 2
      ),
      personal: makeHoverRing(
        2.15,
        2.95,
        '#3B82F6',
        myPersonalRoom ? myPersonalRoom.worldCenter.x : 0.49,
        FLOOR_2_Y + 0.026,
        myPersonalRoom ? myPersonalRoom.worldCenter.z : -3.82
      ),
    };
    let hoveredSpot: StudySpot | null = null;
    let hoveredEditSlot: DeskSlotId | null = null;
    let lastHoverText = '';
    let lastHoverSub = '';
    let lastHoverTransform = '';

    // 影カメラ範囲をL字全体＋庭サイズへ厳密フィット
    const totalW = gardenMaxX - gardenMinX;
    const totalD = gardenMaxZ - gardenMinZ;
    const dynShadowBound = Math.max(totalW, totalD) * 0.56 + 1.4;
    dirLight.shadow.camera.left = -dynShadowBound;
    dirLight.shadow.camera.right = dynShadowBound;
    dirLight.shadow.camera.top = dynShadowBound;
    dirLight.shadow.camera.bottom = -dynShadowBound;
    dirLight.target.position.set((mainMinX + wingMaxX) * 0.5, 1.0, (mainMaxZ + wingMinZ) * 0.5);
    dirLight.shadow.camera.updateProjectionMatrix();

    // すでに2F個人ルーム／中庭ベンチにいるアバターの初期座標を設定
    for (let i = 0; i < desks.length; i += 1) {
      const d = desks[i];
      const m = currentMembers.find((x) => x.studentId === d.studentId);
      const pr = personalRooms.find((r) => r.studentId === d.studentId);
      if (m?.status === 'running' && m.studySpot === 'personal' && pr) {
        d.currentZone = 'personal';
        d.targetZone = 'personal';
        d.currentAvatarX = pr.seatWorldPos.x;
        d.currentAvatarY = pr.floorY;
        d.currentAvatarZ = pr.seatWorldPos.z;
        d.currentGroundY = pr.floorY;
        d.currentSeatY = pr.seatY;
        d.currentAvatarRotY = pr.seatRotY;
        d.finalGoalX = pr.seatWorldPos.x;
        d.finalGoalZ = pr.seatWorldPos.z;
        d.finalGoalRotY = pr.seatRotY;
        d.finalSeatY = pr.seatY;
        d.finalGroundY = pr.floorY;
        d.avatarGroup.position.set(pr.seatWorldPos.x, pr.floorY, pr.seatWorldPos.z);
        d.avatarGroup.rotation.y = pr.seatRotY;
        d.activity = 'seated-desk';
      } else if (m?.status === 'paused' && m.studySpot === 'courtyard') {
        const cSlot = personalAnnex.courtyardSlots[d.seedIndex % personalAnnex.courtyardSlots.length];
        d.currentZone = 'courtyard';
        d.targetZone = 'courtyard';
        d.currentAvatarX = cSlot.x;
        d.currentAvatarY = personalAnnex.courtyardDeckY;
        d.currentAvatarZ = cSlot.z;
        d.currentGroundY = personalAnnex.courtyardDeckY;
        d.currentSeatY = cSlot.seatY;
        d.currentAvatarRotY = cSlot.rotationY;
        d.finalGoalX = cSlot.x;
        d.finalGoalZ = cSlot.z;
        d.finalGoalRotY = cSlot.rotationY;
        d.finalSeatY = cSlot.seatY;
        d.finalGroundY = personalAnnex.courtyardDeckY;
        d.avatarGroup.position.set(cSlot.x, personalAnnex.courtyardDeckY, cSlot.z);
        d.avatarGroup.rotation.y = cSlot.rotationY;
        d.activity = 'seated-lounge';
      }
    }

    // カメラ・回転・ズーム（参考画像一致アイソメ画角・FOV=30）
    const ISO_AZIMUTH = 0.66;
    const ISO_ELEVATION = 0.50;
    const MIN_ZOOM = 0.55;
    const MAX_ZOOM = 8.0;
    const MIN_PAN_Y = -2.0;
    const MAX_PAN_Y = 4.5;
    const MIN_ELEVATION = 0.08;
    let azimuth = ISO_AZIMUTH;
    let elevation = ISO_ELEVATION;
    let targetAzimuth = azimuth;
    let targetElevation = elevation;
    let currentZoom = 1.0;
    let targetZoom = 1.0;
    let isFollowingStudent = false;
    let wasCustomizingDesk = customizingDeskRef.current;
    let wasFirstPerson = firstPersonModeRef.current;
    let lastFocusedPersonalRoomId: string | null = null;
    let lastCameraModified = false;
    let savedCameraBeforeEdit: {
      azimuth: number;
      elevation: number;
      zoom: number;
      pan: THREE.Vector3;
    } | null = null;
    let savedCameraBeforeFpv: {
      azimuth: number;
      elevation: number;
      zoom: number;
      pan: THREE.Vector3;
    } | null = null;
    const fpPos = new THREE.Vector3(0, FLOOR_2_Y + 1.25, 0);
    const tmpFpvEye = new THREE.Vector3();
    let fpPosInitialized = false;
    let fpvAnchorOverride = false;
    let lastFpvAvatarRotY: number | null = null;
    let fpYaw = 0;
    let fpPitch = -0.10;
    let dragStartFpYaw = 0;
    let dragStartFpPitch = 0;
    const fpLookTarget = new THREE.Vector3();

    let baseFrustumHalfH = 4.2;
    let baseCamDist = 14;
    let currentWidth = Math.max(1, container.clientWidth);
    let currentHeight = Math.max(1, container.clientHeight);
    const baseTarget = new THREE.Vector3((mainMinX + wingMaxX) * 0.5, 1.05, (mainMaxZ + wingMinZ) * 0.5);
    const currentTarget = baseTarget.clone();
    const desiredTarget = new THREE.Vector3();
    const panOffset = new THREE.Vector3();
    const targetPanOffset = new THREE.Vector3();
    const maxPanX = totalW * 0.58 + 1.0;
    const maxPanZ = totalD * 0.58 + 1.0;
    const pressedKeys = new Set<string>();

    // PC向けシングルパス被写界深度（DepthStencilFormat で窓ステンシル完全互換）
    let dofTarget: THREE.WebGLRenderTarget | null = null;
    let dofDepthTex: THREE.DepthTexture | null = null;
    const dofPostScene = new THREE.Scene();
    const dofPostCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const dofGeo = new THREE.PlaneGeometry(2, 2);
    const dofMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uFocus: { value: 14.0 },
        uAperture: { value: 0.0021 },
        uMaxBlur: { value: 0.0066 },
        uTiltStrength: { value: 0.0026 },
        uVibrance: { value: 0.055 },
        uTapCount: { value: 24 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocus;
        uniform float uAperture;
        uniform float uMaxBlur;
        uniform float uTiltStrength;
        uniform float uVibrance;
        uniform int uTapCount;
        varying vec2 vUv;

        float linearDepth(float d) {
          return (uNear * uFar) / (uFar - d * (uFar - uNear));
        }

        vec3 applyMiniatureGrade(vec3 col) {
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          vec3 sat = mix(vec3(luma), col, 1.0 + uVibrance);
          float vig = mix(1.0, 0.93, smoothstep(0.55, 1.05, length((vUv - 0.5) * 1.45)));
          return sat * vig;
        }

        void main() {
          float centerDepth = linearDepth(texture2D(tDepth, vUv).r);
          float depthBlur = max(0.0, abs(centerDepth - uFocus) - 1.9) * uAperture;
          float tiltBlur = smoothstep(0.24, 0.52, abs(vUv.y - 0.50)) * uTiltStrength;
          float centerBlur = clamp(max(depthBlur, tiltBlur), 0.0, uMaxBlur);

          vec4 centerCol = texture2D(tColor, vUv);
          if (centerBlur < 0.0004) {
            gl_FragColor = vec4(applyMiniatureGrade(centerCol.rgb), centerCol.a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }

          vec2 aspectFix = vec2(uResolution.y / max(1.0, uResolution.x), 1.0);
          vec4 acc = centerCol;
          float totalW = 1.0;

          // 適応タップ・ゴールデンアングル Bokeh ディスク（PC=24 / モバイル=10）
          const float GOLDEN_ANGLE = 2.39996323;
          float tapTotal = max(1.0, float(uTapCount));
          for (int i = 1; i <= 24; i++) {
            if (i > uTapCount) break;
            float fi = float(i);
            float r = sqrt(fi / tapTotal);
            float theta = fi * GOLDEN_ANGLE;
            vec2 offset = vec2(cos(theta), sin(theta)) * r * centerBlur * aspectFix;
            vec2 sUv = clamp(vUv + offset, 0.001, 0.999);
            float sDepth = linearDepth(texture2D(tDepth, sUv).r);
            float sDepthBlur = max(0.0, abs(sDepth - uFocus) - 1.35) * uAperture;
            float sTiltBlur = smoothstep(0.24, 0.52, abs(sUv.y - 0.50)) * uTiltStrength;
            float sBlur = clamp(max(sDepthBlur, sTiltBlur), 0.0, uMaxBlur);
            // 手前ピント面が背景ににじみすぎないよう重み補正
            float w = smoothstep(0.0, 1.0, (sBlur + 0.0012) / (centerBlur + 0.0012));
            acc += texture2D(tColor, sUv) * w;
            totalW += w;
          }

          vec4 blurred = acc / totalW;
          gl_FragColor = vec4(applyMiniatureGrade(blurred.rgb), blurred.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    dofPostScene.add(new THREE.Mesh(dofGeo, dofMat));

    const drawSizeVec = new THREE.Vector2();
    const ensureDofTarget = () => {
      renderer.getDrawingBufferSize(drawSizeVec);
      const scale = dofLiteRef.current ? 0.65 : 1.0;
      const w = Math.max(1, Math.floor(drawSizeVec.x * scale));
      const h = Math.max(1, Math.floor(drawSizeVec.y * scale));
      if (!dofTarget || !dofDepthTex) {
        dofDepthTex = new THREE.DepthTexture(w, h);
        dofDepthTex.format = THREE.DepthStencilFormat;
        dofDepthTex.type = THREE.UnsignedInt248Type;
        dofDepthTex.minFilter = THREE.NearestFilter;
        dofDepthTex.magFilter = THREE.NearestFilter;
        dofTarget = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType,
          depthBuffer: true,
          stencilBuffer: true,
          depthTexture: dofDepthTex,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        });
      } else if (dofTarget.width !== w || dofTarget.height !== h) {
        dofTarget.setSize(w, h);
      }
      dofMat.uniforms.tColor.value = dofTarget.texture;
      dofMat.uniforms.tDepth.value = dofDepthTex;
      dofMat.uniforms.uResolution.value.set(w, h);
    };

    const updateCameraFrustum = () => {
      currentWidth = Math.max(1, container.clientWidth);
      currentHeight = Math.max(1, container.clientHeight);
      const aspect = currentWidth / currentHeight;
      renderer.setSize(currentWidth, currentHeight, false);

      // 回転角（ISO_AZIMUTH）を考慮した1.5倍L字全体の投影幅・高さから没入感あるフレーミングを算出
      const bldgW = wingMaxX - mainMinX;
      const bldgD = mainMaxZ - wingMinZ;
      const cosA = Math.abs(Math.cos(ISO_AZIMUTH));
      const sinA = Math.abs(Math.sin(ISO_AZIMUTH));
      const projW = bldgW * cosA + bldgD * sinA + 2.1;
      const projH = (bldgW * sinA + bldgD * cosA) * Math.sin(ISO_ELEVATION) + 4.4;

      const isPortrait = aspect < 0.9;
      const isNarrow = aspect < 1.35;
      const widthPad = isPortrait ? 0.52 : isNarrow ? 0.49 : 0.44;
      const heightPad = isPortrait ? 0.52 : 0.46;

      const neededHalfHForHeight = projH * heightPad;
      const neededHalfHForWidth = (projW * widthPad) / Math.max(0.36, aspect);
      baseFrustumHalfH = clamp(
        Math.max(neededHalfHForHeight, neededHalfHForWidth, 4.2),
        4.2,
        isNarrow ? 22.0 : 13.0
      );
      baseCamDist = baseFrustumHalfH / Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));

      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(40, baseCamDist * 1.9);
        scene.fog.far = Math.max(90, baseCamDist * 4.2);
      }

      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      if (enableDofRef.current && dofTarget) ensureDofTarget();
    };
    updateCameraFrustum();

    // ポインター管理（左ドラッグ回転・右/中/Shiftドラッグ自由移動・2本指パン&ピンチ・タップ選択）
    const activePointers = new Map<number, { x: number; y: number }>();
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartAz = 0;
    let dragStartEl = 0;
    let dragMode: 'orbit' | 'pan' = 'orbit';
    let dragStartPanX = 0;
    let dragStartPanZ = 0;
    let pointerDownMoved = false;
    let lastPinchDist = 0;
    let lastMidX = 0;
    let lastMidY = 0;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const getPinchMetrics = (): { dist: number; midX: number; midY: number } => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return { dist: 0, midX: 0, midY: 0 };
      return {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
      };
    };

    const releaseStudentFollow = () => {
      if (!isFollowingStudent) return;
      isFollowingStudent = false;
      targetPanOffset.set(
        clamp(currentTarget.x - baseTarget.x, -maxPanX, maxPanX),
        clamp(currentTarget.y - baseTarget.y, MIN_PAN_Y, MAX_PAN_Y),
        clamp(currentTarget.z - baseTarget.z, -maxPanZ, maxPanZ)
      );
    };

    const applyEditorCameraAngle = (angle: EditorCameraAngle) => {
      const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
      if (!myRoom) return;
      const deskCenter = myRoom.deskCenterWorld ?? myRoom.worldCenter;
      const isDesktop = currentWidth >= 768;
      let az = 0.08;
      let el = 0.34;
      let targetHalfH = isDesktop ? 1.62 : 2.20;
      if (angle === 'iso') {
        // 穏やかで遮蔽物のない3D斜め角度（左右の壁でスロットが隠れない）
        az = 0.26;
        el = 0.40;
        targetHalfH = isDesktop ? 1.74 : 2.32;
      } else if (angle === 'top') {
        az = 0.04;
        el = 1.02;
        targetHalfH = isDesktop ? 1.58 : 2.15;
      }
      const zm = clamp(baseFrustumHalfH / targetHalfH, MIN_ZOOM, MAX_ZOOM);
      targetAzimuth = az;
      targetElevation = el;
      targetZoom = zm;
      const visibleHalfH = baseFrustumHalfH / targetZoom;
      const rightOffset = isDesktop ? visibleHalfH * 0.32 : 0;
      const tx = deskCenter.x + rightOffset * Math.cos(az);
      const ty = deskCenter.y + (isDesktop ? 0 : -visibleHalfH * 0.40);
      const tz = deskCenter.z - rightOffset * Math.sin(az);
      targetPanOffset.set(
        clamp(tx - baseTarget.x, -maxPanX, maxPanX),
        clamp(ty - baseTarget.y, MIN_PAN_Y, MAX_PAN_Y),
        clamp(tz - baseTarget.z, -maxPanZ, maxPanZ)
      );
    };

    const applyFpvAnchor = (anchor: FpvAnchorId) => {
      fpvAnchorOverride = anchor !== 'here';
      let resolved: Exclude<FpvAnchorId, 'here'> = anchor === 'here' ? 'myroom' : anchor;
      if (anchor === 'here') {
        const me = membersRef.current.find((m) => m.isMe);
        if (me && me.status !== 'idle') {
          if (me.studySpot === 'communal') resolved = 'table';
          else if (me.studySpot === 'lounge') resolved = 'lounge';
          else if (me.studySpot === 'courtyard') resolved = 'courtyard';
          else resolved = 'myroom';
        }
      }
      if (resolved === 'myroom') {
        const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
        if (myRoom) {
          fpPos.set(myRoom.seatWorldPos.x, FLOOR_2_Y + 1.25, myRoom.seatWorldPos.z + 0.35);
          fpYaw = 0;
          fpPitch = -0.10;
        }
      } else if (resolved === 'table') {
        fpPos.set(table.centerX, 1.28, table.centerZ + 1.65);
        fpYaw = 0.25;
        fpPitch = -0.16;
      } else if (resolved === 'lounge') {
        fpPos.set(lounge.centerX + 0.4, 1.15, lounge.centerZ + 0.5);
        fpYaw = 0.45;
        fpPitch = -0.06;
      } else if (resolved === 'courtyard') {
        fpPos.set(
          personalAnnex.pilotiCenter.x,
          personalAnnex.courtyardDeckY + 1.38,
          personalAnnex.pilotiCenter.z + 0.6
        );
        fpYaw = 0.32;
        fpPitch = -0.08;
      }
      fpPosInitialized = true;
    };

    if (firstPersonModeRef.current) {
      applyFpvAnchor(fpvAnchorQueueRef.current?.anchor ?? 'here');
    }

    const applyPanDelta = (screenDx: number, screenDy: number, baseX: number, baseZ: number) => {
      releaseStudentFollow();
      const panScale = (baseFrustumHalfH * 2) / Math.max(200, currentHeight) / Math.max(0.68, currentZoom);
      const rightX = Math.cos(azimuth);
      const rightZ = -Math.sin(azimuth);
      const forwardX = -Math.sin(azimuth);
      const forwardZ = -Math.cos(azimuth);
      const worldDx = (-screenDx * rightX + screenDy * forwardX) * panScale;
      const worldDz = (-screenDx * rightZ + screenDy * forwardZ) * panScale;
      targetPanOffset.x = clamp(baseX + worldDx, -maxPanX, maxPanX);
      targetPanOffset.y = clamp(targetPanOffset.y, MIN_PAN_Y, MAX_PAN_Y);
      targetPanOffset.z = clamp(baseZ + worldDz, -maxPanZ, maxPanZ);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const isModalOpen = (): boolean => {
      if (typeof document === 'undefined') return false;
      const ownModal = canvas.closest('[role="dialog"][aria-modal="true"]');
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      for (let i = 0; i < dialogs.length; i += 1) {
        if (dialogs[i] !== ownModal) return true;
      }
      if (!ownModal && document.body.dataset.modalOpen === 'true') return true;
      return false;
    };

    const resetCameraView = () => {
      isFollowingStudent = false;
      targetZoom = 1.0;
      targetAzimuth = ISO_AZIMUTH;
      targetElevation = ISO_ELEVATION;
      targetPanOffset.set(0, 0, 0);
      if (focusedIdRef.current) onSelectStudentRef.current(null);
      if (focusedPersonalRoomIdRef.current) onSelectPersonalRoomRef.current?.(null);
    };

    let lastTapMs = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (isModalOpen()) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (activePointers.size === 1) {
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragStartAz = targetAzimuth;
        dragStartEl = targetElevation;
        dragStartFpYaw = fpYaw;
        dragStartFpPitch = fpPitch;
        dragStartPanX = targetPanOffset.x;
        dragStartPanZ = targetPanOffset.z;
        dragMode =
          e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey)
            ? 'pan'
            : 'orbit';
        pointerDownMoved = false;
        canvas.style.cursor = dragMode === 'pan' ? 'move' : 'grabbing';
      } else if (activePointers.size === 2) {
        if (firstPersonModeRef.current) {
          pointerDownMoved = true;
          return;
        }
        const m = getPinchMetrics();
        lastPinchDist = m.dist;
        lastMidX = m.midX;
        lastMidY = m.midY;
        pointerDownMoved = true;
      }
    };

    type ResolvedHit =
      | { kind: 'cat' }
      | { kind: 'clock' }
      | { kind: 'race' }
      | { kind: 'move'; spot: StudySpot }
      | { kind: 'room'; studentId: string }
      | { kind: 'student'; studentId: string };

    /**
     * カメラからの距離順（hits）を厳密に尊重して最優先の操作対象を解決する。
     * - 友だちの2F個室を奥の1F中庭ヒットボックスへ貫通させない
     * - 1F大机の空席や自分の席ヒットボックス越しでも moveSpot='communal' を安定して拾う
     */
    const resolvePrimaryHit = (hits: THREE.Intersection[]): ResolvedHit | null => {
      for (let i = 0; i < hits.length; i += 1) {
        const hd = hits[i].object.userData as {
          studentId?: string;
          personalRoomStudentId?: string;
          openRaceSheet?: boolean;
          moveSpot?: StudySpot;
          petCat?: boolean;
          pokeClock?: boolean;
        };
        if (hd.petCat) return { kind: 'cat' };
        if (hd.pokeClock && backWallOpacity > 0.35) return { kind: 'clock' };
        if (hd.openRaceSheet && backWallOpacity > 0.35) return { kind: 'race' };
        if (hd.moveSpot && canControlRef.current) {
          return { kind: 'move', spot: hd.moveSpot };
        }
        if (hd.personalRoomStudentId) {
          // 友だちの2F個室はそのまま部屋フォーカス（下の中庭へ絶対に貫通させない）
          return { kind: 'room', studentId: hd.personalRoomStudentId };
        }
        if (hd.studentId) {
          const sm = membersRef.current.find((x) => x.studentId === hd.studentId);
          // 空席・自分自身の椅子ヒットボックスはスキップして直下の tableMoveHitbox を拾う
          if (canControlRef.current && (!sm || sm.status === 'idle' || sm.isMe)) {
            continue;
          }
          if (sm && sm.status !== 'idle') {
            return { kind: 'student', studentId: hd.studentId };
          }
        }
      }
      return null;
    };

    const setHoverTooltip = (
      primary: string,
      sub: string,
      clientX: number,
      clientY: number,
      rect: DOMRect
    ) => {
      if (!hoverLabelRef.current) return;
      if (primary !== lastHoverText) {
        lastHoverText = primary;
        if (hoverPrimaryRef.current) hoverPrimaryRef.current.textContent = primary;
      }
      if (sub !== lastHoverSub) {
        lastHoverSub = sub;
        if (hoverSubRef.current) {
          hoverSubRef.current.textContent = sub;
          hoverSubRef.current.style.display = sub ? 'block' : 'none';
        }
      }
      const lx = Math.round(clientX - rect.left);
      const ly = Math.round(clientY - rect.top - 18);
      const nextT = `translate3d(${lx}px, ${ly}px, 0) translate(-50%, -100%)`;
      if (nextT !== lastHoverTransform) {
        lastHoverTransform = nextT;
        hoverLabelRef.current.style.transform = nextT;
      }
      hoverLabelRef.current.style.opacity = '1';
    };

    const hideHoverTooltip = () => {
      if (hoverLabelRef.current) {
        hoverLabelRef.current.style.opacity = '0';
      }
    };

    const pickDeskItemData = (
      itemHitboxes: THREE.Mesh[],
      allowMat: boolean
    ): PersonalRoomItemHitboxData | null => {
      if (itemHitboxes.length === 0) return null;
      const hits = raycaster.intersectObjects(itemHitboxes, false);
      if (hits.length === 0) return null;
      let matHit: PersonalRoomItemHitboxData | null = null;
      for (let i = 0; i < hits.length; i += 1) {
        const ud = hits[i].object.userData as Partial<PersonalRoomItemHitboxData>;
        if (!ud.deskItemSlot || !ud.deskItemName) continue;
        const data = ud as PersonalRoomItemHitboxData;
        if (data.deskItemSlot !== 'mat') {
          return data;
        }
        if (allowMat && !matHit) {
          matHit = data;
        }
      }
      return matHit;
    };

    const pickEditTarget = (
      myRoom: PersonalRoomRuntime
    ):
      | { kind: 'item'; data: PersonalRoomItemHitboxData; slot: DeskSlotId }
      | { kind: 'slot'; slot: DeskSlotId }
      | null => {
      const itemData = pickDeskItemData(myRoom.itemHitboxes, true);
      if (itemData) {
        return { kind: 'item', data: itemData, slot: itemData.deskItemSlot };
      }
      const markerHitboxes = myRoom.slotMarkers.map((m) => m.hitbox);
      if (markerHitboxes.length > 0) {
        const mHits = raycaster.intersectObjects(markerHitboxes, false);
        for (let i = 0; i < mHits.length; i += 1) {
          const ud = mHits[i].object.userData as { editSlotId?: DeskSlotId; isMyEditSlot?: boolean };
          if (ud.isMyEditSlot && ud.editSlotId) {
            return { kind: 'slot', slot: ud.editSlotId };
          }
        }
      }
      return null;
    };

    const getAllPersonalItemHitboxes = (): THREE.Mesh[] => {
      const all: THREE.Mesh[] = [];
      for (let i = 0; i < personalRooms.length; i += 1) {
        const boxes = personalRooms[i].itemHitboxes;
        for (let j = 0; j < boxes.length; j += 1) {
          all.push(boxes[j]);
        }
      }
      return all;
    };

    const getAllBookStackHitboxes = (): THREE.Mesh[] => {
      const all: THREE.Mesh[] = [];
      for (let i = 0; i < desks.length; i += 1) {
        const hb = desks[i].bookStackRuntime.hitbox;
        if (hb) all.push(hb);
      }
      return all;
    };

    const triggerBookBurst = (d: DeskRuntime) => {
      if (prefersReducedMotion) return;
      d.bookBurstGroup.visible = true;
      d.bookBurstTimer = 0.65;
      const origin = d.bookStackRuntime.stackTopPos;
      for (let i = 0; i < d.bookBurstGroup.children.length; i += 1) {
        const sp = d.bookBurstGroup.children[i] as THREE.Sprite;
        const ang = (i / d.bookBurstGroup.children.length) * Math.PI * 2 + (d.seedIndex % 3) * 0.4;
        const speed = 0.32 + (i % 3) * 0.14;
        sp.position.set(origin.x, origin.y + 0.03, origin.z);
        (sp.material as THREE.SpriteMaterial).opacity = 0.95;
        d.bookBurstVelocities[i].set(
          Math.cos(ang) * speed,
          0.52 + (i % 2) * 0.24,
          Math.sin(ang) * speed
        );
      }
    };

    const pickBookStackHit = (): { studentId: string; count: number } | null => {
      const boxes = getAllBookStackHitboxes();
      if (boxes.length === 0) return null;
      const hits = raycaster.intersectObjects(boxes, false);
      if (hits.length === 0) return null;
      const ud = hits[0].object.userData as {
        bookStackStudentId?: string;
        bookStackCount?: number;
      };
      if (!ud.bookStackStudentId || !ud.bookStackCount) return null;
      return { studentId: ud.bookStackStudentId, count: ud.bookStackCount };
    };

    const formatItemTooltipSub = (data: PersonalRoomItemHitboxData): string => {
      const slotMeta = getDeskSlotMeta(data.deskItemSlot);
      const catLabel = getCategoryLabel(data.deskItemCategory);
      const base = `${catLabel} · ${slotMeta.shortLabel}`;
      return !data.isMyDeskItem && data.deskOwnerName ? `${base} · ${data.deskOwnerName}` : base;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) {
        // PCホバー時の控えめなスポット強調＋フローティングガイド表示（クリック判定と完全一致）
        if (e.pointerType === 'mouse' && activePointers.size === 0 && !isModalOpen()) {
          const rect = canvas.getBoundingClientRect();
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNdc, camera);

          if (customizingDeskRef.current) {
            hoveredSpot = null;
            const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
            const target = myRoom ? pickEditTarget(myRoom) : null;
            hoveredEditSlot = target ? target.slot : null;
            if (target?.kind === 'item') {
              const slotMeta = getDeskSlotMeta(target.slot);
              canvas.style.cursor = 'pointer';
              setHoverTooltip(
                target.data.deskItemName,
                `${slotMeta.shortLabel} · クリックで編集`,
                e.clientX,
                e.clientY,
                rect
              );
            } else if (target?.kind === 'slot') {
              const slotMeta = getDeskSlotMeta(target.slot);
              canvas.style.cursor = 'pointer';
              setHoverTooltip(
                slotMeta.label,
                '空き · クリックして配置',
                e.clientX,
                e.clientY,
                rect
              );
            } else {
              canvas.style.cursor = 'grab';
              hideHoverTooltip();
            }
            return;
          }

          hoveredEditSlot = null;
          const allowMat =
            firstPersonModeRef.current ||
            currentZoom >= 1.35 ||
            Boolean(focusedPersonalRoomIdRef.current);
          const itemHit = pickDeskItemData(getAllPersonalItemHitboxes(), allowMat);
          if (itemHit) {
            hoveredSpot = null;
            canvas.style.cursor = 'pointer';
            setHoverTooltip(
              itemHit.deskItemName,
              formatItemTooltipSub(itemHit),
              e.clientX,
              e.clientY,
              rect
            );
            return;
          }

          const bookHit = pickBookStackHit();
          if (bookHit) {
            const bm = membersRef.current.find((x) => x.studentId === bookHit.studentId);
            if (bm) {
              hoveredSpot = null;
              canvas.style.cursor = 'pointer';
              setHoverTooltip(
                `${bm.displayName}の積み上げ本`,
                `${bookHit.count}冊 · ${formatDuration(bm.studyMinutes)}`,
                e.clientX,
                e.clientY,
                rect
              );
              return;
            }
          }

          const hits = raycaster.intersectObjects(hitboxes, false);
          const resolved = hits.length > 0 ? resolvePrimaryHit(hits) : null;
          const nextSpot: StudySpot | null = resolved?.kind === 'move' ? resolved.spot : null;
          const clickableOther = Boolean(resolved && resolved.kind !== 'move');
          hoveredSpot = nextSpot;
          canvas.style.cursor = nextSpot || clickableOther ? 'pointer' : 'grab';
          if (nextSpot) {
            const me = membersRef.current.find((x) => x.isMe);
            const effectiveSpot: StudySpot | null =
              !me || me.status === 'idle'
                ? null
                : me.status === 'paused'
                  ? me.studySpot === 'courtyard'
                    ? 'courtyard'
                    : 'lounge'
                  : me.studySpot === 'personal'
                    ? 'personal'
                    : 'communal';
            const isHere = effectiveSpot === nextSpot;
            const spotLabel = getStudySpotLabel(nextSpot);
            const actionWord = isRestSpot(nextSpot) ? '休憩する' : '勉強する';
            const text = isHere ? `いまここ（${spotLabel}）` : `${spotLabel}で${actionWord}`;
            setHoverTooltip(text, '', e.clientX, e.clientY, rect);
          } else {
            hideHoverTooltip();
          }
        }
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        const tapSlop = e.pointerType === 'touch' ? 10 : 6;
        if (Math.hypot(dx, dy) > tapSlop) pointerDownMoved = true;
        if (firstPersonModeRef.current) {
          const lookSpeed = e.pointerType === 'touch' ? 0.0062 : 0.0052;
          fpYaw = dragStartFpYaw - dx * lookSpeed;
          fpPitch = clamp(dragStartFpPitch - dy * lookSpeed * 0.85, -0.95, 0.90);
        } else if (dragMode === 'pan') {
          applyPanDelta(dx, dy, dragStartPanX, dragStartPanZ);
        } else {
          const orbitSpeed = e.pointerType === 'touch' ? 0.008 : 0.007;
          targetAzimuth = dragStartAz - dx * orbitSpeed;
          targetElevation = clamp(dragStartEl + dy * 0.0052, MIN_ELEVATION, 1.06);
        }
      } else if (activePointers.size === 2) {
        if (firstPersonModeRef.current) {
          pointerDownMoved = true;
          return;
        }
        const m = getPinchMetrics();
        if (lastPinchDist > 10 && m.dist > 10) {
          targetZoom = clamp(targetZoom * (m.dist / lastPinchDist), MIN_ZOOM, MAX_ZOOM);
          if (targetZoom < 1.05) releaseStudentFollow();
        }
        applyPanDelta(m.midX - lastMidX, m.midY - lastMidY, targetPanOffset.x, targetPanOffset.z);
        lastPinchDist = m.dist;
        lastMidX = m.midX;
        lastMidY = m.midY;
        pointerDownMoved = true;
      }
    };

    const onPointerLeave = () => {
      hoveredSpot = null;
      hoveredEditSlot = null;
      hideHoverTooltip();
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasSingleTap =
        activePointers.size === 1 && !pointerDownMoved && dragMode === 'orbit';
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = 0;
      // 2本指ピンチ後に1本指が残った場合、カメラの急なジャンプを防ぐため基準座標を再設定
      if (activePointers.size === 1) {
        const remaining = activePointers.values().next().value;
        if (remaining) {
          dragStartX = remaining.x;
          dragStartY = remaining.y;
          dragStartAz = targetAzimuth;
          dragStartEl = targetElevation;
          dragStartPanX = targetPanOffset.x;
          dragStartPanZ = targetPanOffset.z;
          dragMode = 'orbit';
          pointerDownMoved = true;
        }
      }
      if (activePointers.size === 0) canvas.style.cursor = 'grab';
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (wasSingleTap) {
        const rect = canvas.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);

        if (customizingDeskRef.current) {
          const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
          const target = myRoom ? pickEditTarget(myRoom) : null;
          if (target) {
            onSelectEditSlotRef.current?.(target.slot);
          }
          lastTapMs = 0;
          return;
        }

        if (focusedPersonalRoomIdRef.current !== null || currentZoom >= 1.6) {
          const tapped = pickDeskItemData(getAllPersonalItemHitboxes(), true);
          if (tapped) {
            showTappedItem(
              tapped.deskItemId,
              tapped.deskItemName,
              formatItemTooltipSub(tapped),
              tapped.deskOwnerName,
              getDeskSlotMeta(tapped.deskItemSlot).shortLabel
            );
            lastTapMs = 0;
            return;
          }
        }

        const tappedBook = pickBookStackHit();
        if (tappedBook) {
          const targetDesk = desks.find((dr) => dr.studentId === tappedBook.studentId);
          const bm = membersRef.current.find((x) => x.studentId === tappedBook.studentId);
          if (targetDesk && bm) {
            if (!prefersReducedMotion) {
              targetDesk.bookWobbleTimer = 0.65;
              triggerBookBurst(targetDesk);
            }
            showTappedItem(
              undefined,
              `${bm.displayName}の積み上げ本`,
              `${tappedBook.count}冊 · ${formatDuration(bm.studyMinutes)}`
            );
            lastTapMs = 0;
            return;
          }
        }

        const hits = raycaster.intersectObjects(hitboxes, false);
        if (hits.length > 0) {
          const resolved = resolvePrimaryHit(hits);
          if (resolved?.kind === 'cat') {
            personalAnnex.triggerCatHappy();
          } else if (resolved?.kind === 'clock') {
            clockWobbleTimer = 0.85;
          } else if (resolved?.kind === 'race') {
            onClickRaceBoardRef.current?.();
          } else if (resolved?.kind === 'move') {
            fpvAnchorOverride = false;
            onMoveSpotRef.current?.(resolved.spot);
          } else if (resolved?.kind === 'student') {
            if (focusedPersonalRoomIdRef.current) onSelectPersonalRoomRef.current?.(null);
            onSelectStudentRef.current(
              focusedIdRef.current === resolved.studentId ? null : resolved.studentId
            );
          } else if (resolved?.kind === 'room') {
            const nextId =
              focusedPersonalRoomIdRef.current === resolved.studentId
                ? null
                : resolved.studentId;
            if (focusedIdRef.current) onSelectStudentRef.current(null);
            onSelectPersonalRoomRef.current?.(nextId);
          }
          lastTapMs = 0;
        } else {
          const now = performance.now();
          const isDoubleTap =
            now - lastTapMs < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 28;
          if (isDoubleTap) {
            resetCameraView();
            lastTapMs = 0;
          } else {
            lastTapMs = now;
            lastTapX = e.clientX;
            lastTapY = e.clientY;
            if (focusedIdRef.current) {
              onSelectStudentRef.current(null);
            }
            if (focusedPersonalRoomIdRef.current) {
              onSelectPersonalRoomRef.current?.(null);
            }
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (isModalOpen()) return;
      if (firstPersonModeRef.current) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      // deltaMode (0: pixel, 1: line, 2: page) を正規化してマウス・トラックパッド間でズーム感を統一
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const normalizedDeltaY = e.deltaY * modeScale;
      const sensitivity = e.ctrlKey ? 0.0042 : 0.0012;
      targetZoom = clamp(targetZoom * Math.exp(-normalizedDeltaY * sensitivity), MIN_ZOOM, MAX_ZOOM);
      if (targetZoom < 1.05) releaseStudentFollow();
    };

    const isTextInputFocused = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen()) {
        pressedKeys.clear();
        return;
      }
      if (isTextInputFocused(e.target)) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        pressedKeys.add(k);
        return;
      }
      if (firstPersonModeRef.current) return;
      if (k === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        resetCameraView();
      } else if ((k === '+' || k === '=') && !e.ctrlKey && !e.metaKey) {
        targetZoom = clamp(targetZoom * 1.2, MIN_ZOOM, MAX_ZOOM);
      } else if (k === '-') {
        targetZoom = clamp(targetZoom / 1.2, MIN_ZOOM, MAX_ZOOM);
        if (targetZoom < 1.05) releaseStudentFollow();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };

    const onWindowBlur = () => {
      pressedKeys.clear();
    };

    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const tmpColor = new THREE.Color();
    const tmpProj = new THREE.Vector3();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let backWallOpacity = 1;
    let leftWallOpacity = 1;
    let backWallWasTrans = false;
    let leftWallWasTrans = false;
    let shadowDirty = true;
    let lastShadowUpdateMs = 0;
    let lastRenderMs = 0;
    let lastFocusedId: string | null = null;
    let rafId = 0;
    let isVisible = true;
    let isIntersecting = true;
    let contextLost = false;
    let contextLostTimer: number | null = null;
    let lastMs = performance.now();
    let lastClockUpdateMs = 0;
    const memberById = new Map<string, StudyRoomMember>();
    let lastMembersRef: StudyRoomMember[] | null = null;
    let pausedCountCache = 0;

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const tSec = nowMs / 1000;

      if (zoomQueueRef.current) {
        const cmd = zoomQueueRef.current;
        zoomQueueRef.current = null;
        if (cmd.action === 'in') targetZoom = clamp(targetZoom * 1.25, MIN_ZOOM, MAX_ZOOM);
        else if (cmd.action === 'out') {
          targetZoom = clamp(targetZoom / 1.25, MIN_ZOOM, MAX_ZOOM);
          if (targetZoom < 1.05) releaseStudentFollow();
        } else if (cmd.action === 'reset') {
          isFollowingStudent = false;
          targetZoom = 1.0;
          targetAzimuth = ISO_AZIMUTH;
          targetElevation = ISO_ELEVATION;
          targetPanOffset.set(0, 0, 0);
          if (focusedIdRef.current) onSelectStudentRef.current(null);
        } else if (cmd.action === 'preset' && cmd.preset) {
          isFollowingStudent = false;
          if (focusedIdRef.current) onSelectStudentRef.current(null);
          if (focusedPersonalRoomIdRef.current) onSelectPersonalRoomRef.current?.(null);
          if (cmd.preset === 'overview') {
            targetZoom = 1.0;
            targetAzimuth = ISO_AZIMUTH;
            targetElevation = ISO_ELEVATION;
            targetPanOffset.set(0, 0, 0);
          } else if (cmd.preset === 'personal') {
            targetZoom = 1.48;
            targetAzimuth = 0.42;
            targetElevation = 0.42;
            targetPanOffset.set(
              personalAnnex.annexCenter.x - baseTarget.x,
              personalAnnex.annexCenter.y - 0.35 - baseTarget.y,
              personalAnnex.annexCenter.z - baseTarget.z
            );
          } else if (cmd.preset === 'myroom') {
            const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
            if (myRoom) {
              onSelectPersonalRoomRef.current?.(myRoom.studentId);
              lastFocusedPersonalRoomId = myRoom.studentId;
              targetZoom = 2.45;
              targetAzimuth = 0.24;
              targetElevation = 0.36;
              targetPanOffset.copy(myRoom.worldCenter).sub(baseTarget);
            }
          } else if (cmd.preset === 'race') {
            targetZoom = 3.1;
            targetAzimuth = 0.08;
            targetElevation = 0.08;
            targetPanOffset.set(
              -3.35 - baseTarget.x,
              1.72 - baseTarget.y,
              mainMinZ + 0.14 - baseTarget.z
            );
          } else if (cmd.preset === 'board') {
            targetZoom = 2.4;
            targetAzimuth = 0.12;
            targetElevation = 0.10;
            targetPanOffset.set(
              personalAnnex.bulletinBoardPos.x - baseTarget.x,
              personalAnnex.bulletinBoardPos.y - baseTarget.y,
              personalAnnex.bulletinBoardPos.z - baseTarget.z
            );
          } else if (cmd.preset === 'table') {
            targetZoom = 2.15;
            targetAzimuth = 0.72;
            targetElevation = 0.36;
            targetPanOffset.set(table.centerX - baseTarget.x, 0.85 - baseTarget.y, table.centerZ - baseTarget.z);
          } else if (cmd.preset === 'lounge') {
            targetZoom = 2.25;
            targetAzimuth = 0.35;
            targetElevation = 0.38;
            targetPanOffset.set(lounge.centerX - baseTarget.x, 0.75 - baseTarget.y, lounge.centerZ - baseTarget.z);
          } else if (cmd.preset === 'window') {
            targetZoom = 2.15;
            targetAzimuth = 1.32;
            targetElevation = 0.16;
            targetPanOffset.set(leftWallX + 0.45 - baseTarget.x, 1.35 - baseTarget.y, winCenterZ - baseTarget.z);
          } else if (cmd.preset === 'piloti' || cmd.preset === 'booths') {
            targetZoom = 1.85;
            targetAzimuth = 0.36;
            targetElevation = 0.22;
            targetPanOffset.set(
              personalAnnex.pilotiCenter.x - baseTarget.x,
              personalAnnex.pilotiCenter.y - baseTarget.y,
              personalAnnex.pilotiCenter.z - baseTarget.z
            );
          }
        }
      }

      const preset = TIME_PRESETS[timeModeRef.current];

      // 実時刻時計の針更新
      if (nowMs - lastClockUpdateMs > 10_000 || lastClockUpdateMs === 0) {
        lastClockUpdateMs = nowMs;
        const jst = getJstClockParts();
        minHandPivot.rotation.z = -(jst.minute / 60) * Math.PI * 2;
        hourHandPivot.rotation.z = -(((jst.hour % 12) + jst.minute / 60) / 12) * Math.PI * 2;
      }

      // クリックされた壁掛け時計の遊び心 wobble
      if (clockWobbleTimer > 0) {
        clockWobbleTimer = Math.max(0, clockWobbleTimer - dt);
        const decay = clockWobbleTimer / 0.85;
        clockGroup.rotation.z = Math.sin(clockWobbleTimer * 28) * 0.14 * decay;
      } else if (clockGroup.rotation.z !== 0) {
        clockGroup.rotation.z = 0;
      }

      // 到着ハッピー・エモート演出用キラキラ粒子の更新
      for (let ep = 0; ep < emotePuffs.length; ep += 1) {
        const p = emotePuffs[ep];
        if (!p.active) continue;
        p.age += dt;
        const prog = p.age / 0.9;
        if (prog >= 1) {
          p.active = false;
          p.mesh.visible = false;
          p.mat.opacity = 0;
        } else {
          p.mesh.position.set(
            p.baseX + p.vx * prog,
            p.baseY + p.vy * prog,
            p.baseZ + p.vz * prog
          );
          p.mesh.quaternion.copy(camera.quaternion);
          const sc = 0.65 + Math.sin(prog * Math.PI) * 0.75;
          p.mesh.scale.setScalar(sc);
          p.mat.opacity = Math.sin(prog * Math.PI) * 0.92;
        }
      }

      const nextMembers = membersRef.current;
      if (nextMembers !== lastMembersRef) {
        lastMembersRef = nextMembers;
        memberById.clear();
        let pIdxLocal = 0;
        for (let i = 0; i < nextMembers.length; i += 1) {
          const m = nextMembers[i];
          memberById.set(m.studentId, m);
          if (m.status === 'paused') {
            pIdxLocal += 1;
          }
        }
        pausedCountCache = pIdxLocal;
      }
      const pIdx = pausedCountCache;

      const currentFocused = focusedIdRef.current;
      if (currentFocused !== lastFocusedId) {
        lastFocusedId = currentFocused;
        if (currentFocused) {
          isFollowingStudent = true;
          targetZoom = Math.max(targetZoom, 1.56);
        } else {
          isFollowingStudent = false;
        }
      }

      const currentFocusedRoomId = focusedPersonalRoomIdRef.current;
      if (currentFocusedRoomId !== lastFocusedPersonalRoomId) {
        lastFocusedPersonalRoomId = currentFocusedRoomId;
        if (currentFocusedRoomId) {
          const room = personalRooms.find((r) => r.studentId === currentFocusedRoomId);
          if (room) {
            isFollowingStudent = false;
            targetPanOffset.set(
              clamp(room.worldCenter.x - baseTarget.x, -maxPanX, maxPanX),
              clamp(room.worldCenter.y - baseTarget.y, MIN_PAN_Y, MAX_PAN_Y),
              clamp(room.worldCenter.z - baseTarget.z, -maxPanZ, maxPanZ)
            );
            targetAzimuth = 0.24;
            targetElevation = 0.36;
            targetZoom = 2.45;
          }
        }
      }

      const isCustomizingNow = customizingDeskRef.current;
      if (isCustomizingNow !== wasCustomizingDesk) {
        wasCustomizingDesk = isCustomizingNow;
        if (isCustomizingNow) {
          savedCameraBeforeEdit = {
            azimuth: targetAzimuth,
            elevation: targetElevation,
            zoom: targetZoom,
            pan: targetPanOffset.clone(),
          };
          isFollowingStudent = false;
          applyEditorCameraAngle('front');
        } else {
          hoveredEditSlot = null;
          hideHoverTooltip();
          if (savedCameraBeforeEdit) {
            targetAzimuth = savedCameraBeforeEdit.azimuth;
            targetElevation = savedCameraBeforeEdit.elevation;
            targetZoom = clamp(savedCameraBeforeEdit.zoom, MIN_ZOOM, MAX_ZOOM);
            targetPanOffset.copy(savedCameraBeforeEdit.pan);
            savedCameraBeforeEdit = null;
          }
        }
      }

      if (editorAngleQueueRef.current) {
        const angleCmd = editorAngleQueueRef.current;
        editorAngleQueueRef.current = null;
        if (customizingDeskRef.current) {
          isFollowingStudent = false;
          applyEditorCameraAngle(angleCmd.angle);
        }
      }

      const isFpvNow = firstPersonModeRef.current;
      if (isFpvNow !== wasFirstPerson) {
        wasFirstPerson = isFpvNow;
        if (isFpvNow) {
          savedCameraBeforeFpv = {
            azimuth: targetAzimuth,
            elevation: targetElevation,
            zoom: targetZoom,
            pan: targetPanOffset.clone(),
          };
          isFollowingStudent = false;
          const pendingAnchor = fpvAnchorQueueRef.current;
          fpvAnchorQueueRef.current = null;
          applyFpvAnchor(pendingAnchor?.anchor ?? 'here');
        } else {
          hideHoverTooltip();
          if (savedCameraBeforeFpv) {
            targetAzimuth = savedCameraBeforeFpv.azimuth;
            targetElevation = savedCameraBeforeFpv.elevation;
            targetZoom = clamp(savedCameraBeforeFpv.zoom, MIN_ZOOM, MAX_ZOOM);
            targetPanOffset.copy(savedCameraBeforeFpv.pan);
            savedCameraBeforeFpv = null;
          }
        }
      }

      if (fpvAnchorQueueRef.current) {
        const anchorCmd = fpvAnchorQueueRef.current;
        fpvAnchorQueueRef.current = null;
        if (isFpvNow) {
          applyFpvAnchor(anchorCmd.anchor);
        }
      }

      const targetFov = isFpvNow ? FPV_FOV : CAMERA_FOV;
      const targetNear = isFpvNow ? FPV_NEAR : ORBIT_NEAR;
      const fovDiff = targetFov - camera.fov;
      if (Math.abs(fovDiff) > 0.02 || camera.near !== targetNear) {
        camera.fov = Math.abs(fovDiff) <= 0.02 ? targetFov : camera.fov + fovDiff * (1 - Math.exp(-8 * dt));
        camera.near = targetNear;
        camera.updateProjectionMatrix();
      }

      // 入室アニメーション
      let enterZoomBoost = 0;
      let enterLookBlend = 0;
      let enterTargetDesk: DeskRuntime | null = null;
      let enterProgress = 1.0;
      const ea = enterAnimRef.current;
      if (ea.active) {
        const elapsed = (nowMs - ea.startMs) / 2500;
        if (elapsed >= 1) {
          ea.active = false;
        } else {
          enterProgress = elapsed;
          enterTargetDesk =
            desks.find((d) => (ea.studentId ? d.studentId === ea.studentId : d.isMe)) ?? null;
          if (enterTargetDesk) {
            if (elapsed < 0.35) {
              const p = easeInOutCubic(elapsed / 0.35);
              enterZoomBoost = 0.52 * p;
              enterLookBlend = 0.62 * p;
            } else if (elapsed < 0.72) {
              enterZoomBoost = 0.52;
              enterLookBlend = 0.62;
            } else {
              const p = easeInOutCubic((elapsed - 0.72) / 0.28);
              enterZoomBoost = 0.52 * (1 - p);
              enterLookBlend = 0.62 * (1 - p);
            }
          }
        }
      }

      // WASD / 矢印キーによるカメラ自由移動（一人称モード中は無効・目線のみ操作）
      if (!isFpvNow && pressedKeys.size > 0) {
        let kx = 0;
        let kz = 0;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) kx -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) kx += 1;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) kz += 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) kz -= 1;
        if (kx !== 0 || kz !== 0) {
          releaseStudentFollow();
          const moveSpeed = (4.2 / Math.max(0.75, currentZoom)) * dt;
          const rightX = Math.cos(azimuth);
          const rightZ = -Math.sin(azimuth);
          const forwardX = -Math.sin(azimuth);
          const forwardZ = -Math.cos(azimuth);
          targetPanOffset.x = clamp(
            targetPanOffset.x + (kx * rightX + kz * forwardX) * moveSpeed,
            -maxPanX,
            maxPanX
          );
          targetPanOffset.y = clamp(targetPanOffset.y, MIN_PAN_Y, MAX_PAN_Y);
          targetPanOffset.z = clamp(
            targetPanOffset.z + (kx * rightZ + kz * forwardZ) * moveSpeed,
            -maxPanZ,
            maxPanZ
          );
        }
      }

      // 自動回転は廃止（ユーザー操作・固定視点切替のみ）
      void autoRotateRef.current;

      const damping = 1 - Math.exp(-8 * dt);
      azimuth += (targetAzimuth - azimuth) * damping;
      elevation += (targetElevation - elevation) * damping;
      panOffset.lerp(targetPanOffset, 1 - Math.exp(-9 * dt));

      const focusedDesk = currentFocused ? desks.find((d) => d.studentId === currentFocused) : null;
      if (isFollowingStudent && focusedDesk) {
        const fMember = memberById.get(focusedDesk.studentId);
        if (fMember?.status === 'paused') {
          desiredTarget.set(
            focusedDesk.currentAvatarX,
            focusedDesk.currentAvatarY + focusedDesk.rig.pelvisPivot.position.y + 0.35,
            focusedDesk.currentAvatarZ
          );
        } else {
          desiredTarget.set(focusedDesk.seat.tableFocusX, 0.90, focusedDesk.seat.tableFocusZ);
        }
      } else if (enterTargetDesk && enterLookBlend > 0.001) {
        desiredTarget.set(
          baseTarget.x + (enterTargetDesk.seat.tableFocusX - baseTarget.x) * enterLookBlend,
          baseTarget.y + 0.3 * enterLookBlend,
          baseTarget.z + (enterTargetDesk.seat.tableFocusZ - baseTarget.z) * enterLookBlend
        );
      } else {
        desiredTarget.copy(baseTarget).add(panOffset);
      }
      currentTarget.lerp(desiredTarget, 1 - Math.exp(-7 * dt));

      const desiredZoom = clamp(targetZoom + enterZoomBoost, MIN_ZOOM, MAX_ZOOM);
      currentZoom += (desiredZoom - currentZoom) * (1 - Math.exp(-9 * dt));

      const nextCameraModified =
        Math.abs(targetZoom - 1) > 0.08 ||
        Math.abs(targetAzimuth - ISO_AZIMUTH) > 0.08 ||
        Math.abs(targetElevation - ISO_ELEVATION) > 0.08 ||
        targetPanOffset.lengthSq() > 0.04 ||
        Boolean(focusedIdRef.current) ||
        Boolean(focusedPersonalRoomIdRef.current);
      if (nextCameraModified !== lastCameraModified) {
        lastCameraModified = nextCameraModified;
        onCameraStateChangeRef.current?.({ isModified: nextCameraModified });
      }

      const camDist = baseCamDist / currentZoom;
      const cosEl = Math.cos(elevation);
      if (!isFpvNow) {
        camera.position.set(
          currentTarget.x + camDist * cosEl * Math.sin(azimuth),
          currentTarget.y + camDist * Math.sin(elevation),
          currentTarget.z + camDist * cosEl * Math.cos(azimuth)
        );
        camera.lookAt(currentTarget);
      }

      // 2面スマート・カットアウェイ透過（一人称モード時は全壁・窓・本棚を100%ソリッド維持）
      const backTargetOp = isFpvNow ? 1.0 : camera.position.z < mainMinZ + 0.35 ? 0.0 : 1.0;
      const leftTargetOp = isFpvNow ? 1.0 : camera.position.x < mainMinX + 0.35 ? 0.0 : 1.0;
      const wallFadeAlpha = 1 - Math.exp(-10.5 * dt);
      backWallOpacity += (backTargetOp - backWallOpacity) * wallFadeAlpha;
      leftWallOpacity += (leftTargetOp - leftWallOpacity) * wallFadeAlpha;

      backWallWasTrans = applyWallFade(backWallFadeMats, backWallOpacity, backWallWasTrans);
      leftWallWasTrans = applyWallFade(leftWallFadeMats, leftWallOpacity, leftWallWasTrans);
      winGlassSheenMat.opacity = 0.05 * leftWallOpacity;
      winGlassSheen.visible = leftWallOpacity > 0.05;
      backWallGroup.visible = backWallOpacity > 0.04;
      leftWallGroup.visible = leftWallOpacity > 0.04;

      // 窓の差し込み光＆ステンシルポータル屋外3D風景を左壁(-X)の透明度と連動
      const colorAlpha = 1 - Math.exp(-4.5 * dt);
      const extColors = getExteriorColors(preset);
      const extFade = clamp((leftWallOpacity - 0.55) / 0.43, 0, 1);

      windowPortalMask.visible = leftWallOpacity > 0.58;
      exteriorGroup.visible = extFade > 0.02;
      // -X 窓用の仰角パララックス補正
      const raySlopeY = clamp(
        Math.tan(Math.max(0, elevation)) / Math.max(0.55, Math.abs(Math.sin(azimuth))),
        0,
        1.15
      );
      extSkyMat.uniforms.uElevationShift.value = clamp((raySlopeY * 4.4) / 32.0, 0, 0.22);
      farSkyGroup.position.y = -clamp(raySlopeY * 1.45, 0, 1.85);
      farTerrainGroup.position.y = -clamp(raySlopeY * 1.85, 0, 2.35);
      exteriorGroup.position.y = -clamp(raySlopeY * 0.28, 0, 0.36);

      // カメラ位置を windowWorldRoot ローカル座標 (+Z = 室内側, -Z = 屋外) に変換して光学レイ投影
      const camLocalX = -(camera.position.z - winCenterZ);
      const camLocalY = camera.position.y;
      const camLocalZ = camera.position.x - leftWallX;
      if (camLocalZ > 0.25) {
        const zObj = -3.55;
        const tRay = (zObj - camLocalZ) / (0 - camLocalZ);
        const skyScale = clamp(tRay, 1.0, 2.2);

        const moonAx = clamp(
          winX + winW * 0.33 + Math.cos(azimuth) * 0.22,
          winX + winW * 0.24,
          winX + winW * 0.42
        );
        const moonAy = clamp(
          winY + 0.44 + Math.sin(Math.max(0, elevation)) * 0.08,
          winY + 0.34,
          winTop - 0.16
        );
        const moonLocalX = camLocalX + (moonAx - camLocalX) * tRay;
        const moonLocalY = camLocalY + (moonAy - camLocalY) * tRay;
        moonGroup.position.set(moonLocalX, moonLocalY - exteriorGroup.position.y, zObj);
        moonGroup.rotation.set(0, 0, 0);
        moonGroup.scale.setScalar(skyScale);

        const sunAx = clamp(
          winX - winW * 0.32 + Math.cos(azimuth) * 0.20,
          winX - winW * 0.42,
          winX - winW * 0.24
        );
        const sunAy = clamp(
          winY + 0.38 + Math.sin(Math.max(0, elevation)) * 0.08,
          winY + 0.28,
          winTop - 0.18
        );
        const sunLocalX = camLocalX + (sunAx - camLocalX) * tRay;
        const sunLocalY = camLocalY + (sunAy - camLocalY) * tRay;
        sunGroup.position.set(sunLocalX, sunLocalY - exteriorGroup.position.y, zObj);
        sunGroup.rotation.set(0, 0, 0);
        sunGroup.scale.setScalar(skyScale);
      }
      extSkyMat.uniforms.uTop.value.lerp(tmpColor.set(preset.skyTop), colorAlpha);
      extSkyMat.uniforms.uMid.value.lerp(tmpColor.set(preset.skyMid), colorAlpha);
      extSkyMat.uniforms.uBottom.value.lerp(tmpColor.set(preset.skyBottom), colorAlpha);
      extSkyMat.uniforms.uHorizonGlow.value.lerp(tmpColor.set(getHorizonGlowHex(preset)), colorAlpha);
      extSkyMat.uniforms.uNightFactor.value +=
        ((preset.isDarkSurface ? 1.0 : 0.0) - extSkyMat.uniforms.uNightFactor.value) * colorAlpha;
      extSkyMat.uniforms.uOpacity.value = extFade;

      const mtnPal = getMountainPalette(preset);
      ultraFarMtnMat.uniforms.uBaseColor.value.lerp(tmpColor.set(mtnPal.ultraBase), colorAlpha);
      ultraFarMtnMat.uniforms.uRimColor.value.lerp(tmpColor.set(mtnPal.ultraRim), colorAlpha);
      ultraFarMtnMat.uniforms.uMistColor.value.lerp(tmpColor.set(mtnPal.ultraMist), colorAlpha);
      ultraFarMtnMat.uniforms.uOpacity.value = extFade * 0.86;

      farMtnMat.uniforms.uBaseColor.value.lerp(tmpColor.set(mtnPal.farBase), colorAlpha);
      farMtnMat.uniforms.uRimColor.value.lerp(tmpColor.set(mtnPal.farRim), colorAlpha);
      farMtnMat.uniforms.uMistColor.value.lerp(tmpColor.set(mtnPal.farMist), colorAlpha);
      farMtnMat.uniforms.uOpacity.value = extFade;

      midMtnMat.uniforms.uBaseColor.value.lerp(tmpColor.set(mtnPal.midBase), colorAlpha);
      midMtnMat.uniforms.uRimColor.value.lerp(tmpColor.set(mtnPal.midRim), colorAlpha);
      midMtnMat.uniforms.uMistColor.value.lerp(tmpColor.set(mtnPal.midMist), colorAlpha);
      midMtnMat.uniforms.uOpacity.value = extFade;

      waterMat.uniforms.uWaterColor.value.lerp(tmpColor.set(mtnPal.water), colorAlpha);
      waterMat.uniforms.uGlintColor.value.lerp(tmpColor.set(mtnPal.glint), colorAlpha);
      waterMat.uniforms.uTime.value = prefersReducedMotion ? 0 : tSec;
      waterMat.uniforms.uOpacity.value = 0.92 * extFade;

      // 3D街並み・電車・タワーのカラー＆アニメーション更新
      townBodyMat.color.lerp(tmpColor.set(mtnPal.townBody), colorAlpha);
      townBodyMat.opacity = extFade;
      townRoofMat.color.lerp(tmpColor.set(mtnPal.townRoof), colorAlpha);
      townRoofMat.opacity = extFade;
      townWinMat.color.lerp(tmpColor.set(mtnPal.townWin), colorAlpha);
      townWinMat.opacity +=
        ((preset.isDarkSurface ? 0.92 : preset.mode === 'sunset' ? 0.65 : 0.36) * extFade -
          townWinMat.opacity) *
        colorAlpha;
      townBridgeMat.color.lerp(tmpColor.set(mtnPal.townBridge), colorAlpha);
      townBridgeMat.opacity = extFade;
      townTowerMat.color.lerp(tmpColor.set(mtnPal.townTower), colorAlpha);
      townTowerMat.opacity = extFade;
      trainBodyMat.color.lerp(tmpColor.set(mtnPal.trainBody), colorAlpha);
      trainBodyMat.opacity = extFade;
      trainWinMat.color.lerp(tmpColor.set(mtnPal.trainWin), colorAlpha);
      trainWinMat.opacity +=
        ((preset.isDarkSurface ? 0.96 : preset.mode === 'sunset' ? 0.78 : 0.52) * extFade -
          trainWinMat.opacity) *
        colorAlpha;
      const beaconPulse = prefersReducedMotion ? 0.8 : 0.45 + 0.55 * Math.max(0, Math.sin(tSec * 2.4));
      townBeaconMat.opacity = (preset.isDarkSurface ? 0.95 : 0.25) * beaconPulse * extFade;

      if (!prefersReducedMotion) {
        const trainCycle = (tSec % 14) / 14; // 14秒周期で途切れず静かに横断
        townscape.trainGroup.position.x = -9.5 + trainCycle * 16.0;
      }

      extTrunkMat.color.lerp(tmpColor.set(extColors.trunk), colorAlpha);
      extTrunkMat.opacity = extFade;
      extLeafMatA.color.lerp(tmpColor.set(extColors.treeA), colorAlpha);
      extLeafMatA.opacity = extFade;
      extLeafMatB.color.lerp(tmpColor.set(extColors.treeB), colorAlpha);
      extLeafMatB.opacity = extFade;

      // 天気（OpenWeather）による空・雲・降水・光量の滑らかな連動
      const wData = weatherRef.current;
      const cond = wData?.condition ?? 'clear';
      const isRainy = cond === 'rain' || cond === 'drizzle' || cond === 'thunder';
      const isSnowy = cond === 'snow';
      const isOvercast =
        isRainy || isSnowy || cond === 'mist' || (cond === 'clouds' && (wData?.cloudsPct ?? 0) >= 65);
      const cloudFactor = wData?.available
        ? Math.max(0.15, wData.cloudsPct / 100)
        : 1.0;

      // 近景樹木の穏やかな風揺れ
      if (!prefersReducedMotion) {
        const swayAmp = isRainy ? 0.032 : 0.011;
        for (let ti = 0; ti < extTrees.length; ti += 1) {
          extTrees[ti].rotation.z = Math.sin(tSec * 0.85 + ti * 1.3) * swayAmp;
        }
      }

      // 雷（thunder）時の控えめな遠方稲光パルス
      let lightningFlash = 0;
      if (cond === 'thunder' && !prefersReducedMotion) {
        const phase = tSec % 10.5;
        if (phase > 9.4 && phase < 9.52) lightningFlash = 0.28;
        else if (phase > 9.6 && phase < 9.68) lightningFlash = 0.18;
      }

      const targetCloudOp = (wData?.available
        ? isRainy || isSnowy || cond === 'mist'
          ? Math.max(extColors.cloudOp, preset.isDarkSurface ? 0.42 : 0.88)
          : Math.max(extColors.cloudOp * cloudFactor, (preset.isDarkSurface ? 0.12 : 0.24) * cloudFactor)
        : extColors.cloudOp) * extFade;

      const cCols = getCloudColors(preset);
      cloudMat.uniforms.uTopColor.value.lerp(
        tmpColor.set(isRainy || isSnowy ? (preset.isDarkSurface ? '#3B4E6B' : '#DFE6EE') : cCols.top),
        colorAlpha
      );
      cloudMat.uniforms.uBottomColor.value.lerp(
        tmpColor.set(isRainy || isSnowy ? (preset.isDarkSurface ? '#1C293D' : '#94A3B8') : cCols.bottom),
        colorAlpha
      );
      cloudMat.uniforms.uOpacity.value += (targetCloudOp - cloudMat.uniforms.uOpacity.value) * colorAlpha;
      const cloudVis = cloudMat.uniforms.uOpacity.value > 0.02;
      cloudClusters.forEach((cc) => {
        cc.group.visible = cloudVis;
        if (!prefersReducedMotion && cloudVis) {
          const span = 18;
          const speedBoost = isRainy ? 1.8 : 1.0;
          const wrapped =
            ((((cc.baseX + tSec * cc.speed * speedBoost) + span / 2) % span) + span) % span - span / 2;
          cc.group.position.x = wrapped;
        }
      });

      const skyClearFactor = isOvercast ? 0.18 : 1.0;
      const twinkle = prefersReducedMotion ? 1.0 : 0.78 + 0.22 * Math.sin(tSec * 2.1);
      starMat.opacity +=
        (extColors.starOp * twinkle * skyClearFactor * extFade - starMat.opacity) * colorAlpha;
      extStars.visible = starMat.opacity > 0.02;
      microStarMat.opacity = starMat.opacity * 0.56;
      extMicroStars.visible = extStars.visible;

      // 流れ星アニメーション（晴れた夜空のみ）
      if (preset.hasStars && !isOvercast && !prefersReducedMotion && extFade > 0.5) {
        const mPhase = tSec % 14.0;
        if (mPhase < 0.75) {
          const mp = mPhase / 0.75;
          const mx = 1.8 - mp * 5.2;
          const my = 2.25 - mp * 1.05;
          const mAttr = meteorGeo.getAttribute('position') as THREE.BufferAttribute;
          mAttr.setXYZ(0, mx, my, backWallZ - 3.8);
          mAttr.setXYZ(1, mx + 0.85, my + 0.24, backWallZ - 3.8);
          mAttr.needsUpdate = true;
          meteorMat.opacity = Math.sin(mp * Math.PI) * 0.85 * extFade;
          extMeteor.visible = true;
        } else {
          extMeteor.visible = false;
        }
      } else {
        extMeteor.visible = false;
      }

      moonMat.opacity +=
        (extColors.moonOp * (isRainy || isSnowy ? 0.18 : 1.0) * extFade - moonMat.opacity) * colorAlpha;
      moonHaloMat.opacity = moonMat.opacity * 0.48;
      moonOuterHaloMat.opacity = moonMat.opacity * 0.24;
      moonGroup.visible = moonMat.opacity > 0.02;

      sunMat.opacity +=
        (extColors.sunOp * (isOvercast ? 0.0 : 1.0) * extFade - sunMat.opacity) * colorAlpha;
      sunHaloMat.opacity = sunMat.opacity * 0.58;
      sunGroup.visible = sunMat.opacity > 0.02;

      // 窓外の雨粒アニメーション
      const targetRainOp = (isRainy ? (cond === 'drizzle' ? 0.48 : 0.74) : 0) * extFade;
      rainMat.opacity += (targetRainOp - rainMat.opacity) * colorAlpha;
      extRain.visible = rainMat.opacity > 0.02;
      if (extRain.visible && !prefersReducedMotion) {
        const rAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        const speedMult = cond === 'drizzle' ? 4.2 : 7.6;
        for (let i = 0; i < rainCount; i += 1) {
          let x = rAttr.getX(i * 2) - rainSlant * speedMult * dt * rainSeeds[i];
          let y = rAttr.getY(i * 2) - speedMult * dt * rainSeeds[i];
          if (y < 0.35) {
            y = 3.25 + Math.random() * 0.4;
            x = (Math.random() - 0.5) * 16;
          }
          const z = rAttr.getZ(i * 2);
          rAttr.setXYZ(i * 2, x, y, z);
          rAttr.setXYZ(i * 2 + 1, x - rainSlant, y - rainLen, z);
        }
        rAttr.needsUpdate = true;
      }

      // 窓外の雪アニメーション
      const targetSnowOp = (isSnowy ? 0.78 : 0) * extFade;
      snowMat.opacity += (targetSnowOp - snowMat.opacity) * colorAlpha;
      extSnow.visible = snowMat.opacity > 0.02;
      if (extSnow.visible && !prefersReducedMotion) {
        const sAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < snowCount; i += 1) {
          let x = sAttr.getX(i) + Math.sin(tSec * 0.9 + snowSeeds[i]) * 0.25 * dt;
          let y = sAttr.getY(i) - (0.55 + (i % 3) * 0.14) * dt;
          if (y < 0.35) {
            y = 3.3 + Math.random() * 0.4;
            x = (Math.random() - 0.5) * 16;
          }
          sAttr.setX(i, x);
          sAttr.setY(i, y);
        }
        sAttr.needsUpdate = true;
      }

      winGlassSheenMat.opacity = (isRainy ? 0.09 : 0.06) * leftWallOpacity;

      const isLowSunMode = preset.mode === 'dawn' || preset.mode === 'sunset';
      const targetBeamAngleBlend = isLowSunMode ? 1 : 0;
      if (Math.abs(targetBeamAngleBlend - sunBeamAngleBlend) > 0.002) {
        sunBeamAngleBlend += (targetBeamAngleBlend - sunBeamAngleBlend) * colorAlpha;
        applySunbeamGeometry(sunBeamAngleBlend);
      }

      const weatherAtten = isOvercast ? 0.18 : 1.0;
      const baseBeamOpacity =
        (preset.sunbeamOpacity * weatherAtten + lightningFlash) * leftWallOpacity;
      sunbeamMat.color.lerp(tmpColor.set(preset.sunbeamColor), colorAlpha);
      sunbeamMat.opacity = baseBeamOpacity;
      sunbeamCrossMat.color.copy(sunbeamMat.color);
      sunbeamCrossMat.opacity = baseBeamOpacity * 0.42;
      sunbeamGroup.visible = baseBeamOpacity > 0.005;

      sunFloorPoolMat.color.copy(sunbeamMat.color);
      sunFloorPoolMat.opacity =
        (preset.sunbeamOpacity * (isLowSunMode ? 1.05 : 0.88) * weatherAtten + lightningFlash * 0.6) *
        leftWallOpacity;
      sunFloorPoolGroup.visible = sunFloorPoolMat.opacity > 0.005;

      // 白木ウィンドウシル・本棚・クリーム砂台座・スレート青縁取り・露出・スタジオIBLの色調同期
      const targetExposure = preset.isDarkSurface ? 1.04 : 1.12;
      renderer.toneMappingExposure += (targetExposure - renderer.toneMappingExposure) * colorAlpha;
      scene.environmentIntensity +=
        ((preset.isDarkSurface ? 0.30 : 0.54) - scene.environmentIntensity) * colorAlpha;
      rimLight.color.lerp(tmpColor.set(preset.isDarkSurface ? '#BBD2F2' : '#FFEAD4'), colorAlpha);
      rimLight.intensity +=
        ((preset.isDarkSurface ? 0.28 : 0.44) - rimLight.intensity) * colorAlpha;
      if (bakedTintMats.size > 0) {
        tmpColor.set(getBakedTintHexForTimeMode(preset.mode));
        bakedTintMats.forEach((bm) => {
          bm.color.lerp(tmpColor, colorAlpha);
        });
      }
      winSillMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      shelfWoodMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      plinthMat.color.lerp(tmpColor.set(preset.isDarkSurface ? '#445A6F' : '#F1DFC2'), colorAlpha);
      plinthLowerMat.color.lerp(tmpColor.set(preset.isDarkSurface ? '#263344' : '#4E3B2E'), colorAlpha);
      surroundingGarden.updateColors(preset, colorAlpha);
      surroundingGarden.updateAmbient(tSec, preset, prefersReducedMotion);
      personalAnnex.animateCourtyard(tSec);
      rimMat.color.lerp(tmpColor.set(preset.isDarkSurface ? '#3E556B' : '#47627A'), colorAlpha);

      // ホバー中のスポット枠のみ滑らかにフェード表示
      (['communal', 'personal', 'lounge', 'courtyard'] as StudySpot[]).forEach((sp) => {
        const ring = hoverRings[sp];
        const isHov = hoveredSpot === sp && canControlRef.current;
        const pulse = isHov ? 0.55 + 0.25 * Math.sin(tSec * 4.5) : 0;
        ring.borderMat.opacity += (pulse - ring.borderMat.opacity) * (1 - Math.exp(-12 * dt));
        ring.fillMat.opacity = ring.borderMat.opacity * 0.14;
        ring.group.visible = ring.borderMat.opacity > 0.01;
      });
      contactShadowMat.opacity += ((preset.isDarkSurface ? 0.72 : 0.52) - contactShadowMat.opacity) * colorAlpha;
      studioFloorMat.uniforms.uCenterColor.value.lerp(
        tmpColor.set(preset.isDarkSurface ? '#425870' : '#E2E7EC'),
        colorAlpha
      );
      studioFloorMat.uniforms.uEdgeColor.value.lerp(tmpColor.set(preset.sceneBg), colorAlpha);
      studioFloorMat.uniforms.uOpacity.value +=
        ((preset.isDarkSurface ? 0.42 : 0.55) - studioFloorMat.uniforms.uOpacity.value) * colorAlpha;
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.lerp(tmpColor.set(preset.sceneBg), colorAlpha);
      }

      // ライティング＆マテリアル滑らかな補間
      hemiLight.color.lerp(tmpColor.set(preset.hemiSky), colorAlpha);
      hemiLight.groundColor.lerp(tmpColor.set(preset.hemiGround), colorAlpha);
      hemiLight.intensity += (preset.hemiIntensity - hemiLight.intensity) * colorAlpha;

      dirLight.color.lerp(tmpColor.set(preset.dirColor), colorAlpha);
      dirLight.intensity += (preset.dirIntensity - dirLight.intensity) * colorAlpha;
      dirLightPosTarget.set(
        isLowSunMode ? -13.5 : -11.5,
        isLowSunMode ? 9.2 : 14.5,
        isLowSunMode ? 7.2 : 8.5
      );
      if (dirLight.position.distanceToSquared(dirLightPosTarget) > 0.002) {
        dirLight.position.lerp(dirLightPosTarget, colorAlpha);
        shadowDirty = true;
      }
      fillLight.color.lerp(tmpColor.set(preset.fillColor), colorAlpha);
      fillLight.intensity += (preset.fillIntensity - fillLight.intensity) * colorAlpha;

      floorTopMat.color.lerp(tmpColor.set(preset.floorTop), colorAlpha);
      floorEdgeMat.color.lerp(tmpColor.set(preset.floorEdge), colorAlpha);
      backWallMat.color.lerp(tmpColor.set(preset.wallColor), colorAlpha);
      leftWallMat.color.lerp(tmpColor.set(preset.wallColor), colorAlpha);
      backTrimMat.color.lerp(tmpColor.set(preset.wallTrim), colorAlpha);
      leftTrimMat.color.lerp(tmpColor.set(preset.wallTrim), colorAlpha);
      studyRugMat.color.lerp(tmpColor.set(preset.studyRug), colorAlpha);
      loungeRugMat.color.lerp(tmpColor.set(preset.loungeRug), colorAlpha);
      gridMat.color.lerp(tmpColor.set(preset.gridColor), colorAlpha);
      gridMat.opacity += (preset.gridOpacity - gridMat.opacity) * colorAlpha;
      tableTopMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      tableEdgeMat.color.lerp(tmpColor.set(preset.tableEdge), colorAlpha);
      tableFrameMat.color.lerp(tmpColor.set(preset.tableFrame), colorAlpha);
      dividerMat.color.lerp(tmpColor.set(preset.divider), colorAlpha);
      sofaMat.color.lerp(tmpColor.set(preset.sofa), colorAlpha);
      sofaCushionMat.color.lerp(tmpColor.set(preset.cushion), colorAlpha);
      coffeeTableMat.color.lerp(tmpColor.set(preset.coffeeTable), colorAlpha);

      // ペンダント・フロアランプ・本棚ウォッシュライト
      for (let p = 0; p < pendantShadeMats.length; p += 1) {
        pendantShadeMats[p].emissiveIntensity +=
          (preset.pendantGlow * 0.14 - pendantShadeMats[p].emissiveIntensity) * colorAlpha;
        pendantBulbMats[p].emissiveIntensity +=
          (Math.max(0.22, preset.pendantGlow * 1.15) - pendantBulbMats[p].emissiveIntensity) *
          colorAlpha;
      }
      for (let p = 0; p < pendantLights.length; p += 1) {
        const targetInt = isLite ? preset.pendantGlow * 1.15 : preset.pendantGlow * 0.82;
        pendantLights[p].intensity += (targetInt - pendantLights[p].intensity) * colorAlpha;
      }
      const anyPaused = pIdx > 0;
      loungeLampLight.intensity +=
        ((anyPaused ? 1.12 : 0.78) * preset.loungeLampBoost - loungeLampLight.intensity) * colorAlpha;
      flShadeMat.emissiveIntensity +=
        ((anyPaused ? 1.1 : 0.72) * Math.max(0.10, preset.pendantGlow * 0.42) -
          flShadeMat.emissiveIntensity) *
        colorAlpha;
      flBulbMat.emissiveIntensity +=
        ((anyPaused ? 1.15 : 0.8) * Math.max(0.24, preset.pendantGlow * 1.25) -
          flBulbMat.emissiveIntensity) *
        colorAlpha;
      if (shelfWashLight) {
        shelfWashLight.intensity +=
          (preset.shelfWashBoost - shelfWashLight.intensity) * colorAlpha;
      }

      // 休憩スペースの湯気（ビルボード状にカメラ方向へ向け、柔らかく上昇）
      for (let s = 0; s < steamPuffs.length; s += 1) {
        const puff = steamPuffs[s];
        puff.visible = anyPaused;
        if (anyPaused) {
          puff.quaternion.copy(camera.quaternion);
          if (!prefersReducedMotion) {
            const cycle = (tSec * 0.42 + s * 0.33) % 1;
            puff.position.y = 0.54 + cycle * 0.36;
            puff.position.x = -0.06 + Math.sin(cycle * Math.PI * 2 + s) * 0.025;
            puff.scale.setScalar(0.65 + cycle * 0.95);
          }
        }
      }

      // 各デスク＆接地フィギュア更新
      let assignedDeskLights = 0;
      let anySeatMoving = false;
      for (let i = 0; i < desks.length; i += 1) {
        const d = desks[i];
        const m = memberById.get(d.studentId);
        const status = m?.status ?? 'idle';

        if (d.prevStatus !== status) {
          shadowDirty = true;
        }
        if (d.isMe && d.prevStatus === 'idle' && status === 'running' && !enterAnimRef.current.active) {
          enterAnimRef.current = { active: true, startMs: nowMs, studentId: d.studentId };
        }
        d.prevStatus = status;

        const isRunning = status === 'running';
        const isPaused = status === 'paused';
        const isOccupied = isRunning || isPaused;

        const nextBookCount = computeBookStackCount(m?.studyMinutes ?? 0);
        const nextGoal = Boolean(m?.goalReached);
        if (
          nextBookCount !== d.lastBookCount ||
          nextGoal !== d.lastGoalReached ||
          preset.isDarkSurface !== d.lastIsDark
        ) {
          const addedBooks =
            nextBookCount > d.lastBookCount ? Math.min(3, nextBookCount - d.lastBookCount) : 0;
          d.lastBookCount = nextBookCount;
          d.lastGoalReached = nextGoal;
          d.lastIsDark = preset.isDarkSurface;
          d.bookStackRuntime = rebuildBookStack(
            d.bookStackGroup,
            nextBookCount,
            d.isMe,
            nextGoal,
            preset.isDarkSurface,
            tabletopSurfaceY,
            {
              animateTopCount: !prefersReducedMotion ? addedBooks : 0,
              studentId: d.studentId,
              softParticleTex,
            }
          );
          if (!prefersReducedMotion && addedBooks > 0 && d.bookStackRuntime.topDropGroup) {
            d.bookDropProgress = 0;
            triggerBookBurst(d);
          } else {
            d.bookDropProgress = 1;
          }
          shadowDirty = true;
        }

        // 新刊ドロップ＆バウンス演出
        if (d.bookDropProgress < 1 && d.bookStackRuntime.topDropGroup) {
          d.bookDropProgress = Math.min(1, d.bookDropProgress + dt / 0.55);
          const p = d.bookDropProgress;
          const tg = d.bookStackRuntime.topDropGroup;
          if (p < 0.68) {
            const fallT = p / 0.68;
            const easedFall = 1 - Math.pow(1 - fallT, 3);
            tg.position.y = (1 - easedFall) * 0.42;
            tg.scale.set(1, 1, 1);
          } else {
            const bounceT = (p - 0.68) / 0.32;
            const squash = Math.sin(bounceT * Math.PI) * 0.14;
            tg.position.y = 0;
            tg.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
          }
          if (d.bookDropProgress >= 1) {
            tg.position.y = 0;
            tg.scale.set(1, 1, 1);
          }
        }

        // タップ時のぽよん揺れ演出
        if (d.bookWobbleTimer > 0) {
          d.bookWobbleTimer = Math.max(0, d.bookWobbleTimer - dt);
          const decay = d.bookWobbleTimer / 0.65;
          const wave = Math.sin((1 - decay) * Math.PI * 3.5) * 0.08 * decay;
          d.bookStackGroup.scale.set(1 - wave * 0.5, 1 + wave, 1 - wave * 0.5);
          if (d.bookWobbleTimer <= 0) {
            d.bookStackGroup.scale.set(1, 1, 1);
          }
        }

        // スパークルバースト更新
        if (d.bookBurstTimer > 0) {
          d.bookBurstTimer = Math.max(0, d.bookBurstTimer - dt);
          const ratio = d.bookBurstTimer / 0.65;
          for (let bi = 0; bi < d.bookBurstGroup.children.length; bi += 1) {
            const sp = d.bookBurstGroup.children[bi] as THREE.Sprite;
            const vel = d.bookBurstVelocities[bi];
            sp.position.x += vel.x * dt;
            sp.position.y += vel.y * dt;
            sp.position.z += vel.z * dt;
            vel.y -= 1.25 * dt;
            (sp.material as THREE.SpriteMaterial).opacity = Math.max(0, ratio * 0.95);
          }
          if (d.bookBurstTimer <= 0) {
            d.bookBurstGroup.visible = false;
          }
        }

        // 週間目標達成時のゴールドきらめきパーティクル
        if (
          !prefersReducedMotion &&
          d.bookStackRuntime.goalSparkles &&
          d.bookStackRuntime.goalSparkleBaseY
        ) {
          const pts = d.bookStackRuntime.goalSparkles;
          const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
          const baseYs = d.bookStackRuntime.goalSparkleBaseY;
          for (let si = 0; si < baseYs.length; si += 1) {
            const rise = ((tSec * 0.16 + si * 0.11 + d.seedIndex * 0.17) % 0.34);
            posAttr.setY(si, baseYs[si] + rise);
          }
          posAttr.needsUpdate = true;
          const mat = pts.material as THREE.PointsMaterial;
          mat.opacity = 0.42 + 0.34 * (0.5 + 0.5 * Math.sin(tSec * 2.4 + d.seedIndex));
        }

        d.accentStripMat.opacity = isRunning && m?.studySpot !== 'personal' ? 0.94 : isPaused ? 0.38 : 0.28;
        d.deskMatMeshMat.opacity = isRunning && m?.studySpot !== 'personal' ? 0.88 : 0.44;

        let lampAnimFactor = 1.0;
        if (ea.active && ea.studentId === d.studentId) {
          lampAnimFactor = enterProgress < 0.32 ? 0 : easeOutCubic((enterProgress - 0.32) / 0.28);
          anySeatMoving = true;
        }

        const isChairTransitioning =
          (d.currentZone === 'desk' && d.activity === 'standing-up') ||
          (d.targetZone === 'desk' && (d.activity === 'sitting-down' || d.activity === 'walking' || d.activity === 'turning'));
        const targetChairLocalZ = isChairTransitioning
          ? 0.18
          : isRunning && d.currentZone === 'desk' && m?.studySpot !== 'personal'
            ? -0.10
            : -0.18;
        if (Math.abs(targetChairLocalZ - d.chairGroup.position.z) > 0.003) {
          anySeatMoving = true;
        }
        d.chairGroup.position.z += (targetChairLocalZ - d.chairGroup.position.z) * (1 - Math.exp(-7.5 * dt));

        // 2F個人ルームの椅子も立ち上がり／着席に合わせて押し引き
        const prForChair = personalRooms.find((r) => r.studentId === d.studentId);
        if (prForChair) {
          const prChairTrans =
            (d.currentZone === 'personal' && d.activity === 'standing-up') ||
            (d.targetZone === 'personal' && (d.activity === 'sitting-down' || d.activity === 'walking' || d.activity === 'turning'));
          const prTargetZ =
            customizingDeskRef.current && d.isMe
              ? 0.38
              : prChairTrans
                ? 0.14
                : isRunning && d.currentZone === 'personal' && m?.studySpot === 'personal'
                  ? -0.18
                  : -0.26;
          prForChair.chairGroup.position.z +=
            (prTargetZ - prForChair.chairGroup.position.z) * (1 - Math.exp(-7.5 * dt));
        }

        // 他人の移動で絶対にずれない固定スロット割当（pausedOrderを完全廃止！）
        const loungeSlot = lounge.slots[d.seedIndex % lounge.slots.length];
        const courtyardSlot = personalAnnex.courtyardSlots[d.seedIndex % personalAnnex.courtyardSlots.length];
        const pr = prForChair;

        if (!isOccupied && d.avatarInitialized && !d.leaving) {
          if (prefersReducedMotion) {
            d.avatarInitialized = false;
            d.avatarGroup.visible = false;
            d.activity = 'seated-desk';
            d.waypoints = [];
            d.waypointIdx = 0;
            d.walkSpeedBlend = 0;
          } else {
            d.leaving = true;
            d.waypoints = buildDoorWalkPath(
              'leave',
              d.currentZone,
              d.seat,
              loungeSlot,
              courtyardSlot,
              personalAnnex.courtyardDeckY,
              pr,
              personalAnnex.stairWaypoints,
              personalAnnex.galleryWalkZ,
              doorWorldX,
              doorInnerZ,
              doorThresholdZ
            );
            d.waypointIdx = 0;
            d.activity = d.sitBlend > 0.15 ? 'leaving-stand' : 'leaving-walk';
            shadowDirty = true;
          }
        }

        const hideMyAvatarForEdit =
          (customizingDeskRef.current && d.isMe && d.currentZone === 'personal') ||
          (firstPersonModeRef.current && d.isMe);
        d.avatarGroup.visible = (isOccupied || d.leaving) && !hideMyAvatarForEdit;
        if (isOccupied || d.leaving) {
          const deskSeatPos = getDeskSeatWorldPos(d.seat);
          const desiredZone: AvatarZone = isPaused
            ? m?.studySpot === 'courtyard'
              ? 'courtyard'
              : 'lounge'
            : m?.studySpot === 'personal' && pr
              ? 'personal'
              : 'desk';
          const goalX =
            desiredZone === 'personal' && pr
              ? pr.seatWorldPos.x
              : desiredZone === 'courtyard'
                ? courtyardSlot.x
                : desiredZone === 'lounge'
                  ? loungeSlot.x
                  : deskSeatPos.x;
          const goalZ =
            desiredZone === 'personal' && pr
              ? pr.seatWorldPos.z
              : desiredZone === 'courtyard'
                ? courtyardSlot.z
                : desiredZone === 'lounge'
                  ? loungeSlot.z
                  : deskSeatPos.z;
          const goalRotY =
            desiredZone === 'personal' && pr
              ? pr.seatRotY
              : desiredZone === 'courtyard'
                ? courtyardSlot.rotationY
                : desiredZone === 'lounge'
                  ? loungeSlot.rotationY
                  : d.seat.rotationY;
          const goalSeatY =
            desiredZone === 'personal' && pr
              ? pr.seatY
              : desiredZone === 'courtyard'
                ? courtyardSlot.seatY
                : desiredZone === 'lounge'
                  ? loungeSlot.seatY
                  : 0.478;
          const goalGroundY =
            desiredZone === 'personal' && pr
              ? pr.floorY
              : desiredZone === 'courtyard'
                ? personalAnnex.courtyardDeckY
                : 0;

          if (isOccupied) {
            if (d.leaving) {
              d.leaving = false;
              d.targetZone = desiredZone;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              d.finalGroundY = goalGroundY;
              d.waypoints = buildFourZonePath(
                d.currentZone,
                desiredZone,
                d.seat,
                loungeSlot,
                courtyardSlot,
                personalAnnex.courtyardDeckY,
                pr,
                personalAnnex.stairWaypoints,
                personalAnnex.galleryWalkZ
              );
              d.waypointIdx = 0;
              d.activity = 'turning';
              shadowDirty = true;
            } else if (!d.avatarInitialized) {
              d.avatarInitialized = true;
              d.leaving = false;
              d.currentZone = desiredZone;
              d.targetZone = desiredZone;
              d.currentSeatY = goalSeatY;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              d.finalGroundY = goalGroundY;
              d.waypoints = [];
              d.waypointIdx = 0;
              d.walkSpeedBlend = 0;
              shadowDirty = true;

              if (!prefersReducedMotion) {
                d.currentAvatarX = doorWorldX;
                d.currentAvatarZ = doorThresholdZ;
                d.currentGroundY = 0;
                d.currentAvatarY = 0;
                d.currentAvatarRotY = 0;
                d.sitBlend = 0;
                d.activity = 'walking';
                d.waypoints = buildDoorWalkPath(
                  'enter',
                  desiredZone,
                  d.seat,
                  loungeSlot,
                  courtyardSlot,
                  personalAnnex.courtyardDeckY,
                  pr,
                  personalAnnex.stairWaypoints,
                  personalAnnex.galleryWalkZ,
                  doorWorldX,
                  doorInnerZ,
                  doorThresholdZ
                );
              } else {
                d.currentAvatarX = goalX;
                d.currentAvatarZ = goalZ;
                d.currentGroundY = goalGroundY;
                d.currentSeatY = goalSeatY;
                d.currentAvatarY = goalGroundY;
                d.currentAvatarRotY = goalRotY;
                d.sitBlend = 1;
                d.activity = desiredZone === 'lounge' || desiredZone === 'courtyard' ? 'seated-lounge' : 'seated-desk';
              }
            } else if (desiredZone !== d.targetZone) {
              // 自分が移動指定された時だけ遷移（他人は絶対に反応しない）
              d.targetZone = desiredZone;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              d.finalGroundY = goalGroundY;
              shadowDirty = true;

              if (prefersReducedMotion) {
                d.currentZone = desiredZone;
                d.currentAvatarX = goalX;
                d.currentAvatarZ = goalZ;
                d.currentGroundY = goalGroundY;
                d.currentSeatY = goalSeatY;
                d.currentAvatarY = goalGroundY;
                d.currentAvatarRotY = goalRotY;
                d.sitBlend = 1;
                d.waypoints = [];
                d.waypointIdx = 0;
                d.walkSpeedBlend = 0;
                d.activity = desiredZone === 'lounge' || desiredZone === 'courtyard' ? 'seated-lounge' : 'seated-desk';
              } else {
                const isMidWalk = d.activity === 'walking' || d.activity === 'turning';
                d.waypoints = buildFourZonePath(
                  d.currentZone,
                  desiredZone,
                  d.seat,
                  loungeSlot,
                  courtyardSlot,
                  personalAnnex.courtyardDeckY,
                  pr,
                  personalAnnex.stairWaypoints,
                  personalAnnex.galleryWalkZ,
                  isMidWalk
                    ? { x: d.currentAvatarX, y: d.currentGroundY, z: d.currentAvatarZ }
                    : undefined
                );
                d.waypointIdx = 0;
                d.activity = d.sitBlend > 0.15 ? 'standing-up' : 'turning';
              }
            }
          }

          // 立ち上がり座標は必ず「今のゾーン (d.currentZone)」から計算（ワープ／横滑り根絶！）
          const currentStand = getStandPosForZone(
            d.currentZone,
            d.seat,
            loungeSlot,
            courtyardSlot,
            personalAnnex.courtyardDeckY,
            pr
          );

          // ステートマシン更新（立ち上がり → その場ターン → 滑らかな経路歩行＋階段昇降 → 着席）
          let walkingOnStairs = false;
          let stairDirection = 0; // +1: 上り, -1: 下り
          if (d.activity === 'leaving-stand') {
            anySeatMoving = true;
            d.walkSpeedBlend = Math.max(0, d.walkSpeedBlend - dt * 4);
            d.sitBlend = Math.max(0, d.sitBlend - dt * 3.0);
            const stepAlpha = 1 - Math.exp(-6.5 * dt);
            d.currentAvatarX += (currentStand.x - d.currentAvatarX) * stepAlpha;
            d.currentAvatarZ += (currentStand.z - d.currentAvatarZ) * stepAlpha;
            if (d.sitBlend <= 0.01) {
              d.sitBlend = 0;
              d.activity = 'leaving-walk';
            }
          } else if (d.activity === 'leaving-walk') {
            anySeatMoving = true;
            const wp = d.waypoints[d.waypointIdx];
            if (!wp) {
              d.leaving = false;
              d.avatarInitialized = false;
              d.avatarGroup.visible = false;
              d.activity = 'seated-desk';
              d.waypoints = [];
              d.waypointIdx = 0;
              d.walkSpeedBlend = 0;
              shadowDirty = true;
            } else {
              walkingOnStairs = Boolean(wp.onStairs);
              stairDirection = walkingOnStairs ? (wp.y > d.currentGroundY ? 1 : -1) : 0;
              d.walkSpeedBlend = Math.min(1, d.walkSpeedBlend + dt * 4.5);
              const baseSpeed = walkingOnStairs ? 1.82 : 2.50;
              const speed = baseSpeed * (0.35 + 0.65 * d.walkSpeedBlend);
              const dx = wp.x - d.currentAvatarX;
              const dz = wp.z - d.currentAvatarZ;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.04) {
                const move = Math.min(dist, speed * dt);
                d.currentAvatarX += (dx / dist) * move;
                d.currentAvatarZ += (dz / dist) * move;
                const targetYaw = Math.atan2(-dx, -dz);
                d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, targetYaw, 1 - Math.exp(-11 * dt));
                d.walkPhase += dt * (walkingOnStairs ? 9.8 : 10.8) * (0.4 + 0.6 * d.walkSpeedBlend);
              }
              if (walkingOnStairs && Math.abs(d.currentAvatarX - STAIR_X) < 0.75) {
                const stairT = clamp((STAIR_Z_START - d.currentAvatarZ) / (STAIR_Z_START - STAIR_Z_END), 0, 1);
                d.currentGroundY = stairT * FLOOR_2_Y;
              } else {
                d.currentGroundY += (wp.y - d.currentGroundY) * (1 - Math.exp(-10 * dt));
              }
              if (dist <= 0.14) {
                d.waypointIdx += 1;
                if (d.waypointIdx >= d.waypoints.length) {
                  d.leaving = false;
                  d.avatarInitialized = false;
                  d.avatarGroup.visible = false;
                  d.activity = 'seated-desk';
                  d.waypoints = [];
                  d.waypointIdx = 0;
                  d.walkSpeedBlend = 0;
                  shadowDirty = true;
                }
              }
            }
          } else if (d.activity === 'standing-up') {
            anySeatMoving = true;
            d.walkSpeedBlend = Math.max(0, d.walkSpeedBlend - dt * 4);
            d.sitBlend = Math.max(0, d.sitBlend - dt * 3.0);
            const stepAlpha = 1 - Math.exp(-6.5 * dt);
            d.currentAvatarX += (currentStand.x - d.currentAvatarX) * stepAlpha;
            d.currentAvatarZ += (currentStand.z - d.currentAvatarZ) * stepAlpha;
            if (d.sitBlend <= 0.01) {
              d.sitBlend = 0;
              d.activity = 'turning';
            }
          } else if (d.activity === 'turning') {
            anySeatMoving = true;
            const wp = d.waypoints[d.waypointIdx];
            if (!wp) {
              d.activity = 'sitting-down';
            } else {
              const dx = wp.x - d.currentAvatarX;
              const dz = wp.z - d.currentAvatarZ;
              if (Math.hypot(dx, dz) < 0.08) {
                d.waypointIdx += 1;
                d.activity = 'walking';
              } else {
                const targetYaw = Math.atan2(-dx, -dz);
                d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, targetYaw, 1 - Math.exp(-12 * dt));
                let diff = targetYaw - d.currentAvatarRotY;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                if (Math.abs(diff) < 0.45) {
                  d.activity = 'walking';
                }
              }
            }
          } else if (d.activity === 'walking') {
            anySeatMoving = true;
            const wp = d.waypoints[d.waypointIdx];
            if (!wp) {
              d.activity = 'sitting-down';
            } else {
              walkingOnStairs = Boolean(wp.onStairs);
              stairDirection = walkingOnStairs ? (wp.y > d.currentGroundY ? 1 : -1) : 0;
              const isFinalApproach = d.waypointIdx === d.waypoints.length - 1;
              d.walkSpeedBlend = Math.min(1, d.walkSpeedBlend + dt * 4.0);
              const baseSpeed = walkingOnStairs ? 1.78 : 2.45;
              const dx = wp.x - d.currentAvatarX;
              const dz = wp.z - d.currentAvatarZ;
              const dist = Math.hypot(dx, dz);
              const decel = isFinalApproach ? clamp(dist / 0.55, 0.35, 1.0) : 1.0;
              const speed = baseSpeed * (0.35 + 0.65 * d.walkSpeedBlend) * decel;
              if (dist > 0.03) {
                const move = Math.min(dist, speed * dt);
                d.currentAvatarX += (dx / dist) * move;
                d.currentAvatarZ += (dz / dist) * move;
                const targetYaw = Math.atan2(-dx, -dz);
                d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, targetYaw, 1 - Math.exp(-10.5 * dt));
                d.walkPhase += dt * (walkingOnStairs ? 9.6 : 10.6) * (0.4 + 0.6 * d.walkSpeedBlend) * decel;
              }
              // 階段上は Z 位置から線形補間して段差ポップゼロで滑らかに昇降
              if (walkingOnStairs && Math.abs(d.currentAvatarX - STAIR_X) < 0.75) {
                const stairT = clamp((STAIR_Z_START - d.currentAvatarZ) / (STAIR_Z_START - STAIR_Z_END), 0, 1);
                d.currentGroundY = stairT * FLOOR_2_Y;
              } else {
                d.currentGroundY += (wp.y - d.currentGroundY) * (1 - Math.exp(-10 * dt));
              }
              const advanceDist = isFinalApproach ? 0.09 : 0.24;
              if (dist <= advanceDist) {
                d.waypointIdx += 1;
                if (d.waypointIdx >= d.waypoints.length) {
                  d.activity = 'sitting-down';
                }
              }
            }
          } else if (d.activity === 'sitting-down') {
            anySeatMoving = true;
            d.walkSpeedBlend = Math.max(0, d.walkSpeedBlend - dt * 5);
            const seatAlpha = 1 - Math.exp(-7.8 * dt);
            d.currentAvatarX += (d.finalGoalX - d.currentAvatarX) * seatAlpha;
            d.currentAvatarZ += (d.finalGoalZ - d.currentAvatarZ) * seatAlpha;
            d.currentGroundY += (d.finalGroundY - d.currentGroundY) * seatAlpha;
            d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, d.finalGoalRotY, seatAlpha);
            d.sitBlend = Math.min(1, d.sitBlend + dt * 2.9);
            if (d.sitBlend >= 0.99 && Math.hypot(d.finalGoalX - d.currentAvatarX, d.finalGoalZ - d.currentAvatarZ) < 0.03) {
              d.sitBlend = 1;
              d.currentZone = d.targetZone;
              d.currentAvatarX = d.finalGoalX;
              d.currentAvatarZ = d.finalGoalZ;
              d.currentGroundY = d.finalGroundY;
              d.currentSeatY = d.finalSeatY;
              d.currentAvatarRotY = d.finalGoalRotY;
              d.activity = d.targetZone === 'lounge' || d.targetZone === 'courtyard' ? 'seated-lounge' : 'seated-desk';
              if (!prefersReducedMotion) {
                spawnArrivalEmote(d.finalGoalX, d.finalGroundY, d.finalGoalZ);
              }
            }
          }

          d.currentAvatarY = d.currentGroundY;
          d.avatarGroup.position.set(d.currentAvatarX, d.currentAvatarY, d.currentAvatarZ);
          d.avatarGroup.rotation.y = d.currentAvatarRotY;

          // 関節ポーズ計算（滑らかなダンピングで硬さを解消）
          const r = d.rig;
          const seed = d.seedIndex * 1.73;
          const poseAlpha = prefersReducedMotion ? 1 : 1 - Math.exp(-10 * dt);
          const activeSeatY =
            d.activity === 'standing-up' || d.activity === 'leaving-stand'
              ? d.currentSeatY
              : d.activity === 'sitting-down'
                ? d.finalSeatY
                : d.currentSeatY;
          const localSeatedPelvisY = activeSeatY - d.currentGroundY + 0.062;
          const isLowBench = d.currentZone === 'lounge' || d.currentZone === 'courtyard';

          let targetPelvisY = STANDING_HIP_Y;
          let targetTorsoX = 0;
          let targetTorsoY = 0;
          let targetTorsoZ = 0;
          let targetHeadX = 0;
          let targetHeadY = 0;
          let targetHeadZ = 0;
          let targetLSx = 0;
          let targetLSz = -0.06;
          let targetLEx = 0.08;
          let targetRSx = 0;
          let targetRSz = 0.06;
          let targetREx = 0.08;
          let targetREy = 0;
          let targetLHx = 0;
          let targetLHz = 0;
          let targetLKx = 0;
          let targetRHx = 0;
          let targetRHz = 0;
          let targetRKx = 0;
          let targetTailX = 0.10;
          let targetTailZ = 0;

          if (d.activity === 'walking' || d.activity === 'leaving-walk') {
            const wp = d.walkPhase;
            const amp = 0.45 + 0.55 * d.walkSpeedBlend;
            const isClimbingUp = walkingOnStairs && stairDirection > 0;
            const isGoingDown = walkingOnStairs && stairDirection < 0;
            targetPelvisY = STANDING_HIP_Y + Math.abs(Math.sin(wp)) * (isClimbingUp ? 0.044 : 0.032) * amp;
            targetTorsoX = isClimbingUp ? -0.16 : isGoingDown ? 0.04 : -0.07 * amp;
            targetTorsoY = Math.sin(wp) * 0.072 * amp;
            targetTorsoZ = Math.cos(wp) * 0.025 * amp;
            targetHeadX = isClimbingUp ? -0.06 : isGoingDown ? 0.08 : -0.02;
            targetHeadY = -Math.sin(wp) * 0.038 * amp;
            targetHeadZ = -Math.cos(wp) * 0.014 * amp;
            const legSwing = isClimbingUp ? 0.78 : isGoingDown ? 0.52 : 0.62;
            const kneeLift = isClimbingUp ? 1.08 : isGoingDown ? 0.78 : 0.68;
            targetLHx = Math.sin(wp) * legSwing * amp;
            targetRHx = -Math.sin(wp) * legSwing * amp;
            targetLKx = -Math.max(0, Math.cos(wp)) * kneeLift * amp - 0.06;
            targetRKx = -Math.max(0, -Math.cos(wp)) * kneeLift * amp - 0.06;
            targetLSx = -Math.sin(wp) * (isClimbingUp ? 0.56 : 0.48) * amp;
            targetRSx = Math.sin(wp) * (isClimbingUp ? 0.56 : 0.48) * amp;
            targetLEx = 0.24 + Math.max(0, -Math.sin(wp)) * 0.34 * amp;
            targetREx = 0.24 + Math.max(0, Math.sin(wp)) * 0.34 * amp;
            targetTailX = 0.18 + Math.abs(Math.sin(wp)) * 0.16 * amp;
            targetTailZ = Math.cos(wp) * 0.14 * amp;
            r.heldPen.visible = false;
            r.heldMug.visible = false;
          } else {
            const isLoungePose =
              ((d.currentZone === 'lounge' || d.currentZone === 'courtyard') && d.activity !== 'sitting-down') ||
              ((d.targetZone === 'lounge' || d.targetZone === 'courtyard') && d.activity === 'sitting-down') ||
              d.activity === 'seated-lounge';
            const b = d.sitBlend;
            const breathe = prefersReducedMotion ? 0 : Math.sin(tSec * (isLoungePose ? 0.95 : 1.15) + seed);

            let seatTorsoX = -0.16 + breathe * 0.015;
            let seatHeadX = -0.24;
            let seatHeadY = 0;
            let seatLSx = 0.62;
            let seatLSz = -0.10;
            let seatLEx = 1.18;
            let seatRSx = 0.64;
            let seatRSz = 0.08;
            let seatREx = 1.18;
            let seatREy = 0;
            let seatLHx = 1.38 + (d.seedIndex % 2 === 0 ? 0.04 : -0.04);
            let seatRHx = 1.38 + (d.seedIndex % 2 === 0 ? -0.04 : 0.04);
            let seatLKx = -1.36;
            let seatRKx = -1.36;
            let seatLHz = -0.04;
            let seatRHz = 0.04;

            if (isLoungePose) {
              // 休憩ポーズ：リラックスした後傾＋時折マグカップを口元へ
              const sipCycle = (tSec * 0.12 + seed * 0.37) % 1;
              const sipLift =
                !prefersReducedMotion && sipCycle > 0.78 && sipCycle < 0.94
                  ? Math.sin(((sipCycle - 0.78) / 0.16) * Math.PI)
                  : 0;
              seatTorsoX = 0.13 + breathe * 0.018;
              seatHeadX = -0.02 + (prefersReducedMotion ? 0 : Math.sin(tSec * 0.55 + seed) * 0.04) - sipLift * 0.08;
              seatHeadY = prefersReducedMotion ? 0 : Math.sin(tSec * 0.35 + seed * 1.4) * 0.22;
              seatLSx = 0.26;
              seatLSz = -0.12;
              seatLEx = 0.68;
              seatRSx = 0.42 + sipLift * 0.36;
              seatRSz = 0.10;
              seatREx = 1.05 + sipLift * 0.34;
              seatLHx = isLowBench ? 1.62 : 1.48;
              seatRHx = isLowBench ? 1.62 : 1.48;
              seatLKx = isLowBench ? -1.26 : -1.16;
              seatRKx = isLowBench ? -1.26 : -1.16;
              seatLHz = -0.07;
              seatRHz = 0.07;
              targetTailX = 0.08;
              r.heldPen.visible = false;
              r.heldMug.visible = b > 0.65;
            } else {
              // 勉強ポーズ：自然な筆記ストローク＋時折顔を上げて考える仕草
              const lookCycle = (tSec * 0.10 + seed * 0.41) % 1;
              const lookUp =
                !prefersReducedMotion && lookCycle > 0.80 && lookCycle < 0.95
                  ? Math.sin(((lookCycle - 0.80) / 0.15) * Math.PI)
                  : 0;
              const writeActive = !prefersReducedMotion && lookUp < 0.2 ? 1 : 0;
              const writeSweep = Math.sin(tSec * 3.1 + seed) * 0.065 * writeActive;
              const writeBob = Math.cos(tSec * 6.2 + seed) * 0.032 * writeActive;
              const rowShift = Math.sin(tSec * 0.52 + seed) * 0.035 * writeActive;

              seatHeadX = -0.26 + lookUp * 0.22 + breathe * 0.015;
              seatHeadY = prefersReducedMotion ? 0 : Math.sin(tSec * 0.42 + seed * 2.1) * 0.08;
              seatRSx = 0.56 + rowShift;
              seatREx = 0.90 + writeBob;
              seatREy = writeSweep;
              targetTailX = 0.12 + breathe * 0.02;
              r.heldPen.visible = b > 0.65;
              r.heldMug.visible = false;
            }

            // 立ち上がり／着席時の前傾重心移動
            const transitionPitch = -0.20 * Math.sin(b * Math.PI);
            targetPelvisY = THREE.MathUtils.lerp(STANDING_HIP_Y, localSeatedPelvisY, b);
            targetTorsoX = THREE.MathUtils.lerp(0, seatTorsoX, b) + transitionPitch;
            targetHeadX = THREE.MathUtils.lerp(0, seatHeadX, b);
            targetHeadY = THREE.MathUtils.lerp(0, seatHeadY, b);
            targetLSx = THREE.MathUtils.lerp(0, seatLSx, b);
            targetLSz = THREE.MathUtils.lerp(-0.06, seatLSz, b);
            targetLEx = THREE.MathUtils.lerp(0.08, seatLEx, b);
            targetRSx = THREE.MathUtils.lerp(0, seatRSx, b);
            targetRSz = THREE.MathUtils.lerp(0.06, seatRSz, b);
            targetREx = THREE.MathUtils.lerp(0.08, seatREx, b);
            targetREy = THREE.MathUtils.lerp(0, seatREy, b);
            targetLHx = THREE.MathUtils.lerp(0, seatLHx, b);
            targetRHx = THREE.MathUtils.lerp(0, seatRHx, b);
            targetLKx = THREE.MathUtils.lerp(0, seatLKx, b);
            targetRKx = THREE.MathUtils.lerp(0, seatRKx, b);
            targetLHz = THREE.MathUtils.lerp(0, seatLHz, b);
            targetRHz = THREE.MathUtils.lerp(0, seatRHz, b);
          }

          r.pelvisPivot.position.y += (targetPelvisY - r.pelvisPivot.position.y) * poseAlpha;
          r.torsoPivot.rotation.x += (targetTorsoX - r.torsoPivot.rotation.x) * poseAlpha;
          r.torsoPivot.rotation.y += (targetTorsoY - r.torsoPivot.rotation.y) * poseAlpha;
          r.torsoPivot.rotation.z += (targetTorsoZ - r.torsoPivot.rotation.z) * poseAlpha;
          r.headPivot.rotation.x += (targetHeadX - r.headPivot.rotation.x) * poseAlpha;
          r.headPivot.rotation.y += (targetHeadY - r.headPivot.rotation.y) * poseAlpha;
          r.headPivot.rotation.z += (targetHeadZ - r.headPivot.rotation.z) * poseAlpha;
          r.leftShoulderPivot.rotation.x += (targetLSx - r.leftShoulderPivot.rotation.x) * poseAlpha;
          r.leftShoulderPivot.rotation.z += (targetLSz - r.leftShoulderPivot.rotation.z) * poseAlpha;
          r.leftElbowPivot.rotation.x += (targetLEx - r.leftElbowPivot.rotation.x) * poseAlpha;
          r.rightShoulderPivot.rotation.x += (targetRSx - r.rightShoulderPivot.rotation.x) * poseAlpha;
          r.rightShoulderPivot.rotation.z += (targetRSz - r.rightShoulderPivot.rotation.z) * poseAlpha;
          r.rightElbowPivot.rotation.x += (targetREx - r.rightElbowPivot.rotation.x) * poseAlpha;
          r.rightElbowPivot.rotation.y += (targetREy - r.rightElbowPivot.rotation.y) * poseAlpha;
          r.leftHipPivot.rotation.x += (targetLHx - r.leftHipPivot.rotation.x) * poseAlpha;
          r.leftHipPivot.rotation.z += (targetLHz - r.leftHipPivot.rotation.z) * poseAlpha;
          r.leftKneePivot.rotation.x += (targetLKx - r.leftKneePivot.rotation.x) * poseAlpha;
          r.rightHipPivot.rotation.x += (targetRHx - r.rightHipPivot.rotation.x) * poseAlpha;
          r.rightHipPivot.rotation.z += (targetRHz - r.rightHipPivot.rotation.z) * poseAlpha;
          r.rightKneePivot.rotation.x += (targetRKx - r.rightKneePivot.rotation.x) * poseAlpha;
          if (r.ponytailPivot) {
            r.ponytailPivot.rotation.x += (targetTailX - r.ponytailPivot.rotation.x) * poseAlpha;
            r.ponytailPivot.rotation.z += (targetTailZ - r.ponytailPivot.rotation.z) * poseAlpha;
          }
        } else {
          d.avatarInitialized = false;
          d.activity = 'seated-desk';
          d.waypoints = [];
          d.waypointIdx = 0;
        }

        const targetLamp = (isRunning && m?.studySpot !== 'personal' ? 1.0 : 0.0) * lampAnimFactor;
        d.lampIntensity += (targetLamp - d.lampIntensity) * (1 - Math.exp(-6.5 * dt));

        d.lampBulbMat.emissiveIntensity = d.lampIntensity * preset.lampBulbBoost;
        d.lampPoolMat.opacity = d.lampIntensity * preset.lampPoolBoost * (isLite ? 1.15 : 1.0);

        if (assignedDeskLights < deskLampLightPool.length && d.lampIntensity > 0.02) {
          const pl = deskLampLightPool[assignedDeskLights];
          pl.position.copy(d.lampWorldPos);
          pl.intensity = d.lampIntensity * preset.lampBoost;
          assignedDeskLights += 1;
        }
      }
      // 個人ルーム棟のリアルタイム装飾更新＆アニメーション
      for (let i = 0; i < personalRooms.length; i += 1) {
        const pr = personalRooms[i];
        const pm = memberById.get(pr.studentId);
        const prevSig = pr.lastSig;
        rebuildPersonalRoomCustomization(
          pr,
          pm,
          sharedVoxelUnitGeo,
          lampMetalMat,
          lampBrassMat,
          preset.isDarkSurface,
          onExternalItemLoaded
        );
        if (pr.lastSig !== prevSig) {
          shadowDirty = true;
        }
        if (!prefersReducedMotion && pr.animatedDecorNodes.length > 0) {
          updateDeskAnimatedNodes(pr.animatedDecorNodes, tSec + i * 0.65);
        }
        updatePersonalRoomPopIns(pr, dt);
      }
      const myEditRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
      if (myEditRoom) {
        updatePersonalRoomEditMarkers(
          myEditRoom,
          customizingDeskRef.current,
          selectedEditSlotRef.current ?? null,
          hoveredEditSlot,
          tSec
        );
      }

      // 玄関ドアの自動開閉アニメーション（いずれかのアバターがドア付近にいる間だけ開く）
      let someoneNearDoor = false;
      for (let i = 0; i < desks.length; i += 1) {
        const d = desks[i];
        if (!d.avatarGroup.visible) continue;
        if (Math.hypot(d.currentAvatarX - doorWorldX, d.currentAvatarZ - doorThresholdZ) < 1.35) {
          someoneNearDoor = true;
          break;
        }
      }
      const targetDoorAngle = someoneNearDoor ? -0.95 : 0;
      doorPivot.rotation.y += (targetDoorAngle - doorPivot.rotation.y) * (1 - Math.exp(-7.5 * dt));

      for (let lp = assignedDeskLights; lp < deskLampLightPool.length; lp += 1) {
        deskLampLightPool[lp].intensity = 0;
      }

      if (anySeatMoving && nowMs - lastShadowUpdateMs > (isLite ? 400 : 250)) {
        shadowDirty = true;
      }
      if (shadowDirty) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
        lastShadowUpdateMs = nowMs;
      }

      // 一人称モード：自分のアバターの目線にカメラを滑らかに追従（移動・階段昇降・着席/起立・旋回）
      if (isFpvNow) {
        if (!fpvAnchorOverride) {
          const myDesk = desks.find((d) => d.isMe) ?? desks[0];
          const myMember = myDesk ? memberById.get(myDesk.studentId) : undefined;
          const myActive =
            myDesk &&
            (myMember?.status === 'running' ||
              myMember?.status === 'paused' ||
              myDesk.leaving);

          if (myDesk && myActive) {
            myDesk.avatarGroup.updateMatrixWorld(true);
            myDesk.rig.headPivot.getWorldPosition(tmpFpvEye);
            tmpFpvEye.y += 0.14;

            if (lastFpvAvatarRotY !== null && activePointers.size === 0) {
              let dRot = myDesk.currentAvatarRotY - lastFpvAvatarRotY;
              while (dRot > Math.PI) dRot -= Math.PI * 2;
              while (dRot < -Math.PI) dRot += Math.PI * 2;
              fpYaw += dRot;
            }
            lastFpvAvatarRotY = myDesk.currentAvatarRotY;
          } else {
            const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
            if (myRoom) {
              tmpFpvEye.set(myRoom.seatWorldPos.x, FLOOR_2_Y + 1.24, myRoom.seatWorldPos.z);
            } else {
              tmpFpvEye.set(table.centerX, 1.28, table.centerZ + 1.4);
            }
            lastFpvAvatarRotY = null;
          }

          if (!fpPosInitialized) {
            fpPos.copy(tmpFpvEye);
            fpYaw = myDesk && myActive ? myDesk.currentAvatarRotY : 0;
            fpPitch = -0.10;
            fpPosInitialized = true;
          } else {
            fpPos.lerp(tmpFpvEye, 1 - Math.exp(-12 * dt));
          }
        } else {
          lastFpvAvatarRotY = null;
        }

        const cosP = Math.cos(fpPitch);
        camera.position.copy(fpPos);
        fpLookTarget.set(
          fpPos.x - Math.sin(fpYaw) * cosP,
          fpPos.y + Math.sin(fpPitch),
          fpPos.z - Math.cos(fpYaw) * cosP
        );
        camera.lookAt(fpLookTarget);
      } else {
        fpPosInitialized = false;
        fpvAnchorOverride = false;
        lastFpvAvatarRotY = null;
      }

      if (enableDofRef.current && !isFpvNow && renderer.capabilities.isWebGL2) {
        ensureDofTarget();
        if (dofTarget) {
          const editSharp = customizingDeskRef.current ? 0.25 : 1.0;
          dofMat.uniforms.uNear.value = camera.near;
          dofMat.uniforms.uFar.value = camera.far;
          dofMat.uniforms.uFocus.value = camDist;
          dofMat.uniforms.uAperture.value =
            clamp(0.0021 * Math.sqrt(currentZoom), 0.0016, 0.0036) * editSharp;
          dofMat.uniforms.uMaxBlur.value = 0.0066;
          dofMat.uniforms.uTiltStrength.value = 0.0026 * editSharp;
          dofMat.uniforms.uTapCount.value = dofLiteRef.current ? 10 : 24;
          renderer.setRenderTarget(dofTarget);
          renderer.clear(true, true, true);
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          renderer.render(dofPostScene, dofPostCam);
        } else {
          renderer.render(scene, camera);
        }
      } else {
        if (dofTarget || dofDepthTex) {
          if (dofTarget) {
            dofTarget.dispose();
            dofTarget = null;
          }
          if (dofDepthTex) {
            dofDepthTex.dispose();
            dofDepthTex = null;
          }
        }
        renderer.render(scene, camera);
      }

      // 頭上バッジ投影（セーフマージン制限＋同士の重なり自動回避）
      const projectedBadges: Array<{
        d: DeskRuntime;
        el: HTMLDivElement;
        px: number;
        py: number;
        z: number;
        visible: boolean;
      }> = [];
      for (let i = 0; i < desks.length; i += 1) {
        const d = desks[i];
        const el = badgeRefs.current.get(d.studentId);
        if (!el) continue;

        const m = memberById.get(d.studentId);
        const isOccupied = m?.status === 'running' || m?.status === 'paused';
        if (!isOccupied) {
          if (d.lastOpacity !== '0') {
            d.lastOpacity = '0';
            el.style.opacity = '0';
          }
          continue;
        }
        if (customizingDeskRef.current || (firstPersonModeRef.current && d.isMe)) {
          if (d.lastOpacity !== '0') {
            d.lastOpacity = '0';
            el.style.opacity = '0';
          }
          continue;
        }

        tmpProj.set(
          d.currentAvatarX,
          d.avatarGroup.position.y + d.rig.pelvisPivot.position.y + 0.94,
          d.currentAvatarZ
        );
        tmpProj.project(camera);

        const rawPx = (tmpProj.x * 0.5 + 0.5) * currentWidth;
        const rawPy = (-tmpProj.y * 0.5 + 0.5) * currentHeight;
        projectedBadges.push({
          d,
          el,
          px: clamp(rawPx, 52, Math.max(52, currentWidth - 82)),
          py: clamp(rawPy, 74, Math.max(74, currentHeight - 88)),
          z: tmpProj.z,
          visible: tmpProj.z <= 1 && tmpProj.z >= -1,
        });
      }

      // 同じソファ／近接席でネームプレート同士が重ならないよう上方向へ軽くオフセット
      for (let i = 0; i < projectedBadges.length; i += 1) {
        for (let j = i + 1; j < projectedBadges.length; j += 1) {
          const a = projectedBadges[i];
          const b = projectedBadges[j];
          if (!a.visible || !b.visible) continue;
          if (Math.abs(a.px - b.px) < 110 && Math.abs(a.py - b.py) < 44) {
            const lift = 46 - Math.abs(a.py - b.py);
            if (a.py <= b.py) {
              a.py = Math.max(74, a.py - lift);
            } else {
              b.py = Math.max(74, b.py - lift);
            }
          }
        }
      }

      for (let i = 0; i < projectedBadges.length; i += 1) {
        const item = projectedBadges[i];
        const px = Math.round(item.px * 2) / 2;
        const py = Math.round(item.py * 2) / 2;
        const nextTransform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`;
        const nextZ = String(Math.max(1, Math.min(40, Math.round((1 - item.z) * 20))));
        const nextOp = item.visible ? '1' : '0';
        if (nextTransform !== item.d.lastTransform) {
          item.d.lastTransform = nextTransform;
          item.el.style.transform = nextTransform;
        }
        if (nextZ !== item.d.lastZIndex) {
          item.d.lastZIndex = nextZ;
          item.el.style.zIndex = nextZ;
        }
        if (nextOp !== item.d.lastOpacity) {
          item.d.lastOpacity = nextOp;
          item.el.style.opacity = nextOp;
        }
      }

      // 休憩スペース固定ラベルは廃止（ノイズ削減）
    };

    const tick = (nowMs: number) => {
      rafId = 0;
      if (!isVisible || !isIntersecting || pausedRef.current || contextLost) return;
      if (isLite) {
        const anyBookAnimating = desks.some(
          (dr) => dr.bookDropProgress < 1 || dr.bookWobbleTimer > 0 || dr.bookBurstTimer > 0
        );
        const isInteracting =
          activePointers.size > 0 ||
          pressedKeys.size > 0 ||
          enterAnimRef.current.active ||
          anyBookAnimating ||
          Math.abs(targetAzimuth - azimuth) > 0.003 ||
          Math.abs(targetElevation - elevation) > 0.003 ||
          Math.abs(targetZoom - currentZoom) > 0.003 ||
          Math.abs((firstPersonModeRef.current ? FPV_FOV : CAMERA_FOV) - camera.fov) > 0.05 ||
          targetPanOffset.distanceToSquared(panOffset) > 0.0001;
        if (!isInteracting && nowMs - lastRenderMs < 32) {
          rafId = window.requestAnimationFrame(tick);
          return;
        }
      }
      lastRenderMs = nowMs;
      renderFrame(nowMs);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!rafId && isVisible && isIntersecting && !pausedRef.current && !contextLost) {
        lastMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    syncLoopRef.current = () => {
      if (pausedRef.current) stopLoop();
      else startLoop();
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      stopLoop();
      if (contextLostTimer === null) {
        contextLostTimer = window.setTimeout(() => {
          contextLostTimer = null;
          if (contextLost) {
            onWebGLUnsupportedRef.current?.();
          }
        }, 2500);
      }
    };
    const onContextRestored = () => {
      contextLost = false;
      if (contextLostTimer !== null) {
        window.clearTimeout(contextLostTimer);
        contextLostTimer = null;
      }
      shadowDirty = true;
      startLoop();
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    renderFrame(performance.now());
    startLoop();

    const resizeObserver = new ResizeObserver(() => {
      updateCameraFrustum();
      if (!pausedRef.current && !contextLost) renderFrame(performance.now());
    });
    resizeObserver.observe(container);

    const onVisibility = () => {
      isVisible = document.visibilityState === 'visible';
      if (isVisible) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isIntersecting = entries.some((entry) => entry.isIntersecting);
        if (isIntersecting) startLoop();
        else stopLoop();
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    return () => {
      sceneDisposed = true;
      bakedTintMats.clear();
      syncLoopRef.current = null;
      updateBulletinRef.current = null;
      updateRaceBoardRef.current = null;
      stopLoop();
      if (contextLostTimer !== null) {
        window.clearTimeout(contextLostTimer);
        contextLostTimer = null;
      }
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      disposeObjectTree(scene);
      envRenderTarget.dispose();
      pmremGenerator.dispose();
      if (dofTarget) dofTarget.dispose();
      if (dofDepthTex) dofDepthTex.dispose();
      dofGeo.dispose();
      dofMat.dispose();
      texturesToDispose.forEach((t) => t.dispose());
      renderer.forceContextLoss();
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [layoutKey, externalShellKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const preset = TIME_PRESETS[timeMode];
  const isDark = preset.isDarkSurface;

  return (
    <div
      className="relative isolate z-0 h-full w-full overflow-hidden select-none transition-[background] duration-700"
      style={{ background: preset.backdropGradient }}
    >
      {/* Three.js 透過フルブリード Canvas */}
      <div ref={containerRef} className="absolute inset-0 z-0" />

      {/* 頭上バッジ＋ホバー移動ガイド（isolate z-0 で完全隔離） */}
      <div className="pointer-events-none absolute inset-0 isolate z-0 overflow-hidden">
        {/* PCホバー時のみ表示する移動・アイテムツールチップ */}
        <div
          ref={hoverLabelRef}
          style={{ opacity: 0 }}
          className={`pointer-events-none absolute left-0 top-0 z-30 flex flex-col items-start rounded-xl px-2.5 py-1.5 shadow-[0_6px_20px_rgba(15,23,42,0.20)] transition-opacity duration-150 sm:backdrop-blur-md whitespace-nowrap ${
            isDark
              ? 'bg-[#1E293B]/95 text-slate-50 ring-1 ring-white/10'
              : 'bg-white/95 text-slate-900 ring-1 ring-slate-900/10'
          }`}
        >
          <span ref={hoverPrimaryRef} className="text-[11px] font-extrabold leading-tight" />
          <span
            ref={hoverSubRef}
            style={{ display: 'none' }}
            className={`mt-0.5 text-[9.5px] font-semibold leading-tight ${
              isDark ? 'text-slate-300' : 'text-slate-500'
            }`}
          />
        </div>

        {/* タッチ/モバイル用：ズーム中にアイテムをタップした際のツールチップピル */}
        {tappedItem && !customizingDesk && (
          <div className="pointer-events-none absolute inset-x-0 bottom-20 z-30 flex justify-center px-3">
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl px-3.5 py-2 shadow-[0_8px_24px_rgba(15,23,42,0.22)] sm:backdrop-blur-md ${
                isDark
                  ? 'bg-[#1E293B]/95 text-slate-50 ring-1 ring-white/12'
                  : 'bg-white/95 text-slate-900 ring-1 ring-slate-900/10'
              }`}
            >
              <div className="min-w-0 text-left">
                <p className="m-0 text-xs font-extrabold leading-tight truncate">{tappedItem.name}</p>
                <p
                  className={`m-0 mt-0.5 text-[10px] font-semibold leading-tight truncate ${
                    isDark ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {tappedItem.sub}
                </p>
              </div>
              {tappedItem.id && onInspectItem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const target = tappedItem;
                    if (!target.id) return;
                    clearTappedItem();
                    onInspectItem(target.id, {
                      ownerName: target.ownerName,
                      slotLabel: target.slotLabel,
                    });
                  }}
                  className="shrink-0 rounded-xl bg-[#3E5870] hover:bg-[#32485C] text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                >
                  詳しく見る
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearTappedItem();
                }}
                aria-label="閉じる"
                className={`shrink-0 grid size-6 place-items-center rounded-full cursor-pointer transition-colors ${
                  isDark ? 'hover:bg-white/12 text-slate-300' : 'hover:bg-slate-900/8 text-slate-500'
                }`}
              >
                ×
              </button>
            </div>
          </div>
        )}

        {displayMembers
          .filter((member) => member.status !== 'idle')
          .map((member) => {
            const isRunning = member.status === 'running';
            const isFocused = focusedStudentId === member.studentId;

            return (
              <div
                key={member.studentId}
                ref={(el) => {
                  if (el) badgeRefs.current.set(member.studentId, el);
                  else badgeRefs.current.delete(member.studentId);
                }}
                className="absolute left-0 top-0 flex flex-col items-center gap-1"
              >
                {!compact && !customizingDesk && !firstPersonMode && (Boolean(member.studyNote) || !isRunning || (isRunning && member.sourceApp === 'studyquest')) && (() => {
                  const isResting = !isRunning;
                  const isSqRunning = isRunning && member.sourceApp === 'studyquest';
                  const canEditMine = member.isMe && !isSqRunning && Boolean(onClickMyBubble);
                  const sticky = getStickyNotePalette(member.studentId);
                  const bubbleText = isSqRunning
                    ? member.studyNote
                      ? `Study Questで勉強中 · ${member.studyNote}`
                      : 'Study Questで勉強中'
                    : member.studyNote || 'ひと休み';
                  const bgHex = isSqRunning
                    ? isDark
                      ? '#114B46'
                      : '#CCFBF1'
                    : isResting
                      ? isDark
                        ? '#3B3424'
                        : '#FFF8E6'
                      : isDark
                        ? sticky.bgDark
                        : sticky.bg;
                  const floatDelay = `${(member.studentId.charCodeAt(0) % 5) * 0.45}s`;
                  const bubbleCls = isResting
                    ? `relative inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold leading-snug shadow-[0_6px_16px_rgba(15,23,42,0.14)] transition-all ${
                        isFocused ? 'max-w-[196px]' : 'max-w-[144px]'
                      } ${isDark ? 'text-amber-100' : 'text-amber-900'}`
                    : isSqRunning
                      ? `relative inline-flex items-center gap-1.5 rounded-2xl px-2.5 py-1 text-[10.5px] font-bold leading-snug shadow-[0_6px_18px_rgba(15,23,42,0.14)] break-words text-center transition-all ${
                          isFocused ? 'max-w-[216px]' : 'max-w-[164px]'
                        } ${isDark ? 'text-teal-50' : 'text-teal-950'}`
                      : `relative inline-flex items-center gap-1.5 rounded-2xl px-2.5 py-1 text-[10.5px] font-bold leading-snug shadow-[0_6px_18px_rgba(15,23,42,0.14)] break-words text-center transition-all ${
                          isFocused ? 'max-w-[196px]' : 'max-w-[144px]'
                        } ${isDark ? 'text-slate-50' : 'text-slate-800'}`;
                  const bubbleContent = (
                    <>
                      {isResting ? (
                        <Coffee size={10} className="shrink-0 opacity-80" aria-hidden="true" />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isSqRunning
                              ? '#14B8A6'
                              : member.isMe
                                ? '#2563EB'
                                : '#10B981',
                          }}
                        />
                      )}
                      <span className={isFocused ? 'line-clamp-2' : 'truncate'}>{bubbleText}</span>
                      {isResting ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 size-1.5 rounded-full"
                            style={{ backgroundColor: bgHex }}
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-2.5 left-1/2 translate-x-0.5 size-1 rounded-full opacity-90"
                            style={{ backgroundColor: bgHex }}
                          />
                        </>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 size-2 rotate-45 rounded-[1px]"
                          style={{ backgroundColor: bgHex }}
                        />
                      )}
                    </>
                  );
                  return (
                    <div
                      className="study-bubble-float mb-1"
                      style={{ animationDelay: floatDelay }}
                    >
                      {canEditMine ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClickMyBubble?.();
                          }}
                          title="ふきだしメモを編集"
                          style={{ backgroundColor: bgHex }}
                          className={`pointer-events-auto cursor-pointer hover:scale-105 active:scale-95 ${bubbleCls}`}
                        >
                          {bubbleContent}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectStudent(isFocused ? null : member.studentId);
                          }}
                          style={{ backgroundColor: bgHex }}
                          className={`pointer-events-auto cursor-pointer hover:scale-105 active:scale-95 ${bubbleCls}`}
                        >
                          {bubbleContent}
                        </button>
                      )}
                    </div>
                  );
                })()}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectStudent(isFocused ? null : member.studentId);
                  }}
                  className={`pointer-events-auto cursor-pointer transition-transform hover:scale-105 active:scale-95 shadow-[0_2px_10px_rgba(15,23,42,0.14)] sm:backdrop-blur-sm inline-flex items-center gap-1 rounded-full pl-0.5 pr-2 py-0.5 ${
                    isFocused ? 'ring-2 ring-blue-500/70' : ''
                  } ${
                    isDark
                      ? 'bg-[#1E293B]/92 sm:bg-[#1E293B]/84 text-slate-50'
                      : 'bg-white/94 sm:bg-white/88 text-slate-900'
                  }`}
                  title={`${member.displayName}にフォーカス`}
                >
                  <StudentAvatar
                    avatarUrl={member.avatarUrl}
                    icon={member.icon}
                    color={member.isMe ? '#0057FF' : member.color}
                    name={member.displayName}
                    size="xs"
                    shape="circle"
                    className={`!size-4.5 !text-[9px] !ring-2 ${
                      isRunning
                        ? member.isMe
                          ? '!ring-blue-500'
                          : '!ring-emerald-500'
                        : '!ring-amber-400'
                    }`}
                  />
                  <span className="max-w-[56px] truncate text-[10px] font-bold leading-none">
                    {member.displayName}
                  </span>
                  {compact && member.studyNote && (
                    <span
                      aria-hidden="true"
                      className="inline-block size-[7px] shrink-0 rounded-[2px] shadow-[0_1px_1px_rgba(15,23,42,0.2)]"
                      style={{
                        backgroundColor: getStickyNotePalette(member.studentId).dot,
                        transform: 'rotate(-8deg)',
                      }}
                      title="付箋メモあり"
                    />
                  )}
                  {!isFocused && isRunning && member.sourceApp === 'studyquest' && (
                    <span
                      className={`text-[10px] font-extrabold font-numbers tabular-nums leading-none ${
                        isDark ? 'text-teal-300' : 'text-teal-700'
                      }`}
                    >
                      {Math.max(0, Math.floor(member.liveElapsedSec / 60))}分
                    </span>
                  )}
                  {isFocused && (
                    isRunning ? (
                      <span
                        className={`text-[10px] font-extrabold font-numbers tabular-nums leading-none ${
                          member.sourceApp === 'studyquest'
                            ? isDark
                              ? 'text-teal-300'
                              : 'text-teal-700'
                            : isDark
                              ? member.isMe
                                ? 'text-blue-300'
                                : 'text-emerald-300'
                              : member.isMe
                                ? 'text-blue-700'
                                : 'text-emerald-700'
                        }`}
                      >
                        {formatTimerClock(member.liveElapsedSec)}
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] font-extrabold leading-none ${
                          isDark ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        休憩中
                      </span>
                    )
                  )}
                </button>
              </div>
            );
          })}
      </div>
    </div>
  );
}
