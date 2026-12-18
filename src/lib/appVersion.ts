export const CURRENT_APP_VERSION = '1.0.3';
export const CURRENT_VERSION_CODE = 10003;

export const APP_VERSION_MANIFEST_URL = 'https://tpqnurulkaromahvsj.web.app/app-version.json';
export const DEFAULT_APK_DOWNLOAD_URL =
  'https://tpq-fcm-relay.kemzkun.workers.dev/download/TPQ.Nurul.Karomah.apk';

export interface RemoteAppVersion {
  version: string;
  versionCode: number;
  apkUrl: string;
  releaseNotes?: string;
  mandatory?: boolean;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function isRemoteVersionNewer(remote: Partial<RemoteAppVersion> | null | undefined): boolean {
  if (!remote) return false;
  if (typeof remote.versionCode === 'number' && remote.versionCode > CURRENT_VERSION_CODE) {
    return true;
  }
  if (typeof remote.version === 'string' && remote.version.trim()) {
    return compareSemver(remote.version.trim(), CURRENT_APP_VERSION) > 0;
  }
  return false;
}
