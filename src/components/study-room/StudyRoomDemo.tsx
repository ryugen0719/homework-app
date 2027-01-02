'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Maximize2, Sparkles, Trophy, X } from 'lucide-react';
import StudyRoomSection from './StudyRoomSection';
import type { LibraryRaceBoardData } from './textures';
import type { StudyRoomEvent, StudyRoomMember, StudyRoomTimeMode } from './types';
import type { LiveTimerState } from '../../hooks/useLiveTimer';
import {
  ALL_SUBJECT_CATEGORY_IDS,
  DESK_ITEMS,
  DESK_SLOTS,
  getChestItemsForCategory,
  getNextDeskLevelInfo,
  type DeskChestCategory,
  type DeskEquipped,
  type DeskMemberCollection,
  type DeskProgressView,
  type DeskRoomStatus,
  type DeskSlotId,
  type RoomStatusPresetId,
  type StudySpot,
} from '../../lib/study-desk';
import { formatDuration } from '../../lib/format-duration';
import type { VoxelAvatarConfig } from '../../lib/avatar-config';
import { useModalBackgroundLock } from '../../hooks/useModalBackgroundLock';

const DeskCustomizeDrawer = dynamic(() => import('./DeskCustomizeDrawer'), { ssr: false });
const AvatarCustomizeModal = dynamic(() => import('./AvatarCustomizeModal'), { ssr: false });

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
    icon: '',
    isMe: true,
    status: 'running',
    studySpot: 'communal',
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
    deskConfig: {
      level: 4,
      totalMinutes: 640,
      equipped: {
        mat: 'sp_mat_starry',
        lamp: 'ma_lamp_drafter',
        leftProp: 'jp_left_fountain_pen',
        rightProp: 'ma_right_calc',
        symbol: 'sp_armillary',
        backRight: 'ma_rare_cube',
        wallLeft: 'ma_wall_clock',
        wallRight: 'sp_wall_garland',
      },
    },
  },
  {
    studentId: 'demo-haru',
    displayName: 'はる',
    color: '#829E91',
    icon: '',
    isMe: false,
    status: 'running',
    studySpot: 'communal',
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
    deskConfig: {
      level: 3,
      totalMinutes: 350,
      equipped: {
        mat: 'en_mat_parchment',
        lamp: 'en_lamp_bankers',
        leftProp: 'en_left_dictionary',
        rightProp: 'en_rare_owl',
        symbol: 'jp_sym_sakura_bonsai',
      },
    },
  },
  {
    studentId: 'demo-minato',
    displayName: 'みなと',
    color: '#6E8EA8',
    icon: '',
    isMe: false,
    status: 'running',
    studySpot: 'personal',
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
    deskConfig: {
      level: 3,
      totalMinutes: 320,
      equipped: {
        mat: 'sc_mat_lined',
        lamp: 'sc_lamp_crystal',
        leftProp: 'sc_rare_crystal',
        rightProp: 'sc_right_flask',
        symbol: 'sc_rare_orrery',
      },
    },
  },
  {
    studentId: 'demo-yuna',
    displayName: 'ゆうな',
    color: '#B58D6E',
    icon: '',
    isMe: false,
    status: 'paused',
    studySpot: 'lounge',
    liveElapsedSec: 1620,
    studyNote: 'ひと休み',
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
    deskConfig: {
      level: 2,
      totalMinutes: 120,
      roomStatus: { preset: 'break', text: '休憩中', updatedAt: '2026-12-29T12:00:00Z' },
      equipped: {
        mat: 'so_mat_parchment',
        lamp: 'so_lamp_amber',
        leftProp: 'hw_rare_shiba',
        rightProp: 'ot_rare_blackcat',
        symbol: 'so_sym_globe',
      },
    },
  },
];

const DEMO_MEMBER_COLLECTIONS: Record<string, DeskMemberCollection> = {
  'demo-haru': {
    studentId: 'demo-haru',
    level: 3,
    totalMinutes: 350,
    equipped: {
      mat: 'en_mat_parchment',
      lamp: 'en_lamp_bankers',
      leftProp: 'en_left_dictionary',
      rightProp: 'en_rare_owl',
      symbol: 'jp_sym_sakura_bonsai',
    },
    unlockedItems: [
      'en_mat_parchment',
      'en_lamp_bankers',
      'en_left_dictionary',
      'en_rare_owl',
      'jp_sym_sakura_bonsai',
      'en_sym_phonebox',
      'jp_mat_manuscript',
      'ot_left_mug',
    ],
  },
  'demo-minato': {
    studentId: 'demo-minato',
    level: 3,
    totalMinutes: 320,
    equipped: {
      mat: 'sc_mat_lined',
      lamp: 'sc_lamp_crystal',
      leftProp: 'sc_rare_crystal',
      rightProp: 'sc_right_flask',
      symbol: 'sc_rare_orrery',
    },
    unlockedItems: [
      'sc_mat_lined',
      'sc_lamp_crystal',
      'sc_rare_crystal',
      'sc_right_flask',
      'sc_rare_orrery',
      'sc_sym_microscope',
      'ma_mat_grid',
      'ma_right_calc',
    ],
  },
  'demo-yuna': {
    studentId: 'demo-yuna',
    level: 2,
    totalMinutes: 120,
    roomStatus: { preset: 'break', text: '休憩中', updatedAt: '2026-12-29T12:00:00Z' },
    equipped: {
      mat: 'so_mat_parchment',
      lamp: 'so_lamp_amber',
      leftProp: 'hw_rare_shiba',
      rightProp: 'ot_rare_blackcat',
      symbol: 'so_sym_globe',
    },
    unlockedItems: [
      'so_mat_parchment',
      'so_lamp_amber',
      'hw_rare_shiba',
      'ot_rare_blackcat',
      'so_sym_globe',
      'so_left_compass',
      'hw_mat_dots',
    ],
  },
};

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
  const [demoTimeMode, setDemoTimeMode] = useState<StudyRoomTimeMode>('day');
  const [demoRaceOpen, setDemoRaceOpen] = useState(false);
  const [demoCustomizeOpen, setDemoCustomizeOpen] = useState(false);
  const [demoAvatarOpen, setDemoAvatarOpen] = useState(false);
  const [demoAvatarConfig, setDemoAvatarConfig] = useState<VoxelAvatarConfig>(() => ({
    ...BASE_DEMO_MEMBERS[0].avatarConfig!,
  }));
  const [selectedEditSlot, setSelectedEditSlot] = useState<DeskSlotId>('leftProp');
  const [demoEquipped, setDemoEquipped] = useState<DeskEquipped>({
    mat: 'sp_mat_starry',
    lamp: 'ma_lamp_drafter',
    leftProp: 'jp_left_fountain_pen',
    rightProp: 'ma_right_calc',
    symbol: 'sp_armillary',
    backRight: 'ma_rare_cube',
    wallLeft: 'ma_wall_clock',
    wallRight: 'sp_wall_garland',
  });
  const [demoUnlocked, setDemoUnlocked] = useState<string[]>(() =>
    Array.from(
      new Set(
        DESK_ITEMS.filter((_, idx) => idx % 2 === 0)
          .map((i) => i.id)
          .concat([
            'sp_mat_starry',
            'ma_lamp_drafter',
            'jp_left_fountain_pen',
            'ma_right_calc',
            'sp_armillary',
            'ma_rare_cube',
            'ma_rare_abacus',
            'so_sym_globe',
            'sc_rare_orrery',
            'jp_sym_sakura_bonsai',
            'hw_rare_shiba',
            'ot_rare_blackcat',
            'en_rare_owl',
            'sp_aquarium',
            'ma_wall_clock',
            'sp_wall_garland',
            'in_wall_neon',
            'sp_wall_moonphase',
            'jp_wall_kakejiku',
            'ot_wall_wreath',
            'hw_wall_succulent',
            'sp_snowglobe',
            'sp_musicbox',
            'ma_rare_cradle',
            'en_rare_vinyl',
            'sc_rare_dna',
            'ot_rare_candle',
          ])
      )
    )
  );
  const [demoPendingChests, setDemoPendingChests] = useState<Record<DeskChestCategory, number>>({
    japanese: 0,
    math: 1,
    english: 0,
    science: 1,
    social: 0,
    info: 0,
    homework: 0,
    other: 0,
    special: 1,
  });
  const [myStatus, setMyStatus] = useState<'idle' | 'running' | 'paused'>('running');
  const [mySpot, setMySpot] = useState<StudySpot>('communal');
  const [myAccumulatedSec, setMyAccumulatedSec] = useState(2520);
  const [myRoomStatus, setMyRoomStatus] = useState<DeskRoomStatus | null>(null);
  const [myNote, setMyNote] = useState('数学Ⅰ · 二次関数');
  const [elapsedTick, setElapsedTick] = useState(0);
  const [baseEpochMs] = useState(() => Date.now());
  const [myStartedAtMs, setMyStartedAtMs] = useState(() => baseEpochMs - 2520 * 1000);
  const [myResumedTick, setMyResumedTick] = useState(0);

  const handleDemoStartOrMove = (spot: StudySpot, note?: string) => {
    const rest = spot === 'lounge' || spot === 'courtyard';
    if (myStatus === 'idle') {
      setMyNote(note || '数学Ⅰ · 二次関数');
      setMySpot(spot);
      setMyAccumulatedSec(0);
      setMyStartedAtMs(Date.now());
      setMyResumedTick(elapsedTick);
      setMyStatus(rest ? 'paused' : 'running');
      return;
    }
    const currentSec =
      myStatus === 'running' ? myAccumulatedSec + Math.max(0, elapsedTick - myResumedTick) : myAccumulatedSec;
    setMyAccumulatedSec(currentSec);
    setMyResumedTick(elapsedTick);
    setMySpot(spot);
    setMyStatus(rest ? 'paused' : 'running');
  };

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
        if (demoAvatarOpen) setDemoAvatarOpen(false);
        else if (demoRaceOpen) setDemoRaceOpen(false);
        else if (demoCustomizeOpen) setDemoCustomizeOpen(false);
        else {
          setDemoCustomizeOpen(false);
          setDemoAvatarOpen(false);
          setDemoRaceOpen(false);
          setExpanded(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, demoAvatarOpen, demoRaceOpen, demoCustomizeOpen]);

  const members = useMemo<StudyRoomMember[]>(() => {
    return BASE_DEMO_MEMBERS.map((m) => {
      const startedIso = new Date(baseEpochMs - Math.max(1, m.liveElapsedSec) * 1000).toISOString();
      if (m.isMe) {
        const liveSec =
          myStatus === 'idle'
            ? 0
            : myStatus === 'running'
              ? myAccumulatedSec + Math.max(0, elapsedTick - myResumedTick)
              : myAccumulatedSec;
        return {
          ...m,
          status: myStatus,
          studySpot: mySpot,
          liveElapsedSec: liveSec,
          startedAt: myStatus === 'idle' ? undefined : startedIso,
          studyNote: myStatus === 'idle' ? '' : myNote,
          avatarConfig: demoAvatarConfig,
          deskConfig: {
            level: 4,
            totalMinutes: 640,
            equipped: demoEquipped,
            roomStatus: myRoomStatus,
          },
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
  }, [baseEpochMs, myStatus, mySpot, myNote, elapsedTick, myAccumulatedSec, myResumedTick, demoAvatarConfig, demoEquipped, myRoomStatus]);

  const demoProgress = useMemo<DeskProgressView>(() => {
    const unlockedSet = new Set(demoUnlocked);
    const subjectMinutes = {
      japanese: 195,
      math: 210,
      english: 120,
      science: 75,
      social: 40,
      info: 30,
      homework: 25,
      other: 15,
    };
    const totalPendingChests = Object.values(demoPendingChests).reduce((a, b) => a + b, 0);
    const specialPool = getChestItemsForCategory('special');
    return {
      startedAt: new Date(baseEpochMs).toISOString(),
      level: 4,
      totalMinutes: 640,
      nextLevel: getNextDeskLevelInfo(640),
      subjectMinutes,
      pendingChests: demoPendingChests,
      totalPendingChests,
      unlockedItems: Array.from(unlockedSet),
      equipped: demoEquipped,
      categories: ALL_SUBJECT_CATEGORY_IDS.map((categoryId) => {
        const mins = subjectMinutes[categoryId];
        const rarePool = getChestItemsForCategory(categoryId);
        const rareUnlockedCount = rarePool.filter((i) => unlockedSet.has(i.id)).length;
        return {
          categoryId,
          minutes: mins,
          nextMilestoneMinutes: null,
          nextChestMinutes: 60 - (mins % 60),
          chestProgressMinutes: mins % 60,
          pendingChests: demoPendingChests[categoryId] || 0,
          rareUnlockedCount,
          rareTotalCount: rarePool.length,
          isRareCompleted: rareUnlockedCount >= rarePool.length,
        };
      }),
      specialUnlockedCount: specialPool.filter((i) => unlockedSet.has(i.id)).length,
      specialTotalCount: specialPool.length,
    };
  }, [baseEpochMs, demoUnlocked, demoPendingChests, demoEquipped]);

  const myElapsedSec = useMemo(() => {
    const me = members.find((m) => m.isMe);
    return me?.liveElapsedSec ?? 0;
  }, [members]);

  const myTimer = useMemo<LiveTimerState | null>(() => {
    if (myStatus === 'idle') return null;
    const startedIso = new Date(myStartedAtMs).toISOString();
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
      studySpot: mySpot,
    };
  }, [myStatus, myElapsedSec, myStartedAtMs, baseEpochMs, myNote, mySpot]);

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

  const isDarkDemo = demoTimeMode === 'evening' || demoTimeMode === 'night';

  const renderTimeBar = (compact = false, useDark = isDarkDemo) => (
    <div
      role="group"
      aria-label="デモの時間帯を切り替え"
      className={`inline-flex w-full sm:w-auto items-center gap-0.5 rounded-xl p-0.5 shadow-sm backdrop-blur-md overflow-x-auto ${
        useDark ? 'bg-[#1E293B]/88' : 'bg-white/88'
      } ${compact ? 'text-xs sm:text-[11px]' : 'text-xs'}`}
    >
      {DEMO_TIME_OPTIONS.map((opt) => {
        const active = demoTimeMode === opt.mode;
        return (
          <button
            key={opt.mode}
            type="button"
            onClick={() => setDemoTimeMode(opt.mode)}
            aria-pressed={active}
            className={`flex-1 sm:flex-initial min-h-[36px] sm:min-h-[30px] px-2.5 py-1.5 sm:py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[#536C80] text-white shadow-xs'
                : useDark
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-600 hover:bg-slate-200/70'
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
      <div className="rounded-3xl bg-card p-3 sm:p-4 shadow-[0_12px_38px_-22px_rgba(15,23,42,0.16)] space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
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
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#536C80] hover:bg-[#465C6E] text-white px-3 py-1.5 text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Maximize2 size={13} aria-hidden="true" />
            <span className="sm:hidden">全画面</span>
            <span className="hidden sm:inline">全画面で体験する</span>
          </button>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between px-1">
          <p className="m-0 text-xs sm:text-[11px] text-muted leading-snug">
            サンプルデータで放課後図書室の3D空間を自由に回せます。
          </p>
          {renderTimeBar(true)}
        </div>

        {!expanded && (
          <div className="relative h-[370px] sm:h-[420px] lg:h-[460px] w-full overflow-hidden rounded-2xl">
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
              onStartLive={(note, spot) => handleDemoStartOrMove(spot || 'communal', note)}
              onPauseLive={() => handleDemoStartOrMove('lounge')}
              onResumeLive={() => handleDemoStartOrMove('communal')}
              onFinishLive={() => {
                setMyAccumulatedSec(0);
                setMyStatus('idle');
              }}
              onUpdateLiveNote={(note) => setMyNote(note)}
              onUpdateLiveSpot={(spot) => handleDemoStartOrMove(spot)}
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
      {expanded && (() => {
        const isDarkDemo = demoTimeMode === 'evening' || demoTimeMode === 'night';
        return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="自習室3Dデモ（全画面）"
          className={`fixed inset-0 z-50 flex flex-col h-[100dvh] w-[100vw] overflow-hidden ${
            isDarkDemo ? 'bg-[#293A50]' : 'bg-[#D7E1EA]'
          }`}
        >
          {/* 非干渉デモ操作バー（昼はライトガラス／夜はダークガラスでHUDと調和） */}
          <div
            className={`flex items-center justify-between gap-2 px-2.5 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 border-b shrink-0 z-50 backdrop-blur-md ${
              isDarkDemo
                ? 'bg-[#1E2C3E]/90 border-white/10 text-white'
                : 'bg-white/82 border-slate-900/8 text-slate-800'
            }`}
          >
            <div className="flex flex-1 items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto">
              <span
                className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wide shrink-0 ${
                  isDarkDemo
                    ? 'bg-white/12 text-[#DCE8EF]'
                    : 'bg-[#47627A]/12 text-[#3E556B]'
                }`}
              >
                <Sparkles size={10} aria-hidden="true" />
                <span>DEMO</span>
              </span>
              {renderTimeBar(true)}
            </div>
            <button
              type="button"
              onClick={() => {
                setDemoRaceOpen(false);
                setDemoCustomizeOpen(false);
                setDemoAvatarOpen(false);
                setExpanded(false);
              }}
              aria-label="ログイン画面に戻る"
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
                isDarkDemo
                  ? 'bg-white/12 hover:bg-white/20 text-white'
                  : 'bg-slate-900/6 hover:bg-slate-900/12 text-slate-800'
              }`}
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
              paused={demoRaceOpen || demoAvatarOpen}
              customizingDesk={demoCustomizeOpen}
              selectedEditSlot={demoCustomizeOpen ? selectedEditSlot : null}
              onSelectEditSlot={setSelectedEditSlot}
              pendingChestCount={demoProgress.totalPendingChests}
              myRoomStatus={myRoomStatus}
              onToggleCustomizeDesk={() => setDemoCustomizeOpen((v) => !v)}
              onFetchMemberDesk={async (sid) => DEMO_MEMBER_COLLECTIONS[sid] ?? null}
              onOpenAvatarCustomize={() => setDemoAvatarOpen(true)}
              onSetRoomStatus={(st: { preset?: RoomStatusPresetId; text?: string } | null) => {
                setMyRoomStatus(
                  st
                    ? { preset: st.preset, text: st.text || '', updatedAt: new Date().toISOString() }
                    : null
                );
              }}
              myTimer={myTimer}
              myElapsedSec={myElapsedSec}
              liveBusy={false}
              onStartLive={(note, spot) => handleDemoStartOrMove(spot || 'communal', note)}
              onPauseLive={() => handleDemoStartOrMove('lounge')}
              onResumeLive={() => handleDemoStartOrMove('communal')}
              onFinishLive={() => {
                setMyAccumulatedSec(0);
                setMyStatus('idle');
              }}
              onUpdateLiveNote={(note) => setMyNote(note)}
              onUpdateLiveSpot={(spot) => handleDemoStartOrMove(spot)}
              onOpenRaceSheet={() => setDemoRaceOpen(true)}
            />
            <DeskCustomizeDrawer
              open={demoCustomizeOpen}
              loading={false}
              busy={false}
              progress={demoProgress}
              isDark={demoTimeMode === 'evening' || demoTimeMode === 'night'}
              selectedSlot={selectedEditSlot}
              onSelectSlot={setSelectedEditSlot}
              onClose={() => setDemoCustomizeOpen(false)}
              onEquip={async (slot: DeskSlotId, itemId: string | null) => {
                setDemoEquipped((prev) => {
                  const next = { ...prev };
                  if (itemId) {
                    for (const meta of DESK_SLOTS) {
                      if (next[meta.id] === itemId) delete next[meta.id];
                    }
                    next[slot] = itemId;
                  } else {
                    delete next[slot];
                  }
                  return next;
                });
              }}
              onOpenChest={async (category: DeskChestCategory) => {
                const count = demoPendingChests[category] || 0;
                if (count <= 0) return null;
                const unlockedSet = new Set(demoUnlocked);
                let pool = getChestItemsForCategory(category).filter((i) => !unlockedSet.has(i.id));
                if (pool.length === 0) {
                  pool = getChestItemsForCategory('special').filter((i) => !unlockedSet.has(i.id));
                }
                if (pool.length === 0) return null;
                const won = pool[0];
                setDemoUnlocked((prev) => [...prev, won.id]);
                setDemoPendingChests((prev) => ({ ...prev, [category]: Math.max(0, (prev[category] || 0) - 1) }));
                return won.id;
              }}
            />
            <AvatarCustomizeModal
              open={demoAvatarOpen}
              initialConfig={demoAvatarConfig}
              onClose={() => setDemoAvatarOpen(false)}
              onSaveCustom={(next) => {
                setDemoAvatarConfig(
                  next ? { ...next } : { ...BASE_DEMO_MEMBERS[0].avatarConfig! }
                );
              }}
              onSaved={() => {}}
            />
          </div>
        </div>
        );
      })()}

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
              {raceBoardData.entries.map((entry) => {
                const rankBarColors: Record<number, string> = {
                  1: '#3E5870',
                  2: '#6A9B78',
                  3: '#6E8EA8',
                  4: '#B58D6E',
                };
                return (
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
                        backgroundColor: rankBarColors[entry.rank] || entry.color,
                      }}
                    />
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
