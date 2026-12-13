import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import FormattedTextEditor from '@/components/FormattedTextEditor';
import SuratPreviewModal from '@/components/SuratPreviewModal';
import {
  LETTER_TEMPLATES,
  type LetterCategory,
  type LetterDocument,
  type LetterTemplatePreset,
  createLetterFromPreset,
  formatIndonesianLetterDate,
} from '@/lib/suratTypes';
import { exportLetterToDocx, printLetterToPdf } from '@/lib/suratExporter';
import {
  ArrowLeft,
  Calendar,
  Copy,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from '@/components/VadivamIcons';

async function compressSignaturePng(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 420;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar PNG.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca file tanda tangan.'));
    reader.readAsDataURL(file);
  });
}

export default function SuratManagement() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const currentUsername = userData?.username || 'admin';

  const [letters, setLetters] = useState<LetterDocument[]>([]);
  const [systemPrincipalName, setSystemPrincipalName] = useState('Kepala TPQ Nurul Karomah');
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // View & Editor State
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createdAtOrig, setCreatedAtOrig] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<LetterDocument, 'id' | 'createdAt' | 'updatedAt'>>(() =>
    createLetterFromPreset(LETTER_TEMPLATES[0], currentUsername, 1)
  );
  const [isSaving, setIsSaving] = useState(false);

  // Preview / Export
  const [previewLetter, setPreviewLetter] = useState<LetterDocument | null>(null);
  const [busyExportId, setBusyExportId] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    const unsub = onSnapshot(
      collection(db, 'letters'),
      (snap) => {
        const list: LetterDocument[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<LetterDocument, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setLetters(list);
        setIsLoading(false);
      },
      (err) => {
        console.error('Gagal memuat daftar surat:', err);
        setIsLoading(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'system'), (snap) => {
      if (snap.exists() && snap.data()?.principalName) {
        setSystemPrincipalName(String(snap.data().principalName));
      }
    });
    return () => unsub();
  }, []);

  const filteredLetters = useMemo(() => {
    return letters.filter((l) => {
      if (categoryFilter !== 'all' && l.category !== categoryFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (l.subject || '').toLowerCase().includes(q) ||
        (l.letterNumber || '').toLowerCase().includes(q) ||
        (l.recipientTitle || '').toLowerCase().includes(q)
      );
    });
  }, [letters, categoryFilter, searchQuery]);

  const handleStartFromPreset = (preset: LetterTemplatePreset) => {
    setEditingId(null);
    setCreatedAtOrig(null);
    const created = createLetterFromPreset(preset, currentUsername, letters.length + 1);
    setForm({
      ...created,
      signerName: systemPrincipalName || created.signerName,
    });
    setViewMode('editor');
  };

  const handleEditLetter = (letter: LetterDocument) => {
    setEditingId(letter.id);
    setCreatedAtOrig(letter.createdAt);
    setForm({
      category: letter.category,
      letterNumber: letter.letterNumber,
      attachment: letter.attachment,
      subject: letter.subject,
      city: letter.city,
      letterDate: letter.letterDate,
      recipientTitle: letter.recipientTitle,
      recipientPlace: letter.recipientPlace,
      body: letter.body,
      eventDetails: letter.eventDetails || {
        enabled: false,
        dayDate: '',
        time: '',
        location: '',
        agenda: '',
      },
      closingText: letter.closingText,
      signerRole: letter.signerRole,
      signerName: letter.signerName,
      ...(letter.signerSignaturePng ? { signerSignaturePng: letter.signerSignaturePng } : {}),
      secondarySignerEnabled: Boolean(letter.secondarySignerEnabled),
      secondarySignerRole: letter.secondarySignerRole || 'Sekretaris TPQ',
      secondarySignerName: letter.secondarySignerName || '',
      ...(letter.secondarySignerSignaturePng
        ? { secondarySignerSignaturePng: letter.secondarySignerSignaturePng }
        : {}),
      createdBy: letter.createdBy || currentUsername,
    });
    setViewMode('editor');
  };

  const handleDuplicateLetter = async (letter: LetterDocument) => {
    const newId = `surat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const rawCopy: Record<string, any> = {
      ...letter,
      subject: `${letter.subject} (Salinan)`,
      createdBy: currentUsername,
      createdAt: now,
      updatedAt: now,
    };
    const copy = Object.fromEntries(
      Object.entries(rawCopy).filter(([, v]) => v !== undefined)
    ) as Omit<LetterDocument, 'id'>;
    try {
      await setDoc(doc(db, 'letters', newId), copy);
      showAlert('Berhasil', 'Surat berhasil diduplikasi.', 'success');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menduplikasi surat.', 'error');
    }
  };

  const handleDeleteLetter = async (letter: LetterDocument) => {
    const ok = await showConfirm(
      'Hapus Surat?',
      `Surat "${letter.subject || letter.letterNumber}" akan dihapus permanen. Lanjutkan?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'letters', letter.id));
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menghapus surat.', 'error');
    }
  };

  const buildDraftDoc = (): LetterDocument => {
    const now = new Date().toISOString();
    return {
      id: editingId || `draft_${Date.now()}`,
      ...form,
      createdAt: createdAtOrig || now,
      updatedAt: now,
    };
  };

  const handleSaveLetter = async () => {
    if (!form.subject.trim()) {
      showAlert('Data Belum Lengkap', 'Mohon isi Perihal / Judul Surat terlebih dahulu.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const id = editingId || `surat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const rawPayload: Record<string, any> = {
        ...form,
        subject: form.subject.trim(),
        letterNumber: form.letterNumber.trim(),
        createdAt: createdAtOrig || now,
        updatedAt: now,
      };
      if (!rawPayload.signerSignaturePng) delete rawPayload.signerSignaturePng;
      if (!rawPayload.secondarySignerSignaturePng) delete rawPayload.secondarySignerSignaturePng;
      const payload = Object.fromEntries(
        Object.entries(rawPayload).filter(([, v]) => v !== undefined)
      ) as Omit<LetterDocument, 'id'>;
      await setDoc(doc(db, 'letters', id), payload);
      setEditingId(id);
      setCreatedAtOrig(payload.createdAt);
      showAlert('Tersimpan', 'Surat berhasil disimpan ke arsip surat.', 'success');
    } catch (err) {
      console.error('Gagal menyimpan surat:', err);
      showAlert('Gagal', 'Terjadi kesalahan saat menyimpan surat.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickExport = async (letter: LetterDocument, format: 'docx' | 'pdf') => {
    const key = `${letter.id}_${format}`;
    setBusyExportId(key);
    try {
      if (format === 'docx') {
        await exportLetterToDocx(letter);
      } else {
        await printLetterToPdf(letter);
      }
    } catch (err: any) {
      showAlert('Gagal Ekspor', err?.message || 'Gagal mengekspor surat.', 'error');
    } finally {
      setBusyExportId(null);
    }
  };

  // ============================================================================
  // RENDER: LIST VIEW
  // ============================================================================
  if (viewMode === 'list') {
    return (
      <div className="max-w-6xl mx-auto space-y-6 pb-10">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
                <FileSignature className="w-5 h-5" />
              </span>
              Buat Surat Resmi TPQ
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Buat surat pemberitahuan, undangan, keterangan, atau surat tugas dengan kop resmi
              otomatis dari <span className="font-semibold text-slate-700">format_surat.docx</span>.
            </p>
          </div>
          <Button
            onClick={() => handleStartFromPreset(LETTER_TEMPLATES[0])}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white font-semibold gap-2 shadow-sm cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Buat Surat Baru
          </Button>
        </div>

        {/* Quick Template Cards */}
        <div className="space-y-2.5">
          <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#5A29D6]" />
            Mulai Cepat dari Template Surat
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {LETTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => handleStartFromPreset(tpl)}
                className="text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-[#5A29D6] hover:shadow-md transition-all flex flex-col justify-between gap-2 cursor-pointer group"
              >
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-violet-50 text-[#5A29D6] group-hover:bg-[#5A29D6] group-hover:text-white transition-colors">
                    {tpl.category}
                  </span>
                  <h3 className="font-bold text-xs text-slate-900 mt-2 leading-snug">
                    {tpl.label}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{tpl.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari perihal, nomor surat, atau tujuan penerima..."
              className="pl-10 bg-white"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
          >
            <option value="all">Semua Kategori</option>
            <option value="Pemberitahuan">Pemberitahuan</option>
            <option value="Undangan">Undangan</option>
            <option value="Surat Keterangan">Surat Keterangan</option>
            <option value="Surat Tugas">Surat Tugas</option>
            <option value="Lainnya">Lainnya</option>
          </select>
        </div>

        {/* Letters Archive */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-14 text-slate-500 gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-sm font-medium">Memuat arsip surat...</p>
          </div>
        ) : filteredLetters.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200 bg-white/80">
            <CardContent className="py-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-violet-50 text-[#5A29D6] flex items-center justify-center mx-auto">
                <Mail className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800">
                {searchQuery ? 'Tidak ada surat yang cocok' : 'Belum ada surat tersimpan'}
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Pilih salah satu template di atas atau klik &quot;Buat Surat Baru&quot; untuk
                membuat surat resmi TPQ.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredLetters.map((letter) => (
              <Card
                key={letter.id}
                className="border-slate-200/90 hover:border-[#5A29D6]/40 hover:shadow-md transition-all bg-white"
              >
                <CardContent className="p-5 flex flex-col justify-between gap-4 h-full">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-[#5A29D6] bg-violet-50 px-2.5 py-0.5 rounded-full">
                        {letter.category}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-slate-500">
                        {letter.letterNumber || '-'}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                      {letter.subject || 'Tanpa Perihal'}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        Kepada: <strong className="text-slate-700">{letter.recipientTitle || '-'}</strong>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatIndonesianLetterDate(letter.letterDate)}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleEditLetter(letter)}
                        className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewLetter(letter)}
                        className="h-8 text-xs font-semibold gap-1.5 text-[#5A29D6] border-violet-200 hover:bg-violet-50 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Pratinjau
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportId === `${letter.id}_docx`}
                        onClick={() => handleQuickExport(letter, 'docx')}
                        className="h-8 text-xs font-semibold gap-1.5 text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer"
                      >
                        {busyExportId === `${letter.id}_docx` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        Word
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportId === `${letter.id}_pdf`}
                        onClick={() => handleQuickExport(letter, 'pdf')}
                        className="h-8 text-xs font-semibold gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                      >
                        {busyExportId === `${letter.id}_pdf` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Printer className="w-3.5 h-3.5" />
                        )}
                        PDF
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Duplikat surat"
                        onClick={() => handleDuplicateLetter(letter)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        title="Hapus surat"
                        onClick={() => handleDeleteLetter(letter)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <SuratPreviewModal letter={previewLetter} onClose={() => setPreviewLetter(null)} />
      </div>
    );
  }

  // ============================================================================
  // RENDER: EDITOR VIEW
  // ============================================================================
  const draftDoc = buildDraftDoc();

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-16">
      {/* Editor Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 px-4 md:px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setViewMode('list')}
            className="gap-1.5 bg-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali
          </Button>
          <div className="min-w-0">
            <h2 className="font-extrabold text-slate-900 text-base md:text-lg truncate">
              {editingId ? 'Edit Surat Resmi' : 'Buat Surat Resmi Baru'}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {form.category} • {form.letterNumber || 'Belum ada nomor'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPreviewLetter(draftDoc)}
            className="bg-white gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Pratinjau &amp; Cetak
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleQuickExport(draftDoc, 'docx')}
            disabled={busyExportId !== null}
            className="bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Word (.docx)
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleQuickExport(draftDoc, 'pdf')}
            disabled={busyExportId !== null}
            className="bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF
          </Button>
          <Button
            size="sm"
            onClick={handleSaveLetter}
            disabled={isSaving}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Surat
          </Button>
        </div>
      </div>

      {/* Metadata Card */}
      <Card className="border-slate-200 shadow-xs bg-white">
        <CardContent className="p-5 md:p-6 space-y-4">
          <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
            1. Kepala &amp; Identitas Surat
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Kategori Surat</Label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as LetterCategory })
                }
                className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800"
              >
                <option value="Pemberitahuan">Pemberitahuan</option>
                <option value="Undangan">Undangan</option>
                <option value="Surat Keterangan">Surat Keterangan</option>
                <option value="Surat Tugas">Surat Tugas</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Nomor Surat</Label>
              <Input
                value={form.letterNumber}
                onChange={(e) => setForm({ ...form, letterNumber: e.target.value })}
                placeholder="001/TPQ-NK/XII/2026"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Lampiran</Label>
              <Input
                value={form.attachment}
                onChange={(e) => setForm({ ...form, attachment: e.target.value })}
                placeholder="- atau 1 Berkas"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5 md:col-span-2">
              <Label className="font-bold text-slate-700">
                Perihal / Hal <span className="text-red-500">*</span>
              </Label>
              <Input
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Contoh: Undangan Pertemuan Wali Santri"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="font-bold text-slate-700">Kota</Label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="Bekasi"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="font-bold text-slate-700">Tanggal Surat</Label>
                <Input
                  type="date"
                  value={form.letterDate}
                  onChange={(e) => setForm({ ...form, letterDate: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Kepada Yth.</Label>
              <Input
                value={form.recipientTitle}
                onChange={(e) => setForm({ ...form, recipientTitle: e.target.value })}
                placeholder="Bapak/Ibu Orang Tua / Wali Santri"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Alamat Tujuan</Label>
              <Input
                value={form.recipientPlace}
                onChange={(e) => setForm({ ...form, recipientPlace: e.target.value })}
                placeholder="di Tempat"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Body & Event Details Card */}
      <Card className="border-slate-200 shadow-xs bg-white">
        <CardContent className="p-5 md:p-6 space-y-4">
          <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
            2. Isi Surat (Mendukung Bold, Italic, Underline &amp; Teks Arab)
          </h3>

          <div className="space-y-1.5">
            <Label className="font-bold text-slate-700">Paragraf Pembuka &amp; Isi Pokok</Label>
            <FormattedTextEditor
              multiline
              value={form.body}
              onChange={(val) => setForm({ ...form, body: val })}
              placeholder="Tulis salam pembuka dan isi pokok surat..."
              editorClassName="min-h-[150px]"
            />
          </div>

          {/* Optional Event Details */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.eventDetails.enabled}
                onChange={(e) =>
                  setForm({
                    ...form,
                    eventDetails: { ...form.eventDetails, enabled: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#5A29D6]"
              />
              <span className="text-xs font-extrabold text-slate-800 uppercase">
                Sertakan Blok Rincian Kegiatan / Jadwal (Hari, Waktu, Tempat, Acara)
              </span>
            </label>

            {form.eventDetails.enabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600">Hari / Tanggal</Label>
                  <Input
                    value={form.eventDetails.dayDate}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        eventDetails: { ...form.eventDetails, dayDate: e.target.value },
                      })
                    }
                    placeholder="Minggu, 20 Desember 2026"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600">Waktu</Label>
                  <Input
                    value={form.eventDetails.time}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        eventDetails: { ...form.eventDetails, time: e.target.value },
                      })
                    }
                    placeholder="08.30 WIB s.d. Selesai"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600">Tempat</Label>
                  <Input
                    value={form.eventDetails.location}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        eventDetails: { ...form.eventDetails, location: e.target.value },
                      })
                    }
                    placeholder="Aula TPQ Nurul Karomah"
                    className="bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600">Acara / Agenda</Label>
                  <Input
                    value={form.eventDetails.agenda}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        eventDetails: { ...form.eventDetails, agenda: e.target.value },
                      })
                    }
                    placeholder="Rapat Wali Santri"
                    className="bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="font-bold text-slate-700">Paragraf &amp; Salam Penutup</Label>
            <FormattedTextEditor
              multiline
              value={form.closingText}
              onChange={(val) => setForm({ ...form, closingText: val })}
              placeholder="Tulis kalimat penutup dan Wassalamu'alaikum..."
              editorClassName="min-h-[90px]"
            />
          </div>
        </CardContent>
      </Card>

      {/* Signer Card */}
      <Card className="border-slate-200 shadow-xs bg-white">
        <CardContent className="p-5 md:p-6 space-y-4">
          <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
            3. Penandatangan Surat
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Jabatan Penandatangan Utama</Label>
              <Input
                value={form.signerRole}
                onChange={(e) => setForm({ ...form, signerRole: e.target.value })}
                placeholder="Kepala TPQ Nurul Karomah"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700">Nama Penandatangan Utama</Label>
              <Input
                value={form.signerName}
                onChange={(e) => setForm({ ...form, signerName: e.target.value })}
                placeholder="Nama lengkap penandatangan"
              />
            </div>
          </div>

          {/* Digital Signature PNG Utama */}
          <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <Label className="text-xs font-bold text-slate-700">
              Tanda Tangan Digital Utama (Format PNG Transparan, Opsional)
            </Label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#5A29D6] text-xs font-bold text-slate-700 cursor-pointer shadow-2xs transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#5A29D6]" />
                <span>{form.signerSignaturePng ? 'Ganti File PNG' : 'Upload TTD (.png)'}</span>
                <input
                  type="file"
                  accept="image/png,.png"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (!f.type.includes('png') && !f.name.toLowerCase().endsWith('.png')) {
                      showAlert('Format Tidak Sesuai', 'Harap pilih file gambar berformat .PNG.', 'warning');
                      return;
                    }
                    try {
                      const dataUrl = await compressSignaturePng(f);
                      setForm((prev) => ({ ...prev, signerSignaturePng: dataUrl }));
                    } catch (err: any) {
                      showAlert('Gagal', err?.message || 'Gagal memuat tanda tangan.', 'error');
                    }
                  }}
                />
              </label>

              {form.signerSignaturePng && (
                <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                  <img
                    src={form.signerSignaturePng}
                    alt="TTD Utama"
                    className="h-10 w-auto max-w-[120px] object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, signerSignaturePng: undefined }))}
                    className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="Hapus Tanda Tangan"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.secondarySignerEnabled}
              onChange={(e) =>
                setForm({ ...form, secondarySignerEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-[#5A29D6]"
            />
            <span className="text-xs font-bold text-slate-700">
              Tambahkan Penandatangan Kedua (Kolom Kiri — Mengetahui)
            </span>
          </label>

          {form.secondarySignerEnabled && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Jabatan Penandatangan Kedua</Label>
                  <Input
                    value={form.secondarySignerRole}
                    onChange={(e) => setForm({ ...form, secondarySignerRole: e.target.value })}
                    placeholder="Sekretaris / Ketua Panitia"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Nama Penandatangan Kedua</Label>
                  <Input
                    value={form.secondarySignerName}
                    onChange={(e) => setForm({ ...form, secondarySignerName: e.target.value })}
                    placeholder="Nama lengkap"
                  />
                </div>
              </div>

              <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <Label className="text-xs font-bold text-slate-700">
                  Tanda Tangan Digital Kedua (Format PNG, Opsional)
                </Label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#5A29D6] text-xs font-bold text-slate-700 cursor-pointer shadow-2xs transition-colors">
                    <Upload className="w-3.5 h-3.5 text-[#5A29D6]" />
                    <span>{form.secondarySignerSignaturePng ? 'Ganti File PNG' : 'Upload TTD Kedua (.png)'}</span>
                    <input
                      type="file"
                      accept="image/png,.png"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        if (!f.type.includes('png') && !f.name.toLowerCase().endsWith('.png')) {
                          showAlert('Format Tidak Sesuai', 'Harap pilih file gambar berformat .PNG.', 'warning');
                          return;
                        }
                        try {
                          const dataUrl = await compressSignaturePng(f);
                          setForm((prev) => ({ ...prev, secondarySignerSignaturePng: dataUrl }));
                        } catch (err: any) {
                          showAlert('Gagal', err?.message || 'Gagal memuat tanda tangan.', 'error');
                        }
                      }}
                    />
                  </label>

                  {form.secondarySignerSignaturePng && (
                    <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                      <img
                        src={form.secondarySignerSignaturePng}
                        alt="TTD Kedua"
                        className="h-10 w-auto max-w-[120px] object-contain"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, secondarySignerSignaturePng: undefined }))
                        }
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="Hapus Tanda Tangan Kedua"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button
              onClick={handleSaveLetter}
              disabled={isSaving}
              className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-2 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Simpan Surat
            </Button>
          </div>
        </CardContent>
      </Card>

      <SuratPreviewModal letter={previewLetter} onClose={() => setPreviewLetter(null)} />
    </div>
  );
}
