import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  hashPassword,
} from '../../../../lib/homework-server';

const RECOVERY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECOVERY_CODE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_RECOVERY_ATTEMPTS = 5;

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isAdminEmail(email: string): boolean {
  const raw = process.env.ADMIN_EMAILS || '';
  if (!raw.trim() || !email.trim()) return false;
  const target = email.trim().toLowerCase();
  return raw
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
    .includes(target);
}

function generateRecoveryCode(): { raw: string; formatted: string } {
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += RECOVERY_CODE_ALPHABET[bytes[i] % RECOVERY_CODE_ALPHABET.length];
  }
  return { raw, formatted: `${raw.slice(0, 4)}-${raw.slice(4)}` };
}

function isCodeCurrentlyActive(data: FirebaseFirestore.DocumentData | undefined): {
  active: boolean;
  expiresAt: string | null;
} {
  if (!data) return { active: false, expiresAt: null };
  if (data.usedAt) return { active: false, expiresAt: null };
  if ((Number(data.failedAttempts) || 0) >= MAX_RECOVERY_ATTEMPTS) {
    return { active: false, expiresAt: null };
  }
  const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : null;
  if (!expiresAt) return { active: false, expiresAt: null };
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs) || Date.now() >= expMs) {
    return { active: false, expiresAt: null };
  }
  return { active: true, expiresAt };
}

function isManageableLegacyTarget(params: {
  isAdmin: boolean;
  isGroupOwner: boolean;
  authStudentId: string;
  authGroupId: string;
  groupData: FirebaseFirestore.DocumentData;
  memberIdSet: Set<string>;
  legacyId: string;
  legacyData: FirebaseFirestore.DocumentData;
}): boolean {
  const {
    isAdmin,
    isGroupOwner,
    authStudentId,
    authGroupId,
    groupData,
    memberIdSet,
    legacyId,
    legacyData,
  } = params;

  if (!isAdmin && !isGroupOwner) return false;
  if (legacyId === authStudentId) return false;
  if (legacyData.authUid) return false;
  if (legacyData.status === 'suspended') return false;

  if (isAdmin) return true;

  if (legacyData.groupId === authGroupId) return true;
  if (memberIdSet.has(legacyId)) return true;

  const groupTeacherId =
    typeof groupData.teacherId === 'string' ? groupData.teacherId.trim() : '';
  if (
    groupTeacherId &&
    legacyData.teacherId === groupTeacherId &&
    (!legacyData.groupId || legacyData.groupId === authGroupId)
  ) {
    return true;
  }

  return false;
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond({ error: '認証が必要です' }, 401);

  try {
    const db = database();
    const groupRef = db.collection('groups').doc(auth.groupId);
    const [groupSnap, membersSnap] = await Promise.all([
      groupRef.get(),
      groupRef.collection('members').get(),
    ]);

    const groupData = groupSnap.exists ? groupSnap.data() || {} : {};
    const isAdmin = isAdminEmail(auth.email);
    const isGroupOwner = groupSnap.exists && groupData.ownerId === auth.studentId;

    if (!isAdmin && !isGroupOwner) {
      return respond({ canManage: false, accounts: [] }, 200);
    }

    const memberIdSet = new Set<string>(membersSnap.docs.map((d) => d.id));
    const [studentsSnap, codesSnap] = await Promise.all([
      db.collection('students').get(),
      db.collection('legacyRecoveryCodes').get(),
    ]);

    const codeByStudentId = new Map<string, FirebaseFirestore.DocumentData>();
    for (const cDoc of codesSnap.docs) {
      codeByStudentId.set(cDoc.id, cDoc.data() || {});
    }

    const accounts = studentsSnap.docs
      .filter((doc) => {
        const data = doc.data() || {};
        const displayName =
          (typeof data.displayName === 'string' && data.displayName.trim()) ||
          (typeof data.name === 'string' && data.name.trim()) ||
          '';
        if (!displayName) return false;
        return isManageableLegacyTarget({
          isAdmin,
          isGroupOwner,
          authStudentId: auth.studentId,
          authGroupId: auth.groupId,
          groupData,
          memberIdSet,
          legacyId: doc.id,
          legacyData: data,
        });
      })
      .map((doc) => {
        const data = doc.data() || {};
        const displayName =
          (typeof data.displayName === 'string' && data.displayName.trim()) ||
          (typeof data.name === 'string' && data.name.trim()) ||
          '';
        const codeState = isCodeCurrentlyActive(codeByStudentId.get(doc.id));
        return {
          id: doc.id,
          displayName,
          color: (typeof data.color === 'string' && data.color) || DEFAULT_STUDENT_COLORS[0],
          icon: (typeof data.icon === 'string' && data.icon) || DEFAULT_STUDENT_ICONS[0],
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
          hasActiveCode: codeState.active,
          codeExpiresAt: codeState.expiresAt,
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ja'));

    return respond({ canManage: true, accounts }, 200);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: '引き継ぎ対象アカウントを取得できませんでした' }, 503);
  }
}

export async function POST(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond({ error: '認証が必要です' }, 401);

  let body: { legacyStudentId?: unknown };
  try {
    body = (await request.json()) as { legacyStudentId?: unknown };
  } catch {
    return respond({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const legacyStudentId =
    typeof body.legacyStudentId === 'string' ? body.legacyStudentId.trim() : '';
  if (!legacyStudentId) {
    return respond({ error: '対象アカウントを指定してください' }, 400);
  }

  try {
    const db = database();
    const groupRef = db.collection('groups').doc(auth.groupId);
    const [groupSnap, memberSnap, legacySnap] = await Promise.all([
      groupRef.get(),
      groupRef.collection('members').doc(legacyStudentId).get(),
      db.collection('students').doc(legacyStudentId).get(),
    ]);

    const groupData = groupSnap.exists ? groupSnap.data() || {} : {};
    const isAdmin = isAdminEmail(auth.email);
    const isGroupOwner = groupSnap.exists && groupData.ownerId === auth.studentId;

    if (!isAdmin && !isGroupOwner) {
      return respond({ error: '引き継ぎコードを発行する権限がありません' }, 403);
    }

    if (!legacySnap.exists) {
      return respond({ error: '対象アカウントが見つかりません' }, 404);
    }

    const legacyData = legacySnap.data() || {};
    if (legacyData.authUid || legacyData.status === 'suspended') {
      return respond({ error: 'このアカウントはすでに引き継ぎ済みか利用停止中です' }, 404);
    }

    const memberIdSet = new Set<string>(memberSnap.exists ? [memberSnap.id] : []);
    const allowed = isManageableLegacyTarget({
      isAdmin,
      isGroupOwner,
      authStudentId: auth.studentId,
      authGroupId: auth.groupId,
      groupData,
      memberIdSet,
      legacyId: legacySnap.id,
      legacyData,
    });

    if (!allowed) {
      return respond({ error: 'このアカウントの引き継ぎコードを発行する権限がありません' }, 403);
    }

    const { raw, formatted } = generateRecoveryCode();
    const { hash, salt } = hashPassword(raw);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + RECOVERY_CODE_TTL_MS).toISOString();

    await db.collection('legacyRecoveryCodes').doc(legacyStudentId).set({
      legacyStudentId,
      codeHash: hash,
      codeSalt: salt,
      issuedBy: auth.studentId,
      issuedByGroupId: auth.groupId,
      expiresAt,
      usedAt: null,
      failedAttempts: 0,
      createdAt: now,
    });

    const displayName =
      (typeof legacyData.displayName === 'string' && legacyData.displayName.trim()) ||
      (typeof legacyData.name === 'string' && legacyData.name.trim()) ||
      'ユーザー';

    return respond(
      {
        ok: true,
        legacyStudentId,
        displayName,
        code: formatted,
        expiresAt,
      },
      200
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond({ error: '引き継ぎコードの発行に失敗しました' }, 503);
  }
}
