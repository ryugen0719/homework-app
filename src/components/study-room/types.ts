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
      'radial-gradient(ellipse 86% 74% at 50% 44%, #EAE4EC 0%, #D9D2E0 56%, #C5BDCE 100%)',
    sceneBg: '#D9D2E0',
    hemiSky: '#FFF9F4',
    hemiGround: '#DFDCF0',
    hemiIntensity: 1.18,
    dirColor: '#FFE2CC',
    dirIntensity: 1.04,
    fillColor: '#D2E2F8',
    fillIntensity: 0.54,
    floorTop: '#F3ECE0',
    floorEdge: '#DFD0B7',
    wallColor: '#E4E2DE',
    wallTrim: '#D2CFCB',
    studyRug: '#EAE1D4',
    loungeRug: '#C9D3C7',
    gridColor: '#CCC2B2',
    gridOpacity: 0.24,
    tableTop: '#E5CFAF',
    tableEdge: '#F0E4D0',
    tableFrame: '#627586',
    divider: '#D8CEBC',
    sofa: '#8FA893',
    cushion: '#A8BDA9',
    coffeeTable: '#E5CFAF',
    lampBoost: 0.40,
    lampBulbBoost: 0.68,
    lampPoolBoost: 0.13,
    pendantGlow: 0.28,
    loungeLampBoost: 0.56,
    shelfWashBoost: 0.34,
    sunbeamColor: '#FFD6B0',
    sunbeamOpacity: 0.16,
    particleColor: '#FFE8D2',
    particleOpacity: 0.52,
    skyTop: '#6C84B8',
    skyMid: '#C9A8C4',
    skyBottom: '#FFD7B8',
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
      'radial-gradient(ellipse 88% 76% at 50% 44%, #E6ECF1 0%, #D4DEE7 56%, #C3CFD9 100%)',
    sceneBg: '#D4DEE7',
    hemiSky: '#FFFFFF',
    hemiGround: '#D0DCE6',
    hemiIntensity: 1.24,
    dirColor: '#FFF9EC',
    dirIntensity: 1.08,
    fillColor: '#D2E0EE',
    fillIntensity: 0.50,
    floorTop: '#F1E9DC',
    floorEdge: '#DFD0B7',
    wallColor: '#DEE4DD',
    wallTrim: '#CCD4CB',
    studyRug: '#E9E1D3',
    loungeRug: '#C4D0C2',
    gridColor: '#C9C0AF',
    gridOpacity: 0.20,
    tableTop: '#E2CCA9',
    tableEdge: '#EFE2CB',
    tableFrame: '#627586',
    divider: '#D6CCBA',
    sofa: '#8FA893',
    cushion: '#A4B9A7',
    coffeeTable: '#E2CCA9',
    lampBoost: 0.22,
    lampBulbBoost: 0.48,
    lampPoolBoost: 0.08,
    pendantGlow: 0.12,
    loungeLampBoost: 0.24,
    shelfWashBoost: 0.12,
    sunbeamColor: '#FFF6E0',
    sunbeamOpacity: 0.11,
    particleColor: '#FFFFFF',
    particleOpacity: 0.48,
    skyTop: '#4490DE',
    skyMid: '#85C0F4',
    skyBottom: '#CDE8FF',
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
      'radial-gradient(ellipse 88% 76% at 50% 44%, #E4EAEF 0%, #D2DCE6 56%, #C2CEDB 100%)',
    sceneBg: '#D2DCE6',
    hemiSky: '#FFFFFF',
    hemiGround: '#D2DDE6',
    hemiIntensity: 1.24,
    dirColor: '#FFFDF7',
    dirIntensity: 1.08,
    fillColor: '#D4E1EE',
    fillIntensity: 0.50,
    floorTop: '#F0E8DA',
    floorEdge: '#DFD0B7',
    wallColor: '#DDE3DC',
    wallTrim: '#CBD3CA',
    studyRug: '#E9E1D3',
    loungeRug: '#C4D0C2',
    gridColor: '#C9C0AF',
    gridOpacity: 0.20,
    tableTop: '#E2CCA9',
    tableEdge: '#EFE2CB',
    tableFrame: '#627586',
    divider: '#D6CCBA',
    sofa: '#8FA893',
    cushion: '#A4B9A7',
    coffeeTable: '#E2CCA9',
    lampBoost: 0.18,
    lampBulbBoost: 0.44,
    lampPoolBoost: 0.07,
    pendantGlow: 0.10,
    loungeLampBoost: 0.20,
    shelfWashBoost: 0.10,
    sunbeamColor: '#FFF9EC',
    sunbeamOpacity: 0.12,
    particleColor: '#FFFFFF',
    particleOpacity: 0.42,
    skyTop: '#347ED4',
    skyMid: '#6FB4F2',
    skyBottom: '#C2E2FF',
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
      'radial-gradient(ellipse 86% 74% at 52% 42%, #EDE0D2 0%, #DAC7B6 56%, #C6B0A0 100%)',
    sceneBg: '#DAC7B6',
    hemiSky: '#FFEFDC',
    hemiGround: '#DECBC2',
    hemiIntensity: 1.18,
    dirColor: '#FFCE96',
    dirIntensity: 1.14,
    fillColor: '#C8D4EC',
    fillIntensity: 0.52,
    floorTop: '#EDE3D3',
    floorEdge: '#D8C6AB',
    wallColor: '#E3DED6',
    wallTrim: '#D0C8BC',
    studyRug: '#E4DACB',
    loungeRug: '#C4D0C2',
    gridColor: '#CBBFA9',
    gridOpacity: 0.22,
    tableTop: '#E5CFAF',
    tableEdge: '#F0E4CE',
    tableFrame: '#627586',
    divider: '#D9CBB3',
    sofa: '#869E8A',
    cushion: '#9EB3A1',
    coffeeTable: '#E5CFAF',
    lampBoost: 0.54,
    lampBulbBoost: 0.78,
    lampPoolBoost: 0.15,
    pendantGlow: 0.46,
    loungeLampBoost: 0.85,
    shelfWashBoost: 0.52,
    sunbeamColor: '#FFC27A',
    sunbeamOpacity: 0.30,
    particleColor: '#FFD6A0',
    particleOpacity: 0.62,
    skyTop: '#4F69A8',
    skyMid: '#D88D89',
    skyBottom: '#FFC88C',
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
      'radial-gradient(ellipse 86% 74% at 50% 44%, #4D6480 0%, #3A4E68 56%, #2B3B52 100%)',
    sceneBg: '#3A4E68',
    hemiSky: '#FFF3E0',
    hemiGround: '#9E968E',
    hemiIntensity: 1.22,
    dirColor: '#FFF1DC',
    dirIntensity: 0.90,
    fillColor: '#C8D7EC',
    fillIntensity: 0.50,
    floorTop: '#DDD3C0',
    floorEdge: '#627586',
    wallColor: '#CDD4CE',
    wallTrim: '#B8C1B9',
    studyRug: '#D4CBB9',
    loungeRug: '#AEC0AC',
    gridColor: '#C0B7A4',
    gridOpacity: 0.22,
    tableTop: '#DEC8A6',
    tableEdge: '#EFE2CB',
    tableFrame: '#556B7E',
    divider: '#CFC4AF',
    sofa: '#7B9680',
    cushion: '#95AE99',
    coffeeTable: '#DEC8A6',
    lampBoost: 0.92,
    lampBulbBoost: 0.96,
    lampPoolBoost: 0.22,
    pendantGlow: 0.98,
    loungeLampBoost: 1.62,
    shelfWashBoost: 1.12,
    sunbeamColor: '#B8D0F5',
    sunbeamOpacity: 0.055,
    particleColor: '#FFE8C7',
    particleOpacity: 0.30,
    skyTop: '#1E3156',
    skyMid: '#3E5588',
    skyBottom: '#9B7586',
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
      'radial-gradient(ellipse 84% 72% at 50% 44%, #384D66 0%, #293A50 56%, #1E2C3E 100%)',
    sceneBg: '#293A50',
    hemiSky: '#FFEED6',
    hemiGround: '#8E8882',
    hemiIntensity: 1.14,
    dirColor: '#FFE9CE',
    dirIntensity: 0.84,
    fillColor: '#B8CAE6',
    fillIntensity: 0.46,
    floorTop: '#D1C7B4',
    floorEdge: '#4F6375',
    wallColor: '#C1C9C3',
    wallTrim: '#AEB7B0',
    studyRug: '#C7BEA9',
    loungeRug: '#A1B3A0',
    gridColor: '#B6AD9B',
    gridOpacity: 0.20,
    tableTop: '#D5BE9A',
    tableEdge: '#E8DAC2',
    tableFrame: '#4C6173',
    divider: '#C4B9A5',
    sofa: '#728C77',
    cushion: '#8BA490',
    coffeeTable: '#D5BE9A',
    lampBoost: 1.00,
    lampBulbBoost: 1.00,
    lampPoolBoost: 0.24,
    pendantGlow: 0.96,
    loungeLampBoost: 1.68,
    shelfWashBoost: 1.08,
    sunbeamColor: '#B7D0F8',
    sunbeamOpacity: 0.07,
    particleColor: '#E8EEF8',
    particleOpacity: 0.24,
    skyTop: '#0C1629',
    skyMid: '#162645',
    skyBottom: '#2A4066',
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

/**
 * L字2層建築模型ディオラマ（左：1F本館大机＆小上がりラウンジ）のレイアウト座標を算出する。
 */
export function computeRoomLayout(memberCount: number): RoomLayout {
  const count = Math.max(1, memberCount);

  let backCount = 0;
  let frontCount = 0;
  if (count === 1) {
    backCount = 1;
    frontCount = 0;
  } else if (count === 2) {
    backCount = 1;
    frontCount = 1;
  } else if (count === 3) {
    backCount = 2;
    frontCount = 1;
  } else if (count === 4) {
    backCount = 2;
    frontCount = 2;
  } else if (count === 5) {
    backCount = 3;
    frontCount = 2;
  } else if (count === 6) {
    backCount = 3;
    frontCount = 3;
  } else {
    backCount = Math.ceil(count / 2);
    frontCount = count - backCount;
  }

  const maxPerSide = Math.max(backCount, frontCount, 2);
  const extraLeft = Math.max(0, Math.ceil(count / 2) - 3) * 1.06;
  const mainMinX = -5.60 - extraLeft;
  const mainMaxX = 0.85;
  const mainMinZ = -1.60;
  const mainMaxZ = 3.90;
  const platformW = mainMaxX - mainMinX;
  const platformD = mainMaxZ - mainMinZ;

  const seatSpacing = 1.06;
  const tableWidth = Math.max(2.90, maxPerSide * seatSpacing + 0.34);
  const tableDepth = 1.52;
  const tableTopY = 0.74;
  const tableCenterX = mainMinX + 2.25 + extraLeft * 0.5;
  const tableCenterZ = 2.15;

  const LOUNGE_ELEVATION = 0.26;
  const loungeWidth = 2.65;
  const loungeDepth = 1.78;
  const loungeCenterX = -2.18;
  const loungeCenterZ = -0.52;

  const seats: CommunalSeatPosition[] = [];
  const frontZ = tableCenterZ + tableDepth / 2 + 0.36;
  const backZ = tableCenterZ - tableDepth / 2 - 0.36;

  // 奥側（z < tableCenterZ, rotationY = Math.PI）
  for (let i = 0; i < backCount; i += 1) {
    const x =
      count === 2
        ? tableCenterX - seatSpacing * 0.52
        : tableCenterX + (i - (backCount - 1) / 2) * seatSpacing;
    seats.push({
      x,
      z: backZ,
      rotationY: Math.PI,
      side: 'back',
      tableFocusX: x,
      tableFocusZ: tableCenterZ - 0.44,
      enterOffsetZ: 0.62,
    });
  }

  // 手前側（z > tableCenterZ, rotationY = 0）
  for (let i = 0; i < frontCount; i += 1) {
    const x =
      count === 2
        ? tableCenterX + seatSpacing * 0.52
        : tableCenterX + (i - (frontCount - 1) / 2) * seatSpacing;
    seats.push({
      x,
      z: frontZ,
      rotationY: 0,
      side: 'front',
      tableFocusX: x,
      tableFocusZ: tableCenterZ + 0.44,
      enterOffsetZ: 0.62,
    });
  }

  // 休憩スペースの着席スロット（小上がり +0.26m・L字ソファ奥翼＋左翼＋手前クッション）
  const slots: LoungeSlot[] = [
    { x: -2.55, z: -1.02, rotationY: Math.PI, seatY: 0.40 + LOUNGE_ELEVATION },
    { x: -1.90, z: -1.02, rotationY: Math.PI, seatY: 0.40 + LOUNGE_ELEVATION },
    { x: -1.25, z: -1.02, rotationY: Math.PI, seatY: 0.40 + LOUNGE_ELEVATION },
    { x: -3.08, z: -0.35, rotationY: -Math.PI / 2, seatY: 0.40 + LOUNGE_ELEVATION },
    { x: -3.08, z: 0.12, rotationY: -Math.PI / 2, seatY: 0.40 + LOUNGE_ELEVATION },
    { x: -1.40, z: 0.18, rotationY: 0, seatY: 0.32 + LOUNGE_ELEVATION },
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

export function formatStudyRoomEventLine(event: StudyRoomEvent): { time: string; text: string } {
  const line = formatStudyRoomActivityLine(event);
  return {
    time: line.time,
    text: line.detail ? `${line.headline}（${line.detail}）` : line.headline,
  };
}
