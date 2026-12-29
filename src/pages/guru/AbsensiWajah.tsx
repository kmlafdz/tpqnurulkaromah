import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock, ArrowLeft, Play, Pause, CheckCircle2, AlertTriangle,
  Sliders, QrCode, RefreshCw, Sparkles, Check, HelpCircle, UserPlus
} from '@/components/VadivamIcons';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import {
  loadFaceRecognitionModels,
  detectAndRecognizeFaces,
  stringsToDescriptors
} from '@/lib/faceRecognition';
import type { EnrolledStudentFace } from '@/lib/faceRecognition';
import FaceEnrollmentModal from '@/components/FaceEnrollmentModal';

interface Student {
  id: string; // NIS
  name: string;
  className: string;
  isActive: boolean;
  photoUrl?: string;
  gender?: 'L' | 'P';
}

interface AttendanceRecord {
  studentId: string;
  status: 'H' | 'I' | 'S' | 'A';
  time: string;
  method: 'QR' | 'MANUAL' | 'FACE_RECOGNITION';
  studentName?: string;
  confidence?: number;
}

const STATUS_CONFIG = {
  H: { label: 'Hadir',  bg: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50 border-emerald-200' },
  I: { label: 'Izin',   bg: 'bg-blue-500',    text: 'text-blue-700',    soft: 'bg-blue-50 border-blue-200' },
  S: { label: 'Sakit',  bg: 'bg-amber-500',   text: 'text-amber-700',   soft: 'bg-amber-50 border-amber-200' },
  A: { label: 'Alfa',   bg: 'bg-rose-500',    text: 'text-rose-700',    soft: 'bg-rose-50 border-rose-200' },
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
    audio.play().catch(() => {});
  } catch (err) {
    console.warn('Audio play failed:', err);
  }
};

export default function AbsensiWajahGuru() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();

  // Basic Teacher and Class state
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [allClasses, setAllClasses] = useState<string[]>([]);
  const [classStatus, setClassStatus] = useState<'BELUM_DIBUKA' | 'SEDANG BERLANGSUNG' | 'SELESAI'>('BELUM_DIBUKA');

  // Students and Attendance records
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [enrolledFaceProfiles, setEnrolledFaceProfiles] = useState<EnrolledStudentFace[]>([]);

  // Biometric Engine States
  const [modelsReady, setModelsReady] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);

  // Camera & Stream
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Scanner status & controls
  const [isScanning, setIsScanning] = useState(true); // Scanning loop active/paused
  const [distanceThreshold, setDistanceThreshold] = useState<number>(0.44); // <= 0.44 Euclidean distance = accurate match
  const [showThresholdModal, setShowThresholdModal] = useState(false);

  // Live detection metrics
  const [detectedCount, setDetectedCount] = useState(0);
  const [unknownCount, setUnknownCount] = useState(0);

  // Cooldown & multi-frame temporal consensus trackers
  const recognitionCooldownRef = useRef<Map<string, number>>(new Map());
  const consensusTrackerRef = useRef<Map<string, { count: number; lastSeenMs: number }>>(new Map());

  // Refs to keep recognition loop stable without restarting on every state change
  const attendanceRecordsRef = useRef<AttendanceRecord[]>(attendanceRecords);
  attendanceRecordsRef.current = attendanceRecords;
  const enrolledFaceProfilesRef = useRef<EnrolledStudentFace[]>(enrolledFaceProfiles);
  enrolledFaceProfilesRef.current = enrolledFaceProfiles;
  const distanceThresholdRef = useRef<number>(distanceThreshold);
  distanceThresholdRef.current = distanceThreshold;
  const cameraFacingModeRef = useRef<'user' | 'environment'>(cameraFacingMode);
  cameraFacingModeRef.current = cameraFacingMode;

  // Manual override dialog state
  const [manualOverrideStudent, setManualOverrideStudent] = useState<Student | null>(null);
  const [enrollingModalStudent, setEnrollingModalStudent] = useState<Student | null>(null);

  // System settings (audio beep)
  const [systemSettings, setSystemSettings] = useState<any>(null);

  // Live Clock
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

  // 1. Fetch Teacher & System Settings
  useEffect(() => {
    if (!userData?.username) return;

    const fetchTeacher = async () => {
      try {
        const snap = await getDoc(doc(db, 'teachers', userData.username));
        if (snap.exists()) {
          const data = snap.data();
          if (data.className) {
            setSelectedClassId(data.className);
          }
        }
      } catch (err) {
        console.error(err);
      }
    };

    fetchTeacher();

    const unsubSettings = onSnapshot(doc(db, 'settings', 'system'), (snap) => {
      if (snap.exists()) setSystemSettings(snap.data());
    });

    return () => unsubSettings();
  }, [userData]);

  // Fetch list of all classes for selector
  useEffect(() => {
    const fetchClasses = async () => {
      try {
        const snap = await getDocs(collection(db, 'classes'));
        const list: string[] = [];
        snap.forEach(d => list.push(d.id));
        setAllClasses(list.sort());
      } catch (e) {
        console.error(e);
      }
    };
    fetchClasses();
  }, []);

  // 2. Load Face API Models on mount
  useEffect(() => {
    let isMounted = true;
    setModelsLoading(true);

    loadFaceRecognitionModels()
      .then(() => {
        if (isMounted) {
          setModelsReady(true);
          setModelsLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.error(err);
          setModelsLoading(false);
          setModelsError('Gagal memuat model pengenalan wajah. Pastikan berkas model ada di folder /models.');
        }
      });

    return () => { isMounted = false; };
  }, []);

  // 3. Realtime Listener for Selected Class (Session, Students, Attendance)
  useEffect(() => {
    if (!selectedClassId) return;

    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;

    // Session status
    const unsubSession = onSnapshot(doc(db, 'class_sessions', sessionId), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setClassStatus(data.status || 'BELUM_DIBUKA');
      } else {
        setClassStatus('BELUM_DIBUKA');
      }
    });

    // Students of selected class
    const unsubStudents = onSnapshot(
      query(collection(db, 'students'), where('className', '==', selectedClassId), where('isActive', '==', true)),
      (snap) => {
        const list: Student[] = [];
        snap.forEach(d => list.push({ id: d.id, ...d.data() } as Student));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setClassStudents(list);
      }
    );

    // Attendance of selected class today
    const unsubAttendance = onSnapshot(
      query(collection(db, 'attendance'), where('classId', '==', selectedClassId), where('date', '==', today)),
      (snap) => {
        const list: AttendanceRecord[] = [];
        snap.forEach(d => {
          const r = d.data();
          list.push({
            studentId: r.studentId,
            status: r.status,
            time: r.time,
            method: r.method,
            studentName: r.studentName,
            confidence: r.confidence
          });
        });
        setAttendanceRecords(list);
      }
    );

    return () => {
      unsubSession();
      unsubStudents();
      unsubAttendance();
    };
  }, [selectedClassId]);

  // 4. Fetch Enrolled Face Profiles for Selected Class ONLY (Section 8: Filter Berdasarkan Kelas)
  useEffect(() => {
    if (!selectedClassId) return;

    // Listen to face profiles for students in selected class
    const q = query(
      collection(db, 'face_profiles'),
      where('className', '==', selectedClassId),
      where('status', '==', 'ACTIVE')
    );

    const unsubProfiles = onSnapshot(q, (snap) => {
      const activeIds = new Set(classStudents.map((s) => s.id));
      const list: EnrolledStudentFace[] = [];
      snap.forEach(d => {
        const data = d.data();
        if (
          data.descriptors &&
          Array.isArray(data.descriptors) &&
          (activeIds.size === 0 || activeIds.has(data.studentId))
        ) {
          list.push({
            studentId: data.studentId,
            studentName: data.studentName,
            className: data.className,
            descriptors: stringsToDescriptors(data.descriptors)
          });
        }
      });
      setEnrolledFaceProfiles(list);
    });

    return () => unsubProfiles();
  }, [selectedClassId, classStudents]);

  // 5. Camera Management
  const startCamera = async () => {
    setCameraError(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }

      await ensureAttendancePermissions({ camera: true });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: cameraFacingMode
        },
        audio: false
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setCameraActive(true);
        };
      }
    } catch (err: any) {
      console.error('Camera access error:', err);
      setCameraError('Kamera tidak dapat diakses. Harap periksa izin kamera pada peramban Anda.');
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (modelsReady && classStatus === 'SEDANG BERLANGSUNG') {
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [modelsReady, cameraFacingMode, classStatus]);

  // 6. Record Face Recognition Attendance to Firestore (Anti-Duplication)
  const recordAttendance = async (studentId: string, studentName: string, similarity: number) => {
    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;
    const docId = `${sessionId}_${studentId}`;

    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    try {
      await setDoc(doc(db, 'attendance', docId), {
        sessionId,
        studentId,
        studentName,
        classId: selectedClassId,
        date: today,
        time: timeString,
        status: 'H',
        method: 'FACE_RECOGNITION',
        confidence: similarity,
        recognizedAt: serverTimestamp(),
        notes: `Smart Multi-Face Attendance (${similarity}% Match)`,
        createdAt: serverTimestamp()
      }, { merge: true });

      playBeepSound('success', systemSettings);
    } catch (err) {
      console.error('Error saving face attendance:', err);
    }
  };

  // 7. Multi-Face Recognition Loop (with 3-frame temporal consensus & leak-free cleanup)
  useEffect(() => {
    if (!cameraActive || !isScanning || !modelsReady || !videoRef.current || !canvasRef.current) return;

    let animId: number | null = null;
    let timerId: number | null = null;
    let cancelled = false;
    let isProcessing = false;
    const CONFIRM_FRAMES_REQUIRED = 3;
    const CONSENSUS_WINDOW_MS = 2500;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => {
        if (!cancelled) {
          animId = requestAnimationFrame(processFrame);
        }
      }, delayMs);
    };

    const processFrame = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (!video || !canvas || video.paused || video.ended || video.readyState < 2) {
        scheduleNext(150);
        return;
      }

      if (!isProcessing) {
        isProcessing = true;

        try {
          const videoWidth = video.videoWidth || 640;
          const videoHeight = video.videoHeight || 480;

          if (canvas.width !== videoWidth || canvas.height !== videoHeight) {
            canvas.width = videoWidth;
            canvas.height = videoHeight;
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            const alreadyAttendedSet = new Set<string>(
              attendanceRecordsRef.current.filter(r => r.status === 'H').map(r => r.studentId)
            );

            const results = await detectAndRecognizeFaces(
              video,
              enrolledFaceProfilesRef.current,
              alreadyAttendedSet,
              distanceThresholdRef.current,
              416
            );

            if (cancelled) return;

            setDetectedCount(results.length);

            let unknowns = 0;
            const nowMs = Date.now();
            const seenRecognizedThisFrame = new Set<string>();
            const isFrontCamera = cameraFacingModeRef.current === 'user';

            // Render Multi-Face Bounding Boxes onto Canvas
            for (const face of results) {
              const { x, y, width, height } = face.box;
              // Mirror X coordinate only (so box aligns with mirrored front video while text stays readable!)
              const drawX = isFrontCamera ? Math.max(0, canvas.width - x - width) : x;

              let strokeColor = '#F43F5E'; // Red/Pink for Unknown
              let fillColor = 'rgba(244, 63, 94, 0.15)';
              let badgeBg = '#F43F5E';
              let badgeText = 'Tidak Dikenal';

              if (face.state === 'RECOGNIZED' && face.match) {
                const studentId = face.match.studentId;
                seenRecognizedThisFrame.add(studentId);

                const prev = consensusTrackerRef.current.get(studentId);
                const nextCount =
                  prev && nowMs - prev.lastSeenMs <= CONSENSUS_WINDOW_MS
                    ? prev.count + 1
                    : 1;
                consensusTrackerRef.current.set(studentId, { count: nextCount, lastSeenMs: nowMs });

                if (nextCount >= CONFIRM_FRAMES_REQUIRED) {
                  strokeColor = '#10B981'; // Emerald confirmed
                  fillColor = 'rgba(16, 185, 129, 0.18)';
                  badgeBg = '#10B981';
                  badgeText = `✓ ${face.match.studentName} (${face.match.similarity}%)`;

                  const lastRecTime = recognitionCooldownRef.current.get(studentId) || 0;
                  if (nowMs - lastRecTime > 4000) {
                    recognitionCooldownRef.current.set(studentId, nowMs);
                    consensusTrackerRef.current.delete(studentId);
                    recordAttendance(studentId, face.match.studentName, face.match.similarity);
                  }
                } else {
                  strokeColor = '#06B6D4'; // Cyan verifying
                  fillColor = 'rgba(6, 182, 212, 0.16)';
                  badgeBg = '#0891B2';
                  badgeText = `Verifikasi ${face.match.studentName} (${nextCount}/${CONFIRM_FRAMES_REQUIRED})`;
                }
              } else if (face.state === 'ALREADY_ATTENDED' && face.match) {
                strokeColor = '#6366F1'; // Indigo
                fillColor = 'rgba(99, 102, 241, 0.15)';
                badgeBg = '#6366F1';
                badgeText = `✓ ${face.match.studentName} (Sudah Absen)`;
              } else if (face.state === 'LOW_CONFIDENCE') {
                strokeColor = '#F59E0B'; // Amber
                fillColor = 'rgba(245, 158, 11, 0.15)';
                badgeBg = '#F59E0B';
                badgeText = 'Mendekat / Pencahayaan Kurang';
                unknowns++;
              } else {
                unknowns++;
              }

              // Draw rounded bounding box
              ctx.save();
              ctx.lineWidth = 3;
              ctx.strokeStyle = strokeColor;
              ctx.fillStyle = fillColor;

              const radius = 12;
              ctx.beginPath();
              ctx.moveTo(drawX + radius, y);
              ctx.lineTo(drawX + width - radius, y);
              ctx.quadraticCurveTo(drawX + width, y, drawX + width, y + radius);
              ctx.lineTo(drawX + width, y + height - radius);
              ctx.quadraticCurveTo(drawX + width, y + height, drawX + width - radius, y + height);
              ctx.lineTo(drawX + radius, y + height);
              ctx.quadraticCurveTo(drawX, y + height, drawX, y + height - radius);
              ctx.lineTo(drawX, y + radius);
              ctx.quadraticCurveTo(drawX, y, drawX + radius, y);
              ctx.closePath();
              ctx.stroke();
              ctx.fill();

              // Draw readable Label Pill above the bounding box
              ctx.font = 'bold 13px Inter, sans-serif';
              const textWidth = ctx.measureText(badgeText).width;
              const pillPadding = 8;
              const pillHeight = 26;
              const pillWidth = textWidth + pillPadding * 2;
              const pillX = Math.max(4, Math.min(drawX, canvas.width - pillWidth - 4));
              const pillY = Math.max(4, y - pillHeight - 4);

              ctx.fillStyle = badgeBg;
              ctx.beginPath();
              ctx.roundRect(pillX, pillY, pillWidth, pillHeight, 6);
              ctx.fill();

              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(badgeText, pillX + pillPadding, pillY + 18);

              ctx.restore();
            }

            // Decay stale consensus entries
            consensusTrackerRef.current.forEach((entry, id) => {
              if (!seenRecognizedThisFrame.has(id) && nowMs - entry.lastSeenMs > CONSENSUS_WINDOW_MS) {
                consensusTrackerRef.current.delete(id);
              }
            });

            setUnknownCount(unknowns);
          }
        } catch (err) {
          // ignore transient frame processing error
        } finally {
          isProcessing = false;
        }
      }

      scheduleNext(220);
    };

    animId = requestAnimationFrame(processFrame);

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
      if (animId !== null) cancelAnimationFrame(animId);
    };
  }, [cameraActive, isScanning, modelsReady, selectedClassId]);

  // 8. Buka Kelas Helper
  const handleBukaKelas = async () => {
    if (!selectedClassId) return;
    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;
    try {
      await setDoc(doc(db, 'class_sessions', sessionId), {
        className: selectedClassId,
        date: today,
        status: 'SEDANG BERLANGSUNG',
        openedAt: serverTimestamp(),
        openedBy: userData?.username || 'Guru'
      }, { merge: true });
      setClassStatus('SEDANG BERLANGSUNG');
      await showAlert('Sesi Dibuka', `Sesi absensi untuk ${selectedClassId} berhasil dibuka. Kamera akan aktif.`, 'success');
    } catch (e) {
      console.error(e);
      await showAlert('Kesalahan', 'Gagal membuka sesi kelas.', 'error');
    }
  };

  // 9. Tutup Kelas Helper
  const handleTutupKelas = async () => {
    if (!selectedClassId) return;
    const ok = await showConfirm(
      'Tutup Sesi Absensi?',
      `Semua santri di kelas ${selectedClassId} yang belum terdeteksi akan otomatis dicatat sebagai ALFA. Apakah Anda yakin ingin menyelesaikan absensi?`,
      { confirmText: 'Ya, Tutup Sesi', isDestructive: true }
    );
    if (!ok) return;

    try {
      const today = getTodayDateString();
      const sessionId = `${selectedClassId}_${today}`;
      const now = new Date();
      const timeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      // Mark unrecorded students as Alfa
      const absentStudents = classStudents.filter(s => !attendanceRecords.some(r => r.studentId === s.id));

      await Promise.all(absentStudents.map(s =>
        setDoc(doc(db, 'attendance', `${sessionId}_${s.id}`), {
          sessionId,
          studentId: s.id,
          studentName: s.name,
          classId: selectedClassId,
          date: today,
          time: timeString,
          status: 'A',
          method: 'MANUAL',
          notes: 'Auto-Alfa saat penutupan sesi',
          createdAt: serverTimestamp()
        })
      ));

      await updateDoc(doc(db, 'class_sessions', sessionId), {
        status: 'SELESAI',
        closedAt: serverTimestamp()
      });

      setClassStatus('SELESAI');
      stopCamera();
      await showAlert('Selesai', `Sesi absensi telah ditutup. ${absentStudents.length} santri dicatat Alfa.`, 'success');
      navigate('/guru/rekap');
    } catch (err) {
      console.error(err);
      await showAlert('Gagal', 'Gagal menutup sesi kelas.', 'error');
    }
  };

  // 10. Manual Status Override Handler
  const handleManualOverride = async (status: 'H' | 'I' | 'S' | 'A') => {
    if (!manualOverrideStudent || !selectedClassId) return;

    const today = getTodayDateString();
    const sessionId = `${selectedClassId}_${today}`;
    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    try {
      await setDoc(doc(db, 'attendance', `${sessionId}_${manualOverrideStudent.id}`), {
        sessionId,
        studentId: manualOverrideStudent.id,
        studentName: manualOverrideStudent.name,
        classId: selectedClassId,
        date: today,
        time: timeString,
        status,
        method: 'MANUAL',
        notes: 'Manual Override oleh Pengajar',
        createdAt: serverTimestamp()
      });

      setManualOverrideStudent(null);
    } catch (e) {
      console.error(e);
      await showAlert('Kesalahan', 'Gagal memperbarui status santri.', 'error');
    }
  };

  // Realtime Statistics Counters
  const totalStudents = classStudents.length;
  const attendedCount = attendanceRecords.filter(r => r.status === 'H').length;
  const unrecordedCount = classStudents.filter(s => !attendanceRecords.some(r => r.studentId === s.id)).length;
  const attendanceRate = totalStudents > 0 ? Math.round((attendedCount / totalStudents) * 100) : 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      
      {/* ── Top Header Navigation & Controls ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-100 shadow-sm">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/guru/absensi')}
            className="rounded-2xl hover:bg-slate-100 cursor-pointer"
            title="Kembali ke Absensi QR"
          >
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Absensi Wajah (Multi-Face)
              </h2>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-100 text-[#5A29D6] text-[10px] font-black uppercase tracking-wider">
                <Sparkles className="w-3 h-3 text-[#5A29D6]" /> AI Biometrik
              </span>
            </div>
            <p className="text-xs text-slate-500 font-semibold mt-0.5">
              Pindai banyak santri sekaligus secara real-time melalui kamera kelas.
            </p>
          </div>
        </div>

        {/* Class Selector & Date/Time */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-2xl text-xs font-bold text-slate-700">
            <Clock className="w-3.5 h-3.5 text-[#5A29D6]" />
            <span>{currentTime}</span>
          </div>

          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="h-10 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 shadow-xs focus:ring-2 focus:ring-[#5A29D6]/30 focus:outline-none"
          >
            <option value="">-- Pilih Kelas --</option>
            {allClasses.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowThresholdModal(true)}
            className="rounded-2xl border-slate-200 text-slate-700 font-bold text-xs h-10 gap-1.5 cursor-pointer hover:bg-slate-50"
            title="Pengaturan Sensitivitas Model"
          >
            <Sliders className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Sensitivitas</span>
          </Button>
        </div>
      </div>

      {/* ── Main Layout: Video Viewport & Sidebar ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column (8 cols): Camera Feed & Viewport */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* Camera Card */}
          <div className="relative bg-slate-950 rounded-3xl overflow-hidden shadow-xl border border-slate-800 aspect-[16/10] sm:aspect-[16/9] flex items-center justify-center">
            
            {/* Model Loading State */}
            {modelsLoading && (
              <div className="p-8 text-center text-white space-y-3 z-10">
                <div className="w-10 h-10 rounded-full border-3 border-[#5A29D6] border-t-transparent animate-spin mx-auto" />
                <h4 className="font-extrabold text-sm tracking-wide">Memuat Engine AI Wajah...</h4>
                <p className="text-xs text-slate-400 max-w-sm">Mengunduh bobot model neural network ke memori lokal browser.</p>
              </div>
            )}

            {/* Session Belum Dibuka Overlay */}
            {!modelsLoading && classStatus === 'BELUM_DIBUKA' && (
              <div className="p-8 text-center text-white space-y-4 z-10">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto border border-amber-500/30">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="font-black text-lg text-white">Sesi Kelas Belum Dibuka</h4>
                  <p className="text-xs text-slate-300 max-w-md mt-1">
                    Silakan buka sesi absensi kelas {selectedClassId} terlebih dahulu agar kamera dapat diaktifkan.
                  </p>
                </div>
                <Button
                  onClick={handleBukaKelas}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs px-6 py-2 shadow-lg shadow-emerald-600/30 cursor-pointer"
                >
                  Buka Sesi Kelas Sekarang
                </Button>
              </div>
            )}

            {/* Session Selesai Overlay */}
            {!modelsLoading && classStatus === 'SELESAI' && (
              <div className="p-8 text-center text-white space-y-4 z-10">
                <div className="w-14 h-14 rounded-2xl bg-purple-500/20 text-purple-400 flex items-center justify-center mx-auto border border-purple-500/30">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="font-black text-lg text-white">Sesi Kelas Telah Selesai</h4>
                  <p className="text-xs text-slate-300 max-w-md mt-1">
                    Absensi untuk kelas {selectedClassId} pada hari ini telah ditutup.
                  </p>
                </div>
                <Button
                  onClick={() => navigate('/guru/rekap')}
                  className="bg-white text-slate-900 hover:bg-slate-100 font-bold rounded-2xl text-xs px-6 py-2 cursor-pointer"
                >
                  Tinjau Rekapitulasi Kehadiran
                </Button>
              </div>
            )}

            {/* Camera Error or Model Error */}
            {(cameraError || modelsError) && classStatus === 'SEDANG BERLANGSUNG' && (
              <div className="p-8 text-center text-white space-y-3 z-10">
                <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
                <h4 className="font-bold text-sm text-red-200">{cameraError || modelsError}</h4>
                <Button onClick={startCamera} size="sm" className="bg-white text-slate-900 font-bold rounded-xl text-xs">
                  Coba Akses Lagi
                </Button>
              </div>
            )}

            {/* Active Video Stream & Canvas Overlay */}
            {classStatus === 'SEDANG BERLANGSUNG' && !cameraError && (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? 'transform -scale-x-100' : ''}`}
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />

                {/* Floating Top Status Badge */}
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none">
                  <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md px-3.5 py-1.5 rounded-full text-white text-[11px] font-bold border border-white/10 shadow-lg">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Live Multi-Face AI</span>
                    <span className="text-slate-400 font-normal">|</span>
                    <span className="text-purple-300 font-bold">{selectedClassId}</span>
                  </div>

                  <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full text-white text-[11px] font-bold border border-white/10 shadow-lg">
                    <span>{enrolledFaceProfiles.length} Santri Terdaftar AI</span>
                  </div>
                </div>

                {/* Floating Bottom Detection Feedback */}
                <div className="absolute bottom-4 inset-x-4 flex items-center justify-between pointer-events-none">
                  <div className="flex items-center gap-2 bg-black/70 backdrop-blur-md px-3.5 py-1.5 rounded-2xl text-white text-xs font-semibold border border-white/10">
                    <span>Terdeteksi: <strong className="text-white">{detectedCount} Wajah</strong></span>
                    {unknownCount > 0 && (
                      <span className="text-rose-400 font-bold">({unknownCount} Tidak Dikenal)</span>
                    )}
                  </div>

                  {!isScanning && (
                    <div className="bg-amber-500 text-white text-xs font-black px-4 py-1.5 rounded-full uppercase tracking-wider shadow-lg animate-pulse">
                      PAUSED
                    </div>
                  )}
                </div>
              </>
            )}

          </div>

          {/* ── Control Action Buttons Bar ── */}
          <div className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isScanning ? (
                <Button
                  variant="outline"
                  onClick={() => setIsScanning(false)}
                  disabled={classStatus !== 'SEDANG BERLANGSUNG'}
                  className="rounded-2xl border-slate-200 text-slate-700 font-bold text-xs gap-1.5 cursor-pointer hover:bg-slate-50"
                >
                  <Pause className="w-4 h-4 text-amber-500" />
                  Jeda Scan
                </Button>
              ) : (
                <Button
                  onClick={() => setIsScanning(true)}
                  disabled={classStatus !== 'SEDANG BERLANGSUNG'}
                  className="rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  Lanjutkan Scan
                </Button>
              )}

              <Button
                variant="outline"
                onClick={() => setCameraFacingMode(prev => prev === 'user' ? 'environment' : 'user')}
                disabled={classStatus !== 'SEDANG BERLANGSUNG'}
                className="rounded-2xl border-slate-200 text-slate-700 font-bold text-xs gap-1.5 cursor-pointer hover:bg-slate-50"
                title="Ganti Kamera Depan / Belakang"
              >
                <RefreshCw className="w-4 h-4 text-purple-600" />
                <span className="hidden sm:inline">Balik Kamera</span>
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => navigate('/guru/absensi')}
                className="rounded-2xl border-slate-200 text-slate-600 font-bold text-xs gap-1.5 cursor-pointer hover:bg-slate-50"
              >
                <QrCode className="w-4 h-4 text-slate-500" />
                Mode QR
              </Button>

              {classStatus === 'SEDANG BERLANGSUNG' && (
                <Button
                  onClick={handleTutupKelas}
                  className="rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs gap-1.5 shadow-md shadow-red-600/20 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Selesai Absensi
                </Button>
              )}
            </div>
          </div>

        </div>

        {/* Right Column (4 cols): Realtime Sidebar & Student List */}
        <div className="lg:col-span-4 space-y-5">
          
          {/* Stats Summary Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Santri</p>
              <h3 className="text-2xl font-black text-slate-900 mt-1">{totalStudents}</h3>
              <p className="text-[10px] text-slate-500 font-semibold mt-0.5">{unrecordedCount} Belum Hadir</p>
            </div>

            <div className="bg-emerald-50/70 p-4 rounded-3xl border border-emerald-200 shadow-sm">
              <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Hadir</p>
              <h3 className="text-2xl font-black text-emerald-800 mt-1">{attendedCount}</h3>
              <p className="text-[10px] text-emerald-600 font-semibold mt-0.5">{attendanceRate}% Kehadiran</p>
            </div>
          </div>

          {/* Realtime Attendance List with Manual Override */}
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm text-slate-900">Daftar Kehadiran Santri</h4>
                <p className="text-[11px] text-slate-500 font-semibold">Klik nama untuk koreksi manual</p>
              </div>
              <span className="text-xs font-black text-[#5A29D6] bg-purple-50 px-2.5 py-1 rounded-full border border-purple-100">
                {attendedCount} / {totalStudents}
              </span>
            </div>

            {/* Scrollable list */}
            <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 p-2">
              {classStudents.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs font-bold">
                  Belum ada data santri untuk kelas ini.
                </div>
              ) : (
                classStudents.map((student) => {
                  const att = attendanceRecords.find(r => r.studentId === student.id);
                  const hasFace = enrolledFaceProfiles.some(f => f.studentId === student.id);

                  return (
                    <div
                      key={student.id}
                      onClick={() => setManualOverrideStudent(student)}
                      className="p-3 rounded-2xl hover:bg-slate-50/80 transition-all flex items-center justify-between gap-3 cursor-pointer group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center font-bold text-xs text-slate-600 shrink-0 border border-slate-200">
                          {student.photoUrl ? (
                            <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover rounded-full" />
                          ) : (
                            student.name.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <h5 className="font-bold text-xs text-slate-800 truncate group-hover:text-[#5A29D6] transition-colors">
                            {student.name}
                          </h5>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] text-slate-400 font-semibold">{student.id}</span>
                            {hasFace ? (
                              <span className="inline-flex items-center text-[9px] font-bold text-emerald-600">
                                &bull; Wajah Aktif
                              </span>
                            ) : (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEnrollingModalStudent(student);
                                }}
                                className="inline-flex items-center gap-0.5 text-[9px] font-bold text-purple-600 hover:underline"
                              >
                                &bull; <UserPlus className="w-2.5 h-2.5 inline" /> Daftar Wajah
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <div>
                        {att ? (
                          <div className="flex flex-col items-end">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              STATUS_CONFIG[att.status].soft
                            } ${STATUS_CONFIG[att.status].text}`}>
                              {STATUS_CONFIG[att.status].label}
                            </span>
                            <span className="text-[9px] text-slate-400 font-mono mt-0.5">
                              {att.time} {att.method === 'FACE_RECOGNITION' ? '• AI' : ''}
                            </span>
                          </div>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold text-slate-400 bg-slate-100 border border-slate-200">
                            Belum Hadir
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

        </div>

      </div>

      {/* ── Modal Manual Override Koreksi Kehadiran ── */}
      {manualOverrideStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="font-extrabold text-sm text-slate-900">Ubah Status Absensi</h4>
                <p className="text-xs text-slate-500 font-semibold">{manualOverrideStudent.name}</p>
              </div>
              <button
                onClick={() => setManualOverrideStudent(null)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih status kehadiran baru untuk santri ini. Perubahan akan disimpan secara manual dengan catatan audit.
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                onClick={() => handleManualOverride('H')}
                className="p-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4 text-emerald-600" />
                Hadir
              </button>
              <button
                onClick={() => handleManualOverride('I')}
                className="p-3 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                Izin
              </button>
              <button
                onClick={() => handleManualOverride('S')}
                className="p-3 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                Sakit
              </button>
              <button
                onClick={() => handleManualOverride('A')}
                className="p-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                Alfa
              </button>
            </div>

            <Button
              variant="outline"
              onClick={() => setManualOverrideStudent(null)}
              className="w-full rounded-xl text-slate-600 font-bold text-xs mt-2"
            >
              Batal
            </Button>
          </div>
        </div>
      )}

      {/* ── Modal Kalibrasi Threshold / Sensitivitas Model ── */}
      {showThresholdModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-[#5A29D6]" />
                <h4 className="font-extrabold text-base text-slate-900">Kalibrasi Pengenalan Wajah</h4>
              </div>
              <button
                onClick={() => setShowThresholdModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
              <p>
                Ambang batas Euclidean distance menentukan seberapa ketat sistem mencocokkan wajah santri dengan biometrik yang terdaftar.
              </p>

              <div className="bg-purple-50/60 border border-purple-100 p-4 rounded-2xl space-y-2">
                <div className="flex justify-between font-bold text-slate-800">
                  <span>Threshold Jarak Euclidean:</span>
                  <span className="font-mono text-[#5A29D6]">{distanceThreshold.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.35"
                  max="0.65"
                  step="0.01"
                  value={distanceThreshold}
                  onChange={(e) => setDistanceThreshold(parseFloat(e.target.value))}
                  className="w-full accent-[#5A29D6] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                  <span>0.35 (Sangat Ketat)</span>
                  <span>0.50 (Direkomendasikan)</span>
                  <span>0.65 (Lebih Longgar)</span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1.5 text-[11px]">
                <p className="font-bold text-slate-700 flex items-center gap-1">
                  <HelpCircle className="w-3.5 h-3.5 text-[#5A29D6]" /> Panduan Pengaturan:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-500">
                  <li><strong>Nilai lebih rendah (&lt; 0.45)</strong>: Mengurangi kemungkinan salah orang (false positive), namun butuh pencahayaan stabil.</li>
                  <li><strong>Nilai default (0.50)</strong>: Keseimbangan optimal untuk ruang kelas TPQ.</li>
                  <li><strong>Nilai lebih tinggi (&gt; 0.55)</strong>: Mudah mengenali santri di jarak lebih jauh, namun risiko salah orang sedikit meningkat.</li>
                </ul>
              </div>
            </div>

            <Button
              onClick={() => setShowThresholdModal(false)}
              className="w-full rounded-2xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white font-bold text-xs"
            >
              Terapkan Konfigurasi
            </Button>
          </div>
        </div>
      )}

      {/* ── Modal Face Enrollment Shortcut ── */}
      <FaceEnrollmentModal
        student={enrollingModalStudent}
        isOpen={!!enrollingModalStudent}
        onClose={() => setEnrollingModalStudent(null)}
      />

    </div>
  );
}
