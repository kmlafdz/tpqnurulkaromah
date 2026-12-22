import { useState, useEffect, useRef } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { 
  X, Camera, CheckCircle2, AlertTriangle, Trash2, 
  RotateCcw, Sparkles, ShieldCheck, User, VideoOff,
  SwitchCamera
} from '@/components/VadivamIcons';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { ensureAttendancePermissions } from '@/lib/nativePermissions';
import {
  loadFaceRecognitionModels,
  detectSingleFaceForEnrollment,
  descriptorsToStrings,
  computeCentroidDescriptor,
} from '@/lib/faceRecognition';
import type { FaceQualityCheck } from '@/lib/faceRecognition';

interface StudentProps {
  id: string; // NIS
  name: string;
  className: string;
  photoUrl?: string;
}

interface FaceEnrollmentModalProps {
  student: StudentProps | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

interface CapturedSample {
  pose: 'FRONT' | 'LEFT' | 'RIGHT';
  descriptor: Float32Array;
  previewUrl: string;
}

// Gentle audio shutter feedback using Web Audio API
const playShutterSound = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch (e) {
    // Ignore audio autoplay restrictions
  }
};

export default function FaceEnrollmentModal({
  student,
  isOpen,
  onClose,
  onSuccess
}: FaceEnrollmentModalProps) {
  const { showAlert, showConfirm } = useAlertConfirm();

  const [loadingModels, setLoadingModels] = useState(true);
  const [existingProfile, setExistingProfile] = useState<any>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  // Camera states
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  // Quality & detection state
  const [quality, setQuality] = useState<FaceQualityCheck | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [flashEffect, setFlashEffect] = useState(false);

  // Captured samples (Aim for 3: Front, Left, Right)
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const samplesRef = useRef<CapturedSample[]>([]);
  samplesRef.current = samples;

  const [saving, setSaving] = useState(false);
  const [autoStatusText, setAutoStatusText] = useState<string>('');

  // Auto-capture stability trackers
  const isCapturingRef = useRef(false);
  const autoSavedRef = useRef(false);
  const stablePoseRef = useRef<{ pose: 'FRONT' | 'LEFT' | 'RIGHT' | null; count: number }>({ pose: null, count: 0 });

  const TARGET_POSES: Array<{ pose: 'FRONT' | 'LEFT' | 'RIGHT'; label: string; desc: string }> = [
    { pose: 'FRONT', label: 'Menghadap Lurus', desc: 'Arahkan wajah lurus ke tengah kamera' },
    { pose: 'LEFT', label: 'Menoleh Sedikit ke Kiri', desc: 'Putar wajah sedikit ke arah kiri Anda' },
    { pose: 'RIGHT', label: 'Menoleh Sedikit ke Kanan', desc: 'Putar wajah sedikit ke arah kanan Anda' }
  ];

  // Helper to determine which pose is next
  const hasFront = samples.some(s => s.pose === 'FRONT');
  const hasLeft = samples.some(s => s.pose === 'LEFT');
  const hasRight = samples.some(s => s.pose === 'RIGHT');

  const getNextNeededPose = (): 'FRONT' | 'LEFT' | 'RIGHT' | null => {
    if (!hasFront) return 'FRONT';
    if (!hasLeft) return 'LEFT';
    if (!hasRight) return 'RIGHT';
    return null;
  };

  const nextNeededPose = getNextNeededPose();

  // 1. Enumerate Available Video Devices
  const loadDevices = async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devList = await navigator.mediaDevices.enumerateDevices();
      const videoDevs = devList.filter(d => d.kind === 'videoinput');
      setAvailableDevices(videoDevs);
    } catch (e) {
      console.warn('Could not enumerate video devices:', e);
    }
  };

  // 2. Check existing face profile in Firestore
  useEffect(() => {
    if (!isOpen || !student) return;

    let isMounted = true;
    setLoadingProfile(true);

    const checkExisting = async () => {
      try {
        const snap = await getDoc(doc(db, 'face_profiles', student.id));
        if (isMounted) {
          if (snap.exists()) {
            setExistingProfile(snap.data());
          } else {
            setExistingProfile(null);
          }
        }
      } catch (err) {
        console.error('Error fetching face profile:', err);
      } finally {
        if (isMounted) setLoadingProfile(false);
      }
    };

    checkExisting();
    return () => { isMounted = false; };
  }, [isOpen, student]);

  // 3. Load Models
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setLoadingModels(true);

    loadFaceRecognitionModels()
      .then(() => {
        if (isMounted) setLoadingModels(false);
      })
      .catch((err) => {
        console.error(err);
        if (isMounted) {
          setLoadingModels(false);
          setCameraError('Gagal memuat model biometrik wajah.');
        }
      });

    return () => { isMounted = false; };
  }, [isOpen]);

  // 4. Start Camera Feed
  const startCamera = async (overrideDeviceId?: string, overrideFacingMode?: 'user' | 'environment') => {
    setCameraError(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }

      const activeFacing = overrideFacingMode || facingMode;
      const activeDevId = overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;

      const videoConstraints: MediaTrackConstraints = activeDevId
        ? { deviceId: { exact: activeDevId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { facingMode: activeFacing, width: { ideal: 640 }, height: { ideal: 480 } };

      await ensureAttendancePermissions({ camera: true });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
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

      // Re-query devices now that camera permission has been granted
      loadDevices();
    } catch (err: any) {
      console.error('Failed to start enrollment camera:', err);
      setCameraError('Kamera tidak dapat diakses. Pastikan izin kamera aktif pada browser.');
      setCameraActive(false);
    }
  };

  // 5. Toggle / Switch Camera
  const handleToggleCamera = async () => {
    if (availableDevices.length > 1) {
      // Cycle to the next available camera device
      const currentIdx = availableDevices.findIndex(d => d.deviceId === selectedDeviceId);
      const nextIdx = (currentIdx + 1) % availableDevices.length;
      const nextDev = availableDevices[nextIdx];
      setSelectedDeviceId(nextDev.deviceId);
      
      const isBack = /back|rear|belakang|environment/i.test(nextDev.label);
      const newFacing = isBack ? 'environment' : 'user';
      setFacingMode(newFacing);
      await startCamera(nextDev.deviceId, newFacing);
    } else {
      // Toggle facingMode between front and back
      const nextFacing = facingMode === 'user' ? 'environment' : 'user';
      setFacingMode(nextFacing);
      setSelectedDeviceId('');
      await startCamera('', nextFacing);
    }
  };

  // 6. Stop Camera Feed
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (isOpen && !loadingModels && !existingProfile) {
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, loadingModels, existingProfile]);

  // 7. Auto-Capture Face Sample Handler
  const captureSample = (pose: 'FRONT' | 'LEFT' | 'RIGHT', detectionResult: any) => {
    if (!videoRef.current || isCapturingRef.current) return;

    isCapturingRef.current = true;

    // Flash animation and audio cue
    setFlashEffect(true);
    playShutterSound();
    setTimeout(() => setFlashEffect(false), 260);

    // Create a square cropped avatar preview from the face box
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx && videoRef.current) {
      const box = detectionResult.detection?.box;
      if (box) {
        const padX = box.width * 0.25;
        const padY = box.height * 0.35;
        const sx = Math.max(0, box.x - padX);
        const sy = Math.max(0, box.y - padY);
        const sw = Math.min(videoRef.current.videoWidth - sx, box.width + padX * 2);
        const sh = Math.min(videoRef.current.videoHeight - sy, box.height + padY * 2);
        ctx.drawImage(videoRef.current, sx, sy, sw, sh, 0, 0, 240, 240);
      } else {
        ctx.drawImage(videoRef.current, 0, 0, 240, 240);
      }
    }
    const previewUrl = canvas.toDataURL('image/jpeg', 0.85);

    const newSample: CapturedSample = {
      pose,
      descriptor: detectionResult.descriptor,
      previewUrl
    };

    const updatedSamples = [...samplesRef.current.filter(s => s.pose !== pose), newSample];
    setSamples(updatedSamples);
    samplesRef.current = updatedSamples;

    // Check if we now have all 3 poses: FRONT, LEFT, and RIGHT
    const complete = 
      updatedSamples.some(s => s.pose === 'FRONT') &&
      updatedSamples.some(s => s.pose === 'LEFT') &&
      updatedSamples.some(s => s.pose === 'RIGHT');

    if (complete) {
      setAutoStatusText('✓ 3 Posisi Wajah Lengkap! Menyimpan otomatis ke database...');
      if (!autoSavedRef.current) {
        autoSavedRef.current = true;
        setTimeout(() => {
          handleSaveProfile(updatedSamples);
        }, 700);
      }
    } else {
      setAutoStatusText(`Posisi ${pose} tersimpan!`);
      // Brief pause before capturing next pose
      setTimeout(() => {
        isCapturingRef.current = false;
        setAutoStatusText('');
      }, 700);
    }
  };

  // 8. Real-time Face Detection Loop with Auto-Capture
  useEffect(() => {
    if (!cameraActive || !videoRef.current || loadingModels || existingProfile) return;

    let animFrame: number;
    let isProcessing = false;

    const detectLoop = async () => {
      if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) {
        animFrame = requestAnimationFrame(detectLoop);
        return;
      }

      if (!isProcessing && !isCapturingRef.current && samplesRef.current.length < 3) {
        isProcessing = true;
        try {
          const { detection, quality } = await detectSingleFaceForEnrollment(videoRef.current);
          setQuality(quality);

          if (detection && quality && quality.isValid) {
            const detectedPose = quality.pose;
            const alreadyHasPose = samplesRef.current.some(s => s.pose === detectedPose);

            if ((detectedPose === 'FRONT' || detectedPose === 'LEFT' || detectedPose === 'RIGHT') && !alreadyHasPose) {
              // Stability counter: hold pose for at least 2 consecutive frames (~350ms)
              if (stablePoseRef.current.pose === detectedPose) {
                stablePoseRef.current.count += 1;
              } else {
                stablePoseRef.current = { pose: detectedPose, count: 1 };
              }

              if (stablePoseRef.current.count >= 2) {
                stablePoseRef.current = { pose: null, count: 0 };
                captureSample(detectedPose, detection);
              }
            } else {
              stablePoseRef.current = { pose: null, count: 0 };
            }
          } else {
            stablePoseRef.current = { pose: null, count: 0 };
          }
        } catch (e) {
          // ignore detection frame error
        } finally {
          isProcessing = false;
        }
      }

      // Check again after 180ms
      setTimeout(() => {
        animFrame = requestAnimationFrame(detectLoop);
      }, 180);
    };

    detectLoop();

    return () => {
      cancelAnimationFrame(animFrame);
    };
  }, [cameraActive, loadingModels, existingProfile]);

  // 9. Manual Capture Sample Button (Fallback)
  const handleManualCapture = async () => {
    if (!videoRef.current || isDetecting || isCapturingRef.current) return;

    setIsDetecting(true);
    try {
      const { detection, quality } = await detectSingleFaceForEnrollment(videoRef.current);

      if (!detection || !quality || !quality.isValid) {
        await showAlert(
          'Wajah Belum Sesuai',
          quality?.reason || 'Wajah tidak terdeteksi secara optimal. Mohon hadapkan wajah ke tengah oval kamera.',
          'warning'
        );
        return;
      }

      const poseToAssign = nextNeededPose || quality.pose !== 'UNKNOWN' ? (quality.pose as 'FRONT' | 'LEFT' | 'RIGHT') : 'FRONT';
      captureSample(poseToAssign, detection);
    } catch (err) {
      console.error('Error capturing face sample:', err);
      await showAlert('Kesalahan', 'Gagal memproses sampel wajah.', 'error');
    } finally {
      setIsDetecting(false);
    }
  };

  // 10. Reset Captured Samples
  const handleResetSamples = () => {
    setSamples([]);
    samplesRef.current = [];
    isCapturingRef.current = false;
    autoSavedRef.current = false;
    setAutoStatusText('');
  };

  // 11. Save Face Profile to Firestore (Auto or Manual)
  const handleSaveProfile = async (samplesToSave = samplesRef.current) => {
    if (!student || samplesToSave.length === 0 || saving) return;

    setSaving(true);
    try {
      const rawDescriptors = samplesToSave.map(s => s.descriptor);
      const centroid = computeCentroidDescriptor(rawDescriptors);
      const descriptorsWithCentroid = centroid ? [...rawDescriptors, centroid] : rawDescriptors;
      const descriptorsEncoded = descriptorsToStrings(descriptorsWithCentroid);
      const frontSample = samplesToSave.find(s => s.pose === 'FRONT') || samplesToSave[0];
      const thumbnailPhotoUrl = frontSample?.previewUrl || '';

      console.log('[FaceEnrollment] Saving face profile for:', student.id, 'samples:', samplesToSave.length);

      // Save biometrics to face_profiles collection
      await setDoc(doc(db, 'face_profiles', student.id), {
        id: student.id,
        studentId: student.id,
        studentName: student.name,
        className: student.className,
        descriptors: descriptorsEncoded,
        sampleCount: samplesToSave.length,
        photoUrl: thumbnailPhotoUrl,
        samples: samplesToSave.map(s => ({ pose: s.pose, previewUrl: s.previewUrl })),
        modelVersion: 'face-api-1.7.15-ssd-landmark68-128d-v2',
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
        createdAt: existingProfile?.createdAt || new Date().toISOString(),
        timestamp: serverTimestamp()
      });

      // Also update student document avatar if not set
      try {
        const studentRef = doc(db, 'students', student.id);
        const sSnap = await getDoc(studentRef);
        if (sSnap.exists()) {
          const sData = sSnap.data();
          if (!sData.photoUrl && thumbnailPhotoUrl) {
            await setDoc(studentRef, { photoUrl: thumbnailPhotoUrl }, { merge: true });
          }
        }
      } catch (err) {
        console.warn('Could not update student avatar:', err);
      }

      console.log('[FaceEnrollment] ✓ Face profile saved successfully for:', student.id);

      await showAlert(
        'Registrasi Wajah Berhasil',
        `Biometrik wajah santri ${student.name} berhasil disimpan otomatis (Depan, Kiri, Kanan).`,
        'success'
      );

      stopCamera();
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error('[FaceEnrollment] Error saving face profile:', err);
      const errorMsg = err?.code === 'permission-denied'
        ? 'Akses ditolak oleh Firestore. Pastikan Anda login sebagai Guru atau Admin.'
        : err?.message
        ? `Kesalahan: ${err.message}`
        : 'Terjadi kesalahan saat menyimpan biometrik ke database.';
      await showAlert('Gagal Menyimpan', errorMsg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // 12. Revoke / Delete Biometric Profile
  const handleDeleteProfile = async () => {
    if (!student) return;

    const ok = await showConfirm(
      'Hapus Data Wajah?',
      `Apakah Anda yakin ingin menghapus data biometrik wajah ${student.name}? Santri ini tidak akan dapat diabsen menggunakan scan wajah sampai didaftarkan kembali.`,
      { confirmText: 'Hapus Biometrik', isDestructive: true }
    );

    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'face_profiles', student.id));
      setExistingProfile(null);
      handleResetSamples();
      await showAlert('Berhasil', 'Data wajah santri berhasil dihapus.', 'success');
      startCamera();
      if (onSuccess) onSuccess();
    } catch (err) {
      console.error('Error deleting face profile:', err);
      await showAlert('Kesalahan', 'Gagal menghapus profil wajah.', 'error');
    }
  };

  if (!isOpen || !student) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden flex flex-col my-auto border border-slate-100">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-[#2E0B85]/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">Registrasi Wajah Santri</h3>
              <p className="text-xs text-slate-500 font-semibold">
                {student.name} &bull; <span className="font-mono text-[#5A29D6] font-bold">{student.id}</span>
              </p>
            </div>
          </div>
          <button
            onClick={() => { stopCamera(); onClose(); }}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">

          {/* If Student Already Has Registered Face Profile */}
          {loadingProfile ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-8 h-8 rounded-full border-3 border-[#5A29D6] border-t-transparent animate-spin" />
              <p className="text-xs font-bold">Memeriksa data biometrik...</p>
            </div>
          ) : existingProfile && !cameraActive ? (
            <div className="bg-emerald-50/60 border border-emerald-200 rounded-3xl p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div>
                <h4 className="font-extrabold text-slate-900 text-lg">Wajah Telah Terdaftar</h4>
                <p className="text-xs text-slate-600 font-medium mt-1">
                  Santri ini sudah memiliki {existingProfile.sampleCount || 3} sampel biometrik aktif yang siap digunakan untuk absensi otomatis.
                </p>
                <div className="mt-3 inline-flex items-center gap-2 bg-white px-3 py-1 rounded-full text-[11px] font-bold text-slate-600 border border-slate-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Status: AKTIF ({existingProfile.modelVersion || 'Tiny-Face'})
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={handleDeleteProfile}
                  className="flex-1 rounded-xl text-red-600 border-red-200 hover:bg-red-50 font-bold text-xs cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 mr-1.5" />
                  Hapus Data Wajah
                </Button>
                <Button
                  onClick={() => { setExistingProfile(null); startCamera(); }}
                  className="flex-1 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white font-bold text-xs cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 mr-1.5" />
                  Daftarkan Ulang
                </Button>
              </div>
            </div>
          ) : (
            /* Enrollment Camera Flow */
            <div className="space-y-4">
              
              {/* Target Instruction Banner with Auto-detect Badge */}
              <div className="bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-100 p-3.5 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#5A29D6] text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {Math.min(samples.length + 1, 3)}
                  </span>
                  <div>
                    <h5 className="font-bold text-slate-900 text-xs">
                      {nextNeededPose === 'FRONT' && 'Langkah 1: Menghadap LURUS'}
                      {nextNeededPose === 'LEFT' && 'Langkah 2: Menoleh Sedikit ke KIRI'}
                      {nextNeededPose === 'RIGHT' && 'Langkah 3: Menoleh Sedikit ke KANAN'}
                      {!nextNeededPose && '3 Posisi Lengkap!'}
                    </h5>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {nextNeededPose === 'FRONT' && 'Arahkan wajah lurus ke tengah kamera'}
                      {nextNeededPose === 'LEFT' && 'Putar kepala sedikit ke kiri, tahan sejenak'}
                      {nextNeededPose === 'RIGHT' && 'Putar kepala sedikit ke kanan, tahan sejenak'}
                      {!nextNeededPose && 'Data sedang otomatis disimpan ke sistem...'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full text-[10px] font-bold border border-emerald-200 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Auto-Capture
                </div>
              </div>

              {/* Live Video Camera with Guide and Switch Button */}
              <div className="relative rounded-3xl overflow-hidden aspect-[4/3] bg-slate-950 flex items-center justify-center shadow-inner">
                
                {/* Switch Camera Button (Top Right) */}
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  disabled={!cameraActive}
                  className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white text-xs font-semibold backdrop-blur-md border border-white/20 transition-all cursor-pointer shadow-lg active:scale-95 disabled:opacity-40"
                  title="Ganti Kamera Depan / Belakang"
                >
                  <SwitchCamera className="w-4 h-4 text-purple-300" />
                  <span>Ganti Kamera</span>
                </button>

                {/* Shutter White Flash Effect */}
                {flashEffect && (
                  <div className="absolute inset-0 bg-white z-20 pointer-events-none transition-opacity duration-200 opacity-90 animate-out fade-out" />
                )}

                {cameraError ? (
                  <div className="p-6 text-center text-white space-y-3">
                    <VideoOff className="w-10 h-10 text-red-400 mx-auto" />
                    <p className="text-xs text-red-200 font-medium">{cameraError}</p>
                    <Button onClick={() => startCamera()} size="sm" className="bg-white text-slate-900 font-bold rounded-xl text-xs cursor-pointer">
                      Coba Lagi
                    </Button>
                  </div>
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className={`w-full h-full object-cover transition-transform duration-300 ${
                        facingMode === 'user' ? 'transform -scale-x-100' : ''
                      }`}
                    />

                    {/* Oval Face Guide Overlay */}
                    <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                      <div 
                        className={`w-48 h-64 rounded-[50%] border-2 transition-all duration-300 shadow-[0_0_50px_rgba(0,0,0,0.5)] ${
                          quality?.isValid 
                            ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_40px_rgba(52,211,153,0.3)]' 
                            : 'border-white/50 bg-black/20'
                        }`}
                      />
                      
                      {/* Quality Feedback Pill */}
                      <div className="absolute bottom-3 inset-x-4 flex justify-center">
                        {autoStatusText ? (
                          <div className="px-4 py-1.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white flex items-center gap-1.5 shadow-lg animate-pulse">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {autoStatusText}
                          </div>
                        ) : quality ? (
                          <div className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 shadow-md ${
                            quality.isValid 
                              ? 'bg-emerald-600 text-white' 
                              : 'bg-amber-600 text-white'
                          }`}>
                            {quality.isValid ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Pose: {quality.pose === 'FRONT' ? 'Lurus (Depan)' : quality.pose === 'LEFT' ? 'Menoleh Kiri' : 'Menoleh Kanan'} &bull; Tahan posisi...
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {quality.reason || 'Posisikan wajah di dalam oval'}
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="px-3 py-1 rounded-full text-[11px] font-bold bg-black/60 text-white flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-spin" />
                            Mendeteksi posisi wajah...
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Progress Cards of 3 Samples (FRONT, LEFT, RIGHT) */}
              <div className="grid grid-cols-3 gap-2.5">
                {TARGET_POSES.map((t) => {
                  const sample = samples.find(s => s.pose === t.pose);
                  const isCurrentTarget = nextNeededPose === t.pose;
                  return (
                    <div
                      key={t.pose}
                      className={`p-2 rounded-2xl border text-center transition-all flex flex-col items-center justify-between min-h-[92px] ${
                        sample 
                          ? 'border-emerald-300 bg-emerald-50/60 shadow-xs' 
                          : isCurrentTarget 
                          ? 'border-[#5A29D6] bg-purple-50/50 ring-2 ring-[#5A29D6]/20' 
                          : 'border-slate-100 bg-slate-50 opacity-60'
                      }`}
                    >
                      <span className="text-[10px] font-bold text-slate-700 line-clamp-1">
                        {t.label}
                      </span>
                      {sample ? (
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden border border-emerald-400 shadow-sm mt-1">
                          <img 
                            src={sample.previewUrl} 
                            alt={t.pose} 
                            className="w-full h-full object-cover" 
                          />
                          <CheckCircle2 className="absolute top-0.5 right-0.5 w-3.5 h-3.5 text-emerald-600 bg-white rounded-full shadow-xs" />
                        </div>
                      ) : (
                        <div className="w-11 h-11 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-slate-400 mt-1">
                          <User className="w-4 h-4" />
                        </div>
                      )}
                      <span className={`text-[9px] font-black uppercase mt-1 ${sample ? 'text-emerald-700' : isCurrentTarget ? 'text-[#5A29D6]' : 'text-slate-400'}`}>
                        {sample ? '✓ Berhasil' : isCurrentTarget ? 'Deteksi...' : 'Menunggu'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2.5 pt-1">
                {samples.length < 3 ? (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => { stopCamera(); onClose(); }}
                      className="flex-1 rounded-xl text-slate-600 font-bold text-xs cursor-pointer"
                    >
                      Batal
                    </Button>
                    <Button
                      onClick={handleManualCapture}
                      disabled={isDetecting || !cameraActive || !quality?.isValid}
                      className="flex-[2] gap-1.5 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white font-bold text-xs shadow-md shadow-[#5A29D6]/20 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" />
                      {isDetecting ? 'Memproses...' : 'Ambil Manual (Klik)'}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      onClick={handleResetSamples}
                      disabled={saving}
                      className="flex-1 rounded-xl text-slate-600 font-bold text-xs cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 mr-1.5" />
                      Ulangi
                    </Button>
                    <Button
                      onClick={() => handleSaveProfile()}
                      disabled={saving}
                      className="flex-[2] gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {saving ? 'Menyimpan Biometrik...' : 'Simpan Sekarang'}
                    </Button>
                  </>
                )}
              </div>

            </div>
          )}

        </div>

      </div>
    </div>
    </ModalPortal>
  );
}
