import type { VoxelAvatarConfig } from '../../lib/avatar-config';
import type { DeskPublicConfig, StudySpot } from '../../lib/study-desk';

export type StudyRoomTimeMode =
  | 'dawn'     // 早朝 (05:00 - 06:59 / 日の出前後)
  | 'morning'  // 朝   (07:00 - 10:59)
  | 'day'      // 昼   (11:00 - 15:59)
  | 'sunset'   // 夕方 (16:00 - 17:59 / 日の入り前後)
  | 'evening'  // 夜   (18:00 - 20:59)
  | 'night';   // 深夜 (21:00 - 04:59)

export type StudyRoomWeatherCondition =
  | 'clear'
  | 'clouds'
  | 'rain'
  | 'drizzle'
  | 'snow'
  | 'thunder'
  | 'mist';

export interface StudyRoomWeatherData {
  available: true;
  cityName: string;
  condition: StudyRoomWeatherCondition;
  description: string;
  tempC: number;
  cloudsPct: number;
  windSpeedMs: number;
  sunrise: number; // Unix seconds
  sunset: number;  // Unix seconds
  fetchedAt: number;
}

export interface StudyRoomTimePreset {
  mode: StudyRoomTimeMode;
  label: string;
  isDarkSurface: boolean;
  // Full-bleed atmospheric backdrop gradient behind alpha:true WebGL canvas
  backdropGradient: string;
  // 3D scene fallback colors & intensities
  sceneBg: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  fillColor: string;
  fillIntensity: number;
  floorTop: string;
  floorEdge: string;
  wallColor: string;
  wallTrim: string;
  studyRug: string;
  loungeRug: string;
  gridColor: string;
  gridOpacity: number;
  tableTop: string;       // warm pale Nordic birch tint
  tableEdge: string;      // crisp white architectural trim
  tableFrame: string;
  divider: string;
  sofa: string;
  cushion: string;
  coffeeTable: string;
  // Lamps, beams & atmosphere
  lampBoost: number;         // desk lamp point light multiplier
  lampBulbBoost: number;     // bulb emissive multiplier
  lampPoolBoost: number;     // desktop soft radial light pool opacity
  pendantGlow: number;       // overhead pendant shade glow (0..1.4)
  loungeLampBoost: number;   // lounge floor lamp intensity
  shelfWashBoost: number;    // warm built-in bookshelf wash light
  sunbeamColor: string;
  sunbeamOpacity: number;
  particleColor: string;
  particleOpacity: number;
  // Back window sky gradient (top -> mid -> bottom)
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  hasStars: boolean;
  hasMoon: boolean;
  hasSunDisc: boolean;
  // 2D stage CSS gradient
  cssStageBg: string;
  cssGridLine: string;
  cssAccentDot: string;
}

export const TIME_PRESETS: Record<StudyRoomTimeMode, StudyRoomTimePreset> = {
  dawn: {
    mode: 'dawn',
    label: '早朝',
    isDarkSurface: false,
    backdropGradient:
      'radial-gradient(ellipse 86% 74% at 50% 44%, #F2E4EB 0%, #DFCFE2 56%, #C6B4CE 100%)',
    sceneBg: '#DFCFE2',
    hemiSky: '#FFF6EE',
    hemiGround: '#D4CEE4',
    hemiIntensity: 0.78,
    dirColor: '#FFD7B0',
    dirIntensity: 1.45,
    fillColor: '#BED4F5',
    fillIntensity: 0.30,
    floorTop: '#F4E8D4',
    floorEdge: '#DCC7A4',
    wallColor: '#EAE4DC',
    wallTrim: '#D4CBC0',
    studyRug: '#EFE2CE',
    loungeRug: '#B2C9B4',
    gridColor: '#C9BCA6',
    gridOpacity: 0.24,
    tableTop: '#ECC790',
    tableEdge: '#F6EAD6',
    tableFrame: '#47627A',
    divider: '#DBCBA9',
    sofa: '#6B9B79',
    cushion: '#87B694',
    coffeeTable: '#ECC790',
    lampBoost: 0.44,
    lampBulbBoost: 0.72,
    lampPoolBoost: 0.15,
    pendantGlow: 0.30,
    loungeLampBoost: 0.62,
    shelfWashBoost: 0.38,
    sunbeamColor: '#FFCC92',
    sunbeamOpacity: 0.30,
    particleColor: '#FFE6C4',
    particleOpacity: 0.62,
    skyTop: '#4F6BA8',
    skyMid: '#C98EB4',
    skyBottom: '#FFCE9A',
    hasStars: false,
    hasMoon: false,
    hasSunDisc: true,
    cssStageBg: 'linear-gradient(160deg, #F4EFF6 0%, #FCEFE8 100%)',
    cssGridLine: 'rgba(71,85,105,0.06)',
    cssAccentDot: '#F59E0B',
  },
  morning: {
    mode: 'morning',
    label: '朝',
    isDarkSurface: false,
    backdropGradient:
      'radial-gradient(ellipse 88% 76% at 50% 44%, #E8F1F8 0%, #CFE0EE 56%, #B4CBE0 100%)',
    sceneBg: '#CFE0EE',
    hemiSky: '#FFFFFF',
    hemiGround: '#C4D6E6',
    hemiIntensity: 0.80,
    dirColor: '#FFF6DE',
    dirIntensity: 1.65,
    fillColor: '#BDD4EE',
    fillIntensity: 0.28,
    floorTop: '#F3E7D2',
    floorEdge: '#DBC6A4',
    wallColor: '#E6EAE3',
    wallTrim: '#CFD6CC',
    studyRug: '#EEE2CE',
    loungeRug: '#AFC7B1',
    gridColor: '#C5B8A2',
    gridOpacity: 0.20,
    tableTop: '#ECC790',
    tableEdge: '#F5E8D2',
    tableFrame: '#47627A',
    divider: '#D8C8AA',
    sofa: '#6A9B78',
    cushion: '#85B492',
    coffeeTable: '#ECC790',
    lampBoost: 0.22,
    lampBulbBoost: 0.48,
    lampPoolBoost: 0.09,
    pendantGlow: 0.12,
    loungeLampBoost: 0.26,
    shelfWashBoost: 0.14,
    sunbeamColor: '#FFE8B8',
    sunbeamOpacity: 0.28,
    particleColor: '#FFFDF5',
    particleOpacity: 0.56,
    skyTop: '#2A78D4',
    skyMid: '#6BB6F6',
    skyBottom: '#C4E6FF',
    hasStars: false,
    hasMoon: false,
    hasSunDisc: true,
    cssStageBg: 'linear-gradient(160deg, #E8F2FC 0%, #F4F8FD 100%)',
    cssGridLine: 'rgba(15,23,42,0.055)',
    cssAccentDot: '#0EA5E9',
  },
  day: {
    mode: 'day',
    label: '昼',
    isDarkSurface: false,
    backdropGradient:
      'radial-gradient(ellipse 88% 76% at 50% 44%, #E5EFF8 0%, #CBDCEB 56%, #AEC6DC 100%)',
    sceneBg: '#CBDCEB',
    hemiSky: '#FFFFFF',
    hemiGround: '#C6D7E6',
    hemiIntensity: 0.78,
    dirColor: '#FFF8E6',
    dirIntensity: 1.62,
    fillColor: '#BFD5EC',
    fillIntensity: 0.26,
    floorTop: '#F3E7D2',
    floorEdge: '#DAC5A2',
    wallColor: '#E5E9E2',
    wallTrim: '#CCD4C9',
    studyRug: '#EEE2CE',
    loungeRug: '#AFC7B1',
    gridColor: '#C5B8A2',
    gridOpacity: 0.20,
    tableTop: '#E9C58E',
    tableEdge: '#F5E7D0',
    tableFrame: '#47627A',
    divider: '#D7C6A8',
    sofa: '#6A9B78',
    cushion: '#85B492',
    coffeeTable: '#E9C58E',
    lampBoost: 0.18,
    lampBulbBoost: 0.44,
    lampPoolBoost: 0.08,
    pendantGlow: 0.10,
    loungeLampBoost: 0.22,
    shelfWashBoost: 0.12,
    sunbeamColor: '#FFEBBF',
    sunbeamOpacity: 0.24,
    particleColor: '#FFFDF4',
    particleOpacity: 0.50,
    skyTop: '#1F6DC9',
    skyMid: '#5AA9F0',
    skyBottom: '#B8E0FF',
    hasStars: false,
    hasMoon: false,
    hasSunDisc: false,
    cssStageBg: 'linear-gradient(160deg, #EBF1F8 0%, #F6F9FC 100%)',
    cssGridLine: 'rgba(15,23,42,0.055)',
    cssAccentDot: '#0057FF',
  },
  sunset: {
    mode: 'sunset',
    label: '夕方',
    isDarkSurface: false,
    backdropGradient:
      'radial-gradient(ellipse 86% 74% at 52% 42%, #F3E0CE 0%, #DEBFAA 56%, #C49E8C 100%)',
    sceneBg: '#DEBFAA',
    hemiSky: '#FFE8CF',
    hemiGround: '#D6BEB2',
    hemiIntensity: 0.76,
    dirColor: '#FFC078',
    dirIntensity: 1.72,
    fillColor: '#B4C6EA',
    fillIntensity: 0.32,
    floorTop: '#F0E0C8',
    floorEdge: '#D4BA94',
    wallColor: '#E9E0D4',
    wallTrim: '#D2C4B4',
    studyRug: '#E9DAC2',
    loungeRug: '#A7BFAA',
    gridColor: '#C5B59C',
    gridOpacity: 0.22,
    tableTop: '#ECC790',
    tableEdge: '#F5E6CB',
    tableFrame: '#47627A',
    divider: '#D8C3A4',
    sofa: '#639170',
    cushion: '#7EAB8A',
    coffeeTable: '#ECC790',
    lampBoost: 0.58,
    lampBulbBoost: 0.82,
    lampPoolBoost: 0.17,
    pendantGlow: 0.50,
    loungeLampBoost: 0.92,
    shelfWashBoost: 0.58,
    sunbeamColor: '#FFB460',
    sunbeamOpacity: 0.42,
    particleColor: '#FFD08C',
    particleOpacity: 0.70,
    skyTop: '#3B579E',
    skyMid: '#D97876',
    skyBottom: '#FFBD73',
    hasStars: false,
    hasMoon: false,
    hasSunDisc: true,
    cssStageBg: 'linear-gradient(160deg, #F8EDE1 0%, #EFE6EC 100%)',
    cssGridLine: 'rgba(120,53,15,0.06)',
    cssAccentDot: '#EA580C',
  },
  evening: {
    mode: 'evening',
    label: '夜',
    isDarkSurface: true,
    backdropGradient:
      'radial-gradient(ellipse 86% 74% at 50% 44%, #435A7A 0%, #2F435E 56%, #202E44 100%)',
    sceneBg: '#2F435E',
    hemiSky: '#FFEAD2',
    hemiGround: '#7A746E',
    hemiIntensity: 0.64,
    dirColor: '#FFE8C8',
    dirIntensity: 1.05,
    fillColor: '#9AB8E0',
    fillIntensity: 0.28,
    floorTop: '#DECDB4',
    floorEdge: '#47627A',
    wallColor: '#CCD3CC',
    wallTrim: '#B4BEB4',
    studyRug: '#D6C7AE',
    loungeRug: '#9AB49E',
    gridColor: '#B8AB96',
    gridOpacity: 0.22,
    tableTop: '#DCBC8C',
    tableEdge: '#EFE0C6',
    tableFrame: '#3E556B',
    divider: '#CBBBA0',
    sofa: '#5D886A',
    cushion: '#76A182',
    coffeeTable: '#DCBC8C',
    lampBoost: 0.96,
    lampBulbBoost: 0.98,
    lampPoolBoost: 0.24,
    pendantGlow: 1.00,
    loungeLampBoost: 1.68,
    shelfWashBoost: 1.16,
    sunbeamColor: '#A8C8FA',
    sunbeamOpacity: 0.10,
    particleColor: '#FFE2B5',
    particleOpacity: 0.36,
    skyTop: '#15284E',
    skyMid: '#324C84',
    skyBottom: '#946A7E',
    hasStars: true,
    hasMoon: true,
    hasSunDisc: false,
    cssStageBg: 'linear-gradient(160deg, #2A3B58 0%, #374B6B 100%)',
    cssGridLine: 'rgba(226,232,240,0.085)',
    cssAccentDot: '#FBBF24',
  },
  night: {
    mode: 'night',
    label: '深夜',
    isDarkSurface: true,
    backdropGradient:
      'radial-gradient(ellipse 84% 72% at 50% 44%, #2E425D 0%, #1F2F45 56%, #141F30 100%)',
    sceneBg: '#1F2F45',
    hemiSky: '#FFE6C4',
    hemiGround: '#6A6662',
    hemiIntensity: 0.54,
    dirColor: '#E0ECFF',
    dirIntensity: 0.92,
    fillColor: '#8CAAD6',
    fillIntensity: 0.24,
    floorTop: '#D1C1A8',
    floorEdge: '#3E556B',
    wallColor: '#C0C8C1',
    wallTrim: '#A8B2AA',
    studyRug: '#C8B9A0',
    loungeRug: '#8EA792',
    gridColor: '#AE9F8A',
    gridOpacity: 0.20,
    tableTop: '#D2B284',
    tableEdge: '#E6D5B8',
    tableFrame: '#384C61',
    divider: '#BEAE94',
    sofa: '#547D61',
    cushion: '#6D9678',
    coffeeTable: '#D2B284',
    lampBoost: 1.04,
    lampBulbBoost: 1.02,
    lampPoolBoost: 0.26,
    pendantGlow: 0.98,
    loungeLampBoost: 1.72,
    shelfWashBoost: 1.12,
    sunbeamColor: '#9EC2FA',
    sunbeamOpacity: 0.11,
    particleColor: '#DCE8FA',
    particleOpacity: 0.30,
    skyTop: '#081122',
    skyMid: '#112242',
    skyBottom: '#243B64',
    hasStars: true,
    hasMoon: true,
    hasSunDisc: false,
    cssStageBg: 'linear-gradient(160deg, #131C2D 0%, #1F2D45 100%)',
    cssGridLine: 'rgba(226,232,240,0.065)',
    cssAccentDot: '#FCD34D',
  },
};

export type StudyRoomEventType = 'enter' | 'pause' | 'resume' | 'leave' | 'milestone';

export interface StudyRoomEvent {
  id: string;
  studentId: string;
  displayName: string;
  type: StudyRoomEventType;
  at: string;
  note?: string;
  durationMinutes?: number;
  milestoneMinutes?: number;
}

export interface StudyRoomActivityLine {
  time: string;
  headline: string;
  detail?: string;
  kind: StudyRoomEventType;
}

export function parseStudyNoteHeadline(note?: string): { primary: string; detail?: string } {
  if (!note) return { primary: '' };
  const cleaned = note.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) return { primary: '' };

  const parts = cleaned
    .split(/\s*[・·/／]\s*|\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return { primary: cleaned };
  }
  return {
    primary: parts[0],
    detail: parts.slice(1).join(' · '),
  };
}

export function formatStudyRoomActivityLine(event: StudyRoomEvent): StudyRoomActivityLine {
  let time = '';
  const d = new Date(event.at);
  if (!Number.isNaN(d.getTime())) {
    try {
      time = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);
    } catch {
      time = '';
    }
  }

  const name = event.displayName || 'メンバー';
  switch (event.type) {
    case 'enter': {
      const parsed = parseStudyNoteHeadline(event.note);
      if (parsed.primary) {
        return {
          time,
          headline: `${name}が${parsed.primary}を開始`,
          detail: parsed.detail,
          kind: 'enter',
        };
      }
      return {
        time,
        headline: `${name}が勉強を開始`,
        kind: 'enter',
      };
    }
    case 'pause':
      return {
        time,
        headline: `${name}が休憩に入りました`,
        kind: 'pause',
      };
    case 'resume': {
      const cleaned = event.note?.trim();
      return {
        time,
        headline: `${name}が勉強を再開`,
        detail: cleaned || undefined,
        kind: 'resume',
      };
    }
    case 'milestone': {
      const mins = Math.max(1, Math.floor(event.milestoneMinutes ?? 30));
      return {
        time,
        headline: `${name}が${mins}分連続学習を達成`,
        kind: 'milestone',
      };
    }
    case 'leave': {
      const mins = event.durationMinutes && event.durationMinutes > 0
        ? Math.floor(event.durationMinutes)
        : 0;
      return {
        time,
        headline: `${name}が退室しました`,
        detail: mins > 0 ? `合計${mins}分` : undefined,
        kind: 'leave',
      };
    }
  }
}

export interface StudyRoomMember {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  avatarConfig?: VoxelAvatarConfig;
  deskConfig?: DeskPublicConfig;
  isMe: boolean;
  status: 'idle' | 'running' | 'paused';
  studySpot?: StudySpot;
  sourceApp?: 'homework' | 'studyquest';
  liveElapsedSec: number;
  startedAt?: string;
  studyNote?: string;
  studyMinutes: number;
  studyPoints: number;
  rank: number;
  isTied: boolean;
  hasScore: boolean;
  goalReached: boolean;
}

export interface CommunalSeatPosition {
  x: number;
  z: number;
  rotationY: number; // 0 = front side (local -Z faces table), Math.PI = back side (local -Z faces table)
  side: 'front' | 'back';
  tableFocusX: number;
  tableFocusZ: number;
  enterOffsetZ: number; // local +Z behind chair
}

export interface LoungeSlot {
  x: number;
  z: number;
  rotationY: number; // local -Z faces coffee table center
  seatY: number;     // exact seat contact surface height for avatar grounding
}

export interface RoomLayout {
  platformW: number;
  platformD: number;
  mainBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  table: {
    centerX: number;
    centerZ: number;
    width: number;
    depth: number;
    topY: number;
  };
  seats: CommunalSeatPosition[];
  lounge: {
    centerX: number;
    centerZ: number;
    width: number;
    depth: number;
    elevation: number;
    slots: LoungeSlot[];
  };
}

export const MAX_STUDY_NOTE_CHARS = 24;

/**
 * 勉強時間（分）から机の前に積み上がる本・プリントの束数を算出する。
 * - 15分ごとに1冊/1束ずつ増える（上限なし。3つの山に自然に分配）
 */
export function computeBookStackCount(studyMinutes: number): number {
  const safe = Math.max(0, Math.floor(studyMinutes || 0));
  if (safe <= 0) return 0;
  return Math.max(1, Math.ceil(safe / 15));
}

export const MAX_STUDY_ROOM_MEMBERS = 4;

/**
 * 3D/2D自習室に表示するメンバーを最大4名に絞り込み、
 * かつ「本人が先頭（Room 1）・残りは studentId 昇順」の完全固定順序に並べる。
 * ※ status / studySpot / rank が変化しても誰の席・個室・ソファ枠も絶対にずれないようにするため。
 */
export function selectDisplayRoomMembers(members: StudyRoomMember[]): StudyRoomMember[] {
  if (members.length <= 1) return members.slice(0, MAX_STUDY_ROOM_MEMBERS);
  const picked = [...members]
    .sort((a, b) => {
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      const aActive = a.status === 'running' || a.status === 'paused';
      const bActive = b.status === 'running' || b.status === 'paused';
      if (aActive !== bActive) return aActive ? -1 : 1;
      if (a.studyMinutes !== b.studyMinutes) return b.studyMinutes - a.studyMinutes;
      return a.studentId.localeCompare(b.studentId);
    })
    .slice(0, MAX_STUDY_ROOM_MEMBERS);

  return picked.sort((a, b) => {
    if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
    return a.studentId.localeCompare(b.studentId);
  });
}

/**
 * L字2層建築模型ディオラマ（1.5倍サイズ・最大4名／4個室・ストレート階段・1F前面ラウンジ）のレイアウト座標を算出する。
 */
export function computeRoomLayout(memberCount: number): RoomLayout {
  const count = Math.max(1, Math.min(MAX_STUDY_ROOM_MEMBERS, memberCount));

  const mainMinX = -7.80;
  const mainMaxX = 1.30;
  const mainMinZ = -2.20;
  const mainMaxZ = 5.60;
  const platformW = mainMaxX - mainMinX; // 9.10m
  const platformD = mainMaxZ - mainMinZ; // 7.80m

  const seatSpacing = 1.56;
  const tableWidth = 3.60;
  const tableDepth = 2.00;
  const tableTopY = 0.76;
  const tableCenterX = -4.65;
  const tableCenterZ = 1.25;

  // 参考画像（media_1798528828669_c5ad5804.jpg）一致：1F手前中央のフラットなオープンラウンジ
  const LOUNGE_ELEVATION = 0;
  const loungeWidth = 3.20;
  const loungeDepth = 2.35;
  const loungeCenterX = -2.35;
  const loungeCenterZ = 4.25;

  const frontZ = tableCenterZ + tableDepth / 2 + 0.44; // 2.69
  const backZ = tableCenterZ - tableDepth / 2 - 0.44;  // -0.19

  // 最大4席（奥2＋手前2）を常に均等・ゆとりある間隔で配置
  const seatPresets: CommunalSeatPosition[] = [
    {
      x: tableCenterX - seatSpacing * 0.5,
      z: backZ,
      rotationY: Math.PI,
      side: 'back',
      tableFocusX: tableCenterX - seatSpacing * 0.5,
      tableFocusZ: tableCenterZ - 0.52,
      enterOffsetZ: 0.68,
    },
    {
      x: tableCenterX + seatSpacing * 0.5,
      z: backZ,
      rotationY: Math.PI,
      side: 'back',
      tableFocusX: tableCenterX + seatSpacing * 0.5,
      tableFocusZ: tableCenterZ - 0.52,
      enterOffsetZ: 0.68,
    },
    {
      x: tableCenterX - seatSpacing * 0.5,
      z: frontZ,
      rotationY: 0,
      side: 'front',
      tableFocusX: tableCenterX - seatSpacing * 0.5,
      tableFocusZ: tableCenterZ + 0.52,
      enterOffsetZ: 0.68,
    },
    {
      x: tableCenterX + seatSpacing * 0.5,
      z: frontZ,
      rotationY: 0,
      side: 'front',
      tableFocusX: tableCenterX + seatSpacing * 0.5,
      tableFocusZ: tableCenterZ + 0.52,
      enterOffsetZ: 0.68,
    },
  ];
  const seats: CommunalSeatPosition[] = seatPresets.slice(0, count);

  // 休憩ソファの固定4スロット（seedIndex % 4 で専用割当し、他人の移動で絶対にずれない）
  const slots: LoungeSlot[] = [
    { x: -2.55, z: 3.56, rotationY: Math.PI, seatY: 0.41 },
    { x: -1.65, z: 3.56, rotationY: Math.PI, seatY: 0.41 },
    { x: -3.18, z: 4.14, rotationY: -Math.PI / 2, seatY: 0.41 },
    { x: -3.18, z: 4.86, rotationY: -Math.PI / 2, seatY: 0.41 },
  ];

  return {
    platformW,
    platformD,
    mainBounds: {
      minX: mainMinX,
      maxX: mainMaxX,
      minZ: mainMinZ,
      maxZ: mainMaxZ,
    },
    table: {
      centerX: tableCenterX,
      centerZ: tableCenterZ,
      width: tableWidth,
      depth: tableDepth,
      topY: tableTopY,
    },
    seats,
    lounge: {
      centerX: loungeCenterX,
      centerZ: loungeCenterZ,
      width: loungeWidth,
      depth: loungeDepth,
      elevation: LOUNGE_ELEVATION,
      slots,
    },
  };
}

/**
 * 実測の日の出・日の入り時刻（OpenWeather）または日本時間（JST）の現在時刻から
 * 時間帯プリセット（6段階）を返す。
 */
export function getCurrentTimeModeJst(weather?: StudyRoomWeatherData | null): StudyRoomTimeMode {
  const toJstDaySec = (unixSec: number) => (((unixSec + 9 * 3600) % 86400) + 86400) % 86400;

  if (weather?.available && weather.sunrise > 0 && weather.sunset > weather.sunrise) {
    const nowDaySec = toJstDaySec(Math.floor(Date.now() / 1000));
    const sunriseDaySec = toJstDaySec(weather.sunrise);
    const sunsetDaySec = toJstDaySec(weather.sunset);
    // 冬至前後（日の出 06:45〜07:20 頃）でも 05:00〜06:59 が「深夜」にならないよう早朝開始を補正
    const dawnStart = Math.min(sunriseDaySec - 60 * 60, 5 * 3600);
    const dawnEnd = sunriseDaySec + 30 * 60;
    const morningEnd = sunriseDaySec + 3 * 3600;
    const sunsetStart = sunsetDaySec - 45 * 60;
    const sunsetEnd = sunsetDaySec + 35 * 60;
    const eveningEnd = sunsetDaySec + 3 * 3600;

    if (nowDaySec >= dawnStart && nowDaySec < dawnEnd) return 'dawn';
    if (nowDaySec >= dawnEnd && nowDaySec < morningEnd) return 'morning';
    if (nowDaySec >= morningEnd && nowDaySec < sunsetStart) return 'day';
    if (nowDaySec >= sunsetStart && nowDaySec < sunsetEnd) return 'sunset';
    if (nowDaySec >= sunsetEnd && nowDaySec < eveningEnd) return 'evening';
    return 'night';
  }
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = Number(hourStr) % 24;
    if (!Number.isNaN(hour)) {
      if (hour >= 5 && hour < 7) return 'dawn';
      if (hour >= 7 && hour < 11) return 'morning';
      if (hour >= 11 && hour < 16) return 'day';
      if (hour >= 16 && hour < 18) return 'sunset';
      if (hour >= 18 && hour < 21) return 'evening';
      return 'night';
    }
  } catch {
    // ignore
  }
  return 'day';
}

export function getJstClockParts(): { hour: number; minute: number; label: string } {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '12') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return {
      hour: h,
      minute: m,
      label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    };
  } catch {
    return { hour: 12, minute: 0, label: '12:00' };
  }
}

export interface StickyNotePalette {
  bg: string;
  bgDark: string;
  border: string;
  text: string;
  textDark: string;
  dot: string;
  rotateDeg: number;
}

const STICKY_NOTE_PALETTES: readonly StickyNotePalette[] = [
  { bg: '#FEF3B3', bgDark: '#4B4426', border: '#E8D270', text: '#423308', textDark: '#FEF9C3', dot: '#EAB308', rotateDeg: -1.6 }, // butter yellow
  { bg: '#D1F5E1', bgDark: '#1F4434', border: '#8BD9B0', text: '#14452A', textDark: '#D1FAE5', dot: '#10B981', rotateDeg: 1.3 },  // mint
  { bg: '#D6ECFF', bgDark: '#1E3A54', border: '#8EC5F7', text: '#163D5C', textDark: '#E0F2FE', dot: '#0EA5E9', rotateDeg: -1.2 }, // sky
  { bg: '#FFE0D4', bgDark: '#4A2E25', border: '#F5B096', text: '#562418', textDark: '#FFEDD5', dot: '#F97316', rotateDeg: 1.5 },  // peach
] as const;

export function getStickyNotePalette(studentId: string): StickyNotePalette {
  let hash = 0;
  for (let i = 0; i < studentId.length; i += 1) {
    hash = (hash * 31 + studentId.charCodeAt(i)) | 0;
  }
  return STICKY_NOTE_PALETTES[Math.abs(hash) % STICKY_NOTE_PALETTES.length];
}

export function formatStudyRoomEventLine(event: StudyRoomEvent): { time: string; text: string } {
  const line = formatStudyRoomActivityLine(event);
  return {
    time: line.time,
    text: line.detail ? `${line.headline}（${line.detail}）` : line.headline,
  };
}
