import { useState, useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { isNativeApp } from '@/lib/platform';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '@/lib/firebase';
import { collection, doc, getDoc, getDocs, updateDoc, setDoc } from 'firebase/firestore';
import { UserCircle, Shield, Eye, EyeOff, CheckCircle2, AlertCircle, Edit3, Save, X, Lock, LogOut, Repeat } from '@/components/VadivamIcons';
import { useAlertConfirm } from '@/components/AlertConfirm';
import AccountSwitcher from '@/components/AccountSwitcher';
import AppInfoCard from '@/components/AppInfoCard';
import { ensureStudentAccount, getHomePathForRole } from '@/lib/authHelper';

export default function ParentProfil() {
  const { userData, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const { showConfirm: askConfirm } = useAlertConfirm();
  const [studentData, setStudentData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const handleLogout = async () => {
    const ok = await askConfirm(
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

  // Profile edit states
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    birthDate: '',
    parentName: '',
    parentPhone: '',
    gender: ''
  });
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form states
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Class transfer states (1-month cooldown)
  const [availableClasses, setAvailableClasses] = useState<string[]>([
    'KELAS A',
    'KELAS B',
    'KELAS C',
    'KELAS D',
    'KELAS E',
  ]);
  const [targetClass, setTargetClass] = useState('');
  const [transferringClass, setTransferringClass] = useState(false);
  const [classMessage, setClassMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const getFriendlyClassName = (className: string) => {
    switch (className?.toUpperCase()) {
      case 'KELAS A': return 'Kelas A (Sore)';
      case 'KELAS B': return 'Kelas B (Sore)';
      case 'KELAS C': return 'Kelas C (Sore)';
      case 'KELAS D': return 'Kelas D (Malam)';
      case 'KELAS E': return 'Kelas E (Malam)';
      default: return className;
    }
  };

  useEffect(() => {
    getDocs(collection(db, 'classes'))
      .then((snap) => {
        const names = snap.docs
          .map((d) => String(d.data()?.name || d.id || '').trim().toUpperCase())
          .filter(Boolean)
          .sort();
        if (names.length > 0) setAvailableClasses(names);
      })
      .catch(() => {});
  }, []);

  // Load student profile
  const fetchStudentData = async () => {
    if (!userData?.username) return;
    try {
      const snap = await getDoc(doc(db, 'students', userData.username));
      if (snap.exists()) {
        const data = snap.data();
        setStudentData(data);
        setEditForm({
          name: data.name || '',
          birthDate: data.birthDate || '',
          parentName: data.parentName || '',
          parentPhone: data.parentPhone || '',
          gender: data.gender || ''
        });
      }
    } catch (err) {
      console.error("Error fetching profile:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudentData();
  }, [userData]);

  // Handle force edit redirect state from layout
  useEffect(() => {
    if (location.state?.forceEdit && studentData) {
      setIsEditing(true);
      setProfileMessage({
        type: 'error',
        text: 'Wajib mengisi data profil anak, nama orang tua, dan nomor WhatsApp untuk pertama kali.'
      });
    }
  }, [location.state, studentData]);

  // Check if profile is incomplete
  const isProfileIncomplete = studentData 
    ? !(studentData.name && studentData.birthDate && studentData.parentName && studentData.parentPhone && studentData.gender)
    : true;

  // Check if profile is editable (1-month cooldown rule)
  const checkIsEditable = () => {
    if (!studentData) return true;
    if (isProfileIncomplete) return true; // Always editable if incomplete
    if (!studentData.lastProfileUpdate) return true;

    const lastUpdate = new Date(studentData.lastProfileUpdate);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - lastUpdate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays >= 30; // Editable if 30 days or more
  };

  const canEditProfile = checkIsEditable();

  const getCooldownText = () => {
    if (!studentData?.lastProfileUpdate) return '';
    const lastUpdate = new Date(studentData.lastProfileUpdate);
    const nextUpdate = new Date(lastUpdate.getTime() + 30 * 24 * 60 * 60 * 1000);
    return `Profil Anda baru saja diperbarui pada ${lastUpdate.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}. Anda dapat memperbarui profil kembali setelah ${nextUpdate.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} (1 bulan sekali).`;
  };

  // Class transfer 1-month (30-day) cooldown
  const checkCanTransferClass = () => {
    if (!studentData?.lastClassTransfer) return true;
    const lastTransfer = new Date(studentData.lastClassTransfer);
    const diffMs = Date.now() - lastTransfer.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    return diffDays >= 30;
  };

  const canTransferClass = checkCanTransferClass();

  const getClassTransferCooldownText = () => {
    if (!studentData?.lastClassTransfer) return '';
    const lastTransfer = new Date(studentData.lastClassTransfer);
    const nextTransfer = new Date(lastTransfer.getTime() + 30 * 24 * 60 * 60 * 1000);
    return `Pindah kelas terakhir dilakukan pada ${lastTransfer.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}. Anda dapat pindah kelas kembali setelah ${nextTransfer.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} (maksimal 1 bulan sekali).`;
  };

  const handleClassTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setClassMessage(null);
    if (!userData?.username || !studentData) return;

    const currentClass = String(studentData.className || '').trim().toUpperCase();
    const nextClass = targetClass.trim().toUpperCase();

    if (!canTransferClass) {
      setClassMessage({ type: 'error', text: getClassTransferCooldownText() });
      return;
    }
    if (!nextClass) {
      setClassMessage({ type: 'error', text: 'Pilih kelas tujuan terlebih dahulu.' });
      return;
    }
    if (nextClass === currentClass) {
      setClassMessage({ type: 'error', text: 'Kelas tujuan tidak boleh sama dengan kelas saat ini.' });
      return;
    }

    const ok = await askConfirm(
      'Konfirmasi Pindah Kelas',
      `Yakin ingin memindahkan ${studentData.name || 'santri'} dari ${getFriendlyClassName(currentClass || '-')} ke ${getFriendlyClassName(nextClass)}? Opsi pindah kelas hanya dapat dilakukan 1 bulan sekali.`,
      { confirmText: 'Ya, Pindah Kelas' }
    );
    if (!ok) return;

    setTransferringClass(true);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, 'students', userData.username), {
        className: nextClass,
        lastClassTransfer: nowIso,
      });

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'TRANSFER_STUDENT_CLASS',
        user: `Ortu ${userData.username}`,
        details: `Santri ${studentData.name || userData.username} (NIS: ${userData.username}) pindah kelas dari ${currentClass || '-'} ke ${nextClass}`,
        timestamp: nowIso,
      });

      setClassMessage({
        type: 'success',
        text: `Berhasil pindah ke ${getFriendlyClassName(nextClass)}!`,
      });
      setTargetClass('');
      fetchStudentData();
    } catch (err) {
      console.error('Gagal pindah kelas:', err);
      setClassMessage({ type: 'error', text: 'Gagal memproses pindah kelas. Coba lagi.' });
    } finally {
      setTransferringClass(false);
    }
  };

  // Profile Update Handler
  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);

    // Basic WA phone validation
    const phoneDigits = editForm.parentPhone.replace(/[^0-9]/g, '');
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      setProfileMessage({ type: 'error', text: 'Nomor WhatsApp tidak valid (minimal 9 digit, maksimal 15 digit)' });
      return;
    }

    if (!editForm.name.trim() || !editForm.birthDate || !editForm.parentName.trim()) {
      setProfileMessage({ type: 'error', text: 'Semua kolom wajib diisi' });
      return;
    }

    setSavingProfile(true);
    try {
      const studentRef = doc(db, 'students', userData!.username);
      const updateData = {
        name: editForm.name.trim().toUpperCase(),
        birthDate: editForm.birthDate,
        parentName: editForm.parentName.trim().toUpperCase(),
        parentPhone: phoneDigits,
        gender: editForm.gender,
        lastProfileUpdate: new Date().toISOString()
      };

      await updateDoc(studentRef, updateData);

      // Audit Log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'UPDATE_PARENT_PROFILE',
        user: `Ortu ${userData!.username}`,
        details: `Memperbarui profil santri/ortu NIS: ${userData!.username}`,
        timestamp: new Date().toISOString()
      });

      setProfileMessage({ type: 'success', text: 'Profil berhasil diperbarui!' });
      setIsEditing(false);
      // Fetch latest data to update UI
      fetchStudentData();
    } catch (err) {
      console.error(err);
      setProfileMessage({ type: 'error', text: 'Gagal memperbarui profil. Coba lagi.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword.length < 6) {
      setPasswordMessage({ type: 'error', text: 'Password minimal 6 karakter' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'Konfirmasi password tidak cocok' });
      return;
    }

    setSavingPassword(true);
    try {
      await updateDoc(doc(db, 'users', userData!.username), { password: newPassword });
      setPasswordMessage({ type: 'success', text: 'Password berhasil diperbarui!' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordMessage({ type: 'error', text: 'Gagal memperbarui password. Coba lagi.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const getInitial = (name: string) => name?.charAt(0)?.toUpperCase() || '?';

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-8 h-8 rounded-full border-4 border-purple-200 border-t-[#7C3AED] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-20">
        <h1 className="text-xl font-black text-white">Profil</h1>
        <p className="text-purple-300 text-xs mt-1">Data akun & santri Anda</p>
      </div>

      <div className="px-4 md:px-8 -mt-14 pb-8 space-y-4">

        {/* Profile Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-purple-900/10 p-6 border border-gray-100 text-center">
          {/* Photo */}
          <div className="w-24 h-24 rounded-full mx-auto mb-4 overflow-hidden ring-4 ring-purple-100 bg-purple-50 flex items-center justify-center">
            {studentData?.photoUrl ? (
              <img src={studentData.photoUrl} alt={studentData.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-3xl font-black text-purple-400">{getInitial(studentData?.name || '')}</span>
            )}
          </div>
          <h2 className="text-lg font-black text-gray-900">{studentData?.name || 'Santri'}</h2>
          <p className="text-xs font-mono text-gray-400 mt-1">NIS: {userData?.username}</p>
          <span className="inline-block mt-2 bg-purple-100 text-purple-700 text-[11px] font-bold px-3 py-1 rounded-full">
            Kelas {studentData?.className || '-'}
          </span>
        </div>

        {/* Info & Edit Card */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <UserCircle className="w-4 h-4 text-purple-500" />
              <h3 className="text-sm font-black text-gray-800">Data Santri & Wali</h3>
            </div>
            {!isEditing && canEditProfile && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-1.5 text-xs font-bold text-purple-600 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Ubah Profil
              </button>
            )}
          </div>

          {profileMessage && (
            <div className={`flex items-start gap-2 p-3 rounded-2xl mb-4 text-xs font-semibold ${
              profileMessage.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {profileMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{profileMessage.text}</span>
            </div>
          )}

          {/* Cooldown Info Banner */}
          {!isEditing && !canEditProfile && (
            <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl mb-4 text-xs font-medium leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold">Perubahan Terkunci</p>
                <p className="mt-0.5 text-amber-700">{getCooldownText()}</p>
              </div>
            </div>
          )}

          {isEditing ? (
            <form onSubmit={handleProfileUpdate} className="space-y-4">
              {/* Child Full Name */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-gray-500">Nama Lengkap Anak</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="Masukkan nama lengkap anak"
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                />
              </div>

              {/* Child Birth Date */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-gray-500">Tanggal Lahir Anak</label>
                <input
                  type="date"
                  required
                  value={editForm.birthDate}
                  onChange={e => setEditForm({ ...editForm, birthDate: e.target.value })}
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                />
              </div>

              {/* Child Gender */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-gray-500">Jenis Kelamin Anak</label>
                <select
                  required
                  value={editForm.gender}
                  onChange={e => setEditForm({ ...editForm, gender: e.target.value })}
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                >
                  <option value="">Pilih Jenis Kelamin</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>

              {/* Parent Name */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-gray-500">Nama Orang Tua / Wali</label>
                <input
                  type="text"
                  required
                  value={editForm.parentName}
                  onChange={e => setEditForm({ ...editForm, parentName: e.target.value })}
                  placeholder="Masukkan nama orang tua/wali"
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                />
              </div>

              {/* Whatsapp/Phone */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-gray-500">Nomor WhatsApp Aktif</label>
                <input
                  type="tel"
                  required
                  value={editForm.parentPhone}
                  onChange={e => setEditForm({ ...editForm, parentPhone: e.target.value })}
                  placeholder="Contoh: 08123456789"
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                {!isProfileIncomplete && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setProfileMessage(null);
                    }}
                    className="flex-1 h-11 border border-gray-200 hover:bg-gray-50 text-gray-500 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="flex-1 h-11 bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-2xl font-bold text-sm shadow-lg shadow-teal-500/20 hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {[
                { label: 'Nama Lengkap Santri', value: studentData?.name },
                { label: 'NIS Santri (Login Wali)', value: userData?.username },
                { label: 'Username Akun Santri', value: studentData?.studentUsername || 'Belum diaktifkan' },
                { label: 'Kelas Santri',        value: studentData?.className },
                { label: 'Jenis Kelamin Santri', value: studentData?.gender === 'L' ? 'Laki-laki' : studentData?.gender === 'P' ? 'Perempuan' : '-' },
                { label: 'Tanggal Lahir Santri', value: studentData?.birthDate },
                { label: 'Nama Orang Tua/Wali',  value: studentData?.parentName },
                { label: 'No. HP Orang Tua (WA)', value: studentData?.parentPhone || '-' },
              ].map(row => (
                <div key={row.label} className="flex items-start justify-between gap-4 py-2 border-b border-gray-50 last:border-0">
                  <span className="text-xs font-semibold text-gray-400 shrink-0">{row.label}</span>
                  <span className="text-xs font-bold text-gray-800 text-right">{row.value || '-'}</span>
                </div>
              ))}

              {!studentData?.studentUsername && userData?.username && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const uname = await ensureStudentAccount(userData.username, studentData?.name || 'SANTRI');
                      setProfileMessage({
                        type: 'success',
                        text: `Akun santri aktif! Username: ${uname} • Password awal: 1234 (wajib diganti saat login pertama).`,
                      });
                      fetchStudentData();
                    } catch {
                      setProfileMessage({ type: 'error', text: 'Gagal mengaktifkan akun santri.' });
                    }
                  }}
                  className="w-full mt-2 py-2.5 px-4 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  Aktifkan Akun Login Santri (Password Awal: 1234)
                </button>
              )}

              {/* Incomplete profile indicator / button */}
              {!canEditProfile && (
                <div className="mt-4 flex items-center justify-center gap-2 p-3 bg-slate-50 border border-slate-200 text-slate-400 rounded-2xl text-xs font-bold select-none cursor-not-allowed">
                  <Lock className="w-4 h-4" />
                  Edit Terkunci (1 Bulan Sekali)
                </div>
              )}
            </div>
          )}
        </div>

        {/* Class transfer card (1x per month) */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Repeat className="w-4 h-4 text-purple-500" />
              <h3 className="text-sm font-black text-gray-800">Pindah Kelas Santri</h3>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
              1 Bulan Sekali
            </span>
          </div>

          <p className="text-xs text-gray-500 mb-4 leading-relaxed">
            Kelas saat ini:{' '}
            <span className="font-extrabold text-gray-800">
              {getFriendlyClassName(studentData?.className || '-')}
            </span>
            . Anda dapat memindahkan kelas santri maksimal 1 kali setiap 30 hari.
          </p>

          {classMessage && (
            <div className={`flex items-start gap-2 p-3 rounded-2xl mb-4 text-xs font-semibold ${
              classMessage.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {classMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{classMessage.text}</span>
            </div>
          )}

          {!canTransferClass ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl text-xs font-medium leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-bold">Pindah Kelas Terkunci</p>
                  <p className="mt-0.5 text-amber-700">{getClassTransferCooldownText()}</p>
                </div>
              </div>
              <div className="flex items-center justify-center gap-2 p-3 bg-slate-50 border border-slate-200 text-slate-400 rounded-2xl text-xs font-bold select-none cursor-not-allowed">
                <Lock className="w-4 h-4" />
                Terkunci (1 Bulan Sekali)
              </div>
            </div>
          ) : (
            <form onSubmit={handleClassTransfer} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-500 block mb-1">
                  Pilih Kelas Tujuan
                </label>
                <select
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  required
                  className="w-full h-11 px-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/35 focus:border-[#7C3AED] transition-all"
                >
                  <option value="">-- Pilih Kelas Baru --</option>
                  {availableClasses
                    .filter((c) => c !== String(studentData?.className || '').trim().toUpperCase())
                    .map((cls) => (
                      <option key={cls} value={cls}>
                        {getFriendlyClassName(cls)}
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={transferringClass || !targetClass}
                className="w-full h-11 bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white rounded-2xl font-bold text-sm shadow-lg shadow-purple-500/20 hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Repeat className="w-4 h-4" />
                {transferringClass ? 'Memindahkan...' : 'Pindah Kelas'}
              </button>
            </form>
          )}
        </div>

        {/* Password change card */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-purple-500" />
            <h3 className="text-sm font-black text-gray-800">Ganti Password</h3>
          </div>

          {passwordMessage && (
            <div className={`flex items-center gap-2 p-3 rounded-2xl mb-4 text-xs font-semibold ${
              passwordMessage.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {passwordMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              {passwordMessage.text}
            </div>
          )}

          <form onSubmit={handlePasswordUpdate} className="space-y-3">
            {/* New password */}
            <div>
              <label className="text-[11px] font-bold text-gray-500 block mb-1">Password Baru</label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  required
                  className="w-full h-11 px-4 pr-11 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED] transition-all"
                />
                <button type="button" onClick={() => setShowNew(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm password */}
            <div>
              <label className="text-[11px] font-bold text-gray-500 block mb-1">Konfirmasi Password Baru</label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                  required
                  className="w-full h-11 px-4 pr-11 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED] transition-all"
                />
                <button type="button" onClick={() => setShowConfirm(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Strength indicator */}
            {newPassword.length > 0 && (
              <div>
                <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${
                    newPassword.length >= 10 ? 'bg-green-500 w-full' :
                    newPassword.length >= 8 ? 'bg-yellow-400 w-2/3' :
                    newPassword.length >= 6 ? 'bg-orange-400 w-1/3' :
                    'bg-red-400 w-1/6'
                  }`} />
                </div>
                <p className="text-[10px] text-gray-400 mt-1">
                  {newPassword.length >= 10 ? 'Kuat' : newPassword.length >= 8 ? 'Sedang' : newPassword.length >= 6 ? 'Lemah' : 'Terlalu pendek'}
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={savingPassword}
              className="w-full h-11 bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white rounded-2xl font-bold text-sm shadow-lg shadow-purple-900/30 hover:opacity-90 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              {savingPassword ? 'Menyimpan...' : 'Perbarui Password'}
            </button>
          </form>
        </div>

        {/* Login info */}
        <div className="bg-purple-50 border border-purple-100 rounded-2xl p-4">
          <p className="text-[11px] font-bold text-purple-700 mb-1">ℹ️ Informasi Login</p>
          <p className="text-[11px] text-purple-600 leading-relaxed">
            Login menggunakan <strong>NIS ({userData?.username})</strong> sebagai username. Password default adalah <strong>tpqnk2026</strong> — segera ganti untuk keamanan akun.
          </p>
        </div>

        {/* Multi-Account / Sub-Account Card */}
        <AccountSwitcher variant="card" />

        {/* App & Developer Info */}
        <AppInfoCard />

        {/* Logout Card */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col items-center">
          <p className="text-xs text-gray-400 mb-3 text-center">Ingin keluar dari Portal Wali Santri?</p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-11 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-100"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun
          </button>
        </div>

      </div>
    </div>
  );
}
