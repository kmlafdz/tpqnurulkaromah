import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { 
  collection, 
  onSnapshot, 
  query, 
  where 
} from 'firebase/firestore';
import { 
  CreditCard, 
  AlertTriangle, 
  Download, 
  Check, 
  Info,
  Calendar,
  ArrowLeft
} from '@/components/VadivamIcons';
import { jsPDF } from 'jspdf';
import { downloadJsPdf } from '@/lib/downloadFile';
import ParentWalletPanel, { PayBillWithWalletModal } from '@/components/ParentWalletPanel';

interface Payment {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  type: 'SPP' | 'INFAQ' | 'LAINNYA';
  title: string;
  amount: number;
  dueDate: string;
  status: 'BELUM_BAYAR' | 'KONFIRMASI' | 'LUNAS';
  paymentDate: string | null;
  paymentMethod: 'CASH' | 'TRANSFER' | 'SALDO_TPQ' | null;
  proofUrl: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// Spelled out amount in Indonesian words
function terbilang(nominal: number): string {
  const bil = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"];
  if (nominal < 12) {
    return bil[nominal];
  } else if (nominal < 20) {
    return terbilang(nominal - 10) + " Belas";
  } else if (nominal < 100) {
    return terbilang(Math.floor(nominal / 10)) + " Puluh " + (nominal % 10 !== 0 ? " " + terbilang(nominal % 10) : "");
  } else if (nominal < 200) {
    return "Seratus" + (nominal - 100 !== 0 ? " " + terbilang(nominal - 100) : "");
  } else if (nominal < 1000) {
    return terbilang(Math.floor(nominal / 100)) + " Ratus" + (nominal % 100 !== 0 ? " " + terbilang(nominal % 100) : "");
  } else if (nominal < 2000) {
    return "Seribu" + (nominal - 1000 !== 0 ? " " + terbilang(nominal - 1000) : "");
  } else if (nominal < 1000000) {
    return terbilang(Math.floor(nominal / 1000)) + " Ribu" + (nominal % 1000 !== 0 ? " " + terbilang(nominal % 1000) : "");
  } else if (nominal < 1000000000) {
    return terbilang(Math.floor(nominal / 1000000)) + " Juta" + (nominal % 1000000 !== 0 ? " " + terbilang(nominal % 1000000) : "");
  }
  return "";
}

export default function ParentPembayaran() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const studentId = userData?.username;

  // States
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'TAGIHAN' | 'RIWAYAT'>('TAGIHAN');
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletReady, setWalletReady] = useState(false);
  const [billToPayWithWallet, setBillToPayWithWallet] = useState<Payment | null>(null);

  // Listen to payments for this student
  useEffect(() => {
    if (!studentId) return;

    const qPayments = query(collection(db, 'payments'), where('studentId', '==', studentId));
    const unsub = onSnapshot(qPayments, (snap) => {
      const list: Payment[] = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Payment);
      });
      // Sort: unpaid/newer first
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setPayments(list);
      setLoading(false);
    });

    return () => unsub();
  }, [studentId]);

  // Helpers
  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(val);
  };

  // Download PDF Receipt
  const handleDownloadReceiptPDF = (payment: Payment) => {
    if (payment.status !== 'LUNAS') return;

    const docPDF = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: [210, 148] // A5 landscape
    });

    const primaryColor = [76, 29, 149]; // #4C1D95 (purple theme matches parent layout)
    const secondaryColor = [22, 163, 74]; // #16A34A

    // Border
    docPDF.setDrawColor(230, 230, 230);
    docPDF.rect(5, 5, 200, 138);

    // Decorative Left Bar
    docPDF.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    docPDF.rect(5, 5, 6, 138, 'F');

    // Header Title
    docPDF.setFontSize(16);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    docPDF.text('TPQ NURUL KAROMAH', 18, 18);
    
    docPDF.setFontSize(9);
    docPDF.setFont('helvetica', 'normal');
    docPDF.setTextColor(100, 100, 100);
    docPDF.text('Sistem Informasi Digital Keuangan Santri', 18, 23);
    
    // Receipt Badge
    docPDF.setFillColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.rect(145, 12, 55, 10, 'F');
    docPDF.setFontSize(10);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(255, 255, 255);
    docPDF.text('KUITANSI PEMBAYARAN', 148, 18);

    // Receipt Line
    docPDF.setDrawColor(200, 200, 200);
    docPDF.setLineWidth(0.5);
    docPDF.line(18, 28, 200, 28);

    // Metadata details
    docPDF.setFontSize(10);
    docPDF.setTextColor(60, 60, 60);

    const labelsYStart = 38;
    const spacingY = 10;

    // No. Kuitansi
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('No. Transaksi', 18, labelsYStart);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.id}`, 55, labelsYStart);

    // Telah terima dari
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Telah Diterima Dari', 18, labelsYStart + spacingY);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.studentName} (${payment.studentId})`, 55, labelsYStart + spacingY);

    // Kelas
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Kelas', 18, labelsYStart + spacingY * 2);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.className}`, 55, labelsYStart + spacingY * 2);

    // Untuk Pembayaran
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Guna Pembayaran', 18, labelsYStart + spacingY * 3);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.title} (${payment.type})`, 55, labelsYStart + spacingY * 3);

    // Uang Sejumlah
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Terbilang Uang', 18, labelsYStart + spacingY * 4);
    docPDF.setFont('helvetica', 'italic');
    docPDF.setTextColor(80, 80, 80);
    docPDF.text(`:  # ${terbilang(payment.amount)} Rupiah #`, 55, labelsYStart + spacingY * 4);

    docPDF.setTextColor(60, 60, 60);
    docPDF.line(18, labelsYStart + spacingY * 4 + 4, 200, labelsYStart + spacingY * 4 + 4);

    // Nominal
    docPDF.setFillColor(240, 240, 245);
    docPDF.rect(18, 98, 70, 16, 'F');
    docPDF.setFontSize(16);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    docPDF.text(`NOMINAL: ${formatRupiah(payment.amount)}`, 22, 108);

    // Signature Area
    docPDF.setFontSize(9);
    docPDF.setFont('helvetica', 'normal');
    docPDF.setTextColor(80, 80, 80);
    const dateFormatted = payment.paymentDate ? payment.paymentDate.split('-').reverse().join('/') : '';
    docPDF.text(`Sidoarjo, ${dateFormatted}`, 148, 98);
    docPDF.text(`Metode: ${payment.paymentMethod}`, 148, 103);
    
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(40, 40, 40);
    docPDF.text('ADMINISTRATOR', 148, 123);

    // Stamp or sign indicator
    docPDF.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.rect(146, 115, 30, 6);
    docPDF.setFontSize(7);
    docPDF.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.text('LUNAS / VERIFIED', 149, 119);

    void downloadJsPdf(docPDF, `Kuitansi_${payment.studentId}_${payment.id}.pdf`);
  };

  // Split payments into active & history
  const activeBills = payments.filter(p => p.status === 'BELUM_BAYAR' || p.status === 'KONFIRMASI');
  const paidHistory = payments.filter(p => p.status === 'LUNAS');

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14">
        <button
          type="button"
          onClick={() => navigate('/orang-tua')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>
        <h1 className="text-xl font-black text-white flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-emerald-300" />
          Keuangan &amp; SPP Santri
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Rincian tagihan SPP, infaq, dan unduh bukti kuitansi resmi
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 space-y-4 max-w-5xl mx-auto">
        {/* Dompet Saldo Titipan TPQ (Closed-Loop) */}
        <ParentWalletPanel
          onWalletBalanceChange={(bal, ready) => {
            setWalletBalance(bal);
            setWalletReady(ready);
          }}
        />

        {/* Tabs */}
        <div className="bg-white rounded-2xl p-1.5 shadow-sm border border-gray-100 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('TAGIHAN')}
            className={`py-2.5 px-3 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'TAGIHAN' ? 'bg-[#7C3AED] text-white shadow-sm' : 'text-slate-500 hover:text-[#7C3AED]'
            }`}
          >
            Tagihan Aktif ({activeBills.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('RIWAYAT')}
            className={`py-2.5 px-3 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer ${
              activeTab === 'RIWAYAT' ? 'bg-[#7C3AED] text-white shadow-sm' : 'text-slate-500 hover:text-[#7C3AED]'
            }`}
          >
            Riwayat Lunas ({paidHistory.length})
          </button>
        </div>

      {/* Main Section */}
      {loading ? (
        <div className="bg-white rounded-3xl p-12 text-center text-slate-500 font-semibold shadow-soft border border-gray-100">
          Memuat data tagihan keuangan...
        </div>
      ) : activeTab === 'TAGIHAN' ? (
        
        // --- TAB TAGIHAN AKTIF ---
        <div className="space-y-6">
          {activeBills.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Left Column: Bills list */}
              <div className="space-y-4">
                {activeBills.map((bill) => (
                  <Card key={bill.id} className="border-0 shadow-soft bg-white rounded-3xl overflow-hidden p-5 flex flex-col justify-between border-l-4 border-l-purple-500 relative">
                    <div className="space-y-3">
                      <div className="flex justify-between items-start">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          bill.type === 'SPP' ? 'bg-purple-100 text-purple-800' :
                          bill.type === 'INFAQ' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {bill.type}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" /> Tempo: {bill.dueDate.split('-').reverse().join('/')}
                        </span>
                      </div>
                      
                      <div>
                        <h3 className="font-extrabold text-slate-800 text-base">{bill.title}</h3>
                        <p className="text-slate-400 text-xs font-semibold mt-0.5">Siswa: {bill.studentName} ({bill.studentId})</p>
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="text-xs font-bold text-slate-400">Nominal:</span>
                        <span className="text-[#7C3AED] font-black text-lg">{formatRupiah(bill.amount)}</span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-100/50 mt-4 flex flex-wrap items-center justify-between gap-2">
                      {bill.status === 'KONFIRMASI' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-100 animate-pulse">
                          Menunggu Verifikasi Admin
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100">
                            Belum Lunas
                          </span>
                          <button
                            type="button"
                            disabled={!walletReady || walletBalance < bill.amount}
                            onClick={() => setBillToPayWithWallet(bill)}
                            title={
                              !walletReady
                                ? 'Setujui Syarat & buat PIN Dompet TPQ terlebih dahulu'
                                : walletBalance < bill.amount
                                ? 'Saldo Titipan TPQ belum mencukupi'
                                : 'Bayar tagihan ini memakai Saldo Titipan TPQ'
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#5A29D6] hover:bg-[#4C1D95] text-white shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-all active:scale-95"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Bayar Pakai Saldo
                          </button>
                        </>
                      )}
                    </div>

                    {bill.notes && (
                      <div className="mt-3 bg-rose-50 text-rose-700 text-[10px] p-2 rounded-xl border border-rose-100 flex items-start gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span><strong>Catatan:</strong> {bill.notes}</span>
                      </div>
                    )}
                  </Card>
                ))}
              </div>

              {/* Right Column: Pembayaran Tunai Info */}
              <div>
                <Card className="border-0 shadow-soft bg-gradient-to-br from-white to-purple-50/10 rounded-3xl p-6 border-t-4 border-t-purple-600 space-y-5">
                  <h3 className="font-extrabold text-[#3B0D8C] text-base flex items-center gap-2">
                    <Info className="w-5 h-5 text-[#7C3AED]" /> Informasi Pembayaran
                  </h3>
                  
                  <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl space-y-3 relative overflow-hidden text-amber-800">
                    <div className="absolute top-2 right-2 text-amber-200">
                      <AlertTriangle className="w-12 h-12 opacity-30" />
                    </div>
                    <p className="font-extrabold text-sm flex items-center gap-1.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                      Metode Pembayaran Resmi
                    </p>
                    <p className="text-xs leading-relaxed font-semibold">
                      Pembayaran iuran SPP, tagihan custom, dan kas/infaq dapat dilakukan langsung menggunakan <strong>Saldo Titipan TPQ (Closed-Loop)</strong> dengan PIN 6-digit, atau secara tunai (cash) melalui petugas administrasi di kantor TPQ Nurul Karomah.
                    </p>
                  </div>

                  <div className="space-y-3 text-xs text-slate-600 font-medium leading-relaxed">
                    <p className="font-bold text-slate-700">Catatan untuk Wali Santri:</p>
                    <ul className="list-disc list-inside space-y-2 pl-1">
                      <li>Halaman ini hanya berfungsi sebagai papan informasi rincian tagihan aktif dan riwayat pembayaran resmi.</li>
                      <li>Setelah Anda membayar tunai ke Admin, status tagihan di halaman ini akan otomatis berubah menjadi <span className="text-emerald-600 font-bold">Lunas</span>.</li>
                      <li>Anda dapat mengunduh kuitansi pembayaran resmi berformat PDF langsung melalui tab <strong>"Riwayat Pembayaran"</strong> sebagai bukti bayar yang sah.</li>
                    </ul>
                  </div>
                </Card>
              </div>

            </div>
          ) : (
            <div className="bg-white rounded-3xl p-12 text-center text-slate-400 font-bold shadow-soft border border-gray-100">
              Alhamdulillah, tidak ada tagihan pembayaran aktif saat ini.
            </div>
          )}
        </div>
      ) : (
        
        // --- TAB RIWAYAT PEMBAYARAN ---
        <div className="space-y-4">
          {paidHistory.length > 0 ? (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {paidHistory.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          p.type === 'SPP' ? 'bg-purple-100 text-purple-800' :
                          p.type === 'INFAQ' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {p.type}
                        </span>
                        <h3 className="font-bold text-sm text-slate-800 mt-1">{p.title}</h3>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-100 shrink-0">
                        <Check className="w-3 h-3" /> Lunas
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-extrabold text-emerald-600 text-base">{formatRupiah(p.amount)}</span>
                      <span className="text-slate-500 font-medium">
                        {p.paymentDate ? p.paymentDate.split('-').reverse().join('/') : '-'} • {p.paymentMethod || 'CASH'}
                      </span>
                    </div>
                    <Button
                      onClick={() => handleDownloadReceiptPDF(p)}
                      className="w-full bg-purple-600 hover:bg-[#6D28D9] text-white rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold h-9 border-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Unduh Kuitansi PDF
                    </Button>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <Card className="hidden md:block border-0 shadow-soft bg-white rounded-3xl overflow-hidden">
                <div
                  className="overflow-x-auto touch-pan-x"
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                >
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-muted-foreground uppercase bg-muted/20 border-b border-gray-100">
                      <tr>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C]">Pembayaran</th>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C]">Nominal</th>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C]">Tanggal Bayar</th>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C]">Metode</th>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C] text-center">Status</th>
                        <th className="px-6 py-4 font-bold text-[#3B0D8C] text-center">Kuitansi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {paidHistory.map((p) => (
                        <tr key={p.id} className="hover:bg-muted/10 transition-colors bg-white">
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-extrabold uppercase mr-1.5 ${
                              p.type === 'SPP' ? 'bg-purple-100 text-purple-800' :
                              p.type === 'INFAQ' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              {p.type}
                            </span>
                            <span className="font-bold text-slate-800">{p.title}</span>
                          </td>
                          <td className="px-6 py-4 font-extrabold text-emerald-600">{formatRupiah(p.amount)}</td>
                          <td className="px-6 py-4 font-semibold text-slate-500">
                            {p.paymentDate ? p.paymentDate.split('-').reverse().join('/') : ''}
                          </td>
                          <td className="px-6 py-4 font-semibold text-slate-600">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-bold">
                              {p.paymentMethod}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-100">
                              <Check className="w-3.5 h-3.5" /> Lunas
                            </span>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <Button
                              onClick={() => handleDownloadReceiptPDF(p)}
                              className="bg-purple-600 hover:bg-[#6D28D9] text-white p-2 rounded-xl flex items-center gap-1.5 text-xs font-bold py-1 px-3 h-8 border-0 cursor-pointer shadow-sm transition-transform active:scale-95"
                            >
                              <Download className="w-3.5 h-3.5" /> Kuitansi PDF
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          ) : (
            <div className="bg-white rounded-3xl p-12 text-center text-slate-400 font-bold shadow-soft border border-gray-100">
              Belum ada riwayat pembayaran lunas yang tercatat.
            </div>
          )}
        </div>
      )}
      </div>

      {/* Modal Bayar Tagihan via Saldo Titipan TPQ */}
      <PayBillWithWalletModal
        bill={
          billToPayWithWallet
            ? {
                id: billToPayWithWallet.id,
                title: billToPayWithWallet.title,
                amount: billToPayWithWallet.amount,
              }
            : null
        }
        walletBalance={walletBalance}
        onClose={() => setBillToPayWithWallet(null)}
      />
    </div>
  );
}
