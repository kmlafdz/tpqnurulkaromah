import { isNativeApp } from './platform';

/**
 * Triggers Android runtime permission dialogs on-demand for Camera and/or Location
 * right before opening attendance scanners or GPS verification.
 */
export async function ensureAttendancePermissions(opts: {
  camera?: boolean;
  location?: boolean;
}): Promise<boolean> {
  if (!isNativeApp()) return true;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const alreadyGranted = await invoke<boolean>('request_attendance_permissions', {
      needCamera: Boolean(opts.camera),
      needLocation: Boolean(opts.location),
    });
    if (!alreadyGranted) {
      // Give the user a moment to respond to Android's native permission dialog
      await new Promise((r) => setTimeout(r, 900));
    }
    return alreadyGranted;
  } catch {
    return true;
  }
}
