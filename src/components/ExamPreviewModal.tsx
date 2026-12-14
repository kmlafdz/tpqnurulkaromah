import { useEffect, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { X, FileText, Printer, KeyRound, ClipboardList, Loader2 } from '@/components/VadivamIcons';
import { Button } from '@/components/ui/button';
import { isNativeApp } from '@/lib/platform';
import type { ExamDocument } from '@/lib/examTypes';
import {
  type ExportMode,
  buildExamPrintHtml,
  exportExamToDocx,
  printExamToPdf,
} from '@/lib/examExporter';

interface ExamPreviewModalProps {
  exam: ExamDocument | null;
  initialMode?: ExportMode;
  onClose: () => void;
}

export default function ExamPreviewModal({
  exam,
  initialMode = 'questions',
  onClose,
}: ExamPreviewModalProps) {
  const [mode, setMode] = useState<ExportMode>(initialMode);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, exam?.id]);

  useEffect(() => {
    if (!exam) return;
    let cancelled = false;
    setIsLoading(true);
    buildExamPrintHtml(exam, mode)
      .then((html) => {
        if (!cancelled) setPreviewHtml(html);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [exam, mode]);

  if (!exam) return null;

  const handleDownloadDocx = async () => {
    setIsExportingDocx(true);
    try {
      await exportExamToDocx(exam, mode);
    } catch (err: any) {
      alert(err?.message || 'Gagal mengekspor dokumen Word (.docx).');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handlePrintPdf = async () => {
    setIsExportingPdf(true);
    try {
      await printExamToPdf(exam, mode);
    } catch (err: any) {
      alert(err?.message || 'Gagal menyiapkan cetak PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 md:p-6">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm md:text-base truncate">
                Pratinjau Cetak — {exam.metadata.subject || 'Mata Pelajaran'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Kop otomatis dari <code className="font-mono text-[11px]">format_surat.docx</code> •{' '}
                {exam.multipleChoice.length} PG &amp; {exam.essays.length} Essay
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Toggle Soal vs Kunci Jawaban */}
            <div className="inline-flex rounded-xl bg-slate-200/80 p-1">
              <button
                type="button"
                onClick={() => setMode('questions')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'questions'
                    ? 'bg-white text-[#2E0B85] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Lembar Soal
              </button>
              <button
                type="button"
                onClick={() => setMode('answer_key')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  mode === 'answer_key'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Kunci Jawaban
              </button>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={handleDownloadDocx}
              disabled={isExportingDocx}
              className="border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800 font-semibold text-xs gap-1.5 cursor-pointer"
            >
              {isExportingDocx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              Unduh Word (.docx)
            </Button>

            <Button
              size="sm"
              onClick={handlePrintPdf}
              disabled={isExportingPdf}
              className="bg-[#5A29D6] hover:bg-[#491BB8] text-white font-semibold text-xs gap-1.5 cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              {isNativeApp() ? 'Unduh PDF' : 'Cetak / Simpan PDF'}
            </Button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
              aria-label="Tutup pratinjau"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Paper Canvas */}
        <div className="flex-1 bg-slate-200/80 overflow-y-auto p-4 md:p-8 flex justify-center">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-[#5A29D6]" />
              <p className="text-sm font-medium">Memuat pratinjau dokumen dengan kop surat...</p>
            </div>
          ) : (
            <div className="w-full max-w-[210mm] bg-white shadow-xl rounded-sm overflow-hidden border border-slate-300 min-h-[297mm]">
              <iframe
                title="Pratinjau Lembar Ujian"
                srcDoc={previewHtml}
                className="w-full h-full min-h-[297mm] border-0"
              />
            </div>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
