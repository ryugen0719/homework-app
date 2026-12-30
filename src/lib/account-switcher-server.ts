import { isSessionVersionValid, type SessionPayload } from './auth-session';
import {
  DEFAULT_STUDENT_COLORS,
  DEFAULT_STUDENT_ICONS,
  MAX_MEMBERS_PER_GROUP,
} from './homework-server';
import { isValidSchoolLevel } from './subject-classifier';

export interface SavedAccountSummary {
  accountId: string;
  displayName: string;
  email: string;
  loginId: string | null;
  provider: string;
  color: string;
  icon: string;
  avatarUrl: string;
  isActive: boolean;
}

function maskEmail(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) return '';
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!domain) return `${local[0]}***`;
  const prefix = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

function maskLoginId(loginId: string | null): string | null {
  if (!loginId) return null;
  const trimmed = loginId.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 2) return `${trimmed[0]}***`;
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-1)}`;
}

export async function hydrateSavedAccounts(
  db: FirebaseFirestore.Firestore,
  entries: SessionPayload[],
  activeAccountId?: string | null,
  options?: { maskSensitive?: boolean }
): Promise<SavedAccountSummary[]> {
  if (entries.length === 0) return [];
  const snaps = await Promise.all(
    entries.map((entry) => db.collection('students').doc(entry.accountId).get())
  );

  const maskSensitive = Boolean(options?.maskSensitive);
  const out: SavedAccountSummary[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const snap = snaps[i];
    if (!snap.exists) continue;
    const student = snap.data() || {};
    if (student.status === 'suspended') continue;
    if (!isSessionVersionValid(entry, student)) continue;
    const rawEmail = (student.email as string) || entry.email || '';
    const rawLoginId =
      typeof student.loginId === 'string' && student.loginId ? student.loginId : null;
    out.push({
      accountId: entry.accountId,
      displayName: (student.displayName as string) || (student.name as string) || 'ユーザー',
      email: maskSensitive ? maskEmail(rawEmail) : rawEmail,
      loginId: maskSensitive ? maskLoginId(rawLoginId) : rawLoginId,
      provider: entry.provider || 'unknown',
      color: (student.color as string) || DEFAULT_STUDENT_COLORS[0],
      icon: (student.icon as string) || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: (student.avatarUrl as string) || '',
      isActive: Boolean(activeAccountId && entry.accountId === activeAccountId),
    });
  }
  return out;
}

export async function buildAuthenticatedSessionPayload(
  db: FirebaseFirestore.Firestore,
  params: {
    uid: string;
    accountId: string;
    email: string;
    provider: string;
    groupId: string;
    savedEntries: SessionPayload[];
    prefetchedStudentSnap?: FirebaseFirestore.DocumentSnapshot;
  }
) {
  const { uid, accountId, email, provider, groupId, savedEntries, prefetchedStudentSnap } = params;
  const [authUserSnap, studentSnap, groupSnap, membersSnap, accounts] = await Promise.all([
    db.collection('authUsers').doc(uid).get(),
    prefetchedStudentSnap
      ? Promise.resolve(prefetchedStudentSnap)
      : db.collection('students').doc(accountId).get(),
    db.collection('groups').doc(groupId).get(),
    db.collection('groups').doc(groupId).collection('members').get(),
    hydrateSavedAccounts(db, savedEntries, accountId),
  ]);

  const authUser = authUserSnap.exists ? authUserSnap.data() || {} : {};
  const student = studentSnap.exists ? studentSnap.data() || {} : {};
  const group = groupSnap.exists ? groupSnap.data() || {} : {};
  const activeMembersCount = membersSnap.docs.filter((d) => d.data()?.status !== 'suspended').length;

  return {
    authenticated: true,
    user: {
      uid,
      accountId,
      email: (authUser.email as string) || email || '',
      provider: (authUser.provider as string) || provider || 'unknown',
      loginId: typeof student.loginId === 'string' && student.loginId ? student.loginId : null,
      hasLoginPassword: Boolean(student.loginPasswordHash && student.loginPasswordSalt),
      displayName: (student.displayName as string) || (student.name as string) || 'ユーザー',
      color: (student.color as string) || DEFAULT_STUDENT_COLORS[0],
      icon: (student.icon as string) || DEFAULT_STUDENT_ICONS[0],
      avatarUrl: (student.avatarUrl as string) || '',
      schoolLevel: isValidSchoolLevel(student.schoolLevel) ? student.schoolLevel : 'high_school',
      onboardingCompleted: student.onboardingCompleted !== false,
      linkedLegacy: Boolean(authUser.linkedLegacyStudentId),
      rankingOptOut: Boolean(student.rankingOptOut),
    },
    group: {
      id: groupId,
      name: (group.name as string) || '自習室',
      ownerId: (group.ownerId as string) || accountId,
      isOwner: (group.ownerId as string) === accountId,
      inviteCode: (group.inviteCode as string) || '',
      inviteExpiresAt: (group.inviteExpiresAt as string) || null,
      memberCount: activeMembersCount,
      maxMembers: MAX_MEMBERS_PER_GROUP,
    },
    accounts,
  };
}
