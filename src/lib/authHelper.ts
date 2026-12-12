import { useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updatePassword,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  setDoc,
  updateDoc,
  deleteField,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export interface AuthUserProfile {
  uid: string;
  username: string;
  role: 'admin' | 'teacher' | 'parent';
  isActive: boolean;
  isFirstLogin?: boolean;
}

export function normalizeLoginUsername(username: string): string {
  const trimmed = username.trim();
  return trimmed.toLowerCase() === 'kemaldev' ? 'kemaldev' : trimmed.toUpperCase();
}

export function toVirtualEmail(username: string): string {
  return `${normalizeLoginUsername(username).toLowerCase()}@tpq.nurulkaromah.local`;
}

/**
 * Firebase Auth enforces >= 6 chars. Existing TPQ accounts may use 4-char PINs (e.g. "1234").
 * Deterministic suffixing keeps user-entered passwords working without changing UX.
 */
export function toAuthPassword(rawPassword: string): string {
  return rawPassword.length >= 6 ? rawPassword : `${rawPassword}__tpqnk`;
}

export type VirtualLoginResult =
  | { status: 'ok'; user: AuthUserProfile }
  | { status: 'inactive' }
  | { status: 'invalid' }
  | { status: 'bootstrap_admin'; user: AuthUserProfile };

export async function signInWithVirtualAuth(
  rawUsername: string,
  rawPassword: string
): Promise<VirtualLoginResult> {
  const searchUsername = normalizeLoginUsername(rawUsername);
  const virtualEmail = toVirtualEmail(searchUsername);
  const authPassword = toAuthPassword(rawPassword);
  const usersRef = collection(db, 'users');

  // 1. Try standard Firebase Auth sign-in first
  try {
    await signInWithEmailAndPassword(auth, virtualEmail, authPassword);
    const q = query(usersRef, where('username', '==', searchUsername));
    const snap = await getDocs(q);
    if (snap.empty) {
      await signOut(auth);
      return { status: 'invalid' };
    }
    const userDoc = snap.docs[0];
    const data = userDoc.data();
    if (!data.isActive) {
      await signOut(auth);
      return { status: 'inactive' };
    }
    // Clean up any leftover plaintext password after successful Auth sign-in
    if (data.password !== undefined) {
      updateDoc(doc(db, 'users', userDoc.id), {
        authMigrated: true,
        password: deleteField(),
      }).catch(() => {});
    }
    return {
      status: 'ok',
      user: {
        uid: userDoc.id,
        username: data.username,
        role: data.role as 'admin' | 'teacher' | 'parent',
        isActive: data.isActive,
        isFirstLogin: data.isFirstLogin,
      },
    };
  } catch (authErr: any) {
    const code = authErr?.code || '';
    const isUnmigratedOrBadCred =
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password';
    if (!isUnmigratedOrBadCred) {
      throw authErr;
    }
  }

  // 2. Fallback: verify legacy Firestore `users` record and auto-migrate to Firebase Auth
  const legacyQuery = query(
    usersRef,
    where('username', '==', searchUsername),
    where('password', '==', rawPassword)
  );
  const legacySnap = await getDocs(legacyQuery);

  if (!legacySnap.empty) {
    const userDoc = legacySnap.docs[0];
    const data = userDoc.data();

    if (!data.isActive) {
      return { status: 'inactive' };
    }

    try {
      await createUserWithEmailAndPassword(auth, virtualEmail, authPassword);
      await updateDoc(doc(db, 'users', userDoc.id), {
        authMigrated: true,
        password: deleteField(),
      });
    } catch (createErr: any) {
      // If email already exists in Firebase Auth (e.g. password was reset in Firestore by admin),
      // try signing in with the new password; if that fails, rethrow.
      if (createErr?.code === 'auth/email-already-in-use') {
        await signInWithEmailAndPassword(auth, virtualEmail, authPassword);
      } else {
        throw createErr;
      }
    }

    return {
      status: 'ok',
      user: {
        uid: userDoc.id,
        username: data.username,
        role: data.role as 'admin' | 'teacher' | 'parent',
        isActive: data.isActive,
        isFirstLogin: data.isFirstLogin,
      },
    };
  }

  // 3. Bootstrap default admin if `users` collection is completely empty
  const allUsersSnap = await getDocs(usersRef);
  if (allUsersSnap.empty && searchUsername === 'kemaldev' && rawPassword === '1234') {
    await createUserWithEmailAndPassword(auth, virtualEmail, authPassword);
    await setDoc(doc(usersRef, 'admin_1'), {
      username: 'kemaldev',
      role: 'admin',
      isActive: true,
      authMigrated: true,
    });
    return {
      status: 'bootstrap_admin',
      user: {
        uid: 'admin_1',
        username: 'kemaldev',
        role: 'admin',
        isActive: true,
      },
    };
  }

  return { status: 'invalid' };
}

export async function syncCurrentAuthPassword(newRawPassword: string): Promise<void> {
  if (auth.currentUser) {
    await updatePassword(auth.currentUser, toAuthPassword(newRawPassword));
  }
}

export function useRequireFirebaseAuth(
  isHydrated: boolean,
  userData: AuthUserProfile | null,
  onInvalidSession: () => void
): void {
  useEffect(() => {
    if (!isHydrated || !userData) return;
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        onInvalidSession();
      }
    });
    return () => unsub();
  }, [isHydrated, userData, onInvalidSession]);
}
