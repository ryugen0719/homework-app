'use client';

import { useEffect, useMemo, useState } from 'react';
import { Maximize2, Sparkles, Trophy, X } from 'lucide-react';
import StudyRoomSection from './StudyRoomSection';
import type { LibraryRaceBoardData } from './textures';
import type { StudyRoomEvent, StudyRoomMember, StudyRoomTimeMode } from './types';
import type { LiveTimerState } from '../../hooks/useLiveTimer';
import { formatDuration } from '../../lib/format-duration';
import { useModalBackgroundLock } from '../../hooks/useModalBackgroundLock';

const DEMO_TIME_OPTIONS: ReadonlyArray<{ mode: StudyRoomTimeMode; label: string }> = [
  { mode: 'morning', label: '朝' },
  { mode: 'day', label: '昼' },
  { mode: 'sunset', label: '夕方' },
  { mode: 'evening', label: '夜' },
  { mode: 'night', label: '深夜' },
];

const DEMO_WEEKLY_GOAL_MIN = 180;

const BASE_DEMO_MEMBERS: ReadonlyArray<StudyRoomMember> = [
  {
    studentId: 'demo-aoi',
    displayName: 'あおい',
    color: '#536C80',
    icon: '📘',
    isMe: true,
    status: 'running',
    liveElapsedSec: 2520,
    studyNote: '数学Ⅰ · 二次関数',
    studyMinutes: 215,
    studyPoints: 235,
    rank: 1,
    isTied: false,
    hasScore: true,
    goalReached: true,
    avatarConfig: {
      hairStyle: 1,
      hairColor: '#3E3028',
      outfitStyle: 1,
      outfitColor: '#2563EB',
      skinTone: 'light',
      glasses: false,
    },
  },
  {
    studentId: 'demo-haru',
    displayName: 'はる',
    color: '#829E91',
    icon: '🌿',
    isMe: false,
    status: 'running',
    liveElapsedSec: 1980,
    studyNote: '英単語 · Unit 4',
    studyMinutes: 185,
    studyPoints: 195,
    rank: 2,
    isTied: false,
    hasScore: true,
    goalReached: true,
    avatarConfig: {
      hairStyle: 0,
      hairColor: '#2A303C',
      outfitStyle: 0,
      outfitColor: '#059669',
      skinTone: 'medium',
      glasses: true,
    },
  },
  {
    studentId: 'demo-minato',
    displayName: 'みなと',
    color: '#6E8EA8',
    icon: '🔬',
    isMe: false,
    status: 'running',
    liveElapsedSec: 1140,
    studyNote: '物理 · 力学',
    studyMinutes: 140,
    studyPoints: 148,
    rank: 3,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 2,
      hairColor: '#5C4332',
      outfitStyle: 3,
      outfitColor: '#4F46E5',
      skinTone: 'warm',
      glasses: false,
    },
  },
  {
    studentId: 'demo-yuna',
    displayName: 'ゆうな',
    color: '#B58D6E',
    icon: '☕',
    isMe: false,
    status: 'paused',
    liveElapsedSec: 1620,
    studyNote: 'ひと休み☕',
    studyMinutes: 120,
    studyPoints: 126,
    rank: 4,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 3,
      hairColor: '#7A5940',
      outfitStyle: 2,
      outfitColor: '#D97706',
      skinTone: 'light',
      glasses: false,
    },
  },
  {
    studentId: 'demo-sora',
    displayName: 'そら',
    color: '#8E7D9E',
    icon: '✏️',
    isMe: false,
    status: 'idle',
    liveElapsedSec: 0,
    studyNote: '',
    studyMinutes: 85,
    studyPoints: 90,
    rank: 5,
    isTied: false,
    hasScore: true,
    goalReached: false,
    avatarConfig: {
      hairStyle: 0,
      hairColor: '#3B4256',
      outfitStyle: 1,
      outfitColor: '#475569',
      skinTone: 'medium',
      glasses: false,
    },
  },
];

function buildDemoRaceBoard(members: StudyRoomMember[]): LibraryRaceBoardData {
  const sorted = [...members].sort((a, b) => a.rank - b.rank || b.studyPoints - a.studyPoints);
  const scaleMin = Math.max(DEMO_WEEKLY_GOAL_MIN, ...sorted.map((m) => m.studyMinutes)) + 25;
  return {
    title: 'クラスレース',
    periodLabel: '今週（デモ）',
    goalLabel: `目標 ${formatDuration(DEMO_WEEKLY_GOAL_MIN)}`,
    goalRatio: Math.min(1, DEMO_WEEKLY_GOAL_MIN / scaleMin),
    entries: sorted.slice(0, 5).map((m) => ({
      studentId: m.studentId,
      displayName: m.displayName,
      color: m.color,
      rank: m.rank,
      isTied: m.isTied,
      metricLabel: formatDuration(m.studyMinutes),
      progressRatio: Math.min(1, m.studyMinutes / scaleMin),
      isMe: m.isMe,
      status: m.status,
      goalReached: m.goalReached,
    })),
  };
}

export default function StudyRoomDemo() {
  const [expanded, setExpanded] = useState(false);
  const [demoTimeMode, setDemoTimeMode] = useState<StudyRoomTimeMode>('evening');
  const [demoRaceOpen, setDemoRaceOpen] = useState(false);
  const [myStatus, setMyStatus] = useState<'idle' | 'running' | 'paused'>('running');
  const [myNote, setMyNote] = useState('数学Ⅰ · 二次関数');
  const [elapsedTick, setElapsedTick] = useState(0);
  const [baseEpochMs] = useState(() => Date.now());

  useModalBackgroundLock(expanded);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (demoRaceOpen) setDemoRaceOpen(false);
        else setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, demoRaceOpen]);

  const members = useMemo<StudyRoomMember[]>(() => {
    return BASE_DEMO_MEMBERS.map((m) => {
      const startedIso = new Date(baseEpochMs - Math.max(1, m.liveElapsedSec) * 1000).toISOString();
      if (m.isMe) {
        const liveSec = myStatus === 'idle' ? 0 : myStatus === 'running' ? m.liveElapsedSec + elapsedTick : m.liveElapsedSec;
        return {
          ...m,
          status: myStatus,
          liveElapsedSec: liveSec,
          startedAt: myStatus === 'idle' ? undefined : startedIso,
          studyNote: myStatus === 'idle' ? '' : myNote,
        };
      }
      if (m.status === 'running') {
        return {
          ...m,
          liveElapsedSec: m.liveElapsedSec + elapsedTick,
          startedAt: startedIso,
        };
      }
      if (m.status === 'paused') {
        return {
          ...m,
          startedAt: startedIso,
        };
      }
      return { ...m };
    });
  }, [baseEpochMs, myStatus, myNote, elapsedTick]);

  const myElapsedSec = useMemo(() => {
    const me = members.find((m) => m.isMe);
    return me?.liveElapsedSec ?? 0;
  }, [members]);

  const myTimer = useMemo<LiveTimerState | null>(() => {
    if (myStatus === 'idle') return null;
    const startedIso = new Date(baseEpochMs - 2520 * 1000).toISOString();
    return {
      status: myStatus,
      elapsedSec: myElapsedSec,
      accumulatedSec: myElapsedSec,
      startedAt: startedIso,
      resumedAt: myStatus === 'running' ? startedIso : null,
      lastHeartbeatAt: new Date(baseEpochMs).toISOString(),
      isStale: false,
      isCapped: false,
      studyNote: myNote,
    };
  }, [myStatus, myElapsedSec, baseEpochMs, myNote]);

  const demoEvents = useMemo<StudyRoomEvent[]>(() => {
    return [
      {
        id: 'demo-ev-1',
        studentId: 'demo-aoi',
        displayName: 'あおい',
        type: 'enter',
        at: new Date(baseEpochMs - 42 * 60_000).toISOString(),
        note: '数学Ⅰ · 二次関数',
      },
      {
        id: 'demo-ev-2',
        studentId: 'demo-aoi',
        displayName: 'あおい',
        type: 'milestone',
        at: new Date(baseEpochMs - 12 * 60_000).toISOString(),
        milestoneMinutes: 30,
      },
      {
        id: 'demo-ev-3',
        studentId: 'demo-yuna',
        displayName: 'ゆうな',
        type: 'pause',
        at: new Date(baseEpochMs - 5 * 60_000).toISOString(),
      },
    ];
  }, [baseEpochMs]);

  const raceBoardData = useMemo(() => buildDemoRaceBoard(members), [members]);

  const myStanding = useMemo(() => {
    const me = members.find((m) => m.isMe);
    if (!me) return null;
    return {
      computedRank: me.rank,
      isTied: me.isTied,
      hasScore: me.hasScore,
      metricValue: me.studyPoints,
      totalCount: members.length,
    };
  }, [members]);

  const renderTimeBar = (compact = false) => (
    <div
      role="group"
      aria-label="デモの時間帯を切り替え"
      className={`inline-flex items-center gap-0.5 rounded-xl bg-white/88 dark:bg-[#1E293B]/88 p-0.5 shadow-sm backdrop-blur-md ${
        compact ? 'text-[10px]' : 'text-[11px]'
      }`}
    >
      {DEMO_TIME_OPTIONS.map((opt) => {
        const active = demoTimeMode === opt.mode;
        return (
          <button
            key={opt.mode}
            type="button"
            onClick={() => setDemoTimeMode(opt.mode)}
            aria-pressed={active}
            className={`px-2 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[#536C80] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="w-full space-y-3">
      {/* 埋め込みプレビューカード */}
      <div className="rounded-3xl border border-line bg-card p-3 sm:p-4 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#536C80]/12 text-[#536C80] dark:bg-[#DCE8EF]/15 dark:text-[#DCE8EF] px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide shrink-0">
              <Sparkles size={11} aria-hidden="true" />
              <span>DEMO</span>
            </span>
            <h3 className="m-0 text-sm font-extrabold text-ink truncate">
              自習室プレビュー
            </h3>
          </div>

          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#536C80] hover:bg-[#465C6E] text-white px-3 py-1.5 text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <Maximize2 size={13} aria-hidden="true" />
            <span>全画面で体験する</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <p className="m-0 text-[11px] text-muted leading-snug">
            サンプルデータで放課後図書室の3D空間を自由に回せます。
          </p>
          {renderTimeBar(true)}
        </div>

        {!expanded && (
          <div className="relative h-[340px] sm:h-[400px] lg:h-[440px] w-full overflow-hidden rounded-2xl border border-line/70">
            <StudyRoomSection
              groupName="放課後図書室（デモ）"
              periodLabel="今週（デモ）"
              members={members}
              myStanding={myStanding}
              serverEvents={demoEvents}
              weeklyGoalMinutes={DEMO_WEEKLY_GOAL_MIN}
              raceBoardData={raceBoardData}
              overrideTimeMode={demoTimeMode}
              isDemo
              compact
              showControls
              paused={demoRaceOpen}
              myTimer={myTimer}
              myElapsedSec={myElapsedSec}
              liveBusy={false}
              onStartLive={(note) => {
                setMyNote(note || '数学Ⅰ · 二次関数');
                setMyStatus('running');
              }}
              onPauseLive={() => setMyStatus('paused')}
              onResumeLive={() => setMyStatus('running')}
              onFinishLive={() => setMyStatus('idle')}
              onUpdateLiveNote={(note) => setMyNote(note)}
              onOpenRaceSheet={() => setDemoRaceOpen(true)}
            />
          </div>
        )}
        {expanded && (
          <div className="grid h-[340px] sm:h-[400px] lg:h-[440px] w-full place-items-center rounded-2xl border border-dashed border-line bg-card-subtle text-xs font-semibold text-muted">
            全画面デモを開いています
          </div>
        )}
      </div>

      {/* 全画面インタラクティブデモ（上部専用バーでHUDと絶対に重ならない構造） */}
      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="自習室3Dデモ（全画面）"
          className="fixed inset-0 z-50 flex flex-col h-[100dvh] w-[100vw] overflow-hidden bg-[#293A50]"
        >
          {/* 非干渉デモ操作バー（モバイル〜PC全幅で1行・HUDと完全分離） */}
          <div className="flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-[#1E2C3E]/95 border-b border-white/10 shrink-0 z-50">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/12 text-[#DCE8EF] px-1.5 sm:px-2 py-0.5 text-[10px] font-extrabold tracking-wide shrink-0">
                <Sparkles size={10} aria-hidden="true" />
                <span>DEMO</span>
              </span>
              {renderTimeBar(true)}
            </div>
            <button
              type="button"
              onClick={() => {
                setDemoRaceOpen(false);
                setExpanded(false);
              }}
              aria-label="ログイン画面に戻る"
              className="inline-flex items-center gap-1 rounded-xl bg-white/12 hover:bg-white/20 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              <X size={13} aria-hidden="true" />
              <span>
                <span className="hidden sm:inline">ログイン画面に</span>戻る
              </span>
            </button>
          </div>

          <div className="relative flex-1 min-h-0 w-full">
            <StudyRoomSection
              groupName="放課後図書室（デモ）"
              periodLabel="今週（デモ）"
              members={members}
              myStanding={myStanding}
              serverEvents={demoEvents}
              weeklyGoalMinutes={DEMO_WEEKLY_GOAL_MIN}
              raceBoardData={raceBoardData}
              overrideTimeMode={demoTimeMode}
              isDemo
              showControls
              paused={demoRaceOpen}
              myTimer={myTimer}
              myElapsedSec={myElapsedSec}
              liveBusy={false}
              onStartLive={(note) => {
                setMyNote(note || '数学Ⅰ · 二次関数');
                setMyStatus('running');
              }}
              onPauseLive={() => setMyStatus('paused')}
              onResumeLive={() => setMyStatus('running')}
              onFinishLive={() => setMyStatus('idle')}
              onUpdateLiveNote={(note) => setMyNote(note)}
              onOpenRaceSheet={() => setDemoRaceOpen(true)}
            />
          </div>
        </div>
      )}

      {/* デモ用クラスレース簡易シート */}
      {demoRaceOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="クラスレース（デモ）"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setDemoRaceOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-line bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy size={18} className="text-amber-500" aria-hidden="true" />
                <div>
                  <h4 className="m-0 text-sm font-extrabold text-ink">クラスレース（デモ）</h4>
                  <p className="m-0 text-[11px] text-muted">
                    壁面のレースボードをタップしても開けます
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDemoRaceOpen(false)}
                className="grid size-8 place-items-center rounded-xl hover:bg-card-subtle text-muted cursor-pointer"
                aria-label="閉じる"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              {raceBoardData.entries.map((entry) => (
                <div
                  key={entry.studentId}
                  className={`rounded-2xl p-3 space-y-1.5 border ${
                    entry.isMe
                      ? 'border-[#536C80]/50 bg-[#DCE8EF]/40 dark:bg-[#536C80]/25'
                      : 'border-line/70 bg-card-subtle/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <div className="flex items-center gap-2">
                      <span className="inline-grid size-5 place-items-center rounded-md bg-[#536C80] text-white text-[11px]">
                        {entry.rank}
                      </span>
                      <span className="text-ink">{entry.displayName}</span>
                    </div>
                    <span className="font-numbers text-ink">{entry.metricLabel}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(4, Math.round(entry.progressRatio * 100))}%`,
                        backgroundColor: entry.goalReached ? '#829E91' : entry.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
