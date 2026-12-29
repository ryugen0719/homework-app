'use client';

import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
}

function getClientAuth(): Auth {
  if (!isFirebaseClientConfigured()) {
    throw new Error('Firebase Authentication の環境変数が設定されていません');
  }
  const app: FirebaseApp = getApps()[0] || initializeApp(firebaseConfig);
  return getAuth(app);
}

export async function signInWithGoogle(): Promise<{ idToken: string; email: string } | null> {
  const auth = getClientAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken(true);
    return { idToken, email: result.user.email || '' };
  } catch (err) {
    const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function consumeGoogleRedirectIdToken(): Promise<{ idToken: string; email: string } | null> {
  if (!isFirebaseClientConfigured()) return null;
  const auth = getClientAuth();
  const result = await getRedirectResult(auth);
  if (!result?.user) return null;
  const idToken = await result.user.getIdToken(true);
  return { idToken, email: result.user.email || '' };
}

export async function signUpWithEmail(
  email: string,
  password: string
): Promise<{ email: string }> {
  const auth = getClientAuth();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await sendEmailVerification(credential.user);
  return { email: credential.user.email || email.trim() };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<
  | { needsEmailVerification: true; email: string }
  | { needsEmailVerification: false; idToken: string; email: string }
> {
  const auth = getClientAuth();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  await reload(credential.user);
  if (!credential.user.emailVerified) {
    return {
      needsEmailVerification: true,
      email: credential.user.email || email.trim(),
    };
  }
  const idToken = await credential.user.getIdToken(true);
  return {
    needsEmailVerification: false,
    idToken,
    email: credential.user.email || email.trim(),
  };
}

export async function resendVerificationEmail(): Promise<void> {
  const auth = getClientAuth();
  if (!auth.currentUser) {
    throw new Error('もう一度ログインしてから確認メールを再送してください');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function checkEmailVerifiedAndGetToken(): Promise<string | null> {
  const auth = getClientAuth();
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  if (!auth.currentUser.emailVerified) return null;
  return auth.currentUser.getIdToken(true);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const auth = getClientAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseClientConfigured()) return;
  try {
    const auth = getClientAuth();
    await signOut(auth);
  } catch {
    // ignore
  }
}

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'ログインがキャンセルされました。';
    case 'auth/invalid-email':
      return 'メールアドレスの形式を確認してください。';
    case 'auth/email-already-in-use':
      return 'このメールアドレスはすでに登録されています。ログインをお試しください。';
    case 'auth/weak-password':
      return 'パスワードは6文字以上で入力してください。';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'メールアドレスまたはパスワードが正しくありません。';
    case 'auth/too-many-requests':
      return '試行回数が上限に達しました。しばらくしてからお試しください。';
    case 'auth/network-request-failed':
      return '通信エラーが発生しました。接続状況を確認してください。';
    case 'auth/operation-not-allowed':
      return 'このログイン方式は現在有効化されていません。';
    default:
      return err instanceof Error && err.message
        ? err.message
        : '認証に失敗しました。もう一度お試しください。';
  }
}
