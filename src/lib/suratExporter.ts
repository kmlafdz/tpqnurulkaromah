import JSZip from 'jszip';
import { getKopHeaderFromTemplate } from './examExporter';
import { parseFormattedText, segmentBidiText } from './examTypes';
import { type LetterDocument, formatIndonesianLetterDate } from './suratTypes';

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

function renderFormattedBidiHtml(text: string): string {
  if (!text) return '';
  const runs = parseFormattedText(text);
  return runs
    .map((run) => {
      const htmlLines = run.text
        .split('\n')
        .map((line) =>
          segmentBidiText(line)
            .map((seg) =>
              seg.isArabic
                ? `<span dir="rtl" lang="ar" class="arabic-inline">${escapeHtml(seg.text)}</span>`
                : escapeHtml(seg.text)
            )
            .join('')
        )
        .join('<br/>');

      let out = htmlLines;
      if (run.underline) out = `<u>${out}</u>`;
      if (run.italic) out = `<em>${out}</em>`;
      if (run.bold) out = `<strong>${out}</strong>`;
      return out;
    })
    .join('');
}

function buildFormattedXmlRuns(
  text: string,
  opts: { bold?: boolean; italic?: boolean; underline?: boolean; sizeHalfPt?: number } = {}
): string {
  const { bold = false, italic = false, underline = false, sizeHalfPt = 22 } = opts;
  const makeRun = (
    segText: string,
    segRtl: boolean,
    style: { bold: boolean; italic: boolean; underline: boolean },
    withBreak: boolean
  ) => {
    const font = segRtl ? 'Traditional Arabic' : 'Times New Roman';
    const sz = segRtl ? Math.max(sizeHalfPt + 6, 28) : sizeHalfPt;
    const rPr = [
      `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${segRtl ? 'Traditional Arabic' : font}"/>`,
      style.bold ? '<w:b/><w:bCs/>' : '',
      style.italic ? '<w:i/><w:iCs/>' : '',
      style.underline ? '<w:u w:val="single"/>' : '',
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
      segRtl ? '<w:rtl/>' : '',
    ]
      .filter(Boolean)
      .join('');
    const br = withBreak ? '<w:br/>' : '';
    return `<w:r><w:rPr>${rPr}</w:rPr>${br}<w:t xml:space="preserve">${escapeXml(segText)}</w:t></w:r>`;
  };

  const runs = parseFormattedText(text);
  if (runs.length === 0) return makeRun('', false, { bold, italic, underline }, false);

  let xmlOut = '';
  let needBreakNext = false;
  for (const run of runs) {
    const st = {
      bold: bold || run.bold,
      italic: italic || run.italic,
      underline: underline || run.underline,
    };
    const lines = run.text.split('\n');
    lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) needBreakNext = true;
      const segs = segmentBidiText(line);
      if (segs.length === 0) {
        if (needBreakNext) {
          xmlOut += makeRun('', false, st, true);
          needBreakNext = false;
        }
        return;
      }
      segs.forEach((seg) => {
        xmlOut += makeRun(seg.text, seg.isArabic, st, needBreakNext);
        needBreakNext = false;
      });
    });
  }
  return xmlOut || makeRun('', false, { bold, italic, underline }, false);
}

function xmlPara(
  runs: string,
  opts: {
    align?: 'left' | 'center' | 'right' | 'both';
    spaceBefore?: number;
    spaceAfter?: number;
    line?: number;
    indentLeft?: number;
  } = {}
): string {
  const {
    align = 'left',
    spaceBefore = 0,
    spaceAfter = 80,
    line = 360,
    indentLeft = 0,
  } = opts;
  return (
    `<w:p><w:pPr>` +
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/>` +
    (indentLeft > 0 ? `<w:ind w:left="${indentLeft}"/>` : '') +
    `<w:jc w:val="${align}"/>` +
    `</w:pPr>${runs}</w:p>`
  );
}

function xmlNoBorderCell(paraXml: string, widthDxa: number): string {
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/>` +
    `<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders>` +
    `<w:tcMar><w:top w:w="20" w:type="dxa"/><w:bottom w:w="20" w:type="dxa"/><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tcMar>` +
    `</w:tcPr>${paraXml}</w:tc>`
  );
}

// ============================================================================
// WORD (.DOCX) EXPORT FOR SURAT RESMI
// ============================================================================

export async function exportLetterToDocx(letter: LetterDocument): Promise<void> {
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
  const dateLabel = formatIndonesianLetterDate(letter.letterDate);
  const bodyParts: string[] = [];

  // Header metadata row: Nomor/Lampiran/Hal (left) + Tanggal (right)
  bodyParts.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
      `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
      `<w:tr>` +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('Nomor', { sizeHalfPt: 22 }), { spaceAfter: 10 }), 1400) +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns(`: ${letter.letterNumber || '-'}`, { sizeHalfPt: 22 }), { spaceAfter: 10 }), 4300) +
      xmlNoBorderCell(
        xmlPara(buildFormattedXmlRuns(`${letter.city || 'Bekasi'}, ${dateLabel}`, { sizeHalfPt: 22 }), {
          align: 'right',
          spaceAfter: 10,
        }),
        3300
      ) +
      `</w:tr>` +
      `<w:tr>` +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('Lampiran', { sizeHalfPt: 22 }), { spaceAfter: 10 }), 1400) +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns(`: ${letter.attachment || '-'}`, { sizeHalfPt: 22 }), { spaceAfter: 10 }), 4300) +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('', { sizeHalfPt: 22 }), { spaceAfter: 10 }), 3300) +
      `</w:tr>` +
      `<w:tr>` +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('Perihal', { sizeHalfPt: 22 }), { spaceAfter: 10 }), 1400) +
      xmlNoBorderCell(
        xmlPara(buildFormattedXmlRuns(`: ${letter.subject || '-'}`, { bold: true, sizeHalfPt: 22 }), {
          spaceAfter: 10,
        }),
        4300
      ) +
      xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('', { sizeHalfPt: 22 }), { spaceAfter: 10 }), 3300) +
      `</w:tr></w:tbl>`
  );

  // Recipient block
  bodyParts.push(
    xmlPara(buildFormattedXmlRuns('Kepada Yth.', { sizeHalfPt: 22 }), {
      spaceBefore: 180,
      spaceAfter: 20,
    })
  );
  bodyParts.push(
    xmlPara(buildFormattedXmlRuns(letter.recipientTitle || 'Bapak/Ibu', { bold: true, sizeHalfPt: 22 }), {
      spaceBefore: 0,
      spaceAfter: 20,
    })
  );
  bodyParts.push(
    xmlPara(buildFormattedXmlRuns(letter.recipientPlace || 'di Tempat', { sizeHalfPt: 22 }), {
      spaceBefore: 0,
      spaceAfter: 160,
    })
  );

  // Main Body
  if (letter.body.trim()) {
    bodyParts.push(
      xmlPara(buildFormattedXmlRuns(letter.body, { sizeHalfPt: 22 }), {
        align: 'both',
        spaceBefore: 40,
        spaceAfter: 120,
        line: 360,
      })
    );
  }

  // Optional Event Details table
  if (letter.eventDetails?.enabled) {
    const ev = letter.eventDetails;
    const evRows = [
      ['Hari / Tanggal', ev.dayDate],
      ['Waktu', ev.time],
      ['Tempat', ev.location],
      ['Acara / Agenda', ev.agenda],
    ].filter(([, val]) => Boolean(val && val.trim()));

    if (evRows.length > 0) {
      bodyParts.push(
        `<w:tbl><w:tblPr><w:tblW w:w="8400" w:type="dxa"/><w:tblInd w:w="600" w:type="dxa"/>` +
          `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
          evRows
            .map(
              ([lbl, val]) =>
                `<w:tr>` +
                xmlNoBorderCell(xmlPara(buildFormattedXmlRuns(lbl, { bold: true, sizeHalfPt: 22 }), { spaceAfter: 20 }), 2000) +
                xmlNoBorderCell(xmlPara(buildFormattedXmlRuns(`: ${val}`, { sizeHalfPt: 22 }), { spaceAfter: 20 }), 6400) +
                `</w:tr>`
            )
            .join('') +
          `</w:tbl>`
      );
    }
  }

  // Closing text
  if (letter.closingText.trim()) {
    bodyParts.push(
      xmlPara(buildFormattedXmlRuns(letter.closingText, { sizeHalfPt: 22 }), {
        align: 'both',
        spaceBefore: 140,
        spaceAfter: 240,
        line: 360,
      })
    );
  }

  // Signature block
  const sigCell = (topLabel: string, role: string, name: string) =>
    xmlNoBorderCell(
      xmlPara(buildFormattedXmlRuns(topLabel, { sizeHalfPt: 22 }), { align: 'center', spaceAfter: 0 }) +
        xmlPara(buildFormattedXmlRuns(role, { sizeHalfPt: 22 }), { align: 'center', spaceAfter: 520 }) +
        xmlPara(buildFormattedXmlRuns(`( ${name || '..........................'} )`, { bold: true, underline: true, sizeHalfPt: 22 }), {
          align: 'center',
          spaceAfter: 0,
        }),
      4500
    );

  if (letter.secondarySignerEnabled) {
    bodyParts.push(
      `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
        `<w:tr>` +
        sigCell('Mengetahui,', letter.secondarySignerRole, letter.secondarySignerName) +
        sigCell(`${letter.city || 'Bekasi'}, ${dateLabel}`, letter.signerRole, letter.signerName) +
        `</w:tr></w:tbl>`
    );
  } else {
    bodyParts.push(
      `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr>` +
        `<w:tr>` +
        xmlNoBorderCell(xmlPara(buildFormattedXmlRuns('', { sizeHalfPt: 20 }), { spaceAfter: 0 }), 4800) +
        xmlNoBorderCell(
          xmlPara(buildFormattedXmlRuns(`${letter.city || 'Bekasi'}, ${dateLabel}`, { sizeHalfPt: 22 }), {
            align: 'center',
            spaceAfter: 0,
          }) +
            xmlPara(buildFormattedXmlRuns(letter.signerRole, { sizeHalfPt: 22 }), {
              align: 'center',
              spaceAfter: 520,
            }) +
            xmlPara(
              buildFormattedXmlRuns(`( ${letter.signerName || '..........................'} )`, {
                bold: true,
                underline: true,
                sizeHalfPt: 22,
              }),
              { align: 'center', spaceAfter: 0 }
            ),
          4200
        ) +
        `</w:tr></w:tbl>`
    );
  }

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

  const safeSubject = (letter.subject || 'Surat_TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `Surat_${safeSubject}.docx`;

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
// HTML PREVIEW & PRINT / PDF EXPORT FOR SURAT RESMI
// ============================================================================

export async function buildLetterPrintHtml(letter: LetterDocument): Promise<string> {
  const header = await getKopHeaderFromTemplate();
  const dateLabel = formatIndonesianLetterDate(letter.letterDate);

  const kopLinesHtml = header.lines
    .map((line, idx) => {
      if (idx === header.lines.length - 1 && header.lines.length > 1) {
        return `<div class="kop-address">${escapeHtml(line)}</div>`;
      }
      return `<div class="kop-title">${escapeHtml(line)}</div>`;
    })
    .join('');

  const ev = letter.eventDetails;
  const eventRowsHtml =
    ev?.enabled &&
    [
      ['Hari / Tanggal', ev.dayDate],
      ['Waktu', ev.time],
      ['Tempat', ev.location],
      ['Acara / Agenda', ev.agenda],
    ]
      .filter(([, v]) => Boolean(v && v.trim()))
      .map(
        ([k, v]) =>
          `<tr><td class="ev-lbl">${escapeHtml(k)}</td><td class="ev-col">:</td><td>${escapeHtml(v)}</td></tr>`
      )
      .join('');

  const sigHtml = letter.secondarySignerEnabled
    ? `<div class="sig-grid two-cols">
        <div>
          <div>Mengetahui,</div>
          <div>${escapeHtml(letter.secondarySignerRole || '')}</div>
          <div class="sig-space"></div>
          <div class="sig-name">( ${escapeHtml(letter.secondarySignerName || '..........................')} )</div>
        </div>
        <div>
          <div>${escapeHtml(letter.city || 'Bekasi')}, ${escapeHtml(dateLabel)}</div>
          <div>${escapeHtml(letter.signerRole || '')}</div>
          <div class="sig-space"></div>
          <div class="sig-name">( ${escapeHtml(letter.signerName || '..........................')} )</div>
        </div>
      </div>`
    : `<div class="sig-single-wrap">
        <div class="sig-single">
          <div>${escapeHtml(letter.city || 'Bekasi')}, ${escapeHtml(dateLabel)}</div>
          <div>${escapeHtml(letter.signerRole || '')}</div>
          <div class="sig-space"></div>
          <div class="sig-name">( ${escapeHtml(letter.signerName || '..........................')} )</div>
        </div>
      </div>`;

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
      margin: 0mm 18mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 11.5pt;
      line-height: 1.5;
      color: #111827;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .print-page-table { width: 100%; border-collapse: collapse; }
    .print-page-table > thead > tr > td,
    .print-page-table > tfoot > tr > td { padding: 0; border: 0; }
    .print-margin-top { height: 14mm; }
    .print-margin-bottom { height: 14mm; }
    @media screen {
      body { padding: 0 18mm; }
    }
    .kop-wrapper {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 8px;
      border-bottom: 3px double #111827;
      margin-bottom: 16px;
    }
    .kop-logo { width: 68px; height: 68px; object-fit: contain; flex-shrink: 0; }
    .kop-center { flex: 1; text-align: center; }
    .kop-title { font-size: 14pt; font-weight: 700; line-height: 1.25; }
    .kop-address { font-size: 9.5pt; margin-top: 2px; }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 16px;
    }
    .meta-table { border-collapse: collapse; font-size: 11pt; }
    .meta-table td { padding: 1.5px 4px 1.5px 0; vertical-align: top; }
    .meta-table td.lbl { width: 78px; }
    .meta-table td.col { width: 10px; }
    .letter-date { font-size: 11pt; white-space: nowrap; }
    .recipient-block { margin-bottom: 16px; font-size: 11.5pt; }
    .recipient-name { font-weight: 700; }
    .letter-body {
      text-align: justify;
      margin-bottom: 12px;
    }
    .event-table {
      border-collapse: collapse;
      margin: 10px 0 14px 28px;
      font-size: 11pt;
    }
    .event-table td { padding: 2px 6px 2px 0; vertical-align: top; }
    .event-table td.ev-lbl { font-weight: 700; width: 125px; }
    .event-table td.ev-col { width: 12px; }
    .letter-closing {
      text-align: justify;
      margin-top: 10px;
      margin-bottom: 24px;
    }
    .arabic-inline {
      font-family: "Amiri", "Traditional Arabic", serif;
      font-size: 14pt;
      direction: rtl;
      unicode-bidi: isolate;
      padding: 0 2px;
    }
    .sig-grid.two-cols {
      display: grid;
      grid-template-columns: 1fr 1fr;
      text-align: center;
      margin-top: 24px;
      page-break-inside: avoid;
    }
    .sig-single-wrap {
      display: flex;
      justify-content: flex-end;
      margin-top: 24px;
      page-break-inside: avoid;
    }
    .sig-single {
      width: 240px;
      text-align: center;
    }
    .sig-space { height: 64px; }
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

          <div class="meta-row">
            <table class="meta-table">
              <tr><td class="lbl">Nomor</td><td class="col">:</td><td>${escapeHtml(letter.letterNumber || '-')}</td></tr>
              <tr><td class="lbl">Lampiran</td><td class="col">:</td><td>${escapeHtml(letter.attachment || '-')}</td></tr>
              <tr><td class="lbl">Perihal</td><td class="col">:</td><td><strong>${escapeHtml(letter.subject || '-')}</strong></td></tr>
            </table>
            <div class="letter-date">${escapeHtml(letter.city || 'Bekasi')}, ${escapeHtml(dateLabel)}</div>
          </div>

          <div class="recipient-block">
            <div>Kepada Yth.</div>
            <div class="recipient-name">${escapeHtml(letter.recipientTitle || 'Bapak/Ibu')}</div>
            <div>${escapeHtml(letter.recipientPlace || 'di Tempat')}</div>
          </div>

          <div class="letter-body">${renderFormattedBidiHtml(letter.body)}</div>

          ${eventRowsHtml ? `<table class="event-table">${eventRowsHtml}</table>` : ''}

          <div class="letter-closing">${renderFormattedBidiHtml(letter.closingText)}</div>

          ${sigHtml}
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
}

export async function printLetterToPdf(letter: LetterDocument): Promise<void> {
  const html = await buildLetterPrintHtml(letter);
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
