import type { ExamDocument } from './examTypes';

export type GradeLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface GradeClassification {
  letter: GradeLetter;
  predicate: string;
  badgeClass: string;
  hexColor: string;
}

export interface RapotScoreItem {
  id: string;
  examId?: string;
  subject: string;
  examLabel?: string;
  score: number | null;
  notes?: string;
}

export interface RapotCategory {
  id: string;
  title: string;
  isSystemExams?: boolean;
  items: RapotScoreItem[];
}

export interface RapotPersonality {
  kelakuan: string;
  kerajinan: string;
  kebersihan: string;
}

export interface RapotAttendance {
  sakit: number;
  izin: number;
  alpha: number;
}

export interface RapotDocument {
  id: string;
  periodId?: string;
  periodTitle?: string;
  studentId: string;
  studentName: string;
  parentName: string;
  className: string;
  teacherId: string;
  teacherName: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  reportDate: string;
  principalName: string;
  categories: RapotCategory[];
  personality: RapotPersonality;
  attendance: RapotAttendance;
  teacherNotes: string;
  decision?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RapotStats {
  totalScore: number;
  gradedCount: number;
  totalItems: number;
  average: number | null;
  classification: GradeClassification | null;
}

export const GRADE_SCALE_INFO = [
  { letter: 'A' as GradeLetter, range: '90 – 100', predicate: 'Sangat Baik' },
  { letter: 'B' as GradeLetter, range: '80 – 89', predicate: 'Baik' },
  { letter: 'C' as GradeLetter, range: '70 – 79', predicate: 'Cukup' },
  { letter: 'D' as GradeLetter, range: '60 – 69', predicate: 'Kurang' },
  { letter: 'E' as GradeLetter, range: '0 – 59', predicate: 'Perlu Bimbingan' },
];

export const CATEGORY_PRESETS: { title: string; defaultItems: string[] }[] = [
  {
    title: 'Ujian Praktek & Ibadah',
    defaultItems: ['Praktek Wudhu', 'Praktek Sholat', 'Bacaan Doa Harian'],
  },
  {
    title: 'Hafalan & Tahsin Al-Qur\'an',
    defaultItems: ['Tahfidz Surat Pendek', 'Kelancaran Membaca / Iqro', 'Tajwid & Makharijul Huruf'],
  },
  {
    title: 'Keterampilan & Khat',
    defaultItems: ['Menulis Huruf Hijaiyah / Khat', 'Adab & Akhlak Keseharian'],
  },
];

export const PERSONALITY_OPTIONS = ['Sangat Baik', 'Baik', 'Cukup', 'Perlu Bimbingan'];

export const DECISION_OPTIONS = [
  'Naik ke Kelas / Jilid Berikutnya',
  'Lulus / Khatam',
  'Tetap di Kelas / Perlu Pemantapan',
];

export function classifyScore(score: number | null | undefined): GradeClassification | null {
  if (score === null || score === undefined || Number.isNaN(score)) return null;
  const val = Math.max(0, Math.min(100, Number(score)));
  if (val >= 90) {
    return {
      letter: 'A',
      predicate: 'Sangat Baik',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      hexColor: '166534',
    };
  }
  if (val >= 80) {
    return {
      letter: 'B',
      predicate: 'Baik',
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
      hexColor: '1E40AF',
    };
  }
  if (val >= 70) {
    return {
      letter: 'C',
      predicate: 'Cukup',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      hexColor: '92400E',
    };
  }
  if (val >= 60) {
    return {
      letter: 'D',
      predicate: 'Kurang',
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300',
      hexColor: '9A3412',
    };
  }
  return {
    letter: 'E',
    predicate: 'Perlu Bimbingan',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    hexColor: '9F1239',
  };
}

export function clampScoreInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (Number.isNaN(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

export function computeRapotStats(categories: RapotCategory[]): RapotStats {
  let totalScore = 0;
  let gradedCount = 0;
  let totalItems = 0;

  for (const cat of categories) {
    for (const item of cat.items) {
      totalItems++;
      if (item.score !== null && item.score !== undefined && !Number.isNaN(item.score)) {
        totalScore += Number(item.score);
        gradedCount++;
      }
    }
  }

  const average = gradedCount > 0 ? Math.round((totalScore / gradedCount) * 10) / 10 : null;
  return {
    totalScore: Math.round(totalScore * 10) / 10,
    gradedCount,
    totalItems,
    average,
    classification: classifyScore(average),
  };
}

export function buildRapotDocId(
  studentId: string,
  academicYear: string,
  semester: 'Ganjil' | 'Genap',
  periodId?: string
): string {
  if (periodId) {
    return `${studentId}_${periodId}`;
  }
  const safeYear = (academicYear || '2025-2026').replace(/[^a-zA-Z0-9]+/g, '-');
  return `${studentId}_${safeYear}_${semester.toLowerCase()}`;
}

export function createEmptyRapotCategory(title = '', itemNames: string[] = ['']): RapotCategory {
  return {
    id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    isSystemExams: false,
    items: itemNames.map((name) => createScoreItem(name)),
  };
}

export function createScoreItem(subject = '', examId?: string, examLabel?: string): RapotScoreItem {
  return {
    id: examId ? `sys_${examId}` : `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    examId,
    subject,
    examLabel,
    score: null,
    notes: '',
  };
}

/**
 * Merges matching exams from the `exams` collection into the first category (`system_exams`)
 * while preserving any scores/notes already entered and any extra custom items added by the teacher.
 */
export function syncSystemExamsIntoCategories(
  existingCategories: RapotCategory[],
  matchingExams: ExamDocument[]
): RapotCategory[] {
  const existingSysCat = existingCategories.find((c) => c.id === 'system_exams' || c.isSystemExams);
  const otherCategories = existingCategories.filter(
    (c) => c.id !== 'system_exams' && !c.isSystemExams
  );

  const existingByExamId = new Map<string, RapotScoreItem>();
  const manualItemsInSys: RapotScoreItem[] = [];

  if (existingSysCat) {
    for (const item of existingSysCat.items) {
      if (item.examId) {
        existingByExamId.set(item.examId, item);
      } else {
        manualItemsInSys.push(item);
      }
    }
  }

  const syncedItems: RapotScoreItem[] = matchingExams.map((exam) => {
    const prev = existingByExamId.get(exam.id);
    if (prev) {
      return {
        ...prev,
        subject: exam.metadata.subject || prev.subject,
        examLabel: exam.metadata.title || prev.examLabel,
      };
    }
    return createScoreItem(
      exam.metadata.subject || 'Mata Pelajaran',
      exam.id,
      exam.metadata.title || undefined
    );
  });

  const sysCategory: RapotCategory = {
    id: 'system_exams',
    title: existingSysCat?.title || 'Ujian Tertulis (Sistem Ujian)',
    isSystemExams: true,
    items: [...syncedItems, ...manualItemsInSys],
  };

  return [sysCategory, ...otherCategories];
}

export function formatIndonesianReportDate(dateStr: string): string {
  if (!dateStr) return '..............................';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
