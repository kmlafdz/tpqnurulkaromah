import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ModalPortal from '@/components/ModalPortal';
import ChatAvatar, { useChatAvatarMap } from '@/components/ChatAvatar';
import { compressQuestionImage } from '@/lib/examTypes';
import {
  BOT_AVATAR_URL,
  BOT_SENDER_ID,
  BOT_SENDER_NAME,
  detectProfanity,
  getMuteStatus,
  isRoleModerated,
  recordChatViolation,
  type ChatModerationConfig,
  type UserModerationRecord,
} from '@/lib/chatModeration';
import {
  Copy,
  ImagePlus,
  Loader2,
  MessageCircle,
  Pencil,
  Reply,
  Send,
  Trash2,
  Users,
  X,
} from '@/components/VadivamIcons';

interface ClassMessageReply {
  id: string;
  senderName: string;
  text: string;
  hasImage?: boolean;
}

export interface ClassGroupMessage {
  id: string;
  className: string;
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'student' | 'admin';
  text: string;
  imageDataUrl?: string;
  replyTo?: ClassMessageReply;
  editedAt?: string;
  isBot?: boolean;
  createdAt: string;
}

const EDIT_WINDOW_MS = 5 * 60 * 1000; // 5 menit

function canEditClassMsg(msg: ClassGroupMessage, currentId: string): boolean {
  if (msg.senderId !== currentId) return false;
  if (!msg.text) return false;
  const created = new Date(msg.createdAt).getTime();
  if (Number.isNaN(created)) return false;
  return Date.now() - created <= EDIT_WINDOW_MS;
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hari Ini';
  if (d.toDateString() === yesterday.toDateString()) return 'Kemarin';
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

interface ClassGroupChatProps {
  showHeader?: boolean;
  myDisplayNameOverride?: string;
}

export default function ClassGroupChat({
  showHeader = true,
  myDisplayNameOverride,
}: ClassGroupChatProps) {
  const { userData } = useAuthStore();
  const { showConfirm, showAlert } = useAlertConfirm();
  const avatarMap = useChatAvatarMap();
  const currentId = userData?.username || '';
  const currentRole = userData?.role || 'student';
  const studentNis = userData?.studentId || currentId;

  const [className, setClassName] = useState('');
  const [myName, setMyName] = useState(myDisplayNameOverride || userData?.displayName || currentId);
  const [teacherName, setTeacherName] = useState('');
  const [messages, setMessages] = useState<ClassGroupMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [messageInput, setMessageInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  // Reply, Edit, Hold-Action Menu (matching Pesan.tsx)
  const [replyingTo, setReplyingTo] = useState<ClassGroupMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ClassGroupMessage | null>(null);
  const [actionMenuMsg, setActionMenuMsg] = useState<ClassGroupMessage | null>(null);

  // Bot Moderation state (Grup Kelas Santri)
  const [modConfig, setModConfig] = useState<ChatModerationConfig>({ enabled: true, customWords: [] });
  const [myModRecord, setMyModRecord] = useState<UserModerationRecord | null>(null);
  const [, setMuteTick] = useState(0);

  useEffect(() => {
    const unsubCfg = onSnapshot(
      doc(db, 'settings', 'chat_moderation'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setModConfig({
            enabled: d.enabled !== false,
            customWords: Array.isArray(d.customWords) ? d.customWords : [],
          });
        }
      },
      () => {}
    );
    return () => unsubCfg();
  }, []);

  useEffect(() => {
    if (!currentId || !isRoleModerated(currentRole)) return;
    const unsubMod = onSnapshot(
      doc(db, 'chat_moderation', currentId),
      (snap) => {
        setMyModRecord(snap.exists() ? (snap.data() as UserModerationRecord) : null);
      },
      () => {}
    );
    const interval = window.setInterval(() => setMuteTick((t) => t + 1), 30000);
    return () => {
      unsubMod();
      window.clearInterval(interval);
    };
  }, [currentId, currentRole]);

  const muteStatus = isRoleModerated(currentRole)
    ? getMuteStatus(myModRecord)
    : { isMuted: false, mutedUntilMs: 0, untilTimeLabel: '', remainingLabel: '' };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasInitialScrolledRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);

  // 1. Resolve class name & display name
  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    setLoading(true);

    const resolveClass = async () => {
      try {
        if (currentRole === 'student') {
          const sSnap = await getDoc(doc(db, 'students', studentNis));
          if (sSnap.exists() && !cancelled) {
            const sd = sSnap.data();
            const cls = String(sd.className || '').trim().toUpperCase();
            setClassName(cls);
            setMyName(String(sd.name || currentId));
            if (cls) {
              const tSnap = await getDocs(collection(db, 'teachers'));
              tSnap.forEach((d) => {
                const td = d.data();
                if (String(td.className || '').trim().toUpperCase() === cls) {
                  const isFemale = String(td.gender || '').trim().toUpperCase().startsWith('P');
                  const nm = String(td.name || '').trim();
                  const titled = /^(ustadz|ustadzah|ust\.?)\s/i.test(nm)
                    ? nm
                    : `${isFemale ? 'Ustadzah' : 'Ustadz'} ${nm}`;
                  setTeacherName(titled);
                }
              });
            }
          }
        } else if (currentRole === 'teacher') {
          const tSnap = await getDoc(doc(db, 'teachers', currentId));
          if (tSnap.exists() && !cancelled) {
            const td = tSnap.data();
            const cls = String(td.className || '').trim().toUpperCase();
            setClassName(cls);
            const isFemale = String(td.gender || '').trim().toUpperCase().startsWith('P');
            const nm = String(td.name || currentId).trim();
            const titled = /^(ustadz|ustadzah|ust\.?)\s/i.test(nm)
              ? nm
              : `${isFemale ? 'Ustadzah' : 'Ustadz'} ${nm}`;
            setMyName(myDisplayNameOverride || titled);
            setTeacherName(titled);
          }
        }
      } catch (err) {
        console.error('[ClassGroupChat] resolve error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    resolveClass();
    return () => {
      cancelled = true;
    };
  }, [currentId, currentRole, studentNis, myDisplayNameOverride]);

  // 2. Real-time listener for class_group_messages
  useEffect(() => {
    if (!className) return;
    const q = query(collection(db, 'class_group_messages'), where('className', '==', className));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ClassGroupMessage[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClassGroupMessage, 'id'>),
        }));
        list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        setMessages(list);
      },
      (err) => {
        console.warn('[ClassGroupChat] listener error:', err);
      }
    );
    return () => unsub();
  }, [className]);

  // 3. Instant scroll to bottom on first render, vertical-only smooth scroll on new messages
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || loading) return;
    if (!hasInitialScrolledRef.current) {
      el.scrollTop = el.scrollHeight;
      hasInitialScrolledRef.current = true;
      prevMsgCountRef.current = messages.length;
      return;
    }
    if (messages.length > prevMsgCountRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length, loading]);

  const startBubbleHold = (msg: ClassGroupMessage) => {
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setActionMenuMsg(msg);
      holdTimerRef.current = null;
    }, 450);
  };

  const cancelBubbleHold = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const scrollToMessage = (msgId: string) => {
    const container = scrollContainerRef.current;
    const target = document.getElementById(`class-msg-${msgId}`);
    if (!container || !target) return;
    const targetTop = target.offsetTop - container.clientHeight / 2 + target.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressQuestionImage(file);
      setPendingImage(compressed);
    } catch {
      showAlert('Gagal Memuat Gambar', 'Pastikan file berupa gambar yang valid.', 'error');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if ((!trimmed && !pendingImage) || sending || !className) return;

    // Bot Moderation check (applies to Santri & Wali; Admin & Guru exempt)
    if (modConfig.enabled && isRoleModerated(currentRole)) {
      const liveMute = getMuteStatus(myModRecord);
      if (liveMute.isMuted) {
        showAlert(
          'Akun Dibisukan Sementara',
          `Kamu sedang di-mute oleh ${BOT_SENDER_NAME} hingga ${liveMute.untilTimeLabel} (sisa ${liveMute.remainingLabel}).`,
          'warning'
        );
        return;
      }

      if (trimmed && detectProfanity(trimmed, modConfig.customWords)) {
        setSending(true);
        try {
          if (editingMsg) {
            await deleteDoc(doc(db, 'class_group_messages', editingMsg.id)).catch(() => {});
          }
          const res = await recordChatViolation({
            username: currentId,
            displayName: myName || currentId,
            role: currentRole,
            roomLabel: `Grup ${className}`,
          });
          const botMsgId = `cbot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await setDoc(doc(db, 'class_group_messages', botMsgId), {
            className,
            senderId: BOT_SENDER_ID,
            senderName: BOT_SENDER_NAME,
            senderRole: 'admin',
            isBot: true,
            text: res.botMessageText,
            createdAt: new Date().toISOString(),
          });
          setMessageInput('');
          setPendingImage(null);
          setReplyingTo(null);
          setEditingMsg(null);
        } catch (err) {
          console.error('[BotModeration] class chat error:', err);
        } finally {
          setSending(false);
        }
        return;
      }
    }

    // Handle Edit mode
    if (editingMsg) {
      if (!trimmed) return;
      if (!canEditClassMsg(editingMsg, currentId)) {
        setEditingMsg(null);
        showAlert('Batas Edit Habis', 'Pesan hanya bisa diedit maksimal 5 menit setelah dikirim.', 'warning');
        return;
      }
      setSending(true);
      try {
        await updateDoc(doc(db, 'class_group_messages', editingMsg.id), {
          text: trimmed,
          editedAt: new Date().toISOString(),
        });
        setEditingMsg(null);
        setMessageInput('');
      } catch {
        showAlert('Gagal', 'Tidak dapat mengedit pesan.', 'error');
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    try {
      const id = `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const payload: Omit<ClassGroupMessage, 'id'> = {
        className,
        senderId: currentId,
        senderName: myName || currentId,
        senderRole: currentRole === 'teacher' ? 'teacher' : currentRole === 'admin' ? 'admin' : 'student',
        text: trimmed,
        ...(pendingImage ? { imageDataUrl: pendingImage } : {}),
        ...(replyingTo
          ? {
              replyTo: {
                id: replyingTo.id,
                senderName: replyingTo.senderName,
                text: replyingTo.text || (replyingTo.imageDataUrl ? '📷 Gambar' : ''),
                hasImage: Boolean(replyingTo.imageDataUrl),
              },
            }
          : {}),
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'class_group_messages', id), payload);
      setMessageInput('');
      setPendingImage(null);
      setReplyingTo(null);

      // Push notification to teacher & students in this class
      try {
        const targets: string[] = [];
        const sSnap = await getDocs(
          query(collection(db, 'students'), where('className', '==', className), where('isActive', '==', true))
        );
        sSnap.forEach((d) => {
          const uname = String(d.data()?.studentUsername || '').trim();
          if (uname && uname !== currentId) targets.push(uname);
        });
        const tSnap = await getDocs(collection(db, 'teachers'));
        tSnap.forEach((d) => {
          if (String(d.data()?.className || '').trim().toUpperCase() === className && d.id !== currentId) {
            targets.push(d.id);
          }
        });
        if (targets.length > 0) {
          void sendPushNotification({
            targetUsernames: targets,
            title: `Grup ${className} • ${myName || currentId}`,
            body: trimmed || '📷 Mengirim gambar',
            category: 'Pesan',
            senderName: myName || currentId,
            senderAvatar: avatarMap[currentId] || '',
          });
        }
      } catch {
        // Non-blocking push
      }
    } catch (err) {
      console.error('[ClassGroupChat] send error:', err);
      showAlert('Gagal Mengirim', 'Pesan gagal dikirim. Coba lagi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msg: ClassGroupMessage) => {
    const canDelete = msg.senderId === currentId || currentRole === 'teacher' || currentRole === 'admin';
    if (!canDelete) return;
    const ok = await showConfirm('Hapus Pesan?', 'Pesan ini akan dihapus dari grup kelas.', {
      confirmText: 'Hapus',
      isDestructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'class_group_messages', msg.id));
    } catch {
      showAlert('Gagal', 'Tidak dapat menghapus pesan.', 'error');
    }
  };

  const handleClearAllMessages = async () => {
    if (currentRole !== 'teacher' && currentRole !== 'admin') return;
    if (!className || messages.length === 0) return;
    const ok = await showConfirm(
      `Hapus Seluruh Chat Grup ${className}?`,
      `Semua ${messages.length} pesan di grup kelas ${className} akan dihapus permanen untuk semua guru dan santri.`,
      { confirmText: 'Hapus Semua', isDestructive: true }
    );
    if (!ok) return;
    setClearingAll(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'class_group_messages'), where('className', '==', className))
      );
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      setReplyingTo(null);
      setEditingMsg(null);
      setActionMenuMsg(null);
      showAlert('Berhasil', `Seluruh isi chat Grup ${className} telah dihapus.`, 'success');
    } catch (err) {
      console.error('[ClassGroupChat] clear all error:', err);
      showAlert('Gagal', 'Tidak dapat menghapus seluruh pesan grup kelas.', 'error');
    } finally {
      setClearingAll(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-slate-400 gap-2 bg-[#F1F0F7]">
        <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
        <p className="text-xs font-medium">Memuat percakapan kelas...</p>
      </div>
    );
  }

  if (!className) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center px-6 space-y-2 bg-[#F1F0F7]">
        <div className="w-14 h-14 rounded-full bg-purple-100 text-[#5A29D6] flex items-center justify-center">
          <Users className="w-7 h-7" />
        </div>
        <p className="font-bold text-sm text-slate-800">Kelas Belum Ditetapkan</p>
        <p className="text-xs text-slate-500 max-w-xs">
          Akun Anda belum terhubung ke kelas mana pun. Silakan hubungi Admin TPQ.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col bg-[#F1F0F7] overflow-hidden">
      {/* Top Header matching Pesan.tsx */}
      {showHeader ? (
        <header className="bg-gradient-to-r from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white px-3 sm:px-4 md:px-6 pt-notch md:pt-3 pb-3 flex items-center gap-2.5 sm:gap-3 shrink-0 shadow-sm z-10">
          <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
            <img src="/logo_tpq.png" alt="Logo TPQ" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-extrabold text-sm md:text-base leading-tight truncate">
              Grup {className} — TPQ Nurul Karomah
            </h1>
            <p className="text-[11px] text-purple-200 truncate">
              {teacherName ? `${teacherName} • Tahan pesan untuk opsi` : 'Grup Belajar Kelas • Tahan pesan untuk opsi'}
            </p>
          </div>
          {(currentRole === 'teacher' || currentRole === 'admin') && messages.length > 0 && (
            <button
              type="button"
              disabled={clearingAll}
              onClick={handleClearAllMessages}
              title="Hapus Seluruh Chat Grup Kelas"
              className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/40 text-white text-[11px] font-bold transition active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {clearingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Hapus Semua</span>
            </button>
          )}
        </header>
      ) : (
        <div className="bg-white/95 border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-2 shrink-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 truncate">
                Grup {className} (Guru &amp; Santri)
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                Diskusi belajar kelas • Tahan pesan untuk opsi
              </p>
            </div>
          </div>
          {(currentRole === 'teacher' || currentRole === 'admin') && messages.length > 0 && (
            <button
              type="button"
              disabled={clearingAll}
              onClick={handleClearAllMessages}
              title="Hapus Seluruh Chat Grup Kelas"
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-[11px] font-extrabold transition active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {clearingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>Hapus Semua</span>
            </button>
          )}
        </div>
      )}

      {/* Scrollable Messages Stream with Chat Wallpaper */}
      <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col">
        <div
          className="absolute inset-0 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: "url('/images/bg_chat.jpeg')" }}
        />
        <div className="absolute inset-0 bg-[#F1F0F7]/45 pointer-events-none" />

        <div
          ref={scrollContainerRef}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 py-4 space-y-2.5 no-scrollbar"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
              <div className="w-14 h-14 rounded-full bg-purple-100 text-[#5A29D6] flex items-center justify-center">
                <MessageCircle className="w-7 h-7" />
              </div>
              <p className="font-bold text-sm text-slate-700 bg-white/85 px-3 py-1 rounded-full">
                Belum ada pesan di Grup {className}
              </p>
              <p className="text-xs text-slate-500 max-w-xs bg-white/80 px-3 py-1.5 rounded-xl">
                Kirim pesan pertama untuk berdiskusi bersama Guru dan teman-teman {className}.
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isMine = msg.senderId === currentId;
              const isBotMsg = msg.isBot || msg.senderId === BOT_SENDER_ID;
              const isTeacherMsg = msg.senderRole === 'teacher';
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const dayLabel = formatDayLabel(msg.createdAt);
              const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
              const showDateDivider = dayLabel !== prevDayLabel;
              const showSenderHeader =
                !isMine && !isBotMsg && (!prevMsg || prevMsg.senderId !== msg.senderId || showDateDivider);

              if (isBotMsg) {
                return (
                  <React.Fragment key={msg.id}>
                    {showDateDivider && dayLabel && (
                      <div className="flex justify-center my-2">
                        <span className="text-[10px] font-bold text-slate-500 bg-white/85 px-3 py-1 rounded-full border border-slate-200/80 shadow-2xs">
                          {dayLabel}
                        </span>
                      </div>
                    )}
                    <div className="flex items-end gap-2 justify-start my-1.5">
                      <div className="w-8 h-8 rounded-full bg-white border-2 border-purple-200 shadow-xs flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={BOT_AVATAR_URL}
                          alt={BOT_SENDER_NAME}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="max-w-[82%] sm:max-w-[68%] rounded-2xl rounded-bl-xs px-3.5 py-2.5 bg-purple-50/95 border border-purple-200/90 text-slate-800 shadow-2xs space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-extrabold text-[#5A29D6]">
                            {BOT_SENDER_NAME}
                          </span>
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-purple-100 text-[#5A29D6]">
                            Asisten TPQ
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm leading-relaxed text-slate-700">
                          {msg.text}
                        </p>
                      </div>
                    </div>
                  </React.Fragment>
                );
              }

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && dayLabel && (
                    <div className="flex justify-center my-2">
                      <span className="text-[10px] font-bold text-slate-500 bg-white/85 px-3 py-1 rounded-full border border-slate-200/80 shadow-2xs">
                        {dayLabel}
                      </span>
                    </div>
                  )}

                  <div
                    id={`class-msg-${msg.id}`}
                    className={`flex items-end gap-2 transition-all ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isMine && (
                      <ChatAvatar
                        name={msg.senderName}
                        role={msg.senderRole}
                        photoUrl={avatarMap[msg.senderId]}
                      />
                    )}
                    <div
                      onPointerDown={() => startBubbleHold(msg)}
                      onPointerUp={cancelBubbleHold}
                      onPointerLeave={cancelBubbleHold}
                      onPointerMove={cancelBubbleHold}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setActionMenuMsg(msg);
                      }}
                      className={`max-w-[80%] sm:max-w-[68%] rounded-2xl px-3.5 py-2 shadow-2xs select-none ${
                        isMine
                          ? 'bg-[#5A29D6] text-white rounded-br-xs'
                          : isTeacherMsg
                            ? 'bg-emerald-50 text-slate-800 border border-emerald-200 rounded-bl-xs'
                            : 'bg-white text-slate-800 border border-slate-200/70 rounded-bl-xs'
                      }`}
                    >
                      {showSenderHeader && (
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className={`text-[11px] font-extrabold ${
                              isTeacherMsg ? 'text-emerald-700' : 'text-[#5A29D6]'
                            }`}
                          >
                            {msg.senderName}
                          </span>
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                              isTeacherMsg
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-violet-100 text-[#5A29D6]'
                            }`}
                          >
                            {isTeacherMsg ? 'Guru' : 'Santri'}
                          </span>
                        </div>
                      )}

                      {/* Quoted Reply Preview */}
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            scrollToMessage(msg.replyTo!.id);
                          }}
                          className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl border-l-3 text-[11px] cursor-pointer ${
                            isMine
                              ? 'bg-white/15 border-purple-200 text-purple-100'
                              : 'bg-slate-100 border-[#5A29D6] text-slate-600'
                          }`}
                        >
                          <p className="font-extrabold text-[10px] truncate">{msg.replyTo.senderName}</p>
                          <p className="truncate opacity-90">{msg.replyTo.text}</p>
                        </button>
                      )}

                      {msg.imageDataUrl && (
                        <img
                          src={msg.imageDataUrl}
                          alt="Lampiran"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxImage(msg.imageDataUrl!);
                          }}
                          className="rounded-xl max-h-60 object-cover mb-1.5 cursor-pointer"
                        />
                      )}

                      {msg.text && (
                        <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-1.5 mt-1">
                        {msg.editedAt && (
                          <span
                            className={`text-[9px] italic ${
                              isMine ? 'text-purple-200' : 'text-slate-400'
                            }`}
                          >
                            diedit
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-semibold ${
                            isMine ? 'text-purple-200' : 'text-slate-400'
                          }`}
                        >
                          {formatShortTime(msg.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>

      {/* Reply / Edit Active Banner */}
      {(replyingTo || editingMsg) && (
        <div className="px-3 py-2 bg-purple-50 border-t border-purple-200 flex items-center justify-between gap-2 z-10">
          <div className="min-w-0 flex-1 border-l-3 border-[#5A29D6] pl-2.5">
            <p className="text-[10px] font-extrabold text-[#5A29D6]">
              {editingMsg ? 'Mengedit Pesan' : `Membalas ${replyingTo?.senderName}`}
            </p>
            <p className="text-xs text-slate-600 truncate">
              {editingMsg ? editingMsg.text : replyingTo?.text || '📷 Gambar'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyingTo(null);
              setEditingMsg(null);
              if (editingMsg) setMessageInput('');
            }}
            className="p-1.5 rounded-full hover:bg-purple-100 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Image Preview */}
      {pendingImage && (
        <div className="px-3 py-2 bg-white border-t border-slate-200 flex items-center gap-2 z-10">
          <img src={pendingImage} alt="Preview" className="w-12 h-12 rounded-lg object-cover border" />
          <span className="text-xs text-slate-600 flex-1 font-medium">Gambar siap dikirim</span>
          <button
            type="button"
            onClick={() => setPendingImage(null)}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Message Input Bar (or Mute Lock Banner) */}
      {muteStatus.isMuted ? (
        <div className="bg-purple-50 border-t border-purple-200 px-4 py-3 flex items-center justify-center gap-2.5 shrink-0 z-10">
          <img
            src={BOT_AVATAR_URL}
            alt={BOT_SENDER_NAME}
            className="w-8 h-8 rounded-full bg-white border border-purple-200 object-cover shrink-0"
          />
          <div className="text-left">
            <p className="text-xs font-extrabold text-[#2E0B85]">
              Chat kamu sedang diistirahatkan dulu oleh {BOT_SENDER_NAME} 🌿
            </p>
            <p className="text-[11px] font-semibold text-slate-600">
              Bisa kirim pesan lagi pukul {muteStatus.untilTimeLabel} (sisa {muteStatus.remainingLabel}).
            </p>
          </div>
        </div>
      ) : (
      <form
        onSubmit={handleSend}
        className="bg-white border-t border-slate-200 px-2.5 sm:px-4 py-2 flex items-center gap-2 shrink-0 z-10"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePickImage}
          className="hidden"
        />
        {!editingMsg && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-purple-50 text-slate-600 hover:text-[#5A29D6] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Kirim Gambar"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          value={messageInput}
          onChange={(e) => setMessageInput(e.target.value)}
          placeholder={
            editingMsg ? 'Edit pesan...' : `Tulis pesan ke Grup ${className}...`
          }
          className="flex-1 h-10 px-3.5 rounded-2xl bg-slate-100 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30"
        />

        <button
          type="submit"
          disabled={sending || (!messageInput.trim() && !pendingImage)}
          className="w-10 h-10 rounded-2xl bg-[#5A29D6] hover:bg-[#491BB8] disabled:opacity-45 text-white flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95"
          title="Kirim"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
      )}

      {/* Hold-Action Menu & Lightbox inside ModalPortal */}
      <ModalPortal>
        {actionMenuMsg && (
          <div
            onClick={() => setActionMenuMsg(null)}
            className="fixed inset-0 z-[999] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-white rounded-3xl p-4 shadow-2xl border border-purple-100 space-y-2 ios-modal-content"
            >
              <div className="px-2 pb-2 border-b border-slate-100">
                <p className="text-xs font-extrabold text-slate-800 truncate">
                  {actionMenuMsg.senderName}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {actionMenuMsg.text || '📷 Gambar'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setReplyingTo(actionMenuMsg);
                  setEditingMsg(null);
                  setActionMenuMsg(null);
                  setTimeout(() => inputRef.current?.focus(), 60);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl hover:bg-purple-50 text-slate-800 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <Reply className="w-4 h-4 text-[#5A29D6]" /> Balas Pesan
              </button>

              {actionMenuMsg.text && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(actionMenuMsg.text).catch(() => {});
                    setActionMenuMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-slate-500" /> Salin Teks
                </button>
              )}

              {canEditClassMsg(actionMenuMsg, currentId) && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMsg(actionMenuMsg);
                    setReplyingTo(null);
                    setMessageInput(actionMenuMsg.text);
                    setActionMenuMsg(null);
                    setTimeout(() => inputRef.current?.focus(), 60);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl hover:bg-amber-50 text-amber-800 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-amber-600" /> Edit Pesan (maks. 5 menit)
                </button>
              )}

              {(actionMenuMsg.senderId === currentId ||
                currentRole === 'teacher' ||
                currentRole === 'admin') && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionMenuMsg;
                    setActionMenuMsg(null);
                    void handleDeleteMessage(target);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl hover:bg-rose-50 text-rose-600 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-rose-500" /> Hapus Pesan
                </button>
              )}

              <button
                type="button"
                onClick={() => setActionMenuMsg(null)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-600 text-xs font-bold text-center cursor-pointer mt-1"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[999] bg-black/85 flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={lightboxImage}
              alt="Lampiran"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[88vh] rounded-xl object-contain"
            />
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
