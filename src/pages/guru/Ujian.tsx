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
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ExamPreviewModal from '@/components/ExamPreviewModal';
import FormattedTextEditor from '@/components/FormattedTextEditor';
import {
  DEFAULT_EXAM_METADATA,
  DEFAULT_INSTRUCTIONS,
  type EssayQuestion,
  type ExamDocument,
  type ExamMetadata,
  type ExamPeriod,
  type MultipleChoiceQuestion,
  OPTION_LETTERS,
  type PgOptionCount,
  compressQuestionImage,
  createEmptyEssay,
  createEmptyMcq,
  findRunningExamPeriod,
  formatIndonesianDate,
  getExamPeriodStatus,
  getLocalTodayDateString,
  shouldUseRtlParagraph,
  shuffleMcqOptions,
} from '@/lib/examTypes';
import {
  type ExportMode,
  exportExamToDocx,
  printExamToPdf,
} from '@/lib/examExporter';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  ImagePlus,
  KeyRound,
  Languages,
  ListChecks,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Power,
  Printer,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  Trash2,
  User,
  X,
} from '@/components/VadivamIcons';

const SUBJECT_SUGGESTIONS = [
  'Fiqih',
  'Tajwid',
  'Aqidah Akhlak',
  "Al-Qur'an Hadits",
  'Bahasa Arab',
  'SKI',
  'Doa Harian & Hafalan',
  'Khat / Menulis Arab',
];

const EXAM_TITLE_PRESETS = [
  'UJIAN TENGAH SEMESTER (UTS)',
  'UJIAN AKHIR SEMESTER (UAS)',
  'UJIAN HARIAN',
  'UJIAN KENAIKAN JILID',
];

export default function UjianPage() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();

  const isAdmin = userData?.role === 'admin';
  const currentUsername = userData?.username || '';

  const [teacherName, setTeacherName] = useState<string>(currentUsername || 'Guru TPQ');
  const [teacherClassName, setTeacherClassName] = useState<string>('');
  const [systemAcademicYear, setSystemAcademicYear] = useState<string>(DEFAULT_EXAM_METADATA.academicYear);
  const [allTeachersList, setAllTeachersList] = useState<{ id: string; name: string; className: string }[]>([]);
  const [exams, setExams] = useState<ExamDocument[]>([]);
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);
  const [isLoadingPeriods, setIsLoadingPeriods] = useState(true);
  const [showPeriodForm, setShowPeriodForm] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [periodForm, setPeriodForm] = useState<{
    title: string;
    semester: 'Ganjil' | 'Genap';
    academicYear: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    notes: string;
  }>({
    title: 'UJIAN TENGAH SEMESTER (UTS)',
    semester: 'Ganjil',
    academicYear: '2025/2026',
    startDate: getLocalTodayDateString(),
    endDate: getLocalTodayDateString(),
    isActive: true,
    notes: '',
  });
  const [isSavingPeriod, setIsSavingPeriod] = useState(false);
  const [classOptions, setClassOptions] = useState<string[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);

  // List view filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState('all');
  const [selectedPeriodFilter, setSelectedPeriodFilter] = useState<string>('');

  // Import from another period modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSourcePeriodId, setImportSourcePeriodId] = useState<string>('');
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(new Set());
  const [isImportingExams, setIsImportingExams] = useState(false);

  // Editor state
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOwner, setEditingOwner] = useState<{ id: string; name: string }>({
    id: currentUsername,
    name: currentUsername,
  });
  const [createdAtOriginal, setCreatedAtOriginal] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<ExamMetadata>(DEFAULT_EXAM_METADATA);
  const [multipleChoice, setMultipleChoice] = useState<MultipleChoiceQuestion[]>([]);
  const [essays, setEssays] = useState<EssayQuestion[]>([]);
  const [activeEditorTab, setActiveEditorTab] = useState<'info' | 'pg' | 'essay'>('info');
  const [isSaving, setIsSaving] = useState(false);

  // Preview & export state
  const [previewExam, setPreviewExam] = useState<ExamDocument | null>(null);
  const [previewMode, setPreviewMode] = useState<ExportMode>('questions');
  const [busyExportId, setBusyExportId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImageTarget = useRef<{ type: 'pg' | 'essay'; id: string } | null>(null);

  // Load teacher display name & assigned class (or all teachers for Admin)
  useEffect(() => {
    if (!currentUsername) return;
    if (isAdmin) {
      setTeacherName(currentUsername || 'Admin');
      getDocs(collection(db, 'teachers'))
        .then((snap) => {
          const list = snap.docs
            .map((d) => ({
              id: d.id,
              name: String(d.data()?.name || d.id),
              className: String(d.data()?.className || ''),
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setAllTeachersList(list);
        })
        .catch(() => {});
      return;
    }
    getDoc(doc(db, 'teachers', currentUsername))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data?.name) setTeacherName(data.name);
          if (data?.className) setTeacherClassName(data.className);
        }
      })
      .catch(() => {});
  }, [currentUsername, isAdmin]);

  // Load classes for suggestions
  useEffect(() => {
    getDocs(collection(db, 'classes'))
      .then((snap) => {
        const names = snap.docs
          .map((d) => String(d.data()?.name || '').trim())
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b));
        setClassOptions(Array.from(new Set(names)));
      })
      .catch(() => {});
  }, []);

  // Realtime subscription to exams collection
  useEffect(() => {
    if (!currentUsername) return;
    setIsLoadingList(true);
    const examsCol = collection(db, 'exams');
    const q = isAdmin
      ? query(examsCol)
      : query(examsCol, where('teacherId', '==', currentUsername));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ExamDocument[] = snap.docs.map((d) => {
          const data = d.data() as Omit<ExamDocument, 'id'>;
          return {
            ...data,
            id: d.id,
            metadata: { ...DEFAULT_EXAM_METADATA, ...(data.metadata || {}) },
            multipleChoice: Array.isArray(data.multipleChoice) ? data.multipleChoice : [],
            essays: Array.isArray(data.essays) ? data.essays : [],
          };
        });
        list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setExams(list);
        setIsLoadingList(false);
      },
      (err) => {
        console.error('Gagal memuat daftar ujian:', err);
        setIsLoadingList(false);
      }
    );

    return () => unsub();
  }, [currentUsername, isAdmin]);

  // Realtime subscription to exam_periods
  useEffect(() => {
    setIsLoadingPeriods(true);
    const unsub = onSnapshot(
      collection(db, 'exam_periods'),
      (snap) => {
        const list: ExamPeriod[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<ExamPeriod, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
        setExamPeriods(list);
        setIsLoadingPeriods(false);
      },
      (err) => {
        console.error('Gagal memuat periode ujian:', err);
        setIsLoadingPeriods(false);
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to universal system settings (Tahun Ajaran)
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'system'), (snap) => {
      if (snap.exists()) {
        const yr = snap.data()?.academicYear;
        if (yr) setSystemAcademicYear(String(yr));
      }
    });
    return () => unsub();
  }, []);

  const todayDateStr = getLocalTodayDateString();
  const runningPeriod = useMemo(
    () => findRunningExamPeriod(examPeriods, todayDateStr),
    [examPeriods, todayDateStr]
  );
  const upcomingPeriod = useMemo(
    () =>
      examPeriods
        .filter((p) => getExamPeriodStatus(p, todayDateStr) === 'upcoming')
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] || null,
    [examPeriods, todayDateStr]
  );
  const canManageExams = isAdmin || Boolean(runningPeriod);

  // Auto-select running period (or latest period) on initial load
  useEffect(() => {
    if (selectedPeriodFilter) return;
    if (runningPeriod) {
      setSelectedPeriodFilter(runningPeriod.id);
    } else if (examPeriods.length > 0) {
      setSelectedPeriodFilter(examPeriods[0].id);
    } else if (!isLoadingPeriods) {
      setSelectedPeriodFilter('all');
    }
  }, [runningPeriod, examPeriods, isLoadingPeriods, selectedPeriodFilter]);

  const activeSelectedPeriod = useMemo(
    () => examPeriods.find((p) => p.id === selectedPeriodFilter) || runningPeriod || null,
    [examPeriods, selectedPeriodFilter, runningPeriod]
  );

  const teacherFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    exams.forEach((e) => {
      if (e.teacherId) map.set(e.teacherId, e.teacherName || e.teacherId);
    });
    return Array.from(map.entries());
  }, [exams]);

  const periodScopedExams = useMemo(() => {
    if (!selectedPeriodFilter || selectedPeriodFilter === 'all') return exams;
    if (selectedPeriodFilter === 'unassigned') {
      return exams.filter((e) => !e.periodId);
    }
    return exams.filter((e) => e.periodId === selectedPeriodFilter);
  }, [exams, selectedPeriodFilter]);

  const filteredExams = useMemo(() => {
    return periodScopedExams.filter((exam) => {
      if (isAdmin && selectedTeacherFilter !== 'all' && exam.teacherId !== selectedTeacherFilter) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        exam.metadata.title.toLowerCase().includes(q) ||
        exam.metadata.subject.toLowerCase().includes(q) ||
        exam.metadata.className.toLowerCase().includes(q) ||
        (exam.teacherName || '').toLowerCase().includes(q)
      );
    });
  }, [periodScopedExams, isAdmin, selectedTeacherFilter, searchQuery]);

  const totalStats = useMemo(() => {
    const pg = periodScopedExams.reduce((acc, e) => acc + e.multipleChoice.length, 0);
    const essay = periodScopedExams.reduce((acc, e) => acc + e.essays.length, 0);
    return { count: periodScopedExams.length, pg, essay };
  }, [periodScopedExams]);

  const buildCurrentDraftDoc = (): ExamDocument => {
    const now = new Date().toISOString();
    return {
      id: editingId || `draft_${Date.now()}`,
      teacherId: editingOwner.id || currentUsername,
      teacherName: editingOwner.name || teacherName,
      metadata,
      multipleChoice,
      essays,
      createdAt: createdAtOriginal || now,
      updatedAt: now,
    };
  };

  const handleOpenNewPeriodForm = () => {
    const today = getLocalTodayDateString();
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const nextWeekStr = `${nextWeek.getFullYear()}-${String(nextWeek.getMonth() + 1).padStart(2, '0')}-${String(nextWeek.getDate()).padStart(2, '0')}`;
    setEditingPeriodId(null);
    setPeriodForm({
      title: 'UJIAN TENGAH SEMESTER (UTS)',
      semester: 'Ganjil',
      academicYear: systemAcademicYear,
      startDate: today,
      endDate: nextWeekStr,
      isActive: true,
      notes: '',
    });
    setShowPeriodForm(true);
  };

  const handleEditPeriod = (p: ExamPeriod) => {
    setEditingPeriodId(p.id);
    setPeriodForm({
      title: p.title,
      semester: p.semester || 'Ganjil',
      academicYear: p.academicYear || '2025/2026',
      startDate: p.startDate,
      endDate: p.endDate,
      isActive: p.isActive,
      notes: p.notes || '',
    });
    setShowPeriodForm(true);
  };

  const handleSavePeriod = async () => {
    if (!isAdmin) return;
    if (!periodForm.title.trim() || !periodForm.startDate || !periodForm.endDate) {
      showAlert('Data Belum Lengkap', 'Isi nama periode, tanggal mulai, dan tanggal selesai.', 'warning');
      return;
    }
    if (periodForm.endDate < periodForm.startDate) {
      showAlert('Tanggal Tidak Valid', 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.', 'warning');
      return;
    }
    setIsSavingPeriod(true);
    try {
      const id = editingPeriodId || `period_${Date.now()}`;
      const now = new Date().toISOString();
      const existing = editingPeriodId ? examPeriods.find((x) => x.id === editingPeriodId) : null;
      const payload: Omit<ExamPeriod, 'id'> = {
        title: periodForm.title.trim(),
        semester: periodForm.semester,
        academicYear: periodForm.academicYear.trim() || '2025/2026',
        startDate: periodForm.startDate,
        endDate: periodForm.endDate,
        isActive: periodForm.isActive,
        notes: periodForm.notes.trim(),
        createdBy: existing?.createdBy || currentUsername,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await setDoc(doc(db, 'exam_periods', id), payload);
      setShowPeriodForm(false);
      setEditingPeriodId(null);
      showAlert('Berhasil', 'Periode ujian berhasil disimpan.', 'success');
    } catch (err) {
      console.error('Error saving exam period:', err);
      showAlert('Gagal', 'Gagal menyimpan periode ujian.', 'error');
    } finally {
      setIsSavingPeriod(false);
    }
  };

  const handleTogglePeriodActive = async (p: ExamPeriod) => {
    if (!isAdmin) return;
    try {
      await setDoc(
        doc(db, 'exam_periods', p.id),
        { ...p, isActive: !p.isActive, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal mengubah status periode ujian.', 'error');
    }
  };

  const handleDeletePeriod = async (p: ExamPeriod) => {
    if (!isAdmin) return;
    const ok = await showConfirm(
      'Hapus Periode Ujian?',
      `Periode "${p.title}" akan dihapus. Lanjutkan?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'exam_periods', p.id));
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menghapus periode ujian.', 'error');
    }
  };

  const handleCreateNew = () => {
    if (!canManageExams) {
      showAlert(
        'Fitur Ujian Belum Aktif',
        'Admin belum membuka periode ujian. Pembuatan soal hanya aktif selama periode ujian berjalan.',
        'warning'
      );
      return;
    }
    const targetPeriod = activeSelectedPeriod || runningPeriod;
    setEditingId(null);
    setEditingOwner({ id: currentUsername, name: isAdmin ? '' : teacherName });
    setCreatedAtOriginal(null);
    setMetadata({
      ...DEFAULT_EXAM_METADATA,
      title: targetPeriod?.title || DEFAULT_EXAM_METADATA.title,
      academicYear: targetPeriod?.academicYear || systemAcademicYear,
      className: isAdmin ? '' : teacherClassName,
      examDate: new Date().toISOString().split('T')[0],
    });
    setMultipleChoice([createEmptyMcq(4)]);
    setEssays([createEmptyEssay()]);
    setActiveEditorTab('info');
    setViewMode('editor');
  };

  const handleEditExam = (exam: ExamDocument) => {
    if (!canManageExams) {
      showAlert(
        'Fitur Ujian Tidak Aktif',
        'Periode ujian sedang tidak berjalan. Anda tidak dapat mengedit soal saat ini.',
        'warning'
      );
      return;
    }
    setEditingId(exam.id);
    setEditingOwner({ id: exam.teacherId, name: exam.teacherName });
    setCreatedAtOriginal(exam.createdAt);
    setMetadata({
      ...DEFAULT_EXAM_METADATA,
      ...exam.metadata,
      className: isAdmin ? exam.metadata.className : (teacherClassName || exam.metadata.className),
    });
    setMultipleChoice(exam.multipleChoice.map((q) => ({ ...q, options: [...q.options] })));
    setEssays(exam.essays.map((q) => ({ ...q })));
    setActiveEditorTab('info');
    setViewMode('editor');
  };

  const handleDuplicateExam = async (exam: ExamDocument) => {
    if (!canManageExams) {
      showAlert(
        'Fitur Ujian Tidak Aktif',
        'Periode ujian sedang tidak berjalan. Duplikasi soal hanya aktif selama periode ujian.',
        'warning'
      );
      return;
    }
    const newId = `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const copyDoc: Omit<ExamDocument, 'id'> = {
      teacherId: currentUsername,
      teacherName,
      metadata: {
        ...exam.metadata,
        subject: `${exam.metadata.subject} (Salinan)`,
      },
      multipleChoice: exam.multipleChoice.map((q) => ({
        ...q,
        id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        options: [...q.options],
      })),
      essays: exam.essays.map((q) => ({
        ...q,
        id: `es_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      })),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'exams', newId), copyDoc);
      showAlert('Berhasil', 'Paket soal berhasil diduplikasi.', 'success');
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menduplikasi paket soal.', 'error');
    }
  };

  // Import exams from another period
  const targetImportPeriod = useMemo(() => {
    if (isAdmin && activeSelectedPeriod) return activeSelectedPeriod;
    return runningPeriod || activeSelectedPeriod;
  }, [isAdmin, activeSelectedPeriod, runningPeriod]);

  const importSourceOptions = useMemo(() => {
    const opts: { id: string; label: string }[] = [];
    examPeriods.forEach((p) => {
      if (!targetImportPeriod || p.id !== targetImportPeriod.id) {
        opts.push({
          id: p.id,
          label: `${p.title} (${p.semester} ${p.academicYear})`,
        });
      }
    });
    if (exams.some((e) => !e.periodId)) {
      opts.push({ id: 'unassigned', label: 'Arsip Lama / Tanpa Periode' });
    }
    return opts;
  }, [examPeriods, exams, targetImportPeriod]);

  const importCandidateExams = useMemo(() => {
    if (!importSourcePeriodId) return [];
    if (importSourcePeriodId === 'unassigned') {
      return exams.filter((e) => !e.periodId);
    }
    return exams.filter((e) => e.periodId === importSourcePeriodId);
  }, [exams, importSourcePeriodId]);

  const handleOpenImportModal = () => {
    if (!canManageExams) return;
    const firstSource = importSourceOptions[0]?.id || '';
    setImportSourcePeriodId(firstSource);
    setSelectedImportIds(new Set());
    setShowImportModal(true);
  };

  const toggleImportItem = (id: string) => {
    setSelectedImportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    if (selectedImportIds.size === 0) {
      showAlert('Pilih Soal', 'Centang minimal satu paket soal untuk diimport.', 'warning');
      return;
    }
    setIsImportingExams(true);
    try {
      const now = new Date().toISOString();
      const today = getLocalTodayDateString();
      const targetList = importCandidateExams.filter((e) => selectedImportIds.has(e.id));

      for (const src of targetList) {
        const newId = `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const cloned: Omit<ExamDocument, 'id'> = {
          teacherId: isAdmin ? src.teacherId : currentUsername,
          teacherName: isAdmin ? src.teacherName : teacherName,
          ...(targetImportPeriod ? { periodId: targetImportPeriod.id } : {}),
          metadata: {
            ...src.metadata,
            title: targetImportPeriod?.title || src.metadata.title,
            academicYear: targetImportPeriod?.academicYear || src.metadata.academicYear,
            className: isAdmin ? src.metadata.className : (teacherClassName || src.metadata.className),
            examDate: today,
          },
          multipleChoice: src.multipleChoice.map((q) => ({
            ...q,
            id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            options: [...q.options],
          })),
          essays: src.essays.map((q) => ({
            ...q,
            id: `es_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          })),
          createdAt: now,
          updatedAt: now,
        };
        await setDoc(doc(db, 'exams', newId), cloned);
      }

      if (targetImportPeriod) {
        setSelectedPeriodFilter(targetImportPeriod.id);
      }
      setShowImportModal(false);
      showAlert(
        'Import Berhasil',
        `${targetList.length} paket soal berhasil diimport ke periode ${targetImportPeriod?.title || 'aktif'}.`,
        'success'
      );
    } catch (err) {
      console.error('Gagal mengimport soal:', err);
      showAlert('Gagal Import', 'Terjadi kesalahan saat mengimport soal.', 'error');
    } finally {
      setIsImportingExams(false);
    }
  };

  const handleDeleteExam = async (exam: ExamDocument) => {
    if (!canManageExams) {
      showAlert(
        'Fitur Ujian Tidak Aktif',
        'Periode ujian sedang tidak berjalan. Penghapusan soal dinonaktifkan di luar periode ujian.',
        'warning'
      );
      return;
    }
    const ok = await showConfirm(
      'Hapus Paket Ujian?',
      `Soal "${exam.metadata.subject || exam.metadata.title}" akan dihapus permanen. Lanjutkan?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'exams', exam.id));
    } catch (err) {
      console.error(err);
      showAlert('Gagal', 'Gagal menghapus paket ujian.', 'error');
    }
  };

  const handleSaveExam = async () => {
    if (!canManageExams) {
      showAlert(
        'Periode Ujian Berakhir',
        'Periode ujian sudah tidak aktif. Perubahan tidak dapat disimpan.',
        'warning'
      );
      return;
    }
    if (!metadata.subject.trim()) {
      setActiveEditorTab('info');
      showAlert('Data Belum Lengkap', 'Mohon isi Nama Mata Pelajaran terlebih dahulu.', 'warning');
      return;
    }
    if (multipleChoice.length === 0 && essays.length === 0) {
      showAlert('Soal Kosong', 'Tambahkan minimal 1 soal Pilihan Ganda atau Essay.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const id = editingId || `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const existingDoc = editingId ? exams.find((x) => x.id === editingId) : null;
      const resolvedPeriodId =
        existingDoc?.periodId ||
        (selectedPeriodFilter &&
        selectedPeriodFilter !== 'all' &&
        selectedPeriodFilter !== 'unassigned'
          ? selectedPeriodFilter
          : runningPeriod?.id);

      const payload: Omit<ExamDocument, 'id'> = {
        teacherId: editingId ? editingOwner.id : currentUsername,
        teacherName: isAdmin
          ? (editingOwner.name.trim() || teacherName)
          : teacherName,
        ...(resolvedPeriodId ? { periodId: resolvedPeriodId } : {}),
        metadata: {
          ...metadata,
          title: metadata.title.trim() || 'LEMBAR SOAL UJIAN',
          subject: metadata.subject.trim(),
          className: isAdmin
            ? metadata.className.trim()
            : (teacherClassName || metadata.className.trim()),
        },
        multipleChoice,
        essays,
        createdAt: createdAtOriginal || now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'exams', id), payload);
      setEditingId(id);
      setCreatedAtOriginal(payload.createdAt);
      showAlert('Tersimpan', 'Form ujian berhasil disimpan ke database.', 'success');
    } catch (err: any) {
      console.error('Error saving exam:', err);
      showAlert(
        'Gagal Menyimpan',
        err?.message?.includes('exceeds the maximum')
          ? 'Ukuran gambar pada soal terlalu besar untuk 1 dokumen. Kurangi jumlah gambar atau gunakan gambar lebih kecil.'
          : 'Terjadi kesalahan saat menyimpan ujian.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickExport = async (
    exam: ExamDocument,
    format: 'docx' | 'pdf',
    mode: ExportMode = 'questions'
  ) => {
    const key = `${exam.id}_${format}_${mode}`;
    setBusyExportId(key);
    try {
      if (format === 'docx') {
        await exportExamToDocx(exam, mode);
      } else {
        await printExamToPdf(exam, mode);
      }
    } catch (err: any) {
      showAlert('Gagal Ekspor', err?.message || 'Gagal membuat dokumen ujian.', 'error');
    } finally {
      setBusyExportId(null);
    }
  };

  // Update PG option count (A-C, A-D, A-E)
  const handlePgOptionCountChange = (count: PgOptionCount) => {
    setMetadata((prev) => ({ ...prev, pgOptionCount: count }));
    setMultipleChoice((prev) =>
      prev.map((q) => {
        const nextOpts = Array.from({ length: count }, (_, idx) => q.options[idx] || '');
        const nextCorrect = q.correctAnswer >= count ? -1 : q.correctAnswer;
        return { ...q, options: nextOpts, correctAnswer: nextCorrect };
      })
    );
  };

  // Multiple Choice handlers
  const addMcq = () => {
    setMultipleChoice((prev) => [...prev, createEmptyMcq(metadata.pgOptionCount)]);
  };

  const updateMcq = (id: string, patch: Partial<MultipleChoiceQuestion>) => {
    setMultipleChoice((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const updateMcqOption = (id: string, optIdx: number, val: string) => {
    setMultipleChoice((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const next = [...q.options];
        next[optIdx] = val;
        return { ...q, options: next };
      })
    );
  };

  const moveMcq = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= multipleChoice.length) return;
    setMultipleChoice((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeMcq = (id: string) => {
    setMultipleChoice((prev) => prev.filter((q) => q.id !== id));
  };

  const shuffleSingleMcq = (id: string) => {
    setMultipleChoice((prev) =>
      prev.map((q) => (q.id === id ? shuffleMcqOptions(q, metadata.pgOptionCount) : q))
    );
  };

  const shuffleAllMcq = () => {
    if (multipleChoice.length === 0) return;
    setMultipleChoice((prev) =>
      prev.map((q) => shuffleMcqOptions(q, metadata.pgOptionCount))
    );
    showAlert(
      'Jawaban Diacak',
      'Urutan pilihan jawaban (A–' +
        OPTION_LETTERS[metadata.pgOptionCount - 1] +
        ') pada semua soal Pilihan Ganda telah diacak dan kunci jawaban otomatis menyesuaikan.',
      'success'
    );
  };

  // Essay handlers
  const addEssay = () => {
    setEssays((prev) => [...prev, createEmptyEssay()]);
  };

  const updateEssay = (id: string, patch: Partial<EssayQuestion>) => {
    setEssays((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const moveEssay = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= essays.length) return;
    setEssays((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeEssay = (id: string) => {
    setEssays((prev) => prev.filter((q) => q.id !== id));
  };

  // Image upload handler
  const triggerImagePick = (type: 'pg' | 'essay', id: string) => {
    pendingImageTarget.current = { type, id };
    fileInputRef.current?.click();
  };

  const handleImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = pendingImageTarget.current;
    if (!file || !target) return;

    try {
      const dataUrl = await compressQuestionImage(file);
      if (target.type === 'pg') {
        updateMcq(target.id, { imageDataUrl: dataUrl });
      } else {
        updateEssay(target.id, { imageDataUrl: dataUrl });
      }
    } catch (err: any) {
      showAlert('Gambar Tidak Valid', err?.message || 'Gagal memproses gambar.', 'error');
    }
  };

  // ============================================================================
  // RENDER: LIST VIEW
  // ============================================================================
  if (viewMode === 'list') {
    return (
      <div className="max-w-6xl mx-auto space-y-6 pb-10">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
                <ClipboardList className="w-5 h-5" />
              </span>
              {isAdmin ? 'Bank Soal & Ujian TPQ' : 'Pembuat Soal Ujian'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Buat soal Pilihan Ganda &amp; Essay lengkap dengan kop otomatis dari{' '}
              <span className="font-semibold text-slate-700">format_surat.docx</span> — siap cetak Word &amp; PDF.
            </p>
          </div>
          {canManageExams ? (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {importSourceOptions.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleOpenImportModal}
                  className="bg-white border-violet-200 text-[#5A29D6] hover:bg-violet-50 font-semibold gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Import Soal Periode Lain
                </Button>
              )}
              <Button
                onClick={handleCreateNew}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white font-semibold gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat Ujian Baru
              </Button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-200 text-slate-600 text-xs font-bold self-start sm:self-auto">
              <Lock className="w-4 h-4" />
              Pembuatan Ujian Terkunci
            </div>
          )}
        </div>

        {/* EXAM PERIOD CONTROL / STATUS BANNER */}
        {isAdmin ? (
          <Card className="border-violet-200/80 shadow-xs bg-white overflow-hidden">
            <div className="px-5 py-3.5 bg-gradient-to-r from-[#2E0B85] to-[#5A29D6] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="w-5 h-5 text-emerald-300 shrink-0" />
                <div>
                  <h2 className="font-extrabold text-sm md:text-base">
                    Pengaturan Periode Ujian (Kontrol Akses Guru)
                  </h2>
                  <p className="text-[11px] text-white/80">
                    {runningPeriod
                      ? `Sedang berjalan: ${runningPeriod.title} (${formatIndonesianDate(runningPeriod.startDate)} – ${formatIndonesianDate(runningPeriod.endDate)}). Guru aktif dapat membuat & mengedit ujian.`
                      : 'Tidak ada periode ujian yang sedang berjalan. Fitur buat/edit ujian pada akun Guru saat ini terkunci.'}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                onClick={handleOpenNewPeriodForm}
                className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat Periode Ujian
              </Button>
            </div>

            <CardContent className="p-4 space-y-4">
              {/* Create / Edit Period Inline Form */}
              {showPeriodForm && (
                <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-[#2E0B85]">
                      {editingPeriodId ? 'Edit Periode Ujian' : 'Buat Periode Ujian Baru'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowPeriodForm(false)}
                      className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1 md:col-span-2">
                      <Label className="text-xs font-bold text-slate-700">Nama Periode Ujian</Label>
                      <Input
                        value={periodForm.title}
                        onChange={(e) => setPeriodForm({ ...periodForm, title: e.target.value })}
                        placeholder="Contoh: UJIAN TENGAH SEMESTER (UTS)"
                        className="bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-slate-700">Semester</Label>
                      <select
                        value={periodForm.semester}
                        onChange={(e) =>
                          setPeriodForm({
                            ...periodForm,
                            semester: e.target.value as 'Ganjil' | 'Genap',
                          })
                        }
                        className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800"
                      >
                        <option value="Ganjil">Ganjil</option>
                        <option value="Genap">Genap</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-slate-700">Tahun Ajaran</Label>
                      <Input
                        value={periodForm.academicYear}
                        onChange={(e) =>
                          setPeriodForm({ ...periodForm, academicYear: e.target.value })
                        }
                        placeholder="2025/2026"
                        className="bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-slate-700">Tanggal Mulai</Label>
                      <Input
                        type="date"
                        value={periodForm.startDate}
                        onChange={(e) =>
                          setPeriodForm({ ...periodForm, startDate: e.target.value })
                        }
                        className="bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-slate-700">Tanggal Selesai</Label>
                      <Input
                        type="date"
                        value={periodForm.endDate}
                        onChange={(e) =>
                          setPeriodForm({ ...periodForm, endDate: e.target.value })
                        }
                        className="bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-slate-700">Status</Label>
                      <label className="flex items-center gap-2 h-10 px-3 rounded-lg border border-slate-200 bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={periodForm.isActive}
                          onChange={(e) =>
                            setPeriodForm({ ...periodForm, isActive: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#5A29D6]"
                        />
                        <span className="text-xs font-bold text-slate-700">Aktifkan Periode</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-slate-700">
                      Catatan untuk Guru (Opsional)
                    </Label>
                    <Input
                      value={periodForm.notes}
                      onChange={(e) => setPeriodForm({ ...periodForm, notes: e.target.value })}
                      placeholder="Contoh: Mohon selesaikan penginputan soal maksimal H-2 sebelum ujian."
                      className="bg-white"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowPeriodForm(false)}
                      className="bg-white cursor-pointer"
                    >
                      Batal
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleSavePeriod}
                      disabled={isSavingPeriod}
                      className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 cursor-pointer"
                    >
                      {isSavingPeriod ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Simpan Periode
                    </Button>
                  </div>
                </div>
              )}

              {/* Period List */}
              {isLoadingPeriods ? (
                <div className="text-xs text-slate-500 flex items-center gap-2 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#5A29D6]" />
                  Memuat periode ujian...
                </div>
              ) : examPeriods.length === 0 ? (
                <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4 text-center">
                  Belum ada periode ujian. Klik <strong>Buat Periode Ujian</strong> di atas untuk
                  mengaktifkan akses pembuatan soal bagi para guru.
                </div>
              ) : (
                <div className="space-y-2">
                  {examPeriods.map((p) => {
                    const status = getExamPeriodStatus(p, todayDateStr);
                    const badgeMap = {
                      running: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                      upcoming: 'bg-amber-100 text-amber-800 border-amber-300',
                      ended: 'bg-slate-100 text-slate-600 border-slate-300',
                      inactive: 'bg-rose-100 text-rose-700 border-rose-300',
                    };
                    const labelMap = {
                      running: 'Sedang Berjalan',
                      upcoming: 'Terjadwal',
                      ended: 'Berakhir',
                      inactive: 'Nonaktif',
                    };
                    return (
                      <div
                        key={p.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badgeMap[status]}`}
                            >
                              {labelMap[status]}
                            </span>
                            <span className="font-extrabold text-sm text-slate-900">{p.title}</span>
                            <span className="text-xs font-semibold text-slate-500">
                              • Semester {p.semester} ({p.academicYear})
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            Jadwal: <strong>{formatIndonesianDate(p.startDate)}</strong> s.d.{' '}
                            <strong>{formatIndonesianDate(p.endDate)}</strong>
                            {p.notes ? ` — ${p.notes}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleTogglePeriodActive(p)}
                            className={`h-7 text-[11px] font-bold gap-1 cursor-pointer ${
                              p.isActive
                                ? 'text-amber-700 border-amber-200 bg-amber-50 hover:bg-amber-100'
                                : 'text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            {p.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                          <button
                            type="button"
                            onClick={() => handleEditPeriod(p)}
                            title="Edit periode"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePeriod(p)}
                            title="Hapus periode"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        ) : runningPeriod ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm text-emerald-950">
              <p className="font-extrabold">
                Periode Ujian Sedang Berjalan: {runningPeriod.title}
              </p>
              <p className="text-emerald-800 mt-0.5">
                Berlaku mulai <strong>{formatIndonesianDate(runningPeriod.startDate)}</strong> s.d.{' '}
                <strong>{formatIndonesianDate(runningPeriod.endDate)}</strong> (Semester{' '}
                {runningPeriod.semester} {runningPeriod.academicYear}). Anda dapat membuat dan
                mengedit soal ujian selama periode ini berlangsung.
              </p>
              {runningPeriod.notes && (
                <p className="text-emerald-900 font-medium mt-1 italic">
                  Catatan Admin: {runningPeriod.notes}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm text-amber-950">
              <p className="font-extrabold">Fitur Buat &amp; Edit Ujian Sedang Tidak Aktif</p>
              <p className="text-amber-800 mt-0.5">
                {upcomingPeriod
                  ? `Periode ujian berikutnya (${upcomingPeriod.title}) dijadwalkan aktif pada ${formatIndonesianDate(upcomingPeriod.startDate)} s.d. ${formatIndonesianDate(upcomingPeriod.endDate)}.`
                  : 'Saat ini belum ada periode ujian yang sedang berjalan. Hubungi Admin untuk membuka periode ujian agar Anda dapat membuat atau mengedit soal.'}
              </p>
            </div>
          </div>
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-violet-50 text-[#5A29D6] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Paket Ujian</p>
                <p className="text-2xl font-extrabold text-slate-900">{totalStats.count}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ListChecks className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Pilihan Ganda</p>
                <p className="text-2xl font-extrabold text-slate-900">{totalStats.pg}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Soal Essay</p>
                <p className="text-2xl font-extrabold text-slate-900">{totalStats.essay}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search, Period & Teacher Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari mata pelajaran, judul ujian, atau kelas..."
              className="pl-10 bg-white"
            />
          </div>
          <select
            value={selectedPeriodFilter || 'all'}
            onChange={(e) => setSelectedPeriodFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
          >
            <option value="all">Semua Periode</option>
            {examPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.semester} {p.academicYear})
              </option>
            ))}
            {exams.some((e) => !e.periodId) && (
              <option value="unassigned">Arsip Lama / Tanpa Periode</option>
            )}
          </select>
          {isAdmin && teacherFilterOptions.length > 0 && (
            <select
              value={selectedTeacherFilter}
              onChange={(e) => setSelectedTeacherFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
            >
              <option value="all">Semua Pengajar</option>
              {teacherFilterOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Exam List */}
        {isLoadingList ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500 gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-sm font-medium">Memuat daftar ujian...</p>
          </div>
        ) : filteredExams.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200 bg-white/70">
            <CardContent className="py-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-violet-50 text-[#5A29D6] flex items-center justify-center mx-auto">
                <ClipboardList className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800">
                {searchQuery ? 'Tidak ada ujian yang cocok' : 'Belum ada paket soal ujian'}
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {searchQuery
                  ? 'Coba kata kunci pencarian lain.'
                  : canManageExams
                    ? 'Klik tombol "Buat Ujian Baru" untuk mulai menyusun soal Pilihan Ganda dan Essay dengan kop surat otomatis.'
                    : 'Pembuatan soal akan tersedia otomatis setelah Admin membuka periode ujian.'}
              </p>
              {!searchQuery && canManageExams && (
                <Button
                  onClick={handleCreateNew}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-2 mt-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Buat Ujian Pertama
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredExams.map((exam) => (
              <Card
                key={exam.id}
                className="border-slate-200/80 hover:border-[#5A29D6]/40 hover:shadow-md transition-all bg-white overflow-hidden"
              >
                <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-[#5A29D6] bg-violet-50 px-2.5 py-0.5 rounded-full">
                          {exam.metadata.title || 'UJIAN'}
                        </span>
                        <h3 className="text-lg font-extrabold text-slate-900 mt-1.5 truncate">
                          {exam.metadata.subject || 'Tanpa Mata Pelajaran'}
                        </h3>
                      </div>
                      {exam.metadata.className && (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                          {exam.metadata.className}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatIndonesianDate(exam.metadata.examDate)}
                      </span>
                      <span className="flex items-center gap-1.5 font-medium text-slate-600">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {exam.teacherName || exam.teacherId}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md">
                        <ListChecks className="w-3.5 h-3.5 text-[#5A29D6]" />
                        {exam.multipleChoice.length} Pilihan Ganda
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md">
                        <FileCheck2 className="w-3.5 h-3.5 text-amber-600" />
                        {exam.essays.length} Essay
                      </span>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManageExams && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEditExam(exam)}
                          className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPreviewExam(exam);
                          setPreviewMode('questions');
                        }}
                        className="h-8 text-xs font-semibold gap-1.5 text-[#5A29D6] border-violet-200 hover:bg-violet-50 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Pratinjau
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportId === `${exam.id}_docx_questions`}
                        onClick={() => handleQuickExport(exam, 'docx', 'questions')}
                        className="h-8 text-xs font-semibold gap-1.5 text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer"
                      >
                        {busyExportId === `${exam.id}_docx_questions` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        Word
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportId === `${exam.id}_pdf_questions`}
                        onClick={() => handleQuickExport(exam, 'pdf', 'questions')}
                        className="h-8 text-xs font-semibold gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                      >
                        {busyExportId === `${exam.id}_pdf_questions` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Printer className="w-3.5 h-3.5" />
                        )}
                        PDF
                      </Button>
                    </div>

                    {canManageExams ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Duplikat paket soal"
                          onClick={() => handleDuplicateExam(exam)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Hapus paket soal"
                          onClick={() => handleDeleteExam(exam)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                        <Lock className="w-3.5 h-3.5" />
                        Hanya Baca
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <ExamPreviewModal
          exam={previewExam}
          initialMode={previewMode}
          onClose={() => setPreviewExam(null)}
        />

        {/* Import Soal dari Periode Lain Modal */}
        {showImportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Import Soal dari Periode Lain
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Salin paket soal ke periode{' '}
                    <strong className="text-[#5A29D6]">
                      {targetImportPeriod?.title || 'aktif'}
                    </strong>
                    . Soal di periode asal tetap aman.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700 uppercase">
                    Pilih Periode Sumber
                  </Label>
                  <select
                    value={importSourcePeriodId}
                    onChange={(e) => {
                      setImportSourcePeriodId(e.target.value);
                      setSelectedImportIds(new Set());
                    }}
                    className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800"
                  >
                    {importSourceOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-700 uppercase">
                      Daftar Soal Tersedia ({importCandidateExams.length})
                    </Label>
                    {importCandidateExams.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedImportIds.size === importCandidateExams.length) {
                            setSelectedImportIds(new Set());
                          } else {
                            setSelectedImportIds(new Set(importCandidateExams.map((e) => e.id)));
                          }
                        }}
                        className="text-xs font-bold text-[#5A29D6] hover:underline cursor-pointer"
                      >
                        {selectedImportIds.size === importCandidateExams.length
                          ? 'Batal Pilih Semua'
                          : 'Pilih Semua'}
                      </button>
                    )}
                  </div>

                  {importCandidateExams.length === 0 ? (
                    <div className="text-xs text-slate-500 text-center py-8 border border-dashed border-slate-200 rounded-xl">
                      Tidak ada paket soal pada periode sumber ini.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {importCandidateExams.map((ex) => {
                        const checked = selectedImportIds.has(ex.id);
                        return (
                          <label
                            key={ex.id}
                            className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                              checked
                                ? 'border-[#5A29D6] bg-violet-50/70'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleImportItem(ex.id)}
                              className="mt-1 w-4 h-4 accent-[#5A29D6]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-sm text-slate-900 truncate">
                                  {ex.metadata.subject || 'Tanpa Mapel'}
                                </span>
                                {ex.metadata.className && (
                                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                    {ex.metadata.className}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {ex.multipleChoice.length} PG • {ex.essays.length} Essay
                                {isAdmin && ex.teacherName ? ` • ${ex.teacherName}` : ''}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowImportModal(false)}
                  className="bg-white cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  disabled={isImportingExams || selectedImportIds.size === 0}
                  onClick={handleConfirmImport}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 cursor-pointer"
                >
                  {isImportingExams ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Import ({selectedImportIds.size})
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // RENDER: EDITOR VIEW
  // ============================================================================
  const draftDoc = buildCurrentDraftDoc();

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-16">
      {/* Hidden shared file input for question images */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageFileSelected}
        className="hidden"
      />

      {/* Editor Header */}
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
              {editingId ? 'Edit Form Ujian' : 'Buat Form Ujian Baru'}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {metadata.subject || 'Belum ada mata pelajaran'} • {multipleChoice.length} PG &amp;{' '}
              {essays.length} Essay
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPreviewExam(draftDoc);
              setPreviewMode('questions');
            }}
            className="bg-white gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Pratinjau &amp; Cetak
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleQuickExport(draftDoc, 'docx', 'questions')}
            disabled={busyExportId !== null}
            className="bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Word (.docx)
          </Button>
          <Button
            size="sm"
            onClick={handleSaveExam}
            disabled={isSaving || !canManageExams}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Ujian
          </Button>
        </div>
      </div>

      {!canManageExams && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-amber-900">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          Periode ujian sedang tidak aktif. Perubahan tidak dapat disimpan sampai Admin membuka periode ujian.
        </div>
      )}

      {/* Editor Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveEditorTab('info')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs md:text-sm font-bold transition-all cursor-pointer ${
            activeEditorTab === 'info'
              ? 'bg-[#2E0B85] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          1. Identitas &amp; Pengaturan
        </button>
        <button
          type="button"
          onClick={() => setActiveEditorTab('pg')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs md:text-sm font-bold transition-all cursor-pointer ${
            activeEditorTab === 'pg'
              ? 'bg-[#2E0B85] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          2. Pilihan Ganda ({multipleChoice.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveEditorTab('essay')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs md:text-sm font-bold transition-all cursor-pointer ${
            activeEditorTab === 'essay'
              ? 'bg-[#2E0B85] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          3. Essay / Uraian ({essays.length})
        </button>
      </div>

      {/* TAB 1: INFO & SETTINGS */}
      {activeEditorTab === 'info' && (
        <div className="space-y-5">
          {/* Automatic Kop Surat Notice */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs md:text-sm text-emerald-900">
                <p className="font-bold">Kop Surat Otomatis Aktif</p>
                <p className="text-emerald-800/80 mt-0.5">
                  Header resmi TPQ Nurul Karomah (logo &amp; alamat) diambil otomatis dari{' '}
                  <code className="font-mono bg-white/80 px-1.5 py-0.5 rounded text-xs">
                    public/format_surat.docx
                  </code>{' '}
                  saat dicetak ke Word maupun PDF.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPreviewExam(draftDoc);
                setPreviewMode('questions');
              }}
              className="bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold shrink-0 cursor-pointer"
            >
              Lihat Kop Surat
            </Button>
          </div>

          <Card className="border-slate-200 shadow-xs">
            <CardContent className="p-5 md:p-6 space-y-5">
              {/* Exam Title */}
              <div className="space-y-2">
                <Label className="font-bold text-slate-700">Judul / Jenis Ujian</Label>
                <Input
                  value={metadata.title}
                  onChange={(e) => setMetadata({ ...metadata, title: e.target.value })}
                  placeholder="Contoh: UJIAN TENGAH SEMESTER (UTS) GENAP"
                />
                <div className="flex flex-wrap gap-1.5">
                  {EXAM_TITLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMetadata({ ...metadata, title: preset })}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 hover:bg-violet-100 hover:text-[#5A29D6] text-slate-600 transition-colors cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Subject & Class */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="font-bold text-slate-700">
                    Mata Pelajaran <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    value={metadata.subject}
                    onChange={(e) => setMetadata({ ...metadata, subject: e.target.value })}
                    placeholder="Contoh: Fiqih / Tajwid / Aqidah Akhlak"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {SUBJECT_SUGGESTIONS.map((subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setMetadata({ ...metadata, subject: subj })}
                        className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 hover:bg-violet-100 hover:text-[#5A29D6] text-slate-600 transition-colors cursor-pointer"
                      >
                        {subj}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="font-bold text-slate-700">Kelas / Tingkat</Label>
                    {!isAdmin && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        Otomatis sesuai akun guru
                      </span>
                    )}
                  </div>
                  <Input
                    list={isAdmin ? 'tpq-classes-datalist' : undefined}
                    value={isAdmin ? metadata.className : (teacherClassName || metadata.className)}
                    readOnly={!isAdmin}
                    onChange={(e) => {
                      if (isAdmin) setMetadata({ ...metadata, className: e.target.value });
                    }}
                    placeholder={isAdmin ? 'Contoh: KELAS A / Jilid 3' : 'Kelas sesuai akun guru'}
                    className={!isAdmin ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed' : ''}
                  />
                  {isAdmin && (
                    <>
                      <datalist id="tpq-classes-datalist">
                        {classOptions.map((cls) => (
                          <option key={cls} value={cls} />
                        ))}
                      </datalist>
                      {classOptions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {classOptions.slice(0, 6).map((cls) => (
                            <button
                              key={cls}
                              type="button"
                              onClick={() => setMetadata({ ...metadata, className: cls })}
                              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors cursor-pointer"
                            >
                              {cls}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Date, Teacher Name, Academic Year */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Hari / Tanggal Ujian</Label>
                  <Input
                    type="date"
                    value={metadata.examDate}
                    onChange={(e) => setMetadata({ ...metadata, examDate: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <Label className="font-bold text-slate-700">Nama Guru</Label>
                    {!isAdmin && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                        Otomatis
                      </span>
                    )}
                  </div>
                  <Input
                    list={isAdmin ? 'tpq-teachers-datalist' : undefined}
                    value={isAdmin ? editingOwner.name : teacherName}
                    readOnly={!isAdmin}
                    onChange={(e) => {
                      if (!isAdmin) return;
                      const val = e.target.value;
                      const matched = allTeachersList.find((t) => t.name === val);
                      setEditingOwner((prev) => ({
                        id: matched ? matched.id : prev.id,
                        name: val,
                      }));
                      if (matched?.className && !metadata.className) {
                        setMetadata((prev) => ({ ...prev, className: matched.className }));
                      }
                    }}
                    placeholder={isAdmin ? 'Pilih atau ketik nama guru...' : 'Nama Guru'}
                    className={!isAdmin ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed' : ''}
                  />
                  {isAdmin && (
                    <datalist id="tpq-teachers-datalist">
                      {allTeachersList.map((t) => (
                        <option key={t.id} value={t.name} />
                      ))}
                    </datalist>
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <Label className="font-bold text-slate-700">Tahun Ajaran</Label>
                    {!isAdmin && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                        Otomatis
                      </span>
                    )}
                  </div>
                  <Input
                    value={isAdmin ? metadata.academicYear : (activeSelectedPeriod?.academicYear || systemAcademicYear)}
                    readOnly={!isAdmin}
                    onChange={(e) => {
                      if (isAdmin) setMetadata({ ...metadata, academicYear: e.target.value });
                    }}
                    placeholder="Contoh: 2025/2026"
                    className={!isAdmin ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed' : ''}
                  />
                </div>
              </div>

              {/* Format Settings */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Jumlah Opsi Pilihan Ganda</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([3, 4, 5] as PgOptionCount[]).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => handlePgOptionCountChange(cnt)}
                        className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          metadata.pgOptionCount === cnt
                            ? 'bg-[#5A29D6] text-white border-[#5A29D6]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        A – {OPTION_LETTERS[cnt - 1]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Baris Jawaban Essay</Label>
                  <select
                    value={metadata.essayLines}
                    onChange={(e) =>
                      setMetadata({ ...metadata, essayLines: Number(e.target.value) })
                    }
                    className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                  >
                    <option value={0}>Tanpa garis jawaban</option>
                    <option value={2}>2 baris titik-titik</option>
                    <option value={3}>3 baris titik-titik (Standar)</option>
                    <option value={4}>4 baris titik-titik</option>
                    <option value={5}>5 baris titik-titik</option>
                    <option value={6}>6 baris titik-titik</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="font-bold text-slate-700">Kotak Nilai &amp; Paraf Guru</Label>
                  <label className="flex items-center gap-2.5 h-10 px-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={metadata.showScoreBox}
                      onChange={(e) =>
                        setMetadata({ ...metadata, showScoreBox: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#5A29D6] rounded"
                    />
                    <span className="text-xs font-semibold text-slate-700">
                      Tampilkan di lembar soal
                    </span>
                  </label>
                </div>
              </div>

              {/* Editable Instructions */}
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <Label className="font-bold text-slate-700">Petunjuk Pengerjaan</Label>
                  <button
                    type="button"
                    onClick={() => setMetadata({ ...metadata, instructions: DEFAULT_INSTRUCTIONS })}
                    className="text-xs font-semibold text-slate-500 hover:text-[#5A29D6] flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Default
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={metadata.instructions}
                  onChange={(e) => setMetadata({ ...metadata, instructions: e.target.value })}
                  placeholder="Tulis petunjuk pengerjaan untuk santri..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setActiveEditorTab('pg')}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-2 cursor-pointer"
                >
                  Lanjut ke Soal Pilihan Ganda
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: MULTIPLE CHOICE */}
      {activeEditorTab === 'pg' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                Bagian I — Soal Pilihan Ganda ({multipleChoice.length})
              </h3>
              <p className="text-xs text-slate-500">
                Klik huruf opsi (A–{OPTION_LETTERS[metadata.pgOptionCount - 1]}) untuk menandai kunci jawaban.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {multipleChoice.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={shuffleAllMcq}
                  className="bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100 gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Acak Jawaban
                </Button>
              )}
              <Button
                onClick={addMcq}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Soal PG
              </Button>
            </div>
          </div>

          {multipleChoice.length === 0 ? (
            <Card className="border-dashed border-2 border-slate-200">
              <CardContent className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-500">Belum ada soal pilihan ganda.</p>
                <Button onClick={addMcq} variant="outline" className="gap-1.5 cursor-pointer">
                  <Plus className="w-4 h-4" />
                  Tambah Soal PG Pertama
                </Button>
              </CardContent>
            </Card>
          ) : (
            multipleChoice.map((q, idx) => {
              const effectiveArabic = shouldUseRtlParagraph(q.text, q.isArabic);
              return (
                <Card key={q.id} className="border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-[#2E0B85] text-white text-xs font-extrabold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-700">Pilihan Ganda</span>
                      {q.correctAnswer >= 0 && (
                        <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          Kunci: {OPTION_LETTERS[q.correctAnswer]}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => shuffleSingleMcq(q.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
                        title="Acak urutan pilihan A-D pada soal ini"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        Acak
                      </button>

                      <button
                        type="button"
                        onClick={() => updateMcq(q.id, { isArabic: !q.isArabic })}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          q.isArabic
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                        title="Aktifkan mode rata kanan Arab penuh (RTL)"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        Arab (RTL)
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerImagePick('pg', q.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Sisipkan gambar pada soal"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        Gambar
                      </button>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveMcq(idx, -1)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                        title="Pindah ke atas"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === multipleChoice.length - 1}
                        onClick={() => moveMcq(idx, 1)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                        title="Pindah ke bawah"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMcq(q.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Hapus soal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <CardContent className="p-4 space-y-3.5">
                    <FormattedTextEditor
                      multiline
                      dir={effectiveArabic ? 'rtl' : 'ltr'}
                      value={q.text}
                      onChange={(val) => updateMcq(q.id, { text: val })}
                      placeholder={
                        effectiveArabic
                          ? 'اكتب السؤال هنا...'
                          : `Tulis pertanyaan pilihan ganda nomor ${idx + 1}...`
                      }
                      style={
                        effectiveArabic
                          ? { fontFamily: '"Amiri", "Traditional Arabic", serif', fontSize: '1.25rem', lineHeight: '2' }
                          : undefined
                      }
                    />

                    {q.imageDataUrl && (
                      <div className="relative inline-block">
                        <img
                          src={q.imageDataUrl}
                          alt={`Lampiran soal ${idx + 1}`}
                          className="max-h-44 rounded-lg border border-slate-200 object-contain bg-white p-1"
                        />
                        <button
                          type="button"
                          onClick={() => updateMcq(q.id, { imageDataUrl: undefined })}
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow hover:bg-red-700 cursor-pointer"
                          title="Hapus gambar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Options */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {Array.from({ length: metadata.pgOptionCount }).map((_, oi) => {
                        const isCorrect = q.correctAnswer === oi;
                        const optVal = q.options[oi] || '';
                        const optAr = shouldUseRtlParagraph(optVal, q.isArabic);
                        return (
                          <div
                            key={oi}
                            className={`flex items-center gap-2 p-1.5 rounded-xl border transition-colors ${
                              isCorrect
                                ? 'border-emerald-400 bg-emerald-50/70'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updateMcq(q.id, { correctAnswer: isCorrect ? -1 : oi })
                              }
                              title="Tandai sebagai kunci jawaban"
                              className={`w-8 h-8 rounded-lg font-extrabold text-xs shrink-0 flex items-center justify-center transition-all cursor-pointer ${
                                isCorrect
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-100 hover:text-emerald-700'
                              }`}
                            >
                              {OPTION_LETTERS[oi]}
                            </button>
                            <FormattedTextEditor
                              multiline={false}
                              dir={optAr ? 'rtl' : 'ltr'}
                              value={optVal}
                              onChange={(val) => updateMcqOption(q.id, oi, val)}
                              placeholder={`Pilihan ${OPTION_LETTERS[oi]}...`}
                              style={
                                optAr
                                  ? { fontFamily: '"Amiri", "Traditional Arabic", serif', fontSize: '1.15rem' }
                                  : undefined
                              }
                              className="flex-1 min-w-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}

          {multipleChoice.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button onClick={addMcq} variant="outline" className="gap-1.5 bg-white cursor-pointer">
                <Plus className="w-4 h-4" />
                Tambah Soal PG Lagi
              </Button>
              <Button
                onClick={() => setActiveEditorTab('essay')}
                className="bg-[#5A29D6] hover:bg-[#491BB8] text-white cursor-pointer"
              >
                Lanjut ke Soal Essay
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ESSAY */}
      {activeEditorTab === 'essay' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                Bagian II — Soal Essay / Uraian ({essays.length})
              </h3>
              <p className="text-xs text-slate-500">
                Isi pertanyaan uraian beserta kunci jawaban / pedoman penskoran (opsional).
              </p>
            </div>
            <Button
              onClick={addEssay}
              className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Soal Essay
            </Button>
          </div>

          {essays.length === 0 ? (
            <Card className="border-dashed border-2 border-slate-200">
              <CardContent className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-500">Belum ada soal essay.</p>
                <Button onClick={addEssay} variant="outline" className="gap-1.5 cursor-pointer">
                  <Plus className="w-4 h-4" />
                  Tambah Soal Essay Pertama
                </Button>
              </CardContent>
            </Card>
          ) : (
            essays.map((q, idx) => {
              const effectiveArabic = shouldUseRtlParagraph(q.text, q.isArabic);
              const keyArabic = shouldUseRtlParagraph(q.answerKey, q.isArabic);
              return (
                <Card key={q.id} className="border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-amber-600 text-white text-xs font-extrabold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-700">Essay / Uraian</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateEssay(q.id, { isArabic: !q.isArabic })}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          q.isArabic
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Languages className="w-3.5 h-3.5" />
                        Arab (RTL)
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerImagePick('essay', q.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        Gambar
                      </button>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveEssay(idx, -1)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === essays.length - 1}
                        onClick={() => moveEssay(idx, 1)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEssay(q.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <CardContent className="p-4 space-y-3">
                    <FormattedTextEditor
                      multiline
                      dir={effectiveArabic ? 'rtl' : 'ltr'}
                      value={q.text}
                      onChange={(val) => updateEssay(q.id, { text: val })}
                      placeholder={
                        effectiveArabic
                          ? 'اكتب سؤال المقال هنا...'
                          : `Tulis pertanyaan essay nomor ${idx + 1}...`
                      }
                      style={
                        effectiveArabic
                          ? { fontFamily: '"Amiri", "Traditional Arabic", serif', fontSize: '1.25rem', lineHeight: '2' }
                          : undefined
                      }
                    />

                    {q.imageDataUrl && (
                      <div className="relative inline-block">
                        <img
                          src={q.imageDataUrl}
                          alt={`Lampiran essay ${idx + 1}`}
                          className="max-h-44 rounded-lg border border-slate-200 object-contain bg-white p-1"
                        />
                        <button
                          type="button"
                          onClick={() => updateEssay(q.id, { imageDataUrl: undefined })}
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow hover:bg-red-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        Kunci Jawaban / Pedoman Penskoran (hanya tampil di cetakan Kunci Jawaban)
                      </Label>
                      <FormattedTextEditor
                        multiline
                        dir={keyArabic ? 'rtl' : 'ltr'}
                        value={q.answerKey}
                        onChange={(val) => updateEssay(q.id, { answerKey: val })}
                        placeholder="Tulis kunci jawaban yang diharapkan..."
                        style={
                          keyArabic
                            ? { fontFamily: '"Amiri", "Traditional Arabic", serif', fontSize: '1.15rem', lineHeight: '1.9' }
                            : undefined
                        }
                        editorClassName="!bg-emerald-50/40 !border-emerald-200 focus:!ring-emerald-500"
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}

          {essays.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button onClick={addEssay} variant="outline" className="gap-1.5 bg-white cursor-pointer">
                <Plus className="w-4 h-4" />
                Tambah Soal Essay Lagi
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreviewExam(draftDoc);
                    setPreviewMode('answer_key');
                  }}
                  className="bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  Pratinjau Kunci Jawaban
                </Button>
                <Button
                  onClick={handleSaveExam}
                  disabled={isSaving || !canManageExams}
                  className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Simpan Ujian
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <ExamPreviewModal
        exam={previewExam}
        initialMode={previewMode}
        onClose={() => setPreviewExam(null)}
      />
    </div>
  );
}
