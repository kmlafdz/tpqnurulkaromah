import JSZip from 'jszip';
import {
  type ExamDocument,
  OPTION_LETTERS,
  formatIndonesianDate,
  parseFormattedText,
  segmentBidiText,
  shouldUseRtlParagraph,
} from './examTypes';

export type ExportMode = 'questions' | 'answer_key';

export interface ParsedKopHeader {
  lines: string[];
  leftLogoDataUrl?: string;
  rightLogoDataUrl?: string;
}

let cachedTemplateBuffer: ArrayBuffer | null = null;
let cachedParsedHeader: ParsedKopHeader | null = null;

async function fetchTemplateBuffer(): Promise<ArrayBuffer> {
  if (cachedTemplateBuffer) return cachedTemplateBuffer.slice(0);
  const res = await fetch('/format_surat.docx');
  if (!res.ok) {
    throw new Error('File template /format_surat.docx tidak ditemukan.');
  }
  const buf = await res.arrayBuffer();
  cachedTemplateBuffer = buf;
  return buf.slice(0);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Dynamically extracts the letterhead text and logos from /public/format_surat.docx
 * so HTML print preview and PDF export always match the official Word template.
 */
export async function getKopHeaderFromTemplate(): Promise<ParsedKopHeader> {
  if (cachedParsedHeader) return cachedParsedHeader;

  const fallback: ParsedKopHeader = {
    lines: [
      'TAMAN PENDIDIKAN AL-QURAN (TPQ)',
      'NURUL KAROMAH',
      'Jln. Jasmin Blok J, RT 004/011, Samudra Jaya, Tarumajaya, Bekasi, 17217',
    ],
  };

  try {
    const buf = await fetchTemplateBuffer();
    const zip = await JSZip.loadAsync(buf);
    const headerXml = await zip.file('word/header1.xml')?.async('string');
    const relsXml = await zip.file('word/_rels/header1.xml.rels')?.async('string');

    const lines: string[] = [];
    if (headerXml) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(headerXml, 'application/xml');
      const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
      for (const p of paragraphs) {
        const texts = Array.from(p.getElementsByTagName('w:t'))
          .map((t) => t.textContent || '')
          .join('')
          .trim();
        if (texts) lines.push(texts);
      }
    }

    let leftLogoDataUrl: string | undefined;
    let rightLogoDataUrl: string | undefined;

    if (relsXml) {
      const parser = new DOMParser();
      const relDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
      const rIdMap: Record<string, string> = {};
      for (const rel of rels) {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        if (id && target) rIdMap[id] = target;
      }

      const loadMedia = async (target?: string): Promise<string | undefined> => {
        if (!target) return undefined;
        const path = target.startsWith('word/') ? target : `word/${target}`;
        const file = zip.file(path);
        if (!file) return undefined;
        const bytes = await file.async('uint8array');
        const ext = path.split('.').pop()?.toLowerCase() || 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
        return `data:${mime};base64,${uint8ToBase64(bytes)}`;
      };

      leftLogoDataUrl = await loadMedia(rIdMap['rId1']);
      rightLogoDataUrl = await loadMedia(rIdMap['rId2']);
    }

    cachedParsedHeader = {
      lines: lines.length > 0 ? lines : fallback.lines,
      leftLogoDataUrl,
      rightLogoDataUrl,
    };
    return cachedParsedHeader;
  } catch (err) {
    console.warn('Gagal membaca header dari format_surat.docx, menggunakan fallback:', err);
    return fallback;
  }
}

// ============================================================================
// WORD (.DOCX) GENERATOR — Preserves 100% of /public/format_surat.docx header
// ============================================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 250 });
    img.onerror = () => resolve({ width: 400, height: 250 });
    img.src = dataUrl;
  });
}

function buildTextRunsXml(
  text: string,
  opts: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    sizeHalfPt?: number;
    rtl?: boolean;
    color?: string;
    fontName?: string;
  } = {}
): string {
  const {
    bold = false,
    italic = false,
    underline = false,
    sizeHalfPt = 22, // 11pt
    rtl = false,
    color,
    fontName,
  } = opts;

  const makeRun = (
    segText: string,
    segRtl: boolean,
    style: { bold: boolean; italic: boolean; underline: boolean },
    withBreak: boolean
  ) => {
    const font = fontName || (segRtl ? 'Traditional Arabic' : 'Times New Roman');
    const sz = segRtl ? Math.max(sizeHalfPt + 6, 28) : sizeHalfPt;
    const rPrParts = [
      `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${segRtl ? 'Traditional Arabic' : font}"/>`,
      style.bold ? '<w:b/><w:bCs/>' : '',
      style.italic ? '<w:i/><w:iCs/>' : '',
      style.underline ? '<w:u w:val="single"/>' : '',
      color ? `<w:color w:val="${color}"/>` : '',
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
      segRtl ? '<w:rtl/>' : '',
    ]
      .filter(Boolean)
      .join('');
    const br = withBreak ? '<w:br/>' : '';
    return `<w:r><w:rPr>${rPrParts}</w:rPr>${br}<w:t xml:space="preserve">${escapeXml(segText)}</w:t></w:r>`;
  };

  const styledRuns = parseFormattedText(text);
  if (styledRuns.length === 0) {
    return makeRun('', rtl, { bold, italic, underline }, false);
  }

  let xmlOut = '';
  let needBreakNext = false;

  for (const run of styledRuns) {
    const runBold = bold || run.bold;
    const runItalic = italic || run.italic;
    const runUnderline = underline || run.underline;
    const lines = run.text.split('\n');

    lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) needBreakNext = true;
      const segments = segmentBidiText(line);
      if (segments.length === 0) {
        if (needBreakNext) {
          xmlOut += makeRun(
            '',
            rtl,
            { bold: runBold, italic: runItalic, underline: runUnderline },
            true
          );
          needBreakNext = false;
        }
        return;
      }
      segments.forEach((seg) => {
        xmlOut += makeRun(
          seg.text,
          rtl || seg.isArabic,
          { bold: runBold, italic: runItalic, underline: runUnderline },
          needBreakNext
        );
        needBreakNext = false;
      });
    });
  }

  return xmlOut || makeRun('', rtl, { bold, italic, underline }, false);
}

function buildParagraphXml(
  contentXml: string,
  opts: {
    align?: 'left' | 'center' | 'right' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    lineSpacing?: number;
    indentLeft?: number;
    hanging?: number;
    bidi?: boolean;
    bottomBorder?: boolean;
    keepNext?: boolean;
  } = {}
): string {
  const {
    align = 'left',
    spaceBefore = 0,
    spaceAfter = 60,
    lineSpacing = 276,
    indentLeft = 0,
    hanging = 0,
    bidi = false,
    bottomBorder = false,
    keepNext = false,
  } = opts;

  const pPrParts: string[] = [];
  if (keepNext) pPrParts.push('<w:keepNext/>');
  if (bottomBorder) {
    pPrParts.push(
      '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="333333"/></w:pBdr>'
    );
  }
  pPrParts.push(`<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${lineSpacing}" w:lineRule="auto"/>`);
  if (indentLeft > 0 || hanging > 0) {
    pPrParts.push(
      `<w:ind w:left="${indentLeft}"${hanging > 0 ? ` w:hanging="${hanging}"` : ''}/>`
    );
  }
  if (bidi) pPrParts.push('<w:bidi/>');
  pPrParts.push(`<w:jc w:val="${align}"/>`);

  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${contentXml}</w:p>`;
}

function buildDrawingParagraphXml(rId: string, docPrId: number, cx: number, cy: number): string {
  return (
    `<w:p><w:pPr><w:spacing w:before="60" w:after="100"/><w:ind w:left="360"/></w:pPr>` +
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docPrId}" name="ExamImage${docPrId}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="ExamImage${docPrId}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  );
}

function buildMetadataTableXml(exam: ExamDocument, mode: ExportMode): string {
  const { metadata } = exam;
  const dateLabel = formatIndonesianDate(metadata.examDate);

  const cell = (
    text: string,
    widthDxa: number,
    opts: { bold?: boolean; align?: 'left' | 'center' | 'right'; vMerge?: 'restart' | 'continue'; border?: boolean; shading?: string } = {}
  ) => {
    const borders = opts.border
      ? '<w:tcBorders>' +
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
        '<w:left w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
        '<w:right w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
        '</w:tcBorders>'
      : '<w:tcBorders>' +
        '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>' +
        '</w:tcBorders>';

    const vMergeXml = opts.vMerge
      ? opts.vMerge === 'restart'
        ? '<w:vMerge w:val="restart"/>'
        : '<w:vMerge/>'
      : '';

    const shdXml = opts.shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.shading}"/>` : '';

    return (
      `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/>${vMergeXml}${borders}${shdXml}` +
      `<w:tcMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>` +
      `</w:tcPr>` +
      buildParagraphXml(
        buildTextRunsXml(text, { bold: opts.bold, sizeHalfPt: 20 }),
        { align: opts.align || 'left', spaceBefore: 0, spaceAfter: 20, lineSpacing: 240 }
      ) +
      `</w:tc>`
    );
  };

  const rows: string[] = [];

  if (mode === 'questions' && metadata.showScoreBox) {
    // 5 columns: Label(1800) | Value(3600) | Spacer(300) | Nilai(1650) | Paraf(1650) => total 9000 dxa
    rows.push(
      `<w:tr>` +
        cell('Mata Pelajaran', 1900, { bold: true }) +
        cell(`: ${metadata.subject || '-'}`, 3600) +
        cell('', 200) +
        cell('NILAI', 1650, { bold: true, align: 'center', border: true, shading: 'F3F4F6' }) +
        cell('PARAF GURU', 1650, { bold: true, align: 'center', border: true, shading: 'F3F4F6' }) +
      `</w:tr>`
    );
    rows.push(
      `<w:tr>` +
        cell('Kelas / Tingkat', 1900, { bold: true }) +
        cell(`: ${metadata.className || '-'}`, 3600) +
        cell('', 200) +
        cell('', 1650, { align: 'center', border: true, vMerge: 'restart' }) +
        cell('', 1650, { align: 'center', border: true, vMerge: 'restart' }) +
      `</w:tr>`
    );
    rows.push(
      `<w:tr>` +
        cell('Hari / Tanggal', 1900, { bold: true }) +
        cell(`: ${dateLabel}`, 3600) +
        cell('', 200) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
      `</w:tr>`
    );
    rows.push(
      `<w:tr>` +
        cell('Nama Guru', 1900, { bold: true }) +
        cell(`: ${exam.teacherName || '-'}`, 3600) +
        cell('', 200) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
      `</w:tr>`
    );
    rows.push(
      `<w:tr>` +
        cell('Nama Santri', 1900, { bold: true }) +
        cell(': ........................................................', 3600) +
        cell('', 200) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
        cell('', 1650, { border: true, vMerge: 'continue' }) +
      `</w:tr>`
    );
  } else {
    // 4 columns layout: Label1(1800) | Val1(2700) | Label2(1800) | Val2(2700)
    rows.push(
      `<w:tr>` +
        cell('Mata Pelajaran', 1800, { bold: true }) +
        cell(`: ${metadata.subject || '-'}`, 2700) +
        cell('Hari / Tanggal', 1800, { bold: true }) +
        cell(`: ${dateLabel}`, 2700) +
      `</w:tr>`
    );
    rows.push(
      `<w:tr>` +
        cell('Kelas / Tingkat', 1800, { bold: true }) +
        cell(`: ${metadata.className || '-'}`, 2700) +
        cell('Nama Guru', 1800, { bold: true }) +
        cell(`: ${exam.teacherName || '-'}`, 2700) +
      `</w:tr>`
    );
    if (mode === 'questions') {
      rows.push(
        `<w:tr>` +
          cell('Nama Santri', 1800, { bold: true }) +
          cell(': ........................................', 2700) +
          cell('Tahun Ajaran', 1800, { bold: true }) +
          cell(`: ${metadata.academicYear || '-'}`, 2700) +
        `</w:tr>`
      );
    } else {
      rows.push(
        `<w:tr>` +
          cell('Tahun Ajaran', 1800, { bold: true }) +
          cell(`: ${metadata.academicYear || '-'}`, 2700) +
          cell('', 1800) +
          cell('', 2700) +
        `</w:tr>`
      );
    }
  }

  return (
    `<w:tbl><w:tblPr>` +
    `<w:tblW w:w="9000" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="6" w:space="0" w:color="333333"/>` +
    `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="333333"/>` +
    `<w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>${rows.join('')}</w:tbl>`
  );
}

export async function exportExamToDocx(exam: ExamDocument, mode: ExportMode = 'questions'): Promise<void> {
  const buf = await fetchTemplateBuffer();
  const zip = await JSZip.loadAsync(buf);

  const docXmlFile = zip.file('word/document.xml');
  const relsXmlFile = zip.file('word/_rels/document.xml.rels');
  const contentTypesFile = zip.file('[Content_Types].xml');

  if (!docXmlFile || !relsXmlFile || !contentTypesFile) {
    throw new Error('Struktur template format_surat.docx tidak lengkap.');
  }

  const origDocXml = await docXmlFile.async('string');
  let relsXml = await relsXmlFile.async('string');
  let contentTypesXml = await contentTypesFile.async('string');

  // Track next available relationship ID and image counter
  const existingRIds = Array.from(relsXml.matchAll(/Id="rId(\d+)"/g)).map((m) => Number(m[1]));
  let nextRIdNum = existingRIds.length > 0 ? Math.max(...existingRIds) + 1 : 20;
  let imageCounter = 1;
  let docPrCounter = 100;

  const ensureContentType = (ext: string, mime: string) => {
    const regex = new RegExp(`Extension="${ext}"`, 'i');
    if (!regex.test(contentTypesXml)) {
      contentTypesXml = contentTypesXml.replace(
        '</Types>',
        `<Default Extension="${ext}" ContentType="${mime}"/></Types>`
      );
    }
  };

  const embedImage = async (dataUrl: string): Promise<string> => {
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!match) return '';
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpg' ? 'jpeg' : rawExt;
    const base64 = match[2];
    const bytes = base64ToUint8(base64);

    ensureContentType(ext, `image/${ext}`);

    const fileName = `exam_img_${imageCounter++}.${ext}`;
    zip.file(`word/media/${fileName}`, bytes);

    const rId = `rId${nextRIdNum++}`;
    relsXml = relsXml.replace(
      '</Relationships>',
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/></Relationships>`
    );

    const dims = await getImageDimensions(dataUrl);
    // Max width 3.8 inches = 3,474,720 EMU (1 inch = 914400 EMU)
    const maxWidthEmu = 3474720;
    const maxHeightEmu = 2286000; // 2.5 inches
    let cx = dims.width * 9525; // 1px ~ 9525 EMU at 96dpi
    let cy = dims.height * 9525;
    if (cx > maxWidthEmu) {
      const ratio = maxWidthEmu / cx;
      cx = Math.round(cx * ratio);
      cy = Math.round(cy * ratio);
    }
    if (cy > maxHeightEmu) {
      const ratio = maxHeightEmu / cy;
      cx = Math.round(cx * ratio);
      cy = Math.round(cy * ratio);
    }

    return buildDrawingParagraphXml(rId, docPrCounter++, cx, cy);
  };

  const bodyParts: string[] = [];
  const { metadata, multipleChoice, essays } = exam;

  // Title
  const docTitle =
    mode === 'answer_key'
      ? `KUNCI JAWABAN — ${metadata.title || 'UJIAN'}`
      : metadata.title || 'LEMBAR SOAL UJIAN';

  bodyParts.push(
    buildParagraphXml(buildTextRunsXml(docTitle.toUpperCase(), { bold: true, sizeHalfPt: 26 }), {
      align: 'center',
      spaceBefore: 40,
      spaceAfter: 40,
    })
  );

  if (metadata.academicYear) {
    bodyParts.push(
      buildParagraphXml(
        buildTextRunsXml(`TAHUN AJARAN ${metadata.academicYear}`, { bold: true, sizeHalfPt: 22 }),
        { align: 'center', spaceBefore: 0, spaceAfter: 120 }
      )
    );
  }

  // Metadata table
  bodyParts.push(buildMetadataTableXml(exam, mode));

  // Petunjuk Pengerjaan (only on exam sheet)
  if (mode === 'questions' && metadata.instructions.trim()) {
    bodyParts.push(
      buildParagraphXml(buildTextRunsXml('Petunjuk Pengerjaan:', { bold: true, sizeHalfPt: 20 }), {
        spaceBefore: 140,
        spaceAfter: 40,
        keepNext: true,
      })
    );
    const instrLines = metadata.instructions
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of instrLines) {
      bodyParts.push(
        buildParagraphXml(buildTextRunsXml(line, { sizeHalfPt: 19, italic: true }), {
          indentLeft: 240,
          spaceBefore: 0,
          spaceAfter: 20,
          lineSpacing: 240,
        })
      );
    }
  }

  // Section I: Pilihan Ganda
  if (multipleChoice.length > 0) {
    const sectionHeader =
      mode === 'answer_key'
        ? 'I. KUNCI JAWABAN PILIHAN GANDA'
        : 'I. PILIHAN GANDA — Pilihlah salah satu jawaban (A, B, C, atau D) yang paling tepat!';

    bodyParts.push(
      buildParagraphXml(buildTextRunsXml(sectionHeader, { bold: true, sizeHalfPt: 22 }), {
        spaceBefore: 200,
        spaceAfter: 100,
        keepNext: true,
        bottomBorder: true,
      })
    );

    if (mode === 'answer_key') {
      for (let i = 0; i < multipleChoice.length; i++) {
        const q = multipleChoice[i];
        const letter = q.correctAnswer >= 0 ? OPTION_LETTERS[q.correctAnswer] : '-';
        const answerText = q.correctAnswer >= 0 ? q.options[q.correctAnswer] || '' : 'Belum ditentukan';
        const isAnsRtl = shouldUseRtlParagraph(answerText, q.isArabic);

        bodyParts.push(
          buildParagraphXml(
            buildTextRunsXml(`${i + 1}. `, { bold: true, sizeHalfPt: 22 }) +
              buildTextRunsXml(`${letter}`, { bold: true, sizeHalfPt: 22, color: '166534' }) +
              buildTextRunsXml(` — `, { sizeHalfPt: 22 }) +
              buildTextRunsXml(answerText, { sizeHalfPt: 22, rtl: isAnsRtl }),
            { indentLeft: 360, hanging: 360, spaceAfter: 60 }
          )
        );
      }
    } else {
      for (let i = 0; i < multipleChoice.length; i++) {
        const q = multipleChoice[i];
        const isQRtl = shouldUseRtlParagraph(q.text, q.isArabic);

        bodyParts.push(
          buildParagraphXml(
            buildTextRunsXml(`${i + 1}. `, { bold: true, sizeHalfPt: 22 }) +
              buildTextRunsXml(q.text || '(Pertanyaan kosong)', {
                sizeHalfPt: 22,
                rtl: q.isArabic,
              }),
            {
              indentLeft: 360,
              hanging: 360,
              spaceBefore: 80,
              spaceAfter: 40,
              align: isQRtl ? 'right' : 'left',
              bidi: isQRtl,
              keepNext: true,
            }
          )
        );

        if (q.imageDataUrl) {
          const drawingXml = await embedImage(q.imageDataUrl);
          if (drawingXml) bodyParts.push(drawingXml);
        }

        const optCount = metadata.pgOptionCount || q.options.length || 4;
        for (let oi = 0; oi < optCount; oi++) {
          const optText = q.options[oi] || '';
          const isOptRtl = shouldUseRtlParagraph(optText, q.isArabic);
          bodyParts.push(
            buildParagraphXml(
              buildTextRunsXml(`${OPTION_LETTERS[oi]}. `, { bold: true, sizeHalfPt: 21 }) +
                buildTextRunsXml(optText, { sizeHalfPt: 21, rtl: q.isArabic }),
              {
                indentLeft: 720,
                hanging: 320,
                spaceBefore: 0,
                spaceAfter: 25,
                align: isOptRtl ? 'right' : 'left',
                bidi: isOptRtl,
              }
            )
          );
        }
      }
    }
  }

  // Section II: Essay / Uraian
  if (essays.length > 0) {
    const roman = multipleChoice.length > 0 ? 'II' : 'I';
    const sectionHeader =
      mode === 'answer_key'
        ? `${roman}. KUNCI JAWABAN ESSAY / URAIAN`
        : `${roman}. ESSAY / URAIAN — Jawablah pertanyaan-pertanyaan berikut dengan jelas dan benar!`;

    bodyParts.push(
      buildParagraphXml(buildTextRunsXml(sectionHeader, { bold: true, sizeHalfPt: 22 }), {
        spaceBefore: 240,
        spaceAfter: 100,
        keepNext: true,
        bottomBorder: true,
      })
    );

    for (let i = 0; i < essays.length; i++) {
      const q = essays[i];
      const isQRtl = shouldUseRtlParagraph(q.text, q.isArabic);

      bodyParts.push(
        buildParagraphXml(
          buildTextRunsXml(`${i + 1}. `, { bold: true, sizeHalfPt: 22 }) +
            buildTextRunsXml(q.text || '(Pertanyaan kosong)', {
              sizeHalfPt: 22,
              rtl: q.isArabic,
            }),
          {
            indentLeft: 360,
            hanging: 360,
            spaceBefore: 100,
            spaceAfter: 50,
            align: isQRtl ? 'right' : 'left',
            bidi: isQRtl,
            keepNext: true,
          }
        )
      );

      if (mode === 'questions' && q.imageDataUrl) {
        const drawingXml = await embedImage(q.imageDataUrl);
        if (drawingXml) bodyParts.push(drawingXml);
      }

      if (mode === 'answer_key') {
        const keyText = q.answerKey?.trim() || '(Belum ada kunci jawaban)';
        const isKeyRtl = shouldUseRtlParagraph(keyText, q.isArabic);
        bodyParts.push(
          buildParagraphXml(
            buildTextRunsXml('Jawaban: ', { bold: true, sizeHalfPt: 21, color: '166534' }) +
              buildTextRunsXml(keyText, { sizeHalfPt: 21, rtl: q.isArabic }),
            {
              indentLeft: 360,
              spaceBefore: 20,
              spaceAfter: 100,
              align: isKeyRtl ? 'right' : 'left',
              bidi: isKeyRtl,
            }
          )
        );
      } else {
        const linesCount = Math.max(0, Math.min(metadata.essayLines ?? 3, 10));
        for (let l = 0; l < linesCount; l++) {
          bodyParts.push(
            buildParagraphXml(
              buildTextRunsXml(
                l === 0
                  ? 'Jawab: .........................................................................................................................'
                  : '......................................................................................................................................',
                { sizeHalfPt: 20, color: '777777' }
              ),
              { indentLeft: 360, spaceBefore: 30, spaceAfter: 40 }
            )
          );
        }
      }
    }
  }

  // Footer closing note
  bodyParts.push(
    buildParagraphXml(
      buildTextRunsXml('~ Selamat Mengerjakan, Semoga Sukses! ~', {
        italic: true,
        bold: true,
        sizeHalfPt: 20,
      }),
      { align: 'center', spaceBefore: 280, spaceAfter: 40 }
    )
  );

  // Inject into original document.xml right before <w:sectPr
  const sectPrIndex = origDocXml.indexOf('<w:sectPr');
  const bodyStartMatch = origDocXml.match(/<w:body[^>]*>/);
  if (sectPrIndex === -1 || !bodyStartMatch || bodyStartMatch.index === undefined) {
    throw new Error('Format XML pada format_surat.docx tidak dapat dikenali.');
  }

  const bodyOpenEnd = bodyStartMatch.index + bodyStartMatch[0].length;
  const updatedDocXml =
    origDocXml.slice(0, bodyOpenEnd) + bodyParts.join('') + origDocXml.slice(sectPrIndex);

  zip.file('word/document.xml', updatedDocXml);
  zip.file('word/_rels/document.xml.rels', relsXml);
  zip.file('[Content_Types].xml', contentTypesXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  const safeSubject = (metadata.subject || 'Ujian').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeClass = (metadata.className || 'TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const suffix = mode === 'answer_key' ? 'Kunci_Jawaban' : 'Soal';
  const fileName = `${suffix}_${safeSubject}_${safeClass}.docx`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ============================================================================
// PRINT / PDF GENERATOR — Crisp A4 vector PDF with full Arabic Harakat & Kop
// ============================================================================

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br/>');
}

function renderBidiHtml(text: string): string {
  if (!text) return '';
  const styledRuns = parseFormattedText(text);

  return styledRuns
    .map((run) => {
      const htmlLines = run.text
        .split('\n')
        .map((line) => {
          const segments = segmentBidiText(line);
          return segments
            .map((seg) =>
              seg.isArabic
                ? `<span dir="rtl" lang="ar" class="arabic-inline">${escapeHtml(seg.text)}</span>`
                : escapeHtml(seg.text)
            )
            .join('');
        })
        .join('<br/>');

      let wrapped = htmlLines;
      if (run.underline) wrapped = `<u>${wrapped}</u>`;
      if (run.italic) wrapped = `<em>${wrapped}</em>`;
      if (run.bold) wrapped = `<strong>${wrapped}</strong>`;
      return wrapped;
    })
    .join('');
}

export async function buildExamPrintHtml(
  exam: ExamDocument,
  mode: ExportMode = 'questions'
): Promise<string> {
  const header = await getKopHeaderFromTemplate();
  const { metadata, multipleChoice, essays } = exam;
  const dateLabel = formatIndonesianDate(metadata.examDate);

  const docTitle =
    mode === 'answer_key'
      ? `KUNCI JAWABAN — ${metadata.title || 'UJIAN'}`
      : metadata.title || 'LEMBAR SOAL UJIAN';

  const kopLinesHtml = header.lines
    .map((line, idx) => {
      if (idx === header.lines.length - 1 && header.lines.length > 1) {
        return `<div class="kop-address">${escapeHtml(line)}</div>`;
      }
      return `<div class="kop-title">${escapeHtml(line)}</div>`;
    })
    .join('');

  const metaHtml =
    mode === 'questions' && metadata.showScoreBox
      ? `
      <div class="meta-grid-with-score">
        <table class="meta-table">
          <tr><td class="label">Mata Pelajaran</td><td class="colon">:</td><td>${escapeHtml(metadata.subject || '-')}</td></tr>
          <tr><td class="label">Kelas / Tingkat</td><td class="colon">:</td><td>${escapeHtml(metadata.className || '-')}</td></tr>
          <tr><td class="label">Hari / Tanggal</td><td class="colon">:</td><td>${escapeHtml(dateLabel)}</td></tr>
          <tr><td class="label">Nama Guru</td><td class="colon">:</td><td>${escapeHtml(exam.teacherName || '-')}</td></tr>
          <tr><td class="label">Nama Santri</td><td class="colon">:</td><td class="dotted-field"></td></tr>
        </table>
        <table class="score-table">
          <thead>
            <tr><th>NILAI</th><th>PARAF GURU</th></tr>
          </thead>
          <tbody>
            <tr><td></td><td></td></tr>
          </tbody>
        </table>
      </div>`
      : `
      <table class="meta-table two-col">
        <tr>
          <td class="label">Mata Pelajaran</td><td class="colon">:</td><td>${escapeHtml(metadata.subject || '-')}</td>
          <td class="label">Hari / Tanggal</td><td class="colon">:</td><td>${escapeHtml(dateLabel)}</td>
        </tr>
        <tr>
          <td class="label">Kelas / Tingkat</td><td class="colon">:</td><td>${escapeHtml(metadata.className || '-')}</td>
          <td class="label">Nama Guru</td><td class="colon">:</td><td>${escapeHtml(exam.teacherName || '-')}</td>
        </tr>
        <tr>
          <td class="label">${mode === 'questions' ? 'Nama Santri' : 'Tahun Ajaran'}</td>
          <td class="colon">:</td>
          <td class="${mode === 'questions' ? 'dotted-field' : ''}">${mode === 'questions' ? '' : escapeHtml(metadata.academicYear || '-')}</td>
          ${mode === 'questions' ? `<td class="label">Tahun Ajaran</td><td class="colon">:</td><td>${escapeHtml(metadata.academicYear || '-')}</td>` : '<td colspan="3"></td>'}
        </tr>
      </table>`;

  const instructionsHtml =
    mode === 'questions' && metadata.instructions.trim()
      ? `<div class="instructions-box">
          <div class="instructions-title">Petunjuk Pengerjaan:</div>
          <div class="instructions-body">${escapeHtml(metadata.instructions.trim())}</div>
        </div>`
      : '';

  let pgHtml = '';
  if (multipleChoice.length > 0) {
    if (mode === 'answer_key') {
      const items = multipleChoice
        .map((q, idx) => {
          const letter = q.correctAnswer >= 0 ? OPTION_LETTERS[q.correctAnswer] : '-';
          const optText = q.correctAnswer >= 0 ? q.options[q.correctAnswer] || '' : 'Belum dipilih';
          return `<div class="key-item">
            <span class="q-num">${idx + 1}.</span>
            <span class="key-badge">${letter}</span>
            <span>${renderBidiHtml(optText)}</span>
          </div>`;
        })
        .join('');
      pgHtml = `
        <div class="section-heading">I. KUNCI JAWABAN PILIHAN GANDA</div>
        <div class="key-list">${items}</div>`;
    } else {
      const optCount = metadata.pgOptionCount || 4;
      const items = multipleChoice
        .map((q, idx) => {
          const isQRtl = shouldUseRtlParagraph(q.text, q.isArabic);
          const optsHtml = Array.from({ length: optCount })
            .map((_, oi) => {
              const optVal = q.options[oi] || '';
              const isORtl = shouldUseRtlParagraph(optVal, q.isArabic);
              return `<div class="pg-option ${isORtl ? 'arabic-rtl-block' : ''}">
                <span class="opt-letter">${OPTION_LETTERS[oi]}.</span>
                <span class="opt-text" dir="${isORtl ? 'rtl' : 'ltr'}">${renderBidiHtml(optVal)}</span>
              </div>`;
            })
            .join('');
          const imgHtml = q.imageDataUrl
            ? `<div class="q-image-wrap"><img src="${q.imageDataUrl}" alt="Gambar soal ${idx + 1}" /></div>`
            : '';
          return `<div class="question-block">
            <div class="q-row">
              <span class="q-num">${idx + 1}.</span>
              <div class="q-body">
                <div class="q-text ${isQRtl ? 'arabic-rtl-block' : ''}" dir="${isQRtl ? 'rtl' : 'ltr'}">${renderBidiHtml(q.text || '(Pertanyaan kosong)')}</div>
                ${imgHtml}
                <div class="pg-options">${optsHtml}</div>
              </div>
            </div>
          </div>`;
        })
        .join('');

      pgHtml = `
        <div class="section-heading">I. PILIHAN GANDA — Berilah tanda silang (X) pada huruf jawaban yang paling tepat!</div>
        ${items}`;
    }
  }

  let essayHtml = '';
  if (essays.length > 0) {
    const roman = multipleChoice.length > 0 ? 'II' : 'I';
    const items = essays
      .map((q, idx) => {
        const isQRtl = shouldUseRtlParagraph(q.text, q.isArabic);
        const imgHtml =
          mode === 'questions' && q.imageDataUrl
            ? `<div class="q-image-wrap"><img src="${q.imageDataUrl}" alt="Gambar essay ${idx + 1}" /></div>`
            : '';

        let bottomPart = '';
        if (mode === 'answer_key') {
          const keyText = q.answerKey?.trim() || '(Belum ada kunci jawaban)';
          const isKeyRtl = shouldUseRtlParagraph(keyText, q.isArabic);
          bottomPart = `<div class="essay-key-box ${isKeyRtl ? 'arabic-rtl-block' : ''}" dir="${isKeyRtl ? 'rtl' : 'ltr'}">
            <strong>Jawaban:</strong> ${renderBidiHtml(keyText)}
          </div>`;
        } else {
          const lineCount = Math.max(0, Math.min(metadata.essayLines ?? 3, 10));
          bottomPart =
            lineCount > 0
              ? `<div class="essay-lines">${Array.from({ length: lineCount })
                  .map((_, li) => `<div class="essay-line">${li === 0 ? '<span class="jawab-prefix">Jawab:</span>' : ''}</div>`)
                  .join('')}</div>`
              : '';
        }

        return `<div class="question-block">
          <div class="q-row">
            <span class="q-num">${idx + 1}.</span>
            <div class="q-body">
              <div class="q-text ${isQRtl ? 'arabic-rtl-block' : ''}" dir="${isQRtl ? 'rtl' : 'ltr'}">${renderBidiHtml(q.text || '(Pertanyaan kosong)')}</div>
              ${imgHtml}
              ${bottomPart}
            </div>
          </div>
        </div>`;
      })
      .join('');

    const heading =
      mode === 'answer_key'
        ? `${roman}. KUNCI JAWABAN ESSAY / URAIAN`
        : `${roman}. ESSAY / URAIAN — Jawablah pertanyaan-pertanyaan berikut dengan jelas dan benar!`;

    essayHtml = `
      <div class="section-heading">${heading}</div>
      ${items}`;
  }

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title></title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 0mm 16mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 11pt;
      line-height: 1.5;
      color: #111827;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .print-page-table {
      width: 100%;
      border-collapse: collapse;
    }
    .print-page-table > thead > tr > td,
    .print-page-table > tfoot > tr > td {
      padding: 0;
      border: 0;
    }
    .print-margin-top {
      height: 13mm;
    }
    .print-margin-bottom {
      height: 14mm;
    }
    .print-page-content {
      padding: 0;
      vertical-align: top;
    }
    @media screen {
      body {
        padding: 0 16mm;
      }
    }
    .kop-wrapper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 8px;
      border-bottom: 3px double #111827;
      margin-bottom: 12px;
    }
    .kop-logo {
      width: 68px;
      height: 68px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .kop-center {
      flex: 1;
      text-align: center;
    }
    .kop-title {
      font-size: 14pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      line-height: 1.25;
    }
    .kop-address {
      font-size: 9.5pt;
      margin-top: 2px;
    }
    .exam-title {
      text-align: center;
      font-size: 13pt;
      font-weight: 700;
      text-transform: uppercase;
      margin: 6px 0 2px;
    }
    .exam-year {
      text-align: center;
      font-size: 10.5pt;
      font-weight: 700;
      margin-bottom: 10px;
    }
    .meta-grid-with-score {
      display: flex;
      gap: 14px;
      align-items: stretch;
      border-top: 1px solid #111827;
      border-bottom: 1px solid #111827;
      padding: 6px 0;
      margin-bottom: 10px;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5pt;
    }
    .meta-table.two-col {
      border-top: 1px solid #111827;
      border-bottom: 1px solid #111827;
      margin-bottom: 10px;
    }
    .meta-table td {
      padding: 2px 4px;
      vertical-align: top;
    }
    .meta-table td.label {
      font-weight: 700;
      white-space: nowrap;
      width: 115px;
    }
    .meta-table td.colon {
      width: 10px;
    }
    .dotted-field {
      border-bottom: 1px dotted #4b5563;
      min-width: 150px;
    }
    .score-table {
      width: 175px;
      flex-shrink: 0;
      border-collapse: collapse;
      font-size: 9pt;
    }
    .score-table th, .score-table td {
      border: 1px solid #111827;
      text-align: center;
      padding: 4px 6px;
    }
    .score-table th {
      background: #f3f4f6;
      font-weight: 700;
      height: 24px;
    }
    .score-table td {
      height: 66px;
    }
    .instructions-box {
      background: #f9fafb;
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 7px 10px;
      margin-bottom: 12px;
      font-size: 9.8pt;
    }
    .instructions-title {
      font-weight: 700;
      margin-bottom: 3px;
    }
    .instructions-body {
      font-style: italic;
      line-height: 1.4;
    }
    .section-heading {
      font-size: 11pt;
      font-weight: 700;
      margin: 14px 0 8px;
      padding-bottom: 3px;
      border-bottom: 1px solid #374151;
      page-break-after: avoid;
      break-after: avoid;
    }
    .question-block {
      margin-bottom: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .q-row {
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }
    .q-num {
      font-weight: 700;
      min-width: 22px;
      flex-shrink: 0;
    }
    .q-body {
      flex: 1;
      min-width: 0;
    }
    .q-text {
      margin-bottom: 4px;
    }
    .arabic-rtl-block {
      font-family: "Amiri", "Traditional Arabic", "Scheherazade New", serif;
      font-size: 14.5pt;
      line-height: 1.9;
      direction: rtl;
      text-align: right;
    }
    .arabic-inline {
      font-family: "Amiri", "Traditional Arabic", "Scheherazade New", serif;
      font-size: 13.5pt;
      line-height: 1.65;
      direction: rtl;
      unicode-bidi: isolate;
      display: inline;
      padding: 0 2px;
    }
    .q-image-wrap {
      margin: 6px 0 8px;
    }
    .q-image-wrap img {
      max-width: 340px;
      max-height: 210px;
      object-fit: contain;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      padding: 2px;
      background: #fff;
    }
    .pg-options {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-top: 3px;
    }
    .pg-option {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .pg-option.arabic-rtl-block {
      flex-direction: row-reverse;
      justify-content: flex-start;
    }
    .opt-letter {
      font-weight: 700;
      min-width: 20px;
    }
    .pts-tag {
      font-size: 9.5pt;
      font-style: italic;
      color: #4b5563;
      margin-left: 6px;
      font-family: "Times New Roman", serif;
    }
    .essay-lines {
      margin-top: 6px;
    }
    .essay-line {
      height: 24px;
      border-bottom: 1px dotted #6b7280;
      display: flex;
      align-items: flex-end;
    }
    .jawab-prefix {
      font-size: 9.5pt;
      color: #4b5563;
      background: #fff;
      padding-right: 6px;
    }
    .key-list {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 18px;
    }
    .key-item {
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding: 3px 0;
      border-bottom: 1px dashed #e5e7eb;
    }
    .key-badge {
      display: inline-block;
      font-weight: 700;
      color: #166534;
      background: #dcfce7;
      border: 1px solid #86efac;
      border-radius: 3px;
      padding: 0 6px;
      font-size: 10pt;
    }
    .essay-key-box {
      margin-top: 4px;
      padding: 6px 10px;
      background: #f0fdf4;
      border-left: 3px solid #16a34a;
      font-size: 10.5pt;
    }
    .closing-note {
      text-align: center;
      font-style: italic;
      font-weight: 700;
      margin-top: 22px;
      font-size: 10.5pt;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <table class="print-page-table">
    <thead><tr><td class="print-margin-top"></td></tr></thead>
    <tfoot><tr><td class="print-margin-bottom"></td></tr></tfoot>
    <tbody>
      <tr>
        <td class="print-page-content">
          <header class="kop-wrapper">
            ${header.leftLogoDataUrl ? `<img class="kop-logo" src="${header.leftLogoDataUrl}" alt="Logo Kiri" />` : '<div class="kop-logo"></div>'}
            <div class="kop-center">${kopLinesHtml}</div>
            ${header.rightLogoDataUrl ? `<img class="kop-logo" src="${header.rightLogoDataUrl}" alt="Logo Kanan" />` : '<div class="kop-logo"></div>'}
          </header>

          <div class="exam-title">${escapeHtml(docTitle)}</div>
          ${metadata.academicYear ? `<div class="exam-year">TAHUN AJARAN ${escapeHtml(metadata.academicYear)}</div>` : ''}

          ${metaHtml}
          ${instructionsHtml}
          ${pgHtml}
          ${essayHtml}

          <div class="closing-note">~ Selamat Mengerjakan, Semoga Sukses! ~</div>
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
}

export async function printExamToPdf(exam: ExamDocument, mode: ExportMode = 'questions'): Promise<void> {
  const html = await buildExamPrintHtml(exam, mode);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc) {
    document.body.removeChild(iframe);
    throw new Error('Gagal menyiapkan jendela cetak PDF.');
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  // Wait for fonts & images to settle before triggering browser print / Save as PDF
  await new Promise<void>((resolve) => {
    const win = iframe.contentWindow;
    const trigger = () => {
      setTimeout(() => {
        try {
          win?.focus();
          win?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) document.body.removeChild(iframe);
          }, 1500);
          resolve();
        }
      }, 450);
    };

    if (iframeDoc.readyState === 'complete') {
      trigger();
    } else {
      iframe.onload = trigger;
    }
  });
}
