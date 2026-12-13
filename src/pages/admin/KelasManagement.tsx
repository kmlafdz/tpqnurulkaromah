import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { School } from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, doc, setDoc, query, where } from 'firebase/firestore';

interface ClassItem {
  id: string; // Document ID (KELAS A, etc)
  name: string;
  teacher: string;
  session: 'SORE' | 'MALAM';
  time: string;
  days: string;
}

export default function KelasManagement() {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sessionsToday, setSessionsToday] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const getTodayDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Fetch and auto-initialize / force-update Kelas A, B, C, D, E with correct schedule
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'classes'), async (snapshot) => {
      const defaultClasses: ClassItem[] = [
        { id: 'KELAS A', name: 'KELAS A', teacher: 'BELUM ADA GURU', session: 'SORE', time: '16:00 - 17:30 WIB', days: 'Senin - Jumat' },
        { id: 'KELAS B', name: 'KELAS B', teacher: 'BELUM ADA GURU', session: 'SORE', time: '16:00 - 17:30 WIB', days: 'Senin - Jumat' },
        { id: 'KELAS C', name: 'KELAS C', teacher: 'BELUM ADA GURU', session: 'SORE', time: '16:00 - 17:30 WIB', days: 'Senin - Jumat' },
        { id: 'KELAS D', name: 'KELAS D', teacher: 'BELUM ADA GURU', session: 'MALAM', time: '18:00 - 20:00 WIB', days: 'Senin - Sabtu' },
        { id: 'KELAS E', name: 'KELAS E', teacher: 'BELUM ADA GURU', session: 'MALAM', time: '18:00 - 20:00 WIB', days: 'Senin - Sabtu' },
      ];

      if (snapshot.empty) {
        for (const cls of defaultClasses) {
          await setDoc(doc(db, 'classes', cls.id), cls);
        }
        return;
      }

      const data: ClassItem[] = [];
      snapshot.forEach(docSnap => {
        data.push({ id: docSnap.id, ...docSnap.data() } as ClassItem);
      });
      // Sort alphabetically by name
      data.sort((a, b) => a.name.localeCompare(b.name));
      setClasses(data);
      setLoading(false);
    });

    const today = getTodayDateString();
    const sessionUnsubscribe = onSnapshot(
      query(collection(db, 'class_sessions'), where('date', '==', today)),
      (snapshot) => {
        const statuses: Record<string, string> = {};
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          statuses[data.classId] = data.status; // e.g. "SEDANG BERLANGSUNG" or "SELESAI"
        });
        setSessionsToday(statuses);
      }
    );

    return () => {
      unsubscribe();
      sessionUnsubscribe();
    };
  }, []);

  const getFriendlyClassName = (name: string) => {
    switch (name) {
      case 'KELAS A': return 'Kelas A (Sore)';
      case 'KELAS B': return 'Kelas B (Sore)';
      case 'KELAS C': return 'Kelas C (Sore)';
      case 'KELAS D': return 'Kelas D (Malam)';
      case 'KELAS E': return 'Kelas E (Malam)';
      default: return name;
    }
  };

  const getStatusBadge = (classId: string) => {
    const status = sessionsToday[classId];
    if (status === 'SEDANG BERLANGSUNG') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Dibuka
        </span>
      );
    }
    if (status === 'SELESAI') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black bg-purple-50 text-[#5A29D6] border border-[#5A29D6]/10">
          Ditutup
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-black bg-orange-50 text-orange-700 border border-orange-200/50">
        Belum Dibuka
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
          <School className="w-8 h-8 text-[#5A29D6]" />
          Manajemen Kelas
        </h2>
        <p className="text-muted-foreground mt-1 font-medium">Struktur kelas statis operasional TPQ Nurul Karomah.</p>
      </div>

      <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-lg font-bold text-[#2E0B85]">Daftar Sesi Kelas</h3>
          <p className="text-xs text-muted-foreground mt-1 font-medium">Jadwal operasional Kelas A, B, C (Sore) dan Kelas D, E (Malam).</p>
        </div>
        
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground font-medium">Memuat data kelas...</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                <tr>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Kelas</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Guru Pengajar</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Sesi & Jam</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Hari Aktif</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Status Hari Ini</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {classes.map((cls) => (
                  <tr key={cls.id} className="hover:bg-muted/30 transition-colors bg-white">
                    <td className="px-6 py-4 font-bold text-gray-800 flex items-center gap-2.5">
                      <div className="p-1.5 bg-purple-50 text-[#5A29D6] rounded-lg">
                        <School className="w-4 h-4" />
                      </div>
                      {getFriendlyClassName(cls.name)}
                    </td>
                    <td className="px-6 py-4 font-semibold text-gray-700">{cls.teacher}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border ${
                        cls.session === 'SORE' 
                          ? 'bg-orange-50 text-orange-700 border-orange-200/50' 
                          : 'bg-[#5A29D6]/5 text-[#5A29D6] border-[#5A29D6]/10'
                      }`}>
                        {cls.session} ({cls.time})
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-600 font-medium">{cls.days}</td>
                    <td className="px-6 py-4">
                      {getStatusBadge(cls.id)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
