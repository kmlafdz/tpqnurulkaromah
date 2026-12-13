import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, GraduationCap, BookOpen } from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import DailyStatsChart from '@/components/DailyStatsChart';
import AdminInfoPanel from '@/components/AdminInfoPanel';

interface Teacher {
  id: string;
  name: string;
  className: string;
  isActive: boolean;
}

export default function AdminDashboard() {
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

    // 2. Fetch Students (real-time)
    const unsubscribeStudents = onSnapshot(collection(db, 'students'), (snap) => {
      let active = 0;
      snap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.isActive !== false) {
          active++;
        }
      });
      setTotalStudents(snap.size);
      setActiveStudents(active);
    });

    // 3. Fetch Classes (real-time)
    const unsubscribeClasses = onSnapshot(collection(db, 'classes'), (snap) => {
      setTotalClasses(snap.size);
      const sore = snap.docs.filter(docSnap => docSnap.data().session === 'SORE').length;
      const malam = snap.docs.filter(docSnap => docSnap.data().session === 'MALAM').length;
      setSoreClasses(sore);
      setMalamClasses(malam);
    });

    // 4. Fetch Student Attendance for Today (real-time)
    const todayAttendanceQ = query(
      collection(db, 'attendance'),
      where('date', '==', today)
    );
    const unsubscribeTodayAttendance = onSnapshot(todayAttendanceQ, (snap) => {
      let h = 0;
      let i = 0;
      let s = 0;
      snap.forEach(docSnap => {
        const status = docSnap.data().status;
        if (status === 'H') h++;
        else if (status === 'I') i++;
        else if (status === 'S') s++;
      });
      setHadirCount(h);
      setIzinCount(i);
      setSakitCount(s);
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

  // Compute percentages & donut segments
  const hCount = hadirCount;
  const iCount = izinCount;
  const sCount = sakitCount;
  const aCount = Math.max(0, totalStudents - (hCount + iCount + sCount));

  const totalSt = totalStudents || 1;
  const hPct = totalStudents > 0 ? Math.round((hCount / totalSt) * 100) : 0;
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

  return (
    <div className="space-y-6">
      {/* Welcome Greeting */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Assalamu'alaikum, Admin 👋</h2>
        <p className="text-muted-foreground mt-1 font-medium">Selamat datang di Sistem Absensi Digital TPQ Nurul Karomah</p>
      </div>

      {/* Statistics Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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
  );
}
