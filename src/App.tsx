import { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { isNativeApp } from './lib/platform';
import { useFcmSync } from './lib/fcm';
import { AlertConfirmProvider } from './components/AlertConfirm';
import AppUpdateModal from './components/AppUpdateModal';
import ScrollToTop from './components/ScrollToTop';
import Login from './pages/Login';
import LandingPage from './pages/LandingPage';
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import GuruManagement from './pages/admin/GuruManagement';
import SantriManagement from './pages/admin/SantriManagement';
import KelasManagement from './pages/admin/KelasManagement';
import KalenderAkademik from './pages/admin/KalenderAkademik';
import RekapAbsensi from './pages/admin/RekapAbsensi';
import AuditLog from './pages/admin/AuditLog';
import Pengaturan from './pages/admin/Pengaturan';
import AbsensiAdmin from './pages/admin/AbsensiAdmin';
import GaleriManagement from './pages/admin/GaleriManagement';
import PembayaranAdmin from './pages/admin/PembayaranAdmin';
import SuratManagement from './pages/admin/SuratManagement';
import GuruLayout from './pages/guru/GuruLayout';
import GuruDashboard from './pages/guru/GuruDashboard';
import FirstLogin from './pages/guru/FirstLogin';
import AbsensiGuru from './pages/guru/Absensi';
import AbsensiWajahGuru from './pages/guru/AbsensiWajah';
import ProfilGuru from './pages/guru/Profil';
import SantriGuru from './pages/guru/Santri';
import KalenderGuru from './pages/guru/Kalender';
import UjianPage from './pages/guru/Ujian';
import RapotPage from './pages/guru/Rapot';
import MateriPage from './pages/guru/Materi';
import ParentLayout from './pages/parent/ParentLayout';
import ParentDashboard from './pages/parent/ParentDashboard';
import ParentKehadiran from './pages/parent/ParentKehadiran';
import ParentStatistik from './pages/parent/ParentStatistik';
import ParentProfil from './pages/parent/ParentProfil';
import ParentPembayaran from './pages/parent/ParentPembayaran';
import ParentRapot from './pages/parent/ParentRapot';
import ParentMateri from './pages/parent/ParentMateri';
import ParentKalender from './pages/parent/ParentKalender';
import StudentFirstLogin from './pages/student/StudentFirstLogin';
import StudentLayout from './pages/student/StudentLayout';
import StudentDashboard from './pages/student/StudentDashboard';
import StudentGameHub from './pages/student/StudentGameHub';
import IslamicRunnerGame from './pages/student/IslamicRunnerGame';
import SusunAyatGame from './pages/student/SusunAyatGame';
import HijaiyahAdventureGame from './pages/student/HijaiyahAdventureGame';
import StudentMateri from './pages/student/StudentMateri';
import StudentHafalan from './pages/student/StudentHafalan';
import StudentLatihan from './pages/student/StudentLatihan';
import StudentRapot from './pages/student/StudentRapot';
import StudentKalender from './pages/student/StudentKalender';
import StudentProfil from './pages/student/StudentProfil';
import ClassGroupChat from './components/ClassGroupChat';
import PesanPage from './pages/Pesan';

function NativeRouteBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    const handler = (e: Event) => {
      const path = (e as CustomEvent<string>).detail;
      if (path) navigate(path);
    };
    window.addEventListener('tpq-navigate', handler);
    return () => window.removeEventListener('tpq-navigate', handler);
  }, [navigate]);
  return null;
}

function App() {
  useFcmSync();
  const nativeApp = isNativeApp();
  const [showIntro, setShowIntro] = useState<boolean>(() => nativeApp);

  useEffect(() => {
    if (!showIntro) return;
    const timer = window.setTimeout(() => setShowIntro(false), 1600);
    return () => window.clearTimeout(timer);
  }, [showIntro]);

  if (nativeApp && typeof document !== 'undefined') {
    document.documentElement.classList.add('native-app');
  }

  return (
    <Router>
      <NativeRouteBridge />
      <ScrollToTop />
      <AlertConfirmProvider>
        <AppUpdateModal />
        <AnimatePresence>
          {showIntro && (
            <motion.div
              key="tpq-intro-splash"
              initial={{ x: 0 }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
              onClick={() => setShowIntro(false)}
              className="fixed inset-0 z-[100] bg-white overflow-hidden"
            >
              <img
                src="/intro.jpeg"
                alt="TPQ Nurul Karomah"
                className="w-full h-full object-cover object-center select-none"
              />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="min-h-screen bg-background text-foreground">
          <Routes>
            <Route path="/" element={nativeApp ? <Navigate to="/login" replace /> : <LandingPage />} />
            <Route path="/login" element={<Login />} />
          
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="guru" element={<GuruManagement />} />
              <Route path="santri" element={<SantriManagement />} />
              <Route path="kelas" element={<KelasManagement />} />
              <Route path="kalender" element={<KalenderAkademik />} />
              <Route path="ujian" element={<UjianPage />} />
              <Route path="rapot" element={<RapotPage />} />
              <Route path="materi" element={<MateriPage />} />
              <Route path="surat" element={<SuratManagement />} />
              <Route path="pesan" element={<PesanPage />} />
              <Route path="absensi" element={<AbsensiAdmin />} />
              <Route path="rekap" element={<RekapAbsensi />} />
              <Route path="audit" element={<AuditLog />} />
              <Route path="pengaturan" element={<Pengaturan />} />
              <Route path="galeri" element={<GaleriManagement />} />
              <Route path="pembayaran" element={<PembayaranAdmin />} />
              <Route path="*" element={<div className="p-4">Halaman belum tersedia</div>} />
            </Route>
          
          <Route path="/guru/first-login" element={<FirstLogin />} />
          <Route path="/guru" element={<GuruLayout />}>
            <Route index element={<GuruDashboard />} />
            <Route path="santri" element={<SantriGuru />} />
            <Route path="absensi" element={<AbsensiGuru />} />
            <Route path="absensi/scan" element={<AbsensiWajahGuru />} />
            <Route path="kalender" element={<KalenderGuru />} />
            <Route path="ujian" element={<UjianPage />} />
            <Route path="rapot" element={<RapotPage />} />
            <Route path="materi" element={<MateriPage />} />
            <Route path="pesan" element={<PesanPage />} />
            <Route path="rekap" element={<RekapAbsensi />} />
            <Route path="profil" element={<ProfilGuru />} />
            <Route path="*" element={<div className="p-4">Halaman belum tersedia</div>} />
          </Route>
          
          <Route path="/orang-tua" element={<ParentLayout />}>
            <Route index element={<ParentDashboard />} />
            <Route path="kehadiran" element={<ParentKehadiran />} />
            <Route path="statistik" element={<ParentStatistik />} />
            <Route path="profil" element={<ParentProfil />} />
            <Route path="pembayaran" element={<ParentPembayaran />} />
            <Route path="rapot" element={<ParentRapot />} />
            <Route path="materi" element={<ParentMateri />} />
            <Route path="kalender" element={<ParentKalender />} />
            <Route path="pesan" element={<PesanPage />} />
            <Route path="*" element={<div className="p-4">Halaman belum tersedia</div>} />
          </Route>

          <Route path="/santri/ganti-password" element={<StudentFirstLogin />} />
          <Route path="/santri" element={<StudentLayout />}>
            <Route index element={<StudentDashboard />} />
            <Route path="game" element={<StudentGameHub />} />
            <Route path="game/lari-islami" element={<IslamicRunnerGame />} />
            <Route path="game/susun-ayat" element={<SusunAyatGame />} />
            <Route path="game/hijaiyah-3d" element={<HijaiyahAdventureGame />} />
            <Route path="materi" element={<StudentMateri />} />
            <Route path="chat" element={<ClassGroupChat showHeader />} />
            <Route path="kalender" element={<StudentKalender />} />
            <Route path="profil" element={<StudentProfil />} />
            <Route path="hafalan" element={<StudentHafalan />} />
            <Route path="latihan" element={<StudentLatihan />} />
            <Route path="rapot" element={<StudentRapot />} />
            <Route path="*" element={<div className="p-4">Halaman belum tersedia</div>} />
          </Route>
          <Route path="*" element={nativeApp ? <Navigate to="/login" replace /> : <LandingPage />} />
        </Routes>
        </div>
      </AlertConfirmProvider>
    </Router>
  );
}

export default App;
