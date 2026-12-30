import { del, put } from '@vercel/blob';
import { NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import { checkRateLimit } from '../../../../lib/login-rate-limit';
import { syncBoardStudentMeta } from '../../../../lib/board-server';
import {
  authenticateOrQuota,
  database,
  syncGroupLiveStudentMeta,
} from '../../../../lib/homework-server';
import {
  invalidateAuthCache,
  invalidateBoardCache,
  invalidateChatCache,
  invalidateRankingCache,
} from '../../../../lib/server-cache';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function respond(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function extractAvatarBlobPath(avatarUrl: string): string | null {
  try {
    const u = new URL(avatarUrl, 'http://localhost');
    if (u.pathname !== '/api/avatar') return null;
    const p = u.searchParams.get('pathname') || '';
    return /^avatars\/[a-zA-Z0-9_-]+-\d+\.(jpg|png|webp|gif)$/.test(p) ? p : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const { auth, quotaResponse } = await authenticateOrQuota(request);
  if (quotaResponse) return quotaResponse;
  if (!auth) return respond('認証されていません', 401);
  if (!process.env.BLOB_READ_WRITE_TOKEN) return respond('画像保存ストレージが設定されていません', 503);

  const rate = checkRateLimit(request, 'avatar-upload', 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'アップロード回数が多すぎます。しばらく待ってから再度お試しください。' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File) || file.size <= 0) {
      return respond('画像ファイルが指定されていません', 400);
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return respond('JPG、PNG、WebP、GIF形式の画像を選択してください', 400);
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return respond('画像サイズは5MB以下にしてください', 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectImageType(buffer);
    if (!detected) {
      return respond('有効な画像ファイル（JPG、PNG、WebP、GIF）を選択してください', 400);
    }

    const targetStudentId = auth.studentId;
    const db = database();
    const studentRef = db.collection('students').doc(targetStudentId);
    const prevSnap = await studentRef.get();
    const prevAvatarUrl =
      prevSnap.exists && typeof prevSnap.data()?.avatarUrl === 'string'
        ? (prevSnap.data()?.avatarUrl as string)
        : '';

    const filename = `avatars/${targetStudentId}-${Date.now()}.${detected.ext}`;

    // Vercel Blob（private ストア）へ保存し、アプリ内配信プロキシURLを組み立てる
    const blob = await put(filename, buffer, {
      access: 'private',
      contentType: detected.mime,
    });
    const avatarUrl = `/api/avatar?pathname=${encodeURIComponent(blob.pathname)}`;

    // Firestore の生徒ドキュメントと現在所属グループのメンバー情報を直接更新（全件スキャン回避）
    const memberRef = db.collection('groups').doc(auth.groupId).collection('members').doc(targetStudentId);
    const nowIso = new Date().toISOString();
    await Promise.all([
      studentRef.set({ avatarUrl, updatedAt: nowIso }, { merge: true }),
      memberRef.set({ avatarUrl }, { merge: true }),
    ]);

    // ライブ状態・掲示板メタ同期（失敗してもアップロード自体は成功扱い）
    await syncGroupLiveStudentMeta(db, auth.groupId, targetStudentId, { avatarUrl });
    await syncBoardStudentMeta(db, auth.groupId, targetStudentId, { avatarUrl }).catch((error) => {
      console.error('Avatar upload board sync error:', error);
    });

    invalidateAuthCache(auth.uid);
    invalidateRankingCache(auth.groupId);
    invalidateBoardCache(`group_${auth.groupId}`);
    invalidateChatCache();

    // 旧アバター Blob のクリーンアップ
    const prevBlobPath = extractAvatarBlobPath(prevAvatarUrl);
    if (prevBlobPath && prevBlobPath !== blob.pathname && prevBlobPath.startsWith(`avatars/${targetStudentId}-`)) {
      await del(prevBlobPath).catch((error) => {
        console.error('Old avatar blob delete error:', error);
      });
    }

    return NextResponse.json(
      {
        ok: true,
        avatarUrl,
        studentId: targetStudentId,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (isFirestoreQuotaError(err)) return quotaExceededResponse();
    console.error('Avatar upload error:', err);
    return respond('アバター画像の保存に失敗しました', 500);
  }
}
