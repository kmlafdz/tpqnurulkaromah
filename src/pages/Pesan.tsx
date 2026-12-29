import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { isNativeApp } from '@/lib/platform';
import { useAuthStore, type UserRole } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ModalPortal from '@/components/ModalPortal';
import DirectTeacherChat from '@/components/DirectTeacherChat';
import ClassGroupChat from '@/components/ClassGroupChat';
import ChatAvatar, { useChatAvatarMap } from '@/components/ChatAvatar';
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
import { compressQuestionImage } from '@/lib/examTypes';
import {
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageCircle,
  Pencil,
  Reply,
  Send,
  Trash2,
  X,
} from '@/components/VadivamIcons';

interface GroupMessageReply {
  id: string;
  senderName: string;
  text: string;
  hasImage?: boolean;
}

interface GroupMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  senderClass?: string;
  text: string;
  imageDataUrl?: string;
  taggedParentIds?: string[];
  replyTo?: GroupMessageReply;
  editedAt?: string;
  isBot?: boolean;
  createdAt: string;
}

const EDIT_WINDOW_MS = 5 * 60 * 1000; // 5 menit

function canEditMessage(msg: GroupMessage, currentId: string): boolean {
  if (msg.senderId !== currentId) return false;
  if (!msg.text) return false;
  const created = new Date(msg.createdAt).getTime();
  if (Number.isNaN(created)) return false;
  return Date.now() - created <= EDIT_WINDOW_MS;
}

interface ParentTagOption {
  id: string; // NIS
  parentName: string;
  studentName: string;
  className: string;
}

interface PageCommand {
  command: string;
  label: string;
  description: string;
  path: string;
}

const PAGE_COMMANDS: PageCommand[] = [
  { command: '/beranda', label: 'Beranda', description: 'Halaman utama wali santri', path: '/orang-tua' },
  { command: '/rapot', label: 'Rapot', description: 'Lihat nilai & cetak rapot', path: '/orang-tua/rapot' },
  { command: '/materi', label: 'Materi', description: 'Dokumen materi belajar', path: '/orang-tua/materi' },
  { command: '/pembayaran', label: 'Pembayaran', description: 'Tagihan SPP & kuitansi', path: '/orang-tua/pembayaran' },
  { command: '/kehadiran', label: 'Kehadiran', description: 'Riwayat & kalender absensi', path: '/orang-tua/kehadiran' },
  { command: '/kalender', label: 'Kalender Akademik', description: 'Agenda & libur resmi TPQ', path: '/orang-tua/kalender' },
  { command: '/statistik', label: 'Statistik', description: 'Grafik kehadiran santri', path: '/orang-tua/statistik' },
  { command: '/profil', label: 'Profil', description: 'Data diri & wali santri', path: '/orang-tua/profil' },
];

const COMMAND_MAP = new Map(PAGE_COMMANDS.map((c) => [c.command.toLowerCase(), c]));

function getRoleStyle(role?: UserRole): { label: string; badge: string; nameColor: string } {
  if (role === 'admin') {
    return {
      label: 'Admin',
      badge: 'bg-rose-100 text-rose-700',
      nameColor: 'text-rose-700',
    };
  }
  if (role === 'teacher') {
    return {
      label: 'Guru',
      badge: 'bg-emerald-100 text-emerald-700',
      nameColor: 'text-emerald-700',
    };
  }
  return {
    label: 'Wali Santri',
    badge: 'bg-violet-100 text-[#5A29D6]',
    nameColor: 'text-[#5A29D6]',
  };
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

export default function PesanPage() {
  const { userData } = useAuthStore();
  const { showConfirm, showAlert } = useAlertConfirm();
  const avatarMap = useChatAvatarMap();
  const navigate = useNavigate();
  const currentId = userData?.username || '';
  const currentRole = userData?.role || 'parent';

  const [chatTab, setChatTab] = useState<'group' | 'direct' | 'class_group'>('group');
  const [directUnreadCount, setDirectUnreadCount] = useState(0);

  // Bot Moderation state (Grup TPQ)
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

  // Live unread count for private Teacher <-> Parent chat tab
  useEffect(() => {
    if (!currentId || (currentRole !== 'parent' && currentRole !== 'teacher')) return;
    const field = currentRole === 'parent' ? 'studentId' : 'teacherId';
    const unsub = onSnapshot(
      collection(db, 'direct_messages'),
      (snap) => {
        let count = 0;
        snap.forEach((d) => {
          const m = d.data();
          if (m[field] !== currentId) return;
          if (currentRole === 'parent' && m.senderRole !== 'parent' && !m.readByParent) {
            count++;
          } else if (currentRole === 'teacher' && m.senderRole === 'parent' && !m.readByTeacher) {
            count++;
          }
        });
        setDirectUnreadCount(count);
      },
      () => {}
    );
    return () => unsub();
  }, [currentId, currentRole]);

  const [myDisplayName, setMyDisplayName] = useState(currentId || 'Pengguna');
  const [myClassName, setMyClassName] = useState('');
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [messageInput, setMessageInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Reply, Edit, Hold-Action Menu, and Admin Clear state
  const [replyingTo, setReplyingTo] = useState<GroupMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<GroupMessage | null>(null);
  const [actionMenuMsg, setActionMenuMsg] = useState<GroupMessage | null>(null);
  const [clearingChat, setClearingChat] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasInitialScrolledRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);

  // @Mention Wali Santri & /Command state (Admin & Guru)
  const [parentOptions, setParentOptions] = useState<ParentTagOption[]>([]);
  const [taggedParents, setTaggedParents] = useState<ParentTagOption[]>([]);
  const [triggerMode, setTriggerMode] = useState<'none' | 'mention' | 'command'>('none');
  const [triggerQuery, setTriggerQuery] = useState('');

  const isStaff = currentRole === 'admin' || currentRole === 'teacher';
  const canSendImage = isStaff;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Resolve current user display name & class
  useEffect(() => {
    if (!currentId) return;
    let active = true;

    (async () => {
      try {
        if (currentRole === 'parent') {
          const snap = await getDoc(doc(db, 'students', currentId));
          if (active && snap.exists()) {
            const d = snap.data();
            const label = d.parentName
              ? String(d.parentName).trim()
              : `Wali ${d.name || currentId}`;
            setMyDisplayName(label);
            if (d.className) setMyClassName(String(d.className));
          }
        } else if (currentRole === 'teacher') {
          const snap = await getDoc(doc(db, 'teachers', currentId));
          if (active && snap.exists()) {
            const d = snap.data();
            if (d.name) setMyDisplayName(String(d.name));
            if (d.className) setMyClassName(String(d.className));
          }
        } else {
          setMyDisplayName(currentId === 'kemaldev' ? 'Admin TPQ' : currentId || 'Admin TPQ');
        }
      } catch (err) {
        console.error('Error resolving profile for group chat:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [currentId, currentRole]);

  // Load Wali Santri list for @mention autocomplete (Admin & Guru only)
  useEffect(() => {
    if (!isStaff) return;
    getDocs(collection(db, 'students'))
      .then((snap) => {
        const list: ParentTagOption[] = [];
        snap.forEach((d) => {
          const sd = d.data();
          if (sd.isActive !== false) {
            list.push({
              id: d.id,
              parentName: sd.parentName ? String(sd.parentName).trim() : `Wali ${sd.name || d.id}`,
              studentName: String(sd.name || d.id),
              className: String(sd.className || ''),
            });
          }
        });
        list.sort((a, b) => a.parentName.localeCompare(b.parentName));
        setParentOptions(list);
      })
      .catch(() => {});
  }, [isStaff]);

  // Mark group chat as read when mounted & whenever new messages arrive while viewing
  const markAsRead = (latestIso?: string) => {
    if (!currentId) return;
    const ts = latestIso || new Date().toISOString();
    localStorage.setItem(`tpq_group_last_read_${currentId}`, ts);
    setDoc(
      doc(db, 'group_read_status', currentId),
      { lastReadAt: ts },
      { merge: true }
    ).catch(() => { });
  };

  // Real-time subscription to shared group_messages
  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'group_messages'),
      (snap) => {
        const list: GroupMessage[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<GroupMessage, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        setMessages(list);
        setLoading(false);

        const latest = list[list.length - 1]?.createdAt;
        markAsRead(latest);
      },
      (err) => {
        console.error('Gagal memuat pesan grup:', err);
        setLoading(false);
      }
    );

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  // Clear Android grouped chat notification when chat opens
  useEffect(() => {
    if (!isNativeApp()) return;
    import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('clear_chat_notifications'))
      .catch(() => {});
  }, []);

  // Jump instantly to latest chat on initial open; smooth scroll only for subsequent new messages
  useLayoutEffect(() => {
    if (loading) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    if (!hasInitialScrolledRef.current) {
      container.scrollTop = container.scrollHeight;
      hasInitialScrolledRef.current = true;
      prevMsgCountRef.current = messages.length;
      return;
    }

    if (messages.length > prevMsgCountRef.current) {
      // Scroll ONLY the vertical message container — never scrollIntoView(), which horizontally
      // hijacks the 500%-wide swipe track when PesanPage is mounted off-screen!
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
    prevMsgCountRef.current = messages.length;
  }, [loading, messages.length]);

  const startBubbleHold = (msg: GroupMessage) => {
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      setActionMenuMsg(msg);
    }, 420);
  };

  const cancelBubbleHold = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handleStartReply = (msg: GroupMessage) => {
    setActionMenuMsg(null);
    setEditingMsg(null);
    setReplyingTo(msg);
    textInputRef.current?.focus();
  };

  const handleStartEdit = (msg: GroupMessage) => {
    setActionMenuMsg(null);
    if (!canEditMessage(msg, currentId)) {
      showAlert('Waktu Edit Habis', 'Pesan hanya bisa diedit maksimal 5 menit setelah dikirim.', 'warning');
      return;
    }
    setReplyingTo(null);
    setEditingMsg(msg);
    setMessageInput(msg.text);
    setTimeout(() => textInputRef.current?.focus(), 50);
  };

  const handleDeleteSingleMessage = async (msg: GroupMessage) => {
    setActionMenuMsg(null);
    const isMine = msg.senderId === currentId;
    if (!isMine && currentRole !== 'admin') return;
    const ok = await showConfirm(
      'Hapus Pesan?',
      isMine
        ? 'Pesan ini akan dihapus dari grup.'
        : `Hapus pesan dari ${msg.senderName}?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'group_messages', msg.id));
      if (editingMsg?.id === msg.id) {
        setEditingMsg(null);
        setMessageInput('');
      }
      if (replyingTo?.id === msg.id) setReplyingTo(null);
    } catch (err) {
      console.error('Gagal menghapus pesan:', err);
      showAlert('Gagal', 'Tidak dapat menghapus pesan.', 'error');
    }
  };

  const handleClearAllChat = async () => {
    if (currentRole !== 'admin' || messages.length === 0) return;
    const ok = await showConfirm(
      'Hapus Seluruh Isi Chat?',
      `Semua ${messages.length} pesan di Grup Komunikasi akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`,
      { confirmText: 'Hapus Semua', isDestructive: true }
    );
    if (!ok) return;
    setClearingChat(true);
    try {
      const snap = await getDocs(collection(db, 'group_messages'));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      setReplyingTo(null);
      setEditingMsg(null);
      setActionMenuMsg(null);
    } catch (err) {
      console.error('Gagal menghapus seluruh chat:', err);
      showAlert('Gagal', 'Terjadi kesalahan saat membersihkan chat.', 'error');
    } finally {
      setClearingChat(false);
    }
  };

  const scrollToMessage = (targetId: string) => {
    const el = document.getElementById(`chat-msg-${targetId}`);
    const container = scrollContainerRef.current;
    if (el && container) {
      const targetTop = Math.max(0, el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2);
      container.scrollTo({ top: targetTop, behavior: 'smooth' });
      el.classList.add('ring-2', 'ring-amber-400', 'rounded-2xl');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-amber-400', 'rounded-2xl');
      }, 1400);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canSendImage) return;
    try {
      // Compress to max width 640px & JPEG quality 0.72 to save storage
      const compressed = await compressQuestionImage(file, 640, 0.72);
      setPendingImage(compressed);
    } catch (err: any) {
      alert(err?.message || 'Gagal memproses gambar.');
    }
  };

  const handleInputChange = (val: string) => {
    setMessageInput(val);
    if (!isStaff) return;

    const mentionMatch = val.match(/(?:^|\s)@([^\s@/]*)$/);
    if (mentionMatch) {
      setTriggerMode('mention');
      setTriggerQuery(mentionMatch[1].toLowerCase());
      return;
    }

    const cmdMatch = val.match(/(?:^|\s)\/([a-zA-Z]*)$/);
    if (cmdMatch) {
      setTriggerMode('command');
      setTriggerQuery(cmdMatch[1].toLowerCase());
      return;
    }

    setTriggerMode('none');
    setTriggerQuery('');
  };

  const insertMention = (parent: ParentTagOption) => {
    const mentionText = `@${parent.parentName}`;
    const replaced = messageInput.replace(/(?:^|\s)@([^\s@/]*)$/, (m) => {
      const prefix = m.startsWith(' ') ? ' ' : '';
      return `${prefix}${mentionText} `;
    });
    const nextVal = replaced === messageInput
      ? `${messageInput}${messageInput && !messageInput.endsWith(' ') ? ' ' : ''}${mentionText} `
      : replaced;
    setMessageInput(nextVal);
    setTaggedParents((prev) => (prev.some((p) => p.id === parent.id) ? prev : [...prev, parent]));
    setTriggerMode('none');
    setTriggerQuery('');
    textInputRef.current?.focus();
  };

  const insertCommand = (cmd: PageCommand) => {
    const replaced = messageInput.replace(/(?:^|\s)\/([a-zA-Z]*)$/, (m) => {
      const prefix = m.startsWith(' ') ? ' ' : '';
      return `${prefix}${cmd.command} `;
    });
    const nextVal = replaced === messageInput
      ? `${messageInput}${messageInput && !messageInput.endsWith(' ') ? ' ' : ''}${cmd.command} `
      : replaced;
    setMessageInput(nextVal);
    setTriggerMode('none');
    setTriggerQuery('');
    textInputRef.current?.focus();
  };

  const filteredMentionOptions = useMemo(() => {
    if (!triggerQuery) return parentOptions.slice(0, 12);
    return parentOptions
      .filter(
        (p) =>
          p.parentName.toLowerCase().includes(triggerQuery) ||
          p.studentName.toLowerCase().includes(triggerQuery) ||
          p.className.toLowerCase().includes(triggerQuery)
      )
      .slice(0, 12);
  }, [parentOptions, triggerQuery]);

  const filteredCommands = useMemo(() => {
    if (!triggerQuery) return PAGE_COMMANDS;
    return PAGE_COMMANDS.filter(
      (c) =>
        c.command.toLowerCase().includes(triggerQuery) ||
        c.label.toLowerCase().includes(triggerQuery)
    );
  }, [triggerQuery]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageInput.trim() && !pendingImage) || sending || !currentId) return;

    const text = messageInput.trim();
    const imgToSend = pendingImage;

    // Bot Moderation check (applies to Wali & Santri; Admin & Guru exempt)
    if (modConfig.enabled && isRoleModerated(currentRole)) {
      const liveMute = getMuteStatus(myModRecord);
      if (liveMute.isMuted) {
        showAlert(
          'Akun Dibisukan Sementara',
          `Anda sedang di-mute oleh ${BOT_SENDER_NAME} hingga ${liveMute.untilTimeLabel} (sisa ${liveMute.remainingLabel}).`,
          'warning'
        );
        return;
      }

      if (text && detectProfanity(text, modConfig.customWords)) {
        setSending(true);
        try {
          if (editingMsg) {
            await deleteDoc(doc(db, 'group_messages', editingMsg.id)).catch(() => {});
          }
          const res = await recordChatViolation({
            username: currentId,
            displayName: myDisplayName || currentId,
            role: currentRole,
            roomLabel: 'Grup TPQ',
          });
          const botMsgId = `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await setDoc(doc(db, 'group_messages', botMsgId), {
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
          console.error('[BotModeration] error:', err);
        } finally {
          setSending(false);
        }
        return;
      }
    }

    // Handle Edit Mode (max 5 minutes)
    if (editingMsg) {
      if (!canEditMessage(editingMsg, currentId)) {
        showAlert('Waktu Edit Habis', 'Batas waktu edit pesan adalah maksimal 5 menit.', 'warning');
        setEditingMsg(null);
        setMessageInput('');
        return;
      }
      if (!text) return;
      setSending(true);
      try {
        await updateDoc(doc(db, 'group_messages', editingMsg.id), {
          text,
          editedAt: new Date().toISOString(),
        });
        setEditingMsg(null);
        setMessageInput('');
      } catch (err) {
        console.error('Gagal mengedit pesan:', err);
        showAlert('Gagal', 'Tidak dapat menyimpan perubahan pesan.', 'error');
      } finally {
        setSending(false);
      }
      return;
    }

    const finalTaggedIds = taggedParents
      .filter((p) => text.includes(`@${p.parentName}`))
      .map((p) => p.id);

    const replyPayload: GroupMessageReply | undefined = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          text: replyingTo.text || (replyingTo.imageDataUrl ? 'Foto' : ''),
          ...(replyingTo.imageDataUrl ? { hasImage: true } : {}),
        }
      : undefined;

    setMessageInput('');
    setPendingImage(null);
    setTaggedParents([]);
    setReplyingTo(null);
    setTriggerMode('none');
    setSending(true);
    try {
      const id = `gmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const now = new Date().toISOString();
      const payload: Omit<GroupMessage, 'id'> = {
        senderId: currentId,
        senderName: myDisplayName,
        senderRole: currentRole,
        ...(myClassName ? { senderClass: myClassName } : {}),
        text,
        ...(imgToSend ? { imageDataUrl: imgToSend } : {}),
        ...(finalTaggedIds.length > 0 ? { taggedParentIds: finalTaggedIds } : {}),
        ...(replyPayload ? { replyTo: replyPayload } : {}),
        createdAt: now,
      };
      await setDoc(doc(db, 'group_messages', id), payload);
      markAsRead(now);
      void sendPushNotification({
        title: `Pesan Baru dari ${myDisplayName}`,
        body: text || (imgToSend ? 'Mengirim gambar' : 'Pesan baru'),
        category: 'Pesan',
        senderName: myDisplayName,
        senderAvatar: avatarMap[currentId] || '',
        excludeUsername: currentId,
      });
    } catch (err) {
      console.error('Gagal mengirim pesan grup:', err);
      setMessageInput(text);
      if (imgToSend) setPendingImage(imgToSend);
    } finally {
      setSending(false);
    }
  };

  const renderMessageText = (text: string, isMine: boolean) => {
    const tokenRegex = /(\/[a-zA-Z]+|@[^\s@/,!?;:]+(?:\s[A-Z][a-zA-Z]+)*)/g;
    const parts = text.split(tokenRegex);

    return parts.map((part, i) => {
      if (!part) return null;
      const cmd = COMMAND_MAP.get(part.toLowerCase());
      if (cmd) {
        return (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (currentRole === 'parent') {
                navigate(cmd.path);
              }
            }}
            title={
              currentRole === 'parent'
                ? `Buka halaman ${cmd.label}`
                : `Tautan arahkan wali ke ${cmd.label}`
            }
            className={`inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-lg font-bold text-[11px] transition-all align-baseline ${
              isMine
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-violet-100 text-[#5A29D6] hover:bg-violet-200'
            } ${currentRole === 'parent' ? 'cursor-pointer underline decoration-dotted' : 'cursor-default'}`}
          >
            <span>Buka {cmd.label}</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        );
      }

      if (part.startsWith('@') && part.length > 1) {
        return (
          <span
            key={i}
            className={`font-extrabold px-1 rounded ${
              isMine ? 'bg-amber-400/25 text-amber-200' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {part}
          </span>
        );
      }

      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  // Full-screen container without any card wrapper (pixel-perfect on mobile & desktop for all roles)
  const containerClass =
    currentRole === 'parent'
      ? 'h-full w-full flex flex-col bg-[#F1F0F7] overflow-hidden'
      : 'h-full w-full md:-m-8 md:h-dvh md:w-[calc(100%+4rem)] flex flex-col bg-[#F1F0F7] overflow-hidden';

  return (
    <div className={containerClass}>
      {/* Full-width Top Header */}
      <header
        className="bg-gradient-to-r from-[#2E0B85] via-[#4A1BA8] to-[#5A29D6] text-white px-3 sm:px-4 md:px-6 pt-notch md:pt-3 pb-2.5 shrink-0 shadow-sm z-10 space-y-2.5"
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden p-1.5">
            <img src="/logo_tpq.png" alt="Logo TPQ" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-extrabold text-sm md:text-base leading-tight truncate">
              {chatTab === 'class_group'
                ? 'Grup Belajar Kelas (Guru & Santri)'
                : chatTab === 'direct'
                  ? currentRole === 'parent'
                    ? 'Chat Guru Kelas'
                    : 'Chat Wali Santri'
                  : 'Grup Komunikasi TPQ Nurul Karomah'}
            </h1>
            <p className="text-[11px] text-purple-200 truncate">
              {chatTab === 'class_group'
                ? 'Diskusi khusus guru & santri di kelas Anda'
                : chatTab === 'direct'
                  ? 'Percakapan pribadi Wali Santri & Guru Kelas'
                  : 'Forum Bersama • Tahan pesan untuk opsi'}
            </p>
          </div>
          {chatTab === 'group' && currentRole === 'admin' && messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllChat}
              disabled={clearingChat}
              className="px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-300/30 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              title="Hapus seluruh isi chat grup"
            >
              {clearingChat ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Bersihkan</span>
            </button>
          )}
        </div>

        {/* Tab Switcher: Parent (2 tabs) & Teacher (3 tabs incl. Grup Kelas) */}
        {(currentRole === 'parent' || currentRole === 'teacher') && (
          <div className={`grid ${currentRole === 'teacher' ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 bg-black/20 p-1 rounded-2xl`}>
            <button
              type="button"
              onClick={() => setChatTab('group')}
              className={`py-1.5 px-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                chatTab === 'group'
                  ? 'bg-white text-[#2E0B85] shadow-xs'
                  : 'text-purple-100 hover:bg-white/10'
              }`}
            >
              Grup TPQ
            </button>
            <button
              type="button"
              onClick={() => setChatTab('direct')}
              className={`py-1.5 px-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                chatTab === 'direct'
                  ? 'bg-white text-[#2E0B85] shadow-xs'
                  : 'text-purple-100 hover:bg-white/10'
              }`}
            >
              <span>{currentRole === 'parent' ? 'Chat Guru' : 'Chat Wali'}</span>
              {directUnreadCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                  {directUnreadCount > 99 ? '99+' : directUnreadCount}
                </span>
              )}
            </button>
            {currentRole === 'teacher' && (
              <button
                type="button"
                onClick={() => setChatTab('class_group')}
                className={`py-1.5 px-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  chatTab === 'class_group'
                    ? 'bg-white text-[#2E0B85] shadow-xs'
                    : 'text-purple-100 hover:bg-white/10'
                }`}
              >
                Grup Kelas
              </button>
            )}
          </div>
        )}
      </header>

      {chatTab === 'class_group' && currentRole === 'teacher' ? (
        <ClassGroupChat showHeader={false} myDisplayNameOverride={myDisplayName} />
      ) : chatTab === 'direct' && (currentRole === 'parent' || currentRole === 'teacher') ? (
        <DirectTeacherChat myDisplayName={myDisplayName} />
      ) : (
        <>

      {/* Scrollable Messages Stream with Chat Wallpaper */}
      <div className="relative flex-1 overflow-hidden flex flex-col">
        <div
          className="absolute inset-0 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: "url('/images/bg_chat.jpeg')" }}
        />
        <div className="absolute inset-0 bg-[#F1F0F7]/45 pointer-events-none" />
        <div
          ref={scrollContainerRef}
          className="relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 no-scrollbar"
        >
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2">
            <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
            <p className="text-xs font-medium">Memuat percakapan grup...</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
            <div className="w-14 h-14 rounded-full bg-purple-100 text-[#5A29D6] flex items-center justify-center">
              <MessageCircle className="w-7 h-7" />
            </div>
            <p className="font-bold text-sm text-slate-700">Belum ada pesan di grup</p>
            <p className="text-xs text-slate-500 max-w-xs">
              Kirim pesan pertama untuk menyapa seluruh Wali Santri, Guru, dan Admin TPQ.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMine = msg.senderId === currentId;
            const isBotMsg = msg.isBot || msg.senderId === BOT_SENDER_ID;
            const roleStyle = getRoleStyle(msg.senderRole);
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
                  id={`chat-msg-${msg.id}`}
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
                        : msg.taggedParentIds?.includes(currentId)
                          ? 'bg-amber-50 text-slate-800 border-2 border-amber-300 rounded-bl-xs'
                          : 'bg-white text-slate-800 border border-slate-200/70 rounded-bl-xs'
                    }`}
                  >
                    {showSenderHeader && (
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className={`text-[11px] font-extrabold ${roleStyle.nameColor}`}>
                          {msg.senderName}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${roleStyle.badge}`}
                        >
                          {roleStyle.label}
                        </span>
                        {msg.senderClass && (
                          <span className="text-[9px] font-semibold text-slate-400">
                            • {msg.senderClass}
                          </span>
                        )}
                        {!isMine && msg.taggedParentIds?.includes(currentId) && (
                          <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-200 text-amber-900">
                            Menandai Anda
                          </span>
                        )}
                      </div>
                    )}

                    {/* Quoted Reply Block */}
                    {msg.replyTo && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(msg.replyTo!.id)}
                        className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl border-l-4 text-[11px] block cursor-pointer ${
                          isMine
                            ? 'bg-white/15 border-purple-200 text-purple-100'
                            : 'bg-slate-100 border-[#5A29D6] text-slate-600'
                        }`}
                      >
                        <p className={`font-extrabold text-[10px] truncate ${isMine ? 'text-white' : 'text-[#5A29D6]'}`}>
                          {msg.replyTo.senderName}
                        </p>
                        <p className="truncate opacity-90">
                          {msg.replyTo.hasImage && !msg.replyTo.text ? '📷 Foto' : msg.replyTo.text}
                        </p>
                      </button>
                    )}

                    {msg.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxImage(msg.imageDataUrl || null)}
                        className="block mb-1.5 rounded-xl overflow-hidden cursor-pointer focus:outline-none"
                      >
                        <img
                          src={msg.imageDataUrl}
                          alt="Lampiran gambar"
                          className="max-h-60 w-auto rounded-xl object-cover"
                        />
                      </button>
                    )}

                    {msg.text && (
                      <div className="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed break-words select-text">
                        {renderMessageText(msg.text, isMine)}
                      </div>
                    )}

                    <p
                      className={`text-[9px] mt-1 text-right flex items-center justify-end gap-1 ${isMine ? 'text-purple-200' : 'text-slate-400'
                        }`}
                    >
                      {msg.editedAt && <span className="italic">(diedit)</span>}
                      <span>
                        {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </p>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Autocomplete Popup for @Tag Wali Santri & /Command (Admin & Guru) */}
      {isStaff && triggerMode !== 'none' && (
        <div className="bg-white border-t border-slate-200 shadow-lg max-h-56 overflow-y-auto shrink-0">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-600 uppercase">
              {triggerMode === 'mention'
                ? 'Tag Akun Wali Santri (@)'
                : 'Arahkan ke Halaman (/halaman)'}
            </span>
            <button
              type="button"
              onClick={() => setTriggerMode('none')}
              className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {triggerMode === 'mention' ? (
            filteredMentionOptions.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">
                Wali santri tidak ditemukan.
              </p>
            ) : (
              <div className="divide-y divide-slate-50">
                {filteredMentionOptions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => insertMention(p)}
                    className="w-full px-4 py-2.5 text-left hover:bg-violet-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        @{p.parentName}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        Wali dari {p.studentName}
                      </p>
                    </div>
                    {p.className && (
                      <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded shrink-0">
                        {p.className}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="divide-y divide-slate-50">
              {filteredCommands.map((cmd) => (
                <button
                  key={cmd.command}
                  type="button"
                  onClick={() => insertCommand(cmd)}
                  className="w-full px-4 py-2.5 text-left hover:bg-violet-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <span className="text-xs font-extrabold text-[#5A29D6]">{cmd.command}</span>
                    <span className="text-[11px] text-slate-500 ml-2">{cmd.description}</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">{cmd.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reply / Edit Banner above Input */}
      {(replyingTo || editingMsg) && (
        <div className="bg-white border-t border-slate-200 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1 border-l-4 border-[#5A29D6] pl-2.5">
            <p className="text-[11px] font-extrabold text-[#5A29D6] flex items-center gap-1">
              {editingMsg ? (
                <>
                  <Pencil className="w-3 h-3" /> Edit Pesan (maks. 5 menit)
                </>
              ) : (
                <>
                  <Reply className="w-3 h-3" /> Membalas {replyingTo?.senderName}
                </>
              )}
            </p>
            <p className="text-xs text-slate-600 truncate">
              {editingMsg
                ? editingMsg.text
                : replyingTo?.text || (replyingTo?.imageDataUrl ? '📷 Foto' : '')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyingTo(null);
              if (editingMsg) {
                setEditingMsg(null);
                setMessageInput('');
              }
            }}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Batal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Image Preview (Admin & Guru) */}
      {pendingImage && (
        <div className="bg-white border-t border-slate-200 px-4 py-2.5 flex items-center gap-3 shrink-0">
          <div className="relative inline-block">
            <img
              src={pendingImage}
              alt="Pratinjau gambar"
              className="h-16 w-16 rounded-xl object-cover border border-slate-200"
            />
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            Gambar terkompresi siap dikirim
          </span>
        </div>
      )}

      {/* Full-width Bottom Input Bar (or Mute Banner when muted by Bot) */}
      {muteStatus.isMuted ? (
        <div className="bg-purple-50 border-t border-purple-200 px-4 py-3 flex items-center justify-center gap-2.5 shrink-0">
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
        onSubmit={handleSendMessage}
        className="bg-white border-t border-slate-200 px-3 sm:px-5 py-3 flex items-center gap-1.5 sm:gap-2 shrink-0"
      >
        {canSendImage && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Kirim Gambar (otomatis dikompres)"
              className="h-10 w-10 rounded-full bg-slate-100 hover:bg-violet-100 text-slate-600 hover:text-[#5A29D6] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ImagePlus className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </>
        )}
        <input
          ref={textInputRef}
          type="text"
          value={messageInput}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={
            pendingImage
              ? 'Tambahkan keterangan gambar...'
              : isStaff
                ? 'Tulis pesan, @tag wali, atau /halaman...'
                : 'Tulis pesan untuk grup TPQ...'
          }
          className="flex-1 min-w-0 h-11 rounded-full bg-slate-100 border border-slate-200 px-4 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#5A29D6] focus:bg-white transition-all"
        />
        <button
          type="submit"
          disabled={(!messageInput.trim() && !pendingImage) || sending}
          className="h-11 px-4 sm:px-5 rounded-full bg-[#5A29D6] hover:bg-[#491BB8] disabled:opacity-45 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Kirim</span>
        </button>
      </form>
      )}

      {/* Bubble Hold / Long-Press Action Popup */}
      <ModalPortal>
      {actionMenuMsg && (() => {
        const isMine = actionMenuMsg.senderId === currentId;
        const allowEdit = canEditMessage(actionMenuMsg, currentId);
        const allowDelete = isMine || currentRole === 'admin';
        return (
          <div
            className="fixed inset-0 z-[999] bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setActionMenuMsg(null)}
          >
            <div
              className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-100">
                <p className="text-[11px] font-extrabold text-[#5A29D6] truncate">
                  {actionMenuMsg.senderName}
                </p>
                <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                  {actionMenuMsg.text || (actionMenuMsg.imageDataUrl ? '📷 Lampiran Foto' : '')}
                </p>
              </div>

              <div className="p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => handleStartReply(actionMenuMsg)}
                  className="w-full px-3.5 py-2.5 rounded-xl hover:bg-violet-50 text-slate-800 text-xs font-bold flex items-center gap-3 cursor-pointer transition-colors"
                >
                  <Reply className="w-4 h-4 text-[#5A29D6]" />
                  Balas Pesan
                </button>

                {actionMenuMsg.text && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(actionMenuMsg.text).catch(() => {});
                      setActionMenuMsg(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Copy className="w-4 h-4 text-slate-500" />
                    Salin Teks
                  </button>
                )}

                {allowEdit && (
                  <button
                    type="button"
                    onClick={() => handleStartEdit(actionMenuMsg)}
                    className="w-full px-3.5 py-2.5 rounded-xl hover:bg-blue-50 text-blue-700 text-xs font-bold flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Pencil className="w-4 h-4 text-blue-600" />
                    Edit Pesan (maks. 5 menit)
                  </button>
                )}

                {allowDelete && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSingleMessage(actionMenuMsg)}
                    className="w-full px-3.5 py-2.5 rounded-xl hover:bg-rose-50 text-rose-600 text-xs font-bold flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    {isMine ? 'Hapus Pesan' : 'Hapus Pesan User (Admin)'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActionMenuMsg(null)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-600 text-xs font-bold text-center cursor-pointer transition-colors mt-1"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lightbox Image Viewer */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[999] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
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
            alt="Gambar ukuran penuh"
            className="max-w-full max-h-[88vh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      </ModalPortal>
        </>
      )}
    </div>
  );
}
