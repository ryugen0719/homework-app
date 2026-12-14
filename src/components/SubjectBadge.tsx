'use client';

import {
  resolveSessionSubject,
  type CustomSubject,
  type SchoolLevel,
} from '../lib/subject-classifier';

interface SubjectBadgeProps {
  content: string;
  subject?: string;
  customSubjects?: readonly CustomSubject[];
  schoolLevel?: SchoolLevel;
  className?: string;
}

/**
 * 記録内容または明示指定の科目から教科・科目バッジを表示する
 */
export default function SubjectBadge({
  content,
  subject,
  customSubjects,
  schoolLevel = 'high_school',
  className = '',
}: SubjectBadgeProps) {
  const resolved = resolveSessionSubject({ subject, content }, customSubjects, schoolLevel);

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold tracking-tight leading-snug shrink-0 whitespace-nowrap ${resolved.pillClass} ${className}`}
      title={`${resolved.categoryName} / ${resolved.name}`}
    >
      <span
        className="size-1.5 rounded-full shrink-0"
        style={{ backgroundColor: resolved.color }}
        aria-hidden="true"
      />
      <span>{resolved.name}</span>
    </span>
  );
}
