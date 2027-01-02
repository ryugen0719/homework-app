import { NextRequest, NextResponse } from 'next/server';
import {
  equipDeskItem,
  getDeskMemberCollection,
  getDeskProgressView,
  openDeskChest,
  setDeskRoomStatus,
} from '../../../lib/desk-server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import { authenticateOrQuota, database } from '../../../lib/homework-server';
import { invalidateRankingCache } from '../../../lib/server-cache';
import {
  isValidChestCategory,
  isValidDeskSlotId,
  isValidRoomStatusPreset,
} from '../../../lib/study-desk';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function respondError(message: string, status = 400) {
  return json({ error: message }, status);
}

export async function GET(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);
  if (auth.role !== 'student') {
    return respondError('生徒アカウントのみ利用できます', 403);
  }

  try {
    const db = database();
    const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim() || '';
    if (requestedStudentId && requestedStudentId !== auth.studentId) {
      const memberSnap = await db
        .collection('groups')
        .doc(auth.groupId)
        .collection('members')
        .doc(requestedStudentId)
        .get();
      if (!memberSnap.exists || memberSnap.data()?.status === 'suspended') {
        return respondError('同じグループのメンバーのみ閲覧できます', 403);
      }
      const memberDesk = await getDeskMemberCollection(db, requestedStudentId);
      return json({ memberDesk });
    }
    const progress = await getDeskProgressView(db, auth.studentId);
    return json({ progress });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('デスク情報を読み込めませんでした', 503);
  }
}

export async function POST(request: NextRequest) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respondError('認証が必要です', 401);
  if (auth.role !== 'student') {
    return respondError('生徒アカウントのみ操作できます', 403);
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = body.action;
    const db = database();

    if (action === 'equip') {
      if (!isValidDeskSlotId(body.slot)) {
        return respondError('スロットを確認してください', 400);
      }
      const itemId =
        body.itemId === null || body.itemId === ''
          ? null
          : typeof body.itemId === 'string'
            ? body.itemId.trim()
            : null;
      if (body.itemId !== null && body.itemId !== '' && !itemId) {
        return respondError('アイテムを確認してください', 400);
      }

      try {
        const progress = await equipDeskItem(db, auth.studentId, body.slot, itemId);
        invalidateRankingCache();
        return json({ ok: true, progress });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'INVALID_ITEM') return respondError('この枠には装備できません', 400);
        if (msg === 'ITEM_LOCKED') return respondError('まだ獲得していないアイテムです', 403);
        throw err;
      }
    }

    if (action === 'open-chest') {
      if (!isValidChestCategory(body.category)) {
        return respondError('宝箱の種類を確認してください', 400);
      }
      try {
        const result = await openDeskChest(db, auth.studentId, body.category);
        invalidateRankingCache();
        return json({
          ok: true,
          itemId: result.itemId,
          actualCategory: result.actualCategory,
          progress: result.progress,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'NO_CHEST') return respondError('開けられる宝箱がありません', 400);
        if (msg === 'ALL_UNLOCKED') return respondError('すべてのレアアイテムを獲得済みです', 400);
        throw err;
      }
    }

    if (action === 'set-status') {
      const preset = isValidRoomStatusPreset(body.preset) ? body.preset : undefined;
      const text = typeof body.text === 'string' ? body.text : undefined;
      const clear = body.clear === true || (!preset && !(text && text.trim()));
      const progress = await setDeskRoomStatus(
        db,
        auth.studentId,
        clear ? null : { preset, text }
      );
      invalidateRankingCache();
      return json({ ok: true, progress });
    }

    return respondError('操作内容を確認してください', 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respondError('デスクを更新できませんでした', 503);
  }
}
