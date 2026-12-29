'use client';

import { m } from 'motion/react';
import { Coffee, Flag } from 'lucide-react';
import StudentAvatar from '../StudentAvatar';
import { formatTimerClock } from '../../hooks/useLiveTimer';
import { formatDuration } from '../../lib/format-duration';
import {
  computeBookStackCount,
  selectDisplayRoomMembers,
  TIME_PRESETS,
  type StudyRoomMember,
  type StudyRoomTimeMode,
} from './types';
import { getStudySpotLabel } from '../../lib/study-desk';

interface StudyRoom2DProps {
  members: StudyRoomMember[];
  timeMode: StudyRoomTimeMode;
  enterTrigger: number;
  focusedStudentId: string | null;
  onSelectStudent: (studentId: string | null) => void;
}

/**
 * 3D OFF 時や WebGL 非対応端末向けのフルサイズ2D自習室ビュー。
 * 6段階の実時刻プリセットと完全に連動し、全時間帯で高いコントラストを維持する。
 */
export default function StudyRoom2D({
  members,
  timeMode,
  enterTrigger,
  focusedStudentId,
  onSelectStudent,
}: StudyRoom2DProps) {
  const preset = TIME_PRESETS[timeMode];
  const isDark = preset.isDarkSurface;
  const displayMembers = selectDisplayRoomMembers(members);
  const pausedMembers = displayMembers.filter((m) => m.status === 'paused');

  const gridCols =
    displayMembers.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-2';

  return (
    <div
      className="h-full w-full overflow-y-auto pt-16 pb-32 px-4 sm:px-8 transition-colors duration-700"
      style={{
        background: preset.cssStageBg,
        backgroundImage: `linear-gradient(to right, ${preset.cssGridLine} 1px, transparent 1px), linear-gradient(to bottom, ${preset.cssGridLine} 1px, transparent 1px), ${preset.cssStageBg}`,
        backgroundSize: '32px 32px, 32px 32px, 100% 100%',
      }}
    >
      <div className="mx-auto max-w-5xl grid grid-cols-1 lg:grid-cols-[1fr_264px] gap-4 sm:gap-5 items-stretch min-h-full content-center">
        {/* 大きな共有テーブル */}
        <section
          aria-label="共有テーブル"
          className={`rounded-3xl border p-4 sm:p-6 shadow-md transition-colors ${
            isDark
              ? 'bg-[#253349]/92 border-white/18 text-slate-50'
              : 'bg-white/95 border-slate-300/90 text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <span
                className="size-2 rounded-full shrink-0"
                style={{ backgroundColor: preset.cssAccentDot }}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-extrabold tracking-tight">
                共有テーブル
              </span>
            </div>
            <span
              className={`text-[11px] font-semibold font-numbers ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              15分ごとに本・プリントが1冊増えます
            </span>
          </div>

          <div className={`grid ${gridCols} gap-3`}>
            {displayMembers.map((member) => {
              const isRunning = member.status === 'running';
              const isPaused = member.status === 'paused';
              const isFocused = focusedStudentId === member.studentId;
              const bookCount = computeBookStackCount(member.studyMinutes);
              const visibleBars = Math.min(12, bookCount);

              return (
                <m.button
                  type="button"
                  key={`${member.studentId}-${member.isMe ? enterTrigger : 0}`}
                  initial={member.isMe && enterTrigger > 0 ? { opacity: 0.75, scale: 0.96, y: 6 } : false}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => onSelectStudent(isFocused ? null : member.studentId)}
                  className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer shadow-sm ${
                    isFocused ? 'ring-2 ring-blue-500/70' : ''
                  } ${
                    isDark
                      ? isRunning
                        ? 'bg-[#2E3F5A] border-amber-400/55 text-slate-50'
                        : 'bg-[#1F2C40] border-white/14 text-slate-100 hover:border-white/28'
                      : isRunning
                        ? member.isMe
                          ? 'bg-white border-blue-500/60 text-slate-900'
                          : 'bg-white border-emerald-500/60 text-slate-900'
                        : 'bg-slate-50 border-slate-300/80 text-slate-800 hover:border-slate-400'
                  }`}
                >
                  {/* 上端ライン＋デスクライト */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span
                      className={`h-1 flex-1 rounded-full ${
                        isRunning
                          ? member.isMe
                            ? 'bg-blue-500/65'
                            : 'bg-emerald-500/65'
                          : isDark
                            ? 'bg-slate-600'
                            : 'bg-slate-300'
                      }`}
                    />
                    <span
                      className={`size-2.5 rounded-full shrink-0 ${
                        isRunning
                          ? 'bg-amber-400'
                          : isDark
                            ? 'bg-slate-600'
                            : 'bg-slate-300'
                      }`}
                      style={
                        isRunning
                          ? { boxShadow: '0 0 9px rgba(251,191,36,0.65)' }
                          : undefined
                      }
                    />
                  </div>

                  {/* アバター＋名前＋状態 */}
                  <div className={`flex items-center gap-2.5 ${isRunning ? '' : 'opacity-82'}`}>
                    <StudentAvatar
                      avatarUrl={member.avatarUrl}
                      icon={member.icon}
                      color={member.isMe ? '#0057FF' : member.color}
                      name={member.displayName}
                      size="sm"
                      shape="circle"
                      className={`!ring-2 ${
                        isRunning
                          ? member.isMe
                            ? '!ring-blue-500'
                            : '!ring-emerald-500'
                          : isPaused
                            ? '!ring-amber-400'
                            : isDark
                              ? '!ring-slate-500'
                              : '!ring-slate-300'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-bold truncate">
                          {member.displayName}
                        </span>
                        {member.isMe && (
                          <span
                            className={`text-[10px] font-bold px-1.5 rounded shrink-0 ${
                              isDark
                                ? 'bg-blue-500/30 text-blue-200'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            あなた
                          </span>
                        )}
                        {member.deskConfig && member.deskConfig.level > 1 && (
                          <span
                            className={`text-[9px] font-extrabold font-numbers px-1 rounded shrink-0 ${
                              isDark
                                ? 'bg-amber-500/25 text-amber-200'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            Lv.{member.deskConfig.level}
                          </span>
                        )}
                      </div>
                      <p
                        className={`m-0 mt-0.5 text-[11px] font-semibold font-numbers tabular-nums truncate ${
                          isRunning
                            ? isDark
                              ? member.isMe
                                ? 'text-blue-300'
                                : 'text-emerald-300'
                              : member.isMe
                                ? 'text-blue-700'
                                : 'text-emerald-700'
                            : isPaused
                              ? isDark
                                ? 'text-amber-300'
                                : 'text-amber-700'
                              : isDark
                                ? 'text-slate-300'
                                : 'text-slate-500'
                        }`}
                      >
                        {isRunning
                          ? `${formatTimerClock(member.liveElapsedSec)} · ${getStudySpotLabel(member.studySpot)}`
                          : isPaused
                            ? `${getStudySpotLabel(member.studySpot)}で休憩中`
                            : '空席'}
                      </p>
                    </div>
                  </div>

                  {/* 本・プリントの積み上げミニ表現 */}
                  <div
                    className={`mt-3 pt-2.5 border-t flex items-end justify-between gap-2 ${
                      isDark ? 'border-white/12' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-end gap-[3px] h-6" aria-label={`本・プリント ${bookCount}冊相当`}>
                      {bookCount === 0 ? (
                        <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          まだ0冊
                        </span>
                      ) : (
                        Array.from({ length: visibleBars }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-1.5 rounded-[2px] ${
                              i % 3 === 1
                                ? isDark
                                  ? 'bg-slate-200/85'
                                  : 'bg-white border border-slate-300'
                                : member.isMe
                                  ? isDark
                                    ? 'bg-blue-400'
                                    : 'bg-blue-600'
                                  : isDark
                                    ? 'bg-emerald-400'
                                    : 'bg-emerald-600'
                            }`}
                            style={{ height: `${8 + ((i * 5) % 14)}px` }}
                          />
                        ))
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-bold font-numbers tabular-nums shrink-0">
                      {member.goalReached && (
                        <Flag size={10} className="text-amber-500" aria-label="目標達成" />
                      )}
                      <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                        {formatDuration(member.studyMinutes)}
                      </span>
                    </div>
                  </div>

                  {/* 1行付箋メモ */}
                  {(isRunning || isPaused) && member.studyNote && (
                    <p
                      className={`m-0 mt-2 px-2 py-0.5 rounded-md text-[10px] font-semibold truncate border ${
                        isDark
                          ? 'bg-[#1D283A] border-amber-400/40 text-amber-100'
                          : 'bg-amber-50 border-amber-300 text-slate-900'
                      }`}
                    >
                      {member.studyNote}
                    </p>
                  )}
                </m.button>
              );
            })}
          </div>
        </section>

        {/* 休憩スペース */}
        <aside
          aria-label="休憩スペース"
          className={`rounded-3xl border p-4 sm:p-5 shadow-md flex flex-col justify-between transition-colors ${
            isDark
              ? 'bg-[#253349]/92 border-white/18 text-slate-50'
              : 'bg-white/92 border-slate-300/90 text-slate-900'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Coffee
                size={14}
                className={isDark ? 'text-amber-300' : 'text-amber-600'}
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-extrabold tracking-tight">
                休憩スペース
              </span>
            </div>

            {pausedMembers.length === 0 ? (
              <p
                className={`m-0 text-xs leading-relaxed ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                いま休憩中のメンバーはいません。少し休むときはソファへ移動します。
              </p>
            ) : (
              <div className="space-y-2">
                {pausedMembers.map((member) => (
                  <button
                    key={member.studentId}
                    type="button"
                    onClick={() =>
                      onSelectStudent(focusedStudentId === member.studentId ? null : member.studentId)
                    }
                    className={`w-full text-left flex items-center gap-2.5 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#1D283A] border-amber-400/40 text-slate-50 hover:border-amber-300'
                        : 'bg-amber-50/70 border-amber-300 text-slate-900 hover:border-amber-400'
                    }`}
                  >
                    <StudentAvatar
                      avatarUrl={member.avatarUrl}
                      icon={member.icon}
                      color={member.isMe ? '#0057FF' : member.color}
                      name={member.displayName}
                      size="xs"
                      shape="circle"
                      className="!ring-2 !ring-amber-400"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-bold truncate">{member.displayName}</p>
                      <p
                        className={`m-0 text-[10px] font-semibold font-numbers ${
                          isDark ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        休憩中 · {formatTimerClock(member.liveElapsedSec)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
