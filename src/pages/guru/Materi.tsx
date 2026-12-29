import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { downloadBlobOrDataUrl, downloadFromUrl } from '@/lib/downloadFile';
import { getKopHeaderFromTemplate } from '@/lib/examExporter';
type KopHeaderData = Awaited<ReturnType<typeof getKopHeaderFromTemplate>>;
import {
  exportMaterialToDocx,
  formatMaterialClassLabel,
  sanitizeMaterialHtml,
} from '@/lib/materiExporter';
import MaterialDocumentModal from '@/components/MaterialDocumentModal';
import ModalPortal from '@/components/ModalPortal';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  FileText,
  FolderPlus,
  Heading1,
  Heading2,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  Redo2,
  RemoveFormatting,
  Search,
  Tag,
  Trash2,
  Underline,
  Undo2,
  UploadCloud,
  X,
} from '@/components/VadivamIcons';

export interface MaterialCategory {
  id: string;
  name: string;
  teacherId: string;
  className: string;
  createdAt: string;
}

export interface MaterialItem {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  className: string;
  targetClasses?: string[];
  teacherId: string;
  teacherName: string;
  contentType?: 'file' | 'link' | 'editor';
  contentHtml?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  fileDataUrl?: string;
  externalUrl?: string;
  createdAt: string;
  updatedAt?: string;
}

const MAX_FIRESTORE_FILE_BYTES = 700 * 1024; // 700 KB safe limit inside 1 MB Firestore doc

function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isEditorMaterial(item: MaterialItem): boolean {
  return item.contentType === 'editor' || Boolean(item.contentHtml);
}

export default function MateriPage() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const isAdmin = userData?.role === 'admin';
  const currentUsername = userData?.username || '';

  const [teacherName, setTeacherName] = useState(currentUsername || 'Guru TPQ');
  const [teacherClass, setTeacherClass] = useState('');
  const [classesList, setClassesList] = useState<string[]>([]);
  const [kopHeader, setKopHeader] = useState<KopHeaderData | null>(null);

  const [categories, setCategories] = useState<MaterialCategory[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [showCategoryManager, setShowCategoryManager] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');

  // New Category state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  // Upload File / Link Modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploadCategoryId, setUploadCategoryId] = useState('');
  const [uploadAllClasses, setUploadAllClasses] = useState(true);
  const [uploadSelectedClasses, setUploadSelectedClasses] = useState<string[]>([]);
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    type: string;
    size: number;
    dataUrl: string;
  } | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [savingMaterial, setSavingMaterial] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Word-like Rich Text Editor Modal state
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [editingCreatedAt, setEditingCreatedAt] = useState<string | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorDesc, setEditorDesc] = useState('');
  const [editorCategoryId, setEditorCategoryId] = useState('');
  const [editorAllClasses, setEditorAllClasses] = useState(true);
  const [editorSelectedClasses, setEditorSelectedClasses] = useState<string[]>([]);
  const [editorInitialHtml, setEditorInitialHtml] = useState('');
  const [savingEditor, setSavingEditor] = useState(false);
  const [selectedFontFamily, setSelectedFontFamily] = useState('Times New Roman');
  const [selectedFontSize, setSelectedFontSize] = useState('3');
  const [selectedTextColor, setSelectedTextColor] = useState('#0f172a');
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  // Preview Reader Modal
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    getKopHeaderFromTemplate()
      .then((h) => setKopHeader(h))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!currentUsername) return;
    if (isAdmin) {
      setTeacherName(currentUsername || 'Admin');
      getDocs(collection(db, 'classes'))
        .then((snap) => {
          const names: string[] = snap.docs
            .map((d) => String(d.data()?.name || d.id).trim().toUpperCase())
            .filter(Boolean)
            .sort();
          setClassesList(Array.from(new Set(names)));
        })
        .catch(() => {});
    } else {
      getDoc(doc(db, 'teachers', currentUsername))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data?.name) setTeacherName(data.name);
            if (data?.className) {
              const cls = String(data.className).toUpperCase();
              setTeacherClass(cls);
            }
          }
        })
        .catch(() => {});
    }
  }, [currentUsername, isAdmin]);

  useEffect(() => {
    if (!currentUsername) return;
    setLoading(true);

    const catQ = isAdmin
      ? query(collection(db, 'material_categories'))
      : query(collection(db, 'material_categories'), where('teacherId', '==', currentUsername));

    const matQ = isAdmin
      ? query(collection(db, 'materials'))
      : query(collection(db, 'materials'), where('teacherId', '==', currentUsername));

    const unsubCat = onSnapshot(catQ, (snap) => {
      const list: MaterialCategory[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<MaterialCategory, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => a.name.localeCompare(b.name));
      setCategories(list);
    });

    const unsubMat = onSnapshot(
      matQ,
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

    return () => {
      unsubCat();
      unsubMat();
    };
  }, [currentUsername, isAdmin]);

  // Populate contentEditable DOM when editor modal opens
  useEffect(() => {
    if (showEditorModal && editorRef.current) {
      editorRef.current.innerHTML = editorInitialHtml || '<p><br></p>';
    }
  }, [showEditorModal, editorInitialHtml]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      showAlert('Sudah Ada', `Kategori "${trimmed}" sudah ada.`, 'warning');
      return;
    }
    setSavingCategory(true);
    try {
      const id = `mcat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const payload: Omit<MaterialCategory, 'id'> = {
        name: trimmed,
        teacherId: currentUsername,
        className: isAdmin ? 'SEMUA' : teacherClass,
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'material_categories', id), payload);
      setNewCategoryName('');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal membuat kategori materi.', 'error');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: MaterialCategory) => {
    const ok = await showConfirm(
      'Hapus Kategori?',
      `Kategori "${cat.name}" akan dihapus. Dokumen di dalamnya tetap tersimpan.`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'material_categories', cat.id));
      if (selectedCategoryId === cat.id) setSelectedCategoryId('ALL');
    } catch (err) {
      console.error(err);
    }
  };

  const toggleClassSelection = (
    cls: string,
    selected: string[],
    setSelected: React.Dispatch<React.SetStateAction<string[]>>,
    setAll: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    setAll(false);
    setSelected((prev) => (prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]));
    void selected;
  };

  const resolveClassTarget = (
    allClasses: boolean,
    selectedClasses: string[]
  ): { className: string; targetClasses: string[] } | null => {
    if (!isAdmin) {
      const cls = teacherClass || 'UMUM';
      return { className: cls, targetClasses: [cls] };
    }
    if (allClasses) {
      return { className: 'SEMUA', targetClasses: ['SEMUA'] };
    }
    if (selectedClasses.length === 0) {
      return null;
    }
    const sorted = [...selectedClasses].sort();
    return { className: sorted.join(', '), targetClasses: sorted };
  };

  // ── Upload File / Link Modal Handlers ─────────────────────────────────────
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FIRESTORE_FILE_BYTES) {
      showAlert(
        'Ukuran File Terlalu Besar',
        `Ukuran maksimal upload langsung adalah 700 KB (file Anda: ${formatFileSize(file.size)}). Untuk file lebih besar, silakan pilih tab "Link / Google Drive".`,
        'warning'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile({
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const openUploadModal = () => {
    if (categories.length === 0) {
      showAlert(
        'Buat Kategori Dulu',
        'Silakan buat minimal 1 kategori materi terlebih dahulu sebelum mengupload dokumen.',
        'warning'
      );
      return;
    }
    setUploadTitle('');
    setUploadDesc('');
    setUploadCategoryId(
      selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0]?.id || ''
    );
    setUploadAllClasses(true);
    setUploadSelectedClasses([]);
    setUploadMode('file');
    setSelectedFile(null);
    setExternalUrl('');
    setShowUploadModal(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() || !uploadCategoryId) {
      showAlert('Data Belum Lengkap', 'Isi judul materi dan pilih kategori.', 'warning');
      return;
    }
    const target = resolveClassTarget(uploadAllClasses, uploadSelectedClasses);
    if (!target) {
      showAlert('Kelas Belum Dipilih', 'Pilih "Semua Kelas" atau minimal 1 kelas target.', 'warning');
      return;
    }
    if (uploadMode === 'file' && !selectedFile) {
      showAlert('Dokumen Belum Dipilih', 'Pilih file dokumen yang akan diupload.', 'warning');
      return;
    }
    if (uploadMode === 'link' && !externalUrl.trim()) {
      showAlert('Link Kosong', 'Masukkan tautan/URL dokumen materi.', 'warning');
      return;
    }

    const cat = categories.find((c) => c.id === uploadCategoryId);
    setSavingMaterial(true);
    try {
      const id = `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload: Omit<MaterialItem, 'id'> = {
        title: uploadTitle.trim(),
        description: uploadDesc.trim(),
        categoryId: uploadCategoryId,
        categoryName: cat?.name || 'Umum',
        className: target.className,
        targetClasses: target.targetClasses,
        teacherId: currentUsername,
        teacherName,
        contentType: uploadMode,
        ...(uploadMode === 'file' && selectedFile
          ? {
              fileName: selectedFile.name,
              fileType: selectedFile.type,
              fileSize: selectedFile.size,
              fileDataUrl: selectedFile.dataUrl,
            }
          : {
              externalUrl: externalUrl.trim(),
            }),
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'materials', id), payload);
      void sendPushNotification({
        title: `Materi Baru: ${payload.title}`,
        body: `Kategori ${payload.categoryName || 'Umum'} • Oleh ${payload.teacherName || 'Guru'}`,
        category: 'Materi',
        targetRole: 'parent',
      });
      setShowUploadModal(false);
      showAlert('Berhasil', 'Dokumen materi berhasil diunggah dan tampil di portal Orang Tua.', 'success');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Terjadi kesalahan saat mengunggah dokumen materi.', 'error');
    } finally {
      setSavingMaterial(false);
    }
  };

  // ── Word-like Rich Text Editor Modal Handlers ─────────────────────────────
  const openCreateEditorModal = () => {
    if (categories.length === 0) {
      showAlert(
        'Buat Kategori Dulu',
        'Silakan buat minimal 1 kategori materi terlebih dahulu sebelum membuat dokumen materi.',
        'warning'
      );
      return;
    }
    setEditingMaterialId(null);
    setEditingCreatedAt(null);
    setEditorTitle('');
    setEditorDesc('');
    setEditorCategoryId(
      selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0]?.id || ''
    );
    setEditorAllClasses(true);
    setEditorSelectedClasses([]);
    setEditorInitialHtml('<p>Assalamu\'alaikum warahmatullahi wabarakatuh.</p><p>Tulis isi materi pembelajaran di sini...</p>');
    setShowEditorModal(true);
  };

  const openEditEditorModal = (item: MaterialItem) => {
    setEditingMaterialId(item.id);
    setEditingCreatedAt(item.createdAt);
    setEditorTitle(item.title);
    setEditorDesc(item.description || '');
    setEditorCategoryId(item.categoryId || categories[0]?.id || '');

    const targets =
      item.targetClasses && item.targetClasses.length > 0
        ? item.targetClasses
        : item.className
          ? item.className.split(',').map((s) => s.trim().toUpperCase())
          : ['SEMUA'];

    if (targets.includes('SEMUA')) {
      setEditorAllClasses(true);
      setEditorSelectedClasses([]);
    } else {
      setEditorAllClasses(false);
      setEditorSelectedClasses(targets);
    }

    setEditorInitialHtml(item.contentHtml || '<p><br></p>');
    setShowEditorModal(true);
  };

  const saveEditorSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreEditorSelection = () => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const execEditorCmd = (cmd: string, value?: string) => {
    restoreEditorSelection();
    document.execCommand(cmd, false, value);
    saveEditorSelection();
  };

  const insertTabSpaces = () => {
    restoreEditorSelection();
    document.execCommand('insertHTML', false, '&nbsp;&nbsp;&nbsp;&nbsp;');
    saveEditorSelection();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      document.execCommand('insertHTML', false, '&nbsp;&nbsp;&nbsp;&nbsp;');
      saveEditorSelection();
    }
  };

  const insertArabicBlock = () => {
    editorRef.current?.focus();
    document.execCommand(
      'insertHTML',
      false,
      '<p dir="rtl" style="text-align:right; font-family: Amiri, serif; font-size: 1.4rem;">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</p><p><br></p>'
    );
  };

  const handleSaveEditorMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorTitle.trim() || !editorCategoryId) {
      showAlert('Data Belum Lengkap', 'Isi judul materi dan pilih kategori terlebih dahulu.', 'warning');
      return;
    }
    const target = resolveClassTarget(editorAllClasses, editorSelectedClasses);
    if (!target) {
      showAlert('Kelas Belum Dipilih', 'Pilih "Semua Kelas" atau minimal 1 kelas target.', 'warning');
      return;
    }

    const rawHtml = editorRef.current?.innerHTML || '';
    const plainText = (editorRef.current?.textContent || '').trim();
    if (!plainText) {
      showAlert('Isi Materi Kosong', 'Silakan tulis isi materi di halaman editor terlebih dahulu.', 'warning');
      return;
    }

    const cleanHtml = sanitizeMaterialHtml(rawHtml);
    const cat = categories.find((c) => c.id === editorCategoryId);
    setSavingEditor(true);
    try {
      const nowIso = new Date().toISOString();
      const id = editingMaterialId || `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload: Omit<MaterialItem, 'id'> = {
        title: editorTitle.trim(),
        description:
          editorDesc.trim() ||
          plainText.slice(0, 140) + (plainText.length > 140 ? '...' : ''),
        categoryId: editorCategoryId,
        categoryName: cat?.name || 'Umum',
        className: target.className,
        targetClasses: target.targetClasses,
        teacherId: currentUsername,
        teacherName,
        contentType: 'editor',
        contentHtml: cleanHtml,
        createdAt: editingCreatedAt || nowIso,
        updatedAt: nowIso,
      };

      await setDoc(doc(db, 'materials', id), payload);
      if (!editingMaterialId) {
        void sendPushNotification({
          title: `Materi Baru: ${payload.title}`,
          body: `Kategori ${payload.categoryName || 'Umum'} • Oleh ${payload.teacherName || 'Guru'}`,
          category: 'Materi',
          targetRole: 'parent',
        });
      }
      setShowEditorModal(false);
      showAlert(
        'Berhasil',
        editingMaterialId
          ? 'Materi berhasil diperbarui.'
          : 'Materi berhasil dibuat dengan kop surat otomatis dan tampil di portal Orang Tua.',
        'success'
      );
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Terjadi kesalahan saat menyimpan dokumen materi.', 'error');
    } finally {
      setSavingEditor(false);
    }
  };

  const handleDeleteMaterial = async (item: MaterialItem) => {
    const ok = await showConfirm(
      'Hapus Materi?',
      `Dokumen "${item.title}" akan dihapus permanen. Lanjutkan?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'materials', item.id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownloadMaterial = async (item: MaterialItem) => {
    if (isEditorMaterial(item)) {
      setDownloadingId(item.id);
      try {
        await exportMaterialToDocx(item);
      } catch (err) {
        console.error(err);
        showAlert('Gagal Unduh', 'Gagal mengekspor dokumen Word (.docx).', 'error');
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

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (selectedCategoryId !== 'ALL' && m.categoryId !== selectedCategoryId) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.categoryName.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
      );
    });
  }, [materials, selectedCategoryId, searchQuery]);

  const renderClassTargetPicker = (
    allClasses: boolean,
    setAllClasses: React.Dispatch<React.SetStateAction<boolean>>,
    selectedClasses: string[],
    setSelectedClasses: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (!isAdmin) {
      return (
        <div className="h-10 rounded-lg border border-slate-200 bg-slate-100 px-3 flex items-center text-sm font-bold text-slate-700">
          {teacherClass || '-'} (Kelas Anda)
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAllClasses(true);
              setSelectedClasses([]);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
              allClasses
                ? 'bg-[#5A29D6] text-white border-[#5A29D6] shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {allClasses && <Check className="w-3.5 h-3.5" />}
            Semua Kelas
          </button>
          {classesList.map((cls) => {
            const active = !allClasses && selectedClasses.includes(cls);
            return (
              <button
                key={cls}
                type="button"
                onClick={() =>
                  toggleClassSelection(cls, selectedClasses, setSelectedClasses, setAllClasses)
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5" />}
                {cls}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          {allClasses
            ? 'Materi akan tampil untuk seluruh kelas TPQ.'
            : selectedClasses.length > 0
              ? `Dipilih: ${selectedClasses.join(', ')}`
              : 'Pilih minimal 1 kelas atau klik "Semua Kelas".'}
        </p>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </span>
            Materi Pembelajaran TPQ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Buat materi langsung di aplikasi dengan kop surat otomatis, atau unggah dokumen untuk
            santri &amp; orang tua.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button
            onClick={openCreateEditorModal}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white font-semibold gap-2 shadow-sm cursor-pointer"
          >
            <FileEdit className="w-4 h-4" />
            Buat Materi (Editor)
          </Button>
          <Button
            variant="outline"
            onClick={openUploadModal}
            className="border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold gap-2 cursor-pointer"
          >
            <UploadCloud className="w-4 h-4 text-[#5A29D6]" />
            Upload File / Link
          </Button>
        </div>
      </div>

      {/* Sleek Category Filter Bar + Dedicated Category Manager Button */}
      <Card className="border-slate-200/80 shadow-xs bg-white rounded-2xl">
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-purple-100 text-[#5A29D6] flex items-center justify-center shrink-0">
                <Tag className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-extrabold text-xs sm:text-sm text-slate-900 leading-tight">
                  Kategori Materi
                </h2>
                <p className="text-[10px] text-slate-400">
                  {categories.length} kategori • {materials.length} total dokumen
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowCategoryManager(true)}
              className="h-8 px-3 rounded-xl border-purple-200 text-[#5A29D6] hover:bg-purple-50 text-xs font-extrabold gap-1.5 cursor-pointer shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Kelola Kategori
            </Button>
          </div>

          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedCategoryId('ALL')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                selectedCategoryId === 'ALL'
                  ? 'bg-[#5A29D6] text-white border-[#5A29D6] shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Semua ({materials.length})
            </button>
            {categories.map((cat) => {
              const count = materials.filter((m) => m.categoryId === cat.id).length;
              const active = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#5A29D6] text-white border-[#5A29D6] shadow-xs'
                      : 'bg-violet-50/70 text-[#2E0B85] border-violet-200 hover:bg-violet-100/70'
                  }`}
                >
                  {cat.name} <span className="opacity-70 ml-0.5">({count})</span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Dedicated Modal for Adding & Deleting Categories Safely */}
      {showCategoryManager && (
        <ModalPortal>
          <div
            onClick={() => setShowCategoryManager(false)}
            className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-purple-100 overflow-hidden"
            >
          <div className="bg-gradient-to-r from-[#2E0B85] to-[#5A29D6] px-5 py-4 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-300" />
              <h3 className="font-black text-sm">Kelola Kategori Materi</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowCategoryManager(false)}
              className="w-7 h-7 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <form onSubmit={handleCreateCategory} className="flex items-center gap-2">
              <Input
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Tambah kategori baru (mis. Tajwid)..."
                className="h-10 text-xs flex-1 rounded-xl"
              />
              <Button
                type="submit"
                disabled={savingCategory || !newCategoryName.trim()}
                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold gap-1.5 cursor-pointer shrink-0"
              >
                {savingCategory ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderPlus className="w-3.5 h-3.5" />
                )}
                Tambah
              </Button>
            </form>

            <div className="max-h-64 overflow-y-auto space-y-2 pr-0.5">
              {categories.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Belum ada kategori. Tambahkan kategori pertama di atas.
                </p>
              ) : (
                categories.map((cat) => {
                  const count = materials.filter((m) => m.categoryId === cat.id).length;
                  return (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-100"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-800 truncate">{cat.name}</p>
                        <p className="text-[10px] text-slate-400 font-semibold">
                          {count} dokumen materi
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition"
                        title="Hapus kategori"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari judul dokumen materi atau deskripsi..."
          className="pl-10 bg-white"
        />
      </div>

      {/* Materials Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-14 text-slate-500 gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
          <p className="text-sm font-medium">Memuat dokumen materi...</p>
        </div>
      ) : filteredMaterials.length === 0 ? (
        <Card className="border-dashed border-2 border-slate-200 bg-white/80">
          <CardContent className="py-14 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-violet-50 text-[#5A29D6] flex items-center justify-center mx-auto">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-800">Belum ada dokumen materi</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Buat kategori materi di atas, lalu klik &quot;Buat Materi (Editor)&quot; atau
              &quot;Upload File / Link&quot; untuk membagikan modul belajar ke santri.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button
                onClick={openCreateEditorModal}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat Materi Pertama
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMaterials.map((item) => {
            const editorDoc = isEditorMaterial(item);
            return (
              <Card
                key={item.id}
                className="border-slate-200/90 hover:border-[#5A29D6]/40 hover:shadow-md transition-all bg-white"
              >
                <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#5A29D6] bg-violet-50 px-2.5 py-0.5 rounded-full">
                        {item.categoryName}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md text-right max-w-[55%] truncate">
                        {formatMaterialClassLabel(item)}
                      </span>
                    </div>

                    <h3 className="font-extrabold text-base text-slate-900 leading-snug">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                    )}

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                      {editorDoc ? (
                        <>
                          <FileEdit className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate font-medium">
                            Dokumen Editor (Kop Surat Otomatis)
                          </span>
                        </>
                      ) : item.externalUrl ? (
                        <>
                          <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="truncate font-medium">Tautan Eksternal</span>
                        </>
                      ) : (
                        <>
                          <FileText className="w-3.5 h-3.5 text-[#5A29D6] shrink-0" />
                          <span className="truncate font-medium">{item.fileName || 'Dokumen'}</span>
                          {item.fileSize && (
                            <span className="text-slate-400 shrink-0">
                              ({formatFileSize(item.fileSize)})
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-1.5">
                    {editorDoc ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => setPreviewItem(item)}
                          className="h-8 bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-semibold gap-1.5 flex-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Baca / Cetak
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDownloadMaterial(item)}
                          disabled={downloadingId === item.id}
                          className="h-8 px-2.5 text-xs font-semibold gap-1 cursor-pointer"
                          title="Unduh Word (.docx)"
                        >
                          {downloadingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5 text-blue-600" />
                          )}
                          .docx
                        </Button>
                        <button
                          type="button"
                          onClick={() => openEditEditorModal(item)}
                          className="p-2 rounded-lg text-slate-400 hover:text-[#5A29D6] hover:bg-violet-50 cursor-pointer"
                          title="Edit materi"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleDownloadMaterial(item)}
                        className="h-8 bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-semibold gap-1.5 flex-1 cursor-pointer"
                      >
                        {item.externalUrl ? (
                          <>
                            <ExternalLink className="w-3.5 h-3.5" />
                            Buka Tautan
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            Unduh Dokumen
                          </>
                        )}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteMaterial(item)}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Hapus materi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Word-like Rich Text Editor Modal */}
      {showEditorModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={handleSaveEditorMaterial}
            className="bg-slate-100 rounded-2xl sm:rounded-3xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-100 text-[#5A29D6] flex items-center justify-center">
                  <FileEdit className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                    {editingMaterialId ? 'Edit Dokumen Materi' : 'Buat Dokumen Materi (Editor Word)'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Kop surat TPQ Nurul Karomah otomatis terpasang saat dibaca atau diunduh wali santri.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditorModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
              {/* Metadata Form */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Judul Materi *</Label>
                    <Input
                      value={editorTitle}
                      onChange={(e) => setEditorTitle(e.target.value)}
                      placeholder="Contoh: Hukum Bacaan Nun Mati & Tanwin"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">Kategori Materi *</Label>
                    <select
                      value={editorCategoryId}
                      onChange={(e) => setEditorCategoryId(e.target.value)}
                      className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">
                    Target Kelas {isAdmin ? '(Pilih Semua atau Beberapa Kelas)' : '(Otomatis Sesuai Kelas Guru)'}
                  </Label>
                  {renderClassTargetPicker(
                    editorAllClasses,
                    setEditorAllClasses,
                    editorSelectedClasses,
                    setEditorSelectedClasses
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-700">
                    Ringkasan Singkat (Opsional)
                  </Label>
                  <Input
                    value={editorDesc}
                    onChange={(e) => setEditorDesc(e.target.value)}
                    placeholder="Kosongkan agar otomatis diambil dari awal isi materi..."
                  />
                </div>
              </div>

              {/* Simple Word Toolbar */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1 sticky top-0 z-10">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('formatBlock', 'H1');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Judul Besar (H1)"
                  >
                    <Heading1 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('formatBlock', 'H2');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Subjudul (H2)"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('formatBlock', 'P');
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-slate-200/70 text-slate-700 text-xs font-bold cursor-pointer"
                    title="Teks Normal"
                  >
                    Normal
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <select
                    value={selectedFontFamily}
                    onMouseDown={saveEditorSelection}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedFontFamily(val);
                      execEditorCmd('fontName', val);
                    }}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    title="Pilih Jenis Font"
                  >
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Arial">Arial</option>
                    <option value="Georgia">Georgia</option>
                    <option value="Amiri">Amiri (Arab)</option>
                    <option value="Traditional Arabic">Traditional Arabic</option>
                    <option value="Courier New">Courier New</option>
                  </select>

                  <select
                    value={selectedFontSize}
                    onMouseDown={saveEditorSelection}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedFontSize(val);
                      execEditorCmd('fontSize', val);
                    }}
                    className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    title="Pilih Ukuran Font"
                  >
                    <option value="2">Kecil</option>
                    <option value="3">Normal</option>
                    <option value="4">Sedang</option>
                    <option value="5">Besar</option>
                    <option value="6">Sangat Besar</option>
                  </select>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('bold');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Tebal (Bold)"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('italic');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Miring (Italic)"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('underline');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Garis Bawah (Underline)"
                  >
                    <Underline className="w-4 h-4" />
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  {/* Text Color Swatches & Custom Picker */}
                  <div className="flex items-center gap-1" title="Warna Teks">
                    {[
                      { hex: '#0f172a', label: 'Hitam' },
                      { hex: '#dc2626', label: 'Merah' },
                      { hex: '#2563eb', label: 'Biru' },
                      { hex: '#16a34a', label: 'Hijau' },
                      { hex: '#7c3aed', label: 'Ungu' },
                      { hex: '#ea580c', label: 'Oranye' },
                    ].map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSelectedTextColor(c.hex);
                          execEditorCmd('foreColor', c.hex);
                        }}
                        title={`Warna Teks: ${c.label}`}
                        className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                          selectedTextColor.toLowerCase() === c.hex
                            ? 'ring-2 ring-offset-1 ring-[#5A29D6] border-white'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <label
                      onMouseDown={saveEditorSelection}
                      title="Pilih Warna Teks Kustom"
                      className="relative flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer ml-0.5"
                    >
                      <span
                        className="text-xs font-black leading-none"
                        style={{ color: selectedTextColor, borderBottom: `2.5px solid ${selectedTextColor}` }}
                      >
                        A
                      </span>
                      <input
                        type="color"
                        value={selectedTextColor}
                        onChange={(e) => {
                          const color = e.target.value;
                          setSelectedTextColor(color);
                          execEditorCmd('foreColor', color);
                        }}
                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertTabSpaces();
                    }}
                    className="px-2 py-1 rounded-lg hover:bg-slate-200/70 text-slate-700 text-xs font-bold border border-slate-200 bg-white cursor-pointer"
                    title="Sisipkan Tab (4 Spasi) — atau tekan tombol Tab"
                  >
                    Tab ⇥
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('insertUnorderedList');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Daftar Poin (Bullet)"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('insertOrderedList');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Daftar Bernomor"
                  >
                    <ListOrdered className="w-4 h-4" />
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('justifyLeft');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Rata Kiri"
                  >
                    <AlignLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('justifyCenter');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Rata Tengah"
                  >
                    <AlignCenter className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('justifyRight');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Rata Kanan"
                  >
                    <AlignRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('justifyFull');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                    title="Rata Kanan-Kiri"
                  >
                    <AlignJustify className="w-4 h-4" />
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertArabicBlock();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    title="Sisipkan Paragraf Arab (Kanan ke Kiri)"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    Teks Arab
                  </button>

                  <span className="w-px h-5 bg-slate-300 mx-1" />

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('undo');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                    title="Undo"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('redo');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                    title="Redo"
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      execEditorCmd('removeFormat');
                    }}
                    className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                    title="Hapus Format"
                  >
                    <RemoveFormatting className="w-4 h-4" />
                  </button>
                </div>

                {/* Virtual A4 Paper with Automatic Kop Surat */}
                <div className="p-4 sm:p-8 bg-slate-100/70">
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs max-w-3xl mx-auto p-5 sm:p-9 font-serif">
                    {kopHeader && (
                      <div className="flex items-center justify-between gap-3 pb-3 border-b-[3px] border-double border-slate-900 mb-5 select-none">
                        {kopHeader.leftLogoDataUrl ? (
                          <img
                            src={kopHeader.leftLogoDataUrl}
                            alt="Logo Kiri"
                            className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
                          />
                        ) : (
                          <div className="w-12 sm:w-14 shrink-0" />
                        )}
                        <div className="flex-1 text-center">
                          {kopHeader.lines.map((line, idx) => (
                            <div
                              key={idx}
                              className={
                                idx === kopHeader.lines.length - 1 && kopHeader.lines.length > 1
                                  ? 'text-[10px] sm:text-xs text-slate-600 mt-0.5'
                                  : 'text-xs sm:text-sm font-bold leading-snug text-slate-900'
                              }
                            >
                              {line}
                            </div>
                          ))}
                        </div>
                        {kopHeader.rightLogoDataUrl ? (
                          <img
                            src={kopHeader.rightLogoDataUrl}
                            alt="Logo Kanan"
                            className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
                          />
                        ) : (
                          <div className="w-12 sm:w-14 shrink-0" />
                        )}
                      </div>
                    )}

                    <div className="text-center mb-4 pb-2 border-b border-slate-200 select-none">
                      <p className="font-bold text-base sm:text-lg uppercase text-slate-900">
                        {editorTitle.trim() || 'JUDUL MATERI PEMBELAJARAN'}
                      </p>
                      <p className="text-[11px] text-slate-500 font-sans mt-0.5">
                        Pengajar: {teacherName}
                      </p>
                    </div>

                    <div
                      ref={editorRef}
                      contentEditable
                      suppressContentEditableWarning
                      onKeyDown={handleEditorKeyDown}
                      onMouseUp={saveEditorSelection}
                      onKeyUp={saveEditorSelection}
                      onBlur={saveEditorSelection}
                      className="materi-doc-content min-h-[260px] text-sm sm:text-[15px] leading-relaxed text-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowEditorModal(false)}
                className="cursor-pointer"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={savingEditor}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 cursor-pointer"
              >
                {savingEditor ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileEdit className="w-4 h-4" />
                )}
                {editingMaterialId ? 'Simpan Perubahan' : 'Simpan & Publikasikan'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Upload File / Link Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="font-extrabold text-slate-900 text-base">Upload Dokumen Materi</h3>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="p-5 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Kategori Materi *</Label>
                <select
                  value={uploadCategoryId}
                  onChange={(e) => setUploadCategoryId(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Target Kelas</Label>
                {renderClassTargetPicker(
                  uploadAllClasses,
                  setUploadAllClasses,
                  uploadSelectedClasses,
                  setUploadSelectedClasses
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Judul Dokumen Materi *</Label>
                <Input
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Contoh: Modul Hukum Bacaan Nun Mati & Tanwin"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">Deskripsi Singkat</Label>
                <textarea
                  rows={2}
                  value={uploadDesc}
                  onChange={(e) => setUploadDesc(e.target.value)}
                  placeholder="Catatan atau panduan belajar untuk santri..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex gap-2 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setUploadMode('file')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                      uploadMode === 'file' ? 'bg-white text-[#5A29D6] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Upload File (Maks 700 KB)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('link')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                      uploadMode === 'link' ? 'bg-white text-[#5A29D6] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Link / Google Drive
                  </button>
                </div>

                {uploadMode === 'file' ? (
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.jpg,.jpeg,.png"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-slate-300 hover:border-[#5A29D6] rounded-xl p-5 text-center transition-colors cursor-pointer bg-slate-50/70"
                    >
                      <UploadCloud className="w-7 h-7 text-[#5A29D6] mx-auto mb-1.5" />
                      {selectedFile ? (
                        <div className="text-xs">
                          <p className="font-bold text-slate-900">{selectedFile.name}</p>
                          <p className="text-emerald-600 font-semibold mt-0.5">
                            Siap diunggah ({formatFileSize(selectedFile.size)})
                          </p>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">
                          <p className="font-bold text-slate-700">Klik untuk pilih dokumen</p>
                          <p className="mt-0.5">PDF, Word, PowerPoint, atau Gambar (maks. 700 KB)</p>
                        </div>
                      )}
                    </button>
                  </div>
                ) : (
                  <Input
                    type="url"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowUploadModal(false)}
                  className="cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={savingMaterial}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 cursor-pointer"
                >
                  {savingMaterial ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  Simpan &amp; Publikasikan
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Reader & Export Modal */}
      <MaterialDocumentModal item={previewItem} onClose={() => setPreviewItem(null)} />
    </div>
  );
}
