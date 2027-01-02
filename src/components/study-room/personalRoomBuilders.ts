import * as THREE from 'three';
import {
  getDeskItemById,
  getRoomStatusPreset,
  serializeDeskPublicConfig,
  type DeskChestCategory,
  type DeskItemRarity,
  type DeskLevel,
  type DeskRoomStatus,
  type DeskSlotId,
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
import type { LoungeSlot, StudyRoomMember } from './types';

export const FLOOR_2_Y = 2.75;
export const WING_MIN_X = -1.10;
export const WING_MAX_X = 8.10;
export const WING_MIN_Z = -5.60;
export const WING_MAX_Z = -0.35;
export const ALCOVE_MAX_X = 1.68;
export const CUBICLE_W = 2.12;
export const CUBICLE_D = 3.31;
export const GALLERY_WALK_Z = -1.15;

export const STAIR_X = 0.42;
export const STAIR_W = 1.06;
export const STAIR_Z_START = 3.65;
export const STAIR_Z_END = -0.35;
export const STAIR_STEPS = 16;

export interface PersonalStairWaypoint {
  x: number;
  y: number;
  z: number;
  onStairs?: boolean;
}

export interface PersonalRoomItemHitboxData {
  deskItemId: string;
  deskItemName: string;
  deskItemSlot: DeskSlotId;
  deskItemCategory: DeskChestCategory;
  deskItemRarity: DeskItemRarity;
  deskOwnerStudentId: string;
  deskOwnerName: string;
  isMyDeskItem: boolean;
}

export interface PersonalRoomSlotMarker {
  slot: DeskSlotId;
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  padMat: THREE.MeshBasicMaterial;
  hitbox: THREE.Mesh;
}

export interface PersonalRoomRuntime {
  studentId: string;
  isMe: boolean;
  displayName: string;
  floorY: number;
  isAlcove: boolean;
  worldCenter: THREE.Vector3;
  deskCenterWorld: THREE.Vector3;
  seatWorldPos: THREE.Vector3;
  standWorldPos: THREE.Vector3;
  doorwayWorldPos: THREE.Vector3;
  seatY: number;
  seatRotY: number;
  roomGroup: THREE.Group;
  chairGroup: THREE.Group;
  deskCustomGroup: THREE.Group;
  wallCustomGroup: THREE.Group;
  deskLevelGroup: THREE.Group;
  lampContainer: THREE.Group;
  matHitboxGroup: THREE.Group;
  lampBulbMat: THREE.MeshStandardMaterial;
  deskMatMeshMat: THREE.MeshStandardMaterial;
  roomNumber: number;
  nameplateCanvas: HTMLCanvasElement;
  nameplateTex: THREE.CanvasTexture;
  statusCanvas: HTMLCanvasElement;
  statusTex: THREE.CanvasTexture;
  stickyNoteCanvas: HTMLCanvasElement;
  stickyNoteTex: THREE.CanvasTexture;
  stickyNoteGroup: THREE.Group;
  animatedDecorNodes: DeskAnimatedNode[];
  itemHitboxes: THREE.Mesh[];
  slotMarkers: PersonalRoomSlotMarker[];
  currentSymbolOffsetY: number;
  backFaceLocalZ: number;
  popInEntries: Array<{ object: THREE.Object3D; progress: number }>;
  lastSlotItems: Partial<Record<DeskSlotId, string>>;
  lastSig: string;
  lastStatusPlaqueSig: string;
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
  courtyardSlots: LoungeSlot[];
  courtyardDeckY: number;
  courtyardHighlightBounds: { minX: number; maxX: number; minZ: number; maxZ: number; y: number };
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
  animateCourtyard: (tSec: number) => void;
  triggerCatHappy: () => void;
}

function drawRoomNameplate(
  canvas: HTMLCanvasElement,
  roomNumber: number,
  displayName: string,
  level: DeskLevel,
  accentColor: string,
  isMe: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  // Architectural wooden plaque base
  const woodGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (isMe) {
    woodGrad.addColorStop(0, '#314961');
    woodGrad.addColorStop(1, '#203142');
  } else {
    woodGrad.addColorStop(0, '#F5E7CE');
    woodGrad.addColorStop(1, '#E5CFA9');
  }
  ctx.fillStyle = woodGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal wood grain streaks
  ctx.fillStyle = isMe ? 'rgba(255,255,255,0.04)' : 'rgba(138,98,52,0.06)';
  for (let y = 12; y < h; y += 16) {
    ctx.fillRect(0, y, w, 3);
  }

  // Inner carved border
  ctx.strokeStyle = isMe ? 'rgba(229,189,103,0.52)' : 'rgba(138,98,52,0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Left color accent bar
  ctx.fillStyle = accentColor || '#47627A';
  ctx.fillRect(8, 8, 14, h - 16);

  // Tiny brass corner pins
  const drawPin = (px: number, py: number) => {
    const pg = ctx.createRadialGradient(px - 2, py - 2, 1, px, py, 7);
    pg.addColorStop(0, '#FFF1BD');
    pg.addColorStop(0.55, '#D4A847');
    pg.addColorStop(1, '#8C6820');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPin(30, 22);
  drawPin(w - 24, 22);
  drawPin(30, h - 22);
  drawPin(w - 24, h - 22);

  // Micro room number tag
  const roomTag = `ROOM ${String(roomNumber).padStart(2, '0')}`;
  ctx.fillStyle = isMe ? '#B9D0E6' : '#7B6244';
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(roomTag, 46, 20);

  // Display name
  ctx.fillStyle = isMe ? '#F8FAFC' : '#24303C';
  ctx.font = 'bold 50px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(displayName.slice(0, 6), 46, 100);

  // Metallic Lv emblem
  const badgeText = `Lv.${level}`;
  const badgeW = 114;
  const badgeH = 62;
  const bx = w - badgeW - 36;
  const by = (h - badgeH) / 2;
  const metalGrad = ctx.createLinearGradient(bx, by, bx, by + badgeH);
  if (level >= 4) {
    metalGrad.addColorStop(0, '#FCE694');
    metalGrad.addColorStop(0.5, '#E4B84A');
    metalGrad.addColorStop(1, '#B38322');
  } else if (level >= 3) {
    metalGrad.addColorStop(0, '#96BE9B');
    metalGrad.addColorStop(1, '#588261');
  } else if (level >= 2) {
    metalGrad.addColorStop(0, '#89ACC8');
    metalGrad.addColorStop(1, '#4C6F8A');
  } else {
    metalGrad.addColorStop(0, '#7B8FA1');
    metalGrad.addColorStop(1, '#4D6172');
  }
  ctx.fillStyle = metalGrad;
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, badgeH, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = level >= 4 ? '#2B2212' : '#FFFFFF';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + badgeW / 2, by + badgeH / 2 + 1);
}

type StatusVectorIcon =
  | 'book'
  | 'pencil'
  | 'tree'
  | 'sofa'
  | 'utensils'
  | 'walk'
  | 'coffee'
  | 'bag'
  | 'bath'
  | 'moon'
  | 'sparkle'
  | 'pin';

function drawStatusVectorIcon(
  ctx: CanvasRenderingContext2D,
  kind: StatusVectorIcon,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'book':
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(0, r * 0.72);
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(-r * 0.8, -r * 0.45);
      ctx.lineTo(-r * 0.8, r * 0.55);
      ctx.lineTo(0, r * 0.72);
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(r * 0.8, -r * 0.45);
      ctx.lineTo(r * 0.8, r * 0.55);
      ctx.lineTo(0, r * 0.72);
      ctx.stroke();
      break;
    case 'pencil':
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, r * 0.65);
      ctx.lineTo(-r * 0.5, r * 0.12);
      ctx.lineTo(r * 0.45, -r * 0.75);
      ctx.lineTo(r * 0.75, -r * 0.45);
      ctx.lineTo(-r * 0.2, r * 0.45);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'sofa':
      ctx.beginPath();
      ctx.roundRect(-r * 0.78, -r * 0.25, r * 1.56, r * 0.65, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.25);
      ctx.lineTo(-r * 0.62, -r * 0.6);
      ctx.lineTo(r * 0.62, -r * 0.6);
      ctx.lineTo(r * 0.62, -r * 0.25);
      ctx.moveTo(-r * 0.62, r * 0.42);
      ctx.lineTo(-r * 0.62, r * 0.68);
      ctx.moveTo(r * 0.62, r * 0.42);
      ctx.lineTo(r * 0.62, r * 0.68);
      ctx.stroke();
      break;
    case 'tree':
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.lineTo(-r * 0.62, r * 0.05);
      ctx.lineTo(r * 0.62, r * 0.05);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.05);
      ctx.lineTo(0, r * 0.75);
      ctx.stroke();
      break;
    case 'coffee':
      ctx.beginPath();
      ctx.roundRect(-r * 0.58, -r * 0.3, r * 1.0, r * 0.85, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.44, r * 0.12, r * 0.24, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.68, r * 0.68);
      ctx.lineTo(r * 0.58, r * 0.68);
      ctx.stroke();
      break;
    case 'utensils':
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, -r * 0.7);
      ctx.lineTo(-r * 0.4, r * 0.7);
      ctx.moveTo(-r * 0.6, -r * 0.7);
      ctx.lineTo(-r * 0.6, -r * 0.15);
      ctx.moveTo(-r * 0.2, -r * 0.7);
      ctx.lineTo(-r * 0.2, -r * 0.15);
      ctx.moveTo(r * 0.4, r * 0.7);
      ctx.lineTo(r * 0.4, -r * 0.7);
      ctx.arc(r * 0.25, -r * 0.3, r * 0.22, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      break;
    case 'moon':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0.6, Math.PI * 1.75);
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();
}

function resolveStatusDisplay(
  member: StudyRoomMember | undefined,
  roomStatus: DeskRoomStatus | null | undefined
): { label: string; icon: StatusVectorIcon | null; bgColor: string; textColor: string } {
  if (member?.status === 'running' && member.sourceApp === 'studyquest') {
    const mins = Math.max(0, Math.floor((member.liveElapsedSec || 0) / 60));
    return {
      label: mins > 0 ? `StudyQuestで勉強中 ${mins}分` : 'StudyQuestで勉強中',
      icon: 'sparkle',
      bgColor: '#0F6F65',
      textColor: '#ECFDF5',
    };
  }
  if (member?.status === 'running' && member.studySpot === 'personal') {
    return {
      label: '2F個室で勉強中',
      icon: 'book',
      bgColor: '#285240',
      textColor: '#ECFDF5',
    };
  }
  if (member?.status === 'running') {
    return {
      label: '1F大机で勉強中',
      icon: 'pencil',
      bgColor: '#314D6A',
      textColor: '#EFF6FF',
    };
  }
  if (member?.status === 'paused') {
    if (member.studySpot === 'courtyard') {
      return {
        label: '中庭ベンチ休憩',
        icon: 'tree',
        bgColor: '#3F6A52',
        textColor: '#ECFDF5',
      };
    }
    return {
      label: '1Fソファ休憩',
      icon: 'sofa',
      bgColor: '#7A572A',
      textColor: '#FFFBEB',
    };
  }
  if (roomStatus && roomStatus.text) {
    const presetMeta = getRoomStatusPreset(roomStatus.preset);
    const iconMap: Record<string, StatusVectorIcon> = {
      meal: 'utensils',
      out: 'walk',
      break: 'coffee',
      club: 'bag',
      bath: 'bath',
      sleep: 'moon',
      free: 'sparkle',
    };
    return {
      label: roomStatus.text,
      icon: presetMeta ? (iconMap[presetMeta.id] ?? 'pin') : 'pin',
      bgColor: presetMeta?.color || '#47627A',
      textColor: '#FFFFFF',
    };
  }
  return {
    label: '空室',
    icon: null,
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
  const isOccupied = member?.status === 'running' || member?.status === 'paused' || Boolean(roomStatus?.text);

  ctx.clearRect(0, 0, w, h);

  // Wooden outer hanging board
  const boardGrad = ctx.createLinearGradient(0, 0, 0, h);
  boardGrad.addColorStop(0, '#E9D3AF');
  boardGrad.addColorStop(1, '#CFAF82');
  ctx.fillStyle = boardGrad;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 22);
  ctx.fill();

  ctx.strokeStyle = isOccupied ? '#F4C968' : 'rgba(110,80,44,0.34)';
  ctx.lineWidth = isOccupied ? 5 : 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 20);
  ctx.stroke();

  // Inner status pill
  ctx.fillStyle = st.bgColor;
  ctx.beginPath();
  ctx.roundRect(16, 15, w - 32, h - 30, 14);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = st.textColor;
  const shortLabel = st.label;
  const fontSize = shortLabel.length <= 10 ? 40 : shortLabel.length <= 14 ? 30 : 25;
  ctx.font = `bold ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  const maxContentW = w - 64;
  if (st.icon) {
    const iconSize = fontSize >= 36 ? 32 : 26;
    const gap = fontSize >= 36 ? 14 : 10;
    const maxTextW = Math.max(80, maxContentW - iconSize - gap);
    const measuredW = ctx.measureText(shortLabel).width;
    const textW = Math.min(measuredW, maxTextW);
    const totalW = iconSize + gap + textW;
    const startX = (w - totalW) / 2;
    drawStatusVectorIcon(ctx, st.icon, startX + iconSize / 2, h / 2 + 1, iconSize, st.textColor);
    ctx.textAlign = 'left';
    ctx.fillText(shortLabel, startX + iconSize + gap, h / 2 + 2, maxTextW);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(shortLabel, w / 2, h / 2 + 2, maxContentW);
  }
}

function drawStickyNotePlaque(canvas: HTMLCanvasElement, text: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Pastel butter-yellow sticky note body
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#FFF6B8');
  bg.addColorStop(1, '#FDE68A');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(8, 18);
  ctx.lineTo(w - 8, 18);
  ctx.lineTo(w - 8, h - 42);
  ctx.lineTo(w - 42, h - 8);
  ctx.lineTo(8, h - 8);
  ctx.closePath();
  ctx.fill();

  // Subtle folded corner crease
  ctx.fillStyle = '#EBD06E';
  ctx.beginPath();
  ctx.moveTo(w - 42, h - 8);
  ctx.lineTo(w - 42, h - 42);
  ctx.lineTo(w - 8, h - 42);
  ctx.closePath();
  ctx.fill();

  // Top translucent masking tape
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.fillRect(w / 2 - 44, 4, 88, 28);

  // Subtle note text (wrap up to 2 short lines)
  const clean = text.trim().slice(0, 14);
  const line1 = clean.slice(0, 7);
  const line2 = clean.slice(7, 14);
  ctx.fillStyle = '#3B321C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  if (line2) {
    ctx.fillText(line1, w / 2, h * 0.43);
    ctx.fillText(line2, w / 2, h * 0.67);
  } else {
    ctx.fillText(line1, w / 2, h * 0.55);
  }
}

/**
 * 陽だまりで丸まって眠るローポリ茶トラ猫（クリックで耳ピン＋喜びホップ）
 */
function buildSleepingCourtyardCat(): {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  earL: THREE.Mesh;
  earR: THREE.Mesh;
  tailTipPivot: THREE.Group;
  hitbox: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const furOrange = new THREE.MeshStandardMaterial({ color: '#DF8E4E', roughness: 0.86 });
  const furStripe = new THREE.MeshStandardMaterial({ color: '#B0622F', roughness: 0.88 });
  const furCream = new THREE.MeshStandardMaterial({ color: '#F6E6CF', roughness: 0.88 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#E89AA5', roughness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#3B291E', roughness: 0.60 });

  // Soft curled sleeping cushion mat underneath cat
  const catMat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.30, 0.032, 12),
    new THREE.MeshStandardMaterial({ color: '#E8DEC8', roughness: 0.94 })
  );
  catMat.position.y = 0.016;
  catMat.receiveShadow = true;
  group.add(catMat);

  // Curled torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), furOrange);
  body.scale.set(1.22, 0.74, 0.96);
  body.position.set(-0.02, 0.125, 0.01);
  body.castShadow = true;
  body.receiveShadow = true;
  bodyPivot.add(body);

  // Tabby stripes across back
  for (let i = 0; i < 3; i += 1) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, 0.24), furStripe);
    stripe.position.set(-0.10 + i * 0.075, 0.215, 0.01);
    stripe.rotation.z = (i - 1) * 0.14;
    bodyPivot.add(stripe);
  }

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), furOrange);
  head.scale.set(1.08, 0.92, 0.98);
  head.position.set(0.15, 0.145, 0.09);
  head.castShadow = true;
  bodyPivot.add(head);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), furCream);
  muzzle.scale.set(1.15, 0.72, 0.85);
  muzzle.position.set(0.23, 0.12, 0.12);
  bodyPivot.add(muzzle);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.022), pinkMat);
  nose.position.set(0.275, 0.132, 0.135);
  bodyPivot.add(nose);

  // Cozy closed eyes
  for (const zOff of [-0.032, 0.032]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.009, 0.028), eyeMat);
    eye.position.set(0.242, 0.165, 0.11 + zOff);
    eye.rotation.y = 0.35;
    bodyPivot.add(eye);
  }

  // Ears (animated when petted)
  const earGeo = new THREE.ConeGeometry(0.042, 0.075, 4);
  const earL = new THREE.Mesh(earGeo, furOrange);
  earL.position.set(0.135, 0.242, 0.028);
  earL.rotation.set(-0.22, 0.2, 0.12);
  earL.castShadow = true;
  bodyPivot.add(earL);

  const earR = new THREE.Mesh(earGeo, furOrange);
  earR.position.set(0.155, 0.242, 0.148);
  earR.rotation.set(0.22, 0.2, -0.08);
  earR.castShadow = true;
  bodyPivot.add(earR);

  // Tucked front paws
  const pawGeo = new THREE.SphereGeometry(0.042, 7, 6);
  const pawL = new THREE.Mesh(pawGeo, furCream);
  pawL.scale.set(1.2, 0.65, 0.9);
  pawL.position.set(0.14, 0.056, 0.18);
  bodyPivot.add(pawL);

  const pawR = new THREE.Mesh(pawGeo, furCream);
  pawR.scale.set(1.2, 0.65, 0.9);
  pawR.position.set(0.21, 0.056, 0.02);
  bodyPivot.add(pawR);

  // Curled tail with movable tip
  const tailBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.20, 7), furOrange);
  tailBase.position.set(-0.21, 0.068, 0.09);
  tailBase.rotation.set(0.18, 0.25, Math.PI / 2 - 0.18);
  bodyPivot.add(tailBase);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.position.set(-0.18, 0.066, 0.16);
  const tailTip = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.028, 0.16, 7), furStripe);
  tailTip.position.set(0.06, 0.0, 0.04);
  tailTip.rotation.set(0, -0.62, Math.PI / 2);
  tailTipPivot.add(tailTip);
  bodyPivot.add(tailTipPivot);

  // Clickable pet hitbox
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.44, 0.68),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.set(0, 0.22, 0);
  hitbox.userData.petCat = true;
  group.add(hitbox);

  return { group, bodyPivot, earL, earR, tailTipPivot, hitbox };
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

  const rowCount = 3; // 固定4個室（Room 1 アルコーブ ＋ Room 2〜4 ゆったり列個室）
  const wingMinX = WING_MIN_X;
  const wingMaxX = WING_MAX_X; // -1.10 + 2.78 + 3*2.12 ≈ 8.04 → 8.10m
  const wingMinZ = WING_MIN_Z;
  const wingMaxZ = WING_MAX_Z;
  const wingW = wingMaxX - wingMinX;
  const wingD = wingMaxZ - wingMinZ;
  const wingCenterX = (wingMinX + wingMaxX) / 2;
  const wingCenterZ = (wingMinZ + wingMaxZ) / 2;

  const wallT = 0.12;
  const fasciaH = 0.24;
  const fasciaT = 0.12;
  const f2SoffitY = FLOOR_2_Y - fasciaH; // 2.51m clear ceiling height!

  // ── 共通PBRマテリアル（Wood / Concrete / Metal / Glass / Foliage） ──
  const birchMat = new THREE.MeshPhysicalMaterial({
    color: '#EACFA3',
    map: birchTex,
    bumpMap: woodBumpTex,
    bumpScale: 0.018,
    roughness: 0.68,
    clearcoat: 0.30,
    clearcoatRoughness: 0.28,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: '#EBD3AE',
    map: woodDeckTex,
    bumpMap: woodBumpTex,
    bumpScale: 0.020,
    roughness: 0.78,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#47627A',
    roughness: 0.30,
    metalness: 0.62,
    envMapIntensity: 1.25,
  });
  const dividerMat = new THREE.MeshStandardMaterial({
    color: '#DCE3DB',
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
    color: '#DFDAD1',
    bumpMap: plasterBumpTex,
    bumpScale: 0.016,
    roughness: 0.90,
  });
  const ficusLeafMatA = new THREE.MeshStandardMaterial({
    color: '#4E8A5B',
    roughness: 0.86,
  });
  const ficusLeafMatB = new THREE.MeshStandardMaterial({
    color: '#6BA470',
    roughness: 0.84,
  });
  const ficusLeafMatC = new THREE.MeshStandardMaterial({
    color: '#8EC282',
    roughness: 0.82,
  });
  const glassRailMat = new THREE.MeshPhysicalMaterial({
    color: '#E6F2FA',
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.92,
    envMapIntensity: 1.45,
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

  // ── 2. 階段下の構造コア壁 ＋ 窪んだ木製玄関ドア（coreZEnd = -1.85 で階段下通路を広く開放！） ──
  const coreZStart = wingMinZ + wallT;
  const coreZEnd = -1.85;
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

  // ドア（階段左側 x = -0.58, z = -0.55）
  const doorWorldX = -0.58;
  const doorThresholdZ = coreZEnd + 0.04;
  const doorInnerZ = doorThresholdZ + 0.62;
  const doorW = 0.68;
  const doorH = 2.02;

  const doorFrameMat = new THREE.MeshStandardMaterial({ color: '#4E6070', roughness: 0.72 });
  const doorFrameBack = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.10, doorH + 0.06, 0.06),
    doorFrameMat
  );
  doorFrameBack.position.set(doorWorldX, doorH / 2 + 0.01, coreZEnd + 0.03);
  annexGroup.add(doorFrameBack);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(doorWorldX - doorW / 2, 0.01, coreZEnd + 0.082);
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 0.02, doorH - 0.02, 0.045),
    new THREE.MeshStandardMaterial({ color: '#586A7A', roughness: 0.64 })
  );
  doorLeaf.position.set((doorW - 0.02) / 2, (doorH - 0.02) / 2, 0);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);

  const doorHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.18, 0.04),
    lampBrassMat
  );
  doorHandle.position.set(doorW - 0.12, 0.98, 0.036);
  doorPivot.add(doorHandle);
  annexGroup.add(doorPivot);

  // ── 3. 1Fピロティ中庭（ウッドデッキ・背面壁＋掲示板・鉄骨柱6本・フィカス3本・洗練ベンチ3脚・カフェ） ──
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

  // 週間目標掲示板（鉄骨柱 x=1.46 / 4.70 / 7.94 と絶対に重ならない x = 3.25）
  const boardX = 3.25;
  const boardY = 1.50;
  const boardZ = wingMinZ + wallT + 0.04;
  const boardFrameMat = registerBackFade(
    new THREE.MeshStandardMaterial({ color: '#EACFA3', map: birchTex, roughness: 0.76 })
  );
  const boardFrame = new THREE.Mesh(
    createSoftBoxGeometry(1.72, 1.02, 0.052, 0.014),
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
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.88), boardFaceMat);
  boardFace.position.set(boardX, boardY, boardZ + 0.034);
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

  // スレート青スリムピロティ鉄骨柱（6本・掲示板を絶対に横切らない配置）
  const colH = f2SoffitY - deckTopY;
  const colGeo = new THREE.BoxGeometry(0.14, colH, 0.14);
  const colXs = [1.46, 4.70, 7.94];
  const colZs = [-5.32, -0.49];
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
  const ficusPositions: Array<[number, number, number]> = [
    [1.72, -0.92, 1.08],
    [4.52, -0.92, 1.02],
    [7.42, -1.25, 1.12],
  ];
  for (const [tx, tz, scale] of ficusPositions) {
    const tree = buildCourtyardFicusTree(
      scale,
      planterMat,
      soilMat,
      stemMat,
      ficusLeafMatA,
      ficusLeafMatB,
      ficusLeafMatC
    );
    tree.position.set(tx, deckTopY, tz);
    annexGroup.add(tree);
    addContactAo(tx, deckTopY, tz, 0.84 * scale, 0.84 * scale);
  }

  // スリムなダークスチール脚のすのこ木製ベンチ3脚（参考画像一致・重厚なブロック脚を廃止）
  const buildSlattedBench = (lenX: number, depZ: number) => {
    const bg = new THREE.Group();
    const slats = 3;
    const gap = 0.024;
    const isAlongX = lenX >= depZ;
    const seatY = 0.42;
    const slatThick = 0.044;
    const slatSpan = ((isAlongX ? depZ : lenX) - gap * (slats - 1)) / slats;

    for (let i = 0; i < slats; i += 1) {
      const offset = -((isAlongX ? depZ : lenX) / 2) + slatSpan / 2 + i * (slatSpan + gap);
      const slat = new THREE.Mesh(
        createSoftBoxGeometry(
          isAlongX ? lenX : slatSpan,
          slatThick,
          isAlongX ? slatSpan : depZ,
          0.010
        ),
        birchMat
      );
      slat.position.set(isAlongX ? 0 : offset, seatY - slatThick / 2, isAlongX ? offset : 0);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bg.add(slat);
    }

    // 細いスチールフレーム脚（左右2組の門型・0.042m角）
    const legH = seatY - slatThick;
    const endOff = (isAlongX ? lenX : depZ) * 0.40;
    const frameW = (isAlongX ? depZ : lenX) * 0.82;
    for (const off of [-endOff, endOff]) {
      const sideOffA = -frameW / 2 + 0.022;
      const sideOffB = frameW / 2 - 0.022;
      for (const sOff of [sideOffA, sideOffB]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.042, legH, 0.042), steelMat);
        post.position.set(
          isAlongX ? off : sOff,
          legH / 2,
          isAlongX ? sOff : off
        );
        post.castShadow = true;
        bg.add(post);
      }
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? 0.042 : frameW, 0.036, isAlongX ? frameW : 0.042),
        steelMat
      );
      rail.position.set(isAlongX ? off : 0, legH - 0.02, isAlongX ? 0 : off);
      bg.add(rail);
      const stretcher = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? 0.032 : frameW - 0.04, 0.028, isAlongX ? frameW - 0.04 : 0.032),
        steelMat
      );
      stretcher.position.set(isAlongX ? off : 0, 0.12, isAlongX ? 0 : off);
      bg.add(stretcher);
    }
    return bg;
  };

  const benchSpecs: Array<[number, number, number, number]> = [
    [3.10, -1.25, 1.40, 0.44],
    [5.90, -1.25, 1.40, 0.44],
    [6.20, -4.05, 1.40, 0.44],
  ];
  for (const [bx, bz, blx, bdz] of benchSpecs) {
    const bench = buildSlattedBench(blx, bdz);
    bench.position.set(bx, deckTopY, bz);
    annexGroup.add(bench);
    addContactAo(bx, deckTopY, bz, blx + 0.24, bdz + 0.24);
  }

  // 中庭ベンチの固定着席スロット4枠（seedIndex % 4 で専用割当）
  const courtyardSlots: LoungeSlot[] = [
    { x: 2.75, z: -1.25, rotationY: 0, seatY: deckTopY + 0.43 },
    { x: 3.45, z: -1.25, rotationY: 0, seatY: deckTopY + 0.43 },
    { x: 5.55, z: -1.25, rotationY: 0, seatY: deckTopY + 0.43 },
    { x: 6.20, z: -4.05, rotationY: Math.PI, seatY: deckTopY + 0.43 },
  ];

  // 中庭ベンチのクリック移動ヒットボックス（2Fスラブ下に厳密収容して上の個室と干渉ゼロ）
  const courtyardHit = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 0.36, 1.15, deckD - 0.36),
    hitboxMat
  );
  courtyardHit.position.set((deckXMin + deckXMax) / 2, deckTopY + 0.58, (deckZMin + deckZMax) / 2);
  courtyardHit.userData.moveSpot = 'courtyard';
  annexGroup.add(courtyardHit);
  hitboxes.push(courtyardHit);

  // セルフ・カフェカウンター（ピロティ奥左の落ち着いたアルコーブ）
  const cafeCounter = buildSelfCafeCounter(
    birchMat,
    steelMat,
    lampBrassMat,
    mugMat,
    (m) => m
  );
  cafeCounter.position.set(1.95, deckTopY, -4.55);
  cafeCounter.rotation.y = Math.PI / 2;
  annexGroup.add(cafeCounter);
  addContactAo(1.95, deckTopY, -4.55, 1.60, 0.85);

  // 陽だまりで眠る中庭の茶トラ猫（クリックで耳ピン＆喜びホップ）
  const cat = buildSleepingCourtyardCat();
  cat.group.position.set(2.25, deckTopY, -3.55);
  cat.group.rotation.y = 0.48;
  annexGroup.add(cat.group);
  hitboxes.push(cat.hitbox);
  addContactAo(2.25, deckTopY, -3.55, 0.64, 0.60);

  let catHappyUntil = -1;
  let lastAnimateT = 0;
  const triggerCatHappy = () => {
    catHappyUntil = lastAnimateT + 1.4;
  };
  const animateCourtyard = (tSec: number) => {
    lastAnimateT = tSec;
    const isHappy = tSec < catHappyUntil;
    const breathe = Math.sin(tSec * 1.8) * 0.032;
    if (isHappy) {
      const rem = (catHappyUntil - tSec) / 1.4;
      const env = Math.sin(rem * Math.PI);
      const hop = Math.abs(Math.sin(tSec * 10.5)) * 0.14 * env;
      cat.bodyPivot.position.y = hop;
      cat.bodyPivot.scale.set(1 + breathe * 0.5, 1 + 0.08 * env, 1 + breathe * 0.5);
      cat.earL.rotation.x = -0.02;
      cat.earR.rotation.x = 0.02;
      cat.tailTipPivot.rotation.y = Math.sin(tSec * 14.0) * 0.45 * env;
    } else {
      cat.bodyPivot.position.y = 0;
      cat.bodyPivot.scale.set(1 + breathe * 0.4, 1 + breathe, 1 + breathe * 0.4);
      cat.earL.rotation.x = -0.22;
      cat.earR.rotation.x = 0.22;
      cat.tailTipPivot.rotation.y = Math.sin(tSec * 1.6) * 0.16;
    }
  };

  // ── 4. ストレート・オープン階段16段（一直線・手前 z=+3.65 → 奥 z=-0.35, y=2.75） ──
  const stairRunZ = STAIR_Z_START - STAIR_Z_END; // 4.00m
  const stepRise = FLOOR_2_Y / (STAIR_STEPS + 1);
  const stepRun = stairRunZ / STAIR_STEPS;
  const beamLen = Math.hypot(stairRunZ, FLOOR_2_Y);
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
  const returnZ0 = -2.15;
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
  const f2WallH = 2.08;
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

  // ── 7. 2F個人ルーム（全4室ゆとり設計・前面モノリス壁なし・全室 -Z 向きでカメラ死角ゼロ） ──
  const tabletopSurfaceY = 0.76;
  const deskGeo = createSoftBoxGeometry(1.42, 0.056, 0.80, 0.014);
  const deskMatGeo = new THREE.BoxGeometry(0.92, 0.012, 0.52);
  const legGeo = new THREE.CylinderGeometry(0.026, 0.020, 0.73, 8);
  const chairSeatGeo = createSoftBoxGeometry(0.44, 0.046, 0.42, 0.012);
  const chairBackGeo = createSoftBoxGeometry(0.44, 0.28, 0.046, 0.012);
  const chairLegGeo = new THREE.CylinderGeometry(0.019, 0.015, 0.39, 8);
  const backingMat = new THREE.MeshStandardMaterial({ color: '#E8DFCE', roughness: 0.80 });
  const dividerH = 1.88;
  const cubicleFrontZ = -2.15;
  const cubicleCenterZ = (wingMinZ + wallT + cubicleFrontZ) / 2; // -3.815
  const divStartZ = wingMinZ + wallT + 0.002;
  const divEndZ = cubicleFrontZ;
  const divLen = divEndZ - divStartZ;

  // 仕切り壁（Room 1〜4 をすっきり区切るクリーム壁＋バーチ笠木）
  for (let dIdx = 0; dIdx <= rowCount; dIdx += 1) {
    const dx = ALCOVE_MAX_X + dIdx * CUBICLE_W;
    const divMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, dividerH, divLen),
      dividerMat
    );
    divMesh.position.set(dx, FLOOR_2_Y + dividerH / 2, (divStartZ + divEndZ) / 2);
    divMesh.castShadow = true;
    divMesh.receiveShadow = true;
    annexGroup.add(divMesh);

    const divCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.042, divLen),
      birchMat
    );
    divCap.position.set(dx, FLOOR_2_Y + dividerH + 0.021, (divStartZ + divEndZ) / 2);
    annexGroup.add(divCap);
  }

  // Room 1 左壁のミニ木製本棚（-Z向きデスクと干渉しない西側壁際）
  const alcoveShelf = new THREE.Group();
  alcoveShelf.position.set(wingMinX + wallT + 0.20, FLOOR_2_Y, -3.55);
  alcoveShelf.rotation.y = Math.PI / 2;
  const aShelfBody = new THREE.Mesh(createSoftBoxGeometry(1.16, 0.78, 0.30, 0.012), birchMat);
  aShelfBody.position.y = 0.39;
  aShelfBody.castShadow = true;
  aShelfBody.receiveShadow = true;
  alcoveShelf.add(aShelfBody);
  const aShelfBack = new THREE.Mesh(
    new THREE.BoxGeometry(1.04, 0.26, 0.04),
    new THREE.MeshStandardMaterial({ color: '#5D7082', roughness: 0.85 })
  );
  aShelfBack.position.set(0, 0.52, 0.14);
  alcoveShelf.add(aShelfBack);
  const miniColors = ['#5D7082', '#8FA893', '#C98A63', '#E2D6BE', '#6B8296'];
  for (let b = 0; b < 5; b += 1) {
    const bk = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.22, 0.19),
      new THREE.MeshStandardMaterial({ color: miniColors[b], roughness: 0.82 })
    );
    bk.position.set(-0.34 + b * 0.16, 0.89, 0);
    alcoveShelf.add(bk);
  }
  annexGroup.add(alcoveShelf);

  members.forEach((member, idx) => {
    const isAlcove = idx === 0;
    const roomGroup = new THREE.Group();

    const roomCenterX = isAlcove
      ? (wingMinX + wallT + ALCOVE_MAX_X) / 2 + 0.14 // 0.49m (左本棚と十分な余白)
      : ALCOVE_MAX_X + (idx - 1) * CUBICLE_W + CUBICLE_W / 2;
    const roomCenterZ = cubicleCenterZ;
    roomGroup.position.set(roomCenterX, FLOOR_2_Y, roomCenterZ);
    // 全4室を -Z 向きに統一してどの部屋も前面ガラス廊下から完全に見渡せる設計
    const roomNumber = idx + 1;
    const seatRotY = 0;
    const seatWorldPos = new THREE.Vector3(roomCenterX, FLOOR_2_Y, roomCenterZ - 0.18);
    const standWorldPos = new THREE.Vector3(roomCenterX, FLOOR_2_Y, roomCenterZ + 0.44);
    const doorwayWorldPos = new THREE.Vector3(roomCenterX, FLOOR_2_Y, -1.95);
    annexGroup.add(roomGroup);

    // 2F個人ルームのラグ（+0.005m浮かし＋polygonOffsetでZ-fightingゼロ）
    const rugMat = new THREE.MeshStandardMaterial({
      color: member.isMe ? '#CEE0EE' : '#D3E4D7',
      map: rugTex,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(isAlcove ? 1.76 : 1.72, 0.008, 2.24),
      rugMat
    );
    rug.position.set(0, 0.006, 0.04);
    rug.receiveShadow = true;
    roomGroup.add(rug);

    // 高視認・木製建築ネームプレート（512×128）＆吊り紐付き3Dステータス掛札（512×120）
    const npCanvas = document.createElement('canvas');
    npCanvas.width = 512;
    npCanvas.height = 128;
    drawRoomNameplate(
      npCanvas,
      roomNumber,
      member.displayName,
      member.deskConfig?.level ?? 1,
      member.isMe ? '#3B82F6' : member.color || '#47627A',
      member.isMe
    );
    const npTex = new THREE.CanvasTexture(npCanvas);
    npTex.colorSpace = THREE.SRGBColorSpace;
    npTex.anisotropy = 4;
    disposables.push(npTex);

    const stCanvas = document.createElement('canvas');
    stCanvas.width = 512;
    stCanvas.height = 120;
    drawStatusPlaque(stCanvas, member, member.deskConfig?.roomStatus);
    const stTex = new THREE.CanvasTexture(stCanvas);
    stTex.colorSpace = THREE.SRGBColorSpace;
    stTex.anisotropy = 4;
    disposables.push(stTex);

    const stickyNoteCanvas = document.createElement('canvas');
    stickyNoteCanvas.width = 256;
    stickyNoteCanvas.height = 192;
    drawStickyNotePlaque(stickyNoteCanvas, member.studyNote || '');
    const stickyNoteTex = new THREE.CanvasTexture(stickyNoteCanvas);
    stickyNoteTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(stickyNoteTex);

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
    const stickyFaceMat = new THREE.MeshBasicMaterial({
      map: stickyNoteTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const backFaceLocalZ = (wingMinZ + wallT) - roomCenterZ;
    const npBack = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.022), birchMat);
    npBack.position.set(0, 1.72, backFaceLocalZ + 0.015);
    npBack.castShadow = true;
    roomGroup.add(npBack);
    const npMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.80, 0.20), npFaceMat);
    npMesh.position.set(0, 1.72, backFaceLocalZ + 0.029);
    roomGroup.add(npMesh);

    // 吊り紐（2本の細いコード）
    const cordMat = new THREE.MeshStandardMaterial({ color: '#5A4A3A', roughness: 0.90 });
    for (const cx of [-0.26, 0.26]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.14, 5), cordMat);
      cord.position.set(cx, 1.56, backFaceLocalZ + 0.021);
      roomGroup.add(cord);
    }

    const stBack = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.20, 0.018), backingMat);
    stBack.position.set(0, 1.42, backFaceLocalZ + 0.016);
    stBack.castShadow = true;
    roomGroup.add(stBack);
    const stMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.188), stFaceMat);
    stMesh.position.set(0, 1.42, backFaceLocalZ + 0.028);
    roomGroup.add(stMesh);

    // 小さな傾き付箋プレート（studyNoteがある時だけ表示）
    const stickyNoteGroup = new THREE.Group();
    stickyNoteGroup.position.set(0.60, 1.66, backFaceLocalZ + 0.032);
    stickyNoteGroup.rotation.z = -0.09;
    const stickyMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.21), stickyFaceMat);
    stickyNoteGroup.add(stickyMesh);
    stickyNoteGroup.visible = Boolean(member.studyNote?.trim());
    roomGroup.add(stickyNoteGroup);

    // 左仕切り壁に掛けたミニ壁掛けシェルフ（Room 2〜4）
    if (!isAlcove) {
      const miniShelf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.68), birchMat);
      miniShelf.position.set(-CUBICLE_W / 2 + 0.15, 1.24, -0.45);
      roomGroup.add(miniShelf);
      for (let mb = 0; mb < 3; mb += 1) {
        const mbk = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.16, 0.075),
          new THREE.MeshStandardMaterial({
            color: mb === 0 ? '#627586' : mb === 1 ? '#8FA893' : '#C98A63',
            roughness: 0.82,
          })
        );
        mbk.position.set(-CUBICLE_W / 2 + 0.15, 1.338, -0.60 + mb * 0.11);
        roomGroup.add(mbk);
      }
    }

    // 専用バーチ勉強デスク
    const deskZ = -0.82;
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
      leg.position.set(lx, 0.365, lz);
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

    // 北欧チェア（立ち上がり／着席時の押し引きアニメーション用に chairGroup 公開）
    const chairLocalZ = -0.18;
    const chair = new THREE.Group();
    chair.position.set(0, 0, chairLocalZ);
    const cSeat = new THREE.Mesh(chairSeatGeo, tableTopMat);
    cSeat.position.y = 0.39;
    cSeat.castShadow = true;
    chair.add(cSeat);
    const cBack = new THREE.Mesh(chairBackGeo, tableTopMat);
    cBack.position.set(0, 0.58, 0.19);
    cBack.rotation.x = 0.08;
    cBack.castShadow = true;
    chair.add(cBack);
    for (const [cx, cz] of [
      [-0.17, -0.15],
      [0.17, -0.15],
      [-0.17, 0.15],
      [0.17, 0.15],
    ]) {
      const cl = new THREE.Mesh(chairLegGeo, lampMetalMat);
      cl.position.set(cx, 0.195, cz);
      chair.add(cl);
    }
    roomGroup.add(chair);

    // 装備5スロット＆Lv.1〜4成長構造物用アンカー（ゆとり幅に合わせて配置）
    const deskAnchor = new THREE.Group();
    deskAnchor.position.set(0.12, 0, 0.22);
    roomGroup.add(deskAnchor);

    const deskCustomGroup = new THREE.Group();
    deskAnchor.add(deskCustomGroup);
    const wallCustomGroup = new THREE.Group();
    roomGroup.add(wallCustomGroup);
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

    const matHitboxGroup = new THREE.Group();
    roomGroup.add(matHitboxGroup);

    const slotMarkers: PersonalRoomSlotMarker[] = [];
    if (member.isMe) {
      const createCircularSlotMarker = (
        slot: DeskSlotId,
        radius: number,
        pos: [number, number, number]
      ): PersonalRoomSlotMarker => {
        const group = new THREE.Group();
        group.position.set(pos[0], pos[1], pos[2]);
        group.visible = false;

        const padMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const pad = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.02, 24), padMat);
        pad.rotation.x = -Math.PI / 2;
        group.add(pad);

        const ringMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.02, radius, 28), ringMat);
        ring.rotation.x = -Math.PI / 2;
        group.add(ring);

        const hitbox = new THREE.Mesh(
          new THREE.BoxGeometry(radius * 2.2, 0.24, radius * 2.2),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.y = 0.12;
        hitbox.userData = { editSlotId: slot, isMyEditSlot: true };
        group.add(hitbox);

        deskAnchor.add(group);
        return { slot, group, ringMat, padMat, hitbox };
      };

      const createMatSlotMarker = (): PersonalRoomSlotMarker => {
        const group = new THREE.Group();
        group.position.set(0, tabletopSurfaceY + 0.016, deskZ + 0.05);
        group.visible = false;

        const w = 0.94;
        const d = 0.54;
        const border = 0.022;

        const padMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, d), padMat);
        pad.rotation.x = -Math.PI / 2;
        group.add(pad);

        const ringMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        const topEdge = new THREE.Mesh(new THREE.PlaneGeometry(w, border), ringMat);
        topEdge.rotation.x = -Math.PI / 2;
        topEdge.position.set(0, 0.001, -(d - border) / 2);
        group.add(topEdge);
        const botEdge = new THREE.Mesh(new THREE.PlaneGeometry(w, border), ringMat);
        botEdge.rotation.x = -Math.PI / 2;
        botEdge.position.set(0, 0.001, (d - border) / 2);
        group.add(botEdge);
        const leftEdge = new THREE.Mesh(new THREE.PlaneGeometry(border, d - border * 2), ringMat);
        leftEdge.rotation.x = -Math.PI / 2;
        leftEdge.position.set(-(w - border) / 2, 0.001, 0);
        group.add(leftEdge);
        const rightEdge = new THREE.Mesh(new THREE.PlaneGeometry(border, d - border * 2), ringMat);
        rightEdge.rotation.x = -Math.PI / 2;
        rightEdge.position.set((w - border) / 2, 0.001, 0);
        group.add(rightEdge);

        const hitbox = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.02, 0.12, d + 0.02),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.y = 0.05;
        hitbox.userData = { editSlotId: 'mat' as DeskSlotId, isMyEditSlot: true };
        group.add(hitbox);

        roomGroup.add(group);
        return { slot: 'mat', group, ringMat, padMat, hitbox };
      };

      const createWallSlotMarker = (
        slot: DeskSlotId,
        pos: [number, number, number]
      ): PersonalRoomSlotMarker => {
        const group = new THREE.Group();
        group.position.set(pos[0], pos[1], pos[2]);
        group.visible = false;

        const w = 0.40;
        const h = 0.40;
        const border = 0.022;

        const padMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, h), padMat);
        group.add(pad);

        const ringMat = new THREE.MeshBasicMaterial({
          color: '#3B82F6',
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        const topEdge = new THREE.Mesh(new THREE.PlaneGeometry(w, border), ringMat);
        topEdge.position.set(0, (h - border) / 2, 0.001);
        group.add(topEdge);
        const botEdge = new THREE.Mesh(new THREE.PlaneGeometry(w, border), ringMat);
        botEdge.position.set(0, -(h - border) / 2, 0.001);
        group.add(botEdge);
        const leftEdge = new THREE.Mesh(new THREE.PlaneGeometry(border, h - border * 2), ringMat);
        leftEdge.position.set(-(w - border) / 2, 0, 0.001);
        group.add(leftEdge);
        const rightEdge = new THREE.Mesh(new THREE.PlaneGeometry(border, h - border * 2), ringMat);
        rightEdge.position.set((w - border) / 2, 0, 0.001);
        group.add(rightEdge);

        const hitbox = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.14),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.z = 0.06;
        hitbox.userData = { editSlotId: slot, isMyEditSlot: true };
        group.add(hitbox);

        roomGroup.add(group);
        return { slot, group, ringMat, padMat, hitbox };
      };

      slotMarkers.push(
        createMatSlotMarker(),
        createCircularSlotMarker('lamp', 0.16, [-0.62, tabletopSurfaceY + 0.012, -1.16]),
        createCircularSlotMarker('leftProp', 0.15, [-0.50, tabletopSurfaceY + 0.012, -0.78]),
        createCircularSlotMarker('rightProp', 0.15, [0.34, tabletopSurfaceY + 0.012, -0.74]),
        createCircularSlotMarker('symbol', 0.17, [-0.26, tabletopSurfaceY + 0.012, -1.22]),
        createCircularSlotMarker('backRight', 0.15, [0.36, tabletopSurfaceY + 0.012, -1.16]),
        createWallSlotMarker('wallLeft', [-0.68, 1.44, backFaceLocalZ + 0.022]),
        createWallSlotMarker('wallRight', [0.68, 1.24, backFaceLocalZ + 0.022])
      );
    }

    // クリック移動／訪問用ヒットボックス（自分の部屋は moveSpot='personal' も付与）
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(isAlcove ? 2.15 : CUBICLE_W - 0.14, dividerH, CUBICLE_D - 0.18),
      hitboxMat
    );
    hit.position.set(0, dividerH / 2, 0);
    hit.userData.personalRoomStudentId = member.studentId;
    if (member.isMe) {
      hit.userData.moveSpot = 'personal';
    }
    roomGroup.add(hit);
    hitboxes.push(hit);

    const runtime: PersonalRoomRuntime = {
      studentId: member.studentId,
      isMe: member.isMe,
      displayName: member.displayName,
      floorY: FLOOR_2_Y,
      isAlcove,
      worldCenter: new THREE.Vector3(roomCenterX, FLOOR_2_Y + 0.95, roomCenterZ - 0.10),
      deskCenterWorld: new THREE.Vector3(roomCenterX, FLOOR_2_Y + 1.02, roomCenterZ - 0.86),
      seatWorldPos,
      standWorldPos,
      doorwayWorldPos,
      seatY: FLOOR_2_Y + 0.415,
      seatRotY,
      roomGroup,
      chairGroup: chair,
      deskCustomGroup,
      wallCustomGroup,
      deskLevelGroup,
      lampContainer,
      matHitboxGroup,
      lampBulbMat,
      deskMatMeshMat,
      roomNumber,
      nameplateCanvas: npCanvas,
      nameplateTex: npTex,
      statusCanvas: stCanvas,
      statusTex: stTex,
      stickyNoteCanvas,
      stickyNoteTex,
      stickyNoteGroup,
      animatedDecorNodes: [],
      itemHitboxes: [],
      slotMarkers,
      currentSymbolOffsetY: 0,
      backFaceLocalZ,
      popInEntries: [],
      lastSlotItems: {},
      lastSig: '',
      lastStatusPlaqueSig: '',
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

  // 16段ストレート階段の歩行ウェイポイント（下 → 中 → 上）
  const stairWaypoints: PersonalStairWaypoint[] = [
    { x: STAIR_X, y: 0, z: STAIR_Z_START + 0.48 },
    { x: STAIR_X, y: FLOOR_2_Y * 0.25, z: STAIR_Z_START - stairRunZ * 0.25, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y * 0.50, z: STAIR_Z_START - stairRunZ * 0.50, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y * 0.75, z: STAIR_Z_START - stairRunZ * 0.75, onStairs: true },
    { x: STAIR_X, y: FLOOR_2_Y, z: STAIR_Z_END - 0.55, onStairs: true },
  ];

  return {
    annexGroup,
    rooms,
    hitboxes,
    annexCenter: new THREE.Vector3(wingCenterX, FLOOR_2_Y + 0.82, -2.95),
    pilotiCenter: new THREE.Vector3((mainMaxX + wingMaxX) / 2, 1.10, -2.85),
    stairCenter: new THREE.Vector3(STAIR_X, FLOOR_2_Y * 0.5, stairMidZ),
    stairWaypoints,
    courtyardSlots,
    courtyardDeckY: deckTopY,
    courtyardHighlightBounds: {
      minX: deckXMin + 0.2,
      maxX: deckXMax - 0.2,
      minZ: deckZMin + 0.2,
      maxZ: deckZMax - 0.2,
      y: deckTopY + 0.015,
    },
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
    animateCourtyard,
    triggerCatHappy,
  };
}

function createItemHitbox(
  targetGroup: THREE.Object3D,
  itemId: string,
  slot: DeskSlotId,
  room: PersonalRoomRuntime,
  member: StudyRoomMember | undefined,
  minSize: { x: number; y: number; z: number } = { x: 0.24, y: 0.24, z: 0.24 }
): THREE.Mesh | null {
  const def = getDeskItemById(itemId);
  if (!def) return null;
  targetGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(targetGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (box.isEmpty()) {
    size.set(minSize.x, minSize.y, minSize.z);
    center.set(0, minSize.y / 2, 0);
  } else {
    box.getSize(size);
    box.getCenter(center);
    size.x = Math.max(size.x + 0.04, minSize.x);
    size.y = Math.max(size.y + 0.04, minSize.y);
    size.z = Math.max(size.z + 0.04, minSize.z);
  }
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  mesh.position.copy(center);
  const data: PersonalRoomItemHitboxData = {
    deskItemId: def.id,
    deskItemName: def.name,
    deskItemSlot: slot,
    deskItemCategory: def.category,
    deskItemRarity: def.rarity,
    deskOwnerStudentId: member?.studentId || room.studentId,
    deskOwnerName: member?.displayName || room.displayName,
    isMyDeskItem: room.isMe,
  };
  mesh.userData = data;
  targetGroup.add(mesh);
  return mesh;
}

/**
 * 模様替えモード中の配置スロットマーカーを表示・アニメーション更新する
 */
export function updatePersonalRoomEditMarkers(
  room: PersonalRoomRuntime,
  active: boolean,
  selectedSlot: DeskSlotId | null,
  hoveredSlot: DeskSlotId | null,
  tSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(tSec * 4.2);
  for (const marker of room.slotMarkers) {
    marker.group.visible = active;
    if (!active) continue;

    if (marker.slot === 'symbol') {
      marker.group.position.set(
        -0.26,
        room.tabletopSurfaceY + room.currentSymbolOffsetY + 0.012,
        room.currentSymbolOffsetY > 0 ? -1.26 : -1.22
      );
    }

    const isWall = marker.slot === 'wallLeft' || marker.slot === 'wallRight';
    const isSelected = selectedSlot === marker.slot;
    const isHovered = hoveredSlot === marker.slot;
    if (isSelected) {
      marker.ringMat.color.set('#F59E0B');
      marker.padMat.color.set('#F59E0B');
      marker.ringMat.opacity = 0.85 + 0.15 * pulse;
      marker.padMat.opacity = 0.24 + 0.12 * pulse;
      const s = 1.04 + 0.05 * pulse;
      marker.group.scale.set(s, isWall ? s : 1, isWall ? 1 : s);
    } else if (isHovered) {
      marker.ringMat.color.set('#2563EB');
      marker.padMat.color.set('#60A5FA');
      marker.ringMat.opacity = 0.90;
      marker.padMat.opacity = 0.26;
      marker.group.scale.set(1.03, isWall ? 1.03 : 1, isWall ? 1 : 1.03);
    } else {
      marker.ringMat.color.set('#3B82F6');
      marker.padMat.color.set('#3B82F6');
      marker.ringMat.opacity = 0.48 + 0.22 * pulse;
      marker.padMat.opacity = 0.10 + 0.06 * pulse;
      marker.group.scale.set(1, 1, 1);
    }
  }
}

/**
 * 新規配置・差し替え直後のアイテムを 0.84 -> 1.0 にポップイン補間する
 */
export function updatePersonalRoomPopIns(room: PersonalRoomRuntime, dt: number): void {
  if (room.popInEntries.length === 0) return;
  const duration = 0.28;
  for (let i = room.popInEntries.length - 1; i >= 0; i -= 1) {
    const entry = room.popInEntries[i];
    entry.progress = Math.min(1, entry.progress + Math.max(0, dt) / duration);
    const t = entry.progress;
    // easeOutBack: subtle tactile bounce settling cleanly at 1.0
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const eased = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    const s = 0.84 + (1.0 - 0.84) * eased;
    entry.object.scale.setScalar(s);
    if (entry.progress >= 1) {
      entry.object.scale.setScalar(1);
      room.popInEntries.splice(i, 1);
    }
  }
}

/**
 * 個人ルーム内の装備6スロット＋デスク成長Lv.1〜4＋3Dステータス掛札を即時差し替える
 */
export function rebuildPersonalRoomCustomization(
  room: PersonalRoomRuntime,
  member: StudyRoomMember | undefined,
  unitBoxGeo: THREE.BufferGeometry,
  lampMetalMat: THREE.Material,
  lampBrassMat: THREE.Material,
  isDark: boolean,
  onAssetLoaded?: () => void
): void {
  const cfg = member?.deskConfig;
  const level: DeskLevel = cfg?.level ?? 1;
  const eq = cfg?.equipped || {};
  const liveStatusSig = `${member?.status || 'idle'}:${member?.studySpot || 'communal'}:${member?.sourceApp || ''}:${member?.studyNote || ''}`;
  const sig = `${serializeDeskPublicConfig(cfg)}:${liveStatusSig}:${isDark ? 1 : 0}:${member?.displayName || room.displayName}`;
  const statusMinutes =
    member?.status === 'running' && member.sourceApp === 'studyquest'
      ? Math.max(0, Math.floor((member.liveElapsedSec || 0) / 60))
      : -1;
  const statusPlaqueSig = `${member?.status || 'idle'}:${member?.studySpot || 'communal'}:${member?.sourceApp || ''}:${statusMinutes}:${cfg?.roomStatus?.preset || ''}:${cfg?.roomStatus?.text || ''}`;
  const hadPrevSig = room.lastSig !== '';
  const prevSlotItems = room.lastSlotItems;
  if (sig === room.lastSig) {
    // Only redraw the lightweight 2D canvas plaque when minute ticks change (do NOT rebuild 3D desk meshes!)
    if (statusPlaqueSig !== room.lastStatusPlaqueSig) {
      room.lastStatusPlaqueSig = statusPlaqueSig;
      drawStatusPlaque(room.statusCanvas, member, cfg?.roomStatus);
      room.statusTex.needsUpdate = true;
    }
    return;
  }
  room.lastSig = sig;
  room.lastStatusPlaqueSig = statusPlaqueSig;

  while (room.deskCustomGroup.children.length > 0) {
    const ch = room.deskCustomGroup.children[0];
    disposeNonSharedObjectTree(ch);
    room.deskCustomGroup.remove(ch);
  }
  while (room.wallCustomGroup.children.length > 0) {
    const ch = room.wallCustomGroup.children[0];
    disposeNonSharedObjectTree(ch);
    room.wallCustomGroup.remove(ch);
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
  while (room.matHitboxGroup.children.length > 0) {
    const ch = room.matHitboxGroup.children[0];
    disposeNonSharedObjectTree(ch);
    room.matHitboxGroup.remove(ch);
  }
  room.animatedDecorNodes = [];
  room.itemHitboxes = [];
  room.popInEntries = [];

  const maybePopIn = (slot: DeskSlotId, itemId: string | null | undefined, obj: THREE.Object3D) => {
    if (!hadPrevSig || !itemId) return;
    if (prevSlotItems[slot] !== itemId) {
      obj.scale.setScalar(0.84);
      room.popInEntries.push({ object: obj, progress: 0 });
    }
  };

  // ネームプレート更新
  drawRoomNameplate(
    room.nameplateCanvas,
    room.roomNumber,
    member?.displayName || room.displayName,
    level,
    room.isMe ? '#3B82F6' : member?.color || '#47627A',
    room.isMe
  );
  room.nameplateTex.needsUpdate = true;

  // 3Dステータス掛札更新
  drawStatusPlaque(room.statusCanvas, member, cfg?.roomStatus);
  room.statusTex.needsUpdate = true;

  // ミニ付箋プレート更新
  const noteText = (member?.studyNote || '').trim();
  room.stickyNoteGroup.visible = Boolean(noteText);
  if (noteText) {
    drawStickyNotePlaque(room.stickyNoteCanvas, noteText);
    room.stickyNoteTex.needsUpdate = true;
  }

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

    const matHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.04, 0.52),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    matHitbox.position.set(0, room.tabletopSurfaceY + 0.016, -0.82 + 0.05);
    const matHitData: PersonalRoomItemHitboxData = {
      deskItemId: matItem.id,
      deskItemName: matItem.name,
      deskItemSlot: 'mat',
      deskItemCategory: matItem.category,
      deskItemRarity: matItem.rarity,
      deskOwnerStudentId: member?.studentId || room.studentId,
      deskOwnerName: member?.displayName || room.displayName,
      isMyDeskItem: room.isMe,
    };
    matHitbox.userData = matHitData;
    room.matHitboxGroup.add(matHitbox);
    room.itemHitboxes.push(matHitbox);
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
    room.lampBulbMat,
    onAssetLoaded
  );
  if (eq.lamp) {
    const lampHb = createItemHitbox(lampBuilt.group, eq.lamp, 'lamp', room, member);
    if (lampHb) room.itemHitboxes.push(lampHb);
    maybePopIn('lamp', eq.lamp, lampBuilt.group);
  }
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
  room.currentSymbolOffsetY = upgrade.symbolOffsetY;
  room.deskLevelGroup.add(upgrade.group);

  // 4. 机の左手前
  if (eq.leftProp) {
    const leftBuilt = buildVoxelDeskItem(eq.leftProp, unitBoxGeo, onAssetLoaded);
    const leftHb = createItemHitbox(leftBuilt.group, eq.leftProp, 'leftProp', room, member);
    if (leftHb) room.itemHitboxes.push(leftHb);
    leftBuilt.group.position.set(-0.50, room.tabletopSurfaceY, -0.78);
    maybePopIn('leftProp', eq.leftProp, leftBuilt.group);
    room.deskCustomGroup.add(leftBuilt.group);
    room.animatedDecorNodes.push(...leftBuilt.animatedNodes);
  }

  // 5. 机の右手前
  if (eq.rightProp) {
    const rightBuilt = buildVoxelDeskItem(eq.rightProp, unitBoxGeo, onAssetLoaded);
    const rightHb = createItemHitbox(rightBuilt.group, eq.rightProp, 'rightProp', room, member);
    if (rightHb) room.itemHitboxes.push(rightHb);
    rightBuilt.group.position.set(0.34, room.tabletopSurfaceY, -0.74);
    maybePopIn('rightProp', eq.rightProp, rightBuilt.group);
    room.deskCustomGroup.add(rightBuilt.group);
    room.animatedDecorNodes.push(...rightBuilt.animatedNodes);
  }

  // 6. 奥中央・棚の上（Lv.3以上は棚上）
  if (eq.symbol) {
    const symBuilt = buildVoxelDeskItem(eq.symbol, unitBoxGeo, onAssetLoaded);
    const symHb = createItemHitbox(symBuilt.group, eq.symbol, 'symbol', room, member);
    if (symHb) room.itemHitboxes.push(symHb);
    symBuilt.group.position.set(
      -0.26,
      room.tabletopSurfaceY + upgrade.symbolOffsetY,
      upgrade.symbolOffsetY > 0 ? -1.26 : -1.22
    );
    maybePopIn('symbol', eq.symbol, symBuilt.group);
    room.deskCustomGroup.add(symBuilt.group);
    room.animatedDecorNodes.push(...symBuilt.animatedNodes);
  }

  // 7. 机の右奥
  if (eq.backRight) {
    const backRightBuilt = buildVoxelDeskItem(eq.backRight, unitBoxGeo, onAssetLoaded);
    const backRightHb = createItemHitbox(backRightBuilt.group, eq.backRight, 'backRight', room, member);
    if (backRightHb) room.itemHitboxes.push(backRightHb);
    backRightBuilt.group.position.set(0.36, room.tabletopSurfaceY, -1.16);
    maybePopIn('backRight', eq.backRight, backRightBuilt.group);
    room.deskCustomGroup.add(backRightBuilt.group);
    room.animatedDecorNodes.push(...backRightBuilt.animatedNodes);
  }

  // 8. 壁（左）
  if (eq.wallLeft) {
    const wallLeftBuilt = buildVoxelDeskItem(eq.wallLeft, unitBoxGeo, onAssetLoaded);
    const wallLeftHb = createItemHitbox(
      wallLeftBuilt.group,
      eq.wallLeft,
      'wallLeft',
      room,
      member,
      { x: 0.36, y: 0.36, z: 0.14 }
    );
    if (wallLeftHb) room.itemHitboxes.push(wallLeftHb);
    wallLeftBuilt.group.position.set(-0.68, 1.44, room.backFaceLocalZ + 0.024);
    maybePopIn('wallLeft', eq.wallLeft, wallLeftBuilt.group);
    room.wallCustomGroup.add(wallLeftBuilt.group);
    room.animatedDecorNodes.push(...wallLeftBuilt.animatedNodes);
  }

  // 9. 壁（右）
  if (eq.wallRight) {
    const wallRightBuilt = buildVoxelDeskItem(eq.wallRight, unitBoxGeo, onAssetLoaded);
    const wallRightHb = createItemHitbox(
      wallRightBuilt.group,
      eq.wallRight,
      'wallRight',
      room,
      member,
      { x: 0.36, y: 0.36, z: 0.14 }
    );
    if (wallRightHb) room.itemHitboxes.push(wallRightHb);
    wallRightBuilt.group.position.set(0.68, 1.24, room.backFaceLocalZ + 0.024);
    maybePopIn('wallRight', eq.wallRight, wallRightBuilt.group);
    room.wallCustomGroup.add(wallRightBuilt.group);
    room.animatedDecorNodes.push(...wallRightBuilt.animatedNodes);
  }

  room.lastSlotItems = {
    mat: eq.mat || undefined,
    lamp: eq.lamp || undefined,
    leftProp: eq.leftProp || undefined,
    rightProp: eq.rightProp || undefined,
    symbol: eq.symbol || undefined,
    backRight: eq.backRight || undefined,
    wallLeft: eq.wallLeft || undefined,
    wallRight: eq.wallRight || undefined,
  };
}
