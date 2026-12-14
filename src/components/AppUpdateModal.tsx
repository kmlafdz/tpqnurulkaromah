import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isNativeApp } from '@/lib/platform';
import {
  APP_VERSION_MANIFEST_URL,
  CURRENT_APP_VERSION,
  DEFAULT_APK_DOWNLOAD_URL,
  isRemoteVersionNewer,
  type RemoteAppVersion,
} from '@/lib/appVersion';
import { Download, RefreshCw, AlertCircle, CheckCircle2, Loader2 } from '@/components/VadivamIcons';

interface UpdateProgressEvent {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  status: 'idle' | 'downloading' | 'permission_required' | 'installing' | 'error';
  message: string;
}

function formatBytesToMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AppUpdateModal() {
  const nativeApp = isNativeApp();
  const [updateInfo, setUpdateInfo] = useState<RemoteAppVersion | null>(null);
  const [phase, setPhase] = useState<UpdateProgressEvent['status']>('idle');
  const [progress, setProgress] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const pendingPermissionReturnRef = useRef(false);

  const applyCandidate = (raw: Partial<RemoteAppVersion> | null | undefined) => {
    if (!raw || !isRemoteVersionNewer(raw)) return;
    setUpdateInfo((prev) => {
      const candidate: RemoteAppVersion = {
        version: String(raw.version || '').trim() || 'Terbaru',
        versionCode: Number(raw.versionCode) || 0,
        apkUrl: String(raw.apkUrl || '').trim() || DEFAULT_APK_DOWNLOAD_URL,
        releaseNotes: raw.releaseNotes ? String(raw.releaseNotes) : '',
        mandatory: raw.mandatory !== false,
      };
      if (prev && prev.versionCode >= candidate.versionCode && prev.version === candidate.version) {
        return prev;
      }
      return candidate;
    });
  };

  // 1. Check static manifest JSON on startup + when app returns to foreground
  useEffect(() => {
    if (!nativeApp) return;

    const checkManifest = async () => {
      try {
        const res = await fetch(`${APP_VERSION_MANIFEST_URL}?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<RemoteAppVersion>;
        applyCandidate(data);
      } catch {
        // Ignore offline/network errors silently
      }
    };

    checkManifest();

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkManifest();
        if (pendingPermissionReturnRef.current) {
          pendingPermissionReturnRef.current = false;
          void handleInstallCached();
        }
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [nativeApp]);

  // 2. Real-time Firestore override (settings/app_update)
  useEffect(() => {
    if (!nativeApp) return;
    const unsub = onSnapshot(
      doc(db, 'settings', 'app_update'),
      (snap) => {
        if (snap.exists()) {
          applyCandidate(snap.data() as Partial<RemoteAppVersion>);
        }
      },
      () => {
        // Ignore permission/offline errors
      }
    );
    return () => unsub();
  }, [nativeApp]);

  // 3. Listen for native Android APK download/install progress events
  useEffect(() => {
    if (!nativeApp) return;
    let unlisten: (() => void) | undefined;

    import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<string>('apk-update-progress', (event) => {
          try {
            const data = JSON.parse(event.payload) as UpdateProgressEvent;
            setPhase(data.status || 'downloading');
            setProgress(typeof data.progress === 'number' ? data.progress : 0);
            setDownloadedBytes(typeof data.downloadedBytes === 'number' ? data.downloadedBytes : 0);
            setTotalBytes(typeof data.totalBytes === 'number' ? data.totalBytes : 0);
            setStatusMessage(data.message || '');
            if (data.status === 'permission_required') {
              pendingPermissionReturnRef.current = true;
            }
          } catch {
            // Ignore malformed event
          }
        })
      )
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, [nativeApp]);

  // Block Escape key while mandatory update modal is active
  useEffect(() => {
    if (!updateInfo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [updateInfo]);

  const handleStartUpdate = async () => {
    if (!updateInfo) return;
    setPhase('downloading');
    setProgress(0);
    setDownloadedBytes(0);
    setTotalBytes(0);
    setStatusMessage('Memulai unduhan pembaruan...');

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke<boolean>('download_and_install_apk', {
        url: updateInfo.apkUrl || DEFAULT_APK_DOWNLOAD_URL,
      });
    } catch (err: any) {
      setPhase('error');
      setStatusMessage(err?.message || 'Gagal memulai unduhan pembaruan.');
    }
  };

  const handleInstallCached = async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke<boolean>('install_downloaded_apk');
    } catch (err: any) {
      setPhase('error');
      setStatusMessage(err?.message || 'Gagal membuka pemasang aplikasi.');
    }
  };

  if (!nativeApp || !updateInfo) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-md flex items-center justify-center p-5 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Pembaruan Aplikasi Wajib"
    >
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-purple-100 overflow-hidden ios-modal-content">
        {/* Top Banner */}
        <div className="bg-gradient-to-br from-[#2E0B85] via-[#5A29D6] to-[#7C3AED] px-6 pt-6 pb-5 text-white text-center">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 mx-auto mb-3 p-2.5 flex items-center justify-center shadow-lg">
            <img
              src="/logo_tpq.png"
              alt="TPQ Nurul Karomah"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="inline-block text-[10px] font-black uppercase tracking-widest bg-amber-400/20 text-amber-200 border border-amber-300/30 px-3 py-0.5 rounded-full mb-2">
            Pembaruan Wajib
          </span>
          <h2 className="text-lg font-black leading-snug">Update Aplikasi Tersedia</h2>
          <p className="text-xs text-purple-200 mt-1 font-semibold">
            v{CURRENT_APP_VERSION} → <span className="text-white font-black">v{updateInfo.version}</span>
          </p>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed text-center">
            Versi terbaru aplikasi <strong>TPQ Nurul Karomah</strong> sudah tersedia. Harap perbarui
            aplikasi untuk terus menggunakan seluruh fitur dengan lancar.
          </p>

          {updateInfo.releaseNotes && (
            <div className="bg-purple-50/70 border border-purple-100 rounded-2xl p-3.5 text-left">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#5A29D6] mb-1">
                Yang Baru di v{updateInfo.version}
              </p>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {updateInfo.releaseNotes}
              </p>
            </div>
          )}

          {/* Progress bar inside pop-up */}
          {(phase === 'downloading' || phase === 'installing' || phase === 'permission_required') && (
            <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 flex items-center gap-1.5">
                  {phase === 'downloading' ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#5A29D6] animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  {phase === 'downloading'
                    ? 'Mengunduh Pembaruan...'
                    : phase === 'permission_required'
                      ? 'Menunggu Izin Instalasi'
                      : 'Siap Dipasang'}
                </span>
                <span className="text-[#5A29D6] font-black">{progress}%</span>
              </div>

              <div className="w-full h-2.5 bg-purple-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] rounded-full transition-all duration-200"
                  style={{ width: `${Math.max(4, progress)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                <span className="truncate pr-2">{statusMessage}</span>
                {totalBytes > 0 && (
                  <span className="shrink-0 font-mono">
                    {formatBytesToMb(downloadedBytes)} / {formatBytesToMb(totalBytes)}
                  </span>
                )}
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMessage || 'Terjadi kesalahan saat mengunduh pembaruan.'}</span>
            </div>
          )}

          {/* Action Buttons (NO close / dismiss button — mandatory until updated) */}
          {phase === 'idle' && (
            <button
              type="button"
              onClick={handleStartUpdate}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-extrabold text-sm shadow-lg shadow-purple-600/25 hover:opacity-95 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Update Sekarang
            </button>
          )}

          {phase === 'downloading' && (
            <button
              type="button"
              disabled
              className="w-full h-12 rounded-2xl bg-purple-100 text-[#5A29D6] font-extrabold text-sm flex items-center justify-center gap-2 cursor-wait"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              Mengunduh ({progress}%)...
            </button>
          )}

          {(phase === 'permission_required' || phase === 'installing') && (
            <button
              type="button"
              onClick={handleInstallCached}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 hover:opacity-95 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Pasang Sekarang
            </button>
          )}

          {phase === 'error' && (
            <button
              type="button"
              onClick={handleStartUpdate}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-extrabold text-sm shadow-lg shadow-purple-600/25 hover:opacity-95 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Coba Unduh Lagi
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
