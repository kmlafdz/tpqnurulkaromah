import { useEffect, useState } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

interface DayData {
  label: string;      // e.g. "Sen 26"
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
}

interface Props {
  /** If provided, only fetch attendance for this classId (guru mode) */
  classId?: string;
  /** Number of past days to show (default 7) */
  days?: number;
}

// Helper: format date to YYYY-MM-DD
function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Bahasa Indonesia short day names
const ID_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export default function DailyStatsChart({ classId, days = 7 }: Props) {
  const [data, setData] = useState<DayData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      try {
        // Build list of last N dates
        const today = new Date();
        const dateList: Date[] = [];
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          dateList.push(d);
        }

        const dateStrings = dateList.map(formatDate);

        // Firestore: attendance where date in dateStrings
        // Firestore 'in' supports up to 30 values
        let q;
        if (classId) {
          q = query(
            collection(db, 'attendance'),
            where('classId', '==', classId),
            where('date', 'in', dateStrings)
          );
        } else {
          q = query(
            collection(db, 'attendance'),
            where('date', 'in', dateStrings)
          );
        }

        const snap = await getDocs(q);

        // Aggregate per day
        const aggMap: Record<string, { hadir: number; izin: number; sakit: number; alfa: number }> = {};
        dateStrings.forEach(ds => {
          aggMap[ds] = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
        });

        snap.forEach(docSnap => {
          const d = docSnap.data();
          const ds = d.date as string;
          if (!aggMap[ds]) return;
          const status = (d.status as string)?.toUpperCase();
          if (status === 'H') aggMap[ds].hadir++;
          else if (status === 'I') aggMap[ds].izin++;
          else if (status === 'S') aggMap[ds].sakit++;
          else if (status === 'A') aggMap[ds].alfa++;
        });

        // Build chart data array
        const chartData: DayData[] = dateList.map((dateObj, idx) => {
          const ds = dateStrings[idx];
          const dayName = ID_DAYS[dateObj.getDay()];
          const dayNum = dateObj.getDate();
          return {
            label: `${dayName} ${dayNum}`,
            ...aggMap[ds],
          };
        });

        if (!cancelled) {
          setData(chartData);
        }
      } catch (err) {
        console.error('DailyStatsChart error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [classId, days]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 text-sm font-semibold">
        Memuat data statistik...
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fontWeight: 700, fill: '#94a3b8' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fontWeight: 700, fill: '#94a3b8' }}
          axisLine={false}
          tickLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={{
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            fontSize: '12px',
            fontWeight: 700,
            boxShadow: '0 4px 24px 0 rgba(90,41,214,0.08)',
          }}
          labelStyle={{ color: '#2E0B85', fontWeight: 800, marginBottom: 4 }}
        />
        <Legend
          wrapperStyle={{ fontSize: 12, fontWeight: 700, paddingTop: 8 }}
          iconType="circle"
          iconSize={8}
        />
        <Line
          type="monotone"
          dataKey="hadir"
          name="Hadir"
          stroke="#10B981"
          strokeWidth={2.5}
          dot={{ r: 4, strokeWidth: 2, fill: '#fff', stroke: '#10B981' }}
          activeDot={{ r: 6 }}
        />
        <Line
          type="monotone"
          dataKey="izin"
          name="Izin"
          stroke="#FBBF24"
          strokeWidth={2.5}
          dot={{ r: 4, strokeWidth: 2, fill: '#fff', stroke: '#FBBF24' }}
          activeDot={{ r: 6 }}
        />
        <Line
          type="monotone"
          dataKey="sakit"
          name="Sakit"
          stroke="#F97316"
          strokeWidth={2.5}
          dot={{ r: 4, strokeWidth: 2, fill: '#fff', stroke: '#F97316' }}
          activeDot={{ r: 6 }}
        />
        <Line
          type="monotone"
          dataKey="alfa"
          name="Alfa"
          stroke="#94A3B8"
          strokeWidth={2.5}
          strokeDasharray="4 3"
          dot={{ r: 4, strokeWidth: 2, fill: '#fff', stroke: '#94A3B8' }}
          activeDot={{ r: 6 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
