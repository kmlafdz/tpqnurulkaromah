import { useState, useEffect, useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  deleteDoc, 
  writeBatch
} from 'firebase/firestore';
import { 
  CreditCard, 
  Plus, 
  Search, 
  Trash2, 
  CheckCircle, 
  Download, 
  Check, 
  X, 
  Coins, 
  Eye, 
  AlertTriangle,
  Receipt,
  TrendingUp,
  TrendingDown,
  Settings,
  CalendarDays,
  FileText,
  Info
} from '@/components/VadivamIcons';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { jsPDF } from 'jspdf';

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
  paymentMethod: 'CASH' | 'TRANSFER' | null;
  proofUrl: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

interface Student {
  id: string; // NIS
  name: string;
  className: string;
  isActive: boolean;
}

interface CashTransaction {
  id: string;
  date: string;
  type: 'PEMASUKAN' | 'PENGELUARAN';
  category: string;
  description: string;
  amount: number;
  createdAt: string;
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

export default function PembayaranAdmin() {
  const { showAlert, showConfirm } = useAlertConfirm();
  
  // Navigation tabs
  const [activeMainTab, setActiveMainTab] = useState<'TAGIHAN' | 'REKAP_TUNGGAKAN' | 'BUKU_KAS'>('TAGIHAN');

  // Core database lists
  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classesList, setClassesList] = useState<string[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [sppSetting, setSppSetting] = useState({ sppAmount: 50000 });
  const [loading, setLoading] = useState(true);

  // Filters for Billing list
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('SEMUA');
  const [filterClass, setFilterClass] = useState<string>('SEMUA');
  const [activeTab, setActiveTab] = useState<'SEMUA' | 'BELUM_BAYAR' | 'KONFIRMASI' | 'LUNAS'>('SEMUA');

  // Filters for Rekap Pembayaran
  const [rekapSearch, setRekapSearch] = useState('');
  const [rekapClass, setRekapClass] = useState('SEMUA');
  const [onlyArrears, setOnlyArrears] = useState(false);

  // Filters for Cash Book list
  const [cashSearch, setCashSearch] = useState('');
  const [cashFilterType, setCashFilterType] = useState<string>('SEMUA');

  // Modals visibility
  const [isSingleModalOpen, setIsSingleModalOpen] = useState(false);
  const [isProofModalOpen, setIsProofModalOpen] = useState(false);
  const [isCashModalOpen, setIsCashModalOpen] = useState(false);
  const [isAddCashModalOpen, setIsAddCashModalOpen] = useState(false);
  const [isSppSettingsModalOpen, setIsSppSettingsModalOpen] = useState(false);
  const [isMassSppModalOpen, setIsMassSppModalOpen] = useState(false);

  // Active student detail ID
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);

  // Form states - Single billing
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [billType, setBillType] = useState<'SPP' | 'INFAQ' | 'LAINNYA'>('SPP');
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDate, setBillDueDate] = useState('');
  const [submittingSingle, setSubmittingSingle] = useState(false);

  // Form states - Auto Apply SPP Bulanan
  const [autoSppMonth, setAutoSppMonth] = useState('06'); // pre-fill June
  const [autoSppYear, setAutoSppYear] = useState('2026');
  const [autoSppDueDate, setAutoSppDueDate] = useState('2026-06-10');
  const [submittingAutoSpp, setSubmittingAutoSpp] = useState(false);

  // Form states - Add Arrears (Tambah Tunggakan) inside detail
  const [arrearsMonth, setArrearsMonth] = useState('05'); // pre-fill May
  const [arrearsYear, setArrearsYear] = useState('2026');
  const [arrearsAmount, setArrearsAmount] = useState('');
  const [arrearsDueDate, setArrearsDueDate] = useState('2026-05-15');
  const [submittingArrears, setSubmittingArrears] = useState(false);

  // Settings states
  const [editSppAmount, setEditSppAmount] = useState('');
  const [updatingSettings, setUpdatingSettings] = useState(false);

  // Form states - Manual Cash Transaction
  const [cashTxType, setCashTxType] = useState<'PEMASUKAN' | 'PENGELUARAN'>('PEMASUKAN');
  const [cashTxDate, setCashTxDate] = useState(new Date().toISOString().split('T')[0]);
  const [cashTxCategory, setCashTxCategory] = useState('SPP');
  const [cashTxAmount, setCashTxAmount] = useState('');
  const [cashTxDesc, setCashTxDesc] = useState('');
  const [submittingCashTx, setSubmittingCashTx] = useState(false);

  // Selected item for actions
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // Cash receipt notes
  const [cashNotes, setCashNotes] = useState('');

  // 1. Listen to real-time payments list
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'payments'), (snap) => {
      const list: Payment[] = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Payment);
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setPayments(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  // 2. Fetch active students & classes
  useEffect(() => {
    const unsubStudents = onSnapshot(collection(db, 'students'), (snap) => {
      const list: Student[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.isActive) {
          list.push({ id: docSnap.id, name: data.name, className: data.className, isActive: data.isActive });
        }
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      setStudents(list);
    });

    const unsubClasses = onSnapshot(collection(db, 'classes'), (snap) => {
      const list: string[] = [];
      snap.forEach((docSnap) => {
        list.push(docSnap.id);
      });
      list.sort();
      setClassesList(list);
    });

    return () => {
      unsubStudents();
      unsubClasses();
    };
  }, []);

  // 3. Listen to Cash Book Transactions
  useEffect(() => {
    const unsubCash = onSnapshot(collection(db, 'cash_transactions'), (snap) => {
      const list: CashTransaction[] = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as CashTransaction);
      });
      list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
      setCashTransactions(list);
    });
    return () => unsubCash();
  }, []);

  // 4. Listen to SPP Setting
  useEffect(() => {
    const unsubSpp = onSnapshot(doc(db, 'settings', 'pembayaran'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as { sppAmount: number };
        setSppSetting(data);
        setEditSppAmount(data.sppAmount.toString());
        setArrearsAmount(data.sppAmount.toString());
      } else {
        setDoc(doc(db, 'settings', 'pembayaran'), { sppAmount: 50000 });
        setEditSppAmount('50000');
        setArrearsAmount('50000');
      }
    });
    return () => unsubSpp();
  }, []);

  // Helper format currency
  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(val);
  };

  // Month names for SPP title creation
  const getMonthNameIndo = (monthNum: string): string => {
    const months: Record<string, string> = {
      '01': 'Januari', '02': 'Februari', '03': 'Maret', '04': 'April',
      '05': 'Mei', '06': 'Juni', '07': 'Juli', '08': 'Agustus',
      '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Desember'
    };
    return months[monthNum] || monthNum;
  };

  // Filtered Payments list (Tab 1)
  const filteredPayments = useMemo(() => {
    return payments.filter(p => {
      const matchSearch = p.studentName.toLowerCase().includes(search.toLowerCase()) || 
                          p.studentId.includes(search) || 
                          p.title.toLowerCase().includes(search.toLowerCase());
      const matchType = filterType === 'SEMUA' || p.type === filterType;
      const matchClass = filterClass === 'SEMUA' || p.className === filterClass;
      const matchTab = activeTab === 'SEMUA' || p.status === activeTab;
      return matchSearch && matchType && matchClass && matchTab;
    });
  }, [payments, search, filterType, filterClass, activeTab]);

  // Rekap Pembayaran (Student Payment Summary - Tab 2)
  const arrearsSummary = useMemo(() => {
    const studentUnpaidMap: Record<string, Payment[]> = {};
    const studentPaidMap: Record<string, Payment[]> = {};
    const studentAllMap: Record<string, Payment[]> = {};
    
    payments.forEach(p => {
      if (!studentAllMap[p.studentId]) {
        studentAllMap[p.studentId] = [];
      }
      studentAllMap[p.studentId].push(p);

      if (p.status !== 'LUNAS') {
        if (!studentUnpaidMap[p.studentId]) {
          studentUnpaidMap[p.studentId] = [];
        }
        studentUnpaidMap[p.studentId].push(p);
      } else {
        if (!studentPaidMap[p.studentId]) {
          studentPaidMap[p.studentId] = [];
        }
        studentPaidMap[p.studentId].push(p);
      }
    });

    return students.map(student => {
      const unpaidList = studentUnpaidMap[student.id] || [];
      const paidList = studentPaidMap[student.id] || [];
      const allList = studentAllMap[student.id] || [];
      const totalAmount = unpaidList.reduce((sum, p) => sum + p.amount, 0);
      return {
        studentId: student.id,
        studentName: student.name,
        className: student.className,
        unpaidCount: unpaidList.length,
        paidCount: paidList.length,
        totalArrears: totalAmount,
        unpaidPayments: unpaidList,
        paidPayments: paidList,
        allPayments: allList
      };
    });
  }, [students, payments]);

  // Filtered Rekap Pembayaran
  const filteredArrears = useMemo(() => {
    return arrearsSummary.filter(item => {
      const matchSearch = item.studentName.toLowerCase().includes(rekapSearch.toLowerCase()) || 
                          item.studentId.includes(rekapSearch);
      const matchClass = rekapClass === 'SEMUA' || item.className === rekapClass;
      const matchOnlyArrears = !onlyArrears || item.totalArrears > 0;
      return matchSearch && matchClass && matchOnlyArrears;
    }).sort((a, b) => b.totalArrears - a.totalArrears || a.studentName.localeCompare(b.studentName));
  }, [arrearsSummary, rekapSearch, rekapClass, onlyArrears]);

  // Total Arrears Stats
  const totalArrearsStats = useMemo(() => {
    let countStudentsWithArrears = 0;
    let sumArrears = 0;
    arrearsSummary.forEach(item => {
      if (item.totalArrears > 0) {
        countStudentsWithArrears++;
        sumArrears += item.totalArrears;
      }
    });
    return { countStudentsWithArrears, sumArrears };
  }, [arrearsSummary]);

  // Active student detail calculations (Modally shown)
  const activeStudentDetail = useMemo(() => {
    if (!activeStudentId) return null;
    const student = students.find(s => s.id === activeStudentId);
    if (!student) return null;

    const studentPayments = payments.filter(p => p.studentId === activeStudentId);
    const unpaidList = studentPayments.filter(p => p.status !== 'LUNAS');
    const paidList = studentPayments.filter(p => p.status === 'LUNAS');
    const totalAmount = unpaidList.reduce((sum, p) => sum + p.amount, 0);

    return {
      studentId: student.id,
      studentName: student.name,
      className: student.className,
      unpaidCount: unpaidList.length,
      paidCount: paidList.length,
      totalArrears: totalAmount,
      unpaidPayments: unpaidList,
      paidPayments: paidList,
      allPayments: studentPayments
    };
  }, [activeStudentId, students, payments]);

  // Filtered Cash Book Transactions (Tab 3)
  const filteredCashTx = useMemo(() => {
    return cashTransactions.filter(tx => {
      const matchSearch = tx.description.toLowerCase().includes(cashSearch.toLowerCase()) ||
                          tx.category.toLowerCase().includes(cashSearch.toLowerCase()) ||
                          tx.id.toLowerCase().includes(cashSearch.toLowerCase());
      const matchType = cashFilterType === 'SEMUA' || tx.type === cashFilterType;
      return matchSearch && matchType;
    });
  }, [cashTransactions, cashSearch, cashFilterType]);

  // Statistics for Payments
  const stats = useMemo(() => {
    let totalLunas = 0;
    let totalKonfirmasi = 0;
    let totalBelumBayar = 0;
    let totalTagihan = 0;

    payments.forEach(p => {
      totalTagihan += p.amount;
      if (p.status === 'LUNAS') {
        totalLunas += p.amount;
      } else if (p.status === 'KONFIRMASI') {
        totalKonfirmasi += p.amount;
      } else if (p.status === 'BELUM_BAYAR') {
        totalBelumBayar += p.amount;
      }
    });

    return { totalLunas, totalKonfirmasi, totalBelumBayar, totalTagihan };
  }, [payments]);

  // Statistics for Cash Book
  const cashStats = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    cashTransactions.forEach(tx => {
      if (tx.type === 'PEMASUKAN') {
        totalIn += tx.amount;
      } else {
        totalOut += tx.amount;
      }
    });
    return { totalIn, totalOut, balance: totalIn - totalOut };
  }, [cashTransactions]);

  // Create Single Bill (Custom Invoice)
  const handleCreateSingleBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !billType || !billTitle.trim() || !billAmount || !billDueDate) {
      await showAlert('Peringatan', 'Harap isi semua kolom formulir dengan benar.', 'warning');
      return;
    }

    const student = students.find(s => s.id === selectedStudentId);
    if (!student) return;

    setSubmittingSingle(true);
    try {
      const billId = `bill_${Date.now()}_${selectedStudentId}`;
      const payload: Payment = {
        id: billId,
        studentId: student.id,
        studentName: student.name,
        className: student.className,
        type: billType,
        title: billTitle.trim(),
        amount: parseInt(billAmount),
        dueDate: billDueDate,
        status: 'BELUM_BAYAR',
        paymentDate: null,
        paymentMethod: null,
        proofUrl: null,
        notes: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'payments', billId), payload);
      void sendPushNotification({
        title: `Tagihan Baru: ${payload.title}`,
        body: `Nominal ${formatRupiah(payload.amount)}${payload.dueDate ? ` • Jatuh tempo ${payload.dueDate}` : ''}`,
        category: 'Pembayaran',
        targetUsername: student.id,
      });

      // Add audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'CREATE_PAYMENT_BILL',
        user: 'Admin',
        details: `Membuat tagihan ${billType} - ${billTitle.trim()} senilai ${formatRupiah(parseInt(billAmount))} untuk santri ${student.name} (${student.id})`,
        timestamp: new Date().toISOString()
      });

      setIsSingleModalOpen(false);
      setSelectedStudentId('');
      setBillTitle('');
      setBillAmount('');
      setBillDueDate('');
      await showAlert('Sukses', 'Tagihan baru berhasil dibuat.', 'success');
    } catch (err) {
      console.error('Error creating single bill:', err);
      await showAlert('Kesalahan', 'Gagal membuat tagihan.', 'error');
    } finally {
      setSubmittingSingle(false);
    }
  };

  // Update SPP Nominal Setting
  const handleUpdateSppAmount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSppAmount || parseInt(editSppAmount) <= 0) {
      await showAlert('Peringatan', 'Nominal SPP harus berupa angka positif.', 'warning');
      return;
    }
    setUpdatingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'pembayaran'), { sppAmount: parseInt(editSppAmount) });

      // Add audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'UPDATE_SPP_SETTING',
        user: 'Admin',
        details: `Mengubah default nominal SPP Bulanan wajib menjadi ${formatRupiah(parseInt(editSppAmount))}`,
        timestamp: new Date().toISOString()
      });

      setIsSppSettingsModalOpen(false);
      await showAlert('Sukses', 'Nominal SPP wajib berhasil diperbarui.', 'success');
    } catch (err) {
      console.error('Error updating SPP setting:', err);
      await showAlert('Kesalahan', 'Gagal memperbarui pengaturan SPP.', 'error');
    } finally {
      setUpdatingSettings(false);
    }
  };

  // Auto Generate SPP Bulanan for All Active Students
  const handleGenerateMonthlySpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoSppMonth || !autoSppYear || !autoSppDueDate) {
      await showAlert('Peringatan', 'Harap isi seluruh input generasi SPP masal.', 'warning');
      return;
    }

    const activeStudents = students.filter(s => s.isActive);
    if (activeStudents.length === 0) {
      await showAlert('Peringatan', 'Tidak ada santri aktif dalam sistem.', 'warning');
      return;
    }

    const monthName = getMonthNameIndo(autoSppMonth);
    const billTitleText = `SPP Bulan ${monthName} ${autoSppYear}`;

    const confirmGen = await showConfirm(
      'Terapkan SPP Masal',
      `Tindakan ini akan menerbitkan tagihan wajib SPP (${formatRupiah(sppSetting.sppAmount)}) bulan ${monthName} ${autoSppYear} untuk ${activeStudents.length} santri aktif. Lanjutkan?`,
      { confirmText: 'Terapkan SPP', isDestructive: false }
    );
    if (!confirmGen) return;

    setSubmittingAutoSpp(true);
    try {
      const batch = writeBatch(db);
      const nowStr = new Date().toISOString();
      let createCount = 0;

      activeStudents.forEach(student => {
        const isAlreadyBilled = payments.some(p => 
          p.studentId === student.id && 
          p.type === 'SPP' && 
          p.title.toLowerCase().includes(monthName.toLowerCase()) &&
          p.title.toLowerCase().includes(autoSppYear.toLowerCase())
        );

        if (!isAlreadyBilled) {
          const billId = `bill_spp_${autoSppMonth}_${autoSppYear}_${student.id}`;
          const payload: Payment = {
            id: billId,
            studentId: student.id,
            studentName: student.name,
            className: student.className,
            type: 'SPP',
            title: billTitleText,
            amount: sppSetting.sppAmount,
            dueDate: autoSppDueDate,
            status: 'BELUM_BAYAR',
            paymentDate: null,
            paymentMethod: null,
            proofUrl: null,
            notes: '',
            createdAt: nowStr,
            updatedAt: nowStr
          };
          batch.set(doc(db, 'payments', billId), payload);
          createCount++;
        }
      });

      if (createCount === 0) {
        await showAlert('Informasi', 'Seluruh santri sudah memiliki tagihan SPP untuk bulan/tahun ini.', 'info');
        setSubmittingAutoSpp(false);
        setIsMassSppModalOpen(false);
        return;
      }

      await batch.commit();

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'GENERATE_MONTHLY_SPP',
        user: 'Admin',
        details: `Menerbitkan iuran wajib SPP masal bulan ${monthName} ${autoSppYear} senilai ${formatRupiah(sppSetting.sppAmount)} kepada ${createCount} santri`,
        timestamp: new Date().toISOString()
      });

      setIsMassSppModalOpen(false);
      await showAlert('Sukses', `Berhasil menerbitkan ${createCount} tagihan SPP bulanan.`, 'success');
    } catch (err) {
      console.error('Error generating monthly SPP:', err);
      await showAlert('Kesalahan', 'Gagal menerapkan SPP bulanan.', 'error');
    } finally {
      setSubmittingAutoSpp(false);
    }
  };

  // Add Arrears (Tambah Tunggakan) specifically from detail modal
  const handleAddArrearsFromDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudentDetail || !arrearsMonth || !arrearsYear || !arrearsAmount || !arrearsDueDate) {
      await showAlert('Peringatan', 'Harap lengkapi seluruh input tunggakan.', 'warning');
      return;
    }

    const monthName = getMonthNameIndo(arrearsMonth);
    const arrearsTitle = `Tunggakan SPP Bulan ${monthName} ${arrearsYear}`;

    const isAlreadyBilled = activeStudentDetail.allPayments.some(p => 
      p.type === 'SPP' && p.title.toLowerCase().includes(arrearsTitle.toLowerCase())
    );

    if (isAlreadyBilled) {
      const proceed = await showConfirm(
        'Duplikasi Tagihan',
        `Santri ini sudah memiliki tagihan SPP untuk bulan/tahun tersebut. Tetap buat tagihan tunggakan baru?`,
        { confirmText: 'Tetap Buat', isDestructive: true }
      );
      if (!proceed) return;
    }

    setSubmittingArrears(true);
    try {
      const billId = `bill_arrears_${Date.now()}_${activeStudentDetail.studentId}`;
      const payload: Payment = {
        id: billId,
        studentId: activeStudentDetail.studentId,
        studentName: activeStudentDetail.studentName,
        className: activeStudentDetail.className,
        type: 'SPP',
        title: arrearsTitle,
        amount: parseInt(arrearsAmount),
        dueDate: arrearsDueDate,
        status: 'BELUM_BAYAR',
        paymentDate: null,
        paymentMethod: null,
        proofUrl: null,
        notes: 'Iuran tunggakan bulan lalu',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'payments', billId), payload);

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'ADD_ARREARS_BILL',
        user: 'Admin',
        details: `Menambahkan tagihan tunggakan SPP bulan ${monthName} ${arrearsYear} senilai ${formatRupiah(parseInt(arrearsAmount))} untuk ${activeStudentDetail.studentName}`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Tunggakan SPP berhasil ditambahkan untuk ${activeStudentDetail.studentName}.`, 'success');
    } catch (err) {
      console.error('Error adding arrears:', err);
      await showAlert('Kesalahan', 'Gagal menambahkan tunggakan.', 'error');
    } finally {
      setSubmittingArrears(false);
    }
  };

  // Add Manual Cash Transaction (Buku Kas)
  const handleAddCashTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashTxDate || !cashTxAmount || !cashTxDesc.trim() || !cashTxCategory) {
      await showAlert('Peringatan', 'Harap isi semua kolom transaksi dengan benar.', 'warning');
      return;
    }

    setSubmittingCashTx(true);
    try {
      const txId = `tx_${Date.now()}`;
      const amountVal = parseInt(cashTxAmount);

      const payload: CashTransaction = {
        id: txId,
        date: cashTxDate,
        type: cashTxType,
        category: cashTxCategory,
        description: cashTxDesc.trim(),
        amount: amountVal,
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'cash_transactions', txId), payload);

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'ADD_CASH_TRANSACTION',
        user: 'Admin',
        details: `Mencatat manual kas ${cashTxType} [${cashTxCategory}] - ${cashTxDesc.trim()} senilai ${formatRupiah(amountVal)}`,
        timestamp: new Date().toISOString()
      });

      setIsAddCashModalOpen(false);
      setCashTxAmount('');
      setCashTxDesc('');
      await showAlert('Sukses', 'Transaksi kas berhasil dicatat.', 'success');
    } catch (err) {
      console.error('Error adding cash transaction:', err);
      await showAlert('Kesalahan', 'Gagal mencatat transaksi kas.', 'error');
    } finally {
      setSubmittingCashTx(false);
    }
  };

  // Helper to auto log payments to Cash Book
  const logPaymentToCashBook = async (payment: Payment, method: 'CASH' | 'TRANSFER') => {
    const txId = `cash_payment_${payment.id}`;
    const txPayload: CashTransaction = {
      id: txId,
      date: new Date().toISOString().split('T')[0],
      type: 'PEMASUKAN',
      category: payment.type,
      description: `Pembayaran ${payment.title} - ${payment.studentName} (${method})`,
      amount: payment.amount,
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'cash_transactions', txId), txPayload);
  };

  // Delete Bill
  const handleDeleteBill = async (payment: Payment) => {
    const confirmDelete = await showConfirm(
      'Hapus Tagihan',
      `Apakah Anda yakin ingin menghapus tagihan "${payment.title}" untuk santri ${payment.studentName}? Tindakan ini tidak dapat dibatalkan.`,
      { confirmText: 'Hapus', isDestructive: true }
    );

    if (confirmDelete) {
      try {
        await deleteDoc(doc(db, 'payments', payment.id));

        const associatedTxId = `cash_payment_${payment.id}`;
        await deleteDoc(doc(db, 'cash_transactions', associatedTxId));

        const logId = `log_${Date.now()}`;
        await setDoc(doc(db, 'audit_logs', logId), {
          action: 'DELETE_PAYMENT_BILL',
          user: 'Admin',
          details: `Menghapus tagihan ${payment.title} (${formatRupiah(payment.amount)}) milik santri ${payment.studentName} (${payment.studentId})`,
          timestamp: new Date().toISOString()
        });

        await showAlert('Sukses', 'Tagihan berhasil dihapus.', 'success');
      } catch (err) {
        console.error('Error deleting payment bill:', err);
        await showAlert('Kesalahan', 'Gagal menghapus tagihan.', 'error');
      }
    }
  };

  // Approve Transfer Payment Proof
  const handleApproveProof = async () => {
    if (!selectedPayment) return;
    setSubmittingAction(true);
    try {
      const docRef = doc(db, 'payments', selectedPayment.id);
      const updatedPayment: Payment = {
        ...selectedPayment,
        status: 'LUNAS',
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'TRANSFER',
        updatedAt: new Date().toISOString()
      };
      await setDoc(docRef, updatedPayment);
      void sendPushNotification({
        title: `Pembayaran Lunas: ${updatedPayment.title}`,
        body: `Pembayaran sebesar ${formatRupiah(updatedPayment.amount)} telah dikonfirmasi.`,
        category: 'Pembayaran',
        targetUsername: updatedPayment.studentId,
      });

      await logPaymentToCashBook(updatedPayment, 'TRANSFER');

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'APPROVE_PAYMENT',
        user: 'Admin',
        details: `Menyetujui pembayaran transfer ${selectedPayment.title} (${formatRupiah(selectedPayment.amount)}) untuk santri ${selectedPayment.studentName}`,
        timestamp: new Date().toISOString()
      });

      setIsProofModalOpen(false);
      setSelectedPayment(null);
      await showAlert('Sukses', 'Pembayaran transfer disetujui, kas dicatat dan status telah LUNAS.', 'success');
    } catch (err) {
      console.error('Error approving payment:', err);
      await showAlert('Kesalahan', 'Gagal menyetujui pembayaran.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Reject Transfer Payment Proof
  const handleRejectProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPayment) return;
    if (!rejectReason.trim()) {
      await showAlert('Peringatan', 'Harap isi alasan penolakan bukti transfer.', 'warning');
      return;
    }

    setSubmittingAction(true);
    try {
      const docRef = doc(db, 'payments', selectedPayment.id);
      await setDoc(docRef, {
        ...selectedPayment,
        status: 'BELUM_BAYAR',
        proofUrl: null,
        paymentDate: null,
        paymentMethod: null,
        notes: `Ditolak Admin: ${rejectReason.trim()}`,
        updatedAt: new Date().toISOString()
      });

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'REJECT_PAYMENT',
        user: 'Admin',
        details: `Menolak bukti transfer tagihan ${selectedPayment.title} santri ${selectedPayment.studentName} dengan alasan: ${rejectReason.trim()}`,
        timestamp: new Date().toISOString()
      });

      setIsProofModalOpen(false);
      setSelectedPayment(null);
      setRejectReason('');
      await showAlert('Sukses', 'Bukti transfer ditolak dan dikembalikan ke status belum bayar.', 'success');
    } catch (err) {
      console.error('Error rejecting payment:', err);
      await showAlert('Kesalahan', 'Gagal menolak pembayaran.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Process Cash Payment
  const handleProcessCashPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPayment) return;

    setSubmittingAction(true);
    try {
      const docRef = doc(db, 'payments', selectedPayment.id);
      const updatedPayment: Payment = {
        ...selectedPayment,
        status: 'LUNAS',
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'CASH',
        notes: cashNotes.trim() || 'Dibayar tunai via Admin',
        updatedAt: new Date().toISOString()
      };
      await setDoc(docRef, updatedPayment);

      await logPaymentToCashBook(updatedPayment, 'CASH');

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'RECORD_CASH_PAYMENT',
        user: 'Admin',
        details: `Mencatat pembayaran TUNAI (cash) untuk tagihan ${selectedPayment.title} (${formatRupiah(selectedPayment.amount)}) santri ${selectedPayment.studentName}`,
        timestamp: new Date().toISOString()
      });

      setIsCashModalOpen(false);
      setSelectedPayment(null);
      setCashNotes('');
      await showAlert('Sukses', 'Pembayaran tunai berhasil dicatat dan masuk ke kas TPQ.', 'success');
    } catch (err) {
      console.error('Error processing cash payment:', err);
      await showAlert('Kesalahan', 'Gagal mencatat pembayaran tunai.', 'error');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Delete Cash Transaction (Manual Cash Book Adjustments)
  const handleDeleteCashTx = async (tx: CashTransaction) => {
    if (tx.id.startsWith('cash_payment_')) {
      await showAlert('Tindakan Ditolak', 'Transaksi ini tercatat otomatis dari pelunasan iuran santri. Untuk menghapusnya, harap hapus atau ubah status tagihan santri bersangkutan.', 'warning');
      return;
    }

    const confirmDelete = await showConfirm(
      'Hapus Transaksi Kas',
      `Apakah Anda yakin ingin menghapus catatan transaksi manual "${tx.description}" senilai ${formatRupiah(tx.amount)}?`,
      { confirmText: 'Hapus Catatan', isDestructive: true }
    );

    if (confirmDelete) {
      try {
        await deleteDoc(doc(db, 'cash_transactions', tx.id));

        const logId = `log_${Date.now()}`;
        await setDoc(doc(db, 'audit_logs', logId), {
          action: 'DELETE_CASH_TRANSACTION',
          user: 'Admin',
          details: `Menghapus transaksi manual kas ${tx.type} [${tx.category}] - ${tx.description} senilai ${formatRupiah(tx.amount)}`,
          timestamp: new Date().toISOString()
        });

        await showAlert('Sukses', 'Catatan transaksi kas berhasil dihapus.', 'success');
      } catch (err) {
        console.error('Error deleting cash transaction:', err);
        await showAlert('Kesalahan', 'Gagal menghapus catatan transaksi.', 'error');
      }
    }
  };

  // Export Receipt as PDF
  const handleExportReceiptPDF = (payment: Payment) => {
    if (payment.status !== 'LUNAS') return;

    const docPDF = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: [210, 148]
    });

    const primaryColor = [46, 11, 133];
    const secondaryColor = [22, 163, 74];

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
    
    // Badge
    docPDF.setFillColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.rect(145, 12, 55, 10, 'F');
    docPDF.setFontSize(10);
    docPDF.setFont('helvetica', 'bold');
    docPDF.setTextColor(255, 255, 255);
    docPDF.text('KUITANSI PEMBAYARAN', 148, 18);

    // Line
    docPDF.setDrawColor(200, 200, 200);
    docPDF.setLineWidth(0.5);
    docPDF.line(18, 28, 200, 28);

    // Details
    docPDF.setFontSize(10);
    docPDF.setTextColor(60, 60, 60);

    const labelsYStart = 38;
    const spacingY = 10;

    docPDF.setFont('helvetica', 'bold');
    docPDF.text('No. Transaksi', 18, labelsYStart);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.id}`, 55, labelsYStart);

    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Telah Diterima Dari', 18, labelsYStart + spacingY);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.studentName} (${payment.studentId})`, 55, labelsYStart + spacingY);

    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Kelas', 18, labelsYStart + spacingY * 2);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.className}`, 55, labelsYStart + spacingY * 2);

    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Guna Pembayaran', 18, labelsYStart + spacingY * 3);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`:  ${payment.title} (${payment.type})`, 55, labelsYStart + spacingY * 3);

    docPDF.setFont('helvetica', 'bold');
    docPDF.text('Terbilang Uang', 18, labelsYStart + spacingY * 4);
    docPDF.setFont('helvetica', 'italic');
    docPDF.setTextColor(80, 80, 80);
    docPDF.text(`:  # ${terbilang(payment.amount)} Rupiah #`, 55, labelsYStart + spacingY * 4);

    docPDF.setTextColor(60, 60, 60);
    docPDF.line(18, labelsYStart + spacingY * 4 + 4, 200, labelsYStart + spacingY * 4 + 4);

    // Nominal Box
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

    docPDF.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.rect(146, 115, 30, 6);
    docPDF.setFontSize(7);
    docPDF.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    docPDF.text('LUNAS / VERIFIED', 149, 119);

    docPDF.save(`Kuitansi_${payment.studentId}_${payment.id}.pdf`);
  };



  return (
    <div className="space-y-6 pb-12">
      
      {/* Top Banner Navigation */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            <CreditCard className="w-8 h-8 text-[#5A29D6]" />
            Manajemen Keuangan TPQ
          </h2>
          <p className="text-muted-foreground mt-1 font-medium">Pengelolaan tagihan wajib SPP bulanan, mutasi iuran santri, dan pencatatan kas masuk/keluar.</p>
        </div>

        {/* Navigation Mode */}
        <div className="flex bg-[#5A29D6]/5 p-1 rounded-2xl border border-[#5A29D6]/10 w-full sm:w-auto flex-wrap">
          <button
            onClick={() => setActiveMainTab('TAGIHAN')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMainTab === 'TAGIHAN' ? 'bg-[#5A29D6] text-white shadow-md' : 'text-[#2E0B85] hover:bg-[#5A29D6]/10'
            }`}
          >
            <Receipt className="w-4 h-4" /> Daftar Tagihan ({payments.length})
          </button>
          
          <button
            onClick={() => setActiveMainTab('REKAP_TUNGGAKAN')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMainTab === 'REKAP_TUNGGAKAN' ? 'bg-[#5A29D6] text-white shadow-md' : 'text-[#2E0B85] hover:bg-[#5A29D6]/10'
            }`}
          >
            <CheckCircle className="w-4 h-4" /> Rekap Pembayaran ({students.length})
          </button>

          <button
            onClick={() => setActiveMainTab('BUKU_KAS')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMainTab === 'BUKU_KAS' ? 'bg-[#5A29D6] text-white shadow-md' : 'text-[#2E0B85] hover:bg-[#5A29D6]/10'
            }`}
          >
            <Coins className="w-4 h-4" /> Buku Kas TPQ ({cashTransactions.length})
          </button>
        </div>
      </div>

      {/* --- TAB 1: DAFTAR TAGIHAN --- */}
      {activeMainTab === 'TAGIHAN' && (
        <div className="space-y-6">
          
          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Lunas Terverifikasi</p>
                  <h3 className="text-xl font-black text-emerald-600 mt-2">{formatRupiah(stats.totalLunas)}</h3>
                </div>
                <div className="bg-emerald-50 text-emerald-600 p-3 rounded-2xl">
                  <CheckCircle className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-emerald-500" />
            </Card>

            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Menunggu Verifikasi</p>
                  <h3 className="text-xl font-black text-[#5A29D6] mt-2">{formatRupiah(stats.totalKonfirmasi)}</h3>
                </div>
                <div className="bg-purple-50 text-[#5A29D6] p-3 rounded-2xl">
                  <Receipt className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-[#5A29D6]" />
            </Card>

            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Sisa Belum Bayar</p>
                  <h3 className="text-xl font-black text-rose-500 mt-2">{formatRupiah(stats.totalBelumBayar)}</h3>
                </div>
                <div className="bg-rose-50 text-rose-500 p-3 rounded-2xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-rose-500" />
            </Card>

            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Nominal Tagihan</p>
                  <h3 className="text-xl font-black text-slate-700 mt-2">{formatRupiah(stats.totalTagihan)}</h3>
                </div>
                <div className="bg-slate-100 text-slate-600 p-3 rounded-2xl">
                  <Coins className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-slate-400" />
            </Card>
          </div>

          {/* Action Header for Invoice Search */}
          <div className="flex flex-col sm:flex-row gap-2 justify-between items-stretch">
            <div className="flex gap-2 flex-wrap">
              <Button 
                onClick={() => setIsSingleModalOpen(true)}
                className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-4 shadow-sm font-bold flex items-center gap-1.5 border-0 transition-transform active:scale-95 cursor-pointer text-xs"
              >
                <Plus className="w-4 h-4" /> Tagihan Kustom
              </Button>
            </div>
            
            <div className="text-[11px] font-bold text-amber-800 bg-amber-50 rounded-xl px-4 py-2 border border-amber-100 flex items-center gap-1.5 leading-tight max-w-md">
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Orang tua wali hanya melihat info tagihan. Tandai pelunasan (Cash/Transfer) langsung dari panel aksi di bawah.</span>
            </div>
          </div>

          {/* Table Container */}
          <Card className="border-0 shadow-soft bg-white rounded-3xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-white">
              <div className="flex flex-col lg:flex-row gap-4 justify-between lg:items-center">
                
                {/* Tab Filters */}
                <div className="flex bg-slate-100 p-1 rounded-2xl w-fit flex-wrap">
                  {(['SEMUA', 'BELUM_BAYAR', 'KONFIRMASI', 'LUNAS'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeTab === tab 
                          ? 'bg-white text-[#5A29D6] shadow-sm' 
                          : 'text-slate-500 hover:text-[#5A29D6]'
                      }`}
                    >
                      {tab === 'SEMUA' ? 'Semua' :
                       tab === 'BELUM_BAYAR' ? 'Belum Lunas' :
                       tab === 'KONFIRMASI' ? 'Review Transfer' : 'Lunas'}
                    </button>
                  ))}
                </div>

                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      placeholder="Cari nama, NIS, judul tagihan..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9 rounded-xl border-gray-200 text-xs w-full sm:w-60"
                    />
                  </div>

                  <select
                    value={filterType}
                    onChange={(e) => setFilterType(e.target.value)}
                    className="flex h-9 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs shadow-sm focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-600 cursor-pointer"
                  >
                    <option value="SEMUA">Semua Tipe</option>
                    <option value="SPP">SPP</option>
                    <option value="INFAQ">INFAQ</option>
                    <option value="LAINNYA">Lainnya</option>
                  </select>

                  <select
                    value={filterClass}
                    onChange={(e) => setFilterClass(e.target.value)}
                    className="flex h-9 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs shadow-sm focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-600 cursor-pointer"
                  >
                    <option value="SEMUA">Semua Kelas</option>
                    {classesList.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

              </div>
            </div>

            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-12 text-center text-slate-500 font-medium">Memuat data pembayaran...</div>
              ) : filteredPayments.length > 0 ? (
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-muted/20 border-b border-gray-100">
                    <tr>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">NIS / Santri</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Tagihan</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Nominal</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Jatuh Tempo</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Status</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Aksi Pelunasan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/10 transition-colors bg-white">
                        <td className="px-6 py-4">
                          <p className="font-bold text-slate-800">{p.studentName}</p>
                          <p className="text-slate-400 font-mono text-xs mt-0.5">{p.studentId}</p>
                        </td>
                        <td className="px-6 py-4 font-semibold text-slate-600">{p.className}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase mr-1.5 ${
                            p.type === 'SPP' ? 'bg-purple-100 text-purple-800' :
                            p.type === 'INFAQ' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {p.type}
                          </span>
                          <span className="font-medium text-slate-700">{p.title}</span>
                          {p.notes && <p className="text-[10px] text-red-500 font-semibold mt-0.5">{p.notes}</p>}
                        </td>
                        <td className="px-6 py-4 font-extrabold text-slate-800">{formatRupiah(p.amount)}</td>
                        <td className="px-6 py-4 font-semibold text-slate-500">{p.dueDate.split('-').reverse().join('/')}</td>
                        <td className="px-6 py-4 text-center">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                            p.status === 'LUNAS' 
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                              : p.status === 'KONFIRMASI' 
                                ? 'bg-amber-100 text-amber-800 border-amber-200 animate-pulse' 
                                : 'bg-rose-100 text-rose-800 border-rose-200'
                          }`}>
                            {p.status === 'LUNAS' ? 'Lunas' :
                             p.status === 'KONFIRMASI' ? 'Butuh Review' : 'Belum Lunas'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            
                            {p.status === 'KONFIRMASI' && (
                              <Button
                                onClick={() => {
                                  setSelectedPayment(p);
                                  setRejectReason('');
                                  setIsProofModalOpen(true);
                                }}
                                className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white p-2 rounded-xl flex items-center gap-1 text-xs font-bold py-1 px-2.5 h-8 border-0 cursor-pointer animate-pulse"
                                title="Review transfer orangtua"
                              >
                                <Eye className="w-3.5 h-3.5" /> Review
                              </Button>
                            )}

                            {p.status === 'BELUM_BAYAR' && (
                              <Button
                                onClick={() => {
                                  setSelectedPayment(p);
                                  setCashNotes('');
                                  setIsCashModalOpen(true);
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white p-2 rounded-xl flex items-center gap-1 text-xs font-bold py-1 px-2.5 h-8 border-0 cursor-pointer shadow-sm"
                                title="Terima Pembayaran Tunai (Cash)"
                              >
                                <Coins className="w-3.5 h-3.5" /> Bayar Tunai
                              </Button>
                            )}

                            {p.status === 'LUNAS' && (
                              <Button
                                onClick={() => handleExportReceiptPDF(p)}
                                className="bg-sky-600 hover:bg-sky-700 text-white p-2 rounded-xl flex items-center gap-1 text-xs font-bold py-1 px-2.5 h-8 border-0 cursor-pointer"
                                title="Unduh Kuitansi PDF"
                              >
                                <Download className="w-3.5 h-3.5" /> Kuitansi
                              </Button>
                            )}

                            <button
                              onClick={() => handleDeleteBill(p)}
                              className="p-1.5 rounded-xl border border-gray-100 hover:border-rose-200 text-slate-400 hover:text-rose-500 transition-colors bg-white cursor-pointer h-8 w-8 flex items-center justify-center shadow-sm"
                              title="Hapus Tagihan"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-16 text-center text-slate-400 font-bold bg-white">
                  Tidak ada data tagihan pembayaran ditemukan.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* --- TAB 2: REKAP PEMBAYARAN SANTRI --- */}
      {activeMainTab === 'REKAP_TUNGGAKAN' && (
        <div className="space-y-6">
          
          {/* Quick Metrics for Arrears */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Santri Menunggak</p>
                  <h3 className="text-xl font-black text-rose-500 mt-2">{totalArrearsStats.countStudentsWithArrears} Anak</h3>
                </div>
                <div className="bg-rose-50 text-rose-500 p-3 rounded-2xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-rose-500" />
            </Card>

            <Card className="border-0 shadow-soft bg-[#2E0B85] rounded-2xl p-5 relative overflow-hidden text-white">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-purple-200 uppercase tracking-wider">Total Nilai Tunggakan Aktif</p>
                  <h3 className="text-xl font-black text-white mt-2">{formatRupiah(totalArrearsStats.sumArrears)}</h3>
                </div>
                <div className="bg-white/10 text-white p-3 rounded-2xl">
                  <Coins className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-purple-300" />
            </Card>
          </div>

          {/* Action Row: SPP default settings & Mass application */}
          <div className="flex flex-col sm:flex-row gap-2 justify-between items-stretch">
            <div className="flex gap-2 flex-wrap">
              <Button 
                onClick={() => setIsSppSettingsModalOpen(true)}
                className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-4 shadow-sm font-bold flex items-center gap-1.5 border-0 transition-transform active:scale-95 cursor-pointer text-xs"
              >
                <Settings className="w-4 h-4" /> Set SPP Default ({formatRupiah(sppSetting.sppAmount)})
              </Button>
              <Button 
                onClick={() => {
                  setAutoSppMonth('06');
                  setAutoSppYear('2026');
                  setAutoSppDueDate('2026-06-10');
                  setIsMassSppModalOpen(true);
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl py-2 px-4 shadow-sm font-bold flex items-center gap-1.5 border-0 transition-transform active:scale-95 cursor-pointer text-xs"
              >
                <CalendarDays className="w-4 h-4" /> Terapkan SPP Masal
              </Button>
            </div>
            
            <div className="text-[11px] font-bold text-slate-500 bg-slate-100 rounded-xl px-4 py-2 border border-slate-200 flex items-center gap-1.5 leading-tight">
              <Info className="w-4 h-4 text-[#5A29D6] shrink-0" />
              <span>Klik nama santri untuk detail pembayaran lengkap, memproses iuran tunai, & menambah tunggakan.</span>
            </div>
          </div>

          {/* Filtering bar */}
          <Card className="border-0 shadow-soft bg-white rounded-3xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-white">
              <div className="flex flex-col md:flex-row gap-4 justify-between md:items-center">
                <h3 className="font-extrabold text-[#2E0B85] text-base flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-[#5A29D6]" /> Status & Rekap Pembayaran Santri
                </h3>
                
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-600 select-none cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={onlyArrears} 
                      onChange={(e) => setOnlyArrears(e.target.checked)}
                      className="rounded border-gray-300 text-[#5A29D6] focus:ring-[#5A29D6]"
                    />
                    Hanya Tampilkan Yang Menunggak
                  </label>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      placeholder="Cari santri..."
                      value={rekapSearch}
                      onChange={(e) => setRekapSearch(e.target.value)}
                      className="pl-9 rounded-xl border-gray-200 text-xs w-full sm:w-48"
                    />
                  </div>

                  <select
                    value={rekapClass}
                    onChange={(e) => setRekapClass(e.target.value)}
                    className="flex h-9 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs shadow-sm focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-600 cursor-pointer"
                  >
                    <option value="SEMUA">Semua Kelas</option>
                    {classesList.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* List */}
            <div className="overflow-x-auto">
              {filteredArrears.length > 0 ? (
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-muted/20 border-b border-gray-100">
                    <tr>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">NIS / Nama Santri</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Jumlah Belum Lunas</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-right">Total Tunggakan</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Status Pembayaran Iuran</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredArrears.map((item) => (
                      <tr 
                        key={item.studentId} 
                        onClick={() => {
                          setArrearsAmount(sppSetting.sppAmount.toString());
                          setArrearsMonth('06');
                          setArrearsYear('2026');
                          setArrearsDueDate('2026-06-10');
                          setActiveStudentId(item.studentId);
                        }}
                        className="hover:bg-purple-50/20 transition-colors bg-white cursor-pointer"
                      >
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#2E0B85] hover:underline">{item.studentName}</p>
                          <p className="text-slate-400 font-mono text-xs mt-0.5">{item.studentId}</p>
                        </td>
                        <td className="px-6 py-4 font-semibold text-slate-600">{item.className}</td>
                        <td className="px-6 py-4 text-center font-extrabold text-slate-700">
                          {item.unpaidCount > 0 ? (
                            <span className="inline-flex items-center px-2 py-1 rounded bg-rose-50 text-rose-700 text-xs border border-rose-100 font-black">
                              {item.unpaidCount} Belum Lunas
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-1 rounded bg-emerald-50 text-emerald-700 text-xs border border-emerald-100 font-bold">
                              Lunas / Bersih
                            </span>
                          )}
                        </td>
                        <td className={`px-6 py-4 text-right font-black ${item.totalArrears > 0 ? 'text-rose-600' : 'text-slate-500'}`}>
                          {formatRupiah(item.totalArrears)}
                        </td>
                        <td className="px-6 py-4 max-w-xs md:max-w-sm" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap gap-1">
                            {/* Unpaid first */}
                            {item.unpaidPayments.map((up) => (
                              <span key={up.id} className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                up.status === 'KONFIRMASI' 
                                  ? 'bg-amber-50 text-amber-800 border-amber-200 animate-pulse' 
                                  : 'bg-rose-50 text-rose-700 border-rose-100'
                              }`} title="Belum Lunas">
                                {up.title}
                              </span>
                            ))}
                            {/* Paid next */}
                            {item.paidPayments.slice(0, Math.max(0, 4 - item.unpaidPayments.length)).map((p) => (
                              <span key={p.id} className="text-[9px] font-bold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-100" title="Lunas">
                                {p.title} ✓
                              </span>
                            ))}
                            {/* Additional count */}
                            {item.paidPayments.length > Math.max(0, 4 - item.unpaidPayments.length) && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500">
                                +{item.paidPayments.length - Math.max(0, 4 - item.unpaidPayments.length)} lunas
                              </span>
                            )}
                            {item.allPayments.length === 0 && (
                              <span className="text-slate-400 text-xs italic font-medium">Belum ada tagihan</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              onClick={() => {
                                setArrearsAmount(sppSetting.sppAmount.toString());
                                setArrearsMonth('06');
                                setArrearsYear('2026');
                                setArrearsDueDate('2026-06-10');
                                setActiveStudentId(item.studentId);
                              }}
                              className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white p-2 rounded-xl flex items-center gap-1 text-[10px] font-bold py-1 px-2.5 h-8 border-0 cursor-pointer"
                              title="Tampilkan Detail Pembayaran & Tambah Tunggakan"
                            >
                              <Eye className="w-3.5 h-3.5" /> Detail Pembayaran
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-16 text-center text-slate-400 font-bold bg-white">
                  Tidak ditemukan santri yang memenuhi filter pengawasan.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* --- TAB 3: BUKU KAS TPQ --- */}
      {activeMainTab === 'BUKU_KAS' && (
        <div className="space-y-6">
          
          {/* Cash Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Kas Pemasukan</p>
                  <h3 className="text-xl font-black text-emerald-600 mt-2">{formatRupiah(cashStats.totalIn)}</h3>
                </div>
                <div className="bg-emerald-50 text-emerald-600 p-3 rounded-2xl">
                  <TrendingUp className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-emerald-500" />
            </Card>

            <Card className="border-0 shadow-soft bg-white rounded-2xl p-5 relative overflow-hidden">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Kas Pengeluaran</p>
                  <h3 className="text-xl font-black text-rose-600 mt-2">{formatRupiah(cashStats.totalOut)}</h3>
                </div>
                <div className="bg-rose-50 text-rose-500 p-3 rounded-2xl">
                  <TrendingDown className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-rose-500" />
            </Card>

            <Card className="border-0 shadow-soft bg-[#2E0B85] rounded-2xl p-5 relative overflow-hidden text-white">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs font-bold text-purple-200 uppercase tracking-wider">Saldo Kas Akhir</p>
                  <h3 className="text-xl font-black text-white mt-2">{formatRupiah(cashStats.balance)}</h3>
                </div>
                <div className="bg-white/10 text-white p-3 rounded-2xl">
                  <Coins className="w-6 h-6" />
                </div>
              </div>
              <div className="absolute bottom-0 inset-x-0 h-1.5 bg-purple-300" />
            </Card>
          </div>

          {/* Action Row */}
          <div className="flex justify-between items-center">
            <Button
              onClick={() => {
                setCashTxType('PEMASUKAN');
                setCashTxCategory('SPP');
                setCashTxDate(new Date().toISOString().split('T')[0]);
                setCashTxAmount('');
                setCashTxDesc('');
                setIsAddCashModalOpen(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl py-2 px-4 shadow-sm font-bold flex items-center gap-1.5 border-0 transition-transform active:scale-95 cursor-pointer text-xs"
            >
              <Plus className="w-4 h-4" /> Catat Transaksi Kas
            </Button>
            
            <p className="text-xs text-slate-400 font-bold italic">Pelunasan iuran tagihan santri otomatis dicatat ke Buku Kas.</p>
          </div>

          {/* Book Transactions Table */}
          <Card className="border-0 shadow-soft bg-white rounded-3xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 bg-white">
              <div className="flex flex-col sm:flex-row gap-4 justify-between sm:items-center">
                <h3 className="font-extrabold text-[#2E0B85] text-base flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#5A29D6]" /> Mutasi Kas TPQ
                </h3>
                
                <div className="flex gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      placeholder="Cari transaksi..."
                      value={cashSearch}
                      onChange={(e) => setCashSearch(e.target.value)}
                      className="pl-9 rounded-xl border-gray-200 text-xs w-full sm:w-56"
                    />
                  </div>

                  <select
                    value={cashFilterType}
                    onChange={(e) => setCashFilterType(e.target.value)}
                    className="flex h-9 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs shadow-sm focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-600 cursor-pointer"
                  >
                    <option value="SEMUA">Semua Kas</option>
                    <option value="PEMASUKAN">Pemasukan (+)</option>
                    <option value="PENGELUARAN">Pengeluaran (-)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              {filteredCashTx.length > 0 ? (
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-muted/20 border-b border-gray-100">
                    <tr>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Tanggal</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Kategori</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Keterangan</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85]">Tipe</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-right">Nominal</th>
                      <th className="px-6 py-4 font-bold text-[#2E0B85] text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredCashTx.map((tx) => (
                      <tr key={tx.id} className="hover:bg-muted/10 transition-colors bg-white">
                        <td className="px-6 py-4 font-semibold text-slate-500">
                          {tx.date.split('-').reverse().join('/')}
                        </td>
                        <td className="px-6 py-4 font-bold text-slate-700">
                          <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] uppercase">{tx.category}</span>
                        </td>
                        <td className="px-6 py-4 font-medium text-slate-800">
                          {tx.description}
                          <p className="text-[9px] text-slate-400 font-mono mt-0.5">ID: {tx.id}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            tx.type === 'PEMASUKAN' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {tx.type === 'PEMASUKAN' ? 'Pemasukan' : 'Pengeluaran'}
                          </span>
                        </td>
                        <td className={`px-6 py-4 text-right font-black ${
                          tx.type === 'PEMASUKAN' ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {tx.type === 'PEMASUKAN' ? '+' : '-'} {formatRupiah(tx.amount)}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <button
                            onClick={() => handleDeleteCashTx(tx)}
                            className="p-1 rounded-xl border border-gray-100 hover:border-rose-200 text-slate-400 hover:text-rose-500 transition-colors bg-white cursor-pointer h-7 w-7 flex items-center justify-center shadow-sm mx-auto"
                            title="Hapus Transaksi Kas"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-16 text-center text-slate-400 font-bold bg-white">
                  Belum ada catatan mutasi kas yang terdaftar.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ── MODAL: STUDENT DETAILS & INLINE ARREARS (NEW PRESTIGE UX FEATURE) ── */}
      {activeStudentDetail && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[990] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-4xl w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <div>
                <h3 className="font-extrabold text-[#2E0B85] text-lg flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-[#5A29D6]" /> Detail Keuangan Santri
                </h3>
                <p className="text-xs text-slate-400 font-semibold mt-0.5">
                  Siswa: <strong className="text-slate-700">{activeStudentDetail.studentName}</strong> ({activeStudentDetail.studentId}) &bull; Kelas: {activeStudentDetail.className}
                </p>
              </div>
              <button 
                onClick={() => {
                  setActiveStudentId(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: 2 Columns Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 pt-4">
              
              {/* Left Column (3/5 width): Bills Listing */}
              <div className="lg:col-span-3 space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-[#5A29D6]" /> Daftar Tagihan ({activeStudentDetail.allPayments.length})
                  </h4>
                  {activeStudentDetail.totalArrears > 0 && (
                    <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-1 rounded border border-rose-100">
                      Tunggakan: {formatRupiah(activeStudentDetail.totalArrears)}
                    </span>
                  )}
                </div>

                <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                  {activeStudentDetail.allPayments.length > 0 ? (
                    activeStudentDetail.allPayments.map((p) => (
                      <div key={p.id} className={`p-4 rounded-2xl border flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white transition-all ${
                        p.status === 'LUNAS' 
                          ? 'border-emerald-100 bg-emerald-50/10' 
                          : p.status === 'KONFIRMASI' 
                            ? 'border-amber-100 bg-amber-50/10 animate-pulse'
                            : 'border-slate-100 hover:border-slate-200'
                      }`}>
                        
                        {/* Bill Info */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase ${
                              p.type === 'SPP' ? 'bg-purple-100 text-purple-800' :
                              p.type === 'INFAQ' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              {p.type}
                            </span>
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[8px] font-bold ${
                              p.status === 'LUNAS' ? 'bg-emerald-100 text-emerald-800' :
                              p.status === 'KONFIRMASI' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                            }`}>
                              {p.status === 'LUNAS' ? 'Lunas' : p.status === 'KONFIRMASI' ? 'Review Transfer' : 'Belum Lunas'}
                            </span>
                          </div>
                          
                          <h5 className="font-extrabold text-slate-800 text-xs sm:text-sm">{p.title}</h5>
                          
                          <p className="text-[10px] text-slate-400 font-bold">
                            Nominal: <span className="text-[#5A29D6]">{formatRupiah(p.amount)}</span> &bull; Tempo: {p.dueDate.split('-').reverse().join('/')}
                          </p>
                          {p.notes && <p className="text-[9px] text-red-500 font-bold mt-0.5">{p.notes}</p>}
                        </div>

                        {/* Action buttons inside detail */}
                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          {p.status === 'KONFIRMASI' && (
                            <Button
                              onClick={() => {
                                setSelectedPayment(p);
                                setRejectReason('');
                                setIsProofModalOpen(true);
                              }}
                              className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-lg px-2.5 py-1 text-[10px] font-bold h-7 border-0 cursor-pointer"
                            >
                              Review
                            </Button>
                          )}

                          {p.status === 'BELUM_BAYAR' && (
                            <Button
                              onClick={() => {
                                setSelectedPayment(p);
                                setCashNotes('');
                                setIsCashModalOpen(true);
                              }}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-2.5 py-1 text-[10px] font-bold h-7 border-0 cursor-pointer flex items-center gap-1"
                            >
                              <Coins className="w-3.5 h-3.5" /> Cash
                            </Button>
                          )}

                          {p.status === 'LUNAS' && (
                            <Button
                              onClick={() => handleExportReceiptPDF(p)}
                              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-2 py-1 text-[10px] font-bold h-7 border-0 cursor-pointer flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" /> PDF
                            </Button>
                          )}

                          <button
                            onClick={() => handleDeleteBill(p)}
                            className="p-1 rounded-lg border border-slate-100 hover:border-rose-200 text-slate-400 hover:text-rose-500 bg-white cursor-pointer h-7 w-7 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed text-xs">
                      Belum ada catatan tagihan keuangan untuk santri ini.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column (2/5 width): Add Arrears Form */}
              <div className="lg:col-span-2">
                <Card className="border-0 bg-slate-50 border-slate-100 rounded-2xl p-5 space-y-4">
                  <h4 className="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-500 animate-pulse" /> Tambah Tunggakan SPP
                  </h4>
                  <p className="text-slate-500 text-[11px] leading-relaxed font-semibold">Terapkan bulan tunggakan iuran SPP secara khusus pada santri ini. Status tagihan akan otomatis berstatus Belum Bayar.</p>

                  <form onSubmit={handleAddArrearsFromDetail} className="space-y-3 pt-1">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="arrMonth" className="text-[10px] font-bold text-slate-600">Bulan</Label>
                        <select
                          id="arrMonth"
                          value={arrearsMonth}
                          onChange={(e) => setArrearsMonth(e.target.value)}
                          className="flex h-9 w-full rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-xs shadow-sm focus-visible:outline-none font-semibold text-slate-700 cursor-pointer"
                        >
                          {['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => (
                            <option key={m} value={m}>{getMonthNameIndo(m)}</option>
                          ))}
                        </select>
                      </div>
                      
                      <div className="space-y-1">
                        <Label htmlFor="arrYear" className="text-[10px] font-bold text-slate-600">Tahun</Label>
                        <select
                          id="arrYear"
                          value={arrearsYear}
                          onChange={(e) => setArrearsYear(e.target.value)}
                          className="flex h-9 w-full rounded-xl border border-gray-200 bg-white px-2.5 py-1 text-xs shadow-sm focus-visible:outline-none font-semibold text-slate-700 cursor-pointer"
                        >
                          {['2025','2026','2027','2028'].map(y => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="arrAmount" className="text-[10px] font-bold text-slate-600">Nominal SPP (Rp)</Label>
                      <Input
                        id="arrAmount"
                        type="number"
                        value={arrearsAmount}
                        onChange={(e) => setArrearsAmount(e.target.value)}
                        required
                        className="rounded-xl border-gray-200 text-xs font-bold bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="arrDueDate" className="text-[10px] font-bold text-slate-600">Jatuh Tempo</Label>
                      <Input
                        id="arrDueDate"
                        type="date"
                        value={arrearsDueDate}
                        onChange={(e) => setArrearsDueDate(e.target.value)}
                        required
                        className="rounded-xl border-gray-200 text-xs bg-white"
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={submittingArrears}
                      className="w-full bg-rose-600 hover:bg-rose-700 text-white rounded-xl py-2 font-bold border-0 cursor-pointer text-xs flex items-center justify-center gap-1.5 transition-transform active:scale-95"
                    >
                      <Plus className="w-4 h-4" /> Tambah Tunggakan SPP
                    </Button>
                  </form>
                </Card>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* ── MODAL: SINGLE BILLING (CUSTOM) ── */}
      {isSingleModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-md w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-lg flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#5A29D6]" /> Buat Tagihan Kustom
              </h3>
              <button 
                onClick={() => setIsSingleModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSingleBill} className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="singleStudent" className="text-xs font-bold text-slate-700">Pilih Santri</Label>
                <select
                  id="singleStudent"
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  required
                  className="flex h-10 w-full rounded-xl border border-gray-200 bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-700 cursor-pointer"
                >
                  <option value="">-- Pilih Santri --</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.className})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="singleType" className="text-xs font-bold text-slate-700">Jenis Pembayaran</Label>
                  <select
                    id="singleType"
                    value={billType}
                    onChange={(e) => setBillType(e.target.value as any)}
                    required
                    className="flex h-10 w-full rounded-xl border border-gray-200 bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-700 cursor-pointer"
                  >
                    <option value="SPP">SPP</option>
                    <option value="INFAQ">INFAQ</option>
                    <option value="LAINNYA">Lainnya</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="singleAmount" className="text-xs font-bold text-slate-700">Nominal (Rp)</Label>
                  <Input
                    id="singleAmount"
                    type="number"
                    placeholder="Contoh: 50000"
                    value={billAmount}
                    onChange={(e) => setBillAmount(e.target.value)}
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="singleTitle" className="text-xs font-bold text-slate-700">Deskripsi / Judul Tagihan</Label>
                <Input
                  id="singleTitle"
                  type="text"
                  placeholder="Contoh: SPP Bulan Juni 2026"
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="singleDueDate" className="text-xs font-bold text-slate-700">Batas Jatuh Tempo</Label>
                <Input
                  id="singleDueDate"
                  type="date"
                  value={billDueDate}
                  onChange={(e) => setBillDueDate(e.target.value)}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>

              <Button
                type="submit"
                disabled={submittingSingle}
                className="w-full bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-3 shadow-md font-bold mt-4 border-0 cursor-pointer transition-transform active:scale-98 disabled:opacity-50"
              >
                {submittingSingle ? 'Menyimpan...' : 'Terbitkan Tagihan'}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: PROOF REVIEW ── */}
      {isProofModalOpen && selectedPayment && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-lg w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-lg flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-500" /> Tinjau Bukti Transfer Wali
              </h3>
              <button 
                onClick={() => {
                  setIsProofModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="pt-4 space-y-4">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-gray-100 text-xs font-semibold">
                <div>
                  <p className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Santri</p>
                  <p className="text-slate-700 font-bold text-sm mt-0.5">{selectedPayment.studentName}</p>
                  <p className="text-slate-400 font-mono mt-0.5">{selectedPayment.studentId}</p>
                </div>
                <div>
                  <p className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Tagihan</p>
                  <p className="text-slate-700 font-bold text-sm mt-0.5">{selectedPayment.title}</p>
                  <p className="text-[#5A29D6] font-extrabold text-sm mt-0.5">{formatRupiah(selectedPayment.amount)}</p>
                </div>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-600 mb-1.5">Gambar Bukti Transfer:</p>
                {selectedPayment.proofUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-gray-200 bg-slate-100 max-h-80 flex items-center justify-center">
                    <img 
                      src={selectedPayment.proofUrl} 
                      alt="Bukti Transfer" 
                      className="max-h-80 w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="p-8 text-center text-rose-500 font-bold bg-rose-50 border border-dashed border-rose-200 rounded-2xl">
                    Gambar bukti transfer tidak ditemukan!
                  </div>
                )}
              </div>

              <div className="pt-4 flex flex-col gap-4 border-t border-gray-100">
                <div className="flex gap-2">
                  <Button
                    onClick={handleApproveProof}
                    disabled={submittingAction}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl py-3 font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-5 h-5" /> Setujui & Catat Masuk Kas
                  </Button>
                </div>

                <form onSubmit={handleRejectProof} className="space-y-3 p-4 bg-rose-50/50 rounded-2xl border border-rose-100">
                  <p className="text-xs font-bold text-rose-700 flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> Tolak Bukti Transfer
                  </p>
                  <div className="space-y-1.5">
                    <Input
                      placeholder="Masukkan alasan penolakan"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      required
                      className="rounded-xl border-gray-200 bg-white text-xs"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={submittingAction || !rejectReason.trim()}
                    variant="outline"
                    className="w-full text-rose-600 border-rose-200 hover:bg-rose-100/50 rounded-xl py-2 font-bold cursor-pointer border bg-white disabled:opacity-50 text-xs"
                  >
                    Tolak & Kembalikan Tagihan
                  </Button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: CASH PAYMENT RECORD ── */}
      {isCashModalOpen && selectedPayment && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-md w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-lg flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-600" /> Pencatatan Bayar Tunai (Cash)
              </h3>
              <button 
                onClick={() => {
                  setIsCashModalOpen(false);
                  setSelectedPayment(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProcessCashPayment} className="space-y-4 pt-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-gray-100 space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-400">Santri:</span>
                  <span className="text-slate-800 font-bold">{selectedPayment.studentName} ({selectedPayment.studentId})</span>
                </div>
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-400">Tagihan:</span>
                  <span className="text-slate-800 font-bold">{selectedPayment.title}</span>
                </div>
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-400">Nominal SPP:</span>
                  <span className="text-[#5A29D6] font-extrabold text-sm">{formatRupiah(selectedPayment.amount)}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cashNotes" className="text-xs font-bold text-slate-700">Catatan Pembayaran (Opsional)</Label>
                <Input
                  id="cashNotes"
                  placeholder="Contoh: Dibayar lunas tunai di kantor TPQ"
                  value={cashNotes}
                  onChange={(e) => setCashNotes(e.target.value)}
                  className="rounded-xl border-gray-200"
                />
              </div>

              <Button
                type="submit"
                disabled={submittingAction}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl py-3 shadow-md font-bold mt-2 border-0 cursor-pointer transition-transform active:scale-98 disabled:opacity-50"
              >
                {submittingAction ? 'Menyimpan...' : 'Tandai Lunas & Tambah ke Buku Kas'}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: SET DEFAULT SPP NOMINAL ── */}
      {isSppSettingsModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-base flex items-center gap-2">
                <Settings className="w-5 h-5 text-[#5A29D6]" /> Atur Nominal SPP Wajib
              </h3>
              <button 
                onClick={() => setIsSppSettingsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateSppAmount} className="space-y-4 pt-4">
              <p className="text-slate-500 text-xs leading-relaxed font-semibold">Nominal SPP wajib ini otomatis diterapkan ketika membuat tagihan masal bulanan atau tunggakan baru.</p>
              
              <div className="space-y-1.5">
                <Label htmlFor="sppAmountInput" className="text-xs font-bold text-slate-700">Nominal SPP Default (Rp)</Label>
                <Input
                  id="sppAmountInput"
                  type="number"
                  value={editSppAmount}
                  onChange={(e) => setEditSppAmount(e.target.value)}
                  required
                  className="rounded-xl border-gray-200 text-sm font-extrabold"
                />
              </div>
              
              <Button
                type="submit"
                disabled={updatingSettings || sppSetting.sppAmount === parseInt(editSppAmount)}
                className="w-full bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2.5 font-bold border-0 cursor-pointer text-xs"
              >
                {updatingSettings ? 'Menyimpan...' : 'Simpan Nominal SPP'}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: BULK SPP BULANAN MASAL ── */}
      {isMassSppModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-md w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-base flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-emerald-600" /> Terapkan SPP Bulanan Masal
              </h3>
              <button 
                onClick={() => setIsMassSppModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateMonthlySpp} className="space-y-4 pt-4">
              <p className="text-slate-500 text-xs leading-relaxed font-semibold">Tindakan ini akan membuat tagihan SPP bulanan senilai {formatRupiah(sppSetting.sppAmount)} kepada seluruh santri berstatus aktif.</p>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="genMonth" className="text-xs font-bold text-slate-700">Pilih Bulan</Label>
                  <select
                    id="genMonth"
                    value={autoSppMonth}
                    onChange={(e) => setAutoSppMonth(e.target.value)}
                    className="flex h-10 w-full rounded-xl border border-gray-200 bg-background px-3 py-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-700 cursor-pointer"
                  >
                    {['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => (
                      <option key={m} value={m}>{getMonthNameIndo(m)}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="genYear" className="text-xs font-bold text-slate-700">Tahun</Label>
                  <select
                    id="genYear"
                    value={autoSppYear}
                    onChange={(e) => setAutoSppYear(e.target.value)}
                    className="flex h-10 w-full rounded-xl border border-gray-200 bg-background px-3 py-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-700 cursor-pointer"
                  >
                    {['2025','2026','2027','2028'].map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="genDueDate" className="text-xs font-bold text-slate-700">Batas Jatuh Tempo Pembayaran</Label>
                <Input
                  id="genDueDate"
                  type="date"
                  value={autoSppDueDate}
                  onChange={(e) => setAutoSppDueDate(e.target.value)}
                  required
                  className="rounded-xl border-gray-200 text-xs"
                />
              </div>

              <Button
                type="submit"
                disabled={submittingAutoSpp}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl py-3 font-bold border-0 cursor-pointer text-xs"
              >
                {submittingAutoSpp ? 'Memproses Masal...' : 'Terapkan SPP Masal'}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: MANUAL CASH TRANSACTIONS (BUKU KAS) ── */}
      {isAddCashModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-md w-full border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="font-extrabold text-[#2E0B85] text-lg flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#5A29D6]" /> Catat Transaksi Mutasi Kas
              </h3>
              <button 
                onClick={() => setIsAddCashModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 border-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddCashTransaction} className="space-y-4 pt-4">
              
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-1.5 rounded-2xl border border-gray-100">
                <button
                  type="button"
                  onClick={() => { setCashTxType('PEMASUKAN'); setCashTxCategory('SPP'); }}
                  className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    cashTxType === 'PEMASUKAN' ? 'bg-emerald-600 text-white shadow' : 'text-slate-500'
                  }`}
                >
                  Pemasukan (+)
                </button>
                <button
                  type="button"
                  onClick={() => { setCashTxType('PENGELUARAN'); setCashTxCategory('OPERASIONAL'); }}
                  className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    cashTxType === 'PENGELUARAN' ? 'bg-rose-600 text-white shadow' : 'text-slate-500'
                  }`}
                >
                  Pengeluaran (-)
                </button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cashTxDate" className="text-xs font-bold text-slate-700">Tanggal Transaksi</Label>
                <Input
                  id="cashTxDate"
                  type="date"
                  value={cashTxDate}
                  onChange={(e) => setCashTxDate(e.target.value)}
                  required
                  className="rounded-xl border-gray-200 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cashTxCategory" className="text-xs font-bold text-slate-700">Kategori Kas</Label>
                  <select
                    id="cashTxCategory"
                    value={cashTxCategory}
                    onChange={(e) => setCashTxCategory(e.target.value)}
                    required
                    className="flex h-10 w-full rounded-xl border border-gray-200 bg-background px-3 py-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#5A29D6] font-semibold text-slate-700 cursor-pointer"
                  >
                    {cashTxType === 'PEMASUKAN' ? (
                      <>
                        <option value="SPP">SPP Bulanan</option>
                        <option value="INFAQ">Infaq Pembangunan</option>
                        <option value="KEGIATAN">Kegiatan TPQ</option>
                        <option value="LAINNYA">Lainnya</option>
                      </>
                    ) : (
                      <>
                        <option value="OPERASIONAL">Operasional TPQ</option>
                        <option value="GAJI">Ustadz/ah (Gaji)</option>
                        <option value="INVENTARIS">Inventaris/Fasilitas</option>
                        <option value="KONSUMSI">Konsumsi Acara</option>
                        <option value="LAINNYA">Lain-lain</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cashTxAmount" className="text-xs font-bold text-slate-700">Nominal Kas (Rp)</Label>
                  <Input
                    id="cashTxAmount"
                    type="number"
                    placeholder="Contoh: 100000"
                    value={cashTxAmount}
                    onChange={(e) => setCashTxAmount(e.target.value)}
                    required
                    className="rounded-xl border-gray-200 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cashTxDesc" className="text-xs font-bold text-slate-700">Keterangan Catatan</Label>
                <Input
                  id="cashTxDesc"
                  placeholder="Contoh: Membeli modul iqro baru 10 buah"
                  value={cashTxDesc}
                  onChange={(e) => setCashTxDesc(e.target.value)}
                  required
                  className="rounded-xl border-gray-200 text-xs"
                />
              </div>

              <Button
                type="submit"
                disabled={submittingCashTx}
                className={`w-full text-white rounded-xl py-3 shadow-md font-bold mt-2 border-0 cursor-pointer transition-transform active:scale-98 disabled:opacity-50 ${
                  cashTxType === 'PEMASUKAN' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {submittingCashTx ? 'Menyimpan...' : 'Simpan Transaksi Kas'}
              </Button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
