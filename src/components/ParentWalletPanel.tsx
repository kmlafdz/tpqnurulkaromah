import { useEffect, useRef, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ModalPortal from '@/components/ModalPortal';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import {
  acceptWalletTos,
  CLOSED_LOOP_TOS_POINTS,
  payBillWithWallet,
  payKasWithWallet,
  setWalletPin,
  submitWalletTopupRequest,
  type WalletDoc,
  type WalletLedgerEntry,
  type WalletTopupRequest,
} from '@/lib/walletService';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Coins,
  CreditCard,
  History,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Upload,
  X,
} from '@/components/VadivamIcons';

const formatRp = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(n || 0);

interface ParentWalletPanelProps {
  bankConfig?: {
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    qrisUrl?: string;
  } | null;
  onWalletBalanceChange?: (balance: number, ready: boolean) => void;
}

export default function ParentWalletPanel({
  bankConfig,
  onWalletBalanceChange,
}: ParentWalletPanelProps) {
  const { userData } = useAuthStore();
  const { showAlert } = useAlertConfirm();
  const studentId = userData?.username || '';

  const [wallet, setWallet] = useState<WalletDoc | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [topupRequests, setTopupRequests] = useState<WalletTopupRequest[]>([]);

  // Modals
  const [showTosModal, setShowTosModal] = useState(false);
  const [tosChecked, setTosChecked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [showKasModal, setShowKasModal] = useState(false);
  const [showLedgerModal, setShowLedgerModal] = useState(false);

  // Form states
  const [submitting, setSubmitting] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [topupAmount, setTopupAmount] = useState('50000');
  const [topupMethod, setTopupMethod] = useState('TRANSFER_BANK');
  const [topupProofUrl, setTopupProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [topupNotes, setTopupNotes] = useState('');

  const [kasAmount, setKasAmount] = useState('10000');
  const [kasTitle, setKasTitle] = useState('Infaq / Kas TPQ Nurul Karomah');
  const [kasPin, setKasPin] = useState('');

  const onBalanceChangeRef = useRef(onWalletBalanceChange);
  onBalanceChangeRef.current = onWalletBalanceChange;

  useEffect(() => {
    if (!studentId) return;
    const unsubW = onSnapshot(doc(db, 'wallets', studentId), (snap) => {
      const data = snap.exists() ? (snap.data() as WalletDoc) : null;
      setWallet(data);
      const ready = Boolean(data?.tosAccepted && data?.pinHash);
      onBalanceChangeRef.current?.(Number(data?.balance || 0), ready);
    });

    const unsubL = onSnapshot(
      query(collection(db, 'wallet_ledger'), where('studentId', '==', studentId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WalletLedgerEntry, 'id'>) }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setLedger(list);
      }
    );

    const unsubR = onSnapshot(
      query(collection(db, 'wallet_topup_requests'), where('studentId', '==', studentId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTopupRequest, 'id'>) }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setTopupRequests(list);
      }
    );

    return () => {
      unsubW();
      unsubL();
      unsubR();
    };
  }, [studentId]);

  const balance = Number(wallet?.balance || 0);
  const hasTos = Boolean(wallet?.tosAccepted);
  const hasPin = Boolean(wallet?.pinHash);
  const pendingTopups = topupRequests.filter((r) => r.status === 'PENDING');

  const handleAcceptTos = async () => {
    if (!tosChecked) return;
    setSubmitting(true);
    try {
      await acceptWalletTos();
      setShowTosModal(false);
      if (!hasPin) setShowPinModal(true);
      await showAlert('Dompet Aktif', 'Syarat & Ketentuan disetujui. Silakan buat PIN 6-digit Anda.', 'success');
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Tidak dapat mengaktifkan dompet.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(newPin)) {
      await showAlert('PIN Tidak Valid', 'PIN harus terdiri dari 6 digit angka.', 'warning');
      return;
    }
    if (newPin !== confirmPin) {
      await showAlert('Konfirmasi Tidak Cocok', 'Konfirmasi PIN baru tidak sama.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await setWalletPin(newPin, hasPin ? oldPin : undefined);
      setOldPin('');
      setNewPin('');
      setConfirmPin('');
      setShowPinModal(false);
      await showAlert('PIN Tersimpan', 'PIN transaksi 6-digit Anda telah diamankan.', 'success');
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Gagal menyimpan PIN.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    try {
      const url = await uploadFileToCloudinary(file);
      setTopupProofUrl(url);
    } catch {
      await showAlert('Gagal Upload', 'Tidak dapat mengunggah foto bukti transfer.', 'error');
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleSubmitTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(topupAmount);
    if (!amt || amt < 10000) {
      await showAlert('Nominal Kurang', 'Minimal isi saldo adalah Rp 10.000.', 'warning');
      return;
    }
    if (!topupProofUrl) {
      await showAlert('Bukti Wajib', 'Silakan unggah foto bukti transfer terlebih dahulu.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await submitWalletTopupRequest({
        amount: amt,
        method: topupMethod,
        proofUrl: topupProofUrl,
        notes: topupNotes,
      });
      setTopupProofUrl('');
      setTopupNotes('');
      setShowTopupModal(false);
      await showAlert(
        'Permintaan Terkirim',
        'Bukti transfer Anda sedang menunggu verifikasi Bendahara/Admin TPQ.',
        'success'
      );
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Gagal mengajukan isi saldo.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitKas = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(kasAmount);
    if (!amt || amt < 1000) {
      await showAlert('Nominal Kurang', 'Minimal nominal kas/infaq adalah Rp 1.000.', 'warning');
      return;
    }
    if (amt > balance) {
      await showAlert('Saldo Kurang', 'Saldo Titipan TPQ tidak mencukupi.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await payKasWithWallet({
        amount: amt,
        title: kasTitle.trim() || 'Infaq / Kas TPQ Nurul Karomah',
        pin: kasPin,
        idempotencyKey: `${studentId}_${Date.now()}`,
      });
      setKasPin('');
      setShowKasModal(false);
      await showAlert('Alhamdulillah', `Setoran ${formatRp(amt)} berhasil dicatat ke Kas TPQ!`, 'success');
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Transaksi kas gagal.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const ensureReadyThen = (action: () => void) => {
    if (!hasTos) {
      setShowTosModal(true);
      return;
    }
    if (!hasPin) {
      setShowPinModal(true);
      return;
    }
    action();
  };

  return (
    <>
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#4C1D95] to-[#6D28D9] rounded-3xl p-5 text-white shadow-lg shadow-purple-900/15 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-amber-200">
              <ShieldCheck className="w-3 h-3" /> Saldo Titipan TPQ (Closed-Loop)
            </div>
            <p className="text-2xl sm:text-3xl font-black mt-2 tabular-nums">
              {formatRp(balance)}
            </p>
            <p className="text-[11px] text-purple-200 mt-0.5">
              Khusus pembayaran SPP, tagihan &amp; kas internal TPQ • 0% biaya admin
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLedgerModal(true)}
            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition"
          >
            <History className="w-3.5 h-3.5" /> Mutasi
          </button>
        </div>

        {pendingTopups.length > 0 && (
          <div className="bg-amber-400/20 border border-amber-300/35 rounded-2xl px-3.5 py-2 text-xs font-bold text-amber-100 flex items-center justify-between gap-2">
            <span>
              ⏳ {pendingTopups.length} permintaan isi saldo ({formatRp(pendingTopups.reduce((s, r) => s + r.amount, 0))}) menunggu verifikasi Bendahara.
            </span>
          </div>
        )}

        {!hasTos ? (
          <button
            type="button"
            onClick={() => setShowTosModal(true)}
            className="w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm shadow-md active:scale-[0.98] transition cursor-pointer"
          >
            Aktifkan Dompet Saldo Titipan TPQ
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => ensureReadyThen(() => setShowTopupModal(true))}
              className="py-2.5 px-2 rounded-2xl bg-white text-[#2E0B85] font-extrabold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Isi Saldo
            </button>
            <button
              type="button"
              onClick={() => ensureReadyThen(() => setShowKasModal(true))}
              className="py-2.5 px-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-extrabold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
            >
              <Coins className="w-4 h-4" /> Kas / Infaq
            </button>
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="py-2.5 px-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-extrabold text-xs flex flex-col sm:flex-row items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
            >
              <KeyRound className="w-4 h-4" /> {hasPin ? 'Ganti PIN' : 'Buat PIN'}
            </button>
          </div>
        )}
      </div>

      {/* Modal 1: ToS Closed-Loop Agreement */}
      {showTosModal && (
        <ModalPortal>
          <div
            onClick={() => setShowTosModal(false)}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 w-full max-w-md shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">
                  Syarat &amp; Ketentuan Dompet TPQ
                </h3>
                <button
                  type="button"
                  onClick={() => setShowTosModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl p-3.5 border border-slate-100 list-disc pl-6">
                {CLOSED_LOOP_TOS_POINTS.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
              <label className="flex items-start gap-2.5 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tosChecked}
                  onChange={(e) => setTosChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#5A29D6]"
                />
                <span>
                  Saya memahami dan menyetujui bahwa Saldo Titipan TPQ bersifat Closed-Loop sesuai
                  ketentuan di atas.
                </span>
              </label>
              <button
                type="button"
                disabled={!tosChecked || submitting}
                onClick={handleAcceptTos}
                className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-xs sm:text-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Setuju &amp; Aktifkan Dompet
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal 2: Set / Change 6-Digit PIN */}
      {showPinModal && (
        <ModalPortal>
          <div
            onClick={() => setShowPinModal(false)}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">
                  {hasPin ? 'Ganti PIN Transaksi' : 'Buat PIN Transaksi 6-Digit'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSavePin} className="space-y-3">
                {hasPin && (
                  <div>
                    <label className="text-xs font-bold text-slate-600 block mb-1">PIN Lama</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={oldPin}
                      onChange={(e) => setOldPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-black tracking-[0.4em]"
                    />
                  </div>
                )}
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">PIN Baru (6 Angka)</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-black tracking-[0.4em]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">Ulangi PIN Baru</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-black tracking-[0.4em]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Simpan PIN
                </button>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal 3: Top-Up Manual Request */}
      {showTopupModal && (
        <ModalPortal>
          <div
            onClick={() => setShowTopupModal(false)}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 w-full max-w-md shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">Isi Saldo Titipan TPQ</h3>
                <button
                  type="button"
                  onClick={() => setShowTopupModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {bankConfig && (bankConfig.accountNumber || bankConfig.qrisUrl) && (
                <div className="bg-purple-50 border border-purple-100 rounded-2xl p-3.5 text-xs space-y-1">
                  <p className="font-black text-[#2E0B85]">Rekening Resmi TPQ Nurul Karomah</p>
                  {bankConfig.bankName && (
                    <p className="font-bold text-slate-700">
                      {bankConfig.bankName} — <span className="font-mono">{bankConfig.accountNumber}</span>
                    </p>
                  )}
                  {bankConfig.accountName && (
                    <p className="text-slate-500">a/n {bankConfig.accountName}</p>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitTopup} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Nominal Isi Saldo (Rp)</label>
                  <input
                    type="number"
                    min={10000}
                    max={5000000}
                    step={5000}
                    required
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 font-black text-base text-[#5A29D6]"
                  />
                  <div className="flex gap-1.5 mt-1.5 flex-wrap">
                    {[25000, 50000, 100000, 200000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTopupAmount(String(v))}
                        className="px-2.5 py-1 rounded-lg bg-purple-50 text-[#5A29D6] text-[11px] font-extrabold cursor-pointer hover:bg-purple-100"
                      >
                        {formatRp(v)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Metode Transfer</label>
                  <select
                    value={topupMethod}
                    onChange={(e) => setTopupMethod(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                  >
                    <option value="TRANSFER_BANK">Transfer Bank</option>
                    <option value="QRIS_TPQ">QRIS Resmi TPQ</option>
                    <option value="TUNAI_BENDAHARA">Tunai ke Bendahara</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Bukti Transfer / Kwitansi</label>
                  {topupProofUrl ? (
                    <div className="relative rounded-2xl overflow-hidden border border-purple-200">
                      <img src={topupProofUrl} alt="Bukti" className="w-full max-h-44 object-cover" />
                      <button
                        type="button"
                        onClick={() => setTopupProofUrl('')}
                        className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Ganti
                      </button>
                    </div>
                  ) : (
                    <label className="w-full h-24 rounded-2xl border-2 border-dashed border-purple-200 bg-purple-50/40 flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-purple-50">
                      {uploadingProof ? (
                        <Loader2 className="w-5 h-5 animate-spin text-[#5A29D6]" />
                      ) : (
                        <Upload className="w-5 h-5 text-[#5A29D6]" />
                      )}
                      <span className="text-xs font-bold text-[#5A29D6]">
                        {uploadingProof ? 'Mengunggah bukti...' : 'Pilih Foto Bukti Transfer'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleProofFileChange}
                      />
                    </label>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Catatan (Opsional)</label>
                  <input
                    type="text"
                    value={topupNotes}
                    onChange={(e) => setTopupNotes(e.target.value)}
                    placeholder="Contoh: Transfer dari BCA a/n Ibu Siti"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || uploadingProof || !topupProofUrl}
                  className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-xs sm:text-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Kirim Bukti Isi Saldo
                </button>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal 4: Pay Voluntary Kas / Infaq */}
      {showKasModal && (
        <ModalPortal>
          <div
            onClick={() => setShowKasModal(false)}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">Bayar Kas / Infaq TPQ</h3>
                <button
                  type="button"
                  onClick={() => setShowKasModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Saldo tersedia: <strong className="text-[#5A29D6]">{formatRp(balance)}</strong>
              </p>
              <form onSubmit={handleSubmitKas} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Nominal (Rp)</label>
                  <input
                    type="number"
                    min={1000}
                    max={balance}
                    required
                    value={kasAmount}
                    onChange={(e) => setKasAmount(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 font-black text-base text-emerald-700"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Keterangan</label>
                  <input
                    type="text"
                    required
                    value={kasTitle}
                    onChange={(e) => setKasTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Masukkan PIN 6-Digit</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={kasPin}
                    onChange={(e) => setKasPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-black tracking-[0.4em]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-black text-xs sm:text-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Konfirmasi Bayar Kas
                </button>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal 5: Immutable Ledger History */}
      {showLedgerModal && (
        <ModalPortal>
          <div
            onClick={() => setShowLedgerModal(false)}
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 w-full max-w-md shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
            >
              <div className="flex items-center justify-between shrink-0">
                <h3 className="text-base font-black text-slate-900">Riwayat Mutasi Saldo</h3>
                <button
                  type="button"
                  onClick={() => setShowLedgerModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {ledger.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">Belum ada mutasi saldo.</p>
                ) : (
                  ledger.map((tx) => {
                    const isCredit = tx.direction === 'CREDIT';
                    return (
                      <div
                        key={tx.id}
                        className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isCredit
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDown className="w-4 h-4" />
                            ) : (
                              <ArrowUp className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-800 truncate">
                              {tx.title}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(tx.createdAt).toLocaleString('id-ID')} • Saldo:{' '}
                              {formatRp(tx.balanceAfter)}
                            </p>
                          </div>
                        </div>
                        <p
                          className={`text-xs font-black shrink-0 tabular-nums ${
                            isCredit ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatRp(tx.amount)}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}

/**
 * Reusable PIN confirmation modal for paying an unpaid bill directly with Wallet Balance.
 */
export function PayBillWithWalletModal({
  bill,
  walletBalance,
  onClose,
}: {
  bill: { id: string; title: string; amount: number } | null;
  walletBalance: number;
  onClose: () => void;
}) {
  const { showAlert } = useAlertConfirm();
  const [pin, setPin] = useState('');
  const [paying, setPaying] = useState(false);

  if (!bill) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaying(true);
    try {
      await payBillWithWallet({
        billId: bill.id,
        pin,
        idempotencyKey: `${bill.id}_${Date.now()}`,
      });
      setPin('');
      onClose();
      await showAlert(
        'Pembayaran Lunas!',
        `${bill.title} (${formatRp(bill.amount)}) berhasil dibayar menggunakan Saldo Titipan TPQ.`,
        'success'
      );
    } catch (err: any) {
      await showAlert('Pembayaran Gagal', err.message || 'Gagal memproses pembayaran.', 'error');
    } finally {
      setPaying(false);
    }
  };

  return (
    <ModalPortal>
      <div
        onClick={onClose}
        className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-3xl p-5 w-full max-w-sm shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#5A29D6]" /> Bayar Pakai Saldo TPQ
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="bg-purple-50 rounded-2xl p-3.5 border border-purple-100 space-y-1 text-xs">
            <p className="font-extrabold text-slate-900">{bill.title}</p>
            <p className="text-lg font-black text-[#5A29D6]">{formatRp(bill.amount)}</p>
            <p className="text-[11px] text-slate-500">
              Saldo Anda: <strong>{formatRp(walletBalance)}</strong>
            </p>
          </div>
          <form onSubmit={handlePay} className="space-y-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Masukkan PIN 6-Digit
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-center text-lg font-black tracking-[0.4em]"
              />
            </div>
            <button
              type="submit"
              disabled={paying || pin.length !== 6}
              className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-xs sm:text-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Konfirmasi &amp; Bayar Sekarang
            </button>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
