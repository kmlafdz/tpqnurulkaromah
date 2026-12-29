import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

let cachedAvatarMap: Record<string, string> | null = null;
let pendingFetch: Promise<Record<string, string>> | null = null;
const avatarListeners = new Set<() => void>();

export function invalidateChatAvatarCache() {
  cachedAvatarMap = null;
  pendingFetch = null;
  avatarListeners.forEach((fn) => fn());
}

async function fetchAllUserAvatars(): Promise<Record<string, string>> {
  if (cachedAvatarMap) return cachedAvatarMap;
  if (pendingFetch) return pendingFetch;

  pendingFetch = (async () => {
    const map: Record<string, string> = {};
    try {
      const [teachersSnap, studentsSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'teachers')).catch(() => null),
        getDocs(collection(db, 'students')).catch(() => null),
        getDocs(collection(db, 'users')).catch(() => null),
      ]);

      teachersSnap?.forEach((d) => {
        const data = d.data();
        const url = String(data.photoUrl || data.photoURL || data.avatarUrl || '').trim();
        if (url) {
          map[d.id] = url;
          if (data.username) map[String(data.username)] = url;
        }
      });

      studentsSnap?.forEach((d) => {
        const data = d.data();
        const url = String(data.photoUrl || data.photoURL || data.avatarUrl || '').trim();
        if (url) {
          map[d.id] = url;
          if (data.nis) map[String(data.nis)] = url;
          if (data.studentUsername) map[String(data.studentUsername)] = url;
        }
      });

      usersSnap?.forEach((d) => {
        const data = d.data();
        const url = String(data.photoUrl || data.photoURL || data.avatarUrl || '').trim();
        if (url) {
          if (!map[d.id]) map[d.id] = url;
          if (data.username && !map[String(data.username)]) map[String(data.username)] = url;
        }
      });
    } catch {
      // Non-blocking fallback to initials
    }
    cachedAvatarMap = map;
    return map;
  })();

  return pendingFetch;
}

export function useChatAvatarMap(): Record<string, string> {
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>(() => cachedAvatarMap || {});

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchAllUserAvatars().then((map) => {
        if (active) setAvatarMap(map);
      });
    };
    load();
    avatarListeners.add(load);
    return () => {
      active = false;
      avatarListeners.delete(load);
    };
  }, []);

  return avatarMap;
}

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(ustadzah|ustadz|ust\.?|wali\s+dari|wali)\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getRoleGradient(role?: string): string {
  if (role === 'admin') return 'from-violet-600 to-indigo-700';
  if (role === 'teacher') return 'from-emerald-500 to-teal-600';
  if (role === 'student') return 'from-sky-500 to-indigo-600';
  return 'from-amber-500 to-orange-600';
}

export default function ChatAvatar({
  name,
  role,
  photoUrl,
  sizeClass = 'w-7 h-7 sm:w-8 sm:h-8',
}: {
  name: string;
  role?: string;
  photoUrl?: string;
  sizeClass?: string;
}) {
  const [imgError, setImgError] = useState(false);

  if (photoUrl && !imgError) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden shrink-0 border-2 border-white shadow-xs bg-slate-200`}
        title={name}
      >
        <img
          src={photoUrl}
          alt={name}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full shrink-0 border-2 border-white shadow-xs bg-gradient-to-br ${getRoleGradient(
        role
      )} text-white flex items-center justify-center font-black text-[10px] sm:text-[11px] select-none`}
      title={name}
    >
      {getInitials(name)}
    </div>
  );
}
