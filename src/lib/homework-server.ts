import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import crypto from 'node:crypto';
import {
  calculateRangePointsSummary,
  calculateSavePointsBreakdown,
} from './points';
import {
  CUSTOM_SUBJECT_COLOR_OPTIONS,
  isValidSchoolLevel,
  isValidSubjectCategoryId,
  normalizeSubjectName,
  type CustomSubject,
  type SchoolLevel,
} from './subject-classifier';
import {
  FirestoreQuotaExceededError,
  isFirestoreQuotaError,
  quotaExceededResponse,
} from './firestore-quota';
import {
  getCachedAuth,
  getCachedUserGroupId,
  setCachedAuth,
  setCachedUserGroupId,
} from './server-cache';
import { readSessionFromRequest } from './auth-session';
import { sanitizeAvatarConfig, type VoxelAvatarConfig } from './avatar-config';
import { sanitizeStudySpot, type StudySpot } from './study-desk';

export type AppRole = 'teacher' | 'student';
export type StudySession = {
  id: string;
  content: string;
  subject?: string;
  minutes?: number;
  evidencePath?: string;
  createdAt?: string;
  updatedAt?: string;
  source?: 'manual' | 'live';
  startedAt?: string;
  endedAt?: string;
  syncOrigin?: 'homework' | 'studyquest';
  externalRecordId?: string;
  shareToBoard?: boolean;
};

export type SyncTombstoneDoc = {
  sessionId: string;
  date: string;
  deletedAt: string;
  linkedStudyQuestRecordId?: string;
};

const EXTERNAL_RECORD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function sanitizeExternalRecordId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return EXTERNAL_RECORD_ID_PATTERN.test(trimmed) ? trimmed : '';
}

export async function recordSyncTombstone(
  db: FirebaseFirestore.Firestore,
  studentId: string,
  sessionId: string,
  date: string,
  linkedStudyQuestRecordId?: string
): Promise<void> {
  if (!studentId || !sessionId || !validDate(date)) return;
  const safeExternalId = sanitizeExternalRecordId(linkedStudyQuestRecordId);
  const doc: SyncTombstoneDoc = {
    sessionId,
    date,
    deletedAt: new Date().toISOString(),
    ...(safeExternalId ? { linkedStudyQuestRecordId: safeExternalId } : {}),
  };
  await db
    .collection('students')
    .doc(studentId)
    .collection('syncTombstones')
    .doc(sessionId)
    .set(doc)
    .catch(() => undefined);
}

export type LiveTimerStatus = 'running' | 'paused';

export type StudyRoomEventType = 'enter' | 'pause' | 'resume' | 'leave';

export type StudyRoomEvent = {
  id: string;
  studentId: string;
  displayName: string;
  type: StudyRoomEventType;
  at: string;
};

export const MAX_STUDY_NOTE_LENGTH = 24;
export const MAX_STUDY_ROOM_EVENTS = 8;

export function sanitizeStudyNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) return '';
  return Array.from(cleaned).slice(0, MAX_STUDY_NOTE_LENGTH).join('');
}

export type LiveTimerSourceApp = 'homework' | 'studyquest';
export type LiveTimerPhase = 'work' | 'overtime' | 'rest';

export function sanitizeLiveSourceApp(raw: unknown): LiveTimerSourceApp | undefined {
  return raw === 'homework' || raw === 'studyquest' ? raw : undefined;
}

export function sanitizeLivePhase(raw: unknown): LiveTimerPhase | undefined {
  return raw === 'work' || raw === 'overtime' || raw === 'rest' ? raw : undefined;
}

export function sanitizeLivePreset(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return cleaned || undefined;
}

export function sanitizeIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export type LiveTimerDoc = {
  status: LiveTimerStatus;
  startedAt: string;
  resumedAt: string | null;
  accumulatedSec: number;
  lastHeartbeatAt: string;
  updatedAt: string;
  autoPausedReason?: 'stale' | 'capped' | null;
  offlineSince?: string | null;
  studyNote?: string | null;
  studySpot?: StudySpot;
  sourceApp?: LiveTimerSourceApp;
  phase?: LiveTimerPhase;
  preset?: string;
  targetEndAt?: string | null;
};

export const LIVE_HEARTBEAT_TIMEOUT_SEC = 2 * 60 * 60;
export const LIVE_STALE_HIDE_AFTER_SEC = LIVE_HEARTBEAT_TIMEOUT_SEC + 30 * 60;
export const LIVE_HEARTBEAT_GRACE_SEC = 60;
export const LIVE_MAX_SESSION_SEC = 4 * 60 * 60;

export function computeLiveTimerState(doc: LiveTimerDoc, nowMs: number) {
  const baseAccumulated = Math.max(0, Math.floor(Number(doc.accumulatedSec) || 0));
  const studyNote = sanitizeStudyNote(doc.studyNote);
  const studySpot = sanitizeStudySpot(doc.studySpot);
  const meta = {
    ...(studySpot ? { studySpot } : {}),
    ...(sanitizeLiveSourceApp(doc.sourceApp) ? { sourceApp: sanitizeLiveSourceApp(doc.sourceApp) } : {}),
    ...(sanitizeLivePhase(doc.phase) ? { phase: sanitizeLivePhase(doc.phase) } : {}),
    ...(sanitizeLivePreset(doc.preset) ? { preset: sanitizeLivePreset(doc.preset) } : {}),
    ...(doc.targetEndAt !== undefined ? { targetEndAt: sanitizeIsoTimestamp(doc.targetEndAt) } : {}),
  };

  if (doc.status !== 'running' || !doc.resumedAt) {
    const clamped = Math.min(LIVE_MAX_SESSION_SEC, baseAccumulated);
    const isStale = doc.autoPausedReason === 'stale';
    const isCapped = clamped >= LIVE_MAX_SESSION_SEC || doc.autoPausedReason === 'capped';
    return {
      status: 'paused' as LiveTimerStatus,
      elapsedSec: clamped,
      accumulatedSec: clamped,
      startedAt: doc.startedAt,
      resumedAt: null as string | null,
      lastHeartbeatAt: doc.lastHeartbeatAt,
      isStale,
      isCapped,
      autoPausedReason: (isStale ? 'stale' : isCapped ? 'capped' : null) as 'stale' | 'capped' | null,
      offlineSince: isStale ? (doc.offlineSince || doc.lastHeartbeatAt || null) : null,
      studyNote,
      ...meta,
    };
  }

  const resumedMs = Date.parse(doc.resumedAt);
  const offlineSinceIso = doc.lastHeartbeatAt || doc.resumedAt || doc.startedAt;
  const heartbeatMs = Date.parse(offlineSinceIso);
  if (Number.isNaN(resumedMs)) {
    const clamped = Math.min(LIVE_MAX_SESSION_SEC, baseAccumulated);
    return {
      status: 'paused' as LiveTimerStatus,
      elapsedSec: clamped,
      accumulatedSec: clamped,
      startedAt: doc.startedAt,
      resumedAt: null as string | null,
      lastHeartbeatAt: doc.lastHeartbeatAt,
      isStale: true,
      isCapped: clamped >= LIVE_MAX_SESSION_SEC,
      autoPausedReason: 'stale' as 'stale' | 'capped' | null,
      offlineSince: offlineSinceIso || null,
      studyNote,
      ...meta,
    };
  }

  const isStale =
    !Number.isNaN(heartbeatMs) &&
    nowMs - heartbeatMs > LIVE_HEARTBEAT_TIMEOUT_SEC * 1000;

  const effectiveEndMs = isStale
    ? Math.min(nowMs, heartbeatMs + LIVE_HEARTBEAT_GRACE_SEC * 1000)
    : nowMs;

  const deltaSec = Math.max(0, Math.floor((effectiveEndMs - resumedMs) / 1000));
  const rawTotal = baseAccumulated + deltaSec;
  const isCapped = rawTotal >= LIVE_MAX_SESSION_SEC;
  const elapsedSec = Math.min(LIVE_MAX_SESSION_SEC, rawTotal);

  if (isStale || isCapped) {
    return {
      status: 'paused' as LiveTimerStatus,
      elapsedSec,
      accumulatedSec: elapsedSec,
      startedAt: doc.startedAt,
      resumedAt: null as string | null,
      lastHeartbeatAt: doc.lastHeartbeatAt,
      isStale,
      isCapped,
      autoPausedReason: (isStale ? 'stale' : 'capped') as 'stale' | 'capped' | null,
      offlineSince: isStale ? offlineSinceIso : null,
      studyNote,
      ...meta,
    };
  }

  return {
    status: 'running' as LiveTimerStatus,
    elapsedSec,
    accumulatedSec: baseAccumulated,
    startedAt: doc.startedAt,
    resumedAt: doc.resumedAt,
    lastHeartbeatAt: doc.lastHeartbeatAt,
    isStale: false,
    isCapped: false,
    autoPausedReason: null as 'stale' | 'capped' | null,
    offlineSince: null as string | null,
    studyNote,
    ...meta,
  };
}

export type Student = {
  id: string;
  teacherId?: string;
  authUid?: string;
  email?: string;
  groupId?: string;
  onboardingCompleted?: boolean;
  name: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  token?: string;
  status: 'active' | 'suspended';
  rankingOptOut?: boolean;
  schoolLevel?: SchoolLevel;
  customSubjects?: CustomSubject[];
  pinnedSubjects?: string[];
  avatarConfig?: VoxelAvatarConfig;
  passwordHash?: string;
  passwordSalt?: string;
  passwordPlain?: string;
  createdAt: string;
  updatedAt: string;
};

export type AuthIdentity = {
  role: 'student';
  studentId: string;
  uid: string;
  email: string;
  groupId: string;
  teacherId?: string;
};

export type RankingGroup = {
  id: string;
  name: string;
  ownerId?: string;
  teacherId?: string;
  inviteCode?: string;
  inviteExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type GroupMember = {
  studentId: string;
  role?: 'owner' | 'member';
  teacherId?: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl?: string;
  status: 'active' | 'suspended';
  joinedAt: string;
};

export const MAX_STUDENTS_PER_TEACHER = 4;
export const MAX_MEMBERS_PER_GROUP = 4;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_STUDENT_COLORS = [
  '#0F6F65', // Teal (Primary)
  '#2563EB', // Blue
  '#D97706', // Amber
  '#7C3AED', // Purple
  '#E11D48', // Rose
  '#059669', // Emerald
  '#EA580C', // Orange
  '#DB2777', // Pink
];

export const DEFAULT_STUDENT_ICONS = [
  'book',
  'star',
  'rocket',
  'sparkles',
  'flame',
  'crown',
  'heart',
  'smile',
  'gamepad',
  'zap',
];

export function getAdminApp(): App {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) throw new Error('Firebase is not configured');
  return getApps()[0] || initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
}

export function database() {
  return getFirestore(getAdminApp());
}

export async function generateUniqueInviteCode(db: FirebaseFirestore.Firestore): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    }
    const existing = await db.collection('groups').where('inviteCode', '==', code).limit(1).get();
    if (existing.empty) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 8);
}

export async function createPersonalGroup(
  db: FirebaseFirestore.Firestore,
  member: {
    studentId: string;
    displayName: string;
    color?: string;
    icon?: string;
    avatarUrl?: string;
  }
): Promise<string> {
  const now = new Date().toISOString();
  const groupId = `group-${crypto.randomBytes(6).toString('hex')}`;
  const inviteCode = await generateUniqueInviteCode(db);
  const inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  const safeName = (member.displayName || 'マイ').trim().slice(0, 18);

  await db.collection('groups').doc(groupId).set({
    name: `${safeName}の自習室`,
    ownerId: member.studentId,
    inviteCode,
    inviteExpiresAt,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('groups').doc(groupId).collection('members').doc(member.studentId).set({
    studentId: member.studentId,
    role: 'owner',
    displayName: member.displayName || 'ユーザー',
    color: member.color || DEFAULT_STUDENT_COLORS[0],
    icon: member.icon || DEFAULT_STUDENT_ICONS[0],
    ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
    status: 'active',
    joinedAt: now,
  });

  await db.collection('students').doc(member.studentId).set(
    { groupId, updatedAt: now },
    { merge: true }
  );

  setCachedUserGroupId(member.studentId, groupId);
  return groupId;
}

export async function resolveUserGroupId(
  db: FirebaseFirestore.Firestore,
  studentId: string
): Promise<string> {
  const cached = getCachedUserGroupId(studentId);
  if (cached) return cached;

  const studentRef = db.collection('students').doc(studentId);
  const sDoc = await studentRef.get();
  const sData = sDoc.exists ? sDoc.data() || {} : {};
  const displayName = (sData.displayName as string) || (sData.name as string) || 'ユーザー';
  const color = (sData.color as string) || DEFAULT_STUDENT_COLORS[0];
  const icon = (sData.icon as string) || DEFAULT_STUDENT_ICONS[0];
  const avatarUrl = (sData.avatarUrl as string) || '';

  // 1. Existing groupId on student doc
  if (typeof sData.groupId === 'string' && sData.groupId) {
    const groupRef = db.collection('groups').doc(sData.groupId);
    const [groupSnap, memberSnap] = await Promise.all([
      groupRef.get(),
      groupRef.collection('members').doc(studentId).get(),
    ]);
    if (groupSnap.exists && memberSnap.exists && memberSnap.data()?.status !== 'suspended') {
      setCachedUserGroupId(studentId, sData.groupId);
      return sData.groupId;
    }
  }

  // 2. Legacy fallback via teacherId — pick best matching group instead of blind limit(1)
  const effectiveTeacherId =
    (typeof sData.teacherId === 'string' && sData.teacherId) ||
    (studentId === 'default-student' ? 'default-teacher' : '');
  if (effectiveTeacherId) {
    const legacyGroups = await db
      .collection('groups')
      .where('teacherId', '==', effectiveTeacherId)
      .get();
    if (!legacyGroups.empty) {
      const candidates = await Promise.all(
        legacyGroups.docs.map(async (gDoc) => {
          const membersSnap = await gDoc.ref.collection('members').get();
          const activeMembers = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended');
          const myMemberSnap = membersSnap.docs.find((d) => d.id === studentId);
          return {
            doc: gDoc,
            data: gDoc.data() || {},
            membersSnap,
            activeCount: activeMembers.length,
            hasMe: Boolean(myMemberSnap),
          };
        })
      );

      // Prefer groups where this student is already a member (largest active count first),
      // otherwise pick the largest non-full group.
      const existingMemberGroups = candidates
        .filter((c) => c.hasMe)
        .sort((a, b) => b.activeCount - a.activeCount);
      const joinableGroups = candidates
        .filter((c) => !c.hasMe && c.activeCount < MAX_MEMBERS_PER_GROUP)
        .sort((a, b) => b.activeCount - a.activeCount);
      const chosen = existingMemberGroups[0] || joinableGroups[0];

      if (chosen) {
        const legacyGroupId = chosen.doc.id;
        const legacyGroupData = chosen.data;
        const now = new Date().toISOString();

        if (!chosen.hasMe) {
          await chosen.doc.ref.collection('members').doc(studentId).set({
            studentId,
            role: !legacyGroupData.ownerId ? 'owner' : 'member',
            displayName,
            color,
            icon,
            ...(avatarUrl ? { avatarUrl } : {}),
            status: 'active',
            joinedAt: now,
          });
        }

        const groupPatch: Record<string, unknown> = {};
        if (!legacyGroupData.ownerId) {
          const earliest = [...chosen.membersSnap.docs].sort((a, b) =>
            String(a.data()?.joinedAt || '').localeCompare(String(b.data()?.joinedAt || ''))
          )[0];
          groupPatch.ownerId = earliest ? earliest.id : studentId;
        }
        if (!legacyGroupData.inviteCode) {
          groupPatch.inviteCode = await generateUniqueInviteCode(db);
          groupPatch.inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
        }
        if (Object.keys(groupPatch).length > 0) {
          groupPatch.updatedAt = now;
          await chosen.doc.ref.set(groupPatch, { merge: true });
        }

        await studentRef.set({ groupId: legacyGroupId, updatedAt: now }, { merge: true });
        setCachedUserGroupId(studentId, legacyGroupId);
        return legacyGroupId;
      }
    }
  }

  // 3. Create personal 1-person study room
  return createPersonalGroup(db, { studentId, displayName, color, icon, avatarUrl });
}

export async function getGroupMemberIds(
  db: FirebaseFirestore.Firestore,
  groupId: string
): Promise<string[]> {
  if (!groupId) return [];
  const snap = await db.collection('groups').doc(groupId).collection('members').get();
  return snap.docs
    .filter((doc) => doc.data()?.status !== 'suspended')
    .map((doc) => String(doc.data()?.studentId || doc.id));
}

export async function removeMemberFromGroup(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string
): Promise<void> {
  if (!groupId || !studentId) return;
  const groupRef = db.collection('groups').doc(groupId);
  const memberRef = groupRef.collection('members').doc(studentId);
  const liveRef = groupRef.collection('state').doc('live');
  const now = new Date().toISOString();

  await memberRef.delete().catch(() => undefined);
  await liveRef
    .update({
      [`entries.${studentId}`]: FieldValue.delete(),
      updatedAt: now,
    })
    .catch(() => undefined);

  const [groupSnap, remainingSnap] = await Promise.all([
    groupRef.get(),
    groupRef.collection('members').get(),
  ]);
  if (!groupSnap.exists) return;

  if (remainingSnap.empty) {
    await liveRef.delete().catch(() => undefined);
    await groupRef.delete().catch(() => undefined);
    return;
  }

  const groupData = groupSnap.data() || {};
  if (groupData.ownerId === studentId) {
    const nextOwnerDoc = [...remainingSnap.docs].sort((a, b) =>
      String(a.data()?.joinedAt || '').localeCompare(String(b.data()?.joinedAt || ''))
    )[0];
    if (nextOwnerDoc) {
      await groupRef.update({ ownerId: nextOwnerDoc.id, updatedAt: now }).catch(() => undefined);
      await nextOwnerDoc.ref.set({ role: 'owner' }, { merge: true }).catch(() => undefined);
    }
  }
}

export async function authenticate(request: Request): Promise<AuthIdentity | null> {
  const session = readSessionFromRequest(request);
  if (!session) return null;

  const cacheKey = session.uid;
  const cached = getCachedAuth(cacheKey);
  if (cached) return cached;

  try {
    const db = database();
    const authUserDoc = await db.collection('authUsers').doc(session.uid).get();
    const accountId =
      authUserDoc.exists && typeof authUserDoc.data()?.accountId === 'string' && authUserDoc.data()?.accountId
        ? (authUserDoc.data()?.accountId as string)
        : session.accountId;

    const studentDoc = await db.collection('students').doc(accountId).get();
    if (!studentDoc.exists) return null;
    const data = studentDoc.data() || {};
    if (data.status === 'suspended') return null;

    const groupId = await resolveUserGroupId(db, accountId);
    const identity: AuthIdentity = {
      role: 'student',
      studentId: accountId,
      uid: session.uid,
      email: (authUserDoc.data()?.email as string) || session.email,
      groupId,
      ...(typeof data.teacherId === 'string' && data.teacherId ? { teacherId: data.teacherId } : {}),
    };
    setCachedAuth(cacheKey, identity);
    return identity;
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      throw new FirestoreQuotaExceededError();
    }
    return null;
  }
}

export async function authenticateOrQuota(request: Request) {
  try {
    const auth = await authenticate(request);
    return { auth, quotaResponse: null };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return { auth: null, quotaResponse: quotaExceededResponse() };
    }
    throw error;
  }
}

export type GroupLiveEntry = {
  studentId: string;
  displayName: string;
  color: string;
  icon: string;
  avatarUrl: string;
  rankingOptOut: boolean;
  suspended: boolean;
  timer: LiveTimerDoc;
};

export type GroupLiveStateDoc = {
  version: 1;
  updatedAt: string;
  entries: Record<string, GroupLiveEntry>;
  recentEvents?: StudyRoomEvent[];
};

export function sanitizeStudyRoomEvents(raw: unknown): StudyRoomEvent[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<StudyRoomEventType>(['enter', 'pause', 'resume', 'leave']);
  const out: StudyRoomEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<StudyRoomEvent>;
    if (
      typeof rec.id === 'string' &&
      typeof rec.studentId === 'string' &&
      typeof rec.displayName === 'string' &&
      typeof rec.at === 'string' &&
      rec.type &&
      validTypes.has(rec.type)
    ) {
      out.push({
        id: rec.id,
        studentId: rec.studentId,
        displayName: rec.displayName,
        type: rec.type,
        at: rec.at,
      });
    }
    if (out.length >= MAX_STUDY_ROOM_EVENTS) break;
  }
  return out;
}

export async function upsertGroupLiveEntry(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  timer: LiveTimerDoc,
  profileOverride?: {
    displayName?: string;
    color?: string;
    icon?: string;
    avatarUrl?: string;
    rankingOptOut?: boolean;
    suspended?: boolean;
  },
  eventType?: 'enter' | 'pause' | 'resume'
): Promise<void> {
  if (!groupId) return;

  let displayName = profileOverride?.displayName;
  let color = profileOverride?.color;
  let icon = profileOverride?.icon;
  let avatarUrl = profileOverride?.avatarUrl;
  let rankingOptOut = profileOverride?.rankingOptOut;
  let suspended = profileOverride?.suspended;

  if (
    displayName === undefined ||
    color === undefined ||
    icon === undefined ||
    avatarUrl === undefined ||
    rankingOptOut === undefined ||
    suspended === undefined
  ) {
    const sDoc = await db.collection('students').doc(studentId).get();
    const sData = sDoc.exists ? sDoc.data() || {} : {};
    displayName = displayName ?? ((sData.displayName as string) || (sData.name as string) || 'ユーザー');
    color = color ?? ((sData.color as string) || DEFAULT_STUDENT_COLORS[0]);
    icon = icon ?? ((sData.icon as string) || DEFAULT_STUDENT_ICONS[0]);
    avatarUrl = avatarUrl ?? ((sData.avatarUrl as string) || '');
    rankingOptOut = rankingOptOut ?? Boolean(sData.rankingOptOut);
    suspended = suspended ?? sData.status === 'suspended';
  }

  const nowIso = new Date().toISOString();
  const entry: GroupLiveEntry = {
    studentId,
    displayName: displayName || 'ユーザー',
    color: color || DEFAULT_STUDENT_COLORS[0],
    icon: icon || DEFAULT_STUDENT_ICONS[0],
    avatarUrl: avatarUrl || '',
    rankingOptOut: Boolean(rankingOptOut),
    suspended: Boolean(suspended),
    timer,
  };

  const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');

  if (eventType && !entry.rankingOptOut && !entry.suspended) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(stateRef);
      const existingData = snap.exists ? (snap.data() as Partial<GroupLiveStateDoc>) : undefined;
      const prevEvents = sanitizeStudyRoomEvents(existingData?.recentEvents);
      const nextEvent: StudyRoomEvent = {
        id: crypto.randomUUID(),
        studentId,
        displayName: entry.displayName,
        type: eventType,
        at: nowIso,
      };
      const recentEvents = [nextEvent, ...prevEvents].slice(0, MAX_STUDY_ROOM_EVENTS);
      tx.set(
        stateRef,
        {
          version: 1,
          updatedAt: nowIso,
          entries: {
            [studentId]: entry,
          },
          recentEvents,
        },
        { merge: true }
      );
    });
    return;
  }

  await stateRef.set(
    {
      version: 1,
      updatedAt: nowIso,
      entries: {
        [studentId]: entry,
      },
    },
    { merge: true }
  );
}

export async function removeGroupLiveEntry(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  options?: { recordLeaveEvent?: boolean }
): Promise<void> {
  if (!groupId) return;

  const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');
  const nowIso = new Date().toISOString();

  if (options?.recordLeaveEvent) {
    await db
      .runTransaction(async (tx) => {
        const snap = await tx.get(stateRef);
        if (!snap.exists) return;
        const data = (snap.data() as Partial<GroupLiveStateDoc>) || {};
        const existingEntry = data.entries?.[studentId];
        const updates: Record<string, unknown> = {
          [`entries.${studentId}`]: FieldValue.delete(),
          updatedAt: nowIso,
        };
        if (existingEntry && !existingEntry.rankingOptOut && !existingEntry.suspended) {
          const prevEvents = sanitizeStudyRoomEvents(data.recentEvents);
          const leaveEvent: StudyRoomEvent = {
            id: crypto.randomUUID(),
            studentId,
            displayName: existingEntry.displayName || 'ユーザー',
            type: 'leave',
            at: nowIso,
          };
          updates.recentEvents = [leaveEvent, ...prevEvents].slice(0, MAX_STUDY_ROOM_EVENTS);
        }
        tx.update(stateRef, updates);
      })
      .catch(() => undefined);
    return;
  }

  await stateRef
    .update({
      [`entries.${studentId}`]: FieldValue.delete(),
      updatedAt: nowIso,
    })
    .catch(() => undefined);
}

export async function syncGroupLiveStudentMeta(
  db: FirebaseFirestore.Firestore,
  groupId: string,
  studentId: string,
  patch: Partial<{
    displayName: string;
    color: string;
    icon: string;
    avatarUrl: string;
    rankingOptOut: boolean;
    suspended: boolean;
  }>
): Promise<void> {
  if (!groupId) return;

  const stateRef = db.collection('groups').doc(groupId).collection('state').doc('live');
  const snap = await stateRef.get().catch(() => null);
  if (!snap?.exists) return;

  const data = snap.data() as Partial<GroupLiveStateDoc> | undefined;
  const existing = data?.entries?.[studentId];
  if (!existing) return;

  const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
  if (patch.displayName !== undefined) updates[`entries.${studentId}.displayName`] = patch.displayName;
  if (patch.color !== undefined) updates[`entries.${studentId}.color`] = patch.color;
  if (patch.icon !== undefined) updates[`entries.${studentId}.icon`] = patch.icon;
  if (patch.avatarUrl !== undefined) updates[`entries.${studentId}.avatarUrl`] = patch.avatarUrl;
  if (patch.rankingOptOut !== undefined) updates[`entries.${studentId}.rankingOptOut`] = patch.rankingOptOut;
  if (patch.suspended !== undefined) updates[`entries.${studentId}.suspended`] = patch.suspended;

  await stateRef.update(updates).catch(() => undefined);
}

export function weekStartFor(date: string) {
  const value = new Date(`${date}T12:00:00+09:00`);
  const offset = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - offset);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(value);
}

export function offsetDateJst(date: string, offsetDays: number): string {
  const d = new Date(`${date}T12:00:00+09:00`);
  d.setDate(d.getDate() + offsetDays);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(d);
}

export function validDate(date: unknown): date is string {
  if (typeof date !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const value = new Date(Date.UTC(year, month - 1, day));
  return value.getUTCFullYear() === year && value.getUTCMonth() === month - 1 && value.getUTCDate() === day;
}

export function sanitizeCustomSubjects(raw: unknown): CustomSubject[] {
  if (!Array.isArray(raw)) return [];
  const seenNames = new Set<string>();
  const result: CustomSubject[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? normalizeSubjectName(rec.name) : '';
    if (!name) continue;
    const key = name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const id =
      typeof rec.id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(rec.id)
        ? rec.id
        : `csub_${crypto.randomBytes(6).toString('hex')}`;
    const categoryId = isValidSubjectCategoryId(rec.categoryId) ? rec.categoryId : 'other';
    const color =
      typeof rec.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(rec.color)
        ? rec.color
        : CUSTOM_SUBJECT_COLOR_OPTIONS[result.length % CUSTOM_SUBJECT_COLOR_OPTIONS.length];

    result.push({ id, name, categoryId, color });
    if (result.length >= 20) break;
  }
  return result;
}

export function sanitizePinnedSubjects(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = normalizeSubjectName(item);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= 12) break;
  }
  return result;
}

export function sessionsFromDay(day: Record<string, unknown>): StudySession[] {
  if (!Array.isArray(day.sessions)) return [];
  return day.sessions.flatMap((value) => {
    if (!value || typeof value !== 'object') return [];
    const session = value as Record<string, unknown>;
    if (typeof session.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(session.id) || typeof session.content !== 'string' || !session.content.trim()) return [];
    const subject = typeof session.subject === 'string' ? normalizeSubjectName(session.subject) : '';
    const syncOrigin =
      session.syncOrigin === 'homework' || session.syncOrigin === 'studyquest'
        ? session.syncOrigin
        : undefined;
    const externalRecordId = sanitizeExternalRecordId(session.externalRecordId);
    return [{
      id: session.id,
      content: session.content,
      ...(subject ? { subject } : {}),
      ...(Number.isInteger(session.minutes) && (session.minutes as number) > 0 && (session.minutes as number) <= 1440 ? { minutes: session.minutes as number } : {}),
      ...(typeof session.evidencePath === 'string' ? { evidencePath: session.evidencePath } : {}),
      ...(typeof session.createdAt === 'string' ? { createdAt: session.createdAt } : {}),
      ...(typeof session.updatedAt === 'string' ? { updatedAt: session.updatedAt } : {}),
      ...(session.source === 'manual' || session.source === 'live' ? { source: session.source } : {}),
      ...(typeof session.startedAt === 'string' ? { startedAt: session.startedAt } : {}),
      ...(typeof session.endedAt === 'string' ? { endedAt: session.endedAt } : {}),
      ...(syncOrigin ? { syncOrigin } : {}),
      ...(externalRecordId ? { externalRecordId } : {}),
      ...(typeof session.shareToBoard === 'boolean' ? { shareToBoard: session.shareToBoard } : {}),
    }];
  });
}

export function isStudentDate(date: string) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
  const yesterdayDate = new Date(`${today}T12:00:00+09:00`);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(yesterdayDate);
  return date === today || date === yesterday;
}

export function parseEvidencePath(pathname: string) {
  // 新パス: evidence/{studentId}/{YYYY-MM-DD}/{sessionId}/{uuid.ext}
  const matchNew = /^evidence\/([a-zA-Z0-9_-]{1,64})\/(\d{4}-\d{2}-\d{2})\/([a-f0-9-]{36})\/([a-f0-9-]{36}(?:-[a-zA-Z0-9]{1,40})?)\.(jpe?g|png|webp)$/i.exec(pathname);
  if (matchNew) {
    return { studentId: matchNew[1], date: matchNew[2], sessionId: matchNew[3] };
  }
  // 旧パス: evidence/{YYYY-MM-DD}/{sessionId}/{uuid.ext}
  const matchOld = /^evidence\/(\d{4}-\d{2}-\d{2})\/([a-f0-9-]{36})\/([a-f0-9-]{36}(?:-[a-zA-Z0-9]{1,40})?)\.(jpe?g|png|webp)$/i.exec(pathname);
  if (matchOld) {
    return { studentId: 'default-student', date: matchOld[1], sessionId: matchOld[2] };
  }
  return null;
}

/**
 * パスワードのハッシュ化（ソルト付き scrypt）
 */
export function hashPassword(password: string, customSalt?: string): { hash: string; salt: string } {
  const salt = customSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { hash, salt };
}

/**
 * パスワードの検証
 */
export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const computed = crypto.scryptSync(password, salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(computed, 'hex'));
  } catch {
    return false;
  }
}

/**
 * 先生の認証資格情報を取得
 */
export function getTeacherCredentials() {
  const name = process.env.TEACHER_NAME || '先生';
  const password = process.env.TEACHER_PASSWORD || 'teacher1234';
  return { name, password };
}

/**
 * 先生のパスワードを検証（Firestore にカスタムパスワードが保存されている場合はそちらを優先）
 */
export async function verifyTeacherPassword(password: string): Promise<boolean> {
  try {
    const db = database();
    const doc = await db.collection('settings').doc('teacher').get();
    if (doc.exists) {
      const data = doc.data() || {};
      if (typeof data.passwordHash === 'string' && typeof data.passwordSalt === 'string') {
        return verifyPassword(password, data.passwordHash, data.passwordSalt);
      }
    }
  } catch {
    // Firestore 読み取りエラー時は環境変数フォールバックへ
  }

  // 環境変数 TEACHER_PASSWORD が明示設定されている場合はそれのみ許可（ハードコード初期値を通さない）
  if (process.env.TEACHER_PASSWORD) {
    return password === process.env.TEACHER_PASSWORD;
  }

  return process.env.NODE_ENV !== 'production' && password === 'teacher1234';
}

/**
 * 先生のパスワードを Firestore にハッシュ保存して更新
 */
export async function updateTeacherPassword(newPassword: string): Promise<void> {
  const db = database();
  const { hash, salt } = hashPassword(newPassword);
  await db.collection('settings').doc('teacher').set(
    {
      passwordHash: hash,
      passwordSalt: salt,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

/**
 * 初期生徒が存在することを確認し、なければ作成する
 */
export async function ensureDefaultStudent(teacherId = 'default-teacher'): Promise<Student> {
  const db = database();
  const defaultRef = db.collection('students').doc('default-student');
  const snapshot = await defaultRef.get();
  const studentToken = process.env.STUDENT_TOKEN || crypto.randomBytes(32).toString('base64url');

  if (snapshot.exists) {
    const data = snapshot.data() || {};
    // パスワードがまだ登録されていない場合はデフォルトパスワード '1234' をセット
    if (!data.passwordHash) {
      const defaultPw = '1234';
      const { hash, salt } = hashPassword(defaultPw);
      await defaultRef.update({
        passwordHash: hash,
        passwordSalt: salt,
        passwordPlain: defaultPw,
        updatedAt: new Date().toISOString(),
      });
      data.passwordHash = hash;
      data.passwordSalt = salt;
      data.passwordPlain = defaultPw;
    }

    return {
      id: 'default-student',
      teacherId: data.teacherId || teacherId,
      name: data.name || '生徒 1',
      displayName: data.displayName || '生徒1',
      color: data.color || DEFAULT_STUDENT_COLORS[0],
      icon: data.icon || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: data.avatarUrl || '',
      token: data.token || studentToken,
      status: (data.status as 'active' | 'suspended') || 'active',
      rankingOptOut: Boolean(data.rankingOptOut),
      schoolLevel: isValidSchoolLevel(data.schoolLevel) ? data.schoolLevel : 'high_school',
      customSubjects: sanitizeCustomSubjects(data.customSubjects),
      pinnedSubjects: sanitizePinnedSubjects(data.pinnedSubjects),
      avatarConfig: sanitizeAvatarConfig(data.avatarConfig),
      passwordHash: data.passwordHash,
      passwordSalt: data.passwordSalt,
      passwordPlain: data.passwordPlain || '1234',
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
  }

  const defaultPw = '1234';
  const { hash, salt } = hashPassword(defaultPw);

  const newStudent: Student = {
    id: 'default-student',
    teacherId,
    name: '生徒 1',
    displayName: '生徒1',
    color: DEFAULT_STUDENT_COLORS[0],
    icon: DEFAULT_STUDENT_ICONS[0],
    token: studentToken,
    status: 'active',
    rankingOptOut: false,
    passwordHash: hash,
    passwordSalt: salt,
    passwordPlain: defaultPw,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await defaultRef.set(newStudent);
  return newStudent;
}

/**
 * 先生が管理する全生徒の一覧を取得
 */
export async function getStudentsForTeacher(teacherId = 'default-teacher'): Promise<Student[]> {
  const db = database();
  await ensureDefaultStudent(teacherId);
  const snapshot = await db.collection('students').where('teacherId', '==', teacherId).get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      teacherId: data.teacherId || teacherId,
      name: data.name || '生徒',
      displayName: data.displayName || data.name || '生徒',
      color: data.color || DEFAULT_STUDENT_COLORS[0],
      icon: data.icon || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: data.avatarUrl || '',
      token: data.token || '',
      status: (data.status as 'active' | 'suspended') || 'active',
      rankingOptOut: Boolean(data.rankingOptOut),
      schoolLevel: isValidSchoolLevel(data.schoolLevel) ? data.schoolLevel : 'high_school',
      customSubjects: sanitizeCustomSubjects(data.customSubjects),
      pinnedSubjects: sanitizePinnedSubjects(data.pinnedSubjects),
      avatarConfig: sanitizeAvatarConfig(data.avatarConfig),
      passwordPlain: data.passwordPlain || '',
      createdAt: data.createdAt || '',
      updatedAt: data.updatedAt || '',
    };
  }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * 共通ポイントモジュール（src/lib/points.ts）を用いた週次ポイント計算
 * - 勉強時間 1分=1pt + 連続学習ボーナス + 集中達成ボーナス + 写真提出ボーナス + ライブ計測ボーナス
 */
export function calculateWeeklyPoints(
  allHistory: Record<string, StudySession[]>,
  targetWeekStart: string,
) {
  const weekEnd = offsetDateJst(targetWeekStart, 6);
  return calculateRangePointsSummary(allHistory, targetWeekStart, weekEnd);
}

/**
 * 記録保存前のポイント＆ボーナス獲得予告
 */
export function calculateSavePointsPreview(
  allHistory: Record<string, StudySession[]>,
  targetDate: string,
  newSessionMinutes: number,
  isLiveSource = false,
) {
  const breakdown = calculateSavePointsBreakdown({
    allHistory,
    targetDate,
    newSessionMinutes,
    isLiveSource,
  });

  return {
    timePoints: breakdown.timePoints,
    streakBonus: breakdown.streakBonus,
    liveBonus: breakdown.liveBonus,
    totalBonus: breakdown.totalBonus,
    totalNewPoints: breakdown.totalPoints,
    appliedMultiplier: breakdown.appliedMultiplier,
    bonuses: breakdown.bonuses,
  };
}
