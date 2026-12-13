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
