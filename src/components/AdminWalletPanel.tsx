import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ModalPortal from '@/components/ModalPortal';
import {
  refundWalletManual,
  reviewWalletTopupRequest,
  type WalletDoc,
  type WalletLedgerEntry,
  type WalletTopupRequest,
} from '@/lib/walletService';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  CheckCircle2,
  Coins,
  Eye,
  Loader2,
  ShieldCheck,
  X,
  XCircle,
} from '@/components/VadivamIcons';

const formatRp = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(n || 0);

export default function AdminWalletPanel() {
  const { showAlert, showConfirm } = useAlertConfirm();

  const [wallets, setWallets] = useState<WalletDoc[]>([]);
  const [requests, setRequests] = useState<WalletTopupRequest[]>([]);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewProof, setPreviewProof] = useState<string | null>(null);

  // Manual Refund Modal
  const [refundTarget, setRefundTarget] = useState<WalletDoc | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);

  useEffect(() => {
    const unsubW = onSnapshot(collection(db, 'wallets'), (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as WalletDoc), studentId: d.id }))
        .sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0));
      setWallets(list);
    });

    const unsubR = onSnapshot(collection(db, 'wallet_topup_requests'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTopupRequest, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRequests(list);
    });

    const unsubL = onSnapshot(collection(db, 'wallet_ledger'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<WalletLedgerEntry, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setLedger(list.slice(0, 40));
    });

    return () => {
      unsubW();
      unsubR();
      unsubL();
    };
  }, []);

  const totalFloat = useMemo(
    () => wallets.reduce((sum, w) => sum + Number(w.balance || 0), 0),
    [wallets]
  );
  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'PENDING'),
    [requests]
  );

  const handleReview = async (req: WalletTopupRequest, action: 'APPROVE' | 'REJECT') => {
    const ok = await showConfirm(
      action === 'APPROVE' ? 'Setujui Isi Saldo?' : 'Tolak Isi Saldo?',
      action === 'APPROVE'
        ? `Tambahkan saldo ${formatRp(req.amount)} ke dompet ${req.studentName} (${req.studentId})?`
        : `Tolak permintaan isi saldo ${formatRp(req.amount)} dari ${req.studentName}?`,
      {
        confirmText: action === 'APPROVE' ? 'Setujui' : 'Tolak',
        isDestructive: action === 'REJECT',
      }
    );
    if (!ok) return;

    setProcessingId(req.id);
    try {
      await reviewWalletTopupRequest({ requestId: req.id, action });
      await showAlert(
        'Sukses',
        action === 'APPROVE'
          ? `Saldo ${req.studentName} berhasil ditambahkan.`
          : 'Permintaan isi saldo telah ditolak.',
        'success'
      );
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Gagal memproses verifikasi.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amt = Number(refundAmount);
    if (!amt || amt <= 0 || amt > refundTarget.balance) {
      await showAlert('Nominal Tidak Valid', 'Nominal refund melebihi saldo santri.', 'warning');
      return;
    }
    setRefunding(true);
    try {
      await refundWalletManual({
        studentId: refundTarget.studentId,
        amount: amt,
        reason: refundReason.trim() || 'Pengembalian saldo titipan (santri keluar/pindah)',
      });
      setRefundTarget(null);
      setRefundAmount('');
      setRefundReason('');
      await showAlert('Refund Tercatat', 'Pengembalian dana manual berhasil dicatat di ledger.', 'success');
    } catch (err: any) {
      await showAlert('Gagal', err.message || 'Gagal memproses refund.', 'error');
    } finally {
      setRefunding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compliance & Float Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-0 shadow-soft rounded-3xl bg-gradient-to-br from-[#2E0B85] to-[#5A29D6] text-white">
          <CardContent className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-300" /> Total Dana Mengendap (Float)
            </p>
            <p className="text-2xl font-black mt-2 tabular-nums">{formatRp(totalFloat)}</p>
            <p className="text-[10px] text-purple-200 mt-1">
              Batas Closed-Loop BI: Rp 1.000.000.000 (Aman)
            </p>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-soft rounded-3xl bg-white">
          <CardContent className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Menunggu Verifikasi Top-Up
            </p>
            <p className="text-2xl font-black text-amber-600 mt-2">{pendingRequests.length}</p>
            <p className="text-[10px] text-slate-500 mt-1">
              Total:{' '}
              {formatRp(pendingRequests.reduce((sum, r) => sum + Number(r.amount || 0), 0))}
            </p>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-soft rounded-3xl bg-white">
          <CardContent className="p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Dompet Wali Aktif
            </p>
            <p className="text-2xl font-black text-emerald-600 mt-2">
              {wallets.filter((w) => w.tosAccepted).length}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">
              {ledger.length} transaksi tercatat di ledger permanen
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pending Top-Up Verification Queue */}
      <Card className="border-0 shadow-soft rounded-3xl bg-white overflow-hidden">
        <CardHeader className="bg-amber-50/70 border-b border-amber-100 p-5">
          <CardTitle className="text-sm font-extrabold text-amber-900 flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-600" />
            Antrean Verifikasi Isi Saldo ({pendingRequests.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          {pendingRequests.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">
              Tidak ada permintaan isi saldo yang menunggu verifikasi.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl border border-amber-200/80 bg-amber-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-black text-slate-900">
                      {req.studentName}{' '}
                      <span className="text-xs font-mono text-slate-500">({req.studentId})</span>
                    </p>
                    <p className="text-base font-black text-[#5A29D6]">{formatRp(req.amount)}</p>
                    <p className="text-[11px] text-slate-500">
                      Metode: <strong>{req.method}</strong> •{' '}
                      {new Date(req.createdAt).toLocaleString('id-ID')}
                    </p>
                    {req.notes && (
                      <p className="text-[11px] text-slate-600 italic">“{req.notes}”</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewProof(req.proofUrl)}
                      className="rounded-xl text-xs font-bold border-purple-200 text-[#5A29D6] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" /> Bukti
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={processingId === req.id}
                      onClick={() => handleReview(req, 'APPROVE')}
                      className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                    >
                      {processingId === req.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                      )}
                      Setujui
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={processingId === req.id}
                      onClick={() => handleReview(req, 'REJECT')}
                      className="rounded-xl text-xs font-bold border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Tolak
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Wallets List + Manual Refund */}
      <Card className="border-0 shadow-soft rounded-3xl bg-white overflow-hidden">
        <CardHeader className="bg-slate-50/70 border-b border-gray-100 p-5">
          <CardTitle className="text-sm font-extrabold text-[#2E0B85]">
            Daftar Saldo Titipan Wali Santri ({wallets.length})
          </CardTitle>
        </CardHeader>
        <div
          className="overflow-x-auto touch-pan-x"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <table className="w-full text-xs text-left">
            <thead className="text-[10px] uppercase bg-slate-50 border-b border-gray-100 text-slate-500">
              <tr>
                <th className="px-5 py-3 font-bold">Santri / NIS</th>
                <th className="px-5 py-3 font-bold">Kelas</th>
                <th className="px-5 py-3 font-bold">Saldo Saat Ini</th>
                <th className="px-5 py-3 font-bold text-center">ToS &amp; PIN</th>
                <th className="px-5 py-3 font-bold text-center">Refund Manual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {wallets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    Belum ada wali santri yang mengaktifkan Dompet Saldo Titipan.
                  </td>
                </tr>
              ) : (
                wallets.map((w) => (
                  <tr key={w.studentId} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-extrabold text-slate-800">{w.studentName}</p>
                      <p className="text-[10px] font-mono text-slate-400">{w.studentId}</p>
                    </td>
                    <td className="px-5 py-3 font-bold text-slate-600">{w.className || '-'}</td>
                    <td className="px-5 py-3 font-black text-[#5A29D6] tabular-nums">
                      {formatRp(w.balance)}
                    </td>
                    <td className="px-5 py-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          w.tosAccepted && w.pinHash
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {w.tosAccepted && w.pinHash ? 'Siap Pakai' : 'Belum Lengkap'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-center">
                      <button
                        type="button"
                        disabled={!w.balance || w.balance <= 0}
                        onClick={() => {
                          setRefundTarget(w);
                          setRefundAmount(String(w.balance));
                        }}
                        className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-[11px] disabled:opacity-40 cursor-pointer"
                      >
                        Refund
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Proof Lightbox */}
      {previewProof && (
        <ModalPortal>
          <div
            onClick={() => setPreviewProof(null)}
            className="fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-4 max-w-md w-full space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-black text-slate-900">Bukti Transfer Top-Up</p>
                <button
                  type="button"
                  onClick={() => setPreviewProof(null)}
                  className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={previewProof}
                alt="Bukti Transfer"
                className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-100"
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Manual Refund Modal */}
      {refundTarget && (
        <ModalPortal>
          <div
            onClick={() => setRefundTarget(null)}
            className="fixed inset-0 z-[130] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 max-w-sm w-full shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">Refund Saldo Manual</h3>
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Santri: <strong>{refundTarget.studentName}</strong> • Saldo:{' '}
                <strong className="text-[#5A29D6]">{formatRp(refundTarget.balance)}</strong>
              </p>
              <form onSubmit={handleRefundSubmit} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nominal Refund (Rp)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={refundTarget.balance}
                    required
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-black text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Alasan / Berita Acara
                  </label>
                  <input
                    type="text"
                    required
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Contoh: Santri pindah domisili, dikembalikan tunai"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={refunding}
                  className="w-full py-2.5 rounded-2xl bg-rose-600 text-white font-black text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {refunding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Catat Refund Manual
                </button>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
