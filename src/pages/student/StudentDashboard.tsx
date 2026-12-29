import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import ModalPortal from '@/components/ModalPortal';
import { type ExamPeriod, getExamPeriodStatus, getLocalTodayDateString } from '@/lib/examTypes';
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  FileText,
  GraduationCap,
  QrCode,
  Sparkles,
} from '@/components/VadivamIcons';

export default function StudentDashboard() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const studentNis = userData?.studentId || userData?.username || '';

  const [studentData, setStudentData] = useState<any>(null);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [activeExams, setActiveExams] = useState<ExamPeriod[]>([]);
  const [showLargeQr, setShowLargeQr] = useState(false);

  useEffect(() => {
    if (!studentNis) return;
    getDoc(doc(db, 'students', studentNis))
      .then((snap) => {
        if (snap.exists()) setStudentData(snap.data());
      })
      .catch(() => {});

    const unsubAtt = onSnapshot(
      query(collection(db, 'attendance'), where('studentId', '==', studentNis)),
      (snap) => {
        const list = snap.docs.map((d) => d.data());
        list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        setAttendance(list);
      }
    );

    const unsubPeriods = onSnapshot(collection(db, 'exam_periods'), (snap) => {
      const today = getLocalTodayDateString();
      const list: ExamPeriod[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamPeriod, 'id'>) }))
        .filter((p) => {
          const st = getExamPeriodStatus(p, today);
          return p.isActive && (st === 'running' || st === 'upcoming');
        })
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
      setActiveExams(list);
    });

    return () => {
      unsubAtt();
      unsubPeriods();
    };
  }, [studentNis]);

  // Compute attendance streak & monthly percentage
  const stats = useMemo(() => {
    let streak = 0;
    for (const r of attendance) {
      if (r.status === 'H') streak++;
      else break;
    }
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const thisMonth = attendance.filter((r) => String(r.date || '').startsWith(prefix));
    const hadir = thisMonth.filter((r) => r.status === 'H').length;
    const pct = thisMonth.length > 0 ? Math.round((hadir / thisMonth.length) * 100) : 100;
    const todayStr = getLocalTodayDateString();
    const todayRec = attendance.find((r) => r.date === todayStr);
    return { streak, hadir, totalMonth: thisMonth.length, pct, todayRec };
  }, [attendance]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat Pagi';
    if (h < 15) return 'Selamat Siang';
    if (h < 18) return 'Selamat Sore';
    return 'Selamat Malam';
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Hero Banner */}
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] text-white px-4 md:px-8 pt-notch pb-16 rounded-b-[32px] shadow-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-purple-200 font-semibold">{greeting} 👋</p>
            <h1 className="text-xl sm:text-2xl font-black truncate mt-0.5">
              {studentData?.name || userData?.displayName || 'Santri TPQ'}
            </h1>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className="text-[11px] font-bold bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-full">
                {studentData?.className || 'KELAS'}
              </span>
              <span className="text-[11px] font-mono text-purple-200">
                @{userData?.username}
              </span>
            </div>
          </div>

          {/* Streak Pill */}
          <div className="bg-white/15 border border-white/20 rounded-2xl px-3.5 py-2 text-center shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Streak</p>
            <p className="text-lg font-black text-white leading-tight">🔥 {stats.streak}</p>
            <p className="text-[9px] text-purple-200">Hari Hadir</p>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 md:px-8 -mt-10 space-y-5 pb-6">
        {/* Digital QR Attendance Card (Primary Highlight for Students!) */}
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-lg shadow-purple-900/5 border border-purple-100 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#5A29D6] bg-purple-50 px-2.5 py-0.5 rounded-full">
              <QrCode className="w-3 h-3" /> Kartu Absensi Digital
            </div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 leading-snug">
              Tunjukkan QR saat Absen Mengaji
            </h2>
            <p className="text-xs text-slate-500">
              NIS: <span className="font-mono font-bold text-slate-700">{studentNis}</span>
            </p>
            <div className="flex items-center gap-2 pt-1">
              {stats.todayRec ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  Hari ini: {stats.todayRec.status === 'H' ? 'Hadir' : stats.todayRec.status}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500">
                  Belum absen hari ini
                </span>
              )}
              <span className="text-[11px] font-extrabold text-[#5A29D6]">
                {stats.pct}% Bulan Ini
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowLargeQr(true)}
            className="p-2.5 rounded-2xl bg-purple-50 border-2 border-purple-200 hover:border-[#5A29D6] transition-all shrink-0 cursor-pointer active:scale-95"
            title="Perbesar QR Absensi"
          >
            <QRCodeSVG value={studentNis || 'TPQ'} size={76} level="M" />
            <span className="block text-[9px] font-bold text-[#5A29D6] mt-1 text-center">
              Perbesar
            </span>
          </button>
        </div>

        {/* 4 Quick Menu Shortcuts */}
        <div className="grid grid-cols-4 gap-2.5">
          {[
            { label: 'Materi', path: '/santri/materi', icon: BookOpen, color: 'bg-purple-100 text-[#5A29D6]' },
            { label: 'Hafalan', path: '/santri/hafalan', icon: Award, color: 'bg-emerald-100 text-emerald-700' },
            { label: 'Latihan', path: '/santri/latihan', icon: Sparkles, color: 'bg-amber-100 text-amber-700' },
            { label: 'Rapot', path: '/santri/rapot', icon: GraduationCap, color: 'bg-blue-100 text-blue-700' },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.path}
                type="button"
                onClick={() => navigate(btn.path)}
                className="bg-white rounded-2xl p-3 border border-slate-100 shadow-xs hover:shadow-md active:scale-95 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${btn.color}`}>
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-extrabold text-slate-700">{btn.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Exam Alert Banner */}
        {activeExams.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-3xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" /> Pengingat Ujian Aktif
              </p>
              <button
                type="button"
                onClick={() => navigate('/santri/latihan')}
                className="text-[11px] font-extrabold text-amber-800 underline cursor-pointer"
              >
                Latihan Soal →
              </button>
            </div>
            {activeExams.map((p) => (
              <div key={p.id} className="bg-white/80 rounded-2xl p-3 border border-amber-100">
                <p className="text-xs font-extrabold text-slate-900">
                  {p.title} (Semester {p.semester})
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {p.startDate} s/d {p.endDate}
                  {p.notes ? ` • ${p.notes}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Recent Attendance List */}
        <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#5A29D6]" /> Riwayat Kehadiran Terakhir
            </h3>
            <span className="text-[11px] font-bold text-slate-400">
              {stats.hadir} Hadir bulan ini
            </span>
          </div>
          {attendance.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">
              Belum ada catatan kehadiran.
            </p>
          ) : (
            <div className="space-y-2">
              {attendance.slice(0, 5).map((r, i) => (
                <div
                  key={`${r.date}_${i}`}
                  className="flex items-center justify-between py-2 px-3 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-800">{r.date}</p>
                    <p className="text-[10px] text-slate-400">{r.time || '-'} WIB</p>
                  </div>
                  <span
                    className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                      r.status === 'H'
                        ? 'bg-emerald-100 text-emerald-700'
                        : r.status === 'I'
                          ? 'bg-blue-100 text-blue-700'
                          : r.status === 'S'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {r.status === 'H'
                      ? 'Hadir'
                      : r.status === 'I'
                        ? 'Izin'
                        : r.status === 'S'
                          ? 'Sakit'
                          : 'Alfa'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen QR Popup rendered via ModalPortal so it never bleeds into other tabs */}
      {showLargeQr && (
        <ModalPortal>
          <div
            onClick={() => setShowLargeQr(false)}
            className="fixed inset-0 z-[999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-6 max-w-xs w-full text-center space-y-4 shadow-2xl"
            >
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-[#5A29D6]">
                  Kartu Absensi Santri
                </p>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  {studentData?.name || userData?.displayName}
                </h3>
                <p className="text-xs font-mono text-slate-500">
                  NIS: {studentNis} • {studentData?.className || '-'}
                </p>
              </div>
              <div className="p-4 bg-white border-2 border-purple-100 rounded-2xl inline-block">
                <QRCodeSVG value={studentNis || 'TPQ'} size={210} level="H" />
              </div>
              <button
                type="button"
                onClick={() => setShowLargeQr(false)}
                className="w-full py-2.5 rounded-2xl bg-[#5A29D6] text-white font-bold text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
