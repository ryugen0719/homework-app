import { get } from '@vercel/blob';
import { NextRequest, NextResponse } from 'next/server';
import {
  authenticate,
  database,
  getGroupMemberIds,
  parseEvidencePath,
  sessionsFromDay,
} from '../../../lib/homework-server';

export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (!auth) return new NextResponse('Not found', { status: 404 });

  const pathname = request.nextUrl.searchParams.get('pathname') || '';
  const evidence = parseEvidencePath(pathname);
  if (!evidence) return new NextResponse('Not found', { status: 404 });

  const db = database();
  const isOwner = auth.studentId === evidence.studentId;

  if (!isOwner) {
    const memberIds = await getGroupMemberIds(db, auth.groupId);
    if (!memberIds.includes(evidence.studentId)) {
      return new NextResponse('Not found', { status: 404 });
    }
  }

  try {
    let snapshot = await db.collection('students').doc(evidence.studentId).collection('days').doc(evidence.date).get();
    if (!snapshot.exists && evidence.studentId === 'default-student') {
      snapshot = await db.collection('days').doc(evidence.date).get();
    }

    const session = sessionsFromDay(snapshot.data() || {}).find((item) => item.id === evidence.sessionId);
    if (!session || session.evidencePath !== pathname) {
      return new NextResponse('Not found', { status: 404 });
    }

    // Non-owners can only view evidence for sessions shared to the group timeline
    if (!isOwner && session.shareToBoard === false) {
      return new NextResponse('Not found', { status: 404 });
    }

    const blob = await get(pathname, { access: 'private' });
    if (!blob || blob.statusCode !== 200 || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.blob.contentType)) {
      return new NextResponse('Not found', { status: 404 });
    }

    return new NextResponse(blob.stream, {
      headers: {
        'Content-Type': blob.blob.contentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch {
    return new NextResponse('Image unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
