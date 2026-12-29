import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { type ExamPeriod } from '@/lib/examTypes';
import { CalendarDays, ChevronLeft, ChevronRight } from '@/components/VadivamIcons';

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

interface CalendarRecord {
  date: string;
  isHoliday: boolean;
  eventName: string;
}

export default function StudentKalender() {
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [records, setRecords] = useState<Record<string, CalendarRecord>>({});
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);

  useEffect(() => {
    const unsubCal = onSnapshot(collection(db, 'academic_calendar'), (snap) => {
      const map: Record<string, CalendarRecord> = {};
      snap.forEach((d) => {
        map[d.id] = d.data() as CalendarRecord;
      });
      setRecords(map);
    });
    const unsubEx = onSnapshot(collection(db, 'exam_periods'), (snap) => {
      setExamPeriods(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamPeriod, 'id'>) }))
          .filter((p) => p.isActive)
      );
    });
    return () => {
      unsubCal();
      unsubEx();
    };
  }, []);

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const monthlyItems = useMemo(() => {
    const prefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
    const monthStart = `${prefix}-01`;
    const monthEnd = `${prefix}-${String(daysInMonth).padStart(2, '0')}`;
    const list: { id: string; date: string; title: string; kind: 'holiday' | 'event' | 'exam' }[] = [];

    Object.entries(records).forEach(([date, rec]) => {
      if (date.startsWith(prefix) && (rec.isHoliday || rec.eventName)) {
        list.push({
          id: date,
          date,
          title: rec.eventName || 'Hari Libur TPQ',
          kind: rec.isHoliday ? 'holiday' : 'event',
        });
      }
    });

    examPeriods.forEach((p) => {
      if (p.endDate >= monthStart && p.startDate <= monthEnd) {
        list.push({
          id: `ex_${p.id}`,
          date: p.startDate,
          title: `${p.title} (${p.startDate} s/d ${p.endDate})`,
          kind: 'exam',
        });
      }
    });

    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [currentYear, currentMonth, daysInMonth, records, examPeriods]);

  const prevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-14 text-white">
        <h1 className="text-xl font-black flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-emerald-300" />
          Kalender &amp; Jadwal Ujian
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Agenda kegiatan, hari libur, dan jadwal ujian TPQ Nurul Karomah.
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-8 max-w-4xl mx-auto space-y-4">
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={prevMonth}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-purple-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-base font-black text-slate-800">
              {MONTH_NAMES[currentMonth]} {currentYear}
            </h2>
            <button
              type="button"
              onClick={nextMonth}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-purple-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {DAY_NAMES.map((d) => (
              <div key={d} className="text-center text-[10px] font-bold text-slate-400 py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayIndex }).map((_, i) => (
              <div key={`e-${i}`} className="aspect-square" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const rec = records[dateStr];
              const isSunday = new Date(currentYear, currentMonth, day).getDay() === 0;
              const isHoliday = rec ? rec.isHoliday : isSunday;
              const hasEvent = Boolean(rec?.eventName);
              const hasExam = examPeriods.some((p) => dateStr >= p.startDate && dateStr <= p.endDate);
              const isToday = dateStr === todayStr;

              return (
                <div
                  key={day}
                  title={rec?.eventName || (hasExam ? 'Periode Ujian' : '')}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-extrabold border-2 transition-all ${
                    isToday
                      ? 'border-[#5A29D6] ring-2 ring-[#5A29D6]/30 bg-purple-100 text-[#2E0B85] shadow-xs'
                      : hasExam
                        ? 'border-amber-400 bg-amber-100 text-amber-900 shadow-2xs'
                        : hasEvent && isHoliday
                          ? 'border-rose-400 bg-rose-100 text-rose-800 shadow-2xs'
                          : hasEvent
                            ? 'border-emerald-400 bg-emerald-100 text-emerald-900 shadow-2xs'
                            : isHoliday
                              ? 'border-rose-100 bg-rose-50/70 text-rose-500'
                              : 'border-transparent text-slate-700'
                  }`}
                >
                  <span>{day}</span>
                  {(hasExam || hasEvent) && (
                    <span
                      className={`w-2 h-2 rounded-full mt-0.5 ${
                        hasExam ? 'bg-amber-600' : isHoliday ? 'bg-rose-600' : 'bg-emerald-600'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center flex-wrap gap-3 mt-4 text-[11px] font-bold text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Ujian
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Libur
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Agenda TPQ
            </span>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-sm space-y-2.5">
          <h3 className="text-sm font-black text-slate-800">
            Agenda &amp; Ujian — {MONTH_NAMES[currentMonth]} {currentYear}
          </h3>
          {monthlyItems.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">
              Tidak ada agenda khusus pada bulan ini.
            </p>
          ) : (
            monthlyItems.map((it) => (
              <div
                key={it.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  it.kind === 'exam'
                    ? 'bg-amber-50 border-amber-200'
                    : it.kind === 'holiday'
                      ? 'bg-rose-50 border-rose-100'
                      : 'bg-emerald-50 border-emerald-100'
                }`}
              >
                <div>
                  <p className="text-xs font-extrabold text-slate-900">{it.title}</p>
                  <p className="text-[11px] text-slate-500">{it.date}</p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                    it.kind === 'exam'
                      ? 'bg-amber-200 text-amber-900'
                      : it.kind === 'holiday'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {it.kind === 'exam' ? 'Ujian' : it.kind === 'holiday' ? 'Libur' : 'Agenda'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
