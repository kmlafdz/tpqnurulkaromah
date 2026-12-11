export type PgOptionCount = 3 | 4 | 5;

export interface ExamMetadata {
  title: string;
  subject: string;
  className: string;
  academicYear: string;
  examDate: string;
  duration: string;
  instructions: string;
  showScoreBox: boolean;
  pgOptionCount: PgOptionCount;
  essayLines: number;
}

export interface MultipleChoiceQuestion {
  id: string;
  text: string;
  isArabic: boolean;
  imageDataUrl?: string;
  options: string[];
  correctAnswer: number; // 0=A, 1=B, 2=C, 3=D, 4=E, -1=belum dipilih
}

export interface EssayQuestion {
  id: string;
  text: string;
  isArabic: boolean;
  imageDataUrl?: string;
  answerKey: string;
  points?: number;
}

export interface ExamDocument {
  id: string;
  teacherId: string;
  teacherName: string;
  periodId?: string;
  metadata: ExamMetadata;
  multipleChoice: MultipleChoiceQuestion[];
  essays: EssayQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface ExamPeriod {
  id: string;
  title: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  isActive: boolean;
  notes?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type ExamPeriodStatus = 'running' | 'upcoming' | 'ended' | 'inactive';

export function getLocalTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getExamPeriodStatus(
  period: ExamPeriod,
  today = getLocalTodayDateString()
): ExamPeriodStatus {
  if (!period.isActive) return 'inactive';
  if (period.startDate && today < period.startDate) return 'upcoming';
  if (period.endDate && today > period.endDate) return 'ended';
  return 'running';
}

export function findRunningExamPeriod(
  periods: ExamPeriod[],
  today = getLocalTodayDateString()
): ExamPeriod | null {
  return periods.find((p) => getExamPeriodStatus(p, today) === 'running') || null;
}

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

export const DEFAULT_INSTRUCTIONS =
  '1. Berdoalah sebelum mulai mengerjakan soal.\n' +
  '2. Tulis nama lengkap dan kelas pada kolom yang telah disediakan.\n' +
  '3. Bacalah setiap soal dengan teliti sebelum menjawab.\n' +
  '4. Kerjakan soal yang paling mudah terlebih dahulu.\n' +
  '5. Periksa kembali jawaban Anda sebelum dikumpulkan kepada guru.';

export const DEFAULT_EXAM_METADATA: ExamMetadata = {
  title: 'UJIAN TENGAH SEMESTER (UTS)',
  subject: '',
  className: '',
  academicYear: '2025/2026',
  examDate: new Date().toISOString().split('T')[0],
  duration: '60 Menit',
  instructions: DEFAULT_INSTRUCTIONS,
  showScoreBox: true,
  pgOptionCount: 4,
  essayLines: 3,
};

export interface StyledTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

const FORMAT_TAG_REGEX = /(<\/?(?:b|strong|i|em|u)>)/gi;

function decodeBasicEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

/**
 * Parses lightweight inline formatting tags (<b>, <i>, <u>) into flat styled runs
 * while remaining safe for legacy plain-text questions.
 */
export function parseFormattedText(input: string): StyledTextRun[] {
  if (!input) return [];
  const parts = input.split(FORMAT_TAG_REGEX);
  const runs: StyledTextRun[] = [];
  let bold = 0;
  let italic = 0;
  let underline = 0;

  for (const part of parts) {
    if (!part) continue;
    const lower = part.toLowerCase();
    if (lower === '<b>' || lower === '<strong>') {
      bold++;
    } else if (lower === '</b>' || lower === '</strong>') {
      bold = Math.max(0, bold - 1);
    } else if (lower === '<i>' || lower === '<em>') {
      italic++;
    } else if (lower === '</i>' || lower === '</em>') {
      italic = Math.max(0, italic - 1);
    } else if (lower === '<u>') {
      underline++;
    } else if (lower === '</u>') {
      underline = Math.max(0, underline - 1);
    } else {
      runs.push({
        text: decodeBasicEntities(part),
        bold: bold > 0,
        italic: italic > 0,
        underline: underline > 0,
      });
    }
  }

  return runs;
}

export function stripFormattingTags(input: string): string {
  return parseFormattedText(input)
    .map((r) => r.text)
    .join('');
}

export function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(
    stripFormattingTags(text)
  );
}

export function hasLatinChars(text: string): boolean {
  return /[A-Za-z0-9]/.test(stripFormattingTags(text));
}

export interface BidiSegment {
  text: string;
  isArabic: boolean;
}

const ARABIC_RUN_REGEX =
  /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u060C\u061B\u061F]+[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*)/g;

/**
 * Splits a single line of mixed Indonesian + Arabic text into ordered segments
 * so each script renders with its proper font and direction without flipping
 * surrounding Latin sentences.
 */
export function segmentBidiText(text: string): BidiSegment[] {
  if (!text) return [];
  const segments: BidiSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(ARABIC_RUN_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ text: text.slice(lastIndex, idx), isArabic: false });
    }
    segments.push({ text: match[0], isArabic: true });
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isArabic: false });
  }

  return segments;
}

/**
 * Determines whether a question/option should use full RTL paragraph alignment
 * (only when explicitly marked Arabic RTL or when there are no Latin characters).
 */
export function shouldUseRtlParagraph(text: string, explicitArabic: boolean): boolean {
  if (explicitArabic) return true;
  return hasArabicChars(text) && !hasLatinChars(text);
}

/**
 * Shuffles multiple-choice options while keeping correctAnswer pointing to the right option.
 */
export function shuffleMcqOptions(
  question: MultipleChoiceQuestion,
  optionCount: number
): MultipleChoiceQuestion {
  const count = Math.max(2, Math.min(optionCount, question.options.length));
  const indexed = question.options.slice(0, count).map((opt, idx) => ({
    opt,
    isCorrect: idx === question.correctAnswer,
  }));

  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }

  const nextOptions = [...question.options];
  let nextCorrect = -1;
  indexed.forEach((item, idx) => {
    nextOptions[idx] = item.opt;
    if (item.isCorrect) nextCorrect = idx;
  });

  return {
    ...question,
    options: nextOptions,
    correctAnswer: nextCorrect,
  };
}

export function createEmptyMcq(optionCount: PgOptionCount = 4): MultipleChoiceQuestion {
  return {
    id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text: '',
    isArabic: false,
    options: Array.from({ length: optionCount }, () => ''),
    correctAnswer: -1,
  };
}

export function createEmptyEssay(): EssayQuestion {
  return {
    id: `es_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text: '',
    isArabic: false,
    answerKey: '',
    points: 10,
  };
}

export function formatIndonesianDate(dateStr: string): string {
  if (!dateStr) return '....................................';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Compresses an uploaded image file into a compact data URL so it fits safely in Firestore
 * and embeds cleanly into both Word (.docx) and PDF exports.
 */
export function compressQuestionImage(file: File, maxWidth = 720, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak didukung browser.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
