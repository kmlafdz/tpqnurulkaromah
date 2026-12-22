import type { GameDifficulty } from '@/lib/islamicQuizBank';

export type HarakatKey =
  | 'fathah'
  | 'kasrah'
  | 'dhammah'
  | 'fathatain'
  | 'kasratain'
  | 'dhammatain';

export interface HijaiyahLetterDef {
  key: string; // matches hijaiyah_<key>_<harakat>.mp3
  arabic: string;
  name: string;
  baseSound: string;
  makhraj: string;
  similarKeys: string[]; // letters with close makhraj/sound for smart distractors
}

export const HIJAIYAH_LETTERS: HijaiyahLetterDef[] = [
  { key: 'alif', arabic: 'أ', name: 'Alif', baseSound: '', makhraj: 'Tenggorokan bawah', similarKeys: ['ain', 'ha2'] },
  { key: 'ba', arabic: 'ب', name: 'Ba', baseSound: 'B', makhraj: 'Dua bibir rapat', similarKeys: ['ta', 'fa', 'mim'] },
  { key: 'ta', arabic: 'ت', name: 'Ta', baseSound: 'T', makhraj: 'Ujung lidah ke gusi atas', similarKeys: ['tha', 'tsa', 'dal'] },
  { key: 'tsa', arabic: 'ث', name: 'Tsa', baseSound: 'Ts', makhraj: 'Ujung lidah ke ujung gigi atas', similarKeys: ['sin', 'syin', 'shad'] },
  { key: 'jim', arabic: 'ج', name: 'Jim', baseSound: 'J', makhraj: 'Tengah lidah ke langit-langit', similarKeys: ['ha', 'kha', 'syin'] },
  { key: 'ha', arabic: 'ح', name: 'Ha (tipis)', baseSound: 'H', makhraj: 'Tengah tenggorokan (bersih)', similarKeys: ['ha2', 'kha', 'ain'] },
  { key: 'kha', arabic: 'خ', name: 'Kha', baseSound: 'Kh', makhraj: 'Ujung tenggorokan (berdesis)', similarKeys: ['ha', 'ghain', 'ha2'] },
  { key: 'dal', arabic: 'د', name: 'Dal', baseSound: 'D', makhraj: 'Ujung lidah ke pangkal gigi atas', similarKeys: ['dhad', 'dzal', 'ta'] },
  { key: 'dzal', arabic: 'ذ', name: 'Dzal', baseSound: 'Dz', makhraj: 'Ujung lidah ke ujung gigi atas', similarKeys: ['zai', 'zha', 'dal'] },
  { key: 'ra', arabic: 'ر', name: 'Ra', baseSound: 'R', makhraj: 'Ujung lidah bergetar halus', similarKeys: ['lam', 'zai', 'nun'] },
  { key: 'zai', arabic: 'ز', name: 'Zai', baseSound: 'Z', makhraj: 'Ujung lidah berdesir', similarKeys: ['dzal', 'zha', 'sin'] },
  { key: 'sin', arabic: 'س', name: 'Sin', baseSound: 'S', makhraj: 'Ujung lidah ke gigi bawah', similarKeys: ['syin', 'shad', 'tsa'] },
  { key: 'syin', arabic: 'ش', name: 'Syin', baseSound: 'Sy', makhraj: 'Tengah lidah (menyebar)', similarKeys: ['sin', 'shad', 'tsa'] },
  { key: 'shad', arabic: 'ص', name: 'Shad (tebal)', baseSound: 'Sh', makhraj: 'Ujung lidah (suara tebal)', similarKeys: ['sin', 'syin', 'dhad'] },
  { key: 'dhad', arabic: 'ض', name: 'Dhad (tebal)', baseSound: 'Dh', makhraj: 'Sisi lidah ke geraham atas', similarKeys: ['dal', 'zha', 'tha'] },
  { key: 'tha', arabic: 'ط', name: 'Tha (tebal)', baseSound: 'Th', makhraj: 'Ujung lidah (suara tebal)', similarKeys: ['ta', 'dhad', 'zha'] },
  { key: 'zha', arabic: 'ظ', name: 'Zha (tebal)', baseSound: 'Zh', makhraj: 'Ujung lidah ke gigi atas (tebal)', similarKeys: ['dzal', 'zai', 'dhad'] },
  { key: 'ain', arabic: 'ع', name: "'Ain", baseSound: "'", makhraj: 'Tengah tenggorokan (mendalam)', similarKeys: ['alif', 'ghain', 'ha'] },
  { key: 'ghain', arabic: 'غ', name: 'Ghain', baseSound: 'Gh', makhraj: 'Ujung tenggorokan (bergetar)', similarKeys: ['ain', 'kha', 'qaf'] },
  { key: 'fa', arabic: 'ف', name: 'Fa', baseSound: 'F', makhraj: 'Bibir bawah ke ujung gigi atas', similarKeys: ['ba', 'qaf', 'waw'] },
  { key: 'qaf', arabic: 'ق', name: 'Qaf (tebal)', baseSound: 'Q', makhraj: 'Pangkal lidah dalam', similarKeys: ['kaf', 'ghain', 'fa'] },
  { key: 'kaf', arabic: 'ك', name: 'Kaf', baseSound: 'K', makhraj: 'Pangkal lidah depan', similarKeys: ['qaf', 'lam', 'ta'] },
  { key: 'lam', arabic: 'ل', name: 'Lam', baseSound: 'L', makhraj: 'Tepi ujung lidah ke gusi atas', similarKeys: ['ra', 'nun', 'kaf'] },
  { key: 'mim', arabic: 'م', name: 'Mim', baseSound: 'M', makhraj: 'Dua bibir rapat + dengung', similarKeys: ['nun', 'ba', 'waw'] },
  { key: 'nun', arabic: 'ن', name: 'Nun', baseSound: 'N', makhraj: 'Ujung lidah ke gusi + dengung', similarKeys: ['mim', 'lam', 'ra'] },
  { key: 'waw', arabic: 'و', name: 'Waw', baseSound: 'W', makhraj: 'Dua bibir membulat', similarKeys: ['fa', 'ba', 'ya'] },
  { key: 'ha2', arabic: 'ه', name: 'Ha (besar)', baseSound: 'H', makhraj: 'Pangkal tenggorokan (dada)', similarKeys: ['ha', 'alif', 'kha'] },
  { key: 'ya', arabic: 'ي', name: 'Ya', baseSound: 'Y', makhraj: 'Tengah lidah ke langit-langit', similarKeys: ['waw', 'jim', 'alif'] },
];

export const HARAKAT_META: Record<
  HarakatKey,
  { mark: string; label: string; suffix: string; alifDisplay: string; alifSound: string }
> = {
  fathah: { mark: 'َ', label: 'Fathah', suffix: 'a', alifDisplay: 'أَ', alifSound: 'A' },
  kasrah: { mark: 'ِ', label: 'Kasrah', suffix: 'i', alifDisplay: 'إِ', alifSound: 'I' },
  dhammah: { mark: 'ُ', label: 'Dhammah', suffix: 'u', alifDisplay: 'أُ', alifSound: 'U' },
  fathatain: { mark: 'ً', label: 'Fathatain', suffix: 'an', alifDisplay: 'أً', alifSound: 'An' },
  kasratain: { mark: 'ٍ', label: 'Kasratain', suffix: 'in', alifDisplay: 'إٍ', alifSound: 'In' },
  dhammatain: { mark: 'ٌ', label: 'Dhammatain', suffix: 'un', alifDisplay: 'أٌ', alifSound: 'Un' },
};

export interface HijaiyahItem {
  id: string; // e.g. ba_fathah
  letter: HijaiyahLetterDef;
  harakat: HarakatKey;
  arabicDisplay: string; // e.g. بَ
  reading: string; // e.g. Ba, Bi, Bu, Ban, Bin, Bun
  audioUrl: string; // /audio/hijaiyah/hijaiyah_<key>_<harakat>.mp3
}

export function buildHijaiyahItem(letter: HijaiyahLetterDef, harakat: HarakatKey): HijaiyahItem {
  const hm = HARAKAT_META[harakat];
  const isAlif = letter.key === 'alif';
  const arabicDisplay = isAlif ? hm.alifDisplay : `${letter.arabic}${hm.mark}`;
  const reading = isAlif
    ? hm.alifSound
    : letter.key === 'ain'
    ? `'${hm.suffix.charAt(0).toUpperCase()}${hm.suffix.slice(1)}`
    : `${letter.baseSound}${hm.suffix}`;

  return {
    id: `${letter.key}_${harakat}`,
    letter,
    harakat,
    arabicDisplay,
    reading,
    audioUrl: `/audio/hijaiyah/hijaiyah_${letter.key}_${harakat}.mp3`,
  };
}

export interface HijaiyahRound {
  target: HijaiyahItem;
  options: HijaiyahItem[];
}

export const HIJAIYAH_DIFFICULTY_META: Record<
  GameDifficulty,
  {
    label: string;
    subtitle: string;
    multiplier: number;
    optionCount: number;
    roundSeconds: number;
    harakats: HarakatKey[];
    badgeClass: string;
  }
> = {
  mudah: {
    label: 'Mudah',
    subtitle: '28 Huruf Berharakat Fathah (A)',
    multiplier: 1,
    optionCount: 3,
    roundSeconds: 20,
    harakats: ['fathah'],
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  sedang: {
    label: 'Sedang',
    subtitle: 'Fathah, Kasrah & Dhammah (A / I / U)',
    multiplier: 1.5,
    optionCount: 4,
    roundSeconds: 18,
    harakats: ['fathah', 'kasrah', 'dhammah'],
    badgeClass: 'bg-amber-100 text-amber-700 border-amber-200',
  },
  sulit: {
    label: 'Sulit',
    subtitle: 'Full Harakat + Tanwin (An / In / Un)',
    multiplier: 2,
    optionCount: 4,
    roundSeconds: 16,
    harakats: ['fathah', 'kasrah', 'dhammah', 'fathatain', 'kasratain', 'dhammatain'],
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
};

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class HijaiyahRoundGenerator {
  private difficulty: GameDifficulty;
  private bag: HijaiyahItem[] = [];

  constructor(difficulty: GameDifficulty) {
    this.difficulty = difficulty;
    this.refill();
  }

  private refill() {
    const harakats = HIJAIYAH_DIFFICULTY_META[this.difficulty].harakats;
    const all: HijaiyahItem[] = [];
    for (const letter of HIJAIYAH_LETTERS) {
      for (const h of harakats) {
        all.push(buildHijaiyahItem(letter, h));
      }
    }
    this.bag = shuffle(all);
  }

  next(): HijaiyahRound {
    if (this.bag.length === 0) this.refill();
    const target = this.bag.pop()!;
    const meta = HIJAIYAH_DIFFICULTY_META[this.difficulty];
    const options: HijaiyahItem[] = [target];
    const usedIds = new Set<string>([target.id]);

    // 1. In Sedang/Sulit, add 1 distractor of the SAME letter with a DIFFERENT harakat!
    if (meta.harakats.length > 1) {
      const otherHarakats = shuffle(meta.harakats.filter((h) => h !== target.harakat));
      if (otherHarakats.length > 0) {
        const sameLetterDiffH = buildHijaiyahItem(target.letter, otherHarakats[0]);
        if (!usedIds.has(sameLetterDiffH.id)) {
          options.push(sameLetterDiffH);
          usedIds.add(sameLetterDiffH.id);
        }
      }
    }

    // 2. Add 1 distractor from a makhraj-similar letter with the SAME harakat
    const similarDefs = shuffle(
      target.letter.similarKeys
        .map((k) => HIJAIYAH_LETTERS.find((l) => l.key === k))
        .filter((x): x is HijaiyahLetterDef => Boolean(x))
    );
    for (const sim of similarDefs) {
      if (options.length >= meta.optionCount) break;
      const cand = buildHijaiyahItem(sim, target.harakat);
      if (!usedIds.has(cand.id)) {
        options.push(cand);
        usedIds.add(cand.id);
      }
    }

    // 3. Fill remaining slots with random distinct letters
    const randomLetters = shuffle(HIJAIYAH_LETTERS);
    for (const rl of randomLetters) {
      if (options.length >= meta.optionCount) break;
      const h = meta.harakats[Math.floor(Math.random() * meta.harakats.length)];
      const cand = buildHijaiyahItem(rl, h);
      if (!usedIds.has(cand.id) && cand.letter.key !== target.letter.key) {
        options.push(cand);
        usedIds.add(cand.id);
      }
    }

    return {
      target,
      options: shuffle(options),
    };
  }
}

// ── Cached Hijaiyah MP3 Pronunciation Player ─────────────────────────────────
const hijaiyahAudioCache = new Map<string, HTMLAudioElement>();
let activeHijaiyahAudio: HTMLAudioElement | null = null;

export function stopHijaiyahAudio() {
  if (activeHijaiyahAudio) {
    try {
      activeHijaiyahAudio.pause();
      activeHijaiyahAudio.currentTime = 0;
    } catch {}
    activeHijaiyahAudio = null;
  }
}

export function playHijaiyahAudio(item: HijaiyahItem, muted: boolean) {
  if (muted || typeof window === 'undefined' || typeof Audio === 'undefined') return;
  try {
    stopHijaiyahAudio();
    let el = hijaiyahAudioCache.get(item.audioUrl);
    if (!el) {
      el = new Audio(item.audioUrl);
      el.preload = 'auto';
      hijaiyahAudioCache.set(item.audioUrl, el);
    }
    el.currentTime = 0;
    el.volume = 1.0;
    activeHijaiyahAudio = el;
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch {}
}
