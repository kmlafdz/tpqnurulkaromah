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

function isListParagraph(text: string): boolean {
  const plain = text.replace(/<\/?(?:b|i|u)>/gi, '').trim();
  return /^(?:•|-|\d+\.)\s+/.test(plain);
}

function renderFormattedParagraphsHtml(text: string): string {
  if (!text) return '';
  const normalized = text.replace(/\r\n/g, '\n');
  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return '';
  return paragraphs
    .map((p) => {
      const cls = isListParagraph(p) ? 'letter-para letter-list-item' : 'letter-para';
      return `<p class="${cls}">${renderFormattedBidiHtml(p)}</p>`;
    })
    .join('');
}

function buildSignatureDrawingParaXml(rId: string, docPrId: number): string {
  // ~135px wide x 54px tall signature in EMUs (1px ≈ 9525 EMU)
  const cx = 1285875;
  const cy = 514350;
  return (
    `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docPrId}" name="Signature${docPrId}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="Signature${docPrId}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  );
}

function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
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
    hanging?: number;
  } = {}
): string {
  const {
    align = 'left',
    spaceBefore = 0,
    spaceAfter = 80,
    line = 360,
    indentLeft = 0,
    hanging = 0,
  } = opts;
  return (
    `<w:p><w:pPr>` +
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="auto"/>` +
    (indentLeft > 0 || hanging > 0
      ? `<w:ind w:left="${indentLeft}"${hanging > 0 ? ` w:hanging="${hanging}"` : ''}/>`
      : '') +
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

  // Main Body (separate paragraphs with spacing after each paragraph)
  if (letter.body.trim()) {
    const bodyParagraphs = letter.body
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    bodyParagraphs.forEach((para) => {
      const isList = isListParagraph(para);
      bodyParts.push(
        xmlPara(buildFormattedXmlRuns(para, { sizeHalfPt: 22 }), {
          align: 'both',
          spaceBefore: 0,
          spaceAfter: isList ? 80 : 160,
          line: 360,
          ...(isList ? { indentLeft: 480, hanging: 240 } : {}),
        })
      );
    });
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

  // Closing text (separate paragraphs with spacing after each paragraph)
  if (letter.closingText.trim()) {
    const closingParagraphs = letter.closingText
      .replace(/\r\n/g, '\n')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    closingParagraphs.forEach((para, idx) => {
      const isLast = idx === closingParagraphs.length - 1;
      bodyParts.push(
        xmlPara(buildFormattedXmlRuns(para, { sizeHalfPt: 22 }), {
          align: 'both',
          spaceBefore: idx === 0 ? 120 : 0,
          spaceAfter: isLast ? 240 : 160,
          line: 360,
        })
      );
    });
  }

  // Embed optional PNG signatures into word/media/ & rels
  let mainSigRelId: string | null = null;
  let secSigRelId: string | null = null;
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile && (letter.signerSignaturePng || (letter.secondarySignerEnabled && letter.secondarySignerSignaturePng))) {
    let relsXml = await relsFile.async('string');
    const newRels: string[] = [];
    if (letter.signerSignaturePng) {
      mainSigRelId = `rIdSigMain${Date.now()}`;
      zip.file('word/media/sig_main.png', dataUrlToBase64(letter.signerSignaturePng), { base64: true });
      newRels.push(
        `<Relationship Id="${mainSigRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sig_main.png"/>`
      );
    }
    if (letter.secondarySignerEnabled && letter.secondarySignerSignaturePng) {
      secSigRelId = `rIdSigSec${Date.now()}`;
      zip.file('word/media/sig_sec.png', dataUrlToBase64(letter.secondarySignerSignaturePng), { base64: true });
      newRels.push(
        `<Relationship Id="${secSigRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/sig_sec.png"/>`
      );
    }
    if (newRels.length > 0) {
      relsXml = relsXml.replace('</Relationships>', `${newRels.join('')}</Relationships>`);
      zip.file('word/_rels/document.xml.rels', relsXml);
      const ctFile = zip.file('[Content_Types].xml');
      if (ctFile) {
        let ctXml = await ctFile.async('string');
        if (!ctXml.includes('Extension="png"')) {
          ctXml = ctXml.replace('<Types ', '<Types ').replace(
            '</Types>',
            '<Default Extension="png" ContentType="image/png"/></Types>'
          );
          zip.file('[Content_Types].xml', ctXml);
        }
      }
    }
  }

  // Signature block
  const sigCell = (topLabel: string, role: string, name: string, sigRelId: string | null, docPrId: number) =>
    xmlNoBorderCell(
      xmlPara(buildFormattedXmlRuns(topLabel, { sizeHalfPt: 22 }), { align: 'center', spaceAfter: 0 }) +
        xmlPara(buildFormattedXmlRuns(role, { sizeHalfPt: 22 }), {
          align: 'center',
          spaceAfter: sigRelId ? 60 : 520,
        }) +
        (sigRelId ? buildSignatureDrawingParaXml(sigRelId, docPrId) : '') +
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
        sigCell('Mengetahui,', letter.secondarySignerRole, letter.secondarySignerName, secSigRelId, 901) +
        sigCell(`${letter.city || 'Bekasi'}, ${dateLabel}`, letter.signerRole, letter.signerName, mainSigRelId, 902) +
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
              spaceAfter: mainSigRelId ? 60 : 520,
            }) +
            (mainSigRelId ? buildSignatureDrawingParaXml(mainSigRelId, 902) : '') +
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

  const renderSigImg = (png?: string) =>
    png
      ? `<div class="sig-space has-img"><img class="sig-img" src="${png}" alt="Tanda tangan digital" /></div>`
      : `<div class="sig-space"></div>`;

  const sigHtml = letter.secondarySignerEnabled
    ? `<div class="sig-grid two-cols">
        <div>
          <div>Mengetahui,</div>
          <div>${escapeHtml(letter.secondarySignerRole || '')}</div>
          ${renderSigImg(letter.secondarySignerSignaturePng)}
          <div class="sig-name">( ${escapeHtml(letter.secondarySignerName || '..........................')} )</div>
        </div>
        <div>
          <div>${escapeHtml(letter.city || 'Bekasi')}, ${escapeHtml(dateLabel)}</div>
          <div>${escapeHtml(letter.signerRole || '')}</div>
          ${renderSigImg(letter.signerSignaturePng)}
          <div class="sig-name">( ${escapeHtml(letter.signerName || '..........................')} )</div>
        </div>
      </div>`
    : `<div class="sig-single-wrap">
        <div class="sig-single">
          <div>${escapeHtml(letter.city || 'Bekasi')}, ${escapeHtml(dateLabel)}</div>
          <div>${escapeHtml(letter.signerRole || '')}</div>
          ${renderSigImg(letter.signerSignaturePng)}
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
    .letter-para { margin: 0 0 10px 0; }
    .letter-para:last-child { margin-bottom: 0; }
    .letter-list-item { padding-left: 22px; text-indent: -16px; margin-bottom: 5px; }
    .sig-space { height: 64px; display: flex; align-items: center; justify-content: center; }
    .sig-img { max-height: 58px; max-width: 170px; object-fit: contain; display: block; margin: 0 auto; }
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

          <div class="letter-body">${renderFormattedParagraphsHtml(letter.body)}</div>

          ${eventRowsHtml ? `<table class="event-table">${eventRowsHtml}</table>` : ''}

          <div class="letter-closing">${renderFormattedParagraphsHtml(letter.closingText)}</div>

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
