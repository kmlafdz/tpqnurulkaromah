import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { getHomePathForRole, useRequireFirebaseAuth } from '@/lib/authHelper';
import { isNativeApp } from '@/lib/platform';
import { useAlertConfirm } from '@/components/AlertConfirm';
import AccountSwitcher, { AccountSwitcherModal } from '@/components/AccountSwitcher';
import BirthPlacePromptModal from '@/components/BirthPlacePromptModal';
import { getSectionLastSeen, markSectionSeen, useSectionSeenVersion } from '@/lib/newItemTracker';
import StudentDashboard from './StudentDashboard';
import StudentGameHub from './StudentGameHub';
import IslamicRunnerGame from './IslamicRunnerGame';
import SusunAyatGame from './SusunAyatGame';
import HijaiyahAdventureGame from './HijaiyahAdventureGame';
import StudentMateri from './StudentMateri';
import StudentKalender from './StudentKalender';
import StudentProfil from './StudentProfil';
import StudentHafalan from './StudentHafalan';
import StudentLatihan from './StudentLatihan';
import StudentRapot from './StudentRapot';
import ClassGroupChat from '@/components/ClassGroupChat';
import {
  LayoutDashboard,
  Gamepad2,
  BookOpen,
  MessageCircle,
  CalendarDays,
  UserCircle,
  Award,
  FileText,
  LogOut,
  GraduationCap,
} from '@/components/VadivamIcons';

const BOTTOM_BAR_PATHS = [
  '/santri',
  '/santri/game',
  '/santri/chat',
  '/santri/kalender',
  '/santri/profil',
];

const FULLSCREEN_SUBPAGES = [
  '/santri/materi',
  '/santri/game/lari-islami',
  '/santri/game/susun-ayat',
  '/santri/game/hijaiyah-3d',
  '/santri/hafalan',
  '/santri/latihan',
  '/santri/rapot',
];

const DESKTOP_EXTRA = [
  { path: '/santri/materi', label: 'Materi Belajar', icon: BookOpen },
  { path: '/santri/hafalan', label: "Hafalan & Muroja'ah", icon: Award },
  { path: '/santri/latihan', label: 'Latihan Soal', icon: FileText },
  { path: '/santri/rapot', label: 'Rapot Nilai', icon: GraduationCap },
];

export default function StudentLayout() {
  const { userData, isHydrated, logout } = useAuthStore();
  const { showConfirm } = useAlertConfirm();
  const location = useLocation();
  const navigate = useNavigate();

  const [showAccountModal, setShowAccountModal] = useState(false);
  const [unreadClassChat, setUnreadClassChat] = useState(0);
  const [hasNewKalender, setHasNewKalender] = useState(false);
  const [studentClassName, setStudentClassName] = useState('');
  const seenVersion = useSectionSeenVersion();

  // Long-press on Profil tab -> AccountSwitcherModal
  const profileLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileLongPressFiredRef = useRef<boolean>(false);
  const profileTouchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearProfileLongPress = useCallback(() => {
    if (profileLongPressTimerRef.current) {
      clearTimeout(profileLongPressTimerRef.current);
      profileLongPressTimerRef.current = null;
    }
    profileTouchStartPosRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (profileLongPressTimerRef.current) {
        clearTimeout(profileLongPressTimerRef.current);
      }
    };
  }, []);

  const startProfileLongPress = useCallback(() => {
    clearProfileLongPress();
    profileLongPressFiredRef.current = false;
    profileLongPressTimerRef.current = setTimeout(() => {
      profileLongPressFiredRef.current = true;
      profileLongPressTimerRef.current = null;
      setShowAccountModal(true);
    }, 450);
  }, [clearProfileLongPress]);

  const handleProfileTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const t = e.touches[0];
      startProfileLongPress();
      if (t) {
        profileTouchStartPosRef.current = { x: t.clientX, y: t.clientY };
      }
    },
    [startProfileLongPress]
  );

  const handleProfileTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!profileTouchStartPosRef.current) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = Math.abs(t.clientX - profileTouchStartPosRef.current.x);
      const dy = Math.abs(t.clientY - profileTouchStartPosRef.current.y);
      if (dx > 10 || dy > 10) clearProfileLongPress();
    },
    [clearProfileLongPress]
  );

  const handleProfileMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      startProfileLongPress();
    },
    [startProfileLongPress]
  );

  const handleInvalidSession = useCallback(() => {
    logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  useRequireFirebaseAuth(isHydrated, userData, handleInvalidSession);

  useEffect(() => {
    if (!isHydrated) return;
    if (!userData) {
      navigate('/login', { replace: true });
      return;
    }
    if (userData.role !== 'student') {
      navigate(getHomePathForRole(userData.role), { replace: true });
      return;
    }
    if (userData.isFirstLogin) {
      navigate('/santri/ganti-password', { replace: true });
    }
  }, [userData, isHydrated, navigate]);

  // Resolve student's class for unread badge on Grup Kelas
  useEffect(() => {
    const nis = userData?.studentId || userData?.username;
    if (!nis) return;
    getDoc(doc(db, 'students', nis))
      .then((snap) => {
        if (snap.exists()) {
          setStudentClassName(String(snap.data()?.className || '').trim().toUpperCase());
        }
      })
      .catch(() => {});
  }, [userData?.studentId, userData?.username]);

  // Listen unread messages in student's class group
  useEffect(() => {
    if (!userData?.username || !studentClassName) return;
    const uname = userData.username;
    const key = `tpq_class_chat_last_read_${uname}_${studentClassName}`;

    if (location.pathname === '/santri/chat') {
      localStorage.setItem(key, new Date().toISOString());
      setUnreadClassChat(0);
    }

    const q = query(
      collection(db, 'class_group_messages'),
      where('className', '==', studentClassName)
    );
    const unsub = onSnapshot(q, (snap) => {
      if (location.pathname === '/santri/chat') {
        localStorage.setItem(key, new Date().toISOString());
        setUnreadClassChat(0);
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
      setUnreadClassChat(count);
    });
    return () => unsub();
  }, [userData?.username, studentClassName, location.pathname]);

  // Red dot indicator for new calendar events / exam periods (clears when Kalender opened)
  useEffect(() => {
    if (!userData?.username) return;
    const uname = userData.username;
    if (location.pathname === '/santri/kalender') {
      markSectionSeen(uname, 'kalender');
      setHasNewKalender(false);
    }
    const unsub = onSnapshot(collection(db, 'academic_calendar'), (snap) => {
      if (location.pathname === '/santri/kalender') {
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

  const isFullscreenSubpage = FULLSCREEN_SUBPAGES.includes(location.pathname);
  const currentTabIndex = BOTTOM_BAR_PATHS.indexOf(location.pathname);

  // Connected horizontal ViewPager track (zero glitch, kept-mounted 5 tabs)
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 375
  );
  const trackX = useMotionValue(currentTabIndex >= 0 ? -currentTabIndex * viewportWidth : 0);
  const isDraggingRef = useRef(false);

  useEffect(() => {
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

  useEffect(() => {
    if (currentTabIndex < 0 || viewportWidth <= 0 || isDraggingRef.current) return;
    animate(trackX, -currentTabIndex * viewportWidth, {
      type: 'spring',
      stiffness: 340,
      damping: 36,
      mass: 0.75,
    });
  }, [currentTabIndex, viewportWidth, trackX]);

  // Progressive touch-swipe handler
  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
  }>({ startX: 0, startY: 0, startTime: 0, axis: 'none' });

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || isFullscreenSubpage) return;
    const t = e.touches[0];
    touchStateRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || isFullscreenSubpage) return;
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
    const atEndEdge = currentTabIndex === BOTTOM_BAR_PATHS.length - 1 && dx < 0;
    const effectiveDx = atStartEdge || atEndEdge ? dx * 0.22 : dx;
    trackX.set(-currentTabIndex * viewportWidth + effectiveDx);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (currentTabIndex === -1 || isFullscreenSubpage) return;
    if (touchStateRef.current.axis !== 'x') {
      isDraggingRef.current = false;
      return;
    }

    const t = e.changedTouches[0];
    const dx = t.clientX - touchStateRef.current.startX;
    const elapsed = Math.max(1, Date.now() - touchStateRef.current.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const shouldSwitch =
      Math.abs(dx) > viewportWidth * 0.22 || (Math.abs(dx) > 30 && velocity > 0.4);

    isDraggingRef.current = false;
    touchStateRef.current.axis = 'none';

    let nextIndex = currentTabIndex;
    if (shouldSwitch) {
      if (dx < 0 && currentTabIndex < BOTTOM_BAR_PATHS.length - 1) {
        nextIndex = currentTabIndex + 1;
      } else if (dx > 0 && currentTabIndex > 0) {
        nextIndex = currentTabIndex - 1;
      }
    }

    if (nextIndex !== currentTabIndex) {
      navigate(BOTTOM_BAR_PATHS[nextIndex]);
    } else {
      animate(trackX, -currentTabIndex * viewportWidth, {
        type: 'spring',
        stiffness: 340,
        damping: 36,
        mass: 0.75,
      });
    }
  };

  const handleLogout = async () => {
    const ok = await showConfirm(
      'Keluar Aplikasi?',
      'Apakah kamu yakin ingin keluar dari akun santri?',
      { confirmText: 'Keluar', isDestructive: true }
    );
    if (!ok) return;
    const nextActive = logout();
    if (nextActive) {
      navigate(getHomePathForRole(nextActive.role), { replace: true });
    } else {
      navigate(isNativeApp() ? '/login' : '/', { replace: true });
    }
  };

  if (!isHydrated || !userData || userData.role !== 'student' || userData.isFirstLogin) {
    return null;
  }

  const navItems = [
    { name: 'Beranda', path: '/santri', icon: LayoutDashboard, exact: true },
    { name: 'Game', path: '/santri/game', icon: Gamepad2, exact: false },
    { name: 'Pesan', path: '/santri/chat', icon: MessageCircle, exact: false, badge: unreadClassChat },
    { name: 'Kalender', path: '/santri/kalender', icon: CalendarDays, exact: false },
    { name: 'Profil', path: '/santri/profil', icon: UserCircle, exact: false },
  ];

  return (
    <div className="fixed inset-0 md:static md:h-dvh w-full bg-[#F8FAFC] flex flex-col md:flex-row overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 bg-gradient-to-b from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white flex-col shrink-0 h-dvh">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 p-1.5 flex items-center justify-center shrink-0">
            <img src="/logo_tpq.png" alt="Logo TPQ" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-black text-sm leading-tight truncate">Portal Santri</p>
            <p className="text-[11px] text-purple-200 truncate">
              {userData.displayName || userData.username}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.exact}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-white text-[#2E0B85] shadow-md'
                      : 'text-purple-100 hover:bg-white/10'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.name}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}

          <div className="pt-2 mt-2 border-t border-white/10 space-y-1">
            {DESKTOP_EXTRA.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-white text-[#2E0B85] shadow-md'
                        : 'text-purple-100 hover:bg-white/10'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <AccountSwitcher variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-rose-200 hover:bg-rose-500/20 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Viewport (Connected 5-Tab Horizontal ViewPager) */}
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 w-full md:h-dvh overflow-hidden relative"
      >
        <motion.div
          style={{ x: trackX }}
          className="flex w-[500%] h-full will-change-transform"
        >
          {/* Tab 0: Beranda */}
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <StudentDashboard />
          </div>
          {/* Tab 1: Game */}
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <StudentGameHub />
          </div>
          {/* Tab 2: Pesan (Grup Kelas Guru & Santri) */}
          <div className="w-1/5 shrink-0 h-full overflow-hidden flex flex-col">
            <ClassGroupChat showHeader />
          </div>
          {/* Tab 3: Kalender */}
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <StudentKalender />
          </div>
          {/* Tab 4: Profil */}
          <div className="w-1/5 shrink-0 h-full overflow-y-auto overflow-x-hidden no-scrollbar">
            <StudentProfil />
          </div>
        </motion.div>

        {/* Fullscreen Slide-In / Slide-Out Subpages */}
        <AnimatePresence initial={false}>
          {isFullscreenSubpage && (
            <motion.div
              key={location.pathname}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
              className={`fixed inset-0 z-50 flex flex-col overflow-hidden shadow-2xl will-change-transform ${
                location.pathname === '/santri/game/lari-islami' ||
                location.pathname === '/santri/game/susun-ayat' ||
                location.pathname === '/santri/game/hijaiyah-3d'
                  ? 'bg-[#0F172A]'
                  : 'md:left-64 bg-gray-50'
              }`}
            >
              {location.pathname === '/santri/game/lari-islami' ? (
                <div className="relative w-full h-full overflow-hidden">
                  <IslamicRunnerGame />
                </div>
              ) : location.pathname === '/santri/game/susun-ayat' ? (
                <div className="relative w-full h-full overflow-hidden">
                  <SusunAyatGame />
                </div>
              ) : location.pathname === '/santri/game/hijaiyah-3d' ? (
                <div className="relative w-full h-full overflow-hidden">
                  <HijaiyahAdventureGame />
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
                  {location.pathname === '/santri/materi' ? (
                    <StudentMateri />
                  ) : location.pathname === '/santri/hafalan' ? (
                    <StudentHafalan />
                  ) : location.pathname === '/santri/latihan' ? (
                    <StudentLatihan />
                  ) : location.pathname === '/santri/rapot' ? (
                    <StudentRapot />
                  ) : (
                    <Outlet />
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Bottom Navigation (flex shrink-0 so zero gap ever appears above it) */}
      {!isFullscreenSubpage && (
        <nav className="md:hidden shrink-0 w-full z-50 h-[66px] bg-white/95 backdrop-blur-md border-t border-gray-100 shadow-2xl">
          <div className="flex items-stretch justify-around h-full">
            {navItems.map((item) => {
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
                    `flex flex-col items-center justify-center gap-0.5 py-2 px-2 flex-1 transition-all ${
                      isProfilTab ? 'select-none' : ''
                    } ${isActive ? 'text-[#7C3AED]' : 'text-gray-400'}`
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
                        {item.badge && item.badge > 0 ? (
                          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        ) : item.path === '/santri/kalender' && hasNewKalender ? (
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

      {/* Account Switcher Modal (opened via long-press on Profil tab) */}
      <AccountSwitcherModal
        open={showAccountModal}
        onClose={() => setShowAccountModal(false)}
      />
      {(userData?.studentId || userData?.username) && (
        <BirthPlacePromptModal studentNis={userData.studentId || userData.username} />
      )}
    </div>
  );
}
