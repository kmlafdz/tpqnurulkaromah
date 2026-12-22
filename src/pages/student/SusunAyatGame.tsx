import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import type { GameDifficulty } from '@/lib/islamicQuizBank';
import {
  JuzAmmaShuffleBag,
  shuffleVerses,
  SUSUN_DIFFICULTY_META,
  toArabicNumber,
  type JuzAmmaSurah,
  type JuzAmmaVerse,
} from '@/lib/juzAmmaBank';
import {
  DEFAULT_CHARACTER_CONFIG,
  type StudentCharacterConfig,
} from '@/lib/game/character3D';
import {
  GameBgmPlayer,
  loadStudentCharacter,
  playGameSfx,
  speakGameVoice,
  stopAllGameBgm,
  stopGameVoice,
  submitGameScore,
} from '@/lib/game/gameScores';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from '@/components/VadivamIcons';

interface PoolItem {
  uid: string;
  verse: JuzAmmaVerse;
}

export default function SusunAyatGame() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { userData } = useAuthStore();

  const rawDiff = searchParams.get('difficulty') as GameDifficulty | null;
  const difficulty: GameDifficulty =
    rawDiff === 'mudah' || rawDiff === 'sedang' || rawDiff === 'sulit' ? rawDiff : 'mudah';
  const diffMeta = SUSUN_DIFFICULTY_META[difficulty];

  const studentNis = userData?.studentId || userData?.username || '';
  const studentName = userData?.displayName || userData?.username || 'Santri';

  const [className, setClassName] = useState('');
  const [charConfig, setCharConfig] = useState<StudentCharacterConfig>(DEFAULT_CHARACTER_CONFIG);

  const bagRef = useRef<JuzAmmaShuffleBag>(new JuzAmmaShuffleBag(difficulty));
  const bgmRef = useRef<GameBgmPlayer | null>(null);
  const placedScrollRef = useRef<HTMLDivElement | null>(null);
  const nextSurahTimerRef = useRef<number | null>(null);

  const [surah, setSurah] = useState<JuzAmmaSurah>(() => bagRef.current.next());
  const [placed, setPlaced] = useState<JuzAmmaVerse[]>([]);
  const [pool, setPool] = useState<PoolItem[]>(() =>
    shuffleVerses(surah.verses).map((v) => ({ uid: `${surah.id}_${v.number}`, verse: v }))
  );

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [surahsCompleted, setSurahsCompleted] = useState(0);

  const [maxTime, setMaxTime] = useState(() => surah.verses.length * diffMeta.timePerVerseSec);
  const [timeLeft, setTimeLeft] = useState(() => surah.verses.length * diffMeta.timePerVerseSec);
  const [freezeSec, setFreezeSec] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(2);
  const [freezesLeft, setFreezesLeft] = useState(1);
  const [hintedUid, setHintedUid] = useState<string | null>(null);
  const [wrongUid, setWrongUid] = useState<string | null>(null);
  const [surahBanner, setSurahBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'good' | 'bad' | 'info' } | null>(null);

  const [paused, setPaused] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [saveResult, setSaveResult] = useState<{
    saving: boolean;
    newAllTime: boolean;
    newMonthly: boolean;
    bestAllTime: number;
    bestMonthly: number;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((text: string, tone: 'good' | 'bad' | 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 1500);
  }, []);

  // Load className & characterConfig
  useEffect(() => {
    if (!studentNis) return;
    loadStudentCharacter(studentNis).then(setCharConfig);
    getDoc(doc(db, 'students', studentNis))
      .then((s) => {
        if (s.exists()) setClassName(String(s.data()?.className || '').trim().toUpperCase());
      })
      .catch(() => {});
  }, [studentNis]);

  // BGM lifecycle
  useEffect(() => {
    const bgm = new GameBgmPlayer();
    bgmRef.current = bgm;
    bgm.start(muted);
    return () => {
      bgm.stop();
      stopAllGameBgm();
      stopGameVoice();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (nextSurahTimerRef.current) window.clearTimeout(nextSurahTimerRef.current);
    };
  }, []);

  useEffect(() => {
    bgmRef.current?.setMuted(muted);
    if (muted) stopGameVoice();
  }, [muted]);

  useEffect(() => {
    if (paused || confirmExit || isGameOver) bgmRef.current?.stop();
    else bgmRef.current?.start(muted);
  }, [paused, confirmExit, isGameOver, muted]);

  const finishGame = useCallback(
    (finalScore: number, finalCorrect: number, finalMaxCombo: number) => {
      setIsGameOver(true);
      bgmRef.current?.stop();
      stopAllGameBgm();
      playGameSfx('gameover', muted);
      speakGameVoice('gameover', muted);

      if (studentNis) {
        setSaveResult({
          saving: true,
          newAllTime: false,
          newMonthly: false,
          bestAllTime: finalScore,
          bestMonthly: finalScore,
        });
        submitGameScore({
          gameId: 'susun-ayat',
          studentId: studentNis,
          studentName,
          className,
          difficulty,
          score: finalScore,
          correctCount: finalCorrect,
          maxCombo: finalMaxCombo,
          characterConfig: charConfig,
        })
          .then((res) => setSaveResult({ saving: false, ...res }))
          .catch(() => setSaveResult(null));
      }
    },
    [muted, studentNis, studentName, className, difficulty, charConfig]
  );

  const loadNextSurah = useCallback(
    (completedCount: number) => {
      const next = bagRef.current.next();
      const totalSec = Math.max(25, next.verses.length * diffMeta.timePerVerseSec);
      setSurah(next);
      setPlaced([]);
      setPool(shuffleVerses(next.verses).map((v) => ({ uid: `${next.id}_${v.number}`, verse: v })));
      setMaxTime(totalSec);
      setTimeLeft(totalSec);
      setHintedUid(null);
      setWrongUid(null);
      setSurahBanner(null);

      // Reward bonus boosters on streaks
      if (completedCount > 0 && completedCount % 3 === 0) {
        setHintsLeft((h) => Math.min(3, h + 1));
        showToast('💡 Bonus +1 Hint!', 'info');
      }
      if (completedCount > 0 && completedCount % 4 === 0) {
        setFreezesLeft((f) => Math.min(2, f + 1));
      }
    },
    [diffMeta.timePerVerseSec, showToast]
  );

  // Countdown timer
  useEffect(() => {
    if (paused || confirmExit || isGameOver || surahBanner) return;
    const id = window.setInterval(() => {
      if (freezeSec > 0) {
        setFreezeSec((f) => Math.max(0, f - 1));
        return;
      }
      setTimeLeft((prev) => {
        if (prev <= 1) {
          // Time ran out on this surah -> deduct 1 life & reset/advance
          playGameSfx('wrong', muted);
          setCombo(0);
          setLives((lv) => {
            const nextLv = lv - 1;
            if (nextLv <= 0) {
              finishGame(score, correctCount, maxCombo);
            } else {
              showToast('⏰ Waktu habis! -1 Nyawa, lanjut surat baru', 'bad');
              loadNextSurah(surahsCompleted);
            }
            return nextLv;
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    paused,
    confirmExit,
    isGameOver,
    surahBanner,
    freezeSec,
    muted,
    score,
    correctCount,
    maxCombo,
    surahsCompleted,
    finishGame,
    loadNextSurah,
    showToast,
  ]);

  // Auto-scroll placed container when a new verse snaps in
  useEffect(() => {
    if (placedScrollRef.current) {
      placedScrollRef.current.scrollTo({
        top: placedScrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [placed.length]);

  const handleTapCard = (item: PoolItem) => {
    if (paused || isGameOver || surahBanner) return;
    bgmRef.current?.start(muted);

    const expectedNumber = placed.length + 1;
    // Handle identical verses (e.g., Al-Kafirun 3 & 5) by matching Arabic text too!
    const expectedVerse = surah.verses[placed.length];
    const isMatch =
      item.verse.number === expectedNumber ||
      (expectedVerse && item.verse.arabic === expectedVerse.arabic);

    if (isMatch) {
      playGameSfx('correct', muted);
      const nextCombo = combo + 1;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const nextCorrect = correctCount + 1;
      const versePts = Math.round((80 + Math.min(nextCombo * 15, 150)) * diffMeta.multiplier);

      const nextPlaced = [...placed, { ...item.verse, number: expectedNumber }];
      const nextPool = pool.filter((p) => p.uid !== item.uid);

      setPlaced(nextPlaced);
      setPool(nextPool);
      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setCorrectCount(nextCorrect);
      setHintedUid(null);
      setWrongUid(null);

      if (nextPool.length === 0) {
        // Surah completed!
        const speedBonus = Math.round(timeLeft * 12 * diffMeta.multiplier);
        const totalGained = versePts + 150 + speedBonus;
        const newScore = score + totalGained;
        const nextCompleted = surahsCompleted + 1;
        setScore(newScore);
        setSurahsCompleted(nextCompleted);
        playGameSfx('booster', muted);
        speakGameVoice('susun_surah_done', muted);
        setSurahBanner(`Masya Allah! Surat ${surah.name} selesai (+${totalGained} poin)`);
        if (nextSurahTimerRef.current) window.clearTimeout(nextSurahTimerRef.current);
        nextSurahTimerRef.current = window.setTimeout(() => {
          nextSurahTimerRef.current = null;
          loadNextSurah(nextCompleted);
        }, 1400);
      } else {
        setScore((s) => s + versePts);
        speakGameVoice('susun_correct', muted);
        showToast(`Benar! +${versePts} Poin (Combo ×${nextCombo})`, 'good');
      }
    } else {
      playGameSfx('wrong', muted);
      setWrongUid(item.uid);
      window.setTimeout(() => setWrongUid(null), 450);
      setCombo(0);
      const nextLives = lives - 1;
      setLives(nextLives);
      if (nextLives > 0) speakGameVoice('susun_wrong', muted);
      showToast(`Urutan belum tepat! Cari ayat ke-${expectedNumber}`, 'bad');
      if (nextLives <= 0) {
        finishGame(score, correctCount, maxCombo);
      }
    }
  };

  const handleUseHint = () => {
    if (hintsLeft <= 0 || paused || isGameOver || surahBanner) return;
    const expectedVerse = surah.verses[placed.length];
    if (!expectedVerse) return;
    const target = pool.find(
      (p) => p.verse.number === placed.length + 1 || p.verse.arabic === expectedVerse.arabic
    );
    if (!target) return;
    setHintsLeft((h) => h - 1);
    setHintedUid(target.uid);
    playGameSfx('star', muted);
    showToast('💡 Kartu ayat selanjutnya disorot emas!', 'info');
  };

  const handleUseFreeze = () => {
    if (freezesLeft <= 0 || freezeSec > 0 || paused || isGameOver || surahBanner) return;
    setFreezesLeft((f) => f - 1);
    setFreezeSec(10);
    playGameSfx('booster', muted);
    showToast('❄️ Timer dibekukan 10 detik!', 'info');
  };

  const handleRestart = () => {
    bagRef.current = new JuzAmmaShuffleBag(difficulty);
    const first = bagRef.current.next();
    const totalSec = Math.max(25, first.verses.length * diffMeta.timePerVerseSec);
    setSurah(first);
    setPlaced([]);
    setPool(shuffleVerses(first.verses).map((v) => ({ uid: `${first.id}_${v.number}`, verse: v })));
    setScore(0);
    setLives(3);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setSurahsCompleted(0);
    setMaxTime(totalSec);
    setTimeLeft(totalSec);
    setFreezeSec(0);
    setHintsLeft(2);
    setFreezesLeft(1);
    setHintedUid(null);
    setWrongUid(null);
    setSurahBanner(null);
    setPaused(false);
    setIsGameOver(false);
    setSaveResult(null);
  };

  const timePct = Math.max(0, Math.min(100, (timeLeft / Math.max(1, maxTime)) * 100));

  return (
    <div className="relative w-full h-full bg-gradient-to-b from-[#1E1B4B] via-[#312E81] to-[#1E1B4B] text-white flex flex-col overflow-hidden select-none">
      {/* TOP HUD */}
      <div className="shrink-0 pt-notch px-3 sm:px-5 pb-2.5 bg-slate-950/35 border-b border-white/10">
        <div className="max-w-2xl mx-auto space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isGameOver) navigate('/santri/game');
                  else setConfirmExit(true);
                }}
                className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center active:scale-95 cursor-pointer"
                title="Kembali ke Portal Game"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center active:scale-95 cursor-pointer"
                title="Jeda"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center active:scale-95 cursor-pointer ${
                  muted ? 'bg-rose-500/40 border-rose-300/40' : 'bg-white/10 border-white/15'
                }`}
                title="Musik & Suara"
              >
                <Volume2 className={`w-4 h-4 ${muted ? 'opacity-45' : ''}`} />
              </button>
            </div>

            {/* Hearts */}
            <div className="flex items-center gap-1 bg-white/10 border border-white/15 px-3 py-1.5 rounded-2xl">
              {[0, 1, 2].map((idx) => (
                <span
                  key={idx}
                  className={`text-base transition-transform ${
                    idx < lives ? 'scale-100' : 'scale-75 opacity-25 grayscale'
                  }`}
                >
                  ❤️
                </span>
              ))}
            </div>

            {/* Score */}
            <div className="bg-white/10 border border-white/15 px-3 py-1 rounded-2xl text-right min-w-[86px]">
              <p className="text-[10px] font-bold text-purple-200 uppercase leading-none">
                {combo > 1 ? `Combo ×${combo}` : diffMeta.label}
              </p>
              <p className="text-base font-black text-amber-300 leading-tight tabular-nums">
                {score.toLocaleString('id-ID')}
              </p>
            </div>
          </div>

          {/* Timer Bar */}
          <div className="flex items-center gap-2">
            <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                style={{ width: `${timePct}%` }}
                className={`h-full rounded-full transition-all duration-500 ${
                  freezeSec > 0
                    ? 'bg-sky-400'
                    : timePct > 45
                    ? 'bg-emerald-400'
                    : timePct > 20
                    ? 'bg-amber-400'
                    : 'bg-rose-500'
                }`}
              />
            </div>
            <span className="text-[11px] font-black tabular-nums w-12 text-right text-purple-100">
              {freezeSec > 0 ? `❄️${freezeSec}s` : `${timeLeft}s`}
            </span>
          </div>
        </div>
      </div>

      {/* MAIN PLAY AREA */}
      <div className="flex-1 min-h-0 flex flex-col max-w-2xl w-full mx-auto px-3 sm:px-5 py-3 gap-3 overflow-hidden">
        {/* Surah Header Card */}
        <div className="shrink-0 bg-white/10 border border-white/15 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              QS. {surah.surahNumber} • {surah.verses.length} Ayat
            </p>
            <h2 className="text-base sm:text-lg font-black leading-tight">
              Surat {surah.name}{' '}
              <span className="font-arabic text-2xl text-amber-200 font-bold ml-1">
                ({surah.arabicName})
              </span>
            </h2>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] font-bold text-purple-200">Progres</p>
            <p className="text-sm font-black text-emerald-300 tabular-nums">
              {placed.length} / {surah.verses.length}
            </p>
          </div>
        </div>

        {/* Toast / Surah Complete Banner */}
        <AnimatePresence>
          {(surahBanner || toast) && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="shrink-0 flex justify-center"
            >
              <div
                className={`px-3.5 py-1.5 rounded-full text-xs font-black shadow-lg border ${
                  surahBanner
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : toast?.tone === 'good'
                    ? 'bg-emerald-500 text-white border-emerald-300'
                    : toast?.tone === 'bad'
                    ? 'bg-rose-600 text-white border-rose-300'
                    : 'bg-sky-500 text-white border-sky-200'
                }`}
              >
                {surahBanner || toast?.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* PLACED VERSES ZONE (Top) */}
        <div
          ref={placedScrollRef}
          className="shrink-0 max-h-[34%] overflow-y-auto no-scrollbar bg-slate-950/35 border border-white/10 rounded-2xl p-3 space-y-2"
        >
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200">
            Urutan Ayat Tersusun
          </p>
          {placed.length === 0 ? (
            <p className="text-xs text-purple-200/75 text-center py-3">
              Ketuk kartu di bawah untuk menyusun mulai dari <strong>Ayat 1</strong> 👇
            </p>
          ) : (
            <div className="space-y-1.5">
              {placed.map((v) => (
                <motion.div
                  key={v.number}
                  initial={{ opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  className="bg-emerald-500/20 border border-emerald-400/35 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-400 text-slate-950 text-[11px] font-black flex items-center justify-center">
                    {v.number}
                  </span>
                  <p
                    dir="rtl"
                    className="flex-1 text-right font-arabic text-2xl sm:text-3xl leading-[1.9] text-white"
                  >
                    {v.arabic}{' '}
                    <span className="text-amber-300 text-xl">۝{toArabicNumber(v.number)}</span>
                  </p>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        {/* SHUFFLED VERSE CARDS ZONE (Bottom, scrollable) */}
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2 pb-2">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-purple-200">
            Pilih Ayat ke-{Math.min(surah.verses.length, placed.length + 1)}:
          </p>
          {pool.map((item) => {
            const isHinted = hintedUid === item.uid;
            const isWrong = wrongUid === item.uid;
            return (
              <motion.button
                key={item.uid}
                layout
                type="button"
                onClick={() => handleTapCard(item)}
                animate={isWrong ? { x: [0, -8, 8, -6, 6, 0] } : { x: 0 }}
                transition={{ duration: 0.32 }}
                className={`w-full text-right rounded-2xl p-3.5 border-2 transition-all cursor-pointer active:scale-[0.98] ${
                  isWrong
                    ? 'bg-rose-500/30 border-rose-400'
                    : isHinted
                    ? 'bg-amber-400/20 border-amber-300 ring-2 ring-amber-300/60 shadow-lg shadow-amber-500/20'
                    : 'bg-white text-slate-900 border-purple-200/80 hover:border-amber-400 shadow-md'
                }`}
              >
                <p
                  dir="rtl"
                  className={`font-arabic text-2xl sm:text-3xl leading-[2] ${
                    isWrong || isHinted ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {item.verse.arabic}
                </p>
                {diffMeta.showLatin && (
                  <p
                    className={`text-left text-xs font-bold mt-1 ${
                      isWrong || isHinted ? 'text-amber-200' : 'text-[#5A29D6]'
                    }`}
                  >
                    {item.verse.latin}
                  </p>
                )}
                {diffMeta.showTranslation && (
                  <p
                    className={`text-left text-[11px] mt-0.5 leading-snug ${
                      isWrong || isHinted ? 'text-purple-100' : 'text-slate-500'
                    }`}
                  >
                    “{item.verse.translation}”
                  </p>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* BOTTOM BOOSTER BAR */}
        <div className="shrink-0 grid grid-cols-2 gap-2.5 pt-1 pb-2">
          <button
            type="button"
            disabled={hintsLeft <= 0}
            onClick={handleUseHint}
            className="py-2.5 px-3 rounded-2xl bg-amber-400/20 border border-amber-300/40 text-amber-200 font-black text-xs flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer disabled:opacity-40"
          >
            💡 Hint Ayat ({hintsLeft})
          </button>
          <button
            type="button"
            disabled={freezesLeft <= 0 || freezeSec > 0}
            onClick={handleUseFreeze}
            className="py-2.5 px-3 rounded-2xl bg-sky-400/20 border border-sky-300/40 text-sky-200 font-black text-xs flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer disabled:opacity-40"
          >
            ❄️ Bekukan Waktu ({freezesLeft})
          </button>
        </div>
      </div>

      {/* PAUSE MODAL */}
      {paused && !isGameOver && (
        <div className="absolute inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl space-y-4">
            <h2 className="text-xl font-black">Game Dijeda</h2>
            <p className="text-xs text-slate-500">
              Skor sementara:{' '}
              <strong className="text-[#5A29D6]">{score.toLocaleString('id-ID')}</strong>
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-sm shadow-lg active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" /> Lanjutkan
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-full py-2.5 rounded-2xl bg-purple-50 text-[#5A29D6] font-bold text-xs active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Ulangi dari Awal
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setConfirmExit(true);
                }}
                className="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-bold text-xs active:scale-95 cursor-pointer"
              >
                Kembali ke Portal Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXIT CONFIRMATION MODAL */}
      {confirmExit && !isGameOver && (
        <div className="absolute inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl space-y-4">
            <h2 className="text-lg font-black">Keluar dari Permainan?</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Skor saat ini ({score.toLocaleString('id-ID')} poin) tidak akan tersimpan jika kamu
              keluar sekarang.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="py-2.5 rounded-2xl bg-slate-100 text-slate-700 font-extrabold text-xs active:scale-95 cursor-pointer"
              >
                Lanjut Main
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllGameBgm();
                  stopGameVoice();
                  navigate('/santri/game');
                }}
                className="py-2.5 rounded-2xl bg-rose-600 text-white font-extrabold text-xs active:scale-95 cursor-pointer"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {isGameOver && (
        <div className="absolute inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg">
              <Award className="w-8 h-8" />
            </div>

            <div>
              <span
                className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${diffMeta.badgeClass}`}
              >
                Mode {diffMeta.label} • Susun Ayat
              </span>
              <h2 className="text-2xl font-black mt-1.5">Permainan Selesai!</h2>
              {(saveResult?.newAllTime || saveResult?.newMonthly) && (
                <p className="inline-flex items-center gap-1 text-xs font-black text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full mt-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  {saveResult.newAllTime ? 'Rekor All-Time Baru!' : 'Rekor Bulanan Baru!'}
                </p>
              )}
            </div>

            <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-2xl p-4 border border-purple-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Skor Akhir
              </p>
              <p className="text-4xl font-black text-[#5A29D6] tabular-nums">
                {score.toLocaleString('id-ID')}
              </p>
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-purple-200/60">
                <div>
                  <p className="text-[10px] font-bold text-slate-400">Surat</p>
                  <p className="text-base font-black text-indigo-600 flex items-center justify-center gap-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {surahsCompleted}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400">Ayat Benar</p>
                  <p className="text-base font-black text-emerald-600">{correctCount}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400">Combo</p>
                  <p className="text-base font-black text-amber-600">×{maxCombo}</p>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleRestart}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-black text-sm shadow-lg active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Main Lagi
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllGameBgm();
                  stopGameVoice();
                  navigate('/santri/game');
                }}
                className="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs active:scale-95 cursor-pointer"
              >
                Lihat Leaderboard & Portal Game
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
