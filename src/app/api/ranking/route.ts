import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  calculateWeeklyPoints,
  computeLiveTimerState,
  database,
  ensureDefaultStudent,
  GroupLiveStateDoc,
  LIVE_STALE_HIDE_AFTER_SEC,
  LiveTimerDoc,
  MAX_MEMBERS_PER_GROUP,
  offsetDateJst,
  resolveTeacherGroupId,
  sanitizeStudyRoomEvents,
  sessionsFromDay,
  StudyRoomEvent,
  syncGroupLiveStudentMeta,
  validDate,
  weekStartFor,
} from '../../../lib/homework-server';
import { calculateRangePointsSummary } from '../../../lib/points';
import {
  getCachedRankingSnapshot,
  invalidateRankingCache,
  setCachedRankingSnapshot,
} from '../../../lib/server-cache';
import { sanitizeAvatarConfig, type VoxelAvatarConfig } from '../../../lib/avatar-config';
import { sanitizeDeskPublicConfig, type DeskPublicConfig, type StudySpot } from '../../../lib/study-desk';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
}

const todayJst = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());

type RankingPeriod =
  | 'this-week'
  | 'last-week'
  | 'this-month'
  | 'last-month'
  | 'last-30'
  | 'all'
  | 'custom';

/**
 * 先生または生徒が所属するグループ、およびそのグループの週次ランキングを取得
 * 認可境界: 学習内容、提出写真、先生コメントは絶対に返さない。
 */
export async function GET(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);

  const db = database();
  const today = todayJst();
  const currentWeekStart = weekStartFor(today);
  const requestedWeek = request.nextUrl.searchParams.get('weekStart');
  const requestedPeriod = request.nextUrl.searchParams.get('period') as RankingPeriod | null;
  const requestedStart = request.nextUrl.searchParams.get('startDate');
  const requestedEnd = request.nextUrl.searchParams.get('endDate');
  const includeHistory = request.nextUrl.searchParams.get('includeHistory') === '1';

  let period: RankingPeriod = 'this-week';
  let targetWeekStart = currentWeekStart;
  let rangeStart = currentWeekStart;
  let rangeEnd = offsetDateJst(currentWeekStart, 6);

  if (requestedWeek && validDate(requestedWeek)) {
    targetWeekStart = weekStartFor(requestedWeek);
    if (targetWeekStart > currentWeekStart) targetWeekStart = currentWeekStart;
    period = targetWeekStart === currentWeekStart ? 'this-week' : 'last-week';
    rangeStart = targetWeekStart;
    rangeEnd = offsetDateJst(targetWeekStart, 6);
  } else if (requestedPeriod === 'last-week') {
    period = 'last-week';
    targetWeekStart = offsetDateJst(currentWeekStart, -7);
    rangeStart = targetWeekStart;
    rangeEnd = offsetDateJst(targetWeekStart, 6);
  } else if (requestedPeriod === 'this-month') {
    period = 'this-month';
    const ym = today.slice(0, 7);
    rangeStart = `${ym}-01`;
    rangeEnd = today;
  } else if (requestedPeriod === 'last-month') {
    period = 'last-month';
    const [y, m] = today.slice(0, 7).split('-').map(Number);
    const prevFirst = new Date(y, m - 2, 1);
    const py = prevFirst.getFullYear();
    const pm = prevFirst.getMonth() + 1;
    const lastDay = new Date(py, pm, 0).getDate();
    const pym = `${py}-${String(pm).padStart(2, '0')}`;
    rangeStart = `${pym}-01`;
    rangeEnd = `${pym}-${String(lastDay).padStart(2, '0')}`;
  } else if (requestedPeriod === 'last-30') {
    period = 'last-30';
    rangeStart = offsetDateJst(today, -29);
    rangeEnd = today;
  } else if (requestedPeriod === 'all') {
    period = 'all';
    rangeStart = '2020-01-01';
    rangeEnd = today;
  } else if (
    requestedPeriod === 'custom' &&
    requestedStart &&
    requestedEnd &&
    validDate(requestedStart) &&
    validDate(requestedEnd)
  ) {
    period = 'custom';
    rangeStart = requestedStart <= requestedEnd ? requestedStart : requestedEnd;
    rangeEnd = requestedStart <= requestedEnd ? requestedEnd : requestedStart;
    if (rangeEnd > today) rangeEnd = today;
  }

  const isWeeklyMode = !requestedPeriod || requestedPeriod === 'this-week' || requestedPeriod === 'last-week' || Boolean(requestedWeek);
  const isCurrentWeek = isWeeklyMode && targetWeekStart === currentWeekStart;

  try {
    // 先生の場合は自身のID、生徒の場合は担当先生または所属グループを探す
    let teacherId = auth.role === 'teacher' ? auth.teacherId : auth.teacherId || 'default-teacher';
    const currentStudentId = auth.role === 'student' ? auth.studentId : '';

    // 生徒本人または先生の個人設定を取得
    let studentOptOut = false;
    let userGoalMinutesRaw: unknown = undefined;
    let userGoalPointsRaw: unknown = undefined;
    if (auth.role === 'student') {
      const studentDoc = await db.collection('students').doc(auth.studentId).get();
      if (studentDoc.exists) {
        const sData = studentDoc.data() || {};
        studentOptOut = Boolean(sData.rankingOptOut);
        if (sData.teacherId) teacherId = sData.teacherId;
        userGoalMinutesRaw = sData.weeklyGoalMinutes;
        userGoalPointsRaw = sData.weeklyGoalPoints;
      }
    } else {
      const teacherDoc = await db.collection('settings').doc('teacher').get();
      if (teacherDoc.exists) {
        const tData = teacherDoc.data() || {};
        userGoalMinutesRaw = tData.weeklyGoalMinutes;
        userGoalPointsRaw = tData.weeklyGoalPoints;
      }
    }

    // デフォルトグループの確認/取得 (先生IDに紐づくグループ)
    let groupId = (await resolveTeacherGroupId(db, teacherId)) || '';
    let groupData: FirebaseFirestore.DocumentData = {};

    if (groupId) {
      const groupDoc = await db.collection('groups').doc(groupId).get();
      if (groupDoc.exists) {
        groupData = groupDoc.data() || {};
      } else {
        groupId = '';
      }
    }

    if (!groupId) {
      // グループがまだ無ければ自動で「クラスレース」グループを1つ作成
      const newGroupId = `group-${crypto.randomBytes(6).toString('hex')}`;
      const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      const newGroupData = {
        name: 'クラスレース',
        teacherId,
        inviteCode,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await db.collection('groups').doc(newGroupId).set(newGroupData);
      groupId = newGroupId;
      groupData = newGroupData;

      // 初期メンバーとして先生の生徒たちを登録
      const defaultStudent = await ensureDefaultStudent(teacherId);
      await db.collection('groups').doc(newGroupId).collection('members').doc(defaultStudent.id).set({
        studentId: defaultStudent.id,
        teacherId,
        displayName: defaultStudent.displayName,
        color: defaultStudent.color,
        icon: defaultStudent.icon,
        status: 'active',
        joinedAt: new Date().toISOString(),
      });
    }

    const nowMs = Date.now();
    const serverNow = new Date(nowMs).toISOString();
    const cacheKey = `${groupId}:${period}:${rangeStart}:${rangeEnd}:${includeHistory ? '1' : '0'}`;

    type CachedMemberRow = {
      studentId: string;
      displayName: string;
      color: string;
      icon: string;
      avatarUrl: string;
      avatarConfig?: VoxelAvatarConfig;
      deskConfig?: DeskPublicConfig;
      isOptedOut: boolean;
      weekMinutes: number;
      weekStreakBonus: number;
      weekPhotoBonus: number;
      weekLiveBonus: number;
      weekPoints: number;
      currentStreak: number;
      currentMultiplier: number;
      liveTimerDoc: LiveTimerDoc | null;
    };

    type CachedRecentWeekRow = {
      weekStart: string;
      weekEnd: string;
      entries: Array<{
        studentId: string;
        displayName: string;
        color: string;
        avatarUrl: string;
        weekPoints: number;
        isOptedOut: boolean;
      }>;
    };

    type CachedGroupSnapshot = {
      groupName: string;
      inviteCode?: string;
      groupWeeklyGoalMinutes?: unknown;
      groupWeeklyGoalPoints?: unknown;
      memberRows: CachedMemberRow[];
      recentWeekRows?: CachedRecentWeekRow[];
      studyRoomEvents: StudyRoomEvent[];
    };

    let snapshot = getCachedRankingSnapshot<CachedGroupSnapshot>(cacheKey);

    if (!snapshot) {
      // メンバー取得
      const [membersSnapshot, liveStateSnap] = await Promise.all([
        db.collection('groups').doc(groupId).collection('members').get(),
        db.collection('groups').doc(groupId).collection('state').doc('live').get(),
      ]);

      const hasGroupLiveDoc = liveStateSnap.exists;
      const groupLiveDocData = hasGroupLiveDoc
        ? ((liveStateSnap.data() as Partial<GroupLiveStateDoc>) || {})
        : {};
      const groupLiveEntries = groupLiveDocData.entries || {};
      const studyRoomEvents = sanitizeStudyRoomEvents(groupLiveDocData.recentEvents);

      const members = membersSnapshot.docs.map((doc) => {
        const d = doc.data() || {};
        return {
          studentId: d.studentId || doc.id,
          teacherId: d.teacherId || '',
          displayName: d.displayName || '生徒',
          color: d.color || '#0F6F65',
          icon: d.icon || 'book',
          status: d.status || 'active',
          joinedAt: d.joinedAt || '',
        };
      });

      if (auth.role === 'student' && !members.some((m) => m.studentId === auth.studentId)) {
        const sDoc = await db.collection('students').doc(auth.studentId).get();
        if (sDoc.exists && members.length < MAX_MEMBERS_PER_GROUP) {
          const sData = sDoc.data() || {};
          const newMember = {
            studentId: auth.studentId,
            teacherId,
            displayName: sData.displayName || sData.name || '生徒',
            color: sData.color || '#0F6F65',
            icon: sData.icon || 'book',
            status: 'active',
            joinedAt: new Date().toISOString(),
          };
          await db.collection('groups').doc(groupId).collection('members').doc(auth.studentId).set(newMember);
          members.push(newMember);
        }
      }

      // クエリ範囲の最適化（includeHistory=1 の時のみ過去8週まで拡張）
      const streakBufferStart = period === 'all' ? '2020-01-01' : offsetDateJst(rangeStart, -14);
      const earliestHistoryWeek = offsetDateJst(currentWeekStart, -7 * 8);
      const historyStartDate =
        includeHistory && earliestHistoryWeek < streakBufferStart
          ? earliestHistoryWeek
          : streakBufferStart;
      const currentWeekEnd = offsetDateJst(currentWeekStart, 6);
      const historyEndDate =
        includeHistory && currentWeekEnd > rangeEnd ? currentWeekEnd : rangeEnd;

      const activeMembers = members.filter((m) => m.status !== 'suspended');

      const fetchedMembers = await Promise.all(
        activeMembers.map(async (member) => {
          const studentRef = db.collection('students').doc(member.studentId);
          const daysQuery =
            period === 'all'
              ? studentRef.collection('days')
              : studentRef
                  .collection('days')
                  .where(FieldPath.documentId(), '>=', historyStartDate)
                  .where(FieldPath.documentId(), '<=', historyEndDate);

          const [sDoc, daysSnapshot, fallbackTimerDoc] = await Promise.all([
            studentRef.get(),
            daysQuery.get(),
            hasGroupLiveDoc
              ? Promise.resolve(null)
              : studentRef.collection('liveTimer').doc('current').get(),
          ]);

          const sData = sDoc.exists ? sDoc.data() || {} : {};
          const isOptedOut = Boolean(sData.rankingOptOut);
          const liveTimerDoc: LiveTimerDoc | null = hasGroupLiveDoc
            ? groupLiveEntries[member.studentId]?.timer ?? null
            : fallbackTimerDoc && fallbackTimerDoc.exists
              ? (fallbackTimerDoc.data() as LiveTimerDoc)
              : null;

          const history: Record<string, ReturnType<typeof sessionsFromDay>> = {};
          for (const dayDoc of daysSnapshot.docs) {
            history[dayDoc.id] = sessionsFromDay(dayDoc.data() || {});
          }

          if (member.studentId === 'default-student' && Object.keys(history).length === 0) {
            const oldDaysQuery =
              period === 'all'
                ? db.collection('days')
                : db
                    .collection('days')
                    .where(FieldPath.documentId(), '>=', historyStartDate)
                    .where(FieldPath.documentId(), '<=', historyEndDate);
            const oldDaysSnapshot = await oldDaysQuery.get();
            for (const dayDoc of oldDaysSnapshot.docs) {
              history[dayDoc.id] = sessionsFromDay(dayDoc.data() || {});
            }
          }

          const summary = isWeeklyMode
            ? calculateWeeklyPoints(history, targetWeekStart)
            : calculateRangePointsSummary(history, rangeStart, rangeEnd);

          return {
            studentId: member.studentId,
            displayName: (sData.displayName as string) || member.displayName,
            color: (sData.color as string) || member.color,
            icon: (sData.icon as string) || member.icon,
            avatarUrl: (sData.avatarUrl as string) || '',
            avatarConfig: sanitizeAvatarConfig(sData.avatarConfig),
            deskConfig: sanitizeDeskPublicConfig(sData.deskConfig),
            isOptedOut,
            weekMinutes: summary.weekMinutes,
            weekStreakBonus: summary.weekStreakBonus,
            weekPhotoBonus: summary.weekPhotoBonus,
            weekLiveBonus: summary.weekLiveBonus,
            weekPoints: summary.weekPoints,
            currentStreak: summary.currentStreak,
            currentMultiplier: summary.currentMultiplier,
            liveTimerDoc,
            history,
          };
        })
      );

      const recentWeekRows: CachedRecentWeekRow[] | undefined = includeHistory
        ? Array.from({ length: 8 }, (_, idx) => {
            const wStart = offsetDateJst(currentWeekStart, -7 * (idx + 1));
            const wEnd = offsetDateJst(wStart, 6);
            return {
              weekStart: wStart,
              weekEnd: wEnd,
              entries: fetchedMembers.map((m) => {
                const weekSummary = calculateWeeklyPoints(m.history, wStart);
                return {
                  studentId: m.studentId,
                  displayName: m.displayName,
                  color: m.color,
                  avatarUrl: m.avatarUrl,
                  weekPoints: weekSummary.weekPoints,
                  isOptedOut: m.isOptedOut,
                };
              }),
            };
          })
        : undefined;

      snapshot = {
        groupName: (groupData.name as string) || 'クラスレース',
        inviteCode: groupData.inviteCode as string | undefined,
        groupWeeklyGoalMinutes: groupData.weeklyGoalMinutes,
        groupWeeklyGoalPoints: groupData.weeklyGoalPoints,
        memberRows: fetchedMembers.map((m) => ({
          studentId: m.studentId,
          displayName: m.displayName,
          color: m.color,
          icon: m.icon,
          avatarUrl: m.avatarUrl,
          avatarConfig: m.avatarConfig,
          deskConfig: m.deskConfig,
          isOptedOut: m.isOptedOut,
          weekMinutes: m.weekMinutes,
          weekStreakBonus: m.weekStreakBonus,
          weekPhotoBonus: m.weekPhotoBonus,
          weekLiveBonus: m.weekLiveBonus,
          weekPoints: m.weekPoints,
          currentStreak: m.currentStreak,
          currentMultiplier: m.currentMultiplier,
          liveTimerDoc: m.liveTimerDoc,
        })),
        recentWeekRows,
        studyRoomEvents,
      };

      setCachedRankingSnapshot(cacheKey, snapshot);
    }

    const assignRanks = <T extends { weekPoints: number }>(list: T[]) => {
      const sorted = [...list].sort((a, b) => b.weekPoints - a.weekPoints);
      let currentRank = 1;
      let prevPoints = -1;
      return sorted.map((m, index) => {
        if (index === 0) {
          currentRank = 1;
          prevPoints = m.weekPoints;
        } else if (m.weekPoints < prevPoints) {
          currentRank = index + 1;
          prevPoints = m.weekPoints;
        }
        return { ...m, rank: currentRank };
      });
    };

    const visibleMembers = snapshot.memberRows.filter(
      (m) => !m.isOptedOut || m.studentId === currentStudentId
    );

    const rankedMembers = assignRanks(
      visibleMembers.map((m) => {
        const isMe = auth.role === 'student' && m.studentId === auth.studentId;
        let liveTimer: {
          status: 'running' | 'paused';
          elapsedSec: number;
          accumulatedSec: number;
          startedAt: string;
          resumedAt: string | null;
          isStale: boolean;
          isCapped: boolean;
          studyNote: string;
          studySpot?: StudySpot;
        } | null = null;

        if (m.liveTimerDoc) {
          const state = computeLiveTimerState(m.liveTimerDoc, nowMs);
          let hideStale = false;
          if (!isMe && state.isStale) {
            const hbMs = Date.parse(state.lastHeartbeatAt || state.startedAt);
            if (!Number.isNaN(hbMs) && nowMs - hbMs > LIVE_STALE_HIDE_AFTER_SEC * 1000) {
              hideStale = true;
            }
          }
          if (!hideStale) {
            liveTimer = {
              status: state.status,
              elapsedSec: state.elapsedSec,
              accumulatedSec: state.accumulatedSec,
              startedAt: state.startedAt,
              resumedAt: state.resumedAt,
              isStale: state.isStale,
              isCapped: state.isCapped,
              studyNote: state.studyNote,
              ...(state.studySpot ? { studySpot: state.studySpot } : {}),
            };
          }
        }

        return {
          studentId: m.studentId,
          displayName: m.displayName,
          color: m.color,
          icon: m.icon,
          avatarUrl: m.avatarUrl,
          avatarConfig: m.avatarConfig,
          deskConfig: m.deskConfig,
          weekMinutes: m.weekMinutes,
          weekStreakBonus: m.weekStreakBonus,
          weekPhotoBonus: m.weekPhotoBonus,
          weekLiveBonus: m.weekLiveBonus,
          weekPoints: m.weekPoints,
          currentStreak: m.currentStreak,
          currentMultiplier: m.currentMultiplier,
          isMe,
          isOptedOut: m.isOptedOut,
          liveTimer,
        };
      })
    );

    const topPoints = rankedMembers.length > 0 ? Math.max(...rankedMembers.map((m) => m.weekPoints), 0) : 0;
    const maxPoints = topPoints <= 100 ? 100 : Math.ceil(topPoints / 50) * 50;

    const recentWeeks = snapshot.recentWeekRows
      ? snapshot.recentWeekRows.map((row) => {
          const weekVisible = row.entries.filter(
            (e) => !e.isOptedOut || e.studentId === currentStudentId
          );
          const weekRanking = assignRanks(
            weekVisible.map((e) => ({
              ...e,
              isMe: auth.role === 'student' && e.studentId === auth.studentId,
            }))
          );
          const totalPoints = weekRanking.reduce((sum, m) => sum + m.weekPoints, 0);
          const top = weekRanking[0] && weekRanking[0].weekPoints > 0 ? weekRanking[0] : null;
          const tiedWinners = top
            ? weekRanking.filter((m) => m.rank === 1 && m.weekPoints === top.weekPoints).length > 1
            : false;
          const me = weekRanking.find((m) => m.isMe);
          const myTied =
            me && me.weekPoints > 0
              ? weekRanking.filter((m) => m.rank === me.rank).length > 1
              : false;
          return {
            weekStart: row.weekStart,
            weekEnd: row.weekEnd,
            totalPoints,
            participantCount: weekRanking.length,
            winner: top
              ? {
                  studentId: top.studentId,
                  displayName: top.displayName,
                  color: top.color,
                  avatarUrl: top.avatarUrl,
                  weekPoints: top.weekPoints,
                  isTied: tiedWinners,
                }
              : null,
            myRank: me && me.weekPoints > 0 ? me.rank : undefined,
            myPoints: me ? me.weekPoints : undefined,
            myTied,
          };
        })
      : undefined;

    const parseGoal = (raw: unknown, min: number, max: number): number | null =>
      typeof raw === 'number' && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null;

    const weeklyGoalMinutes =
      parseGoal(userGoalMinutesRaw, 30, 1800) ??
      parseGoal(snapshot.groupWeeklyGoalMinutes, 30, 1800) ??
      120;
    const weeklyGoalPoints =
      parseGoal(userGoalPointsRaw, 30, 2000) ??
      parseGoal(snapshot.groupWeeklyGoalPoints, 30, 2000) ??
      100;

    const optedOutIds = new Set(
      snapshot.memberRows.filter((m) => m.isOptedOut).map((m) => m.studentId)
    );
    const visibleStudyRoomEvents = (snapshot.studyRoomEvents || []).filter(
      (ev) => !optedOutIds.has(ev.studentId) || ev.studentId === currentStudentId
    );

    return json({
      serverNow,
      group: {
        id: groupId,
        name: snapshot.groupName,
        inviteCode: auth.role === 'teacher' ? snapshot.inviteCode : undefined,
        weeklyGoalMinutes,
        weeklyGoalPoints,
      },
      period,
      rangeStart,
      rangeEnd,
      isWeeklyMode,
      targetWeekStart,
      currentWeekStart,
      isCurrentWeek,
      maxPoints,
      members: rankedMembers,
      studyRoomEvents: visibleStudyRoomEvents,
      ...(recentWeeks !== undefined ? { recentWeeks } : {}),
      currentUser: {
        role: auth.role,
        studentId: currentStudentId,
        rankingOptOut: studentOptOut,
        weeklyGoalMinutes,
        weeklyGoalPoints,
      },
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('ランキングを取得できませんでした: ' + (error instanceof Error ? error.message : 'Unknown error'), 500);
  }
}

/**
 * グループ操作:
 * - create-group: 先生が新規グループ作成
 * - join-group: 招待コードでグループに参加
 * - toggle-opt-out: 生徒本人のランキングオプトアウト切り替え
 */
export async function POST(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);

  const db = database();
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respondError('リクエストの形式が正しくありません', 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    // 1. オプトアウト切り替え (生徒本人のみ)
    if (action === 'toggle-opt-out') {
      if (auth.role !== 'student') return respondError('生徒のみ変更できます', 403);
      const optOut = Boolean(body.optOut);
      await db.collection('students').doc(auth.studentId).update({
        rankingOptOut: optOut,
        updatedAt: new Date().toISOString(),
      });
      await syncGroupLiveStudentMeta(db, auth.teacherId || 'default-teacher', auth.studentId, {
        rankingOptOut: optOut,
      });
      invalidateRankingCache();
      return json({ success: true, rankingOptOut: optOut });
    }

    // 2. 招待コードで参加
    if (action === 'join-group') {
      const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : '';
      if (!inviteCode) return respondError('招待コードを入力してください', 400);

      const groupQuery = await db.collection('groups').where('inviteCode', '==', inviteCode).limit(1).get();
      if (groupQuery.empty) return respondError('招待コードが見つかりません', 404);

      const targetGroup = groupQuery.docs[0];
      const groupId = targetGroup.id;

      // メンバー数チェック
      const membersSnap = await db.collection('groups').doc(groupId).collection('members').get();
      if (membersSnap.size >= MAX_MEMBERS_PER_GROUP) {
        return respondError(`グループの定員（最大${MAX_MEMBERS_PER_GROUP}人）に達しています`, 400);
      }

      const studentId = auth.role === 'student' ? auth.studentId : typeof body.studentId === 'string' ? body.studentId : '';
      if (!studentId) return respondError('対象の生徒IDが指定されていません', 400);

      const studentDoc = await db.collection('students').doc(studentId).get();
      if (!studentDoc.exists) return respondError('生徒が見つかりません', 404);
      const studentData = studentDoc.data() || {};

      await db.collection('groups').doc(groupId).collection('members').doc(studentId).set({
        studentId,
        teacherId: studentData.teacherId || 'default-teacher',
        displayName: studentData.displayName || studentData.name || '生徒',
        color: studentData.color || '#0F6F65',
        icon: studentData.icon || 'book',
        status: 'active',
        joinedAt: new Date().toISOString(),
      });

      invalidateRankingCache();
      return json({ success: true, groupId });
    }

    // 3. 新規グループ作成（先生のみ）
    if (action === 'create-group') {
      if (auth.role !== 'teacher') return respondError('先生のみグループを作成できます', 403);
      const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : '新しいレースグループ';
      const newGroupId = `group-${crypto.randomBytes(6).toString('hex')}`;
      const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();

      const newGroupData = {
        name,
        teacherId: auth.teacherId,
        inviteCode,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await db.collection('groups').doc(newGroupId).set(newGroupData);
      invalidateRankingCache();
      return json({ success: true, group: { id: newGroupId, ...newGroupData } });
    }

    // 4. 個人の週間目標（時間・ポイント）を更新
    if (action === 'update-goal') {
      const updates: Record<string, unknown> = {
        updatedAt: new Date().toISOString(),
      };

      if (body.weeklyGoalMinutes !== undefined) {
        const mins = Number(body.weeklyGoalMinutes);
        if (!Number.isInteger(mins) || mins < 30 || mins > 1800) {
          return respondError('目標時間は30分〜30時間（1800分）の範囲で指定してください', 400);
        }
        updates.weeklyGoalMinutes = mins;
      }

      if (body.weeklyGoalPoints !== undefined) {
        const pts = Number(body.weeklyGoalPoints);
        if (!Number.isInteger(pts) || pts < 30 || pts > 2000) {
          return respondError('目標ポイントは30〜2000ptの範囲で指定してください', 400);
        }
        updates.weeklyGoalPoints = pts;
      }

      if (updates.weeklyGoalMinutes === undefined && updates.weeklyGoalPoints === undefined) {
        return respondError('変更する目標値を指定してください', 400);
      }

      const targetRef =
        auth.role === 'student'
          ? db.collection('students').doc(auth.studentId)
          : db.collection('settings').doc('teacher');
      await targetRef.set(updates, { merge: true });

      invalidateRankingCache();
      return json({
        success: true,
        weeklyGoalMinutes: updates.weeklyGoalMinutes,
        weeklyGoalPoints: updates.weeklyGoalPoints,
      });
    }

    return respondError('不明な操作です', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('操作に失敗しました', 503);
  }
}
