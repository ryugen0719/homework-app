import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import {
  authenticateOrQuota,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  sanitizeCustomSubjects,
  sanitizePinnedSubjects,
  syncGroupLiveStudentMeta,
  type Student,
} from '../../../lib/homework-server';
import { invalidateAuthCache, invalidateRankingCache } from '../../../lib/server-cache';
import { syncBoardStudentMeta } from '../../../lib/board-server';
import { isValidSchoolLevel } from '../../../lib/subject-classifier';
import { sanitizeAvatarConfig } from '../../../lib/avatar-config';

function respond(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond('認証が必要です', 401);

  try {
    const db = database();
    const doc = await db.collection('students').doc(auth.studentId).get();
    if (!doc.exists) {
      return respond('ユーザー情報が見つかりません', 404);
    }

    const data = doc.data() || {};
    const student: Student = {
      id: doc.id,
      email: (data.email as string) || auth.email,
      groupId: auth.groupId,
      onboardingCompleted: data.onboardingCompleted !== false,
      name: data.name || 'ユーザー',
      displayName: data.displayName || data.name || 'ユーザー',
      color: data.color || DEFAULT_STUDENT_COLORS[0],
      icon: data.icon || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: data.avatarUrl || '',
      status: data.status || 'active',
      rankingOptOut: Boolean(data.rankingOptOut),
      schoolLevel: isValidSchoolLevel(data.schoolLevel) ? data.schoolLevel : 'high_school',
      customSubjects: sanitizeCustomSubjects(data.customSubjects),
      pinnedSubjects: sanitizePinnedSubjects(data.pinnedSubjects),
      avatarConfig: sanitizeAvatarConfig(data.avatarConfig),
      createdAt: data.createdAt || '',
      updatedAt: data.updatedAt || '',
    };

    return NextResponse.json({ student }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond('ユーザー情報を読み込めませんでした', 503);
  }
}

export async function PUT(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond('認証が必要です', 401);

  try {
    const body = (await request.json()) as {
      displayName?: unknown;
      color?: unknown;
      icon?: unknown;
      avatarUrl?: unknown;
      rankingOptOut?: unknown;
      schoolLevel?: unknown;
      customSubjects?: unknown;
      pinnedSubjects?: unknown;
      avatarConfig?: unknown;
      onboardingCompleted?: unknown;
    };

    const targetStudentId = auth.studentId;
    const db = database();
    const studentRef = db.collection('students').doc(targetStudentId);
    const doc = await studentRef.get();
    if (!doc.exists) return respond('ユーザーが見つかりません', 404);

    const updates: Partial<Student> = { updatedAt: new Date().toISOString() };
    let clearAvatarConfig = false;

    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      updates.displayName = body.displayName.trim().slice(0, 20);
    }
    if (typeof body.color === 'string' && body.color.startsWith('#')) updates.color = body.color;
    if (typeof body.icon === 'string' && body.icon.trim()) updates.icon = body.icon.trim();
    if (typeof body.avatarUrl === 'string') updates.avatarUrl = body.avatarUrl.trim();
    if (typeof body.rankingOptOut === 'boolean') updates.rankingOptOut = body.rankingOptOut;
    if (isValidSchoolLevel(body.schoolLevel)) updates.schoolLevel = body.schoolLevel;
    if (body.customSubjects !== undefined) updates.customSubjects = sanitizeCustomSubjects(body.customSubjects);
    if (body.pinnedSubjects !== undefined) updates.pinnedSubjects = sanitizePinnedSubjects(body.pinnedSubjects);
    if (typeof body.onboardingCompleted === 'boolean') updates.onboardingCompleted = body.onboardingCompleted;

    if (body.avatarConfig !== undefined) {
      if (body.avatarConfig === null) {
        clearAvatarConfig = true;
      } else {
        const sanitized = sanitizeAvatarConfig(body.avatarConfig);
        if (!sanitized) return respond('キャラクター設定が正しくありません', 400);
        updates.avatarConfig = sanitized;
      }
    }

    const firestoreUpdates: Record<string, unknown> = { ...updates };
    if (clearAvatarConfig) {
      firestoreUpdates.avatarConfig = FieldValue.delete();
    }
    await studentRef.set(firestoreUpdates, { merge: true });

    invalidateAuthCache(auth.uid);
    invalidateRankingCache(auth.groupId);

    await syncGroupLiveStudentMeta(db, auth.groupId, targetStudentId, {
      ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
      ...(updates.color !== undefined ? { color: updates.color } : {}),
      ...(updates.icon !== undefined ? { icon: updates.icon } : {}),
      ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
      ...(updates.rankingOptOut !== undefined ? { rankingOptOut: updates.rankingOptOut } : {}),
    });

    if (
      updates.displayName !== undefined ||
      updates.color !== undefined ||
      updates.icon !== undefined ||
      updates.avatarUrl !== undefined ||
      updates.schoolLevel !== undefined
    ) {
      try {
        await syncBoardStudentMeta(db, auth.groupId, targetStudentId, {
          ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
          ...(updates.color !== undefined ? { color: updates.color } : {}),
          ...(updates.icon !== undefined ? { icon: updates.icon } : {}),
          ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
          ...(updates.schoolLevel !== undefined ? { schoolLevel: updates.schoolLevel } : {}),
        });
      } catch {
        // ignore board sync error
      }
    }

    // Sync member doc in the current group
    try {
      const groupSync: Record<string, unknown> = {};
      if (updates.displayName !== undefined) groupSync.displayName = updates.displayName;
      if (updates.color !== undefined) groupSync.color = updates.color;
      if (updates.icon !== undefined) groupSync.icon = updates.icon;
      if (updates.avatarUrl !== undefined) groupSync.avatarUrl = updates.avatarUrl;
      if (Object.keys(groupSync).length > 0) {
        await db
          .collection('groups')
          .doc(auth.groupId)
          .collection('members')
          .doc(targetStudentId)
          .set(groupSync, { merge: true });
      }
    } catch {
      // ignore sync error
    }

    const safeUpdates: Record<string, unknown> = { ...updates };
    if (clearAvatarConfig) {
      safeUpdates.avatarConfig = null;
    }

    return NextResponse.json({ ok: true, updates: safeUpdates }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond('ユーザー情報を更新できませんでした', 503);
  }
}
