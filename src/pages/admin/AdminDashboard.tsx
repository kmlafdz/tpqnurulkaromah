import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Users,
  GraduationCap,
  BookOpen,
  School,
  CalendarDays,
  ClipboardList,
  Award,
  FileSignature,
  FileBarChart,
  History,
  Image as ImageIcon,
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { useAuthStore } from '@/store/authStore';
import DailyStatsChart from '@/components/DailyStatsChart';
import AdminInfoPanel from '@/components/AdminInfoPanel';

interface Teacher {
  id: string;
  name: string;
  className: string;
  isActive: boolean;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { userData } = useAuthStore();
  const [totalTeachers, setTotalTeachers] = useState(0);
  const [activeTeachers, setActiveTeachers] = useState(0);
  const [totalStudents, setTotalStudents] = useState(0);
  const [activeStudents, setActiveStudents] = useState(0);
  const [totalClasses, setTotalClasses] = useState(0);
  const [soreClasses, setSoreClasses] = useState(0);
  const [malamClasses, setMalamClasses] = useState(0);

  const [hadirCount, setHadirCount] = useState(0);
  const [izinCount, setIzinCount] = useState(0);
  const [sakitCount, setSakitCount] = useState(0);

  const [teachersList, setTeachersList] = useState<Teacher[]>([]);
  const [teacherAttMap, setTeacherAttMap] = useState<Record<string, any>>({});

  const getTodayDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getFriendlyClassName = (name: string) => {
    switch (name) {
      case 'KELAS A': return 'Kelas A (Sore)';
      case 'KELAS B': return 'Kelas B (Sore)';
      case 'KELAS C': return 'Kelas C (Sore)';
      case 'KELAS D': return 'Kelas D (Malam)';
      case 'KELAS E': return 'Kelas E (Malam)';
      default: return name;
    }
  };

  useEffect(() => {
    const today = getTodayDateString();

    // 1. Fetch Teachers (real-time)
    const unsubscribeTeachers = onSnapshot(collection(db, 'teachers'), (snap) => {
      const list: Teacher[] = [];
      let active = 0;
      snap.forEach(docSnap => {
        const data = docSnap.data();
        list.push({ id: docSnap.id, ...data } as Teacher);
        if (data.isActive !== false) {
          active++;
        }
      });
      // Sort alphabetically by teacher name
      list.sort((a, b) => a.name.localeCompare(b.name));
      setTeachersList(list);
      setTotalTeachers(snap.size);
      setActiveTeachers(active);
    });

    // 2. Fetch Students (real-time) + track active student IDs for accurate attendance counts
    let activeStudentIds = new Set<string>();
    let rawTodayAttendanceDocs: any[] = [];

    const recomputeTodayAttendance = () => {
      let h = 0;
      let i = 0;
      let s = 0;
      rawTodayAttendanceDocs.forEach((data) => {
        if (activeStudentIds.size > 0 && !activeStudentIds.has(data.studentId)) return;
        const status = data.status;
        if (status === 'H') h++;
        else if (status === 'I') i++;
        else if (status === 'S') s++;
      });
      setHadirCount(h);
      setIzinCount(i);
      setSakitCount(s);
    };

    const unsubscribeStudents = onSnapshot(collection(db, 'students'), (snap) => {
      let active = 0;
      const nextIds = new Set<string>();
      snap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.isActive !== false) {
          active++;
          nextIds.add(docSnap.id);
        }
      });
      activeStudentIds = nextIds;
      setTotalStudents(snap.size);
      setActiveStudents(active);
      recomputeTodayAttendance();
    });

    // 3. Fetch Classes (real-time)
    const unsubscribeClasses = onSnapshot(collection(db, 'classes'), (snap) => {
      setTotalClasses(snap.size);
      const sore = snap.docs.filter(docSnap => docSnap.data().session === 'SORE').length;
      const malam = snap.docs.filter(docSnap => docSnap.data().session === 'MALAM').length;
      setSoreClasses(sore);
      setMalamClasses(malam);
    });

    // 4. Fetch Student Attendance for Today (real-time, active students only)
    const todayAttendanceQ = query(
      collection(db, 'attendance'),
      where('date', '==', today)
    );
    const unsubscribeTodayAttendance = onSnapshot(todayAttendanceQ, (snap) => {
      rawTodayAttendanceDocs = snap.docs.map((d) => d.data());
      recomputeTodayAttendance();
    });

    // 5. Fetch Teacher Attendance for Today (real-time)
    const todayTeacherAttQ = query(
      collection(db, 'teacher_attendance'),
      where('date', '==', today)
    );
    const unsubscribeTeacherAttendance = onSnapshot(todayTeacherAttQ, (snap) => {
      const attMap: Record<string, any> = {};
      snap.forEach(docSnap => {
        const data = docSnap.data();
        attMap[data.teacherId] = data;
      });
      setTeacherAttMap(attMap);
    });

    return () => {
      unsubscribeTeachers();
      unsubscribeStudents();
      unsubscribeClasses();
      unsubscribeTodayAttendance();
      unsubscribeTeacherAttendance();
    };
  }, []);

  // Compute percentages & donut segments (only active students count toward attendance)
  const hCount = hadirCount;
  const iCount = izinCount;
  const sCount = sakitCount;
  const aCount = Math.max(0, activeStudents - (hCount + iCount + sCount));

  const totalSt = activeStudents || 1;
  const hPct = activeStudents > 0 ? Math.round((hCount / totalSt) * 100) : 0;
  const iPct = totalStudents > 0 ? Math.round((iCount / totalSt) * 100) : 0;
  const sPct = totalStudents > 0 ? Math.round((sCount / totalSt) * 100) : 0;
  const aPct = totalStudents > 0 ? Math.max(0, 100 - (hPct + iPct + sPct)) : 100;

  // Circumference of circle with r=45 is 282.74
  const circ = 282.74;
  const hDash = (hPct / 100) * circ;
  const iDash = (iPct / 100) * circ;
  const sDash = (sPct / 100) * circ;
  const aDash = (aPct / 100) * circ;

  const hOffset = 0;
  const iOffset = -hDash;
  const sOffset = -(hDash + iDash);
  const aOffset = -(hDash + iDash + sDash);

  const hourNow = new Date().getHours();
  const greeting =
    hourNow < 11 ? 'Selamat Pagi' : hourNow < 15 ? 'Selamat Siang' : hourNow < 18 ? 'Selamat Sore' : 'Selamat Malam';

  const mobileAdminMenus = [
    { title: 'Guru', path: '/admin/guru', icon: Users, iconBg: 'bg-violet-100 text-[#5A29D6]' },
    { title: 'Santri', path: '/admin/santri', icon: GraduationCap, iconBg: 'bg-emerald-100 text-emerald-700' },
    { title: 'Kelas', path: '/admin/kelas', icon: School, iconBg: 'bg-sky-100 text-sky-700' },
    { title: 'Kalender', path: '/admin/kalender', icon: CalendarDays, iconBg: 'bg-amber-100 text-amber-700' },
    { title: 'Ujian', path: '/admin/ujian', icon: ClipboardList, iconBg: 'bg-indigo-100 text-indigo-700' },
    { title: 'Rapot', path: '/admin/rapot', icon: Award, iconBg: 'bg-purple-100 text-purple-700' },
    { title: 'Materi', path: '/admin/materi', icon: BookOpen, iconBg: 'bg-teal-100 text-teal-700' },
    { title: 'Surat', path: '/admin/surat', icon: FileSignature, iconBg: 'bg-rose-100 text-rose-700' },
    { title: 'Rekap', path: '/admin/rekap', icon: FileBarChart, iconBg: 'bg-blue-100 text-blue-700' },
    { title: 'Audit', path: '/admin/audit', icon: History, iconBg: 'bg-slate-200 text-slate-700' },
    { title: 'Galeri', path: '/admin/galeri', icon: ImageIcon, iconBg: 'bg-pink-100 text-pink-700' },
  ];

  return (
    <div className="space-y-5 md:space-y-6">
      {/* ── MOBILE HERO HEADER & QUICK MENU (Wali Santri Style) ── */}
      <div className="md:hidden">
        <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 pt-notch pb-16">
          <div className="flex items-center justify-between mb-2">
            <p className="text-purple-200 text-xs font-semibold">{greeting} 👋</p>
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black tracking-wider uppercase text-emerald-300">
              Admin Panel
            </span>
          </div>

          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-black text-white leading-tight">
                Administrator<br />
                <span className="block truncate">{userData?.username || 'Admin TPQ'}</span>
              </h1>
              <p className="text-purple-300 text-xs mt-1 font-medium">
                {new Date().toLocaleDateString('id-ID', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
            </div>
            <div className="flex-shrink-0 rounded-2xl px-3 py-2 text-center min-w-[78px] bg-emerald-500/25 border border-emerald-400/40">
              <p className="text-[9px] text-white/70 font-bold uppercase tracking-wide">Hadir</p>
              <p className="text-sm font-black mt-0.5 text-emerald-200">{hadirCount}</p>
            </div>
          </div>
        </div>

        {/* Overlapping Summary Card */}
        <div className="-mt-11 mx-4 bg-white rounded-3xl p-4 shadow-lg border border-gray-100">
          <div className="grid grid-cols-3 divide-x divide-gray-100 text-center">
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Guru</p>
              <p className="text-xl font-black text-[#2E0B85] mt-0.5">{activeTeachers}</p>
              <p className="text-[10px] text-emerald-600 font-semibold">Aktif</p>
            </div>
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Santri</p>
              <p className="text-xl font-black text-[#2E0B85] mt-0.5">{activeStudents}</p>
              <p className="text-[10px] text-emerald-600 font-semibold">Aktif</p>
            </div>
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Kelas</p>
              <p className="text-xl font-black text-[#2E0B85] mt-0.5">{totalClasses}</p>
              <p className="text-[10px] text-slate-500 font-semibold">{soreClasses}S / {malamClasses}M</p>
            </div>
          </div>
        </div>

        {/* Mobile Menu Grid (Icon + Label, persis seperti Wali Santri) */}
        <div className="mx-4 mt-4">
          <p className="text-xs font-black text-gray-700 mb-2.5">Menu Manajemen</p>
          <div className="grid grid-cols-4 gap-2">
            {mobileAdminMenus.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => navigate(item.path)}
                className="bg-white rounded-2xl py-3 px-1.5 border border-gray-100 shadow-sm hover:border-[#5A29D6]/40 hover:shadow-md transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${item.iconBg}`}>
                  <item.icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-extrabold text-gray-800 truncate max-w-full">
                  {item.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── DESKTOP WELCOME GREETING & STAT CARDS (Unchanged) ── */}
      <div className="hidden md:block">
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Assalamu'alaikum, Admin 👋</h2>
        <p className="text-muted-foreground mt-1 font-medium">Selamat datang di Sistem Absensi Digital TPQ Nurul Karomah</p>
      </div>

      {/* Statistics Cards (Desktop) */}
      <div className="hidden md:grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Total Guru Card */}
        <Card className="shadow-soft border-border/50 bg-white rounded-3xl p-5 border-0">
          <div className="flex items-center gap-4">
            <div className="bg-gradient-to-br from-[#5A29D6] to-[#7C3AED] text-white p-4 rounded-2xl shadow-sm shrink-0">
              <Users className="w-7 h-7" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Guru</p>
              <h3 className="text-3xl font-black text-slate-800 mt-1">{totalTeachers}</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Aktif <span className="font-bold text-emerald-600">{activeTeachers}</span>
              </p>
            </div>
          </div>
        </Card>

        {/* Total Santri Card */}
        <Card className="shadow-soft border-border/50 bg-white rounded-3xl p-5 border-0">
          <div className="flex items-center gap-4">
            <div className="bg-gradient-to-br from-[#16A34A] to-[#10B981] text-white p-4 rounded-2xl shadow-sm shrink-0">
              <GraduationCap className="w-7 h-7" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Santri</p>
              <h3 className="text-3xl font-black text-slate-800 mt-1">{totalStudents}</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Aktif <span className="font-bold text-emerald-600">{activeStudents}</span>
              </p>
            </div>
          </div>
        </Card>

        {/* Total Kelas Card */}
        <Card className="shadow-soft border-border/50 bg-white rounded-3xl p-5 border-0">
          <div className="flex items-center gap-4">
            <div className="bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white p-4 rounded-2xl shadow-sm shrink-0">
              <BookOpen className="w-7 h-7" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Kelas</p>
              <h3 className="text-3xl font-black text-slate-800 mt-1">{totalClasses}</h3>
              <div className="text-xs text-muted-foreground mt-1 flex gap-3">
                <span>Sore: <span className="font-bold text-slate-700">{soreClasses}</span></span>
                <span>Malam: <span className="font-bold text-slate-700">{malamClasses}</span></span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Main Grid: Student & Teacher Presence */}
      <div className="px-4 md:px-0 space-y-6">
      <div className="grid gap-6 md:grid-cols-1 lg:grid-cols-7">
        {/* Kehadiran Santri Card */}
        <Card className="col-span-1 lg:col-span-4 shadow-soft bg-white rounded-3xl p-6 border-0">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
            <CardTitle className="text-lg font-bold text-[#2E0B85]">Kehadiran Santri Hari Ini</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pt-6 pb-0">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-8 lg:gap-12">
              
              {/* Donut Chart SVG */}
              <div className="relative w-44 h-44 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 120 120" className="w-full h-full transform -rotate-90">
                  {/* Background Circle */}
                  <circle cx="60" cy="60" r="45" fill="transparent" stroke="#f1f5f9" strokeWidth="14" />
                  
                  {/* Hadir segment */}
                  {hPct > 0 && (
                    <circle 
                      cx="60" 
                      cy="60" 
                      r="45" 
                      fill="transparent" 
                      stroke="#10B981" 
                      strokeWidth="14" 
                      strokeDasharray={`${hDash} ${circ}`}
                      strokeDashoffset={hOffset}
                    />
                  )}
                  
                  {/* Izin segment */}
                  {iPct > 0 && (
                    <circle 
                      cx="60" 
                      cy="60" 
                      r="45" 
                      fill="transparent" 
                      stroke="#FBBF24" 
                      strokeWidth="14" 
                      strokeDasharray={`${iDash} ${circ}`}
                      strokeDashoffset={iOffset}
                    />
                  )}
                  
                  {/* Sakit segment */}
                  {sPct > 0 && (
                    <circle 
                      cx="60" 
                      cy="60" 
                      r="45" 
                      fill="transparent" 
                      stroke="#EF4444" 
                      strokeWidth="14" 
                      strokeDasharray={`${sDash} ${circ}`}
                      strokeDashoffset={sOffset}
                    />
                  )}
                  
                  {/* Alfa segment */}
                  {aPct > 0 && (
                    <circle 
                      cx="60" 
                      cy="60" 
                      r="45" 
                      fill="transparent" 
                      stroke="#94A3B8" 
                      strokeWidth="14" 
                      strokeDasharray={`${aDash} ${circ}`}
                      strokeDashoffset={aOffset}
                    />
                  )}
                </svg>
                {/* Center text inside SVG */}
                <div className="absolute inset-0 flex flex-col items-center justify-center transform rotate-0">
                  <span className="text-3xl font-black text-slate-800 leading-none">{totalStudents}</span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total</span>
                </div>
              </div>
              
              {/* Legend List */}
              <div className="flex-1 space-y-3 w-full">
                
                {/* Hadir */}
                <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded bg-[#10B981] shrink-0" />
                    <span>Hadir</span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold">{hCount}</span>
                    <span className="text-xs text-muted-foreground ml-1.5">({hPct}%)</span>
                  </div>
                </div>

                {/* Izin */}
                <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded bg-[#FBBF24] shrink-0" />
                    <span>Izin</span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold">{iCount}</span>
                    <span className="text-xs text-muted-foreground ml-1.5">({iPct}%)</span>
                  </div>
                </div>

                {/* Sakit */}
                <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded bg-[#EF4444] shrink-0" />
                    <span>Sakit</span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold">{sCount}</span>
                    <span className="text-xs text-muted-foreground ml-1.5">({sPct}%)</span>
                  </div>
                </div>

                {/* Alfa */}
                <div className="flex items-center justify-between text-sm font-semibold text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-3.5 h-3.5 rounded bg-[#94A3B8] shrink-0" />
                    <span>Alfa</span>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold">{aCount}</span>
                    <span className="text-xs text-muted-foreground ml-1.5">({aPct}%)</span>
                  </div>
                </div>

              </div>

            </div>
          </CardContent>
        </Card>

        {/* Kehadiran Guru Card */}
        <Card className="col-span-1 lg:col-span-3 shadow-soft bg-white rounded-3xl p-6 border-0">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
            <CardTitle className="text-lg font-bold text-[#2E0B85]">Kehadiran Guru Hari Ini</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pt-4 pb-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                  <tr>
                    <th className="px-4 py-3 font-bold text-[#2E0B85]">Guru</th>
                    <th className="px-4 py-3 font-bold text-[#2E0B85]">Kelas</th>
                    <th className="px-4 py-3 font-bold text-[#2E0B85]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {teachersList.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground bg-white">
                        Belum ada data guru.
                      </td>
                    </tr>
                  ) : (
                    teachersList.map((teacher) => {
                      const att = teacherAttMap[teacher.id];
                      let statusText = 'Belum Hadir';
                      let dotColor = 'bg-slate-400';
                      let textColor = 'text-slate-600';
                      
                      if (att) {
                        if (att.status === 'I') {
                          statusText = 'Izin';
                          dotColor = 'bg-[#FBBF24]';
                          textColor = 'text-amber-700';
                        } else if (att.status === 'S') {
                          statusText = 'Sakit';
                          dotColor = 'bg-red-500';
                          textColor = 'text-red-700';
                        } else {
                          statusText = 'Hadir';
                          dotColor = 'bg-emerald-500';
                          textColor = 'text-emerald-700';
                        }
                      }
                      
                      return (
                        <tr key={teacher.id} className="hover:bg-muted/30 transition-colors bg-white">
                          <td className="px-4 py-3.5 font-bold text-gray-800">{teacher.name}</td>
                          <td className="px-4 py-3.5 text-gray-600 font-medium">
                            {getFriendlyClassName(teacher.className || '-')}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-flex items-center gap-1.5 font-bold text-xs ${textColor}`}>
                              <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                              {statusText}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Admin Info & Announcement Publisher */}
      <AdminInfoPanel />

      {/* Daily Statistics Line Chart */}
      <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
        <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
          <CardTitle className="text-lg font-bold text-[#2E0B85]">Statistik Kehadiran 7 Hari Terakhir</CardTitle>
          <p className="text-xs text-muted-foreground font-medium mt-0.5">Tren harian seluruh kelas</p>
        </CardHeader>
        <CardContent className="px-0 pt-5 pb-0">
          <DailyStatsChart />
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
