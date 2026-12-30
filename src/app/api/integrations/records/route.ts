import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { isFirestoreQuotaError, quotaExceededResponse } from '../../../../lib/firestore-quota';
import { database, isStudentDate, resolveUserGroupId, sessionsFromDay, validDate } from '../../../../lib/homework-server';
import { syncBoardPostUpsert } from '../../../../lib/board-server';
import { applyDeskSessionChange } from '../../../../lib/desk-server';
import { invalidateRankingCache } from '../../../../lib/server-cache';

const todayJst = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
function respond(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') || '';
  const match = /^Bearer (hwint_[A-Za-z0-9_-]{40,})$/.exec(authorization);
  if (!match) return respond('連携キーを確認してください', 401);
  const hash = crypto.createHash('sha256').update(match[1]).digest('hex');
  try {
    const db = database();
    const students = await db.collection('students').where('integrationTokenHash', '==', hash).limit(1).get();
    if (students.empty || students.docs[0].get('status') === 'suspended') return respond('連携キーを確認してください', 401);
    const studentDoc = students.docs[0];
    const studentId = studentDoc.id;
    const groupId = await resolveUserGroupId(db, studentId);
    const body = await request.json() as Record<string, unknown>;
    const date = body.date;
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const minutes = body.minutes;
    if (typeof date !== 'string' || !validDate(date) || date > todayJst() || !isStudentDate(date)) return respond('日付は今日または昨日にしてください', 400);
    if (!content || content.length > 1000) return respond('内容は1〜1000文字で入力してください', 400);
    if (minutes !== undefined && (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > 1440)) return respond('minutesは1〜1440の整数で指定してください', 400);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const ref = db.collection('students').doc(studentId).collection('days').doc(date);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const sessions = sessionsFromDay(snap.data() || {});
      sessions.push({ id, content, ...(minutes === undefined ? {} : { minutes: minutes as number }), source: 'manual', createdAt: now, updatedAt: now });
      tx.set(ref, { date, sessions, updatedAt: now }, { merge: true });
    });
    try {
      await syncBoardPostUpsert(db, groupId, studentId, {
        id,
        date,
        content,
        ...(minutes === undefined ? {} : { minutes: minutes as number }),
        source: 'integration',
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      // ignore board sync failure
    }
    try {
      await applyDeskSessionChange(db, studentId, {
        sessionId: id,
        content,
        minutes: minutes === undefined ? undefined : (minutes as number),
      });
    } catch {
      // ignore desk sync failure
    }
    invalidateRankingCache(groupId);
    return NextResponse.json({ ok: true, id, date }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isFirestoreQuotaError(error)) return quotaExceededResponse();
    return respond('記録を保存できませんでした', 503);
  }
}
