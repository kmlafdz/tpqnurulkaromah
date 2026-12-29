import React from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import { useAuthStore } from '@/store/authStore';
import { isNativeApp } from '@/lib/platform';
import ParentDashboard from './ParentDashboard';
import ParentKehadiran from './ParentKehadiran';
import ParentStatistik from './ParentStatistik';
import ParentKalender from './ParentKalender';
import ParentProfil from './ParentProfil';
import ParentRapot from './ParentRapot';
import ParentMateri from './ParentMateri';
import ParentPembayaran from './ParentPembayaran';
import PesanPage from '../Pesan';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import {
  LayoutDashboard,
  CalendarCheck,
  MessageCircle,
  UserCircle,
  LogOut,
  BookOpen,
  Lock,
  CalendarDays
} from '@/components/VadivamIcons';

import { useAlertConfirm } from '@/components/AlertConfirm';
import { autoCloseExpiredSessions } from '@/lib/sessionHelper';
import { useRequireFirebaseAuth, getHomePathForRole } from '@/lib/authHelper';
import AccountSwitcher, { AccountSwitcherModal } from '@/components/AccountSwitcher';
import BirthPlacePromptModal from '@/components/BirthPlacePromptModal';
import { getSectionLastSeen, markSectionSeen, useSectionSeenVersion } from '@/lib/newItemTracker';

export default function ParentLayout() {
  const { userData, logout, isHydrated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const { showConfirm } = useAlertConfirm();

  const [isProfileComplete, setIsProfileComplete] = React.useState<boolean>(true);
  const [unreadChatCount, setUnreadChatCount] = React.useState<number>(0);
  const [hasNewKalender, setHasNewKalender] = React.useState<boolean>(false);
  const [showAccountModal, setShowAccountModal] = React.useState<boolean>(false);
  const seenVersion = useSectionSeenVersion();

  const profileLongPressTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileLongPressFiredRef = React.useRef<boolean>(false);
  const profileTouchStartPosRef = React.useRef<{ x: number; y: number } | null>(null);

  const clearProfileLongPress = React.useCallback(() => {
    if (profileLongPressTimerRef.current) {
      clearTimeout(profileLongPressTimerRef.current);
      profileLongPressTimerRef.current = null;
    }
    profileTouchStartPosRef.current = null;
  }, []);

  React.useEffect(() => {
    return () => {
      if (profileLongPressTimerRef.current) {
        clearTimeout(profileLongPressTimerRef.current);
      }
    };
  }, []);

  const startProfileLongPress = React.useCallback(() => {
    clearProfileLongPress();
    profileLongPressFiredRef.current = false;
    profileLongPressTimerRef.current = setTimeout(() => {
      profileLongPressFiredRef.current = true;
      profileLongPressTimerRef.current = null;
      setShowAccountModal(true);
    }, 450);
  }, [clearProfileLongPress]);

  const handleProfileTouchStart = React.useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    startProfileLongPress();
    if (t) {
      profileTouchStartPosRef.current = { x: t.clientX, y: t.clientY };
    }
  }, [startProfileLongPress]);

  const handleProfileTouchMove = React.useCallback((e: React.TouchEvent) => {
    if (!profileTouchStartPosRef.current) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = Math.abs(t.clientX - profileTouchStartPosRef.current.x);
    const dy = Math.abs(t.clientY - profileTouchStartPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearProfileLongPress();
    }
  }, [clearProfileLongPress]);

  const handleProfileMouseDown = React.useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    startProfileLongPress();
  }, [startProfileLongPress]);

  React.useEffect(() => {
    if (!userData?.username) return;
    const uname = userData.username;
    const key = `tpq_group_last_read_${uname}`;

    if (location.pathname === '/orang-tua/pesan') {
      localStorage.setItem(key, new Date().toISOString());
      setUnreadChatCount(0);
    }

    const unsub = onSnapshot(collection(db, 'group_messages'), (snap) => {
      if (location.pathname === '/orang-tua/pesan') {
        localStorage.setItem(key, new Date().toISOString());
        setUnreadChatCount(0);
        return;
      }
      const lastRead = localStorage.getItem(key) || '';
      let count = 0;
      snap.forEach((d) => {
        const data = d.data();
        if (data.senderId !== uname && (!lastRead || (data.createdAt || '') > lastRead)) {
          count++;
        }
      });
      setUnreadChatCount(count);
    });
    return () => unsub();
  }, [userData?.username, location.pathname]);

  // Red dot indicator for new calendar events (clears immediately when Kalender tab is opened)
  React.useEffect(() => {
    if (!userData?.username) return;
    const uname = userData.username;
    if (location.pathname === '/orang-tua/kalender') {
      markSectionSeen(uname, 'kalender');
      setHasNewKalender(false);
    }
    const unsub = onSnapshot(collection(db, 'academic_calendar'), (snap) => {
      if (location.pathname === '/orang-tua/kalender') {
        setHasNewKalender(false);
        return;
      }
      const cutoff = getSectionLastSeen(uname, 'kalender');
      let foundNew = false;
      snap.forEach((d) => {
        const ts = String(d.data()?.updatedAt || '');
        if (ts && ts > cutoff) foundNew = true;
      });
      setHasNewKalender(foundNew);
    });
    return () => unsub();
  }, [userData?.username, location.pathname, seenVersion]);

  const bottomBarPaths = [
    '/orang-tua',
    '/orang-tua/kehadiran',
    '/orang-tua/pesan',
    '/orang-tua/kalender',
    '/orang-tua/profil',
  ];

  const isFullscreenSubpage = [
    '/orang-tua/rapot',
    '/orang-tua/materi',
    '/orang-tua/statistik',
    '/orang-tua/pembayaran',
  ].includes(location.pathname);

  const currentTabIndex = bottomBarPaths.indexOf(location.pathname);

  // Connected horizontal ViewPager track for the 5 bottom-bar pages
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
  }, [currentTabIndex]);

  React.useEffect(() => {
    if (currentTabIndex < 0 || viewportWidth <= 0 || isDraggingRef.current) return;
    animate(trackX, -currentTabIndex * viewportWidth, {
      type: 'spring',
      stiffness: 340,
      damping: 36,
      mass: 0.75,
    });
  }, [currentTabIndex, viewportWidth, trackX]);

  // Progressive touch-swipe tracking for connected bottom-bar pages
  const touchStateRef = React.useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
  }>({ startX: 0, startY: 0, startTime: 0, axis: 'none' });

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || !isProfileComplete) return;
    const t = e.touches[0];
    touchStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || !isProfileComplete) return;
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
    const atEndEdge = currentTabIndex === bottomBarPaths.length - 1 && dx < 0;
    const effectiveDx = atStartEdge || atEndEdge ? dx * 0.22 : dx;
    trackX.set(-currentTabIndex * viewportWidth + effectiveDx);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || !isProfileComplete) return;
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
      if (dx < 0 && currentTabIndex < bottomBarPaths.length - 1) {
        nextIndex = currentTabIndex + 1;
      } else if (dx > 0 && currentTabIndex > 0) {
        nextIndex = currentTabIndex - 1;
      }
    }

    if (nextIndex !== currentTabIndex) {
      navigate(bottomBarPaths[nextIndex]);
    } else {
      animate(trackX, -currentTabIndex * viewportWidth, {
        type: 'spring',
        stiffness: 340,
        damping: 36,
        mass: 0.75,
      });
    }
  };

  // Real-time listener for parent's student document
  React.useEffect(() => {
    if (!isHydrated) return;
    if (!userData?.username) return;

    const unsubscribe = onSnapshot(doc(db, 'students', userData.username), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        // Check if mandatory fields are complete
        const complete = !!(data.name && data.birthDate && data.parentName && data.parentPhone && data.gender);
        setIsProfileComplete(complete);
      } else {
        // If student document doesn't exist, it's definitely incomplete
        setIsProfileComplete(false);
      }
    });

    return () => unsubscribe();
  }, [userData, isHydrated]);

  React.useEffect(() => {
    if (isHydrated && userData) {
      autoCloseExpiredSessions();
    }
  }, [isHydrated, userData]);

  const handleInvalidAuthSession = React.useCallback(() => {
    logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  useRequireFirebaseAuth(isHydrated, userData, handleInvalidAuthSession);

  // Handle redirect if profile is incomplete
  React.useEffect(() => {
    if (!isHydrated) return;
    if (!userData) {
      if (location.pathname.startsWith('/orang-tua')) {
        navigate('/login', { replace: true });
      }
      return;
    }
    if (userData.role !== 'parent') { navigate(getHomePathForRole(userData.role), { replace: true }); return; }

    if (!isProfileComplete && location.pathname !== '/orang-tua/profil') {
      navigate('/orang-tua/profil', { replace: true, state: { forceEdit: true } });
    }
  }, [userData, navigate, isHydrated, isProfileComplete, location.pathname]);

  if (!isHydrated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#4C1D95]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-white/20 border-t-white animate-spin" />
          <p className="text-white/70 text-xs font-semibold">Memuat...</p>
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

  const navItems = [
    { name: 'Beranda', path: '/orang-tua', icon: LayoutDashboard, exact: true },
    { name: 'Kehadiran', path: '/orang-tua/kehadiran', icon: CalendarCheck },
    { name: 'Pesan', path: '/orang-tua/pesan', icon: MessageCircle, badge: unreadChatCount },
    { name: 'Kalender', path: '/orang-tua/kalender', icon: CalendarDays },
    { name: 'Profil', path: '/orang-tua/profil', icon: UserCircle },
  ];

  return (
    <div className="min-h-screen bg-gray-50 flex">
      <aside className="hidden md:flex w-64 shrink-0 bg-gradient-to-b from-[#3B0D8C] to-[#1E0652] flex-col fixed inset-y-0 left-0 z-30">
        {/* Logo */}
        <div className="p-5 border-b border-white/10 flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
            <img src="/logo_tpq.png" alt="Logo TPQ" className="w-8 h-8 object-contain" />
          </div>
          <div>
            <p className="font-black text-white text-sm leading-none">TPQ Nurul</p>
            <p className="font-black text-white text-sm leading-none">Karomah</p>
            <p className="text-[9px] text-purple-300 font-bold tracking-widest mt-0.5 uppercase">Portal Wali</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
          {navItems.map(item => {
            const isItemDisabled = !isProfileComplete && item.name !== 'Profil';
            if (isItemDisabled) {
              return (
                <div
                  key={item.name}
                  className="flex items-center justify-between px-4 py-3 rounded-2xl text-white/25 cursor-not-allowed select-none bg-white/2"
                  title="Harap lengkapi profil terlebih dahulu"
                >
                  <div className="flex items-center gap-3">
                    <item.icon className="w-5 h-5 shrink-0 text-white/20" />
                    <span className="text-[13px] font-semibold">{item.name}</span>
                  </div>
                  <Lock className="w-3.5 h-3.5 text-white/20" />
                </div>
              );
            }
            return (
              <NavLink
                key={item.name}
                to={item.path}
                end={item.exact}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-2xl transition-all duration-200 ${
                    isActive
                      ? 'bg-[#7C3AED] text-white font-bold shadow-lg shadow-purple-900/50'
                      : 'text-white/55 hover:bg-white/8 hover:text-white'
                  }`
                }
              >
                <item.icon className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold flex-1">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Help Card */}
        <div className="mx-3 mb-3 bg-white/8 rounded-2xl p-4 shrink-0">
          <div className="flex items-center gap-2 mb-1">
            <BookOpen className="w-4 h-4 text-purple-300" />
            <span className="text-xs font-bold text-white">Butuh Bantuan?</span>
          </div>
          <p className="text-[10px] text-white/50 leading-relaxed">Hubungi Admin TPQ untuk pertanyaan seputar data santri.</p>
        </div>

        {/* Logout & Account Switcher */}
        <div className="p-3 border-t border-white/10 shrink-0 space-y-2">
          <AccountSwitcher variant="sidebar" />
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-rose-300 hover:text-rose-100 hover:bg-rose-500/10 transition-colors text-[13px] font-semibold cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 md:ml-64 overflow-hidden h-[calc(100dvh-66px)] md:h-dvh relative"
      >
        <motion.div
          style={{ x: trackX }}
          className="flex w-[500%] h-full will-change-transform"
        >
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <ParentDashboard />
          </div>
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <ParentKehadiran />
          </div>
          <div className="w-1/5 shrink-0 h-full overflow-hidden">
            <PesanPage />
          </div>
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <ParentKalender />
          </div>
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <ParentProfil />
          </div>
        </motion.div>

        <AnimatePresence initial={false}>
          {isFullscreenSubpage && (
            <motion.div
              key={location.pathname}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
              className="fixed inset-0 md:left-64 z-50 bg-gray-50 flex flex-col overflow-hidden shadow-2xl will-change-transform"
            >
              <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
                {location.pathname === '/orang-tua/rapot' ? (
                  <ParentRapot />
                ) : location.pathname === '/orang-tua/materi' ? (
                  <ParentMateri />
                ) : location.pathname === '/orang-tua/statistik' ? (
                  <ParentStatistik />
                ) : location.pathname === '/orang-tua/pembayaran' ? (
                  <ParentPembayaran />
                ) : (
                  <Outlet />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Mobile Bottom Navigation (hidden on fullscreen subpages) ── */}
      {!isFullscreenSubpage && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-gray-100 shadow-2xl">
          <div className="flex items-stretch justify-around">
            {navItems.map(item => {
              const isItemDisabled = !isProfileComplete && item.name !== 'Profil';
              if (isItemDisabled) {
                return (
                  <div
                    key={item.name}
                    className="flex flex-col items-center gap-0.5 py-2.5 px-3 flex-1 text-gray-300 cursor-not-allowed select-none"
                  >
                    <div className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-50 relative">
                      <item.icon className="w-[18px] h-[18px] text-gray-300" />
                      <Lock className="w-2.5 h-2.5 text-rose-400 absolute -top-0.5 -right-0.5 bg-white rounded-full p-0.5 border border-gray-100" />
                    </div>
                    <span className="text-[10px] font-bold text-gray-300">{item.name}</span>
                  </div>
                );
              }
              const isProfilTab = item.name === 'Profil';
              return (
                <NavLink
                  key={item.name}
                  to={item.path}
                  end={item.exact}
                  onTouchStart={isProfilTab ? handleProfileTouchStart : undefined}
                  onTouchMove={isProfilTab ? handleProfileTouchMove : undefined}
                  onTouchEnd={isProfilTab ? clearProfileLongPress : undefined}
                  onTouchCancel={isProfilTab ? clearProfileLongPress : undefined}
                  onMouseDown={isProfilTab ? handleProfileMouseDown : undefined}
                  onMouseUp={isProfilTab ? clearProfileLongPress : undefined}
                  onMouseLeave={isProfilTab ? clearProfileLongPress : undefined}
                  onContextMenu={isProfilTab ? (e) => e.preventDefault() : undefined}
                  onClick={
                    isProfilTab
                      ? (e) => {
                          if (profileLongPressFiredRef.current) {
                            e.preventDefault();
                            e.stopPropagation();
                            profileLongPressFiredRef.current = false;
                          }
                        }
                      : undefined
                  }
                  className={({ isActive }) =>
                    `flex flex-col items-center gap-0.5 py-2.5 px-3 flex-1 transition-all ${
                      isProfilTab ? 'select-none' : ''
                    } ${
                      isActive ? 'text-[#7C3AED]' : 'text-gray-400'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div className={`w-8 h-8 flex items-center justify-center rounded-xl transition-all relative ${isActive ? 'bg-purple-100' : ''}`}>
                        <item.icon className="w-[18px] h-[18px]" />
                        {item.badge && item.badge > 0 ? (
                          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        ) : item.path === '/orang-tua/kalender' && hasNewKalender ? (
                          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                        ) : null}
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
      {/* ── Account Switcher Modal (opened via long-press on Profil tab) ── */}
      <AccountSwitcherModal open={showAccountModal} onClose={() => setShowAccountModal(false)} />
      {userData?.username && isProfileComplete && (
        <BirthPlacePromptModal studentNis={userData.username} />
      )}
    </div>
  );
}
