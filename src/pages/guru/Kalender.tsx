import { useState, useEffect, useMemo } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { 
  collection, 
  doc, 
  getDoc, 
  query, 
  where, 
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';
import { 
  CalendarDays, 
  ChevronLeft, 
  ChevronRight, 
  FileDown, 
  Download,
  Users, 
  HelpCircle,
  Search,
  BookOpen,
  X
} from '@/components/VadivamIcons';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { downloadBlobOrDataUrl, downloadJsPdf } from '@/lib/downloadFile';
import {
  type ExamDocument,
  type ExamPeriod,
  getExamPeriodStatus,
  getLocalTodayDateString,
} from '@/lib/examTypes';

interface AcademicCalendarRecord {
  date: string;
  isHoliday: boolean;
  eventName: string;
}

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAY_NAMES_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const STATUS_CONFIG = {
  H: { label: 'Hadir', bg: 'bg-emerald-500', text: 'text-emerald-700', border: 'border-emerald-200', softBg: 'bg-emerald-50' },
  I: { label: 'Izin', bg: 'bg-blue-500', text: 'text-blue-700', border: 'border-blue-200', softBg: 'bg-blue-50' },
  S: { label: 'Sakit', bg: 'bg-amber-500', text: 'text-amber-700', border: 'border-amber-200', softBg: 'bg-amber-50' },
  A: { label: 'Alfa', bg: 'bg-rose-500', text: 'text-rose-700', border: 'border-rose-200', softBg: 'bg-rose-50' },
};

export default function KalenderGuru() {
  const { userData } = useAuthStore();
  const { showAlert } = useAlertConfirm();
  const [teacherData, setTeacherData] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [attLoading, setAttLoading] = useState(false);
  const [selectedStudentForStatus, setSelectedStudentForStatus] = useState<any | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const handleUpdateStatus = async (student: any, newStatus: 'H' | 'I' | 'S' | 'A' | 'CLEAR') => {
    if (!teacherData?.className) return;
    setUpdatingStatus(true);
    const sessionId = `${teacherData.className}_${selectedDateStr}`;
    const docId = `${sessionId}_${student.id}`;
    
    try {
      if (newStatus === 'CLEAR') {
        await deleteDoc(doc(db, 'attendance', docId));
      } else {
        const nowObj = new Date();
        const timeString = `${String(nowObj.getHours()).padStart(2,'0')}:${String(nowObj.getMinutes()).padStart(2,'0')}`;
        
        await setDoc(doc(db, 'attendance', docId), {
          sessionId,
          studentId: student.id,
          studentName: student.name,
          classId: teacherData.className,
          date: selectedDateStr,
          time: timeString,
          status: newStatus,
          method: 'MANUAL',
          notes: '',
          createdAt: serverTimestamp()
        });
      }
      setSelectedStudentForStatus(null);
    } catch (err) {
      console.error('Error updating status from calendar:', err);
      await showAlert('Kesalahan', 'Gagal memperbarui status kehadiran.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Calendar Date State
  const now = new Date();
  const [currentYear, setCurrentYear] = useState(now.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(now.getMonth()); // 0-indexed
  const [selectedDateStr, setSelectedDateStr] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  
  // Student list search filter
  const [searchQuery, setSearchQuery] = useState('');

  // Academic Calendar & Active Exams State
  const [academicRecords, setAcademicRecords] = useState<Record<string, AcademicCalendarRecord>>({});
  const [nationalHolidays, setNationalHolidays] = useState<Record<string, string>>({});
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);
  const [scheduledExams, setScheduledExams] = useState<ExamDocument[]>([]);

  // 1a. Fetch National Holidays for Current Year
  useEffect(() => {
    const fetchNationalHolidays = async () => {
      try {
        const res = await fetch(
          `https://api-harilibur.vercel.app/v1/get-harilibur-by-year?year=${currentYear}`
        );
        if (res.ok) {
          const data = await res.json();
          const map: Record<string, string> = {};
          if (Array.isArray(data)) {
            data.forEach((item: any) => {
              if (item.holiday_date) {
                map[item.holiday_date] = item.holiday_name || 'Libur Nasional';
              }
            });
          }
          setNationalHolidays(map);
        }
      } catch {
        // Optional holiday API — ignore network errors
      }
    };
    fetchNationalHolidays();
  }, [currentYear]);

  // 1b. Listen to Academic Calendar (Firestore)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'academic_calendar'), (snapshot) => {
      const records: Record<string, AcademicCalendarRecord> = {};
      snapshot.forEach((docSnap) => {
        records[docSnap.id] = docSnap.data() as AcademicCalendarRecord;
      });
      setAcademicRecords(records);
    });
    return () => unsub();
  }, []);

  // 1c. Listen to Active Exam Periods (auto-sync into Guru Academic Calendar)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'exam_periods'), (snapshot) => {
      const list: ExamPeriod[] = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamPeriod, 'id'>) }))
        .filter((p) => p.isActive);
      list.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
      setExamPeriods(list);
    });
    return () => unsub();
  }, []);

  // 1d. Listen to Scheduled Exams for this Teacher / Class
  useEffect(() => {
    if (!userData?.username) return;
    const unsub = onSnapshot(collection(db, 'exams'), (snapshot) => {
      const list: ExamDocument[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExamDocument, 'id'>),
      }));
      setScheduledExams(list);
    });
    return () => unsub();
  }, [userData?.username]);

  // 1. Fetch Teacher Data (to know the className)
  useEffect(() => {
    if (!userData?.username) return;
    const fetchTeacher = async () => {
      try {
        const snap = await getDoc(doc(db, 'teachers', userData.username));
        if (snap.exists()) {
          setTeacherData(snap.data());
        }
      } catch (err) {
        console.error('Error fetching teacher info:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchTeacher();
  }, [userData]);

  // 2. Fetch Active Students in Class
  useEffect(() => {
    if (!teacherData?.className) return;

    const q = query(
      collection(db, 'students'),
      where('className', '==', teacherData.className),
      where('isActive', '==', true)
    );

    const unsub = onSnapshot(q, (snap) => {
      const list: any[] = [];
      snap.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      setStudents(list);
    }, (err) => {
      console.error('Error listening to students:', err);
    });

    return () => unsub();
  }, [teacherData]);

  // 3. Fetch Monthly Attendance Records for the Class
  useEffect(() => {
    if (!teacherData?.className) return;
    setAttLoading(true);

    const q = query(
      collection(db, 'attendance'),
      where('classId', '==', teacherData.className)
    );

    const unsub = onSnapshot(q, (snap) => {
      const list: any[] = [];
      snap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.date) {
          const [y, m] = data.date.split('-');
          if (parseInt(y) === currentYear && parseInt(m) === currentMonth + 1) {
            list.push(data);
          }
        }
      });
      setAttendance(list);
      setAttLoading(false);
    }, (err) => {
      console.error('Error listening to attendance:', err);
      setAttLoading(false);
    });

    return () => unsub();
  }, [teacherData, currentYear, currentMonth]);

  // 4. Calculate calendar days matrix
  const calendarCells = useMemo(() => {
    const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay(); // 0=Sun, 1=Mon, etc.
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    // Map: dateString -> Array of records
    const attendanceMap: Record<string, any[]> = {};
    attendance.forEach(record => {
      if (!attendanceMap[record.date]) {
        attendanceMap[record.date] = [];
      }
      attendanceMap[record.date].push(record);
    });

    const cells: { day: number; dateStr: string; records: any[]; isCurrentMonth: boolean }[] = [];

    // Prev Month Overlap
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i;
      cells.push({
        day,
        dateStr: '',
        records: [],
        isCurrentMonth: false
      });
    }

    // Current Month Days
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        day: d,
        dateStr,
        records: attendanceMap[dateStr] || [],
        isCurrentMonth: true
      });
    }

    // Next Month Overlap
    const totalSlots = cells.length;
    const remaining = (7 - (totalSlots % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      cells.push({
        day: d,
        dateStr: '',
        records: [],
        isCurrentMonth: false
      });
    }

    return cells;
  }, [currentYear, currentMonth, attendance]);

  // 5. Navigate Month
  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear(y => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear(y => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth(m => m + 1);
    }
  };

  // 6. Day Attendance Records lookup
  const selectedDateRecordMap = useMemo(() => {
    const map: Record<string, any> = {};
    attendance.forEach(record => {
      if (record.date === selectedDateStr) {
        map[record.studentId] = record;
      }
    });
    return map;
  }, [attendance, selectedDateStr]);

  // Daily stats for selected date
  const dailyStats = useMemo(() => {
    let H = 0, I = 0, S = 0, A = 0;
    let totalAbsen = 0;
    students.forEach(s => {
      const record = selectedDateRecordMap[s.id];
      if (record) {
        totalAbsen++;
        if (record.status === 'H') H++;
        else if (record.status === 'I') I++;
        else if (record.status === 'S') S++;
        else if (record.status === 'A') A++;
      }
    });
    const totalStudents = students.length;
    const belumAbsen = totalStudents - totalAbsen;
    return { H, I, S, A, belumAbsen, totalAbsen, totalStudents };
  }, [students, selectedDateRecordMap]);

  // Monthly stats summary for dashboard header cards
  const monthlyStats = useMemo(() => {
    let totalH = 0, totalI = 0, totalS = 0, totalA = 0;
    attendance.forEach(r => {
      if (r.status === 'H') totalH++;
      else if (r.status === 'I') totalI++;
      else if (r.status === 'S') totalS++;
      else if (r.status === 'A') totalA++;
    });
    const total = totalH + totalI + totalS + totalA;
    const percentage = total > 0 ? Math.round((totalH / total) * 100) : 100;
    return { totalH, totalI, totalS, totalA, percentage };
  }, [attendance]);

  const filteredStudents = useMemo(() => {
    return students.filter(s => 
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.id.includes(searchQuery)
    );
  }, [students, searchQuery]);

  const activePeriodIds = useMemo(() => new Set(examPeriods.map((p) => p.id)), [examPeriods]);

  const relevantExams = useMemo(() => {
    const myClass = (teacherData?.className || '').trim().toLowerCase();
    const myUsername = (userData?.username || '').trim();
    return scheduledExams.filter((ex) => {
      const matchesOwner =
        ex.teacherId === myUsername ||
        (myClass && (ex.metadata?.className || '').trim().toLowerCase() === myClass);
      const inActivePeriod = !ex.periodId || activePeriodIds.has(ex.periodId);
      return matchesOwner && inActivePeriod && Boolean(ex.metadata?.examDate);
    });
  }, [scheduledExams, teacherData?.className, userData?.username, activePeriodIds]);

  const getDateAcademicInfo = (dateStr: string) => {
    if (!dateStr) {
      return {
        isHoliday: false,
        eventName: '',
        activePeriods: [] as ExamPeriod[],
        examsOnDate: [] as ExamDocument[],
      };
    }
    const fsRec = academicRecords[dateStr];
    const natHol = nationalHolidays[dateStr];
    const [y, m, d] = dateStr.split('-').map(Number);
    const isSunday = y && m && d ? new Date(y, m - 1, d).getDay() === 0 : false;
    const isHoliday = fsRec ? fsRec.isHoliday : Boolean(natHol) || isSunday;
    const eventName = fsRec ? fsRec.eventName : natHol || '';
    const activePeriods = examPeriods.filter(
      (p) => p.isActive && p.startDate && p.endDate && dateStr >= p.startDate && dateStr <= p.endDate
    );
    const examsOnDate = relevantExams.filter((ex) => ex.metadata?.examDate === dateStr);
    return { isHoliday, eventName, activePeriods, examsOnDate };
  };

  const selectedDateAcademicInfo = useMemo(
    () => getDateAcademicInfo(selectedDateStr),
    [selectedDateStr, academicRecords, nationalHolidays, examPeriods, relevantExams]
  );

  const monthlyAcademicItems = useMemo(() => {
    const prefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
    const monthStart = `${prefix}-01`;
    const lastDay = new Date(currentYear, currentMonth + 1, 0).getDate();
    const monthEnd = `${prefix}-${String(lastDay).padStart(2, '0')}`;
    const todayStr = getLocalTodayDateString();

    type MonthlyItem = {
      id: string;
      sortDate: string;
      targetDate: string;
      title: string;
      subtitle: string;
      kind: 'holiday' | 'event' | 'exam_period' | 'exam_doc';
      badge: string;
    };

    const items: MonthlyItem[] = [];
    const seenDates = new Map<string, { title: string; isHoliday: boolean }>();

    Object.entries(nationalHolidays).forEach(([date, name]) => {
      if (date.startsWith(prefix)) {
        seenDates.set(date, { title: name, isHoliday: true });
      }
    });

    Object.entries(academicRecords).forEach(([date, rec]) => {
      if (date.startsWith(prefix)) {
        if (rec.isHoliday || rec.eventName) {
          seenDates.set(date, {
            title: rec.eventName || (rec.isHoliday ? 'Hari Libur TPQ' : 'Kegiatan TPQ'),
            isHoliday: rec.isHoliday,
          });
        } else {
          seenDates.delete(date);
        }
      }
    });

    seenDates.forEach((val, date) => {
      const dObj = new Date(date + 'T00:00:00');
      items.push({
        id: `cal_${date}`,
        sortDate: date,
        targetDate: date,
        title: val.title,
        subtitle: dObj.toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        kind: val.isHoliday ? 'holiday' : 'event',
        badge: val.isHoliday ? 'Libur' : 'Agenda TPQ',
      });
    });

    examPeriods.forEach((p) => {
      if (!p.isActive || !p.startDate || !p.endDate) return;
      if (p.endDate < monthStart || p.startDate > monthEnd) return;
      const status = getExamPeriodStatus(p, todayStr);
      const clampedTarget = p.startDate < monthStart ? monthStart : p.startDate;
      const startFmt = new Date(p.startDate + 'T00:00:00').toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
      });
      const endFmt = new Date(p.endDate + 'T00:00:00').toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      items.push({
        id: `period_${p.id}`,
        sortDate: clampedTarget,
        targetDate: clampedTarget,
        title: `${p.title} (Semester ${p.semester})`,
        subtitle: `${startFmt} – ${endFmt}${p.notes ? ` · ${p.notes}` : ''}`,
        kind: 'exam_period',
        badge:
          status === 'running'
            ? 'Ujian Berlangsung'
            : status === 'upcoming'
              ? 'Ujian Aktif'
              : 'Periode Ujian',
      });
    });

    relevantExams.forEach((ex) => {
      const d = ex.metadata?.examDate || '';
      if (!d.startsWith(prefix)) return;
      const dObj = new Date(d + 'T00:00:00');
      items.push({
        id: `exam_${ex.id}`,
        sortDate: d,
        targetDate: d,
        title: `Ujian ${ex.metadata.subject || ex.metadata.title}`,
        subtitle: `${dObj.toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })}${ex.metadata.duration ? ` · ${ex.metadata.duration}` : ''}`,
        kind: 'exam_doc',
        badge: 'Jadwal Soal',
      });
    });

    return items.sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  }, [currentYear, currentMonth, nationalHolidays, academicRecords, examPeriods, relevantExams]);

  // 7. Render Selected Date formatting
  const formattedSelectedDate = useMemo(() => {
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    if (!y || !m || !d) return '';
    const dateObj = new Date(y, m - 1, d);
    const dayName = DAY_NAMES_LONG[dateObj.getDay()];
    const monthName = MONTH_NAMES[dateObj.getMonth()];
    return `${dayName}, ${d} ${monthName} ${y}`;
  }, [selectedDateStr]);

  // ── EXPORT DAILY REPORTS ───────────────────────────────────────────
  const exportDailyCSV = () => {
    const headers = ["No", "NIS", "Nama Santri", "Status Kehadiran", "Waktu Scan", "Metode"];
    const rows = students.map((s, index) => {
      const r = selectedDateRecordMap[s.id];
      const statusLabel = r ? (STATUS_CONFIG[r.status as keyof typeof STATUS_CONFIG]?.label || r.status) : 'Belum Absen';
      return [
        index + 1,
        s.id,
        s.name,
        statusLabel,
        r?.time || '-',
        r?.method || '-'
      ];
    });

    const csvContent = "\ufeff" + [ // UTF-8 BOM
      `LAPORAN KEHADIRAN HARIAN - ${teacherData?.className || 'KELAS'} - ${selectedDateStr}`,
      headers.join(','),
      ...rows.map(r => r.map(val => `"${val}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    void downloadBlobOrDataUrl(
      blob,
      `Absensi_Harian_${teacherData?.className || 'Kelas'}_${selectedDateStr}.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const exportDailyPDF = () => {
    const doc = new jsPDF();
    
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(46, 11, 133); // Dark Purple (#2E0B85)
    doc.text('LAPORAN KEHADIRAN HARIAN SANTRI', 14, 15);
    
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(80, 80, 80);
    doc.text(`TPQ NURUL KAROMAH - ${teacherData?.className || 'KELAS'}`, 14, 21);
    doc.text(`Tanggal: ${formattedSelectedDate}`, 14, 26);
    doc.text(`Total Santri: ${students.length} | Hadir: ${dailyStats.H} | Izin: ${dailyStats.I} | Sakit: ${dailyStats.S} | Alfa: ${dailyStats.A}`, 14, 31);
    
    const tableColumn = ["No", "NIS", "Nama Santri", "Status", "Waktu", "Metode"];
    const tableRows = students.map((s, index) => {
      const r = selectedDateRecordMap[s.id];
      const statusLabel = r ? (STATUS_CONFIG[r.status as keyof typeof STATUS_CONFIG]?.label || r.status) : 'Belum Absen';
      return [
        index + 1,
        s.id,
        s.name,
        statusLabel,
        r?.time || '-',
        r?.method || '-'
      ];
    });

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 37,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [124, 58, 237] }, // Purple
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 25 },
        2: { cellWidth: 80 },
        3: { cellWidth: 30, fontStyle: 'bold' },
        4: { cellWidth: 25 },
        5: { cellWidth: 20 }
      }
    });

    void downloadJsPdf(doc, `Absensi_Harian_${teacherData?.className || 'Kelas'}_${selectedDateStr}.pdf`);
  };

  // ── EXPORT MONTHLY MATRIX REPORTS ──────────────────────────────────
  const exportMonthlyCSV = () => {
    // Generate dates of current month
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const dateHeaders: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      dateHeaders.push(String(d));
    }

    const headers = ["No", "NIS", "Nama Santri", ...dateHeaders, "Hadir", "Izin", "Sakit", "Alfa", "Persentase"];
    
    // Group records by studentId -> dateString -> status
    const studentRecordsMap: Record<string, Record<string, string>> = {};
    attendance.forEach(record => {
      if (!studentRecordsMap[record.studentId]) {
        studentRecordsMap[record.studentId] = {};
      }
      studentRecordsMap[record.studentId][record.date] = record.status;
    });

    const rows = students.map((s, index) => {
      let h = 0, i = 0, sCount = 0, a = 0;
      const daysStatuses: string[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const status = studentRecordsMap[s.id]?.[dateStr] || '';
        daysStatuses.push(status || '-');

        if (status === 'H') h++;
        else if (status === 'I') i++;
        else if (status === 'S') sCount++;
        else if (status === 'A') a++;
      }

      const total = h + i + sCount + a;
      const pct = total > 0 ? Math.round((h / total) * 100) : 100;

      return [
        index + 1,
        s.id,
        s.name,
        ...daysStatuses,
        h,
        i,
        sCount,
        a,
        `${pct}%`
      ];
    });

    const csvContent = "\ufeff" + [
      `LAPORAN BULANAN MATRIKS ABSENSI - ${teacherData?.className || 'KELAS'} - ${MONTH_NAMES[currentMonth]} ${currentYear}`,
      headers.join(','),
      ...rows.map(r => r.map(val => `"${val}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    void downloadBlobOrDataUrl(
      blob,
      `Absensi_Bulanan_${teacherData?.className || 'Kelas'}_${currentYear}_${String(currentMonth + 1).padStart(2, '0')}.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const exportMonthlyPDF = () => {
    // Generate landscape PDF to fit standard A4 size
    const doc = new jsPDF({ orientation: 'landscape' });
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(46, 11, 133); // Purple
    doc.text('LAPORAN REKAPITULASI ABSENSI BULANAN SANTRI', 14, 15);
    
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(80, 80, 80);
    doc.text(`TPQ NURUL KAROMAH  |  Kelas: ${teacherData?.className || '-'}  |  Bulan: ${MONTH_NAMES[currentMonth]} ${currentYear}`, 14, 21);

    const dateHeaders: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      dateHeaders.push(String(d));
    }

    const tableColumn = ["No", "NIS", "Nama Santri", ...dateHeaders, "H", "I", "S", "A", "%"];
    
    // Group records by studentId -> dateString -> status
    const studentRecordsMap: Record<string, Record<string, string>> = {};
    attendance.forEach(record => {
      if (!studentRecordsMap[record.studentId]) {
        studentRecordsMap[record.studentId] = {};
      }
      studentRecordsMap[record.studentId][record.date] = record.status;
    });

    const tableRows = students.map((s, index) => {
      let h = 0, i = 0, sCount = 0, a = 0;
      const daysStatuses: string[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const status = studentRecordsMap[s.id]?.[dateStr] || '';
        daysStatuses.push(status || '-');

        if (status === 'H') h++;
        else if (status === 'I') i++;
        else if (status === 'S') sCount++;
        else if (status === 'A') a++;
      }

      const total = h + i + sCount + a;
      const pct = total > 0 ? Math.round((h / total) * 100) : 100;

      return [
        index + 1,
        s.id,
        s.name,
        ...daysStatuses,
        h,
        i,
        sCount,
        a,
        `${pct}%`
      ];
    });

    // We style the columns with custom widths since it's a wide table
    const columnStylesObj: Record<number, any> = {
      0: { cellWidth: 8 },  // No
      1: { cellWidth: 18 }, // NIS
      2: { cellWidth: 45 }, // Nama
    };

    // Dates columns (columns 3 to 3 + daysInMonth - 1)
    const dateColWidth = daysInMonth === 31 ? 5.2 : daysInMonth === 30 ? 5.4 : 5.8;
    for (let c = 3; c < 3 + daysInMonth; c++) {
      columnStylesObj[c] = { cellWidth: dateColWidth, halign: 'center', fontSize: 6.5 };
    }

    // Summaries
    const summaryColWidth = 7;
    for (let c = 3 + daysInMonth; c < 3 + daysInMonth + 4; c++) {
      columnStylesObj[c] = { cellWidth: summaryColWidth, halign: 'center', fontStyle: 'bold' };
    }
    // Percentage
    columnStylesObj[3 + daysInMonth + 4] = { cellWidth: 10, halign: 'center', fontStyle: 'bold' };

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 26,
      styles: { fontSize: 7, cellPadding: 1, overflow: 'ellipsize' },
      headStyles: { fillColor: [124, 58, 237], halign: 'center', fontSize: 7, fontStyle: 'bold' },
      columnStyles: columnStylesObj,
      didParseCell: (data: any) => {
        // Highlight status cells color inside table
        if (data.section === 'body' && data.column.index >= 3 && data.column.index < 3 + daysInMonth) {
          const val = data.cell.text && data.cell.text[0];
          if (val === 'H') data.cell.styles.textColor = [16, 124, 65]; // Green
          else if (val === 'I') data.cell.styles.textColor = [0, 102, 204]; // Blue
          else if (val === 'S') data.cell.styles.textColor = [217, 119, 6]; // Amber
          else if (val === 'A') data.cell.styles.textColor = [220, 38, 38]; // Red
          else if (val === '-') data.cell.styles.textColor = [180, 180, 180];
        }
      }
    });

    const monthName = MONTH_NAMES[currentMonth].replace(/\s+/g, '_');
    void downloadJsPdf(doc, `Absensi_Bulanan_${teacherData?.className || 'Kelas'}_${currentYear}_${monthName}.pdf`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-purple-200 border-t-[#7C3AED] animate-spin" />
          <p className="text-sm text-gray-500 font-semibold">Memuat data kalender...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* ── HEADER SUMMARY BANNER ────────────────────────────────────────── */}
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] text-white rounded-3xl p-6 shadow-md border-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1">
            <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
              {teacherData?.className || 'KELAS'}
            </span>
            <h2 className="text-2xl lg:text-3xl font-black tracking-tight mt-2">Kalender Absensi &amp; Akademik</h2>
            <p className="text-purple-200 text-sm font-medium">
              Pantau absensi kelas, agenda akademik TPQ, hari libur, serta jadwal ujian aktif secara otomatis.
            </p>
          </div>
          
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-black/10 p-4 rounded-2xl backdrop-blur-sm border border-white/5">
            <div className="text-center p-2">
              <p className="text-[10px] text-purple-200 font-extrabold uppercase tracking-widest">Persentase</p>
              <p className="text-2xl font-black text-emerald-400 mt-1">{monthlyStats.percentage}%</p>
            </div>
            <div className="text-center p-2 border-l border-white/10">
              <p className="text-[10px] text-purple-200 font-extrabold uppercase tracking-widest">Total Hadir</p>
              <p className="text-2xl font-black text-white mt-1">{monthlyStats.totalH}</p>
            </div>
            <div className="text-center p-2 border-l border-white/10">
              <p className="text-[10px] text-purple-200 font-extrabold uppercase tracking-widest">Total Izin</p>
              <p className="text-2xl font-black text-blue-300 mt-1">{monthlyStats.totalI}</p>
            </div>
            <div className="text-center p-2 border-l border-white/10">
              <p className="text-[10px] text-purple-200 font-extrabold uppercase tracking-widest">Alfa Bulan Ini</p>
              <p className="text-2xl font-black text-rose-300 mt-1">{monthlyStats.totalA}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT GRID ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: THE CALENDAR CARD */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden">
            <CardHeader className="bg-white border-b border-gray-100 px-6 py-4 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-3">
                <CalendarDays className="w-6 h-6 text-[#5A29D6]" />
                <CardTitle className="text-lg font-black text-gray-800">
                  {MONTH_NAMES[currentMonth]} {currentYear}
                </CardTitle>
              </div>
              
              <div className="flex items-center gap-2">
                <Button 
                  onClick={handlePrevMonth} 
                  variant="outline" 
                  size="icon"
                  className="rounded-xl border-gray-200 hover:bg-gray-50 h-9 w-9"
                >
                  <ChevronLeft className="w-5 h-5 text-gray-600" />
                </Button>
                <Button 
                  onClick={handleNextMonth} 
                  variant="outline" 
                  size="icon"
                  className="rounded-xl border-gray-200 hover:bg-gray-50 h-9 w-9"
                >
                  <ChevronRight className="w-5 h-5 text-gray-600" />
                </Button>
              </div>
            </CardHeader>
            
            <CardContent className="p-6">
              
              {/* Monthly Action Exports */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <div className="flex items-center gap-2 text-slate-600">
                  <BookOpen className="w-4.5 h-4.5 text-purple-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Laporan Bulanan</span>
                </div>
                <div className="flex gap-2">
                  <Button 
                    onClick={exportMonthlyCSV} 
                    variant="outline" 
                    size="sm"
                    className="text-[#5A29D6] border-[#5A29D6]/20 hover:bg-[#5A29D6]/5 rounded-xl font-bold px-3 py-1.5 h-9"
                  >
                    <Download className="w-4 h-4 mr-1.5" /> CSV Bulanan
                  </Button>
                  <Button 
                    onClick={exportMonthlyPDF} 
                    size="sm"
                    className="bg-[#5A29D6] hover:bg-[#4c1fc7] text-white rounded-xl font-bold px-3 py-1.5 h-9 shadow-sm"
                  >
                    <FileDown className="w-4 h-4 mr-1.5" /> PDF Bulanan
                  </Button>
                </div>
              </div>

              {/* CALENDAR VIEW GRID */}
              <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-bold text-gray-500 uppercase tracking-wider">
                {DAY_NAMES.map(day => (
                  <div key={day} className="py-2">{day}</div>
                ))}
              </div>

              {attLoading ? (
                <div className="flex items-center justify-center h-72">
                  <div className="w-8 h-8 rounded-full border-2 border-purple-200 border-t-[#7C3AED] animate-spin" />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                    {calendarCells.map((cell, idx) => {
                      const isSelected = cell.dateStr === selectedDateStr;
                      const isToday = cell.dateStr === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                      
                      // Summarize records for this cell
                      const cellCounts = { H: 0, I: 0, S: 0, A: 0 };
                      cell.records.forEach(r => {
                        if (r.status === 'H') cellCounts.H++;
                        else if (r.status === 'I') cellCounts.I++;
                        else if (r.status === 'S') cellCounts.S++;
                        else if (r.status === 'A') cellCounts.A++;
                      });
                      const hasData = cell.records.length > 0;
                      const acad = cell.isCurrentMonth ? getDateAcademicInfo(cell.dateStr) : null;
                      const hasExam = Boolean(acad && (acad.activePeriods.length > 0 || acad.examsOnDate.length > 0));
                      const hasAcadEvent = Boolean(acad?.eventName);
                      const isHolidayCell = Boolean(acad?.isHoliday);

                      return (
                        <button
                          key={idx}
                          disabled={!cell.isCurrentMonth}
                          onClick={() => cell.dateStr && setSelectedDateStr(cell.dateStr)}
                          title={[
                            acad?.activePeriods.map((p) => `Ujian: ${p.title}`).join(', '),
                            acad?.eventName,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                          className={`
                            aspect-square p-1 sm:p-2 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center border-2 transition-all duration-200 group relative
                            ${!cell.isCurrentMonth 
                              ? 'bg-transparent border-transparent opacity-0 pointer-events-none' 
                              : hasExam
                                ? 'bg-amber-100 hover:bg-amber-200/80 border-amber-400 cursor-pointer shadow-sm active:scale-[0.98]'
                                : isHolidayCell && hasAcadEvent
                                  ? 'bg-rose-100 hover:bg-rose-200/70 border-rose-400 cursor-pointer shadow-sm active:scale-[0.98]'
                                  : isHolidayCell
                                    ? 'bg-rose-50/70 hover:bg-rose-100/60 border-rose-200 cursor-pointer shadow-sm active:scale-[0.98]'
                                    : hasAcadEvent
                                      ? 'bg-emerald-100 hover:bg-emerald-200/70 border-emerald-400 cursor-pointer shadow-sm active:scale-[0.98]'
                                      : 'bg-white hover:bg-slate-50 border-slate-100 hover:border-slate-200 cursor-pointer shadow-sm active:scale-[0.98]'
                            }
                            ${isSelected ? 'ring-2 ring-[#7C3AED] border-[#7C3AED] bg-purple-50/80 hover:bg-purple-50/80 shadow-md' : ''}
                            ${isToday ? 'border-purple-400 shadow-sm' : ''}
                          `}
                        >
                          {/* Top-right indicator for Active Exam or Academic Event */}
                          {cell.isCurrentMonth && (hasExam || hasAcadEvent) && (
                            <span
                              className={`absolute top-1 right-1 w-2 h-2 rounded-full ring-2 ring-white ${
                                hasExam ? 'bg-amber-600' : isHolidayCell ? 'bg-rose-600' : 'bg-emerald-600'
                              }`}
                            />
                          )}

                          {/* Day number & Today indicator */}
                          <span className={`
                            text-xs sm:text-sm font-black transition-colors leading-none
                            ${isToday
                              ? 'bg-purple-600 text-white w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-black'
                              : isSelected
                                ? 'text-purple-700'
                                : hasExam
                                  ? 'text-amber-800'
                                  : isHolidayCell
                                    ? 'text-rose-600'
                                    : 'text-gray-700'
                            }
                          `}>
                            {cell.day}
                          </span>

                          {/* Dots indicators (to prevent height stretching/squashing) */}
                          {hasData ? (
                            <div className="flex gap-0.5 sm:gap-1 justify-center mt-1 sm:mt-1.5">
                              {cellCounts.H > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title={`${cellCounts.H} Hadir`} />
                              )}
                              {(cellCounts.I > 0 || cellCounts.S > 0) && (
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-400" title={`${cellCounts.I + cellCounts.S} Izin/Sakit`} />
                              )}
                              {cellCounts.A > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" title={`${cellCounts.A} Alfa`} />
                              )}
                            </div>
                          ) : (
                            <div className="h-1.5 mt-1 sm:mt-1.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend underneath the grid */}
                  <div className="flex items-center justify-center gap-3 sm:gap-4 mt-6 pt-4 border-t border-slate-100 flex-wrap">
                    {[
                      { label: 'Hadir', bg: 'bg-emerald-500' },
                      { label: 'Izin / Sakit', bg: 'bg-blue-400' },
                      { label: 'Alfa', bg: 'bg-rose-500' },
                      { label: 'Libur', bg: 'bg-rose-300 border border-rose-500' },
                      { label: 'Agenda TPQ', bg: 'bg-indigo-500' },
                      { label: 'Ujian Aktif', bg: 'bg-amber-500' },
                    ].map(l => (
                      <div key={l.label} className="flex items-center gap-1.5">
                        <div className={`w-2.5 h-2.5 rounded-full ${l.bg}`} />
                        <span className="text-[10px] sm:text-xs text-gray-500 font-bold tracking-wide uppercase">{l.label}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* ACADEMIC CALENDAR & ACTIVE EXAMS LIST FOR THIS MONTH */}
          <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden">
            <CardHeader className="bg-white border-b border-gray-100 px-6 py-4">
              <CardTitle className="text-base font-black text-gray-800 flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-[#5A29D6]" />
                Agenda Akademik, Libur &amp; Ujian Aktif — {MONTH_NAMES[currentMonth]} {currentYear}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              {monthlyAcademicItems.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4 font-medium">
                  Belum ada agenda akademik, libur nasional, atau jadwal ujian aktif pada bulan ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {monthlyAcademicItems.map((item) => {
                    const styleMap = {
                      holiday: 'bg-rose-50/70 border-rose-100 hover:bg-rose-50',
                      event: 'bg-indigo-50/70 border-indigo-100 hover:bg-indigo-50',
                      exam_period: 'bg-amber-50/80 border-amber-200 hover:bg-amber-50',
                      exam_doc: 'bg-purple-50/70 border-purple-200 hover:bg-purple-50',
                    };
                    const badgeMap = {
                      holiday: 'bg-rose-100 text-rose-700',
                      event: 'bg-indigo-100 text-indigo-700',
                      exam_period: 'bg-amber-100 text-amber-800',
                      exam_doc: 'bg-purple-100 text-purple-700',
                    };
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedDateStr(item.targetDate)}
                        className={`w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${styleMap[item.kind]}`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-gray-900 truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-gray-500 mt-0.5">{item.subtitle}</p>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${badgeMap[item.kind]}`}
                        >
                          {item.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: DAILY ATTENDANCE DETAILS */}
        <div className="lg:col-span-1">
          <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden h-full flex flex-col">
            <CardHeader className="bg-gradient-to-r from-slate-50 to-white border-b border-gray-100 px-6 py-4">
              <p className="text-[10px] font-black tracking-widest text-[#5A29D6] uppercase mb-0.5">Detail Absensi Harian</p>
              <CardTitle className="text-sm lg:text-base font-extrabold text-gray-800 leading-tight">
                {formattedSelectedDate}
              </CardTitle>
            </CardHeader>

            <CardContent className="p-6 flex-1 flex flex-col space-y-4">
              {/* Academic & Active Exam Notices for Selected Date */}
              {(selectedDateAcademicInfo.activePeriods.length > 0 ||
                selectedDateAcademicInfo.examsOnDate.length > 0 ||
                selectedDateAcademicInfo.eventName ||
                selectedDateAcademicInfo.isHoliday) && (
                <div className="space-y-2">
                  {selectedDateAcademicInfo.activePeriods.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                          Ujian Aktif
                        </p>
                        <p className="text-xs font-extrabold text-amber-950 truncate">
                          {p.title} · Sem {p.semester}
                        </p>
                        {p.notes && (
                          <p className="text-[11px] text-amber-800/80 mt-0.5">{p.notes}</p>
                        )}
                      </div>
                    </div>
                  ))}
                  {selectedDateAcademicInfo.examsOnDate.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3 rounded-xl bg-purple-50 border border-purple-200"
                    >
                      <p className="text-[10px] font-black uppercase tracking-wider text-purple-700">
                        Jadwal Soal Ujian
                      </p>
                      <p className="text-xs font-extrabold text-purple-950 truncate">
                        {ex.metadata.subject || ex.metadata.title}
                        {ex.metadata.duration ? ` (${ex.metadata.duration})` : ''}
                      </p>
                    </div>
                  ))}
                  {(selectedDateAcademicInfo.eventName || selectedDateAcademicInfo.isHoliday) && (
                    <div
                      className={`p-3 rounded-xl border ${
                        selectedDateAcademicInfo.isHoliday
                          ? 'bg-rose-50 border-rose-200'
                          : 'bg-indigo-50 border-indigo-200'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-black uppercase tracking-wider ${
                          selectedDateAcademicInfo.isHoliday ? 'text-rose-600' : 'text-indigo-600'
                        }`}
                      >
                        {selectedDateAcademicInfo.isHoliday ? 'Hari Libur' : 'Agenda Akademik'}
                      </p>
                      <p className="text-xs font-extrabold text-gray-900">
                        {selectedDateAcademicInfo.eventName || 'Hari Libur / Ahad'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Daily Stats Summary */}
              <div className="grid grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                <div>
                  <span className="block text-xs font-extrabold text-emerald-600">{dailyStats.H}</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase">Hadir</span>
                </div>
                <div>
                  <span className="block text-xs font-extrabold text-blue-600">{dailyStats.I + dailyStats.S}</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase">Izin/Skt</span>
                </div>
                <div>
                  <span className="block text-xs font-extrabold text-rose-600">{dailyStats.A}</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase">Alfa</span>
                </div>
                <div>
                  <span className="block text-xs font-extrabold text-slate-500">{dailyStats.belumAbsen}</span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase">N/A</span>
                </div>
              </div>

              {/* Action Buttons for Daily Exports */}
              <div className="flex gap-2">
                <Button 
                  onClick={exportDailyCSV} 
                  variant="outline" 
                  size="sm"
                  className="flex-1 text-[#5A29D6] border-[#5A29D6]/20 hover:bg-[#5A29D6]/5 rounded-xl font-bold h-9"
                  disabled={students.length === 0}
                >
                  <Download className="w-3.5 h-3.5 mr-1" /> CSV Harian
                </Button>
                <Button 
                  onClick={exportDailyPDF} 
                  variant="outline" 
                  size="sm"
                  className="flex-1 text-red-600 border-red-200 hover:bg-red-50 rounded-xl font-bold h-9"
                  disabled={students.length === 0}
                >
                  <FileDown className="w-3.5 h-3.5 mr-1" /> PDF Harian
                </Button>
              </div>

              {/* Search filter for students */}
              <div className="relative">
                <Search className="absolute left-3.5 top-3 w-4 h-4 text-gray-400" />
                <Input
                  type="text"
                  placeholder="Cari nama atau NIS santri..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9.5 pr-4 py-2 text-xs rounded-xl border border-gray-200 focus-visible:ring-[#5A29D6]/30 font-medium"
                />
              </div>

              {/* Students attendance list for the date */}
              <div className="flex-1 overflow-y-auto max-h-[360px] pr-1 space-y-2">
                {filteredStudents.map(student => {
                  const record = selectedDateRecordMap[student.id];
                  const status = record?.status;

                  return (
                    <button 
                      key={student.id} 
                      onClick={() => setSelectedStudentForStatus(student)}
                      className={`
                        w-full text-left p-3 rounded-xl border transition-all duration-150 flex items-center justify-between gap-3 bg-white hover:shadow-md cursor-pointer hover:scale-[1.01] active:scale-[0.99]
                        ${status 
                          ? STATUS_CONFIG[status as keyof typeof STATUS_CONFIG]?.border + ' ' + STATUS_CONFIG[status as keyof typeof STATUS_CONFIG]?.softBg
                          : 'border-slate-100 bg-slate-50/50 hover:bg-slate-50'
                        }
                      `}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-xs text-gray-800 truncate">{student.name}</p>
                        <p className="text-[10px] text-gray-400 font-mono font-semibold mt-0.5">NIS: {student.id}</p>
                      </div>

                      <div className="flex flex-col items-end shrink-0 leading-none">
                        {status ? (
                          <>
                            <span className={`
                              text-[10px] font-black px-2.5 py-0.8 rounded-full border shadow-sm uppercase tracking-wide
                              ${status === 'H' ? 'bg-emerald-500 text-white border-emerald-600' : ''}
                              ${status === 'I' ? 'bg-blue-500 text-white border-blue-600' : ''}
                              ${status === 'S' ? 'bg-amber-500 text-white border-amber-600' : ''}
                              ${status === 'A' ? 'bg-rose-500 text-white border-rose-600' : ''}
                            `}>
                              {STATUS_CONFIG[status as keyof typeof STATUS_CONFIG]?.label}
                            </span>
                            <span className="text-[8px] text-slate-400 font-bold tracking-wider mt-1.5 uppercase">
                              {record.time || '00:00'} · {record.method === 'FACE_RECOGNITION' ? `AI Biometrik ${record.confidence ? `(${record.confidence}%)` : ''}` : record.method}
                            </span>
                          </>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-400 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full uppercase tracking-wider">
                            N/A
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}

                {filteredStudents.length === 0 && (
                  <div className="py-12 text-center flex flex-col items-center justify-center text-slate-400 space-y-2">
                    {students.length === 0 ? (
                      <>
                        <Users className="w-8 h-8 text-slate-300" />
                        <p className="text-xs font-semibold">Tidak ada santri di kelas ini.</p>
                      </>
                    ) : (
                      <>
                        <HelpCircle className="w-8 h-8 text-slate-300" />
                        <p className="text-xs font-semibold">Hasil pencarian tidak ditemukan.</p>
                      </>
                    )}
                  </div>
                )}
              </div>

            </CardContent>
          </Card>
        </div>

      </div>

      {/* ── STATUS UPDATE MODAL ────────────────────────────────────────── */}
      {selectedStudentForStatus && (
        <ModalPortal>
        <div className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-sm w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200 border border-purple-100">
            {/* Close button */}
            <button 
              onClick={() => setSelectedStudentForStatus(null)}
              className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>

            <h3 className="text-lg font-black text-[#2E0B85] text-center mb-1">Ubah Kehadiran</h3>
            <p className="text-xs text-slate-500 text-center font-semibold mb-4 truncate">{selectedStudentForStatus.name}</p>

            <div className="space-y-2.5">
              {[
                { status: 'H', label: 'Hadir', bg: 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600' },
                { status: 'I', label: 'Izin', bg: 'bg-blue-500 hover:bg-blue-600 text-white border-blue-600' },
                { status: 'S', label: 'Sakit', bg: 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600' },
                { status: 'A', label: 'Alfa', bg: 'bg-rose-500 hover:bg-rose-600 text-white border-rose-600' },
              ].map(opt => (
                <button
                  key={opt.status}
                  disabled={updatingStatus}
                  onClick={() => handleUpdateStatus(selectedStudentForStatus, opt.status as any)}
                  className={`w-full py-2.5 px-4 rounded-xl font-bold text-sm shadow-sm transition-all active:scale-[0.98] border border-transparent cursor-pointer ${opt.bg}`}
                >
                  {opt.label}
                </button>
              ))}

              <div className="border-t border-slate-100 my-2 pt-2.5">
                <button
                  disabled={updatingStatus}
                  onClick={() => handleUpdateStatus(selectedStudentForStatus, 'CLEAR')}
                  className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm border border-slate-200 transition-all active:scale-[0.98] cursor-pointer"
                >
                  Hapus Presensi (N/A)
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

    </div>
  );
}
