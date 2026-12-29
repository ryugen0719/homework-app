import type { SessionPayload } from './auth-session';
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

export async function hydrateSavedAccounts(
  db: FirebaseFirestore.Firestore,
  entries: SessionPayload[],
  activeAccountId?: string | null
): Promise<SavedAccountSummary[]> {
  if (entries.length === 0) return [];
  const snaps = await Promise.all(
    entries.map((entry) => db.collection('students').doc(entry.accountId).get())
  );

  const out: SavedAccountSummary[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const snap = snaps[i];
    if (!snap.exists) continue;
    const student = snap.data() || {};
    if (student.status === 'suspended') continue;
    out.push({
      accountId: entry.accountId,
      displayName: (student.displayName as string) || (student.name as string) || 'ユーザー',
      email: (student.email as string) || entry.email || '',
      loginId: typeof student.loginId === 'string' && student.loginId ? student.loginId : null,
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
  }
) {
  const { uid, accountId, email, provider, groupId, savedEntries } = params;
  const [authUserSnap, studentSnap, groupSnap, membersSnap, accounts] = await Promise.all([
    db.collection('authUsers').doc(uid).get(),
    db.collection('students').doc(accountId).get(),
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
