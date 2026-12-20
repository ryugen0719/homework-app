import { NextRequest, NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  computeLiveTimerState,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  GroupLiveEntry,
  GroupLiveStateDoc,
  LIVE_STALE_HIDE_AFTER_SEC,
  LiveTimerDoc,
  removeGroupLiveEntry,
  resolveTeacherGroupId,
  sanitizeStudyNote,
  sanitizeStudyRoomEvents,
  upsertGroupLiveEntry,
} from '../../../lib/homework-server';
import { invalidateRankingCache } from '../../../lib/server-cache';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
}

export type LiveMemberPayload = {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl: string;
  isMe: boolean;
  status: 'running' | 'paused';
  elapsedSec: number;
  accumulatedSec: number;
  startedAt: string;
  resumedAt: string | null;
  isStale: boolean;
  isCapped: boolean;
  studyNote: string;
};

function buildPayloadFromEntries(
  entries: Record<string, GroupLiveEntry>,
  myStudentId: string,
  nowMs: number
): {
  myTimer: ReturnType<typeof computeLiveTimerState> | null;
  liveMembers: LiveMemberPayload[];
} {
  let myTimer: ReturnType<typeof computeLiveTimerState> | null = null;
  const liveMembers: LiveMemberPayload[] = [];

  for (const [sid, entry] of Object.entries(entries)) {
    if (!entry || !entry.timer) continue;
    const isMe = sid === myStudentId;
    const state = computeLiveTimerState(entry.timer, nowMs);

    if (isMe) {
      myTimer = state;
    } else {
      if (entry.rankingOptOut || entry.suspended) continue;
      if (state.isStale) {
        const hbMs = Date.parse(state.lastHeartbeatAt || state.startedAt);
        if (!Number.isNaN(hbMs) && nowMs - hbMs > LIVE_STALE_HIDE_AFTER_SEC * 1000) {
          continue;
        }
      }
    }

    liveMembers.push({
      studentId: sid,
      displayName: entry.displayName || '生徒',
      color: entry.color || DEFAULT_STUDENT_COLORS[0],
      icon: entry.icon || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: entry.avatarUrl || '',
      isMe,
      status: state.status,
      elapsedSec: state.elapsedSec,
      accumulatedSec: state.accumulatedSec,
      startedAt: state.startedAt,
      resumedAt: state.resumedAt,
      isStale: state.isStale,
      isCapped: state.isCapped,
      studyNote: state.studyNote,
    });
  }

  liveMembers.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'running' ? -1 : 1;
    return b.elapsedSec - a.elapsedSec;
  });

  return { myTimer, liveMembers };
}

/**
 * 生徒のライブタイマー状態と、同グループ内で現在勉強中のメンバー一覧を取得
 * 認可境界: 勉強内容・写真・先生コメント・メモは一切返さない。
 */
export async function GET(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);
  if (auth.role !== 'student') return respondError('生徒のみ利用できます', 403);

  try {
    const db = database();
    const nowMs = Date.now();
    const serverNow = new Date(nowMs).toISOString();
    const teacherId = auth.teacherId || 'default-teacher';

    const groupId = await resolveTeacherGroupId(db, teacherId);

    if (groupId) {
      const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');
      const stateSnap = await stateRef.get();

      if (stateSnap.exists) {
        const data = (stateSnap.data() as Partial<GroupLiveStateDoc>) || {};
        const entries = data.entries && typeof data.entries === 'object' ? data.entries : {};
        const { myTimer, liveMembers } = buildPayloadFromEntries(entries, auth.studentId, nowMs);
        const optedOutIds = new Set(
          Object.entries(entries)
            .filter(([, entry]) => entry?.rankingOptOut || entry?.suspended)
            .map(([sid]) => sid)
        );
        const studyRoomEvents = sanitizeStudyRoomEvents(data.recentEvents).filter(
          (ev) => ev.studentId === auth.studentId || !optedOutIds.has(ev.studentId)
        );
        return json({
          serverNow,
          myTimer,
          liveMembers,
          studyRoomEvents,
        });
      }

      // 初回のみ既存コレクションから集約ドキュメントを構築
      const membersSnapshot = await db.collection('groups').doc(groupId).collection('members').get();
      const memberIds = new Set<string>();
      const memberDefaults = new Map<string, { displayName: string; color: string; icon: string }>();

      for (const doc of membersSnapshot.docs) {
        const d = doc.data() || {};
        if (d.status === 'suspended') continue;
        const sid = (d.studentId as string) || doc.id;
        memberIds.add(sid);
        memberDefaults.set(sid, {
          displayName: (d.displayName as string) || '生徒',
          color: (d.color as string) || DEFAULT_STUDENT_COLORS[0],
          icon: (d.icon as string) || DEFAULT_STUDENT_ICONS[0],
        });
      }
      memberIds.add(auth.studentId);

      const entries: Record<string, GroupLiveEntry> = {};
      await Promise.all(
        Array.from(memberIds).map(async (sid) => {
          const sRef = db.collection('students').doc(sid);
          const [sDoc, tDoc] = await Promise.all([
            sRef.get(),
            sRef.collection('liveTimer').doc('current').get(),
          ]);
          if (!tDoc.exists) return;
          const sData = sDoc.exists ? sDoc.data() || {} : {};
          const fallback = memberDefaults.get(sid);
          entries[sid] = {
            studentId: sid,
            displayName:
              (sData.displayName as string) || (sData.name as string) || fallback?.displayName || '生徒',
            color: (sData.color as string) || fallback?.color || DEFAULT_STUDENT_COLORS[0],
            icon: (sData.icon as string) || fallback?.icon || DEFAULT_STUDENT_ICONS[0],
            avatarUrl: (sData.avatarUrl as string) || '',
            rankingOptOut: Boolean(sData.rankingOptOut),
            suspended: sData.status === 'suspended',
            timer: tDoc.data() as LiveTimerDoc,
          };
        })
      );

      await stateRef
        .set({
          version: 1,
          updatedAt: serverNow,
          entries,
        } satisfies GroupLiveStateDoc)
        .catch(() => undefined);

      const { myTimer, liveMembers } = buildPayloadFromEntries(entries, auth.studentId, nowMs);
      return json({
        serverNow,
        myTimer,
        liveMembers,
      });
    }

    // グループ未作成時の軽量フォールバック（自分のドキュメントのみ）
    const myStudentRef = db.collection('students').doc(auth.studentId);
    const [myStudentDoc, myTimerDoc] = await Promise.all([
      myStudentRef.get(),
      myStudentRef.collection('liveTimer').doc('current').get(),
    ]);
    const myStudentData = myStudentDoc.exists ? myStudentDoc.data() || {} : {};
    const myTimer = myTimerDoc.exists
      ? computeLiveTimerState(myTimerDoc.data() as LiveTimerDoc, nowMs)
      : null;

    const liveMembers: LiveMemberPayload[] = myTimer
      ? [
          {
            studentId: auth.studentId,
            displayName: (myStudentData.displayName as string) || (myStudentData.name as string) || '生徒',
            color: (myStudentData.color as string) || DEFAULT_STUDENT_COLORS[0],
            icon: (myStudentData.icon as string) || DEFAULT_STUDENT_ICONS[0],
            avatarUrl: (myStudentData.avatarUrl as string) || '',
            isMe: true,
            status: myTimer.status,
            elapsedSec: myTimer.elapsedSec,
            accumulatedSec: myTimer.accumulatedSec,
            startedAt: myTimer.startedAt,
            resumedAt: myTimer.resumedAt,
            isStale: myTimer.isStale,
            isCapped: myTimer.isCapped,
            studyNote: myTimer.studyNote,
          },
        ]
      : [];

    return json({
      serverNow,
      myTimer,
      liveMembers,
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('ライブ状態を取得できませんでした', 503);
  }
}

/**
 * 生徒本人のライブタイマー操作
 * action: start | pause | resume | heartbeat | prepare-finish | cancel
 */
export async function POST(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);
  if (auth.role !== 'student') return respondError('生徒のみ操作できます', 403);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respondError('リクエスト形式を確認してください', 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const db = database();
  const timerRef = db.collection('students').doc(auth.studentId).collection('liveTimer').doc('current');
  const teacherId = auth.teacherId || 'default-teacher';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    if (action === 'start') {
      const studyNote = sanitizeStudyNote(body.studyNote);
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(timerRef);
        if (snap.exists && !body.force) {
          const existingDoc = snap.data() as LiveTimerDoc;
          return {
            doc: existingDoc,
            state: computeLiveTimerState(existingDoc, nowMs),
            created: false,
          };
        }
        const doc: LiveTimerDoc = {
          status: 'running',
          startedAt: nowIso,
          resumedAt: nowIso,
          accumulatedSec: 0,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          autoPausedReason: null,
          offlineSince: null,
          studyNote: studyNote || null,
        };
        tx.set(timerRef, doc);
        return { doc, state: computeLiveTimerState(doc, nowMs), created: true };
      });
      await upsertGroupLiveEntry(
        db,
        teacherId,
        auth.studentId,
        outcome.doc,
        undefined,
        outcome.created ? 'enter' : undefined
      ).catch(() => undefined);
      invalidateRankingCache();
      return json({ serverNow: nowIso, myTimer: outcome.state });
    }

    if (action === 'pause' || action === 'prepare-finish') {
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(timerRef);
        if (!snap.exists) return null;
        const raw = snap.data() as LiveTimerDoc;
        const current = computeLiveTimerState(raw, nowMs);
        const doc: LiveTimerDoc = {
          status: 'paused',
          startedAt: current.startedAt,
          resumedAt: null,
          accumulatedSec: current.elapsedSec,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          autoPausedReason: null,
          offlineSince: null,
          studyNote: sanitizeStudyNote(raw.studyNote) || null,
        };
        tx.set(timerRef, doc);
        return { doc, state: computeLiveTimerState(doc, nowMs) };
      });

      if (!outcome) {
        return json({ serverNow: nowIso, myTimer: null, flooredMinutes: 0 });
      }

      await upsertGroupLiveEntry(
        db,
        teacherId,
        auth.studentId,
        outcome.doc,
        undefined,
        action === 'pause' ? 'pause' : undefined
      ).catch(() => undefined);
      invalidateRankingCache();

      return json({
        serverNow: nowIso,
        myTimer: outcome.state,
        totalSec: outcome.state.elapsedSec,
        flooredMinutes: Math.floor(outcome.state.elapsedSec / 60),
        startedAt: outcome.state.startedAt,
        endedAt: nowIso,
      });
    }

    if (action === 'resume') {
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(timerRef);
        if (!snap.exists) return null;
        const raw = snap.data() as LiveTimerDoc;
        const current = computeLiveTimerState(raw, nowMs);
        const studyNote = sanitizeStudyNote(raw.studyNote) || null;
        if (current.isCapped) {
          const doc: LiveTimerDoc = {
            status: 'paused',
            startedAt: current.startedAt,
            resumedAt: null,
            accumulatedSec: current.elapsedSec,
            lastHeartbeatAt: nowIso,
            updatedAt: nowIso,
            studyNote,
          };
          tx.set(timerRef, doc);
          return { doc, state: computeLiveTimerState(doc, nowMs), resumed: false };
        }
        const doc: LiveTimerDoc = {
          status: 'running',
          startedAt: current.startedAt,
          resumedAt: nowIso,
          accumulatedSec: current.elapsedSec,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          autoPausedReason: null,
          offlineSince: null,
          studyNote,
        };
        tx.set(timerRef, doc);
        return { doc, state: computeLiveTimerState(doc, nowMs), resumed: true };
      });
      if (outcome) {
        await upsertGroupLiveEntry(
          db,
          teacherId,
          auth.studentId,
          outcome.doc,
          undefined,
          outcome.resumed ? 'resume' : undefined
        ).catch(() => undefined);
        invalidateRankingCache();
      }
      return json({ serverNow: nowIso, myTimer: outcome?.state ?? null });
    }

    if (action === 'update-note') {
      const studyNote = sanitizeStudyNote(body.studyNote);
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(timerRef);
        if (!snap.exists) return null;
        const raw = snap.data() as LiveTimerDoc;
        const updatedDoc: LiveTimerDoc = {
          ...raw,
          studyNote: studyNote || null,
          updatedAt: nowIso,
        };
        tx.update(timerRef, {
          studyNote: studyNote || null,
          updatedAt: nowIso,
        });
        return { doc: updatedDoc, state: computeLiveTimerState(updatedDoc, nowMs) };
      });
      if (outcome) {
        await upsertGroupLiveEntry(db, teacherId, auth.studentId, outcome.doc).catch(() => undefined);
        invalidateRankingCache();
      }
      return json({ serverNow: nowIso, myTimer: outcome?.state ?? null });
    }

    if (action === 'heartbeat') {
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(timerRef);
        if (!snap.exists) return null;
        const raw = snap.data() as LiveTimerDoc;
        const current = computeLiveTimerState(raw, nowMs);
        if (current.status === 'running') {
          const updatedDoc: LiveTimerDoc = {
            ...raw,
            lastHeartbeatAt: nowIso,
            updatedAt: nowIso,
          };
          tx.update(timerRef, {
            lastHeartbeatAt: nowIso,
            updatedAt: nowIso,
          });
          return { doc: updatedDoc, state: { ...current, lastHeartbeatAt: nowIso }, autoPaused: false };
        }
        if (raw.status === 'running' && (current.isStale || current.isCapped)) {
          const doc: LiveTimerDoc = {
            status: 'paused',
            startedAt: current.startedAt,
            resumedAt: null,
            accumulatedSec: current.elapsedSec,
            lastHeartbeatAt: current.isStale ? (current.offlineSince || raw.lastHeartbeatAt) : nowIso,
            updatedAt: nowIso,
            autoPausedReason: current.isStale ? 'stale' : 'capped',
            offlineSince: current.isStale ? (current.offlineSince || raw.lastHeartbeatAt) : null,
            studyNote: sanitizeStudyNote(raw.studyNote) || null,
          };
          tx.set(timerRef, doc);
          return { doc, state: computeLiveTimerState(doc, nowMs), autoPaused: true };
        }
        return { doc: null as LiveTimerDoc | null, state: current, autoPaused: false };
      });

      if (outcome?.doc) {
        await upsertGroupLiveEntry(db, teacherId, auth.studentId, outcome.doc).catch(() => undefined);
        if (outcome.autoPaused) {
          invalidateRankingCache();
        }
      }
      return json({ serverNow: nowIso, myTimer: outcome?.state ?? null });
    }

    if (action === 'cancel') {
      await timerRef.delete();
      await removeGroupLiveEntry(db, teacherId, auth.studentId, { recordLeaveEvent: true });
      invalidateRankingCache();
      return json({ serverNow: nowIso, myTimer: null });
    }

    return respondError('不明な操作です', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('ライブタイマーの更新に失敗しました', 503);
  }
}
