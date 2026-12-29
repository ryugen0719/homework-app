'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import StudentAvatar from '../StudentAvatar';
import { formatTimerClock } from '../../hooks/useLiveTimer';
import { formatDuration } from '../../lib/format-duration';
import { serializeAvatarConfig } from '../../lib/avatar-config';
import {
  updateDeskAnimatedNodes,
} from './deskItemBuilders';
import {
  buildPersonalRoomsAnnex,
  rebuildPersonalRoomCustomization,
} from './personalRoomBuilders';
import {
  buildArchitecturalTree,
  buildCantileverBalcony,
  buildCrescentMoon3D,
  buildDeskLamp,
  buildDistantTownscape,
  buildEntranceDoorCorner,
  buildFloorLamp,
  buildLowBookshelfDivider,
  buildMiniatureAvatar,
  buildMountainRidge,
  buildPendantLamp,
  buildSeatProps,
  buildSoloStudyBooths,
  buildVoxelPlant,
  createSharedAvatarAssets,
  createSoftBoxGeometry,
  rebuildBookStack,
  STANDING_HIP_Y,
  type VoxelAvatarRig,
} from './geometryBuilders';
import {
  createBirchWoodTexture,
  createClockFaceTexture,
  createContactShadowTexture,
  createFloorTexture,
  createLibraryBulletinTexture,
  createNotebookPageTexture,
  createRaceBoardTexture,
  createRadialGlowTexture,
  createRugTexture,
  createSoftParticleTexture,
  createSunbeamTexture,
  updateLibraryBulletinTexture,
  updateRaceBoardTexture,
  type LibraryBulletinData,
  type LibraryRaceBoardData,
} from './textures';
import {
  computeBookStackCount,
  computeRoomLayout,
  getJstClockParts,
  TIME_PRESETS,
  type CommunalSeatPosition,
  type StudyRoomMember,
  type StudyRoomTimeMode,
  type StudyRoomWeatherData,
} from './types';

export type CameraPresetId =
  | 'overview'
  | 'personal'
  | 'myroom'
  | 'race'
  | 'board'
  | 'table'
  | 'lounge'
  | 'window'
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
  weather?: StudyRoomWeatherData | null;
  boardSummary?: LibraryBulletinData;
  raceBoardData?: LibraryRaceBoardData;
  onClickRaceBoard?: () => void;
  onClickMyBubble?: () => void;
  onWebGLUnsupported?: () => void;
}

type AvatarActivity =
  | 'seated-desk'
  | 'seated-lounge'
  | 'standing-up'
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
  avatarInitialized: boolean;
  leaving: boolean;
  activity: AvatarActivity;
  targetZone: 'desk' | 'lounge' | 'personal';
  waypoints: WalkWaypoint[];
  waypointIdx: number;
  finalGoalX: number;
  finalGoalZ: number;
  finalGoalRotY: number;
  finalSeatY: number;
  targetSlotIdx: number;
  sitBlend: number;
  walkPhase: number;
  lastTransform: string;
  lastZIndex: string;
  lastOpacity: string;
}

function buildWalkPath(
  fromZone: 'desk' | 'lounge',
  toZone: 'desk' | 'lounge',
  seat: CommunalSeatPosition,
  slot: { x: number; z: number; rotationY: number; seatY: number },
  table: { centerX: number; width: number },
  lounge: { centerX: number; centerZ: number; elevation: number },
  loungeDeckLeft: number,
  stepCenterZ: number
): WalkWaypoint[] {
  const aisleX = (table.centerX + table.width / 2 + loungeDeckLeft) * 0.5;
  const deckH = lounge.elevation;
  const standDesk: WalkWaypoint = {
    x: seat.x + Math.sin(seat.rotationY) * 0.54,
    y: 0,
    z: seat.z + Math.cos(seat.rotationY) * 0.54,
  };
  const aisleTurn: WalkWaypoint = {
    x: aisleX,
    y: 0,
    z: seat.side === 'front' ? seat.z + 0.56 : seat.z - 0.56,
  };
  const stairBottom: WalkWaypoint = { x: loungeDeckLeft - 0.72, y: 0, z: stepCenterZ };
  const stairMid1: WalkWaypoint = { x: loungeDeckLeft - 0.42, y: 0.12, z: stepCenterZ, onStairs: true };
  const stairMid2: WalkWaypoint = { x: loungeDeckLeft - 0.14, y: 0.24, z: stepCenterZ, onStairs: true };
  const stairTop: WalkWaypoint = { x: loungeDeckLeft + 0.24, y: deckH, z: stepCenterZ, onStairs: true };
  const standLounge: WalkWaypoint = {
    x: slot.x - Math.sin(slot.rotationY) * 0.36,
    y: deckH,
    z: slot.z - Math.cos(slot.rotationY) * 0.36,
  };

  // 丸ローテーブルを回避してL字ソファ奥側へ回り込む中継点
  const needsCoffeeDetour = standLounge.z < lounge.centerZ - 0.42;
  const detourFront: WalkWaypoint = { x: lounge.centerX + 0.30, y: deckH, z: lounge.centerZ + 0.54 };
  const detourBack: WalkWaypoint = { x: lounge.centerX + 0.30, y: deckH, z: lounge.centerZ - 0.56 };

  if (fromZone === 'desk' && toZone === 'lounge') {
    const path: WalkWaypoint[] = [aisleTurn, stairBottom, stairMid1, stairMid2, stairTop];
    if (needsCoffeeDetour) {
      path.push(detourFront, detourBack);
    }
    path.push(standLounge);
    return path;
  }

  if (fromZone === 'lounge' && toZone === 'desk') {
    const path: WalkWaypoint[] = [];
    if (needsCoffeeDetour) {
      path.push(detourBack, detourFront);
    }
    path.push(stairTop, stairMid2, stairMid1, stairBottom, aisleTurn, standDesk);
    return path;
  }

  return [toZone === 'lounge' ? standLounge : standDesk];
}

function buildDoorWalkPath(
  direction: 'enter' | 'leave',
  zone: 'desk' | 'lounge',
  seat: CommunalSeatPosition,
  slot: { x: number; z: number; rotationY: number; seatY: number },
  table: { centerX: number; centerZ: number; width: number; depth: number },
  lounge: { centerX: number; centerZ: number; elevation: number },
  loungeDeckLeft: number,
  stepCenterZ: number,
  doorX: number,
  doorInnerZ: number,
  doorThresholdZ: number
): WalkWaypoint[] {
  const aisleX = (table.centerX + table.width / 2 + loungeDeckLeft) * 0.5;
  const frontCorridorZ = Math.min(
    doorInnerZ - 0.14,
    table.centerZ + table.depth / 2 + 1.02
  );
  const deckH = lounge.elevation;
  const standDesk: WalkWaypoint = {
    x: seat.x + Math.sin(seat.rotationY) * 0.54,
    y: 0,
    z: seat.z + Math.cos(seat.rotationY) * 0.54,
  };
  const seatAisleZ = seat.side === 'front' ? frontCorridorZ : seat.z - 0.56;
  const seatAisleTurn: WalkWaypoint = { x: aisleX, y: 0, z: seatAisleZ };
  const frontAisle: WalkWaypoint = { x: aisleX, y: 0, z: frontCorridorZ };
  const doorInner: WalkWaypoint = { x: doorX, y: 0, z: doorInnerZ };
  const doorExit: WalkWaypoint = { x: doorX, y: 0, z: doorThresholdZ };

  if (direction === 'enter') {
    const path: WalkWaypoint[] = [doorInner, frontAisle];
    if (seat.side === 'back') {
      path.push(seatAisleTurn);
    }
    path.push(standDesk);
    return path;
  }

  // direction === 'leave'
  if (zone === 'lounge') {
    const standLounge: WalkWaypoint = {
      x: slot.x - Math.sin(slot.rotationY) * 0.36,
      y: deckH,
      z: slot.z - Math.cos(slot.rotationY) * 0.36,
    };
    const stairBottom: WalkWaypoint = { x: loungeDeckLeft - 0.72, y: 0, z: stepCenterZ };
    const stairMid1: WalkWaypoint = { x: loungeDeckLeft - 0.42, y: 0.12, z: stepCenterZ, onStairs: true };
    const stairMid2: WalkWaypoint = { x: loungeDeckLeft - 0.14, y: 0.24, z: stepCenterZ, onStairs: true };
    const stairTop: WalkWaypoint = { x: loungeDeckLeft + 0.24, y: deckH, z: stepCenterZ, onStairs: true };
    const path: WalkWaypoint[] = [];
    if (standLounge.z < lounge.centerZ - 0.42) {
      path.push(
        { x: lounge.centerX + 0.30, y: deckH, z: lounge.centerZ - 0.56 },
        { x: lounge.centerX + 0.30, y: deckH, z: lounge.centerZ + 0.54 }
      );
    }
    path.push(stairTop, stairMid2, stairMid1, stairBottom, frontAisle, doorInner, doorExit);
    return path;
  }

  const leavePath: WalkWaypoint[] = [];
  if (seat.side === 'back') {
    leavePath.push(seatAisleTurn);
  }
  leavePath.push(frontAisle, doorInner, doorExit);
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
  weather = null,
  boardSummary,
  raceBoardData,
  onClickRaceBoard,
  onClickMyBubble,
  onWebGLUnsupported,
}: StudyRoom3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const badgeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const loungeLabelRef = useRef<HTMLDivElement | null>(null);

  const membersRef = useRef<StudyRoomMember[]>(members);
  const timeModeRef = useRef<StudyRoomTimeMode>(timeMode);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const enableDofRef = useRef<boolean>(enableDof);
  const dofLiteRef = useRef<boolean>(dofLite);
  const pausedRef = useRef<boolean>(paused);
  const customizingDeskRef = useRef<boolean>(customizingDesk);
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
    membersRef.current = members;
  }, [members]);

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
      members
        .map((m) => `${m.studentId}:${m.isMe ? 1 : 0}:${serializeAvatarConfig(m.avatarConfig)}`)
        .join('|'),
    [members]
  );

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
    renderer.toneMappingExposure = 1.08;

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
    const birchTex = createBirchWoodTexture();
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
      birchTex,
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

    const { platformW, platformD, table, lounge } = layout;
    const CAMERA_FOV = 30;
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.2, 200);

    // 3点ライティング（環境光は澄んだ陰影を保ち、夜は多灯ウォーム照明で明るく演出）
    const hemiLight = new THREE.HemisphereLight(
      initPreset.hemiSky,
      initPreset.hemiGround,
      initPreset.hemiIntensity
    );
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(initPreset.dirColor, initPreset.dirIntensity);
    dirLight.position.set(8.5, 13.5, 7.8);
    dirLight.castShadow = true;
    const shadowSize = isLite ? 512 : 1024;
    dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 40;
    const shadowBound = Math.max(platformW, platformD) * 0.68 + 2.2;
    dirLight.shadow.camera.left = -shadowBound;
    dirLight.shadow.camera.right = shadowBound;
    dirLight.shadow.camera.top = shadowBound;
    dirLight.shadow.camera.bottom = -shadowBound;
    dirLight.shadow.bias = -0.0007;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(initPreset.fillColor, initPreset.fillIntensity);
    fillLight.position.set(-9, 6.5, -5);
    fillLight.castShadow = false;
    scene.add(fillLight);

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    // 協調フェード用マテリアル登録リスト（4面壁すべて透過時のポップ現象を根絶）
    const backWallFadeMats: THREE.Material[] = [];
    const leftWallFadeMats: THREE.Material[] = [];
    const frontWallFadeMats: THREE.Material[] = [];
    const rightWallFadeMats: THREE.Material[] = [];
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

    // 共通マテリアル
    const floorTopMat = new THREE.MeshStandardMaterial({
      color: initPreset.floorTop,
      map: floorTex,
      roughness: 0.86,
      metalness: 0,
    });
    const floorEdgeMat = new THREE.MeshStandardMaterial({
      color: initPreset.floorEdge,
      roughness: 0.9,
    });
    const studyRugMat = new THREE.MeshStandardMaterial({
      color: initPreset.studyRug,
      map: rugTex,
      roughness: 0.96,
    });
    const loungeRugMat = new THREE.MeshStandardMaterial({
      color: initPreset.loungeRug,
      map: rugTex,
      roughness: 0.96,
    });
    // After School Library マット・ソフトローポリ統一マテリアル
    const tableTopMat = new THREE.MeshStandardMaterial({
      color: initPreset.tableTop,
      map: birchTex,
      roughness: 0.76,
      metalness: 0.0,
    });
    const tableEdgeMat = new THREE.MeshStandardMaterial({
      color: initPreset.tableEdge,
      roughness: 0.72,
      metalness: 0.02,
    });
    const tableFrameMat = new THREE.MeshStandardMaterial({
      color: initPreset.tableFrame,
      roughness: 0.62,
      metalness: 0.14,
    });
    const dividerMat = new THREE.MeshStandardMaterial({
      color: initPreset.divider,
      roughness: 0.86,
    });
    const lampMetalMat = new THREE.MeshStandardMaterial({
      color: '#536C80',
      roughness: 0.56,
      metalness: 0.16,
    });
    const lampBrassMat = new THREE.MeshStandardMaterial({
      color: '#C7AE86',
      roughness: 0.44,
      metalness: 0.36,
    });
    const beamMetalMat = new THREE.MeshStandardMaterial({
      color: '#536C80',
      roughness: 0.62,
      metalness: 0.14,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      color: '#FAF8F2',
      map: notebookTex,
      roughness: 0.92,
    });
    const skinCubeMat = new THREE.MeshStandardMaterial({
      color: '#FAF6F2',
      roughness: 0.74,
    });
    const sofaMat = new THREE.MeshStandardMaterial({
      color: initPreset.sofa,
      roughness: 0.92,
    });
    const sofaCushionMat = new THREE.MeshStandardMaterial({
      color: initPreset.cushion,
      roughness: 0.94,
    });
    const coffeeTableMat = new THREE.MeshStandardMaterial({
      color: initPreset.coffeeTable,
      map: birchTex,
      roughness: 0.76,
      metalness: 0.0,
    });
    const planterPotMat = new THREE.MeshStandardMaterial({
      color: '#E6DFD1',
      roughness: 0.84,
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
    const mugMat = new THREE.MeshStandardMaterial({
      color: '#FAF8F2',
      roughness: 0.46,
      metalness: 0.02,
    });

    // 1. ベース床台座（建築模型らしい2段エッジ＋控えめなシャドウベース）
    const floorSlab = new THREE.Mesh(
      new THREE.BoxGeometry(platformW, 0.28, platformD),
      floorTopMat
    );
    floorSlab.position.set(0, -0.14, 0);
    floorSlab.receiveShadow = true;
    roomGroup.add(floorSlab);

    const floorLip = new THREE.Mesh(
      new THREE.BoxGeometry(platformW - 0.18, 0.15, platformD - 0.18),
      floorEdgeMat
    );
    floorLip.position.set(0, -0.355, 0);
    roomGroup.add(floorLip);

    // 建築模型らしい角丸プリンス台座 ＋ 柔らかな接地シャドウ ＋ 境界のないシームレススタジオフロア
    const plinthMat = new THREE.MeshStandardMaterial({
      color: initPreset.isDarkSurface ? '#4C6275' : '#D6CEBE',
      roughness: 0.90,
      metalness: 0.0,
    });
    const dioramaPlinth = new THREE.Mesh(
      createSoftBoxGeometry(platformW + 0.48, 0.14, platformD + 0.48, 0.04),
      plinthMat
    );
    dioramaPlinth.position.set(0, -0.44, 0);
    dioramaPlinth.receiveShadow = true;
    roomGroup.add(dioramaPlinth);

    const doorstep = new THREE.Mesh(
      createSoftBoxGeometry(1.18, 0.10, 0.42, 0.02),
      plinthMat
    );
    doorstep.position.set(lounge.centerX + 0.12, -0.34, platformD / 2 + 0.16);
    doorstep.receiveShadow = true;
    roomGroup.add(doorstep);

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: initPreset.isDarkSurface ? 0.56 : 0.34,
      depthWrite: false,
    });
    const contactShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(platformW + 3.8, platformD + 3.8),
      contactShadowMat
    );
    contactShadowPlane.rotation.x = -Math.PI / 2;
    contactShadowPlane.position.y = -0.515;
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
    const studioFloorDisc = new THREE.Mesh(new THREE.CircleGeometry(18, 48), studioFloorMat);
    studioFloorDisc.rotation.x = -Math.PI / 2;
    studioFloorDisc.position.y = -0.52;
    studioFloorDisc.renderOrder = -3;
    roomGroup.add(studioFloorDisc);

    // 細い建築グリッド線
    const gridPoints: number[] = [];
    const gStep = 0.95;
    const gxHalf = platformW / 2 - 0.24;
    const gzHalf = platformD / 2 - 0.24;
    for (let x = -gxHalf; x <= gxHalf + 0.01; x += gStep) {
      gridPoints.push(x, 0.012, -gzHalf, x, 0.012, gzHalf);
    }
    for (let z = -gzHalf; z <= gzHalf + 0.01; z += gStep) {
      gridPoints.push(-gxHalf, 0.012, z, gxHalf, 0.012, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: initPreset.gridColor,
      transparent: true,
      opacity: initPreset.gridOpacity,
    });
    roomGroup.add(new THREE.LineSegments(gridGeo, gridMat));

    // 大テーブルエリアマット（休憩スペースは小上がりウッドステージへ昇格）
    const studyRug = new THREE.Mesh(
      new THREE.BoxGeometry(table.width + 0.92, 0.014, table.depth + 1.66),
      studyRugMat
    );
    studyRug.position.set(table.centerX, 0.007, table.centerZ);
    studyRug.receiveShadow = true;
    roomGroup.add(studyRug);

    // 小上がりウッドラウンジ床（+0.36m）＋ダーク蹴込み＋フット間接光ライン＋2段ステップ
    const loungeDeckW = lounge.width + 0.30;
    const loungeDeckD = lounge.depth + 0.42;
    const loungeDeckLeft = lounge.centerX - loungeDeckW / 2;
    const deckH = lounge.elevation;

    const deckToeKick = new THREE.Mesh(
      new THREE.BoxGeometry(loungeDeckW - 0.14, 0.08, loungeDeckD - 0.14),
      floorEdgeMat
    );
    deckToeKick.position.set(lounge.centerX, 0.04, lounge.centerZ);
    deckToeKick.receiveShadow = true;
    roomGroup.add(deckToeKick);

    const deckSlab = new THREE.Mesh(
      new THREE.BoxGeometry(loungeDeckW, deckH - 0.08, loungeDeckD),
      tableTopMat
    );
    deckSlab.position.set(lounge.centerX, 0.08 + (deckH - 0.08) / 2, lounge.centerZ);
    deckSlab.castShadow = true;
    deckSlab.receiveShadow = true;
    roomGroup.add(deckSlab);

    const deckEdgeTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.032, loungeDeckD + 0.01),
      tableEdgeMat
    );
    deckEdgeTrim.position.set(loungeDeckLeft, deckH - 0.016, lounge.centerZ);
    roomGroup.add(deckEdgeTrim);

    const stepLedMat = new THREE.MeshStandardMaterial({
      color: '#FFF4DC',
      emissive: new THREE.Color('#FFD699'),
      emissiveIntensity: Math.max(0.08, initPreset.pendantGlow * 0.85),
      roughness: 0.4,
    });
    const stepLedStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.016, loungeDeckD - 0.24),
      stepLedMat
    );
    stepLedStrip.position.set(loungeDeckLeft + 0.06, 0.072, lounge.centerZ);
    roomGroup.add(stepLedStrip);

    // 2段ウッドステップ（手前側の境界：+0.12m → +0.24m → 小上がり+0.36m）
    const stepWidthZ = 1.12;
    const stepCenterZ = lounge.centerZ + 1.06;
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, stepWidthZ), tableTopMat);
    step1.position.set(loungeDeckLeft - 0.28, 0.06, stepCenterZ);
    step1.castShadow = true;
    step1.receiveShadow = true;
    roomGroup.add(step1);
    const step1Edge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, stepWidthZ + 0.01), tableEdgeMat);
    step1Edge.position.set(loungeDeckLeft - 0.56, 0.11, stepCenterZ);
    roomGroup.add(step1Edge);

    const step2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, stepWidthZ), tableTopMat);
    step2.position.set(loungeDeckLeft - 0.14, 0.12, stepCenterZ);
    step2.castShadow = true;
    step2.receiveShadow = true;
    roomGroup.add(step2);
    const step2Edge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, stepWidthZ + 0.01), tableEdgeMat);
    step2Edge.position.set(loungeDeckLeft - 0.28, 0.23, stepCenterZ);
    roomGroup.add(step2Edge);

    // 小上がり上のラウンジラグ
    const loungeRug = new THREE.Mesh(
      new THREE.BoxGeometry(lounge.width - 0.16, 0.018, lounge.depth - 0.22),
      loungeRugMat
    );
    loungeRug.position.set(lounge.centerX + 0.06, deckH + 0.009, lounge.centerZ);
    loungeRug.receiveShadow = true;
    roomGroup.add(loungeRug);

    // 2. L字型カットアウェイ建築壁（壁・本棚・時計・窓・額縁すべて協調フェード）
    const wallH = 2.68;
    const wallThick = 0.16;

    const backWallMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.wallColor, roughness: 0.92 })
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
      new THREE.MeshStandardMaterial({ color: initPreset.wallColor, roughness: 0.92 })
    );
    const leftTrimMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.wallTrim, roughness: 0.84 })
    );

    const backWallGroup = new THREE.Group();
    const backWallZ = -platformD / 2 + wallThick / 2;
    backWallGroup.position.set(0, 0, backWallZ);
    roomGroup.add(backWallGroup);

    // 本物のくり抜き大窓（4枚の構造パネル＋厚みのあるリビール＋白木出窓シル＋外ベランダ）
    const winW = Math.min(4.8, table.width * 0.74);
    const winH = 1.48;
    const winX = table.centerX - 0.15;
    const winY = 1.56;
    const winBottom = winY - winH / 2;
    const winTop = winY + winH / 2;
    const winLeft = winX - winW / 2;
    const winRight = winX + winW / 2;

    const addBackWallPanel = (w: number, h: number, cx: number, cy: number) => {
      if (w <= 0.01 || h <= 0.01) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallThick), backWallMat);
      m.position.set(cx, cy, 0);
      m.receiveShadow = true;
      m.castShadow = true;
      backWallGroup.add(m);
    };
    const leftEdgeX = -platformW / 2;
    const rightEdgeX = platformW / 2;
    // 左袖壁 / 右袖壁 / 窓下腰壁 / 窓上垂れ壁
    addBackWallPanel(winLeft - leftEdgeX, wallH, (leftEdgeX + winLeft) / 2, wallH / 2);
    addBackWallPanel(rightEdgeX - winRight, wallH, (winRight + rightEdgeX) / 2, wallH / 2);
    addBackWallPanel(winW, winBottom, winX, winBottom / 2);
    addBackWallPanel(winW, wallH - winTop, winX, (winTop + wallH) / 2);

    const backBaseboard = new THREE.Mesh(
      new THREE.BoxGeometry(platformW, 0.12, wallThick + 0.04),
      backTrimMat
    );
    backBaseboard.position.set(0, 0.06, 0.02);
    backWallGroup.add(backBaseboard);

    const backCap = new THREE.Mesh(
      new THREE.BoxGeometry(platformW + 0.04, 0.06, wallThick + 0.04),
      backTrimMat
    );
    backCap.position.set(0, wallH + 0.03, 0);
    backWallGroup.add(backCap);

    // くり抜き窓の額縁リビール（上・左・右）＋白木出窓ウィンドウシル＋ミニ小物
    const frameThick = 0.062;
    const revealD = wallThick + 0.06;
    const wfTop = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.12, frameThick, revealD), backTrimMat);
    wfTop.position.set(winX, winTop + 0.008, 0.01);
    wfTop.castShadow = true;
    backWallGroup.add(wfTop);

    for (const sx of [winLeft - 0.012, winRight + 0.012]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.056, winH + frameThick, revealD), backTrimMat);
      jamb.position.set(sx, winY, 0.01);
      jamb.castShadow = true;
      backWallGroup.add(jamb);
    }

    const winSillMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableTop, map: birchTex, roughness: 0.62 })
    );
    const wfBot = new THREE.Mesh(
      new THREE.BoxGeometry(winW + 0.24, 0.068, wallThick + 0.20),
      winSillMat
    );
    wfBot.position.set(winX, winBottom - 0.01, 0.08);
    wfBot.castShadow = true;
    wfBot.receiveShadow = true;
    backWallGroup.add(wfBot);

    // 出窓台の上の小さな本スタック＆ミニ鉢植え
    const sillBookA = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.042, 0.18),
      registerFadeMat(backWallFadeMats, new THREE.MeshStandardMaterial({ color: '#3B82F6', roughness: 0.72 }))
    );
    sillBookA.position.set(winLeft + 0.36, winBottom + 0.045, 0.10);
    sillBookA.rotation.y = 0.08;
    backWallGroup.add(sillBookA);
    const sillBookB = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.036, 0.16),
      registerFadeMat(backWallFadeMats, new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 }))
    );
    sillBookB.position.set(winLeft + 0.35, winBottom + 0.084, 0.10);
    sillBookB.rotation.y = -0.1;
    backWallGroup.add(sillBookB);

    const sillPot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.042, 0.088, 12),
      registerFadeMat(backWallFadeMats, new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.74 }))
    );
    sillPot.position.set(winRight - 0.30, winBottom + 0.068, 0.10);
    backWallGroup.add(sillPot);
    const sillLeaf = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.072, 0),
      registerFadeMat(backWallFadeMats, new THREE.MeshStandardMaterial({ color: '#3F9471', roughness: 0.78 }))
    );
    sillLeaf.position.set(winRight - 0.30, winBottom + 0.145, 0.10);
    backWallGroup.add(sillLeaf);

    // 繊細なサッシ格子（くり抜き開口の奥行き内に納める）
    for (const mx of [-winW / 6, winW / 6]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.042, winH, 0.046), backTrimMat);
      mullion.position.set(winX + mx, winY, 0.01);
      mullion.castShadow = true;
      backWallGroup.add(mullion);
    }
    const hMullion = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.034, 0.042), backTrimMat);
    hMullion.position.set(winX, winY + 0.12, 0.01);
    backWallGroup.add(hMullion);

    // 外壁側（-Z）に張り出すミニウッドベランダ
    const balDeckMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableTop, map: birchTex, roughness: 0.68 })
    );
    const balRailMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableFrame, roughness: 0.56, metalness: 0.2 })
    );
    const balPotMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.8 })
    );
    const balLeafMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#3F9471', roughness: 0.82 })
    );
    const balcony = buildCantileverBalcony(
      winW + 0.56,
      balDeckMat,
      balRailMat,
      balPotMat,
      balLeafMat
    );
    balcony.position.set(winX, winBottom - 0.14, -wallThick / 2 - 0.28);
    backWallGroup.add(balcony);

    // --- WebGL ステンシルポータル（窓開口だけに実3D屋外風景を描画） ---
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
    windowPortalMask.position.set(winX, winY, -0.01);
    windowPortalMask.renderOrder = 10;
    backWallGroup.add(windowPortalMask);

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
          farMtn: '#A07488',
          midMtn: '#6E5575',
          treeA: '#3A4B4E',
          treeB: '#4E625D',
          trunk: '#4E4140',
          cloud: '#FFE0C4',
          cloudOp: 0.72,
          starOp: 0.0,
          moonOp: 0.0,
          sunOp: 0.95,
        };
      }
      if (p.mode === 'dawn') {
        return {
          farMtn: '#96A9C9',
          midMtn: '#6E85A8',
          treeA: '#496E68',
          treeB: '#5E887E',
          trunk: '#6C5E56',
          cloud: '#FFF1EB',
          cloudOp: 0.68,
          starOp: 0.0,
          moonOp: 0.0,
          sunOp: 0.75,
        };
      }
      return {
        farMtn: '#93B2D4',
        midMtn: '#7092B6',
        treeA: '#3E8769',
        treeB: '#58A482',
        trunk: '#786250',
        cloud: '#FFFFFF',
        cloudOp: 0.76,
        starOp: 0.0,
        moonOp: 0.0,
        sunOp: p.mode === 'morning' ? 0.6 : 0.0,
      };
    };

    const initExt = getExteriorColors(initPreset);
    const exteriorGroup = new THREE.Group();
    const farSkyGroup = new THREE.Group();
    const farTerrainGroup = new THREE.Group();
    exteriorGroup.add(farSkyGroup);
    exteriorGroup.add(farTerrainGroup);
    roomGroup.add(exteriorGroup);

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
          ultraBase: '#AE7D94', ultraRim: '#FFCCA0', ultraMist: '#E6A89E',
          farBase: '#876282', farRim: '#F2AE8F', farMist: '#C28A91',
          midBase: '#5B4666', midRim: '#C48B8E', midMist: '#8A6980',
          water: '#7A5F7D', glint: '#FFE0B0',
          townBody: '#52425C', townRoof: '#3E3247', townWin: '#FFE4A8',
          townBridge: '#4C3E57', townTower: '#614F6E', trainBody: '#2E2538', trainWin: '#FFF2C8',
        };
      }
      if (p.mode === 'dawn') {
        return {
          ultraBase: '#9DB0CE', ultraRim: '#FFE0D4', ultraMist: '#DCE0EB',
          farBase: '#7D95B8', farRim: '#EBD0CC', farMist: '#B7C5DB',
          midBase: '#5D7599', midRim: '#B9BFD4', midMist: '#8C9EBA',
          water: '#9EB4D1', glint: '#FFF0E6',
          townBody: '#7B8CA8', townRoof: '#61718C', townWin: '#FFE8B8',
          townBridge: '#6C7D99', townTower: '#7B8DA8', trainBody: '#485670', trainWin: '#FFF5D6',
        };
      }
      return {
        ultraBase: '#A8C4E0', ultraRim: '#ECF5FF', ultraMist: '#DCEBFF',
        farBase: '#84A8CE', farRim: '#D8EBFF', farMist: '#BED7F0',
        midBase: '#638AB3', midRim: '#B0CFE8', midMist: '#94B6D6',
        water: '#7FAFD9', glint: '#FFFFFF',
        townBody: '#CBD7E6', townRoof: '#8FA3BC', townWin: '#9BB7D4',
        townBridge: '#B6C4D6', townTower: '#9FB2C9', trainBody: '#4A6382', trainWin: '#E8F2FC',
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
    winGlassSheen.position.set(winX, winY, 0.028);
    winGlassSheen.renderOrder = 17;
    backWallGroup.add(winGlassSheen);

    // 窓から室内へ斜めに差し込む光の帯（サンビーム renderOrder = 20）
    const sunbeamMat = new THREE.MeshBasicMaterial({
      color: initPreset.sunbeamColor,
      map: sunbeamTex,
      transparent: true,
      opacity: initPreset.sunbeamOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sunbeamGroup = new THREE.Group();
    sunbeamGroup.position.set(winX, winY - 0.1, -platformD / 2 + wallThick + 0.05);
    const beamLen = 3.6;
    for (const bx of [-winW * 0.24, winW * 0.20]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(winW * 0.36, beamLen), sunbeamMat);
      shaft.position.set(bx + 0.35, -0.78, 1.48);
      shaft.rotation.x = -Math.PI * 0.33;
      shaft.rotation.z = -0.14;
      shaft.renderOrder = 20;
      sunbeamGroup.add(shaft);
    }
    roomGroup.add(sunbeamGroup);

    // 背面壁の右側：ビルトイン本棚（小上がり床 +0.36m へ接地・壁上端と揃う高さ）
    const shelfW = 2.08;
    const shelfH = 1.88;
    const shelfCenterX = lounge.centerX + 0.14;
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(shelfCenterX, deckH, wallThick / 2 + 0.17);
    backWallGroup.add(shelfGroup);

    const shelfBack = new THREE.Mesh(new THREE.BoxGeometry(shelfW, shelfH, 0.06), backInnerMat);
    shelfBack.position.set(0, shelfH / 2, -0.13);
    shelfGroup.add(shelfBack);
    for (const sx of [-shelfW / 2, shelfW / 2]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.07, shelfH, 0.30), backTrimMat);
      side.position.set(sx, shelfH / 2, 0);
      side.castShadow = true;
      shelfGroup.add(side);
    }
    const shelfBookColors = ['#536C80', '#829E91', '#C48F65', '#DCE8EF', '#9BB2C2', '#B87B6C', '#E8DFCE'];
    const shelfBookRecords: Array<{ x: number; y: number; bw: number; bh: number; color: string; tilt?: number }> = [];
    for (let row = 0; row < 4; row += 1) {
      const py = 0.08 + row * 0.43;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(shelfW, 0.05, 0.30), backTrimMat);
      plank.position.set(0, py, 0);
      plank.castShadow = true;
      shelfGroup.add(plank);

      if (row < 3) {
        let bx = -shelfW / 2 + 0.16;
        let bIdx = row * 7;
        while (bx < shelfW / 2 - 0.22) {
          if (bIdx % 5 === 4) bx += 0.16;
          const bw = 0.068 + ((bIdx * 3) % 3) * 0.015;
          const bh = 0.23 + ((bIdx * 5) % 4) * 0.032;
          const tilt = bIdx % 7 === 3 ? 0.12 : bIdx % 9 === 5 ? -0.09 : 0;
          shelfBookRecords.push({
            x: bx,
            y: py + 0.025 + bh / 2,
            bw,
            bh,
            color: shelfBookColors[bIdx % shelfBookColors.length],
            tilt,
          });
          bx += bw + 0.018;
          bIdx += 1;
        }
      }
    }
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
        sDummy.position.set(rec.x, rec.y, 0.01);
        sDummy.rotation.set(0, 0, rec.tilt || 0);
        sDummy.scale.set(rec.bw, rec.bh, 0.2);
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
    // 本棚の温かい間接ウォッシュライト（モバイルはシェーダー負荷軽減のため省略）
    let shelfWashLight: THREE.PointLight | null = null;
    if (!isLite) {
      shelfWashLight = new THREE.PointLight('#FFD9A6', initPreset.shelfWashBoost, 4.4, 2);
      shelfWashLight.position.set(shelfCenterX, deckH + 1.62, -platformD / 2 + wallThick + 0.75);
      shelfWashLight.castShadow = false;
      roomGroup.add(shelfWashLight);
    }

    // 背面壁の実時刻ミニ壁掛け時計（窓と本棚のちょうど中央に動的配置）
    const winRightEdge = winX + winW / 2;
    const shelfLeftEdge = shelfCenterX - shelfW / 2;
    const clockX = (winRightEdge + shelfLeftEdge) / 2;
    const clockGroup = new THREE.Group();
    clockGroup.position.set(clockX, 1.98, wallThick / 2 + 0.04);
    backWallGroup.add(clockGroup);

    const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.055, 16), winSillMat);
    clockRim.rotation.x = Math.PI / 2;
    clockGroup.add(clockRim);
    // 背面壁の時計（目盛り付きテクスチャ＋環境光で自然に馴染む StandardMaterial）
    const clockFaceMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FAF8F2',
        map: clockFaceTex,
        roughness: 0.88,
      })
    );
    const clockFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16),
      clockFaceMat
    );
    clockFace.rotation.x = Math.PI / 2;
    clockFace.rotation.y = Math.PI / 2;
    clockGroup.add(clockFace);
    const clockHandMat = registerFadeMat(
      backWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#536C80', roughness: 0.72 })
    );
    const hourHandPivot = new THREE.Group();
    hourHandPivot.position.z = 0.032;
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.115, 0.01), clockHandMat);
    hourHand.position.y = 0.052;
    hourHandPivot.add(hourHand);
    clockGroup.add(hourHandPivot);
    const minHandPivot = new THREE.Group();
    minHandPivot.position.z = 0.038;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.16, 0.01), clockHandMat);
    minHand.position.y = 0.075;
    minHandPivot.add(minHand);
    clockGroup.add(minHandPivot);

    // 左側面壁（ミニ額縁アート付き・協調フェード）
    const leftWallGroup = new THREE.Group();
    leftWallGroup.position.set(-platformW / 2 + wallThick / 2, 0, 0);
    roomGroup.add(leftWallGroup);

    const leftWallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick, wallH, platformD),
      leftWallMat
    );
    leftWallMesh.position.set(0, wallH / 2, 0);
    leftWallMesh.receiveShadow = true;
    leftWallGroup.add(leftWallMesh);

    const leftCap = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.04, 0.06, platformD + 0.04),
      leftTrimMat
    );
    leftCap.position.set(0, wallH + 0.03, 0);
    leftWallGroup.add(leftCap);

    // 左壁ギャラリー：クラス週間目標掲示板 ＋ シンプルな木枠ホワイトボード（余白を重視）
    const leftWoodMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableTop, map: birchTex, roughness: 0.76 })
    );
    const leftMarkerBlueMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#536C80', roughness: 0.65 })
    );
    const leftMarkerSageMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#829E91', roughness: 0.65 })
    );

    // 1) クラス週間目標掲示板（実データ反映 CanvasTexture）
    const bulletinGroup = new THREE.Group();
    bulletinGroup.position.set(wallThick / 2 + 0.025, 1.58, 0.78);
    leftWallGroup.add(bulletinGroup);
    const bulletinFrame = new THREE.Mesh(
      createSoftBoxGeometry(0.055, 0.90, 1.38, 0.014),
      leftWoodMat
    );
    bulletinFrame.castShadow = true;
    bulletinGroup.add(bulletinFrame);
    const bulletinFaceMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: bulletinTex,
        roughness: 0.88,
      })
    );
    const bulletinFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.26, 0.78),
      bulletinFaceMat
    );
    bulletinFace.rotation.y = Math.PI / 2;
    bulletinFace.position.x = 0.032;
    bulletinGroup.add(bulletinFace);

    // 2) クラスレース状況ボード（ライブ CanvasTexture・タップでレースシートを開く）
    const wbGroup = new THREE.Group();
    wbGroup.position.set(wallThick / 2 + 0.025, 1.58, -1.16);
    leftWallGroup.add(wbGroup);
    const wbFrame = new THREE.Mesh(
      createSoftBoxGeometry(0.055, 0.90, 1.42, 0.014),
      leftWoodMat
    );
    wbFrame.castShadow = true;
    wbGroup.add(wbFrame);
    const wbFaceMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: raceBoardTex,
        roughness: 0.72,
      })
    );
    const wbFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.30, 0.78),
      wbFaceMat
    );
    wbFace.rotation.y = Math.PI / 2;
    wbFace.position.x = 0.032;
    wbGroup.add(wbFace);
    const wbTray = new THREE.Mesh(
      createSoftBoxGeometry(0.08, 0.026, 0.68, 0.006),
      leftWoodMat
    );
    wbTray.position.set(0.05, -0.45, 0);
    wbGroup.add(wbTray);
    const marker1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.14), leftMarkerBlueMat);
    marker1.position.set(0.06, -0.43, -0.10);
    wbGroup.add(marker1);
    const marker2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.14), leftMarkerSageMat);
    marker2.position.set(0.06, -0.43, 0.08);
    wbGroup.add(marker2);

    // 手前壁（+Z）：集中ソロブース × 3席 ＋ エントランスドア＆掲示板＆木製ロッカー
    const frontWallMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.wallColor, roughness: 0.92 })
    );
    const frontTrimMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.wallTrim, roughness: 0.84 })
    );
    const frontWoodMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableTop, map: birchTex, roughness: 0.64 })
    );
    const frontFrameMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({ color: initPreset.tableFrame, roughness: 0.56, metalness: 0.18 })
    );
    const boothLedMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#FFF6E5',
        emissive: new THREE.Color('#FFD9A0'),
        emissiveIntensity: Math.max(0.18, initPreset.pendantGlow * 1.15),
        roughness: 0.35,
      })
    );
    const doorGlassMat = registerFadeMat(
      frontWallFadeMats,
      new THREE.MeshStandardMaterial({
        color: '#DCEBFA',
        roughness: 0.25,
        metalness: 0.08,
      })
    );

    const frontWallGroup = new THREE.Group();
    frontWallGroup.position.set(0, 0, platformD / 2 - wallThick / 2);
    roomGroup.add(frontWallGroup);

    const frontWallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(platformW, wallH, wallThick),
      frontWallMat
    );
    frontWallMesh.position.set(0, wallH / 2, 0);
    frontWallMesh.receiveShadow = true;
    frontWallGroup.add(frontWallMesh);

    const frontBaseboard = new THREE.Mesh(
      new THREE.BoxGeometry(platformW, 0.12, wallThick + 0.04),
      frontTrimMat
    );
    frontBaseboard.position.set(0, 0.06, -0.02);
    frontWallGroup.add(frontBaseboard);

    const frontCap = new THREE.Mesh(
      new THREE.BoxGeometry(platformW + 0.04, 0.06, wallThick + 0.04),
      frontTrimMat
    );
    frontCap.position.set(0, wallH + 0.03, 0);
    frontWallGroup.add(frontCap);

    const soloBooths = buildSoloStudyBooths(
      3,
      frontWoodMat,
      frontFrameMat,
      frontTrimMat,
      boothLedMat,
      (m) => registerFadeMat(frontWallFadeMats, m)
    );
    soloBooths.position.set(table.centerX - 0.18, 0, -wallThick / 2 - 0.31);
    frontWallGroup.add(soloBooths);

    const doorWorldX = lounge.centerX + 0.12;
    const doorThresholdZ = platformD / 2 - wallThick - 0.06;
    const doorInnerZ = doorThresholdZ - 0.56;
    const entranceParts = buildEntranceDoorCorner(
      frontWoodMat,
      frontFrameMat,
      doorGlassMat,
      frontTrimMat,
      (m) => registerFadeMat(frontWallFadeMats, m)
    );
    entranceParts.group.position.set(doorWorldX, 0, -wallThick / 2 - 0.03);
    frontWallGroup.add(entranceParts.group);
    const doorPivot = entranceParts.doorPivot;

    // 右壁（+X）：小上がり背面のブラケットライト2灯＆ポスター ＋ 手前のセルフ・カフェカウンター
    const rightWallMat = new THREE.MeshStandardMaterial({ color: initPreset.wallColor, roughness: 0.92 });
    const rightTrimMat = new THREE.MeshStandardMaterial({ color: initPreset.wallTrim, roughness: 0.84 });
    const rightWoodMat = new THREE.MeshStandardMaterial({ color: initPreset.tableTop, map: birchTex, roughness: 0.64 });
    const rightFrameMat = new THREE.MeshStandardMaterial({ color: initPreset.tableFrame, roughness: 0.56, metalness: 0.18 });
    const rightBrassMat = new THREE.MeshStandardMaterial({ color: '#C9B38C', roughness: 0.34, metalness: 0.58 });
    const rightMugMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.36, metalness: 0.04 });
    const sconceBulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF9EE',
      emissive: new THREE.Color('#FFDCA8'),
      emissiveIntensity: Math.max(0.22, initPreset.pendantGlow * 1.3),
      roughness: 0.28,
    });

    const rightWallGroup = new THREE.Group();
    rightWallGroup.position.set(platformW / 2 - wallThick / 2, 0, 0);
    roomGroup.add(rightWallGroup);

    // 本館↔階段吹き抜けの間仕切り壁（手前に幅1.32m × 高2.22mの正規木枠オープンポータル開口）
    const portalCenterZ = platformD / 2 - 1.24;
    const portalW = 1.32;
    const portalH = 2.22;
    const portalMinZ = portalCenterZ - portalW / 2;
    const portalMaxZ = portalCenterZ + portalW / 2;

    // 奥側ソリッド壁（ラウンジ背面：-platformD/2 .. portalMinZ）
    const rearWallLen = portalMinZ - -platformD / 2;
    if (rearWallLen > 0.05) {
      const rearWall = new THREE.Mesh(
        new THREE.BoxGeometry(wallThick, wallH, rearWallLen),
        rightWallMat
      );
      rearWall.position.set(0, wallH / 2, -platformD / 2 + rearWallLen / 2);
      rearWall.receiveShadow = true;
      rightWallGroup.add(rearWall);
    }

    // 手前側ピラー壁（portalMaxZ .. +platformD/2）
    const frontWallLen = platformD / 2 - portalMaxZ;
    if (frontWallLen > 0.05) {
      const frontPillar = new THREE.Mesh(
        new THREE.BoxGeometry(wallThick, wallH, frontWallLen),
        rightWallMat
      );
      frontPillar.position.set(0, wallH / 2, portalMaxZ + frontWallLen / 2);
      frontPillar.receiveShadow = true;
      rightWallGroup.add(frontPillar);
    }

    // ポータル上部の欄間壁（portalH .. wallH）
    const transomH = wallH - portalH;
    if (transomH > 0.05) {
      const transom = new THREE.Mesh(
        new THREE.BoxGeometry(wallThick, transomH, portalW),
        rightWallMat
      );
      transom.position.set(0, portalH + transomH / 2, portalCenterZ);
      rightWallGroup.add(transom);
    }

    // ポータル木枠ケーシング（本館から個人スタディ翼階段室へ導く建築的フレーミング）
    const portalFrameThick = 0.065;
    const portalTopFrame = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.08, portalFrameThick, portalW + portalFrameThick * 2),
      rightWoodMat
    );
    portalTopFrame.position.set(0, portalH, portalCenterZ);
    rightWallGroup.add(portalTopFrame);
    for (const pz of [portalMinZ, portalMaxZ]) {
      const jamb = new THREE.Mesh(
        new THREE.BoxGeometry(wallThick + 0.08, portalH, portalFrameThick),
        rightWoodMat
      );
      jamb.position.set(0, portalH / 2, pz);
      rightWallGroup.add(jamb);
    }

    const rightCap = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.04, 0.06, platformD + 0.04),
      rightTrimMat
    );
    rightCap.position.set(0, wallH + 0.03, 0);
    rightWallGroup.add(rightCap);

    // 小上がりソファ背面のブラケットライト2灯
    for (const sz of [lounge.centerZ - 0.66, lounge.centerZ + 0.66]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 14), rightBrassMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.set(-wallThick / 2 - 0.015, deckH + 1.56, sz);
      rightWallGroup.add(plate);

      const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.16, 14), sconceBulbMat);
      globe.position.set(-wallThick / 2 - 0.065, deckH + 1.56, sz);
      rightWallGroup.add(globe);
    }

    // ブラケットライト中央のミニマル縦ポスター
    const rPosterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.86, 0.62), rightTrimMat);
    rPosterFrame.position.set(-wallThick / 2 - 0.02, deckH + 1.48, lounge.centerZ);
    rightWallGroup.add(rPosterFrame);
    const rPosterBg = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.74, 0.50),
      new THREE.MeshStandardMaterial({ color: '#FAF8F2', roughness: 0.92 })
    );
    rPosterBg.position.set(-wallThick / 2 - 0.022, deckH + 1.48, lounge.centerZ);
    rightWallGroup.add(rPosterBg);
    const rPosterAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.26, 0.28),
      new THREE.MeshStandardMaterial({ color: '#829E91', roughness: 0.88 })
    );
    rPosterAccent.position.set(-wallThick / 2 - 0.025, deckH + 1.56, lounge.centerZ - 0.04);
    rightWallGroup.add(rPosterAccent);
    const rPosterAccentB = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: '#DCE8EF', roughness: 0.9 })
    );
    rPosterAccentB.position.set(-wallThick / 2 - 0.025, deckH + 1.34, lounge.centerZ + 0.06);
    rightWallGroup.add(rPosterAccentB);

    // 旧カフェカウンターは1Fピロティ中庭へ移設（ポータル動線を完全開放）
    void rightFrameMat;
    void rightMugMat;

    // 3. 1枚の大きな共有テーブル（北欧バーチ材＋白いエッジトリム）
    const tableGroup = new THREE.Group();
    tableGroup.position.set(table.centerX, 0, table.centerZ);
    roomGroup.add(tableGroup);

    const tabletopThickness = 0.088;
    const tabletopSurfaceY = table.topY + tabletopThickness / 2;

    const mainTop = new THREE.Mesh(
      createSoftBoxGeometry(table.width, tabletopThickness, table.depth, 0.024),
      tableTopMat
    );
    mainTop.position.set(0, table.topY, 0);
    mainTop.castShadow = true;
    mainTop.receiveShadow = true;
    tableGroup.add(mainTop);

    // 縁のシャープな4面建築トリム（輪郭をくっきり見せる）
    const edgeLipFront = new THREE.Mesh(
      new THREE.BoxGeometry(table.width + 0.024, 0.024, 0.026),
      tableEdgeMat
    );
    edgeLipFront.position.set(0, table.topY - tabletopThickness / 2 + 0.012, table.depth / 2 + 0.006);
    tableGroup.add(edgeLipFront);
    const edgeLipBack = edgeLipFront.clone();
    edgeLipBack.position.z = -table.depth / 2 - 0.006;
    tableGroup.add(edgeLipBack);
    const edgeLipSideGeo = new THREE.BoxGeometry(0.026, 0.024, table.depth + 0.024);
    const edgeLipLeft = new THREE.Mesh(edgeLipSideGeo, tableEdgeMat);
    edgeLipLeft.position.set(-table.width / 2 - 0.006, table.topY - tabletopThickness / 2 + 0.012, 0);
    tableGroup.add(edgeLipLeft);
    const edgeLipRight = edgeLipLeft.clone();
    edgeLipRight.position.x = table.width / 2 + 0.006;
    tableGroup.add(edgeLipRight);

    // テーパー脚＋真鍮アジャスター＋幕板アンダーフレーム（北欧建築テーブル風）
    const legH = table.topY - tabletopThickness / 2;
    const legFootH = 0.04;
    const legBodyH = legH - legFootH;
    const legBodyGeo = new THREE.CylinderGeometry(0.046, 0.032, legBodyH, 8);
    const legFootGeo = new THREE.CylinderGeometry(0.033, 0.036, legFootH, 10);
    const lxOff = table.width / 2 - 0.28;
    const lzOff = table.depth / 2 - 0.22;
    for (const [lx, lz] of [
      [-lxOff, -lzOff],
      [lxOff, -lzOff],
      [-lxOff, lzOff],
      [lxOff, lzOff],
    ]) {
      const leg = new THREE.Mesh(legBodyGeo, tableFrameMat);
      leg.position.set(lx, legFootH + legBodyH / 2, lz);
      // 外側へわずかに踏ん張る北欧スタイル
      leg.rotation.z = lx < 0 ? -0.04 : 0.04;
      leg.rotation.x = lz < 0 ? 0.03 : -0.03;
      leg.castShadow = true;
      tableGroup.add(leg);

      const foot = new THREE.Mesh(legFootGeo, lampBrassMat);
      foot.position.set(lx, legFootH / 2, lz);
      tableGroup.add(foot);
    }

    // 幕板フレーム（天板直下をすっきり連結）
    const apronH = 0.055;
    const apronY = table.topY - tabletopThickness / 2 - apronH / 2;
    const railLongGeo = new THREE.BoxGeometry(table.width - 0.56, apronH, 0.042);
    for (const rz of [-lzOff + 0.02, 0, lzOff - 0.02]) {
      const rail = new THREE.Mesh(railLongGeo, tableFrameMat);
      rail.position.set(0, apronY, rz);
      tableGroup.add(rail);
    }
    const railShortGeo = new THREE.BoxGeometry(0.042, apronH, table.depth - 0.44);
    for (const rx of [-lxOff, lxOff]) {
      const sideRail = new THREE.Mesh(railShortGeo, tableFrameMat);
      sideRail.position.set(rx, apronY, 0);
      tableGroup.add(sideRail);
    }

    // 中央の低い仕切り＋木製トップキャップ＋スリム電源バー
    const dividerW = table.width - 0.28;
    const centerDivider = new THREE.Mesh(
      new THREE.BoxGeometry(dividerW, 0.145, 0.052),
      dividerMat
    );
    centerDivider.position.set(0, tabletopSurfaceY + 0.0725, 0);
    centerDivider.castShadow = true;
    centerDivider.receiveShadow = true;
    tableGroup.add(centerDivider);

    const dividerCap = new THREE.Mesh(
      new THREE.BoxGeometry(dividerW + 0.03, 0.022, 0.082),
      tableTopMat
    );
    dividerCap.position.set(0, tabletopSurfaceY + 0.156, 0);
    dividerCap.castShadow = true;
    tableGroup.add(dividerCap);

    // 仕切り両面のスリムな金属電源レール（カフェ自習室ディテール）
    const powerRailGeo = new THREE.BoxGeometry(dividerW - 0.24, 0.024, 0.012);
    for (const pz of [-0.030, 0.030]) {
      const pRail = new THREE.Mesh(powerRailGeo, lampMetalMat);
      pRail.position.set(0, tabletopSurfaceY + 0.032, pz);
      tableGroup.add(pRail);
    }
    const outletGeo = new THREE.BoxGeometry(0.055, 0.014, 0.014);
    const outletCount = Math.max(2, Math.floor(dividerW / 1.4));
    for (let oi = 0; oi < outletCount; oi += 1) {
      const ox = -dividerW / 2 + 0.6 + (oi / Math.max(1, outletCount - 1)) * (dividerW - 1.2);
      for (const pz of [-0.033, 0.033]) {
        const outlet = new THREE.Mesh(outletGeo, lampBrassMat);
        outlet.position.set(ox, tabletopSurfaceY + 0.032, pz);
        tableGroup.add(outlet);
      }
    }

    // 4. 左壁から小上がりロー本棚コーナー柱へ渡した白木ルーバー建築梁
    const beamY = 2.86;
    const rightColX = loungeDeckLeft + 0.14;
    const leftAnchorX = -platformW / 2 + wallThick;
    const beamSpan = rightColX - leftAnchorX;

    // 左壁との接続ブラケット（左壁の透過に連動してフェード）
    const wallMountMat = registerFadeMat(
      leftWallFadeMats,
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.48, metalness: 0.25 })
    );
    const wallMount = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, beamY - wallH + 0.14, 0.56),
      wallMountMat
    );
    wallMount.position.set(wallThick / 2 + 0.05, wallH + (beamY - wallH) / 2 - 0.02, table.centerZ);
    leftWallGroup.add(wallMount);

    // 2本のスリム縦レール＋リズミカルな白木ルーバー横桟
    for (const rz of [-0.22, 0.22]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(beamSpan, 0.058, 0.05), beamMetalMat);
      rail.position.set(leftAnchorX + beamSpan / 2, beamY, table.centerZ + rz);
      rail.castShadow = true;
      roomGroup.add(rail);
    }
    const louverCount = Math.max(5, Math.floor(beamSpan / 1.15));
    for (let lv = 0; lv < louverCount; lv += 1) {
      const lx = leftAnchorX + ((lv + 0.5) / louverCount) * beamSpan;
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.078, 0.58), tableTopMat);
      louver.position.set(lx, beamY - 0.012, table.centerZ);
      louver.castShadow = true;
      roomGroup.add(louver);
    }

    // 右端支柱（小上がり境界のロー本棚天板 y = deckH + 0.86 から梁までスッキリ立ち上げる）
    const lowShelfTopY = deckH + 0.86;
    const colH = beamY - lowShelfTopY;
    const colMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, colH, 0.075),
      beamMetalMat
    );
    colMesh.position.set(rightColX, lowShelfTopY + colH / 2, lounge.centerZ);
    colMesh.castShadow = true;
    roomGroup.add(colMesh);
    const colCross = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.52), beamMetalMat);
    colCross.position.set(rightColX, beamY, lounge.centerZ);
    roomGroup.add(colCross);

    // 大テーブル上のスリムな吊りペンダントライト（PH風2層シェード・ポータルビームから懸架）
    const pendantCount = table.width > 5.8 ? 3 : 2;
    const pendantShadeMats: THREE.MeshStandardMaterial[] = [];
    const pendantBulbMats: THREE.MeshStandardMaterial[] = [];
    const pendantLights: THREE.PointLight[] = [];
    for (let p = 0; p < pendantCount; p += 1) {
      const px = table.centerX + (p - (pendantCount - 1) / 2) * (table.width / (pendantCount + 0.55));
      const pGroup = new THREE.Group();
      const shadeY = 2.34;
      pGroup.position.set(px, shadeY, table.centerZ);
      roomGroup.add(pGroup);

      const rodH = beamY - shadeY;
      const pShadeMat = new THREE.MeshStandardMaterial({
        color: '#F5EFE4',
        emissive: new THREE.Color('#FFD296'),
        emissiveIntensity: initPreset.pendantGlow * 0.14,
        roughness: 0.56,
      });
      pendantShadeMats.push(pShadeMat);

      const pBulbMat = new THREE.MeshStandardMaterial({
        color: '#FFF9EE',
        emissive: new THREE.Color('#FFDEA8'),
        emissiveIntensity: Math.max(0.22, initPreset.pendantGlow * 1.15),
        roughness: 0.24,
      });
      pendantBulbMats.push(pBulbMat);

      const pendantMesh = buildPendantLamp(rodH, lampMetalMat, lampBrassMat, pShadeMat, pBulbMat);
      pGroup.add(pendantMesh);

      if (!isLite) {
        const pLight = new THREE.PointLight('#FFD7A0', initPreset.pendantGlow * 0.82, 5.0, 1.8);
        pLight.position.set(0, -0.22, 0);
        pLight.castShadow = false;
        pendantLights.push(pLight);
        pGroup.add(pLight);
      }
    }
    if (isLite) {
      const centerTableLight = new THREE.PointLight('#FFD7A0', initPreset.pendantGlow * 1.15, 7.6, 1.8);
      centerTableLight.position.set(table.centerX, 2.12, table.centerZ);
      centerTableLight.castShadow = false;
      pendantLights.push(centerTableLight);
      roomGroup.add(centerTableLight);
    }

    // 5. 小上がり休憩スペース（+0.36m上：両面オープン本棚・L字カウチ・丸ローテーブル・湯気・植物・フロアランプ）
    const loungeGroup = new THREE.Group();
    loungeGroup.position.set(lounge.centerX, deckH, lounge.centerZ);
    roomGroup.add(loungeGroup);

    // 境界の抜け感あるオープン・ロー本棚（支柱と一体化）
    const lowShelf = buildLowBookshelfDivider(tableTopMat, tableFrameMat, plantLeafMatA);
    lowShelf.position.set(-loungeDeckW / 2 + 0.14, 0, -0.62);
    loungeGroup.add(lowShelf);

    // 観葉植物（大小2鉢）
    const tallPlant = buildVoxelPlant(1.12, planterPotMat, plantLeafMatA, plantLeafMatB, stemMat);
    tallPlant.position.set(-lounge.width / 2 + 0.02, 0, 1.56);
    loungeGroup.add(tallPlant);

    const cornerPlant = buildVoxelPlant(0.84, planterPotMat, plantLeafMatB, plantLeafMatA, stemMat);
    cornerPlant.position.set(-platformW / 2 + 0.58, 0, -platformD / 2 + 0.58);
    roomGroup.add(cornerPlant);

    // L字カウチソファ（サイズをややコンパクトに整え、面取りクッション＋統一パレット）
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(0.76, 0, 0);
    const sofaBase = new THREE.Mesh(createSoftBoxGeometry(0.68, 0.26, 2.34, 0.028), sofaMat);
    sofaBase.position.set(0, 0.18, 0);
    sofaBase.castShadow = true;
    sofaBase.receiveShadow = true;
    sofaGroup.add(sofaBase);
    const sofaBack = new THREE.Mesh(createSoftBoxGeometry(0.16, 0.54, 2.34, 0.028), sofaMat);
    sofaBack.position.set(0.26, 0.45, 0);
    sofaBack.castShadow = true;
    sofaGroup.add(sofaBack);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(createSoftBoxGeometry(0.68, 0.40, 0.14, 0.026), sofaMat);
      arm.position.set(0, 0.33, side * 1.11);
      arm.castShadow = true;
      sofaGroup.add(arm);
    }
    const cushionGeo = createSoftBoxGeometry(0.52, 0.12, 0.64, 0.032);
    for (const cz of [-0.70, 0, 0.70]) {
      const cushion = new THREE.Mesh(cushionGeo, sofaCushionMat);
      cushion.position.set(-0.04, 0.36, cz);
      cushion.castShadow = true;
      sofaGroup.add(cushion);
    }
    // L字リターン（奥側カウチ）
    const lBase = new THREE.Mesh(createSoftBoxGeometry(1.08, 0.26, 0.66, 0.028), sofaMat);
    lBase.position.set(-0.84, 0.18, -1.20);
    lBase.castShadow = true;
    lBase.receiveShadow = true;
    sofaGroup.add(lBase);
    const lBack = new THREE.Mesh(createSoftBoxGeometry(1.08, 0.54, 0.16, 0.028), sofaMat);
    lBack.position.set(-0.84, 0.45, -1.46);
    lBack.castShadow = true;
    sofaGroup.add(lBack);
    const lCushion = new THREE.Mesh(createSoftBoxGeometry(0.96, 0.12, 0.50, 0.032), sofaCushionMat);
    lCushion.position.set(-0.84, 0.36, -1.16);
    lCushion.castShadow = true;
    sofaGroup.add(lCushion);

    const pillowGeo = createSoftBoxGeometry(0.12, 0.24, 0.28, 0.032);
    const pillow1 = new THREE.Mesh(
      pillowGeo,
      new THREE.MeshStandardMaterial({ color: '#DCE8EF', roughness: 0.92 })
    );
    pillow1.position.set(0.12, 0.51, -0.82);
    pillow1.rotation.z = 0.22;
    sofaGroup.add(pillow1);
    const pillow2 = new THREE.Mesh(
      pillowGeo,
      new THREE.MeshStandardMaterial({ color: '#E1D3B9', roughness: 0.92 })
    );
    pillow2.position.set(0.12, 0.51, 0.84);
    pillow2.rotation.z = 0.22;
    sofaGroup.add(pillow2);
    loungeGroup.add(sofaGroup);

    // 手前側ローベンチ（面取りクッション）
    const bench = new THREE.Mesh(createSoftBoxGeometry(0.80, 0.28, 0.44, 0.032), sofaCushionMat);
    bench.position.set(-0.26, 0.18, 1.32);
    bench.castShadow = true;
    bench.receiveShadow = true;
    loungeGroup.add(bench);

    // 木目角丸ローテーブル（メイン机とデザイン統一）＆トレー＆マグカップ＋柔らかな丸い湯気
    const coffee = new THREE.Group();
    coffee.position.set(-0.22, 0, 0.06);
    const cTop = new THREE.Mesh(createSoftBoxGeometry(0.86, 0.056, 0.64, 0.022), coffeeTableMat);
    cTop.position.y = 0.38;
    cTop.castShadow = true;
    cTop.receiveShadow = true;
    coffee.add(cTop);
    for (const [lx, lz] of [
      [-0.31, -0.21],
      [0.31, -0.21],
      [-0.31, 0.21],
      [0.31, 0.21],
    ]) {
      const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.017, 0.36, 8), tableFrameMat);
      cLeg.position.set(lx, 0.18, lz);
      cLeg.castShadow = true;
      coffee.add(cLeg);
    }
    const tray = new THREE.Mesh(createSoftBoxGeometry(0.32, 0.018, 0.26, 0.008), dividerMat);
    tray.position.set(0, 0.417, 0);
    coffee.add(tray);
    const cup1 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.092, 10), mugMat);
    cup1.position.set(-0.06, 0.47, -0.04);
    coffee.add(cup1);
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.092, 10), mugMat);
    cup2.position.set(0.07, 0.47, 0.06);
    coffee.add(cup2);

    const steamPuffs: THREE.Mesh[] = [];
    const steamMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      map: softParticleTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let s = 0; s < 3; s += 1) {
      const puff = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), steamMat);
      puff.position.set(-0.06, 0.56 + s * 0.09, -0.04);
      puff.visible = false;
      puff.renderOrder = 20;
      coffee.add(puff);
      steamPuffs.push(puff);
    }
    loungeGroup.add(coffee);

    // フロアスタンドランプ（ソファ・本棚と干渉しない右奥コーナー）
    const floorLampGroup = new THREE.Group();
    floorLampGroup.position.set(1.06, 0, -1.78);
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
    const loungeLampLight = new THREE.PointLight('#FFD399', initPreset.loungeLampBoost, 5.8, 2);
    loungeLampLight.position.set(0.84, 1.42, -1.46);
    loungeLampLight.castShadow = false;
    loungeGroup.add(loungeLampLight);
    loungeGroup.add(floorLampGroup);

    // 6. 各メンバーの席・個性小物・本の山・椅子・接地フィギュア（埃のように見える浮遊光点は撤去）
    const desks: DeskRuntime[] = [];
    const hitboxes: THREE.Mesh[] = [];
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    const raceBoardHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.94, 1.46),
      hitboxMat
    );
    raceBoardHitbox.position.set(0.06, 0, 0);
    raceBoardHitbox.userData.openRaceSheet = true;
    wbGroup.add(raceBoardHitbox);
    hitboxes.push(raceBoardHitbox);
    const sharedDeskMatGeo = createSoftBoxGeometry(0.94, 0.012, 0.56, 0.006);
    const sharedStripGeo = new THREE.BoxGeometry(1.42, 0.016, 0.048);
    const sharedNbCoverGeo = new THREE.BoxGeometry(0.46, 0.02, 0.32);
    const sharedPageGeo = new THREE.BoxGeometry(0.20, 0.012, 0.28);
    const sharedPoolGeo = new THREE.PlaneGeometry(1.24, 1.24);
    const sharedChairSeatGeo = createSoftBoxGeometry(0.50, 0.056, 0.46, 0.018);
    const sharedChairBackGeo = createSoftBoxGeometry(0.50, 0.31, 0.054, 0.016);
    const sharedChairLegGeo = new THREE.CylinderGeometry(0.022, 0.016, 0.43, 8);
    const sharedHitboxGeo = new THREE.BoxGeometry(1.62, 1.55, 1.55);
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

      // デスクマット（ペールブルー / セージグリーン系で個人席を明確化）
      const deskMatMeshMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#DCE8EF' : '#D4E0DA',
        roughness: 0.94,
        transparent: true,
        opacity: member.status === 'running' ? 0.92 : 0.52,
      });
      const deskMat = new THREE.Mesh(sharedDeskMatGeo, deskMatMeshMat);
      deskMat.position.set(-0.10, tabletopSurfaceY + 0.006, -0.74);
      deskMat.receiveShadow = true;
      seatGroup.add(deskMat);

      // 席前のアクセントライン（自分=ブルーグレー / 仲間=セージグリーン）
      const accentStripMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#536C80' : '#829E91',
        roughness: 0.68,
        transparent: true,
        opacity: member.status === 'running' ? 0.92 : 0.38,
      });
      const strip = new THREE.Mesh(sharedStripGeo, accentStripMat);
      strip.position.set(0, tabletopSurfaceY + 0.008, -0.50);
      seatGroup.add(strip);

      // 開いたノート（座った姿勢のペン先にぴったり合う位置）
      const notebookCoverMat = new THREE.MeshStandardMaterial({
        color: member.isMe ? '#536C80' : '#829E91',
        roughness: 0.86,
      });
      const nbCover = new THREE.Mesh(sharedNbCoverGeo, notebookCoverMat);
      nbCover.position.set(-0.04, tabletopSurfaceY + 0.016, -0.70);
      seatGroup.add(nbCover);
      const pgL = new THREE.Mesh(sharedPageGeo, paperMat);
      pgL.position.set(-0.145, tabletopSurfaceY + 0.028, -0.70);
      seatGroup.add(pgL);
      const pgR = new THREE.Mesh(sharedPageGeo, paperMat);
      pgR.position.set(0.065, tabletopSurfaceY + 0.028, -0.70);
      seatGroup.add(pgR);

      // 1F大机はスッキリ標準席（カスタム装飾＆Lv成長は2F個人ルーム専用）
      buildSeatProps(seatGroup, idx, member.isMe, tabletopSurfaceY, lampMetalMat, plantLeafMatA);

      // 北欧アーキテクチャル・デスクライト（標準）
      const lampX = -0.66;
      const lampZ = -1.18;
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

      // 境界が滑らかに溶ける放射グラデーション光溜まり（木目を潰さない加算合成）
      const lampPoolMat = new THREE.MeshBasicMaterial({
        map: glowPoolTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pool = new THREE.Mesh(sharedPoolGeo, lampPoolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lampX + 0.38, tabletopSurfaceY + 0.011, lampZ + 0.32);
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
      rebuildBookStack(
        bookStackGroup,
        initBookCount,
        member.isMe,
        member.goalReached,
        initPreset.isDarkSurface,
        tabletopSurfaceY
      );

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
        new THREE.BoxGeometry(0.45, 0.026, 0.41),
        tableFrameMat
      );
      cCushion.position.set(0, 0.462, -0.005);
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
      const initSlot = layout.lounge.slots[idx % layout.lounge.slots.length];
      const initIsLounge = member.status === 'paused';
      const initPosX = initIsLounge ? initSlot.x : initSeatPos.x;
      const initPosZ = initIsLounge ? initSlot.z : initSeatPos.z;
      const initRotY = initIsLounge ? initSlot.rotationY : seat.rotationY;
      const initGroundY = initIsLounge ? deckH : 0;
      const initSeatY = initIsLounge ? initSlot.seatY : 0.468;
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
        avatarInitialized: member.status !== 'idle',
        leaving: false,
        activity: initIsLounge ? 'seated-lounge' : 'seated-desk',
        targetZone: initIsLounge ? 'lounge' : 'desk',
        waypoints: [],
        waypointIdx: 0,
        finalGoalX: initPosX,
        finalGoalZ: initPosZ,
        finalGoalRotY: initRotY,
        finalSeatY: initSeatY,
        targetSlotIdx: idx % layout.lounge.slots.length,
        sitBlend: 1,
        walkPhase: idx * 1.4,
        lastTransform: '',
        lastZIndex: '',
        lastOpacity: '',
      };
      desks.push(runtime);
    });

    // 7. 同一3D空間の右隣に横ずらし2層「中央階段＋ピロティ中庭＋2F個人ルーム階」を構築
    const personalAnnex = buildPersonalRoomsAnnex({
      members: currentMembers,
      platformW,
      platformD,
      portalCenterZ,
      floorTopMat,
      floorEdgeMat,
      wallColor: initPreset.wallColor,
      wallTrimColor: initPreset.wallTrim,
      tableTopMat,
      tableFrameMat,
      lampMetalMat,
      lampBrassMat,
      mugMat,
      plantPotMat: planterPotMat,
      plantLeafMatA,
      plantLeafMatB,
      stemMat,
      rugTex,
      birchTex,
      unitBoxGeo: sharedVoxelUnitGeo,
      hitboxMat,
      isDark: initPreset.isDarkSurface,
      registerBackFade: (m) => registerFadeMat(backWallFadeMats, m),
      registerFrontFade: (m) => registerFadeMat(frontWallFadeMats, m),
      registerRightFade: (m) => registerFadeMat(rightWallFadeMats, m),
    });
    roomGroup.add(personalAnnex.annexGroup);
    hitboxes.push(...personalAnnex.hitboxes);
    texturesToDispose.push(...personalAnnex.disposables);
    const personalRooms = personalAnnex.rooms;

    // すでに2F個人ルームで勉強中のアバターは初期位置を2F個室チェアへ配置
    for (let i = 0; i < desks.length; i += 1) {
      const d = desks[i];
      const m = currentMembers.find((x) => x.studentId === d.studentId);
      const pr = personalRooms.find((r) => r.studentId === d.studentId);
      if (m?.status === 'running' && m.studySpot === 'personal' && pr) {
        d.targetZone = 'personal';
        d.currentAvatarX = pr.seatWorldPos.x;
        d.currentAvatarY = pr.floorY;
        d.currentAvatarZ = pr.seatWorldPos.z;
        d.currentGroundY = pr.floorY;
        d.currentAvatarRotY = pr.seatRotY;
        d.finalGoalX = pr.seatWorldPos.x;
        d.finalGoalZ = pr.seatWorldPos.z;
        d.finalGoalRotY = pr.seatRotY;
        d.finalSeatY = pr.seatY;
        d.avatarGroup.position.set(pr.seatWorldPos.x, pr.floorY, pr.seatWorldPos.z);
        d.avatarGroup.rotation.y = pr.seatRotY;
        d.activity = 'seated-desk';
      }
    }

    // カメラ・回転・ズーム（望遠寄りFOV=30・洗練された建築ジオラマ画角）
    const ISO_AZIMUTH = 0.62;
    const ISO_ELEVATION = 0.49;
    const MIN_ZOOM = 0.72;
    const MAX_ZOOM = 4.2;
    const MIN_ELEVATION = 0.08;
    let azimuth = ISO_AZIMUTH;
    let elevation = ISO_ELEVATION;
    let targetAzimuth = azimuth;
    let targetElevation = elevation;
    let currentZoom = 1.0;
    let targetZoom = 1.0;

    let baseFrustumHalfH = 4.2;
    let baseCamDist = 14;
    let currentWidth = Math.max(1, container.clientWidth);
    let currentHeight = Math.max(1, container.clientHeight);
    const baseTarget = new THREE.Vector3(0.22, 0.86, table.centerZ * 0.28);
    const currentTarget = baseTarget.clone();
    const desiredTarget = new THREE.Vector3();
    const panOffset = new THREE.Vector3();
    const targetPanOffset = new THREE.Vector3();
    const maxPanX = Math.max(platformW * 0.55, personalAnnex.annexMaxX + 0.5);
    const maxPanZ = platformD * 0.55;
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
        uAperture: { value: 0.0009 },
        uMaxBlur: { value: 0.0032 },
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
        uniform int uTapCount;
        varying vec2 vUv;

        float linearDepth(float d) {
          return (uNear * uFar) / (uFar - d * (uFar - uNear));
        }

        void main() {
          float centerDepth = linearDepth(texture2D(tDepth, vUv).r);
          float centerBlur = clamp(max(0.0, abs(centerDepth - uFocus) - 2.6) * uAperture, 0.0, uMaxBlur);

          vec4 centerCol = texture2D(tColor, vUv);
          if (centerBlur < 0.0004) {
            gl_FragColor = centerCol;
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
            float sBlur = clamp(max(0.0, abs(sDepth - uFocus) - 1.35) * uAperture, 0.0, uMaxBlur);
            // 手前ピント面が背景ににじみすぎないよう重み補正
            float w = smoothstep(0.0, 1.0, (sBlur + 0.0012) / (centerBlur + 0.0012));
            acc += texture2D(tColor, sUv) * w;
            totalW += w;
          }

          gl_FragColor = acc / totalW;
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

      // 回転角（ISO_AZIMUTH）を考慮した実際の投影幅・高さからPC/スマホ両対応の余白付き画角を算出
      const cosA = Math.abs(Math.cos(ISO_AZIMUTH));
      const sinA = Math.abs(Math.sin(ISO_AZIMUTH));
      const projW = platformW * cosA + platformD * sinA + 1.15;
      const projH = (platformW * sinA + platformD * cosA) * Math.sin(ISO_ELEVATION) + 2.85;

      const isPortrait = aspect < 0.9;
      const widthPad = isPortrait ? 0.53 : 0.56;
      const heightPad = isPortrait ? 0.56 : 0.56;

      const neededHalfHForHeight = projH * heightPad;
      const neededHalfHForWidth = (projW * widthPad) / Math.max(0.36, aspect);
      baseFrustumHalfH = clamp(
        Math.max(neededHalfHForHeight, neededHalfHForWidth, 3.0),
        3.0,
        isPortrait ? 19.0 : 8.8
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

    const applyPanDelta = (screenDx: number, screenDy: number, baseX: number, baseZ: number) => {
      const panScale = (baseFrustumHalfH * 2) / Math.max(200, currentHeight) / Math.max(0.68, currentZoom);
      const rightX = Math.cos(azimuth);
      const rightZ = -Math.sin(azimuth);
      const forwardX = -Math.sin(azimuth);
      const forwardZ = -Math.cos(azimuth);
      const worldDx = (-screenDx * rightX + screenDy * forwardX) * panScale;
      const worldDz = (-screenDx * rightZ + screenDy * forwardZ) * panScale;
      targetPanOffset.x = clamp(baseX + worldDx, -maxPanX, maxPanX);
      targetPanOffset.y = 0;
      targetPanOffset.z = clamp(baseZ + worldDz, -maxPanZ, maxPanZ);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const isModalOpen = (): boolean => {
      if (typeof document === 'undefined') return false;
      if (document.body.dataset.modalOpen === 'true') return true;
      return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
    };

    const resetCameraView = () => {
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
        dragStartPanX = targetPanOffset.x;
        dragStartPanZ = targetPanOffset.z;
        dragMode =
          e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey)
            ? 'pan'
            : 'orbit';
        pointerDownMoved = false;
        canvas.style.cursor = dragMode === 'pan' ? 'move' : 'grabbing';
      } else if (activePointers.size === 2) {
        const m = getPinchMetrics();
        lastPinchDist = m.dist;
        lastMidX = m.midX;
        lastMidY = m.midY;
        pointerDownMoved = true;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        const tapSlop = e.pointerType === 'touch' ? 10 : 6;
        if (Math.hypot(dx, dy) > tapSlop) pointerDownMoved = true;
        if (dragMode === 'pan') {
          applyPanDelta(dx, dy, dragStartPanX, dragStartPanZ);
        } else {
          const orbitSpeed = e.pointerType === 'touch' ? 0.008 : 0.007;
          targetAzimuth = dragStartAz - dx * orbitSpeed;
          targetElevation = clamp(dragStartEl + dy * 0.0052, MIN_ELEVATION, 1.06);
        }
      } else if (activePointers.size === 2) {
        const m = getPinchMetrics();
        if (lastPinchDist > 10 && m.dist > 10) {
          targetZoom = clamp(targetZoom * (m.dist / lastPinchDist), MIN_ZOOM, MAX_ZOOM);
        }
        applyPanDelta(m.midX - lastMidX, m.midY - lastMidY, targetPanOffset.x, targetPanOffset.z);
        lastPinchDist = m.dist;
        lastMidX = m.midX;
        lastMidY = m.midY;
        pointerDownMoved = true;
      }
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
        const hits = raycaster.intersectObjects(hitboxes, false);
        if (hits.length > 0) {
          const hitData = hits[0].object.userData as {
            studentId?: string;
            personalRoomStudentId?: string;
            openRaceSheet?: boolean;
          };
          if (hitData.openRaceSheet && leftWallOpacity > 0.35) {
            onClickRaceBoardRef.current?.();
          } else if (hitData.personalRoomStudentId) {
            const nextId =
              focusedPersonalRoomIdRef.current === hitData.personalRoomStudentId
                ? null
                : hitData.personalRoomStudentId;
            if (focusedIdRef.current) onSelectStudentRef.current(null);
            onSelectPersonalRoomRef.current?.(nextId);
            if (nextId) {
              targetAzimuth = 0.24;
              targetElevation = 0.28;
              targetZoom = 2.35;
            }
          } else if (hitData.studentId) {
            if (focusedPersonalRoomIdRef.current) onSelectPersonalRoomRef.current?.(null);
            onSelectStudentRef.current(
              focusedIdRef.current === hitData.studentId ? null : hitData.studentId
            );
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
      e.preventDefault();
      // deltaMode (0: pixel, 1: line, 2: page) を正規化してマウス・トラックパッド間でズーム感を統一
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const normalizedDeltaY = e.deltaY * modeScale;
      const sensitivity = e.ctrlKey ? 0.0042 : 0.0012;
      targetZoom = clamp(targetZoom * Math.exp(-normalizedDeltaY * sensitivity), MIN_ZOOM, MAX_ZOOM);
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
      if (k === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        resetCameraView();
      } else if ((k === '+' || k === '=') && !e.ctrlKey && !e.metaKey) {
        targetZoom = clamp(targetZoom * 1.2, MIN_ZOOM, MAX_ZOOM);
      } else if (k === '-' && !e.ctrlKey && !e.metaKey) {
        targetZoom = clamp(targetZoom / 1.2, MIN_ZOOM, MAX_ZOOM);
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
    let frontWallOpacity = 0;
    let rightWallOpacity = 0;
    let backWallWasTrans = false;
    let leftWallWasTrans = false;
    let frontWallWasTrans = false;
    let rightWallWasTrans = false;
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
    let lastLoungeTransform = '';
    let lastLoungeOpacity = '';
    const memberById = new Map<string, StudyRoomMember>();
    const pausedOrder = new Map<string, number>();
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
        else if (cmd.action === 'out') targetZoom = clamp(targetZoom / 1.25, MIN_ZOOM, MAX_ZOOM);
        else if (cmd.action === 'reset') {
          targetZoom = 1.0;
          targetAzimuth = ISO_AZIMUTH;
          targetElevation = ISO_ELEVATION;
          targetPanOffset.set(0, 0, 0);
          if (focusedIdRef.current) onSelectStudentRef.current(null);
        } else if (cmd.action === 'preset' && cmd.preset) {
          if (focusedIdRef.current) onSelectStudentRef.current(null);
          if (focusedPersonalRoomIdRef.current) onSelectPersonalRoomRef.current?.(null);
          if (cmd.preset === 'overview') {
            targetZoom = 1.0;
            targetAzimuth = ISO_AZIMUTH;
            targetElevation = ISO_ELEVATION;
            targetPanOffset.set(0, 0, 0);
          } else if (cmd.preset === 'personal') {
            targetZoom = 1.18;
            targetAzimuth = 0.24;
            targetElevation = 0.36;
            targetPanOffset.set(
              personalAnnex.annexCenter.x - 0.65 - baseTarget.x,
              personalAnnex.annexCenter.y - 0.35 - baseTarget.y,
              personalAnnex.annexCenter.z - baseTarget.z
            );
          } else if (cmd.preset === 'myroom') {
            const myRoom = personalRooms.find((r) => r.isMe) ?? personalRooms[0];
            if (myRoom) {
              onSelectPersonalRoomRef.current?.(myRoom.studentId);
              targetZoom = 2.45;
              targetAzimuth = 0.22;
              targetElevation = 0.26;
              targetPanOffset.set(0, 0, 0);
            }
          } else if (cmd.preset === 'race') {
            targetZoom = 3.25;
            targetAzimuth = 1.22;
            targetElevation = 0.04;
            targetPanOffset.set(
              -platformW / 2 + 0.35 - baseTarget.x,
              1.58 - baseTarget.y,
              -1.16 - baseTarget.z
            );
          } else if (cmd.preset === 'board') {
            targetZoom = 2.08;
            targetAzimuth = 1.26;
            targetElevation = 0.04;
            targetPanOffset.set(
              -platformW / 2 + 0.55 - baseTarget.x,
              1.58 - baseTarget.y,
              -0.18 - baseTarget.z
            );
          } else if (cmd.preset === 'table') {
            targetZoom = 2.05;
            targetAzimuth = 0.72;
            targetElevation = 0.28;
            targetPanOffset.set(table.centerX * 0.72, 0, table.centerZ * 0.35);
          } else if (cmd.preset === 'lounge') {
            targetZoom = 1.85;
            targetAzimuth = -0.34;
            targetElevation = 0.42;
            targetPanOffset.set(lounge.centerX * 0.85, 0, lounge.centerZ * 0.55);
          } else if (cmd.preset === 'window') {
            targetZoom = 2.15;
            targetAzimuth = 0.08;
            targetElevation = 0.14;
            targetPanOffset.set(table.centerX - 0.12, 0, -platformD * 0.20);
          } else if (cmd.preset === 'booths') {
            targetZoom = 1.55;
            targetAzimuth = Math.PI + 0.42;
            targetElevation = 0.38;
            targetPanOffset.set(0, 0, 0.38);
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

      const nextMembers = membersRef.current;
      if (nextMembers !== lastMembersRef) {
        lastMembersRef = nextMembers;
        memberById.clear();
        pausedOrder.clear();
        let pIdxLocal = 0;
        for (let i = 0; i < nextMembers.length; i += 1) {
          const m = nextMembers[i];
          memberById.set(m.studentId, m);
          if (m.status === 'paused') {
            pausedOrder.set(m.studentId, pIdxLocal);
            pIdxLocal += 1;
          }
        }
        pausedCountCache = pIdxLocal;
      }
      const pIdx = pausedCountCache;

      const currentFocused = focusedIdRef.current;
      if (currentFocused !== lastFocusedId) {
        lastFocusedId = currentFocused;
        targetZoom = currentFocused ? Math.max(targetZoom, 1.56) : 1.0;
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

      // WASD / 矢印キーによるカメラ自由移動（入力欄フォーカス中は無効）
      if (pressedKeys.size > 0) {
        let kx = 0;
        let kz = 0;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) kx -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) kx += 1;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) kz += 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) kz -= 1;
        if (kx !== 0 || kz !== 0) {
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
          targetPanOffset.y = 0;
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

      const myCustomPersonalRoom = customizingDeskRef.current
        ? personalRooms.find((r) => r.isMe) ?? personalRooms[0] ?? null
        : null;
      const focusedPersonalRoom = focusedPersonalRoomIdRef.current
        ? personalRooms.find((r) => r.studentId === focusedPersonalRoomIdRef.current) ?? null
        : null;
      const focusedDesk = currentFocused ? desks.find((d) => d.studentId === currentFocused) : null;
      if (myCustomPersonalRoom) {
        targetPanOffset.set(0, 0, 0);
        // デスクトップは右パネル、モバイルは下部シートを避けて自分の個人ルームをベストアングルで表示
        desiredTarget.set(
          myCustomPersonalRoom.worldCenter.x + (currentWidth >= 768 ? 0.42 : 0),
          myCustomPersonalRoom.worldCenter.y + (currentWidth >= 768 ? -0.04 : -0.58),
          myCustomPersonalRoom.worldCenter.z
        );
      } else if (focusedPersonalRoom) {
        targetPanOffset.set(0, 0, 0);
        desiredTarget.copy(focusedPersonalRoom.worldCenter);
      } else if (focusedDesk) {
        targetPanOffset.set(0, 0, 0);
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

      const customZoomFloor = myCustomPersonalRoom
        ? Math.max(targetZoom, 2.35)
        : focusedPersonalRoom
          ? Math.max(targetZoom, 2.25)
          : targetZoom;
      const desiredZoom = clamp(customZoomFloor + enterZoomBoost, MIN_ZOOM, MAX_ZOOM);
      currentZoom += (desiredZoom - currentZoom) * (1 - Math.exp(-9 * dt));

      const camDist = baseCamDist / currentZoom;
      const cosEl = Math.cos(elevation);
      camera.position.set(
        currentTarget.x + camDist * cosEl * Math.sin(azimuth),
        currentTarget.y + camDist * Math.sin(elevation),
        currentTarget.z + camDist * cosEl * Math.cos(azimuth)
      );
      camera.lookAt(currentTarget);

      // 4面スマート・カットアウェイ透過（室内へズームインすると全壁が周囲を囲み続ける）
      const backTargetOp = camera.position.z < -platformD / 2 + 0.35 ? 0.0 : 1.0;
      const frontTargetOp = camera.position.z > platformD / 2 - 0.35 ? 0.0 : 1.0;
      const leftTargetOp = camera.position.x < -platformW / 2 + 0.35 ? 0.0 : 1.0;
      const rightTargetOp = camera.position.x > personalAnnex.annexMaxX - 0.35 ? 0.0 : 1.0;
      const wallFadeAlpha = 1 - Math.exp(-10.5 * dt);
      backWallOpacity += (backTargetOp - backWallOpacity) * wallFadeAlpha;
      leftWallOpacity += (leftTargetOp - leftWallOpacity) * wallFadeAlpha;
      frontWallOpacity += (frontTargetOp - frontWallOpacity) * wallFadeAlpha;
      rightWallOpacity += (rightTargetOp - rightWallOpacity) * wallFadeAlpha;

      backWallWasTrans = applyWallFade(backWallFadeMats, backWallOpacity, backWallWasTrans);
      leftWallWasTrans = applyWallFade(leftWallFadeMats, leftWallOpacity, leftWallWasTrans);
      frontWallWasTrans = applyWallFade(frontWallFadeMats, frontWallOpacity, frontWallWasTrans);
      rightWallWasTrans = applyWallFade(rightWallFadeMats, rightWallOpacity, rightWallWasTrans);
      winGlassSheenMat.opacity = 0.05 * backWallOpacity;
      winGlassSheen.visible = backWallOpacity > 0.05;
      backWallGroup.visible = backWallOpacity > 0.04;
      leftWallGroup.visible = leftWallOpacity > 0.04;
      frontWallGroup.visible = frontWallOpacity > 0.04;
      rightWallGroup.visible = true;

      // 窓の差し込み光（サンビーム）＆ステンシルポータル屋外3D風景を壁の透明度と連動
      const colorAlpha = 1 - Math.exp(-4.5 * dt);
      const extColors = getExteriorColors(preset);
      const extFade = clamp((backWallOpacity - 0.55) / 0.43, 0, 1);

      windowPortalMask.visible = backWallOpacity > 0.58;
      exteriorGroup.visible = extFade > 0.02;
      // カメラ仰角・方位角に合わせて空・遠景山並み・街並みを層別にパララックス補正（山が上空を覆わないよう控えめに）
      const raySlopeY = clamp(
        Math.tan(Math.max(0, elevation)) / Math.max(0.55, Math.abs(Math.cos(azimuth))),
        0,
        1.15
      );
      extSkyMat.uniforms.uElevationShift.value = clamp((raySlopeY * 4.4) / 32.0, 0, 0.22);
      farSkyGroup.position.y = -clamp(raySlopeY * 1.45, 0, 1.85);
      farTerrainGroup.position.y = -clamp(raySlopeY * 1.85, 0, 2.35);
      exteriorGroup.position.y = -clamp(raySlopeY * 0.28, 0, 0.36);

      // 窓面のアンカー(ax, ay, backWallZ)を通る視線レイをそのままzObj平面まで延長する正確な光学投影
      // （ワールド座標をクランプしないため、俯瞰・大机・窓辺・自由回転すべてで窓の上空ペインに正確に収まる）
      if (camera.position.z > backWallZ + 0.25) {
        const zObj = backWallZ - 3.55;
        const tRay = (zObj - camera.position.z) / (backWallZ - camera.position.z);
        const skyScale = clamp(tRay, 1.0, 2.2);

        const moonAx = clamp(
          winX + winW * 0.33 + Math.sin(azimuth) * 0.22,
          winX + winW * 0.25,
          winX + winW * 0.42
        );
        const moonAy = clamp(
          winY + 0.44 + Math.sin(Math.max(0, elevation)) * 0.08,
          winY + 0.36,
          winTop - 0.16
        );
        const moonWorldX = camera.position.x + (moonAx - camera.position.x) * tRay;
        const moonWorldY = camera.position.y + (moonAy - camera.position.y) * tRay;
        moonGroup.position.set(moonWorldX, moonWorldY - exteriorGroup.position.y, zObj);
        moonGroup.rotation.set(0, 0, 0);
        moonGroup.scale.setScalar(skyScale);

        const sunAx = clamp(
          winX - winW * 0.32 + Math.sin(azimuth) * 0.20,
          winX - winW * 0.42,
          winX - winW * 0.24
        );
        const sunAy = clamp(
          winY + 0.38 + Math.sin(Math.max(0, elevation)) * 0.08,
          winY + 0.30,
          winTop - 0.18
        );
        const sunWorldX = camera.position.x + (sunAx - camera.position.x) * tRay;
        const sunWorldY = camera.position.y + (sunAy - camera.position.y) * tRay;
        sunGroup.position.set(sunWorldX, sunWorldY - exteriorGroup.position.y, zObj);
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

      winGlassSheenMat.opacity = (isRainy ? 0.09 : 0.06) * backWallOpacity;

      sunbeamMat.color.lerp(tmpColor.set(preset.sunbeamColor), colorAlpha);
      sunbeamMat.opacity =
        (preset.sunbeamOpacity * (isOvercast ? 0.18 : 1.0) + lightningFlash) * backWallOpacity;
      sunbeamGroup.visible = sunbeamMat.opacity > 0.005;

      // 小上がり段差間接LED・白木ウィンドウシル・ベランダの色調同期
      stepLedMat.emissiveIntensity +=
        (Math.max(0.08, preset.pendantGlow * 0.85) - stepLedMat.emissiveIntensity) * colorAlpha;
      winSillMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      balDeckMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      balRailMat.color.lerp(tmpColor.set(preset.tableFrame), colorAlpha);
      leftWoodMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      frontWallMat.color.lerp(tmpColor.set(preset.wallColor), colorAlpha);
      rightWallMat.color.lerp(tmpColor.set(preset.wallColor), colorAlpha);
      frontTrimMat.color.lerp(tmpColor.set(preset.wallTrim), colorAlpha);
      rightTrimMat.color.lerp(tmpColor.set(preset.wallTrim), colorAlpha);
      frontWoodMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      rightWoodMat.color.lerp(tmpColor.set(preset.tableTop), colorAlpha);
      frontFrameMat.color.lerp(tmpColor.set(preset.tableFrame), colorAlpha);
      rightFrameMat.color.lerp(tmpColor.set(preset.tableFrame), colorAlpha);
      boothLedMat.emissiveIntensity +=
        (Math.max(0.18, preset.pendantGlow * 1.15) - boothLedMat.emissiveIntensity) * colorAlpha;
      sconceBulbMat.emissiveIntensity +=
        (Math.max(0.22, preset.pendantGlow * 1.3) - sconceBulbMat.emissiveIntensity) * colorAlpha;
      plinthMat.color.lerp(tmpColor.set(preset.isDarkSurface ? '#4C6275' : '#D6CEBE'), colorAlpha);
      contactShadowMat.opacity += ((preset.isDarkSurface ? 0.56 : 0.34) - contactShadowMat.opacity) * colorAlpha;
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
          d.lastBookCount = nextBookCount;
          d.lastGoalReached = nextGoal;
          d.lastIsDark = preset.isDarkSurface;
          rebuildBookStack(
            d.bookStackGroup,
            nextBookCount,
            d.isMe,
            nextGoal,
            preset.isDarkSurface,
            tabletopSurfaceY
          );
          shadowDirty = true;
        }

        d.accentStripMat.opacity = isRunning && m?.studySpot !== 'personal' ? 0.94 : isPaused ? 0.38 : 0.28;
        d.deskMatMeshMat.opacity = isRunning && m?.studySpot !== 'personal' ? 0.88 : 0.44;

        let lampAnimFactor = 1.0;
        if (ea.active && ea.studentId === d.studentId) {
          lampAnimFactor = enterProgress < 0.32 ? 0 : easeOutCubic((enterProgress - 0.32) / 0.28);
          anySeatMoving = true;
        }

        const isChairTransitioning =
          isRunning &&
          (d.activity === 'standing-up' || d.activity === 'sitting-down' || (d.activity === 'walking' && d.targetZone === 'desk'));
        const targetChairLocalZ =
          d.activity === 'standing-up' || (d.activity === 'walking' && d.targetZone === 'lounge') || isChairTransitioning
            ? 0.16
            : isRunning
              ? -0.10
              : -0.18;
        if (Math.abs(targetChairLocalZ - d.chairGroup.position.z) > 0.003) {
          anySeatMoving = true;
        }
        d.chairGroup.position.z += (targetChairLocalZ - d.chairGroup.position.z) * (1 - Math.exp(-7.5 * dt));

        if (!isOccupied && d.avatarInitialized && !d.leaving) {
          const slotIdx = (pausedOrder.get(d.studentId) ?? 0) % lounge.slots.length;
          const slot = lounge.slots[slotIdx];
          const pr = personalRooms.find((r) => r.studentId === d.studentId);
          if (prefersReducedMotion) {
            d.avatarInitialized = false;
            d.avatarGroup.visible = false;
            d.activity = 'seated-desk';
            d.waypoints = [];
            d.waypointIdx = 0;
          } else {
            d.leaving = true;
            if (d.targetZone === 'personal' && pr) {
              d.waypoints = [
                { x: pr.standWorldPos.x, y: pr.floorY, z: personalAnnex.galleryWalkZ },
                personalAnnex.stairTopWp,
                personalAnnex.stairMidWp,
                personalAnnex.stairBottomWp,
                { x: personalAnnex.portalWorldX, y: 0, z: personalAnnex.portalWorldZ },
                { x: doorWorldX, y: 0, z: doorInnerZ },
                { x: doorWorldX, y: 0, z: doorThresholdZ },
              ];
            } else {
              d.waypoints = buildDoorWalkPath(
                'leave',
                d.targetZone === 'lounge' ? 'lounge' : 'desk',
                d.seat,
                slot,
                table,
                lounge,
                loungeDeckLeft,
                stepCenterZ,
                doorWorldX,
                doorInnerZ,
                doorThresholdZ
              );
            }
            d.waypointIdx = 0;
            d.activity = d.sitBlend > 0.15 ? 'leaving-stand' : 'leaving-walk';
            shadowDirty = true;
          }
        }

        d.avatarGroup.visible = isOccupied || d.leaving;
        if (isOccupied || d.leaving) {
          const slotIdx = (pausedOrder.get(d.studentId) ?? 0) % lounge.slots.length;
          const slot = lounge.slots[slotIdx];
          const pr = personalRooms.find((r) => r.studentId === d.studentId);
          const deskSeatPos = getDeskSeatWorldPos(d.seat);
          const standDeskX = d.seat.x + Math.sin(d.seat.rotationY) * 0.54;
          const standDeskZ = d.seat.z + Math.cos(d.seat.rotationY) * 0.54;
          const standLoungeX = slot.x - Math.sin(slot.rotationY) * 0.36;
          const standLoungeZ = slot.z - Math.cos(slot.rotationY) * 0.36;

          const desiredZone: 'desk' | 'lounge' | 'personal' = isPaused
            ? 'lounge'
            : m?.studySpot === 'personal' && pr
              ? 'personal'
              : 'desk';
          const goalX =
            desiredZone === 'personal' && pr
              ? pr.seatWorldPos.x
              : desiredZone === 'lounge'
                ? slot.x
                : deskSeatPos.x;
          const goalZ =
            desiredZone === 'personal' && pr
              ? pr.seatWorldPos.z
              : desiredZone === 'lounge'
                ? slot.z
                : deskSeatPos.z;
          const goalRotY =
            desiredZone === 'personal' && pr
              ? pr.seatRotY
              : desiredZone === 'lounge'
                ? slot.rotationY
                : d.seat.rotationY;
          const goalSeatY =
            desiredZone === 'personal' && pr
              ? pr.seatY
              : desiredZone === 'lounge'
                ? slot.seatY
                : 0.468;
          const goalGroundY =
            desiredZone === 'personal' && pr
              ? pr.floorY
              : desiredZone === 'lounge'
                ? deckH
                : 0;

          if (isOccupied) {
            if (d.leaving) {
              d.leaving = false;
              d.targetZone = desiredZone;
              d.targetSlotIdx = slotIdx;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              d.waypoints =
                desiredZone === 'personal' && pr
                  ? [
                      { x: personalAnnex.portalWorldX, y: 0, z: personalAnnex.portalWorldZ },
                      personalAnnex.stairBottomWp,
                      personalAnnex.stairMidWp,
                      personalAnnex.stairTopWp,
                      { x: pr.standWorldPos.x, y: pr.floorY, z: personalAnnex.galleryWalkZ },
                      { x: pr.standWorldPos.x, y: pr.floorY, z: pr.standWorldPos.z },
                    ]
                  : [
                      {
                        x: desiredZone === 'lounge' ? standLoungeX : standDeskX,
                        y: goalGroundY,
                        z: desiredZone === 'lounge' ? standLoungeZ : standDeskZ,
                      },
                    ];
              d.waypointIdx = 0;
              d.activity = 'walking';
              shadowDirty = true;
            } else if (!d.avatarInitialized) {
              d.avatarInitialized = true;
              d.leaving = false;
              d.targetZone = desiredZone;
              d.targetSlotIdx = slotIdx;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              d.waypoints = [];
              d.waypointIdx = 0;
              shadowDirty = true;

              if (desiredZone === 'desk' && !prefersReducedMotion) {
                d.currentAvatarX = doorWorldX;
                d.currentAvatarZ = doorThresholdZ;
                d.currentGroundY = 0;
                d.currentAvatarY = 0;
                d.currentAvatarRotY = 0;
                d.sitBlend = 0;
                d.activity = 'walking';
                d.waypoints = buildDoorWalkPath(
                  'enter',
                  'desk',
                  d.seat,
                  slot,
                  table,
                  lounge,
                  loungeDeckLeft,
                  stepCenterZ,
                  doorWorldX,
                  doorInnerZ,
                  doorThresholdZ
                );
              } else if (desiredZone === 'personal' && pr && !prefersReducedMotion) {
                d.currentAvatarX = doorWorldX;
                d.currentAvatarZ = doorInnerZ;
                d.currentGroundY = 0;
                d.currentAvatarY = 0;
                d.currentAvatarRotY = -Math.PI / 2;
                d.sitBlend = 0;
                d.activity = 'walking';
                d.waypoints = [
                  { x: personalAnnex.portalWorldX, y: 0, z: personalAnnex.portalWorldZ },
                  personalAnnex.stairBottomWp,
                  personalAnnex.stairMidWp,
                  personalAnnex.stairTopWp,
                  { x: pr.standWorldPos.x, y: pr.floorY, z: personalAnnex.galleryWalkZ },
                  { x: pr.standWorldPos.x, y: pr.floorY, z: pr.standWorldPos.z },
                ];
              } else {
                d.currentAvatarX = goalX;
                d.currentAvatarZ = goalZ;
                d.currentGroundY = goalGroundY;
                d.currentAvatarY = goalGroundY;
                d.currentAvatarRotY = goalRotY;
                d.sitBlend = 1;
                d.activity = desiredZone === 'lounge' ? 'seated-lounge' : 'seated-desk';
              }
            } else if (desiredZone !== d.targetZone || (desiredZone === 'lounge' && slotIdx !== d.targetSlotIdx)) {
              const prevZone = d.targetZone;
              d.targetZone = desiredZone;
              d.targetSlotIdx = slotIdx;
              d.finalGoalX = goalX;
              d.finalGoalZ = goalZ;
              d.finalGoalRotY = goalRotY;
              d.finalSeatY = goalSeatY;
              shadowDirty = true;

              if (prefersReducedMotion) {
                d.currentAvatarX = goalX;
                d.currentAvatarZ = goalZ;
                d.currentGroundY = goalGroundY;
                d.currentAvatarY = goalGroundY;
                d.currentAvatarRotY = goalRotY;
                d.sitBlend = 1;
                d.waypoints = [];
                d.waypointIdx = 0;
                d.activity = desiredZone === 'lounge' ? 'seated-lounge' : 'seated-desk';
              } else if (desiredZone === 'personal' && pr) {
                d.waypoints = [
                  { x: personalAnnex.portalWorldX, y: 0, z: personalAnnex.portalWorldZ },
                  personalAnnex.stairBottomWp,
                  personalAnnex.stairMidWp,
                  personalAnnex.stairTopWp,
                  { x: pr.standWorldPos.x, y: pr.floorY, z: personalAnnex.galleryWalkZ },
                  { x: pr.standWorldPos.x, y: pr.floorY, z: pr.standWorldPos.z },
                ];
                d.waypointIdx = 0;
                d.activity = d.sitBlend > 0.15 ? 'standing-up' : 'walking';
              } else if (prevZone === 'personal' && pr) {
                d.waypoints = [
                  { x: pr.standWorldPos.x, y: pr.floorY, z: personalAnnex.galleryWalkZ },
                  personalAnnex.stairTopWp,
                  personalAnnex.stairMidWp,
                  personalAnnex.stairBottomWp,
                  { x: personalAnnex.portalWorldX, y: 0, z: personalAnnex.portalWorldZ },
                  ...buildWalkPath(
                    'desk',
                    desiredZone === 'lounge' ? 'lounge' : 'desk',
                    d.seat,
                    slot,
                    table,
                    lounge,
                    loungeDeckLeft,
                    stepCenterZ
                  ).slice(-1),
                ];
                d.waypointIdx = 0;
                d.activity = d.sitBlend > 0.15 ? 'standing-up' : 'walking';
              } else {
                d.waypoints = buildWalkPath(
                  prevZone === 'lounge' ? 'lounge' : 'desk',
                  desiredZone === 'lounge' ? 'lounge' : 'desk',
                  d.seat,
                  slot,
                  table,
                  lounge,
                  loungeDeckLeft,
                  stepCenterZ
                );
                d.waypointIdx = 0;
                d.activity = d.sitBlend > 0.15 ? 'standing-up' : 'walking';
              }
            }
          }

          // ステートマシン更新（立ち上がり → 経路歩行＋階段昇降 → 着席 / 退室ドア通過）
          let walkingOnStairs = false;
          if (d.activity === 'leaving-stand') {
            anySeatMoving = true;
            d.sitBlend = Math.max(0, d.sitBlend - dt * 2.9);
            const standX = d.targetZone === 'lounge' ? standLoungeX : standDeskX;
            const standZ = d.targetZone === 'lounge' ? standLoungeZ : standDeskZ;
            const stepAlpha = 1 - Math.exp(-6.5 * dt);
            d.currentAvatarX += (standX - d.currentAvatarX) * stepAlpha;
            d.currentAvatarZ += (standZ - d.currentAvatarZ) * stepAlpha;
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
              shadowDirty = true;
            } else {
              walkingOnStairs = Boolean(wp.onStairs);
              const speed = walkingOnStairs ? 1.25 : 1.65;
              const dx = wp.x - d.currentAvatarX;
              const dz = wp.z - d.currentAvatarZ;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.04) {
                const move = Math.min(dist, speed * dt);
                d.currentAvatarX += (dx / dist) * move;
                d.currentAvatarZ += (dz / dist) * move;
                const targetYaw = Math.atan2(-dx, -dz);
                d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, targetYaw, 1 - Math.exp(-10 * dt));
                d.walkPhase += dt * (walkingOnStairs ? 7.8 : 9.0);
              }
              d.currentGroundY += (wp.y - d.currentGroundY) * (1 - Math.exp(-9.5 * dt));
              if (dist <= 0.09) {
                d.waypointIdx += 1;
                if (d.waypointIdx >= d.waypoints.length) {
                  d.leaving = false;
                  d.avatarInitialized = false;
                  d.avatarGroup.visible = false;
                  d.activity = 'seated-desk';
                  d.waypoints = [];
                  d.waypointIdx = 0;
                  shadowDirty = true;
                }
              }
            }
          } else if (d.activity === 'standing-up') {
            anySeatMoving = true;
            d.sitBlend = Math.max(0, d.sitBlend - dt * 2.8);
            const standX =
              d.targetZone === 'personal' && pr
                ? pr.standWorldPos.x
                : d.targetZone === 'lounge'
                  ? standDeskX
                  : standLoungeX;
            const standZ =
              d.targetZone === 'personal' && pr
                ? pr.standWorldPos.z
                : d.targetZone === 'lounge'
                  ? standDeskZ
                  : standLoungeZ;
            const stepAlpha = 1 - Math.exp(-6.0 * dt);
            d.currentAvatarX += (standX - d.currentAvatarX) * stepAlpha;
            d.currentAvatarZ += (standZ - d.currentAvatarZ) * stepAlpha;
            if (d.sitBlend <= 0.01) {
              d.sitBlend = 0;
              d.activity = 'walking';
            }
          } else if (d.activity === 'walking') {
            anySeatMoving = true;
            const wp = d.waypoints[d.waypointIdx];
            if (!wp) {
              d.activity = 'sitting-down';
            } else {
              walkingOnStairs = Boolean(wp.onStairs);
              const speed = walkingOnStairs ? 1.15 : 1.48;
              const dx = wp.x - d.currentAvatarX;
              const dz = wp.z - d.currentAvatarZ;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.04) {
                const move = Math.min(dist, speed * dt);
                d.currentAvatarX += (dx / dist) * move;
                d.currentAvatarZ += (dz / dist) * move;
                const targetYaw = Math.atan2(-dx, -dz);
                d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, targetYaw, 1 - Math.exp(-10 * dt));
                d.walkPhase += dt * (walkingOnStairs ? 7.6 : 8.6);
              }
              d.currentGroundY += (wp.y - d.currentGroundY) * (1 - Math.exp(-9.5 * dt));
              if (dist <= 0.08) {
                d.waypointIdx += 1;
                if (d.waypointIdx >= d.waypoints.length) {
                  d.activity = 'sitting-down';
                }
              }
            }
          } else if (d.activity === 'sitting-down') {
            anySeatMoving = true;
            const seatAlpha = 1 - Math.exp(-7.5 * dt);
            d.currentAvatarX += (d.finalGoalX - d.currentAvatarX) * seatAlpha;
            d.currentAvatarZ += (d.finalGoalZ - d.currentAvatarZ) * seatAlpha;
            d.currentGroundY += (goalGroundY - d.currentGroundY) * seatAlpha;
            d.currentAvatarRotY = lerpAngle(d.currentAvatarRotY, d.finalGoalRotY, seatAlpha);
            d.sitBlend = Math.min(1, d.sitBlend + dt * 2.8);
            if (d.sitBlend >= 0.99 && Math.hypot(d.finalGoalX - d.currentAvatarX, d.finalGoalZ - d.currentAvatarZ) < 0.03) {
              d.sitBlend = 1;
              d.currentAvatarX = d.finalGoalX;
              d.currentAvatarZ = d.finalGoalZ;
              d.currentGroundY = goalGroundY;
              d.currentAvatarRotY = d.finalGoalRotY;
              d.activity = d.targetZone === 'lounge' ? 'seated-lounge' : 'seated-desk';
            }
          }

          d.currentAvatarY = d.currentGroundY;
          d.avatarGroup.position.set(d.currentAvatarX, d.currentAvatarY, d.currentAvatarZ);
          d.avatarGroup.rotation.y = d.currentAvatarRotY;

          // 関節ポーズ計算（滑らかなダンピングで硬さを解消）
          const r = d.rig;
          const seed = d.seedIndex * 1.73;
          const poseAlpha = prefersReducedMotion ? 1 : 1 - Math.exp(-10 * dt);
          const localSeatedPelvisY = d.finalSeatY - d.currentGroundY + 0.062;
          const isLowBench = d.targetZone === 'lounge' && d.finalSeatY < 0.36 + deckH;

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
            targetPelvisY = STANDING_HIP_Y + Math.abs(Math.sin(wp)) * 0.030;
            targetTorsoX = walkingOnStairs ? -0.10 : -0.06;
            targetTorsoY = Math.sin(wp) * 0.065;
            targetTorsoZ = Math.cos(wp) * 0.022;
            targetHeadX = -0.02;
            targetHeadY = -Math.sin(wp) * 0.035;
            targetHeadZ = -Math.cos(wp) * 0.014;
            targetLHx = Math.sin(wp) * (walkingOnStairs ? 0.66 : 0.56);
            targetRHx = -Math.sin(wp) * (walkingOnStairs ? 0.66 : 0.56);
            targetLKx = -Math.max(0, Math.cos(wp)) * (walkingOnStairs ? 0.92 : 0.66) - 0.06;
            targetRKx = -Math.max(0, -Math.cos(wp)) * (walkingOnStairs ? 0.92 : 0.66) - 0.06;
            targetLSx = -Math.sin(wp) * 0.44;
            targetRSx = Math.sin(wp) * 0.44;
            targetLEx = 0.22 + Math.max(0, -Math.sin(wp)) * 0.30;
            targetREx = 0.22 + Math.max(0, Math.sin(wp)) * 0.30;
            targetTailX = 0.18 + Math.abs(Math.sin(wp)) * 0.14;
            targetTailZ = Math.cos(wp) * 0.12;
            r.heldPen.visible = false;
            r.heldMug.visible = false;
          } else {
            const isLoungePose = d.targetZone === 'lounge' && d.activity !== 'standing-up'
              ? true
              : d.activity === 'seated-lounge';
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
          preset.isDarkSurface
        );
        if (pr.lastSig !== prevSig) {
          shadowDirty = true;
        }
        if (!prefersReducedMotion && pr.animatedDecorNodes.length > 0) {
          updateDeskAnimatedNodes(pr.animatedDecorNodes, tSec + i * 0.65);
        }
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

      if (enableDofRef.current && renderer.capabilities.isWebGL2) {
        ensureDofTarget();
        if (dofTarget) {
          dofMat.uniforms.uNear.value = camera.near;
          dofMat.uniforms.uFar.value = camera.far;
          dofMat.uniforms.uFocus.value = camDist;
          dofMat.uniforms.uAperture.value = clamp(0.0009 * Math.sqrt(currentZoom), 0.0007, 0.0016);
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

      // 頭上バッジ投影（値変化時のみ DOM 書込みでリコンポジット抑制）
      for (let i = 0; i < desks.length; i += 1) {
        const d = desks[i];
        const el = badgeRefs.current.get(d.studentId);
        if (!el) continue;

        const m = memberById.get(d.studentId);
        const isOccupied = m?.status === 'running' || m?.status === 'paused';

        if (isOccupied) {
          tmpProj.set(
            d.currentAvatarX,
            d.avatarGroup.position.y + d.rig.pelvisPivot.position.y + 0.94,
            d.currentAvatarZ
          );
        } else {
          tmpProj.set(d.seat.tableFocusX, 1.16, d.seat.tableFocusZ);
        }
        tmpProj.project(camera);

        const px = Math.round(((tmpProj.x * 0.5 + 0.5) * currentWidth) * 2) / 2;
        const py = Math.round(((-tmpProj.y * 0.5 + 0.5) * currentHeight) * 2) / 2;
        const nextTransform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`;
        const nextZ = String(Math.max(1, Math.min(40, Math.round((1 - tmpProj.z) * 20))));
        const nextOp = tmpProj.z > 1 || tmpProj.z < -1 ? '0' : '1';
        if (nextTransform !== d.lastTransform) {
          d.lastTransform = nextTransform;
          el.style.transform = nextTransform;
        }
        if (nextZ !== d.lastZIndex) {
          d.lastZIndex = nextZ;
          el.style.zIndex = nextZ;
        }
        if (nextOp !== d.lastOpacity) {
          d.lastOpacity = nextOp;
          el.style.opacity = nextOp;
        }
      }

      if (loungeLabelRef.current) {
        tmpProj.set(lounge.centerX + 0.08, deckH + 0.06, lounge.centerZ + lounge.depth / 2 - 0.14);
        tmpProj.project(camera);
        const lx = Math.round(((tmpProj.x * 0.5 + 0.5) * currentWidth) * 2) / 2;
        const ly = Math.round(((-tmpProj.y * 0.5 + 0.5) * currentHeight) * 2) / 2;
        const nextLT = `translate3d(${lx}px, ${ly}px, 0) translate(-50%, 0)`;
        const nextLO = currentZoom > 2.4 ? '0' : '0.94';
        if (nextLT !== lastLoungeTransform) {
          lastLoungeTransform = nextLT;
          loungeLabelRef.current.style.transform = nextLT;
        }
        if (nextLO !== lastLoungeOpacity) {
          lastLoungeOpacity = nextLO;
          loungeLabelRef.current.style.opacity = nextLO;
        }
      }
    };

    const tick = (nowMs: number) => {
      rafId = 0;
      if (!isVisible || !isIntersecting || pausedRef.current || contextLost) return;
      if (isLite) {
        const isInteracting =
          activePointers.size > 0 ||
          pressedKeys.size > 0 ||
          enterAnimRef.current.active ||
          Math.abs(targetAzimuth - azimuth) > 0.003 ||
          Math.abs(targetElevation - elevation) > 0.003 ||
          Math.abs(targetZoom - currentZoom) > 0.003 ||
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
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      disposeObjectTree(scene);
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
  }, [layoutKey]);

  const preset = TIME_PRESETS[timeMode];
  const isDark = preset.isDarkSurface;

  return (
    <div
      className="relative isolate z-0 h-full w-full overflow-hidden select-none transition-[background] duration-700"
      style={{ background: preset.backdropGradient }}
    >
      {/* Three.js 透過フルブリード Canvas */}
      <div ref={containerRef} className="absolute inset-0 z-0" />

      {/* 頭上バッジ＋休憩スペースラベル（isolate z-0 で完全隔離） */}
      <div className="pointer-events-none absolute inset-0 isolate z-0 overflow-hidden">
        <div
          ref={loungeLabelRef}
          className={`absolute left-0 top-0 z-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide shadow-[0_2px_10px_rgba(15,23,42,0.14)] sm:backdrop-blur-sm ${
            isDark
              ? 'bg-[#1E293B]/92 sm:bg-[#1E293B]/82 text-slate-100'
              : 'bg-white/94 sm:bg-white/85 text-slate-700'
          }`}
        >
          休憩スペース
        </div>

        {members.map((member) => {
          const isRunning = member.status === 'running';
          const isPaused = member.status === 'paused';
          const isOccupied = isRunning || isPaused;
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
              {!compact && isOccupied && member.studyNote && (() => {
                const canEditMine = member.isMe && Boolean(onClickMyBubble);
                const bubbleVisCls = isFocused ? 'block' : 'hidden sm:block';
                const bubbleCls = `${bubbleVisCls} relative max-w-[168px] rounded-2xl px-2.5 py-1 text-[10.5px] font-bold leading-snug shadow-[0_4px_14px_rgba(15,23,42,0.16)] break-words text-center sm:backdrop-blur-sm ${
                  isDark
                    ? 'bg-[#243248]/96 sm:bg-[#243248]/90 text-amber-50'
                    : 'bg-white/96 sm:bg-white/92 text-slate-900'
                }`;
                const tailCls = `pointer-events-none absolute left-1/2 -bottom-[4px] size-2 -translate-x-1/2 rotate-45 ${
                  isDark
                    ? 'bg-[#243248]'
                    : 'bg-white'
                }`;
                if (canEditMine) {
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickMyBubble?.();
                      }}
                      title="一言ふきだしを編集"
                      className={`pointer-events-auto cursor-pointer transition-transform hover:scale-105 active:scale-95 ${bubbleCls}`}
                    >
                      <span className="line-clamp-2">{member.studyNote}</span>
                      <span aria-hidden="true" className={tailCls} />
                    </button>
                  );
                }
                return (
                  <div className={bubbleCls}>
                    <span className="line-clamp-2">{member.studyNote}</span>
                    <span aria-hidden="true" className={tailCls} />
                  </div>
                );
              })()}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectStudent(isFocused ? null : member.studentId);
                }}
                className={`pointer-events-auto cursor-pointer transition-transform hover:scale-105 active:scale-95 shadow-[0_2px_10px_rgba(15,23,42,0.14)] sm:backdrop-blur-sm ${
                  isOccupied
                    ? `inline-flex items-center gap-1.5 rounded-full pl-0.5 pr-2.5 py-0.5 ${
                        isFocused ? 'ring-2 ring-blue-500/70' : ''
                      } ${
                        isDark
                          ? 'bg-[#1E293B]/94 sm:bg-[#1E293B]/86 text-slate-50'
                          : 'bg-white/95 sm:bg-white/90 text-slate-900'
                      }`
                    : `inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                        isFocused
                          ? 'opacity-100 ring-2 ring-blue-500/70'
                          : 'opacity-90 hover:opacity-100'
                      } ${
                        isDark
                          ? 'bg-[#1E293B]/92 sm:bg-[#1E293B]/80 text-slate-200'
                          : 'bg-white/94 sm:bg-white/86 text-slate-700'
                      }`
                }`}
                title={`${member.displayName}の席にフォーカス`}
              >
                <StudentAvatar
                  avatarUrl={member.avatarUrl}
                  icon={member.icon}
                  color={member.isMe ? '#0057FF' : member.color}
                  name={member.displayName}
                  size="xs"
                  shape="circle"
                  className={
                    isOccupied
                      ? `!size-5 !text-[10px] !ring-2 ${
                          isRunning
                            ? member.isMe
                              ? '!ring-blue-500'
                              : '!ring-emerald-500'
                            : '!ring-amber-400'
                        }`
                      : '!size-4 !text-[9px] !ring-1 !ring-transparent'
                  }
                />
                <span className="max-w-[60px] truncate text-[10px] font-bold leading-none">
                  {member.displayName}
                </span>
                {isRunning ? (
                  <span
                    className={`text-[10px] font-extrabold font-numbers tabular-nums leading-none ${
                      isDark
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
                ) : isPaused ? (
                  <span
                    className={`text-[10px] font-extrabold leading-none ${
                      isDark ? 'text-amber-300' : 'text-amber-700'
                    }`}
                  >
                    休憩中
                  </span>
                ) : member.studyMinutes > 0 ? (
                  <span
                    className={`text-[10px] font-semibold font-numbers tabular-nums leading-none ${
                      isDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {formatDuration(member.studyMinutes)}
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
