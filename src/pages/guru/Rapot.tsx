import { useEffect, useMemo, useState } from 'react';
import {
  collection,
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
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import RapotPreviewModal from '@/components/RapotPreviewModal';
import {
  type ExamDocument,
  type ExamPeriod,
  findRunningExamPeriod,
} from '@/lib/examTypes';
import {
  CATEGORY_PRESETS,
  GRADE_SCALE_INFO,
  PERSONALITY_OPTIONS,
  type RapotAttendance,
  type RapotCategory,
  type RapotDocument,
  type RapotPersonality,
  buildRapotDocId,
  clampScoreInput,
  classifyScore,
  computeRapotStats,
  createEmptyRapotCategory,
  createScoreItem,
  syncSystemExamsIntoCategories,
} from '@/lib/rapotTypes';
import { exportRapotToDocx, printRapotToPdf } from '@/lib/rapotExporter';
import {
  ArrowLeft,
  Award,
  BookCheck,
  Calculator,
  CheckCircle2,
  Eye,
  FileText,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
} from '@/components/VadivamIcons';

interface StudentRecord {
  id: string;
  name: string;
  className: string;
  parentName?: string;
  isActive?: boolean;
}

const DEFAULT_ACADEMIC_YEAR = '2025/2026';

export default function RapotPage() {
  const { userData } = useAuthStore();
  const { showAlert } = useAlertConfirm();

  const isAdmin = userData?.role === 'admin';
  const currentUsername = userData?.username || '';

  // Context filters
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [systemAcademicYear, setSystemAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [systemPrincipalName, setSystemPrincipalName] = useState('Kepala TPQ Nurul Karomah');
  const [selectedClass, setSelectedClass] = useState('');
  const [classesList, setClassesList] = useState<string[]>([]);
  const [teacherName, setTeacherName] = useState(currentUsername || 'Guru TPQ');
  const [allTeachersList, setAllTeachersList] = useState<{ id: string; name: string; className: string }[]>([]);

  // Data collections
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [exams, setExams] = useState<ExamDocument[]>([]);
  const [rapotsMap, setRapotsMap] = useState<Map<string, RapotDocument>>(new Map());
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Editor state
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [activeStudent, setActiveStudent] = useState<StudentRecord | null>(null);
  const [editTeacherName, setEditTeacherName] = useState('');
  const [principalName, setPrincipalName] = useState('Kepala TPQ Nurul Karomah');
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [categories, setCategories] = useState<RapotCategory[]>([]);
  const [personality, setPersonality] = useState<RapotPersonality>({
    kelakuan: 'Baik',
    kerajinan: 'Baik',
    kebersihan: 'Baik',
  });
  const [attendance, setAttendance] = useState<RapotAttendance>({
    sakit: 0,
    izin: 0,
    alpha: 0,
  });
  const [teacherNotes, setTeacherNotes] = useState('');
  const [createdAtOrig, setCreatedAtOrig] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingAttendance, setIsSyncingAttendance] = useState(false);

  // Preview / Export
  const [previewRapot, setPreviewRapot] = useState<RapotDocument | null>(null);
  const [busyExportKey, setBusyExportKey] = useState<string | null>(null);

  // Subscribe to universal system settings (Ketua TPQ & Tahun Ajaran)
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'system'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as any;
        if (data.principalName) setSystemPrincipalName(String(data.principalName));
        if (data.academicYear) {
          const yr = String(data.academicYear);
          setSystemAcademicYear(yr);
          setAcademicYear((prev) => (selectedPeriodId ? prev : yr));
        }
      }
    });
    return () => unsub();
  }, [selectedPeriodId]);

  // 1. Load teacher profile or classes/teachers for Admin
  useEffect(() => {
    if (!currentUsername) return;
    if (isAdmin) {
      setTeacherName(currentUsername || 'Admin');
      getDocs(collection(db, 'classes'))
        .then((snap) => {
          const names: string[] = snap.docs
            .map((d) => String(d.data()?.name || d.id).trim().toUpperCase())
            .filter((n): n is string => Boolean(n))
            .sort();
          const unique: string[] = Array.from(new Set<string>(names));
          setClassesList(unique);
          if (unique.length > 0 && !selectedClass) {
            setSelectedClass(unique[0]);
          }
        })
        .catch(() => {});

      getDocs(collection(db, 'teachers'))
        .then((snap) => {
          const list = snap.docs
            .map((d) => ({
              id: d.id,
              name: String(d.data()?.name || d.id),
              className: String(d.data()?.className || '').toUpperCase(),
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setAllTeachersList(list);
        })
        .catch(() => {});
    } else {
      getDoc(doc(db, 'teachers', currentUsername))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data?.name) setTeacherName(data.name);
            if (data?.className) setSelectedClass(String(data.className).toUpperCase());
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUsername, isAdmin]);

  // 2. Subscribe to Students for selectedClass
  useEffect(() => {
    if (!selectedClass) {
      setStudents([]);
      setIsLoadingData(false);
      return;
    }
    setIsLoadingData(true);
    const q = query(
      collection(db, 'students'),
      where('className', '==', selectedClass.toUpperCase())
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: StudentRecord[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data.isActive !== false) {
            list.push({
              id: d.id,
              name: String(data.name || d.id),
              className: String(data.className || selectedClass),
              parentName: data.parentName ? String(data.parentName) : '',
              isActive: data.isActive,
            });
          }
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setStudents(list);
        setIsLoadingData(false);
      },
      (err) => {
        console.error('Error loading students for Rapot:', err);
        setIsLoadingData(false);
      }
    );
    return () => unsub();
  }, [selectedClass]);

  // 3. Subscribe to Exam Periods & Exams in system
  useEffect(() => {
    const unsubPeriods = onSnapshot(collection(db, 'exam_periods'), (snap) => {
      const list: ExamPeriod[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<ExamPeriod, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
      setExamPeriods(list);
    });
    const unsubExams = onSnapshot(collection(db, 'exams'), (snap) => {
      const list: ExamDocument[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<ExamDocument, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (a.metadata?.subject || '').localeCompare(b.metadata?.subject || ''));
      setExams(list);
    });
    return () => {
      unsubPeriods();
      unsubExams();
    };
  }, []);

  // Auto-select running period (or latest period) on load
  useEffect(() => {
    if (selectedPeriodId || examPeriods.length === 0) return;
    const running = findRunningExamPeriod(examPeriods);
    const chosen = running || examPeriods[0];
    if (chosen) {
      setSelectedPeriodId(chosen.id);
      setSemester(chosen.semester || 'Ganjil');
      setAcademicYear(chosen.academicYear || systemAcademicYear);
    }
  }, [examPeriods, selectedPeriodId, systemAcademicYear]);

  const activePeriod = useMemo(
    () => examPeriods.find((p) => p.id === selectedPeriodId) || null,
    [examPeriods, selectedPeriodId]
  );

  // 4. Subscribe to Rapots for selectedClass + selectedPeriodId (or semester + academicYear)
  useEffect(() => {
    if (!selectedClass) {
      setRapotsMap(new Map());
      return;
    }
    const q = query(
      collection(db, 'raports'),
      where('className', '==', selectedClass.toUpperCase())
    );
    const unsub = onSnapshot(q, (snap) => {
      const next = new Map<string, RapotDocument>();
      snap.forEach((d) => {
        const data = d.data() as Omit<RapotDocument, 'id'>;
        if (selectedPeriodId) {
          if (data.periodId === selectedPeriodId) {
            next.set(data.studentId, { ...data, id: d.id });
          }
        } else if (
          !data.periodId &&
          data.semester === semester &&
          (data.academicYear || DEFAULT_ACADEMIC_YEAR) === academicYear
        ) {
          next.set(data.studentId, { ...data, id: d.id });
        }
      });
      setRapotsMap(next);
    });
    return () => unsub();
  }, [selectedClass, selectedPeriodId, semester, academicYear]);

  // Exams matching the selected class AND selected period
  const matchingSystemExams = useMemo(() => {
    if (!selectedClass) return [];
    const targetCls = selectedClass.trim().toUpperCase();
    return exams.filter((e) => {
      if (selectedPeriodId && e.periodId !== selectedPeriodId) {
        return false;
      }
      const examCls = (e.metadata?.className || '').trim().toUpperCase();
      if (examCls === targetCls) return true;
      // Fallback: if teacher created exam without class filled, still match by teacherId
      if (!examCls && !isAdmin && e.teacherId === currentUsername) return true;
      return false;
    });
  }, [exams, selectedClass, selectedPeriodId, isAdmin, currentUsername]);

  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return students;
    const q = searchQuery.toLowerCase();
    return students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  // Helper to assemble a complete RapotDocument (either saved or auto-merged with system exams)
  const buildMergedRapotForStudent = (student: StudentRecord): RapotDocument => {
    const existing = rapotsMap.get(student.id);
    const baseTeacher =
      existing?.teacherName ||
      (isAdmin
        ? allTeachersList.find((t) => t.className === student.className)?.name || teacherName
        : teacherName);

    const baseCategories = existing?.categories || [];
    const mergedCategories = syncSystemExamsIntoCategories(baseCategories, matchingSystemExams);
    const now = new Date().toISOString();

    return {
      id: existing?.id || buildRapotDocId(student.id, academicYear, semester, selectedPeriodId || undefined),
      ...(selectedPeriodId ? { periodId: selectedPeriodId } : {}),
      ...(activePeriod?.title ? { periodTitle: activePeriod.title } : {}),
      studentId: student.id,
      studentName: student.name,
      parentName: student.parentName || existing?.parentName || '',
      className: student.className || selectedClass,
      teacherId: existing?.teacherId || currentUsername,
      teacherName: baseTeacher,
      semester,
      academicYear,
      reportDate: existing?.reportDate || new Date().toISOString().split('T')[0],
      principalName: systemPrincipalName || existing?.principalName || 'Kepala TPQ Nurul Karomah',
      categories: mergedCategories,
      personality: existing?.personality || {
        kelakuan: 'Baik',
        kerajinan: 'Baik',
        kebersihan: 'Baik',
      },
      attendance: existing?.attendance || { sakit: 0, izin: 0, alpha: 0 },
      teacherNotes: existing?.teacherNotes || '',
      createdAt: existing?.createdAt || now,
      updatedAt: existing?.updatedAt || now,
    };
  };

  const openEditorForStudent = (student: StudentRecord) => {
    const docData = buildMergedRapotForStudent(student);
    setActiveStudent(student);
    setEditTeacherName(docData.teacherName);
    setPrincipalName(docData.principalName);
    setReportDate(docData.reportDate);
    setCategories(docData.categories.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i })) })));
    setPersonality({ ...docData.personality });
    setAttendance({ ...docData.attendance });
    setTeacherNotes(docData.teacherNotes);
    setCreatedAtOrig(rapotsMap.get(student.id)?.createdAt || null);
    setViewMode('editor');
  };

  const buildCurrentDraftRapot = (): RapotDocument | null => {
    if (!activeStudent) return null;
    const now = new Date().toISOString();
    return {
      id: buildRapotDocId(activeStudent.id, academicYear, semester, selectedPeriodId || undefined),
      ...(selectedPeriodId ? { periodId: selectedPeriodId } : {}),
      ...(activePeriod?.title ? { periodTitle: activePeriod.title } : {}),
      studentId: activeStudent.id,
      studentName: activeStudent.name,
      parentName: activeStudent.parentName || '',
      className: activeStudent.className || selectedClass,
      teacherId: currentUsername,
      teacherName: isAdmin ? editTeacherName.trim() || teacherName : teacherName,
      semester,
      academicYear,
      reportDate,
      principalName: isAdmin
        ? principalName.trim() || systemPrincipalName
        : systemPrincipalName,
      categories,
      personality,
      attendance,
      teacherNotes,
      createdAt: createdAtOrig || now,
      updatedAt: now,
    };
  };

  const handleSaveRapot = async () => {
    const draft = buildCurrentDraftRapot();
    if (!draft) return;

    setIsSaving(true);
    try {
      await setDoc(doc(db, 'raports', draft.id), draft);
      void sendPushNotification({
        title: `Rapot ${draft.periodTitle || `Semester ${draft.semester}`} Tersedia`,
        body: `Tahun Ajaran ${draft.academicYear} — Ketuk untuk melihat nilai.`,
        category: 'Rapot',
        targetUsername: draft.studentId,
      });
      setCreatedAtOrig(draft.createdAt);
      showAlert(
        'Rapot Tersimpan',
        `Nilai rapot ${draft.studentName} berhasil disimpan ke database.`,
        'success'
      );
    } catch (err) {
      console.error('Error saving rapot:', err);
      showAlert('Gagal Menyimpan', 'Terjadi kesalahan saat menyimpan data rapot.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncAttendance = async () => {
    if (!activeStudent) return;
    setIsSyncingAttendance(true);
    try {
      const q = query(
        collection(db, 'attendance'),
        where('studentId', '==', activeStudent.id)
      );
      const snap = await getDocs(q);
      let sakit = 0;
      let izin = 0;
      let alpha = 0;
      snap.forEach((d) => {
        const st = d.data()?.status;
        if (st === 'S') sakit++;
        else if (st === 'I') izin++;
        else if (st === 'A') alpha++;
      });
      setAttendance({ sakit, izin, alpha });
      showAlert(
        'Absensi Disinkronkan',
        `Ditemukan riwayat absensi ${activeStudent.name}: Sakit ${sakit}, Izin ${izin}, Alpa ${alpha}.`,
        'info'
      );
    } catch (err) {
      console.error('Gagal sinkron absensi:', err);
      showAlert('Gagal', 'Tidak dapat mengambil data absensi santri.', 'error');
    } finally {
      setIsSyncingAttendance(false);
    }
  };

  const handleQuickExport = async (rapot: RapotDocument, format: 'docx' | 'pdf') => {
    const key = `${rapot.studentId}_${format}`;
    setBusyExportKey(key);
    try {
      if (format === 'docx') {
        await exportRapotToDocx(rapot);
      } else {
        await printRapotToPdf(rapot);
      }
    } catch (err: any) {
      showAlert('Gagal Ekspor', err?.message || 'Gagal mengekspor rapot.', 'error');
    } finally {
      setBusyExportKey(null);
    }
  };

  // Category & Score item editors
  const updateCategoryTitle = (catId: string, title: string) => {
    setCategories((prev) => prev.map((c) => (c.id === catId ? { ...c, title } : c)));
  };

  const addCustomCategory = (title = 'Kategori Penilaian Lain', defaultItems = ['']) => {
    setCategories((prev) => [...prev, createEmptyRapotCategory(title, defaultItems)]);
  };

  const removeCategory = (catId: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== catId));
  };

  const addItemToCategory = (catId: string) => {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === catId ? { ...c, items: [...c.items, createScoreItem('')] } : c
      )
    );
  };

  const updateItemInCategory = (
    catId: string,
    itemId: string,
    patch: { subject?: string; score?: number | null; notes?: string }
  ) => {
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== catId) return c;
        return {
          ...c,
          items: c.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
        };
      })
    );
  };

  const removeItemFromCategory = (catId: string, itemId: string) => {
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== catId) return c;
        return { ...c, items: c.items.filter((item) => item.id !== itemId) };
      })
    );
  };

  const handleResyncSystemExams = () => {
    setCategories((prev) => syncSystemExamsIntoCategories(prev, matchingSystemExams));
    showAlert(
      'Ujian Disinkronkan',
      `${matchingSystemExams.length} ujian dari sistem telah disinkronkan tanpa menghapus nilai yang sudah diinput.`,
      'success'
    );
  };

  // ============================================================================
  // RENDER: LIST VIEW (DAFTAR SANTRI)
  // ============================================================================
  if (viewMode === 'list') {
    return (
      <div className="max-w-6xl mx-auto space-y-6 pb-10">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center">
                <Award className="w-5 h-5" />
              </span>
              {isAdmin ? 'Kelola Rapot Santri TPQ' : 'Rapot Santri'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Ujian dari sistem otomatis masuk ke Rapot. Input nilai 0–100 untuk menghitung
              rata-rata &amp; klasifikasi predikat A–E secara otomatis.
            </p>
          </div>
        </div>

        {/* Period & Class Filter Controls */}
        <Card className="border-slate-200/80 shadow-xs">
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-600 uppercase">Kelas / Tingkat</Label>
              {isAdmin ? (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                >
                  {classesList.length === 0 && <option value="">Memuat kelas...</option>}
                  {classesList.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={selectedClass || 'Belum ada kelas'}
                  readOnly
                  className="bg-slate-100 font-bold text-slate-700 cursor-not-allowed"
                />
              )}
            </div>

            {examPeriods.length > 0 ? (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-bold text-slate-600 uppercase">
                  Periode Ujian / Rapot
                </Label>
                <select
                  value={selectedPeriodId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedPeriodId(pid);
                    const found = examPeriods.find((p) => p.id === pid);
                    if (found) {
                      setSemester(found.semester || 'Ganjil');
                      setAcademicYear(found.academicYear || DEFAULT_ACADEMIC_YEAR);
                    }
                  }}
                  className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                >
                  {examPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} — Semester {p.semester} ({p.academicYear})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600 uppercase">Semester</Label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                  >
                    <option value="Ganjil">Semester Ganjil</option>
                    <option value="Genap">Semester Genap</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-600 uppercase">Tahun Ajaran</Label>
                  <Input
                    value={academicYear}
                    readOnly={!isAdmin}
                    onChange={(e) => {
                      if (isAdmin) setAcademicYear(e.target.value);
                    }}
                    placeholder="2025/2026"
                    className={`font-semibold ${!isAdmin ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''}`}
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-600 uppercase">Cari Santri</Label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Nama atau NIS..."
                  className="pl-9"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* System Exams Auto-Sync Banner */}
        <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BookCheck className="w-5 h-5 text-[#5A29D6] shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm">
              <p className="font-bold text-slate-900">
                {matchingSystemExams.length > 0
                  ? `${matchingSystemExams.length} Ujian dari Sistem Otomatis Masuk untuk ${selectedClass}`
                  : `Belum ada Ujian di Sistem untuk ${selectedClass || 'kelas ini'}`}
              </p>
              {matchingSystemExams.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {matchingSystemExams.map((ex) => (
                    <span
                      key={ex.id}
                      className="text-[11px] font-semibold bg-white text-[#2E0B85] border border-violet-200 px-2.5 py-0.5 rounded-full"
                    >
                      {ex.metadata.subject}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-slate-600 mt-0.5">
                  Anda tetap bisa menambahkan kategori &amp; mata pelajaran secara manual di dalam
                  Rapot masing-masing santri.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 text-xs font-semibold text-slate-600 bg-white px-3 py-1.5 rounded-lg border border-violet-100">
            <Users className="w-4 h-4 text-[#5A29D6]" />
            {students.length} Santri Aktif
          </div>
        </div>

        {/* Grading Legend Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-600 mr-1">Klasifikasi Nilai:</span>
          {GRADE_SCALE_INFO.map((g) => {
            const cls = classifyScore(
              g.letter === 'A' ? 95 : g.letter === 'B' ? 85 : g.letter === 'C' ? 75 : g.letter === 'D' ? 65 : 40
            );
            return (
              <span
                key={g.letter}
                className={`px-2.5 py-0.5 rounded-full border font-semibold ${cls?.badgeClass}`}
              >
                {g.letter} ({g.range}): {g.predicate}
              </span>
            );
          })}
        </div>

        {/* Student Rapot List */}
        {isLoadingData ? (
          <div className="flex flex-col items-center justify-center py-14 text-slate-500 gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-sm font-medium">Memuat daftar santri dan nilai rapot...</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200 bg-white/80">
            <CardContent className="py-12 text-center space-y-2">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">Tidak ada santri ditemukan</p>
              <p className="text-xs text-slate-500">
                Pastikan kelas sudah dipilih atau ubah kata kunci pencarian.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStudents.map((student) => {
              const saved = rapotsMap.get(student.id);
              const merged = buildMergedRapotForStudent(student);
              const stats = computeRapotStats(merged.categories);
              const isSaved = Boolean(saved);

              return (
                <Card
                  key={student.id}
                  className="border-slate-200/90 hover:border-[#5A29D6]/40 hover:shadow-md transition-all bg-white"
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col justify-between gap-4 h-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#5A29D6] bg-violet-50 px-2 py-0.5 rounded">
                            NIS: {student.id}
                          </span>
                          {isSaved ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3" />
                              Tersimpan
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                              Belum Diinput
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900 mt-1.5 truncate">
                          {student.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          Wali: {student.parentName || '-'} • {student.className}
                        </p>
                      </div>

                      {/* Average & Grade Badge */}
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Rata-Rata
                        </div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className="text-xl font-black text-slate-900">
                            {stats.average !== null ? stats.average : '-'}
                          </span>
                          {stats.classification && (
                            <span
                              className={`text-xs font-extrabold px-2 py-0.5 rounded-md border ${stats.classification.badgeClass}`}
                            >
                              {stats.classification.letter}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {stats.gradedCount}/{stats.totalItems} nilai
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={() => openEditorForStudent(student)}
                        className="h-8 bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Input Nilai
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewRapot(merged)}
                        className="h-8 text-xs font-semibold gap-1.5 text-[#5A29D6] border-violet-200 hover:bg-violet-50 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Pratinjau
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportKey === `${student.id}_docx`}
                        onClick={() => handleQuickExport(merged, 'docx')}
                        className="h-8 text-xs font-semibold gap-1.5 text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer"
                      >
                        {busyExportKey === `${student.id}_docx` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        Word
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyExportKey === `${student.id}_pdf`}
                        onClick={() => handleQuickExport(merged, 'pdf')}
                        className="h-8 text-xs font-semibold gap-1.5 text-rose-700 border-rose-200 hover:bg-rose-50 cursor-pointer"
                      >
                        {busyExportKey === `${student.id}_pdf` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Printer className="w-3.5 h-3.5" />
                        )}
                        PDF
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <RapotPreviewModal rapot={previewRapot} onClose={() => setPreviewRapot(null)} />
      </div>
    );
  }

  // ============================================================================
  // RENDER: EDITOR VIEW (INPUT NILAI RAPOT SANTRI)
  // ============================================================================
  const liveStats = computeRapotStats(categories);
  const currentDraft = buildCurrentDraftRapot();

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-16">
      {/* Top Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 px-4 md:px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setViewMode('list')}
            className="bg-white gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Daftar Santri
          </Button>
          <div className="min-w-0">
            <h2 className="font-extrabold text-slate-900 text-base md:text-lg truncate">
              Rapot: {activeStudent?.name}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              NIS: {activeStudent?.id} • {activeStudent?.className} • Semester {semester} (
              {academicYear})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentDraft && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPreviewRapot(currentDraft)}
                className="bg-white gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Pratinjau Rapot
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleQuickExport(currentDraft, 'docx')}
                disabled={busyExportKey !== null}
                className="bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Word (.docx)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleQuickExport(currentDraft, 'pdf')}
                disabled={busyExportKey !== null}
                className="bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF
              </Button>
            </>
          )}
          <Button
            size="sm"
            onClick={handleSaveRapot}
            disabled={isSaving}
            className="bg-[#5A29D6] hover:bg-[#491BB8] text-white gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Rapot
          </Button>
        </div>
      </div>

      {/* Live Average & A-E Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-slate-400">Total Nilai</p>
            <p className="text-2xl font-black text-slate-900 mt-0.5">
              {liveStats.gradedCount > 0 ? liveStats.totalScore : '-'}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-slate-400">Mapel Dinilai</p>
            <p className="text-2xl font-black text-slate-900 mt-0.5">
              {liveStats.gradedCount}{' '}
              <span className="text-sm font-semibold text-slate-400">/ {liveStats.totalItems}</span>
            </p>
          </CardContent>
        </Card>
        <Card className="border-violet-200 bg-violet-50/70">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-[#5A29D6] flex items-center gap-1">
              <Calculator className="w-3.5 h-3.5" />
              Rata-Rata Otomatis
            </p>
            <p className="text-2xl font-black text-[#2E0B85] mt-0.5">
              {liveStats.average !== null ? liveStats.average : '-'}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-slate-400">Klasifikasi (A–E)</p>
            <div className="mt-1 flex items-center gap-2">
              {liveStats.classification ? (
                <>
                  <span
                    className={`text-lg font-black px-2.5 py-0.5 rounded-lg border ${liveStats.classification.badgeClass}`}
                  >
                    {liveStats.classification.letter}
                  </span>
                  <span className="text-xs font-bold text-slate-700 truncate">
                    {liveStats.classification.predicate}
                  </span>
                </>
              ) : (
                <span className="text-xl font-bold text-slate-400">-</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grading Scale Reference */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] bg-white border border-slate-200 rounded-xl px-3.5 py-2">
        <span className="font-bold text-slate-600">Skala Nilai (0–100):</span>
        {GRADE_SCALE_INFO.map((g) => (
          <span key={g.letter} className="text-slate-600">
            <strong>{g.letter}</strong> ({g.range}: {g.predicate})
          </span>
        ))}
      </div>

      {/* Score Categories */}
      <div className="space-y-4">
        {categories.map((cat, catIdx) => {
          const catLetter = String.fromCharCode(65 + catIdx);
          return (
            <Card key={cat.id} className="border-slate-200 shadow-xs overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <span className="w-7 h-7 rounded-lg bg-[#2E0B85] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                    {catLetter}
                  </span>
                  {cat.isSystemExams ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <Input
                        value={cat.title}
                        onChange={(e) => updateCategoryTitle(cat.id, e.target.value)}
                        className="h-8 font-bold text-sm bg-white w-64 max-w-full"
                      />
                      <span className="text-[11px] font-semibold text-[#5A29D6] bg-violet-100 px-2 py-0.5 rounded-full">
                        Otomatis dari Ujian Sistem
                      </span>
                    </div>
                  ) : (
                    <Input
                      value={cat.title}
                      onChange={(e) => updateCategoryTitle(cat.id, e.target.value)}
                      placeholder="Nama Kategori (misal: Ujian Praktek / Hafalan)"
                      className="h-8 font-bold text-sm bg-white max-w-sm"
                    />
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {cat.isSystemExams && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleResyncSystemExams}
                      className="h-8 text-xs font-semibold gap-1 bg-white cursor-pointer"
                      title="Muat ulang daftar ujian dari sistem"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Sinkron Ujian
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addItemToCategory(cat.id)}
                    className="h-8 text-xs font-semibold gap-1 bg-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Item
                  </Button>
                  {!cat.isSystemExams && (
                    <button
                      type="button"
                      onClick={() => removeCategory(cat.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Hapus kategori ini"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <CardContent className="p-4 space-y-2.5">
                {cat.items.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-3 text-center">
                    Belum ada mata pelajaran pada kategori ini. Klik &quot;Tambah Item&quot; untuk
                    menambahkan.
                  </p>
                ) : (
                  cat.items.map((item, idx) => {
                    const grade = classifyScore(item.score);
                    return (
                      <div
                        key={item.id}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center p-2.5 rounded-xl border border-slate-100 bg-slate-50/50"
                      >
                        <div className="md:col-span-5 flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-400 w-5 text-center shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="flex-1 min-w-0">
                            <Input
                              value={item.subject}
                              onChange={(e) =>
                                updateItemInCategory(cat.id, item.id, { subject: e.target.value })
                              }
                              placeholder="Nama Mata Pelajaran / Materi"
                              className="h-9 bg-white text-sm font-semibold"
                            />
                            {item.examLabel && (
                              <span className="text-[10px] text-[#5A29D6] font-semibold block mt-0.5 pl-1">
                                Sumber: {item.examLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="md:col-span-2 flex items-center gap-2">
                          <Label className="text-[11px] font-bold text-slate-500 md:hidden w-16">
                            Nilai:
                          </Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="any"
                            value={item.score ?? ''}
                            onChange={(e) =>
                              updateItemInCategory(cat.id, item.id, {
                                score: clampScoreInput(e.target.value),
                              })
                            }
                            placeholder="0-100"
                            className="h-9 bg-white text-center font-extrabold text-sm"
                          />
                        </div>

                        <div className="md:col-span-2 flex items-center md:justify-center gap-2">
                          <Label className="text-[11px] font-bold text-slate-500 md:hidden w-16">
                            Predikat:
                          </Label>
                          {grade ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-extrabold ${grade.badgeClass}`}
                            >
                              {grade.letter}
                              <span className="font-semibold text-[11px] hidden sm:inline">
                                ({grade.predicate})
                              </span>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 font-semibold">—</span>
                          )}
                        </div>

                        <div className="md:col-span-3 flex items-center gap-1.5">
                          <Input
                            value={item.notes || ''}
                            onChange={(e) =>
                              updateItemInCategory(cat.id, item.id, { notes: e.target.value })
                            }
                            placeholder={
                              grade ? `Ket. (default: ${grade.predicate})` : 'Keterangan opsional...'
                            }
                            className="h-9 bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => removeItemFromCategory(cat.id, item.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          );
        })}

        {/* Add Other Categories Bar */}
        <Card className="border-dashed border-2 border-slate-200 bg-white/80">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#5A29D6]" />
                Tambah Kategori Penilaian Lain (Otomatis masuk hitungan rata-rata)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_PRESETS.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => addCustomCategory(preset.title, preset.defaultItems)}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-violet-50 hover:bg-violet-100 text-[#5A29D6] border border-violet-200 transition-colors cursor-pointer"
                  >
                    + {preset.title}
                  </button>
                ))}
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => addCustomCategory('Kategori Lainnya', [''])}
              className="gap-1.5 bg-white font-semibold text-xs shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              Kategori Custom
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Personality, Attendance, Notes & Sign-off */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Personality */}
        <Card className="border-slate-200 shadow-xs bg-white">
          <CardContent className="p-5 space-y-3.5">
            <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
              Sikap &amp; Kepribadian
            </h3>
            {(
              [
                ['kelakuan', '1. Kelakuan / Akhlak'],
                ['kerajinan', '2. Kerajinan'],
                ['kebersihan', '3. Kebersihan & Kerapihan'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="grid grid-cols-2 items-center gap-3">
                <Label className="text-xs font-semibold text-slate-700">{label}</Label>
                <select
                  value={personality[key]}
                  onChange={(e) =>
                    setPersonality((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  {PERSONALITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Attendance */}
        <Card className="border-slate-200 shadow-xs bg-white">
          <CardContent className="p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wide">
                Ketidakhadiran (Hari)
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSyncingAttendance}
                onClick={handleSyncAttendance}
                className="h-7 text-[11px] font-semibold gap-1 cursor-pointer"
              >
                {isSyncingAttendance ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Sinkron Absensi
              </Button>
            </div>
            {(
              [
                ['sakit', '1. Sakit'],
                ['izin', '2. Izin'],
                ['alpha', '3. Tanpa Keterangan (Alpa)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="grid grid-cols-2 items-center gap-3">
                <Label className="text-xs font-semibold text-slate-700">{label}</Label>
                <Input
                  type="number"
                  min={0}
                  value={attendance[key]}
                  onChange={(e) =>
                    setAttendance((prev) => ({
                      ...prev,
                      [key]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="h-9 text-center font-bold"
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Notes, Decision & Signatures */}
      <Card className="border-slate-200 shadow-xs bg-white">
        <CardContent className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label className="font-bold text-slate-700 text-xs uppercase">
              Catatan Ustadz / Ustadzah
            </Label>
            <textarea
              rows={3}
              value={teacherNotes}
              onChange={(e) => setTeacherNotes(e.target.value)}
              placeholder="Contoh: Alhamdulillah ananda rajin mengaji dan hafalannya lancar. Pertahankan!"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700 text-xs uppercase">Tanggal Rapot</Label>
              <Input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="font-bold text-slate-700 text-xs uppercase">
                Nama Guru / Wali Kelas
              </Label>
              <Input
                list={isAdmin ? 'rapot-teachers-list' : undefined}
                value={isAdmin ? editTeacherName : teacherName}
                readOnly={!isAdmin}
                onChange={(e) => {
                  if (isAdmin) setEditTeacherName(e.target.value);
                }}
                className={!isAdmin ? 'bg-slate-100 font-semibold cursor-not-allowed' : ''}
              />
              {isAdmin && (
                <datalist id="rapot-teachers-list">
                  {allTeachersList.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <Label className="font-bold text-slate-700 text-xs uppercase">
                  Nama Ketua / Kepala TPQ
                </Label>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                  Pengaturan Admin
                </span>
              </div>
              <Input
                value={isAdmin ? principalName : systemPrincipalName}
                readOnly={!isAdmin}
                onChange={(e) => {
                  if (isAdmin) setPrincipalName(e.target.value);
                }}
                placeholder="Diatur di Pengaturan Admin"
                className={!isAdmin ? 'bg-slate-100 font-semibold cursor-not-allowed' : ''}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <RapotPreviewModal rapot={previewRapot} onClose={() => setPreviewRapot(null)} />
    </div>
  );
}
