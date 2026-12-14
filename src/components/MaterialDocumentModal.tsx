import { useEffect, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { getKopHeaderFromTemplate } from '@/lib/examExporter';
type KopHeaderData = Awaited<ReturnType<typeof getKopHeaderFromTemplate>>;
import {
  exportMaterialToDocx,
  formatMaterialClassLabel,
  printMaterialToPdf,
  sanitizeMaterialHtml,
} from '@/lib/materiExporter';
import type { MaterialItem } from '@/pages/guru/Materi';
import { Button } from '@/components/ui/button';
import { isNativeApp } from '@/lib/platform';
import { Download, FileText, Loader2, Printer, X } from '@/components/VadivamIcons';

interface MaterialDocumentModalProps {
  item: MaterialItem | null;
  onClose: () => void;
}

export default function MaterialDocumentModal({ item, onClose }: MaterialDocumentModalProps) {
  const [kopHeader, setKopHeader] = useState<KopHeaderData | null>(null);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);

  useEffect(() => {
    if (!item) return;
    let active = true;
    getKopHeaderFromTemplate()
      .then((h) => {
        if (active) setKopHeader(h);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [item]);

  if (!item) return null;

  const dateLabel = new Date(item.createdAt || Date.now()).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const classLabel = formatMaterialClassLabel(item);

  const handleDocx = async () => {
    setExportingDocx(true);
    try {
      await exportMaterialToDocx(item);
    } catch (err) {
      console.error('Export docx failed:', err);
    } finally {
      setExportingDocx(false);
    }
  };

  const handlePdf = async () => {
    setPrintingPdf(true);
    try {
      await printMaterialToPdf(item);
    } catch (err) {
      console.error('Print PDF failed:', err);
    } finally {
      setPrintingPdf(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[999] bg-slate-900/70 backdrop-blur-sm flex items-stretch sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-slate-100 rounded-none sm:rounded-3xl w-full max-w-4xl h-full sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border-0 sm:border sm:border-slate-200">
        {/* Top Action Bar */}
        <div className="px-4 sm:px-5 pt-notch pb-3 sm:py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-100 text-[#5A29D6] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-900 truncate">{item.title}</h3>
              <p className="text-[11px] text-slate-500 truncate">
                {item.categoryName} &bull; {classLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleDocx}
              disabled={exportingDocx}
              className="h-8 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold gap-1.5 cursor-pointer"
            >
              {exportingDocx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Word (.docx)
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handlePdf}
              disabled={printingPdf}
              className="h-8 bg-[#5A29D6] hover:bg-[#491BB8] text-white text-xs font-bold gap-1.5 cursor-pointer"
            >
              {printingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              {isNativeApp() ? 'Unduh PDF' : 'PDF / Cetak'}
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Paper Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 max-w-3xl mx-auto p-5 sm:p-10 font-serif text-slate-900">
            {/* Automatic Kop Surat Header */}
            {kopHeader && (
              <div className="flex items-center justify-between gap-3 pb-3 border-b-[3px] border-double border-slate-900 mb-5">
                {kopHeader.leftLogoDataUrl ? (
                  <img
                    src={kopHeader.leftLogoDataUrl}
                    alt="Logo Kiri"
                    className="w-12 h-12 sm:w-16 sm:h-16 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-12 sm:w-16 shrink-0" />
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
                    className="w-12 h-12 sm:w-16 sm:h-16 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-12 sm:w-16 shrink-0" />
                )}
              </div>
            )}

            {/* Document Title & Meta */}
            <h1 className="text-center text-base sm:text-xl font-bold uppercase tracking-wide text-slate-950">
              {item.title}
            </h1>
            <p className="text-center text-[11px] sm:text-xs text-slate-500 mt-1 pb-3 mb-5 border-b border-slate-200 font-sans">
              Kategori: <strong className="text-slate-700">{item.categoryName}</strong> &bull;
              Kelas: <strong className="text-slate-700">{classLabel}</strong> &bull; Pengajar:{' '}
              <strong className="text-slate-700">{item.teacherName}</strong> &bull; {dateLabel}
            </p>

            {/* Formatted Rich Content */}
            <div
              className="materi-doc-content text-sm sm:text-[15px] leading-relaxed text-slate-800"
              dangerouslySetInnerHTML={{ __html: sanitizeMaterialHtml(item.contentHtml || '') }}
            />
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
