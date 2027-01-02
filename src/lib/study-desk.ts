import { SUBJECT_CATEGORIES, type SubjectCategoryId } from './subject-classifier';

export type DeskItemSlotType = 'mat' | 'lamp' | 'leftProp' | 'rightProp' | 'symbol' | 'wall';

export type DeskSlotId =
  | 'mat'
  | 'lamp'
  | 'leftProp'
  | 'rightProp'
  | 'symbol'
  | 'backRight'
  | 'wallLeft'
  | 'wallRight';

export type DeskLevel = 1 | 2 | 3 | 4;

export type DeskChestCategory = SubjectCategoryId | 'special';

export type DeskItemRarity = 'milestone' | 'rare' | 'special';

export type DeskMatPattern =
  | 'solid'
  | 'grid'
  | 'manuscript'
  | 'parchment'
  | 'lined'
  | 'circuit'
  | 'dots'
  | 'check'
  | 'starry';

export interface DeskSlotMeta {
  id: DeskSlotId;
  label: string;
  shortLabel: string;
}

export const DESK_SLOTS: readonly DeskSlotMeta[] = [
  { id: 'mat', label: 'デスクマット', shortLabel: 'マット' },
  { id: 'lamp', label: 'デスクライト（左奥）', shortLabel: 'ライト' },
  { id: 'leftProp', label: '机の左手前', shortLabel: '左手前' },
  { id: 'rightProp', label: '机の右手前', shortLabel: '右手前' },
  { id: 'symbol', label: '奥中央・棚の上', shortLabel: '奥中央' },
  { id: 'backRight', label: '机の右奥', shortLabel: '右奥' },
  { id: 'wallLeft', label: '壁（左）', shortLabel: '壁・左' },
  { id: 'wallRight', label: '壁（右）', shortLabel: '壁・右' },
] as const;

export const PROP_PLACEMENT_SLOTS: readonly DeskSlotId[] = [
  'leftProp',
  'rightProp',
  'symbol',
  'backRight',
] as const;

export const WALL_PLACEMENT_SLOTS: readonly DeskSlotId[] = [
  'wallLeft',
  'wallRight',
] as const;

export const DESK_LEVEL_THRESHOLDS = [0, 60, 300, 600] as const;

export const DESK_LEVEL_META: Record<DeskLevel, { name: string; description: string }> = {
  1: { name: 'ベーシック', description: 'すっきりシンプルな共有デスク' },
  2: { name: 'ペントレイ追加', description: '木製ペントレイ＆メモスタンドが追加' },
  3: { name: '卓上ミニ棚', description: '2段シェルフが出現しシンボル飾りを高く展示' },
  4: { name: 'マイブース', description: '有孔ボード＆ウォーム間接照明付きブース' },
};

export const MILESTONE_THRESHOLDS = [15, 60, 180, 420] as const;
export const CHEST_INTERVAL_MINUTES = 60;

export const ALL_SUBJECT_CATEGORY_IDS: readonly SubjectCategoryId[] = [
  'japanese',
  'math',
  'english',
  'science',
  'social',
  'info',
  'homework',
  'other',
] as const;

export const ALL_CHEST_CATEGORIES: readonly DeskChestCategory[] = [
  ...ALL_SUBJECT_CATEGORY_IDS,
  'special',
] as const;

export type ExternalModelShadingMode = 'pbr' | 'baked';

export interface ExternalModelSpec {
  url: string;
  format?: 'glb' | 'vox';
  shadingMode?: ExternalModelShadingMode;
  scale?: number;
  targetHeight?: number;
  offsetY?: number;
  rotationY?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface DeskItemDef {
  id: string;
  name: string;
  slot: DeskItemSlotType;
  category: DeskChestCategory;
  rarity: DeskItemRarity;
  unlockMinutes?: number; // milestone 時のみ（任意の分数で追加拡張可能）
  series?: string; // 将来のシーズン・追加パック分類用（既定: 'core'）
  description: string;
  color: string;
  accentColor: string;
  lightColor?: string; // lamp 時
  matPattern?: DeskMatPattern; // mat 時
  hasAnimation?: boolean;
  model?: ExternalModelSpec; // 外部 .glb (Draco可) / .vox 差し替え指定
}

export interface DeskEquipped {
  mat?: string | null;
  lamp?: string | null;
  leftProp?: string | null;
  rightProp?: string | null;
  symbol?: string | null;
  backRight?: string | null;
  wallLeft?: string | null;
  wallRight?: string | null;
}

export type StudySpot = 'communal' | 'personal' | 'lounge' | 'courtyard';

export function isRestSpot(spot: StudySpot | undefined | null): boolean {
  return spot === 'lounge' || spot === 'courtyard';
}

export function getStudySpotLabel(spot: StudySpot | undefined | null): string {
  switch (spot) {
    case 'personal':
      return '2F個室';
    case 'lounge':
      return '1Fソファ';
    case 'courtyard':
      return '中庭ベンチ';
    default:
      return '1F大机';
  }
}

export type RoomStatusPresetId =
  | 'meal'
  | 'out'
  | 'break'
  | 'club'
  | 'bath'
  | 'sleep'
  | 'free';

export interface RoomStatusPresetMeta {
  id: RoomStatusPresetId;
  emoji: string;
  label: string;
  color: string;
}

export const MAX_ROOM_STATUS_LENGTH = 12;

export const ROOM_STATUS_PRESETS: readonly RoomStatusPresetMeta[] = [
  { id: 'meal', emoji: '🍽️', label: 'ご飯中', color: '#D97706' },
  { id: 'out', emoji: '🚶', label: '外出中', color: '#2563EB' },
  { id: 'break', emoji: '☕', label: '休憩中', color: '#0F766E' },
  { id: 'club', emoji: '🎒', label: '部活・塾', color: '#7C3AED' },
  { id: 'bath', emoji: '🛁', label: 'お風呂', color: '#0284C7' },
  { id: 'sleep', emoji: '🌙', label: '睡眠中', color: '#475569' },
  { id: 'free', emoji: '✨', label: '待機中', color: '#059669' },
] as const;

export interface DeskRoomStatus {
  preset?: RoomStatusPresetId;
  text: string;
  updatedAt: string;
}

export function sanitizeStudySpot(raw: unknown): StudySpot | undefined {
  return raw === 'communal' ||
    raw === 'personal' ||
    raw === 'lounge' ||
    raw === 'courtyard'
    ? raw
    : undefined;
}

export function isValidRoomStatusPreset(raw: unknown): raw is RoomStatusPresetId {
  return typeof raw === 'string' && ROOM_STATUS_PRESETS.some((p) => p.id === raw);
}

export function getRoomStatusPreset(id?: RoomStatusPresetId): RoomStatusPresetMeta | undefined {
  if (!id) return undefined;
  return ROOM_STATUS_PRESETS.find((p) => p.id === id);
}

export function sanitizeDeskRoomStatus(raw: unknown): DeskRoomStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const preset = isValidRoomStatusPreset(obj.preset) ? obj.preset : undefined;
  const presetMeta = getRoomStatusPreset(preset);
  const rawText = typeof obj.text === 'string'
    ? obj.text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
    : '';
  const text = Array.from(rawText || presetMeta?.label || '').slice(0, MAX_ROOM_STATUS_LENGTH).join('');
  if (!text) return null;
  const updatedAt = typeof obj.updatedAt === 'string' && obj.updatedAt
    ? obj.updatedAt
    : new Date().toISOString();
  return {
    ...(preset ? { preset } : {}),
    text,
    updatedAt,
  };
}

export interface DeskPublicConfig {
  level: DeskLevel;
  totalMinutes: number;
  equipped: DeskEquipped;
  roomStatus?: DeskRoomStatus | null;
}

export interface DeskMemberCollection {
  studentId: string;
  level: DeskLevel;
  totalMinutes: number;
  equipped: DeskEquipped;
  unlockedItems: string[];
  roomStatus?: DeskRoomStatus | null;
}

export interface DeskRewardDelta {
  unlockedItemIds: string[];
  gainedChests: Partial<Record<DeskChestCategory, number>>;
  previousLevel: DeskLevel;
  newLevel: DeskLevel;
  totalMinutes: number;
}

export interface DeskCategoryProgress {
  categoryId: SubjectCategoryId;
  minutes: number;
  nextMilestoneMinutes: number | null;
  nextChestMinutes: number;
  chestProgressMinutes: number;
  pendingChests: number;
  rareUnlockedCount: number;
  rareTotalCount: number;
  isRareCompleted: boolean;
}

export interface DeskProgressView {
  startedAt: string | null;
  level: DeskLevel;
  totalMinutes: number;
  nextLevel: { level: DeskLevel; requiredMinutes: number; remainingMinutes: number } | null;
  subjectMinutes: Record<SubjectCategoryId, number>;
  pendingChests: Record<DeskChestCategory, number>;
  totalPendingChests: number;
  unlockedItems: string[];
  equipped: DeskEquipped;
  roomStatus?: DeskRoomStatus | null;
  categories: DeskCategoryProgress[];
  specialUnlockedCount: number;
  specialTotalCount: number;
}

/**
 * アイテムカタログ（初期82種・今後も追記するだけで自動拡張可能）
 *
 * 【将来のアイテム追加手順（2ステップ）】
 * 1. 下の DESK_ITEMS にアイテム定義を追加（id / slot / category / rarity / unlockMinutes）
 * 2. mat 以外の場合、src/components/study-room/deskItemBuilders.ts（または新規パックファイル）で
 *    registerVoxelItemBuilder / registerVoxelLampBuilder に3D造形関数を登録
 * 3. `npm run check:desk-items` でID重複・造形登録漏れを自動検証
 * ※ サーバーの解放判定・コンプ判定・宝箱プール・UIのマイルストーン表示は DESK_ITEMS から動的算出されます。
 */
export const DESK_ITEMS: readonly DeskItemDef[] = [
  // ── 国語 (japanese) ──
  {
    id: 'jp_mat_manuscript',
    name: '原稿用紙マット',
    slot: 'mat',
    category: 'japanese',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '生成りの和紙に淡い朱色の升目が並ぶデスクマット。',
    color: '#F4ECDF',
    accentColor: '#C96F63',
    matPattern: 'manuscript',
  },
  {
    id: 'jp_left_fountain_pen',
    name: '万年筆＆インク瓶',
    slot: 'leftProp',
    category: 'japanese',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: '深い藍のインク瓶と真鍮クリップ付き万年筆のセット。',
    color: '#2B3F63',
    accentColor: '#C9A96E',
  },
  {
    id: 'jp_lamp_andon',
    name: '和紙のミニ行灯',
    slot: 'lamp',
    category: 'japanese',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '木枠と和紙シェードから柔らかな琥珀色が灯るランプ。',
    color: '#735842',
    accentColor: '#FAF2E3',
    lightColor: '#FFD699',
  },
  {
    id: 'jp_sym_sakura_bonsai',
    name: '桜のミニ盆栽',
    slot: 'symbol',
    category: 'japanese',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '淡い桜花を咲かせた陶鉢のミニチュア盆栽。',
    color: '#E8A7B4',
    accentColor: '#6D4F3B',
  },
  {
    id: 'jp_rare_daruma',
    name: '合格ミニだるま',
    slot: 'rightProp',
    category: 'japanese',
    rarity: 'rare',
    description: '金縁の眉が凛々しい、勉強を見守る小さな赤いだるま。',
    color: '#C94747',
    accentColor: '#E5BD67',
  },
  {
    id: 'jp_rare_crane',
    name: '金箔の折り鶴',
    slot: 'symbol',
    category: 'japanese',
    rarity: 'rare',
    description: '静かに翼を広げた白と金箔の立体ボクセル折り鶴。',
    color: '#F5F0E6',
    accentColor: '#D9AE57',
  },

  // ── 数学 (math) ──
  {
    id: 'ma_mat_grid',
    name: '方眼設計マット',
    slot: 'mat',
    category: 'math',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '精密な方眼グリッドが引かれたスレートブルーのマット。',
    color: '#DCE7F0',
    accentColor: '#4A729B',
    matPattern: 'grid',
  },
  {
    id: 'ma_right_calc',
    name: '関数電卓',
    slot: 'rightProp',
    category: 'math',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: 'くっきり液晶と色分けキーが並ぶプロ仕様の電卓。',
    color: '#46566A',
    accentColor: '#76A6C8',
  },
  {
    id: 'ma_lamp_drafter',
    name: '建築家アームランプ',
    slot: 'lamp',
    category: 'math',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '精密な2段アームで手元を照らすクールブルーのライト。',
    color: '#3F5C78',
    accentColor: '#D9C398',
    lightColor: '#E3F0FF',
  },
  {
    id: 'ma_sym_polyhedron',
    name: '幾何学オブジェ',
    slot: 'symbol',
    category: 'math',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '真鍮台座に浮かぶ青い正多面体フレームの立体模型。',
    color: '#4F7CAC',
    accentColor: '#C9A86A',
    hasAnimation: true,
  },
  {
    id: 'ma_rare_abacus',
    name: '木製ミニそろばん',
    slot: 'leftProp',
    category: 'math',
    rarity: 'rare',
    description: '温かみのある欅枠に珠が並んだクラシックな計算具。',
    color: '#8C6239',
    accentColor: '#E6CFA8',
  },
  {
    id: 'ma_rare_cube',
    name: 'ルービックキューブ',
    slot: 'symbol',
    category: 'math',
    rarity: 'rare',
    description: '6色のタイルが鮮やかに並ぶ、頭をほぐす3×3の立体パズル。',
    color: '#2563EB',
    accentColor: '#FACC15',
  },

  // ── 英語 (english) ──
  {
    id: 'en_mat_parchment',
    name: 'クラシック英字マット',
    slot: 'mat',
    category: 'english',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: 'セージグリーンに繊細な罫線が映える洋書風マット。',
    color: '#DCE6DF',
    accentColor: '#5B806B',
    matPattern: 'parchment',
  },
  {
    id: 'en_left_dictionary',
    name: 'レトロ革装辞書',
    slot: 'leftProp',
    category: 'english',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: '金押し背表紙が美しい重厚なミニチュア英和辞典。',
    color: '#2F6652',
    accentColor: '#D6B368',
  },
  {
    id: 'en_lamp_bankers',
    name: 'バンカーズランプ',
    slot: 'lamp',
    category: 'english',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '海外の図書館を思わせる深緑シェード×真鍮の象徴。',
    color: '#236B4E',
    accentColor: '#CBA65E',
    lightColor: '#FFF0C2',
  },
  {
    id: 'en_sym_phonebox',
    name: 'ミニ赤色電話ボックス',
    slot: 'symbol',
    category: 'english',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '格子窓と丸屋根が愛らしいロンドンの象徴ミニチュア。',
    color: '#B83D3D',
    accentColor: '#F2E7D8',
  },
  {
    id: 'en_rare_owl',
    name: '知恵のフクロウ',
    slot: 'rightProp',
    category: 'english',
    rarity: 'rare',
    description: '丸眼鏡をかけてちょこんと座る小さな賢者フクロウ。',
    color: '#7A614A',
    accentColor: '#EFE4D2',
  },
  {
    id: 'en_rare_bigben',
    name: 'ミニ時計塔',
    slot: 'symbol',
    category: 'english',
    rarity: 'rare',
    description: '淡い文字盤が輝く、石造り風のミニチュア時計塔。',
    color: '#C7B697',
    accentColor: '#6F5D48',
  },

  // ── 理科 (science) ──
  {
    id: 'sc_mat_lined',
    name: 'ラボノートマット',
    slot: 'mat',
    category: 'science',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '淡いラベンダーの実験目盛りが入った研究ノート風マット。',
    color: '#E7E2F2',
    accentColor: '#7661A8',
    matPattern: 'lined',
  },
  {
    id: 'sc_right_flask',
    name: '三角フラスコ',
    slot: 'rightProp',
    category: 'science',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: 'ミントグリーンの液体が揺れるガラス製ミニフラスコ。',
    color: '#74C2B5',
    accentColor: '#DCEEF2',
  },
  {
    id: 'sc_lamp_crystal',
    name: '試験管クリスタル灯',
    slot: 'lamp',
    category: 'science',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '透き通る結晶ガラスが淡い紫光で手元を照らすランプ。',
    color: '#8069B8',
    accentColor: '#CFC6E8',
    lightColor: '#DFD4FF',
  },
  {
    id: 'sc_sym_microscope',
    name: 'ミニ顕微鏡',
    slot: 'symbol',
    category: 'science',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '真鍮鏡筒とステージを備えた精巧なミニチュア顕微鏡。',
    color: '#4F5C70',
    accentColor: '#D4B475',
  },
  {
    id: 'sc_rare_crystal',
    name: '光る紫結晶クラスター',
    slot: 'leftProp',
    category: 'science',
    rarity: 'rare',
    description: '静かに光を宿す、台座付きの美しいミネラル結晶。',
    color: '#9B7EDE',
    accentColor: '#D9CCFF',
    hasAnimation: true,
  },
  {
    id: 'sc_rare_orrery',
    name: 'ミニ太陽系儀',
    slot: 'symbol',
    category: 'science',
    rarity: 'rare',
    description: '小さな惑星たちがゆっくり公転するデスク上の宇宙模型。',
    color: '#3B4E70',
    accentColor: '#E5BD67',
    hasAnimation: true,
  },

  // ── 地歴・公民 (social) ──
  {
    id: 'so_mat_parchment',
    name: '古地図マット',
    slot: 'mat',
    category: 'social',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '落ち着いた琥珀のコンパス線が描かれた羊皮紙マット。',
    color: '#ECE0C6',
    accentColor: '#A6783F',
    matPattern: 'parchment',
  },
  {
    id: 'so_left_compass',
    name: '真鍮コンパス',
    slot: 'leftProp',
    category: 'social',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: '赤針が北を指すアンティーク調の旅する方位磁針。',
    color: '#C29B59',
    accentColor: '#B84A39',
  },
  {
    id: 'so_lamp_amber',
    name: '琥珀ステンドランプ',
    slot: 'lamp',
    category: 'social',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '夕陽のような温かい光を落とすクラシックなデスク灯。',
    color: '#BA7C3E',
    accentColor: '#694F3B',
    lightColor: '#FFCA8A',
  },
  {
    id: 'so_sym_globe',
    name: 'アンティーク地球儀',
    slot: 'symbol',
    category: 'social',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '真鍮アーチに支えられた海洋ブルーと若草色の地球儀。',
    color: '#4F7FA3',
    accentColor: '#C9A45C',
    hasAnimation: true,
  },
  {
    id: 'so_rare_pyramid',
    name: '砂岩ミニピラミッド',
    slot: 'rightProp',
    category: 'social',
    rarity: 'rare',
    description: '金色の頂冠が輝く、段差が美しい古代遺跡ミニチュア。',
    color: '#D9BA82',
    accentColor: '#E8C65B',
  },
  {
    id: 'so_rare_rocket',
    name: '探検ミニロケット',
    slot: 'symbol',
    category: 'social',
    rarity: 'rare',
    description: 'まだ見ぬ世界へ旅立つレトロな白と朱の宇宙ロケット。',
    color: '#F2EDE4',
    accentColor: '#C94E3E',
  },

  // ── 情報・資格 (info) ──
  {
    id: 'in_mat_circuit',
    name: '回路パターンマット',
    slot: 'mat',
    category: 'info',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '爽やかなシアンブルーの配線模様が走るデスクマット。',
    color: '#D9ECF5',
    accentColor: '#1E88B8',
    matPattern: 'circuit',
  },
  {
    id: 'in_left_keyboard',
    name: 'ミニメカニカルキーボード',
    slot: 'leftProp',
    category: 'info',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: '白と水色のキーキャップが整列したコンパクトキーボード。',
    color: '#5C6F82',
    accentColor: '#4BA6D4',
  },
  {
    id: 'in_lamp_ledbar',
    name: 'スカイLEDバーライト',
    slot: 'lamp',
    category: 'info',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: 'ミニマルな直線デザインで手元を均一に照らすライト。',
    color: '#3B566E',
    accentColor: '#8ED6F5',
    lightColor: '#DCF4FF',
  },
  {
    id: 'in_sym_retropc',
    name: 'レトロミニPC',
    slot: 'symbol',
    category: 'info',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '淡いグリーンの画面が灯る懐かしい一体型コンピュータ。',
    color: '#E6DFD0',
    accentColor: '#46A389',
    hasAnimation: true,
  },
  {
    id: 'in_rare_robot',
    name: 'デスク相棒ミニロボ',
    slot: 'rightProp',
    category: 'info',
    rarity: 'rare',
    description: '丸い目と揺れるアンテナが可愛い勉強パートナーロボ。',
    color: '#7393B3',
    accentColor: '#7BDFF2',
    hasAnimation: true,
  },
  {
    id: 'in_rare_arcade',
    name: 'ミニゲーム筐体',
    slot: 'symbol',
    category: 'info',
    rarity: 'rare',
    description: '色とりどりの画面とレバーを備えた小さなレトロ筐体。',
    color: '#394D6E',
    accentColor: '#F59E0B',
    hasAnimation: true,
  },

  // ── 課題・宿題 (homework) ──
  {
    id: 'hw_mat_dots',
    name: 'ドットプランマット',
    slot: 'mat',
    category: 'homework',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: 'やさしい桜ピンクに等間隔ドットが並ぶ計画用マット。',
    color: '#F5E4EB',
    accentColor: '#D66B95',
    matPattern: 'dots',
  },
  {
    id: 'hw_right_sticky',
    name: 'カラフル付箋タワー',
    slot: 'rightProp',
    category: 'homework',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: 'パステルカラーの付箋が丁寧に積まれたタスクタワー。',
    color: '#F6C8D6',
    accentColor: '#F9E395',
  },
  {
    id: 'hw_lamp_coral',
    name: 'コーラルドームランプ',
    slot: 'lamp',
    category: 'homework',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: 'ころんと丸いドームシェードが優しい光を広げるライト。',
    color: '#D97B8D',
    accentColor: '#F2E8DC',
    lightColor: '#FFE0D4',
  },
  {
    id: 'hw_sym_hourglass',
    name: '木枠の砂時計',
    slot: 'symbol',
    category: 'homework',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '集中時間を美しく刻む、琥珀色の砂が入った砂時計。',
    color: '#D6A46E',
    accentColor: '#785A42',
  },
  {
    id: 'hw_rare_shiba',
    name: '応援ミニ豆柴',
    slot: 'leftProp',
    category: 'homework',
    rarity: 'rare',
    description: '赤い首輪をつけてちょこんと応援してくれる小さな柴犬。',
    color: '#D1935A',
    accentColor: '#F5EBD8',
  },
  {
    id: 'hw_rare_flag',
    name: 'ゴールフラッグ台座',
    slot: 'symbol',
    category: 'homework',
    rarity: 'rare',
    description: '目標達成を称える、真鍮ポールと深紅ペナントの記念旗。',
    color: '#CF4B5D',
    accentColor: '#D9B15F',
  },

  // ── その他 (other) ──
  {
    id: 'ot_mat_check',
    name: 'カフェチェックマット',
    slot: 'mat',
    category: 'other',
    rarity: 'milestone',
    unlockMinutes: 15,
    description: '落ち着いたベージュとグレーの北欧チェック柄マット。',
    color: '#EAE5DB',
    accentColor: '#7E8D9B',
    matPattern: 'check',
  },
  {
    id: 'ot_left_mug',
    name: '北欧ラテマグセット',
    slot: 'leftProp',
    category: 'other',
    rarity: 'milestone',
    unlockMinutes: 60,
    description: '木製コースターに載ったクリーム色のラテアートマグ。',
    color: '#F5EFE4',
    accentColor: '#8B6244',
  },
  {
    id: 'ot_lamp_nordic',
    name: '北欧ウッドランプ',
    slot: 'lamp',
    category: 'other',
    rarity: 'milestone',
    unlockMinutes: 180,
    description: '白木支柱とリネンシェードの定番デザインデスク灯。',
    color: '#D9C8AE',
    accentColor: '#F7F1E6',
    lightColor: '#FFEBCD',
  },
  {
    id: 'ot_sym_bookstack',
    name: 'ミニブックエンド本棚',
    slot: 'symbol',
    category: 'other',
    rarity: 'milestone',
    unlockMinutes: 420,
    description: '色とりどりのハードカバーが綺麗に並ぶ小さな書庫。',
    color: '#5C7A8C',
    accentColor: '#C48F65',
  },
  {
    id: 'ot_rare_blackcat',
    name: 'まどろみ黒猫',
    slot: 'rightProp',
    category: 'other',
    rarity: 'rare',
    description: 'しっぽを丸めてデスクの端でくつろぐ小さな黒猫。',
    color: '#2E3440',
    accentColor: '#EBCB8B',
  },
  {
    id: 'ot_rare_terrace',
    name: 'ガラスのテラリウム',
    slot: 'symbol',
    category: 'other',
    rarity: 'rare',
    description: '小さな苔と多肉植物を閉じ込めた透明なガラスポット。',
    color: '#7EA886',
    accentColor: '#DCECF0',
  },

  // ── スペシャル宝箱 (special) ──
  {
    id: 'sp_mat_starry',
    name: '星図ミッドナイトマット',
    slot: 'mat',
    category: 'special',
    rarity: 'special',
    description: '深い夜空に金色の星座線と星々がきらめく特別なマット。',
    color: '#1F2D45',
    accentColor: '#E5BD67',
    matPattern: 'starry',
  },
  {
    id: 'sp_lamp_aurora',
    name: 'オーロラ・プリズム灯',
    slot: 'lamp',
    category: 'special',
    rarity: 'special',
    description: '青緑と紫が静かに溶け合う、幻想的なプリズムランプ。',
    color: '#67D4C4',
    accentColor: '#A98DF2',
    lightColor: '#D6FFF7',
    hasAnimation: true,
  },
  {
    id: 'sp_aquarium',
    name: 'ミニ卓上アクアリウム',
    slot: 'rightProp',
    category: 'special',
    rarity: 'special',
    description: '淡く光る水槽の中を小さな熱帯魚が泳ぐ特別な飾り。',
    color: '#4AA8C8',
    accentColor: '#F59E56',
    hasAnimation: true,
  },
  {
    id: 'sp_bonsai_gold',
    name: '金葉のミラクル盆栽',
    slot: 'leftProp',
    category: 'special',
    rarity: 'special',
    description: '琥珀と黄金の葉を茂らせた、希少な祝福のミニ盆栽。',
    color: '#E5BD67',
    accentColor: '#5B402E',
  },
  {
    id: 'sp_armillary',
    name: '黄金の天球儀',
    slot: 'symbol',
    category: 'special',
    rarity: 'special',
    description: '重なり合う黄金のリングが静かに回転する至高のオブジェ。',
    color: '#E2B659',
    accentColor: '#365475',
    hasAnimation: true,
  },
  {
    id: 'sp_dragon',
    name: '本棚の守りミニドラゴン',
    slot: 'symbol',
    category: 'special',
    rarity: 'special',
    description: '翡翠色の翼を休め、積み上がった本を守る小さな竜。',
    color: '#52A38C',
    accentColor: '#E5BD67',
    hasAnimation: true,
  },

  // ── 壁掛けマイルストーン（各教科90分・8種） ──
  {
    id: 'jp_wall_kakejiku',
    name: 'ミニ書道掛け軸',
    slot: 'wall',
    category: 'japanese',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '墨の濃淡が凛と映える、和紙表装の小さな掛け軸。',
    color: '#F3ECE0',
    accentColor: '#4A3F35',
  },
  {
    id: 'ma_wall_clock',
    name: '北欧ミニ掛け時計',
    slot: 'wall',
    category: 'math',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: 'すっきりした白木フレームと青い針の静かな壁掛け時計。',
    color: '#EAE3D5',
    accentColor: '#4A729B',
  },
  {
    id: 'en_wall_pennant',
    name: 'カレッジペナント旗',
    slot: 'wall',
    category: 'english',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '海外の学生部屋を思わせる深緑フェルトの三角旗。',
    color: '#2F6652',
    accentColor: '#E6CFA8',
  },
  {
    id: 'sc_wall_botanical',
    name: 'ボタニカル標本額',
    slot: 'wall',
    category: 'science',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '押し花とシダ葉を木製フレームに収めた観察アート。',
    color: '#E7E2F2',
    accentColor: '#5B806B',
  },
  {
    id: 'so_wall_tapestry',
    name: '世界地図タペストリー',
    slot: 'wall',
    category: 'social',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '旅心をくすぐる生成り布のクラシカルな世界地図。',
    color: '#ECE0C6',
    accentColor: '#A6783F',
  },
  {
    id: 'in_wall_neon',
    name: 'ネオンサイン「FOCUS」',
    slot: 'wall',
    category: 'info',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '淡いシアンで集中モードを灯す壁掛けネオンチューブ。',
    color: '#38BDF8',
    accentColor: '#0EA5E9',
    hasAnimation: true,
  },
  {
    id: 'hw_wall_succulent',
    name: '壁掛け多肉プランター',
    slot: 'wall',
    category: 'homework',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: '小さな多肉植物がちょこんと並ぶ木箱の壁飾り。',
    color: '#7EA886',
    accentColor: '#D97B8D',
  },
  {
    id: 'ot_wall_wreath',
    name: 'ドライフラワーリース',
    slot: 'wall',
    category: 'other',
    rarity: 'milestone',
    unlockMinutes: 90,
    description: 'ユーカリと木の実を編んだナチュラルな円形リース。',
    color: '#8FA88B',
    accentColor: '#C98A63',
  },

  // ── スペシャル壁掛け（2種） ──
  {
    id: 'sp_wall_garland',
    name: '星屑フェアリーガーランド',
    slot: 'wall',
    category: 'special',
    rarity: 'special',
    description: '小さな星ライトがやさしくきらめく壁掛けガーランド。',
    color: '#FFE599',
    accentColor: '#E5BD67',
    hasAnimation: true,
  },
  {
    id: 'sp_wall_moonphase',
    name: '黄金のムーンフェイズ飾り',
    slot: 'wall',
    category: 'special',
    rarity: 'special',
    description: '月の満ち欠けを真鍮チェーンで連ねた幻想的な壁飾り。',
    color: '#E5BD67',
    accentColor: '#365475',
    hasAnimation: true,
  },

  // ── 教科レア卓上小物（16種） ──
  {
    id: 'jp_rare_matcha',
    name: '抹茶茶碗セット',
    slot: 'leftProp',
    category: 'japanese',
    rarity: 'rare',
    description: '黒楽茶碗と竹の茶筅が並ぶ、心を整える一服セット。',
    color: '#5C8A58',
    accentColor: '#3B3632',
  },
  {
    id: 'jp_rare_manekineko',
    name: '招き猫の置物',
    slot: 'rightProp',
    category: 'japanese',
    rarity: 'rare',
    description: '赤い首輪と金鈴をつけた、集中運を呼び込む小さな招き猫。',
    color: '#F6F1E7',
    accentColor: '#C94747',
  },
  {
    id: 'ma_rare_cradle',
    name: 'ニュートンのゆりかご',
    slot: 'symbol',
    category: 'math',
    rarity: 'rare',
    description: '銀の鉄球が心地よいリズムで揺れる運動量保存の模型。',
    color: '#94A3B8',
    accentColor: '#4A729B',
    hasAnimation: true,
  },
  {
    id: 'ma_rare_prism',
    name: '光学ガラスプリズム',
    slot: 'leftProp',
    category: 'math',
    rarity: 'rare',
    description: '光を虹色のスペクトルに分ける透き通った三角柱プリズム。',
    color: '#DCEEF5',
    accentColor: '#76A6C8',
  },
  {
    id: 'en_rare_teapot',
    name: '英国ティーポット',
    slot: 'rightProp',
    category: 'english',
    rarity: 'rare',
    description: '深いセージグリーンの磁器に金縁をあしらったティーポット。',
    color: '#5B806B',
    accentColor: '#D6B368',
  },
  {
    id: 'en_rare_vinyl',
    name: 'ミニレコードプレーヤー',
    slot: 'symbol',
    category: 'english',
    rarity: 'rare',
    description: '黒い盤がゆっくり回る、勉強BGM気分を高めるターンテーブル。',
    color: '#2F3640',
    accentColor: '#C9A45C',
    hasAnimation: true,
  },
  {
    id: 'sc_rare_telescope',
    name: 'ミニ天体望遠鏡',
    slot: 'symbol',
    category: 'science',
    rarity: 'rare',
    description: '真鍮三脚に載った、夜空の星を探したくなるミニ望遠鏡。',
    color: '#4F5C70',
    accentColor: '#D4B475',
  },
  {
    id: 'sc_rare_dna',
    name: 'DNA二重らせん模型',
    slot: 'leftProp',
    category: 'science',
    rarity: 'rare',
    description: 'カラフルな塩基対が緩やかに回転する生命科学の立体模型。',
    color: '#8069B8',
    accentColor: '#74C2B5',
    hasAnimation: true,
  },
  {
    id: 'so_rare_shipbottle',
    name: 'ボトルシップ',
    slot: 'rightProp',
    category: 'social',
    rarity: 'rare',
    description: '透明なガラス瓶に帆船を閉じ込めた大航海時代のロマン。',
    color: '#C29B59',
    accentColor: '#DCEEF2',
  },
  {
    id: 'so_rare_pocketwatch',
    name: 'アンティーク懐中時計',
    slot: 'leftProp',
    category: 'social',
    rarity: 'rare',
    description: '蓋を開いた真鍮の懐中時計が静かに歴史を刻む小物。',
    color: '#C29B59',
    accentColor: '#F5EFE4',
  },
  {
    id: 'in_rare_headphone',
    name: 'ヘッドホンスタンド',
    slot: 'rightProp',
    category: 'info',
    rarity: 'rare',
    description: '木製スタンドに掛けたスリムなワイヤレスヘッドホン。',
    color: '#3B566E',
    accentColor: '#4BA6D4',
  },
  {
    id: 'in_rare_handheld',
    name: '携帯レトロゲーム機',
    slot: 'leftProp',
    category: 'info',
    rarity: 'rare',
    description: '十字キーと淡い液晶が懐かしいポケットサイズのゲーム機。',
    color: '#5C6F82',
    accentColor: '#8ED6F5',
  },
  {
    id: 'hw_rare_pencils',
    name: 'カラフル色鉛筆立て',
    slot: 'leftProp',
    category: 'homework',
    rarity: 'rare',
    description: '白木カップに色とりどりの色鉛筆をぎゅっと収めたペン立て。',
    color: '#F6C8D6',
    accentColor: '#D66B95',
  },
  {
    id: 'hw_rare_alarm',
    name: 'ツインベル目覚まし時計',
    slot: 'rightProp',
    category: 'homework',
    rarity: 'rare',
    description: 'ころんと可愛いコーラルピンクのレトロな置き時計。',
    color: '#D97B8D',
    accentColor: '#E5BD67',
  },
  {
    id: 'ot_rare_candle',
    name: 'アロマキャンドル',
    slot: 'leftProp',
    category: 'other',
    rarity: 'rare',
    description: '琥珀ガラスの中で小さな炎が静かに揺れる癒やしの灯り。',
    color: '#E6D5B8',
    accentColor: '#FFB347',
    hasAnimation: true,
  },
  {
    id: 'ot_rare_monstera',
    name: 'ミニ鉢植えモンステラ',
    slot: 'rightProp',
    category: 'other',
    rarity: 'rare',
    description: '切れ込みの入った瑞々しい葉を広げた小さな観葉植物。',
    color: '#4E8A5B',
    accentColor: '#D9C8AE',
  },

  // ── スペシャル卓上小物（2種） ──
  {
    id: 'sp_snowglobe',
    name: '冬の街スノードーム',
    slot: 'leftProp',
    category: 'special',
    rarity: 'special',
    description: 'ガラスドームの中に粉雪がきらめく、小さな冬の街並み。',
    color: '#DCEEF8',
    accentColor: '#E5BD67',
    hasAnimation: true,
  },
  {
    id: 'sp_musicbox',
    name: '星空オルゴール宝石箱',
    slot: 'rightProp',
    category: 'special',
    rarity: 'special',
    description: '開いた蓋の中で金の星が静かに回る特別なオルゴール箱。',
    color: '#365475',
    accentColor: '#E5BD67',
    hasAnimation: true,
  },
] as const;

const ITEM_MAP = new Map<string, DeskItemDef>(DESK_ITEMS.map((item) => [item.id, item]));

export function getDeskItemById(id: string | null | undefined): DeskItemDef | undefined {
  if (!id) return undefined;
  return ITEM_MAP.get(id);
}

export function getMilestoneItemsForCategory(category: SubjectCategoryId): DeskItemDef[] {
  return DESK_ITEMS.filter((item) => item.category === category && item.rarity === 'milestone').sort(
    (a, b) => (a.unlockMinutes ?? 0) - (b.unlockMinutes ?? 0)
  );
}

/**
 * 教科ごとのマイルストーン閾値一覧をカタログから動的算出する（将来の段階追加に自動追従）
 */
export function getMilestoneThresholdsForCategory(category: SubjectCategoryId): number[] {
  const mins = getMilestoneItemsForCategory(category)
    .map((item) => item.unlockMinutes)
    .filter((m): m is number => typeof m === 'number' && m > 0);
  return Array.from(new Set(mins)).sort((a, b) => a - b);
}

export function getChestItemsForCategory(category: DeskChestCategory): DeskItemDef[] {
  return DESK_ITEMS.filter(
    (item) => item.category === category && (item.rarity === 'rare' || item.rarity === 'special')
  );
}

export function getCategoryLabel(category: DeskChestCategory): string {
  if (category === 'special') return 'スペシャル';
  return SUBJECT_CATEGORIES.find((c) => c.id === category)?.name ?? 'その他';
}

export function getCategoryColor(category: DeskChestCategory): string {
  if (category === 'special') return '#D9A441';
  return SUBJECT_CATEGORIES.find((c) => c.id === category)?.color ?? '#9CA3AF';
}

export function computeDeskLevel(totalMinutes: number): DeskLevel {
  const safe = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  if (safe >= DESK_LEVEL_THRESHOLDS[3]) return 4;
  if (safe >= DESK_LEVEL_THRESHOLDS[2]) return 3;
  if (safe >= DESK_LEVEL_THRESHOLDS[1]) return 2;
  return 1;
}

export function getNextDeskLevelInfo(
  totalMinutes: number
): { level: DeskLevel; requiredMinutes: number; remainingMinutes: number } | null {
  const safe = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  const current = computeDeskLevel(safe);
  if (current === 4) return null;
  const nextLevel = (current + 1) as DeskLevel;
  const requiredMinutes = DESK_LEVEL_THRESHOLDS[nextLevel - 1];
  return {
    level: nextLevel,
    requiredMinutes,
    remainingMinutes: Math.max(0, requiredMinutes - safe),
  };
}

export function isPropPlacementSlot(slot: DeskSlotId): boolean {
  return PROP_PLACEMENT_SLOTS.includes(slot);
}

export function isWallPlacementSlot(slot: DeskSlotId): boolean {
  return WALL_PLACEMENT_SLOTS.includes(slot);
}

export function canPlaceItemInSlot(item: DeskItemDef, slot: DeskSlotId): boolean {
  if (slot === 'mat') return item.slot === 'mat';
  if (slot === 'lamp') return item.slot === 'lamp';
  if (slot === 'wallLeft' || slot === 'wallRight') return item.slot === 'wall';
  return item.slot === 'leftProp' || item.slot === 'rightProp' || item.slot === 'symbol';
}

export function getCompatibleSlotsForItem(item: DeskItemDef): readonly DeskSlotId[] {
  if (item.slot === 'mat') return ['mat'];
  if (item.slot === 'lamp') return ['lamp'];
  if (item.slot === 'wall') return WALL_PLACEMENT_SLOTS;
  return PROP_PLACEMENT_SLOTS;
}

export function getDeskSlotMeta(slot: DeskSlotId): DeskSlotMeta {
  return DESK_SLOTS.find((s) => s.id === slot) ?? DESK_SLOTS[0];
}

export function findEquippedSlotForItem(
  equipped: DeskEquipped | undefined | null,
  itemId: string
): DeskSlotId | null {
  if (!equipped || !itemId) return null;
  for (const slot of DESK_SLOTS) {
    if (equipped[slot.id] === itemId) return slot.id;
  }
  return null;
}

export function isValidDeskSlotId(value: unknown): value is DeskSlotId {
  return (
    value === 'mat' ||
    value === 'lamp' ||
    value === 'leftProp' ||
    value === 'rightProp' ||
    value === 'symbol' ||
    value === 'backRight' ||
    value === 'wallLeft' ||
    value === 'wallRight'
  );
}

export function isValidChestCategory(value: unknown): value is DeskChestCategory {
  return (
    typeof value === 'string' &&
    ALL_CHEST_CATEGORIES.includes(value as DeskChestCategory)
  );
}

export function sanitizeDeskEquipped(raw: unknown): DeskEquipped {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const result: DeskEquipped = {};
  const usedIds = new Set<string>();
  for (const slot of DESK_SLOTS) {
    const val = obj[slot.id];
    if (typeof val === 'string' && val.trim()) {
      const def = getDeskItemById(val.trim());
      if (def && canPlaceItemInSlot(def, slot.id) && !usedIds.has(def.id)) {
        result[slot.id] = def.id;
        usedIds.add(def.id);
      }
    }
  }
  return result;
}

export function sanitizeDeskPublicConfig(raw: unknown): DeskPublicConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const totalMinutes = Math.max(0, Math.floor(Number(obj.totalMinutes) || 0));
  const computedLevel = computeDeskLevel(totalMinutes);
  const rawLevel = Number(obj.level);
  const level: DeskLevel =
    rawLevel === 1 || rawLevel === 2 || rawLevel === 3 || rawLevel === 4
      ? (Math.max(rawLevel, computedLevel) as DeskLevel)
      : computedLevel;
  const equipped = sanitizeDeskEquipped(obj.equipped);
  const roomStatus = sanitizeDeskRoomStatus(obj.roomStatus);
  if (level === 1 && totalMinutes === 0 && Object.keys(equipped).length === 0 && !roomStatus) {
    return undefined;
  }
  return {
    level,
    totalMinutes,
    equipped,
    ...(roomStatus ? { roomStatus } : {}),
  };
}

export function serializeDeskPublicConfig(config: DeskPublicConfig | undefined): string {
  if (!config) return 'lv1';
  const e = config.equipped || {};
  const st = config.roomStatus ? `${config.roomStatus.preset || ''}:${config.roomStatus.text}` : '';
  return `lv${config.level}:${e.mat || ''}|${e.lamp || ''}|${e.leftProp || ''}|${e.rightProp || ''}|${e.symbol || ''}|${e.backRight || ''}|${e.wallLeft || ''}|${e.wallRight || ''}|${st}`;
}

export function createEmptySubjectMinutes(): Record<SubjectCategoryId, number> {
  return {
    japanese: 0,
    math: 0,
    english: 0,
    science: 0,
    social: 0,
    info: 0,
    homework: 0,
    other: 0,
  };
}

export function createEmptyChestMap(): Record<DeskChestCategory, number> {
  return {
    japanese: 0,
    math: 0,
    english: 0,
    science: 0,
    social: 0,
    info: 0,
    homework: 0,
    other: 0,
    special: 0,
  };
}

export function getUnlockConditionLabel(item: DeskItemDef): string {
  const catLabel = getCategoryLabel(item.category);
  if (item.rarity === 'milestone' && item.unlockMinutes) {
    return `${catLabel} ${item.unlockMinutes}分で解放`;
  }
  if (item.rarity === 'special') {
    return 'スペシャル宝箱';
  }
  return `${catLabel}の宝箱`;
}
