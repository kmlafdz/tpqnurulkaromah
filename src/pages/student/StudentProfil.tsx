import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { getHomePathForRole, syncCurrentAuthPassword } from '@/lib/authHelper';
import { isNativeApp } from '@/lib/platform';
import { useAlertConfirm } from '@/components/AlertConfirm';
import AccountSwitcher from '@/components/AccountSwitcher';
import AppInfoCard from '@/components/AppInfoCard';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  LogOut,
  Shield,
  UserCircle,
} from '@/components/VadivamIcons';

export default function StudentProfil() {
  const { userData, logout } = useAuthStore();
  const { showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const studentNis = userData?.studentId || userData?.username || '';

  const [studentData, setStudentData] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!studentNis) return;
    getDoc(doc(db, 'students', studentNis))
      .then((snap) => {
        if (snap.exists()) setStudentData(snap.data());
      })
      .catch(() => {});
  }, [studentNis]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.trim().length < 6) {
      setPwMsg({ type: 'error', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'error', text: 'Konfirmasi password tidak cocok.' });
      return;
    }
    setSavingPw(true);
    try {
      await syncCurrentAuthPassword(newPassword.trim());
      setPwMsg({ type: 'success', text: 'Password akun santri berhasil diperbarui!' });
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setPwMsg({ type: 'error', text: 'Gagal memperbarui password. Coba login ulang.' });
    } finally {
      setSavingPw(false);
    }
  };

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

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-20 text-white">
        <h1 className="text-xl font-black">Profil Santri</h1>
        <p className="text-purple-200 text-xs mt-1">Data diri &amp; pengaturan akun santri</p>
      </div>

      <div className="px-4 md:px-8 -mt-14 pb-8 max-w-2xl mx-auto space-y-4">
        <div className="bg-white rounded-3xl shadow-xl shadow-purple-900/5 p-6 border border-slate-100 text-center">
          <div className="w-22 h-22 rounded-full mx-auto mb-3 overflow-hidden ring-4 ring-purple-100 bg-purple-50 flex items-center justify-center">
            {studentData?.photoUrl ? (
              <img src={studentData.photoUrl} alt={studentData.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-2xl font-black text-purple-400">
                {(studentData?.name || userData?.displayName || 'S').charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <h2 className="text-lg font-black text-slate-900">
            {studentData?.name || userData?.displayName || 'Santri'}
          </h2>
          <p className="text-xs font-mono text-slate-500 mt-0.5">
            Username: <strong className="text-[#5A29D6]">{userData?.username}</strong> • NIS: {studentNis}
          </p>
          <span className="inline-block mt-2 bg-purple-100 text-purple-700 text-[11px] font-bold px-3 py-1 rounded-full">
            {studentData?.className || '-'}
          </span>
        </div>

        {/* Read-only Student Info (no profile editing or class transfer for student role) */}
        <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-xs space-y-2.5">
          <div className="flex items-center gap-2 mb-2">
            <UserCircle className="w-4 h-4 text-[#5A29D6]" />
            <h3 className="text-sm font-black text-slate-800">Biodata Santri</h3>
          </div>
          {[
            { label: 'Nama Lengkap', value: studentData?.name },
            { label: 'Username Santri', value: userData?.username },
            { label: 'NIS', value: studentNis },
            { label: 'Kelas', value: studentData?.className },
            { label: 'Jenis Kelamin', value: studentData?.gender === 'L' ? 'Laki-laki' : studentData?.gender === 'P' ? 'Perempuan' : '-' },
            { label: 'Tempat Lahir', value: studentData?.birthPlace || '-' },
            { label: 'Tanggal Lahir', value: studentData?.birthDate || '-' },
          ].map((row) => (
            <div key={row.label} className="flex justify-between py-2 border-b border-slate-50 last:border-0 text-xs">
              <span className="font-semibold text-slate-400">{row.label}</span>
              <span className="font-bold text-slate-800">{row.value || '-'}</span>
            </div>
          ))}
        </div>

        {/* Change Password */}
        <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <Shield className="w-4 h-4 text-[#5A29D6]" />
            <h3 className="text-sm font-black text-slate-800">Ganti Password</h3>
          </div>
          {pwMsg && (
            <div
              className={`flex items-center gap-2 p-3 rounded-2xl mb-3 text-xs font-semibold ${
                pwMsg.type === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
              }`}
            >
              {pwMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{pwMsg.text}</span>
            </div>
          )}
          <form onSubmit={handlePasswordChange} className="space-y-3">
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru (min. 6 karakter)"
                required
                className="w-full h-11 px-4 pr-11 bg-slate-50 border border-slate-200 rounded-2xl text-sm"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="relative">
              <input
                type={showConfirmPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi password baru"
                required
                className="w-full h-11 px-4 pr-11 bg-slate-50 border border-slate-200 rounded-2xl text-sm"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
              >
                {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={savingPw}
              className="w-full h-11 rounded-2xl bg-[#5A29D6] hover:bg-[#491BB8] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {savingPw ? 'Menyimpan...' : 'Simpan Password'}
            </button>
          </form>
        </div>

        <AccountSwitcher />
        <AppInfoCard />

        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-12 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Keluar dari Akun Santri
        </button>
      </div>
    </div>
  );
}
