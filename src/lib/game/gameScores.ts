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
      playTone(320, 520, 0.07, 'triangle', 0.07);
      break;
    case 'star':
      playTone(880, 1320, 0.09, 'sine', 0.08);
      break;
    case 'correct':
      playTone(523.25, 523.25, 0.1, 'triangle', 0.12, 0);
      playTone(659.25, 659.25, 0.1, 'triangle', 0.12, 0.07);
      playTone(783.99, 1046.5, 0.18, 'triangle', 0.14, 0.14);
      break;
    case 'booster':
      playTone(440, 880, 0.12, 'sine', 0.12, 0);
      playTone(660, 1320, 0.18, 'triangle', 0.13, 0.09);
      break;
    case 'shield':
      playTone(600, 360, 0.18, 'sawtooth', 0.09);
      break;
    case 'wrong':
      playTone(220, 120, 0.24, 'sawtooth', 0.13);
      break;
    case 'gameover':
      playTone(392, 349, 0.16, 'triangle', 0.12, 0);
      playTone(349, 293, 0.16, 'triangle', 0.12, 0.16);
      playTone(293, 196, 0.34, 'triangle', 0.13, 0.32);
      break;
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
      gain.gain.linearRampToValueAtTime(0.038, now + 0.018);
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
      gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    }
  }
}

// ── Contextual Indonesian Voice-Over (Web Speech API, zero extra assets) ─────
export type GameVoiceEvent =
  | 'runner_correct'
  | 'runner_wrong'
  | 'runner_shield'
  | 'runner_booster'
  | 'susun_correct'
  | 'susun_surah_done'
  | 'susun_wrong'
  | 'gameover';

const VOICE_LINES: Record<GameVoiceEvent, string[]> = {
  runner_correct: ['Yeay, benar!', 'Hebat, lanjutkan!', 'Masya Allah, tepat!', 'Keren sekali!'],
  runner_wrong: ['Hm, coba lagi ya!', 'Ups, kurang tepat', 'Ayo fokus lagi!'],
  runner_shield: ['Aman! Perisai melindungimu!'],
  runner_booster: ['Asyik, dapat booster!', 'Mantap, kekuatan aktif!'],
  susun_correct: ['Yeay, tepat!', 'Benar sekali!', 'Hebat, lanjut!'],
  susun_surah_done: ['Yeay, berhasil! Surat selesai!', 'Masya Allah, hafalanmu keren!'],
  susun_wrong: ['Hm, coba lagi ya!', 'Ups, urutannya belum pas'],
  gameover: ['Permainan selesai, semangat terus belajarnya!'],
};

let lastVoiceAt = 0;

export function stopGameVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {}
}

export function speakGameVoice(event: GameVoiceEvent, muted: boolean) {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const now = Date.now();
  // Avoid overlapping rapid chatter on fast consecutive taps
  if (event !== 'gameover' && event !== 'susun_surah_done' && now - lastVoiceAt < 650) {
    return;
  }
  lastVoiceAt = now;

  try {
    const synth = window.speechSynthesis;
    const pool = VOICE_LINES[event];
    const text = pool[Math.floor(Math.random() * pool.length)];
    synth.cancel();

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'id-ID';
    utter.rate = 1.08;
    utter.pitch = 1.15;
    utter.volume = 0.95;

    const voices = synth.getVoices();
    const idVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('id')) ||
      voices.find((v) => v.lang.toLowerCase().includes('indones'));
    if (idVoice) utter.voice = idVoice;

    synth.speak(utter);
  } catch {}
}
