import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/button';
import RapotPreviewModal from '@/components/RapotPreviewModal';
import {
  type RapotDocument,
  classifyScore,
  computeRapotStats,
} from '@/lib/rapotTypes';
import { exportRapotToDocx, printRapotToPdf } from '@/lib/rapotExporter';
import { ArrowLeft, Award, Eye, FileText, Loader2, Printer } from '@/components/VadivamIcons';

export default function ParentRapot() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();

  const [rapots, setRapots] = useState<RapotDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [previewRapot, setPreviewRapot] = useState<RapotDocument | null>(null);
  const [busyExport, setBusyExport] = useState<'docx' | 'pdf' | null>(null);

  useEffect(() => {
    if (!userData?.username) return;
    setLoading(true);
    const q = query(collection(db, 'raports'), where('studentId', '==', userData.username));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: RapotDocument[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<RapotDocument, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setRapots(list);
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].id);
        }
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.username]);

  const activeRapot = rapots.find((r) => r.id === selectedId) || rapots[0] || null;
  const stats = activeRapot ? computeRapotStats(activeRapot.categories || []) : null;

  const handleExport = async (format: 'docx' | 'pdf') => {
    if (!activeRapot) return;
    setBusyExport(format);
    try {
      if (format === 'docx') await exportRapotToDocx(activeRapot);
      else await printRapotToPdf(activeRapot);
    } catch (err: any) {
      alert(err?.message || 'Gagal mengekspor rapot.');
    } finally {
      setBusyExport(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14">
        <button
          type="button"
          onClick={() => navigate('/orang-tua')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>
        <h1 className="text-xl font-black text-white flex items-center gap-2">
          <Award className="w-5 h-5 text-emerald-300" />
          Rapot Hasil Belajar Santri
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Laporan nilai ujian, rata-rata, dan catatan perkembangan santri
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 space-y-4">
        {loading ? (
          <div className="bg-white rounded-3xl p-12 flex flex-col items-center gap-3 shadow-sm">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-xs text-gray-500 font-medium">Memuat data rapot...</p>
          </div>
        ) : rapots.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center shadow-sm border border-gray-100 space-y-2">
            <Award className="w-10 h-10 text-purple-300 mx-auto" />
            <h2 className="font-bold text-gray-800 text-sm">Belum Ada Rapot Tersedia</h2>
            <p className="text-xs text-gray-500 max-w-sm mx-auto">
              Rapot akan muncul otomatis setelah Ustadz/Ustadzah mengisi dan menyimpan nilai ujian
              ananda.
            </p>
          </div>
        ) : (
          <>
            {/* Period Selector & Export Actions */}
            <div className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label className="text-[10px] font-bold uppercase text-gray-400 block mb-1">
                  Pilih Periode Rapot
                </label>
                <select
                  value={activeRapot?.id || ''}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-bold text-gray-800"
                >
                  {rapots.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.periodTitle ? `${r.periodTitle} — ` : ''}Semester {r.semester} (
                      {r.academicYear})
                    </option>
                  ))}
                </select>
              </div>

              {activeRapot && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewRapot(activeRapot)}
                    className="h-9 text-xs font-bold gap-1.5 text-[#5A29D6] border-purple-200 hover:bg-purple-50 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Pratinjau
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyExport !== null}
                    onClick={() => handleExport('docx')}
                    className="h-9 text-xs font-bold gap-1.5 text-blue-700 border-blue-200 bg-blue-50 hover:bg-blue-100 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Word
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyExport !== null}
                    onClick={() => handleExport('pdf')}
                    className="h-9 text-xs font-bold gap-1.5 bg-[#5A29D6] hover:bg-[#491BB8] text-white cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak PDF
                  </Button>
                </div>
              )}
            </div>

            {activeRapot && stats && (
              <>
                {/* Average Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm text-center">
                    <p className="text-[10px] font-bold uppercase text-gray-400">Total Nilai</p>
                    <p className="text-xl font-black text-gray-900 mt-0.5">
                      {stats.gradedCount > 0 ? stats.totalScore : '-'}
                    </p>
                  </div>
                  <div className="bg-violet-50 rounded-2xl p-3.5 border border-violet-200 shadow-sm text-center">
                    <p className="text-[10px] font-bold uppercase text-[#5A29D6]">Rata-Rata</p>
                    <p className="text-xl font-black text-[#2E0B85] mt-0.5">
                      {stats.average !== null ? stats.average : '-'}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm text-center">
                    <p className="text-[10px] font-bold uppercase text-gray-400">Predikat</p>
                    <div className="mt-1">
                      {stats.classification ? (
                        <span
                          className={`inline-block text-xs font-extrabold px-2.5 py-0.5 rounded-lg border ${stats.classification.badgeClass}`}
                        >
                          {stats.classification.letter} ({stats.classification.predicate})
                        </span>
                      ) : (
                        <span className="text-lg font-bold text-gray-400">-</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Scores by Category */}
                {activeRapot.categories
                  .filter((c) => c.items.length > 0)
                  .map((cat, cIdx) => (
                    <div
                      key={cat.id}
                      className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-purple-50/70 border-b border-purple-100 font-extrabold text-xs text-[#2E0B85]">
                        {String.fromCharCode(65 + cIdx)}. {cat.title}
                      </div>
                      <div className="divide-y divide-gray-50">
                        {cat.items.map((item, idx) => {
                          const grade = classifyScore(item.score);
                          return (
                            <div
                              key={item.id}
                              className="px-4 py-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900">
                                  {idx + 1}. {item.subject}
                                </p>
                                {(item.notes || grade) && (
                                  <p className="text-[11px] text-gray-500 mt-0.5">
                                    {item.notes?.trim() || grade?.predicate}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-sm font-black text-gray-900">
                                  {item.score ?? '-'}
                                </span>
                                {grade && (
                                  <span
                                    className={`text-xs font-extrabold px-2 py-0.5 rounded-md border ${grade.badgeClass}`}
                                  >
                                    {grade.letter}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                {/* Teacher Notes */}
                {activeRapot.teacherNotes && (
                  <div className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm space-y-1">
                    <p className="text-xs font-extrabold text-gray-800">
                      Catatan Ustadz / Ustadzah
                    </p>
                    <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line">
                      {activeRapot.teacherNotes}
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      <RapotPreviewModal rapot={previewRapot} onClose={() => setPreviewRapot(null)} />
    </div>
  );
}
