import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  computeLiveTimerState,
  computeStudyQuestPresenceState,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  type GroupLiveEntry,
  type GroupLiveStateDoc,
  LIVE_MAX_SESSION_SEC,
  LIVE_STALE_HIDE_AFTER_SEC,
  type LiveTimerDoc,
  type LiveTimerPhase,
  type LiveTimerSourceApp,
  removeGroupLiveEntry,
  resolveUserGroupId,
  sanitizeIsoTimestamp,
  sanitizeLivePhase,
  sanitizeLivePreset,
  sanitizeLiveSourceApp,
  sanitizeStudyNote,
  sanitizeStudyRoomEvents,
  type StudyQuestPresenceDoc,
  type StudyRoomEvent,
  upsertGroupLiveEntry,
} from './homework-server';
import { invalidateRankingCache } from './server-cache';
import { isRestSpot, sanitizeStudySpot, type StudySpot } from './study-desk';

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
  studySpot?: StudySpot;
  sourceApp?: LiveTimerSourceApp;
  phase?: LiveTimerPhase;
  preset?: string;
  targetEndAt?: string | null;
};

export type LiveStateResponse = {
  serverNow: string;
  myTimer: ReturnType<typeof computeLiveTimerState> | null;
  liveMembers: LiveMemberPayload[];
  studyRoomEvents: StudyRoomEvent[];
  groupName?: string;
};

export function resolveSyncStateEventType(
  prev: LiveTimerDoc | null,
  nextStatus: 'running' | 'paused'
): 'enter' | 'pause' | 'resume' | undefined {
  if (!prev) return 'enter';
  if (prev.status === 'running' && nextStatus === 'paused') return 'pause';
  if (prev.status === 'paused' && nextStatus === 'running') return 'resume';
  return undefined;
}

export function buildLivePayloadFromEntries(
  entries: Record<string, GroupLiveEntry>,
  myStudentId: string,
  nowMs: number,
  studyQuestPresence?: Record<string, StudyQuestPresenceDoc>
): {
  myTimer: ReturnType<typeof computeLiveTimerState> | null;
  liveMembers: LiveMemberPayload[];
} {
  let myTimer: ReturnType<typeof computeLiveTimerState> | null = null;
  const liveMembers: LiveMemberPayload[] = [];
  const emittedStudentIds = new Set<string>();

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

    emittedStudentIds.add(sid);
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
      ...(state.studySpot ? { studySpot: state.studySpot } : {}),
      ...(state.sourceApp ? { sourceApp: state.sourceApp } : {}),
      ...(state.phase ? { phase: state.phase } : {}),
      ...(state.preset ? { preset: state.preset } : {}),
      ...(state.targetEndAt !== undefined ? { targetEndAt: state.targetEndAt } : {}),
    });
  }

  // Emit non-stale one-way Study Quest presence ONLY when studynote timer is absent.
  // Never populate myTimer from Study Quest presence.
  if (studyQuestPresence && typeof studyQuestPresence === 'object') {
    for (const [sid, doc] of Object.entries(studyQuestPresence)) {
      if (!doc || emittedStudentIds.has(sid) || entries[sid]?.timer) continue;
      const isMe = sid === myStudentId;
      if (!isMe && (doc.rankingOptOut || doc.suspended)) continue;
      const presenceState = computeStudyQuestPresenceState(doc, nowMs);
      if (!presenceState) continue;

      emittedStudentIds.add(sid);
      liveMembers.push({
        studentId: sid,
        displayName: doc.displayName || '生徒',
        color: doc.color || DEFAULT_STUDENT_COLORS[0],
        icon: doc.icon || DEFAULT_STUDENT_ICONS[0],
        avatarUrl: doc.avatarUrl || '',
        isMe,
        status: presenceState.status,
        elapsedSec: presenceState.elapsedSec,
        accumulatedSec: presenceState.accumulatedSec,
        startedAt: presenceState.startedAt,
        resumedAt: presenceState.resumedAt,
        isStale: presenceState.isStale,
        isCapped: presenceState.isCapped,
        studyNote: presenceState.studyNote,
        studySpot: presenceState.studySpot,
        sourceApp: presenceState.sourceApp,
      });
    }
  }

  liveMembers.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'running' ? -1 : 1;
    return b.elapsedSec - a.elapsedSec;
  });

  return { myTimer, liveMembers };
}

export async function setStudyQuestPresence(
  db: Firestore,
  params: {
    studentId: string;
    groupId?: string;
    teacherId?: string;
    displayName: string;
    color: string;
    icon: string;
    avatarUrl: string;
    rankingOptOut: boolean;
    active: boolean;
    accumulatedSec?: number;
    startedAt?: string | null;
    resumedAt?: string | null;
    subject?: string;
  }
): Promise<string> {
  const nowIso = new Date().toISOString();
  const groupId = params.groupId || (await resolveUserGroupId(db, params.studentId));
  if (!groupId) return nowIso;

  const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');
  const studentId = params.studentId;

  if (!params.active) {
    const snap = await stateRef.get();
    if (snap.exists) {
      await stateRef.update({
        updatedAt: nowIso,
        [`studyQuestPresence.${studentId}`]: FieldValue.delete(),
      });
      invalidateRankingCache();
    }
    return nowIso;
  }

  const clampedAccumulated = Math.max(
    0,
    Math.min(12 * 60 * 60, Math.floor(Number(params.accumulatedSec) || 0))
  );
  const resumedAt = sanitizeIsoTimestamp(params.resumedAt) || nowIso;
  const startedAt = sanitizeIsoTimestamp(params.startedAt) || resumedAt;
  const subject =
    typeof params.subject === 'string'
      ? Array.from(params.subject.replace(/[\u0000-\u001F\u007F]/g, '').trim())
          .slice(0, 40)
          .join('')
      : '';

  const presenceDoc: StudyQuestPresenceDoc = {
    studentId,
    displayName: params.displayName || '生徒',
    color: params.color || DEFAULT_STUDENT_COLORS[0],
    icon: params.icon || DEFAULT_STUDENT_ICONS[0],
    avatarUrl: params.avatarUrl || '',
    rankingOptOut: Boolean(params.rankingOptOut),
    suspended: false,
    accumulatedSec: clampedAccumulated,
    startedAt,
    resumedAt,
    subject,
    updatedAt: nowIso,
  };

  const snap = await stateRef.get();
  if (!snap.exists) {
    await stateRef.set(
      {
        version: 1,
        updatedAt: nowIso,
        entries: {},
        recentEvents: [],
        studyQuestPresence: {
          [studentId]: presenceDoc,
        },
      } satisfies GroupLiveStateDoc,
      { merge: true }
    );
  } else {
    await stateRef.update({
      updatedAt: nowIso,
      [`studyQuestPresence.${studentId}`]: presenceDoc,
    });
  }

  invalidateRankingCache();
  return nowIso;
}

export async function clearStudyQuestPresence(
  db: Firestore,
  studentId: string
): Promise<void> {
  const trimmedId = studentId.trim();
  if (!trimmedId) return;
  const groupId = await resolveUserGroupId(db, trimmedId);
  if (!groupId) return;
  const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');
  const snap = await stateRef.get();
  if (!snap.exists) return;
  await stateRef.update({
    updatedAt: new Date().toISOString(),
    [`studyQuestPresence.${trimmedId}`]: FieldValue.delete(),
  });
  invalidateRankingCache();
}

/**
 * 生徒のライブタイマー状態と、同グループ内で現在勉強中のメンバー一覧を取得
 * 認可境界: 勉強内容・写真・先生コメント・メモは一切返さない。
 */
export async function getLiveStateForStudent(
  db: Firestore,
  params: { studentId: string; groupId?: string; teacherId?: string }
): Promise<LiveStateResponse> {
  const nowMs = Date.now();
  const serverNow = new Date(nowMs).toISOString();
  const studentId = params.studentId;
  const groupId = params.groupId || (await resolveUserGroupId(db, studentId));

  if (groupId) {
    const groupRef = db.collection('groups').doc(groupId);
    const stateRef = groupRef.collection('state').doc('live');
    const [groupSnap, stateSnap] = await Promise.all([groupRef.get(), stateRef.get()]);
    const groupName =
      groupSnap.exists && typeof groupSnap.get('name') === 'string'
        ? (groupSnap.get('name') as string)
        : undefined;

    if (stateSnap.exists) {
      const data = (stateSnap.data() as Partial<GroupLiveStateDoc>) || {};
      const entries = data.entries && typeof data.entries === 'object' ? data.entries : {};
      const studyQuestPresence =
        data.studyQuestPresence && typeof data.studyQuestPresence === 'object'
          ? data.studyQuestPresence
          : undefined;
      const { myTimer, liveMembers } = buildLivePayloadFromEntries(
        entries,
        studentId,
        nowMs,
        studyQuestPresence
      );
      const optedOutIds = new Set(
        Object.entries(entries)
          .filter(([, entry]) => entry?.rankingOptOut || entry?.suspended)
          .map(([sid]) => sid)
      );
      const rawEvents = sanitizeStudyRoomEvents(data.recentEvents);
      // Events from members who already finished their timer are no longer in `entries`;
      // check their student docs so opted-out/suspended users do not reappear in recentEvents.
      const missingEventAuthorIds = Array.from(
        new Set(
          rawEvents
            .map((ev) => ev.studentId)
            .filter((sid) => sid && sid !== studentId && !entries[sid])
        )
      );
      if (missingEventAuthorIds.length > 0) {
        const docs = await Promise.all(
          missingEventAuthorIds.map((sid) => db.collection('students').doc(sid).get())
        );
        docs.forEach((doc, idx) => {
          const sData = doc.exists ? doc.data() || {} : {};
          if (sData.rankingOptOut || sData.status === 'suspended') {
            optedOutIds.add(missingEventAuthorIds[idx]);
          }
        });
      }
      const studyRoomEvents = rawEvents.filter(
        (ev) => ev.studentId === studentId || !optedOutIds.has(ev.studentId)
      );
      return {
        serverNow,
        myTimer,
        liveMembers,
        studyRoomEvents,
        ...(groupName ? { groupName } : {}),
      };
    }

    // 初回のみ既存コレクションから集約ドキュメントを構築
    const membersSnapshot = await groupRef.collection('members').get();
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
    memberIds.add(studentId);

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

    const { myTimer, liveMembers } = buildLivePayloadFromEntries(entries, studentId, nowMs);
    return {
      serverNow,
      myTimer,
      liveMembers,
      studyRoomEvents: [],
      ...(groupName ? { groupName } : {}),
    };
  }

  // グループ未作成時の軽量フォールバック（自分のドキュメントのみ）
  const myStudentRef = db.collection('students').doc(studentId);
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
          studentId,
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
          ...(myTimer.studySpot ? { studySpot: myTimer.studySpot } : {}),
          ...(myTimer.sourceApp ? { sourceApp: myTimer.sourceApp } : {}),
          ...(myTimer.phase ? { phase: myTimer.phase } : {}),
          ...(myTimer.preset ? { preset: myTimer.preset } : {}),
          ...(myTimer.targetEndAt !== undefined ? { targetEndAt: myTimer.targetEndAt } : {}),
        },
      ]
    : [];

  return {
    serverNow,
    myTimer,
    liveMembers,
    studyRoomEvents: [],
  };
}

export type LiveMutationResult =
  | { ok: true; status: number; payload: Record<string, unknown> }
  | { ok: false; status: number; error: string };

/**
 * 生徒本人のライブタイマー操作（宿題ノート本体・Study Quest Relay 共通）
 * action: start | pause | resume | heartbeat | update-note | prepare-finish | sync-state | cancel
 */
export async function mutateLiveTimerForStudent(
  db: Firestore,
  params: {
    studentId: string;
    groupId?: string;
    teacherId?: string;
    body: Record<string, unknown>;
    defaultSourceApp: LiveTimerSourceApp;
  }
): Promise<LiveMutationResult> {
  const { studentId, body, defaultSourceApp } = params;
  const groupId = params.groupId || (await resolveUserGroupId(db, studentId));
  const action = typeof body.action === 'string' ? body.action : '';
  const timerRef = db.collection('students').doc(studentId).collection('liveTimer').doc('current');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const requestedSourceApp = sanitizeLiveSourceApp(body.sourceApp) || defaultSourceApp;

  if (action === 'start') {
    const studyNote = sanitizeStudyNote(body.studyNote);
    const studySpot = sanitizeStudySpot(body.studySpot) || 'communal';
    const phase = sanitizeLivePhase(body.phase);
    const preset = sanitizeLivePreset(body.preset);
    const targetEndAt = body.targetEndAt !== undefined ? sanitizeIsoTimestamp(body.targetEndAt) : undefined;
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
      const rest = isRestSpot(studySpot);
      const doc: LiveTimerDoc = {
        status: rest ? 'paused' : 'running',
        startedAt: nowIso,
        resumedAt: rest ? null : nowIso,
        accumulatedSec: 0,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        autoPausedReason: null,
        offlineSince: null,
        studyNote: studyNote || null,
        studySpot,
        sourceApp: requestedSourceApp,
        ...(phase ? { phase } : {}),
        ...(preset ? { preset } : {}),
        ...(targetEndAt !== undefined ? { targetEndAt } : {}),
      };
      tx.set(timerRef, doc);
      return { doc, state: computeLiveTimerState(doc, nowMs), created: true };
    });
    await upsertGroupLiveEntry(
      db,
      groupId,
      studentId,
      outcome.doc,
      undefined,
      outcome.created ? 'enter' : undefined
    ).catch(() => undefined);
    invalidateRankingCache();
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome.state } };
  }

  if (action === 'pause' || action === 'prepare-finish') {
    const nextPhase = sanitizeLivePhase(body.phase);
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(timerRef);
      if (!snap.exists) return null;
      const raw = snap.data() as LiveTimerDoc;
      const current = computeLiveTimerState(raw, nowMs);
      const wasRunning = current.status === 'running';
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
        ...(sanitizeStudySpot(raw.studySpot) ? { studySpot: sanitizeStudySpot(raw.studySpot) } : {}),
        ...(sanitizeLiveSourceApp(raw.sourceApp) ? { sourceApp: sanitizeLiveSourceApp(raw.sourceApp) } : {}),
        ...(nextPhase ? { phase: nextPhase } : sanitizeLivePhase(raw.phase) ? { phase: sanitizeLivePhase(raw.phase) } : {}),
        ...(sanitizeLivePreset(raw.preset) ? { preset: sanitizeLivePreset(raw.preset) } : {}),
        ...(raw.targetEndAt !== undefined ? { targetEndAt: null } : {}),
      };
      tx.set(timerRef, doc);
      return { doc, state: computeLiveTimerState(doc, nowMs), wasRunning };
    });

    if (!outcome) {
      return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: null, flooredMinutes: 0 } };
    }

    await upsertGroupLiveEntry(
      db,
      groupId,
      studentId,
      outcome.doc,
      undefined,
      action === 'pause' && outcome.wasRunning ? 'pause' : undefined
    ).catch(() => undefined);
    invalidateRankingCache();

    return {
      ok: true,
      status: 200,
      payload: {
        serverNow: nowIso,
        myTimer: outcome.state,
        totalSec: outcome.state.elapsedSec,
        flooredMinutes: Math.floor(outcome.state.elapsedSec / 60),
        startedAt: outcome.state.startedAt,
        endedAt: nowIso,
      },
    };
  }

  if (action === 'resume') {
    const nextPhase = sanitizeLivePhase(body.phase);
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(timerRef);
      if (!snap.exists) return null;
      const raw = snap.data() as LiveTimerDoc;
      const current = computeLiveTimerState(raw, nowMs);
      const studyNote = sanitizeStudyNote(raw.studyNote) || null;
      const keptSourceApp = sanitizeLiveSourceApp(raw.sourceApp);
      const rawSpot = sanitizeStudySpot(raw.studySpot);
      const keptPreset = sanitizeLivePreset(raw.preset);
      const rawPhase = nextPhase || sanitizeLivePhase(raw.phase);
      if (current.isCapped) {
        const doc: LiveTimerDoc = {
          status: 'paused',
          startedAt: current.startedAt,
          resumedAt: null,
          accumulatedSec: current.elapsedSec,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          autoPausedReason: 'capped',
          offlineSince: null,
          studyNote,
          ...(rawSpot ? { studySpot: rawSpot } : {}),
          ...(keptSourceApp ? { sourceApp: keptSourceApp } : {}),
          ...(keptPreset ? { preset: keptPreset } : {}),
          ...(rawPhase ? { phase: rawPhase } : {}),
        };
        tx.set(timerRef, doc);
        return { doc, state: computeLiveTimerState(doc, nowMs), resumed: false };
      }
      // 休憩スポット（lounge / courtyard）からの再開時は勉強スポットへ戻す
      const keptSpot = rawSpot && isRestSpot(rawSpot) ? 'communal' : rawSpot;
      const keptPhase = rawPhase === 'rest' ? 'work' : rawPhase;
      const wasRunning = current.status === 'running';
      const keepRunningInterval = wasRunning && !(rawSpot && isRestSpot(rawSpot));
      const doc: LiveTimerDoc = {
        status: 'running',
        startedAt: current.startedAt,
        resumedAt: keepRunningInterval ? current.resumedAt : nowIso,
        accumulatedSec: keepRunningInterval ? current.accumulatedSec : current.elapsedSec,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        autoPausedReason: null,
        offlineSince: null,
        studyNote,
        ...(keptSpot ? { studySpot: keptSpot } : {}),
        ...(keptSourceApp ? { sourceApp: keptSourceApp } : {}),
        ...(keptPreset ? { preset: keptPreset } : {}),
        ...(keptPhase ? { phase: keptPhase } : {}),
      };
      tx.set(timerRef, doc);
      return { doc, state: computeLiveTimerState(doc, nowMs), resumed: !wasRunning };
    });
    if (outcome) {
      await upsertGroupLiveEntry(
        db,
        groupId,
        studentId,
        outcome.doc,
        undefined,
        outcome.resumed ? 'resume' : undefined
      ).catch(() => undefined);
      invalidateRankingCache();
    }
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome?.state ?? null } };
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
      await upsertGroupLiveEntry(db, groupId, studentId, outcome.doc).catch(() => undefined);
      invalidateRankingCache();
    }
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome?.state ?? null } };
  }

  if (action === 'update-spot') {
    const studySpot = sanitizeStudySpot(body.studySpot);
    if (!studySpot) {
      return { ok: false, status: 400, error: '勉強場所を確認してください' };
    }
    const rest = isRestSpot(studySpot);
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(timerRef);
      if (!snap.exists) return null;
      const raw = snap.data() as LiveTimerDoc;
      const current = computeLiveTimerState(raw, nowMs);
      const wasRunning = current.status === 'running';
      let nextStatus: 'running' | 'paused';
      let nextResumedAt: string | null;
      let eventType: 'pause' | 'resume' | undefined;

      if (rest) {
        nextStatus = 'paused';
        nextResumedAt = null;
        if (wasRunning) eventType = 'pause';
      } else if (current.isCapped) {
        nextStatus = 'paused';
        nextResumedAt = null;
      } else {
        nextStatus = 'running';
        // 一時停止中のタイマーを勉強場所へ移す場合は、ここで計測を再開する。
        nextResumedAt = nowIso;
        if (!wasRunning) eventType = 'resume';
      }

      const keepRunningInterval = wasRunning && nextStatus === 'running';
      const nextPhase =
        nextStatus === 'running' && sanitizeLivePhase(raw.phase) === 'rest'
          ? 'work'
          : sanitizeLivePhase(raw.phase);

      const updatedDoc: LiveTimerDoc = {
        ...raw,
        status: nextStatus,
        resumedAt: keepRunningInterval ? current.resumedAt : nextResumedAt,
        accumulatedSec: keepRunningInterval ? current.accumulatedSec : current.elapsedSec,
        studySpot,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        autoPausedReason: null,
        offlineSince: null,
        ...(nextPhase ? { phase: nextPhase } : {}),
        ...(raw.targetEndAt !== undefined && nextStatus === 'paused' ? { targetEndAt: null } : {}),
      };
      tx.set(timerRef, updatedDoc);
      return { doc: updatedDoc, state: computeLiveTimerState(updatedDoc, nowMs), eventType };
    });
    if (outcome) {
      await upsertGroupLiveEntry(
        db,
        groupId,
        studentId,
        outcome.doc,
        undefined,
        outcome.eventType
      ).catch(() => undefined);
      invalidateRankingCache();
    }
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome?.state ?? null } };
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
          ...(sanitizeStudySpot(raw.studySpot) ? { studySpot: sanitizeStudySpot(raw.studySpot) } : {}),
          ...(sanitizeLiveSourceApp(raw.sourceApp) ? { sourceApp: sanitizeLiveSourceApp(raw.sourceApp) } : {}),
          ...(sanitizeLivePhase(raw.phase) ? { phase: sanitizeLivePhase(raw.phase) } : {}),
          ...(sanitizeLivePreset(raw.preset) ? { preset: sanitizeLivePreset(raw.preset) } : {}),
        };
        tx.set(timerRef, doc);
        return { doc, state: computeLiveTimerState(doc, nowMs), autoPaused: true };
      }
      return { doc: null as LiveTimerDoc | null, state: current, autoPaused: false };
    });

    if (outcome?.doc) {
      await upsertGroupLiveEntry(db, groupId, studentId, outcome.doc).catch(() => undefined);
      if (outcome.autoPaused) {
        invalidateRankingCache();
      }
    }
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome?.state ?? null } };
  }

  if (action === 'sync-state') {
    const requestedStatus = body.status;
    if (requestedStatus !== 'running' && requestedStatus !== 'paused') {
      return { ok: false, status: 400, error: 'status は running または paused を指定してください' };
    }
    const rawAccumulated = Number(body.accumulatedSec);
    const clampedAccumulated = Number.isFinite(rawAccumulated)
      ? Math.max(0, Math.min(LIVE_MAX_SESSION_SEC, Math.floor(rawAccumulated)))
      : 0;
    const effectiveStatus: 'running' | 'paused' =
      clampedAccumulated >= LIVE_MAX_SESSION_SEC ? 'paused' : requestedStatus;
    const requestedStartedAt = sanitizeIsoTimestamp(body.startedAt);
    const requestedNote = body.studyNote !== undefined ? sanitizeStudyNote(body.studyNote) : undefined;
    const requestedPhase = sanitizeLivePhase(body.phase);
    const requestedPreset = sanitizeLivePreset(body.preset);
    const requestedTargetEndAt =
      body.targetEndAt !== undefined ? sanitizeIsoTimestamp(body.targetEndAt) : undefined;

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(timerRef);
      const prev = snap.exists ? (snap.data() as LiveTimerDoc) : null;
      const startedAt = requestedStartedAt || prev?.startedAt || nowIso;
      const studyNote =
        requestedNote !== undefined
          ? requestedNote || null
          : sanitizeStudyNote(prev?.studyNote) || null;
      const explicitSpot = sanitizeStudySpot(body.studySpot);
      const prevSpot = sanitizeStudySpot(prev?.studySpot);
      const studySpot: StudySpot = explicitSpot
        ? explicitSpot
        : effectiveStatus === 'running' && prevSpot && isRestSpot(prevSpot)
          ? 'communal'
          : prevSpot || 'communal';
      const resolvedStatus: 'running' | 'paused' =
        explicitSpot && isRestSpot(explicitSpot) ? 'paused' : effectiveStatus;
      const eventType = resolveSyncStateEventType(prev, resolvedStatus);
      const sourceApp =
        sanitizeLiveSourceApp(body.sourceApp) ||
        sanitizeLiveSourceApp(prev?.sourceApp) ||
        defaultSourceApp;
      const prevPhase = sanitizeLivePhase(prev?.phase);
      const phase =
        requestedPhase ||
        (resolvedStatus === 'running' && prevPhase === 'rest' ? 'work' : prevPhase);
      const preset = requestedPreset || sanitizeLivePreset(prev?.preset);
      const targetEndAt =
        requestedTargetEndAt !== undefined
          ? requestedTargetEndAt
          : prev?.targetEndAt !== undefined
            ? sanitizeIsoTimestamp(prev.targetEndAt)
            : null;
      const isCapped = clampedAccumulated >= LIVE_MAX_SESSION_SEC;

      const doc: LiveTimerDoc = {
        status: resolvedStatus,
        startedAt,
        resumedAt: resolvedStatus === 'running' ? nowIso : null,
        accumulatedSec: clampedAccumulated,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        autoPausedReason: isCapped ? 'capped' : null,
        offlineSince: null,
        studyNote,
        studySpot,
        sourceApp,
        ...(phase ? { phase } : {}),
        ...(preset ? { preset } : {}),
        targetEndAt: resolvedStatus === 'running' ? targetEndAt : null,
      };
      tx.set(timerRef, doc);
      return {
        doc,
        state: computeLiveTimerState(doc, nowMs),
        eventType,
        statusChanged: !prev || prev.status !== doc.status,
      };
    });

    await upsertGroupLiveEntry(
      db,
      groupId,
      studentId,
      outcome.doc,
      undefined,
      outcome.eventType
    ).catch(() => undefined);
    if (outcome.statusChanged) {
      invalidateRankingCache();
    }
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: outcome.state } };
  }

  if (action === 'cancel') {
    await timerRef.delete();
    await removeGroupLiveEntry(db, groupId, studentId, { recordLeaveEvent: true });
    invalidateRankingCache();
    return { ok: true, status: 200, payload: { serverNow: nowIso, myTimer: null } };
  }

  return { ok: false, status: 400, error: '不明な操作です' };
}
