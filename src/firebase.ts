import { initializeApp } from 'firebase/app';
import {
  Auth,
  User,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

function createResilientAuth(): Auth {
  if (typeof window === 'undefined') {
    return getAuth(app);
  }
  try {
    // Prefer localStorage/session/memory persistence over IndexedDB so Android WebViews
    // and mobile browsers never hang with `DB_TIMEOUT (auth/internal-error)`.
    return initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createResilientAuth();
export const storage = getStorage(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const BENGALI_TO_ASCII: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeMobileDigits(raw: string): string {
  const converted = raw
    .split('')
    .map((ch) => BENGALI_TO_ASCII[ch] ?? ch)
    .join('');
  return converted.replace(/[^\d]/g, '');
}

export function isValidMobileDigits(digits: string): boolean {
  return /^\d{6,15}$/.test(digits);
}

function mobileToAuthEmail(digits: string): string {
  return `m${digits}@phone.ludomahal.app`;
}

async function runAuthWithPersistenceFallback<T>(
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('DB_TIMEOUT') || msg.includes('auth/internal-error')) {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        await setPersistence(auth, inMemoryPersistence).catch(() => {});
      }
      return await operation();
    }
    throw err;
  }
}

export async function signInWithAccountPassword(
  identifier: string,
  password: string
): Promise<User> {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('INVALID_IDENTIFIER');
    }
    if (cleanEmail !== ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
      throw new Error('ADMIN_EMAIL_ONLY');
    }
    const cred = await runAuthWithPersistenceFallback(() =>
      signInWithEmailAndPassword(auth, cleanEmail, password)
    );
    return cred.user;
  }
  const digits = normalizeMobileDigits(trimmed);
  if (!isValidMobileDigits(digits)) {
    throw new Error('INVALID_IDENTIFIER');
  }
  const cred = await runAuthWithPersistenceFallback(() =>
    signInWithEmailAndPassword(auth, mobileToAuthEmail(digits), password)
  );
  return cred.user;
}

export async function registerWithMobilePassword(
  name: string,
  mobile: string,
  password: string
): Promise<User> {
  const cleanName = Array.from(name.trim()).slice(0, 40).join('').trim();
  if (!cleanName) {
    throw new Error('MISSING_NAME');
  }
  const digits = normalizeMobileDigits(mobile);
  if (!isValidMobileDigits(digits)) {
    throw new Error('INVALID_MOBILE');
  }
  if (password.length < 6) {
    throw new Error('WEAK_PASSWORD');
  }
  const cred = await runAuthWithPersistenceFallback(() =>
    createUserWithEmailAndPassword(auth, mobileToAuthEmail(digits), password)
  );
  await updateProfile(cred.user, { displayName: cleanName });
  return cred.user;
}

export const ADMIN_BOOTSTRAP_EMAIL = 'shahabuddinma2@gmail.com';

export async function signOutUser() {
  return signOut(auth);
}

