export type SchoolLevel = 'junior_high' | 'high_school';

export function isValidSchoolLevel(value: unknown): value is SchoolLevel {
  return value === 'junior_high' || value === 'high_school';
}

export type SubjectCategoryId =
  | 'japanese'
  | 'math'
  | 'english'
  | 'science'
  | 'social'
  | 'info'
  | 'homework'
  | 'other';

export interface SubjectCategory {
  id: SubjectCategoryId;
  name: string;
  color: string;
  pillClass: string;
}

export interface SubjectRule {
  id: string;
  name: string;
  categoryId: SubjectCategoryId;
  color: string;
  pillClass: string;
  keywords: string[];
}

export interface CustomSubject {
  id: string;
  name: string;
  categoryId: SubjectCategoryId;
  color: string;
}

export interface ClassifiedSubject {
  id: string;
  name: string;
  categoryId: SubjectCategoryId;
  categoryName: string;
  color: string;
  pillClass: string;
  isOther: boolean;
  isCustom?: boolean;
  isExplicit?: boolean;
}

export const CUSTOM_SUBJECT_COLOR_OPTIONS = [
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#06B6D4',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
] as const;

export const SUBJECT_CATEGORIES: readonly SubjectCategory[] = [
  {
    id: 'japanese',
    name: '国語',
    color: '#EF4444',
    pillClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
  },
  {
    id: 'math',
    name: '数学',
    color: '#3B82F6',
    pillClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/18 dark:text-blue-300',
  },
  {
    id: 'english',
    name: '英語',
    color: '#10B981',
    pillClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
  },
  {
    id: 'science',
    name: '理科',
    color: '#8B5CF6',
    pillClass: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/18 dark:text-violet-300',
  },
  {
    id: 'social',
    name: '地歴・公民',
    color: '#F59E0B',
    pillClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
  },
  {
    id: 'info',
    name: '情報・資格',
    color: '#0EA5E9',
    pillClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300',
  },
  {
    id: 'homework',
    name: '課題・宿題',
    color: '#EC4899',
    pillClass: 'bg-pink-500/12 text-pink-700 dark:bg-pink-400/18 dark:text-pink-300',
  },
  {
    id: 'other',
    name: 'その他',
    color: '#9CA3AF',
    pillClass: 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/14 dark:text-slate-300',
  },
] as const;

const CATEGORY_MAP = new Map<SubjectCategoryId, SubjectCategory>(
  SUBJECT_CATEGORIES.map((c) => [c.id, c])
);

export function getCategoryById(id: SubjectCategoryId): SubjectCategory {
  return CATEGORY_MAP.get(id) ?? SUBJECT_CATEGORIES[SUBJECT_CATEGORIES.length - 1];
}

export function isValidSubjectCategoryId(value: unknown): value is SubjectCategoryId {
  return typeof value === 'string' && CATEGORY_MAP.has(value as SubjectCategoryId);
}

/**
 * 高校・中学の多科目に対応した標準科目ルール（具体的な科目を先に並べ、キーワード誤分類を防止）
 */
export const SUBJECT_RULES: readonly SubjectRule[] = [
  // ── 理科 ──
  {
    id: 'physics',
    name: '物理',
    categoryId: 'science',
    color: '#7C3AED',
    pillClass: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/18 dark:text-violet-300',
    keywords: ['物理基礎', '物理', '力学', '電磁気', '波動', '熱力学', '原子物理', 'エッセンス', '良問の風', '名問の森', '重要問題集物理'],
  },
  {
    id: 'chemistry',
    name: '化学',
    categoryId: 'science',
    color: '#8B5CF6',
    pillClass: 'bg-purple-500/12 text-purple-700 dark:bg-purple-400/18 dark:text-purple-300',
    keywords: ['化学基礎', '化学', '理論化学', '無機化学', '有機化学', '高分子', 'モル', 'mol', 'セミナー化学', 'リードα化学', '重要問題集化学'],
  },
  {
    id: 'biology',
    name: '生物',
    categoryId: 'science',
    color: '#9333EA',
    pillClass: 'bg-fuchsia-500/12 text-fuchsia-700 dark:bg-fuchsia-400/18 dark:text-fuchsia-300',
    keywords: ['生物基礎', '生物', '細胞', '遺伝', 'dna', '代謝', '生態系', '恒常性', 'リードα生物', 'セミナー生物'],
  },
  {
    id: 'earth_science',
    name: '地学',
    categoryId: 'science',
    color: '#6D28D9',
    pillClass: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/18 dark:text-indigo-300',
    keywords: ['地学基礎', '地学', 'プレート', '地震', '気象', '天体', '宇宙', '地層'],
  },
  {
    id: 'science_general',
    name: '理科',
    categoryId: 'science',
    color: '#A855F7',
    pillClass: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/18 dark:text-violet-300',
    keywords: ['理科', '実験', '観察', 'リードα', 'セミナー'],
  },

  // ── 地歴・公民 ──
  {
    id: 'japanese_history',
    name: '日本史',
    categoryId: 'social',
    color: '#D97706',
    pillClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
    keywords: ['日本史探究', '日本史', '江戸', '明治', '戦国', '室町', '鎌倉', '平安', '律令'],
  },
  {
    id: 'world_history',
    name: '世界史',
    categoryId: 'social',
    color: '#EA580C',
    pillClass: 'bg-orange-500/14 text-orange-800 dark:bg-orange-400/18 dark:text-orange-300',
    keywords: ['世界史探究', '世界史', '歴史総合', 'ヨーロッパ史', '中国史', 'イスラーム', 'ルネサンス', '産業革命'],
  },
  {
    id: 'geography',
    name: '地理',
    categoryId: 'social',
    color: '#F59E0B',
    pillClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
    keywords: ['地理探究', '地理総合', '地理', '気候', '地形', '農業', '工業', '統計地図', '地図'],
  },
  {
    id: 'civics',
    name: '公共・倫理・政経',
    categoryId: 'social',
    color: '#CA8A04',
    pillClass: 'bg-yellow-500/14 text-yellow-800 dark:bg-yellow-400/18 dark:text-yellow-300',
    keywords: ['公共', '倫理', '政治・経済', '政治経済', '政経', '現代社会', '公民', '憲法', '経済', '思想', '哲学'],
  },
  {
    id: 'social_general',
    name: '社会',
    categoryId: 'social',
    color: '#FBBF24',
    pillClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
    keywords: ['社会', '歴史', '一問一答'],
  },

  // ── 情報・資格 ──
  {
    id: 'info_1',
    name: '情報Ⅰ',
    categoryId: 'info',
    color: '#0284C7',
    pillClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300',
    keywords: ['情報Ⅰ', '情報1', '情報i', '情報', 'アルゴリズム', 'python', 'プログラミング', '二進数', '2進数', 'データ分析', 'ネットワーク'],
  },
  {
    id: 'certifications',
    name: '資格・検定',
    categoryId: 'info',
    color: '#0EA5E9',
    pillClass: 'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-400/18 dark:text-cyan-300',
    keywords: ['資格', '検定', '簿記', '漢検', '数検', 'itパスポート', '基本情報', 'toeic', 'toefl', '英検'],
  },

  // ── 数学 ──
  {
    id: 'math_3c',
    name: '数学Ⅲ・C',
    categoryId: 'math',
    color: '#1D4ED8',
    pillClass: 'bg-blue-600/14 text-blue-800 dark:bg-blue-400/20 dark:text-blue-200',
    keywords: ['数3c', '数ⅲc', '数3', '数ⅲ', '数c', '数学3', '数学ⅲ', '数学c', '極限', '複素数平面', '二次曲線', 'ベクトル'],
  },
  {
    id: 'math_2b',
    name: '数学Ⅱ・B',
    categoryId: 'math',
    color: '#3B82F6',
    pillClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/18 dark:text-blue-300',
    keywords: ['数2b', '数ⅱb', '数2', '数ⅱ', '数b', '数学2', '数学ⅱ', '数学b', '三角関数', '指数', '対数', '微分', '積分', '数列', '統計的な推測'],
  },
  {
    id: 'math_1a',
    name: '数学Ⅰ・A',
    categoryId: 'math',
    color: '#2563EB',
    pillClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300',
    keywords: ['数1a', '数ⅰa', '数1', '数ⅰ', '数a', '数学1', '数学ⅰ', '数学a', '二次関数', '三角比', '場合の数', '確率', '整数の性質', '図形の性質'],
  },
  {
    id: 'math_general',
    name: '数学',
    categoryId: 'math',
    color: '#60A5FA',
    pillClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/18 dark:text-blue-300',
    keywords: ['数学', '算数', '青チャート', '黄チャート', '白チャート', 'チャート', 'フォーカスゴールド', 'focus gold', '1対1', '計算', '方程式', '図形', '数研', 'ドリル'],
  },

  // ── 英語 ──
  {
    id: 'english_vocab',
    name: '英単語・熟語',
    categoryId: 'english',
    color: '#14B8A6',
    pillClass: 'bg-teal-500/12 text-teal-700 dark:bg-teal-400/18 dark:text-teal-300',
    keywords: ['英単語', '英熟語', 'ターゲット', 'シス単', 'シスタン', 'システム英単語', 'leap', '鉄壁', '速単', '単語帳', '単語', '熟語'],
  },
  {
    id: 'english_reading',
    name: '英語長文・読解',
    categoryId: 'english',
    color: '#059669',
    pillClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
    keywords: ['英語長文', '長文', '英語コミュニケーション', '英コミュ', '和訳', '速読', '精読', '英文解釈', 'ポレポレ', 'the rules'],
  },
  {
    id: 'english_grammar',
    name: '英文法・英作文',
    categoryId: 'english',
    color: '#10B981',
    pillClass: 'bg-green-500/12 text-green-700 dark:bg-green-400/18 dark:text-green-300',
    keywords: ['英文法', '論理・表現', '論表', '英作文', '自由英作文', 'ネクステ', 'next stage', 'vintage', 'ビンテージ', 'スクランブル', 'ポラリス', '文法'],
  },
  {
    id: 'english_listening',
    name: 'リスニング',
    categoryId: 'english',
    color: '#0D9488',
    pillClass: 'bg-teal-500/12 text-teal-700 dark:bg-teal-400/18 dark:text-teal-300',
    keywords: ['リスニング', 'シャドーイング', 'ディクテーション', 'スピーキング'],
  },
  {
    id: 'english_general',
    name: '英語',
    categoryId: 'english',
    color: '#34D399',
    pillClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
    keywords: ['英語', 'english'],
  },

  // ── 国語 ──
  {
    id: 'classical_japanese',
    name: '古文',
    categoryId: 'japanese',
    color: '#E11D48',
    pillClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
    keywords: ['古文', '古典', '古語', '助動詞', '敬語', '源氏物語', '枕草子', '徒然草'],
  },
  {
    id: 'kanbun',
    name: '漢文',
    categoryId: 'japanese',
    color: '#DC2626',
    pillClass: 'bg-red-500/12 text-red-700 dark:bg-red-400/18 dark:text-red-300',
    keywords: ['漢文', '句法', '返り点', '漢詩', '書き下し'],
  },
  {
    id: 'essay',
    name: '小論文',
    categoryId: 'japanese',
    color: '#F43F5E',
    pillClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
    keywords: ['小論文', '作文', '志望理由書', '要約'],
  },
  {
    id: 'modern_japanese',
    name: '現代文',
    categoryId: 'japanese',
    color: '#EF4444',
    pillClass: 'bg-red-500/12 text-red-700 dark:bg-red-400/18 dark:text-red-300',
    keywords: ['現代文', '評論文', '小説', '現代の国語', '言語文化', '漢字', '語彙', '読解'],
  },
  {
    id: 'japanese_general',
    name: '国語',
    categoryId: 'japanese',
    color: '#FB7185',
    pillClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
    keywords: ['国語', '読書', '音読', '文学', '本'],
  },

  // ── 課題・テスト ──
  {
    id: 'homework',
    name: '課題・宿題',
    categoryId: 'homework',
    color: '#EC4899',
    pillClass: 'bg-pink-500/12 text-pink-700 dark:bg-pink-400/18 dark:text-pink-300',
    keywords: ['宿題', 'ワーク', 'プリント', '予習', '復習', '課題', 'レポート', '定期テスト', '模試', '過去問', '共通テスト', '共テ'],
  },
] as const;

export const JUNIOR_HIGH_SUBJECT_RULES: readonly SubjectRule[] = [
  {
    id: 'jh_math',
    name: '数学',
    categoryId: 'math',
    color: '#3B82F6',
    pillClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/18 dark:text-blue-300',
    keywords: ['数学', '算数', '計算', '図形', '方程式', '関数', '確率', '証明', 'ドリル', '数研'],
  },
  {
    id: 'jh_english',
    name: '英語',
    categoryId: 'english',
    color: '#10B981',
    pillClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
    keywords: ['英語', '英単語', '単語', '熟語', '文法', '長文', 'リスニング', 'english'],
  },
  {
    id: 'jh_science',
    name: '理科',
    categoryId: 'science',
    color: '#8B5CF6',
    pillClass: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/18 dark:text-violet-300',
    keywords: ['理科', '物理', '化学', '生物', '地学', '実験', '観察', '電流', '化学式', '光と音', '光合成'],
  },
  {
    id: 'jh_social',
    name: '社会',
    categoryId: 'social',
    color: '#F59E0B',
    pillClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
    keywords: ['社会', '歴史', '地理', '公民', '日本史', '世界史', '地図', '年号', '一問一答'],
  },
  {
    id: 'jh_japanese',
    name: '国語',
    categoryId: 'japanese',
    color: '#EF4444',
    pillClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
    keywords: ['国語', '現代文', '古文', '漢文', '漢字', '読書', '作文', '音読', '読解', '本'],
  },
  {
    id: 'jh_practical',
    name: '実技4教科',
    categoryId: 'other',
    color: '#06B6D4',
    pillClass: 'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-400/18 dark:text-cyan-300',
    keywords: ['音楽', '美術', '保健', '体育', '技術', '家庭科', '実技', '副教科', 'リコーダー'],
  },
  {
    id: 'jh_cert',
    name: '資格・検定',
    categoryId: 'info',
    color: '#0EA5E9',
    pillClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300',
    keywords: ['英検', '漢検', '数検', '資格', '検定'],
  },
  {
    id: 'jh_homework',
    name: '課題・宿題',
    categoryId: 'homework',
    color: '#EC4899',
    pillClass: 'bg-pink-500/12 text-pink-700 dark:bg-pink-400/18 dark:text-pink-300',
    keywords: ['宿題', 'ワーク', 'プリント', '予習', '復習', '課題', '定期テスト', 'テスト勉強', '模試'],
  },
] as const;

export const DEFAULT_PINNED_SUBJECTS_BY_LEVEL: Record<SchoolLevel, readonly string[]> = {
  junior_high: ['数学', '英語', '国語', '理科', '社会', '実技4教科', '課題・宿題'],
  high_school: ['数学Ⅰ・A', '数学Ⅱ・B', '英語長文・読解', '英単語・熟語', '現代文', '物理', '化学', '日本史'],
};

export function getSubjectRulesForLevel(schoolLevel: SchoolLevel = 'high_school'): readonly SubjectRule[] {
  return schoolLevel === 'junior_high' ? JUNIOR_HIGH_SUBJECT_RULES : SUBJECT_RULES;
}

export const DEFAULT_PINNED_SUBJECTS: readonly string[] = DEFAULT_PINNED_SUBJECTS_BY_LEVEL.high_school;

export const OTHER_SUBJECT: ClassifiedSubject = {
  id: 'other',
  name: 'その他',
  categoryId: 'other',
  categoryName: 'その他',
  color: '#9CA3AF',
  pillClass: 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/14 dark:text-slate-300',
  isOther: true,
};

export function normalizeSubjectName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 24);
}

function stableHashIndex(text: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % mod;
}

/**
 * 勉強内容テキストから教科・科目を自動分類する（中学/高校切替対応）
 */
export function classifySubject(
  content: string,
  schoolLevel: SchoolLevel = 'high_school'
): ClassifiedSubject {
  const text = (content || '').toLowerCase();
  const rules = getSubjectRulesForLevel(schoolLevel);
  for (const rule of rules) {
    if (rule.keywords.some((kw) => text.includes(kw.toLowerCase()))) {
      return {
        id: rule.id,
        name: rule.name,
        categoryId: rule.categoryId,
        categoryName: getCategoryById(rule.categoryId).name,
        color: rule.color,
        pillClass: rule.pillClass,
        isOther: false,
      };
    }
  }
  return OTHER_SUBJECT;
}

/**
 * 明示設定された科目（またはカスタム科目）を優先し、未設定の場合はテキストから自動分類する
 */
export function resolveSessionSubject(
  session: { subject?: string; content: string },
  customSubjects?: readonly CustomSubject[],
  schoolLevel: SchoolLevel = 'high_school'
): ClassifiedSubject {
  const explicit = typeof session.subject === 'string' ? normalizeSubjectName(session.subject) : '';
  if (explicit) {
    const lower = explicit.toLowerCase();

    const matchedCustom = customSubjects?.find((c) => c.name.toLowerCase() === lower);
    if (matchedCustom) {
      const cat = getCategoryById(matchedCustom.categoryId);
      return {
        id: matchedCustom.id,
        name: matchedCustom.name,
        categoryId: matchedCustom.categoryId,
        categoryName: cat.name,
        color: matchedCustom.color || cat.color,
        pillClass: cat.pillClass,
        isOther: false,
        isCustom: true,
        isExplicit: true,
      };
    }

    const levelRules = getSubjectRulesForLevel(schoolLevel);
    const allRules = [...levelRules, ...SUBJECT_RULES, ...JUNIOR_HIGH_SUBJECT_RULES];
    const matchedRule = allRules.find(
      (r) => r.name.toLowerCase() === lower || r.id.toLowerCase() === lower
    );
    if (matchedRule) {
      return {
        id: matchedRule.id,
        name: matchedRule.name,
        categoryId: matchedRule.categoryId,
        categoryName: getCategoryById(matchedRule.categoryId).name,
        color: matchedRule.color,
        pillClass: matchedRule.pillClass,
        isOther: false,
        isExplicit: true,
      };
    }

    const matchedCategory = SUBJECT_CATEGORIES.find((c) => c.name.toLowerCase() === lower);
    if (matchedCategory && matchedCategory.id !== 'other') {
      return {
        id: matchedCategory.id,
        name: matchedCategory.name,
        categoryId: matchedCategory.id,
        categoryName: matchedCategory.name,
        color: matchedCategory.color,
        pillClass: matchedCategory.pillClass,
        isOther: false,
        isExplicit: true,
      };
    }

    const color =
      CUSTOM_SUBJECT_COLOR_OPTIONS[stableHashIndex(explicit, CUSTOM_SUBJECT_COLOR_OPTIONS.length)];
    return {
      id: `custom:${explicit}`,
      name: explicit,
      categoryId: 'other',
      categoryName: 'カスタム',
      color,
      pillClass: OTHER_SUBJECT.pillClass,
      isOther: false,
      isCustom: true,
      isExplicit: true,
    };
  }

  return classifySubject(session.content, schoolLevel);
}
