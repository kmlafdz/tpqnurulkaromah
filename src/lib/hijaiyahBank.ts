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
  similarKeys: string[];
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

const LETTER_BY_KEY = new Map<string, HijaiyahLetterDef>(
  HIJAIYAH_LETTERS.map((l) => [l.key, l])
);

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
  id: string;
  letter: HijaiyahLetterDef;
  harakat: HarakatKey;
  arabicDisplay: string;
  reading: string;
  audioUrl: string;
}

/**
 * Represents either a single vowelized letter (Mudah / Sedang)
 * or a connected 2-3 letter Hijaiyah syllable word (Sulit).
 */
export interface HijaiyahChallenge {
  id: string;
  items: HijaiyahItem[];
  arabicDisplay: string; // connected Arabic string, e.g. بَ or كُتِبَ
  reading: string; // e.g. Ba or Ku-Ti-Ba
  badgeLabel: string; // e.g. Fathah or 3 Huruf
  makhrajHint: string;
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

export function buildChallengeFromItems(items: HijaiyahItem[]): HijaiyahChallenge {
  if (items.length === 1) {
    const it = items[0];
    return {
      id: it.id,
      items,
      arabicDisplay: it.arabicDisplay,
      reading: it.reading,
      badgeLabel: HARAKAT_META[it.harakat].label,
      makhrajHint: it.letter.makhraj,
    };
  }
  return {
    id: items.map((i) => i.id).join('__'),
    items,
    arabicDisplay: items.map((i) => i.arabicDisplay).join(''),
    reading: items.map((i) => i.reading).join('-'),
    badgeLabel: `${items.length} Huruf`,
    makhrajHint: items.map((i) => i.letter.name).join(' + '),
  };
}

export interface HijaiyahRound {
  target: HijaiyahChallenge;
  options: HijaiyahChallenge[];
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
    subtitle: 'Rangkaian 2–3 Huruf + Tanwin',
    multiplier: 2,
    optionCount: 4,
    roundSeconds: 18,
    harakats: ['fathah', 'kasrah', 'dhammah', 'fathatain', 'kasratain', 'dhammatain'],
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
};

// Curated meaningful 2 & 3 letter Arabic roots/words for Sulit mode (natural Iqro/Quran reading!)
const SULIT_WORD_SEEDS: [string, HarakatKey][][] = [
  [['kaf', 'fathah'], ['ta', 'fathah'], ['ba', 'fathah']],        // كَتَبَ
  [['kaf', 'dhammah'], ['ta', 'kasrah'], ['ba', 'fathah']],      // كُتِبَ
  [['qaf', 'fathah'], ['ra', 'fathah'], ['alif', 'fathah']],     // قَرَأَ
  [['sin', 'fathah'], ['mim', 'kasrah'], ['ain', 'fathah']],     // سَمِعَ
  [['ain', 'fathah'], ['lam', 'kasrah'], ['mim', 'fathah']],     // عَلِمَ
  [['ha', 'fathah'], ['mim', 'kasrah'], ['dal', 'fathah']],      // حَمِدَ
  [['syin', 'fathah'], ['kaf', 'fathah'], ['ra', 'fathah']],     // شَكَرَ
  [['fa', 'fathah'], ['ta', 'fathah'], ['ha', 'fathah']],        // فَتَحَ
  [['nun', 'fathah'], ['shad', 'fathah'], ['ra', 'fathah']],     // نَصَرَ
  [['shad', 'fathah'], ['ba', 'fathah'], ['ra', 'fathah']],      // صَبَرَ
  [['dzal', 'fathah'], ['kaf', 'fathah'], ['ra', 'fathah']],     // ذَكَرَ
  [['tha', 'fathah'], ['lam', 'fathah'], ['ba', 'fathah']],      // طَلَبَ
  [['ra', 'fathah'], ['ha', 'kasrah'], ['mim', 'fathah']],       // رَحِمَ
  [['jim', 'fathah'], ['lam', 'fathah'], ['sin', 'fathah']],     // جَلَسَ
  [['kha', 'fathah'], ['ra', 'fathah'], ['jim', 'fathah']],      // خَرَجَ
  [['dal', 'fathah'], ['kha', 'fathah'], ['lam', 'fathah']],     // دَخَلَ
  [['ba', 'fathah'], ['ta', 'fathatain']],                       // بَتً
  [['ha', 'fathah'], ['qaf', 'dhammatain']],                     // حَقٌ
  [['sin', 'fathah'], ['lam', 'kasratain']],                     // سَلٍ
  [['shad', 'fathah'], ['fa', 'fathatain']],                     // صَفً
  [['qaf', 'dhammah'], ['lam', 'fathah']],                       // قُلَ
  [['mim', 'kasrah'], ['nun', 'fathah']],                        // مِنَ
  [['ain', 'fathah'], ['nun', 'kasratain']],                     // عَنٍ
  [['gha' in LETTER_BY_KEY ? 'gha' : 'ghain', 'fathah'], ['fa', 'fathah'], ['ra', 'fathah']], // غَفَرَ
  [['dhad', 'fathah'], ['ra', 'fathah'], ['ba', 'fathah']],      // ضَرَبَ
  [['zha', 'fathah'], ['ha2', 'fathah'], ['ra', 'fathah']],      // ظَهَرَ
  [['tsa', 'fathah'], ['ba', 'fathah'], ['ta', 'fathah']],       // ثَبَتَ
  [['zai', 'fathah'], ['ra', 'fathah'], ['ain', 'fathah']],      // زَرَعَ
];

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
  private singleBag: HijaiyahItem[] = [];
  private multiBag: HijaiyahChallenge[] = [];

  constructor(difficulty: GameDifficulty) {
    this.difficulty = difficulty;
    this.refill();
  }

  private refill() {
    if (this.difficulty === 'sulit') {
      const built: HijaiyahChallenge[] = SULIT_WORD_SEEDS.map((seq) => {
        const items = seq.map(([k, h]) => buildHijaiyahItem(LETTER_BY_KEY.get(k) || HIJAIYAH_LETTERS[0], h));
        return buildChallengeFromItems(items);
      });
      this.multiBag = shuffle(built);
      return;
    }

    const harakats = HIJAIYAH_DIFFICULTY_META[this.difficulty].harakats;
    const all: HijaiyahItem[] = [];
    for (const letter of HIJAIYAH_LETTERS) {
      for (const h of harakats) {
        all.push(buildHijaiyahItem(letter, h));
      }
    }
    this.singleBag = shuffle(all);
  }

  private nextSulitRound(): HijaiyahRound {
    if (this.multiBag.length === 0) this.refill();
    const target = this.multiBag.pop()!;
    const options: HijaiyahChallenge[] = [target];
    const usedIds = new Set<string>([target.id]);

    const simpleHarakats: HarakatKey[] = ['fathah', 'kasrah', 'dhammah'];
    const tanwinHarakats: HarakatKey[] = ['fathatain', 'kasratain', 'dhammatain'];

    // Distractor 1: swap ONE letter with a makhraj-similar letter (super educational!)
    for (let pos = 0; pos < target.items.length && options.length < 3; pos++) {
      const orig = target.items[pos];
      const simKey = orig.letter.similarKeys[Math.floor(Math.random() * orig.letter.similarKeys.length)];
      const simLetter = LETTER_BY_KEY.get(simKey);
      if (simLetter) {
        const mutated = [...target.items];
        mutated[pos] = buildHijaiyahItem(simLetter, orig.harakat);
        const cand = buildChallengeFromItems(mutated);
        if (!usedIds.has(cand.id)) {
          options.push(cand);
          usedIds.add(cand.id);
        }
      }
    }

    // Distractor 2: change ONE harakat on a letter
    const posH = Math.floor(Math.random() * target.items.length);
    const origH = target.items[posH];
    const isTanwin = tanwinHarakats.includes(origH.harakat);
    const poolH = (isTanwin ? tanwinHarakats : simpleHarakats).filter((h) => h !== origH.harakat);
    if (poolH.length > 0 && options.length < 4) {
      const mutated = [...target.items];
      mutated[posH] = buildHijaiyahItem(origH.letter, poolH[Math.floor(Math.random() * poolH.length)]);
      const cand = buildChallengeFromItems(mutated);
      if (!usedIds.has(cand.id)) {
        options.push(cand);
        usedIds.add(cand.id);
      }
    }

    // Fill remaining slots with other words of same length or random mutations
    const others = shuffle(
      SULIT_WORD_SEEDS.map((seq) =>
        buildChallengeFromItems(
          seq.map(([k, h]) => buildHijaiyahItem(LETTER_BY_KEY.get(k) || HIJAIYAH_LETTERS[0], h))
        )
      )
    );
    for (const o of others) {
      if (options.length >= 4) break;
      if (!usedIds.has(o.id)) {
        options.push(o);
        usedIds.add(o.id);
      }
    }

    return { target, options: shuffle(options) };
  }

  next(): HijaiyahRound {
    if (this.difficulty === 'sulit') {
      return this.nextSulitRound();
    }

    if (this.singleBag.length === 0) this.refill();
    const targetItem = this.singleBag.pop()!;
    const target = buildChallengeFromItems([targetItem]);
    const meta = HIJAIYAH_DIFFICULTY_META[this.difficulty];
    const options: HijaiyahChallenge[] = [target];
    const usedIds = new Set<string>([target.id]);

    if (meta.harakats.length > 1) {
      const otherHarakats = shuffle(meta.harakats.filter((h) => h !== targetItem.harakat));
      if (otherHarakats.length > 0) {
        const sameLetterDiffH = buildChallengeFromItems([
          buildHijaiyahItem(targetItem.letter, otherHarakats[0]),
        ]);
        if (!usedIds.has(sameLetterDiffH.id)) {
          options.push(sameLetterDiffH);
          usedIds.add(sameLetterDiffH.id);
        }
      }
    }

    const similarDefs = shuffle(
      targetItem.letter.similarKeys
        .map((k) => LETTER_BY_KEY.get(k))
        .filter((x): x is HijaiyahLetterDef => Boolean(x))
    );
    for (const sim of similarDefs) {
      if (options.length >= meta.optionCount) break;
      const cand = buildChallengeFromItems([buildHijaiyahItem(sim, targetItem.harakat)]);
      if (!usedIds.has(cand.id)) {
        options.push(cand);
        usedIds.add(cand.id);
      }
    }

    const randomLetters = shuffle(HIJAIYAH_LETTERS);
    for (const rl of randomLetters) {
      if (options.length >= meta.optionCount) break;
      const h = meta.harakats[Math.floor(Math.random() * meta.harakats.length)];
      const cand = buildChallengeFromItems([buildHijaiyahItem(rl, h)]);
      if (!usedIds.has(cand.id) && rl.key !== targetItem.letter.key) {
        options.push(cand);
        usedIds.add(cand.id);
      }
    }

    return { target, options: shuffle(options) };
  }
}

// ── Cached Sequential Hijaiyah MP3 Player (Zero Audio Leak) ──────────────────
const hijaiyahAudioCache = new Map<string, HTMLAudioElement>();
let activeHijaiyahAudio: HTMLAudioElement | null = null;
let sequenceToken = 0;
let sequenceGapTimer: number | null = null;

export function stopHijaiyahAudio() {
  sequenceToken += 1;
  if (sequenceGapTimer !== null) {
    window.clearTimeout(sequenceGapTimer);
    sequenceGapTimer = null;
  }
  if (activeHijaiyahAudio) {
    try {
      activeHijaiyahAudio.onended = null;
      activeHijaiyahAudio.onerror = null;
      activeHijaiyahAudio.pause();
      activeHijaiyahAudio.currentTime = 0;
    } catch {}
    activeHijaiyahAudio = null;
  }
}

export function playHijaiyahChallengeAudio(challenge: HijaiyahChallenge, muted: boolean) {
  stopHijaiyahAudio();
  if (muted || typeof window === 'undefined' || typeof Audio === 'undefined') return;
  if (!challenge.items.length) return;

  const myToken = sequenceToken;

  const playAt = (index: number) => {
    if (myToken !== sequenceToken || index >= challenge.items.length) return;
    const item = challenge.items[index];
    try {
      let el = hijaiyahAudioCache.get(item.audioUrl);
      if (!el) {
        el = new Audio(item.audioUrl);
        el.preload = 'auto';
        hijaiyahAudioCache.set(item.audioUrl, el);
      }
      el.currentTime = 0;
      el.volume = 1.0;
      activeHijaiyahAudio = el;

      const scheduleNext = () => {
        if (myToken !== sequenceToken) return;
        if (index + 1 < challenge.items.length) {
          sequenceGapTimer = window.setTimeout(() => playAt(index + 1), 65);
        }
      };

      el.onended = scheduleNext;
      el.onerror = scheduleNext;

      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {}
  };

  playAt(0);
}
