import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { computeRapotStats, type RapotDocument } from '@/lib/rapotTypes';
import { ArrowLeft, GraduationCap, Loader2 } from '@/components/VadivamIcons';

export default function StudentRapot() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const studentNis = userData?.studentId || userData?.username || '';

  const [raports, setRaports] = useState<RapotDocument[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!studentNis) return;
    const unsub = onSnapshot(
      query(collection(db, 'raports'), where('studentId', '==', studentNis)),
      (snap) => {
        const list: RapotDocument[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RapotDocument, 'id'>),
        }));
        list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setRaports(list);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [studentNis]);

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
          <GraduationCap className="w-5 h-5 text-emerald-300" />
          Rapot &amp; Capaian Semester
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Ringkasan nilai pembelajaranmu di TPQ Nurul Karomah.
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 max-w-4xl mx-auto space-y-4">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
          </div>
        ) : raports.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center border border-slate-100">
            <GraduationCap className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600">Belum ada rapot semester yang diterbitkan.</p>
          </div>
        ) : (
          raports.map((r) => {
            const stats = computeRapotStats(r.categories);
            return (
              <div key={r.id} className="bg-white rounded-3xl p-5 border border-slate-100 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      Semester {r.semester} • {r.academicYear}
                    </h3>
                    <p className="text-[11px] text-slate-500">Kelas {r.className}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Rata-rata</p>
                    <p className="text-xl font-black text-[#5A29D6]">{stats.average}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {r.categories.map((cat) => (
                    <div key={cat.id} className="bg-slate-50 rounded-2xl p-3 space-y-1.5">
                      <p className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                        {cat.title}
                      </p>
                      {cat.items.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-center justify-between text-xs py-1 border-b border-slate-200/60 last:border-0"
                        >
                          <span className="font-semibold text-slate-700">{sub.subject}</span>
                          <span className="font-black text-slate-900">{sub.score ?? '-'}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
