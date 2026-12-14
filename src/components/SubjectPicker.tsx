'use client';

import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import {
  classifySubject,
  CUSTOM_SUBJECT_COLOR_OPTIONS,
  DEFAULT_PINNED_SUBJECTS,
  normalizeSubjectName,
  resolveSessionSubject,
  SUBJECT_CATEGORIES,
  SUBJECT_RULES,
  type CustomSubject,
  type SubjectCategoryId,
} from '../lib/subject-classifier';

interface SubjectPickerProps {
  value: string;
  contentPreview: string;
  customSubjects?: readonly CustomSubject[];
  pinnedSubjects?: readonly string[];
  recentSubjects?: readonly string[];
  disabled?: boolean;
  onChange: (nextSubject: string) => void;
  onTogglePin?: (subjectName: string) => void;
  onAddCustomSubject?: (subject: CustomSubject) => Promise<boolean> | boolean | void;
  onDeleteCustomSubject?: (subjectId: string) => Promise<boolean> | boolean | void;
}

type CatalogFilter = 'all' | 'custom' | SubjectCategoryId;

export default function SubjectPicker({
  value,
  contentPreview,
  customSubjects = [],
  pinnedSubjects = [],
  recentSubjects = [],
  disabled = false,
  onChange,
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

  const autoPreview = useMemo(() => classifySubject(contentPreview), [contentPreview]);
  const selectedInfo = useMemo(
    () => (value ? resolveSessionSubject({ subject: value, content: contentPreview }, customSubjects) : null),
    [value, contentPreview, customSubjects]
  );

  const pinnedSet = useMemo(
    () => new Set(pinnedSubjects.map((s) => s.toLowerCase())),
    [pinnedSubjects]
  );

  // クイック選択用（ピン留め ＞ 直近使用 ＞ 既定の高校主要科目、最大8件）
  const quickSubjects = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const pushName = (raw: string) => {
      const normalized = normalizeSubjectName(raw);
      if (!normalized) return;
      const key = normalized.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.push(normalized);
    };

    if (value) pushName(value);
    pinnedSubjects.forEach(pushName);
    recentSubjects.forEach(pushName);
    customSubjects.forEach((c) => pushName(c.name));
    DEFAULT_PINNED_SUBJECTS.forEach(pushName);

    return names.slice(0, 8).map((name) =>
      resolveSessionSubject({ subject: name, content: '' }, customSubjects)
    );
  }, [value, pinnedSubjects, recentSubjects, customSubjects]);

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
    for (const r of SUBJECT_RULES) {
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
      if (categoryTab === 'custom' && !item.isCustom) return false;
      if (categoryTab !== 'all' && categoryTab !== 'custom' && item.categoryId !== categoryTab) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [customSubjects, categoryTab, searchQuery]);

  const handleCreateCustom = async () => {
    const normalized = normalizeSubjectName(customName);
    if (!normalized) {
      setCustomError('科目名を入力してください');
      return;
    }
    const duplicate =
      SUBJECT_RULES.some((r) => r.name.toLowerCase() === normalized.toLowerCase()) ||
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

          {/* 教科カテゴリタブ */}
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
                        ? 'border-primary bg-primary text-white shadow-subtle'
                        : 'border-line/70 bg-card text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChange(active ? '' : item.name)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 cursor-pointer"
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
                        className={`p-1 pr-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'text-white/80 hover:text-white'
                            : isPinned
                              ? 'text-primary'
                              : 'text-muted/60 hover:text-ink'
                        }`}
                        title={isPinned ? 'よく使う科目から外す' : 'よく使う科目にピン留め'}
                        aria-label={`${item.name}をピン留め`}
                      >
                        <Pin size={11} className={isPinned ? 'fill-current' : ''} />
                      </button>
                    )}
                    {item.isCustom && item.customId && onDeleteCustomSubject && (
                      <button
                        type="button"
                        onClick={() => {
                          if (active) onChange('');
                          void onDeleteCustomSubject(item.customId!);
                        }}
                        className={`p-1 pr-1.5 cursor-pointer ${
                          active ? 'text-white/80 hover:text-white' : 'text-muted/60 hover:text-danger'
                        }`}
                        title="カスタム科目を削除"
                        aria-label={`${item.name}を削除`}
                      >
                        <Trash2 size={11} />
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
