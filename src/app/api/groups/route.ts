import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import { checkRateLimit } from '../../../lib/login-rate-limit';
import {
  authenticateOrQuota,
  createPersonalGroup,
  database,
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  generateUniqueInviteCode,
  INVITE_TTL_MS,
  MAX_MEMBERS_PER_GROUP,
  removeMemberFromGroup,
} from '../../../lib/homework-server';
import {
  invalidateAuthCache,
  invalidateBoardCache,
  invalidateChatCache,
  invalidateRankingCache,
  invalidateUserGroupCache,
} from '../../../lib/server-cache';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const inviteCodeParam = url.searchParams.get('inviteCode');

  // Public invite preview (no auth required, rate-limited, omits internal groupId)
  if (inviteCodeParam !== null) {
    const rate = checkRateLimit(request, 'groups-invite-preview', 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { valid: false, error: 'リクエストが多すぎます。しばらく待ってから再度お試しください。' },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(rate.retryAfterSec),
          },
        }
      );
    }

    const code = normalizeInviteCode(inviteCodeParam);
    if (!code) return json({ valid: false });

    try {
      const db = database();
      const snap = await db.collection('groups').where('inviteCode', '==', code).limit(1).get();
      if (snap.empty) return json({ valid: false });

      const doc = snap.docs[0];
      const data = doc.data() || {};
      const membersSnap = await doc.ref.collection('members').get();
      const activeMembers = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended');
      const ownerDoc = activeMembers.find((d) => d.id === data.ownerId) || activeMembers[0];
      const ownerName = (ownerDoc?.data()?.displayName as string) || 'オーナー';
      const expiresAt = typeof data.inviteExpiresAt === 'string' ? data.inviteExpiresAt : null;
      const expired = Boolean(expiresAt && Date.now() > Date.parse(expiresAt));

      return json({
        valid: true,
        groupName: (data.name as string) || '自習室',
        ownerName,
        memberCount: activeMembers.length,
        maxMembers: MAX_MEMBERS_PER_GROUP,
        isFull: activeMembers.length >= MAX_MEMBERS_PER_GROUP,
        expired,
      });
    } catch (error) {
      if (isFirestoreQuotaError(error)) return quotaExceededResponse();
      return json({ valid: false }, 503);
    }
  }

  // Authenticated group management detail
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return json({ error: '認証が必要です' }, 401);

  try {
    const db = database();
    const groupRef = db.collection('groups').doc(auth.groupId);
    const [groupSnap, membersSnap] = await Promise.all([
      groupRef.get(),
      groupRef.collection('members').get(),
    ]);

    if (!groupSnap.exists) {
      return json({ error: '自習室が見つかりません' }, 404);
    }

    const groupData = groupSnap.data() || {};
    const ownerId = (groupData.ownerId as string) || auth.studentId;
    const activeMemberDocs = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended');

    const members = await Promise.all(
      activeMemberDocs.map(async (mDoc) => {
        const m = mDoc.data() || {};
        const sid = (m.studentId as string) || mDoc.id;
        const sSnap = await db.collection('students').doc(sid).get();
        const s = sSnap.exists ? sSnap.data() || {} : {};
        return {
          studentId: sid,
          displayName: (s.displayName as string) || (s.name as string) || (m.displayName as string) || 'ユーザー',
          color: (s.color as string) || (m.color as string) || DEFAULT_STUDENT_COLORS[0],
          icon: (s.icon as string) || (m.icon as string) || DEFAULT_STUDENT_ICONS[0],
          avatarUrl: (s.avatarUrl as string) || (m.avatarUrl as string) || '',
          isOwner: sid === ownerId,
          isMe: sid === auth.studentId,
          joinedAt: (m.joinedAt as string) || '',
        };
      })
    );

    members.sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      return a.joinedAt.localeCompare(b.joinedAt);
    });

    return json({
      group: {
        id: auth.groupId,
        name: (groupData.name as string) || '自習室',
        ownerId,
        isOwner: ownerId === auth.studentId,
        inviteCode: (groupData.inviteCode as string) || '',
        inviteExpiresAt: (groupData.inviteExpiresAt as string) || null,
        maxMembers: MAX_MEMBERS_PER_GROUP,
        memberCount: members.length,
        members,
      },
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '自習室情報を取得できませんでした' }, 503);
  }
}

export async function POST(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return json({ error: '認証が必要です' }, 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'リクエスト形式を確認してください' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    const db = database();
    const groupRef = db.collection('groups').doc(auth.groupId);
    const now = new Date().toISOString();

    if (action === 'rename') {
      const groupSnap = await groupRef.get();
      if (!groupSnap.exists) return json({ error: '自習室が見つかりません' }, 404);
      if (groupSnap.data()?.ownerId !== auth.studentId) {
        return json({ error: 'オーナーのみ自習室名を変更できます' }, 403);
      }
      const nextName = typeof body.name === 'string' ? body.name.trim().slice(0, 24) : '';
      if (!nextName) return json({ error: '自習室名を入力してください' }, 400);
      await groupRef.update({ name: nextName, updatedAt: now });
      invalidateRankingCache(auth.groupId);
      return json({ ok: true, name: nextName });
    }

    if (action === 'regenerate-invite') {
      const groupSnap = await groupRef.get();
      if (!groupSnap.exists) return json({ error: '自習室が見つかりません' }, 404);
      if (groupSnap.data()?.ownerId !== auth.studentId) {
        return json({ error: 'オーナーのみ招待コードを再発行できます' }, 403);
      }
      const inviteCode = await generateUniqueInviteCode(db);
      const inviteExpiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
      await groupRef.update({ inviteCode, inviteExpiresAt, updatedAt: now });
      invalidateRankingCache(auth.groupId);
      return json({ ok: true, inviteCode, inviteExpiresAt });
    }

    if (action === 'join') {
      const rate = checkRateLimit(request, 'groups-join', 10, 60_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'リクエストが多すぎます。しばらく待ってから再度お試しください。' },
          {
            status: 429,
            headers: {
              'Cache-Control': 'no-store',
              'Retry-After': String(rate.retryAfterSec),
            },
          }
        );
      }

      const inviteCode = normalizeInviteCode(body.inviteCode);
      if (!inviteCode) return json({ error: '招待コードを入力してください' }, 400);

      const targetQuery = await db.collection('groups').where('inviteCode', '==', inviteCode).limit(1).get();
      if (targetQuery.empty) return json({ error: '招待コードが見つかりません' }, 404);

      const targetRef = targetQuery.docs[0].ref;
      const targetGroupId = targetRef.id;

      if (targetGroupId === auth.groupId) {
        return json({ ok: true, groupId: targetGroupId, alreadyMember: true });
      }

      const studentRef = db.collection('students').doc(auth.studentId);
      const joinOutcome = await db.runTransaction(async (tx) => {
        const [targetSnap, targetMembersSnap, currentGroupSnap, currentMembersSnap, studentSnap] =
          await Promise.all([
            tx.get(targetRef),
            tx.get(targetRef.collection('members')),
            tx.get(groupRef),
            tx.get(groupRef.collection('members')),
            tx.get(studentRef),
          ]);

        if (!targetSnap.exists) {
          return { status: 404 as const, error: '招待コードが見つかりません' };
        }
        const targetData = targetSnap.data() || {};
        if (targetData.inviteCode !== inviteCode) {
          return { status: 404 as const, error: '招待コードが見つかりません' };
        }

        const expiresAt =
          typeof targetData.inviteExpiresAt === 'string' ? Date.parse(targetData.inviteExpiresAt) : NaN;
        if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
          return { status: 410 as const, error: 'この招待コードは有効期限が切れています' };
        }

        const activeTargetMembers = targetMembersSnap.docs.filter(
          (d) => d.data()?.status !== 'suspended'
        );
        const alreadyInTarget = activeTargetMembers.some((d) => d.id === auth.studentId);
        if (!alreadyInTarget && activeTargetMembers.length >= MAX_MEMBERS_PER_GROUP) {
          return {
            status: 400 as const,
            error: `この自習室は満員です（最大${MAX_MEMBERS_PER_GROUP}人）`,
          };
        }

        const activeCurrentCount = currentMembersSnap.docs.filter(
          (d) => d.data()?.status !== 'suspended'
        ).length;
        if (activeCurrentCount > 1 && body.confirmSwitch !== true) {
          return {
            status: 409 as const,
            error: '現在参加中の自習室から退出して移動しますか？',
            code: 'CONFIRM_SWITCH',
            currentGroupName: (currentGroupSnap.data()?.name as string) || '現在の自習室',
            targetGroupName: (targetData.name as string) || '自習室',
          };
        }

        const s = studentSnap.exists ? studentSnap.data() || {} : {};
        tx.set(targetRef.collection('members').doc(auth.studentId), {
          studentId: auth.studentId,
          role: 'member',
          displayName: (s.displayName as string) || (s.name as string) || 'ユーザー',
          color: (s.color as string) || DEFAULT_STUDENT_COLORS[0],
          icon: (s.icon as string) || DEFAULT_STUDENT_ICONS[0],
          ...(s.avatarUrl ? { avatarUrl: s.avatarUrl } : {}),
          status: 'active',
          joinedAt: now,
        });
        tx.set(studentRef, { groupId: targetGroupId, updatedAt: now }, { merge: true });
        return { status: 200 as const };
      });

      if (joinOutcome.status === 409) {
        return json(
          {
            error: joinOutcome.error,
            code: joinOutcome.code,
            currentGroupName: joinOutcome.currentGroupName,
            targetGroupName: joinOutcome.targetGroupName,
          },
          409
        );
      }
      if (joinOutcome.status !== 200) {
        return json({ error: joinOutcome.error }, joinOutcome.status);
      }

      await removeMemberFromGroup(db, auth.groupId, auth.studentId);

      invalidateUserGroupCache(auth.studentId);
      invalidateAuthCache(auth.uid);
      invalidateRankingCache(auth.groupId);
      invalidateRankingCache(targetGroupId);
      invalidateBoardCache(`group_${auth.groupId}`);
      invalidateBoardCache(`group_${targetGroupId}`);
      invalidateChatCache();

      return json({ ok: true, groupId: targetGroupId });
    }

    if (action === 'leave') {
      const studentSnap = await db.collection('students').doc(auth.studentId).get();
      const s = studentSnap.exists ? studentSnap.data() || {} : {};
      await removeMemberFromGroup(db, auth.groupId, auth.studentId);
      const newGroupId = await createPersonalGroup(db, {
        studentId: auth.studentId,
        displayName: (s.displayName as string) || (s.name as string) || 'ユーザー',
        color: (s.color as string) || DEFAULT_STUDENT_COLORS[0],
        icon: (s.icon as string) || DEFAULT_STUDENT_ICONS[0],
        avatarUrl: (s.avatarUrl as string) || '',
      });

      invalidateUserGroupCache(auth.studentId);
      invalidateAuthCache(auth.uid);
      invalidateRankingCache();
      invalidateBoardCache();
      invalidateChatCache();

      return json({ ok: true, groupId: newGroupId });
    }

    if (action === 'kick') {
      const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
      if (!memberId || memberId === auth.studentId) {
        return json({ error: '対象メンバーを確認してください' }, 400);
      }

      const memberRef = groupRef.collection('members').doc(memberId);
      const studentRef = db.collection('students').doc(memberId);
      const liveRef = groupRef.collection('state').doc('live');

      const kickOutcome = await db.runTransaction(async (tx) => {
        const [groupSnap, memberSnap, studentSnap, liveSnap] = await Promise.all([
          tx.get(groupRef),
          tx.get(memberRef),
          tx.get(studentRef),
          tx.get(liveRef),
        ]);

        if (!groupSnap.exists) {
          return { status: 404 as const, error: '自習室が見つかりません' };
        }
        const ownerId = groupSnap.data()?.ownerId;
        if (ownerId !== auth.studentId) {
          return { status: 403 as const, error: 'オーナーのみメンバーを退出させられます' };
        }
        if (!memberSnap.exists) {
          return { status: 404 as const, error: '対象メンバーはこの自習室に所属していません' };
        }
        if (memberId === ownerId) {
          return { status: 400 as const, error: 'オーナーは退出させられません' };
        }

        tx.delete(memberRef);
        if (liveSnap.exists) {
          tx.update(liveRef, {
            [`entries.${memberId}`]: FieldValue.delete(),
            updatedAt: now,
          });
        }
        if (studentSnap.exists && studentSnap.data()?.groupId === auth.groupId) {
          tx.update(studentRef, { groupId: FieldValue.delete(), updatedAt: now });
        }
        return { status: 200 as const };
      });

      if (kickOutcome.status !== 200) {
        return json({ error: kickOutcome.error }, kickOutcome.status);
      }

      invalidateUserGroupCache(memberId);
      invalidateAuthCache(memberId);
      invalidateRankingCache(auth.groupId);
      invalidateBoardCache(`group_${auth.groupId}`);
      invalidateChatCache();

      return json({ ok: true });
    }

    return json({ error: '不明な操作です' }, 400);
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return json({ error: '自習室の更新に失敗しました' }, 503);
  }
}
