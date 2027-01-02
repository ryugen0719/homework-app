import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { RelayHttpError } from './studyquest-relay';

const STUDYQUEST_ADMIN_APP_NAME = 'studyquest';

function getStudyQuestAdminEnv(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const projectId = (process.env.STUDYQUEST_FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.STUDYQUEST_FIREBASE_CLIENT_EMAIL || '').trim();
  const rawPrivateKey = process.env.STUDYQUEST_FIREBASE_PRIVATE_KEY || '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n').trim();
  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }
  return { projectId, clientEmail, privateKey };
}

export function isStudyQuestAdminConfigured(): boolean {
  return getStudyQuestAdminEnv() !== null;
}

export function getStudyQuestAdminApp(): App {
  const existing = getApps().find((a) => a.name === STUDYQUEST_ADMIN_APP_NAME);
  if (existing) {
    return existing;
  }

  const env = getStudyQuestAdminEnv();
  if (!env) {
    throw new RelayHttpError(
      503,
      'Study Quest 側のサービスアカウント設定（STUDYQUEST_FIREBASE_CLIENT_EMAIL / STUDYQUEST_FIREBASE_PRIVATE_KEY）が未設定です。',
      'studyquest_admin_unconfigured'
    );
  }

  return initializeApp(
    {
      credential: cert({
        projectId: env.projectId,
        clientEmail: env.clientEmail,
        privateKey: env.privateKey,
      }),
      projectId: env.projectId,
    },
    STUDYQUEST_ADMIN_APP_NAME
  );
}

export function getStudyQuestAuth(): Auth {
  return getAuth(getStudyQuestAdminApp());
}

export function getStudyQuestFirestore(): Firestore {
  return getFirestore(getStudyQuestAdminApp());
}
