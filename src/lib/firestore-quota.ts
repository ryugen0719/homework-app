import { NextResponse } from 'next/server';

export const FIRESTORE_QUOTA_ERROR_CODE = 'FIRESTORE_QUOTA_EXCEEDED' as const;

export const QUOTA_EXCEEDED_USER_MESSAGE =
  '本日のデータベース利用上限に達したため、クラウドへの同期を一時停止しています。端末への一時保存は引き続き利用できます。';

export class FirestoreQuotaExceededError extends Error {
  readonly code = FIRESTORE_QUOTA_ERROR_CODE;

  constructor(message = QUOTA_EXCEEDED_USER_MESSAGE) {
    super(message);
    this.name = 'FirestoreQuotaExceededError';
  }
}

const QUOTA_MESSAGE_RE = /RESOURCE_EXHAUSTED|quota\s*exceeded|daily.*limit|exceeded.*quota/i;

export function isFirestoreQuotaError(error: unknown, depth = 0): boolean {
  if (!error || depth > 3) return false;
  if (error instanceof FirestoreQuotaExceededError) return true;

  if (typeof error === 'string') {
    return QUOTA_MESSAGE_RE.test(error);
  }

  if (typeof error === 'object') {
    const record = error as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
      cause?: unknown;
    };

    if (
      record.code === 8 ||
      record.code === '8' ||
      record.code === 'RESOURCE_EXHAUSTED' ||
      record.code === 'resource-exhausted' ||
      record.code === FIRESTORE_QUOTA_ERROR_CODE
    ) {
      return true;
    }

    if (typeof record.message === 'string' && QUOTA_MESSAGE_RE.test(record.message)) {
      return true;
    }

    if (typeof record.details === 'string' && QUOTA_MESSAGE_RE.test(record.details)) {
      return true;
    }

    if (record.cause !== undefined && isFirestoreQuotaError(record.cause, depth + 1)) {
      return true;
    }
  }

  return false;
}

export function quotaExceededResponse(message = QUOTA_EXCEEDED_USER_MESSAGE) {
  return NextResponse.json(
    {
      error: message,
      code: FIRESTORE_QUOTA_ERROR_CODE,
      quotaExceeded: true,
    },
    {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
