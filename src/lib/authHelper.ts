import { useEffect } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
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
  getDoc,
  doc,
  setDoc,
  updateDoc,
  deleteField,
} from 'firebase/firestore';
import { auth, db, firebaseConfig } from '@/lib/firebase';

export type AppUserRole = 'admin' | 'teacher' | 'parent' | 'student';

export interface AuthUserProfile {
  uid: string;
  username: string;
  role: AppUserRole;
  isActive: boolean;
  isFirstLogin?: boolean;
  displayName?: string;
  studentId?: string;
}

export function generateStudentUsername(studentName: string, nis: string): string {
  const firstWord = (studentName || 'SANTRI')
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  const base = firstWord || 'SANTRI';
  const suffix = (nis || '').replace(/[^0-9]/g, '').slice(-4) || String(Date.now()).slice(-4);
  return `${base}${suffix}`;
}

export async function ensureStudentAccount(nis: string, studentName: string): Promise<string> {
  const studentRef = doc(db, 'students', nis);
  const sSnap = await getDoc(studentRef);
  const existingUsername = sSnap.exists() ? String(sSnap.data()?.studentUsername || '').trim().toUpperCase() : '';
  const studentUsername = existingUsername || generateStudentUsername(studentName, nis);

  const userRef = doc(db, 'users', studentUsername);
  const uSnap = await getDoc(userRef);
  if (!uSnap.exists()) {
    await setDoc(userRef, {
      username: studentUsername,
      password: '1234',
      role: 'student',
      studentId: nis,
      isActive: true,
      isFirstLogin: true,
      createdAt: new Date().toISOString(),
    });
  }

  if (!existingUsername) {
    await updateDoc(studentRef, { studentUsername }).catch(async () => {
      await setDoc(studentRef, { studentUsername }, { merge: true });
    });
  }

  return studentUsername;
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

export async function resolveAccountDisplayName(
  username: string,
  role: AppUserRole,
  studentId?: string
): Promise<string> {
  try {
    if (role === 'admin') return username === 'kemaldev' ? 'Developer Admin' : 'Admin TPQ';
    if (role === 'teacher') {
      const snap = await getDoc(doc(db, 'teachers', username));
      if (snap.exists() && snap.data()?.name) return String(snap.data().name);
      return `Guru ${username}`;
    }
    const targetNis = role === 'student' ? (studentId || username) : username;
    const snap = await getDoc(doc(db, 'students', targetNis));
    if (snap.exists() && snap.data()?.name) return String(snap.data().name);
    return `Santri ${targetNis}`;
  } catch {
    return username;
  }
}

export function getHomePathForRole(role: AppUserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'teacher') return '/guru';
  if (role === 'student') return '/santri';
  return '/orang-tua';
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
    if (data.password !== undefined) {
      updateDoc(doc(db, 'users', userDoc.id), {
        authMigrated: true,
        password: deleteField(),
      }).catch(() => {});
    }
    const role = data.role as AppUserRole;
    const displayName = await resolveAccountDisplayName(data.username, role, data.studentId);
    return {
      status: 'ok',
      user: {
        uid: userDoc.id,
        username: data.username,
        role,
        isActive: data.isActive,
        isFirstLogin: data.isFirstLogin,
        displayName,
        ...(data.studentId ? { studentId: data.studentId } : {}),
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
      if (createErr?.code === 'auth/email-already-in-use') {
        await signInWithEmailAndPassword(auth, virtualEmail, authPassword);
      } else {
        throw createErr;
      }
    }

    const role = data.role as AppUserRole;
    const displayName = await resolveAccountDisplayName(data.username, role, data.studentId);
    return {
      status: 'ok',
      user: {
        uid: userDoc.id,
        username: data.username,
        role,
        isActive: data.isActive,
        isFirstLogin: data.isFirstLogin,
        displayName,
        ...(data.studentId ? { studentId: data.studentId } : {}),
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
        displayName: 'Developer Admin',
      },
    };
  }

  return { status: 'invalid' };
}

function getSubAccountVerifierAuth() {
  const existing = getApps().find((a) => a.name === 'sub-auth-verifier');
  const secondaryApp = existing || initializeApp(firebaseConfig, 'sub-auth-verifier');
  return getAuth(secondaryApp);
}

/**
 * Verifies a sub-account's credentials without overwriting the primary Firebase Auth session.
 */
export async function verifySubAccountCredentials(
  rawUsername: string,
  rawPassword: string
): Promise<Exclude<VirtualLoginResult, { status: 'bootstrap_admin'; user: AuthUserProfile }>> {
  const searchUsername = normalizeLoginUsername(rawUsername);
  const virtualEmail = toVirtualEmail(searchUsername);
  const authPassword = toAuthPassword(rawPassword);
  const usersRef = collection(db, 'users');
  const verifierAuth = getSubAccountVerifierAuth();

  try {
    await signInWithEmailAndPassword(verifierAuth, virtualEmail, authPassword);
    await signOut(verifierAuth).catch(() => {});

    const snap = await getDocs(query(usersRef, where('username', '==', searchUsername)));
    if (snap.empty) return { status: 'invalid' };
    const userDoc = snap.docs[0];
    const data = userDoc.data();
    if (!data.isActive) return { status: 'inactive' };

    const role = data.role as AppUserRole;
    const displayName = await resolveAccountDisplayName(data.username, role, data.studentId);
    return {
      status: 'ok',
      user: {
        uid: userDoc.id,
        username: data.username,
        role,
        isActive: data.isActive,
        isFirstLogin: data.isFirstLogin,
        displayName,
        ...(data.studentId ? { studentId: data.studentId } : {}),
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

  // Fallback for legacy unmigrated sub-account
  const legacySnap = await getDocs(
    query(usersRef, where('username', '==', searchUsername), where('password', '==', rawPassword))
  );
  if (legacySnap.empty) return { status: 'invalid' };

  const userDoc = legacySnap.docs[0];
  const data = userDoc.data();
  if (!data.isActive) return { status: 'inactive' };

  try {
    await createUserWithEmailAndPassword(verifierAuth, virtualEmail, authPassword);
    await signOut(verifierAuth).catch(() => {});
    await updateDoc(doc(db, 'users', userDoc.id), {
      authMigrated: true,
      password: deleteField(),
    });
  } catch (createErr: any) {
    if (createErr?.code === 'auth/email-already-in-use') {
      await signInWithEmailAndPassword(verifierAuth, virtualEmail, authPassword);
      await signOut(verifierAuth).catch(() => {});
    } else {
      throw createErr;
    }
  }

  const role = data.role as AppUserRole;
  const displayName = await resolveAccountDisplayName(data.username, role, data.studentId);
  return {
    status: 'ok',
    user: {
      uid: userDoc.id,
      username: data.username,
      role,
      isActive: data.isActive,
      isFirstLogin: data.isFirstLogin,
      displayName,
      ...(data.studentId ? { studentId: data.studentId } : {}),
    },
  };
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
