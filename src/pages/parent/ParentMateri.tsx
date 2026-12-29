import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { MaterialItem } from '@/pages/guru/Materi';
import { exportMaterialToDocx, isMaterialForClass } from '@/lib/materiExporter';
import { downloadBlobOrDataUrl, downloadFromUrl } from '@/lib/downloadFile';
import MaterialDocumentModal from '@/components/MaterialDocumentModal';
import { isTimestampNew, markSectionSeen } from '@/lib/newItemTracker';
import {
  ArrowLeft,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  FileText,
  Link2,
  Loader2,
  Search,
} from '@/components/VadivamIcons';

function isEditorDoc(item: MaterialItem): boolean {
  return item.contentType === 'editor' || Boolean(item.contentHtml);
}

export default function ParentMateri() {
  const { userData } = useAuthStore();
  const navigate = useNavigate();

  const [studentClass, setStudentClass] = useState('');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [readingItem, setReadingItem] = useState<MaterialItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [newCutoff] = useState<string>(() =>
    userData?.username ? markSectionSeen(userData.username, 'materi') : ''
  );

  useEffect(() => {
    if (!userData?.username) return;
    getDoc(doc(db, 'students', userData.username))
      .then((snap) => {
        if (snap.exists() && snap.data()?.className) {
          setStudentClass(String(snap.data().className).toUpperCase());
        }
      })
      .catch(() => {});
  }, [userData?.username]);

  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'materials'),
      (snap) => {
        const list: MaterialItem[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<MaterialItem, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setMaterials(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const classMaterials = useMemo(() => {
    return materials.filter((m) => isMaterialForClass(m, studentClass));
  }, [materials, studentClass]);

  const categoryNames = useMemo(() => {
    const set = new Set<string>();
    classMaterials.forEach((m) => {
      if (m.categoryName) set.add(m.categoryName);
    });
    return Array.from(set).sort();
  }, [classMaterials]);

  const filtered = useMemo(() => {
    return classMaterials.filter((m) => {
      if (selectedCategory !== 'ALL' && m.categoryName !== selectedCategory) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        m.categoryName.toLowerCase().includes(q)
      );
    });
  }, [classMaterials, selectedCategory, searchQuery]);

  const handleDownload = async (item: MaterialItem) => {
    if (isEditorDoc(item)) {
      setDownloadingId(item.id);
      try {
        await exportMaterialToDocx(item);
      } catch (err) {
        console.error('Gagal mengunduh materi:', err);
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
          <BookOpen className="w-5 h-5 text-emerald-300" />
          Materi Pembelajaran
        </h1>
        <p className="text-purple-200 text-xs mt-1">
          Dokumen dan bahan belajar dari Ustadz/Ustadzah {studentClass ? `(${studentClass})` : ''}
        </p>
      </div>

      <div className="px-4 md:px-8 -mt-8 pb-10 space-y-4">
        <div className="bg-white rounded-3xl p-4 border border-gray-100 shadow-sm space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul materi..."
              className="pl-10 rounded-xl"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-[#5A29D6] text-white border-[#5A29D6]'
                  : 'bg-gray-50 text-gray-600 border-gray-200'
              }`}
            >
              Semua ({classMaterials.length})
            </button>
            {categoryNames.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#5A29D6] text-white border-[#5A29D6]'
                    : 'bg-purple-50 text-[#5A29D6] border-purple-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="bg-white rounded-3xl p-12 flex flex-col items-center gap-3 shadow-sm">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-xs text-gray-500 font-medium">Memuat materi pembelajaran...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center shadow-sm border border-gray-100 space-y-2">
            <BookOpen className="w-10 h-10 text-purple-300 mx-auto" />
            <h2 className="font-bold text-gray-800 text-sm">Belum Ada Materi</h2>
            <p className="text-xs text-gray-500">
              Dokumen materi yang dibuat atau diunggah oleh guru akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((item) => {
              const editorDoc = isEditorDoc(item);
              const isNew = isTimestampNew(item.createdAt, newCutoff);
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    if (editorDoc) setReadingItem(item);
                  }}
                  className={`bg-white rounded-3xl p-4 border shadow-sm flex flex-col justify-between gap-3 ${
                    isNew
                      ? 'border-rose-300 ring-2 ring-rose-500/15 bg-rose-50/10'
                      : 'border-gray-100'
                  } ${
                    editorDoc ? 'cursor-pointer hover:border-[#5A29D6]/40 transition-colors' : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {isNew && (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500 text-white">
                            BARU
                          </span>
                        )}
                        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-violet-50 text-[#5A29D6]">
                          {item.categoryName}
                        </span>
                      </div>
                      <span className="text-[10px] text-gray-400">
                        {new Date(item.createdAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <h3 className="font-extrabold text-sm text-gray-900">{item.title}</h3>
                    {item.description && (
                      <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                      {editorDoc ? (
                        <FileEdit className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : item.externalUrl ? (
                        <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[#5A29D6] shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {editorDoc
                          ? 'Dokumen Materi TPQ'
                          : item.externalUrl
                            ? 'Tautan Materi'
                            : item.fileName || 'Dokumen'}
                      </span>
                      <span className="shrink-0">&bull; Oleh {item.teacherName}</span>
                    </div>
                  </div>

                  {editorDoc ? (
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <Button
                        size="sm"
                        onClick={() => setReadingItem(item)}
                        className="flex-1 h-9 bg-[#5A29D6] hover:bg-[#491BB8] text-white font-bold text-xs gap-1.5 rounded-xl cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Baca Materi
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownload(item)}
                        disabled={downloadingId === item.id}
                        className="h-9 px-3 border-purple-200 text-[#5A29D6] hover:bg-purple-50 font-bold text-xs gap-1.5 rounded-xl cursor-pointer"
                      >
                        {downloadingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        Unduh
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => handleDownload(item)}
                      className="w-full h-9 bg-[#5A29D6] hover:bg-[#491BB8] text-white font-bold text-xs gap-1.5 rounded-xl cursor-pointer"
                    >
                      {item.externalUrl ? (
                        <>
                          <ExternalLink className="w-3.5 h-3.5" />
                          Buka Materi
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          Unduh Dokumen
                        </>
                      )}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Document Reader & Download Modal (with Automatic Kop Surat) */}
      <MaterialDocumentModal item={readingItem} onClose={() => setReadingItem(null)} />
    </div>
  );
}
