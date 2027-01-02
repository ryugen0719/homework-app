import { get } from '@vercel/blob';
import { NextRequest, NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../lib/firestore-quota';
import { authenticateOrQuota, database, getGroupMemberIds } from '../../../lib/homework-server';
import { verifySignedStudyQuestAvatarToken } from '../../../lib/studyquest-relay';

const VALID_AVATAR_PATH = /^avatars\/([a-zA-Z0-9_-]+)-\d+\.(jpg|png|webp|gif)$/;
const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function respondError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: NextRequest) {
  const pathname = request.nextUrl.searchParams.get('pathname') || '';
  const sqSig = request.nextUrl.searchParams.get('sqSig') || '';
  const isSignedSqRequest = Boolean(sqSig && verifySignedStudyQuestAvatarToken(pathname, sqSig));

  if (!isSignedSqRequest) {
    const { auth, quotaResponse } = await authenticateOrQuota(request);
    if (quotaResponse) return quotaResponse;
    if (!auth) {
      return respondError('認証が必要です', 401);
    }

    const match = VALID_AVATAR_PATH.exec(pathname);
    if (!match) {
      return respondError('画像が見つかりません', 404);
    }

    const ownerStudentId = match[1];

    try {
      if (ownerStudentId !== auth.studentId) {
        const db = database();
        const memberIds = await getGroupMemberIds(db, auth.groupId);
        if (!memberIds.includes(ownerStudentId)) {
          return respondError('画像が見つかりません', 404);
        }
      }

      const blob = await get(pathname, { access: 'private' });
      if (
        !blob ||
        blob.statusCode !== 200 ||
        !ALLOWED_CONTENT_TYPES.includes(blob.blob.contentType)
      ) {
        return respondError('画像が見つかりません', 404);
      }

      return new NextResponse(blob.stream, {
        status: 200,
        headers: {
          'Content-Type': blob.blob.contentType,
          'Cache-Control': 'private, max-age=86400',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error) {
      if (isFirestoreQuotaError(error)) return quotaExceededResponse();
      return respondError('画像が見つかりません', 404);
    }
  }

  const match = VALID_AVATAR_PATH.exec(pathname);
  if (!match) {
    return respondError('画像が見つかりません', 404);
  }

  try {
    const blob = await get(pathname, { access: 'private' });
    if (
      !blob ||
      blob.statusCode !== 200 ||
      !ALLOWED_CONTENT_TYPES.includes(blob.blob.contentType)
    ) {
      return respondError('画像が見つかりません', 404);
    }

    return new NextResponse(blob.stream, {
      status: 200,
      headers: {
        'Content-Type': blob.blob.contentType,
        'Cache-Control': 'public, max-age=86400',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return respondError('画像が見つかりません', 404);
  }
}
