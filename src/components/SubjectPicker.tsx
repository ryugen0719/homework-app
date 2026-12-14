'use client';

import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import {
  classifySubject,
  CUSTOM_SUBJECT_COLOR_OPTIONS,
  DEFAULT_PINNED_SUBJECTS_BY_LEVEL,
  getSubjectRulesForLevel,
  normalizeSubjectName,
  resolveSessionSubject,
  SUBJECT_CATEGORIES,
  type CustomSubject,
  type SchoolLevel,
  type SubjectCategoryId,
} from '../lib/subject-classifier';

interface SubjectPickerProps {
  value: string;
  contentPreview: string;
  schoolLevel?: SchoolLevel;
  customSubjects?: readonly CustomSubject[];
  pinnedSubjects?: readonly string[];
  recentSubjects?: readonly string[];
  disabled?: boolean;
  onChange: (nextSubject: string) => void;
  onChangeSchoolLevel?: (nextLevel: SchoolLevel) => void;
  onTogglePin?: (subjectName: string) => void;
  onAddCustomSubject?: (subject: CustomSubject) => Promise<boolean> | boolean | void;
  onDeleteCustomSubject?: (subjectId: string) => Promise<boolean> | boolean | void;
}

type CatalogFilter = 'all' | 'custom' | SubjectCategoryId;

export default function SubjectPicker({
  value,
  contentPreview,
  schoolLevel = 'high_school',
  customSubjects = [],
  pinnedSubjects = [],
  recentSubjects = [],
  disabled = false,
  onChange,
  onChangeSchoolLevel,
  onTogglePin,
  onAddCustomSubject,
  onDeleteCustomSubject,
}: SubjectPickerProps) {
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryTab, setCategoryTab] = useState<CatalogFilter>('all');
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<SubjectCategoryId>('other');
  const [customColor, setCustomColor] = useState<string>(CUSTOM_SUBJECT_COLOR_OPTIONS[5]);
  const [customError, setCustomError] = useState('');

  const levelRules = useMemo(() => getSubjectRulesForLevel(schoolLevel), [schoolLevel]);
  const autoPreview = useMemo(
    () => classifySubject(contentPreview, schoolLevel),
    [contentPreview, schoolLevel]
  );
  const selectedInfo = useMemo(
    () =>
      value
        ? resolveSessionSubject({ subject: value, content: contentPreview }, customSubjects, schoolLevel)
        : null,
    [value, contentPreview, customSubjects, schoolLevel]
  );

  const pinnedSet = useMemo(
    () => new Set(pinnedSubjects.map((s) => s.toLowerCase())),
    [pinnedSubjects]
  );

  // クイック選択用（ピン留め ＞ 直近使用 ＞ 学校区分ごとの既定科目、最大8件）
  const quickSubjects = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const levelNames = new Set(levelRules.map((r) => r.name.toLowerCase()));
    const customNames = new Set(customSubjects.map((c) => c.name.toLowerCase()));
    const pushName = (raw: string, requireLevelMatch = false) => {
      const normalized = normalizeSubjectName(raw);
      if (!normalized) return;
      const key = normalized.toLowerCase();
      if (requireLevelMatch && !levelNames.has(key) && !customNames.has(key)) return;
      if (seen.has(key)) return;
      seen.add(key);
      names.push(normalized);
    };

    if (value) pushName(value);
    pinnedSubjects.forEach((n) => pushName(n, true));
    recentSubjects.forEach((n) => pushName(n, true));
    customSubjects.forEach((c) => pushName(c.name));
    DEFAULT_PINNED_SUBJECTS_BY_LEVEL[schoolLevel].forEach((n) => pushName(n));

    return names.slice(0, 8).map((name) =>
      resolveSessionSubject({ subject: name, content: '' }, customSubjects, schoolLevel)
    );
  }, [value, pinnedSubjects, recentSubjects, customSubjects, levelRules, schoolLevel]);

  // 展開パネル内の全候補リスト
  const catalogItems = useMemo(() => {
    const all: Array<{
      key: string;
      name: string;
      categoryId: SubjectCategoryId;
      color: string;
      isCustom: boolean;
      customId?: string;
    }> = [];

    for (const c of customSubjects) {
      all.push({
        key: `custom:${c.id}`,
        name: c.name,
        categoryId: c.categoryId,
        color: c.color,
        isCustom: true,
        customId: c.id,
      });
    }
    for (const r of levelRules) {
      all.push({
        key: r.id,
        name: r.name,
        categoryId: r.categoryId,
        color: r.color,
        isCustom: false,
      });
    }

    const q = searchQuery.trim().toLowerCase();
    return all.filter((item) => {
      if (schoolLevel === 'high_school') {
        if (categoryTab === 'custom' && !item.isCustom) return false;
        if (categoryTab !== 'all' && categoryTab !== 'custom' && item.categoryId !== categoryTab) {
          return false;
        }
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [customSubjects, levelRules, schoolLevel, categoryTab, searchQuery]);

  const handleCreateCustom = async () => {
    const normalized = normalizeSubjectName(customName);
    if (!normalized) {
      setCustomError('科目名を入力してください');
      return;
    }
    const duplicate =
      levelRules.some((r) => r.name.toLowerCase() === normalized.toLowerCase()) ||
      customSubjects.some((c) => c.name.toLowerCase() === normalized.toLowerCase());
    if (duplicate) {
      setCustomError('同じ名前の科目がすでにあります');
      return;
    }

    const newSubject: CustomSubject = {
      id: `csub_${Date.now().toString(36)}`,
      name: normalized,
      categoryId: customCategory,
      color: customColor,
    };

    const ok = await onAddCustomSubject?.(newSubject);
    if (ok === false) {
      setCustomError('カスタム科目を追加できませんでした');
      return;
    }

    onChange(newSubject.name);
    setCustomName('');
    setCustomError('');
    setAddingCustom(false);
  };

  return (
    <div className="space-y-2">
      {/* ラベル＆現在の選択状態 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
          <BookOpen size={14} className="text-primary" />
          <span>科目</span>
        </span>

        <div className="flex items-center gap-1.5">
          {selectedInfo ? (
            <>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${selectedInfo.pillClass}`}
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: selectedInfo.color }}
                />
                <span>{selectedInfo.name}</span>
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-muted hover:text-ink hover:bg-card-subtle cursor-pointer"
                  title="科目選択を解除して自動判定に戻す"
                >
                  <X size={11} />
                  <span>自動</span>
                </button>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted">
              <span>自動判定:</span>
              <span className="font-bold text-ink inline-flex items-center gap-1">
                <span
                  className="size-1.5 rounded-full inline-block"
                  style={{ backgroundColor: autoPreview.color }}
                />
                {autoPreview.name}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* クイック選択チップ（ピン留め・よく使う高校科目） */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quickSubjects.map((sub) => {
          const active = value.toLowerCase() === sub.name.toLowerCase();
          return (
            <button
              key={sub.id + sub.name}
              type="button"
              disabled={disabled}
              onClick={() => onChange(active ? '' : sub.name)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                active
                  ? 'bg-primary text-white shadow-subtle'
                  : 'bg-card-subtle/80 hover:bg-card-subtle text-ink border border-line/60'
              }`}
            >
              <span
                className="size-1.5 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#ffffff' : sub.color }}
              />
              <span>{sub.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          disabled={disabled}
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold text-primary hover:bg-primary-soft transition-colors cursor-pointer disabled:opacity-50"
        >
          <span>{expanded ? '閉じる' : 'すべての科目・追加'}</span>
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* 全科目・検索・カスタム科目展開パネル */}
      {expanded && (
        <div
          data-vaul-no-drag=""
          className="rounded-2xl border border-line bg-card-subtle/50 p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onChangeSchoolLevel && (
              <div className="inline-flex p-0.5 rounded-lg bg-card border border-line/70 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onChangeSchoolLevel('junior_high')}
                  className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                    schoolLevel === 'junior_high' ? 'bg-primary text-white shadow-subtle' : 'text-muted hover:text-ink'
                  }`}
                >
                  中学（{getSubjectRulesForLevel('junior_high').length}科目）
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSchoolLevel('high_school')}
                  className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                    schoolLevel === 'high_school' ? 'bg-primary-fill text-white shadow-subtle' : 'text-muted hover:text-ink'
                  }`}
                >
                  高校（{getSubjectRulesForLevel('high_school').length}科目）
                </button>
              </div>
            )}
            <span className="text-[11px] text-muted">
              {schoolLevel === 'junior_high' ? '中学の主要科目表示中' : '高校の細分化科目表示中'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="科目を検索（例：数ⅡB、物理、世界史）"
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border border-line bg-card text-ink focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                  aria-label="検索をクリア"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {onAddCustomSubject && (
              <button
                type="button"
                onClick={() => {
                  setAddingCustom((v) => !v);
                  setCustomError('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/18 text-primary text-[11px] font-bold shrink-0 cursor-pointer"
              >
                <Plus size={12} />
                <span>追加</span>
              </button>
            )}
          </div>

          {/* カスタム科目追加フォーム */}
          {addingCustom && (
            <div className="rounded-xl border border-primary/25 bg-card p-2.5 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={customName}
                  onChange={(e) => {
                    setCustomName(e.target.value);
                    if (customError) setCustomError('');
                  }}
                  placeholder="科目名（例：看護医療、数A特講）"
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-line bg-card-subtle/40 text-ink focus:outline-none focus:border-primary"
                />
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value as SubjectCategoryId)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-line bg-card-subtle/40 text-ink focus:outline-none focus:border-primary"
                  aria-label="教科カテゴリ"
                >
                  {SUBJECT_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      教科: {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CUSTOM_SUBJECT_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCustomColor(c)}
                      style={{ backgroundColor: c }}
                      className={`size-5 rounded-full transition-transform cursor-pointer ${
                        customColor === c ? 'ring-2 ring-primary ring-offset-1 scale-110' : 'opacity-75 hover:opacity-100'
                      }`}
                      aria-label={`色 ${c}`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAddingCustom(false)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
                  >
                    やめる
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateCustom()}
                    className="px-3 py-1 rounded-lg bg-primary text-white text-[11px] font-bold hover:bg-primary-hover cursor-pointer"
                  >
                    科目を保存
                  </button>
                </div>
              </div>
              {customError && <p className="m-0 text-[11px] text-danger font-semibold">{customError}</p>}
            </div>
          )}

          {/* 教科カテゴリタブ（高校モード時のみ表示） */}
          {schoolLevel === 'high_school' && (
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryTab('all')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                categoryTab === 'all' ? 'bg-card text-ink shadow-subtle' : 'text-muted hover:text-ink'
              }`}
            >
              すべて
            </button>
            {SUBJECT_CATEGORIES.filter((c) => c.id !== 'other').map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryTab(cat.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  categoryTab === cat.id ? 'bg-card text-ink shadow-subtle' : 'text-muted hover:text-ink'
                }`}
              >
                {cat.name}
              </button>
            ))}
            {customSubjects.length > 0 && (
              <button
                type="button"
                onClick={() => setCategoryTab('custom')}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  categoryTab === 'custom' ? 'bg-card text-ink shadow-subtle' : 'text-muted hover:text-ink'
                }`}
              >
                カスタム ({customSubjects.length})
              </button>
            )}
            </div>
          )}

          {/* 科目一覧グリッド */}
          <div className="max-h-44 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
            {catalogItems.length === 0 ? (
              <p className="m-0 py-3 w-full text-center text-xs text-muted">
                一致する科目がありません。「＋追加」から登録できます。
              </p>
            ) : (
              catalogItems.map((item) => {
                const active = value.toLowerCase() === item.name.toLowerCase();
                const isPinned = pinnedSet.has(item.name.toLowerCase());
                return (
                  <div
                    key={item.key}
                    className={`inline-flex items-center rounded-xl border text-[11px] font-bold transition-all ${
                      active
                        ? 'border-primary-fill bg-primary-fill text-white shadow-subtle'
                        : 'border-line/70 bg-card text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChange(active ? '' : item.name)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer"
                    >
                      <span
                        className="size-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: active ? '#ffffff' : item.color }}
                      />
                      <span>{item.name}</span>
                    </button>
                    {onTogglePin && (
                      <button
                        type="button"
                        onClick={() => onTogglePin(item.name)}
                        className={`grid size-7 place-items-center rounded-lg cursor-pointer transition-colors active:scale-95 ${
                          active
                            ? 'text-white/85 hover:text-white'
                            : isPinned
                              ? 'text-primary'
                              : 'text-muted hover:text-ink hover:bg-card-subtle'
                        }`}
                        title={isPinned ? 'よく使う科目から外す' : 'よく使う科目にピン留め'}
                        aria-label={`${item.name}をピン留め`}
                      >
                        <Pin size={12} className={isPinned ? 'fill-current' : ''} />
                      </button>
                    )}
                    {item.isCustom && item.customId && onDeleteCustomSubject && (
                      <button
                        type="button"
                        onClick={() => {
                          if (active) onChange('');
                          void onDeleteCustomSubject(item.customId!);
                        }}
                        className={`grid size-7 place-items-center rounded-lg cursor-pointer transition-colors active:scale-95 ${
                          active ? 'text-white/85 hover:text-white' : 'text-muted hover:text-danger hover:bg-error-soft'
                        }`}
                        title="カスタム科目を削除"
                        aria-label={`${item.name}を削除`}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
