import { isNativeApp } from './platform';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function downloadBlobOrDataUrl(
  source: Blob | string,
  fileName: string,
  mimeType = 'application/octet-stream'
): Promise<void> {
  if (isNativeApp()) {
    try {
      const base64Data = typeof source === 'string' ? source : await blobToBase64(source);
      const { invoke } = await import('@tauri-apps/api/core');
      const ok = await invoke<boolean>('save_file_to_downloads', {
        fileName,
        mimeType,
        base64Data,
      });
      if (ok) return;
    } catch (err) {
      console.warn('[Download] Native save_file_to_downloads fallback:', err);
    }
  }

  // Standard web browser download
  if (typeof source === 'string') {
    const a = document.createElement('a');
    a.href = source;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } else {
    const url = URL.createObjectURL(source);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

export async function downloadJsPdf(
  doc: { output: (type: 'blob') => Blob },
  fileName: string
): Promise<void> {
  const blob = doc.output('blob');
  await downloadBlobOrDataUrl(blob, fileName, 'application/pdf');
}

function isDirectDownloadableUrl(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return /\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g|webp|zip|rar|mp3|mp4|apk)$/i.test(clean);
}

export async function downloadFromUrl(
  url: string,
  fileName = '',
  mimeType = ''
): Promise<void> {
  if (isNativeApp() && isDirectDownloadableUrl(url)) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const ok = await invoke<boolean>('download_url_to_downloads', {
        url,
        fileName,
        mimeType,
      });
      if (ok) return;
    } catch (err) {
      console.warn('[Download] Native download_url_to_downloads fallback:', err);
    }
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}

async function waitForIframeReady(iframe: HTMLIFrameElement, iframeDoc: Document): Promise<void> {
  if (iframeDoc.readyState !== 'complete') {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2500);
      iframe.onload = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  // Wait for web fonts (with timeout so offline mode never hangs)
  const fontsReady = (iframeDoc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  if (fontsReady) {
    await Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1500))]);
  }

  // Wait for all images inside the document
  const imgs = Array.from(iframeDoc.querySelectorAll('img'));
  if (imgs.length > 0) {
    await Promise.race([
      Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              })
        )
      ),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }

  await new Promise((r) => setTimeout(r, 150));
}

export async function printOrDownloadHtmlPdf(html: string, fileName: string): Promise<void> {
  const safeFileName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;

  if (isNativeApp()) {
    const renderWidthPx = 794; // A4 width at 96 DPI
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = `${renderWidthPx}px`;
    iframe.style.height = '1123px';
    iframe.style.border = '0';
    iframe.style.background = '#ffffff';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    try {
      const iframeDoc = iframe.contentWindow?.document;
      if (!iframeDoc) {
        throw new Error('Gagal menyiapkan dokumen PDF.');
      }

      iframeDoc.open();
      iframeDoc.write(html);
      iframeDoc.close();

      await waitForIframeReady(iframe, iframeDoc);

      iframeDoc.documentElement.style.background = '#ffffff';
      iframeDoc.body.style.background = '#ffffff';
      iframeDoc.body.style.width = `${renderWidthPx}px`;
      iframeDoc.body.style.margin = '0';

      const contentHeight = Math.max(
        iframeDoc.body.scrollHeight,
        iframeDoc.documentElement.scrollHeight,
        100
      );
      iframe.style.height = `${contentHeight + 40}px`;

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const canvas = await html2canvas(iframeDoc.body, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        width: renderWidthPx,
        windowWidth: renderWidthPx,
        logging: false,
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const marginMm = 12;
      const contentWidthMm = 210 - marginMm * 2; // 186mm
      const contentHeightMm = 297 - marginMm * 2; // 273mm
      const pxPerMm = canvas.width / contentWidthMm;
      const sliceHeightPx = Math.max(1, Math.floor(contentHeightMm * pxPerMm));

      let yOffsetPx = 0;
      let pageIdx = 0;

      while (yOffsetPx < canvas.height) {
        const currentSlicePx = Math.min(sliceHeightPx, canvas.height - yOffsetPx);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = currentSlicePx;

        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            yOffsetPx,
            canvas.width,
            currentSlicePx,
            0,
            0,
            canvas.width,
            currentSlicePx
          );
        }

        const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
        const sliceHeightMm = currentSlicePx / pxPerMm;

        if (pageIdx > 0) {
          pdf.addPage();
        }
        pdf.addImage(
          imgData,
          'JPEG',
          marginMm,
          marginMm,
          contentWidthMm,
          sliceHeightMm,
          undefined,
          'FAST'
        );

        yOffsetPx += currentSlicePx;
        pageIdx++;
      }

      await downloadJsPdf(pdf, safeFileName);
      return;
    } finally {
      if (iframe.parentNode) {
        document.body.removeChild(iframe);
      }
    }
  }

  // Web browser: open standard print / Save as PDF dialog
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
      }, 450);
    };

    if (iframeDoc.readyState === 'complete') {
      trigger();
    } else {
      iframe.onload = trigger;
    }
  });
}
