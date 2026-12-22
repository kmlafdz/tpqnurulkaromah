import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Users,
  UserPlus,
  CheckCircle2,
  Trash2,
  X,
  Eye,
  EyeOff,
  Lock,
  User,
  RefreshCw,
  LogOut,
} from '@/components/VadivamIcons';
import { useAuthStore, MAX_LINKED_ACCOUNTS, type UserData } from '@/store/authStore';
import {
  verifySubAccountCredentials,
  resolveAccountDisplayName,
  getHomePathForRole,
} from '@/lib/authHelper';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { isNativeApp } from '@/lib/platform';

interface AccountSwitcherProps {
  variant?: 'card' | 'sidebar';
}

interface AccountSwitcherModalProps {
  open: boolean;
  onClose: () => void;
}

function getRoleBadge(role: UserData['role']) {
  if (role === 'admin') return { label: 'Admin', cls: 'bg-amber-100 text-amber-800' };
  if (role === 'teacher') return { label: 'Guru', cls: 'bg-sky-100 text-sky-800' };
  if (role === 'student') return { label: 'Akun Santri', cls: 'bg-emerald-100 text-emerald-800' };
  return { label: 'Wali Santri', cls: 'bg-violet-100 text-violet-800' };
}

function useAccountSwitcher(onClose?: () => void) {
  const {
    userData,
    linkedAccounts,
    addLinkedAccount,
    switchAccount,
    removeLinkedAccount,
    updateAccountDisplayName,
    logout,
  } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();

  const [showAddForm, setShowAddForm] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Ensure display names are populated for any linked account missing one
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const acc of linkedAccounts) {
        if (!acc.displayName) {
          const resolved = await resolveAccountDisplayName(acc.username, acc.role);
          if (!cancelled && resolved && resolved !== acc.username) {
            updateAccountDisplayName(acc.username, resolved);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [linkedAccounts, updateAccountDisplayName]);

  const canAddMore = linkedAccounts.length < MAX_LINKED_ACCOUNTS;

  const handleSwitch = (acc: UserData) => {
    if (acc.username === userData?.username) {
      onClose?.();
      return;
    }
    const target = switchAccount(acc.username);
    if (target) {
      onClose?.();
      navigate(getHomePathForRole(target.role), { replace: true });
    }
  };

  const handleRemove = async (acc: UserData) => {
    const isSelf = acc.username === userData?.username;
    const ok = await showConfirm(
      'Lepas Tautan Akun',
      isSelf
        ? `Lepas akun aktif "${acc.displayName || acc.username}" dari perangkat ini? Notifikasi untuk akun ini akan dihentikan.`
        : `Lepas sub akun "${acc.displayName || acc.username}" dari perangkat ini? Notifikasi untuk akun ini akan dihentikan.`,
      { confirmText: 'Lepas Akun', isDestructive: true }
    );
    if (!ok) return;

    const nextActive = removeLinkedAccount(acc.username);
    if (!nextActive) {
      onClose?.();
      navigate(isNativeApp() ? '/login' : '/', { replace: true });
    } else if (isSelf) {
      onClose?.();
      navigate(getHomePathForRole(nextActive.role), { replace: true });
    }
  };

  const handleAddSubAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!canAddMore) {
      setErrorMsg(`Maksimal ${MAX_LINKED_ACCOUNTS} akun dapat ditautkan di satu perangkat.`);
      return;
    }
    if (!username.trim() || !password) {
      setErrorMsg('Username/NIS dan password wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await verifySubAccountCredentials(username, password);
      if (res.status === 'inactive') {
        setErrorMsg('Akun ini sedang dinonaktifkan.');
        return;
      }
      if (res.status !== 'ok') {
        setErrorMsg('Username/NIS atau Password tidak valid.');
        return;
      }

      const added = addLinkedAccount(res.user);
      if (!added.ok) {
        if (added.reason === 'duplicate') {
          setErrorMsg('Akun ini sudah tertaut di perangkat ini.');
        } else {
          setErrorMsg(`Maksimal ${MAX_LINKED_ACCOUNTS} akun per perangkat.`);
        }
        return;
      }

      setUsername('');
      setPassword('');
      setShowAddForm(false);
      await showAlert(
        'Sub Akun Ditambahkan',
        `Akun ${res.user.displayName || res.user.username} berhasil ditautkan. Notifikasi personal (pembayaran, absensi, catatan, rapot) akan tetap masuk meski sedang membuka akun lain.`,
        'success'
      );
    } catch (err) {
      console.error('Failed to add sub-account:', err);
      setErrorMsg('Gagal memverifikasi akun. Periksa koneksi internet Anda.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderAccountList = () => (
    <div className="space-y-2.5">
      {linkedAccounts.map((acc) => {
        const isActive = acc.username === userData?.username;
        const badge = getRoleBadge(acc.role);
        return (
          <div
            key={acc.username}
            className={`flex items-center justify-between gap-2 p-3 rounded-2xl border transition-all ${
              isActive
                ? 'bg-[#5A29D6]/5 border-[#5A29D6]/30'
                : 'bg-slate-50 border-slate-200/80 hover:border-[#5A29D6]/30'
            }`}
          >
            <button
              type="button"
              onClick={() => handleSwitch(acc)}
              className="flex items-center gap-3 flex-1 min-w-0 text-left"
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${
                  isActive ? 'bg-[#5A29D6] text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {(acc.displayName || acc.username).slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-sm font-bold text-slate-800 truncate">
                    {acc.displayName || acc.username}
                  </p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate">{acc.username}</p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {isActive ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5A29D6] bg-[#5A29D6]/10 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Aktif
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSwitch(acc)}
                  className="text-xs font-bold text-[#5A29D6] bg-white border border-[#5A29D6]/25 hover:bg-[#5A29D6]/10 px-2.5 py-1 rounded-xl transition-colors"
                >
                  Buka
                </button>
              )}
              {linkedAccounts.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemove(acc)}
                  title="Lepas tautan akun"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderAddForm = () => (
    <form onSubmit={handleAddSubAccount} className="mt-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-slate-700">Tambah Sub Akun Baru</p>
        <button
          type="button"
          onClick={() => {
            setShowAddForm(false);
            setErrorMsg('');
          }}
          className="text-slate-400 hover:text-slate-600 p-1"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {errorMsg && (
        <div className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          {errorMsg}
        </div>
      )}

      <div className="space-y-1">
        <label className="text-[11px] font-bold text-slate-600">NIS / NIP / Username</label>
        <div className="relative">
          <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Masukkan NIS / Username"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30 focus:border-[#5A29D6]"
            autoComplete="username"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-[11px] font-bold text-slate-600">Password</label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan password akun"
            className="w-full pl-9 pr-9 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30 focus:border-[#5A29D6]"
            autoComplete="current-password"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2.5 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
      >
        {submitting ? (
          <>
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            Memverifikasi...
          </>
        ) : (
          <>
            <UserPlus className="w-3.5 h-3.5" />
            Tautkan Sub Akun
          </>
        )}
      </button>
    </form>
  );

  const handleLogoutActive = async () => {
    const ok = await showConfirm(
      'Konfirmasi Keluar',
      linkedAccounts.length > 1
        ? `Keluar dari akun "${userData?.displayName || userData?.username}"? Aplikasi akan beralih ke akun tertaut lainnya.`
        : 'Apakah Anda yakin ingin keluar dari aplikasi?',
      { confirmText: 'Keluar', isDestructive: true }
    );
    if (!ok) return;

    onClose?.();
    const nextActive = logout();
    if (nextActive) {
      navigate(getHomePathForRole(nextActive.role), { replace: true });
    } else {
      navigate(isNativeApp() ? '/login' : '/', { replace: true });
    }
  };

  return {
    linkedAccounts,
    canAddMore,
    showAddForm,
    setShowAddForm,
    setErrorMsg,
    renderAccountList,
    renderAddForm,
    handleLogoutActive,
  };
}

function AccountSwitcherModalContent({ onClose }: { onClose: () => void }) {
  const {
    linkedAccounts,
    canAddMore,
    showAddForm,
    setShowAddForm,
    setErrorMsg,
    renderAccountList,
    renderAddForm,
    handleLogoutActive,
  } = useAccountSwitcher(onClose);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="ios-motion-managed fixed inset-0 z-[999] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 16 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
        className="bg-white rounded-3xl w-full max-w-md p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto will-change-transform"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-800">Akun Tertaut</h3>
            <p className="text-xs text-slate-500">
              Simpan hingga {MAX_LINKED_ACCOUNTS} akun dalam satu perangkat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-[11px] text-slate-500 bg-violet-50/70 border border-violet-100 rounded-xl px-3 py-2 leading-relaxed">
          Notifikasi personal (pembayaran, absensi, catatan guru, rapot) tetap masuk untuk semua sub akun tertaut, sedangkan info umum/grup hanya dikirim sekali agar tidak spam.
        </p>

        {renderAccountList()}

        {showAddForm ? (
          renderAddForm()
        ) : canAddMore ? (
          <button
            type="button"
            onClick={() => {
              setShowAddForm(true);
              setErrorMsg('');
            }}
            className="w-full py-2.5 rounded-xl border border-dashed border-[#5A29D6]/40 text-[#5A29D6] hover:bg-[#5A29D6]/5 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Tambah Sub Akun ({linkedAccounts.length}/{MAX_LINKED_ACCOUNTS})
          </button>
        ) : (
          <p className="text-center text-[11px] text-slate-400 font-medium">
            Batas maksimal {MAX_LINKED_ACCOUNTS} akun telah tercapai.
          </p>
        )}

        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleLogoutActive}
            className="w-full py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-100 text-xs font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function AccountSwitcherModal({ open, onClose }: AccountSwitcherModalProps) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && <AccountSwitcherModalContent key="account-switcher-modal" onClose={onClose} />}
    </AnimatePresence>,
    document.body
  );
}

function AccountSwitcherCard() {
  const {
    linkedAccounts,
    canAddMore,
    showAddForm,
    setShowAddForm,
    setErrorMsg,
    renderAccountList,
    renderAddForm,
  } = useAccountSwitcher();

  return (
    <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800">Sub Akun &amp; Ganti Akun</h3>
            <p className="text-[11px] text-slate-500">
              {linkedAccounts.length}/{MAX_LINKED_ACCOUNTS} akun tertaut di perangkat ini
            </p>
          </div>
        </div>
        {canAddMore && !showAddForm && (
          <button
            type="button"
            onClick={() => {
              setShowAddForm(true);
              setErrorMsg('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Tambah
          </button>
        )}
      </div>

      <p className="text-[11px] text-slate-500 bg-violet-50/70 border border-violet-100 rounded-xl px-3 py-2 leading-relaxed">
        Notifikasi personal (pembayaran, absensi, catatan guru, rapot) tetap masuk untuk semua akun tertaut. Pengumuman &amp; chat grup otomatis disaring agar tidak dobel.
      </p>

      {renderAccountList()}

      {showAddForm && renderAddForm()}
    </div>
  );
}

export default function AccountSwitcher({ variant = 'card' }: AccountSwitcherProps) {
  const linkedAccounts = useAuthStore((s) => s.linkedAccounts);
  const [showManageModal, setShowManageModal] = useState(false);

  if (variant === 'card') {
    return <AccountSwitcherCard />;
  }

  // Sidebar compact trigger + portal modal
  return (
    <>
      <button
        type="button"
        onClick={() => setShowManageModal(true)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/10 text-xs font-bold transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-purple-200 shrink-0" />
          <span className="truncate">Ganti / Sub Akun</span>
        </span>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white shrink-0">
          {linkedAccounts.length}/{MAX_LINKED_ACCOUNTS}
        </span>
      </button>

      <AccountSwitcherModal
        open={showManageModal}
        onClose={() => setShowManageModal(false)}
      />
    </>
  );
}
