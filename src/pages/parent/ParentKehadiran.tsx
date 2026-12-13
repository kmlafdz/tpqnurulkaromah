import { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  TrendingUp,
  XCircle,
} from '@/components/VadivamIcons';

const MONTH_ID = ['Januari','Februari','Maret','April','Mei','Juni',
                  'Juli','Agustus','September','Oktober','November','Desember'];
const DAY_ID   = ['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
const DAY_LONG = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const SimpleBarChart = ({ data }: { data: { label: string; value: number }[] }) => {
  const max = Math.max(...data.map(d => d.value), 1);
  const colors = ['#7C3AED','#9333EA','#A855F7','#C084FC'];
  return (
    <div className="flex items-end justify-around gap-2 h-32 px-2">
      {data.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-1.5 flex-1">
          <span className="text-[10px] font-bold text-gray-500">{d.value}%</span>
          <div className="w-full rounded-t-xl transition-all duration-700 relative overflow-hidden"
               style={{ height: `${(d.value / max) * 88}px`, minHeight: 4, background: colors[i % colors.length] }}>
            <div className="absolute inset-0 opacity-30 bg-gradient-to-t from-transparent to-white" />
          </div>
          <span className="text-[10px] font-semibold text-gray-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
};

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { label: string; cls: string }> = {
    H: { label: 'Hadir', cls: 'bg-green-100 text-green-700 border border-green-200' },
    I: { label: 'Izin',  cls: 'bg-blue-100 text-blue-700 border border-blue-200'  },
    S: { label: 'Sakit', cls: 'bg-orange-100 text-orange-700 border border-orange-200' },
    A: { label: 'Alfa',  cls: 'bg-red-100 text-red-700 border border-red-200'     },
  };
  const s = map[status] || { label: status, cls: 'bg-gray-100 text-gray-600' };
  return <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${s.cls}`}>{s.label}</span>;
};

const ITEMS_PER_PAGE = 20;

export default function ParentKehadiran() {
  const { userData } = useAuthStore();
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const now = new Date();
  const [filterYear,  setFilterYear]  = useState(now.getFullYear());
  const [filterMonth, setFilterMonth] = useState(now.getMonth()); // 0-indexed
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!userData?.username) return;
    const q = query(collection(db, 'attendance'), where('studentId', '==', userData.username));
    const unsub = onSnapshot(q, snap => {
      const arr: any[] = [];
      snap.forEach(d => arr.push(d.data()));
      arr.sort((a, b) => b.date.localeCompare(a.date));
      setAttendanceList(arr);
      setLoading(false);
    });
    return () => unsub();
  }, [userData]);

  const filtered = useMemo(() => {
    return attendanceList.filter(r => {
      const [y, m] = r.date.split('-');
      const matchMonth = parseInt(y) === filterYear && parseInt(m) === filterMonth + 1;
      const matchStatus = filterStatus === 'ALL' || r.status === filterStatus;
      return matchMonth && matchStatus;
    });
  }, [attendanceList, filterYear, filterMonth, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const H = filtered.filter(r => r.status === 'H').length;
  const I = filtered.filter(r => r.status === 'I').length;
  const S = filtered.filter(r => r.status === 'S').length;
  const A = filtered.filter(r => r.status === 'A').length;
  const total = filtered.length;
  const pct = total > 0 ? Math.round((H / total) * 100) : 0;

  const today = toDateStr(now);
  const todayRecord = attendanceList.find(r => r.date === today);

  const calStatus: Record<string, { bg: string; text: string; label: string }> = {
    H: { bg: 'bg-green-500',  text: 'text-white', label: 'H' },
    I: { bg: 'bg-blue-500',   text: 'text-white', label: 'I' },
    S: { bg: 'bg-orange-500', text: 'text-white', label: 'S' },
    A: { bg: 'bg-red-500',    text: 'text-white', label: 'A' },
  };

  const calendarDays = useMemo(() => {
    const firstDay = new Date(filterYear, filterMonth, 1).getDay();
    const daysInMonth = new Date(filterYear, filterMonth + 1, 0).getDate();
    const daysInPrev  = new Date(filterYear, filterMonth, 0).getDate();

    const attMap: Record<string, string> = {};
    attendanceList.forEach(r => { attMap[r.date] = r.status; });

    const cells: { day: number; date: string; status?: string; currentMonth: boolean }[] = [];
    for (let i = firstDay - 1; i >= 0; i--) {
      cells.push({ day: daysInPrev - i, date: '', currentMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${filterYear}-${String(filterMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date: dateStr, status: attMap[dateStr], currentMonth: true });
    }
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      cells.push({ day: d, date: '', currentMonth: false });
    }
    return cells;
  }, [filterYear, filterMonth, attendanceList]);

  const weeklyChartData = useMemo(() => {
    const weeks: { label: string; value: number }[] = [];
    for (let w = 3; w >= 0; w--) {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - now.getDay() - w * 7 + 1);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 5);
      const records = attendanceList.filter(r => r.date >= toDateStr(weekStart) && r.date <= toDateStr(weekEnd));
      const h = records.filter(r => r.status === 'H').length;
      const tot = records.length;
      weeks.push({ label: `Minggu ${4 - w}`, value: tot > 0 ? Math.round((h / tot) * 100) : 0 });
    }
    return weeks;
  }, [attendanceList]);

  const prevMonth = () => {
    setPage(1);
    if (filterMonth === 0) { setFilterYear(y => y - 1); setFilterMonth(11); }
    else setFilterMonth(m => m - 1);
  };
  const nextMonth = () => {
    setPage(1);
    if (filterMonth === 11) { setFilterYear(y => y + 1); setFilterMonth(0); }
    else setFilterMonth(m => m + 1);
  };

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
      <div className="bg-gradient-to-br from-[#3B0D8C] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14">
        <h1 className="text-xl font-black text-white">Riwayat Kehadiran</h1>
        <p className="text-purple-300 text-xs mt-1">Data kehadiran {MONTH_ID[filterMonth]} {filterYear}</p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-8 space-y-4">
        {/* Month navigator */}
        <div className="bg-white rounded-3xl shadow-lg shadow-purple-900/10 p-4 border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <button onClick={prevMonth} className="w-9 h-9 rounded-full bg-gray-100 hover:bg-purple-100 hover:text-purple-700 flex items-center justify-center transition-colors">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-center">
              <p className="text-base font-black text-gray-800">{MONTH_ID[filterMonth]} {filterYear}</p>
              <p className="text-[11px] text-gray-400">{total} sesi tercatat</p>
            </div>
            <button onClick={nextMonth} className="w-9 h-9 rounded-full bg-gray-100 hover:bg-purple-100 hover:text-purple-700 flex items-center justify-center transition-colors">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Mini stat row */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Hadir', count: H, color: 'text-green-600', bg: 'bg-green-50' },
              { label: 'Izin',  count: I, color: 'text-blue-600',  bg: 'bg-blue-50' },
              { label: 'Sakit', count: S, color: 'text-orange-600', bg: 'bg-orange-50' },
              { label: 'Alfa',  count: A, color: 'text-red-600',   bg: 'bg-red-50' },
            ].map(c => (
              <div key={c.label} className={`${c.bg} rounded-2xl p-2 text-center`}>
                <p className={`text-lg font-black ${c.color}`}>{c.count}</p>
                <p className="text-[10px] text-gray-500 font-semibold">{c.label}</p>
              </div>
            ))}
          </div>

          {/* Progress bar */}
          {total > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500 mb-1">
                <span>Tingkat Kehadiran</span>
                <span className={pct >= 90 ? 'text-green-600' : pct >= 75 ? 'text-orange-500' : 'text-red-500'}>{pct}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all duration-700 ${pct >= 90 ? 'bg-green-500' : pct >= 75 ? 'bg-orange-400' : 'bg-red-500'}`}
                     style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Today's Attendance Status */}
        <div className={`rounded-3xl p-4 md:p-5 border ${
          todayRecord?.status === 'H' ? 'bg-gradient-to-br from-green-50 to-emerald-50 border-green-200' :
          todayRecord?.status === 'I' ? 'bg-gradient-to-br from-blue-50 to-sky-50 border-blue-200' :
          todayRecord?.status === 'S' ? 'bg-gradient-to-br from-orange-50 to-amber-50 border-orange-200' :
          todayRecord?.status === 'A' ? 'bg-gradient-to-br from-red-50 to-rose-50 border-red-200' :
          'bg-white border-gray-200'
        }`}>
          <div className="flex items-center gap-4">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              todayRecord?.status === 'H' ? 'bg-green-500' :
              todayRecord?.status === 'I' ? 'bg-blue-500' :
              todayRecord?.status === 'S' ? 'bg-orange-500' :
              todayRecord?.status === 'A' ? 'bg-red-500' : 'bg-gray-200'
            }`}>
              {todayRecord?.status === 'H' && <CheckCircle2 className="w-7 h-7 text-white" />}
              {todayRecord?.status === 'I' && <Clock className="w-7 h-7 text-white" />}
              {todayRecord?.status === 'S' && <AlertTriangle className="w-7 h-7 text-white" />}
              {todayRecord?.status === 'A' && <XCircle className="w-7 h-7 text-white" />}
              {!todayRecord && <CalendarDays className="w-7 h-7 text-gray-400" />}
            </div>
            <div>
              <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Status Kehadiran Hari Ini</p>
              <p className={`text-xl font-black mt-0.5 ${
                todayRecord?.status === 'H' ? 'text-green-700' :
                todayRecord?.status === 'I' ? 'text-blue-700' :
                todayRecord?.status === 'S' ? 'text-orange-700' :
                todayRecord?.status === 'A' ? 'text-red-700' : 'text-gray-400'
              }`}>
                {todayRecord?.status === 'H' ? 'Hadir' :
                 todayRecord?.status === 'I' ? 'Izin' :
                 todayRecord?.status === 'S' ? 'Sakit' :
                 todayRecord?.status === 'A' ? 'Alfa' : 'Belum Absen'}
              </p>
              {todayRecord && (
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Dicatat {todayRecord.time} WIB · {todayRecord.method === 'QR' ? 'Scan QR' : 'Input Guru'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Attendance Calendar */}
        <div className="bg-white rounded-3xl p-4 md:p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-gray-800">Kalender Kehadiran</h3>
            <span className="text-xs font-bold text-gray-500">{MONTH_ID[filterMonth]} {filterYear}</span>
          </div>
          <div className="grid grid-cols-7 mb-1">
            {DAY_ID.map(d => (
              <div key={d} className="text-center text-[10px] font-bold text-gray-400 py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {calendarDays.map((cell, i) => {
              const isToday = cell.date === today;
              const st = cell.status ? calStatus[cell.status] : null;
              return (
                <div key={i} className={`aspect-square flex flex-col items-center justify-center rounded-xl text-[11px] font-bold transition-all relative
                  ${!cell.currentMonth ? 'opacity-20' : ''}
                  ${isToday && !st ? 'ring-2 ring-[#7C3AED] ring-offset-1' : ''}
                  ${st ? `${st.bg} ${st.text}` : cell.currentMonth ? 'text-gray-600 hover:bg-gray-50' : 'text-gray-300'}
                `}>
                  <span>{cell.day || ''}</span>
                  {st && <span className="text-[8px] leading-none opacity-80">{st.label}</span>}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-3 mt-3 flex-wrap">
            {[
              { label: 'Hadir', bg: 'bg-green-500' },
              { label: 'Izin',  bg: 'bg-blue-500' },
              { label: 'Sakit', bg: 'bg-orange-500' },
              { label: 'Alfa',  bg: 'bg-red-500' },
            ].map(l => (
              <div key={l.label} className="flex items-center gap-1">
                <div className={`w-2.5 h-2.5 rounded-full ${l.bg}`} />
                <span className="text-[10px] text-gray-500 font-semibold">{l.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Weekly Bar Chart */}
        <div className="bg-white rounded-3xl p-4 md:p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-purple-500" />
            <h3 className="text-sm font-black text-gray-800">Kehadiran 4 Minggu Terakhir</h3>
          </div>
          <SimpleBarChart data={weeklyChartData} />
        </div>

        {/* Filter bar */}
        <div className="flex items-center gap-2 flex-wrap">
          {['ALL','H','I','S','A'].map(s => (
            <button
              key={s}
              onClick={() => { setFilterStatus(s); setPage(1); }}
              className={`text-[11px] font-bold px-3 py-1.5 rounded-full border transition-all ${
                filterStatus === s
                  ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-purple-300'
              }`}
            >
              {s === 'ALL' ? 'Semua' : s === 'H' ? 'Hadir' : s === 'I' ? 'Izin' : s === 'S' ? 'Sakit' : 'Alfa'}
            </button>
          ))}
        </div>

        {/* Table */}
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          {paginated.length === 0 ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Filter className="w-6 h-6 text-gray-400" />
              </div>
              <p className="text-sm font-semibold text-gray-400">Tidak ada data kehadiran</p>
              <p className="text-xs text-gray-300 mt-1">untuk bulan {MONTH_ID[filterMonth]} {filterYear}</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50">
              {paginated.map((rec, i) => {
                const d = new Date(rec.date + 'T00:00:00');
                const dayName = DAY_LONG[d.getDay()];
                const dateLabel = `${String(d.getDate()).padStart(2,'0')} ${MONTH_ID[d.getMonth()]} ${d.getFullYear()}`;
                return (
                  <div key={i} className="flex items-center justify-between px-4 py-3.5 hover:bg-gray-50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white flex-shrink-0 ${
                        rec.status === 'H' ? 'bg-green-500' :
                        rec.status === 'I' ? 'bg-blue-500' :
                        rec.status === 'S' ? 'bg-orange-500' : 'bg-red-500'
                      }`}>{rec.status}</div>
                      <div>
                        <p className="text-xs font-bold text-gray-800">{dayName}, {dateLabel}</p>
                        <p className="text-[10px] text-gray-400">
                          {rec.time ? `${rec.time} WIB` : 'Waktu tidak tercatat'}
                          {rec.method ? ` · ${rec.method === 'QR' ? 'Scan QR' : 'Input Guru'}` : ''}
                        </p>
                        {rec.notes && <p className="text-[10px] text-gray-500 mt-0.5 italic">"{rec.notes}"</p>}
                      </div>
                    </div>
                    <StatusBadge status={rec.status} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              disabled={page === 1}
              onClick={() => setPage(p => p - 1)}
              className="w-8 h-8 rounded-full bg-white border border-gray-200 flex items-center justify-center disabled:opacity-40 hover:bg-purple-50 hover:border-purple-300 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-gray-600">Halaman {page} / {totalPages}</span>
            <button
              disabled={page === totalPages}
              onClick={() => setPage(p => p + 1)}
              className="w-8 h-8 rounded-full bg-white border border-gray-200 flex items-center justify-center disabled:opacity-40 hover:bg-purple-50 hover:border-purple-300 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
