import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { 
  Clock, 
  Camera, 
  CheckSquare,
  FlaskConical,
  MapPin,
  ShieldCheck,
  ShieldX,
  Users,
  Loader2,
  ScanFace,
  ClipboardList,
  Award,
  BookOpen,
  FileBarChart,
  Lock,
  TrendingUp,
  TrendingDown
} from '@/components/VadivamIcons';
import { findRunningExamPeriod, type ExamPeriod } from '@/lib/examTypes';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { ensureAttendancePermissions } from '@/lib/nativePermissions';
import { doc, getDoc, getDocs, setDoc, collection, query, where, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';
import DailyStatsChart from '@/components/DailyStatsChart';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ModalPortal from '@/components/ModalPortal';

export default function GuruDashboard() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const [teacherData, setTeacherData] = useState<any>(null);
  const [classInfo, setClassInfo] = useState<any>(null);
  const [classStudents, setClassStudents] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [classAttendanceHistory, setClassAttendanceHistory] = useState<any[]>([]);
  const [loadingAttendanceStats, setLoadingAttendanceStats] = useState(false);
  const [classStatus, setClassStatus] = useState<'BELUM_DIBUKA' | 'SEDANG_BERLANGSUNG' | 'SELESAI'>('BELUM_DIBUKA');
  const [totalStudents, setTotalStudents] = useState(0);
  const [presentToday, setPresentToday] = useState(0);
  const [loading, setLoading] = useState(true);
  const [closingClass, setClosingClass] = useState(false);
  const [scheduleOverride, setScheduleOverride] = useState(false);
  const [classSessionData, setClassSessionData] = useState<any>(null);
  const [isExamPeriodActive, setIsExamPeriodActive] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'exam_periods'),
      (snap) => {
        const periods: ExamPeriod[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<ExamPeriod, 'id'>),
          id: d.id,
        }));
        setIsExamPeriodActive(Boolean(findRunningExamPeriod(periods)));
      },
      () => setIsExamPeriodActive(false)
    );
    return () => unsub();
  }, []);

  // Co-teacher confirmation popup state
  const [showCoTeacherModal, setShowCoTeacherModal] = useState(false);
  const [coTeacherConfirming, setCoTeacherConfirming] = useState(false);
  const [coTeacherChecked, setCoTeacherChecked] = useState(false);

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

  const getTodayDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getIndonesianDateString = () => {
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const d = new Date();
    return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  };

  // Periksa apakah waktu sekarang dalam jadwal yang diizinkan
  const isWithinSchedule = (session: string): { allowed: boolean; message: string } => {
    const now = new Date();
    const hour = now.getHours();
    const minute = now.getMinutes();
    const totalMinutes = hour * 60 + minute;
    const nowStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    if (session === 'SORE') {
      // Sore: 16:00 - 17:30
      const start = 16 * 60;      // 960
      const end = 17 * 60 + 30;   // 1050
      if (totalMinutes < start) {
        return { allowed: false, message: `Kelas Sore baru bisa dibuka mulai pukul 16:00 WIB.\nWaktu sekarang: ${nowStr} WIB.` };
      }
      if (totalMinutes > end) {
        return { allowed: false, message: `Kelas Sore sudah melewati batas jadwal (17:30 WIB).\nKelas tidak dapat dibuka.` };
      }
      return { allowed: true, message: '' };
    } else if (session === 'MALAM') {
      // Malam: 18:00 - 20:00
      const start = 18 * 60;      // 1080
      const end = 20 * 60;        // 1200
      if (totalMinutes < start) {
        return { allowed: false, message: `Kelas Malam baru bisa dibuka mulai pukul 18:00 WIB.\nWaktu sekarang: ${nowStr} WIB.` };
      }
      if (totalMinutes > end) {
        return { allowed: false, message: `Kelas Malam sudah melewati batas jadwal (20:00 WIB).\nKelas tidak dapat dibuka.` };
      }
      return { allowed: true, message: '' };
    }

    // Izinkan jika tipe sesi tidak diketahui
    return { allowed: true, message: '' };
  };

  // 0. Listen to scheduleOverride from admin settings (real-time)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'system'), 
      (docSnap) => {
        if (docSnap.exists()) {
          setScheduleOverride(docSnap.data().scheduleOverride === true);
        }
      },
      (error) => {
        console.error('Error listening to system settings in GuruDashboard:', error);
      }
    );
    return () => unsubscribe();
  }, []);

  // 1. Fetch Teacher Data
  useEffect(() => {
    if (!userData?.username) return;

    const fetchTeacher = async () => {
      try {
        const teacherDoc = await getDoc(doc(db, 'teachers', userData.username));
        if (teacherDoc.exists()) {
          setTeacherData(teacherDoc.data());
        }
      } catch (err) {
        console.error('Error fetching teacher data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchTeacher();
  }, [userData]);

  // 2. Fetch Class Details and Real-time stats
  useEffect(() => {
    if (!teacherData?.className) return;

    const fetchClassInfo = async () => {
      try {
        const classDoc = await getDoc(doc(db, 'classes', teacherData.className));
        if (classDoc.exists()) {
          setClassInfo(classDoc.data());
        }
      } catch (err) {
        console.error('Error fetching class details:', err);
      }
    };
    fetchClassInfo();

    const today = getTodayDateString();
    const sessionDocId = `${teacherData.className}_${today}`;

    const unsubscribeSession = onSnapshot(
      doc(db, 'class_sessions', sessionDocId),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setClassSessionData(data);
          const status = data.status;
          if (status === 'SEDANG BERLANGSUNG') {
            setClassStatus('SEDANG_BERLANGSUNG');
          } else if (status === 'SELESAI') {
            setClassStatus('SELESAI');
          } else {
            setClassStatus('BELUM_DIBUKA');
          }
        } else {
          setClassSessionData(null);
          setClassStatus('BELUM_DIBUKA');
        }
      },
      (error) => {
        console.error('Error listening to class session in GuruDashboard:', error);
      }
    );

    const studentsQ = query(
      collection(db, 'students'),
      where('className', '==', teacherData.className),
      where('isActive', '==', true)
    );
    const unsubscribeStudents = onSnapshot(
      studentsQ,
      (snap) => {
        const data: any[] = [];
        snap.forEach(d => data.push({ id: d.id, ...d.data() }));
        setClassStudents(data);
        setTotalStudents(snap.size);
      },
      (error) => {
        console.error('Error listening to students in GuruDashboard:', error);
      }
    );

    const attendanceQ = query(
      collection(db, 'attendance'),
      where('classId', '==', teacherData.className),
      where('date', '==', today)
    );
    const unsubscribeAttendance = onSnapshot(
      attendanceQ,
      (snap) => {
        const data: any[] = [];
        snap.forEach(d => data.push(d.data()));
        setAttendanceRecords(data);
        setPresentToday(snap.docs.filter(d => d.data().status === 'H').length);
      },
      (error) => {
        console.error('Error listening to attendance in GuruDashboard:', error);
      }
    );

    return () => {
      unsubscribeSession();
      unsubscribeStudents();
      unsubscribeAttendance();
    };
  }, [teacherData]);

  // 2b. Fetch class attendance history for "Santri Paling Rajin & Paling Jarang Masuk"
  useEffect(() => {
    if (!teacherData?.className) return;
    let cancelled = false;

    const fetchClassAttendanceHistory = async () => {
      setLoadingAttendanceStats(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'attendance'), where('classId', '==', teacherData.className))
        );
        if (!cancelled) {
          setClassAttendanceHistory(snap.docs.map((d) => d.data()));
        }
      } catch (err) {
        console.error('Error fetching class attendance history in GuruDashboard:', err);
      } finally {
        if (!cancelled) setLoadingAttendanceStats(false);
      }
    };

    fetchClassAttendanceHistory();
    return () => {
      cancelled = true;
    };
  }, [teacherData?.className, presentToday]);

  // Haversine formula to compute distance in meters
  const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3; // Earth radius in meters
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // in meters
  };

  const getCoordinates = async (): Promise<GeolocationPosition> => {
    await ensureAttendancePermissions({ location: true });
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation tidak didukung oleh browser ini.'));
      } else {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0
        });
      }
    });
  };

  const handleBukaKelas = async () => {
    if (!userData || !teacherData) return;

    // Validasi jadwal (skip jika override aktif)
    const session = classInfo?.session;
    if (session && !scheduleOverride) {
      const check = isWithinSchedule(session);
      if (!check.allowed) {
        await showAlert('Tidak Dapat Membuka Kelas', check.message, 'warning');
        return;
      }
    }

    try {
      const today = getTodayDateString();
      const sessionDocId = `${teacherData.className}_${today}`;
      const teacherAttendanceDocId = `${userData.username}_${today}`;

      // Fetch Geolocation Settings from system settings doc
      const settingsSnap = await getDoc(doc(db, 'settings', 'system'));
      const settings = settingsSnap.data();
      const targetLat = settings?.latitude !== undefined ? parseFloat(settings.latitude) : null;
      const targetLon = settings?.longitude !== undefined ? parseFloat(settings.longitude) : null;
      const allowedRadius = settings?.radius !== undefined ? parseFloat(settings.radius) : null;

      let lat: number | null = null;
      let lon: number | null = null;
      let distance: number | null = null;
      let isVerifiedLocation = false;
      let status: 'HADIR' | 'TIDAK_HADIR' = 'TIDAK_HADIR';
      let geoMsg = '';

      try {
        const position = await getCoordinates();
        lat = position.coords.latitude;
        lon = position.coords.longitude;

        if (targetLat !== null && targetLon !== null && allowedRadius !== null) {
          distance = getDistance(lat, lon, targetLat, targetLon);
          if (distance <= allowedRadius) {
            isVerifiedLocation = true;
            status = 'HADIR';
          } else {
            isVerifiedLocation = false;
            status = 'TIDAK_HADIR';
            geoMsg = `Anda terdeteksi di luar lokasi TPQ yang ditentukan (jarak: ${Math.round(distance)}m, batas: ${allowedRadius}m). Anda akan dicatat TIDAK HADIR.`;
          }
        } else {
          isVerifiedLocation = true;
          status = 'HADIR';
        }
      } catch (geoError: any) {
        console.error('Failed to get geolocation:', geoError);
        isVerifiedLocation = false;
        status = 'TIDAK_HADIR';
        geoMsg = `Gagal memverifikasi lokasi: ${geoError.message || 'Izin lokasi ditolak/timeout'}. Anda akan dicatat TIDAK HADIR.`;
      }

      if (status === 'TIDAK_HADIR') {
        await showAlert(
          'Peringatan Kehadiran',
          `${geoMsg}\n\nSesi kelas akan tetap dibuka agar santri dapat melakukan absensi, namun kehadiran Anda dicatat sebagai TIDAK HADIR.`,
          'warning'
        );
      }

      await setDoc(doc(db, 'class_sessions', sessionDocId), {
        classId: teacherData.className,
        date: today,
        openedAt: serverTimestamp(),
        status: 'SEDANG BERLANGSUNG',
        openedBy: userData.username,
        openedByName: teacherData.name || userData.username,
        latitude: lat,
        longitude: lon,
        distance: distance,
        isVerifiedLocation: isVerifiedLocation
      });

      await setDoc(doc(db, 'teacher_attendance', teacherAttendanceDocId), {
        teacherId: userData.username,
        teacherName: teacherData.name || userData.username,
        className: teacherData.className || '',
        date: today,
        openedAt: serverTimestamp(),
        status: status,
        latitude: lat,
        longitude: lon,
        distance: distance,
        isVerifiedLocation: isVerifiedLocation,
        confirmedAs: 'opener'
      });

      setClassStatus('SEDANG_BERLANGSUNG');
      await showAlert('Sukses', status === 'HADIR' 
        ? 'Sesi kelas berhasil dibuka! Kehadiran Anda terverifikasi.' 
        : 'Sesi kelas dibuka, namun kehadiran Anda dicatat TIDAK HADIR karena kendala lokasi.', 
        status === 'HADIR' ? 'success' : 'warning');
    } catch (err) {
      console.error('Gagal membuka kelas:', err);
      await showAlert('Kesalahan', 'Gagal membuka kelas. Periksa koneksi internet.', 'error');
    }
  };

  const handleTutupKelas = async () => {
    if (!userData || !teacherData) return;

    const confirmed = await showConfirm(
      'Tutup Sesi Kelas',
      'Tutup sesi kelas hari ini? Semua santri yang belum diabsen akan otomatis dicatat sebagai ALFA (A) dan sesi dikunci. Tindakan ini tidak dapat dibatalkan.',
      { isDestructive: true, confirmText: 'Ya, Tutup Sesi' }
    );
    if (!confirmed) return;

    setClosingClass(true);
    try {
      const today = getTodayDateString();
      const sessionDocId = `${teacherData.className}_${today}`;

      // Santri yang belum ada absennya hari ini
      const absentStudents = classStudents.filter(student =>
        !attendanceRecords.some(att => att.studentId === student.id)
      );

      const now = new Date();
      const timeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      const promises = absentStudents.map(student => {
        const attendanceId = `${sessionDocId}_${student.id}`;
        return setDoc(doc(db, 'attendance', attendanceId), {
          sessionId: sessionDocId,
          studentId: student.id,
          studentName: student.name,
          classId: teacherData.className,
          date: today,
          time: timeString,
          status: 'A',
          method: 'MANUAL',
          notes: 'Auto-Alfa saat tutup kelas',
          createdAt: serverTimestamp()
        });
      });

      await Promise.all(promises);

      await updateDoc(doc(db, 'class_sessions', sessionDocId), {
        status: 'SELESAI',
        closedAt: serverTimestamp()
      });

      await showAlert('Sukses', `Sesi kelas berhasil ditutup. ${absentStudents.length} santri dicatat sebagai Alfa.`, 'success');
    } catch (err) {
      console.error('Gagal menutup kelas:', err);
      await showAlert('Kesalahan', 'Gagal menutup kelas. Periksa koneksi internet.', 'error');
    } finally {
      setClosingClass(false);
    }
  };

  // ── Co-teacher confirmation logic ──────────────────────────────────────────
  // Check if current teacher needs to confirm attendance (class opened by another teacher)
  useEffect(() => {
    if (!userData?.username || !teacherData || !classSessionData) return;
    if (coTeacherChecked) return; // Only check once per mount

    const isClassActive = classSessionData.status === 'SEDANG BERLANGSUNG';
    const openedByOther = classSessionData.openedBy && classSessionData.openedBy !== userData.username;

    if (isClassActive && openedByOther) {
      // Check if this teacher already confirmed today
      const today = getTodayDateString();
      const attendanceDocId = `${userData.username}_${today}`;
      getDoc(doc(db, 'teacher_attendance', attendanceDocId)).then((snap) => {
        if (!snap.exists()) {
          // Teacher hasn't confirmed yet — show popup
          setShowCoTeacherModal(true);
        }
        setCoTeacherChecked(true);
      }).catch((err) => {
        console.error('Error checking co-teacher attendance:', err);
        setCoTeacherChecked(true);
      });
    } else {
      setCoTeacherChecked(true);
    }
  }, [userData, teacherData, classSessionData, coTeacherChecked]);

  const handleCoTeacherConfirm = async () => {
    if (!userData || !teacherData) return;
    setCoTeacherConfirming(true);

    try {
      const today = getTodayDateString();
      const attendanceDocId = `${userData.username}_${today}`;

      // Fetch geolocation settings
      const settingsSnap = await getDoc(doc(db, 'settings', 'system'));
      const settings = settingsSnap.data();
      const targetLat = settings?.latitude !== undefined ? parseFloat(settings.latitude) : null;
      const targetLon = settings?.longitude !== undefined ? parseFloat(settings.longitude) : null;
      const allowedRadius = settings?.radius !== undefined ? parseFloat(settings.radius) : null;

      let lat: number | null = null;
      let lon: number | null = null;
      let distance: number | null = null;
      let isVerifiedLocation = false;
      let status: 'HADIR' | 'TIDAK_HADIR' = 'TIDAK_HADIR';

      try {
        const position = await getCoordinates();
        lat = position.coords.latitude;
        lon = position.coords.longitude;

        if (targetLat !== null && targetLon !== null && allowedRadius !== null) {
          distance = getDistance(lat, lon, targetLat, targetLon);
          if (distance <= allowedRadius) {
            isVerifiedLocation = true;
            status = 'HADIR';
          } else {
            isVerifiedLocation = false;
            status = 'TIDAK_HADIR';
          }
        } else {
          isVerifiedLocation = true;
          status = 'HADIR';
        }
      } catch (geoError: any) {
        console.error('Co-teacher geolocation failed:', geoError);
        isVerifiedLocation = false;
        status = 'TIDAK_HADIR';
      }

      await setDoc(doc(db, 'teacher_attendance', attendanceDocId), {
        teacherId: userData.username,
        teacherName: teacherData.name || userData.username,
        className: teacherData.className || '',
        date: today,
        openedAt: serverTimestamp(),
        status: status,
        latitude: lat,
        longitude: lon,
        distance: distance,
        isVerifiedLocation: isVerifiedLocation,
        confirmedAs: 'co-teacher'
      });

      setShowCoTeacherModal(false);

      if (status === 'HADIR') {
        await showAlert('Kehadiran Dikonfirmasi ✓', 'Lokasi Anda terverifikasi. Anda dicatat HADIR.', 'success');
      } else {
        const msg = distance !== null
          ? `Anda terdeteksi di luar lokasi TPQ (jarak: ${Math.round(distance)}m). Kehadiran Anda dicatat TIDAK HADIR.`
          : 'Gagal memverifikasi lokasi Anda. Kehadiran Anda dicatat TIDAK HADIR.';
        await showAlert('Peringatan Kehadiran', msg, 'warning');
      }
    } catch (err) {
      console.error('Co-teacher confirmation error:', err);
      await showAlert('Kesalahan', 'Gagal mengkonfirmasi kehadiran. Periksa koneksi internet.', 'error');
    } finally {
      setCoTeacherConfirming(false);
    }
  };

  // Aggregate monthly (or fallback all-time) attendance stats per active student
  const attendanceRankings = useMemo(() => {
    const empty = {
      periodLabel: '',
      totalSessions: 0,
      hasData: false,
      topRajin: [] as Array<{
        id: string;
        name: string;
        hadirCount: number;
        alfaCount: number;
        izinSakitCount: number;
        absentCount: number;
        rate: number;
      }>,
      topJarang: [] as Array<{
        id: string;
        name: string;
        hadirCount: number;
        alfaCount: number;
        izinSakitCount: number;
        absentCount: number;
        rate: number;
      }>,
    };

    if (!classStudents.length || !classAttendanceHistory.length) {
      return empty;
    }

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonthIdx = now.getMonth();
    const currentMonthPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`;
    const monthsId = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];

    const currentMonthRecords = classAttendanceHistory.filter(
      (r) => typeof r.date === 'string' && r.date.startsWith(currentMonthPrefix)
    );

    const useCurrentMonth = currentMonthRecords.length > 0;
    const scopedRecords = useCurrentMonth ? currentMonthRecords : classAttendanceHistory;
    const periodLabel = useCurrentMonth
      ? `Bulan ${monthsId[currentMonthIdx]} ${currentYear}`
      : 'Semua Periode';

    const uniqueDates = new Set<string>();
    const countsByStudent = new Map<
      string,
      { hadir: number; alfa: number; izinSakit: number; total: number }
    >();

    for (const r of scopedRecords) {
      if (typeof r.date === 'string' && r.date) {
        uniqueDates.add(r.date);
      }
      const sid = r.studentId;
      if (!sid) continue;
      const entry = countsByStudent.get(sid) || { hadir: 0, alfa: 0, izinSakit: 0, total: 0 };
      entry.total += 1;
      if (r.status === 'H') {
        entry.hadir += 1;
      } else if (r.status === 'A') {
        entry.alfa += 1;
      } else if (r.status === 'I' || r.status === 'S') {
        entry.izinSakit += 1;
      }
      countsByStudent.set(sid, entry);
    }

    const totalSessions = uniqueDates.size;
    if (totalSessions === 0) return empty;

    const studentStats = classStudents.map((student) => {
      const c = countsByStudent.get(student.id) || { hadir: 0, alfa: 0, izinSakit: 0, total: 0 };
      const denom = Math.max(totalSessions, c.total);
      const rate = denom > 0 ? Math.round((c.hadir / denom) * 100) : 0;
      const absentCount = Math.max(denom - c.hadir, c.alfa + c.izinSakit);
      return {
        id: student.id,
        name: student.name || student.id,
        hadirCount: c.hadir,
        alfaCount: c.alfa,
        izinSakitCount: c.izinSakit,
        absentCount,
        rate,
      };
    });

    const topRajin = [...studentStats]
      .filter((s) => s.hadirCount > 0)
      .sort(
        (a, b) =>
          b.hadirCount - a.hadirCount ||
          b.rate - a.rate ||
          a.alfaCount - b.alfaCount ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 3);

    const rajinIds = new Set(topRajin.map((s) => s.id));
    const rarelyCandidates = studentStats.filter(
      (s) => s.hadirCount < totalSessions || s.absentCount > 0
    );
    const nonOverlapCandidates = rarelyCandidates.filter((s) => !rajinIds.has(s.id));
    const jarangPool = nonOverlapCandidates.length > 0 ? nonOverlapCandidates : rarelyCandidates;

    const topJarang = [...jarangPool]
      .sort(
        (a, b) =>
          a.hadirCount - b.hadirCount ||
          b.alfaCount - a.alfaCount ||
          b.absentCount - a.absentCount ||
          a.name.localeCompare(b.name)
      )
      .slice(0, 3);

    return {
      periodLabel,
      totalSessions,
      hasData: true,
      topRajin,
      topJarang,
    };
  }, [classStudents, classAttendanceHistory]);

  const activeStudentIdSet = useMemo(() => new Set(classStudents.map((s) => s.id)), [classStudents]);
  const activeAttendanceRecords = useMemo(
    () => attendanceRecords.filter((r) => activeStudentIdSet.has(r.studentId)),
    [attendanceRecords, activeStudentIdSet]
  );

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground font-semibold">Memuat dashboard...</div>;
  }

  const activePresentToday = activeAttendanceRecords.filter((r) => r.status === 'H').length;
  const belumAbsen = Math.max(0, totalStudents - activeAttendanceRecords.length);
  const izinSakit = activeAttendanceRecords.filter(r => r.status === 'I' || r.status === 'S').length;

  const hadirPercent = totalStudents > 0 ? Math.round((activePresentToday / totalStudents) * 100) : 0;
  const belumAbsenPercent = totalStudents > 0 ? Math.round((belumAbsen / totalStudents) * 100) : 0;
  const izinSakitPercent = totalStudents > 0 ? Math.round((izinSakit / totalStudents) * 100) : 0;

  const getStatusText = () => {
    if (classStatus === 'BELUM_DIBUKA') return 'KELAS BELUM DIBUKA';
    if (classStatus === 'SEDANG_BERLANGSUNG') return 'KELAS DIBUKA';
    return 'KELAS DITUTUP';
  };

  const getStatusColorClass = () => {
    if (classStatus === 'BELUM_DIBUKA') return 'text-orange-600';
    if (classStatus === 'SEDANG_BERLANGSUNG') return 'text-emerald-600';
    return 'text-[#5A29D6]';
  };

  const getOpenedTimeStr = () => {
    return classInfo?.session === 'SORE' ? '16:00 WIB' : '18:00 WIB';
  };

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'H': return 'bg-emerald-50 text-emerald-700 border-emerald-100/60';
      case 'I': return 'bg-blue-50 text-blue-700 border-blue-100/60';
      case 'S': return 'bg-amber-50 text-amber-700 border-amber-100/60';
      case 'A': return 'bg-red-50 text-red-700 border-red-100/60';
      default: return 'bg-slate-50 text-slate-700 border-slate-100/60';
    }
  };

  const getFriendlyStatusText = (status: string) => {
    switch (status) {
      case 'H': return 'Hadir';
      case 'I': return 'Izin';
      case 'S': return 'Sakit';
      case 'A': return 'Alfa';
      default: return status;
    }
  };

  // Sort attendance records ascending by check-in time
  const sortedRecords = [...attendanceRecords].sort((a, b) => a.time.localeCompare(b.time));

  const hourNow = new Date().getHours();
  const greeting =
    hourNow < 11 ? 'Selamat Pagi' : hourNow < 15 ? 'Selamat Siang' : hourNow < 18 ? 'Selamat Sore' : 'Selamat Malam';

  const teacherTitle =
    teacherData?.gender === 'L'
      ? 'Ustadz'
      : teacherData?.gender === 'P'
        ? 'Ustadzah'
        : 'Ustadz/ah';
  const teacherDisplayName = teacherData?.name || userData?.username || 'Guru TPQ';
  const desktopGreetingName = /^ustadz(ah)?\b/i.test(teacherDisplayName.trim())
    ? teacherDisplayName
    : `${teacherTitle} ${teacherDisplayName}`;

  const mobileGuruMenus = [
    { title: 'Scan Wajah', path: '/guru/absensi/scan', icon: ScanFace, iconBg: 'bg-emerald-100 text-emerald-700', badge: '' },
    { title: 'Santri', path: '/guru/santri', icon: Users, iconBg: 'bg-sky-100 text-sky-700', badge: '' },
    { title: 'Ujian', path: '/guru/ujian', icon: ClipboardList, iconBg: 'bg-indigo-100 text-indigo-700', badge: isExamPeriodActive ? 'Aktif' : 'Tutup' },
    { title: 'Rapot', path: '/guru/rapot', icon: Award, iconBg: 'bg-violet-100 text-[#5A29D6]', badge: '' },
    { title: 'Materi', path: '/guru/materi', icon: BookOpen, iconBg: 'bg-teal-100 text-teal-700', badge: '' },
    { title: 'Rekap', path: '/guru/rekap', icon: FileBarChart, iconBg: 'bg-amber-100 text-amber-700', badge: '' },
  ];

  return (
    <div className="space-y-5 md:space-y-6">
      {/* ── MOBILE HERO HEADER & QUICK MENU (Wali Santri Style) ── */}
      <div className="md:hidden">
        <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 pt-notch pb-16">
          <div className="flex items-center justify-between mb-2">
            <p className="text-purple-200 text-xs font-semibold">{greeting} 👋</p>
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black tracking-wider uppercase text-emerald-300">
              {teacherData?.className || 'Portal Guru'}
            </span>
          </div>

          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-black text-white leading-tight">
                {teacherTitle}<br />
                <span className="block truncate">{teacherDisplayName}</span>
              </h1>
              <p className="text-purple-300 text-xs mt-1 font-medium">
                {getIndonesianDateString()}
              </p>
            </div>
            <div
              className={`flex-shrink-0 rounded-2xl px-3 py-2 text-center min-w-[76px] ${
                classStatus === 'SEDANG_BERLANGSUNG'
                  ? 'bg-emerald-500/25 border border-emerald-400/40'
                  : classStatus === 'SELESAI'
                    ? 'bg-blue-500/25 border border-blue-400/40'
                    : 'bg-white/10 border border-white/20'
              }`}
            >
              <p className="text-[9px] text-white/65 font-bold uppercase tracking-wide">Kelas</p>
              <p className="text-xs font-black mt-0.5 text-white">
                {classStatus === 'SEDANG_BERLANGSUNG' ? 'Dibuka' : classStatus === 'SELESAI' ? 'Selesai' : 'Belum'}
              </p>
            </div>
          </div>
        </div>

        {/* Overlapping Summary Card */}
        <div className="-mt-11 mx-4 bg-white rounded-3xl p-4 shadow-lg border border-gray-100">
          <div className="grid grid-cols-3 divide-x divide-gray-100 text-center">
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Hadir</p>
              <p className="text-xl font-black text-emerald-600 mt-0.5">{presentToday}</p>
              <p className="text-[10px] text-slate-400 font-semibold">{hadirPercent}%</p>
            </div>
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Belum</p>
              <p className="text-xl font-black text-orange-500 mt-0.5">{belumAbsen}</p>
              <p className="text-[10px] text-slate-400 font-semibold">{belumAbsenPercent}%</p>
            </div>
            <div className="px-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Izin/Sakit</p>
              <p className="text-xl font-black text-sky-600 mt-0.5">{izinSakit}</p>
              <p className="text-[10px] text-slate-400 font-semibold">{izinSakitPercent}%</p>
            </div>
          </div>
        </div>

        {/* Mobile Menu Grid (Icon + Label, persis seperti Wali Santri) */}
        <div className="mx-4 mt-4">
          <p className="text-xs font-black text-gray-700 mb-2.5">Menu Pengajar</p>
          <div className="grid grid-cols-3 gap-2.5">
            {mobileGuruMenus.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => navigate(item.path)}
                className="bg-white rounded-2xl py-3 px-2 border border-gray-100 shadow-sm hover:border-[#5A29D6]/40 hover:shadow-md transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95 relative"
              >
                <div className={`relative w-11 h-11 rounded-2xl flex items-center justify-center ${item.iconBg}`}>
                  <item.icon className="w-5 h-5" />
                  {item.badge === 'Aktif' && (
                    <span className="absolute -top-1.5 -right-2 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[8px] font-black uppercase shadow">
                      Aktif
                    </span>
                  )}
                  {item.badge === 'Tutup' && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shadow">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-extrabold text-gray-800 truncate max-w-full">
                  {item.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Container (padded on mobile, edge-free on desktop) */}
      <div className="px-4 md:px-0 space-y-6">
      {/* Testing Mode Banner */}
      {scheduleOverride && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-300 rounded-2xl px-5 py-3">
          <FlaskConical className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <p className="text-sm font-black text-amber-800">Mode Testing Aktif</p>
            <p className="text-xs text-amber-700 font-medium">Override jadwal diaktifkan oleh Admin. Kelas bisa dibuka kapan saja.</p>
          </div>
        </div>
      )}

      {/* ─── Header & Salutation (Desktop) ─── */}
      <div className="hidden md:flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            Assalamu'alaikum, {desktopGreetingName} 👋
          </h2>
          <p className="text-muted-foreground mt-0.5 font-medium">Selamat datang di Dashboard Guru</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-xl shadow-sm border border-gray-100 font-semibold text-slate-700 text-sm">
            <Clock className="w-4 h-4 text-[#5A29D6]" />
            {getIndonesianDateString()} &bull; {currentTime}
          </div>
        </div>
      </div>

      {/* ─── Stats Row Cards ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Status Kelas Card */}
        <Card 
          onClick={() => navigate('/guru/absensi')}
          className={`border-2 rounded-2xl p-5 flex flex-col justify-between min-h-[160px] cursor-pointer transform hover:-translate-y-1 hover:shadow-lg transition-all duration-300 ${
            classStatus === 'SEDANG_BERLANGSUNG'
              ? 'border-emerald-500 bg-emerald-50/30 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
              : classStatus === 'SELESAI'
              ? 'border-[#5A29D6]/30 bg-purple-50/20'
              : 'border-orange-300 bg-orange-50/20'
          }`}
        >
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Status Kelas Hari Ini</h4>
            <div className="mt-2.5">
              <span className={`inline-flex items-center rounded-full bg-emerald-50 text-emerald-800 border border-emerald-100 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider`}>
                {teacherData?.className || 'KELAS'} ({classInfo?.session || 'SORE'})
              </span>
            </div>
            <div className={`text-xl font-black mt-2 tracking-wide uppercase ${getStatusColorClass()}`}>
              {getStatusText()}
            </div>
            <p className="text-xs text-slate-500 font-semibold mt-1">
              {classStatus === 'SEDANG_BERLANGSUNG' ? `Sejak ${getOpenedTimeStr()}` : `Jadwal: ${getOpenedTimeStr()}`}
            </p>
          </div>
          
          <div className="mt-4">
            {classStatus === 'BELUM_DIBUKA' && (
              <button 
                onClick={(e) => { e.stopPropagation(); handleBukaKelas(); }} 
                className="w-full text-center border border-emerald-500 bg-white text-emerald-600 hover:bg-emerald-50 font-bold px-3 py-1.5 rounded-xl text-xs transition-colors cursor-pointer shadow-sm"
              >
                Buka Sesi Kelas
              </button>
            )}
            {classStatus === 'SEDANG_BERLANGSUNG' && (
              <button 
                onClick={(e) => { e.stopPropagation(); handleTutupKelas(); }} 
                disabled={closingClass}
                className="w-full text-center border border-red-500 bg-white text-red-600 hover:bg-red-50 font-bold px-3 py-1.5 rounded-xl text-xs transition-colors cursor-pointer shadow-sm"
              >
                {closingClass ? 'Menutup...' : 'Tutup Kelas'}
              </button>
            )}
            {classStatus === 'SELESAI' && (
              <button 
                disabled
                onClick={(e) => e.stopPropagation()}
                className="w-full text-center border border-gray-200 text-gray-400 font-bold px-3 py-1.5 rounded-xl text-xs bg-slate-50"
              >
                Sesi Selesai
              </button>
            )}
          </div>
        </Card>

        {/* Total Santri Card */}
        <Card className="shadow-soft border-0 bg-white rounded-2xl p-5 flex flex-col justify-between min-h-[160px]">
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Santri</h4>
            <div className="text-4xl font-black text-slate-800 mt-4 leading-none">{totalStudents}</div>
          </div>
          <div className="text-xs text-slate-500 font-bold mt-2">Santri Aktif</div>
        </Card>

        {/* Hadir Hari Ini Card */}
        <Card className="shadow-soft border-0 bg-white rounded-2xl p-5 flex flex-col justify-between min-h-[160px]">
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Hadir Hari Ini</h4>
            <div className="text-4xl font-black text-slate-800 mt-4 leading-none">{presentToday}</div>
          </div>
          <div className="text-xs text-emerald-600 font-black mt-2">{hadirPercent}%</div>
        </Card>

        {/* Belum Absen Card */}
        <Card className="shadow-soft border-0 bg-white rounded-2xl p-5 flex flex-col justify-between min-h-[160px]">
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Belum Absen</h4>
            <div className="text-4xl font-black text-slate-800 mt-4 leading-none">{belumAbsen}</div>
          </div>
          <div className="text-xs text-slate-400 font-black mt-2">{belumAbsenPercent}%</div>
        </Card>

        {/* Izin / Sakit Card */}
        <Card className="shadow-soft border-0 bg-white rounded-2xl p-5 flex flex-col justify-between min-h-[160px]">
          <div>
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Izin / Sakit</h4>
            <div className="text-4xl font-black text-slate-800 mt-4 leading-none">{izinSakit}</div>
          </div>
          <div className="text-xs text-slate-400 font-black mt-2">{izinSakitPercent}%</div>
        </Card>
      </div>

      {/* ─── Columns Section ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* column 1: Absensi Hari Ini */}
        <Card className="shadow-soft border-0 bg-white rounded-3xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#2E0B85] tracking-wide mb-4">Absensi Hari Ini</h3>
            
            <div className="space-y-3.5">
              {sortedRecords.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs font-bold">
                  Belum ada absensi masuk hari ini.
                </div>
              ) : (
                sortedRecords.slice(0, 5).map((record, index) => (
                  <div key={index} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[10px] text-slate-400 font-bold">{record.time}</span>
                      <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wide truncate max-w-[140px] md:max-w-[180px]">
                        {record.studentName || record.studentId}
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black border uppercase tracking-wider ${getStatusBadgeStyle(record.status)}`}>
                      {getFriendlyStatusText(record.status)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {sortedRecords.length > 0 && (
            <button 
              onClick={() => navigate('/guru/absensi')}
              className="w-full text-[#5A29D6] bg-[#5A29D6]/5 hover:bg-[#5A29D6]/10 font-bold rounded-xl py-2.5 text-xs transition-colors cursor-pointer text-center block mt-4 border border-transparent"
            >
              Lihat Semua ({attendanceRecords.length})
            </button>
          )}
        </Card>

        {/* column 2: Quick Action */}
        <Card className="shadow-soft border-0 bg-white rounded-3xl p-6 space-y-4">
          <h3 className="text-base font-extrabold text-[#2E0B85] tracking-wide">Quick Action</h3>
          
          <div className="space-y-3 pt-1">
            <button 
              onClick={() => navigate('/guru/absensi/scan')}
              disabled={classStatus === 'BELUM_DIBUKA' || classStatus === 'SELESAI'}
              className="w-full h-14 bg-gradient-to-r from-[#7C3AED] to-[#5A29D6] hover:brightness-110 text-white rounded-xl font-bold flex items-center justify-center gap-3 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-purple-500/20 disabled:opacity-50 disabled:cursor-not-allowed disabled:brightness-95"
            >
              <ScanFace className="w-5 h-5 text-purple-200" />
              Scan Wajah (Multi-Face AI)
            </button>
            <button 
              onClick={() => navigate('/guru/absensi')}
              disabled={classStatus === 'BELUM_DIBUKA' || classStatus === 'SELESAI'}
              className="w-full h-14 bg-gradient-to-r from-[#5A29D6] to-[#2E0B85] hover:brightness-110 text-white rounded-xl font-bold flex items-center justify-center gap-3 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-purple-500/10 disabled:opacity-50 disabled:cursor-not-allowed disabled:brightness-95"
            >
              <Camera className="w-5 h-5" />
              Mulai Scan QR
            </button>
            <button 
              onClick={() => navigate('/guru/absensi', { state: { tab: 'MANUAL' } })}
              disabled={classStatus === 'BELUM_DIBUKA' || classStatus === 'SELESAI'}
              className="w-full h-14 bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 text-white rounded-xl font-bold flex items-center justify-center gap-3 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-emerald-500/10 disabled:opacity-50 disabled:cursor-not-allowed disabled:brightness-95"
            >
              <CheckSquare className="w-5 h-5" />
              Absensi Manual
            </button>
            <button 
              onClick={() => navigate('/guru/santri')}
              className="w-full h-14 bg-white hover:bg-slate-50 border border-gray-200 text-gray-800 rounded-xl font-bold flex items-center justify-center gap-3 transition-all active:scale-[0.98] cursor-pointer shadow-sm"
            >
              Lihat Semua Santri
            </button>
          </div>
        </Card>

        {/* column 3: Informasi Kelas */}
        <Card className="shadow-soft border-0 bg-gradient-to-br from-white to-purple-50/20 rounded-3xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[260px]">
          {/* Mosque background silhouette */}
          <svg className="absolute bottom-0 right-0 w-36 h-36 text-[#5A29D6]/8 pointer-events-none select-none" viewBox="0 0 120 120" fill="currentColor">
            <path d="M 60,120 L 60,60 C 60,45 75,40 75,30 C 75,20 60,15 60,5 C 60,15 45,20 45,30 C 45,40 60,45 60,60 Z" />
            <path d="M 25,120 L 25,40 L 20,40 L 20,35 L 25,35 L 25,25 L 22,25 C 22,20 28,20 28,25 L 25,25 L 25,35 L 30,35 L 30,40 L 25,40 Z" />
            <path d="M 95,120 L 95,40 L 90,40 L 90,35 L 95,35 L 95,25 L 92,25 C 92,20 98,20 98,25 L 95,25 L 95,35 L 100,35 L 100,40 L 95,40 Z" />
          </svg>

          <div className="relative z-10">
            <h3 className="text-base font-extrabold text-[#2E0B85] tracking-wide mb-4">Informasi Kelas</h3>
            
            <div className="space-y-4 pt-1">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Kelas</span>
                <span className="text-sm font-extrabold text-slate-800">
                  {teacherData?.className ? teacherData.className.replace('KELAS ', '') : '-'} ({classInfo?.session === 'SORE' ? 'Sore' : 'Malam'})
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Waktu KBM</span>
                <span className="text-sm font-extrabold text-slate-800">{classInfo?.time || '-'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Hari</span>
                <span className="text-sm font-extrabold text-slate-800">{classInfo?.days || '-'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Santri</span>
                <span className="text-sm font-extrabold text-slate-800">{totalStudents} Santri</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Santri Paling Rajin & Paling Jarang Masuk */}
      {teacherData?.className && (
        <Card className="shadow-soft border-0 bg-white rounded-3xl p-5 md:p-6">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base font-extrabold text-[#2E0B85]">
                Santri Paling Rajin &amp; Paling Jarang Masuk
              </CardTitle>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                Kelas {teacherData.className.replace('KELAS ', '')}
                {attendanceRankings.hasData
                  ? ` • ${attendanceRankings.periodLabel} (${attendanceRankings.totalSessions} pertemuan)`
                  : ' • Rekap kehadiran santri aktif'}
              </p>
            </div>
            {attendanceRankings.hasData && (
              <span className="inline-flex items-center self-start sm:self-auto px-3 py-1 rounded-full bg-purple-50 text-[#5A29D6] border border-purple-100 text-[11px] font-bold">
                {attendanceRankings.periodLabel}
              </span>
            )}
          </CardHeader>

          <CardContent className="px-0 pt-5 pb-0">
            {loadingAttendanceStats ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#5A29D6]" />
                Menghitung statistik kehadiran santri...
              </div>
            ) : !attendanceRankings.hasData ? (
              <div className="py-8 text-center text-xs font-semibold text-slate-400 bg-slate-50/70 rounded-2xl border border-dashed border-slate-200">
                Belum ada data kehadiran di kelas ini untuk dirangkum.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Paling Rajin Masuk (Emerald Card) */}
                <div className="rounded-2xl bg-emerald-50/50 border border-emerald-100 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-emerald-900 leading-tight">
                          Paling Rajin Masuk
                        </h4>
                        <p className="text-[11px] text-emerald-700/80 font-medium">
                          Kehadiran tertinggi
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                      Top 3
                    </span>
                  </div>

                  {attendanceRankings.topRajin.length === 0 ? (
                    <div className="py-5 text-center text-xs font-semibold text-emerald-700/70 bg-white/70 rounded-xl border border-emerald-100/70">
                      Belum ada santri tercatat hadir pada periode ini.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {attendanceRankings.topRajin.map((student, idx) => (
                        <div
                          key={student.id}
                          className="flex items-center justify-between gap-3 bg-white/90 rounded-xl px-3 py-2.5 border border-emerald-100/80 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                                idx === 0
                                  ? 'bg-emerald-600 text-white'
                                  : idx === 1
                                    ? 'bg-emerald-500/85 text-white'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-slate-800 truncate">
                                {student.name}
                              </p>
                              <p className="text-[11px] text-slate-500 font-semibold">
                                {student.hadirCount}/{attendanceRankings.totalSessions} pertemuan hadir
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black shrink-0">
                            {student.rate}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Paling Jarang Masuk (Rose Card) */}
                <div className="rounded-2xl bg-rose-50/50 border border-rose-100 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                        <TrendingDown className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-rose-900 leading-tight">
                          Paling Jarang Masuk
                        </h4>
                        <p className="text-[11px] text-rose-700/80 font-medium">
                          Kehadiran terendah / sering absen
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black uppercase tracking-wider">
                      Perhatian
                    </span>
                  </div>

                  {attendanceRankings.topJarang.length === 0 ? (
                    <div className="py-5 text-center text-xs font-semibold text-emerald-700 bg-white/80 rounded-xl border border-rose-100/70">
                      MasyaAllah, semua santri rajin masuk!
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {attendanceRankings.topJarang.map((student, idx) => (
                        <div
                          key={student.id}
                          className="flex items-center justify-between gap-3 bg-white/90 rounded-xl px-3 py-2.5 border border-rose-100/80 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                                idx === 0
                                  ? 'bg-rose-600 text-white'
                                  : idx === 1
                                    ? 'bg-rose-500/85 text-white'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-slate-800 truncate">
                                {student.name}
                              </p>
                              <p className="text-[11px] text-slate-500 font-semibold">
                                {student.hadirCount}/{attendanceRankings.totalSessions} hadir
                                {student.alfaCount > 0 ? ` • ${student.alfaCount} Alfa` : ''}
                                {student.izinSakitCount > 0 ? ` • ${student.izinSakitCount} I/S` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-[11px] font-black shrink-0">
                            {student.rate}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Daily Statistics Line Chart – scoped to teacher's class */}
      {teacherData?.className && (
        <Card className="shadow-soft border-0 bg-white rounded-3xl p-6">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
            <CardTitle className="text-base font-extrabold text-[#2E0B85]">Statistik Kehadiran 7 Hari Terakhir</CardTitle>
            <p className="text-xs text-muted-foreground font-medium mt-0.5">
              Kelas {teacherData.className.replace('KELAS ', '')} – tren harian
            </p>
          </CardHeader>
          <CardContent className="px-0 pt-5 pb-0">
            <DailyStatsChart classId={teacherData.className} />
          </CardContent>
        </Card>
      )}
      {/* ── Co-Teacher Confirmation Modal ── */}
      {showCoTeacherModal && classSessionData && (
        <ModalPortal>
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl border border-purple-100 max-w-sm w-full p-6 flex flex-col items-center animate-in fade-in zoom-in-95 duration-300">
            {/* Icon */}
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mb-4">
              <Users className="w-8 h-8 text-emerald-600" />
            </div>

            {/* Title */}
            <h3 className="text-xl font-extrabold text-[#2E0B85] text-center mb-2 leading-tight">
              Kelas Telah Dibuka
            </h3>

            {/* Info */}
            <div className="w-full bg-purple-50/50 border border-purple-100 rounded-2xl p-4 mb-4 space-y-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#5A29D6] shrink-0" />
                <span className="text-sm font-bold text-slate-700">
                  Dibuka oleh: <span className="text-[#2E0B85]">{classSessionData.openedByName || 'Guru'}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#5A29D6] shrink-0" />
                <span className="text-sm font-bold text-slate-700">
                  Kelas: <span className="text-[#2E0B85]">{teacherData?.className || '-'}</span>
                </span>
              </div>
              {classSessionData.isVerifiedLocation ? (
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-bold text-emerald-700">Lokasi guru pembuka terverifikasi</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <ShieldX className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="text-xs font-bold text-amber-700">Lokasi guru pembuka tidak terverifikasi</span>
                </div>
              )}
            </div>

            {/* Message */}
            <p className="text-sm text-slate-600 text-center mb-6 leading-relaxed">
              Konfirmasi kehadiran Anda? Sistem akan membaca lokasi GPS Anda untuk verifikasi.
            </p>

            {/* Actions */}
            <div className="w-full flex gap-3">
              <button
                type="button"
                onClick={() => setShowCoTeacherModal(false)}
                disabled={coTeacherConfirming}
                className="flex-1 py-3 px-4 border border-gray-200 hover:bg-slate-50 text-gray-700 font-bold rounded-xl transition-all duration-200 active:scale-[0.98] text-sm cursor-pointer disabled:opacity-50"
              >
                Nanti
              </button>
              <button
                type="button"
                onClick={handleCoTeacherConfirm}
                disabled={coTeacherConfirming}
                className="flex-1 py-3 px-4 bg-[#5A29D6] hover:bg-[#4C1D95] text-white font-bold rounded-xl transition-all duration-200 active:scale-[0.98] text-sm shadow-md shadow-purple-100 cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {coTeacherConfirming ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Memverifikasi...
                  </>
                ) : (
                  'Konfirmasi Kehadiran'
                )}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
      </div>
    </div>
  );
}
