import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight } from '@/components/VadivamIcons';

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

export default function ParentKalender() {
  const navigate = useNavigate();
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [firestoreRecords, setFirestoreRecords] = useState<Record<string, CalendarRecord>>({});
  const [nationalHolidays, setNationalHolidays] = useState<Record<string, string>>({});

  useEffect(() => {
    const fetchNationalHolidays = async () => {
      try {
        const res = await fetch(
          `https://api-harilibur.vercel.app/v1/get-harilibur-by-year?year=${currentYear}`
        );
        if (res.ok) {
          const data = await res.json();
          const map: Record<string, string> = {};
          if (Array.isArray(data)) {
            data.forEach((item: any) => {
              if (item.holiday_date) {
                map[item.holiday_date] = item.holiday_name || 'Libur Nasional';
              }
            });
          }
          setNationalHolidays(map);
        }
      } catch {
        // ignore network error for optional national holiday API
      }
    };
    fetchNationalHolidays();
  }, [currentYear]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'academic_calendar'), (snapshot) => {
      const records: Record<string, CalendarRecord> = {};
      snapshot.forEach((docSnap) => {
        records[docSnap.id] = docSnap.data() as CalendarRecord;
      });
      setFirestoreRecords(records);
    });
    return () => unsub();
  }, []);

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const monthlyEvents = useMemo(() => {
    const prefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
    const eventsMap = new Map<string, { date: string; title: string; isHoliday: boolean }>();

    Object.entries(nationalHolidays).forEach(([date, name]) => {
      if (date.startsWith(prefix)) {
        eventsMap.set(date, { date, title: name, isHoliday: true });
      }
    });

    Object.entries(firestoreRecords).forEach(([date, rec]) => {
      if (date.startsWith(prefix)) {
        if (rec.isHoliday || rec.eventName) {
          eventsMap.set(date, {
            date,
            title: rec.eventName || (rec.isHoliday ? 'Hari Libur TPQ' : 'Kegiatan TPQ'),
            isHoliday: rec.isHoliday,
          });
        } else {
          eventsMap.delete(date);
        }
      }
    });

    return Array.from(eventsMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [currentYear, currentMonth, nationalHolidays, firestoreRecords]);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-gray-50">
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
          <CalendarDays className="w-5 h-5 text-emerald-300" />
          Kalender Akademik TPQ
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Jadwal kegiatan, libur nasional, dan agenda resmi TPQ Nurul Karomah
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 space-y-4">
        <div className="bg-white rounded-3xl p-4 md:p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-9 h-9 rounded-full bg-gray-100 hover:bg-purple-100 hover:text-purple-700 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-base font-black text-gray-800">
              {MONTH_NAMES[currentMonth]} {currentYear}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              className="w-9 h-9 rounded-full bg-gray-100 hover:bg-purple-100 hover:text-purple-700 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {DAY_NAMES.map((d) => (
              <div key={d} className="text-center text-[10px] font-bold text-gray-400 py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayIndex }).map((_, i) => (
              <div key={`empty-${i}`} className="aspect-square" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const fsRec = firestoreRecords[dateStr];
              const natHol = nationalHolidays[dateStr];
              const isSunday = new Date(currentYear, currentMonth, day).getDay() === 0;
              const isHoliday = fsRec ? fsRec.isHoliday : Boolean(natHol) || isSunday;
              const eventLabel = fsRec?.eventName || natHol || '';
              const hasEvent = Boolean(eventLabel);
              const isToday = dateStr === todayStr;

              return (
                <div
                  key={day}
                  title={eventLabel}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-extrabold relative border-2 transition-all ${
                    isToday
                      ? 'border-[#5A29D6] ring-2 ring-[#5A29D6]/30 bg-purple-100 text-[#2E0B85] shadow-xs'
                      : hasEvent && isHoliday
                        ? 'border-rose-400 bg-rose-100 text-rose-800 shadow-2xs'
                        : hasEvent
                          ? 'border-emerald-400 bg-emerald-100 text-emerald-900 shadow-2xs'
                          : isHoliday
                            ? 'border-rose-100 bg-rose-50/70 text-rose-500'
                            : 'border-transparent text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span>{day}</span>
                  {hasEvent && (
                    <span
                      className={`w-2 h-2 rounded-full mt-0.5 ${
                        isHoliday ? 'bg-rose-600' : 'bg-emerald-600'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-4 mt-4 text-[11px] font-semibold text-gray-500">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Libur / Ahad
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Agenda TPQ
            </span>
          </div>
        </div>

        {/* Monthly Events List */}
        <div className="bg-white rounded-3xl p-4 md:p-5 border border-gray-100 shadow-sm space-y-3">
          <h3 className="text-sm font-black text-gray-800">
            Agenda &amp; Hari Libur — {MONTH_NAMES[currentMonth]} {currentYear}
          </h3>
          {monthlyEvents.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              Tidak ada agenda khusus atau hari libur nasional pada bulan ini.
            </p>
          ) : (
            <div className="space-y-2">
              {monthlyEvents.map((ev) => {
                const d = new Date(ev.date + 'T00:00:00');
                return (
                  <div
                    key={ev.date}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                      ev.isHoliday
                        ? 'bg-rose-50/70 border-rose-100'
                        : 'bg-emerald-50/70 border-emerald-100'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-extrabold text-gray-900">{ev.title}</p>
                      <p className="text-[11px] text-gray-500">
                        {d.toLocaleDateString('id-ID', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                        ev.isHoliday
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {ev.isHoliday ? 'Libur' : 'Kegiatan'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
