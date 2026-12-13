import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Search, History, Trash } from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  setDoc, 
  doc, 
  getDocs,
  deleteDoc
} from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { useAuthStore } from '@/store/authStore';

interface AuditLogItem {
  id: string;
  action: string;
  user: string;
  details: string;
  timestamp: string; // ISO String or text representation
}

export default function AuditLog() {
  const { showAlert, showConfirm } = useAlertConfirm();
  const { userData } = useAuthStore();
  const isDeveloper = userData?.username === 'kemaldev';

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Fetch logs in real-time
  useEffect(() => {
    const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'));
    
    const unsubscribe = onSnapshot(q, async (snap) => {
      if (snap.empty) {
        // Initialize default logs if collection is empty
        await initializeDefaultLogs();
        return;
      }
      
      const list: AuditLogItem[] = [];
      snap.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() } as AuditLogItem);
      });
      setLogs(list);
      setLoading(false);
    }, (error) => {
      console.error("Error loading audit logs:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const initializeDefaultLogs = async () => {
    const defaultLogs = [
      {
        action: 'SYSTEM_INIT',
        user: 'kemaldev (Admin)',
        details: 'Menginisialisasi basis data default TPQ Nurul Karomah',
        timestamp: new Date(Date.now() - 3600000 * 5).toISOString()
      },
      {
        action: 'ADD_CLASS',
        user: 'kemaldev (Admin)',
        details: 'Membuat data kelas statis A, B, C, D, dan E',
        timestamp: new Date(Date.now() - 3600000 * 4.5).toISOString()
      },
      {
        action: 'ADD_TEACHER',
        user: 'kemaldev (Admin)',
        details: 'Mendaftarkan guru baru KEMAL (NIP: GD26001) di Kelas D (Malam)',
        timestamp: new Date(Date.now() - 3600000 * 4).toISOString()
      },
      {
        action: 'ADD_TEACHER',
        user: 'kemaldev (Admin)',
        details: 'Mendaftarkan guru baru WIDIA (NIP: GE26001) di Kelas E (Malam)',
        timestamp: new Date(Date.now() - 3600000 * 3.5).toISOString()
      },
      {
        action: 'ADD_STUDENT',
        user: 'GD26001 (Guru)',
        details: 'Mendaftarkan santri baru AHMAD MAULANA (NIS: NK20260001) di Kelas D (Malam)',
        timestamp: new Date(Date.now() - 3600000 * 2).toISOString()
      },
      {
        action: 'OPEN_CLASS',
        user: 'GD26001 (Guru)',
        details: 'Membuka sesi absensi untuk Kelas D (Malam) hari ini',
        timestamp: new Date(Date.now() - 3600000 * 1).toISOString()
      }
    ];

    try {
      const logsRef = collection(db, 'audit_logs');
      for (let i = 0; i < defaultLogs.length; i++) {
        // Give unique id for deterministic seed
        await setDoc(doc(logsRef, `seed_log_${i}`), defaultLogs[i]);
      }
    } catch (e) {
      console.error("Error seeding audit logs:", e);
    }
  };

  const handleClearLogs = async () => {
    if (await showConfirm('Bersihkan Audit Log', 'Apakah Anda yakin ingin menghapus seluruh riwayat log aktivitas? Tindakan ini tidak dapat dibatalkan.', { isDestructive: true, confirmText: 'Ya, Bersihkan' })) {
      try {
        const q = query(collection(db, 'audit_logs'));
        const snap = await getDocs(q);
        const promises = snap.docs.map(d => deleteDoc(doc(db, 'audit_logs', d.id)));
        await Promise.all(promises);
        await showAlert('Sukses', 'Seluruh data log aktivitas berhasil dibersihkan.', 'success');
      } catch (err) {
        console.error("Failed to clear logs:", err);
        await showAlert('Kesalahan', 'Gagal membersihkan log aktivitas.', 'error');
      }
    }
  };

  const getActionBadgeStyle = (action: string) => {
    switch (action) {
      case 'SYSTEM_INIT':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'ADD_CLASS':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'ADD_TEACHER':
      case 'ADD_STUDENT':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'DELETE_TEACHER':
      case 'DELETE_STUDENT':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'OPEN_CLASS':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'CLOSE_CLASS':
        return 'bg-slate-100 text-slate-800 border-slate-200';
      default:
        return 'bg-[#5A29D6]/10 text-[#5A29D6] border-[#5A29D6]/20';
    }
  };

  const formatTimestamp = (isoStr: string) => {
    try {
      const date = new Date(isoStr);
      return date.toLocaleString('id-ID', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric', 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
      }) + ' WIB';
    } catch {
      return isoStr;
    }
  };

  const filteredLogs = logs.filter(log => 
    log.action.toLowerCase().includes(search.toLowerCase()) ||
    log.user.toLowerCase().includes(search.toLowerCase()) ||
    log.details.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            <History className="w-8 h-8 text-[#5A29D6]" />
            Audit Log
          </h2>
          <p className="text-muted-foreground mt-1 font-medium">Rekaman riwayat aktivitas administratif pada sistem.</p>
        </div>
        {isDeveloper && (
          <button 
            onClick={handleClearLogs} 
            disabled={logs.length === 0}
            className="shadow-md bg-red-600 hover:bg-red-700 text-white rounded-xl py-2.5 px-4 font-bold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Trash className="w-4 h-4" /> Bersihkan Log
          </button>
        )}
      </div>

      {/* Log list Card */}
      <Card className="shadow-soft bg-white rounded-2xl border-0">
        <div className="p-4 border-b flex items-center justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Cari aksi, pelaku, atau detail..." 
              className="pl-9 rounded-xl border-gray-200"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
              <tr>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Tanggal & Waktu</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Pengguna</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Aksi</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Detail Aktivitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-muted-foreground bg-white">
                    Memuat data log aktivitas...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-muted-foreground bg-white">
                    Tidak ditemukan log aktivitas yang sesuai.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30 transition-colors bg-white">
                    <td className="px-6 py-4 text-gray-500 font-mono text-xs whitespace-nowrap">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="px-6 py-4 font-bold text-gray-800 whitespace-nowrap">
                      {log.user}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${getActionBadgeStyle(log.action)}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-600 font-medium">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
