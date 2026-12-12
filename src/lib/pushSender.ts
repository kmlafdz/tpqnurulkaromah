import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface SendPushOptions {
  title: string;
  body: string;
  category?: string;
  senderName?: string;
  targetUsername?: string;
  targetUsernames?: string[];
  targetRole?: 'admin' | 'teacher' | 'parent';
  excludeUsername?: string;
}

/**
 * Sends FCM HTTP v1 push notifications through the free relay endpoint
 * (Cloudflare Worker or Google Apps Script configured via VITE_FCM_RELAY_URL).
 * Always non-blocking — errors are logged and never break the main UI flow.
 */
export async function sendPushNotification(opts: SendPushOptions): Promise<void> {
  const relayUrl = (import.meta.env.VITE_FCM_RELAY_URL || '').trim();
  if (!relayUrl) return;

  const relaySecret = (import.meta.env.VITE_FCM_RELAY_SECRET || '').trim();

  try {
    let q;
    if (opts.targetUsername) {
      q = query(collection(db, 'fcmTokens'), where('username', '==', opts.targetUsername));
    } else if (opts.targetRole) {
      q = query(collection(db, 'fcmTokens'), where('role', '==', opts.targetRole));
    } else {
      q = collection(db, 'fcmTokens');
    }

    const snap = await getDocs(q);
    const targetSet =
      opts.targetUsernames && opts.targetUsernames.length > 0
        ? new Set(opts.targetUsernames)
        : null;

    const tokens: string[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (!data?.token) return;
      if (opts.excludeUsername && data.username === opts.excludeUsername) return;
      if (targetSet && !targetSet.has(String(data.username || ''))) return;
      tokens.push(String(data.token));
    });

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
        },
      }),
    });
  } catch (err) {
    console.warn('[FCM Relay] Failed to send push notification:', err);
  }
}
