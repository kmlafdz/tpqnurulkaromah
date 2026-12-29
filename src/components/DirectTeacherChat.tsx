import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { sendPushNotification } from '@/lib/pushSender';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ChatAvatar, { useChatAvatarMap } from '@/components/ChatAvatar';
import { compressQuestionImage } from '@/lib/examTypes';
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Trash2,
  User,
  X,
} from '@/components/VadivamIcons';

export interface DirectMessage {
  id: string;
  threadId: string;
  teacherId: string;
  studentId: string;
  studentName: string;
  className: string;
  senderId: string;
  senderName: string;
  senderRole: 'parent' | 'teacher' | 'admin';
  text: string;
  imageDataUrl?: string;
  createdAt: string;
  readByTeacher?: boolean;
  readByParent?: boolean;
}

interface TeacherInfo {
  id: string;
  name: string;
  className: string;
  gender?: string;
  photoUrl?: string;
}

interface StudentThreadContact {
  id: string; // NIS
  name: string;
  parentName: string;
  className: string;
  photoUrl?: string;
}

function formatTeacherHonorific(name: string, gender?: string): string {
  const clean = (name || '').trim();
  if (!clean) return 'Guru Kelas';
  if (/^(ustadz|ustadzah|ust\.?)\s/i.test(clean)) return clean;
  const isFemale = String(gender || '').trim().toUpperCase().startsWith('P');
  return `${isFemale ? 'Ustadzah' : 'Ustadz'} ${clean}`;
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

interface DirectTeacherChatProps {
  myDisplayName: string;
}

export default function DirectTeacherChat({ myDisplayName }: DirectTeacherChatProps) {
  const { userData } = useAuthStore();
  const { showConfirm, showAlert } = useAlertConfirm();
  const avatarMap = useChatAvatarMap();
  const currentId = userData?.username || '';
  const currentRole = userData?.role || 'parent';

  const [loading, setLoading] = useState(true);
  const [assignedTeacher, setAssignedTeacher] = useState<TeacherInfo | null>(null);
  const [studentInfo, setStudentInfo] = useState<{ id: string; name: string; className: string } | null>(null);

  // Teacher view: list of students in teacher's class + selected thread
  const [teacherClassName, setTeacherClassName] = useState('');
  const [classContacts, setClassContacts] = useState<StudentThreadContact[]>([]);
  const [selectedContact, setSelectedContact] = useState<StudentThreadContact | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Messages
  const [allMessages, setAllMessages] = useState<DirectMessage[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // 1. Load identity & counterpart(s)
  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    setLoading(true);

    const init = async () => {
      try {
        if (currentRole === 'parent') {
          const sSnap = await getDoc(doc(db, 'students', currentId));
          if (!sSnap.exists()) {
            if (!cancelled) setLoading(false);
            return;
          }
          const sData = sSnap.data();
          const sClass = String(sData.className || '').trim().toUpperCase();
          if (!cancelled) {
            setStudentInfo({
              id: currentId,
              name: String(sData.name || currentId),
              className: sClass,
            });
          }

          if (sClass) {
            const tSnap = await getDocs(collection(db, 'teachers'));
            let matched: TeacherInfo | null = null;
            tSnap.forEach((d) => {
              const td = d.data();
              if (String(td.className || '').trim().toUpperCase() === sClass) {
                matched = {
                  id: d.id,
                  name: String(td.name || d.id),
                  className: sClass,
                  gender: td.gender,
                  photoUrl: td.photoUrl,
                };
              }
            });
            if (!cancelled) setAssignedTeacher(matched);
          }
        } else if (currentRole === 'teacher') {
          const tSnap = await getDoc(doc(db, 'teachers', currentId));
          const tClass = tSnap.exists()
            ? String(tSnap.data().className || '').trim().toUpperCase()
            : '';
          if (!cancelled) setTeacherClassName(tClass);

          if (tClass) {
            const sSnap = await getDocs(
              query(
                collection(db, 'students'),
                where('className', '==', tClass),
                where('isActive', '==', true)
              )
            );
            const list: StudentThreadContact[] = sSnap.docs
              .map((d) => {
                const sd = d.data();
                return {
                  id: d.id,
                  name: String(sd.name || d.id),
                  parentName: String(sd.parentName || `Wali ${sd.name || d.id}`),
                  className: tClass,
                  photoUrl: sd.photoUrl,
                };
              })
              .sort((a, b) => a.name.localeCompare(b.name));
            if (!cancelled) setClassContacts(list);
          }
        }
      } catch (err) {
        console.error('[DirectTeacherChat] init error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [currentId, currentRole]);

  // 2. Listen to direct_messages scoped to current user
  useEffect(() => {
    if (!currentId) return;
    let q;
    if (currentRole === 'parent') {
      q = query(collection(db, 'direct_messages'), where('studentId', '==', currentId));
    } else if (currentRole === 'teacher') {
      q = query(collection(db, 'direct_messages'), where('teacherId', '==', currentId));
    } else {
      return;
    }

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: DirectMessage[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DirectMessage, 'id'>),
        }));
        list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        setAllMessages(list);
      },
      (err) => {
        console.warn('[DirectTeacherChat] listener error:', err);
      }
    );

    return () => unsub();
  }, [currentId, currentRole]);

  const activeThreadId = useMemo(() => {
    if (currentRole === 'parent' && assignedTeacher && studentInfo) {
      return `${assignedTeacher.id}__${studentInfo.id}`;
    }
    if (currentRole === 'teacher' && selectedContact) {
      return `${currentId}__${selectedContact.id}`;
    }
    return '';
  }, [currentRole, assignedTeacher, studentInfo, selectedContact, currentId]);

  const activeMessages = useMemo(() => {
    if (!activeThreadId) return [];
    return allMessages.filter((m) => m.threadId === activeThreadId);
  }, [allMessages, activeThreadId]);

  // 3. Auto-scroll to bottom when active messages change
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [activeMessages.length, activeThreadId]);

  // 4. Mark unread incoming messages as read when viewing an active thread
  useEffect(() => {
    if (!activeThreadId || activeMessages.length === 0) return;
    const toMark = activeMessages.filter((m) => {
      if (currentRole === 'parent') {
        return m.senderRole !== 'parent' && !m.readByParent;
      }
      if (currentRole === 'teacher') {
        return m.senderRole === 'parent' && !m.readByTeacher;
      }
      return false;
    });
    if (toMark.length === 0) return;

    toMark.forEach((m) => {
      updateDoc(
        doc(db, 'direct_messages', m.id),
        currentRole === 'parent' ? { readByParent: true } : { readByTeacher: true }
      ).catch(() => {});
    });
  }, [activeThreadId, activeMessages, currentRole]);

  // Teacher view: build sorted contact threads with last message & unread counts
  const teacherThreads = useMemo(() => {
    if (currentRole !== 'teacher') return [];
    const byStudent = new Map<string, DirectMessage[]>();
    allMessages.forEach((m) => {
      const arr = byStudent.get(m.studentId) || [];
      arr.push(m);
      byStudent.set(m.studentId, arr);
    });

    const q = searchQuery.trim().toLowerCase();
    return classContacts
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.parentName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q)
        );
      })
      .map((contact) => {
        const msgs = byStudent.get(contact.id) || [];
        const lastMsg = msgs[msgs.length - 1] || null;
        const unreadCount = msgs.filter((m) => m.senderRole === 'parent' && !m.readByTeacher).length;
        return { contact, lastMsg, unreadCount };
      })
      .sort((a, b) => {
        const ta = a.lastMsg?.createdAt || '';
        const tb = b.lastMsg?.createdAt || '';
        if (ta && tb) return tb.localeCompare(ta);
        if (ta) return -1;
        if (tb) return 1;
        return a.contact.name.localeCompare(b.contact.name);
      });
  }, [currentRole, classContacts, allMessages, searchQuery]);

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
    if ((!trimmed && !pendingImage) || sending || !activeThreadId) return;

    const teacherId = currentRole === 'parent' ? assignedTeacher?.id || '' : currentId;
    const studentId = currentRole === 'parent' ? studentInfo?.id || currentId : selectedContact?.id || '';
    const studentName = currentRole === 'parent' ? studentInfo?.name || '' : selectedContact?.name || '';
    const className = currentRole === 'parent' ? studentInfo?.className || '' : teacherClassName;

    if (!teacherId || !studentId) return;

    setSending(true);
    try {
      const id = `dmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const payload: Omit<DirectMessage, 'id'> = {
        threadId: activeThreadId,
        teacherId,
        studentId,
        studentName,
        className,
        senderId: currentId,
        senderName: myDisplayName || currentId,
        senderRole: currentRole === 'teacher' ? 'teacher' : 'parent',
        text: trimmed,
        ...(pendingImage ? { imageDataUrl: pendingImage } : {}),
        createdAt: nowIso,
        readByTeacher: currentRole === 'teacher',
        readByParent: currentRole === 'parent',
      };

      await setDoc(doc(db, 'direct_messages', id), payload);
      setMessageInput('');
      setPendingImage(null);

      // Push notification to the counterpart only
      const targetUser = currentRole === 'parent' ? teacherId : studentId;
      void sendPushNotification({
        targetUsernames: [targetUser],
        title: `Chat Pribadi dari ${myDisplayName || currentId}`,
        body: trimmed || '📷 Mengirim gambar',
        category: 'Pesan',
        senderName: myDisplayName || currentId,
        senderAvatar: avatarMap[currentId] || '',
      });
    } catch (err) {
      console.error('[DirectTeacherChat] send error:', err);
      showAlert('Gagal Mengirim', 'Pesan gagal dikirim. Coba lagi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msg: DirectMessage) => {
    if (msg.senderId !== currentId) return;
    const ok = await showConfirm('Hapus Pesan?', 'Pesan ini akan dihapus untuk kedua pihak.', {
      confirmText: 'Hapus',
      isDestructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'direct_messages', msg.id));
    } catch {
      showAlert('Gagal', 'Tidak dapat menghapus pesan.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2">
        <Loader2 className="w-7 h-7 animate-spin text-[#5A29D6]" />
        <p className="text-xs font-medium">Memuat chat pribadi...</p>
      </div>
    );
  }

  // Parent without assigned teacher yet
  if (currentRole === 'parent' && !assignedTeacher) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 space-y-2 bg-[#F1F0F7]">
        <div className="w-14 h-14 rounded-full bg-purple-100 text-[#5A29D6] flex items-center justify-center">
          <User className="w-7 h-7" />
        </div>
        <p className="font-bold text-sm text-slate-800">Guru Kelas Belum Ditetapkan</p>
        <p className="text-xs text-slate-500 max-w-xs">
          Belum ada guru yang terhubung ke kelas {studentInfo?.className || '-'} saat ini. Silakan hubungi Admin TPQ.
        </p>
      </div>
    );
  }

  // Teacher view: list of Wali Santri in class (when no thread selected)
  if (currentRole === 'teacher' && !selectedContact) {
    return (
      <div className="flex-1 flex flex-col bg-white overflow-hidden">
        <div className="p-3 border-b border-slate-100 bg-slate-50/70">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Cari wali santri ${teacherClassName || 'kelas Anda'}...`}
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#5A29D6]/30"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {teacherThreads.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-2">
              <MessageCircle className="w-10 h-10 text-slate-300" />
              <p className="text-xs font-bold text-slate-500">
                Belum ada santri aktif di kelas {teacherClassName || '-'}.
              </p>
            </div>
          ) : (
            teacherThreads.map(({ contact, lastMsg, unreadCount }) => (
              <button
                key={contact.id}
                type="button"
                onClick={() => setSelectedContact(contact)}
                className="w-full px-4 py-3 flex items-center gap-3 hover:bg-purple-50/50 active:bg-purple-50 transition-colors text-left cursor-pointer"
              >
                <div className="w-11 h-11 rounded-full bg-purple-100 text-[#5A29D6] font-black text-sm flex items-center justify-center shrink-0 overflow-hidden">
                  {contact.photoUrl ? (
                    <img src={contact.photoUrl} alt={contact.name} className="w-full h-full object-cover" />
                  ) : (
                    contact.name.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {contact.parentName}
                    </p>
                    {lastMsg && (
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        {formatShortTime(lastMsg.createdAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-slate-500 truncate">
                      {lastMsg
                        ? `${lastMsg.senderId === currentId ? 'Anda: ' : ''}${lastMsg.text || '📷 Gambar'}`
                        : `Wali dari ${contact.name}`}
                    </p>
                    {unreadCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#5A29D6] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                        {unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  // Active 1-on-1 Chat Thread (Parent <-> Teacher)
  const partnerTitle =
    currentRole === 'parent'
      ? formatTeacherHonorific(assignedTeacher?.name || '', assignedTeacher?.gender)
      : selectedContact?.parentName || 'Wali Santri';
  const partnerSubtitle =
    currentRole === 'parent'
      ? `Guru ${assignedTeacher?.className || ''}`
      : `Wali dari ${selectedContact?.name || ''} • ${teacherClassName}`;
  const partnerPhoto =
    currentRole === 'parent' ? assignedTeacher?.photoUrl : selectedContact?.photoUrl;

  return (
    <div className="relative flex-1 overflow-hidden flex flex-col">
      {/* Sub-header for active private thread */}
      <div className="bg-white/95 backdrop-blur-xs border-b border-slate-200 px-3 sm:px-5 py-2.5 flex items-center gap-2.5 shrink-0 z-10">
        {currentRole === 'teacher' && (
          <button
            type="button"
            onClick={() => setSelectedContact(null)}
            className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
            title="Kembali ke daftar wali"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 font-black text-xs flex items-center justify-center shrink-0 overflow-hidden">
          {partnerPhoto ? (
            <img src={partnerPhoto} alt={partnerTitle} className="w-full h-full object-cover" />
          ) : (
            partnerTitle.charAt(0).toUpperCase()
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">{partnerTitle}</p>
          <p className="text-[11px] text-slate-500 truncate">{partnerSubtitle}</p>
        </div>
      </div>

      {/* Wallpaper + Scrollable Messages */}
      <div className="relative flex-1 overflow-hidden flex flex-col">
        <div
          className="absolute inset-0 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: "url('/images/bg_chat.jpeg')" }}
        />
        <div className="absolute inset-0 bg-[#F1F0F7]/45 pointer-events-none" />

        <div
          ref={scrollRef}
          className="relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 no-scrollbar"
        >
          {activeMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
              <div className="w-12 h-12 rounded-full bg-white/90 text-[#5A29D6] flex items-center justify-center shadow-xs">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="font-bold text-sm text-slate-800 bg-white/80 px-3 py-1 rounded-full">
                Mulai percakapan pribadi dengan {partnerTitle}
              </p>
              <p className="text-xs text-slate-600 max-w-xs bg-white/75 px-3 py-1.5 rounded-xl">
                Pesan di sini bersifat pribadi antara Wali Santri dan Guru Kelas.
              </p>
            </div>
          ) : (
            activeMessages.map((msg, idx) => {
              const isMine = msg.senderId === currentId;
              const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
              const dayLabel = formatDayLabel(msg.createdAt);
              const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : '';
              const showDateDivider = dayLabel !== prevDayLabel;

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && dayLabel && (
                    <div className="flex justify-center my-2">
                      <span className="text-[10px] font-bold text-slate-500 bg-white/85 px-3 py-1 rounded-full border border-slate-200/80 shadow-2xs">
                        {dayLabel}
                      </span>
                    </div>
                  )}

                  <div className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}>
                    {!isMine && (
                      <ChatAvatar
                        name={msg.senderName}
                        role={msg.senderRole}
                        photoUrl={avatarMap[msg.senderId]}
                      />
                    )}
                    <div
                      className={`group relative max-w-[80%] sm:max-w-[68%] rounded-2xl px-3.5 py-2 shadow-2xs ${
                        isMine
                          ? 'bg-[#5A29D6] text-white rounded-br-xs'
                          : 'bg-white text-slate-800 border border-slate-200/70 rounded-bl-xs'
                      }`}
                    >
                      {msg.imageDataUrl && (
                        <img
                          src={msg.imageDataUrl}
                          alt="Lampiran"
                          onClick={() => setLightboxImage(msg.imageDataUrl!)}
                          className="rounded-xl max-h-60 object-cover mb-1.5 cursor-pointer"
                        />
                      )}
                      {msg.text && (
                        <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-1.5 mt-1">
                        <span
                          className={`text-[10px] font-semibold ${
                            isMine ? 'text-purple-200' : 'text-slate-400'
                          }`}
                        >
                          {formatShortTime(msg.createdAt)}
                        </span>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg)}
                            className="opacity-70 hover:opacity-100 text-purple-200 hover:text-white cursor-pointer"
                            title="Hapus pesan"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>

      {/* Pending image preview */}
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

      {/* Message Input Bar */}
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
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-9 h-9 rounded-full bg-slate-100 hover:bg-purple-50 text-slate-600 hover:text-[#5A29D6] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          title="Kirim Gambar"
        >
          <ImagePlus className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={messageInput}
          onChange={(e) => setMessageInput(e.target.value)}
          placeholder={`Tulis pesan ke ${partnerTitle}...`}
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

      {/* Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[999] bg-black/85 flex items-center justify-center p-4"
        >
          <img
            src={lightboxImage}
            alt="Lampiran"
            className="max-w-full max-h-full rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
