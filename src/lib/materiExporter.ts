import JSZip from 'jszip';
import { getKopHeaderFromTemplate } from './examExporter';
import { downloadBlobOrDataUrl, printOrDownloadHtmlPdf } from './downloadFile';
import type { MaterialItem } from '@/pages/guru/Materi';

const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isMaterialForClass(item: MaterialItem, studentClass: string): boolean {
  const normStudent = (studentClass || '').trim().toUpperCase();
  if (Array.isArray(item.targetClasses) && item.targetClasses.length > 0) {
    const upper = item.targetClasses.map((c) => c.trim().toUpperCase());
    if (upper.includes('SEMUA')) return true;
    if (!normStudent) return true;
    return upper.includes(normStudent);
  }
  const cls = (item.className || '').trim().toUpperCase();
  if (cls === 'SEMUA' || cls === '') return true;
  if (!normStudent) return true;
  if (cls.includes(',')) {
    return cls
      .split(',')
      .map((c) => c.trim())
      .includes(normStudent);
  }
  return cls === normStudent;
}

export function formatMaterialClassLabel(item: MaterialItem): string {
  if (Array.isArray(item.targetClasses) && item.targetClasses.length > 0) {
    const upper = item.targetClasses.map((c) => c.trim().toUpperCase());
    if (upper.includes('SEMUA')) return 'Semua Kelas';
    return item.targetClasses.join(', ');
  }
  if (!item.className || item.className.toUpperCase() === 'SEMUA') return 'Semua Kelas';
  return item.className;
}

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  sizeHalfPt?: number;
  fontFamily?: string;
  color?: string;
  rtl?: boolean;
}

function cssColorToDocxHex(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const val = raw.trim().toLowerCase();
  if (!val) return undefined;
  if (val.startsWith('#')) {
    const hex = val.slice(1);
    if (hex.length === 3 && /^[0-9a-f]{3}$/.test(hex)) {
      return (hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]).toUpperCase();
    }
    if (hex.length === 6 && /^[0-9a-f]{6}$/.test(hex)) {
      return hex.toUpperCase();
    }
    return undefined;
  }
  const rgbMatch = val.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`.toUpperCase();
  }
  return undefined;
}

function mapExecFontSizeToHalfPt(sizeAttr: string | null): number | undefined {
  switch (sizeAttr) {
    case '1':
      return 16;
    case '2':
      return 19;
    case '3':
      return 22;
    case '4':
      return 26;
    case '5':
      return 32;
    case '6':
      return 40;
    case '7':
      return 48;
    default:
      return undefined;
  }
}

function buildXmlRun(text: string, style: RunStyle): string {
  if (!text) return '';
  const isArabic = style.rtl || ARABIC_REGEX.test(text);
  const size = style.sizeHalfPt ?? (isArabic ? 28 : 22);
  const cleanFont = style.fontFamily
    ? style.fontFamily.split(',')[0].replace(/['"]/g, '').trim()
    : '';
  const font = cleanFont || (isArabic ? 'Traditional Arabic' : 'Times New Roman');
  const rPr = [
    `<w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}" w:cs="${escapeXml(font)}"/>`,
    style.bold ? '<w:b/><w:bCs/>' : '',
    style.italic ? '<w:i/><w:iCs/>' : '',
    style.underline ? '<w:u w:val="single"/>' : '',
    style.color ? `<w:color w:val="${style.color}"/>` : '',
    isArabic ? '<w:rtl/>' : '',
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
  ]
    .filter(Boolean)
    .join('');
  return `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function collectRunsFromNode(node: Node, style: RunStyle): string[] {
  const runs: string[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (text) runs.push(buildXmlRun(text, style));
    return runs;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return runs;

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    runs.push('<w:r><w:br/></w:r>');
    return runs;
  }

  const nextStyle: RunStyle = { ...style };
  if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
  if (tag === 'i' || tag === 'em') nextStyle.italic = true;
  if (tag === 'u') nextStyle.underline = true;
  if (el.getAttribute('dir') === 'rtl' || el.style?.direction === 'rtl') nextStyle.rtl = true;

  const faceAttr = el.getAttribute('face');
  if (faceAttr) nextStyle.fontFamily = faceAttr;
  else if (el.style?.fontFamily) nextStyle.fontFamily = el.style.fontFamily;

  const mappedSize = mapExecFontSizeToHalfPt(el.getAttribute('size'));
  if (mappedSize) nextStyle.sizeHalfPt = mappedSize;

  const parsedColor = cssColorToDocxHex(el.getAttribute('color') || el.style?.color);
  if (parsedColor) nextStyle.color = parsedColor;

  el.childNodes.forEach((child) => {
    runs.push(...collectRunsFromNode(child, nextStyle));
  });
  return runs;
}

function getAlignFromElement(el: HTMLElement): 'left' | 'center' | 'right' | 'both' | undefined {
  const alignAttr = (el.getAttribute('align') || '').toLowerCase();
  const textAlign = (el.style?.textAlign || '').toLowerCase();
  const val = textAlign || alignAttr;
  if (val === 'center') return 'center';
  if (val === 'right') return 'right';
  if (val === 'justify') return 'both';
  if (val === 'left') return 'left';
  return undefined;
}

function xmlPara(
  runsXml: string,
  opts?: {
    align?: 'left' | 'center' | 'right' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    indentLeft?: number;
    hanging?: number;
    rtl?: boolean;
    borderBottom?: boolean;
  }
): string {
  const pPrParts: string[] = [];
  if (opts?.rtl) pPrParts.push('<w:bidi/>');
  if (opts?.align) pPrParts.push(`<w:jc w:val="${opts.align}"/>`);
  if (opts?.indentLeft !== undefined || opts?.hanging !== undefined) {
    const left = opts.indentLeft ?? 0;
    const hanging = opts.hanging ? ` w:hanging="${opts.hanging}"` : '';
    pPrParts.push(`<w:ind w:left="${left}"${hanging}/>`);
  }
  if (opts?.borderBottom) {
    pPrParts.push(
      '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="94A3B8"/></w:pBdr>'
    );
  }
  pPrParts.push(
    `<w:spacing w:before="${opts?.spaceBefore ?? 40}" w:after="${opts?.spaceAfter ?? 100}" w:line="280" w:lineRule="auto"/>`
  );
  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${runsXml}</w:p>`;
}

function htmlToDocxParagraphs(html: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return [];

  const paragraphs: string[] = [];

  const processBlock = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        paragraphs.push(xmlPara(buildXmlRun(txt, { sizeHalfPt: 22 })));
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      const isOrdered = tag === 'ol';
      let index = 1;
      el.childNodes.forEach((li) => {
        if (li.nodeType === Node.ELEMENT_NODE && (li as HTMLElement).tagName.toLowerCase() === 'li') {
          const liEl = li as HTMLElement;
          const prefix = isOrdered ? `${index++}. ` : '• ';
          const isRtl = liEl.getAttribute('dir') === 'rtl' || liEl.style?.direction === 'rtl';
          const runs = [
            buildXmlRun(prefix, { bold: true, sizeHalfPt: 22, rtl: isRtl }),
            ...collectRunsFromNode(liEl, { sizeHalfPt: 22, rtl: isRtl }),
          ].join('');
          paragraphs.push(
            xmlPara(runs, {
              align: getAlignFromElement(liEl) || (isRtl ? 'right' : 'left'),
              indentLeft: 480,
              hanging: 240,
              spaceBefore: 20,
              spaceAfter: 60,
              rtl: isRtl,
            })
          );
        }
      });
      return;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const sizeHalfPt = tag === 'h1' ? 30 : tag === 'h2' ? 26 : 24;
      const isRtl = el.getAttribute('dir') === 'rtl' || el.style?.direction === 'rtl';
      const runs = collectRunsFromNode(el, { bold: true, sizeHalfPt, rtl: isRtl }).join('');
      paragraphs.push(
        xmlPara(runs, {
          align: getAlignFromElement(el) || (isRtl ? 'right' : 'left'),
          spaceBefore: 160,
          spaceAfter: 80,
          rtl: isRtl,
        })
      );
      return;
    }

    if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
      // If div contains nested block elements, recurse
      const hasBlockChild = Array.from(el.children).some((c) =>
        ['p', 'div', 'ul', 'ol', 'h1', 'h2', 'h3', 'blockquote'].includes(c.tagName.toLowerCase())
      );
      if (tag === 'div' && hasBlockChild) {
        el.childNodes.forEach(processBlock);
        return;
      }

      const isRtl =
        el.getAttribute('dir') === 'rtl' ||
        el.style?.direction === 'rtl' ||
        (ARABIC_REGEX.test(el.textContent || '') &&
          !/[a-zA-Z]{3,}/.test(el.textContent || ''));
      const runs = collectRunsFromNode(el, {
        sizeHalfPt: isRtl ? 30 : 22,
        rtl: isRtl,
      }).join('');
      paragraphs.push(
        xmlPara(runs, {
          align: getAlignFromElement(el) || (isRtl ? 'right' : 'left'),
          spaceBefore: 40,
          spaceAfter: 100,
          indentLeft: tag === 'blockquote' ? 420 : undefined,
          rtl: isRtl,
        })
      );
      return;
    }

    // Inline fallback
    const runs = collectRunsFromNode(el, { sizeHalfPt: 22 }).join('');
    if (runs) paragraphs.push(xmlPara(runs));
  };

  root.childNodes.forEach(processBlock);
  return paragraphs;
}

export async function exportMaterialToDocx(item: MaterialItem): Promise<void> {
  const res = await fetch('/format_surat.docx');
  if (!res.ok) {
    throw new Error('File template /format_surat.docx tidak ditemukan.');
  }
  const buf = await res.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Struktur template format_surat.docx tidak lengkap.');
  }

  const origDocXml = await docFile.async('string');
  const bodyParts: string[] = [];

  const dateLabel = new Date(item.createdAt || Date.now()).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const classLabel = formatMaterialClassLabel(item);

  // Title
  bodyParts.push(
    xmlPara(buildXmlRun(item.title.toUpperCase(), { bold: true, sizeHalfPt: 28 }), {
      align: 'center',
      spaceBefore: 120,
      spaceAfter: 60,
    })
  );

  // Metadata subtitle line
  const metaText = `Kategori: ${item.categoryName || 'Umum'}   |   Kelas: ${classLabel}   |   Pengajar: ${item.teacherName || 'Guru TPQ'}   |   ${dateLabel}`;
  bodyParts.push(
    xmlPara(buildXmlRun(metaText, { italic: true, sizeHalfPt: 19 }), {
      align: 'center',
      spaceBefore: 0,
      spaceAfter: 160,
      borderBottom: true,
    })
  );

  // Main rich content
  bodyParts.push(...htmlToDocxParagraphs(item.contentHtml || ''));

  const sectPrIndex = origDocXml.indexOf('<w:sectPr');
  const bodyStartMatch = origDocXml.match(/<w:body[^>]*>/);
  if (sectPrIndex === -1 || !bodyStartMatch || bodyStartMatch.index === undefined) {
    throw new Error('Format XML pada format_surat.docx tidak dapat dikenali.');
  }

  const bodyOpenEnd = bodyStartMatch.index + bodyStartMatch[0].length;
  const updatedDocXml =
    origDocXml.slice(0, bodyOpenEnd) + bodyParts.join('') + origDocXml.slice(sectPrIndex);

  zip.file('word/document.xml', updatedDocXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  const safeTitle = (item.title || 'Materi_TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
  await downloadBlobOrDataUrl(
    blob,
    `Materi_${safeTitle}.docx`,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function sanitizeMaterialHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html || '', 'text/html');
  doc
    .querySelectorAll('script, iframe, object, embed, style, base, meta, link, form, svg, math')
    .forEach((el) => el.remove());

  const urlAttrs = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster'];
  doc.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc') {
        el.removeAttribute(attr.name);
        return;
      }
      if (urlAttrs.includes(name)) {
        const val = attr.value.replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
        if (
          val.startsWith('javascript:') ||
          val.startsWith('vbscript:') ||
          val.startsWith('data:text/html')
        ) {
          el.removeAttribute(attr.name);
        }
      }
    });
  });
  return doc.body.innerHTML;
}

export async function buildMaterialPrintHtml(item: MaterialItem): Promise<string> {
  const header = await getKopHeaderFromTemplate();
  const dateLabel = new Date(item.createdAt || Date.now()).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const classLabel = formatMaterialClassLabel(item);

  const kopLinesHtml = header.lines
    .map((line, idx) => {
      if (idx === header.lines.length - 1 && header.lines.length > 1) {
        return `<div class="kop-address">${escapeHtml(line)}</div>`;
      }
      return `<div class="kop-title">${escapeHtml(line)}</div>`;
    })
    .join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(item.title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 16mm 18mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Times New Roman", Georgia, serif;
      color: #0f172a;
      font-size: 12pt;
      line-height: 1.6;
    }
    .kop-wrapper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 10px;
      border-bottom: 3px double #0f172a;
      margin-bottom: 16px;
    }
    .kop-logo { width: 68px; height: 68px; object-fit: contain; flex-shrink: 0; }
    .kop-center { flex: 1; text-align: center; }
    .kop-title { font-size: 13pt; font-weight: 700; line-height: 1.25; }
    .kop-address { font-size: 9.5pt; margin-top: 2px; color: #334155; }
    .doc-title {
      text-align: center;
      font-size: 15pt;
      font-weight: 700;
      text-transform: uppercase;
      margin: 8px 0 6px;
    }
    .doc-meta {
      text-align: center;
      font-size: 10pt;
      color: #475569;
      padding-bottom: 10px;
      margin-bottom: 16px;
      border-bottom: 1px solid #cbd5e1;
    }
    .doc-body { font-size: 12pt; line-height: 1.65; }
    .doc-body h1 { font-size: 15pt; font-weight: 700; margin: 14px 0 6px; }
    .doc-body h2 { font-size: 13.5pt; font-weight: 700; margin: 12px 0 6px; }
    .doc-body h3 { font-size: 12.5pt; font-weight: 700; margin: 10px 0 4px; }
    .doc-body p, .doc-body div { margin: 0 0 8px; }
    .doc-body ul { list-style: disc; padding-left: 24px; margin: 6px 0 10px; }
    .doc-body ol { list-style: decimal; padding-left: 24px; margin: 6px 0 10px; }
    .doc-body li { margin-bottom: 4px; }
    .doc-body [dir="rtl"] {
      font-family: "Amiri", "Traditional Arabic", serif;
      font-size: 17pt;
      line-height: 2;
      text-align: right;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <header class="kop-wrapper">
    ${header.leftLogoDataUrl ? `<img class="kop-logo" src="${header.leftLogoDataUrl}" alt="Logo Kiri" />` : '<div class="kop-logo"></div>'}
    <div class="kop-center">${kopLinesHtml}</div>
    ${header.rightLogoDataUrl ? `<img class="kop-logo" src="${header.rightLogoDataUrl}" alt="Logo Kanan" />` : '<div class="kop-logo"></div>'}
  </header>

  <h1 class="doc-title">${escapeHtml(item.title)}</h1>
  <div class="doc-meta">
    Kategori: <strong>${escapeHtml(item.categoryName || 'Umum')}</strong> &bull;
    Kelas: <strong>${escapeHtml(classLabel)}</strong> &bull;
    Pengajar: <strong>${escapeHtml(item.teacherName || 'Guru TPQ')}</strong> &bull;
    ${escapeHtml(dateLabel)}
  </div>

  <div class="doc-body">${sanitizeMaterialHtml(item.contentHtml || '')}</div>
</body>
</html>`;
}

export async function printMaterialToPdf(item: MaterialItem): Promise<void> {
  const html = await buildMaterialPrintHtml(item);
  const safeTitle = (item.title || 'Materi_TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
  await printOrDownloadHtmlPdf(html, `Materi_${safeTitle}.pdf`);
}
