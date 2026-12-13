import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { 
  CalendarCheck, 
  History, 
  Clock, 
  MapPin, 
  ShieldCheck, 
  ShieldX, 
  AlertCircle
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc, 
  query, 
  where, 
  getDoc,
  orderBy,
  serverTimestamp 
} from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';

interface Student {
  id: string;
  name: string;
  className: string;
  isActive: boolean;
  photoUrl?: string;
}

interface AttendanceRecord {
  studentId: string;
  status: 'H' | 'I' | 'S' | 'A';
  time: string;
  method: 'QR' | 'MANUAL';
  studentName?: string;
  notes?: string;
}

interface ClassSession {
  id: string;
  classId: string;
  date: string;
  status: 'SEDANG BERLANGSUNG' | 'SELESAI';
  openedAt?: any;
  closedAt?: any;
  openedBy?: string;
  openedByName?: string;
  latitude?: number;
  longitude?: number;
  distance?: number;
  isVerifiedLocation?: boolean;
}

const STATUS_CONFIG = {
  H: { label: 'Hadir',  color: 'emerald', bg: 'bg-emerald-500', text: 'text-emerald-700', border: 'border-emerald-200', activeBg: 'bg-emerald-500 text-white shadow-md shadow-emerald-200' },
  I: { label: 'Izin',   color: 'blue',    bg: 'bg-blue-500',    text: 'text-blue-700',    border: 'border-blue-200',    activeBg: 'bg-blue-500 text-white shadow-md shadow-blue-200' },
  S: { label: 'Sakit',  color: 'amber',   bg: 'bg-amber-500',   text: 'text-amber-700',   border: 'border-amber-200',   activeBg: 'bg-amber-500 text-white shadow-md shadow-amber-200' },
  A: { label: 'Alfa',   color: 'rose',    bg: 'bg-rose-500',    text: 'text-rose-700',    border: 'border-rose-200',    activeBg: 'bg-rose-500 text-white shadow-md shadow-rose-200' },
};

const CLASSES_LIST = [
  { id: 'KELAS A', name: 'Kelas A (Sore)', session: 'SORE', time: '16:00 - 17:30 WIB' },
  { id: 'KELAS B', name: 'Kelas B (Sore)', session: 'SORE', time: '16:00 - 17:30 WIB' },
  { id: 'KELAS C', name: 'Kelas C (Sore)', session: 'SORE', time: '16:00 - 17:30 WIB' },
  { id: 'KELAS D', name: 'Kelas D (Malam)', session: 'MALAM', time: '18:00 - 20:00 WIB' },
  { id: 'KELAS E', name: 'Kelas E (Malam)', session: 'MALAM', time: '18:00 - 20:00 WIB' },
];

export default function AbsensiAdmin() {
  const { showAlert, showConfirm } = useAlertConfirm();
  const [activeTab, setActiveTab] = useState<'ABSENSI' | 'RIWAYAT'>('ABSENSI');
  
  // Date selection states
  const getTodayDateString = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [selectedClassId, setSelectedClassId] = useState<string>('KELAS A');

  // Attendance state
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [currentSession, setCurrentSession] = useState<ClassSession | null>(null);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [processingTutup, setProcessingTutup] = useState(false);

  // History Tab states
  const [sessionsHistory, setSessionsHistory] = useState<ClassSession[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyFilterClass, setHistoryFilterClass] = useState<string>('ALL');

  // 1. Listen for active selected class session on selected date
  useEffect(() => {
    if (!selectedClassId || !selectedDate) return;
    const sessionId = `${selectedClassId}_${selectedDate}`;
    
    const unsubSession = onSnapshot(doc(db, 'class_sessions', sessionId), (snap) => {
      if (snap.exists()) {
        setCurrentSession({ id: snap.id, ...snap.data() } as ClassSession);
      } else {
        setCurrentSession(null);
      }
    });

    return () => unsubSession();
  }, [selectedClassId, selectedDate]);

  // 2. Fetch students and listen for attendance records
  useEffect(() => {
    if (!selectedClassId || !selectedDate) return;
    setLoadingStudents(true);

    // Fetch students in class
    const qStudents = query(
      collection(db, 'students'), 
      where('className', '==', selectedClassId), 
      where('isActive', '==', true)
    );
    
    const unsubStudents = onSnapshot(qStudents, (snap) => {
      const list: Student[] = [];
      snap.forEach(d => {
        list.push({ id: d.id, ...d.data() } as Student);
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      setStudents(list);
      setLoadingStudents(false);
    }, (err) => {
      console.error("Error loading students:", err);
      setLoadingStudents(false);
    });

    // Listen for attendance records for today
    const sessionId = `${selectedClassId}_${selectedDate}`;
    const qAttendance = query(
      collection(db, 'attendance'),
      where('sessionId', '==', sessionId)
    );

    const unsubAttendance = onSnapshot(qAttendance, (snap) => {
      const records: AttendanceRecord[] = [];
      snap.forEach(d => {
        records.push(d.data() as AttendanceRecord);
      });
      setAttendanceRecords(records);
    });

    return () => {
      unsubStudents();
      unsubAttendance();
    };
  }, [selectedClassId, selectedDate]);

  // 3. Fetch History of sessions on tab switch
  useEffect(() => {
    if (activeTab !== 'RIWAYAT') return;
    setLoadingHistory(true);

    const q = query(
      collection(db, 'class_sessions'),
      orderBy('openedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const historyList: ClassSession[] = [];
      snap.forEach(d => {
        historyList.push({ id: d.id, ...d.data() } as ClassSession);
      });
      setSessionsHistory(historyList);
      setLoadingHistory(false);
    }, (err) => {
      console.error("Error loading history:", err);
      setLoadingHistory(false);
    });

    return () => unsubscribe();
  }, [activeTab]);

  // Handle marking manual attendance
  const handleMarkManual = async (studentId: string, studentName: string, status: 'H' | 'I' | 'S' | 'A') => {
    const sessionId = `${selectedClassId}_${selectedDate}`;
    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

    try {
      // 1. Ensure class session doc exists
      const sessionRef = doc(db, 'class_sessions', sessionId);
      const sessionSnap = await getDoc(sessionRef);
      if (!sessionSnap.exists()) {
        await setDoc(sessionRef, {
          classId: selectedClassId,
          date: selectedDate,
          openedAt: serverTimestamp(),
          openedBy: 'admin',
          openedByName: 'Administrator',
          status: 'SEDANG BERLANGSUNG'
        });
      }

      // 2. Set attendance record
      const docId = `${sessionId}_${studentId}`;
      await setDoc(doc(db, 'attendance', docId), {
        sessionId,
        studentId,
        studentName,
        classId: selectedClassId,
        date: selectedDate,
        time: timeString,
        status,
        method: 'MANUAL',
        notes: 'Diabsen oleh Administrator',
        createdAt: serverTimestamp()
      });
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menyimpan kehadiran.', 'error');
    }
  };

  // Bulk Alfa and close session
  const handleTutupSesiBulk = async () => {
    if (students.length === 0) return;
    const ok = await showConfirm(
      'Tutup Sesi & Bulk Alfa',
      'Semua santri yang belum diabsen akan otomatis dicatat sebagai ALFA. Tindakan ini tidak dapat dibatalkan.',
      { confirmText: 'Ya, Tutup & Alfa', isDestructive: true }
    );
    if (!ok) return;

    setProcessingTutup(true);
    const sessionId = `${selectedClassId}_${selectedDate}`;
    const absentStudents = students.filter(s => !attendanceRecords.some(r => r.studentId === s.id));
    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

    try {
      // Ensure session exists
      const sessionRef = doc(db, 'class_sessions', sessionId);
      const sessionSnap = await getDoc(sessionRef);
      if (!sessionSnap.exists()) {
        await setDoc(sessionRef, {
          classId: selectedClassId,
          date: selectedDate,
          openedAt: serverTimestamp(),
          openedBy: 'admin',
          openedByName: 'Administrator',
          status: 'SELESAI',
          closedAt: serverTimestamp()
        });
      } else {
        await updateDoc(sessionRef, {
          status: 'SELESAI',
          closedAt: serverTimestamp()
        });
      }

      // Mark remaining as ALFA
      await Promise.all(absentStudents.map(s => 
        setDoc(doc(db, 'attendance', `${sessionId}_${s.id}`), {
          sessionId,
          studentId: s.id,
          studentName: s.name,
          classId: selectedClassId,
          date: selectedDate,
          time: timeString,
          status: 'A',
          method: 'MANUAL',
          notes: 'Auto-Alfa oleh Admin saat tutup sesi',
          createdAt: serverTimestamp()
        })
      ));

      await showAlert('Sukses', `Sesi ditutup. ${absentStudents.length} santri yang belum diabsen dicatat Alfa.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menutup sesi kelas.', 'error');
    } finally {
      setProcessingTutup(false);
    }
  };

  // Re-open session if closed
  const handleBukaSesiKembali = async () => {
    const ok = await showConfirm(
      'Buka Kembali Sesi',
      'Apakah Anda yakin ingin membuka kembali sesi absensi kelas ini agar guru atau admin dapat mengubah absensi?',
      { confirmText: 'Ya, Buka Sesi', isDestructive: false }
    );
    if (!ok) return;

    const sessionId = `${selectedClassId}_${selectedDate}`;
    try {
      await updateDoc(doc(db, 'class_sessions', sessionId), {
        status: 'SEDANG BERLANGSUNG'
      });
      await showAlert('Sukses', 'Sesi absensi dibuka kembali.', 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal membuka kembali sesi.', 'error');
    }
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

  const getStats = () => {
    const total = students.length;
    const stats = { H: 0, I: 0, S: 0, A: 0 };
    attendanceRecords.forEach(r => {
      if (stats[r.status] !== undefined) stats[r.status]++;
    });
    const belum = total - (stats.H + stats.I + stats.S + stats.A);
    return { ...stats, total, belum };
  };

  const stats = getStats();

  const getInitial = (name: string) => name?.charAt(0)?.toUpperCase() || '?';

  // Filters history logs
  const filteredHistory = sessionsHistory.filter(s => {
    if (historyFilterClass === 'ALL') return true;
    return s.classId === historyFilterClass;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            <CalendarCheck className="w-8 h-8 text-[#5A29D6]" />
            Absensi Kelas & Sesi
          </h2>
          <p className="text-muted-foreground mt-1 font-medium">Lakukan absensi santri di seluruh kelas tanpa batasan dan tinjau riwayat kelas aktif.</p>
        </div>
        
        {/* Custom Tab Selection */}
        <div className="flex bg-slate-100 p-1.5 rounded-2xl w-fit self-start shrink-0">
          <button
            onClick={() => setActiveTab('ABSENSI')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeTab === 'ABSENSI' 
                ? 'bg-white text-[#2E0B85] shadow-sm' 
                : 'text-slate-500 hover:text-[#2E0B85]'
            }`}
          >
            <CalendarCheck className="w-4 h-4" />
            Absensi Kelas
          </button>
          <button
            onClick={() => setActiveTab('RIWAYAT')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeTab === 'RIWAYAT' 
                ? 'bg-white text-[#2E0B85] shadow-sm' 
                : 'text-slate-500 hover:text-[#2E0B85]'
            }`}
          >
            <History className="w-4 h-4" />
            Riwayat Buka Kelas
          </button>
        </div>
      </div>

      {activeTab === 'ABSENSI' ? (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          {/* Controls Panel (left 1 column) */}
          <div className="xl:col-span-1 space-y-6">
            <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
              <CardHeader className="p-0 pb-4 border-b border-gray-100">
                <CardTitle className="text-base font-bold text-[#2E0B85]">Pilih Parameter</CardTitle>
                <CardDescription>Tentukan tanggal dan kelas yang ingin diabsen.</CardDescription>
              </CardHeader>
              <CardContent className="p-0 pt-4 space-y-4">
                {/* Date Input */}
                <div className="space-y-1.5">
                  <Label htmlFor="date-select" className="text-xs font-bold text-slate-700">Tanggal Absensi</Label>
                  <Input 
                    id="date-select"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-xl border-gray-200"
                  />
                </div>

                {/* Class Selection Cards */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700 block">Daftar Kelas</Label>
                  <div className="space-y-2">
                    {CLASSES_LIST.map((cls) => {
                      const isSelected = selectedClassId === cls.id;
                      return (
                        <button
                          key={cls.id}
                          onClick={() => setSelectedClassId(cls.id)}
                          className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer group flex flex-col justify-between ${
                            isSelected 
                              ? 'border-[#5A29D6] bg-purple-50/40 shadow-sm' 
                              : 'border-slate-100 bg-slate-50 hover:bg-slate-100/70'
                          }`}
                        >
                          <span className={`text-xs font-black transition-colors ${isSelected ? 'text-[#2E0B85]' : 'text-slate-700'}`}>
                            {cls.name}
                          </span>
                          <div className="flex items-center gap-1.5 mt-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span className="text-[10px] text-slate-400 font-bold">{cls.time}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Students Panel (right 3 columns) */}
          <div className="xl:col-span-3 space-y-6">
            {/* Status Sesi Banner */}
            <div className={`p-4 rounded-3xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
              currentSession?.status === 'SEDANG BERLANGSUNG' 
                ? 'bg-emerald-50/70 border-emerald-100 text-emerald-800' 
                : currentSession?.status === 'SELESAI'
                ? 'bg-purple-50/70 border-purple-100 text-purple-800'
                : 'bg-orange-50/70 border-orange-100 text-orange-800'
            }`}>
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-black">
                    {currentSession?.status === 'SEDANG BERLANGSUNG' 
                      ? 'Sesi Absensi Aktif' 
                      : currentSession?.status === 'SELESAI'
                      ? 'Sesi Absensi Sudah Ditutup'
                      : 'Belum Ada Sesi Kelas Terbuka'}
                  </h4>
                  <p className="text-xs font-semibold opacity-90 mt-0.5">
                    {currentSession?.status === 'SEDANG BERLANGSUNG'
                      ? `Sesi dibuka oleh ${currentSession.openedByName} pada jam ${new Date(currentSession.openedAt?.seconds * 1000 || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB.`
                      : currentSession?.status === 'SELESAI'
                      ? `Sesi ditutup pada jam ${new Date(currentSession.closedAt?.seconds * 1000 || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB.`
                      : `Admin dapat langsung melakukan absensi santri di bawah. Sesi kelas otomatis akan diinisialisasi.`}
                  </p>
                </div>
              </div>

              {/* Action for session */}
              <div className="shrink-0">
                {currentSession?.status === 'SEDANG BERLANGSUNG' && (
                  <Button
                    onClick={handleTutupSesiBulk}
                    disabled={processingTutup}
                    className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs"
                  >
                    Tutup Sesi & Bulk Alfa
                  </Button>
                )}
                {currentSession?.status === 'SELESAI' && (
                  <Button
                    onClick={handleBukaSesiKembali}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs"
                  >
                    Buka Sesi Kembali
                  </Button>
                )}
              </div>
            </div>

            {/* Quick Stats Panel */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              {[
                { label: 'Total Santri', value: stats.total, border: 'border-slate-100 text-slate-800' },
                { label: 'Hadir (H)', value: stats.H, border: 'border-emerald-100 text-emerald-700 bg-emerald-50/30' },
                { label: 'Izin (I)', value: stats.I, border: 'border-blue-100 text-blue-700 bg-blue-50/30' },
                { label: 'Sakit (S)', value: stats.S, border: 'border-amber-100 text-amber-700 bg-amber-50/30' },
                { label: 'Alfa (A)', value: stats.A, border: 'border-rose-100 text-rose-700 bg-rose-50/30' },
              ].map((item, idx) => (
                <div key={idx} className={`border rounded-2xl p-4 flex flex-col justify-between ${item.border}`}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{item.label}</span>
                  <span className="text-2xl font-black mt-1">{item.value}</span>
                </div>
              ))}
            </div>

            {/* Students List Card */}
            <Card className="shadow-soft bg-white rounded-3xl border-0 overflow-hidden">
              <CardHeader className="px-6 py-5 border-b border-gray-50">
                <CardTitle className="text-base font-bold text-[#2E0B85]">Daftar Santri Kehadiran</CardTitle>
                <CardDescription>
                  Klik salah satu opsi kehadiran untuk menyimpan absensi santri hari ini.
                </CardDescription>
              </CardHeader>
              
              <CardContent className="p-0">
                {loadingStudents ? (
                  <div className="p-12 text-center text-muted-foreground font-semibold">Memuat daftar santri...</div>
                ) : students.length === 0 ? (
                  <div className="p-12 text-center text-muted-foreground font-semibold">Tidak ada data santri di kelas ini.</div>
                ) : (
                  <div className="divide-y divide-gray-50">
                    {students.map((student) => {
                      const record = attendanceRecords.find(r => r.studentId === student.id);
                      return (
                        <div 
                          key={student.id} 
                          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5 hover:bg-slate-50/50 transition-colors"
                        >
                          {/* Student identity */}
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-purple-50 flex items-center justify-center border border-purple-100">
                              {student.photoUrl ? (
                                <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-sm font-black text-[#5A29D6]">{getInitial(student.name)}</span>
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-black text-gray-800 leading-snug">{student.name}</p>
                              <p className="text-[10px] text-gray-400 font-bold tracking-wider mt-0.5 uppercase">NIS: {student.id}</p>
                            </div>
                          </div>

                          {/* Quick action buttons */}
                          <div className="flex items-center gap-1.5">
                            {(Object.keys(STATUS_CONFIG) as Array<'H' | 'I' | 'S' | 'A'>).map(statusKey => {
                              const config = STATUS_CONFIG[statusKey];
                              const isActive = record?.status === statusKey;
                              return (
                                <button
                                  key={statusKey}
                                  onClick={() => handleMarkManual(student.id, student.name, statusKey)}
                                  className={`px-3 py-1.5 text-xs font-black rounded-xl border transition-all cursor-pointer active:scale-95 ${
                                    isActive 
                                      ? config.activeBg 
                                      : 'border-slate-100 bg-slate-50 hover:bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {statusKey}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        /* Riwayat Buka Kelas Tab */
        <Card className="shadow-soft bg-white rounded-3xl border-0 overflow-hidden">
          <CardHeader className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold text-[#2E0B85]">Log Pembukaan Kelas</CardTitle>
              <CardDescription>Daftar riwayat sesi kelas yang telah dibuka oleh guru.</CardDescription>
            </div>

            {/* Filter by class */}
            <div className="flex items-center gap-2 self-start w-full sm:w-auto">
              <Label htmlFor="history-filter-select" className="text-xs font-bold text-slate-600 shrink-0">Filter Kelas:</Label>
              <select
                id="history-filter-select"
                value={historyFilterClass}
                onChange={(e) => setHistoryFilterClass(e.target.value)}
                className="h-10 px-3 bg-white border border-gray-200 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#5A29D6] cursor-pointer"
              >
                <option value="ALL">Semua Kelas</option>
                {CLASSES_LIST.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </CardHeader>
          
          <div className="overflow-x-auto">
            {loadingHistory ? (
              <div className="p-12 text-center text-muted-foreground font-semibold">Memuat log riwayat...</div>
            ) : filteredHistory.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground font-semibold">Tidak ada catatan riwayat buka kelas.</div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                  <tr>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Tanggal</th>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Dibuka Oleh</th>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Waktu Sesi</th>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Koordinat & GPS</th>
                    <th className="px-6 py-4 font-bold text-[#2E0B85]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredHistory.map((sess) => {
                    const openedTime = sess.openedAt ? new Date(sess.openedAt.seconds * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
                    const closedTime = sess.closedAt ? new Date(sess.closedAt.seconds * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
                    return (
                      <tr key={sess.id} className="hover:bg-muted/30 transition-colors bg-white font-medium">
                        <td className="px-6 py-4 text-gray-800 font-bold">{sess.date}</td>
                        <td className="px-6 py-4 font-bold text-[#5A29D6]">{getFriendlyClassName(sess.classId)}</td>
                        <td className="px-6 py-4 text-gray-700 font-semibold">{sess.openedByName || sess.openedBy || '-'}</td>
                        <td className="px-6 py-4 text-gray-600">
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {openedTime} WIB {sess.closedAt ? `s.d. ${closedTime} WIB` : '(Aktif)'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {sess.latitude ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1 text-[11px] text-gray-500">
                                <MapPin className="w-3.5 h-3.5 text-[#5A29D6]" />
                                <span>{sess.latitude.toFixed(6)}, {sess.longitude?.toFixed(6)}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                {sess.isVerifiedLocation ? (
                                  <span className="inline-flex items-center gap-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-200">
                                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                    Dalam Radius ({sess.distance?.toFixed(0)}m)
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 bg-rose-50 text-rose-700 text-[10px] font-bold px-1.5 py-0.5 rounded border border-rose-200">
                                    <ShieldX className="w-3 h-3 text-rose-600" />
                                    Di luar Radius ({sess.distance?.toFixed(0)}m)
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          {sess.status === 'SEDANG BERLANGSUNG' ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Sedang Berlangsung
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold bg-slate-50 text-slate-500 border border-slate-200">
                              Selesai
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
