import { useCallback, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { getHomePathForRole, useRequireFirebaseAuth } from '@/lib/authHelper';
import { isNativeApp } from '@/lib/platform';
import { useAlertConfirm } from '@/components/AlertConfirm';
import {
  LayoutDashboard,
  BookOpen,
  MessageCircle,
  CalendarDays,
  UserCircle,
  Award,
  FileText,
  LogOut,
  Users,
} from '@/components/VadivamIcons';

const STUDENT_TABS = [
  { path: '/santri', label: 'Beranda', icon: LayoutDashboard, exact: true },
  { path: '/santri/materi', label: 'Materi', icon: BookOpen, exact: false },
  { path: '/santri/chat', label: 'Grup Kelas', icon: MessageCircle, exact: false },
  { path: '/santri/kalender', label: 'Kalender', icon: CalendarDays, exact: false },
  { path: '/santri/profil', label: 'Profil', icon: UserCircle, exact: false },
];

const DESKTOP_EXTRA = [
  { path: '/santri/hafalan', label: 'Hafalan & Muroja\'ah', icon: Award },
  { path: '/santri/latihan', label: 'Latihan Soal', icon: FileText },
  { path: '/santri/rapot', label: 'Rapot Nilai', icon: Users },
];

export default function StudentLayout() {
  const { userData, isHydrated, logout } = useAuthStore();
  const { showConfirm } = useAlertConfirm();
  const location = useLocation();
  const navigate = useNavigate();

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

  const handleLogout = async () => {
    const ok = await showConfirm('Keluar Aplikasi?', 'Apakah kamu yakin ingin keluar dari akun santri?', {
      confirmText: 'Keluar',
      isDestructive: true,
    });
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

  const isTabActive = (path: string, exact: boolean) =>
    exact ? location.pathname === path : location.pathname.startsWith(path);

  const isFullscreenSubRoute =
    location.pathname.startsWith('/santri/hafalan') ||
    location.pathname.startsWith('/santri/latihan') ||
    location.pathname.startsWith('/santri/rapot');

  const isChatRoute = location.pathname.startsWith('/santri/chat');

  return (
    <div className="min-h-dvh bg-[#F8FAFC] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 bg-gradient-to-b from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white flex-col shrink-0 sticky top-0 h-dvh">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 p-1.5 flex items-center justify-center shrink-0">
            <img src="/logo_tpq.png" alt="Logo TPQ" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className="font-black text-sm leading-tight truncate">Portal Santri</p>
            <p className="text-[11px] text-purple-200 truncate">{userData.displayName || userData.username}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {[...STUDENT_TABS, ...DESKTOP_EXTRA.map((x) => ({ ...x, exact: false }))].map((item) => {
            const Icon = item.icon;
            const active = isTabActive(item.path, item.exact);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-white text-[#2E0B85] shadow-md'
                    : 'text-purple-100 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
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

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 ${
          isChatRoute
            ? 'h-[calc(100dvh-66px)] md:h-dvh overflow-hidden flex flex-col'
            : isFullscreenSubRoute
              ? 'min-h-dvh pb-6'
              : 'min-h-dvh pb-[76px] md:pb-8'
        }`}
      >
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation */}
      {!isFullscreenSubRoute && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 h-[66px] bg-white/95 backdrop-blur-md border-t border-slate-200/80 z-40 grid grid-cols-5 px-1">
          {STUDENT_TABS.map((item) => {
            const Icon = item.icon;
            const active = isTabActive(item.path, item.exact);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#5A29D6]' : 'text-slate-400'
                }`}
              >
                <span
                  className={`p-1.5 rounded-xl transition-all ${
                    active ? 'bg-purple-100 text-[#5A29D6]' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className={`text-[10px] font-bold leading-none ${active ? 'text-[#5A29D6]' : 'text-slate-500'}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
