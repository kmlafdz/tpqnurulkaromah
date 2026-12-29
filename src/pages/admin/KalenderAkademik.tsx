import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, doc, writeBatch } from 'firebase/firestore';
import { 
  CalendarDays, 
  ChevronLeft, 
  ChevronRight, 
  Info,
  Calendar,
  Clock,
  Save,
  X
} from '@/components/VadivamIcons';
import { useAlertConfirm } from '@/components/AlertConfirm';

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

interface CalendarRecord {
  date: string;
  isHoliday: boolean;
  eventName: string;
  rangeStart?: string;
  rangeEnd?: string;
  updatedAt?: string;
}

function enumerateDateRange(startStr: string, endStr: string): string[] {
  const start = new Date(`${startStr}T00:00:00`);
  const end = new Date(`${endStr || startStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return [];
  const actualEnd = Number.isNaN(end.getTime()) || end < start ? start : end;
  const dates: string[] = [];
  const cur = new Date(start);
  let guard = 0;
  while (cur <= actualEnd && guard < 62) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return dates;
}

export default function KalenderAkademik() {
  const { showAlert } = useAlertConfirm();
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth()); // 0-indexed
  const [selectedDateStr, setSelectedDateStr] = useState('');
  const [endDateStr, setEndDateStr] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [eventName, setEventName] = useState('');
  
  const [firestoreRecords, setFirestoreRecords] = useState<Record<string, CalendarRecord>>({});
  const [nationalHolidays, setNationalHolidays] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // 1. Fetch Indonesian national holidays from API
  useEffect(() => {
    const fetchNationalHolidays = async () => {
      try {
        const res = await fetch(`https://api-harilibur.vercel.app/v1/get-harilibur-by-year?year=${currentYear}`);
        if (res.ok) {
          const data = await res.json();
          const holidayMap: Record<string, string> = {};
          if (Array.isArray(data)) {
            data.forEach((item: any) => {
              if (item.holiday_date) {
                holidayMap[item.holiday_date] = item.holiday_name || 'Libur Nasional';
              }
            });
          }
          setNationalHolidays(holidayMap);
        }
      } catch (err) {
        console.error('Error fetching national holidays:', err);
      }
    };
    fetchNationalHolidays();
  }, [currentYear]);

  // 2. Real-time subscription to academic calendar configs in Firestore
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

  // 3. Grid Generation
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(prev => prev - 1);
    } else {
      setCurrentMonth(prev => prev - 1);
    }
    setSelectedDateStr('');
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(prev => prev + 1);
    } else {
      setCurrentMonth(prev => prev + 1);
    }
    setSelectedDateStr('');
  };

  // Open modal/panel to edit selected day (or existing range) config
  const handleSelectDay = (day: number) => {
    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const record = firestoreRecords[dateStr];
    const isNationalHoliday = !!nationalHolidays[dateStr];

    setSelectedDateStr(record?.rangeStart || dateStr);
    setEndDateStr(record?.rangeEnd || dateStr);
    setIsHoliday(record ? record.isHoliday : isNationalHoliday);
    setEventName(record ? record.eventName : (nationalHolidays[dateStr] || ''));
  };

  // Save config for selected day or date range
  const handleSaveDayConfig = async () => {
    if (!selectedDateStr) return;
    const effectiveEnd = endDateStr && endDateStr >= selectedDateStr ? endDateStr : selectedDateStr;
    const dates = enumerateDateRange(selectedDateStr, effectiveEnd);
    if (dates.length === 0) return;

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const isClearing = !isHoliday && !eventName.trim();
      const nowIso = new Date().toISOString();

      dates.forEach((dStr) => {
        const docRef = doc(db, 'academic_calendar', dStr);
        if (isClearing) {
          batch.delete(docRef);
        } else {
          batch.set(docRef, {
            date: dStr,
            isHoliday,
            eventName: eventName.trim(),
            ...(dates.length > 1 ? { rangeStart: selectedDateStr, rangeEnd: effectiveEnd } : {}),
            updatedAt: nowIso,
          });
        }
      });

      await batch.commit();
      setSelectedDateStr('');
      setEndDateStr('');
      await showAlert(
        'Sukses',
        isClearing
          ? `Event pada ${dates.length > 1 ? `${dates.length} hari` : selectedDateStr} berhasil dihapus.`
          : `Konfigurasi kalender (${dates.length} hari) berhasil disimpan.`,
        'success'
      );
    } catch (err) {
      console.error('Error saving day config:', err);
      await showAlert('Kesalahan', 'Gagal menyimpan konfigurasi hari.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // 4. Calculate Active Days in Month
  const activeDaysStats = useMemo(() => {
    let soreActive = 0;
    let malamActive = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayOfWeek = new Date(currentYear, currentMonth, day).getDay(); // 0 = Sun, 6 = Sat

      // Check if it's a holiday in firestore or national holiday
      const fsRecord = firestoreRecords[dateStr];
      const isDayHoliday = fsRecord ? fsRecord.isHoliday : !!nationalHolidays[dateStr];

      if (!isDayHoliday) {
        // Sore (Kelas A, B, C): Senin - Jumat (1 to 5)
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
          soreActive++;
        }
        // Malam (Kelas D, E): Senin - Sabtu (1 to 6)
        if (dayOfWeek >= 1 && dayOfWeek <= 6) {
          malamActive++;
        }
      }
    }

    return { soreActive, malamActive };
  }, [currentYear, currentMonth, daysInMonth, firestoreRecords, nationalHolidays]);

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
          <CalendarDays className="w-8 h-8 text-[#5A29D6]" />
          Kalender Akademik
        </h2>
        <p className="text-muted-foreground mt-1 font-medium">
          Kelola hari libur nasional, libur kustom TPQ, serta event akademik untuk acuan kehadiran guru.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left/Middle: Calendar Grid */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="shadow-soft bg-white rounded-3xl border-0 overflow-hidden">
            <CardHeader className="bg-white border-b border-gray-100 px-6 py-5 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-3">
                <Calendar className="w-6 h-6 text-[#5A29D6]" />
                <CardTitle className="text-lg font-black text-gray-800">
                  {MONTH_NAMES[currentMonth]} {currentYear}
                </CardTitle>
              </div>
              
              <div className="flex items-center gap-2">
                <Button 
                  onClick={handlePrevMonth} 
                  variant="outline" 
                  size="icon"
                  className="rounded-xl border-gray-200 hover:bg-gray-50 h-9 w-9"
                >
                  <ChevronLeft className="w-5 h-5 text-gray-600" />
                </Button>
                <Button 
                  onClick={handleNextMonth} 
                  variant="outline" 
                  size="icon"
                  className="rounded-xl border-gray-200 hover:bg-gray-50 h-9 w-9"
                >
                  <ChevronRight className="w-5 h-5 text-gray-600" />
                </Button>
              </div>
            </CardHeader>
            
            <CardContent className="p-6">
              {/* Day of Week Headers */}
              <div className="grid grid-cols-7 gap-2 mb-4">
                {DAY_NAMES.map((d, i) => (
                  <div 
                    key={d} 
                    className={`text-center font-bold text-xs uppercase tracking-wider ${
                      i === 0 ? 'text-red-500' : 'text-slate-400'
                    }`}
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Grid Days */}
              <div className="grid grid-cols-7 gap-2">
                {/* Empty Days */}
                {Array.from({ length: firstDayIndex }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="aspect-square bg-slate-50/50 rounded-xl" />
                ))}

                {/* Actual Days */}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const day = idx + 1;
                  const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const dayOfWeek = new Date(currentYear, currentMonth, day).getDay();

                  const fsRecord = firestoreRecords[dateStr];
                  const isNatHoliday = !!nationalHolidays[dateStr];
                  
                  const isDayHoliday = fsRecord ? fsRecord.isHoliday : isNatHoliday;
                  const label = fsRecord ? fsRecord.eventName : (nationalHolidays[dateStr] || '');
                  
                  const isSunday = dayOfWeek === 0;
                  const effectiveEnd = endDateStr && endDateStr >= selectedDateStr ? endDateStr : selectedDateStr;
                  const isInSelectedRange = Boolean(
                    selectedDateStr && dateStr >= selectedDateStr && dateStr <= effectiveEnd
                  );

                  return (
                    <button
                      key={`day-${day}`}
                      onClick={() => handleSelectDay(day)}
                      className={`aspect-square p-2 rounded-xl flex flex-col justify-between items-start transition-all border-2 text-left relative cursor-pointer group ${
                        isInSelectedRange
                          ? 'border-[#5A29D6] bg-purple-100/70 ring-2 ring-[#5A29D6]/25'
                          : isDayHoliday
                          ? 'bg-rose-50 border-rose-300 hover:bg-rose-100/70'
                          : label
                          ? 'bg-emerald-50 border-emerald-300 hover:bg-emerald-100/70'
                          : isSunday
                          ? 'bg-slate-50 border-gray-100 hover:bg-gray-100/50'
                          : 'bg-white border-gray-100 hover:border-purple-200 hover:bg-purple-50/10'
                      }`}
                    >
                      <span className={`text-xs font-black leading-none ${
                        isDayHoliday || isSunday ? 'text-rose-600' : label ? 'text-emerald-800' : 'text-slate-700'
                      }`}>
                        {day}
                      </span>
                      
                      {/* Label or indicator */}
                      {label && (
                        <span className={`text-[8px] font-extrabold block max-w-full truncate px-1.5 py-0.5 rounded uppercase tracking-wide leading-none mt-1 ${
                          isDayHoliday
                            ? 'bg-rose-600 text-white'
                            : 'bg-emerald-600 text-white'
                        }`}>
                          {label}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Info and Action Panel */}
        <div className="space-y-6">
          
          {/* Active Days Summary Card */}
          <Card className="shadow-soft bg-gradient-to-br from-white to-purple-50/20 rounded-3xl p-6 border-0">
            <h3 className="text-base font-extrabold text-[#2E0B85] tracking-wide mb-4 flex items-center gap-2">
              <Info className="w-5 h-5 text-[#5A29D6]" />
              Hari Aktif Mengajar
            </h3>
            
            <div className="space-y-4">
              <div className="bg-white/80 backdrop-blur-sm p-4 rounded-2xl border-gray-100 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Sore (Kelas A, B, C)</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Senin - Jumat</p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-black text-[#5A29D6]">{activeDaysStats.soreActive}</span>
                  <span className="text-xs font-semibold text-slate-400"> Hari</span>
                </div>
              </div>

              <div className="bg-white/80 backdrop-blur-sm p-4 rounded-2xl border-gray-100 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Malam (Kelas D, E)</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Senin - Sabtu</p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-black text-emerald-600">{activeDaysStats.malamActive}</span>
                  <span className="text-xs font-semibold text-slate-400"> Hari</span>
                </div>
              </div>
            </div>
            
            <div className="mt-4 flex items-start gap-2 bg-[#5A29D6]/5 rounded-2xl p-3 border border-[#5A29D6]/10">
              <Clock className="w-4 h-4 text-[#5A29D6] shrink-0 mt-0.5" />
              <p className="text-[10px] text-slate-600 font-medium leading-relaxed">
                Hari aktif mengajar bulan ini dihitung otomatis dari jumlah hari kerja dikurangi hari Minggu serta hari libur yang terkonfirmasi.
              </p>
            </div>
          </Card>

          {/* Edit Selected Day Panel */}
          {selectedDateStr ? (
            <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 border-l-4 border-l-[#5A29D6]">
              <div className="flex justify-between items-center pb-4 border-b border-gray-100">
                <h3 className="font-bold text-[#2E0B85] text-sm">
                  Kelola Hari: {selectedDateStr}
                </h3>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  onClick={() => setSelectedDateStr('')}
                  className="h-7 w-7 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <div className="space-y-4 pt-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="startDate" className="text-[11px] font-bold text-slate-700">Tanggal Mulai</Label>
                    <Input
                      id="startDate"
                      type="date"
                      value={selectedDateStr}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSelectedDateStr(v);
                        if (!endDateStr || endDateStr < v) setEndDateStr(v);
                      }}
                      className="rounded-xl border-gray-200 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="endDate" className="text-[11px] font-bold text-slate-700">Sampai Tanggal</Label>
                    <Input
                      id="endDate"
                      type="date"
                      min={selectedDateStr}
                      value={endDateStr || selectedDateStr}
                      onChange={(e) => setEndDateStr(e.target.value)}
                      className="rounded-xl border-gray-200 text-xs"
                    />
                  </div>
                </div>
                {endDateStr && endDateStr > selectedDateStr && (
                  <p className="text-[11px] font-bold text-[#5A29D6] bg-purple-50 border border-purple-200 rounded-xl px-3 py-1.5">
                    Rentang aktif: {enumerateDateRange(selectedDateStr, endDateStr).length} hari ({selectedDateStr} s/d {endDateStr})
                  </p>
                )}

                <div className="flex items-center space-x-2">
                  <input 
                    type="checkbox"
                    id="isHoliday" 
                    checked={isHoliday} 
                    onChange={(e) => setIsHoliday(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#5A29D6] focus:ring-[#5A29D6] cursor-pointer"
                  />
                  <Label htmlFor="isHoliday" className="text-xs font-bold text-slate-700 cursor-pointer">
                    Atur sebagai Hari Libur (KBM Off)
                  </Label>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="eventName" className="text-xs font-bold text-slate-700">Nama Event / Libur</Label>
                  <Input 
                    id="eventName"
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                    placeholder="Contoh: Libur Hari Raya / Pesantren Kilat"
                    className="rounded-xl border-gray-200"
                  />
                  <p className="text-[10px] text-slate-400">
                    Kosongkan nama &amp; matikan centang libur lalu klik Simpan untuk menghapus event pada rentang tanggal ini.
                  </p>
                </div>

                <Button 
                  onClick={handleSaveDayConfig} 
                  disabled={saving}
                  className="w-full bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2.5 font-bold cursor-pointer transition-all active:scale-[0.98] shadow-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {saving ? 'Menyimpan...' : 'Simpan Event / Rentang'}
                </Button>
              </div>
            </Card>
          ) : (
            <div className="bg-slate-50 border border-dashed border-gray-200 rounded-3xl p-6 text-center text-slate-400 text-xs font-bold">
              Klik salah satu tanggal pada kalender untuk menambah event atau menetapkan hari libur.
            </div>
          )}

        </div>

      </div>

    </div>
  );
}
