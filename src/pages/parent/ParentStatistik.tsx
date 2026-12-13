import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { TrendingUp, Award, ArrowLeft } from '@/components/VadivamIcons';

const MONTH_ID = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const MONTH_LONG = ['Januari','Februari','Maret','April','Mei','Juni',
                    'Juli','Agustus','September','Oktober','November','Desember'];

/* ─── Donut Chart (SVG) ───────────────────────────── */
const DonutChart = ({ H, I, S, A }: { H: number; I: number; S: number; A: number }) => {
  const total = H + I + S + A || 1;
  const size = 120;
  const r = 46;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;

  const slices = [
    { value: H, color: '#16A34A' },
    { value: I, color: '#2563EB' },
    { value: S, color: '#EA580C' },
    { value: A, color: '#DC2626' },
  ];

  let offset = 0;
  const paths = slices.map((s, i) => {
    const pct = s.value / total;
    const dash = pct * circ;
    const gap = circ - dash;
    const el = (
      <circle
        key={i}
        cx={cx} cy={cy} r={r}
        fill="none"
        stroke={s.color}
        strokeWidth="18"
        strokeDasharray={`${dash} ${gap}`}
        strokeDashoffset={-offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
      />
    );
    offset += dash;
    return el;
  });

  const pct = Math.round((H / total) * 100);
  return (
    <div className="flex items-center gap-6">
      <div className="relative flex-shrink-0">
        <svg width={size} height={size}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#F3F4F6" strokeWidth="18" />
          {paths}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-black text-gray-800">{pct}%</span>
          <span className="text-[10px] text-gray-400 font-semibold">Hadir</span>
        </div>
      </div>
      <div className="space-y-2">
        {[
          { label: 'Hadir', count: H, color: 'bg-green-500' },
          { label: 'Izin',  count: I, color: 'bg-blue-600' },
          { label: 'Sakit', count: S, color: 'bg-orange-500' },
          { label: 'Alfa',  count: A, color: 'bg-red-600' },
        ].map(l => (
          <div key={l.label} className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${l.color}`} />
            <span className="text-xs font-semibold text-gray-600">{l.label}</span>
            <span className="text-xs font-black text-gray-800 ml-auto pl-4">{l.count}x</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ─── Monthly Trend Bar ───────────────────────────── */
const MonthlyTrend = ({ data }: { data: { month: string; pct: number }[] }) => {
  const max = Math.max(...data.map(d => d.pct), 1);
  return (
    <div className="flex items-end justify-between gap-1 h-28 px-1">
      {data.map((d, i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1">
          <span className="text-[9px] font-bold text-gray-400">{d.pct > 0 ? `${d.pct}%` : ''}</span>
          <div
            className="w-full rounded-t-xl transition-all duration-700 min-h-[4px]"
            style={{ height: `${(d.pct / max) * 70}px`, background: d.pct >= 90 ? '#16A34A' : d.pct >= 75 ? '#7C3AED' : '#DC2626' }}
          />
          <span className="text-[9px] font-bold text-gray-400">{d.month}</span>
        </div>
      ))}
    </div>
  );
};

export default function ParentStatistik() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userData?.username) return;
    const q = query(collection(db, 'attendance'), where('studentId', '==', userData.username));
    const unsub = onSnapshot(q, snap => {
      const arr: any[] = [];
      snap.forEach(d => arr.push(d.data()));
      setAttendanceList(arr);
      setLoading(false);
    });
    return () => unsub();
  }, [userData]);

  // All time stats
  const H = attendanceList.filter(r => r.status === 'H').length;
  const I = attendanceList.filter(r => r.status === 'I').length;
  const S = attendanceList.filter(r => r.status === 'S').length;
  const A = attendanceList.filter(r => r.status === 'A').length;
  const total = H + I + S + A;
  const pct = total > 0 ? Math.round((H / total) * 100) : 0;

  // Monthly trend (current year)
  const now = new Date();
  const currentYear = now.getFullYear();
  const monthlyTrend = useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => {
      const records = attendanceList.filter(r => {
        const [y, mo] = r.date.split('-');
        return parseInt(y) === currentYear && parseInt(mo) === m + 1;
      });
      const mH = records.filter(r => r.status === 'H').length;
      const mT = records.length;
      return { month: MONTH_ID[m], pct: mT > 0 ? Math.round((mH / mT) * 100) : 0, total: mT };
    });
  }, [attendanceList, currentYear]);

  // Best month
  const bestMonth = monthlyTrend.reduce((b, c) => c.pct > b.pct ? c : b, { month: '-', pct: 0, total: 0 });

  // Streak (consecutive H days from latest)
  const streak = useMemo(() => {
    const sorted = [...attendanceList].sort((a, b) => b.date.localeCompare(a.date));
    let count = 0;
    for (const r of sorted) {
      if (r.status === 'H') count++;
      else break;
    }
    return count;
  }, [attendanceList]);

  const achievement = pct >= 95 ? { label: 'Bintang Kehadiran 🌟', color: 'text-yellow-600' }
    : pct >= 90 ? { label: 'Rajin Hadir 🏆', color: 'text-green-600' }
    : pct >= 75 ? { label: 'Cukup Baik 👍', color: 'text-blue-600' }
    : { label: 'Perlu Ditingkatkan 💪', color: 'text-orange-600' };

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
        <button
          type="button"
          onClick={() => navigate('/orang-tua')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Beranda
        </button>
        <h1 className="text-xl font-black text-white">Statistik Kehadiran</h1>
        <p className="text-purple-300 text-xs mt-1">Ringkasan data seluruh waktu</p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-8 space-y-4">

        {/* Achievement card */}
        <div className="bg-white rounded-3xl shadow-lg shadow-purple-900/10 p-5 border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-purple-100 rounded-2xl flex items-center justify-center">
              <Award className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Pencapaian</p>
              <p className={`text-base font-black ${achievement.color}`}>{achievement.label}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="text-center">
              <p className="text-2xl font-black text-[#7C3AED]">{pct}%</p>
              <p className="text-[10px] text-gray-400 font-semibold">Total Kehadiran</p>
            </div>
            <div className="text-center border-x border-gray-100">
              <p className="text-2xl font-black text-green-600">{streak}</p>
              <p className="text-[10px] text-gray-400 font-semibold">Hadir Beruntun</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-black text-blue-600">{total}</p>
              <p className="text-[10px] text-gray-400 font-semibold">Total Sesi</p>
            </div>
          </div>
        </div>

        {/* Donut chart */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-purple-500" />
            <h3 className="text-sm font-black text-gray-800">Distribusi Status (Semua Waktu)</h3>
          </div>
          {total > 0 ? <DonutChart H={H} I={I} S={S} A={A} /> : (
            <p className="text-center text-sm text-gray-400 py-6">Belum ada data kehadiran</p>
          )}
        </div>

        {/* Monthly trend */}
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-gray-800">Tren Bulanan {currentYear}</h3>
            {bestMonth.total > 0 && (
              <div className="text-right">
                <p className="text-[10px] text-gray-400">Terbaik</p>
                <p className="text-xs font-bold text-green-600">{bestMonth.month} ({bestMonth.pct}%)</p>
              </div>
            )}
          </div>
          <MonthlyTrend data={monthlyTrend} />
          {/* Color legend */}
          <div className="flex items-center justify-center gap-4 mt-3">
            {[
              { label: '≥90% (Sangat Baik)', color: 'bg-green-500' },
              { label: '75-89% (Cukup)', color: 'bg-[#7C3AED]' },
              { label: '<75% (Rendah)', color: 'bg-red-500' },
            ].map(l => (
              <div key={l.label} className="flex items-center gap-1">
                <div className={`w-2 h-2 rounded-full ${l.color}`} />
                <span className="text-[9px] text-gray-400 font-semibold">{l.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Monthly breakdown table */}
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h3 className="text-sm font-black text-gray-800">Rincian Per Bulan ({currentYear})</h3>
          </div>
          <div className="divide-y divide-gray-50">
            {monthlyTrend.filter(m => m.total > 0).map((m, i) => (
              <div key={i} className="flex items-center justify-between px-5 py-3">
                <span className="text-xs font-bold text-gray-700">{MONTH_LONG[MONTH_ID.indexOf(m.month)]}</span>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${m.pct >= 90 ? 'bg-green-500' : m.pct >= 75 ? 'bg-purple-500' : 'bg-red-500'}`}
                         style={{ width: `${m.pct}%` }} />
                  </div>
                  <span className={`text-xs font-black w-10 text-right ${m.pct >= 90 ? 'text-green-600' : m.pct >= 75 ? 'text-purple-600' : 'text-red-600'}`}>
                    {m.pct}%
                  </span>
                  <span className="text-[10px] text-gray-400 w-12 text-right">{m.total} sesi</span>
                </div>
              </div>
            ))}
            {monthlyTrend.every(m => m.total === 0) && (
              <div className="py-10 text-center text-sm text-gray-400">Belum ada data untuk tahun {currentYear}</div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
