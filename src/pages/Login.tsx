import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, Eye, EyeOff, ArrowRight, Shield, ArrowLeft } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, setDoc, doc } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { motion, AnimatePresence } from 'framer-motion';
import { isNativeApp } from '@/lib/platform';

// Logo component that renders the logo image from public/logo_tpq.png
const Logo = (_props: any) => {
  return (
    <img 
      src="/logo_tpq.png" 
      alt="Logo TPQ Nurul Karomah" 
      className="w-18 h-18 lg:w-24 lg:h-24 object-contain drop-shadow-md" 
    />
  );
};

export default function Login() {
  const { showAlert } = useAlertConfirm();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const navigate = useNavigate();
  const { setUserData, userData, isHydrated } = useAuthStore();

  // Auto-redirect if already logged in
  useEffect(() => {
    if (!isHydrated) return;
    if (userData) {
      if (userData.role === 'admin') {
        navigate('/admin', { replace: true });
      } else if (userData.role === 'teacher') {
        navigate('/guru', { replace: true });
      } else if (userData.role === 'parent') {
        navigate('/orang-tua', { replace: true });
      }
    }
  }, [userData, navigate, isHydrated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const searchUsername = username.trim().toLowerCase() === 'kemaldev' ? 'kemaldev' : username.trim().toUpperCase();
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('username', '==', searchUsername), where('password', '==', password));
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const userDoc = querySnapshot.docs[0];
        const data = userDoc.data();
        
        if (!data.isActive) {
          await showAlert('Peringatan', 'Akun Anda dinonaktifkan.', 'warning');
          return;
        }

        setIsTransitioning(true);
        setTimeout(() => {
          setUserData({ 
            uid: userDoc.id, 
            username: data.username, 
            role: data.role as 'admin' | 'teacher' | 'parent', 
            isActive: data.isActive, 
            isFirstLogin: data.isFirstLogin 
          });
        }, 1000);

      } else {
        // --- BOOTSTRAP ADMIN (Only works if users collection is empty) ---
        const allUsersSnap = await getDocs(usersRef);
        if (allUsersSnap.empty && searchUsername === 'kemaldev' && password === '1234') {
          await showAlert('Info', 'Menginisialisasi Akun Admin Default...', 'info');
          await setDoc(doc(usersRef, 'admin_1'), {
            username: 'kemaldev',
            password: '1234',
            role: 'admin',
            isActive: true
          });
          setIsTransitioning(true);
          setTimeout(() => {
            setUserData({ uid: 'admin_1', username: 'kemaldev', role: 'admin', isActive: true });
          }, 1000);
          return;
        }
        
        await showAlert('Kesalahan', 'Username atau Password salah!', 'error');
      }
    } catch (error) {
      console.error('Login error', error);
      await showAlert('Kesalahan', 'Login gagal. Periksa koneksi internet Anda.', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (!isHydrated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-4 border-[#5A29D6]/30 border-t-[#5A29D6] animate-spin" />
          <p className="text-slate-500 font-semibold text-xs">Memuat...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row w-full overflow-x-hidden font-sans">
      
      {/* LEFT PANEL - DESKTOP ONLY */}
      <div className="relative hidden lg:flex lg:w-[40%] xl:w-[45%] flex-col justify-between p-12 text-white overflow-hidden select-none">
        {/* Background Gradient S-Curve SVG Overlay */}
        <div className="absolute inset-0 w-full h-full z-0">
          <svg className="w-full h-full" viewBox="0 0 400 800" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="purpleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#31108F" />
                <stop offset="60%" stopColor="#4A14A3" />
                <stop offset="100%" stopColor="#1E0A4F" />
              </linearGradient>
            </defs>
            {/* The main panel color filling from left to the S-curve */}
            <path d="M0,0 L340,0 Q290,200 360,400 T310,800 L0,800 Z" fill="url(#purpleGrad)" />
            {/* Green thick border running along the S-curve */}
            <path d="M340,0 Q290,200 360,400 T310,800" stroke="#16A34A" strokeWidth="8" strokeLinecap="round" fill="none" />
          </svg>
        </div>

        {/* Subtle Islamic Grid Pattern (Top Left Overlay) */}
        <div className="absolute top-0 left-0 w-80 h-80 opacity-[0.03] text-white pointer-events-none z-10">
          <svg className="w-full h-full" viewBox="0 0 100 100" fill="currentColor">
            <pattern id="islamicGrid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M10 0 L13 7 L20 10 L13 13 L10 20 L7 13 L0 10 L7 7 Z" fill="none" stroke="currentColor" strokeWidth="0.5" />
              <circle cx="10" cy="10" r="1.5" fill="none" stroke="currentColor" strokeWidth="0.5" />
            </pattern>
            <rect width="100" height="100" fill="url(#islamicGrid)" />
          </svg>
        </div>

        {/* Detailed Mosque Silhouette at the Bottom */}
        <div className="absolute bottom-0 left-0 w-full h-64 opacity-[0.12] pointer-events-none z-10 select-none">
          <svg className="absolute bottom-0 left-0 w-full h-full" viewBox="0 0 400 200" preserveAspectRatio="none" fill="#130430">
            <path d="
              M 0 200 
              L 0 130 
              L 12 130 
              L 12 60 C 12 55 15 50 15 45 C 15 50 18 55 18 60 L 18 130
              L 35 130
              L 35 110 C 35 85 45 75 55 75 C 65 75 75 85 75 110 L 75 130
              L 90 130
              L 90 40 C 90 35 94 30 94 22 C 94 30 98 35 98 40 L 98 130
              L 115 130
              L 115 90 C 115 55 130 45 145 45 C 160 45 175 55 175 90 L 175 130
              L 190 130
              L 190 60 C 190 55 194 50 194 42 C 194 50 198 55 198 60 L 198 130
              L 220 130
              L 220 100 C 220 80 230 70 240 70 C 250 70 260 80 260 100 L 260 130
              L 275 130
              L 275 70 C 275 65 278 60 278 55 C 278 60 281 65 281 70 L 281 130
              L 300 130
              L 300 200
              Z
            " />
          </svg>
        </div>

        {/* Top Section: Logo, Title, and Description */}
        <div className="relative z-20 flex flex-col items-center mt-6">
          <Logo dark={false} />
          
          <h1 className="text-4xl font-extrabold text-white leading-tight text-center mt-6">
            TPQ <span className="text-emerald-400">Nurul</span> Karomah
          </h1>
          <p className="text-sm font-semibold text-emerald-400 tracking-wider mt-1 text-center uppercase">
            Sistem Informasi Digital
          </p>
          
          {/* Star Divider */}
          <div className="flex items-center gap-3 w-40 mt-4 mb-4">
            <div className="h-[2px] bg-white/20 flex-1"></div>
            <svg className="w-5 h-5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <rect x="7" y="7" width="10" height="10" rx="1.5" transform="rotate(45 12 12)" />
            </svg>
            <div className="h-[2px] bg-white/20 flex-1"></div>
          </div>

          <p className="text-sm text-white/80 text-center max-w-xs leading-relaxed">
            Memudahkan absensi santri, monitoring kehadiran, dan laporan secara digital.
          </p>
        </div>

        {/* Bottom Section: Translucent Floating Badge */}
        <div className="relative z-20 w-full max-w-sm mx-auto mb-6">
          <div className="bg-white/10 backdrop-blur-md border border-white/15 p-4 rounded-2xl flex items-center gap-3 shadow-lg">
            <div className="bg-emerald-500/20 text-emerald-400 p-2.5 rounded-xl flex-shrink-0">
              <Shield className="w-6 h-6" />
            </div>
            <div className="text-left">
              <h4 className="font-bold text-white text-sm leading-snug">Aman, Cepat, dan Terpercaya</h4>
              <p className="text-xs text-white/70">Data Anda terlindungi dengan sistem keamanan terbaik.</p>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT PANEL - DESKTOP OR MAIN CONTENT - MOBILE */}
      <div className="flex-1 flex flex-col h-screen lg:h-auto lg:min-h-screen overflow-hidden lg:overflow-y-auto relative">
        
        {/* Back Button (hidden in native mobile app) */}
        {!isNativeApp() && (
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => navigate('/')}
            className="absolute top-4 left-4 md:top-6 md:left-6 z-50 flex items-center gap-1.5 px-3 py-1.5 bg-white/80 hover:bg-white border border-gray-200/80 rounded-xl text-gray-600 hover:text-gray-900 font-semibold text-xs shadow-sm hover:shadow transition-all backdrop-blur-sm cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </motion.button>
        )}
        
        {/* Main Content Area */}
        <div className="flex-1 flex flex-col justify-center items-center p-3 md:p-8 lg:p-12 z-20 overflow-hidden">
          
          {/* MOBILE HEADER (placed here to center the whole layout vertically) */}
          <div className="lg:hidden flex flex-col items-center pb-4 px-4 select-none animate-fade-in">
            <Logo dark={true} />
            
            <h1 className="text-2xl font-extrabold text-gray-900 mt-2.5 leading-none text-center">
              TPQ <span className="text-emerald-500">Nurul</span> Karomah
            </h1>
            <p className="text-xs font-semibold text-emerald-600 tracking-widest mt-1 text-center uppercase">
              Sistem Informasi Digital
            </p>
            
            {/* Star Divider */}
            <div className="flex items-center gap-2.5 w-28 mt-2 mb-1">
              <div className="h-[2px] bg-emerald-500/20 flex-1"></div>
              <svg className="w-3.5 h-3.5 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="7" y="7" width="10" height="10" rx="1.5" transform="rotate(45 12 12)" />
              </svg>
              <div className="h-[2px] bg-emerald-500/20 flex-1"></div>
            </div>
          </div>

          <div className="w-full max-w-sm lg:max-w-md bg-white rounded-3xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.06)] border border-gray-100 p-5 md:p-10">
            
            <div className="text-center mb-4 lg:mb-8">
              <h2 className="text-xl lg:text-2xl font-extrabold text-gray-900 tracking-tight">Selamat Datang</h2>
              <p className="text-xs lg:text-sm text-gray-500 mt-0.5 lg:mt-1">Masuk ke sistem untuk melanjutkan</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4 lg:space-y-5">
              
              {/* Username field */}
              <div>
                <label className="block text-[#5A29D6] font-semibold text-xs lg:text-sm mb-1 lg:mb-1.5 text-left" htmlFor="username">
                  Username / NIP / NIS
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-purple-500 focus-within:ring-2 focus-within:ring-purple-200 transition-all bg-white overflow-hidden">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-purple-500">
                    <User className="w-5 h-5" />
                  </span>
                  <input
                    id="username"
                    type="text"
                    placeholder="Masukkan username / NIP / NIS"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    className="w-full pl-12 pr-4 py-2.5 lg:py-3 bg-transparent text-gray-900 placeholder:text-gray-400 focus:outline-none text-sm transition-all"
                  />
                </div>
              </div>

              {/* Password field */}
              <div>
                <label className="block text-[#5A29D6] font-semibold text-xs lg:text-sm mb-1 lg:mb-1.5 text-left" htmlFor="password">
                  Password
                </label>
                <div className="relative rounded-xl border border-gray-200 focus-within:border-purple-500 focus-within:ring-2 focus-within:ring-purple-200 transition-all bg-white overflow-hidden">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-purple-500">
                    <Lock className="w-5 h-5" />
                  </span>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Masukkan password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full pl-12 pr-12 py-2.5 lg:py-3 bg-transparent text-gray-900 placeholder:text-gray-400 focus:outline-none text-sm transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={loading || isTransitioning}
                className="w-full mt-4 lg:mt-6 bg-[#5A29D6] hover:bg-[#4C1D95] text-white py-2.5 lg:py-3.5 rounded-xl font-bold transition-all shadow-[0_4px_12px_rgba(90,41,214,0.25)] hover:shadow-[0_6px_20px_rgba(90,41,214,0.35)] flex items-center justify-center gap-2 text-sm lg:text-base disabled:opacity-50 cursor-pointer overflow-hidden relative"
              >
                <AnimatePresence mode="wait">
                  {loading || isTransitioning ? (
                    <motion.div
                      key="loading"
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -15 }}
                      className="flex items-center gap-2"
                    >
                      <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      <span>Memproses...</span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="normal"
                      initial={{ opacity: 0, y: -15 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 15 }}
                      className="flex items-center justify-center gap-2 w-full"
                    >
                      <span>Masuk ke Sistem</span>
                      <ArrowRight className="w-5 h-5" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.button>

              {/* WhatsApp Contact Note */}
              <div className="mt-6 text-center text-xs lg:text-sm text-gray-500">
                <span>Belum punya akun atau lupa password? </span>
                <a
                  href="https://wa.me/6281280804211?text=Assalamualaikum%20Admin%20TPQ%20Nurul%20Karomah,%20saya%20butuh%20bantuan%20terkait%20akun%20saya."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-600 hover:text-emerald-700 font-bold inline-flex items-center gap-1 hover:underline transition-colors"
                >
                  Hubungi Admin via WhatsApp
                </a>
              </div>

            </form>
          </div>

          {/* Floating badge for mobile (grouping it right below the card for a tight layout) */}
          <div className="lg:hidden w-full max-w-sm mt-3 bg-white border border-gray-100 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] p-2.5 px-3 rounded-xl flex items-center gap-3">
            <div className="bg-emerald-50 text-emerald-600 p-1.5 rounded-lg flex-shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="text-left">
              <h4 className="font-bold text-gray-800 text-xs leading-snug">Aman, Cepat, dan Terpercaya</h4>
              <p className="text-[10px] text-gray-500">Data Anda terlindungi dengan sistem keamanan terbaik.</p>
            </div>
          </div>
        </div>

        {/* MOBILE FOOTER / MOSQUE SILHOUETTE (Only visible on screens < lg) */}
        <div className="lg:hidden mt-auto w-full">
          {/* Mosque background vector for mobile */}
          <div className="relative w-full h-14 overflow-hidden pointer-events-none select-none">
            <svg className="absolute bottom-0 left-0 w-full h-full opacity-[0.12]" viewBox="0 0 400 100" preserveAspectRatio="none" fill="#3B13A7">
              <path d="
                M 0 100 
                L 0 50 
                L 10 50 
                L 10 20 C 10 15 13 10 13 5 C 13 10 16 15 16 20 L 16 50
                L 30 50
                L 30 40 C 30 30 38 25 45 25 C 52 25 60 30 60 40 L 60 50
                L 72 50
                L 72 10 C 72 5 75 0 75 -5 C 75 0 78 5 78 10 L 78 50
                L 90 50
                L 90 30 C 90 15 100 10 110 10 C 120 10 130 15 130 30 L 130 50
                L 142 50
                L 142 20 C 142 15 145 10 145 5 C 145 10 148 15 148 20 L 148 50
                L 165 50
                L 165 35 C 165 25 172 20 180 20 C 188 20 195 25 195 35 L 195 50
                L 205 50
                L 205 25 C 205 20 208 15 208 10 C 208 15 211 20 211 25 L 211 50
                L 225 50
                L 225 100
                Z
              " />
            </svg>
          </div>
        </div>

        {/* DESKTOP FOOTER (Only visible on lg) */}
        <div className="hidden lg:flex flex-col items-center gap-1.5 pb-8 text-xs text-gray-500 select-none">
          <div className="flex items-center gap-1.5 text-emerald-600 font-semibold">
            <Shield className="w-4 h-4" />
            <span>Aman, Cepat, dan Terpercaya</span>
          </div>
          <span>© 2024 TPQ Nurul Karomah</span>
        </div>

      </div>

      <AnimatePresence>
        {isTransitioning && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-gradient-to-br from-[#2E0B85]/95 to-[#1A0652]/95 backdrop-blur-md z-[9999] flex flex-col items-center justify-center text-white"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="flex flex-col items-center gap-6 p-8 rounded-3xl bg-white/5 border border-white/10 shadow-2xl max-w-sm text-center"
            >
              {/* Animated star/spinner pattern */}
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
                className="text-emerald-400"
              >
                <svg className="w-16 h-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="6" y="6" width="12" height="12" rx="2" transform="rotate(45 12 12)" />
                  <rect x="7.5" y="7.5" width="9" height="9" rx="1.5" transform="rotate(15 12 12)" />
                </svg>
              </motion.div>
              <div className="space-y-2">
                <h3 className="text-xl font-extrabold text-white">Verifikasi Berhasil</h3>
                <p className="text-sm text-emerald-400 font-semibold tracking-wider uppercase">Masuk ke Sistem...</p>
                <p className="text-xs text-white/60">Mempersiapkan dasbor halaman Anda secara aman.</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
