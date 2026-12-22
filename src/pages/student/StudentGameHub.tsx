import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { DIFFICULTY_META, ISLAMIC_QUIZ_BANK, type GameDifficulty } from '@/lib/islamicQuizBank';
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
  Sparkles,
  User,
} from '@/components/VadivamIcons';

type HubTab = 'games' | 'character' | 'leaderboard';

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

    // Pedestal disc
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
      onPointerDown={(e) => {
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        manualRotYRef.current += dx * 0.015;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
      className={`w-full ${heightClass} cursor-grab active:cursor-grabbing touch-pan-y`}
    />
  );
}

export default function StudentGameHub() {
  const navigate = useNavigate();
  const { userData } = useAuthStore();
  const studentNis = userData?.studentId || userData?.username || '';
  const studentName = userData?.displayName || userData?.username || 'Santri';

  const [activeTab, setActiveTab] = useState<HubTab>('games');
  const [difficulty, setDifficulty] = useState<GameDifficulty>('mudah');
  const [className, setClassName] = useState('');
  const [charConfig, setCharConfig] = useState<StudentCharacterConfig>(DEFAULT_CHARACTER_CONFIG);
  const [savingChar, setSavingChar] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Leaderboard state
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

  const leaderboard = useMemo(() => {
    const filtered = rawScores.filter((item) => {
      if (item.gameId !== 'lari-islami') return false;
      if (item.period !== lbPeriod) return false;
      if (lbPeriod === 'monthly' && item.monthKey !== currentMonthKey) return false;
      if (lbDiff !== 'all' && item.difficulty !== lbDiff) return false;
      return true;
    });

    // If 'all' difficulty selected, keep highest score per student
    const byStudent = new Map<string, GameScoreEntry>();
    for (const entry of filtered) {
      const prev = byStudent.get(entry.studentId);
      if (!prev || entry.score > prev.score) {
        byStudent.set(entry.studentId, entry);
      }
    }
    return Array.from(byStudent.values()).sort((a, b) => b.score - a.score);
  }, [rawScores, lbPeriod, lbDiff, currentMonthKey]);

  const myBestAllTime = useMemo(() => {
    return rawScores
      .filter((s) => s.studentId === studentNis && s.period === 'alltime')
      .reduce((max, s) => Math.max(max, s.score), 0);
  }, [rawScores, studentNis]);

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
              Belajar PAI sambil bermain 3D, kustom karakter, & raih juara kelas!
            </p>
          </div>
          <div className="bg-white/15 border border-white/20 rounded-2xl px-3 py-1.5 text-right shrink-0">
            <p className="text-[9px] font-bold uppercase text-amber-200">Best Skor</p>
            <p className="text-base font-black text-white tabular-nums">
              {myBestAllTime.toLocaleString('id-ID')}
            </p>
          </div>
        </div>
      </div>

      {/* Inner Navigation Tabs */}
      <div className="max-w-4xl mx-auto px-4 md:px-8 -mt-6 space-y-5">
        <div className="bg-white rounded-2xl p-1.5 shadow-md border border-purple-100 grid grid-cols-3 gap-1">
          {[
            { id: 'games' as HubTab, label: 'Main Game', icon: Gamepad2 },
            { id: 'character' as HubTab, label: 'Karakter 3D', icon: User },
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

        {/* TAB 1: GAMES LIST */}
        {activeTab === 'games' && (
          <div className="space-y-4">
            {/* Featured Game 1 Card */}
            <div className="bg-white rounded-3xl overflow-hidden shadow-lg shadow-purple-900/5 border border-purple-100">
              <div className="bg-gradient-to-br from-[#312E81] via-[#4C1D95] to-[#6D28D9] p-5 text-white relative overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                  <div className="space-y-2 max-w-lg">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30">
                      <Sparkles className="w-3 h-3" /> Game 3D • Endless Highscore
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black leading-tight">
                      Lari Pintar Islami 3D
                    </h2>
                    <p className="text-xs text-purple-100 leading-relaxed">
                      Geser kiri & kanan untuk menerobos gerbang jawaban PAI yang benar! Koleksi
                      booster 3D dan pecahkan rekor kelasmu. Tersedia{' '}
                      <strong>{ISLAMIC_QUIZ_BANK.length} soal</strong> SD 1–SMP 3.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('character')}
                    className="self-start sm:self-center text-[11px] font-extrabold bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0"
                  >
                    Ubah Karakter 3D →
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {/* Difficulty Picker */}
                <div>
                  <p className="text-xs font-extrabold text-slate-700 mb-2">
                    Pilih Tingkat Kesulitan:
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['mudah', 'sedang', 'sulit'] as GameDifficulty[]).map((d) => {
                      const meta = DIFFICULTY_META[d];
                      const selected = difficulty === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDifficulty(d)}
                          className={`p-2.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                            selected
                              ? 'border-[#5A29D6] bg-purple-50/70 shadow-xs'
                              : 'border-slate-100 bg-slate-50/60 hover:border-purple-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-slate-900">{meta.label}</span>
                            <span className="text-[10px] font-black text-[#5A29D6]">
                              {meta.multiplier}×
                            </span>
                          </div>
                          <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                            {meta.grade}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Booster Legend */}
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                    Item Booster di Lintasan
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      '❤️ +1 Nyawa',
                      '🐢 Slow Speed',
                      '⚡ 2× Poin',
                      '🛡️ Perisai',
                      '🧲 Magnet Bintang',
                    ].map((b) => (
                      <span
                        key={b}
                        className="text-[11px] font-bold bg-white border border-slate-200 px-2.5 py-1 rounded-xl text-slate-700"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Play CTA */}
                <button
                  type="button"
                  onClick={() => navigate(`/santri/game/lari-islami?difficulty=${difficulty}`)}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] hover:opacity-95 text-white font-black text-sm shadow-lg shadow-purple-500/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-5 h-5" />
                  Main Sekarang ({DIFFICULTY_META[difficulty].label})
                </button>
              </div>
            </div>

            {/* Future Game Slots (Modular Hub) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  title: 'Tebak Tajwid Cepat',
                  desc: 'Latih ketepatan hukum Nun Mati, Mim Mati, dan Mad dalam 60 detik.',
                  emoji: '📖',
                },
                {
                  title: 'Susun Ayat Juz Amma',
                  desc: 'Urutkan potongan ayat surat pendek untuk melatih hafalan harian.',
                  emoji: '🧩',
                },
              ].map((g) => (
                <div
                  key={g.title}
                  className="bg-white/80 rounded-2xl p-4 border border-dashed border-slate-200 flex items-start gap-3 opacity-80"
                >
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center text-xl shrink-0">
                    {g.emoji}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                      Segera Hadir
                    </span>
                    <h3 className="text-sm font-black text-slate-800 mt-1">{g.title}</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{g.desc}</p>
                  </div>
                </div>
              ))}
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

            {/* Gender / Model */}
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

            {/* Skin Color */}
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

            {/* Outfit Color */}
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

            {/* Headwear Color */}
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

            {/* Accessory */}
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

            {/* Save Button */}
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
                {savedNotice ? 'Karakter Tersimpan!' : 'Simpan Karakter 3D'}
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: PER-CLASS LEADERBOARD (MONTHLY + ALL-TIME) */}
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
                    ? `Peringkat bulan ${getMonthLabel(currentMonthKey)} (reset tiap bulan)`
                    : 'Peringkat skor tertinggi sepanjang masa'}
                </p>
              </div>

              {/* Monthly vs All-Time Toggle */}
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

            {/* Difficulty Filter */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {(
                [
                  { id: 'all', label: 'Semua Mode' },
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
                <p className="text-sm font-black text-slate-700">Belum ada skor di papan peringkat</p>
                <p className="text-xs text-slate-500">
                  Jadilah santri pertama di kelas {className || 'ini'} yang mencetak rekor!
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/santri/game/lari-islami?difficulty=${difficulty}`)}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5A29D6] text-white text-xs font-black cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Main Sekarang
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {leaderboard.map((entry, idx) => {
                  const isMe = entry.studentId === studentNis;
                  const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                  const meta = DIFFICULTY_META[entry.difficulty];
                  return (
                    <div
                      key={entry.id}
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
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.2 rounded-full border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[10px] text-slate-500 font-semibold">
                              {entry.correctCount} benar • Combo ×{entry.maxCombo}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm sm:text-base font-black text-[#5A29D6] tabular-nums">
                          {entry.score.toLocaleString('id-ID')}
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
    </div>
  );
}
