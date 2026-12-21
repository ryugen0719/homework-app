import { NextRequest, NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../lib/homework-server';
import {
  getLiveStateForStudent,
  mutateLiveTimerForStudent,
  type LiveMemberPayload,
} from '../../../lib/live-service';

export type { LiveMemberPayload };

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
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
    const state = await getLiveStateForStudent(db, {
      studentId: auth.studentId,
      teacherId: auth.teacherId || 'default-teacher',
    });
    return json(state);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('ライブ状態を取得できませんでした', 503);
  }
}

/**
 * 生徒本人のライブタイマー操作
 * action: start | pause | resume | heartbeat | update-note | prepare-finish | sync-state | cancel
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

  try {
    const db = database();
    const result = await mutateLiveTimerForStudent(db, {
      studentId: auth.studentId,
      teacherId: auth.teacherId || 'default-teacher',
      body,
      defaultSourceApp: 'homework',
    });
    if (!result.ok) {
      return respondError(result.error, result.status);
    }
    return json(result.payload, result.status);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('ライブタイマーの更新に失敗しました', 503);
  }
}
