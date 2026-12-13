import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileText, Table as TableIcon, FileBarChart } from '@/components/VadivamIcons';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { db } from '@/lib/firebase';
import { collection, doc, getDoc, getDocs, query, where, onSnapshot } from 'firebase/firestore';
import { useAuthStore } from '@/store/authStore';

export default function RekapAbsensi() {
  const { userData } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'SANTRI' | 'GURU'>('SANTRI');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [classFilter, setClassFilter] = useState('Semua Kelas');
  const [classesList, setClassesList] = useState<string[]>([]);
  const [rekapList, setRekapList] = useState<any[]>([]);
  const [teacherRekap, setTeacherRekap] = useState<any[]>([]);
  const [teacherPeriod, setTeacherPeriod] = useState<'MONTH' | 'SIX_MONTHS' | 'YEAR' | 'OVERALL'>('MONTH');
  const [loading, setLoading] = useState(true);

  // 1. Check if user is a teacher, and get their class name
  useEffect(() => {
    if (userData?.role === 'teacher') {
      const fetchTeacherClass = async () => {
        try {
          const docRef = doc(db, 'teachers', userData.username);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const className = docSnap.data().className;
            setClassFilter(className);
          }
        } catch (err) {
          console.error('Error fetching teacher class:', err);
        }
      };
      fetchTeacherClass();
    }
  }, [userData]);

  // 2. Fetch all available classes for dropdown selection (only relevant for admin)
  useEffect(() => {
    if (userData?.role !== 'admin') return;

    const unsubscribe = onSnapshot(collection(db, 'classes'), (snap) => {
      const names: string[] = [];
      snap.forEach(docSnap => {
        names.push(docSnap.id);
      });
      names.sort();
      setClassesList(names);
    });
    return () => unsubscribe();
  }, [userData]);

  // 3. Query and compile monthly statistics in real-time for students
  useEffect(() => {
    if (activeTab !== 'SANTRI') return;
    setLoading(true);

    const startOfRange = `${month}-01`;
    const endOfRange = `${month}-31`;

    let studentsQ = collection(db, 'students') as any;
    if (classFilter !== 'Semua Kelas') {
      studentsQ = query(collection(db, 'students'), where('className', '==', classFilter));
    }

    // Query attendance by date range only (does not require composite index)
    const attendanceQ = query(
      collection(db, 'attendance'),
      where('date', '>=', startOfRange),
      where('date', '<=', endOfRange)
    );

    const compileData = async () => {
      try {
        const studentSnap = await getDocs(studentsQ);
        const attendanceSnap = await getDocs(attendanceQ);

        const studentsData: any[] = [];
        studentSnap.forEach((d: any) => {
          if (d.data().isActive) {
            studentsData.push({ id: d.id, ...d.data() });
          }
        });
        // Sort students alphabetically
        studentsData.sort((a, b) => a.name.localeCompare(b.name));

        const attendanceData: any[] = [];
        attendanceSnap.forEach((d: any) => {
          const r = d.data();
          // Filter by classId in memory
          if (classFilter === 'Semua Kelas' || r.classId === classFilter) {
            attendanceData.push(r);
          }
        });

        // Group attendance by student NIS
        const compiled = studentsData.map((student, index) => {
          const studentAtts = attendanceData.filter(att => att.studentId === student.id);
          const hadir = studentAtts.filter(att => att.status === 'H').length;
          const izin = studentAtts.filter(att => att.status === 'I').length;
          const sakit = studentAtts.filter(att => att.status === 'S').length;
          const alfa = studentAtts.filter(att => att.status === 'A').length;

          const total = hadir + izin + sakit + alfa;
          const persentase = total > 0 ? Math.round((hadir / total) * 100) : 100;

          return {
            no: index + 1,
            nis: student.id,
            nama: student.name,
            kelas: student.className,
            hadir,
            izin,
            sakit,
            alfa,
            persentase: `${persentase}%`
          };
        });

        setRekapList(compiled);
      } catch (err) {
        console.error('Error compiling rekap:', err);
      } finally {
        setLoading(false);
      }
    };

    compileData();
  }, [month, classFilter, activeTab]);

  // 4. Fetch and compile teacher attendance statistics
  useEffect(() => {
    if (activeTab !== 'GURU') return;
    setLoading(true);

    const compileTeacherData = async () => {
      try {
        const teacherSnap = await getDocs(collection(db, 'teachers'));
        const teachersData: any[] = [];
        teacherSnap.forEach((d) => {
          teachersData.push({ id: d.id, ...d.data() });
        });

        const attendanceSnap = await getDocs(collection(db, 'teacher_attendance'));
        const attRecords: any[] = [];
        attendanceSnap.forEach((d) => {
          attRecords.push(d.data());
        });

        // Fetch custom academic calendar
        const calendarSnap = await getDocs(collection(db, 'academic_calendar'));
        const customHolidays: Record<string, boolean> = {};
        calendarSnap.forEach(d => {
          const data = d.data();
          if (data.isHoliday) {
            customHolidays[data.date] = true;
          }
        });

        const selectedYear = month.split('-')[0];
        const selectedMonthStr = month;

        // Fetch national holidays for current year
        let apiHolidays: Record<string, boolean> = {};
        try {
          const res = await fetch(`https://api-harilibur.vercel.app/v1/get-harilibur-by-year?year=${selectedYear}`);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              data.forEach((item: any) => {
                if (item.holiday_date) {
                  apiHolidays[item.holiday_date] = true;
                }
              });
            }
          }
        } catch (apiErr) {
          console.error('Error fetching API holidays for rekap:', apiErr);
        }

        const isHolidayDate = (dateStr: string) => {
          return customHolidays[dateStr] === true || apiHolidays[dateStr] === true;
        };

        const getActiveDaysForClass = (className: string, startStr: string, endStr: string) => {
          if (!startStr || !endStr || startStr > endStr) return 0;
          const start = new Date(startStr);
          const end = new Date(endStr);
          let count = 0;

          const isMalam = className.includes('KELAS D') || className.includes('KELAS E');
          const activeDaysOfWeek = isMalam ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];

          for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const dayNum = String(d.getDate()).padStart(2, '0');
            const dateStr = `${y}-${m}-${dayNum}`;
            const dayOfWeek = d.getDay();

            if (activeDaysOfWeek.includes(dayOfWeek) && !isHolidayDate(dateStr)) {
              count++;
            }
          }
          return count;
        };

        const today = new Date();
        const todayStr = today.toISOString().split('T')[0];
        const currentYearStr = String(today.getFullYear());

        // Monthly Range
        const lastDayOfSelectedMonth = new Date(parseInt(selectedYear), parseInt(month.split('-')[1]), 0).getDate();
        const monthStart = `${month}-01`;
        let monthEnd = `${month}-${String(lastDayOfSelectedMonth).padStart(2, '0')}`;
        if (monthEnd > todayStr) monthEnd = todayStr;

        // 6 Months Range
        const d6 = new Date();
        d6.setMonth(d6.getMonth() - 6);
        const date6MonthsAgo = d6.toISOString().split('T')[0];

        // Yearly Range
        const yearStart = `${selectedYear}-01-01`;
        let yearEnd = `${selectedYear}-12-31`;
        if (selectedYear === currentYearStr && yearEnd > todayStr) {
          yearEnd = todayStr;
        }

        // Overall Range
        let earliestDateStr = '2026-01-01';
        if (attRecords.length > 0) {
          const dates = attRecords.map(r => r.date).filter(Boolean).sort();
          if (dates.length > 0) {
            earliestDateStr = dates[0];
          }
        }

        const compiled = teachersData.map((t, index) => {
          const tRecords = attRecords.filter(r => r.teacherId === t.id);

          // Monthly
          const mRecords = tRecords.filter(r => r.date && r.date.startsWith(selectedMonthStr));
          const mHadir = mRecords.filter(r => r.status === 'HADIR').length;
          const mTotal = getActiveDaysForClass(t.className || '', monthStart, monthEnd);
          const mPersen = mTotal > 0 ? Math.round((mHadir / mTotal) * 100) : 100;

          // 6 Months
          const sRecords = tRecords.filter(r => r.date && r.date >= date6MonthsAgo && r.date <= todayStr);
          const sHadir = sRecords.filter(r => r.status === 'HADIR').length;
          const sTotal = getActiveDaysForClass(t.className || '', date6MonthsAgo, todayStr);
          const sPersen = sTotal > 0 ? Math.round((sHadir / sTotal) * 100) : 100;

          // Yearly
          const yRecords = tRecords.filter(r => r.date && r.date.startsWith(selectedYear));
          const yHadir = yRecords.filter(r => r.status === 'HADIR').length;
          const yTotal = getActiveDaysForClass(t.className || '', yearStart, yearEnd);
          const yPersen = yTotal > 0 ? Math.round((yHadir / yTotal) * 100) : 100;

          // Overall
          const oHadir = tRecords.filter(r => r.status === 'HADIR').length;
          const oTotal = getActiveDaysForClass(t.className || '', earliestDateStr, todayStr);
          const oPersen = oTotal > 0 ? Math.round((oHadir / oTotal) * 100) : 100;

          return {
            no: index + 1,
            nip: t.id,
            name: t.name,
            className: t.className,
            monthly: `${mHadir} / ${mTotal} Hari`,
            mPersen,
            sixMonths: `${sHadir} / ${sTotal} Hari`,
            sPersen,
            yearly: `${yHadir} / ${yTotal} Hari`,
            yPersen,
            overall: `${oHadir} / ${oTotal} Hari`,
            oPersen
          };
        });

        setTeacherRekap(compiled);
      } catch (err) {
        console.error('Error compiling teacher rekap:', err);
      } finally {
        setLoading(false);
      }
    };

    compileTeacherData();
  }, [month, activeTab]);

  const handleExportPDF = () => {
    const doc = new jsPDF();
    
    if (activeTab === 'SANTRI') {
      doc.setFontSize(16);
      doc.text('REKAPITULASI ABSENSI SANTRI', 14, 15);
      doc.setFontSize(12);
      doc.text('TPQ NURUL KAROMAH', 14, 22);
      doc.setFontSize(10);
      doc.text(`Bulan: ${month} | Kelas: ${classFilter}`, 14, 29);

      const tableColumn = ["No", "NIS", "Nama Santri", "Kelas", "H", "I", "S", "A", "%"];
      const tableRows = rekapList.map(row => [
        row.no, row.nis, row.nama, row.kelas, row.hadir, row.izin, row.sakit, row.alfa, row.persentase
      ]);

      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: 35,
        styles: { fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [124, 58, 237] },
      });

      doc.save(`Rekap_Absensi_${classFilter}_${month}.pdf`);
    } else {
      doc.setFontSize(16);
      doc.text('REKAPITULASI KEHADIRAN GURU', 14, 15);
      doc.setFontSize(12);
      doc.text('TPQ NURUL KAROMAH', 14, 22);
      doc.setFontSize(10);
      
      const getPeriodLabel = () => {
        if (teacherPeriod === 'MONTH') return `Bulan Ini (${month})`;
        if (teacherPeriod === 'SIX_MONTHS') return '6 Bulan Terakhir';
        if (teacherPeriod === 'YEAR') return `Tahun Ini (${month.split('-')[0]})`;
        return 'Keseluruhan';
      };

      doc.text(`Periode: ${getPeriodLabel()}`, 14, 29);

      const tableColumn = ["No", "NIP", "Nama Guru", "Mengajar Kelas", "Kehadiran (Hadir / Total)", "Persentase"];
      const tableRows = teacherRekap.map(row => {
        const val = teacherPeriod === 'MONTH' ? row.monthly :
                    teacherPeriod === 'SIX_MONTHS' ? row.sixMonths :
                    teacherPeriod === 'YEAR' ? row.yearly : row.overall;
        const pct = teacherPeriod === 'MONTH' ? `${row.mPersen}%` :
                    teacherPeriod === 'SIX_MONTHS' ? `${row.sPersen}%` :
                    teacherPeriod === 'YEAR' ? `${row.yPersen}%` : `${row.oPersen}%`;
        return [row.no, row.nip, row.name, row.className, val, pct];
      });

      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: 35,
        styles: { fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [124, 58, 237] },
      });

      doc.save(`Rekap_Kehadiran_Guru_${teacherPeriod}_${month}.pdf`);
    }
  };

  const handleExportCSV = () => {
    if (activeTab === 'SANTRI') {
      const headers = ["No", "NIS", "Nama Santri", "Kelas", "Hadir", "Izin", "Sakit", "Alfa", "Persentase"];
      const rows = rekapList.map(row => [
        row.no, row.nis, row.nama, row.kelas, row.hadir, row.izin, row.sakit, row.alfa, row.persentase
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map(r => r.join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `Rekap_Absensi_${classFilter}_${month}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const headers = ["No", "NIP", "Nama Guru", "Mengajar Kelas", "Kehadiran (Hadir / Total)", "Persentase"];
      const rows = teacherRekap.map(row => {
        const val = teacherPeriod === 'MONTH' ? row.monthly :
                    teacherPeriod === 'SIX_MONTHS' ? row.sixMonths :
                    teacherPeriod === 'YEAR' ? row.yearly : row.overall;
        const pct = teacherPeriod === 'MONTH' ? `${row.mPersen}%` :
                    teacherPeriod === 'SIX_MONTHS' ? `${row.sPersen}%` :
                    teacherPeriod === 'YEAR' ? `${row.yPersen}%` : `${row.oPersen}%`;
        return [row.no, row.nip, row.name, row.className, val, pct];
      });

      const csvContent = [
        headers.join(','),
        ...rows.map(r => r.join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `Rekap_Kehadiran_Guru_${teacherPeriod}_${month}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const exportEnabled = activeTab === 'SANTRI' ? rekapList.length > 0 : teacherRekap.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            <FileBarChart className="w-8 h-8 text-[#5A29D6]" />
            Rekapitulasi Absensi
          </h2>
          <p className="text-muted-foreground mt-1 font-medium">Unduh laporan kehadiran bulanan dalam format PDF atau CSV.</p>
        </div>
      </div>

      {userData?.role === 'admin' && (
        <div className="flex bg-gray-100 p-1 rounded-2xl w-fit">
          <button
            onClick={() => setActiveTab('SANTRI')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'SANTRI' ? 'bg-[#5A29D6] text-white shadow-sm' : 'text-slate-600 hover:text-[#5A29D6]'
            }`}
          >
            Rekap Santri
          </button>
          <button
            onClick={() => setActiveTab('GURU')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'GURU' ? 'bg-[#5A29D6] text-white shadow-sm' : 'text-slate-600 hover:text-[#5A29D6]'
            }`}
          >
            Rekap Guru
          </button>
        </div>
      )}

      <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden">
        <div className="p-6 border-b border-gray-100 bg-white">
          <div className="flex flex-col md:flex-row gap-6 justify-between md:items-center">
            <div className="flex flex-wrap gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Pilih Bulan</label>
                <input 
                  type="month" 
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="flex h-10 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 font-medium"
                />
              </div>
              {activeTab === 'SANTRI' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Filter Kelas</label>
                  {userData?.role === 'teacher' ? (
                    <input 
                      type="text"
                      value={classFilter}
                      disabled
                      className="flex h-10 w-44 rounded-xl border border-gray-200 bg-slate-50 px-3 py-1.5 text-sm shadow-sm font-semibold text-slate-500"
                    />
                  ) : (
                    <select 
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      className="flex h-10 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 font-semibold text-slate-700"
                    >
                      <option value="Semua Kelas">Semua Kelas</option>
                      {classesList.map(clsName => (
                        <option key={clsName} value={clsName}>{clsName}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              {activeTab === 'GURU' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">Periode Rekap</label>
                  <select 
                    value={teacherPeriod}
                    onChange={(e) => setTeacherPeriod(e.target.value as any)}
                    className="flex h-10 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 font-semibold text-slate-700 cursor-pointer"
                  >
                    <option value="MONTH">Bulan Ini</option>
                    <option value="SIX_MONTHS">6 Bulan</option>
                    <option value="YEAR">Tahun Ini</option>
                    <option value="OVERALL">Keseluruhan</option>
                  </select>
                </div>
              )}
            </div>
            
            <div className="flex gap-3 mt-4 md:mt-0">
              <Button 
                onClick={handleExportCSV} 
                variant="outline" 
                disabled={loading || !exportEnabled}
                className="text-[#5A29D6] border-[#5A29D6]/20 hover:bg-[#5A29D6]/5 rounded-xl font-bold py-2.5 px-4 shadow-sm transition-all active:scale-[0.98] cursor-pointer border bg-white disabled:opacity-50"
              >
                <TableIcon className="w-4 h-4 mr-2" /> Export CSV
              </Button>
              <Button 
                onClick={handleExportPDF} 
                disabled={loading || !exportEnabled}
                className="bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold py-2.5 px-4 shadow-md transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 border-0"
              >
                <FileText className="w-4 h-4 mr-2" /> Export PDF
              </Button>
            </div>
          </div>
        </div>
        
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground font-medium">Memuat laporan rekapitulasi...</div>
          ) : activeTab === 'SANTRI' ? (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                <tr>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">No</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">NIS</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Santri</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Hadir</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Izin</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Sakit</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Alfa</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Persentase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rekapList.map((row) => (
                  <tr key={row.no} className="hover:bg-muted/30 transition-colors bg-white">
                    <td className="px-6 py-4 font-medium text-gray-500">{row.no}</td>
                    <td className="px-6 py-4 text-gray-500 font-mono text-xs font-semibold">{row.nis}</td>
                    <td className="px-6 py-4 font-bold text-gray-800">{row.nama}</td>
                    <td className="px-6 py-4 font-semibold text-gray-600">{row.kelas}</td>
                    <td className="px-6 py-4 text-center font-extrabold text-emerald-600 bg-emerald-50/10">{row.hadir}</td>
                    <td className="px-6 py-4 text-center font-extrabold text-blue-600 bg-blue-50/10">{row.izin}</td>
                    <td className="px-6 py-4 text-center font-extrabold text-amber-600 bg-amber-50/10">{row.sakit}</td>
                    <td className="px-6 py-4 text-center font-extrabold text-red-600 bg-red-50/10">{row.alfa}</td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                        parseInt(row.persentase) >= 80 
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                          : parseInt(row.persentase) >= 60 
                            ? 'bg-amber-100 text-amber-800 border-amber-200' 
                            : 'bg-red-100 text-red-800 border-red-200'
                      }`}>
                        {row.persentase}
                      </span>
                    </td>
                  </tr>
                ))}
                {rekapList.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground font-medium bg-white">
                      Tidak ada data santri ditemukan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                <tr>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">No</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">NIP</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Guru</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Mengajar Kelas</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">
                    {teacherPeriod === 'MONTH' ? 'Kehadiran Bulan Ini' :
                     teacherPeriod === 'SIX_MONTHS' ? 'Kehadiran 6 Bulan' :
                     teacherPeriod === 'YEAR' ? 'Kehadiran Tahun Ini' : 'Kehadiran Keseluruhan'}
                  </th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Persentase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {teacherRekap.map((row) => {
                  const val = teacherPeriod === 'MONTH' ? row.monthly :
                              teacherPeriod === 'SIX_MONTHS' ? row.sixMonths :
                              teacherPeriod === 'YEAR' ? row.yearly : row.overall;
                  const pct = teacherPeriod === 'MONTH' ? row.mPersen :
                              teacherPeriod === 'SIX_MONTHS' ? row.sPersen :
                              teacherPeriod === 'YEAR' ? row.yPersen : row.oPersen;
                  return (
                    <tr key={row.no} className="hover:bg-muted/30 transition-colors bg-white">
                      <td className="px-6 py-4 font-medium text-gray-500">{row.no}</td>
                      <td className="px-6 py-4 text-gray-500 font-mono text-xs font-semibold">{row.nip}</td>
                      <td className="px-6 py-4 font-bold text-gray-800">{row.name}</td>
                      <td className="px-6 py-4 font-semibold text-gray-600">{row.className}</td>
                      <td className="px-6 py-4 text-center font-semibold text-gray-700">{val}</td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          pct >= 80 
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                            : pct >= 60 
                              ? 'bg-amber-100 text-amber-800 border-amber-200' 
                              : 'bg-red-100 text-red-800 border-red-200'
                        }`}>
                          {pct}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {teacherRekap.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground font-medium bg-white">
                      Tidak ada data guru ditemukan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
