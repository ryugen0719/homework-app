export type AvatarHairStyle = 0 | 1 | 2 | 3;
export type AvatarOutfitStyle = 0 | 1 | 2 | 3;
export type AvatarSkinTone = 'light' | 'medium' | 'warm';

export interface VoxelAvatarConfig {
  hairStyle: AvatarHairStyle;
  hairColor: string;
  outfitStyle: AvatarOutfitStyle;
  outfitColor: string;
  skinTone: AvatarSkinTone;
  glasses: boolean;
}

export interface AvatarStyleOption<T extends number | string> {
  value: T;
  label: string;
}

export interface AvatarColorOption {
  hex: string;
  accent: string;
  label: string;
}

export interface AvatarSkinToneOption {
  value: AvatarSkinTone;
  hex: string;
  shade: string;
  label: string;
}

export const AVATAR_HAIR_STYLES: ReadonlyArray<AvatarStyleOption<AvatarHairStyle>> = [
  { value: 0, label: 'ショート' },
  { value: 1, label: 'ボブ' },
  { value: 2, label: 'レイヤー' },
  { value: 3, label: 'ポニーテール' },
];

export const AVATAR_OUTFIT_STYLES: ReadonlyArray<AvatarStyleOption<AvatarOutfitStyle>> = [
  { value: 0, label: 'パーカー' },
  { value: 1, label: 'カーディガン' },
  { value: 2, label: 'ニット' },
  { value: 3, label: 'ブレザー' },
];

export const AVATAR_HAIR_COLORS: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#2A303C', label: 'ブラック' },
  { hex: '#3E3028', label: 'ダークブラウン' },
  { hex: '#5C4332', label: 'ブラウン' },
  { hex: '#7A5940', label: 'ライトブラウン' },
  { hex: '#3B4256', label: 'ネイビーグレー' },
  { hex: '#634A4E', label: 'アッシュローズ' },
];

export const AVATAR_OUTFIT_COLORS: ReadonlyArray<AvatarColorOption> = [
  { hex: '#2563EB', accent: '#1D4ED8', label: 'ブルー' },
  { hex: '#059669', accent: '#047857', label: 'エメラルド' },
  { hex: '#0F766E', accent: '#115E59', label: 'ティール' },
  { hex: '#4F46E5', accent: '#4338CA', label: 'インディゴ' },
  { hex: '#7C3AED', accent: '#6D28D9', label: 'パープル' },
  { hex: '#E11D48', accent: '#BE123C', label: 'ローズ' },
  { hex: '#D97706', accent: '#B45309', label: 'アンバー' },
  { hex: '#475569', accent: '#334155', label: 'スレート' },
];

export const AVATAR_SKIN_TONES: ReadonlyArray<AvatarSkinToneOption> = [
  { value: 'light', hex: '#F3D2B8', shade: '#E5BEA0', label: '明るめ' },
  { value: 'medium', hex: '#E8BC98', shade: '#D7A57E', label: '標準' },
  { value: 'warm', hex: '#D19A72', shade: '#BD845C', label: 'ヘルシー' },
];

const HAIR_COLOR_SET = new Set(AVATAR_HAIR_COLORS.map((c) => c.hex.toUpperCase()));
const OUTFIT_COLOR_MAP = new Map(AVATAR_OUTFIT_COLORS.map((c) => [c.hex.toUpperCase(), c]));
const SKIN_TONE_MAP = new Map(AVATAR_SKIN_TONES.map((t) => [t.value, t]));

const LEGACY_DEFAULT_HAIR_COLORS = ['#2A303C', '#3E3028', '#4A3C31', '#232936', '#594436', '#332C2A'];
const LEGACY_DEFAULT_CLASSMATE_OUTFITS = ['#059669', '#0F766E', '#15803D', '#0D9488', '#3B6F63'];
const LEGACY_DEFAULT_CLASSMATE_ACCENTS: Record<string, string> = {
  '#059669': '#047857',
  '#0F766E': '#115E59',
  '#15803D': '#166534',
  '#0D9488': '#0F766E',
  '#3B6F63': '#2D5950',
};

export function sanitizeAvatarConfig(raw: unknown): VoxelAvatarConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  const hairStyle = obj.hairStyle;
  const outfitStyle = obj.outfitStyle;
  const hairColor = typeof obj.hairColor === 'string' ? obj.hairColor.trim().toUpperCase() : '';
  const outfitColor = typeof obj.outfitColor === 'string' ? obj.outfitColor.trim().toUpperCase() : '';
  const skinTone = obj.skinTone;
  const glasses = obj.glasses;

  if (hairStyle !== 0 && hairStyle !== 1 && hairStyle !== 2 && hairStyle !== 3) return undefined;
  if (outfitStyle !== 0 && outfitStyle !== 1 && outfitStyle !== 2 && outfitStyle !== 3) return undefined;
  if (!HAIR_COLOR_SET.has(hairColor)) return undefined;
  if (!OUTFIT_COLOR_MAP.has(outfitColor)) return undefined;
  if (skinTone !== 'light' && skinTone !== 'medium' && skinTone !== 'warm') return undefined;
  if (typeof glasses !== 'boolean') return undefined;

  return {
    hairStyle,
    hairColor,
    outfitStyle,
    outfitColor,
    skinTone,
    glasses,
  };
}

export function resolveAvatarConfig(
  config: VoxelAvatarConfig | undefined,
  isMe: boolean,
  seedIndex: number
): VoxelAvatarConfig {
  const sanitized = sanitizeAvatarConfig(config);
  if (sanitized) return sanitized;

  const idx = Math.abs(seedIndex);
  const style = (idx % 4) as 0 | 1 | 2 | 3;
  return {
    hairStyle: style,
    hairColor: LEGACY_DEFAULT_HAIR_COLORS[idx % LEGACY_DEFAULT_HAIR_COLORS.length],
    outfitStyle: style,
    outfitColor: isMe
      ? '#2563EB'
      : LEGACY_DEFAULT_CLASSMATE_OUTFITS[idx % LEGACY_DEFAULT_CLASSMATE_OUTFITS.length],
    skinTone: 'light',
    glasses: style === 2,
  };
}

export function getOutfitAccentColor(hex: string): string {
  const upper = hex.trim().toUpperCase();
  return (
    OUTFIT_COLOR_MAP.get(upper)?.accent ||
    LEGACY_DEFAULT_CLASSMATE_ACCENTS[upper] ||
    '#1D4ED8'
  );
}

export function getSkinToneHex(tone: AvatarSkinTone): string {
  return SKIN_TONE_MAP.get(tone)?.hex || '#F3D2B8';
}

export function getSkinToneShade(tone: AvatarSkinTone): string {
  return SKIN_TONE_MAP.get(tone)?.shade || '#E5BEA0';
}

export function serializeAvatarConfig(config: VoxelAvatarConfig | undefined): string {
  const c = sanitizeAvatarConfig(config);
  if (!c) return 'default';
  return `${c.hairStyle}-${c.hairColor}-${c.outfitStyle}-${c.outfitColor}-${c.skinTone}-${c.glasses ? 1 : 0}`;
}

export function describeAvatarConfig(config: VoxelAvatarConfig | undefined): string {
  const c = sanitizeAvatarConfig(config);
  if (!c) return '初期設定';
  const hair = AVATAR_HAIR_STYLES.find((s) => s.value === c.hairStyle)?.label ?? '';
  const outfit = AVATAR_OUTFIT_STYLES.find((s) => s.value === c.outfitStyle)?.label ?? '';
  return `${hair}・${outfit}${c.glasses ? '・メガネ' : ''}`;
}
