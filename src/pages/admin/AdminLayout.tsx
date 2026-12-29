import React from 'react';
import { Outlet, useOutlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import { useAuthStore } from '@/store/authStore';
import { isNativeApp } from '@/lib/platform';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  School,
  CalendarCheck,
  FileBarChart,
  History,
  Settings,
  LogOut,
  CalendarDays,
  Image as ImageIcon,
  CreditCard,
  ClipboardList,
  Award,
  FileSignature,
  BookOpen,
  MessageCircle,
  ArrowLeft,
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { autoCloseExpiredSessions } from '@/lib/sessionHelper';
import { useRequireFirebaseAuth, getHomePathForRole } from '@/lib/authHelper';
import { canAdminAccessPath } from '@/lib/adminPermissions';
import AccountSwitcher, { AccountSwitcherModal } from '@/components/AccountSwitcher';
import AdminDashboard from './AdminDashboard';
import PembayaranAdmin from './PembayaranAdmin';
import PesanPage from '../Pesan';
import AbsensiAdmin from './AbsensiAdmin';
import Pengaturan from './Pengaturan';

const ADMIN_PRIMARY_PATHS = [
  '/admin',
  '/admin/pembayaran',
  '/admin/pesan',
  '/admin/absensi',
  '/admin/pengaturan',
];
const ADMIN_PRIMARY_PATH_SET = new Set(ADMIN_PRIMARY_PATHS);

const ADMIN_SUBPAGE_TITLES: Record<string, string> = {
  '/admin/guru': 'Data Guru',
  '/admin/santri': 'Data Santri',
  '/admin/kelas': 'Manajemen Kelas',
  '/admin/kalender': 'Kalender Akademik',
  '/admin/ujian': 'Bank Soal & Ujian',
  '/admin/rapot': 'Rapot Santri',
  '/admin/materi': 'Materi Belajar',
  '/admin/surat': 'Buat Surat Resmi',
  '/admin/rekap': 'Rekap Absensi',
  '/admin/audit': 'Audit Log',
  '/admin/galeri': 'Galeri Kegiatan',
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

export default function AdminLayout() {
  const { userData, logout, isHydrated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [unreadMessages, setUnreadMessages] = React.useState(0);
  const [showAccountModal, setShowAccountModal] = React.useState(false);
  const [adminProfile, setAdminProfile] = React.useState<{
    displayName?: string;
    photoUrl?: string;
    allowedFeatures?: string[] | null;
  }>({});
  const { showConfirm } = useAlertConfirm();

  const currentTabIndex = ADMIN_PRIMARY_PATHS.indexOf(location.pathname);

  // Connected horizontal ViewPager track for the 5 bottom-bar pages (mobile)
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = React.useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 375
  );
  const trackX = useMotionValue(
    currentTabIndex >= 0 ? -currentTabIndex * viewportWidth : 0
  );
  const isDraggingRef = React.useRef(false);

  React.useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.offsetWidth;
      if (w > 0) setViewportWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [currentTabIndex, isMobile]);

  React.useEffect(() => {
    if (!isMobile || currentTabIndex < 0 || viewportWidth <= 0 || isDraggingRef.current) return;
    animate(trackX, -currentTabIndex * viewportWidth, {
      type: 'spring',
      stiffness: 340,
      damping: 36,
      mass: 0.75,
    });
  }, [currentTabIndex, viewportWidth, trackX, isMobile]);

  // Progressive touch-swipe tracking for connected bottom-bar pages
  const touchStateRef = React.useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
  }>({ startX: 0, startY: 0, startTime: 0, axis: 'none' });

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1) return;
    const t = e.touches[0];
    touchStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStateRef.current.startX;
    const dy = t.clientY - touchStateRef.current.startY;

    if (touchStateRef.current.axis === 'none') {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        touchStateRef.current.axis = 'x';
        isDraggingRef.current = true;
      } else if (Math.abs(dy) > 10) {
        touchStateRef.current.axis = 'y';
        return;
      } else {
        return;
      }
    }

    if (touchStateRef.current.axis !== 'x') return;

    const atStartEdge = currentTabIndex === 0 && dx > 0;
    const atEndEdge = currentTabIndex === ADMIN_PRIMARY_PATHS.length - 1 && dx < 0;
    const effectiveDx = atStartEdge || atEndEdge ? dx * 0.22 : dx;
    trackX.set(-currentTabIndex * viewportWidth + effectiveDx);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1) return;
    if (touchStateRef.current.axis !== 'x') {
      isDraggingRef.current = false;
      return;
    }

    const t = e.changedTouches[0];
    const dx = t.clientX - touchStateRef.current.startX;
    const elapsed = Math.max(1, Date.now() - touchStateRef.current.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const shouldSwitch = Math.abs(dx) > viewportWidth * 0.22 || (Math.abs(dx) > 30 && velocity > 0.4);

    isDraggingRef.current = false;
    touchStateRef.current.axis = 'none';

    let nextIndex = currentTabIndex;
    if (shouldSwitch) {
      if (dx < 0 && currentTabIndex < ADMIN_PRIMARY_PATHS.length - 1) {
        nextIndex = currentTabIndex + 1;
      } else if (dx > 0 && currentTabIndex > 0) {
        nextIndex = currentTabIndex - 1;
      }
    }

    if (nextIndex !== currentTabIndex) {
      navigate(ADMIN_PRIMARY_PATHS[nextIndex]);
    } else {
      animate(trackX, -currentTabIndex * viewportWidth, {
        type: 'spring',
        stiffness: 340,
        damping: 36,
        mass: 0.75,
      });
    }
  };

  // Long-press on "Atur" (5th tab) opens AccountSwitcherModal
  const longPressTimerRef = React.useRef<number | null>(null);
  const longPressTriggeredRef = React.useRef(false);

  const clearLongPress = React.useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => clearLongPress();
  }, [clearLongPress]);

  const startAturLongPress = React.useCallback(() => {
    clearLongPress();
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      setShowAccountModal(true);
    }, 450);
  }, [clearLongPress]);

  const handleAturClick = React.useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    if (longPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressTriggeredRef.current = false;
    }
  }, []);

  // Listen to admin profile (displayName, photoUrl) & developer-assigned allowedFeatures
  React.useEffect(() => {
    if (!userData?.username) return;
    const unsub = onSnapshot(
      doc(db, 'users', userData.username),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setAdminProfile({
            displayName: d.displayName || d.name || userData.username,
            photoUrl: d.photoUrl || '',
            allowedFeatures: Array.isArray(d.allowedFeatures) ? d.allowedFeatures : null,
          });
        }
      },
      () => {}
    );
    return () => unsub();
  }, [userData?.username]);

  // Redirect if this non-developer admin opens a restricted route directly
  React.useEffect(() => {
    if (!userData?.username || userData.role !== 'admin') return;
    if (!canAdminAccessPath(userData.username, adminProfile.allowedFeatures, location.pathname)) {
      navigate('/admin', { replace: true });
    }
  }, [userData?.username, userData?.role, adminProfile.allowedFeatures, location.pathname, navigate]);

  React.useEffect(() => {
    if (!isHydrated || !userData?.username) return;
    const uname = userData.username;
    const key = `tpq_group_last_read_${uname}`;

    if (location.pathname === '/admin/pesan') {
      localStorage.setItem(key, new Date().toISOString());
      setUnreadMessages(0);
    }

    const unsub = onSnapshot(collection(db, 'group_messages'), (snap) => {
      if (location.pathname === '/admin/pesan') {
        localStorage.setItem(key, new Date().toISOString());
        setUnreadMessages(0);
        return;
      }
      const lastRead = localStorage.getItem(key) || '';
      let total = 0;
      snap.forEach((d) => {
        const data = d.data();
        if (data.senderId !== uname && (!lastRead || (data.createdAt || '') > lastRead)) {
          total++;
        }
      });
      setUnreadMessages(total);
    });
    return () => unsub();
  }, [userData?.username, isHydrated, location.pathname]);

  const handleInvalidAuthSession = React.useCallback(() => {
    logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  useRequireFirebaseAuth(isHydrated, userData, handleInvalidAuthSession);

  React.useEffect(() => {
    if (!isHydrated) return;
    if (!userData) {
      if (location.pathname.startsWith('/admin')) {
        navigate('/login', { replace: true });
      }
      return;
    }
    if (userData.role !== 'admin') {
      navigate(getHomePathForRole(userData.role), { replace: true });
      return;
    }
  }, [userData, navigate, isHydrated, location.pathname]);

  React.useEffect(() => {
    if (isHydrated && userData) {
      autoCloseExpiredSessions();
    }
  }, [isHydrated, userData]);

  if (!isHydrated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-4 border-[#5A29D6]/30 border-t-[#5A29D6] animate-spin" />
          <p className="text-slate-500 font-semibold text-xs">Memuat data otorisasi...</p>
        </div>
      </div>
    );
  }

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

  // Full desktop sidebar items filtered by developer ACL
  const navItems = [
    { name: 'Dashboard', path: '/admin', icon: LayoutDashboard, exact: true },
    { name: 'Guru', path: '/admin/guru', icon: Users },
    { name: 'Santri', path: '/admin/santri', icon: GraduationCap },
    { name: 'Kelas', path: '/admin/kelas', icon: School },
    { name: 'Kalender', path: '/admin/kalender', icon: CalendarDays },
    { name: 'Ujian', path: '/admin/ujian', icon: ClipboardList },
    { name: 'Rapot', path: '/admin/rapot', icon: Award },
    { name: 'Materi', path: '/admin/materi', icon: BookOpen },
    { name: 'Buat Surat', path: '/admin/surat', icon: FileSignature },
    { name: 'Pesan', path: '/admin/pesan', icon: MessageCircle },
    { name: 'Absensi', path: '/admin/absensi', icon: CalendarCheck },
    { name: 'Rekap', path: '/admin/rekap', icon: FileBarChart },
    { name: 'Audit Log', path: '/admin/audit', icon: History },
    { name: 'Pembayaran', path: '/admin/pembayaran', icon: CreditCard },
    { name: 'Galeri', path: '/admin/galeri', icon: ImageIcon },
    { name: 'Pengaturan', path: '/admin/pengaturan', icon: Settings },
  ].filter((item) =>
    canAdminAccessPath(userData?.username, adminProfile.allowedFeatures, item.path)
  );

  // Mobile bottom navigation (filtered by developer ACL)
  const mobileBottomNav = [
    { name: 'Beranda', path: '/admin', icon: LayoutDashboard, exact: true, badge: 0 },
    { name: 'Bayar', path: '/admin/pembayaran', icon: CreditCard, exact: false, badge: 0 },
    { name: 'Pesan', path: '/admin/pesan', icon: MessageCircle, exact: false, badge: unreadMessages },
    { name: 'Absensi', path: '/admin/absensi', icon: CalendarCheck, exact: false, badge: 0 },
    { name: 'Atur', path: '/admin/pengaturan', icon: Settings, exact: false, badge: 0 },
  ].filter((item) =>
    canAdminAccessPath(userData?.username, adminProfile.allowedFeatures, item.path)
  );

  const isMobileSubpage = isMobile && !ADMIN_PRIMARY_PATH_SET.has(location.pathname);
  const subpageTitle = ADMIN_SUBPAGE_TITLES[location.pathname] || 'Menu Admin';

  return (
    <div className="h-dvh bg-gray-50 flex flex-col md:flex-row overflow-hidden relative">
      {/* Desktop Persistent Sidebar (hidden on mobile) */}
      <aside className="hidden md:flex w-64 bg-gradient-to-b from-[#2E0B85] to-[#1A0652] text-white z-40 flex-col justify-between border-r border-[#2E0B85]/20 h-screen shrink-0">
        {/* Logo & Header */}
        <div className="p-6 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <img src="/logo_tpq.png" alt="Logo" className="w-10 h-10 object-contain drop-shadow-sm" />
            <div>
              <h2 className="font-extrabold text-white text-sm tracking-wider leading-none">TPQ Admin</h2>
              <p className="text-[10px] text-emerald-400 font-bold tracking-widest mt-1 uppercase">Panel Kontrol</p>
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
              {item.path === '/admin/pesan' && unreadMessages > 0 && (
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
            {adminProfile.photoUrl ? (
              <img
                src={adminProfile.photoUrl}
                alt={adminProfile.displayName || 'Admin'}
                className="w-10 h-10 rounded-full object-cover border border-emerald-500/40 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-extrabold shadow-inner shrink-0">
                {(adminProfile.displayName || userData?.username || 'A').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-sm text-white truncate">
                {adminProfile.displayName || userData?.displayName || userData?.username || 'Admin'}
              </p>
              <p className="text-[10px] text-emerald-400 font-semibold tracking-wider uppercase">
                Administrator
              </p>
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
      {isMobile ? (
        <main
          ref={viewportRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="flex-none w-full overflow-hidden h-[calc(100dvh-66px)] relative"
        >
          {/* Connected 5-tab horizontal ViewPager track (keeps all 5 primary tabs mounted) */}
          <motion.div
            style={{ x: trackX }}
            className="flex w-[500%] h-full will-change-transform"
          >
            <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar pb-6">
              <AdminDashboard />
            </div>
            <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar p-4 pt-[calc(var(--safe-top,env(safe-area-inset-top,0px))+16px)] pb-8">
              <PembayaranAdmin />
            </div>
            <div className="w-1/5 shrink-0 h-full overflow-hidden">
              <PesanPage />
            </div>
            <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar p-4 pt-[calc(var(--safe-top,env(safe-area-inset-top,0px))+16px)] pb-8">
              <AbsensiAdmin />
            </div>
            <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar p-4 pt-[calc(var(--safe-top,env(safe-area-inset-top,0px))+16px)] pb-8">
              <Pengaturan />
            </div>
          </motion.div>

          {/* Fullscreen Subpage Overlay slides smoothly IN over base track and OUT revealing base track */}
          <AnimatePresence initial={false}>
            {isMobileSubpage && (
              <motion.div
                key={location.pathname}
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                className="fixed inset-0 z-50 bg-gray-50 flex flex-col overflow-hidden shadow-2xl will-change-transform"
              >
                <div className="shrink-0 z-30 bg-gradient-to-r from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white px-4 pt-notch pb-3.5 flex items-center gap-3 shadow-md">
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0 active:scale-95"
                    aria-label="Kembali ke Beranda"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-purple-200 leading-none">
                      Admin TPQ
                    </p>
                    <h1 className="text-sm font-black text-white truncate mt-0.5">{subpageTitle}</h1>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar p-4 pb-10">
                  <FrozenOutlet />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      ) : (
        <main className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar md:p-8">
          <div className={location.pathname === '/admin/pesan' ? 'h-full' : ''}>
            <Outlet />
          </div>
        </main>
      )}

      {/* Mobile Bottom Navigation (persis seperti Wali Santri, tersembunyi di sub-halaman fullscreen) */}
      {!isMobileSubpage && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-100 shadow-2xl">
          <div className="flex items-stretch justify-around">
            {mobileBottomNav.map((item) => {
              const isAtur = item.path === '/admin/pengaturan';
              return (
                <NavLink
                  key={item.name}
                  to={item.path}
                  end={item.exact}
                  onTouchStart={isAtur ? startAturLongPress : undefined}
                  onTouchMove={isAtur ? clearLongPress : undefined}
                  onTouchEnd={isAtur ? clearLongPress : undefined}
                  onTouchCancel={isAtur ? clearLongPress : undefined}
                  onMouseDown={isAtur ? startAturLongPress : undefined}
                  onMouseUp={isAtur ? clearLongPress : undefined}
                  onMouseLeave={isAtur ? clearLongPress : undefined}
                  onClick={isAtur ? handleAturClick : undefined}
                  onContextMenu={isAtur ? (e) => e.preventDefault() : undefined}
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-0.5 py-2.5 px-2 flex-1 transition-all select-none ${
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
              );
            })}
          </div>
        </nav>
      )}

      <AccountSwitcherModal open={showAccountModal} onClose={() => setShowAccountModal(false)} />
    </div>
  );
}
