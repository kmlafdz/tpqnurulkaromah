import { useState, useEffect, useMemo, useRef } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { isMaterialForClass } from '@/lib/materiExporter';
import { doc, getDoc, collection, query, where, onSnapshot, getDocs } from 'firebase/firestore';
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Users,
  BookOpen,
  Award,
  CreditCard,
  MessageSquareText,
  BarChart3,
  Megaphone,
  Bell,
  X,
  ChevronRight,
} from '@/components/VadivamIcons';
import type { StudentNote } from '@/components/StudentNotesModal';
import type { AdminAnnouncement } from '@/components/AdminInfoPanel';

const MONTH_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface SystemNotificationItem {
  id: string;
  category: 'Absensi' | 'Pembayaran' | 'Materi' | 'Catatan' | 'Rapot' | 'Pesan';
  title: string;
  description: string;
  timestamp: string;
  targetPath?: string;
  scrollToNotes?: boolean;
  badgeColor: string;
}

export default function ParentDashboard() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const currentUsername = userData?.username || '';

  const [studentData, setStudentData] = useState<any>(null);
  const [classData, setClassData] = useState<any>(null);
  const [teacherName, setTeacherName] = useState('');
  const [teacherGender, setTeacherGender] = useState<'L' | 'P' | ''>('');
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [teacherNotes, setTeacherNotes] = useState<StudentNote[]>([]);
  const [adminInfos, setAdminInfos] = useState<AdminAnnouncement[]>([]);
  const [paymentsList, setPaymentsList] = useState<any[]>([]);
  const [materialsList, setMaterialsList] = useState<any[]>([]);
  const [rapotsList, setRapotsList] = useState<any[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  const [showNotifModal, setShowNotifModal] = useState(false);
  const [lastSeenNotifAt, setLastSeenNotifAt] = useState<string>(() =>
    currentUsername ? localStorage.getItem(`tpq_notif_last_seen_${currentUsername}`) || '' : ''
  );
  const [loading, setLoading] = useState(true);

  const notesSectionRef = useRef<HTMLDivElement | null>(null);

  const now = new Date();
  const calYear = now.getFullYear();
  const calMonth = now.getMonth();

  useEffect(() => {
    if (currentUsername) {
      setLastSeenNotifAt(localStorage.getItem(`tpq_notif_last_seen_${currentUsername}`) || '');
    }
  }, [currentUsername]);

  /* ── fetch student, class, teacher ─────────────── */
  useEffect(() => {
    if (!currentUsername) return;
    let active = true;
    (async () => {
      try {
        const sSnap = await getDoc(doc(db, 'students', currentUsername));
        if (!active) return;
        if (sSnap.exists()) {
          const sData = sSnap.data();
          setStudentData(sData);
          if (sData.className) {
            const cSnap = await getDoc(doc(db, 'classes', sData.className));
            if (cSnap.exists() && active) setClassData(cSnap.data());
            const tQ = query(collection(db, 'teachers'), where('className', '==', sData.className));
            const tSnap = await getDocs(tQ);
            if (!tSnap.empty && active) {
              const tData = tSnap.docs[0].data();
              setTeacherName(tData.name || '');
              setTeacherGender(tData.gender === 'L' || tData.gender === 'P' ? tData.gender : '');
            } else if (active) {
              setTeacherName('');
              setTeacherGender('');
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [currentUsername]);

  /* ── realtime listeners for attendance, notes, payments, materials, raports, chat ── */
  useEffect(() => {
    if (!currentUsername) return;

    const unsubAtt = onSnapshot(
      query(collection(db, 'attendance'), where('studentId', '==', currentUsername)),
      (snap) => {
        const arr: any[] = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        arr.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setAttendanceList(arr);
      }
    );

    const unsubNotes = onSnapshot(
      query(collection(db, 'student_notes'), where('studentId', '==', currentUsername)),
      (snap) => {
        const list: StudentNote[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<StudentNote, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setTeacherNotes(list);
      }
    );

    const unsubPay = onSnapshot(
      query(collection(db, 'payments'), where('studentId', '==', currentUsername)),
      (snap) => {
        const arr: any[] = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        arr.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
        setPaymentsList(arr);
      }
    );

    const unsubMat = onSnapshot(collection(db, 'materials'), (snap) => {
      const arr: any[] = [];
      snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
      arr.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setMaterialsList(arr);
    });

    const unsubRap = onSnapshot(
      query(collection(db, 'raports'), where('studentId', '==', currentUsername)),
      (snap) => {
        const arr: any[] = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        arr.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setRapotsList(arr);
      }
    );

    const unsubInfo = onSnapshot(collection(db, 'admin_announcements'), (snap) => {
      const list: AdminAnnouncement[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<AdminAnnouncement, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setAdminInfos(list);
    });

    const unsubChat = onSnapshot(collection(db, 'group_messages'), (snap) => {
      const lastRead = localStorage.getItem(`tpq_group_last_read_${currentUsername}`) || '';
      let count = 0;
      snap.forEach((d) => {
        const data = d.data();
        if (data.senderId !== currentUsername && (!lastRead || (data.createdAt || '') > lastRead)) {
          count++;
        }
      });
      setUnreadChatCount(count);
    });

    return () => {
      unsubAtt();
      unsubNotes();
      unsubPay();
      unsubMat();
      unsubRap();
      unsubInfo();
      unsubChat();
    };
  }, [currentUsername]);

  const today = toDateStr(now);

  const monthlyAtt = useMemo(
    () =>
      attendanceList.filter((r) => {
        const [y, m] = (r.date || '').split('-');
        return parseInt(y) === calYear && parseInt(m) === calMonth + 1;
      }),
    [attendanceList, calYear, calMonth]
  );

  const allH = attendanceList.filter((r) => r.status === 'H').length;
  const allTotal = attendanceList.length;
  const allPct = allTotal > 0 ? Math.round((allH / allTotal) * 100) : 0;

  const mH = monthlyAtt.filter((r) => r.status === 'H').length;
  const mI = monthlyAtt.filter((r) => r.status === 'I').length;
  const mS = monthlyAtt.filter((r) => r.status === 'S').length;
  const mA = monthlyAtt.filter((r) => r.status === 'A').length;
  const mTotal = mH + mI + mS + mA;
  const mPct = mTotal > 0 ? Math.round((mH / mTotal) * 100) : 0;

  const todayRecord = attendanceList.find((r) => r.date === today);

  // Build aggregated account notifications
  const systemNotifications = useMemo<SystemNotificationItem[]>(() => {
    const items: SystemNotificationItem[] = [];
    const studentClass = (studentData?.className || '').toUpperCase();

    // 1. Unread Group Chat
    if (unreadChatCount > 0) {
      items.push({
        id: `chat_unread_${unreadChatCount}`,
        category: 'Pesan',
        title: `${unreadChatCount} Pesan Grup Belum Dibaca`,
        description: 'Ada pesan baru di Grup Komunikasi TPQ Nurul Karomah.',
        timestamp: new Date().toISOString(),
        targetPath: '/orang-tua/pesan',
        badgeColor: 'bg-emerald-100 text-emerald-700',
      });
    }

    // 2. Payments (unpaid bills or recent updates)
    paymentsList.slice(0, 3).forEach((p) => {
      const statusLabel =
        p.status === 'BELUM_BAYAR'
          ? 'Tagihan Belum Dibayar'
          : p.status === 'KONFIRMASI'
            ? 'Menunggu Konfirmasi'
            : 'Pembayaran Lunas';
      items.push({
        id: `pay_${p.id}_${p.status}`,
        category: 'Pembayaran',
        title: `${statusLabel}: ${p.title || p.type}`,
        description: `Nominal Rp ${Number(p.amount || 0).toLocaleString('id-ID')}${p.dueDate ? ` • Jatuh tempo ${p.dueDate}` : ''}`,
        timestamp: p.updatedAt || p.createdAt || '',
        targetPath: '/orang-tua/pembayaran',
        badgeColor:
          p.status === 'BELUM_BAYAR'
            ? 'bg-rose-100 text-rose-700'
            : 'bg-blue-100 text-blue-700',
      });
    });

    // 3. Recent Attendance (last 2)
    attendanceList.slice(0, 2).forEach((att) => {
      const stText =
        att.status === 'H'
          ? 'Hadir'
          : att.status === 'I'
            ? 'Izin'
            : att.status === 'S'
              ? 'Sakit'
              : 'Alfa';
      items.push({
        id: `att_${att.date}_${att.status}`,
        category: 'Absensi',
        title: `Absensi ${att.date}: ${stText}`,
        description: `Ananda tercatat ${stText}${att.time ? ` pukul ${att.time} WIB` : ''}.`,
        timestamp: `${att.date}T${att.time || '16:00'}:00`,
        targetPath: '/orang-tua/kehadiran',
        badgeColor: 'bg-green-100 text-green-700',
      });
    });

    // 4. New Materials for student's class
    materialsList
      .filter((m) => isMaterialForClass(m, studentClass))
      .slice(0, 3)
      .forEach((m) => {
        items.push({
          id: `mat_${m.id}`,
          category: 'Materi',
          title: `Materi Baru: ${m.title}`,
          description: `Kategori ${m.categoryName} • Oleh ${m.teacherName || 'Guru'}`,
          timestamp: m.createdAt || '',
          targetPath: '/orang-tua/materi',
          badgeColor: 'bg-emerald-100 text-emerald-700',
        });
      });

    // 5. Teacher Notes
    teacherNotes.slice(0, 2).forEach((n) => {
      items.push({
        id: `note_${n.id}`,
        category: 'Catatan',
        title: `Catatan Guru: ${n.title}`,
        description: n.note,
        timestamp: n.createdAt || '',
        scrollToNotes: true,
        badgeColor: 'bg-amber-100 text-amber-800',
      });
    });

    // 6. Rapot
    rapotsList.slice(0, 2).forEach((r) => {
      items.push({
        id: `rapot_${r.id}`,
        category: 'Rapot',
        title: `Rapot ${r.periodTitle || `Semester ${r.semester}`} Tersedia`,
        description: `Tahun Ajaran ${r.academicYear} — Ketuk untuk melihat nilai.`,
        timestamp: r.updatedAt || '',
        targetPath: '/orang-tua/rapot',
        badgeColor: 'bg-violet-100 text-[#5A29D6]',
      });
    });

    items.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    return items.slice(0, 15);
  }, [
    unreadChatCount,
    paymentsList,
    attendanceList,
    materialsList,
    teacherNotes,
    rapotsList,
    studentData?.className,
  ]);

  const unreadNotifCount = useMemo(() => {
    if (!lastSeenNotifAt) return systemNotifications.length;
    return systemNotifications.filter((n) => !n.timestamp || n.timestamp > lastSeenNotifAt).length;
  }, [systemNotifications, lastSeenNotifAt]);

  const handleOpenNotifications = () => {
    setShowNotifModal(true);
    const nowIso = new Date().toISOString();
    setLastSeenNotifAt(nowIso);
    if (currentUsername) {
      localStorage.setItem(`tpq_notif_last_seen_${currentUsername}`, nowIso);
    }
  };

  const handleNotificationClick = (item: SystemNotificationItem) => {
    setShowNotifModal(false);
    if (item.targetPath) {
      navigate(item.targetPath);
    } else if (item.scrollToNotes) {
      notesSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const getInitial = (name: string) => name?.charAt(0)?.toUpperCase() || '?';
  const pctColor = (pct: number) =>
    pct >= 90 ? 'text-green-600' : pct >= 75 ? 'text-orange-500' : 'text-red-500';
  const pctLabel = (pct: number) =>
    pct >= 90 ? 'Sangat Baik' : pct >= 75 ? 'Cukup Baik' : 'Perlu Ditingkatkan';

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-purple-200 border-t-[#7C3AED] animate-spin" />
          <p className="text-sm text-gray-500 font-medium">Memuat beranda...</p>
        </div>
      </div>
    );
  }

  const hour = now.getHours();
  const greeting =
    hour < 11 ? 'Selamat Pagi' : hour < 15 ? 'Selamat Siang' : hour < 18 ? 'Selamat Sore' : 'Selamat Malam';

  const quickMenus = [
    {
      title: 'Rapot',
      path: '/orang-tua/rapot',
      icon: Award,
      iconBg: 'bg-violet-100 text-[#5A29D6]',
      badge: 0,
    },
    {
      title: 'Materi',
      path: '/orang-tua/materi',
      icon: BookOpen,
      iconBg: 'bg-emerald-100 text-emerald-700',
      badge: 0,
    },
    {
      title: 'Statistik',
      path: '/orang-tua/statistik',
      icon: BarChart3,
      iconBg: 'bg-amber-100 text-amber-700',
      badge: 0,
    },
    {
      title: 'Pembayaran',
      path: '/orang-tua/pembayaran',
      icon: CreditCard,
      iconBg: 'bg-blue-100 text-blue-700',
      badge: 0,
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50 overflow-x-hidden">
      {/* ── Top Header ─────────────────────── */}
      <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-16">
        <div className="flex items-center justify-between mb-2">
          <p className="text-purple-200 text-xs font-semibold">{greeting} 👋</p>

          {/* Small Notification Icon Top-Right */}
          <button
            type="button"
            onClick={handleOpenNotifications}
            aria-label="Notifikasi Sistem"
            className="relative w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg md:text-2xl font-black text-white leading-tight break-words">
              Wali dari<br />
              <span className="block truncate">{studentData?.name || 'Santri'}</span>
            </h1>
            <p className="text-purple-300 text-xs mt-1 font-medium">
              {new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
          <div
            className={`flex-shrink-0 rounded-2xl px-3 py-2 text-center min-w-[72px] ${
              todayRecord?.status === 'H'
                ? 'bg-green-500/25 border border-green-400/40'
                : todayRecord?.status === 'I'
                  ? 'bg-blue-500/25 border border-blue-400/40'
                  : todayRecord?.status === 'S'
                    ? 'bg-orange-500/25 border border-orange-400/40'
                    : todayRecord?.status === 'A'
                      ? 'bg-red-500/25 border border-red-400/40'
                      : 'bg-white/10 border border-white/20'
            }`}
          >
            <p className="text-[9px] text-white/60 font-bold uppercase tracking-wide">Hari Ini</p>
            <p
              className={`text-xs font-black mt-0.5 ${
                todayRecord?.status === 'H'
                  ? 'text-green-300'
                  : todayRecord?.status === 'I'
                    ? 'text-blue-300'
                    : todayRecord?.status === 'S'
                      ? 'text-orange-300'
                      : todayRecord?.status === 'A'
                        ? 'text-red-300'
                        : 'text-white/50'
              }`}
            >
              {todayRecord?.status === 'H'
                ? '✓ Hadir'
                : todayRecord?.status === 'I'
                  ? '◌ Izin'
                  : todayRecord?.status === 'S'
                    ? '+ Sakit'
                    : todayRecord?.status === 'A'
                      ? '✗ Alfa'
                      : '– Belum'}
            </p>
          </div>
        </div>
      </div>

      {/* ── Main Content ──── */}
      <div className="px-4 md:px-8 -mt-10 space-y-5 pb-8">
        {/* ── Student Profile Card ───────── */}
        <div className="bg-white rounded-3xl shadow-xl shadow-purple-900/10 p-4 border border-gray-100 overflow-hidden">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl overflow-hidden flex-shrink-0 ring-4 ring-purple-100 bg-purple-50 flex items-center justify-center">
              {studentData?.photoUrl ? (
                <img src={studentData.photoUrl} alt={studentData.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xl font-black text-purple-400">{getInitial(studentData?.name || '')}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-black text-gray-900 text-sm leading-snug line-clamp-2">{studentData?.name}</h2>
              <p className="text-[10px] text-gray-400 font-mono mt-0.5">NIS: {currentUsername}</p>
            </div>
            <div className="flex-shrink-0 text-right">
              <div className={`text-xl font-black ${pctColor(allPct)}`}>{allPct}%</div>
              <div className="text-[10px] text-gray-400 font-semibold">Kehadiran</div>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
            <span className="bg-purple-100 text-purple-700 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">
              {studentData?.className || 'Kelas -'}
            </span>
            {classData?.session && (
              <span className="bg-gray-100 text-gray-600 text-[10px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap">
                {classData.session}
              </span>
            )}
          </div>

          {(teacherName || studentData?.parentName) && (
            <div className="mt-2.5 pt-2.5 border-t border-gray-100 grid grid-cols-1 gap-1.5">
              {teacherName && (
                <div className="flex items-center gap-1.5 text-[11px] text-gray-500 min-w-0">
                  <Users className="w-3 h-3 text-purple-400 flex-shrink-0" />
                  <span className="font-semibold truncate">
                    {teacherGender === 'L' ? 'Ustadz' : teacherGender === 'P' ? 'Ustadzah' : 'Ustadz/ah'}: {teacherName}
                  </span>
                </div>
              )}
              {studentData?.parentName && (
                <div className="flex items-center gap-1.5 text-[11px] text-gray-500 min-w-0">
                  <BookOpen className="w-3 h-3 text-purple-400 flex-shrink-0" />
                  <span className="font-semibold truncate">Wali: {studentData.parentName}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Horizontal 4-Button Menu (Icon + Name Only) ── */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {quickMenus.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => navigate(item.path)}
              className="bg-white rounded-2xl py-3 px-1.5 border border-gray-100 shadow-sm hover:border-[#5A29D6]/40 hover:shadow-md transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95"
            >
              <div className={`relative w-11 h-11 rounded-2xl flex items-center justify-center ${item.iconBg}`}>
                <item.icon className="w-5 h-5" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-extrabold text-gray-800 truncate max-w-full">
                {item.title}
              </span>
            </button>
          ))}
        </div>

        {/* ── Ringkasan Kehadiran Bulan Ini ──────── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-black text-gray-700">Ringkasan Kehadiran</h3>
            <button
              type="button"
              onClick={() => navigate('/orang-tua/kehadiran')}
              className="text-[11px] font-bold text-[#5A29D6] hover:underline cursor-pointer"
            >
              Lihat Detail &rarr;
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2 md:gap-3">
            {[
              { label: 'Hadir', count: mH, icon: CheckCircle2, color: 'bg-green-50 border-green-100', iconC: 'text-green-500', textC: 'text-green-700' },
              { label: 'Izin', count: mI, icon: Clock, color: 'bg-blue-50 border-blue-100', iconC: 'text-blue-500', textC: 'text-blue-700' },
              { label: 'Sakit', count: mS, icon: AlertTriangle, color: 'bg-orange-50 border-orange-100', iconC: 'text-orange-500', textC: 'text-orange-700' },
              { label: 'Alfa', count: mA, icon: XCircle, color: 'bg-red-50 border-red-100', iconC: 'text-red-500', textC: 'text-red-700' },
            ].map((card) => (
              <div
                key={card.label}
                className={`${card.color} border rounded-2xl p-2.5 md:p-3 flex flex-col items-center gap-1`}
              >
                <card.icon className={`w-4 h-4 md:w-5 md:h-5 ${card.iconC}`} />
                <span className={`text-lg md:text-xl font-black ${card.textC}`}>{card.count}</span>
                <span className="text-[10px] text-gray-500 font-semibold">{card.label}</span>
              </div>
            ))}
          </div>
          {mTotal > 0 && (
            <div className="mt-3 bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-gray-600">
                  Persentase Kehadiran ({MONTH_ID[calMonth]} {calYear})
                </span>
                <span className={`text-sm font-black ${pctColor(mPct)}`}>{mPct}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    mPct >= 90 ? 'bg-green-500' : mPct >= 75 ? 'bg-orange-400' : 'bg-red-500'
                  }`}
                  style={{ width: `${mPct}%` }}
                />
              </div>
              <p className={`text-[11px] font-semibold mt-1.5 ${pctColor(mPct)}`}>{pctLabel(mPct)}</p>
            </div>
          )}
        </div>

        {/* ── Informasi dari Admin TPQ (di atas Catatan Guru) ──────────── */}
        {adminInfos.length > 0 && (
          <div className="bg-white rounded-3xl p-4 md:p-5 border border-violet-100 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-violet-100 text-[#5A29D6] flex items-center justify-center">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-gray-800">Informasi dari Admin TPQ</h3>
                  <p className="text-[11px] text-gray-400">Pengumuman &amp; info resmi lembaga</p>
                </div>
              </div>
              <span className="text-[11px] font-bold bg-violet-50 text-[#5A29D6] px-2.5 py-0.5 rounded-full">
                {adminInfos.length} Info
              </span>
            </div>

            <div className="space-y-2.5">
              {adminInfos.slice(0, 4).map((info) => (
                <div
                  key={info.id}
                  className={`p-3.5 rounded-2xl border ${
                    info.priority === 'penting'
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-violet-50/50 border-violet-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                        info.priority === 'penting'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-violet-100 text-[#5A29D6]'
                      }`}
                    >
                      {info.priority === 'penting' ? 'Penting' : 'Informasi'}
                    </span>
                    <span className="text-[10px] text-gray-400">
                      {new Date(info.createdAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-gray-900">{info.title}</p>
                  <p className="text-xs text-gray-600 mt-1 whitespace-pre-wrap leading-relaxed">
                    {info.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Catatan dari Guru ──────────── */}
        <div
          ref={notesSectionRef}
          className="bg-white rounded-3xl p-4 md:p-5 border border-gray-100 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <MessageSquareText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-gray-800">Catatan dari Guru</h3>
                <p className="text-[11px] text-gray-400">Perkembangan &amp; pesan Ustadz/Ustadzah</p>
              </div>
            </div>
            {teacherNotes.length > 0 && (
              <span className="text-[11px] font-bold bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full">
                {teacherNotes.length} Catatan
              </span>
            )}
          </div>

          {teacherNotes.length === 0 ? (
            <div className="py-6 text-center text-xs text-gray-400 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
              Belum ada catatan terbaru dari guru untuk ananda.
            </div>
          ) : (
            <div className="space-y-2.5">
              {teacherNotes.slice(0, 5).map((note) => (
                <div
                  key={note.id}
                  className="p-3.5 rounded-2xl bg-amber-50/40 border border-amber-100 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {note.category}
                    </span>
                    <span className="text-[10px] text-gray-400 font-medium">
                      {new Date(note.createdAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-gray-900">{note.title}</p>
                  <p className="text-xs text-gray-700 leading-relaxed whitespace-pre-line">
                    {note.note}
                  </p>
                  <p className="text-[10px] font-semibold text-gray-500">
                    — {note.teacherName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Class Info Card ──────────── */}
        <div className="bg-gradient-to-br from-[#3B0D8C] to-[#5A29D6] rounded-3xl p-4 md:p-5 shadow-lg shadow-purple-900/20">
          <h3 className="text-xs font-bold text-purple-200 uppercase tracking-widest mb-3">
            Informasi Kelas
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Kelas', value: studentData?.className || '-' },
              { label: 'Sesi', value: classData?.session || '-' },
              { label: 'Pengajar', value: teacherName || '-' },
              { label: 'Jadwal', value: classData?.schedule || '-' },
            ].map((item) => (
              <div key={item.label} className="bg-white/10 rounded-2xl p-3">
                <p className="text-[10px] text-purple-300 font-bold uppercase">{item.label}</p>
                <p className="text-sm font-black text-white mt-0.5 leading-tight">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── System Notifications Modal ── */}
      {showNotifModal && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNotifModal(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl max-h-[70vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#3B0D8C] to-[#5A29D6] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5 text-emerald-300" />
                <div>
                  <h3 className="font-extrabold text-sm">Notifikasi Akun Santri</h3>
                  <p className="text-[10px] text-purple-200">
                    Ketuk notifikasi untuk langsung menuju halaman terkait
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNotifModal(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
              {systemNotifications.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Bell className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-600">Belum ada notifikasi baru</p>
                  <p className="text-[11px] text-slate-400">
                    Info absensi, pembayaran, materi, rapot, dan catatan guru akan muncul di sini.
                  </p>
                </div>
              ) : (
                systemNotifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className="w-full p-3.5 rounded-2xl hover:bg-violet-50/70 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${item.badgeColor}`}
                        >
                          {item.category}
                        </span>
                        {item.timestamp && (
                          <span className="text-[10px] text-slate-400">
                            {new Date(item.timestamp).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                            })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{item.description}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
