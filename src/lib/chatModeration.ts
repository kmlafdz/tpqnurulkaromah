import { addDoc, collection, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { UserRole } from '@/store/authStore';

export const BOT_SENDER_ID = 'bot_tpq';
export const BOT_SENDER_NAME = 'Nurul';
export const BOT_AVATAR_URL = '/images/nurul.jpeg';
export const MAX_DAILY_STRIKES = 3;
export const MUTE_DURATION_MS = 5 * 60 * 60 * 1000; // 5 jam

export interface ChatModerationConfig {
  enabled: boolean;
  customWords: string[];
  updatedAt?: string;
}

export interface UserModerationRecord {
  username: string;
  displayName: string;
  role: UserRole;
  date: string; // YYYY-MM-DD (local)
  strikeCount: number;
  mutedUntil: string | null; // ISO timestamp
  lastViolationAt: string;
  lastRoom?: string;
}

// Kamus dasar kata kasar / umpatan umum (dicocokkan per kata utuh agar tidak salah blokir kata normal)
export const DEFAULT_BAD_WORDS: string[] = [
  'anjing', 'anjir', 'anjay', 'anjg', 'ajg', 'anying', 'asu',
  'babi', 'bangsat', 'bgst', 'bajingan', 'brengsek', 'bedebah',
  'kontol', 'kntl', 'memek', 'mmk', 'pepek', 'ngentot', 'entot', 'jancok', 'jancuk', 'janck', 'dancok', 'cuk',
  'cok', 'kimak', 'pukimak', 'pantek', 'panteq', 'lonte', 'pelacur', 'jalang', 'sundal',
  'goblog', 'goblok', 'gblk', 'tolol', 'tll', 'bego', 'bodoh', 'idiot', 'dungu', 'oon',
  'kampret', 'keparat', 'laknat', 'setan', 'iblis', 'biadab', 'bedebah', 'bejat',
  'tai', 'taik', 'taek', 'berak', 'bacot', 'bcot', 'bacod', 'congor', 'cocot', 'nyocot',
  'bangke', 'bangkai', 'monyet', 'kunyuk', 'kampungan', 'pecundang', 'sampah',
  'fuck', 'fck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy', 'motherfucker',
  'bokep', 'porno', 'mesum', 'cabul',
];

export function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[^a-z]/g, '');
}

function collapseRepeats(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

/**
 * Checks whether a chat message contains profanity (with anti-bypass normalization).
 * Returns the matched bad word if found, or null if clean.
 */
export function detectProfanity(text: string, customWords: string[] = []): string | null {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;

  const dictionary = new Set<string>();
  const collapsedDict = new Set<string>();

  for (const w of [...DEFAULT_BAD_WORDS, ...customWords]) {
    const clean = normalizeToken(w);
    if (clean.length >= 2) {
      dictionary.add(clean);
      collapsedDict.add(collapseRepeats(clean));
    }
  }

  // 1. Word-level check (handles "anjiiing", "4nj1ng", "b.a.b.i", "g-o-b-l-o-k")
  const rawTokens = trimmed.split(/\s+/);
  for (const raw of rawTokens) {
    // Ignore @mentions and /commands
    if (raw.startsWith('@') || raw.startsWith('/')) continue;
    const norm = normalizeToken(raw);
    if (!norm || norm.length < 2) continue;
    if (dictionary.has(norm)) return norm;
    const collapsed = collapseRepeats(norm);
    if (collapsed.length >= 3 && collapsedDict.has(collapsed)) return norm;
  }

  // 2. Spaced-out single-letter bypass check (e.g., "a n j i n g" or "b a b i")
  const spacedMatch = trimmed.match(/(?:^|\s)([a-zA-Z0-9@$](?:\s+[a-zA-Z0-9@$]){2,})(?=\s|$)/g);
  if (spacedMatch) {
    for (const seq of spacedMatch) {
      const merged = normalizeToken(seq);
      if (merged.length >= 3 && (dictionary.has(merged) || collapsedDict.has(collapseRepeats(merged)))) {
        return merged;
      }
    }
  }

  return null;
}

export function isRoleModerated(role?: UserRole): boolean {
  // Admin & Guru dikecualikan; hanya Santri & Wali yang dimoderasi
  return role === 'parent' || role === 'student';
}

export function getMuteStatus(record: UserModerationRecord | null): {
  isMuted: boolean;
  mutedUntilMs: number;
  untilTimeLabel: string;
  remainingLabel: string;
} {
  if (!record?.mutedUntil) {
    return { isMuted: false, mutedUntilMs: 0, untilTimeLabel: '', remainingLabel: '' };
  }
  const untilMs = new Date(record.mutedUntil).getTime();
  const nowMs = Date.now();
  if (Number.isNaN(untilMs) || untilMs <= nowMs) {
    return { isMuted: false, mutedUntilMs: 0, untilTimeLabel: '', remainingLabel: '' };
  }

  const diffMs = untilMs - nowMs;
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const remainingLabel = hours > 0 ? `${hours} jam ${mins} menit` : `${mins} menit`;
  const untilTimeLabel = new Date(untilMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    isMuted: true,
    mutedUntilMs: untilMs,
    untilTimeLabel: `${untilTimeLabel} WIB`,
    remainingLabel,
  };
}

export async function recordChatViolation(params: {
  username: string;
  displayName: string;
  role: UserRole;
  roomLabel: string;
}): Promise<{
  strikeCount: number;
  isMutedNow: boolean;
  mutedUntil: string | null;
  botMessageText: string;
}> {
  const today = getLocalDateKey();
  const ref = doc(db, 'chat_moderation', params.username);
  const snap = await getDoc(ref);
  const existing = snap.exists() ? (snap.data() as UserModerationRecord) : null;

  // Reset daily strike count automatically when date changes
  const prevCount = existing && existing.date === today ? Number(existing.strikeCount || 0) : 0;
  const nextCount = prevCount + 1;
  const isMutedNow = nextCount >= MAX_DAILY_STRIKES;
  const nowIso = new Date().toISOString();
  const mutedUntil = isMutedNow
    ? new Date(Date.now() + MUTE_DURATION_MS).toISOString()
    : existing?.mutedUntil && new Date(existing.mutedUntil).getTime() > Date.now()
      ? existing.mutedUntil
      : null;

  const record: UserModerationRecord = {
    username: params.username,
    displayName: params.displayName || params.username,
    role: params.role,
    date: today,
    strikeCount: nextCount,
    mutedUntil,
    lastViolationAt: nowIso,
    lastRoom: params.roomLabel,
  };

  await setDoc(ref, record, { merge: true });

  // Audit log for Admin/Guru monitoring
  await addDoc(collection(db, 'audit_logs'), {
    action: isMutedNow ? 'CHAT_BOT_MUTE' : 'CHAT_BOT_DELETE',
    user: BOT_SENDER_NAME,
    details: isMutedNow
      ? `Membisukan (mute 5 jam) ${params.displayName} (${params.username}) di ${params.roomLabel} karena 3× mengirim kata kasar hari ini.`
      : `Menghapus pesan kata kasar dari ${params.displayName} (${params.username}) di ${params.roomLabel} (Peringatan ${nextCount}/${MAX_DAILY_STRIKES}).`,
    timestamp: nowIso,
  }).catch(() => {});

  const untilLabel = mutedUntil
    ? new Date(mutedUntil).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : '';

  const botMessageText = isMutedNow
    ? `Mohon maaf ya ${params.displayName} 🙏 Pesannya barusan Nurul hapus karena sudah 3 kali hari ini ada kata yang kurang pantas. Untuk sementara, chat-nya Nurul istirahatkan dulu 5 jam sampai pukul ${untilLabel} WIB ya. Nanti kita ngobrol lagi dengan bahasa yang lebih baik 🌿`
    : nextCount === 2
      ? `Eh, ${params.displayName} 🙏 Pesannya Nurul hapus lagi ya karena masih ada kata yang kurang baik. Hati-hati ya, satu kali lagi hari ini Nurul izin istirahatkan dulu chat-nya selama 5 jam (Pengingat 2/3 hari ini).`
      : `Assalamu'alaikum ${params.displayName} 😊 Pesannya barusan Nurul hapus dulu ya karena ada kata yang kurang pantas. Yuk kita jaga ucapan bareng-bareng biar obrolan di TPQ tetap adem! (Pengingat 1/3 hari ini)`;

  return {
    strikeCount: nextCount,
    isMutedNow,
    mutedUntil,
    botMessageText,
  };
}

export async function unmuteChatUser(username: string, adminActor: string): Promise<void> {
  const nowIso = new Date().toISOString();
  await setDoc(
    doc(db, 'chat_moderation', username),
    {
      strikeCount: 0,
      mutedUntil: null,
      lastViolationAt: nowIso,
    },
    { merge: true }
  );

  await addDoc(collection(db, 'audit_logs'), {
    action: 'CHAT_BOT_UNMUTE',
    user: adminActor,
    details: `Melepas mute & mereset pelanggaran chat untuk akun ${username}.`,
    timestamp: nowIso,
  }).catch(() => {});
}
