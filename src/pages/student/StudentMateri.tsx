import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import {
  exportMaterialToDocx,
  isMaterialForClass,
} from '@/lib/materiExporter';
import type { MaterialItem } from '@/pages/guru/Materi';
import { downloadBlobOrDataUrl, downloadFromUrl } from '@/lib/downloadFile';
import MaterialDocumentModal from '@/components/MaterialDocumentModal';
import { isTimestampNew, markSectionSeen } from '@/lib/newItemTracker';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Search,
} from '@/components/VadivamIcons';

export default function StudentMateri() {
  const navigate = useNavigate();
  const { userData } = useAuthStore();
  const studentNis = userData?.studentId || userData?.username || '';
  const storageKey = `tpq_student_read_materi_${studentNis}`;

  const [className, setClassName] = useState('');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [readingItem, setReadingItem] = useState<MaterialItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [newCutoff] = useState<string>(() =>
    userData?.username ? markSectionSeen(userData.username, 'materi') : ''
  );
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!studentNis) return;
    getDoc(doc(db, 'students', studentNis))
      .then((snap) => {
        if (snap.exists()) setClassName(String(snap.data().className || ''));
      })
      .catch(() => {});

    const unsub = onSnapshot(collection(db, 'materials'), (snap) => {
      const list: MaterialItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MaterialItem, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setMaterials(list);
      setLoading(false);
    });
    return () => unsub();
  }, [studentNis]);

  const toggleRead = (id: string) => {
    setReadIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const markAsRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (className && !isMaterialForClass(m, className)) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [materials, className, search]);

  const isEditorDoc = (m: MaterialItem) => Boolean(m.contentHtml);

  const handleDownload = async (item: MaterialItem) => {
    if (isEditorDoc(item)) {
      setDownloadingId(item.id);
      try {
        await exportMaterialToDocx(item);
      } finally {
        setDownloadingId(null);
      }
      return;
    }
    if (item.externalUrl) {
      await downloadFromUrl(item.externalUrl, item.fileName || item.title);
      return;
    }
    if (item.fileDataUrl) {
      await downloadBlobOrDataUrl(
        item.fileDataUrl,
        item.fileName || `${item.title}.pdf`,
        item.fileType || 'application/octet-stream'
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-4 md:px-8 pt-notch pb-12 text-white">
        <button
          type="button"
          onClick={() => navigate('/santri')}
          className="md:hidden inline-flex items-center gap-1.5 text-xs font-bold text-purple-200 hover:text-white mb-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Beranda
        </button>
        <h1 className="text-xl font-black flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-emerald-300" />
          Materi Belajar {className || ''}
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Baca materi dari guru, tandai yang sudah dibaca, atau unduh untuk belajar di rumah.
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-6 pb-8 max-w-4xl mx-auto space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul atau kategori materi..."
            className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white border border-slate-200 shadow-xs text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30"
          />
        </div>

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center border border-slate-100">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600">Belum ada materi untuk kelasmu.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const isRead = readIds.includes(item.id);
              const isNew = isTimestampNew(item.createdAt, newCutoff);
              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-3xl p-4 border shadow-xs transition-all space-y-3 ${
                    isNew
                      ? 'border-rose-300 ring-2 ring-rose-500/15 bg-rose-50/15'
                      : isRead
                        ? 'border-emerald-200 bg-emerald-50/20'
                        : 'border-slate-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        {isNew && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-500 text-white shadow-2xs">
                            BARU
                          </span>
                        )}
                        {item.categoryName && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#5A29D6]">
                            {item.categoryName}
                          </span>
                        )}
                        {isRead && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Sudah Dibaca
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900">{item.title}</h3>
                      {item.description && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{item.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {isEditorDoc(item) && (
                      <button
                        type="button"
                        onClick={() => {
                          markAsRead(item.id);
                          setReadingItem(item);
                        }}
                        className="flex-1 h-9 px-3 rounded-xl bg-[#5A29D6] hover:bg-[#491BB8] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Baca Materi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      disabled={downloadingId === item.id}
                      className="h-9 px-3 rounded-xl border border-purple-200 text-[#5A29D6] hover:bg-purple-50 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      {downloadingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : item.externalUrl ? (
                        <ExternalLink className="w-3.5 h-3.5" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      Unduh
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRead(item.id)}
                      className={`h-9 px-3 rounded-xl border font-bold text-xs flex items-center gap-1 cursor-pointer ${
                        isRead
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isRead ? 'Selesai' : 'Tandai Dibaca'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {readingItem && (
        <MaterialDocumentModal
          item={readingItem}
          onClose={() => setReadingItem(null)}
        />
      )}
    </div>
  );
}
