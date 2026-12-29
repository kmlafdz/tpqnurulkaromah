import { getActiveAccountIdToken } from '@/lib/authHelper';
import { useAuthStore } from '@/store/authStore';

export interface WalletDoc {
  studentId: string;
  studentName: string;
  className?: string;
  balance: number;
  tosAccepted: boolean;
  tosVersion?: string;
  tosAcceptedAt?: string;
  pinHash?: string;
  pinFailedAttempts?: number;
  pinLockedUntil?: string;
  updatedAt?: string;
}

export interface WalletLedgerEntry {
  id: string;
  studentId: string;
  studentName: string;
  className?: string;
  type: 'TOPUP' | 'PAY_TAGIHAN' | 'PAY_KAS' | 'REFUND_MANUAL';
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  title: string;
  referenceId?: string;
  actorId?: string;
  createdAt: string;
}

export interface WalletTopupRequest {
  id: string;
  studentId: string;
  studentName: string;
  className?: string;
  amount: number;
  method: string;
  proofUrl: string;
  notes?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectReason?: string;
}

export const CLOSED_LOOP_TOS_POINTS = [
  'Saldo merupakan Saldo Titipan Pendidikan (Closed-Loop) yang dikelola oleh TPQ Nurul Karomah, bukan rekening bank, bukan uang elektronik publik, dan tidak menghasilkan bunga.',
  'Saldo hanya dapat digunakan untuk membayar kewajiban & kegiatan internal TPQ Nurul Karomah (Tagihan SPP, Tagihan Custom, dan Kas/Infaq TPQ).',
  'Sesuai regulasi sistem pembayaran Bank Indonesia, saldo tidak dapat ditransfer antar-pengguna (No P2P) dan tidak dapat ditarik tunai bebas (No Cash-Out).',
  'Pengembalian dana (refund) hanya dilakukan secara manual oleh Bendahara/Admin TPQ apabila santri berhenti/pindah dengan berita acara resmi.',
  'Setiap transaksi pembayaran dilindungi PIN 6-digit dan dicatat pada buku besar permanen (ledger) yang tidak dapat diubah demi transparansi dan kepatuhan UU PDP.',
];

async function callWalletApi<T = any>(
  endpoint: string,
  payload: Record<string, any> = {}
): Promise<T> {
  const relayBase = (import.meta.env.VITE_FCM_RELAY_URL || '').trim().replace(/\/+$/, '');
  if (!relayBase) {
    throw new Error('Server Wallet (VITE_FCM_RELAY_URL) belum dikonfigurasi.');
  }
  const relaySecret = (import.meta.env.VITE_FCM_RELAY_SECRET || '').trim();
  const activeUsername = useAuthStore.getState().userData?.username || '';
  const idToken = await getActiveAccountIdToken(activeUsername);
  if (!idToken) {
    throw new Error('Sesi login Firebase belum aktif. Silakan refresh atau login ulang.');
  }

  const res = await fetch(`${relayBase}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(activeUsername ? { 'X-Active-Account': activeUsername } : {}),
      ...(relaySecret ? { 'X-TPQ-Secret': relaySecret } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Gagal memproses transaksi (${res.status}).`);
  }
  return data as T;
}

export function acceptWalletTos() {
  return callWalletApi<{ ok: boolean }>('/wallet/accept-tos', {});
}

export function setWalletPin(pin: string, oldPin?: string) {
  return callWalletApi<{ ok: boolean }>('/wallet/set-pin', { pin, oldPin });
}

export function submitWalletTopupRequest(params: {
  amount: number;
  method: string;
  proofUrl: string;
  notes?: string;
}) {
  return callWalletApi<{ ok: boolean; id: string }>('/wallet/topup-request', params);
}

export function reviewWalletTopupRequest(params: {
  requestId: string;
  action: 'APPROVE' | 'REJECT';
  rejectReason?: string;
}) {
  return callWalletApi<{ ok: boolean; status: string; balanceAfter?: number }>(
    '/wallet/topup-review',
    params
  );
}

export function payBillWithWallet(params: {
  billId: string;
  pin: string;
  idempotencyKey: string;
}) {
  return callWalletApi<{ ok: boolean; balanceAfter: number; txId?: string }>(
    '/wallet/pay-bill',
    params
  );
}

export function payKasWithWallet(params: {
  amount: number;
  title: string;
  pin: string;
  idempotencyKey: string;
}) {
  return callWalletApi<{ ok: boolean; balanceAfter: number; txId?: string }>(
    '/wallet/pay-kas',
    params
  );
}

export function refundWalletManual(params: {
  studentId: string;
  amount: number;
  reason: string;
}) {
  return callWalletApi<{ ok: boolean; balanceAfter: number; txId: string }>(
    '/wallet/refund-manual',
    params
  );
}
