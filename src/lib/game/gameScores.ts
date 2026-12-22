import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { GameDifficulty } from '@/lib/islamicQuizBank';
import {
  DEFAULT_CHARACTER_CONFIG,
  type StudentCharacterConfig,
} from '@/lib/game/character3D';

export type LeaderboardPeriod = 'monthly' | 'alltime';

export interface GameScoreEntry {
  id: string;
  gameId: string;
  period: LeaderboardPeriod;
  monthKey?: string;
  studentId: string;
  studentName: string;
  className: string;
  difficulty: GameDifficulty;
  score: number;
  correctCount: number;
  maxCombo: number;
  characterConfig?: StudentCharacterConfig;
  updatedAt: string;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const names = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  return `${names[m - 1] || m} ${y}`;
}

const CHAR_LOCAL_KEY = (nis: string) => `tpq_game_char_${nis}`;

export async function loadStudentCharacter(nis: string): Promise<StudentCharacterConfig> {
  if (!nis) return DEFAULT_CHARACTER_CONFIG;
  try {
    const cached = localStorage.getItem(CHAR_LOCAL_KEY(nis));
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_CHARACTER_CONFIG, ...parsed };
      }
    }
  } catch {}

  try {
    const snap = await getDoc(doc(db, 'student_game_profiles', nis));
    if (snap.exists() && snap.data()?.characterConfig) {
      const merged = { ...DEFAULT_CHARACTER_CONFIG, ...snap.data().characterConfig };
      try {
        localStorage.setItem(CHAR_LOCAL_KEY(nis), JSON.stringify(merged));
      } catch {}
      return merged;
    }
  } catch {}

  return DEFAULT_CHARACTER_CONFIG;
}

export async function saveStudentCharacter(
  nis: string,
  studentName: string,
  className: string,
  config: StudentCharacterConfig
): Promise<void> {
  if (!nis) return;
  try {
    localStorage.setItem(CHAR_LOCAL_KEY(nis), JSON.stringify(config));
  } catch {}
  await setDoc(
    doc(db, 'student_game_profiles', nis),
    {
      studentId: nis,
      studentName,
      className: className.trim().toUpperCase(),
      characterConfig: config,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

/**
 * Updates both All-Time and Monthly highscores for (studentId, difficulty)
 * if the new run beats existing records.
 */
export async function submitGameScore(params: {
  gameId: string;
  studentId: string;
  studentName: string;
  className: string;
  difficulty: GameDifficulty;
  score: number;
  correctCount: number;
  maxCombo: number;
  characterConfig: StudentCharacterConfig;
}): Promise<{ newAllTime: boolean; newMonthly: boolean; bestAllTime: number; bestMonthly: number }> {
  const {
    gameId,
    studentId,
    studentName,
    className,
    difficulty,
    score,
    correctCount,
    maxCombo,
    characterConfig,
  } = params;

  const cleanClass = className.trim().toUpperCase() || 'UMUM';
  const monthKey = getCurrentMonthKey();
  const nowIso = new Date().toISOString();

  const allTimeId = `alltime_${gameId}_${studentId}_${difficulty}`;
  const monthlyId = `monthly_${monthKey}_${gameId}_${studentId}_${difficulty}`;

  let prevAllTime = 0;
  let prevMonthly = 0;

  try {
    const [allSnap, monSnap] = await Promise.all([
      getDoc(doc(db, 'game_scores', allTimeId)),
      getDoc(doc(db, 'game_scores', monthlyId)),
    ]);
    if (allSnap.exists()) prevAllTime = Number(allSnap.data()?.score || 0);
    if (monSnap.exists()) prevMonthly = Number(monSnap.data()?.score || 0);
  } catch {}

  const newAllTime = score > 0 && score > prevAllTime;
  const newMonthly = score > 0 && score > prevMonthly;

  const basePayload = {
    gameId,
    studentId,
    studentName,
    className: cleanClass,
    difficulty,
    score,
    correctCount,
    maxCombo,
    characterConfig,
    updatedAt: nowIso,
  };

  const writes: Promise<void>[] = [];
  if (newAllTime) {
    writes.push(
      setDoc(doc(db, 'game_scores', allTimeId), {
        ...basePayload,
        period: 'alltime',
      })
    );
  }
  if (newMonthly) {
    writes.push(
      setDoc(doc(db, 'game_scores', monthlyId), {
        ...basePayload,
        period: 'monthly',
        monthKey,
      })
    );
  }

  if (writes.length > 0) {
    await Promise.all(writes);
  }

  return {
    newAllTime,
    newMonthly,
    bestAllTime: Math.max(prevAllTime, score),
    bestMonthly: Math.max(prevMonthly, score),
  };
}

// ── Lightweight WebAudio SFX (zero external asset downloads) ─────────────────
let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playGameSfx(
  type: 'swipe' | 'correct' | 'wrong' | 'booster' | 'star' | 'shield' | 'gameover',
  muted: boolean
) {
  if (muted) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (
    freq: number,
    endFreq: number,
    duration: number,
    wave: OscillatorType = 'sine',
    gainVal = 0.12,
    delay = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + delay);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + duration);
    }
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(gainVal, now + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.02);
  };

  switch (type) {
    case 'swipe':
      playTone(320, 520, 0.08, 'triangle', 0.22);
      break;
    case 'star':
      playTone(880, 1320, 0.1, 'sine', 0.26);
      break;
    case 'correct':
      playTone(523.25, 523.25, 0.11, 'triangle', 0.34, 0);
      playTone(659.25, 659.25, 0.11, 'triangle', 0.34, 0.07);
      playTone(783.99, 1046.5, 0.2, 'triangle', 0.38, 0.14);
      break;
    case 'booster':
      playTone(440, 880, 0.13, 'sine', 0.34, 0);
      playTone(660, 1320, 0.2, 'triangle', 0.36, 0.09);
      break;
    case 'shield':
      playTone(600, 360, 0.2, 'sawtooth', 0.24);
      break;
    case 'wrong':
      playTone(220, 120, 0.26, 'sawtooth', 0.32);
      break;
    case 'gameover':
      playTone(392, 349, 0.18, 'triangle', 0.32, 0);
      playTone(349, 293, 0.18, 'triangle', 0.32, 0.16);
      playTone(293, 196, 0.36, 'triangle', 0.36, 0.32);
      break;
  }
}

let activeBgmInstance: GameBgmPlayer | null = null;

export function stopAllGameBgm() {
  if (activeBgmInstance) {
    activeBgmInstance.stop();
    activeBgmInstance = null;
  }
}

/**
 * Cheerful, lightweight WebAudio BGM loop (zero external MP3 assets).
 * Automatically respects mute & pause state.
 */
export class GameBgmPlayer {
  private timerId: number | null = null;
  private step = 0;
  private running = false;
  private muted = false;

  // Upbeat pentatonic melody (Hz) + warm bassline
  private readonly melody = [
    523.25, 659.25, 783.99, 659.25,
    880.0, 783.99, 659.25, 587.33,
    523.25, 587.33, 659.25, 783.99,
    659.25, 587.33, 523.25, 0,
    659.25, 783.99, 880.0, 1046.5,
    880.0, 783.99, 659.25, 783.99,
    587.33, 659.25, 783.99, 659.25,
    523.25, 0, 523.25, 0,
  ];
  private readonly bass = [
    130.81, 0, 196.0, 0,
    174.61, 0, 196.0, 0,
    130.81, 0, 164.81, 0,
    196.0, 0, 130.81, 0,
  ];

  start(muted: boolean) {
    this.muted = muted;
    if (activeBgmInstance && activeBgmInstance !== this) {
      activeBgmInstance.stop();
    }
    activeBgmInstance = this;
    if (this.running) return;
    this.running = true;
    this.tick();
    this.timerId = window.setInterval(() => this.tick(), 210);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  stop() {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (activeBgmInstance === this) {
      activeBgmInstance = null;
    }
  }

  private tick() {
    if (!this.running || this.muted) return;
    const ctx = getAudioCtx();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const mFreq = this.melody[this.step % this.melody.length];
    const bFreq = this.bass[this.step % this.bass.length];
    this.step += 1;

    if (mFreq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(mFreq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    if (bFreq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bFreq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    }
  }
}

// ── Contextual Indonesian Voice-Over (MP3 assets from /audio/vo/) ────────────
export type GameVoiceEvent =
  | 'runner_correct'
  | 'runner_wrong'
  | 'runner_shield'
  | 'runner_booster'
  | 'susun_correct'
  | 'susun_surah_done'
  | 'susun_wrong'
  | 'gameover';

const VOICE_FILES: Record<GameVoiceEvent, string[]> = {
  runner_correct: [
    '/audio/vo/runner_correct_1.mp3',
    '/audio/vo/runner_correct_2.mp3',
    '/audio/vo/runner_correct_3.mp3',
    '/audio/vo/runner_correct_4.mp3',
  ],
  runner_wrong: [
    '/audio/vo/runner_wrong_1.mp3',
    '/audio/vo/runner_wrong_2.mp3',
    '/audio/vo/runner_wrong_3.mp3',
  ],
  runner_shield: ['/audio/vo/runner_shield_1.mp3'],
  runner_booster: [
    '/audio/vo/runner_booster_1.mp3',
    '/audio/vo/runner_booster_2.mp3',
  ],
  susun_correct: [
    '/audio/vo/susun_correct_1.mp3',
    '/audio/vo/susun_correct_2.mp3',
    '/audio/vo/susun_correct_3.mp3',
  ],
  susun_surah_done: [
    '/audio/vo/susun_surah_done_1.mp3',
    '/audio/vo/susun_surah_done_2.mp3',
  ],
  susun_wrong: [
    '/audio/vo/susun_wrong_1.mp3',
    '/audio/vo/susun_wrong_2.mp3',
  ],
  gameover: ['/audio/vo/gameover_1.mp3'],
};

const audioCache = new Map<string, HTMLAudioElement>();
let activeVoiceAudio: HTMLAudioElement | null = null;
let lastVoiceAt = 0;

function getVoiceAudio(src: string): HTMLAudioElement {
  let el = audioCache.get(src);
  if (!el) {
    el = new Audio(src);
    el.preload = 'auto';
    el.volume = 0.95;
    audioCache.set(src, el);
  }
  return el;
}

export function stopGameVoice() {
  if (activeVoiceAudio) {
    try {
      activeVoiceAudio.pause();
      activeVoiceAudio.currentTime = 0;
    } catch {}
    activeVoiceAudio = null;
  }
}

export function speakGameVoice(event: GameVoiceEvent, muted: boolean) {
  if (muted || typeof window === 'undefined' || typeof Audio === 'undefined') return;
  const now = Date.now();
  // Avoid overlapping rapid chatter on fast consecutive taps
  if (event !== 'gameover' && event !== 'susun_surah_done' && now - lastVoiceAt < 650) {
    return;
  }
  lastVoiceAt = now;

  try {
    const pool = VOICE_FILES[event];
    const src = pool[Math.floor(Math.random() * pool.length)];
    stopGameVoice();

    const audio = getVoiceAudio(src);
    audio.currentTime = 0;
    audio.volume = 1.0;
    activeVoiceAudio = audio;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
  } catch {}
}
