import React from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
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
  Menu,
  X,
  CalendarDays,
  Image as ImageIcon,
  CreditCard,
  ClipboardList,
  Award,
  FileSignature,
  BookOpen,
  MessageCircle
} from '@/components/VadivamIcons';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { autoCloseExpiredSessions } from '@/lib/sessionHelper';
import { useRequireFirebaseAuth, getHomePathForRole } from '@/lib/authHelper';
import AccountSwitcher from '@/components/AccountSwitcher';

export default function AdminLayout() {
  const { userData, logout, isHydrated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [unreadMessages, setUnreadMessages] = React.useState(0);
  const { showConfirm } = useAlertConfirm();

  React.useEffect(() => {
    if (!isHydrated || !userData?.username) return;
    if (location.pathname === '/admin/pesan') {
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
      navigate('/login', { replace: true });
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
  ];

  return (
    <div className="h-screen bg-gray-50 flex flex-col md:flex-row overflow-hidden relative">
      
      {/* Mobile Top Header */}
    <div 
      className="md:hidden fixed top-0 inset-x-0 flex items-center gap-3 px-4 bg-gradient-to-r from-[#2E0B85] to-[#1A0652] text-white shadow-md z-30"
      style={{
        paddingTop: 'calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 10px)',
        paddingBottom: '12px'
      }}
    >
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={() => setIsSidebarOpen(true)} 
          className="text-white hover:bg-white/10 hover:text-white"
        >
          <Menu className="w-6 h-6" />
        </Button>
        <div className="flex items-center gap-2.5">
          <img src="/logo_tpq.png" alt="Logo" className="w-8 h-8 object-contain" />
          <div className="leading-none">
            <span className="block text-sm font-black tracking-wider text-white">TPQ</span>
            <span className="block text-[8px] font-bold tracking-widest text-emerald-400 uppercase mt-0.5">Admin Panel</span>
          </div>
        </div>
      </div>

      {/* Sidebar Backdrop Overlay (Mobile only) */}
      {isSidebarOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/60 z-40 backdrop-blur-sm transition-opacity"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar (Drawer on mobile, persistent on desktop) */}
      <aside className={`
        fixed inset-y-0 left-0 w-64 bg-gradient-to-b from-[#2E0B85] to-[#1A0652] text-white z-50 transform transition-transform duration-300 ease-in-out flex flex-col justify-between border-r border-[#2E0B85]/20 h-screen
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        md:relative md:translate-x-0 md:flex shrink-0
      `}>
        {/* Logo & Header (Top - fixed height) */}
        <div className="p-6 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <img src="/logo_tpq.png" alt="Logo" className="w-10 h-10 object-contain drop-shadow-sm" />
            <div>
              <h2 className="font-extrabold text-white text-sm tracking-wider leading-none">TPQ Admin</h2>
              <p className="text-[10px] text-emerald-400 font-bold tracking-widest mt-1 uppercase">Panel Kontrol</p>
            </div>
          </div>
          {/* Close Button on mobile */}
          <button 
            className="md:hidden text-white/75 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors"
            onClick={() => setIsSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        {/* Navigation Links (Scrollable Center) */}
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
          {navItems.map((item) => (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.exact}
              onClick={() => setIsSidebarOpen(false)}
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

        {/* User Info & Logout Button (Bottom - fixed height) */}
        <div className="p-4 border-t border-white/10 bg-black/10 backdrop-blur-sm shrink-0">
          <div className="mb-4 px-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-extrabold shadow-inner">
              {userData?.username?.charAt(0).toUpperCase() || 'A'}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm text-white truncate">{userData?.username || 'Kemal (Admin)'}</p>
              <p className="text-[10px] text-emerald-400 font-semibold tracking-wider uppercase">Administrator</p>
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
      <main className="flex-1 p-4 pt-[calc(env(safe-area-inset-top,0px)+84px)] md:p-8 overflow-y-auto overflow-x-hidden">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <Outlet />
        </motion.div>
      </main>
    </div>
  );
}
