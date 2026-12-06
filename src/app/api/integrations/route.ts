import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { authenticate, database } from '../../../lib/homework-server';

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  const snapshot = await database().collection('students').doc(auth.studentId).get();
  return json({ enabled: Boolean(snapshot.get('integrationTokenHash')) });
}

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  const token = `hwint_${crypto.randomBytes(32).toString('base64url')}`;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  await database().collection('students').doc(auth.studentId).update({ integrationTokenHash: hash });
  return json({ token });
}

export async function DELETE(request: Request) {
  const auth = await authenticate(request);
  if (!auth || auth.role !== 'student') return json({ error: '認証できません' }, 401);
  await database().collection('students').doc(auth.studentId).update({ integrationTokenHash: null });
  return json({ ok: true });
}
