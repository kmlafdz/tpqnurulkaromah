import { useEffect } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore, type UserData } from '@/store/authStore';
import { isNativeApp } from '@/lib/platform';
import { sendPushNotification } from '@/lib/pushSender';

const NOTIFIED_STORE_KEY = 'tpq_notified_keys_v2';

function loadNotifiedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_STORE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveNotifiedSet(set: Set<string>) {
  try {
    const arr = Array.from(set).slice(-200);
    localStorage.setItem(NOTIFIED_STORE_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

function markAndCheckShouldNotify(key: string, docIsoTime: string | undefined, sessionStartMs: number): boolean {
  const set = loadNotifiedSet();
  if (set.has(key)) return false;

  // Anti-spam: ignore old/cached documents when reconnecting from offline
  if (docIsoTime) {
    const parsed = new Date(docIsoTime).getTime();
    if (!Number.isNaN(parsed) && parsed < sessionStartMs - 15_000) {
      set.add(key);
      saveNotifiedSet(set);
      return false;
    }
  }

  set.add(key);
  saveNotifiedSet(set);
  return true;
}

function formatYmdOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function persistFcmToken(
  token: string,
  userData: UserData | null,
  linkedAccounts: UserData[]
) {
  if (!token || !token.trim()) return;
  const effectiveAccounts =
    linkedAccounts.length > 0 ? linkedAccounts : userData ? [userData] : [];
  const linkedUsernames = [...new Set(effectiveAccounts.map((a) => a.username).filter(Boolean))];
  const linkedRoles = [...new Set(effectiveAccounts.map((a) => a.role).filter(Boolean))];

  try {
    await setDoc(
      doc(db, 'fcmTokens', token),
      {
        token,
        uid: userData?.uid ?? null,
        username: userData?.username ?? null,
        role: userData?.role ?? null,
        linkedUsernames,
        linkedRoles,
        platform: 'android',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.error('[FCM] Failed to save token to Firestore:', err);
  }
}

async function triggerAndroidNotification(title: string, body: string) {
  if (!isNativeApp()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('show_local_notification', { title, body });
  } catch (err) {
    console.error('[FCM] Failed to trigger local notification:', err);
  }
}

async function triggerAndroidChatNotification(sender: string, body: string) {
  if (!isNativeApp()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('show_chat_notification', { sender, body });
  } catch (err) {
    console.error('[FCM] Failed to trigger chat notification:', err);
  }
}

async function sendInlineReplyToGroup(
  replyText: string,
  userData: { username: string; role: 'admin' | 'teacher' | 'parent' | 'student' }
) {
  const clean = replyText.trim();
  if (!clean) return;

  let displayName = userData.username;
  let senderClass = '';

  try {
    if (userData.role === 'admin') {
      displayName = 'Admin TPQ';
    } else if (userData.role === 'teacher') {
      const snap = await getDoc(doc(db, 'teachers', userData.username));
      if (snap.exists()) {
        displayName = snap.data()?.name || displayName;
        senderClass = snap.data()?.className || '';
      }
    } else {
      const snap = await getDoc(doc(db, 'students', userData.username));
      if (snap.exists()) {
        const d = snap.data();
        displayName = d?.parentName || d?.fatherName || d?.motherName || `Wali ${d?.name || userData.username}`;
        senderClass = d?.className || '';
      }
    }
  } catch {
    // fallback to username
  }

  const id = `gmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  await setDoc(doc(db, 'group_messages', id), {
    senderId: userData.username,
    senderName: displayName,
    senderRole: userData.role,
    ...(senderClass ? { senderClass } : {}),
    text: clean,
    createdAt: now,
  });

  localStorage.setItem(`tpq_group_last_read_${userData.username}`, now);
  void sendPushNotification({
    title: `Pesan Baru dari ${displayName}`,
    body: clean,
    category: 'Pesan',
    senderName: displayName,
    excludeUsername: userData.username,
  });
}

export function useFcmSync() {
  const userData = useAuthStore((s) => s.userData);
  const linkedAccounts = useAuthStore((s) => s.linkedAccounts);

  const linkedSignature = linkedAccounts
    .map((a) => `${a.username}:${a.role}:${a.displayName || ''}`)
    .join('|');

  // 1. Sync FCM device token (with all linked sub-accounts), native reply user context, inline replies & notification route open
  useEffect(() => {
    if (!isNativeApp()) return;

    let unlistenToken: (() => void) | undefined;
    let unlistenReply: (() => void) | undefined;
    let unlistenRoute: (() => void) | undefined;
    let cancelled = false;

    const dispatchOpenRoute = (route: string) => {
      if (!route || !userData?.role) return;
      const prefix =
        userData.role === 'admin'
          ? '/admin'
          : userData.role === 'teacher'
            ? '/guru'
            : userData.role === 'student'
              ? '/santri'
              : '/orang-tua';
      if (route === 'pesan') {
        const dest = userData.role === 'student' ? '/santri/chat' : `${prefix}/pesan`;
        window.dispatchEvent(new CustomEvent('tpq-navigate', { detail: dest }));
      }
    };

    (async () => {
      try {
        const [{ invoke }, { listen }] = await Promise.all([
          import('@tauri-apps/api/core'),
          import('@tauri-apps/api/event'),
        ]);

        // Save active sender identity into Android SharedPreferences so native inline reply works even when app is killed
        if (userData?.username && userData?.role) {
          let senderName = userData.username;
          let senderClass = '';
          try {
            if (userData.role === 'admin') {
              senderName = 'Admin TPQ';
            } else if (userData.role === 'teacher') {
              const snap = await getDoc(doc(db, 'teachers', userData.username));
              if (snap.exists()) {
                senderName = snap.data()?.name || senderName;
                senderClass = snap.data()?.className || '';
              }
            } else {
              const snap = await getDoc(doc(db, 'students', userData.username));
              if (snap.exists()) {
                const d = snap.data();
                senderName =
                  d?.parentName ||
                  d?.fatherName ||
                  d?.motherName ||
                  `Wali ${d?.name || userData.username}`;
                senderClass = d?.className || '';
              }
            }
          } catch {
            // fallback
          }

          if (!cancelled) {
            await invoke('set_chat_user_context', {
              senderId: userData.username,
              senderName,
              senderRole: userData.role,
              senderClass,
              relayUrl: (import.meta.env.VITE_FCM_RELAY_URL || '').trim(),
              relaySecret: (import.meta.env.VITE_FCM_RELAY_SECRET || '').trim(),
            });
          }
        }

        const currentToken = await invoke<string | null>('get_fcm_token');
        if (!cancelled && currentToken) {
          await persistFcmToken(currentToken, userData, linkedAccounts);
        }

        const offToken = await listen<string>('fcm-token-received', (event) => {
          if (!cancelled && event.payload) {
            void persistFcmToken(event.payload, userData, linkedAccounts);
          }
        });

        // Process any queued inline replies submitted while offline
        if (userData?.username && userData?.role) {
          const pending = await invoke<string[]>('take_pending_chat_replies');
          for (const replyText of pending || []) {
            if (!cancelled && replyText) {
              await sendInlineReplyToGroup(replyText, userData);
            }
          }
        }

        const offReply = await listen<string>('fcm-chat-reply', (event) => {
          if (!cancelled && event.payload && userData?.username && userData?.role) {
            void sendInlineReplyToGroup(event.payload, userData);
          }
        });

        // Handle notification tap navigation cleanly
        const pendingRoute = await invoke<string | null>('take_pending_open_route');
        if (!cancelled && pendingRoute) {
          dispatchOpenRoute(pendingRoute);
        }

        const offRoute = await listen<string>('fcm-open-route', (event) => {
          if (!cancelled && event.payload) {
            dispatchOpenRoute(event.payload);
          }
        });

        if (cancelled) {
          offToken();
          offReply();
          offRoute();
        } else {
          unlistenToken = offToken;
          unlistenReply = offReply;
          unlistenRoute = offRoute;
        }
      } catch (err) {
        console.error('[FCM] Bridge sync error:', err);
      }
    })();

    return () => {
      cancelled = true;
      if (unlistenToken) unlistenToken();
      if (unlistenReply) unlistenReply();
      if (unlistenRoute) unlistenRoute();
    };
  }, [userData?.uid, userData?.username, userData?.role, linkedSignature]);

  // 2. Anti-spam Live Firestore Listeners:
  //    - Broadcast/shared events (chat, pengumuman, materi) fire ONCE per device
  //    - Personal events (absensi, pembayaran, catatan guru, rapot) fire for ALL linked parent sub-accounts
  useEffect(() => {
    if (!isNativeApp() || !userData?.username) return;

    const effectiveAccounts =
      linkedAccounts.length > 0 ? linkedAccounts : [userData];
    const activeUsername = userData.username;
    const parentAccounts = effectiveAccounts.filter((a) => a.role === 'parent');
    const parentUsernames = [...new Set(parentAccounts.map((a) => a.username))];
    const hasMultipleParents = parentUsernames.length > 1;
    const labelByUsername = new Map(
      effectiveAccounts.map((a) => [a.username, a.displayName || a.username])
    );

    const prefixForStudent = (studentId?: string) => {
      if (!hasMultipleParents || !studentId) return '';
      const name = labelByUsername.get(studentId) || studentId;
      return `[${name}] `;
    };

    const sessionStartMs = Date.now();
    const unsubs: Array<() => void> = [];

    // A. Group Chat Messages (Shared — 1x per device, ignore any linked account's own messages)
    let chatInitialized = false;
    unsubs.push(
      onSnapshot(collection(db, 'group_messages'), (snap) => {
        if (snap.metadata.fromCache) return;
        if (!chatInitialized) {
          chatInitialized = true;
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const d = change.doc.data();
            if (d.senderId && String(d.senderId) !== activeUsername) {
              if (!markAndCheckShouldNotify(`chat_${change.doc.id}`, d.createdAt, sessionStartMs)) {
                return;
              }
              const sender = d.senderName || 'Grup TPQ';
              const text = d.text ? String(d.text) : d.imageDataUrl ? '📷 Mengirim foto' : 'Pesan baru';
              void triggerAndroidChatNotification(sender, text);
            }
          }
        });
      })
    );

    // B. Admin Announcements (Shared — 1x per device)
    let infoInit = false;
    unsubs.push(
      onSnapshot(collection(db, 'admin_announcements'), (snap) => {
        if (snap.metadata.fromCache) return;
        if (!infoInit) {
          infoInit = true;
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const d = change.doc.data();
            if (!markAndCheckShouldNotify(`info_${change.doc.id}`, d.createdAt, sessionStartMs)) {
              return;
            }
            const prefix = d.priority === 'penting' ? 'Pengumuman Penting' : 'Informasi TPQ';
            void triggerAndroidNotification(`${prefix}: ${d.title || 'Info Baru'}`, d.content || '');
          }
        });
      })
    );

    // C. Parent-specific live notifications (covers active account AND all linked parent sub-accounts)
    if (parentUsernames.length > 0) {
      // C1. Attendance (Personal per linked student)
      let attInit = false;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'attendance'), where('studentId', 'in', parentUsernames)),
          (snap) => {
            if (snap.metadata.fromCache) return;
            if (!attInit) {
              attInit = true;
              return;
            }
            snap.docChanges().forEach((change) => {
              if (change.type === 'added' || change.type === 'modified') {
                const d = change.doc.data();
                const key = `att_${change.doc.id}_${d.status || ''}`;
                if (!markAndCheckShouldNotify(key, undefined, sessionStartMs)) return;
                const st =
                  d.status === 'H'
                    ? 'Hadir'
                    : d.status === 'I'
                      ? 'Izin'
                      : d.status === 'S'
                        ? 'Sakit'
                        : 'Alfa';
                const pfx = prefixForStudent(d.studentId);
                void triggerAndroidNotification(
                  `${pfx}Absensi ${d.date || ''}: ${st}`,
                  `Ananda tercatat ${st}${d.time ? ` pukul ${d.time} WIB` : ''}.`
                );
              }
            });
          }
        )
      );

      // C2. Payments (Personal per linked student)
      let payInit = false;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), where('studentId', 'in', parentUsernames)),
          (snap) => {
            if (snap.metadata.fromCache) return;
            if (!payInit) {
              payInit = true;
              return;
            }
            snap.docChanges().forEach((change) => {
              if (change.type === 'added' || change.type === 'modified') {
                const d = change.doc.data();
                const ts = d.updatedAt || d.createdAt;
                const key = `pay_${change.doc.id}_${d.status || ''}_${ts || ''}`;
                if (!markAndCheckShouldNotify(key, ts, sessionStartMs)) return;
                const label =
                  d.status === 'BELUM_BAYAR'
                    ? 'Tagihan Baru'
                    : d.status === 'KONFIRMASI'
                      ? 'Pembayaran Menunggu Konfirmasi'
                      : 'Pembayaran Lunas';
                const nominal = Number(d.amount || 0).toLocaleString('id-ID');
                const pfx = prefixForStudent(d.studentId);
                void triggerAndroidNotification(
                  `${pfx}${label}: ${d.title || d.type || 'TPQ'}`,
                  `Nominal Rp ${nominal}`
                );
              }
            });
          }
        )
      );

      // C3. Materials (Shared — 1x per device even if multiple parent sub-accounts exist)
      let matInit = false;
      unsubs.push(
        onSnapshot(collection(db, 'materials'), (snap) => {
          if (snap.metadata.fromCache) return;
          if (!matInit) {
            matInit = true;
            return;
          }
          snap.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const d = change.doc.data();
              if (!markAndCheckShouldNotify(`mat_${change.doc.id}`, d.createdAt, sessionStartMs)) {
                return;
              }
              void triggerAndroidNotification(
                `Materi Baru: ${d.title || 'Materi Belajar'}`,
                `Kategori ${d.categoryName || 'Umum'} • Oleh ${d.teacherName || 'Guru'}`
              );
            }
          });
        })
      );

      // C4. Student Notes (Personal per linked student)
      let noteInit = false;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'student_notes'), where('studentId', 'in', parentUsernames)),
          (snap) => {
            if (snap.metadata.fromCache) return;
            if (!noteInit) {
              noteInit = true;
              return;
            }
            snap.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const d = change.doc.data();
                if (!markAndCheckShouldNotify(`note_${change.doc.id}`, d.createdAt, sessionStartMs)) {
                  return;
                }
                const pfx = prefixForStudent(d.studentId);
                void triggerAndroidNotification(
                  `${pfx}Catatan Guru: ${d.title || 'Catatan Baru'}`,
                  d.note || 'Ada catatan baru untuk ananda.'
                );
              }
            });
          }
        )
      );

      // C5. Raports (Personal per linked student)
      let rapotInit = false;
      unsubs.push(
        onSnapshot(
          query(collection(db, 'raports'), where('studentId', 'in', parentUsernames)),
          (snap) => {
            if (snap.metadata.fromCache) return;
            if (!rapotInit) {
              rapotInit = true;
              return;
            }
            snap.docChanges().forEach((change) => {
              if (change.type === 'added' || change.type === 'modified') {
                const d = change.doc.data();
                const ts = d.updatedAt || d.createdAt;
                if (!markAndCheckShouldNotify(`rapot_${change.doc.id}_${ts || ''}`, ts, sessionStartMs)) {
                  return;
                }
                const pfx = prefixForStudent(d.studentId);
                void triggerAndroidNotification(
                  `${pfx}Rapot ${d.periodTitle || `Semester ${d.semester || ''}`} Tersedia`,
                  `Tahun Ajaran ${d.academicYear || ''} — Ketuk untuk melihat nilai.`
                );
              }
            });
          }
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [userData?.username, userData?.role, linkedSignature]);

  // 3. Daily Scheduled Reminder Check (Tanggal 28 pembayaran per linked parent; H-3 agenda/libur & H-1 ujian 1x per device)
  useEffect(() => {
    if (!isNativeApp() || !userData?.username) return;
    const todayStr = formatYmdOffset(0);
    const todayDay = new Date().getDate();
    const h3Str = formatYmdOffset(3);
    const h1Str = formatYmdOffset(1);

    const effectiveAccounts =
      linkedAccounts.length > 0 ? linkedAccounts : [userData];
    const parentAccounts = effectiveAccounts.filter((a) => a.role === 'parent');
    const hasMultipleParents = parentAccounts.length > 1;

    const runDailyChecks = async () => {
      try {
        // 1. Pengingat pelunasan pembayaran setiap tanggal 28 (Personal untuk tiap akun wali tertaut)
        if (todayDay === 28 && parentAccounts.length > 0) {
          for (const acc of parentAccounts) {
            const payKey = `rem_pay_28_${todayStr}_${acc.username}`;
            if (!localStorage.getItem(payKey)) {
              const paySnap = await getDocs(
                query(collection(db, 'payments'), where('studentId', '==', acc.username))
              );
              const unpaid = paySnap.docs
                .map((d) => d.data())
                .filter((p) => p.status === 'BELUM_BAYAR');
              if (unpaid.length > 0) {
                const total = unpaid.reduce((s, p) => s + Number(p.amount || 0), 0);
                const pfx = hasMultipleParents ? `[${acc.displayName || acc.username}] ` : '';
                await triggerAndroidNotification(
                  `${pfx}Pengingat Pelunasan Pembayaran TPQ`,
                  `Terdapat ${unpaid.length} tagihan belum lunas (Total Rp ${total.toLocaleString('id-ID')}). Mohon segera diselesaikan.`
                );
                localStorage.setItem(payKey, '1');
              }
            }
          }
        }

        // 2. Pengingat 3 hari sebelum agenda / hari libur (1x per perangkat — anti-spam)
        const calSnap = await getDocs(collection(db, 'academic_calendar'));
        for (const d of calSnap.docs) {
          const ev = d.data();
          const startDate = String(ev.startDate || ev.date || '').slice(0, 10);
          if (startDate === h3Str) {
            const calKey = `rem_cal_h3_${d.id}_${todayStr}`;
            if (!localStorage.getItem(calKey)) {
              const isHoliday = String(ev.type || ev.category || '').toLowerCase().includes('libur');
              await triggerAndroidNotification(
                `3 Hari Lagi: ${isHoliday ? 'Hari Libur' : 'Agenda'} TPQ`,
                `${ev.title || 'Kegiatan TPQ'} pada ${startDate}.`
              );
              localStorage.setItem(calKey, '1');
            }
          }
        }

        // 3. Pengingat 1 hari sebelum ujian (1x per perangkat — anti-spam)
        const examSnap = await getDocs(collection(db, 'exam_periods'));
        for (const d of examSnap.docs) {
          const ex = d.data();
          const startDate = String(ex.startDate || '').slice(0, 10);
          if (startDate === h1Str) {
            const exKey = `rem_exam_h1_${d.id}_${todayStr}`;
            if (!localStorage.getItem(exKey)) {
              await triggerAndroidNotification(
                `Pengingat Ujian Besok: ${ex.title || 'Ujian TPQ'}`,
                `Periode ujian dimulai besok (${startDate}). Mohon persiapkan ananda dengan baik.`
              );
              localStorage.setItem(exKey, '1');
            }
          }
        }
      } catch (err) {
        console.warn('[FCM] Daily reminder check skipped:', err);
      }
    };

    void runDailyChecks();
  }, [userData?.username, userData?.role, linkedSignature]);
}
