import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface SendPushOptions {
  title: string;
  body: string;
  category?: string;
  senderName?: string;
  senderAvatar?: string;
  targetUsername?: string;
  targetUsernames?: string[];
  targetRole?: 'admin' | 'teacher' | 'parent';
  excludeUsername?: string;
}

function getDeviceUsernames(data: Record<string, any>): string[] {
  const list: string[] = [];
  if (typeof data.username === 'string' && data.username) list.push(data.username);
  if (Array.isArray(data.linkedUsernames)) {
    for (const u of data.linkedUsernames) {
      if (typeof u === 'string' && u) list.push(u);
    }
  }
  return list;
}

function getDeviceRoles(data: Record<string, any>): string[] {
  const list: string[] = [];
  if (typeof data.role === 'string' && data.role) list.push(data.role);
  if (Array.isArray(data.linkedRoles)) {
    for (const r of data.linkedRoles) {
      if (typeof r === 'string' && r) list.push(r);
    }
  }
  return list;
}

/**
 * Sends FCM HTTP v1 push notifications through the free relay endpoint
 * (Cloudflare Worker or Google Apps Script configured via VITE_FCM_RELAY_URL).
 * Supports multi-account devices (up to 3 linked accounts per device):
 *  - Personal notifications (targetUsername) reach the device even if the target is a sub-account.
 *  - Broadcast/group notifications are deduplicated per device token to prevent spam.
 * Always non-blocking — errors are logged and never break the main UI flow.
 */
export async function sendPushNotification(opts: SendPushOptions): Promise<void> {
  const relayUrl = (import.meta.env.VITE_FCM_RELAY_URL || '').trim();
  if (!relayUrl) return;

  const relaySecret = (import.meta.env.VITE_FCM_RELAY_SECRET || '').trim();

  try {
    const snap = await getDocs(collection(db, 'fcmTokens'));
    const targetSet =
      opts.targetUsernames && opts.targetUsernames.length > 0
        ? new Set(opts.targetUsernames)
        : null;

    const tokens: string[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (!data?.token) return;

      const deviceUsernames = getDeviceUsernames(data);
      const deviceRoles = getDeviceRoles(data);

      // Ignore logged-out devices
      if (deviceUsernames.length === 0) return;

      // Only exclude if the device's currently active account is the sender (so sub-accounts on another device/active profile still get 1 deduplicated notification)
      if (opts.excludeUsername && String(data.username || '') === opts.excludeUsername) return;

      if (opts.targetUsername && !deviceUsernames.includes(opts.targetUsername)) return;
      if (opts.targetRole && !deviceRoles.includes(opts.targetRole)) return;
      if (targetSet && !deviceUsernames.some((u) => targetSet.has(u))) return;

      tokens.push(String(data.token));
    });

    // Deduplicate by device token so broadcast/shared alerts never spam a multi-account device
    const uniqueTokens = [...new Set(tokens)];
    if (uniqueTokens.length === 0) return;

    const isAppsScript = relayUrl.includes('script.google.com');
    const headers: Record<string, string> = isAppsScript
      ? { 'Content-Type': 'text/plain;charset=utf-8' }
      : {
          'Content-Type': 'application/json',
          ...(relaySecret ? { 'X-TPQ-Secret': relaySecret } : {}),
        };

    await fetch(relayUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        secret: relaySecret || undefined,
        tokens: uniqueTokens,
        title: opts.title,
        body: opts.body,
        data: {
          category: opts.category || 'Info',
          ...(opts.senderName ? { senderName: opts.senderName } : {}),
          ...(opts.senderAvatar ? { senderAvatar: opts.senderAvatar } : {}),
        },
      }),
    });
  } catch (err) {
    console.warn('[FCM Relay] Failed to send push notification:', err);
  }
}
