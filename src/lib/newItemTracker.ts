import { useEffect, useState } from 'react';

export type TrackedSection =
  | 'materi'
  | 'kalender'
  | 'pembayaran'
  | 'rapot'
  | 'pengumuman'
  | 'ujian';

const STORAGE_KEY = (username: string, section: TrackedSection) =>
  `tpq_seen_${username}_${section}`;

// Keeps the previous lastSeen timestamp for the current page visit so items newer
// than the previous visit stay highlighted while the red dot immediately disappears!
const sessionPrevSeen = new Map<string, string>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function getSectionLastSeen(username: string, section: TrackedSection): string {
  if (!username) return '';
  const key = STORAGE_KEY(username, section);
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  // First visit: default to 24h ago so genuinely new items from today show up once
  const fallback = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  try {
    localStorage.setItem(key, fallback);
  } catch {}
  return fallback;
}

export function markSectionSeen(username: string, section: TrackedSection): string {
  if (!username) return '';
  const key = STORAGE_KEY(username, section);
  const prev = getSectionLastSeen(username, section);
  if (!sessionPrevSeen.has(key)) {
    sessionPrevSeen.set(key, prev);
  }
  const now = new Date().toISOString();
  try {
    localStorage.setItem(key, now);
  } catch {}
  notifyListeners();
  return sessionPrevSeen.get(key) || prev;
}

export function getHighlightCutoff(username: string, section: TrackedSection): string {
  if (!username) return '';
  const key = STORAGE_KEY(username, section);
  return sessionPrevSeen.get(key) || getSectionLastSeen(username, section);
}

export function isTimestampNew(timestamp: string | undefined | null, cutoffIso: string): boolean {
  if (!timestamp || !cutoffIso) return false;
  return String(timestamp) > cutoffIso;
}

/**
 * React hook that re-evaluates whenever any section is marked seen.
 */
export function useSectionSeenVersion(): number {
  const [ver, setVer] = useState(0);
  useEffect(() => {
    const fn = () => setVer((v) => v + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return ver;
}
