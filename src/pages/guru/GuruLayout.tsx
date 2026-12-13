import React from 'react';
import { Outlet, useOutlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuthStore } from '@/store/authStore';
import { isNativeApp } from '@/lib/platform';
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  FileBarChart,
  UserCircle,
  LogOut,
  ScanFace,
  QrCode,
  ClipboardList,
  Award,
  Lock,
  BookOpen,
  MessageCircle,
  ArrowLeft,
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { autoCloseExpiredSessions } from '@/lib/sessionHelper';
import { findRunningExamPeriod, type ExamPeriod } from '@/lib/examTypes';
import { useRequireFirebaseAuth, getHomePathForRole } from '@/lib/authHelper';
import AccountSwitcher from '@/components/AccountSwitcher';
import GuruDashboard from './GuruDashboard';

const GURU_PRIMARY_PATHS = new Set([
  '/guru',
  '/guru/absensi',
  '/guru/pesan',
  '/guru/kalender',
  '/guru/profil',
]);

const GURU_SUBPAGE_TITLES: Record<string, string> = {
  '/guru/absensi/scan': 'Scan Wajah AI',
  '/guru/santri': 'Data Santri',
  '/guru/ujian': 'Bank Soal & Ujian',
  '/guru/rapot': 'Rapot Santri',
  '/guru/materi': 'Materi Belajar',
  '/guru/rekap': 'Rekap Absensi',
};

function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = React.useState(outlet);
  return frozen;
}

function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

export default function GuruLayout() {
  const { userData, logout, isHydrated } = useAuthStore();
  const { showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [teacherProfile, setTeacherProfile] = React.useState<{ name: string; photoUrl?: string } | null>(null);
  const [isExamPeriodActive, setIsExamPeriodActive] = React.useState<boolean>(false);
  const [unreadMessages, setUnreadMessages] = React.useState<number>(0);

  const handleInvalidAuthSession = React.useCallback(() => {
    logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  useRequireFirebaseAuth(isHydrated, userData, handleInvalidAuthSession);

  React.useEffect(() => {
    if (!isHydrated) return;
    if (!userData) {
      if (location.pathname.startsWith('/guru')) {
        navigate('/login', { replace: true });
      }
      return;
    }
    if (userData.role !== 'teacher') {
      navigate('/login', { replace: true });
      return;
    }
    if (userData?.isFirstLogin) {
      navigate('/guru/first-login', { replace: true });
    }
  }, [userData, navigate, isHydrated, location.pathname]);

  React.useEffect(() => {
    if (isHydrated && userData) {
      autoCloseExpiredSessions();
    }
  }, [isHydrated, userData]);

  React.useEffect(() => {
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

  React.useEffect(() => {
    if (!isHydrated || !userData?.username) return;
    if (location.pathname === '/guru/pesan') {
      setUnreadMessages(0);
      return;
    }
    const unsub = onSnapshot(collection(db, 'group_messages'), (snap) => {
      const lastRead = localStorage.getItem(`tpq_group_last_read_${userData.username}`) || '';
      let total = 0;
      snap.forEach((d) => {
        const data = d.data();
        if (data.senderId !== userData.username && (!lastRead || (data.createdAt || '') > lastRead)) {
          total++;
        }
      });
      setUnreadMessages(total);
    });
    return () => unsub();
  }, [userData?.username, isHydrated, location.pathname]);

  React.useEffect(() => {
    if (!userData?.username) return;
    const unsubscribe = onSnapshot(
      doc(db, 'teachers', userData.username),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setTeacherProfile({ name: data.name || userData.username, photoUrl: data.photoUrl });
        }
      },
      (error) => {
        console.error('Error listening to teacher profile in GuruLayout:', error);
      }
    );
    return () => unsubscribe();
  }, [userData]);

  const handleLogout = async () => {
    const ok = await showConfirm(
      'Konfirmasi Keluar',
      'Apakah Anda yakin ingin keluar dari aplikasi?',
      { confirmText: 'Keluar', isDestructive: true }
    );
    if (ok) {
      const nextActive = logout();
      if (nextActive) {
        navigate(getHomePathForRole(nextActive.role), { replace: true });
      } else {
        navigate(isNativeApp() ? '/login' : '/', { replace: true });
      }
    }
  };

  // Full desktop sidebar items (unchanged)
  const navItems = [
    { name: 'Dashboard', path: '/guru', icon: LayoutDashboard, exact: true },
    { name: 'Scan Wajah AI', path: '/guru/absensi/scan', icon: ScanFace },
    { name: 'Absensi QR', path: '/guru/absensi', icon: QrCode },
    { name: 'Santri', path: '/guru/santri', icon: Users },
    { name: 'Kalender', path: '/guru/kalender', icon: CalendarDays },
    { name: 'Ujian', path: '/guru/ujian', icon: ClipboardList },
    { name: 'Rapot', path: '/guru/rapot', icon: Award },
    { name: 'Materi', path: '/guru/materi', icon: BookOpen },
    { name: 'Pesan', path: '/guru/pesan', icon: MessageCircle },
    { name: 'Rekap', path: '/guru/rekap', icon: FileBarChart },
    { name: 'Profil', path: '/guru/profil', icon: UserCircle },
  ];

  // Mobile bottom navigation (5 primary tabs, matching Wali Santri style)
  const mobileBottomNav = [
    { name: 'Beranda', path: '/guru', icon: LayoutDashboard, exact: true, badge: 0 },
    { name: 'Absensi', path: '/guru/absensi', icon: QrCode, exact: false, badge: 0 },
    { name: 'Pesan', path: '/guru/pesan', icon: MessageCircle, exact: false, badge: unreadMessages },
    { name: 'Kalender', path: '/guru/kalender', icon: CalendarDays, exact: false, badge: 0 },
    { name: 'Profil', path: '/guru/profil', icon: UserCircle, exact: false, badge: 0 },
  ];

  const isMobileSubpage = isMobile && !GURU_PRIMARY_PATHS.has(location.pathname);
  const subpageTitle = GURU_SUBPAGE_TITLES[location.pathname] || 'Menu Guru';
  const isFullBleedMobile =
    location.pathname === '/guru' ||
    location.pathname === '/guru/pesan' ||
    location.pathname === '/guru/profil' ||
    isMobileSubpage;

  return (
    <div className="h-dvh bg-gray-50 flex flex-col md:flex-row overflow-hidden relative">
      {/* Desktop Persistent Sidebar (hidden on mobile) */}
      <aside className="hidden md:flex w-64 bg-gradient-to-b from-[#2E0B85] to-[#1A0652] text-white z-40 flex-col justify-between border-r border-[#2E0B85]/20 h-screen shrink-0">
        {/* Logo & Header */}
        <div className="p-6 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <img src="/logo_tpq.png" alt="Logo" className="w-10 h-10 object-contain drop-shadow-sm" />
            <div>
              <h2 className="font-extrabold text-white text-sm tracking-wider leading-none">TPQ Guru</h2>
              <p className="text-[10px] text-emerald-400 font-bold tracking-widest mt-1 uppercase">Panel Pengajar</p>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
          {navItems.map((item) => (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.exact}
              className={({ isActive }) => `
                flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-200 group
                ${isActive
                  ? 'bg-white/10 text-emerald-400 font-semibold border-l-4 border-emerald-500 shadow-sm pl-3'
                  : 'text-white/70 hover:bg-white/5 hover:text-white pl-4'
                }
              `}
            >
              <item.icon className="w-5 h-5 transition-transform group-hover:scale-110" />
              <span className="text-sm font-medium flex-1">{item.name}</span>
              {item.path === '/guru/ujian' && (
                isExamPeriodActive ? (
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    Aktif
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/10 text-white/60">
                    <Lock className="w-2.5 h-2.5" />
                    Tutup
                  </span>
                )
              )}
              {item.path === '/guru/pesan' && unreadMessages > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[10px] font-black flex items-center justify-center">
                  {unreadMessages}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* User Info & Logout */}
        <div className="p-4 border-t border-white/10 bg-black/10 backdrop-blur-sm shrink-0">
          <div className="mb-4 px-3 flex items-center gap-3">
            {teacherProfile?.photoUrl ? (
              <img src={teacherProfile.photoUrl} alt={teacherProfile.name} className="w-10 h-10 rounded-full object-cover border border-emerald-500/30" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-extrabold shadow-inner">
                {(teacherProfile?.name || userData?.username || 'G').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-sm text-white truncate">{teacherProfile?.name || userData?.username || 'Guru'}</p>
              <p className="text-[10px] text-emerald-400 font-semibold tracking-wider uppercase">Pengajar / Guru</p>
            </div>
          </div>
          <div className="mb-3">
            <AccountSwitcher variant="sidebar" />
          </div>
          <button
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-red-300 hover:text-red-100 hover:bg-red-500/10 transition-colors font-semibold text-sm cursor-pointer"
            onClick={handleLogout}
          >
            <LogOut className="w-5 h-5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 overflow-y-auto overflow-x-hidden no-scrollbar md:p-8 ${
          isFullBleedMobile
            ? location.pathname === '/guru/pesan'
              ? 'p-0 h-[calc(100dvh-66px)] md:h-dvh overflow-hidden'
              : 'p-0 pb-[74px] md:pb-8'
            : 'p-4 pt-[calc(var(--safe-top,env(safe-area-inset-top,0px))+16px)] pb-24 md:pb-8'
        }`}
      >
        {isMobile ? (
          <>
            {/* Base layer stays mounted underneath so subpages slide OVER Beranda (no white flash) */}
            {location.pathname === '/guru' || isMobileSubpage ? (
              <GuruDashboard />
            ) : (
              <div className={location.pathname === '/guru/pesan' ? 'h-full' : ''}>
                <Outlet />
              </div>
            )}

            {/* Fullscreen Subpage Overlay slides smoothly IN over Beranda and OUT revealing Beranda */}
            <AnimatePresence initial={false}>
              {isMobileSubpage && (
                <motion.div
                  key={location.pathname}
                  initial={{ x: '100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '100%' }}
                  transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
                  className="fixed inset-0 z-50 bg-gray-50 overflow-y-auto overflow-x-hidden no-scrollbar shadow-2xl will-change-transform"
                >
                  <div className="sticky top-0 z-30 bg-gradient-to-r from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white px-4 pt-notch pb-3.5 flex items-center gap-3 shadow-md">
                    <button
                      type="button"
                      onClick={() => navigate('/guru')}
                      className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0 active:scale-95"
                      aria-label="Kembali ke Beranda"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-purple-200 leading-none">
                        Portal Guru
                      </p>
                      <h1 className="text-sm font-black text-white truncate mt-0.5">{subpageTitle}</h1>
                    </div>
                  </div>
                  <div className="p-4 pb-10">
                    <FrozenOutlet />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        ) : (
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={location.pathname === '/guru/pesan' ? 'h-full' : ''}
          >
            <Outlet />
          </motion.div>
        )}
      </main>

      {/* Mobile Bottom Navigation (persis seperti Wali Santri, tersembunyi di sub-halaman fullscreen) */}
      {!isMobileSubpage && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-100 shadow-2xl">
          <div className="flex items-stretch justify-around">
            {mobileBottomNav.map((item) => (
              <NavLink
                key={item.name}
                to={item.path}
                end={item.exact}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 py-2.5 px-2 flex-1 transition-all ${
                    isActive ? 'text-[#7C3AED]' : 'text-gray-400'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div
                      className={`w-8 h-8 flex items-center justify-center rounded-xl transition-all relative ${
                        isActive ? 'bg-purple-100' : ''
                      }`}
                    >
                      <item.icon className="w-[18px] h-[18px]" />
                      {item.badge > 0 && (
                        <span className="absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-bold">{item.name}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
