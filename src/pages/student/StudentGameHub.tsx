import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import * as THREE from 'three';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { DIFFICULTY_META, type GameDifficulty } from '@/lib/islamicQuizBank';
import { SUSUN_DIFFICULTY_META } from '@/lib/juzAmmaBank';
import { HIJAIYAH_DIFFICULTY_META } from '@/lib/hijaiyahBank';
import {
  ACCESSORY_PRESETS,
  buildCharacter3D,
  DEFAULT_CHARACTER_CONFIG,
  HEADWEAR_PRESETS,
  OUTFIT_PRESETS,
  SKIN_PRESETS,
  type StudentCharacterConfig,
} from '@/lib/game/character3D';
import {
  getCurrentMonthKey,
  getMonthLabel,
  loadStudentCharacter,
  saveStudentCharacter,
  type GameScoreEntry,
  type LeaderboardPeriod,
} from '@/lib/game/gameScores';
import {
  Award,
  CheckCircle2,
  Gamepad2,
  Loader2,
  Play,
  Save,
  User,
  X,
} from '@/components/VadivamIcons';

type HubTab = 'games' | 'character' | 'leaderboard';
type PlayableGameId = 'lari-islami' | 'susun-ayat' | 'hijaiyah-3d';

interface LeaderboardRow {
  studentId: string;
  studentName: string;
  totalScore: number;
  correctCount: number;
  maxCombo: number;
  difficulty?: GameDifficulty;
  breakdown?: { mudah: number; sedang: number; sulit: number };
}

function Character3DPreview({
  config,
  heightClass = 'h-60',
}: {
  config: StudentCharacterConfig;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const manualRotYRef = useRef<number>(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    const w = el.clientWidth || 280;
    const h = el.clientHeight || 240;

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 50);
    camera.position.set(0, 1.45, 4.1);
    camera.lookAt(0, 1.15, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x4c1d95, 1.25);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(3, 5, 4);
    scene.add(dir);

    const pedestalGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.14, 28);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0xede9fe,
      roughness: 0.45,
      metalness: 0.15,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.07;
    scene.add(pedestal);

    const charRig = buildCharacter3D(config);
    scene.add(charRig.group);

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 280;
      const nh = el.clientHeight || 240;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let last = performance.now();
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragRef.current.active) {
        manualRotYRef.current += dt * 0.55;
      }
      charRig.group.rotation.y = manualRotYRef.current;
      charRig.updateAnimation(dt, { mode: 'idle' });
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      pedestalGeo.dispose();
      pedestalMat.dispose();
      charRig.dispose();
      renderer.dispose();
    };
  }, [config]);

  return (
    <div
      ref={containerRef}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        e.stopPropagation();
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        manualRotYRef.current += dx * 0.015;
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        dragRef.current.active = false;
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
      className={`w-full ${heightClass} cursor-grab active:cursor-grabbing touch-none select-none`}
    />
  );
}

export default function StudentGameHub() {
  const navigate = useNavigate();
  const { userData } = useAuthStore();
  const studentNis = userData?.studentId || userData?.username || '';
  const studentName = userData?.displayName || userData?.username || 'Santri';

  const [activeTab, setActiveTab] = useState<HubTab>('games');
  const [modalGameId, setModalGameId] = useState<PlayableGameId | null>(null);
  const [className, setClassName] = useState('');
  const [charConfig, setCharConfig] = useState<StudentCharacterConfig>(DEFAULT_CHARACTER_CONFIG);
  const [savingChar, setSavingChar] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Leaderboard state
  const [lbGameId, setLbGameId] = useState<PlayableGameId>('lari-islami');
  const [lbPeriod, setLbPeriod] = useState<LeaderboardPeriod>('monthly');
  const [lbDiff, setLbDiff] = useState<'all' | GameDifficulty>('all');
  const [rawScores, setRawScores] = useState<GameScoreEntry[]>([]);
  const [loadingLb, setLoadingLb] = useState(true);

  const currentMonthKey = getCurrentMonthKey();

  useEffect(() => {
    if (!studentNis) return;
    loadStudentCharacter(studentNis).then(setCharConfig);
    getDoc(doc(db, 'students', studentNis))
      .then((snap) => {
        if (snap.exists()) {
          setClassName(String(snap.data()?.className || '').trim().toUpperCase());
        }
      })
      .catch(() => {});
  }, [studentNis]);

  useEffect(() => {
    if (!className) {
      setLoadingLb(false);
      return;
    }
    setLoadingLb(true);
    const q = query(collection(db, 'game_scores'), where('className', '==', className));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: GameScoreEntry[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<GameScoreEntry, 'id'>),
        }));
        setRawScores(list);
        setLoadingLb(false);
      },
      () => setLoadingLb(false)
    );
    return () => unsub();
  }, [className]);

  // Per-game high score breakdown (Mudah + Sedang + Sulit)
  const myBestsByGame = useMemo(() => {
    const map: Record<PlayableGameId, { mudah: number; sedang: number; sulit: number }> = {
      'lari-islami': { mudah: 0, sedang: 0, sulit: 0 },
      'susun-ayat': { mudah: 0, sedang: 0, sulit: 0 },
      'hijaiyah-3d': { mudah: 0, sedang: 0, sulit: 0 },
    };
    for (const s of rawScores) {
      if (s.studentId !== studentNis || s.period !== 'alltime') continue;
      if (s.gameId !== 'lari-islami' && s.gameId !== 'susun-ayat' && s.gameId !== 'hijaiyah-3d') {
        continue;
      }
      const g = map[s.gameId];
      if (s.difficulty === 'mudah') g.mudah = Math.max(g.mudah, s.score);
      if (s.difficulty === 'sedang') g.sedang = Math.max(g.sedang, s.score);
      if (s.difficulty === 'sulit') g.sulit = Math.max(g.sulit, s.score);
    }
    return map;
  }, [rawScores, studentNis]);

  const myTotalGameHighScore =
    myBestsByGame['lari-islami'].mudah +
    myBestsByGame['lari-islami'].sedang +
    myBestsByGame['lari-islami'].sulit +
    myBestsByGame['susun-ayat'].mudah +
    myBestsByGame['susun-ayat'].sedang +
    myBestsByGame['susun-ayat'].sulit +
    myBestsByGame['hijaiyah-3d'].mudah +
    myBestsByGame['hijaiyah-3d'].sedang +
    myBestsByGame['hijaiyah-3d'].sulit;

  // Leaderboard calculation per selected game:
  // - When 'all' (Total Game) is selected: sum each student's best Mudah + Sedang + Sulit scores.
  // - When a specific difficulty is selected: show that difficulty's score directly.
  const leaderboard = useMemo<LeaderboardRow[]>(() => {
    const filtered = rawScores.filter((item) => {
      if (item.gameId !== lbGameId) return false;
      if (item.period !== lbPeriod) return false;
      if (lbPeriod === 'monthly' && item.monthKey !== currentMonthKey) return false;
      if (lbDiff !== 'all' && item.difficulty !== lbDiff) return false;
      return true;
    });

    if (lbDiff !== 'all') {
      const byStudent = new Map<string, GameScoreEntry>();
      for (const entry of filtered) {
        const prev = byStudent.get(entry.studentId);
        if (!prev || entry.score > prev.score) byStudent.set(entry.studentId, entry);
      }
      return Array.from(byStudent.values())
        .map((e) => ({
          studentId: e.studentId,
          studentName: e.studentName,
          totalScore: e.score,
          correctCount: e.correctCount,
          maxCombo: e.maxCombo,
          difficulty: e.difficulty,
        }))
        .sort((a, b) => b.totalScore - a.totalScore);
    }

    // Aggregate across Mudah + Sedang + Sulit per student
    const agg = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        mudah: number;
        sedang: number;
        sulit: number;
        correctCount: number;
        maxCombo: number;
      }
    >();

    for (const entry of filtered) {
      let row = agg.get(entry.studentId);
      if (!row) {
        row = {
          studentId: entry.studentId,
          studentName: entry.studentName,
          mudah: 0,
          sedang: 0,
          sulit: 0,
          correctCount: 0,
          maxCombo: 0,
        };
        agg.set(entry.studentId, row);
      }
      if (entry.difficulty === 'mudah' && entry.score > row.mudah) row.mudah = entry.score;
      if (entry.difficulty === 'sedang' && entry.score > row.sedang) row.sedang = entry.score;
      if (entry.difficulty === 'sulit' && entry.score > row.sulit) row.sulit = entry.score;
      row.correctCount += entry.correctCount || 0;
      row.maxCombo = Math.max(row.maxCombo, entry.maxCombo || 0);
    }

    return Array.from(agg.values())
      .map((r) => ({
        studentId: r.studentId,
        studentName: r.studentName,
        totalScore: r.mudah + r.sedang + r.sulit,
        correctCount: r.correctCount,
        maxCombo: r.maxCombo,
        breakdown: { mudah: r.mudah, sedang: r.sedang, sulit: r.sulit },
      }))
      .sort((a, b) => b.totalScore - a.totalScore);
  }, [rawScores, lbGameId, lbPeriod, lbDiff, currentMonthKey]);

  const handleSaveCharacter = async () => {
    if (!studentNis) return;
    setSavingChar(true);
    try {
      await saveStudentCharacter(studentNis, studentName, className, charConfig);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2200);
    } finally {
      setSavingChar(false);
    }
  };

  const startGameWithDifficulty = (diff: GameDifficulty) => {
    const target = modalGameId;
    setModalGameId(null);
    if (!target) return;
    navigate(`/santri/game/${target}?difficulty=${diff}`);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-8">
      {/* Hero Header */}
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-12 text-white rounded-b-[30px] shadow-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
              <Gamepad2 className="w-6 h-6 text-amber-300" />
              Portal Game Santri
            </h1>
            <p className="text-purple-200 text-xs mt-1">
              Belajar PAI sambil bermain 3D & raih peringkat kelas!
            </p>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl px-3 py-1.5 text-right shrink-0">
            <p className="text-[9px] font-bold uppercase text-amber-200">Total High Skor</p>
            <p className="text-base font-black text-white tabular-nums">
              {myTotalGameHighScore.toLocaleString('id-ID')}
            </p>
          </div>
        </div>
      </div>

      {/* Inner Navigation Tabs */}
      <div className="max-w-4xl mx-auto px-4 md:px-8 -mt-6 space-y-5">
        <div className="bg-white rounded-2xl p-1.5 shadow-md border border-purple-100 grid grid-cols-3 gap-1">
          {[
            { id: 'games' as HubTab, label: 'Main Game', icon: Gamepad2 },
            { id: 'character' as HubTab, label: 'Karakter', icon: User },
            { id: 'leaderboard' as HubTab, label: 'Leaderboard', icon: Award },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#5A29D6] text-white shadow-sm'
                    : 'text-slate-500 hover:bg-purple-50 hover:text-[#5A29D6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: SIMPLIFIED GAME SELECTION WITH PREVIEW IMAGES */}
        {activeTab === 'games' && (
          <div className="space-y-4">
            {/* Playable Games */}
            {(
              [
                {
                  id: 'lari-islami' as PlayableGameId,
                  title: 'Lari Pintar Islami 3D',
                  desc: 'Lari di lingkungan perumahan 3D, geser kiri/kanan untuk memilih jawaban PAI SD–SMP yang benar, dan kumpulkan booster!',
                  image: '/images/games/lari-pintar-islami.jpg',
                },
                {
                  id: 'susun-ayat' as PlayableGameId,
                  title: 'Susun Ayat Juz Amma',
                  desc: 'Susun urutan ayat surat-surat pendek Juz 30 secara cepat dan tepat untuk melatih hafalan harian!',
                  image: '/images/games/susun-ayat-juz-amma.jpg',
                },
                {
                  id: 'hijaiyah-3d' as PlayableGameId,
                  title: 'Petualangan Hijaiyah 3D',
                  desc: 'Kendalikan karakter 3D di taman TPQ, dengarkan pelafalan makhraj asli, dan tangkap huruf Hijaiyah berharakat yang tepat!',
                  image: '/images/games/petualangan-hijaiyah.jpg',
                },
              ] as const
            ).map((game) => (
              <div
                key={game.id}
                className="bg-white rounded-3xl overflow-hidden shadow-md border border-purple-100"
              >
                <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full bg-indigo-950 overflow-hidden">
                  <img
                    src={game.image}
                    alt={`Preview ${game.title}`}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                  <span className="absolute top-3 left-3 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500 text-white shadow">
                    Tersedia
                  </span>
                </div>
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-lg sm:text-xl font-black text-slate-900">{game.title}</h2>
                    <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">{game.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalGameId(game.id)}
                    className="sm:w-auto w-full px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] hover:opacity-95 text-white font-black text-sm shadow-lg shadow-purple-500/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    Mulai
                  </button>
                </div>
              </div>
            ))}

            {/* Coming Soon Slot */}
            <div className="bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-xs opacity-90">
              <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full bg-slate-900 overflow-hidden">
                <img
                  src="/images/games/tebak-tajwid-cepat.jpg"
                  alt="Preview Tebak Tajwid Cepat"
                  className="w-full h-full object-cover grayscale-[25%]"
                />
                <div className="absolute inset-0 bg-slate-950/30" />
                <span className="absolute top-3 left-3 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-900/80 text-white backdrop-blur-xs">
                  Segera Hadir
                </span>
              </div>
              <div className="p-4 space-y-1">
                <h3 className="text-base font-black text-slate-800">Tebak Tajwid Cepat</h3>
                <p className="text-xs text-slate-500 leading-snug">
                  Latih hukum Nun Mati, Mim Mati, dan Mad dalam tantangan waktu.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 3D CHARACTER CUSTOMIZER */}
        {activeTab === 'character' && (
          <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-md border border-purple-100 space-y-5">
            <div className="bg-gradient-to-b from-purple-50 via-indigo-50/50 to-white rounded-2xl border border-purple-100 relative overflow-hidden">
              <Character3DPreview config={charConfig} heightClass="h-64" />
              <p className="text-center text-[10px] font-bold text-slate-400 pb-2">
                Geser karakter ke kiri/kanan untuk memutar 360°
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 block">Model Karakter</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'putra' as const, label: '👦 Santri Putra (Peci & Koko)' },
                  { id: 'putri' as const, label: '👧 Santri Putri (Hijab & Gamis)' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCharConfig((c) => ({ ...c, gender: m.id }))}
                    className={`py-2.5 px-3 rounded-2xl border-2 text-xs font-extrabold transition cursor-pointer ${
                      charConfig.gender === m.id
                        ? 'border-[#5A29D6] bg-purple-50 text-[#5A29D6]'
                        : 'border-slate-100 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 block">Warna Kulit</label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {SKIN_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setCharConfig((c) => ({ ...c, skinColor: p.hex }))}
                    title={p.name}
                    style={{ backgroundColor: p.hex }}
                    className={`w-9 h-9 rounded-full border-2 transition cursor-pointer ${
                      charConfig.skinColor === p.hex
                        ? 'border-[#5A29D6] ring-2 ring-purple-300 scale-110'
                        : 'border-slate-200'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 block">
                Warna {charConfig.gender === 'putra' ? 'Baju Koko' : 'Gamis'}
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {OUTFIT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setCharConfig((c) => ({ ...c, outfitColor: p.hex }))}
                    title={p.name}
                    style={{ backgroundColor: p.hex }}
                    className={`w-9 h-9 rounded-full border-2 transition cursor-pointer ${
                      charConfig.outfitColor === p.hex
                        ? 'border-[#5A29D6] ring-2 ring-purple-300 scale-110'
                        : 'border-slate-200'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 block">
                Warna {charConfig.gender === 'putra' ? 'Peci' : 'Hijab'}
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {HEADWEAR_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setCharConfig((c) => ({ ...c, headwearColor: p.hex }))}
                    title={p.name}
                    style={{ backgroundColor: p.hex }}
                    className={`w-9 h-9 rounded-full border-2 transition cursor-pointer ${
                      charConfig.headwearColor === p.hex
                        ? 'border-[#5A29D6] ring-2 ring-purple-300 scale-110'
                        : 'border-slate-200'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 block">Aksesori</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ACCESSORY_PRESETS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setCharConfig((c) => ({ ...c, accessory: a.id }))}
                    className={`py-2 px-3 rounded-xl border-2 text-xs font-bold transition cursor-pointer ${
                      charConfig.accessory === a.id
                        ? 'border-[#5A29D6] bg-purple-50 text-[#5A29D6]'
                        : 'border-slate-100 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={savingChar}
                onClick={handleSaveCharacter}
                className="flex-1 py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-xs sm:text-sm shadow-md shadow-purple-500/20 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {savingChar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : savedNotice ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {savedNotice ? 'Karakter Tersimpan!' : 'Simpan Karakter'}
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: PER-CLASS LEADERBOARD (MONTHLY + ALL-TIME, SUM ACROSS DIFFICULTIES) */}
        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-md border border-purple-100 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                  <Award className="w-5 h-5 text-amber-500" />
                  Leaderboard Kelas {className || 'Kamu'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {lbPeriod === 'monthly'
                    ? `Peringkat bulan ${getMonthLabel(currentMonthKey)} • `
                    : 'Peringkat sepanjang masa • '}
                  {lbDiff === 'all'
                    ? 'Total akumulasi Mudah + Sedang + Sulit'
                    : `Mode ${DIFFICULTY_META[lbDiff].label}`}
                </p>
              </div>

              <div className="inline-flex bg-slate-100 p-1 rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => setLbPeriod('monthly')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    lbPeriod === 'monthly'
                      ? 'bg-white text-[#5A29D6] shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setLbPeriod('alltime')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    lbPeriod === 'alltime'
                      ? 'bg-white text-[#5A29D6] shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  All-Time
                </button>
              </div>
            </div>

            {/* Game Switcher for Leaderboard */}
            <div className="grid grid-cols-3 gap-1 bg-purple-50/70 p-1 rounded-2xl border border-purple-100">
              {(
                [
                  { id: 'lari-islami' as PlayableGameId, label: '🏃 Lari 3D' },
                  { id: 'susun-ayat' as PlayableGameId, label: '🧩 Susun Ayat' },
                  { id: 'hijaiyah-3d' as PlayableGameId, label: '🕌 Hijaiyah' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setLbGameId(g.id)}
                  className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    lbGameId === g.id
                      ? 'bg-[#5A29D6] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#5A29D6]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {(
                [
                  { id: 'all', label: 'Total Game' },
                  { id: 'mudah', label: 'Mudah' },
                  { id: 'sedang', label: 'Sedang' },
                  { id: 'sulit', label: 'Sulit' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLbDiff(f.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 border transition cursor-pointer ${
                    lbDiff === f.id
                      ? 'bg-purple-100 border-purple-300 text-[#5A29D6]'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {loadingLb ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#5A29D6]" />
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-3xl">🏆</p>
                <p className="text-sm font-black text-slate-700">
                  Belum ada skor di papan peringkat
                </p>
                <p className="text-xs text-slate-500">
                  Jadilah santri pertama di kelas {className || 'ini'} yang mencetak rekor!
                </p>
                <button
                  type="button"
                  onClick={() => setModalGameId(lbGameId)}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5A29D6] text-white text-xs font-black cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Mulai Main
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {leaderboard.map((entry, idx) => {
                  const isMe = entry.studentId === studentNis;
                  const medal =
                    idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                  return (
                    <div
                      key={entry.studentId}
                      className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition ${
                        isMe
                          ? 'bg-purple-50/90 border-purple-300 shadow-xs'
                          : 'bg-slate-50/60 border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-700'
                              : idx === 1
                              ? 'bg-slate-200 text-slate-700'
                              : idx === 2
                              ? 'bg-orange-100 text-orange-700'
                              : 'bg-white border border-slate-200 text-slate-500 text-xs'
                          }`}
                        >
                          {medal}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black text-slate-900 truncate">
                            {entry.studentName}{' '}
                            {isMe && (
                              <span className="text-[10px] font-black text-[#5A29D6]">(Kamu)</span>
                            )}
                          </p>
                          {entry.breakdown ? (
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10px] font-bold text-slate-500">
                              {entry.breakdown.mudah > 0 && (
                                <span className="text-emerald-700">
                                  Mudah: {entry.breakdown.mudah.toLocaleString('id-ID')}
                                </span>
                              )}
                              {entry.breakdown.sedang > 0 && (
                                <span className="text-amber-700">
                                  Sedang: {entry.breakdown.sedang.toLocaleString('id-ID')}
                                </span>
                              )}
                              {entry.breakdown.sulit > 0 && (
                                <span className="text-rose-700">
                                  Sulit: {entry.breakdown.sulit.toLocaleString('id-ID')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                              {entry.correctCount} benar • Combo ×{entry.maxCombo}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm sm:text-base font-black text-[#5A29D6] tabular-nums">
                          {entry.totalScore.toLocaleString('id-ID')}
                        </p>
                        <p className="text-[9px] font-bold uppercase text-slate-400">poin</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Pilihan Tingkat Kesulitan (Portal ke document.body agar tidak ter-clip ViewPager) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {modalGameId && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
                onClick={() => setModalGameId(null)}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 16 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: 10 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="bg-white rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-black text-slate-900">
                        Pilih Tingkat Kesulitan
                      </h3>
                      <p className="text-xs text-slate-500">
                        {modalGameId === 'susun-ayat'
                          ? 'Susun Ayat Juz Amma • Total High Skor = Mudah + Sedang + Sulit'
                          : modalGameId === 'hijaiyah-3d'
                          ? 'Petualangan Hijaiyah 3D • Total High Skor = Mudah + Sedang + Sulit'
                          : 'Lari Pintar Islami 3D • Total High Skor = Mudah + Sedang + Sulit'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalGameId(null)}
                      className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {(['mudah', 'sedang', 'sulit'] as GameDifficulty[]).map((d) => {
                      const runnerMeta = DIFFICULTY_META[d];
                      const susunMeta = SUSUN_DIFFICULTY_META[d];
                      const hijaiyahMeta = HIJAIYAH_DIFFICULTY_META[d];
                      const subtitle =
                        modalGameId === 'susun-ayat'
                          ? susunMeta.subtitle
                          : modalGameId === 'hijaiyah-3d'
                          ? hijaiyahMeta.subtitle
                          : runnerMeta.grade;
                      const best = myBestsByGame[modalGameId][d];
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => startGameWithDifficulty(d)}
                          className="w-full p-3.5 rounded-2xl border-2 border-slate-100 hover:border-[#5A29D6] hover:bg-purple-50/50 transition text-left flex items-center justify-between gap-3 cursor-pointer active:scale-[0.98]"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black text-slate-900">
                                {runnerMeta.label}
                              </span>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${runnerMeta.badgeClass}`}
                              >
                                {runnerMeta.multiplier}× Poin
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[10px] font-bold text-slate-400">High Skor</p>
                            <p className="text-sm font-black text-[#5A29D6] tabular-nums">
                              {best.toLocaleString('id-ID')}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
