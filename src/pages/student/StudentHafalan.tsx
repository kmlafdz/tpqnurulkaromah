import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { ArrowLeft, Award, CheckCircle2, Sparkles } from '@/components/VadivamIcons';

type HafalanStatus = 'belum' | 'murojaah' | 'hafal';

const JUZ_30_SURAH = [
  'An-Nas', 'Al-Falaq', 'Al-Ikhlas', 'Al-Lahab', 'An-Nasr', 'Al-Kafirun',
  'Al-Kautsar', 'Al-Ma\'un', 'Quraisy', 'Al-Fil', 'Al-Humazah', 'Al-Asr',
  'At-Takatsur', 'Al-Qari\'ah', 'Al-\'Adiyat', 'Az-Zalzalah', 'Al-Bayyinah',
  'Al-Qadr', 'Al-\'Alaq', 'At-Tin', 'Al-Insyirah', 'Ad-Duha', 'Al-Lail',
  'Asy-Syams', 'Al-Balad', 'Al-Fajr', 'Al-Ghasyiyah', 'Al-A\'la', 'At-Tariq',
  'Al-Buruj', 'Al-Insyiqaq', 'Al-Mutaffifin', 'Al-Infitar', 'At-Takwir',
  '\'Abasa', 'An-Nazi\'at', 'An-Naba\'',
];

const DOA_HARIAN = [
  'Doa Sebelum Makan',
  'Doa Sesudah Makan',
  'Doa Sebelum Tidur',
  'Doa Bangun Tidur',
  'Doa Kedua Orang Tua',
  'Doa Masuk Kamar Mandi',
  'Doa Keluar Kamar Mandi',
  'Doa Masuk Masjid',
  'Doa Keluar Masjid',
  'Doa Sebelum Belajar',
  'Doa Keluar Rumah',
  'Doa Naik Kendaraan',
];

export default function StudentHafalan() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const studentNis = userData?.studentId || userData?.username || '';

  const [activeTab, setActiveTab] = useState<'juz30' | 'doa'>('juz30');
  const [progressMap, setProgressMap] = useState<Record<string, HafalanStatus>>({});

  useEffect(() => {
    if (!studentNis) return;
    const unsub = onSnapshot(doc(db, 'student_hafalan_progress', studentNis), (snap) => {
      if (snap.exists()) {
        setProgressMap((snap.data()?.items || {}) as Record<string, HafalanStatus>);
      }
    });
    return () => unsub();
  }, [studentNis]);

  const cycleStatus = async (key: string) => {
    if (!studentNis) return;
    const current = progressMap[key] || 'belum';
    const next: HafalanStatus =
      current === 'belum' ? 'murojaah' : current === 'murojaah' ? 'hafal' : 'belum';
    const updated = { ...progressMap, [key]: next };
    setProgressMap(updated);
    try {
      await setDoc(
        doc(db, 'student_hafalan_progress', studentNis),
        {
          studentId: studentNis,
          items: updated,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch {
      // Ignore transient error
    }
  };

  const list = activeTab === 'juz30' ? JUZ_30_SURAH : DOA_HARIAN;
  const prefix = activeTab === 'juz30' ? 'surah_' : 'doa_';

  const summary = useMemo(() => {
    const allKeys = [
      ...JUZ_30_SURAH.map((s) => `surah_${s}`),
      ...DOA_HARIAN.map((d) => `doa_${d}`),
    ];
    let hafal = 0;
    let murojaah = 0;
    allKeys.forEach((k) => {
      if (progressMap[k] === 'hafal') hafal++;
      else if (progressMap[k] === 'murojaah') murojaah++;
    });
    const pct = Math.round((hafal / allKeys.length) * 100);
    return { hafal, murojaah, total: allKeys.length, pct };
  }, [progressMap]);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14 text-white">
        <button
          type="button"
          onClick={() => navigate('/santri')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Beranda
        </button>
        <h1 className="text-xl font-black flex items-center gap-2">
          <Award className="w-5 h-5 text-emerald-300" />
          Hafalan &amp; Muroja&apos;ah
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Ketuk tiap surat atau doa untuk mencatat progres hafalanmu.
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-8 max-w-4xl mx-auto space-y-4">
        {/* Progress Summary Card */}
        <div className="bg-white rounded-3xl p-5 border border-purple-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-extrabold text-slate-800">Total Progres Hafalan</p>
              <p className="text-[11px] text-slate-500">
                {summary.hafal} Hafal • {summary.murojaah} Muroja&apos;ah dari {summary.total} target
              </p>
            </div>
            <span className="text-lg font-black text-[#5A29D6]">{summary.pct}%</span>
          </div>
          <div className="w-full h-2.5 bg-purple-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-300"
              style={{ width: `${summary.pct}%` }}
            />
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="bg-white rounded-2xl p-1.5 border border-slate-100 shadow-xs grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('juz30')}
            className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              activeTab === 'juz30' ? 'bg-[#5A29D6] text-white' : 'text-slate-500'
            }`}
          >
            Juz 30 ({JUZ_30_SURAH.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('doa')}
            className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              activeTab === 'doa' ? 'bg-[#5A29D6] text-white' : 'text-slate-500'
            }`}
          >
            Doa Harian ({DOA_HARIAN.length})
          </button>
        </div>

        {/* Checklist Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {list.map((name, idx) => {
            const key = `${prefix}${name}`;
            const status = progressMap[key] || 'belum';
            return (
              <button
                key={key}
                type="button"
                onClick={() => cycleStatus(key)}
                className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer ${
                  status === 'hafal'
                    ? 'bg-emerald-50 border-emerald-200'
                    : status === 'murojaah'
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-white border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-xs sm:text-sm font-extrabold text-slate-800 truncate">
                    {name}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 inline-flex items-center gap-1 ${
                    status === 'hafal'
                      ? 'bg-emerald-500 text-white'
                      : status === 'murojaah'
                        ? 'bg-amber-400 text-amber-950'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {status === 'hafal' ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> Hafal
                    </>
                  ) : status === 'murojaah' ? (
                    <>
                      <Sparkles className="w-3 h-3" /> Muroja&apos;ah
                    </>
                  ) : (
                    'Belum'
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
