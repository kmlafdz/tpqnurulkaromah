import JSZip from 'jszip';
import { getKopHeaderFromTemplate } from './examExporter';
import {
  GRADE_SCALE_INFO,
  type RapotDocument,
  classifyScore,
  computeRapotStats,
  formatIndonesianReportDate,
} from './rapotTypes';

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
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '<br/>');
}

function xmlRun(
  text: string,
  opts: { bold?: boolean; italic?: boolean; sizeHalfPt?: number; color?: string } = {}
): string {
  const { bold = false, italic = false, sizeHalfPt = 20, color } = opts;
  const rPr = [
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>`,
    bold ? '<w:b/><w:bCs/>' : '',
    italic ? '<w:i/><w:iCs/>' : '',
    color ? `<w:color w:val="${color}"/>` : '',
    `<w:sz w:val="${sizeHalfPt}"/><w:szCs w:val="${sizeHalfPt}"/>`,
  ]
    .filter(Boolean)
    .join('');
  return text
    .split('\n')
    .map((line, i) => {
      const br = i > 0 ? '<w:br/>' : '';
      return `<w:r><w:rPr>${rPr}</w:rPr>${br}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`;
    })
    .join('');
}

function xmlPara(
  runs: string,
  opts: {
    align?: 'left' | 'center' | 'right';
    spaceBefore?: number;
    spaceAfter?: number;
    line?: number;
    keepNext?: boolean;
  } = {}
): string {
  const {
    align = 'left',
    spaceBefore = 0,
    spaceAfter = 40,
    line = 240,
    keepNext = false,
  } = opts;
  return (
    `<w:p><w:pPr>` +
    (keepNext ? '<w:keepNext/>' : '') +
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/>` +
    `<w:jc w:val="${align}"/>` +
    `</w:pPr>${runs}</w:p>`
  );
}

function xmlCell(
  contentPara: string,
  widthDxa: number,
  opts: {
    border?: boolean;
    shading?: string;
    gridSpan?: number;
    vAlign?: 'top' | 'center' | 'bottom';
    padY?: number;
    padX?: number;
  } = {}
): string {
  const { border = true, shading, gridSpan, vAlign = 'center', padY = 55, padX = 90 } = opts;
  const borders = border
    ? '<w:tcBorders>' +
      '<w:top w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
      '<w:left w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
      '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
      '<w:right w:val="single" w:sz="6" w:space="0" w:color="333333"/>' +
      '</w:tcBorders>'
    : '<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders>';

  return (
    `<w:tc><w:tcPr>` +
    `<w:tcW w:w="${widthDxa}" w:type="dxa"/>` +
    (gridSpan && gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : '') +
    borders +
    (shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${shading}"/>` : '') +
    `<w:tcMar><w:top w:w="${padY}" w:type="dxa"/><w:bottom w:w="${padY}" w:type="dxa"/><w:left w:w="${padX}" w:type="dxa"/><w:right w:w="${padX}" w:type="dxa"/></w:tcMar>` +
    `<w:vAlign w:val="${vAlign}"/>` +
    `</w:tcPr>${contentPara}</w:tc>`
  );
}

// ============================================================================
// WORD (.DOCX) EXPORT FOR RAPOT
// ============================================================================

export async function exportRapotToDocx(rapot: RapotDocument): Promise<void> {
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
  const stats = computeRapotStats(rapot.categories);
  const dateLabel = formatIndonesianReportDate(rapot.reportDate);

  const bodyParts: string[] = [];

  // Title
  bodyParts.push(
    xmlPara(xmlRun('LAPORAN HASIL BELAJAR SANTRI (RAPOT)', { bold: true, sizeHalfPt: 26 }), {
      align: 'center',
      spaceBefore: 20,
      spaceAfter: 20,
    })
  );
  bodyParts.push(
    xmlPara(
      xmlRun(
        `${rapot.periodTitle ? `${rapot.periodTitle.toUpperCase()} — ` : ''}SEMESTER ${rapot.semester.toUpperCase()} — TAHUN AJARAN ${rapot.academicYear || '-'}`,
        { bold: true, sizeHalfPt: 20 }
      ),
      { align: 'center', spaceBefore: 0, spaceAfter: 140 }
    )
  );

  // Student Identity Table (4 cols = 9000 dxa)
  bodyParts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
      `<w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="333333"/>` +
      `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="333333"/>` +
      `<w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('Nama Santri', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.studentName || '-'}`, { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 3100, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun('Kelas / Tingkat', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.className || '-'}`, { sizeHalfPt: 19 }), { spaceAfter: 10 }), 2500, { border: false, padY: 30, padX: 40 }) +
      `</w:tr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('Nomor Induk (NIS)', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.studentId || '-'}`, { sizeHalfPt: 19 }), { spaceAfter: 10 }), 3100, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun('Semester', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.semester}`, { sizeHalfPt: 19 }), { spaceAfter: 10 }), 2500, { border: false, padY: 30, padX: 40 }) +
      `</w:tr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('Nama Wali Santri', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.parentName || '-'}`, { sizeHalfPt: 19 }), { spaceAfter: 10 }), 3100, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun('Tahun Ajaran', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 10 }), 1700, { border: false, padY: 30, padX: 40 }) +
      xmlCell(xmlPara(xmlRun(`: ${rapot.academicYear || '-'}`, { sizeHalfPt: 19 }), { spaceAfter: 10 }), 2500, { border: false, padY: 30, padX: 40 }) +
      `</w:tr></w:tbl>`
  );

  // Section A: Academic Scores Table
  bodyParts.push(
    xmlPara(xmlRun('A. PENILAIAN HASIL BELAJAR & UJIAN', { bold: true, sizeHalfPt: 21 }), {
      spaceBefore: 160,
      spaceAfter: 60,
      keepNext: true,
    })
  );

  // Columns: No(600) | Materi(3600) | Nilai(1100) | Predikat(1100) | Keterangan(2600) = 9000 dxa
  const scoreRows: string[] = [];
  scoreRows.push(
    `<w:tr>` +
      xmlCell(xmlPara(xmlRun('No', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 600, { shading: 'EDE9FE' }) +
      xmlCell(xmlPara(xmlRun('Mata Pelajaran / Materi Penilaian', { bold: true, sizeHalfPt: 19 }), { align: 'left', spaceAfter: 0 }), 3600, { shading: 'EDE9FE' }) +
      xmlCell(xmlPara(xmlRun('Nilai', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1100, { shading: 'EDE9FE' }) +
      xmlCell(xmlPara(xmlRun('Predikat', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1100, { shading: 'EDE9FE' }) +
      xmlCell(xmlPara(xmlRun('Keterangan', { bold: true, sizeHalfPt: 19 }), { align: 'left', spaceAfter: 0 }), 2600, { shading: 'EDE9FE' }) +
      `</w:tr>`
  );

  const nonEmptyCategories = rapot.categories.filter((c) => c.items.length > 0);
  if (nonEmptyCategories.length === 0) {
    scoreRows.push(
      `<w:tr>` +
        xmlCell(
          xmlPara(xmlRun('Belum ada data nilai yang dimasukkan.', { italic: true, sizeHalfPt: 19 }), {
            align: 'center',
            spaceAfter: 0,
          }),
          9000,
          { gridSpan: 5 }
        ) +
        `</w:tr>`
    );
  } else {
    nonEmptyCategories.forEach((cat, catIdx) => {
      const catLabel = `${String.fromCharCode(65 + catIdx)}. ${cat.title || 'Kategori Penilaian'}`;
      scoreRows.push(
        `<w:tr>` +
          xmlCell(
            xmlPara(xmlRun(catLabel, { bold: true, sizeHalfPt: 19 }), { spaceAfter: 0 }),
            9000,
            { gridSpan: 5, shading: 'F3F4F6' }
          ) +
          `</w:tr>`
      );

      cat.items.forEach((item, idx) => {
        const grade = classifyScore(item.score);
        const scoreStr = item.score !== null && item.score !== undefined ? String(item.score) : '-';
        const letterStr = grade ? grade.letter : '-';
        const ketStr = item.notes?.trim() || (grade ? grade.predicate : '-');
        const mapelLabel = item.examLabel
          ? `${item.subject} (${item.examLabel})`
          : item.subject || '-';

        scoreRows.push(
          `<w:tr>` +
            xmlCell(xmlPara(xmlRun(String(idx + 1), { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 600) +
            xmlCell(xmlPara(xmlRun(mapelLabel, { sizeHalfPt: 19 }), { spaceAfter: 0 }), 3600) +
            xmlCell(xmlPara(xmlRun(scoreStr, { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1100) +
            xmlCell(
              xmlPara(
                xmlRun(letterStr, {
                  bold: true,
                  sizeHalfPt: 19,
                  color: grade ? grade.hexColor : undefined,
                }),
                { align: 'center', spaceAfter: 0 }
              ),
              1100
            ) +
            xmlCell(xmlPara(xmlRun(ketStr, { sizeHalfPt: 18 }), { spaceAfter: 0 }), 2600) +
            `</w:tr>`
        );
      });
    });
  }

  // Totals & Average Rows
  const avgStr = stats.average !== null ? String(stats.average) : '-';
  const avgGrade = stats.classification;

  scoreRows.push(
    `<w:tr>` +
      xmlCell(
        xmlPara(xmlRun('Jumlah Nilai Keseluruhan', { bold: true, sizeHalfPt: 19 }), {
          align: 'right',
          spaceAfter: 0,
        }),
        4200,
        { gridSpan: 2, shading: 'F9FAFB' }
      ) +
      xmlCell(
        xmlPara(xmlRun(stats.gradedCount > 0 ? String(stats.totalScore) : '-', { bold: true, sizeHalfPt: 19 }), {
          align: 'center',
          spaceAfter: 0,
        }),
        1100,
        { shading: 'F9FAFB' }
      ) +
      xmlCell(
        xmlPara(xmlRun(`${stats.gradedCount} Mapel`, { italic: true, sizeHalfPt: 18 }), {
          align: 'center',
          spaceAfter: 0,
        }),
        3700,
        { gridSpan: 2, shading: 'F9FAFB' }
      ) +
      `</w:tr>`
  );

  scoreRows.push(
    `<w:tr>` +
      xmlCell(
        xmlPara(xmlRun('Nilai Rata-Rata', { bold: true, sizeHalfPt: 20 }), {
          align: 'right',
          spaceAfter: 0,
        }),
        4200,
        { gridSpan: 2, shading: 'EDE9FE' }
      ) +
      xmlCell(
        xmlPara(xmlRun(avgStr, { bold: true, sizeHalfPt: 20 }), {
          align: 'center',
          spaceAfter: 0,
        }),
        1100,
        { shading: 'EDE9FE' }
      ) +
      xmlCell(
        xmlPara(
          xmlRun(avgGrade ? avgGrade.letter : '-', {
            bold: true,
            sizeHalfPt: 20,
            color: avgGrade ? avgGrade.hexColor : undefined,
          }),
          { align: 'center', spaceAfter: 0 }
        ),
        1100,
        { shading: 'EDE9FE' }
      ) +
      xmlCell(
        xmlPara(
          xmlRun(avgGrade ? avgGrade.predicate : '-', {
            bold: true,
            sizeHalfPt: 19,
            color: avgGrade ? avgGrade.hexColor : undefined,
          }),
          { spaceAfter: 0 }
        ),
        2600,
        { shading: 'EDE9FE' }
      ) +
      `</w:tr>`
  );

  bodyParts.push(`<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/></w:tblPr>${scoreRows.join('')}</w:tbl>`);

  // Scale Legend
  const scaleText = GRADE_SCALE_INFO.map((g) => `${g.letter} (${g.range}: ${g.predicate})`).join('  |  ');
  bodyParts.push(
    xmlPara(xmlRun(`Keterangan Predikat: ${scaleText}`, { italic: true, sizeHalfPt: 16, color: '4B5563' }), {
      spaceBefore: 40,
      spaceAfter: 120,
    })
  );

  // Section B & C: Personality & Attendance (Side-by-side layout using 1 parent table)
  bodyParts.push(
    xmlPara(xmlRun('B. KEPRIBADIAN & KETIDAKHADIRAN', { bold: true, sizeHalfPt: 21 }), {
      spaceBefore: 80,
      spaceAfter: 60,
      keepNext: true,
    })
  );

  bodyParts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/></w:tblPr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('Aspek Kepribadian', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 0 }), 2500, { shading: 'F3F4F6' }) +
      xmlCell(xmlPara(xmlRun('Predikat', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1900, { shading: 'F3F4F6' }) +
      xmlCell(xmlPara(xmlRun('', { sizeHalfPt: 16 }), { spaceAfter: 0 }), 200, { border: false }) +
      xmlCell(xmlPara(xmlRun('Ketidakhadiran', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 0 }), 2600, { shading: 'F3F4F6' }) +
      xmlCell(xmlPara(xmlRun('Jumlah', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1800, { shading: 'F3F4F6' }) +
      `</w:tr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('1. Kelakuan / Akhlak', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2500) +
      xmlCell(xmlPara(xmlRun(rapot.personality.kelakuan || '-', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1900) +
      xmlCell(xmlPara(xmlRun('', { sizeHalfPt: 16 }), { spaceAfter: 0 }), 200, { border: false }) +
      xmlCell(xmlPara(xmlRun('1. Sakit', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2600) +
      xmlCell(xmlPara(xmlRun(`${rapot.attendance.sakit ?? 0} hari`, { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1800) +
      `</w:tr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('2. Kerajinan', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2500) +
      xmlCell(xmlPara(xmlRun(rapot.personality.kerajinan || '-', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1900) +
      xmlCell(xmlPara(xmlRun('', { sizeHalfPt: 16 }), { spaceAfter: 0 }), 200, { border: false }) +
      xmlCell(xmlPara(xmlRun('2. Izin', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2600) +
      xmlCell(xmlPara(xmlRun(`${rapot.attendance.izin ?? 0} hari`, { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1800) +
      `</w:tr>` +
      `<w:tr>` +
      xmlCell(xmlPara(xmlRun('3. Kebersihan & Kerapihan', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2500) +
      xmlCell(xmlPara(xmlRun(rapot.personality.kebersihan || '-', { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1900) +
      xmlCell(xmlPara(xmlRun('', { sizeHalfPt: 16 }), { spaceAfter: 0 }), 200, { border: false }) +
      xmlCell(xmlPara(xmlRun('3. Tanpa Keterangan', { sizeHalfPt: 19 }), { spaceAfter: 0 }), 2600) +
      xmlCell(xmlPara(xmlRun(`${rapot.attendance.alpha ?? 0} hari`, { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }), 1800) +
      `</w:tr></w:tbl>`
  );

  // Notes
  bodyParts.push(
    xmlPara(xmlRun('C. CATATAN USTADZ / USTADZAH', { bold: true, sizeHalfPt: 21 }), {
      spaceBefore: 160,
      spaceAfter: 60,
      keepNext: true,
    })
  );

  const notesContent =
    xmlPara(xmlRun('Catatan Guru:', { bold: true, sizeHalfPt: 19 }), { spaceAfter: 20 }) +
    xmlPara(
      xmlRun(
        rapot.teacherNotes?.trim() || 'Terus tingkatkan semangat belajar dan murojaah Al-Qur\'an di rumah.',
        { italic: !rapot.teacherNotes?.trim(), sizeHalfPt: 19 }
      ),
      { spaceAfter: 0 }
    );

  bodyParts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/></w:tblPr><w:tr>${xmlCell(notesContent, 9000, {
      padY: 90,
      padX: 120,
    })}</w:tr></w:tbl>`
  );

  // Signature Block (3 columns = 3000 dxa each)
  bodyParts.push(
    xmlPara(xmlRun(`Bekasi, ${dateLabel}`, { sizeHalfPt: 19 }), {
      align: 'right',
      spaceBefore: 180,
      spaceAfter: 40,
      keepNext: true,
    })
  );

  const sigCol = (top1: string, top2: string, name: string) =>
    xmlCell(
      xmlPara(xmlRun(top1, { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }) +
        xmlPara(xmlRun(top2, { sizeHalfPt: 19 }), { align: 'center', spaceAfter: 420 }) +
        xmlPara(xmlRun(`( ${name} )`, { bold: true, sizeHalfPt: 19 }), { align: 'center', spaceAfter: 0 }),
      3000,
      { border: false, padY: 20, padX: 40 }
    );

  bodyParts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
      `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
      `<w:tr>` +
      sigCol('Mengetahui,', 'Orang Tua / Wali Santri', rapot.parentName || '..........................') +
      sigCol('', 'Guru / Wali Kelas', rapot.teacherName || '..........................') +
      sigCol('Mengetahui,', 'Kepala TPQ Nurul Karomah', rapot.principalName || '..........................') +
      `</w:tr></w:tbl>`
  );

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

  const safeName = (rapot.studentName || 'Santri').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeSem = rapot.semester || 'Ganjil';
  const fileName = `Rapot_${safeName}_${safeSem}.docx`;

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
// HTML PREVIEW & PRINT / PDF EXPORT FOR RAPOT
// ============================================================================

export async function buildRapotPrintHtml(rapot: RapotDocument): Promise<string> {
  const header = await getKopHeaderFromTemplate();
  const stats = computeRapotStats(rapot.categories);
  const dateLabel = formatIndonesianReportDate(rapot.reportDate);

  const kopLinesHtml = header.lines
    .map((line, idx) => {
      if (idx === header.lines.length - 1 && header.lines.length > 1) {
        return `<div class="kop-address">${escapeHtml(line)}</div>`;
      }
      return `<div class="kop-title">${escapeHtml(line)}</div>`;
    })
    .join('');

  const nonEmptyCategories = rapot.categories.filter((c) => c.items.length > 0);
  let scoreRowsHtml = '';

  if (nonEmptyCategories.length === 0) {
    scoreRowsHtml = `<tr><td colspan="5" class="empty-cell">Belum ada nilai yang dimasukkan.</td></tr>`;
  } else {
    nonEmptyCategories.forEach((cat, catIdx) => {
      const catLetter = String.fromCharCode(65 + catIdx);
      scoreRowsHtml += `<tr class="cat-row"><td colspan="5">${catLetter}. ${escapeHtml(cat.title || 'Kategori Penilaian')}</td></tr>`;
      cat.items.forEach((item, idx) => {
        const grade = classifyScore(item.score);
        const scoreStr = item.score !== null && item.score !== undefined ? String(item.score) : '-';
        const letterStr = grade ? grade.letter : '-';
        const ketStr = item.notes?.trim() || (grade ? grade.predicate : '-');
        const mapelLabel = item.examLabel
          ? `${item.subject} <span class="exam-tag">(${escapeHtml(item.examLabel)})</span>`
          : escapeHtml(item.subject || '-');

        scoreRowsHtml += `
          <tr>
            <td class="center">${idx + 1}</td>
            <td>${mapelLabel}</td>
            <td class="center bold">${scoreStr}</td>
            <td class="center bold grade-${letterStr}">${letterStr}</td>
            <td>${escapeHtml(ketStr)}</td>
          </tr>`;
      });
    });
  }

  const avgStr = stats.average !== null ? String(stats.average) : '-';
  const avgGrade = stats.classification;

  const scaleHtml = GRADE_SCALE_INFO.map(
    (g) => `<span><strong>${g.letter}</strong> (${g.range}: ${g.predicate})</span>`
  ).join(' &bull; ');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title></title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0mm 15mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 10.5pt;
      line-height: 1.4;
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
    .print-margin-top { height: 12mm; }
    .print-margin-bottom { height: 12mm; }
    @media screen {
      body { padding: 0 15mm; }
    }
    .kop-wrapper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 7px;
      border-bottom: 3px double #111827;
      margin-bottom: 10px;
    }
    .kop-logo { width: 64px; height: 64px; object-fit: contain; flex-shrink: 0; }
    .kop-center { flex: 1; text-align: center; }
    .kop-title { font-size: 13.5pt; font-weight: 700; line-height: 1.25; }
    .kop-address { font-size: 9pt; margin-top: 2px; }
    .doc-title {
      text-align: center;
      font-size: 12.5pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      margin-top: 4px;
    }
    .doc-sub {
      text-align: center;
      font-size: 10pt;
      font-weight: 700;
      margin-bottom: 10px;
    }
    .id-table {
      width: 100%;
      border-collapse: collapse;
      border-top: 1px solid #111827;
      border-bottom: 1px solid #111827;
      margin-bottom: 12px;
      font-size: 10pt;
    }
    .id-table td { padding: 2.5px 4px; vertical-align: top; }
    .id-table td.lbl { font-weight: 700; width: 125px; white-space: nowrap; }
    .id-table td.col { width: 10px; }
    .sec-title {
      font-size: 10.5pt;
      font-weight: 700;
      margin: 10px 0 5px;
      page-break-after: avoid;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10pt;
    }
    .data-table th, .data-table td {
      border: 1px solid #374151;
      padding: 4.5px 7px;
      vertical-align: middle;
    }
    .data-table th {
      background: #ede9fe;
      font-weight: 700;
      text-align: left;
    }
    .data-table th.center, .data-table td.center { text-align: center; }
    .data-table td.right { text-align: right; }
    .data-table td.bold { font-weight: 700; }
    .cat-row td {
      background: #f3f4f6;
      font-weight: 700;
    }
    .summary-row td {
      background: #f9fafb;
      font-weight: 700;
    }
    .avg-row td {
      background: #ede9fe;
      font-weight: 700;
      font-size: 10.5pt;
    }
    .empty-cell {
      text-align: center;
      font-style: italic;
      color: #6b7280;
      padding: 12px;
    }
    .exam-tag { font-size: 8.5pt; color: #4b5563; font-style: italic; }
    .grade-A { color: #166534; }
    .grade-B { color: #1e40af; }
    .grade-C { color: #92400e; }
    .grade-D { color: #9a3412; }
    .grade-E { color: #9f1239; }
    .scale-legend {
      font-size: 8.5pt;
      color: #4b5563;
      font-style: italic;
      margin: 4px 0 10px;
    }
    .two-tables {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 10px;
      page-break-inside: avoid;
    }
    .notes-box {
      border: 1px solid #374151;
      padding: 7px 10px;
      font-size: 10pt;
      page-break-inside: avoid;
    }
    .notes-box .decision {
      margin-top: 6px;
      padding-top: 5px;
      border-top: 1px dashed #9ca3af;
      font-weight: 700;
    }
    .sig-section {
      margin-top: 14px;
      page-break-inside: avoid;
    }
    .sig-date {
      text-align: right;
      font-size: 10pt;
      margin-bottom: 4px;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      text-align: center;
      font-size: 10pt;
    }
    .sig-space { height: 54px; }
    .sig-name { font-weight: 700; text-decoration: underline; }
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
        <td>
          <header class="kop-wrapper">
            ${header.leftLogoDataUrl ? `<img class="kop-logo" src="${header.leftLogoDataUrl}" alt="Logo Kiri" />` : '<div class="kop-logo"></div>'}
            <div class="kop-center">${kopLinesHtml}</div>
            ${header.rightLogoDataUrl ? `<img class="kop-logo" src="${header.rightLogoDataUrl}" alt="Logo Kanan" />` : '<div class="kop-logo"></div>'}
          </header>

          <div class="doc-title">LAPORAN HASIL BELAJAR SANTRI (RAPOT)</div>
          <div class="doc-sub">${rapot.periodTitle ? `${escapeHtml(rapot.periodTitle.toUpperCase())} &mdash; ` : ''}SEMESTER ${escapeHtml(rapot.semester.toUpperCase())} &mdash; TAHUN AJARAN ${escapeHtml(rapot.academicYear || '-')}</div>

          <table class="id-table">
            <tr>
              <td class="lbl">Nama Santri</td><td class="col">:</td><td><strong>${escapeHtml(rapot.studentName || '-')}</strong></td>
              <td class="lbl">Kelas / Tingkat</td><td class="col">:</td><td>${escapeHtml(rapot.className || '-')}</td>
            </tr>
            <tr>
              <td class="lbl">Nomor Induk (NIS)</td><td class="col">:</td><td>${escapeHtml(rapot.studentId || '-')}</td>
              <td class="lbl">Semester</td><td class="col">:</td><td>${escapeHtml(rapot.semester)}</td>
            </tr>
            <tr>
              <td class="lbl">Nama Wali Santri</td><td class="col">:</td><td>${escapeHtml(rapot.parentName || '-')}</td>
              <td class="lbl">Tahun Ajaran</td><td class="col">:</td><td>${escapeHtml(rapot.academicYear || '-')}</td>
            </tr>
          </table>

          <div class="sec-title">A. PENILAIAN HASIL BELAJAR &amp; UJIAN</div>
          <table class="data-table">
            <thead>
              <tr>
                <th class="center" style="width:38px;">No</th>
                <th>Mata Pelajaran / Materi Penilaian</th>
                <th class="center" style="width:70px;">Nilai</th>
                <th class="center" style="width:72px;">Predikat</th>
                <th style="width:170px;">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              ${scoreRowsHtml}
              <tr class="summary-row">
                <td colspan="2" class="right">Jumlah Nilai Keseluruhan</td>
                <td class="center">${stats.gradedCount > 0 ? stats.totalScore : '-'}</td>
                <td colspan="2" class="center">${stats.gradedCount} Mapel Dinilai</td>
              </tr>
              <tr class="avg-row">
                <td colspan="2" class="right">Nilai Rata-Rata</td>
                <td class="center">${avgStr}</td>
                <td class="center ${avgGrade ? `grade-${avgGrade.letter}` : ''}">${avgGrade ? avgGrade.letter : '-'}</td>
                <td class="${avgGrade ? `grade-${avgGrade.letter}` : ''}">${avgGrade ? escapeHtml(avgGrade.predicate) : '-'}</td>
              </tr>
            </tbody>
          </table>
          <div class="scale-legend">Interval Predikat: ${scaleHtml}</div>

          <div class="sec-title">B. KEPRIBADIAN &amp; KETIDAKHADIRAN</div>
          <div class="two-tables">
            <table class="data-table">
              <thead>
                <tr><th>Aspek Kepribadian</th><th class="center" style="width:105px;">Predikat</th></tr>
              </thead>
              <tbody>
                <tr><td>1. Kelakuan / Akhlak</td><td class="center bold">${escapeHtml(rapot.personality.kelakuan || '-')}</td></tr>
                <tr><td>2. Kerajinan</td><td class="center bold">${escapeHtml(rapot.personality.kerajinan || '-')}</td></tr>
                <tr><td>3. Kebersihan &amp; Kerapihan</td><td class="center bold">${escapeHtml(rapot.personality.kebersihan || '-')}</td></tr>
              </tbody>
            </table>
            <table class="data-table">
              <thead>
                <tr><th>Ketidakhadiran</th><th class="center" style="width:90px;">Jumlah</th></tr>
              </thead>
              <tbody>
                <tr><td>1. Sakit</td><td class="center">${rapot.attendance.sakit ?? 0} hari</td></tr>
                <tr><td>2. Izin</td><td class="center">${rapot.attendance.izin ?? 0} hari</td></tr>
                <tr><td>3. Tanpa Keterangan</td><td class="center">${rapot.attendance.alpha ?? 0} hari</td></tr>
              </tbody>
            </table>
          </div>

          <div class="sec-title">C. CATATAN USTADZ / USTADZAH</div>
          <div class="notes-box">
            <div><strong>Catatan Guru:</strong></div>
            <div>${escapeHtml(rapot.teacherNotes?.trim() || "Terus tingkatkan semangat belajar dan murojaah Al-Qur'an di rumah.")}</div>
          </div>

          <div class="sig-section">
            <div class="sig-date">Bekasi, ${escapeHtml(dateLabel)}</div>
            <div class="sig-grid">
              <div>
                <div>Mengetahui,</div>
                <div>Orang Tua / Wali Santri</div>
                <div class="sig-space"></div>
                <div class="sig-name">${escapeHtml(rapot.parentName || '..........................')}</div>
              </div>
              <div>
                <div>&nbsp;</div>
                <div>Guru / Wali Kelas</div>
                <div class="sig-space"></div>
                <div class="sig-name">${escapeHtml(rapot.teacherName || '..........................')}</div>
              </div>
              <div>
                <div>Mengetahui,</div>
                <div>Kepala TPQ Nurul Karomah</div>
                <div class="sig-space"></div>
                <div class="sig-name">${escapeHtml(rapot.principalName || '..........................')}</div>
              </div>
            </div>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
}

export async function printRapotToPdf(rapot: RapotDocument): Promise<void> {
  const html = await buildRapotPrintHtml(rapot);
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
      }, 400);
    };

    if (iframeDoc.readyState === 'complete') {
      trigger();
    } else {
      iframe.onload = trigger;
    }
  });
}
