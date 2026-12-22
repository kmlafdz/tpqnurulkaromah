import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  QrCode, ClipboardList, CheckCircle2, Lock, XCircle,
  Users, UserCheck, UserX, Clock, ChevronRight, ScanLine,
  TriangleAlert, X, ArrowLeft, MapPin, ShieldCheck, ShieldX, ScanFace
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { ensureAttendancePermissions } from '@/lib/nativePermissions';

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
}

type TabType = 'SCAN' | 'MANUAL';

const STATUS_CONFIG = {
  H: { label: 'Hadir',  color: 'emerald', bg: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50 border-emerald-200' },
  I: { label: 'Izin',   color: 'blue',    bg: 'bg-blue-500',    text: 'text-blue-700',    soft: 'bg-blue-50 border-blue-200' },
  S: { label: 'Sakit',  color: 'amber',   bg: 'bg-amber-500',   text: 'text-amber-700',   soft: 'bg-amber-50 border-amber-200' },
  A: { label: 'Alfa',   color: 'rose',    bg: 'bg-rose-500',    text: 'text-rose-700',    soft: 'bg-rose-50 border-rose-200' },
};

function getTodayDateString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const playBeepSound = (type: 'success' | 'warning' | 'error', settings?: any) => {
  try {
    let basePath = '';
    if (type === 'success') {
      basePath = settings?.successSoundUrl || '/sounds/success.wav';
    } else {
      basePath = settings?.errorSoundUrl || '/sounds/error.wav';
    }
    const audioPath = basePath.startsWith('http') ? basePath : `${basePath}?cb=${new Date().getTime()}`;
    const audio = new Audio(audioPath);
    audio.volume = 0.6;
    audio.play().catch(err => {
      console.warn('Audio play failed or was blocked by gesture policy:', err);
    });
  } catch (err) {
    console.warn('Failed to play scanner beep sound:', err);
  }
};

export default function AbsensiGuru() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const location = useLocation();

  const [teacherData, setTeacherData] = useState<any>(null);
  const [classStatus, setClassStatus] = useState<'BELUM_DIBUKA' | 'SEDANG BERLANGSUNG' | 'SELESAI'>('BELUM_DIBUKA');
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);

  const initialTab: TabType = location.state?.tab === 'MANUAL' ? 'MANUAL' : 'SCAN';
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  const [scanFeedback, setScanFeedback] = useState<{ text: string; type: 'success' | 'error' | 'warn' } | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingAlfa, setProcessingAlfa] = useState(false);

  // Class selection & sharing settings state
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [classSessionData, setClassSessionData] = useState<any>(null);
  const [systemSettings, setSystemSettings] = useState<any>(null);
  const systemSettingsRef = useRef<any>(null);
  useEffect(() => { systemSettingsRef.current = systemSettings; }, [systemSettings]);

  const [currentTime, setCurrentTime] = useState('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' WIB');
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Camera permission / scanner states
  const [camPermission, setCamPermission] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerRunningRef = useRef(false);

  // Refs to keep latest state accessible inside scanner callback
  const classStudentsRef = useRef<Student[]>([]);
  const attendanceRecordsRef = useRef<AttendanceRecord[]>([]);
  const teacherDataRef = useRef<any>(null);
  const classScanRef = useRef<'BELUM_DIBUKA' | 'SEDANG BERLANGSUNG' | 'SELESAI'>('BELUM_DIBUKA');
  const selectedClassIdRef = useRef<string>('');

  // Cooldown tracking refs for duplicate scans
  const lastScannedCodeRef = useRef<string | null>(null);
  const lastScannedTimeRef = useRef<number>(0);

  useEffect(() => { classStudentsRef.current = classStudents; }, [classStudents]);
  useEffect(() => { attendanceRecordsRef.current = attendanceRecords; }, [attendanceRecords]);
  useEffect(() => { teacherDataRef.current = teacherData; }, [teacherData]);
  useEffect(() => { classScanRef.current = classStatus; }, [classStatus]);
  useEffect(() => { selectedClassIdRef.current = selectedClassId; }, [selectedClassId]);

  // Listen to system settings (for scan sounds override, etc.)
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'settings', 'system'), (snap) => {
      if (snap.exists()) {
        setSystemSettings(snap.data());
      }
    });
    return () => unsubSettings();
  }, []);

  // ── 1. Fetch Teacher ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!userData?.username || userData.role !== 'teacher') return;
    let cancelled = false;
    const fetch = async () => {
      try {
        const snap = await getDoc(doc(db, 'teachers', userData.username));
        if (cancelled) return;
        if (snap.exists()) setTeacherData(snap.data());
        else { await showAlert('Kesalahan', 'Profil guru tidak ditemukan.', 'error'); navigate('/login'); }
      } catch (e) { console.error(e); }
      finally { if (!cancelled) setLoading(false); }
    };
    fetch();
    return () => { cancelled = true; };
  }, [userData, navigate]);

  // Set selectedClassId initially once teacherData is loaded
  useEffect(() => {
    if (teacherData?.className && !selectedClassId) {
      setSelectedClassId(teacherData.className);
    }
  }, [teacherData, selectedClassId]);

  // Listen to all active class sessions today
  useEffect(() => {
    const today = getTodayDateString();
    const q = query(
      collection(db, 'class_sessions'),
      where('date', '==', today),
      where('status', '==', 'SEDANG BERLANGSUNG')
    );
    const unsubActive = onSnapshot(q, (snap) => {
      const sessions: any[] = [];
      snap.forEach(d => sessions.push(d.data()));
      setActiveSessions(sessions);
    });
    return () => unsubActive();
  }, []);

  // ── 2. Realtime Listeners for Selected Class ──────────────────────────────
  useEffect(() => {
    if (!selectedClassId) return;
    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;

    const unsubSession = onSnapshot(doc(db, 'class_sessions', sessionId), (s) => {
      if (s.exists()) {
        const data = s.data();
        setClassSessionData(data);
        setClassStatus(data.status || 'BELUM_DIBUKA');
      } else {
        setClassSessionData(null);
        setClassStatus('BELUM_DIBUKA');
      }
    });

    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), where('className', '==', selectedClassId), where('isActive', '==', true)),
      (snap) => {
        const data: Student[] = [];
        snap.forEach(d => data.push({ id: d.id, ...d.data() } as Student));
        data.sort((a, b) => a.name.localeCompare(b.name));
        setClassStudents(data);
      }
    );

    const unsubAtt = onSnapshot(
      query(collection(db, 'attendance'), where('classId', '==', selectedClassId), where('date', '==', today)),
      (snap) => {
        const data: AttendanceRecord[] = [];
        snap.forEach(d => {
          const r = d.data();
          data.push({ studentId: r.studentId, status: r.status, time: r.time, method: r.method, studentName: r.studentName });
        });
        setAttendanceRecords(data);
      }
    );

    return () => { unsubSession(); unsubStudents(); unsubAtt(); };
  }, [selectedClassId]);

  // Auto-clear scan feedback
  useEffect(() => {
    if (!scanFeedback) return;
    const t = setTimeout(() => { setScanFeedback(null); }, 3500);
    return () => clearTimeout(t);
  }, [scanFeedback]);

  // ── QR Handler ────────────────────────────────────────────────────────────
  const handleQrScan = async (raw: string) => {
    const curTeacher = teacherDataRef.current;
    const activeClassId = selectedClassIdRef.current;
    if (!curTeacher || !activeClassId) return;

    const nis = raw.trim().toUpperCase();

    // Cooldown check (1.5 seconds) to prevent accidental rapid repeat scans
    const nowTime = Date.now();
    if (lastScannedCodeRef.current === nis && nowTime - lastScannedTimeRef.current < 1500) {
      return; // Ignore duplicate scan within the cooldown window
    }

    // Update cooldown trackers
    lastScannedCodeRef.current = nis;
    lastScannedTimeRef.current = nowTime;

    if (classScanRef.current === 'SELESAI') {
      setScanFeedback({ text: 'Kelas sudah ditutup hari ini.', type: 'warn' });
      playBeepSound('warning', systemSettingsRef.current);
      return;
    }

    const student = classStudentsRef.current.find(s => s.id === nis);
    if (!student) {
      setScanFeedback({ text: `NIS "${nis}" tidak terdaftar di kelas ini.`, type: 'error' });
      playBeepSound('error', systemSettingsRef.current);
      return;
    }

    const existing = attendanceRecordsRef.current.find(r => r.studentId === nis);
    if (existing) {
      setScanFeedback({ text: `${student.name} sudah dicatat: ${STATUS_CONFIG[existing.status].label}`, type: 'warn' });
      playBeepSound('warning', systemSettingsRef.current);
      return;
    }

    try {
      const today = getTodayDateString();
      const sessionId = `${activeClassId}_${today}`;
      const now = new Date();
      const timeString = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

      await setDoc(doc(db, 'attendance', `${sessionId}_${nis}`), {
        sessionId, studentId: nis, studentName: student.name,
        classId: activeClassId, date: today, time: timeString,
        status: 'H', method: 'QR', notes: '', createdAt: serverTimestamp()
      });
      void sendPushNotification({
        title: `Absensi ${today}: Hadir`,
        body: `Ananda ${student.name} tercatat Hadir pukul ${timeString} WIB.`,
        category: 'Absensi',
        targetUsername: nis,
      });

      setScanFeedback({ text: `✓ ${student.name} — Hadir`, type: 'success' });
      playBeepSound('success', systemSettingsRef.current);
    } catch (e) {
      console.error(e);
      setScanFeedback({ text: 'Gagal mencatat absensi. Coba lagi.', type: 'error' });
      playBeepSound('error', systemSettingsRef.current);
    }
  };

  // Helper to safely stop the scanner
  const stopScanner = async () => {
    if (scannerRef.current && scannerRunningRef.current) {
      try {
        scannerRunningRef.current = false;
        await scannerRef.current.stop();
      } catch (err) {
        console.warn('Error stopping scanner:', err);
      } finally {
        scannerRef.current = null;
      }
    } else {
      scannerRef.current = null;
    }
  };

  // ── Helper to request camera permission safely ──────────────────────────
  const requestCamera = async () => {
    setCamPermission('requesting');
    try {
      await ensureAttendancePermissions({ camera: true });
      const mediaDevices = navigator.mediaDevices || (navigator as any).webkitMediaDevices || (navigator as any).mozMediaDevices;
      if (!mediaDevices || !mediaDevices.getUserMedia) {
        // Try legacy getUserMedia if modern API is unavailable
        const legacyGetUserMedia = (navigator as any).getUserMedia || (navigator as any).webkitGetUserMedia || (navigator as any).mozGetUserMedia || (navigator as any).msGetUserMedia;
        if (legacyGetUserMedia) {
          await new Promise<void>((resolve, reject) => {
            legacyGetUserMedia.call(navigator, { video: true }, (stream: any) => {
              stream.getTracks().forEach((track: any) => track.stop());
              resolve();
            }, reject);
          });
          setCamPermission('granted');
          return;
        }
        throw new Error('CAMERA_UNSUPPORTED_OR_INSECURE_CONTEXT');
      }
      
      const stream = await mediaDevices.getUserMedia({ video: true });
      // Stop tracks immediately so the camera resource is released for the scanner
      stream.getTracks().forEach(track => track.stop());
      setCamPermission('granted');
    } catch (err: any) {
      console.error('Camera permission request failed:', err);
      if (err.message === 'CAMERA_UNSUPPORTED_OR_INSECURE_CONTEXT' || err.name === 'TypeError') {
        await showAlert(
          'Akses Kamera Gagal',
          'Akses kamera tidak didukung oleh browser Anda pada koneksi tidak aman.\n\nPastikan Anda menggunakan koneksi HTTPS atau localhost untuk menguji fitur pemindaian kamera.',
          'error'
        );
      } else {
        await showAlert(
          'Akses Kamera Ditolak',
          'Akses kamera diblokir. Harap izinkan akses kamera pada pengaturan browser Anda di sebelah kiri bilah alamat.',
          'warning'
        );
      }
      setCamPermission('denied');
    }
  };

  // ── Effect A: request camera permission when scan tab becomes active ─────
  useEffect(() => {
    if (activeTab !== 'SCAN' || classStatus !== 'SEDANG BERLANGSUNG') {
      stopScanner();
      setCamPermission('idle');
      return;
    }

    // Auto-request permission on mount/active tab
    requestCamera();

    return () => {
      stopScanner();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, classStatus]);

  // ── Effect B: start Html5Qrcode once permission is granted ───────────────
  useEffect(() => {
    if (camPermission !== 'granted') return;

    let cancelled = false;
    let localScanner: Html5Qrcode | null = null;

    const startScanner = async () => {
      // Small delay to let React render the #qr-video-element div
      await new Promise(r => setTimeout(r, 200));
      if (cancelled) return;

      try {
        const element = document.getElementById('qr-video-element');
        if (!element) return;

        const scanner = new Html5Qrcode('qr-video-element', { verbose: false });
        localScanner = scanner;
        scannerRef.current = scanner;

        const cameras = await Html5Qrcode.getCameras().catch((err) => {
          console.warn('getCameras error (expected if permission not granted yet):', err);
          return [];
        });
        if (cancelled) return;

        const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(window.navigator.userAgent);

        const selectedCamera = facingMode === 'user'
          ? (cameras.find(c => /front|facing|user/i.test(c.label)) || cameras[0])
          : (cameras.find(c => /back|rear|environment/i.test(c.label)) || cameras[0]);
        
        const fallbackConstraint = isMobileDevice ? { facingMode: facingMode } : { facingMode: 'user' };
        const cameraId = selectedCamera ? selectedCamera.id : fallbackConstraint;

        await scanner.start(
          cameraId as any,
          { fps: 12, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 },
          (text) => { handleQrScan(text); },
          () => { /* frame errors — ignore */ }
        );
        
        if (cancelled) {
          await scanner.stop();
          return;
        }
        scannerRunningRef.current = true;
      } catch (err) {
        if (!cancelled) {
          console.error('Scanner start error:', err);
          setCamPermission('denied');
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      if (localScanner) {
        const scannerToStop = localScanner;
        const stopIfRunning = async () => {
          if (scannerRunningRef.current) {
            try {
              scannerRunningRef.current = false;
              await scannerToStop.stop();
            } catch (err) {
              console.warn('Error stopping scanner in cleanup:', err);
            }
          } else {
            await new Promise(r => setTimeout(r, 500));
            try {
              await scannerToStop.stop();
            } catch (e) {}
          }
        };
        stopIfRunning();
      }
      scannerRef.current = null;
      scannerRunningRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camPermission, facingMode]);

  // Toggle "allow other teachers" field in database
  const handleToggleAllowOtherTeachers = async () => {
    if (!teacherData) return;
    const today = getTodayDateString();
    const sessionId = `${teacherData.className}_${today}`;
    const currentVal = classSessionData?.allowOtherTeachers || false;
    try {
      await updateDoc(doc(db, 'class_sessions', sessionId), {
        allowOtherTeachers: !currentVal
      });
    } catch (e) {
      console.error(e);
      await showAlert('Kesalahan', 'Gagal mengubah pengaturan izin.', 'error');
    }
  };

  // ── Manual Attendance ─────────────────────────────────────────────────────
  const handleMarkManual = async (studentId: string, name: string, status: 'H' | 'I' | 'S' | 'A') => {
    if (!teacherData || !selectedClassId) return;
    if (classStatus !== 'SEDANG BERLANGSUNG') {
      await showAlert('Peringatan', 'Sesi kelas tidak aktif.', 'warning');
      return;
    }
    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;
    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

    try {
      await setDoc(doc(db, 'attendance', `${sessionId}_${studentId}`), {
        sessionId, studentId, studentName: name,
        classId: selectedClassId, date: today, time: timeString,
        status, method: 'MANUAL', notes: '', createdAt: serverTimestamp()
      });
      const stLabel = status === 'H' ? 'Hadir' : status === 'I' ? 'Izin' : status === 'S' ? 'Sakit' : 'Alfa';
      void sendPushNotification({
        title: `Absensi ${today}: ${stLabel}`,
        body: `Ananda ${name} tercatat ${stLabel} pukul ${timeString} WIB.`,
        category: 'Absensi',
        targetUsername: studentId,
      });
    } catch (e) {
      console.error(e);
      await showAlert('Kesalahan', 'Gagal menyimpan kehadiran.', 'error');
    }
  };

  // ── Tutup Kelas ───────────────────────────────────────────────────────────
  const handleTutupKelas = async () => {
    if (!teacherData || !selectedClassId) return;
    const ok = await showConfirm(
      'Tutup Sesi Kelas',
      'Semua santri yang belum diabsen akan otomatis dicatat sebagai ALFA. Tindakan ini tidak dapat dibatalkan.',
      { confirmText: 'Ya, Tutup Sesi', isDestructive: true }
    );
    if (!ok) return;

    setProcessingAlfa(true);
    try {
      const today = getTodayDateString();
      const sessionId = `${selectedClassId}_${today}`;
      const absentStudents = classStudents.filter(s => !attendanceRecords.some(r => r.studentId === s.id));
      const now = new Date();
      const timeString = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

      await Promise.all(absentStudents.map(s =>
        setDoc(doc(db, 'attendance', `${sessionId}_${s.id}`), {
          sessionId, studentId: s.id, studentName: s.name,
          classId: selectedClassId, date: today, time: timeString,
          status: 'A', method: 'MANUAL', notes: 'Auto-Alfa saat tutup kelas', createdAt: serverTimestamp()
        })
      ));

      await updateDoc(doc(db, 'class_sessions', sessionId), { status: 'SELESAI', closedAt: serverTimestamp() });
      await showAlert('Sukses', `Sesi ditutup. ${absentStudents.length} santri dicatat Alfa.`, 'success');
      navigate('/guru');
    } catch (e) {
      console.error(e);
      await showAlert('Kesalahan', 'Gagal menutup kelas. Periksa koneksi.', 'error');
    } finally { setProcessingAlfa(false); }
  };

  // ── Helpers ───────────────────────────────────────────────────────────────
  const isActive = classStatus === 'SEDANG BERLANGSUNG';
  const isSelesai = classStatus === 'SELESAI';
  const hadirCount = attendanceRecords.filter(r => r.status === 'H').length;
  const totalCount = classStudents.length;
  const belumCount = Math.max(0, totalCount - attendanceRecords.length);

  const ownClass = teacherData?.className;
  const sharedClasses = activeSessions
    .filter(s => s.classId !== ownClass && s.allowOtherTeachers === true)
    .map(s => s.classId);
  const availableClassIds = ownClass ? [ownClass, ...sharedClasses] : [];

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-full border-4 border-[#5A29D6]/30 border-t-[#5A29D6] animate-spin" />
          <p className="text-slate-500 font-semibold text-sm">Memuat data absensi...</p>
        </div>
      </div>
    );
  }

  if (classStatus === 'BELUM_DIBUKA') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 text-center px-4">
        <div className="w-24 h-24 rounded-full bg-orange-50 flex items-center justify-center">
          <TriangleAlert className="w-12 h-12 text-orange-500" />
        </div>
        <div>
          <h3 className="text-2xl font-black text-slate-800">Sesi Kelas Belum Dibuka</h3>
          <p className="text-slate-500 mt-2 max-w-sm font-medium">
            Silakan buka sesi kelas terlebih dahulu melalui Dashboard sebelum melakukan absensi.
          </p>
        </div>
        <button
          onClick={() => navigate('/guru')}
          className="flex items-center gap-2 bg-[#5A29D6] text-white font-bold px-6 py-3 rounded-2xl hover:bg-[#4C1D95] transition-colors shadow-md shadow-purple-200 cursor-pointer"
        >
          Kembali ke Dashboard <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/guru')}
            className="p-2 bg-white hover:bg-slate-50 text-slate-600 rounded-xl border border-gray-200 shadow-sm cursor-pointer transition-colors shrink-0"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="w-5 h-5 text-[#5A29D6]" />
          </button>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Absensi Kelas</h2>
            {availableClassIds.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-xs font-bold text-slate-500">Pilih Kelas:</span>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold text-[#2E0B85] focus:outline-none focus:ring-2 focus:ring-[#5A29D6] shadow-sm cursor-pointer"
                >
                  {availableClassIds.map((cid) => (
                    <option key={cid} value={cid}>
                      {cid} {cid === teacherData?.className ? '(Kelas Saya)' : '(Kelas Lain)'}
                    </option>
                  ))}
                </select>
                <span className="text-slate-300 hidden sm:inline">|</span>
                <span className="text-slate-500 text-xs font-semibold">
                  {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} &bull; {currentTime}
                </span>
              </div>
            ) : (
              <p className="text-muted-foreground mt-0.5 font-medium text-xs sm:text-sm">
                {selectedClassId} &mdash; {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} &bull; {currentTime}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Toggle Allow Other Teachers */}
          {selectedClassId === teacherData?.className && (classStatus === 'SEDANG BERLANGSUNG' || classStatus === 'SELESAI') && (
            <button
              onClick={handleToggleAllowOtherTeachers}
              className={`flex items-center gap-2 font-bold px-4 py-2 rounded-2xl transition-all cursor-pointer border shadow-sm text-xs ${
                classSessionData?.allowOtherTeachers
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4" />
              {classSessionData?.allowOtherTeachers
                ? '✓ Mengizinkan Guru Lain Absen'
                : 'Izinkan Guru Lain Absen'}
            </button>
          )}

          {isActive && selectedClassId === teacherData?.className && (
            <button
              onClick={handleTutupKelas}
              disabled={processingAlfa}
              className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold px-5 py-2.5 rounded-2xl transition-colors shadow-md shadow-red-200 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-xs"
            >
              <Lock className="w-4 h-4" />
              {processingAlfa ? 'Memproses...' : 'Tutup Kelas & Proses Alfa'}
            </button>
          )}
        </div>
      </div>

      {/* ── Selesai Banner ── */}
      {isSelesai && (
        <div className="flex items-center gap-4 bg-purple-50 border border-purple-200 rounded-2xl px-5 py-4">
          <div className="p-2 bg-purple-100 rounded-xl">
            <Lock className="w-5 h-5 text-purple-600" />
          </div>
          <div>
            <p className="font-black text-purple-800 text-sm">Sesi Kelas Terkunci</p>
            <p className="text-purple-700 text-xs font-medium mt-0.5">Data kehadiran hari ini telah tersimpan permanen dan tidak dapat diedit.</p>
          </div>
        </div>
      )}

      {/* ── Location Info Card ── */}
      {classSessionData && (classSessionData.openedByName || classSessionData.latitude != null) && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className={`p-2.5 rounded-xl shrink-0 ${classSessionData.isVerifiedLocation ? 'bg-emerald-50' : 'bg-amber-50'}`}>
              <MapPin className={`w-5 h-5 ${classSessionData.isVerifiedLocation ? 'text-emerald-600' : 'text-amber-600'}`} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#2E0B85] truncate">
                Dibuka oleh {classSessionData.openedByName || 'Guru'}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                {classSessionData.isVerifiedLocation ? (
                  <span className="flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Lokasi Terverifikasi
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs font-bold text-amber-700">
                    <ShieldX className="w-3.5 h-3.5" />
                    Lokasi Tidak Terverifikasi
                  </span>
                )}
                {classSessionData.distance != null && (
                  <span className="text-xs font-semibold text-slate-500">
                    Jarak: {Math.round(classSessionData.distance)}m
                  </span>
                )}
              </div>
            </div>
          </div>
          {classSessionData.latitude != null && classSessionData.longitude != null && (
            <div className="text-xs font-mono text-slate-400 shrink-0">
              {Number(classSessionData.latitude).toFixed(6)}, {Number(classSessionData.longitude).toFixed(6)}
            </div>
          )}
        </div>
      )}

      {/* ── Stats Row ── */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { icon: Users,     label: 'Total Santri', value: totalCount,  color: 'text-slate-700', bg: 'bg-slate-50' },
          { icon: UserCheck, label: 'Hadir',        value: hadirCount,  color: 'text-emerald-700', bg: 'bg-emerald-50' },
          { icon: UserX,     label: 'Belum Absen',  value: belumCount,  color: 'text-rose-700', bg: 'bg-rose-50' },
        ].map(({ icon: Icon, label, value, color, bg }) => (
          <div key={label} className={`${bg} rounded-2xl p-4 flex flex-col gap-1`}>
            <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${color}`}>
              <Icon className="w-3.5 h-3.5" />
              {label}
            </div>
            <span className={`text-3xl font-black ${color}`}>{value}</span>
          </div>
        ))}
      </div>

      {/* ── Tab Switch & Smart Face Recognition Switch ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex bg-slate-100 p-1 rounded-2xl w-fit">
          {(['SCAN', 'MANUAL'] as TabType[]).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-2 px-5 py-2 rounded-xl font-bold text-sm transition-all cursor-pointer ${
                activeTab === tab
                  ? 'bg-white shadow-sm text-[#2E0B85]'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab === 'SCAN' ? <ScanLine className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}
              {tab === 'SCAN' ? 'Scan QR' : 'Manual'}
            </button>
          ))}
        </div>

        <button
          onClick={() => navigate('/guru/absensi/scan')}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] hover:from-[#4C1D95] hover:to-[#6D28D9] text-white rounded-2xl font-bold text-xs shadow-md shadow-purple-200 transition-all cursor-pointer group"
        >
          <ScanFace className="w-4 h-4 group-hover:scale-110 transition-transform" />
          <span>Buka Scan Wajah (Multi-Face AI)</span>
          <ChevronRight className="w-3.5 h-3.5 opacity-70" />
        </button>
      </div>

      {/* ── Main Content ── */}
      <div className="grid lg:grid-cols-3 gap-6">

        {/* Left column */}
        <div className="lg:col-span-2 space-y-4">

          {/* Scan Panel (always mounted, hidden when not scanning) */}
          <div className={`space-y-4 ${activeTab === 'SCAN' ? '' : 'hidden'}`}>
            {/* Scan Feedback */}
            {scanFeedback && (
              <div className={`relative flex items-center gap-3 p-4 rounded-2xl font-bold border animate-in fade-in slide-in-from-top-2 duration-200 ${
                scanFeedback.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' :
                scanFeedback.type === 'warn'    ? 'bg-amber-50 border-amber-300 text-amber-800' :
                                                 'bg-red-50 border-red-300 text-red-800'
              }`}>
                {scanFeedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> :
                 scanFeedback.type === 'warn'    ? <TriangleAlert className="w-5 h-5 shrink-0" /> :
                                                  <XCircle className="w-5 h-5 shrink-0" />}
                <span className="text-sm flex-1">{scanFeedback.text}</span>
                <button onClick={() => setScanFeedback(null)} className="cursor-pointer opacity-60 hover:opacity-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isActive ? (
              <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                {/* Header with permission state */}
                <div className="px-6 pt-5 pb-4 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {camPermission === 'granted' ? (
                      <div className="relative shrink-0">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-30 animate-ping" />
                        <span className="relative inline-flex w-3 h-3 rounded-full bg-emerald-500" />
                      </div>
                    ) : (
                      <div className="w-3 h-3 rounded-full bg-amber-400 shrink-0 animate-pulse" />
                    )}
                    <div>
                      <p className="font-extrabold text-[#2E0B85] text-sm">
                        {camPermission === 'requesting' && 'Meminta Akses Kamera...'}
                        {camPermission === 'granted'    && 'Kamera Pemindai Aktif'}
                        {camPermission === 'denied'     && 'Akses Kamera Ditolak / Diblokir'}
                        {camPermission === 'idle'       && 'Kamera Siap Diaktifkan'}
                      </p>
                      <p className="text-xs text-muted-foreground font-medium">
                        {camPermission === 'granted'
                          ? 'Arahkan QR Code ID Card santri ke kamera'
                          : camPermission === 'denied'
                          ? 'Izinkan kamera di pengaturan browser, atau klik Coba Minta Izin'
                          : 'Silakan klik Izinkan Kamera atau berikan izin pada browser'}
                      </p>
                    </div>
                  </div>
                  {camPermission !== 'granted' ? (
                    <button
                      onClick={requestCamera}
                      disabled={camPermission === 'requesting'}
                      className="flex items-center gap-1.5 bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      {camPermission === 'requesting' ? 'Meminta...' : 'Izinkan Kamera'}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setFacingMode(prev => prev === 'environment' ? 'user' : 'environment')}
                        className="flex items-center gap-1.5 bg-[#5A29D6]/10 hover:bg-[#5A29D6]/20 text-[#5A29D6] text-xs font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                      >
                        <ScanLine className="w-3.5 h-3.5" />
                        {facingMode === 'environment' ? 'Kamera Depan' : 'Kamera Belakang'}
                      </button>
                      <QrCode className="w-6 h-6 text-[#5A29D6] hidden sm:block" />
                    </div>
                  )}
                </div>

                {/* Camera viewport / status */}
                <div className="bg-gray-950 flex justify-center items-center relative animate-in fade-in" style={{ minHeight: 300 }}>
                  {(camPermission === 'requesting' || camPermission === 'idle') && (
                    <div className="flex flex-col items-center gap-4 py-14">
                      {camPermission === 'requesting' ? (
                        <div className="w-12 h-12 rounded-full border-4 border-[#5A29D6]/30 border-t-[#5A29D6] animate-spin" />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-slate-900 flex items-center justify-center text-slate-500">
                          <ScanLine className="w-6 h-6 animate-pulse" />
                        </div>
                      )}
                      <p className="text-slate-400 text-sm font-semibold">
                        {camPermission === 'requesting' ? 'Meminta izin kamera...' : 'Kamera Siap Diaktifkan'}
                      </p>
                      <p className="text-slate-500 text-xs text-center px-6 max-w-xs leading-relaxed">
                        {camPermission === 'requesting'
                          ? 'Izinkan akses kamera pada popup yang muncul di browser Anda'
                          : 'Klik tombol di bawah untuk mengaktifkan kamera dan memulai pemindaian'}
                      </p>
                      {camPermission === 'idle' && (
                        <button
                          onClick={requestCamera}
                          className="mt-2 px-5 py-2.5 bg-[#5A29D6] text-white text-xs font-bold rounded-xl hover:bg-[#4C1D95] transition-colors cursor-pointer shadow-md shadow-purple-900/30 flex items-center gap-2"
                        >
                          <ScanLine className="w-4 h-4" />
                          Aktifkan & Izinkan Kamera
                        </button>
                      )}
                    </div>
                  )}
                  {camPermission === 'denied' && (
                    <div className="flex flex-col items-center gap-3 px-8 py-12 text-center">
                      <XCircle className="w-14 h-14 text-red-400 shrink-0" />
                      <p className="text-slate-200 font-black">Akses Kamera Ditolak / Diblokir</p>
                      <p className="text-slate-400 text-xs leading-relaxed max-w-xs">
                        Browser memblokir kamera. Silakan buka pengaturan browser (klik ikon gembok di sebelah URL) → aktifkan <strong className="text-slate-200">Kamera</strong>, lalu klik tombol di bawah.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2 mt-2">
                        <button
                          onClick={requestCamera}
                          className="px-5 py-2 bg-[#5A29D6] text-white text-xs font-bold rounded-xl hover:bg-[#4C1D95] transition-colors cursor-pointer shadow-md"
                        >
                          Coba Minta Izin Lagi
                        </button>
                        <button
                          onClick={() => window.location.reload()}
                          className="px-5 py-2 bg-slate-800 text-slate-300 text-xs font-bold rounded-xl hover:bg-slate-700 transition-colors cursor-pointer border border-slate-700"
                        >
                          Muat Ulang Halaman
                        </button>
                      </div>
                    </div>
                  )}
                  {/* Keep qr-video-element always mounted but hide if permission is not active */}
                  <div className={`w-full p-3 flex justify-center ${camPermission === 'granted' ? '' : 'hidden'}`}>
                    <div
                      id="qr-video-element"
                      className="w-full max-w-sm rounded-xl overflow-hidden bg-black"
                      style={{ minHeight: 280 }}
                    />
                  </div>
                </div>

                {/* Tip */}
                <div className="px-6 py-3 bg-[#5A29D6]/5 text-xs text-[#5A29D6] font-semibold flex items-center gap-2">
                  <ScanLine className="w-4 h-4 shrink-0" />
                  Posisikan QR Code di tengah bingkai. Pastikan pencahayaan cukup.
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-10 text-center">
                <Lock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="font-bold text-slate-500 text-sm">Pemindai dinonaktifkan</p>
                <p className="text-xs text-slate-400 mt-1">Sesi kelas sudah ditutup untuk hari ini.</p>
              </div>
            )}
          </div>

          {/* Manual Panel (always mounted, hidden when scanning) */}
          <div className={`bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden ${activeTab === 'MANUAL' ? '' : 'hidden'}`}>
            <div className="px-6 pt-5 pb-4 border-b border-gray-100">
              <p className="font-extrabold text-[#2E0B85]">Absensi Manual</p>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">Pilih status kehadiran masing-masing santri</p>
            </div>

            <div className="divide-y divide-gray-50">
              {classStudents.length === 0 && (
                <div className="p-10 text-center text-slate-400 text-sm font-semibold">
                  Tidak ada santri terdaftar di kelas ini.
                </div>
              )}
              {classStudents.map((student, idx) => {
                const record = attendanceRecords.find(r => r.studentId === student.id);
                const currentStatus = record?.status;
                return (
                  <div key={student.id} className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-3.5 gap-3 hover:bg-gray-50/60 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#5A29D6]/20 to-[#2E0B85]/10 flex items-center justify-center text-[#5A29D6] font-black text-sm shrink-0">
                        {idx + 1}
                      </div>
                      <div>
                        <p className="font-bold text-slate-800 text-sm">{student.name}</p>
                        <p className="text-xs text-slate-400 font-mono">NIS: {student.id}</p>
                      </div>
                      {currentStatus && (
                        <span className={`ml-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${STATUS_CONFIG[currentStatus].soft} ${STATUS_CONFIG[currentStatus].text}`}>
                          {STATUS_CONFIG[currentStatus].label}
                          {record?.method === 'QR' && ' • QR'}
                        </span>
                      )}
                    </div>

                    <div className="flex gap-1.5 self-end sm:self-center shrink-0">
                      {(['H', 'I', 'S', 'A'] as const).map(s => {
                        const cfg = STATUS_CONFIG[s];
                        const isSelected = currentStatus === s;
                        return (
                          <button
                            key={s}
                            disabled={isSelesai}
                            onClick={() => handleMarkManual(student.id, student.name, s)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed border ${
                              isSelected
                                ? `${cfg.bg} text-white border-transparent shadow-sm`
                                : `bg-white ${cfg.text} ${cfg.soft} hover:brightness-95`
                            }`}
                          >
                            {cfg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right column: realtime list */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden sticky top-4">
            {/* Header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span className="font-extrabold text-[#2E0B85] text-sm">Rekap Hari Ini</span>
              </div>
              <span className="text-xs font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                {attendanceRecords.length}/{totalCount}
              </span>
            </div>

            {/* Status summary pills */}
            <div className="px-5 py-3 flex flex-wrap gap-2 border-b border-gray-50">
              {(['H','I','S','A'] as const).map(s => {
                const cfg = STATUS_CONFIG[s];
                const cnt = attendanceRecords.filter(r => r.status === s).length;
                return (
                  <span key={s} className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${cfg.soft} ${cfg.text}`}>
                    {cfg.label} {cnt}
                  </span>
                );
              })}
            </div>

            {/* List */}
            <div className="max-h-[440px] overflow-y-auto divide-y divide-gray-50">
              {attendanceRecords.length === 0 ? (
                <div className="p-8 text-center">
                  <Clock className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                  <p className="text-sm text-slate-400 font-semibold">Belum ada absensi hari ini</p>
                </div>
              ) : (
                [...attendanceRecords]
                  .sort((a, b) => a.time.localeCompare(b.time))
                  .map((r, i) => {
                    const cfg = STATUS_CONFIG[r.status];
                    return (
                      <div key={i} className="px-5 py-3 flex items-center gap-3 hover:bg-gray-50/60 transition-colors">
                        <span className={`w-6 h-6 rounded-full ${cfg.bg} flex items-center justify-center shrink-0`}>
                          <span className="text-[9px] font-black text-white">{r.status}</span>
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{r.studentName || r.studentId}</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Clock className="w-2.5 h-2.5 text-slate-400" />
                            <span className="text-[10px] text-slate-400 font-mono">{r.time}</span>
                            {r.method === 'QR' && (
                              <span className="text-[9px] font-black text-[#5A29D6] bg-purple-50 px-1.5 rounded-full">QR</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
