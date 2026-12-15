import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { type ExamDocument, OPTION_LETTERS } from '@/lib/examTypes';
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw, Sparkles, XCircle } from '@/components/VadivamIcons';

function stripHtmlTags(str: string): string {
  return (str || '').replace(/<[^>]+>/g, '');
}

export default function StudentLatihan() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const studentNis = userData?.studentId || userData?.username || '';

  const [className, setClassName] = useState('');
  const [exams, setExams] = useState<ExamDocument[]>([]);
  const [loading, setLoading] = useState(true);

  // Active quiz state
  const [activeExam, setActiveExam] = useState<ExamDocument | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!studentNis) return;
    getDoc(doc(db, 'students', studentNis))
      .then((snap) => {
        if (snap.exists()) setClassName(String(snap.data().className || '').trim().toUpperCase());
      })
      .catch(() => {});

    const unsub = onSnapshot(collection(db, 'exams'), (snap) => {
      const list: ExamDocument[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamDocument, 'id'>) }))
        .filter((ex) => Array.isArray(ex.multipleChoice) && ex.multipleChoice.length > 0);
      list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      setExams(list);
      setLoading(false);
    });
    return () => unsub();
  }, [studentNis]);

  const classExams = exams.filter((ex) => {
    const exCls = String(ex.metadata?.className || '').trim().toUpperCase();
    return !className || !exCls || exCls === className;
  });

  const startQuiz = (exam: ExamDocument) => {
    setActiveExam(exam);
    setAnswers({});
    setSubmitted(false);
  };

  const scoreInfo = activeExam
    ? (() => {
        const total = activeExam.multipleChoice.length;
        let correct = 0;
        activeExam.multipleChoice.forEach((q) => {
          if (answers[q.id] === q.correctAnswer) correct++;
        });
        const score = total > 0 ? Math.round((correct / total) * 100) : 0;
        return { total, correct, score };
      })()
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14 text-white">
        <button
          type="button"
          onClick={() => (activeExam ? setActiveExam(null) : navigate('/santri'))}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {activeExam ? 'Kembali ke Daftar Latihan' : 'Kembali ke Beranda'}
        </button>
        <h1 className="text-xl font-black flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-300" />
          {activeExam ? activeExam.metadata.subject || activeExam.metadata.title : 'Latihan Soal Mandiri'}
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          {activeExam
            ? `${activeExam.multipleChoice.length} soal pilihan ganda • Nilai langsung keluar setelah selesai`
            : `Asah pemahamanmu dari bank soal ${className || 'TPQ'} secara mandiri.`}
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 max-w-4xl mx-auto space-y-4">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
          </div>
        ) : !activeExam ? (
          classExams.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 text-center border border-slate-100">
              <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600">
                Belum ada bank soal latihan untuk kelas {className || 'ini'}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {classExams.map((ex) => (
                <div
                  key={ex.id}
                  className="bg-white rounded-3xl p-4 border border-slate-100 shadow-xs flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {ex.multipleChoice.length} Soal PG
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1 truncate">
                      {ex.metadata.subject || ex.metadata.title}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {ex.metadata.title} • {ex.metadata.className || 'Semua Kelas'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startQuiz(ex)}
                    className="px-4 py-2.5 rounded-2xl bg-[#5A29D6] hover:bg-[#491BB8] text-white font-bold text-xs shrink-0 cursor-pointer"
                  >
                    Mulai
                  </button>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {submitted && scoreInfo && (
              <div className="bg-white rounded-3xl p-5 border-2 border-purple-200 shadow-md text-center space-y-2">
                <p className="text-xs font-black uppercase tracking-wider text-[#5A29D6]">
                  Hasil Latihanmu
                </p>
                <p className="text-4xl font-black text-slate-900">{scoreInfo.score}</p>
                <p className="text-xs font-semibold text-slate-600">
                  Benar {scoreInfo.correct} dari {scoreInfo.total} soal
                </p>
                <button
                  type="button"
                  onClick={() => startQuiz(activeExam)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-100 text-[#5A29D6] font-bold text-xs mt-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Ulangi Latihan
                </button>
              </div>
            )}

            {activeExam.multipleChoice.map((q, qIdx) => {
              const chosen = answers[q.id];
              return (
                <div
                  key={q.id}
                  className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-100 shadow-xs space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-purple-100 text-[#5A29D6] text-xs font-black flex items-center justify-center shrink-0">
                      {qIdx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p
                        dir={q.isArabic ? 'rtl' : 'ltr'}
                        className={`text-sm font-bold text-slate-900 leading-relaxed ${
                          q.isArabic ? 'text-right text-lg' : ''
                        }`}
                      >
                        {stripHtmlTags(q.text)}
                      </p>
                      {q.imageDataUrl && (
                        <img
                          src={q.imageDataUrl}
                          alt="Gambar soal"
                          className="mt-2 rounded-xl max-h-48 object-contain border"
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {q.options.map((opt, oIdx) => {
                      const isSelected = chosen === oIdx;
                      const isCorrectOpt = submitted && q.correctAnswer === oIdx;
                      const isWrongSelected = submitted && isSelected && q.correctAnswer !== oIdx;
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={submitted}
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                          className={`w-full p-3 rounded-2xl border text-left text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                            isCorrectOpt
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : isWrongSelected
                                ? 'bg-rose-50 border-rose-400 text-rose-900'
                                : isSelected
                                  ? 'bg-purple-50 border-[#5A29D6] text-[#2E0B85]'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-[11px] font-black flex items-center justify-center shrink-0">
                              {OPTION_LETTERS[oIdx] || oIdx + 1}
                            </span>
                            <span className="break-words">{stripHtmlTags(opt)}</span>
                          </span>
                          {isCorrectOpt && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          {isWrongSelected && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {!submitted && (
              <button
                type="button"
                onClick={() => setSubmitted(true)}
                className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-extrabold text-sm shadow-lg cursor-pointer"
              >
                Periksa Jawaban &amp; Lihat Skor
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
