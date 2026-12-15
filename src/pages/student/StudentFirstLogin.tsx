import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { syncCurrentAuthPassword } from '@/lib/authHelper';
import { useAuthStore } from '@/store/authStore';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Shield } from '@/components/VadivamIcons';

export default function StudentFirstLogin() {
  const { userData, setUserData, logout } = useAuthStore();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!userData || userData.role !== 'student') {
    navigate('/login', { replace: true });
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.trim().length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword.trim() === '1234') {
      setError('Password baru tidak boleh sama dengan password bawaan (1234).');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      await syncCurrentAuthPassword(newPassword.trim());
      await updateDoc(doc(db, 'users', userData.uid || userData.username), {
        isFirstLogin: false,
        authMigrated: true,
      });

      setUserData({
        ...userData,
        isFirstLogin: false,
      });

      navigate('/santri', { replace: true });
    } catch (err: any) {
      console.error('[StudentFirstLogin] error:', err);
      setError(
        err?.code === 'auth/requires-recent-login'
          ? 'Sesi habis. Silakan keluar lalu login ulang untuk mengganti password.'
          : 'Gagal menyimpan password baru. Coba lagi.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-purple-100 text-[#5A29D6] mx-auto flex items-center justify-center">
            <Shield className="w-8 h-8" />
          </div>
          <span className="inline-block text-[10px] font-black uppercase tracking-widest bg-amber-100 text-amber-800 px-3 py-0.5 rounded-full">
            Login Pertama Akun Santri
          </span>
          <h1 className="text-xl font-black text-slate-900">
            Assalamu&apos;alaikum, {userData.displayName || userData.username}!
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            Demi keamanan akun santri (<strong>{userData.username}</strong>), silakan ganti password
            bawaan (<code>1234</code>) dengan password barumu sekarang.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 block">Password Baru</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-11 pl-10 pr-11 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30 focus:border-[#5A29D6]"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-600 block">Ulangi Password Baru</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="w-full h-11 pl-10 pr-11 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30 focus:border-[#5A29D6]"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-extrabold text-sm shadow-lg shadow-purple-500/25 hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Password & Masuk'}
          </button>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            className="w-full py-2 text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            Keluar ke Halaman Login
          </button>
        </form>
      </div>
    </div>
  );
}
