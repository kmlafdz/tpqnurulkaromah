import { useEffect, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { FileText, Loader2, Mail, Printer, X } from '@/components/VadivamIcons';
import { Button } from '@/components/ui/button';
import { isNativeApp } from '@/lib/platform';
import type { LetterDocument } from '@/lib/suratTypes';
import {
  buildLetterPrintHtml,
  exportLetterToDocx,
  printLetterToPdf,
} from '@/lib/suratExporter';

interface SuratPreviewModalProps {
  letter: LetterDocument | null;
  onClose: () => void;
}

export default function SuratPreviewModal({ letter, onClose }: SuratPreviewModalProps) {
  const [previewHtml, setPreviewHtml] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  useEffect(() => {
    if (!letter) return;
    let cancelled = false;
    setIsLoading(true);
    buildLetterPrintHtml(letter)
      .then((html) => {
        if (!cancelled) setPreviewHtml(html);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [letter]);

  if (!letter) return null;

  const handleDownloadDocx = async () => {
    setIsExportingDocx(true);
    try {
      await exportLetterToDocx(letter);
    } catch (err: any) {
      alert(err?.message || 'Gagal mengekspor surat ke Word (.docx).');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handlePrintPdf = async () => {
    setIsExportingPdf(true);
    try {
      await printLetterToPdf(letter);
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
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#5A29D6]/10 text-[#5A29D6] flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm md:text-base truncate">
                Pratinjau Surat — {letter.subject || 'Tanpa Perihal'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                No: {letter.letterNumber || '-'} • Kop otomatis dari format_surat.docx
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

        <div className="flex-1 bg-slate-200/80 overflow-y-auto p-4 md:p-8 flex justify-center">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-[#5A29D6]" />
              <p className="text-sm font-medium">Memuat pratinjau surat...</p>
            </div>
          ) : (
            <div className="w-full max-w-[210mm] bg-white shadow-xl rounded-sm overflow-hidden border border-slate-300 min-h-[297mm]">
              <iframe
                title="Pratinjau Surat Resmi"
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
