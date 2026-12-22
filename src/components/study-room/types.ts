import type { VoxelAvatarConfig } from '../../lib/avatar-config';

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
      'radial-gradient(ellipse 84% 72% at 50% 42%, #DFD9E6 0%, #CCC5D8 58%, #B9B2C8 100%)',
    sceneBg: '#D9D3E0',
    hemiSky: '#FFF6F0',
    hemiGround: '#CFCFE5',
    hemiIntensity: 1.04,
    dirColor: '#FFD6BA',
    dirIntensity: 0.92,
    fillColor: '#BDD2F2',
    fillIntensity: 0.44,
    floorTop: '#F3EEE9',
    floorEdge: '#CFC8D4',
    wallColor: '#F5EFF2',
    wallTrim: '#DDD5DE',
    studyRug: '#DFD9E6',
    loungeRug: '#D8D1DF',
    gridColor: '#C5BECE',
    gridOpacity: 0.28,
    tableTop: '#F7EFE3',
    tableEdge: '#FFFFFF',
    tableFrame: '#B8BFC9',
    divider: '#DDD8E2',
    sofa: '#AEB6C9',
    cushion: '#D9DCE8',
    coffeeTable: '#F4EFE8',
    lampBoost: 1.15,
    lampBulbBoost: 1.15,
    lampPoolBoost: 0.34,
    pendantGlow: 0.38,
    loungeLampBoost: 0.72,
    shelfWashBoost: 0.42,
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
      'radial-gradient(ellipse 84% 72% at 50% 42%, #DEE8F2 0%, #C8D6E6 58%, #B4C5D9 100%)',
    sceneBg: '#D8E3EC',
    hemiSky: '#FFFFFF',
    hemiGround: '#C5D8EE',
    hemiIntensity: 1.20,
    dirColor: '#FFF9EC',
    dirIntensity: 1.08,
    fillColor: '#C5DCF8',
    fillIntensity: 0.46,
    floorTop: '#EEF2F6',
    floorEdge: '#C7D3E0',
    wallColor: '#F3F7FB',
    wallTrim: '#D0DCE8',
    studyRug: '#DCE6F1',
    loungeRug: '#D4E0EC',
    gridColor: '#BDCAD8',
    gridOpacity: 0.30,
    tableTop: '#F6EDE0',
    tableEdge: '#FFFFFF',
    tableFrame: '#B4C0CE',
    divider: '#D8E2EC',
    sofa: '#AAB9CC',
    cushion: '#D5E0EC',
    coffeeTable: '#F4F2EE',
    lampBoost: 0.62,
    lampBulbBoost: 0.80,
    lampPoolBoost: 0.18,
    pendantGlow: 0.14,
    loungeLampBoost: 0.28,
    shelfWashBoost: 0.15,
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
      'radial-gradient(ellipse 84% 72% at 50% 42%, #DCE3EC 0%, #C6D1DF 58%, #B2C0D1 100%)',
    sceneBg: '#D4DDE8',
    hemiSky: '#FFFFFF',
    hemiGround: '#CBD8E6',
    hemiIntensity: 1.24,
    dirColor: '#FFFDF7',
    dirIntensity: 1.12,
    fillColor: '#CEE0F6',
    fillIntensity: 0.48,
    floorTop: '#F0F3F6',
    floorEdge: '#C8D3DF',
    wallColor: '#F5F7FA',
    wallTrim: '#D2DCE6',
    studyRug: '#DCE4EE',
    loungeRug: '#D5DEE8',
    gridColor: '#C0CCD9',
    gridOpacity: 0.30,
    tableTop: '#F5ECE0',
    tableEdge: '#FFFFFF',
    tableFrame: '#B5C1CE',
    divider: '#DCE3EB',
    sofa: '#B0BCCB',
    cushion: '#D8E0E9',
    coffeeTable: '#F4F2EF',
    lampBoost: 0.55,
    lampBulbBoost: 0.78,
    lampPoolBoost: 0.16,
    pendantGlow: 0.12,
    loungeLampBoost: 0.25,
    shelfWashBoost: 0.12,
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
      'radial-gradient(ellipse 84% 72% at 52% 40%, #E5D1C0 0%, #D3BBA9 58%, #C0A597 100%)',
    sceneBg: '#DEC9B8',
    hemiSky: '#FFE8CE',
    hemiGround: '#CBB9B0',
    hemiIntensity: 1.04,
    dirColor: '#FFC07D',
    dirIntensity: 1.06,
    fillColor: '#B2C0DF',
    fillIntensity: 0.40,
    floorTop: '#F1E8DF',
    floorEdge: '#CEBEB2',
    wallColor: '#F4EAE0',
    wallTrim: '#D6C8BB',
    studyRug: '#E1D3C6',
    loungeRug: '#D9CABB',
    gridColor: '#C5B5A6',
    gridOpacity: 0.26,
    tableTop: '#F2E4D1',
    tableEdge: '#FFFBF5',
    tableFrame: '#B8B0AA',
    divider: '#DECFC2',
    sofa: '#B2B5C0',
    cushion: '#DDD7D0',
    coffeeTable: '#F2EAE2',
    lampBoost: 1.55,
    lampBulbBoost: 1.38,
    lampPoolBoost: 0.40,
    pendantGlow: 0.62,
    loungeLampBoost: 1.15,
    shelfWashBoost: 0.72,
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
      'radial-gradient(ellipse 84% 72% at 50% 42%, #3E547A 0%, #2C3D5B 58%, #1E2B42 100%)',
    sceneBg: '#2C3D5B',
    hemiSky: '#8DAAD4',
    hemiGround: '#324159',
    hemiIntensity: 0.68,
    dirColor: '#BDD2F2',
    dirIntensity: 0.50,
    fillColor: '#6B82A6',
    fillIntensity: 0.24,
    floorTop: '#5B6C85',
    floorEdge: '#2C3A52',
    wallColor: '#4E5F7A',
    wallTrim: '#6B7E9C',
    studyRug: '#45556E',
    loungeRug: '#4A5B75',
    gridColor: '#7A90B0',
    gridOpacity: 0.20,
    tableTop: '#E0CFBA',
    tableEdge: '#8A9CB8',
    tableFrame: '#43536D',
    divider: '#5E718C',
    sofa: '#5D6F8C',
    cushion: '#768AA8',
    coffeeTable: '#CCBAA5',
    lampBoost: 2.45,
    lampBulbBoost: 1.75,
    lampPoolBoost: 0.30,
    pendantGlow: 0.88,
    loungeLampBoost: 2.05,
    shelfWashBoost: 1.15,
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
      'radial-gradient(ellipse 80% 70% at 50% 42%, #24334C 0%, #162032 58%, #0E1522 100%)',
    sceneBg: '#162032',
    hemiSky: '#6D8AB8',
    hemiGround: '#1F2A3D',
    hemiIntensity: 0.56,
    dirColor: '#A4C2F0',
    dirIntensity: 0.46,
    fillColor: '#56729C',
    fillIntensity: 0.22,
    floorTop: '#52647D',
    floorEdge: '#243247',
    wallColor: '#485973',
    wallTrim: '#667A99',
    studyRug: '#3E4F68',
    loungeRug: '#43546F',
    gridColor: '#6B80A1',
    gridOpacity: 0.16,
    tableTop: '#D4C2AB',
    tableEdge: '#7385A1',
    tableFrame: '#334157',
    divider: '#4E607A',
    sofa: '#4F607A',
    cushion: '#677996',
    coffeeTable: '#BEA993',
    lampBoost: 2.65,
    lampBulbBoost: 1.65,
    lampPoolBoost: 0.30,
    pendantGlow: 0.78,
    loungeLampBoost: 2.15,
    shelfWashBoost: 1.05,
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

export type StudyRoomEventType = 'enter' | 'pause' | 'resume' | 'leave';

export interface StudyRoomEvent {
  id: string;
  studentId: string;
  displayName: string;
  type: StudyRoomEventType;
  at: string;
}

export interface StudyRoomMember {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  avatarConfig?: VoxelAvatarConfig;
  isMe: boolean;
  status: 'idle' | 'running' | 'paused';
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
 * 1枚の大きな共有テーブル（左〜中央）＋ 休憩スペース（右）の建築模型風レイアウトを算出する。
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
  const seatSpacing = 1.98;
  const tableWidth = Math.max(4.75, maxPerSide * seatSpacing + 0.96);
  const tableDepth = 2.28;
  const tableTopY = 0.76;

  // 休憩スペースを右側に小上がり (+0.36m) として配置し、手前壁ブース用に奥行きを拡張
  const LOUNGE_ELEVATION = 0.36;
  const FRONT_EXTRA = 1.40;
  const ROOM_SHIFT_Z = -0.58;
  const loungeWidth = 2.82;
  const loungeDepth = 4.05;
  const gapBetween = 1.28;
  const totalContentW = tableWidth + gapBetween + loungeWidth;
  const tableCenterX = -totalContentW / 2 + tableWidth / 2;
  const loungeCenterX = totalContentW / 2 - loungeWidth / 2;

  const platformW = totalContentW + 2.25;
  const platformD = Math.max(tableDepth + 3.05, loungeDepth + 1.85) + FRONT_EXTRA;

  const seats: CommunalSeatPosition[] = [];
  const frontZ = ROOM_SHIFT_Z + tableDepth / 2 + 0.44;
  const backZ = ROOM_SHIFT_Z - tableDepth / 2 - 0.44;

  // 奥側（z < ROOM_SHIFT_Z, rotationY = Math.PI）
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
      tableFocusZ: ROOM_SHIFT_Z - 0.68,
      enterOffsetZ: 0.76,
    });
  }

  // 手前側（z > ROOM_SHIFT_Z, rotationY = 0）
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
      tableFocusZ: ROOM_SHIFT_Z + 0.68,
      enterOffsetZ: 0.76,
    });
  }

  // 休憩スペースの着席スロット（小上がり +0.36m 加算・ROOM_SHIFT_Z 連動）
  const coffeeX = loungeCenterX - 0.22;
  const sofaX = loungeCenterX + 0.72;
  const slots: LoungeSlot[] = [
    { x: sofaX, z: ROOM_SHIFT_Z + 0.12, rotationY: Math.PI / 2, seatY: 0.42 + LOUNGE_ELEVATION },
    { x: coffeeX - 0.04, z: ROOM_SHIFT_Z - 1.24, rotationY: Math.PI, seatY: 0.42 + LOUNGE_ELEVATION },
    { x: sofaX, z: ROOM_SHIFT_Z - 0.74, rotationY: Math.PI / 2, seatY: 0.42 + LOUNGE_ELEVATION },
    { x: sofaX, z: ROOM_SHIFT_Z + 0.78, rotationY: Math.PI / 2, seatY: 0.42 + LOUNGE_ELEVATION },
    { x: coffeeX - 0.06, z: ROOM_SHIFT_Z + 1.32, rotationY: 0, seatY: 0.33 + LOUNGE_ELEVATION },
    { x: coffeeX - 0.74, z: ROOM_SHIFT_Z - 0.68, rotationY: Math.PI * 0.65, seatY: 0.36 + LOUNGE_ELEVATION },
  ];

  return {
    platformW,
    platformD,
    table: {
      centerX: tableCenterX,
      centerZ: ROOM_SHIFT_Z,
      width: tableWidth,
      depth: tableDepth,
      topY: tableTopY,
    },
    seats,
    lounge: {
      centerX: loungeCenterX,
      centerZ: ROOM_SHIFT_Z,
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
  if (weather?.available && weather.sunrise > 0 && weather.sunset > weather.sunrise) {
    const nowSec = Math.floor(Date.now() / 1000);
    const { sunrise, sunset } = weather;
    if (nowSec >= sunrise - 40 * 60 && nowSec < sunrise + 30 * 60) return 'dawn';
    if (nowSec >= sunrise + 30 * 60 && nowSec < sunrise + 3 * 3600) return 'morning';
    if (nowSec >= sunrise + 3 * 3600 && nowSec < sunset - 45 * 60) return 'day';
    if (nowSec >= sunset - 45 * 60 && nowSec < sunset + 35 * 60) return 'sunset';
    if (nowSec >= sunset + 35 * 60 && nowSec < sunset + 3 * 3600) return 'evening';
    return 'night';
  }
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = Number(hourStr);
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
    case 'enter':
      return { time, text: `${name}さんが入室しました` };
    case 'pause':
      return { time, text: `${name}さんが休憩スペースへ移動しました` };
    case 'resume':
      return { time, text: `${name}さんが席に戻りました` };
    case 'leave':
      return { time, text: `${name}さんが退室しました` };
  }
}
